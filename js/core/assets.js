(function (root) {
  'use strict';

  root.Leonida = root.Leonida || {};

  const TILE_SIZE = 128;
  const HI_RES_TILE_SIZE = 256;
  const GLOW_SIZE = 64;
  const BEAM_WIDTH = 256;
  const BEAM_HEIGHT = 128;

  const GLOW_PRESETS = Object.freeze({
    amber: '#e8a048',
    cyan: '#4cc4be',
    magenta: '#d9649b',
    red: '#df4b4b',
    white: '#f4f6f8',
    gold: '#e6c263',
    blue: '#5286d6',
    mist: '#b8c4cf',
    warmBeam: '#fff2d0'
  });

  // Case-insensitive lookup for GLOW_PRESETS (supports camelCase keys like 'warmBeam')
  const GLOW_PRESET_LOOKUP = Object.create(null);
  (function initGlowPresetLookup() {
    const keys = Object.keys(GLOW_PRESETS);
    for (let i = 0; i < keys.length; i++) {
      GLOW_PRESET_LOOKUP[keys[i].toLowerCase()] = GLOW_PRESETS[keys[i]];
    }
  })();

  // Registries & caches
  const imageRecords = new Map();     // name -> { url, image, loaded, failed, promise }
  const textureNames = new Set();     // names registered as external textures
  const spriteSheets = new Map();     // sheetName -> { url, image, loaded, failed, atlas, promise }
  const spriteIndex = new Map();      // spriteName -> { sheetName, x, y, w, h, anchorX, anchorY }
  const tileCanvasCache = new Map();  // name -> HTMLCanvasElement (procedural or external-baked)
  const externalTileSet = new Set();  // tracks which tileCanvasCache entries came from external textures
  const glowCache = new Map();        // normalized colorKey -> HTMLCanvasElement (64x64)
  const beamCache = new Map();        // normalized colorKey -> HTMLCanvasElement (256x128)
  const patternCache = new WeakMap(); // CanvasRenderingContext2D -> Map<name, { pattern, source }>

  // ---------------------------------------------------------------------------
  // Deterministic PRNG & Periodic Seamless Noise Utilities
  // ---------------------------------------------------------------------------

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2D(ix, iy, period, seed) {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  /**
   * Periodic bilinear value noise guaranteed to tile seamlessly over [0, size).
   * `cells` must divide `size` evenly for exact wrapping.
   */
  function periodicNoise(px, py, size, cells, seed) {
    const gx = (px / size) * cells;
    const gy = (py / size) * cells;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = smoothstep(gx - x0);
    const fy = smoothstep(gy - y0);

    const v00 = hash2D(x0, y0, cells, seed);
    const v10 = hash2D(x0 + 1, y0, cells, seed);
    const v01 = hash2D(x0, y0 + 1, cells, seed);
    const v11 = hash2D(x0 + 1, y0 + 1, cells, seed);

    const top = v00 + (v10 - v00) * fx;
    const bot = v01 + (v11 - v01) * fx;
    return top + (bot - top) * fy;
  }

  function periodicFbm(px, py, size, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let i = 0; i < octaves.length; i++) {
      sum += periodicNoise(px, py, size, octaves[i], seed + i * 97) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function createCanvas(w, h) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /**
   * Calls drawFn(ox, oy) across the 3x3 periodic tile neighborhood so strokes
   * and shapes crossing any edge wrap seamlessly to the opposite edge.
   */
  function drawWrapped(size, x, y, margin, drawFn) {
    const nearLeft = x < margin;
    const nearRight = x > size - margin;
    const nearTop = y < margin;
    const nearBottom = y > size - margin;

    drawFn(0, 0);
    if (nearLeft) drawFn(size, 0);
    if (nearRight) drawFn(-size, 0);
    if (nearTop) drawFn(0, size);
    if (nearBottom) drawFn(0, -size);
    if (nearLeft && nearTop) drawFn(size, size);
    if (nearRight && nearTop) drawFn(-size, size);
    if (nearLeft && nearBottom) drawFn(size, -size);
    if (nearRight && nearBottom) drawFn(-size, -size);
  }

  // ---------------------------------------------------------------------------
  // Procedural Seamless Surface Tile Generators (128x128 & 256x256)
  // ---------------------------------------------------------------------------

  function generateAsphaltTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(10139);

    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const macro = periodicFbm(x, y, TILE_SIZE, [4, 8, 16], 11);
        const fine = periodicNoise(x, y, TILE_SIZE, 64, 37);
        const grain = (rng() - 0.5) * 14;

        // Subtle dual longitudinal tire-wear tracks (periodic along X)
        const nx = x / TILE_SIZE;
        const trackL = Math.exp(-Math.pow((nx - 0.28) / 0.085, 2));
        const trackR = Math.exp(-Math.pow((nx - 0.72) / 0.085, 2));
        const wear = (trackL + trackR) * 7.5;

        const base = 42 + (macro - 0.5) * 14 + (fine - 0.5) * 8 + grain - wear;
        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(base - 1);
        data[idx + 1] = clampByte(base + 0.5);
        data[idx + 2] = clampByte(base + 3.5);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Fine mineral aggregate flecks (quartz, granite, dark basalt)
    for (let i = 0; i < 420; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const r = 0.5 + rng() * 0.9;
      const tone = rng();
      ctx.fillStyle =
        tone > 0.82
          ? 'rgba(135, 140, 148, 0.34)'
          : tone > 0.45
          ? 'rgba(72, 76, 84, 0.38)'
          : 'rgba(20, 22, 26, 0.45)';
      drawWrapped(TILE_SIZE, x, y, 2, (ox, oy) => {
        ctx.fillRect(x + ox, y + oy, r, r);
      });
    }

    // Subtle seamless micro-cracks
    const cracks = 3;
    for (let k = 0; k < cracks; k++) {
      let cx = rng() * TILE_SIZE;
      let cy = rng() * TILE_SIZE;
      let angle = rng() * Math.PI * 2;
      const steps = 10 + Math.floor(rng() * 10);
      const pts = [{ x: cx, y: cy }];
      for (let s = 0; s < steps; s++) {
        angle += (rng() - 0.5) * 0.75;
        cx += Math.cos(angle) * (3 + rng() * 3.5);
        cy += Math.sin(angle) * (3 + rng() * 3.5);
        pts.push({ x: cx, y: cy });
      }

      // Draw crack + subtle light edge across 3x3 wrap offsets
      for (let ox = -TILE_SIZE; ox <= TILE_SIZE; ox += TILE_SIZE) {
        for (let oy = -TILE_SIZE; oy <= TILE_SIZE; oy += TILE_SIZE) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
          for (let p = 1; p < pts.length; p++) {
            ctx.lineTo(pts[p].x + ox, pts[p].y + oy);
          }
          ctx.strokeStyle = 'rgba(14, 16, 20, 0.55)';
          ctx.lineWidth = 0.9;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(110, 114, 122, 0.14)';
          ctx.lineWidth = 0.6;
          ctx.save();
          ctx.translate(0.7, 0.7);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    return c;
  }

  function generateGrassTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(20477);

    // Grounded, organic subtropical turf underlayer (muted sage-olive & warm soil patches)
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const lush = periodicFbm(x, y, TILE_SIZE, [4, 8, 16], 101);
        const soil = periodicFbm(x, y, TILE_SIZE, [4, 8], 211);
        const fine = periodicNoise(x, y, TILE_SIZE, 32, 307);
        const jitter = (rng() - 0.5) * 7;

        // Blend grounded natural olive-green turf with warm dry thatch & subtle soil
        const dryPatch = Math.max(0, (soil - 0.6) * 2.1);
        const r = 66 + lush * 18 + dryPatch * 22 + (fine - 0.5) * 9 + jitter;
        const g = 86 + lush * 22 - dryPatch * 8 + (fine - 0.5) * 11 + jitter;
        const b = 54 + lush * 12 - dryPatch * 6 + (fine - 0.5) * 7 + jitter * 0.6;

        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Layered grass blade strokes (muted shadow base, organic mid turf, warm olive-straw tips)
    const bladeLayers = [
      { count: 240, color: 'rgba(44, 58, 36, 0.40)', lenMin: 3.5, lenMax: 7.0, width: 1.1 },
      { count: 260, color: 'rgba(74, 94, 56, 0.40)', lenMin: 3.0, lenMax: 6.5, width: 1.0 },
      { count: 160, color: 'rgba(108, 120, 74, 0.32)', lenMin: 2.5, lenMax: 5.5, width: 0.85 }
    ];

    ctx.lineCap = 'round';
    for (let l = 0; l < bladeLayers.length; l++) {
      const layer = bladeLayers[l];
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      for (let i = 0; i < layer.count; i++) {
        const x = rng() * TILE_SIZE;
        const y = rng() * TILE_SIZE;
        const len = layer.lenMin + rng() * (layer.lenMax - layer.lenMin);
        const lean = (rng() - 0.45) * 3.4;
        const bend = (rng() - 0.5) * 2.2;
        drawWrapped(TILE_SIZE, x, y, 8, (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(
            x + ox + lean * 0.5 + bend,
            y + oy - len * 0.55,
            x + ox + lean,
            y + oy - len
          );
          ctx.stroke();
        });
      }
    }

    // Subtle clover clusters
    ctx.fillStyle = 'rgba(56, 74, 44, 0.38)';
    for (let i = 0; i < 22; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      drawWrapped(TILE_SIZE, x, y, 4, (ox, oy) => {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, 1.3, 0, Math.PI * 2);
        ctx.arc(x + ox + 1.8, y + oy + 0.6, 1.2, 0, Math.PI * 2);
        ctx.arc(x + ox + 0.7, y + oy + 1.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Subdued wildflower flecks (muted cream, warm ochre, dusty rose)
    const flowerColors = [
      'rgba(226, 220, 198, 0.52)',
      'rgba(206, 184, 114, 0.46)',
      'rgba(196, 158, 154, 0.40)'
    ];
    for (let i = 0; i < 12; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const r = 0.8 + rng() * 0.6;
      ctx.fillStyle = flowerColors[Math.floor(rng() * flowerColors.length)];
      drawWrapped(TILE_SIZE, x, y, 3, (ox, oy) => {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    return c;
  }

  function generateSidewalkTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(30911);

    // 2x2 concrete slabs (64x64 each) with subtle per-slab tint
    const slabOffsets = [0, 3.5, -2.5, 1.5];

    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const sx = (x >= 64 ? 1 : 0) + (y >= 64 ? 2 : 0);
        const macro = periodicFbm(x, y, TILE_SIZE, [4, 8, 16], 401);
        const fine = periodicNoise(x, y, TILE_SIZE, 64, 419);
        const grit = (rng() - 0.5) * 9;
        const base = 198 + slabOffsets[sx] + (macro - 0.5) * 14 + (fine - 0.5) * 7 + grit;

        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(base + 3);
        data[idx + 1] = clampByte(base - 1);
        data[idx + 2] = clampByte(base - 10);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle concrete paver joints at 0 and 64
    const joints = [0, 64];
    for (let i = 0; i < joints.length; i++) {
      const pos = joints[i];
      // Dark recessed groove
      ctx.fillStyle = 'rgba(112, 106, 96, 0.55)';
      ctx.fillRect(0, pos, TILE_SIZE, 1.5);
      ctx.fillRect(pos, 0, 1.5, TILE_SIZE);
      // Warm sunlit bevel highlight
      ctx.fillStyle = 'rgba(246, 242, 232, 0.45)';
      ctx.fillRect(0, (pos + 2) % TILE_SIZE, TILE_SIZE, 1);
      ctx.fillRect((pos + 2) % TILE_SIZE, 0, 1, TILE_SIZE);
    }

    // Fine aggregate grit & tiny weathered pits
    for (let i = 0; i < 240; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const sz = 0.6 + rng() * 0.85;
      ctx.fillStyle =
        rng() > 0.5
          ? 'rgba(130, 124, 114, 0.28)'
          : 'rgba(248, 245, 236, 0.34)';
      drawWrapped(TILE_SIZE, x, y, 2, (ox, oy) => {
        ctx.fillRect(x + ox, y + oy, sz, sz);
      });
    }

    return c;
  }

  function generateSandTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(41203);

    // Warm coastal beach sand with seamless wind-ripple waves
    const twoPi = Math.PI * 2;
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const warp = periodicFbm(x, y, TILE_SIZE, [4, 8], 503);
        const phase = (y / TILE_SIZE) * twoPi * 6 + (x / TILE_SIZE) * twoPi * 1 + warp * 2.1;
        const ripple = Math.sin(phase) * 7.5;
        const macro = periodicFbm(x, y, TILE_SIZE, [4, 16], 521);
        const grain = (rng() - 0.5) * 10;

        const base = 218 + ripple + (macro - 0.5) * 12 + grain;
        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(base + 10);
        data[idx + 1] = clampByte(base - 8);
        data[idx + 2] = clampByte(base - 48);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Fine crushed shell & sunlit quartz speckles
    const speckColors = [
      'rgba(255, 250, 238, 0.62)',
      'rgba(182, 148, 102, 0.42)',
      'rgba(238, 206, 176, 0.5)',
      'rgba(154, 128, 92, 0.32)'
    ];
    for (let i = 0; i < 320; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const sz = 0.6 + rng() * 0.9;
      ctx.fillStyle = speckColors[Math.floor(rng() * speckColors.length)];
      drawWrapped(TILE_SIZE, x, y, 2, (ox, oy) => {
        ctx.fillRect(x + ox, y + oy, sz, sz);
      });
    }

    return c;
  }

  function generateRoofGravelTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(51971);

    // Weathered commercial tar-and-gravel roof membrane
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const tarPatch = periodicFbm(x, y, TILE_SIZE, [4, 8, 16], 607);
        const fine = periodicNoise(x, y, TILE_SIZE, 64, 619);
        const grit = (rng() - 0.5) * 16;

        const base = 92 + (tarPatch - 0.5) * 26 + (fine - 0.5) * 12 + grit;
        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(base + 3);
        data[idx + 1] = clampByte(base + 1);
        data[idx + 2] = clampByte(base - 3);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Aggregate gravel pebbles with subtle drop shadows
    const stoneColors = [
      'rgba(146, 141, 132, 0.62)',
      'rgba(116, 112, 106, 0.58)',
      'rgba(168, 160, 148, 0.52)',
      'rgba(72, 70, 68, 0.56)'
    ];
    for (let i = 0; i < 360; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const rw = 1.1 + rng() * 1.6;
      const rh = 0.9 + rng() * 1.4;
      const col = stoneColors[Math.floor(rng() * stoneColors.length)];
      drawWrapped(TILE_SIZE, x, y, 4, (ox, oy) => {
        ctx.fillStyle = 'rgba(32, 30, 28, 0.34)';
        ctx.fillRect(x + ox + 0.6, y + oy + 0.6, rw, rh);
        ctx.fillStyle = col;
        ctx.fillRect(x + ox, y + oy, rw, rh);
      });
    }

    return c;
  }

  function generateRoofTerracottaTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(62497);

    // 256x256 scalloped Spanish/Miami clay barrel-tile courses:
    // 8 rows (32px) x 16 flutes (16px), staggered by half a flute on alternate courses
    const rows = 8;
    const cols = 16;
    const rowH = S / rows;
    const colW = S / cols;
    const scallopAmp = rowH * 0.24;

    // Deterministic per-tile kiln warmth & slight hue variation
    const tileWarmth = new Float32Array(rows * cols);
    const tileOchre = new Float32Array(rows * cols);
    for (let i = 0; i < tileWarmth.length; i++) {
      tileWarmth[i] = (rng() - 0.5) * 24;
      tileOchre[i] = (rng() - 0.5) * 14;
    }

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // First estimate course to determine alternate-row half-flute stagger
        const coarseRow = Math.floor(y / rowH);
        const staggerA = (coarseRow % 2) * (colW * 0.5);
        const sxA = (x + staggerA) % S;
        const localXA = (sxA % colW) / colW;

        // Scalloped lower lip profile: barrel crest extends downward like a curved arch
        const scallopDrop = Math.sin(localXA * Math.PI) * scallopAmp;
        const shiftedY = (y - scallopDrop + S) % S;
        const row = Math.floor(shiftedY / rowH);
        const localY = (shiftedY % rowH) / rowH; // 0 = tucked under upper scallop, 1 = curved bottom lip

        const stagger = (row % 2) * (colW * 0.5);
        const sx = (x + stagger) % S;
        const col = Math.floor(sx / colW);
        const localX = (sx % colW) / colW; // 0..1 across cylindrical barrel

        // Cylindrical barrel shading: warm sunlit crest left-of-center, deep trough shadow at edges
        const arch = Math.sin(localX * Math.PI);
        const sunCrest = Math.pow(Math.max(0, Math.sin((localX - 0.1) * Math.PI)), 1.6);
        const troughAO = Math.pow(1 - arch, 2.2) * 28;
        const barrelShade = arch * 22 + sunCrest * 18 - troughAO - 10;

        // Curved overlap cast shadow under the overhanging scallop lip above
        const overlapShadow = localY < 0.2 ? -Math.pow(1 - localY / 0.2, 1.35) * 40 : 0;
        // Sunlit clay rim highlight along the scalloped lower lip
        const lipHighlight = localY > 0.84 ? Math.pow((localY - 0.84) / 0.16, 1.4) * 16 : 0;
        const courseSlope = (localY - 0.5) * 9;

        const tileIdx = row * cols + col;
        const warmth = tileWarmth[tileIdx];
        const ochre = tileOchre[tileIdx];
        const weather = periodicFbm(x, y, S, [4, 8, 16], 701);
        const grain = (periodicNoise(x, y, S, 64, 709) - 0.5) * 9 + (rng() - 0.5) * 5;
        const soot = Math.max(0, (weather - 0.62) * 2.0) * 18;

        const r = 178 + barrelShade + overlapShadow + lipHighlight + courseSlope + warmth + grain - soot;
        const g = 90 + barrelShade * 0.58 + overlapShadow * 0.62 + lipHighlight * 0.62 + warmth * 0.5 + ochre + grain * 0.7 - soot * 0.75;
        const b = 58 + barrelShade * 0.38 + overlapShadow * 0.48 + lipHighlight * 0.4 + warmth * 0.3 + grain * 0.5 - soot * 0.5;

        const idx = (y * S + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Crisp scalloped shadow arcs under each barrel lip + subtle sunlit rim highlight
    ctx.lineCap = 'round';
    for (let r = 0; r < rows; r++) {
      const baseY = (r + 1) * rowH;
      const stagger = (r % 2) * (colW * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x0 = col * colW - stagger;
        const cx = x0 + colW * 0.5;
        const x1 = x0 + colW;

        // Wrap-safe scalloped shadow stroke
        for (let oy = -S; oy <= S; oy += S) {
          const yBase = baseY + oy;
          if (yBase < -rowH || yBase > S + rowH) continue;

          ctx.beginPath();
          ctx.moveTo(x0, yBase);
          ctx.quadraticCurveTo(cx, yBase + scallopAmp * 1.45, x1, yBase);
          ctx.strokeStyle = 'rgba(52, 20, 12, 0.46)';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(x0 + 1.5, yBase - 1.2);
          ctx.quadraticCurveTo(cx, yBase + scallopAmp * 1.45 - 1.4, x1 - 1.5, yBase - 1.2);
          ctx.strokeStyle = 'rgba(232, 166, 118, 0.24)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
    }

    return c;
  }

  function generateMarshTile() {
    const c = createCanvas(TILE_SIZE, TILE_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const data = img.data;
    const rng = mulberry32(73127);

    // Dark Grassrivers wetland mud, peat, and damp sedge mottling
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const wet = periodicFbm(x, y, TILE_SIZE, [4, 8, 16], 809);
        const mud = periodicFbm(x, y, TILE_SIZE, [4, 8], 827);
        const fine = periodicNoise(x, y, TILE_SIZE, 32, 853);
        const jitter = (rng() - 0.5) * 9;

        // Blend dark peat mud with murky olive-green sedge & damp silt sheen
        const puddle = Math.max(0, (0.42 - wet) * 2.4);
        const r = 46 + mud * 18 - puddle * 14 + (fine - 0.5) * 10 + jitter;
        const g = 62 + wet * 24 - mud * 10 - puddle * 8 + (fine - 0.5) * 12 + jitter;
        const b = 38 + puddle * 16 + (fine - 0.5) * 8 + jitter * 0.7;

        const idx = (y * TILE_SIZE + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Tangled wetland sedge & dark reed tufts
    ctx.lineCap = 'round';
    const reedColors = [
      'rgba(34, 48, 28, 0.55)',
      'rgba(62, 78, 40, 0.48)',
      'rgba(84, 92, 48, 0.36)'
    ];
    for (let i = 0; i < 190; i++) {
      const x = rng() * TILE_SIZE;
      const y = rng() * TILE_SIZE;
      const len = 3.5 + rng() * 6.5;
      const lean = (rng() - 0.5) * 5.0;
      ctx.strokeStyle = reedColors[Math.floor(rng() * reedColors.length)];
      ctx.lineWidth = 0.85 + rng() * 0.6;
      drawWrapped(TILE_SIZE, x, y, 8, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + lean * 0.5, y + oy - len * 0.6, x + ox + lean, y + oy - len);
        ctx.stroke();
      });
    }

    return c;
  }

  function generateDirtTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(84211);

    // Warm earthy soil with subtle tonal patches (damp loam vs sun-baked clay) & organic grain
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const macro = periodicFbm(x, y, S, [4, 8, 16], 907);
        const patch = periodicFbm(x, y, S, [4, 8], 929);
        const fine = periodicNoise(x, y, S, 64, 953);
        const micro = periodicNoise(x, y, S, 128, 977);
        const grain = (rng() - 0.5) * 11;

        const dampPatch = Math.max(0, (0.44 - patch) * 2.1);
        const dryPatch = Math.max(0, (patch - 0.6) * 2.0);
        const base = (macro - 0.5) * 20 + (fine - 0.5) * 10 + (micro - 0.5) * 6 + grain;

        const r = 122 + base + dryPatch * 16 - dampPatch * 18;
        const g = 96 + base * 0.86 + dryPatch * 11 - dampPatch * 15;
        const b = 70 + base * 0.68 + dryPatch * 5 - dampPatch * 11;

        const idx = (y * S + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle organic soil clumps & dark humus flecks
    for (let i = 0; i < 220; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rw = 1.6 + rng() * 2.8;
      const rh = 1.2 + rng() * 2.0;
      ctx.fillStyle =
        rng() > 0.45
          ? 'rgba(72, 52, 36, 0.28)'
          : 'rgba(154, 124, 92, 0.24)';
      drawWrapped(S, x, y, 5, (ox, oy) => {
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rw * 0.5, rh * 0.5, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Fine pebbles with subtle contact shadows
    const pebbleColors = [
      'rgba(158, 142, 122, 0.62)',
      'rgba(136, 118, 96, 0.56)',
      'rgba(176, 162, 140, 0.50)',
      'rgba(92, 78, 62, 0.58)'
    ];
    for (let i = 0; i < 480; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rw = 0.9 + rng() * 1.9;
      const rh = 0.8 + rng() * 1.5;
      const col = pebbleColors[Math.floor(rng() * pebbleColors.length)];
      drawWrapped(S, x, y, 4, (ox, oy) => {
        ctx.fillStyle = 'rgba(42, 30, 20, 0.30)';
        ctx.fillRect(x + ox + 0.5, y + oy + 0.5, rw, rh);
        ctx.fillStyle = col;
        ctx.fillRect(x + ox, y + oy, rw, rh);
      });
    }

    return c;
  }

  function generateGravelTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(95317);

    // Muted grey-tan crushed stone dust & compacted aggregate bed
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const macro = periodicFbm(x, y, S, [4, 8, 16], 1009);
        const med = periodicNoise(x, y, S, 32, 1031);
        const fine = periodicNoise(x, y, S, 64, 1061);
        const grit = (rng() - 0.5) * 16;

        const base = 128 + (macro - 0.5) * 20 + (med - 0.5) * 12 + (fine - 0.5) * 10 + grit;
        const idx = (y * S + x) * 4;
        data[idx] = clampByte(base + 4);
        data[idx + 1] = clampByte(base + 1);
        data[idx + 2] = clampByte(base - 6);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Crushed stone aggregate chips with contact shadow & sunlit top facet
    const stoneColors = [
      'rgba(154, 149, 138, 0.72)',
      'rgba(128, 123, 114, 0.68)',
      'rgba(170, 162, 148, 0.62)',
      'rgba(104, 100, 94, 0.64)',
      'rgba(142, 134, 120, 0.66)'
    ];
    for (let i = 0; i < 860; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rw = 1.3 + rng() * 2.3;
      const rh = 1.0 + rng() * 1.9;
      const col = stoneColors[Math.floor(rng() * stoneColors.length)];
      drawWrapped(S, x, y, 5, (ox, oy) => {
        ctx.fillStyle = 'rgba(48, 45, 42, 0.34)';
        ctx.fillRect(x + ox + 0.6, y + oy + 0.6, rw, rh);
        ctx.fillStyle = col;
        ctx.fillRect(x + ox, y + oy, rw, rh);
        if (rw > 2.2) {
          ctx.fillStyle = 'rgba(220, 214, 202, 0.28)';
          ctx.fillRect(x + ox, y + oy, rw * 0.55, 0.7);
        }
      });
    }

    // Fine mineral micro-specks (pale quartz & dark basalt)
    for (let i = 0; i < 640; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const sz = 0.6 + rng() * 0.85;
      ctx.fillStyle =
        rng() > 0.52
          ? 'rgba(218, 212, 200, 0.42)'
          : 'rgba(56, 54, 50, 0.44)';
      drawWrapped(S, x, y, 2, (ox, oy) => {
        ctx.fillRect(x + ox, y + oy, sz, sz);
      });
    }

    return c;
  }

  function generatePineNeedleTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(106429);

    // Dark Mount Kalaga forest-floor loam, humus, and subtle moss pockets
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const loam = periodicFbm(x, y, S, [4, 8, 16], 1103);
        const moss = periodicFbm(x, y, S, [4, 8], 1129);
        const fine = periodicNoise(x, y, S, 64, 1151);
        const grain = (rng() - 0.5) * 9;

        const mossPatch = Math.max(0, (moss - 0.62) * 2.2);
        const base = (loam - 0.5) * 18 + (fine - 0.5) * 9 + grain;

        const r = 64 + base - mossPatch * 12;
        const g = 52 + base * 0.85 + mossPatch * 18;
        const b = 36 + base * 0.65 - mossPatch * 4;

        const idx = (y * S + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Layered fallen pine needles (decomposed dark base, russet, dry amber, muted olive)
    const needleLayers = [
      { count: 340, color: 'rgba(34, 24, 16, 0.54)', lenMin: 5.0, lenMax: 11.5, width: 1.0 },
      { count: 360, color: 'rgba(92, 58, 34, 0.50)', lenMin: 5.5, lenMax: 12.5, width: 0.9 },
      { count: 280, color: 'rgba(128, 86, 46, 0.44)', lenMin: 5.0, lenMax: 11.0, width: 0.8 },
      { count: 140, color: 'rgba(68, 84, 48, 0.36)', lenMin: 4.5, lenMax: 9.5, width: 0.8 }
    ];

    ctx.lineCap = 'round';
    for (let l = 0; l < needleLayers.length; l++) {
      const layer = needleLayers[l];
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      for (let i = 0; i < layer.count; i++) {
        const x = rng() * S;
        const y = rng() * S;
        const len = layer.lenMin + rng() * (layer.lenMax - layer.lenMin);
        const angle = rng() * Math.PI * 2;
        const dx = Math.cos(angle) * len;
        const dy = Math.sin(angle) * len;
        const bend = (rng() - 0.5) * 2.2;
        const nx = -Math.sin(angle) * bend;
        const ny = Math.cos(angle) * bend;

        drawWrapped(S, x, y, 14, (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + dx * 0.5 + nx, y + oy + dy * 0.5 + ny, x + ox + dx, y + oy + dy);
          ctx.stroke();
        });
      }
    }

    // Small bark flecks & forest-floor organic specks
    for (let i = 0; i < 160; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rw = 1.0 + rng() * 1.8;
      const rh = 0.8 + rng() * 1.4;
      ctx.fillStyle =
        rng() > 0.5
          ? 'rgba(48, 34, 22, 0.46)'
          : 'rgba(112, 82, 52, 0.38)';
      drawWrapped(S, x, y, 4, (ox, oy) => {
        ctx.fillRect(x + ox, y + oy, rw, rh);
      });
    }

    return c;
  }

  function generateRoofShingleTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(117541);

    // 256x256 staggered dark-edge architectural shingle courses (8 rows x 8 tabs)
    const rows = 8;
    const cols = 8;
    const rowH = S / rows; // 32px
    const colW = S / cols; // 32px

    const tabTone = new Float32Array(rows * cols);
    const tabWarmth = new Float32Array(rows * cols);
    for (let i = 0; i < tabTone.length; i++) {
      tabTone[i] = (rng() - 0.5) * 18;
      tabWarmth[i] = (rng() - 0.5) * 6;
    }

    for (let y = 0; y < S; y++) {
      const row = Math.floor(y / rowH);
      const localY = (y % rowH) / rowH; // 0 = under upper overlap, 1 = bottom shadow edge
      const stagger = (row % 2) * (colW * 0.5);

      for (let x = 0; x < S; x++) {
        const sx = (x + stagger) % S;
        const col = Math.floor(sx / colW);
        const localX = (sx % colW) / colW;

        const idxTab = row * cols + col;
        const tone = tabTone[idxTab];
        const warmth = tabWarmth[idxTab];

        // Architectural shingle mineral grit & weathering
        const grit = (periodicNoise(x, y, S, 64, 1201) - 0.5) * 10 + (rng() - 0.5) * 9;
        const mossField = periodicFbm(x, y, S, [4, 8, 16], 1217);
        const moss = Math.max(0, (mossField - 0.64) * 2.4) * (1 - localY * 0.45);

        // Dark overlap shadow at top of course, architectural bevel at bottom edge
        const topShadow = localY < 0.14 ? -(1 - localY / 0.14) * 24 : 0;
        const bottomEdge = localY > 0.88 ? -((localY - 0.88) / 0.12) * 22 : 0;
        const keySlot = localX < 0.05 || localX > 0.96 ? -16 : 0;
        const slope = (localY - 0.5) * 8;

        const base = 74 + tone + topShadow + bottomEdge + keySlot + slope + grit;
        const r = base + warmth - moss * 14;
        const g = base + 1 + moss * 10;
        const b = base + 5 - warmth * 0.5 - moss * 12;

        const idx = (y * S + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Crisp dark architectural course edges & staggered keyway slots
    for (let r = 0; r < rows; r++) {
      const yEdge = r * rowH;
      const stagger = (r % 2) * (colW * 0.5);

      // Dark bottom shadow line under each shingle course
      ctx.fillStyle = 'rgba(22, 24, 28, 0.62)';
      ctx.fillRect(0, yEdge, S, 2.0);
      // Subtle mineral highlight just above the course lip
      ctx.fillStyle = 'rgba(136, 140, 146, 0.18)';
      ctx.fillRect(0, (yEdge - 2 + S) % S, S, 1.0);

      // Vertical tab keyways
      ctx.fillStyle = 'rgba(24, 26, 30, 0.52)';
      for (let col = 0; col < cols; col++) {
        const kx = ((col * colW - stagger) % S + S) % S;
        ctx.fillRect(kx, yEdge + 2, 1.4, rowH - 2);
      }
    }

    return c;
  }

  function generateWallWeatheredTile() {
    const S = HI_RES_TILE_SIZE;
    const c = createCanvas(S, S);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const rng = mulberry32(128659);

    // Muted stucco/masonry with subtle horizontal courses & bottom-edge dampness/grime
    const courses = 8;
    const courseH = S / courses; // 32px
    const courseTint = new Float32Array(courses);
    for (let i = 0; i < courses; i++) {
      courseTint[i] = (rng() - 0.5) * 6;
    }

    for (let y = 0; y < S; y++) {
      const course = Math.floor(y / courseH);
      const localY = (y % courseH) / courseH;
      const ny = y / S; // 0 = top, 1 = bottom

      for (let x = 0; x < S; x++) {
        const plaster = periodicFbm(x, y, S, [4, 8, 16], 1301);
        const fine = periodicNoise(x, y, S, 64, 1319);
        const dampNoise = periodicFbm(x, y, S, [4, 8], 1327);
        const grain = (rng() - 0.5) * 8;

        // Subtle horizontal masonry course shadow/bevel
        const seam = localY < 0.06 ? -10 * (1 - localY / 0.06) : 0;
        const bevel = localY > 0.06 && localY < 0.12 ? 4 : 0;

        // Organic bottom-edge dampness & grime (concentrated in lower 28% of wall tile)
        const riseThreshold = 0.66 + (dampNoise - 0.5) * 0.22;
        const dampRaw = Math.max(0, Math.min(1, (ny - riseThreshold) / (1 - riseThreshold + 0.001)));
        const damp = smoothstep(dampRaw) * (0.65 + dampNoise * 0.55);

        const base = 176 + courseTint[course] + (plaster - 0.5) * 16 + (fine - 0.5) * 8 + seam + bevel + grain;
        const r = base + 3 - damp * 46;
        const g = base - 2 - damp * 40;
        const b = base - 12 - damp * 38;

        const idx = (y * S + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle horizontal masonry course mortar lines
    for (let r = 0; r < courses; r++) {
      const yLine = r * courseH;
      ctx.fillStyle = 'rgba(98, 92, 82, 0.24)';
      ctx.fillRect(0, yLine, S, 1.2);
      ctx.fillStyle = 'rgba(222, 216, 204, 0.20)';
      ctx.fillRect(0, yLine + 1.4, S, 0.9);
    }

    // Subtle vertical rain-runoff weathering streaks & stucco speckles
    for (let i = 0; i < 42; i++) {
      const x = rng() * S;
      const yStart = Math.floor(rng() * courses) * courseH;
      const len = 12 + rng() * 34;
      const w = 1.0 + rng() * 2.2;
      const grad = ctx.createLinearGradient(x, yStart, x, yStart + len);
      grad.addColorStop(0, 'rgba(78, 74, 66, 0.16)');
      grad.addColorStop(1, 'rgba(78, 74, 66, 0)');
      ctx.fillStyle = grad;
      drawWrapped(S, x, yStart, 4, (ox, oy) => {
        ctx.fillRect(x + ox, yStart + oy, w, len);
      });
    }

    return c;
  }

  const PROCEDURAL_GENERATORS = {
    asphalt: generateAsphaltTile,
    grass: generateGrassTile,
    sidewalk: generateSidewalkTile,
    sand: generateSandTile,
    roof_gravel: generateRoofGravelTile,
    roof_terracotta: generateRoofTerracottaTile,
    marsh: generateMarshTile,
    dirt: generateDirtTile,
    gravel: generateGravelTile,
    pine_needle: generatePineNeedleTile,
    roof_shingle: generateRoofShingleTile,
    wall_weathered: generateWallWeatheredTile
  };

  // ---------------------------------------------------------------------------
  // External Asset Loader with Instant Fallback
  // ---------------------------------------------------------------------------

  function loadImageRecord(name, url, onLoaded) {
    if (!url || typeof Image === 'undefined') {
      const rec = { url: url || '', image: null, loaded: false, failed: true, promise: Promise.resolve(null) };
      imageRecords.set(name, rec);
      return rec;
    }

    const img = new Image();
    img.decoding = 'async';

    const rec = {
      url,
      image: img,
      loaded: false,
      failed: false,
      promise: null
    };

    rec.promise = new Promise((resolve) => {
      img.onload = function () {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          rec.loaded = true;
          rec.failed = false;
          if (typeof onLoaded === 'function') onLoaded(img);
          resolve(img);
        } else {
          rec.loaded = false;
          rec.failed = true;
          resolve(null);
        }
      };
      img.onerror = function () {
        rec.loaded = false;
        rec.failed = true;
        resolve(null);
      };
    });

    imageRecords.set(name, rec);
    img.src = url;
    return rec;
  }

  function registerTexture(name, url) {
    if (!name || !url) return Promise.resolve(null);
    textureNames.add(name);
    const rec = loadImageRecord(name, url, (img) => {
      // Promote external texture into tileCanvasCache so getTileCanvas & getWorldPattern upgrade seamlessly
      const c = createCanvas(img.naturalWidth, img.naturalHeight);
      if (c) {
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        tileCanvasCache.set(name, c);
        externalTileSet.add(name);
      }
    });
    return rec.promise;
  }

  function indexAtlasEntries(sheetName, atlasObj) {
    if (!atlasObj || typeof atlasObj !== 'object') return;
    const frames = atlasObj.frames && typeof atlasObj.frames === 'object' ? atlasObj.frames : atlasObj;
    const keys = Object.keys(frames);
    for (let i = 0; i < keys.length; i++) {
      const spriteName = keys[i];
      const def = frames[spriteName];
      if (!def || typeof def !== 'object') continue;
      const entry = {
        sheetName,
        x: Number(def.x) || 0,
        y: Number(def.y) || 0,
        w: Number(def.w) || 0,
        h: Number(def.h) || 0,
        anchorX: def.anchorX !== undefined ? Number(def.anchorX) : 0.5,
        anchorY: def.anchorY !== undefined ? Number(def.anchorY) : 0.5
      };
      spriteIndex.set(spriteName, entry);
      spriteIndex.set(sheetName + ':' + spriteName, entry);
    }
  }

  function registerSpriteSheet(sheetName, imgUrl, atlasObj) {
    if (!sheetName || !imgUrl) return Promise.resolve(null);

    const rec = loadImageRecord(sheetName, imgUrl);
    const sheet = {
      name: sheetName,
      url: imgUrl,
      record: rec,
      atlas: null
    };
    spriteSheets.set(sheetName, sheet);

    let atlasPromise = Promise.resolve(null);
    if (typeof atlasObj === 'string' && typeof fetch === 'function') {
      atlasPromise = fetch(atlasObj)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json) {
            sheet.atlas = json;
            indexAtlasEntries(sheetName, json);
          }
          return json;
        })
        .catch(() => null);
    } else if (atlasObj && typeof atlasObj === 'object') {
      sheet.atlas = atlasObj;
      indexAtlasEntries(sheetName, atlasObj);
    }

    return Promise.all([rec.promise, atlasPromise]).then(([img]) => img);
  }

  function loadManifest(manifestObj) {
    if (!manifestObj || typeof manifestObj !== 'object') {
      return Promise.resolve({ loaded: 0, failed: 0, total: 0 });
    }

    const tasks = [];

    // 1. Textures: { asphalt: 'assets/textures/asphalt.webp', ... }
    if (manifestObj.textures && typeof manifestObj.textures === 'object') {
      const texKeys = Object.keys(manifestObj.textures);
      for (let i = 0; i < texKeys.length; i++) {
        const name = texKeys[i];
        const entry = manifestObj.textures[name];
        const url = typeof entry === 'string' ? entry : entry && (entry.url || entry.src);
        if (url) tasks.push(registerTexture(name, url));
      }
    }

    // 2. Standalone images: { badge: 'assets/sprites/badge.png', ... }
    if (manifestObj.images && typeof manifestObj.images === 'object') {
      const imgKeys = Object.keys(manifestObj.images);
      for (let i = 0; i < imgKeys.length; i++) {
        const name = imgKeys[i];
        const entry = manifestObj.images[name];
        const url = typeof entry === 'string' ? entry : entry && (entry.url || entry.src);
        if (url) tasks.push(loadImageRecord(name, url).promise);
      }
    }

    // 3. Sprite sheets: { vehicles: { image/url/src, atlas }, ... }
    const sheetsMap = manifestObj.sprites || manifestObj.spriteSheets;
    if (sheetsMap && typeof sheetsMap === 'object') {
      const sheetKeys = Object.keys(sheetsMap);
      for (let i = 0; i < sheetKeys.length; i++) {
        const sheetName = sheetKeys[i];
        const def = sheetsMap[sheetName];
        if (!def || typeof def !== 'object') continue;
        const imgUrl = def.image || def.url || def.src;
        const atlas = def.atlas || def.atlasUrl || null;
        if (imgUrl) tasks.push(registerSpriteSheet(sheetName, imgUrl, atlas));
      }
    }

    return Promise.all(tasks).then((results) => {
      let loaded = 0;
      let failed = 0;
      for (let i = 0; i < results.length; i++) {
        if (results[i]) loaded++;
        else failed++;
      }
      return { loaded, failed, total: results.length };
    });
  }

  function getImage(name) {
    const rec = imageRecords.get(name);
    if (rec && rec.loaded && rec.image && rec.image.naturalWidth > 0) {
      return rec.image;
    }
    return null;
  }

  function getSprite(name) {
    const entry = spriteIndex.get(name);
    if (!entry) return null;
    const sheet = spriteSheets.get(entry.sheetName);
    if (!sheet || !sheet.record || !sheet.record.loaded || !sheet.record.image) {
      return null;
    }
    const img = sheet.record.image;
    if (!img.naturalWidth || !img.naturalHeight) return null;
    return {
      image: img,
      sheet: entry.sheetName,
      x: entry.x,
      y: entry.y,
      w: entry.w || img.naturalWidth,
      h: entry.h || img.naturalHeight,
      anchorX: entry.anchorX,
      anchorY: entry.anchorY
    };
  }

  function drawSprite(ctx, name, sx, sy, scale) {
    if (!ctx) return false;
    const sprite = getSprite(name);
    if (!sprite) return false;

    const sc = typeof scale === 'number' && isFinite(scale) ? scale : 1;
    const dw = sprite.w * sc;
    const dh = sprite.h * sc;

    // Treat anchor in [0..1] as normalized fraction, or > 1 as pixel offset
    const ax = Math.abs(sprite.anchorX) <= 1 ? sprite.anchorX * dw : sprite.anchorX * sc;
    const ay = Math.abs(sprite.anchorY) <= 1 ? sprite.anchorY * dh : sprite.anchorY * sc;

    ctx.drawImage(
      sprite.image,
      sprite.x,
      sprite.y,
      sprite.w,
      sprite.h,
      sx - ax,
      sy - ay,
      dw,
      dh
    );
    return true;
  }

  // ---------------------------------------------------------------------------
  // Tile Canvas & World-Locked CanvasPattern Helper
  // ---------------------------------------------------------------------------

  function getTileCanvas(name) {
    if (!name) return null;
    if (tileCanvasCache.has(name)) {
      return tileCanvasCache.get(name);
    }
    const gen = PROCEDURAL_GENERATORS[name];
    if (typeof gen === 'function') {
      const canvas = gen();
      if (canvas) {
        tileCanvasCache.set(name, canvas);
        return canvas;
      }
    }
    return null;
  }

  function getWorldPattern(ctx, name, offsetX, offsetY, zoom) {
    if (!ctx || !name) return null;
    const source = getTileCanvas(name) || getImage(name);
    if (!source) return null;

    let ctxMap = patternCache.get(ctx);
    if (!ctxMap) {
      ctxMap = new Map();
      patternCache.set(ctx, ctxMap);
    }

    let cached = ctxMap.get(name);
    if (!cached || cached.source !== source) {
      const pattern = ctx.createPattern(source, 'repeat');
      if (!pattern) return null;
      cached = { pattern, source };
      ctxMap.set(name, cached);
    }

    const pattern = cached.pattern;
    if (typeof pattern.setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
      const ox = typeof offsetX === 'number' && isFinite(offsetX) ? offsetX : 0;
      const oy = typeof offsetY === 'number' && isFinite(offsetY) ? offsetY : 0;
      const sc = typeof zoom === 'number' && isFinite(zoom) && zoom > 0 ? zoom : 1;
      pattern.setTransform(new DOMMatrix().translate(ox, oy).scale(sc));
    }

    return pattern;
  }

  // ---------------------------------------------------------------------------
  // Pre-Baked 64x64 Radial Glow Sprites & 256x128 Directional Beam Sprites
  // ---------------------------------------------------------------------------

  function parseHexColor(colorKey) {
    if (typeof colorKey !== 'string') return { r: 244, g: 246, b: 248 };
    const raw = colorKey.trim();
    const trimmed = raw.toLowerCase();
    const hex = GLOW_PRESETS[raw] || GLOW_PRESET_LOOKUP[trimmed] || trimmed;

    const m6 = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (m6) {
      const n = parseInt(m6[1], 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }
    const m3 = /^#?([0-9a-f]{3})$/i.exec(hex);
    if (m3) {
      const s = m3[1];
      return {
        r: parseInt(s[0] + s[0], 16),
        g: parseInt(s[1] + s[1], 16),
        b: parseInt(s[2] + s[2], 16)
      };
    }
    return { r: 244, g: 246, b: 248 };
  }

  function getGlowSprite(colorKey) {
    const key = typeof colorKey === 'string' ? colorKey.trim().toLowerCase() : 'white';
    if (glowCache.has(key)) {
      return glowCache.get(key);
    }

    const c = createCanvas(GLOW_SIZE, GLOW_SIZE);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const { r, g, b } = parseHexColor(key);

    // Slightly lifted hot core for realistic luminous light bloom
    const coreR = clampByte(r + (255 - r) * 0.45);
    const coreG = clampByte(g + (255 - g) * 0.45);
    const coreB = clampByte(b + (255 - b) * 0.45);

    const half = GLOW_SIZE * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(' + coreR + ', ' + coreG + ', ' + coreB + ', 0.95)');
    grad.addColorStop(0.28, 'rgba(' + r + ', ' + g + ', ' + b + ', 0.55)');
    grad.addColorStop(0.62, 'rgba(' + r + ', ' + g + ', ' + b + ', 0.16)');
    grad.addColorStop(1.0, 'rgba(' + r + ', ' + g + ', ' + b + ', 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);

    glowCache.set(key, c);
    return c;
  }

  /**
   * Returns a cached 256x128 directional trapezoidal/conical light beam sprite
   * (bright focused origin at left center tapering smoothly into a soft-edged
   * volumetric cone to the right) for headlight and flashlight rendering.
   */
  function getBeamSprite(colorKey) {
    const key = typeof colorKey === 'string' && colorKey.trim() ? colorKey.trim().toLowerCase() : 'warmbeam';
    if (beamCache.has(key)) {
      return beamCache.get(key);
    }

    const c = createCanvas(BEAM_WIDTH, BEAM_HEIGHT);
    if (!c) return null;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(BEAM_WIDTH, BEAM_HEIGHT);
    const data = img.data;
    const { r, g, b } = parseHexColor(key);

    // Lifted incandescent core tint near the emitter and central beam axis
    const coreR = clampByte(r + (255 - r) * 0.55);
    const coreG = clampByte(g + (255 - g) * 0.55);
    const coreB = clampByte(b + (255 - b) * 0.55);

    const cy = BEAM_HEIGHT * 0.5;
    const originX = 6;
    const invW = 1 / BEAM_WIDTH;

    for (let y = 0; y < BEAM_HEIGHT; y++) {
      const dy = Math.abs(y - cy);
      for (let x = 0; x < BEAM_WIDTH; x++) {
        const u = x * invW; // 0 (emitter left) -> 1 (far right)

        // Trapezoidal/conical envelope: focused 6px aperture at left expanding to 59px at right
        const coneHalf = 6 + u * 53;
        if (dy >= coneHalf) continue;

        const v = dy / coneHalf;
        const outerProfile = Math.pow(smoothstep(1 - v), 1.45);

        // Brighter inner filament core along the beam centerline
        const coreHalf = 3.2 + u * 23;
        const coreV = dy / coreHalf;
        const innerProfile = coreV < 1 ? Math.pow(smoothstep(1 - coreV), 1.85) : 0;

        // Soft rounded emitter lead-in at left edge so x=0 never clips harshly
        const leadIn = x < originX ? smoothstep(x / originX) : 1;

        // Smooth atmospheric longitudinal attenuation fading cleanly to 0 at u=1
        const longFade = Math.pow(1 - u, 1.75) * (0.42 + 0.58 * Math.exp(-u * 2.4));

        // Concentrated lamp-origin hotspot near (originX, cy)
        const distOrigin = Math.hypot((x - originX) * 0.65, dy);
        const hotspot = distOrigin < 16 ? Math.pow(smoothstep(1 - distOrigin / 16), 1.6) * 0.55 : 0;

        const alpha = Math.min(1, leadIn * longFade * (outerProfile * 0.58 + innerProfile * 0.46) + hotspot * leadIn);
        if (alpha <= 0.001) continue;

        // Blend core brightness toward lifted incandescent tint
        const coreMix = Math.min(1, innerProfile * (1 - u * 0.55) + hotspot);
        const idx = (y * BEAM_WIDTH + x) * 4;
        data[idx] = clampByte(r + (coreR - r) * coreMix);
        data[idx + 1] = clampByte(g + (coreG - g) * coreMix);
        data[idx + 2] = clampByte(b + (coreB - b) * coreMix);
        data[idx + 3] = clampByte(alpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
    beamCache.set(key, c);
    return c;
  }

  function hasTexture(name) {
    return (
      tileCanvasCache.has(name) ||
      Object.prototype.hasOwnProperty.call(PROCEDURAL_GENERATORS, name) ||
      Boolean(getImage(name))
    );
  }

  function clearCache() {
    tileCanvasCache.clear();
    externalTileSet.clear();
    glowCache.clear();
    beamCache.clear();
  }

  // ---------------------------------------------------------------------------
  // Public API Export
  // ---------------------------------------------------------------------------

  root.Leonida.Assets = {
    TILE_SIZE,
    HI_RES_TILE_SIZE,
    GLOW_SIZE,
    BEAM_WIDTH,
    BEAM_HEIGHT,
    PROCEDURAL_TEXTURES: Object.freeze(Object.keys(PROCEDURAL_GENERATORS)),
    GLOW_PRESETS,

    // External asset loader
    loadManifest,
    registerTexture,
    registerSpriteSheet,
    getImage,
    getSprite,
    drawSprite,

    // Seamless surface tiles & world-locked CanvasPattern
    getTileCanvas,
    getWorldPattern,

    // Pre-baked 64x64 radial glow sprites & 256x128 directional beam sprites
    getGlowSprite,
    getBeamSprite,

    // Utilities
    hasTexture,
    clearCache
  };
})(typeof window !== 'undefined' ? window : globalThis);
