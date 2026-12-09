window.Leonida = window.Leonida || {};

window.Leonida.Traffic = (function () {
  const World = window.Leonida.World;
  const Audio = window.Leonida.Audio;
  const { Vehicle, Character } = window.Leonida.Entities;

  const DEFAULT_WORLD_W = 6400;
  const DEFAULT_WORLD_H = 8000;
  const DEFAULT_ANCHOR_X = 4460;
  const DEFAULT_ANCHOR_Y = 4220;

  const SPAWN_MIN_DIST = 350;
  const SPAWN_MAX_DIST = 1100;
  const RECYCLE_MIN_DIST = 540;
  const RECYCLE_MAX_DIST = 1100;
  const OFF_SCREEN_RECYCLE_DIST = 940;
  const FAR_RECYCLE_DIST = 1280;
  const TARGET_NEARBY_PEDS = 24;

  let trafficTopUpTimer = 0;
  let pedTopUpTimer = 0;

  function getWorldBounds() {
    const w = (World && (World.WIDTH || World.SIZE)) || DEFAULT_WORLD_W;
    const h = (World && (World.HEIGHT || World.SIZE)) || DEFAULT_WORLD_H;
    return { w, h };
  }

  function syncEntityElevation(ent) {
    if (!ent || ent.isSeaplane) return;
    if (World && typeof World.getElevation === 'function') {
      const curZ = Number.isFinite(ent.z) ? ent.z : 0;
      const z = World.getElevation(ent.x, ent.y, curZ);
      if (Number.isFinite(z)) ent.z = z;
    }
  }

  // Vehicle roster pools (always guarded against Config.VEHICLES at runtime)
  const EXOTIC_POOL = ['ferrari', 'lamborghini', 'porsche', 'supercar'];
  const EVERYDAY_POOL = ['swift', 'corolla', 'fortuner', 'sedan', 'coupe', 'pickup'];
  const HEAVY_POOL = ['bus', 'semitruck', 'van'];
  const CORE_FALLBACK = ['sedan', 'coupe', 'pickup', 'van'];

  // Guaranteed showcase types across initial world spawns when present in Config.VEHICLES
  const ICONIC_SHOWCASE = [
    'ferrari', 'lamborghini', 'porsche',
    'swift', 'fortuner', 'corolla',
    'semitruck', 'bus'
  ];

  // Curated V16 (6400 x 8000) iconic parked vehicle spots across Leonida
  const CURATED_PARKED_SPOTS = [
    // Downtown Vice City (4460, 4220) — spaced >= 95u apart and >= 42u from i97_sb & int_ammunation door
    { x: 4488, y: 4202, type: 'supercar', angle: 0 },
    { x: 4380, y: 4195, type: 'coupe', angle: 0, color: '#ff4fa3' },
    { x: 4280, y: 4245, type: 'police', angle: 0 },
    { x: 4488, y: 4298, type: 'fortuner', angle: Math.PI * 0.5 },
    { x: 4500, y: 4080, type: 'ferrari', angle: Math.PI * 0.5 },
    { x: 4655, y: 4285, type: 'lamborghini', angle: Math.PI * 0.5 },
    { x: 4380, y: 4295, type: 'porsche', angle: 0 },

    // Vice Beach Ocean Drive (x = 5580, y = 3260..5400)
    { x: 5535, y: 3920, type: 'ferrari', angle: Math.PI * 0.5 },
    { x: 5535, y: 4280, type: 'lamborghini', angle: Math.PI * 0.5 },
    { x: 5535, y: 4640, type: 'porsche', angle: Math.PI * 0.5 },

    // VCIA Airport (x = 3560..4040, y = 4680..5260)
    { x: 3760, y: 4652, type: 'supercar', angle: 0 },
    { x: 3845, y: 4652, type: 'bus', angle: 0 },
    { x: 3930, y: 4652, type: 'sedan', angle: 0 },

    // Port Gellhorn (1850, 2550) & Gellhorn Raceway (2050, 3150)
    { x: 1898, y: 2514, type: 'semitruck', angle: 0 },
    { x: 1808, y: 2588, type: 'pickup', angle: Math.PI * 0.5 },
    { x: 2012, y: 3112, type: 'porsche', angle: 0 },

    // Ambrosia & Lake Leonida (3520, 2550)
    { x: 3482, y: 2514, type: 'fortuner', angle: 0 },
    { x: 3562, y: 2586, type: 'pickup', angle: Math.PI * 0.5 },

    // Mount Kalaga National Park (3450, 1220)
    { x: 3492, y: 1248, type: 'fortuner', angle: 0 },

    // Grassrivers & Hamlet (3750, 5750)
    { x: 3714, y: 5722, type: 'pickup', angle: 0 },

    // Gator Key (2720, 7120) & Key Lento (1920, 7040)
    { x: 2756, y: 7094, type: 'coupe', angle: 0 },
    { x: 2684, y: 7146, type: 'pickup', angle: Math.PI * 0.5 },
    { x: 1956, y: 7018, type: 'corolla', angle: 0 }
  ];

  // Regional V16 town & landmark parked vehicles (dynamically anchored to World.interiors / World.fastTravelPoints when present)
  const REGIONAL_V16_PARKED_SPOTS = [
    // Yorktown (NW Leonida / Port Gellhorn corridor)
    { match: /yorktown/i, x: 1995, y: 1685, dx: 44, dy: -36, type: 'pickup', angle: 0 },
    { match: /yorktown/i, x: 2055, y: 1735, dx: -48, dy: 42, type: 'corolla', angle: Math.PI * 0.5 },

    // Capri (West-Central Leonida)
    { match: /capri/i, x: 2210, y: 2475, dx: 46, dy: -38, type: 'coupe', angle: 0, color: '#38bdf8' },
    { match: /capri/i, x: 2275, y: 2510, dx: -44, dy: 44, type: 'swift', angle: Math.PI * 0.5 },

    // Waning Sands (Southwest Gulf Coast)
    { match: /waning\s*sands/i, x: 1995, y: 3840, dx: 48, dy: -36, type: 'sedan', angle: 0 },
    { match: /waning\s*sands/i, x: 2045, y: 3915, dx: -44, dy: 46, type: 'pickup', angle: Math.PI * 0.5 },

    // Hamlet (Southeast Grassrivers Headland / Overseas Hwy Gateway)
    { match: /hamlet/i, x: 4455, y: 6045, dx: 48, dy: -36, type: 'pickup', angle: 0 },
    { match: /hamlet/i, x: 4265, y: 6095, dx: -52, dy: 42, type: 'corolla', angle: Math.PI * 0.5 },

    // Key Lento outside Rusty Anchor Bar (int_rusty_anchor)
    { interiorId: 'int_rusty_anchor', match: /key\s*lento|rusty\s*anchor/i, x: 1855, y: 7175, dx: 42, dy: 28, type: 'pickup', angle: 0 },
    { interiorId: 'int_rusty_anchor', match: /key\s*lento|rusty\s*anchor/i, x: 1965, y: 7175, dx: -42, dy: 28, type: 'coupe', angle: 0, color: '#2ee6d6' },

    // Mount Kalaga Lookout (Northern Highlands)
    { match: /kalaga/i, x: 3575, y: 1168, dx: 54, dy: -46, type: 'fortuner', angle: 0 },
    { match: /kalaga/i, x: 3385, y: 1152, dx: -56, dy: -44, type: 'swift', angle: Math.PI * 0.5 }
  ];

  function getVehicleConfigs() {
    return (window.Leonida && window.Leonida.Config && window.Leonida.Config.VEHICLES) || {};
  }

  function hasVehicleType(type) {
    const cfgs = getVehicleConfigs();
    return Boolean(type && cfgs[type]);
  }

  function filterAvailableTypes(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (hasVehicleType(list[i])) out.push(list[i]);
    }
    return out;
  }

  function pickFrom(list, fallback) {
    if (list && list.length > 0) {
      return list[Math.floor(Math.random() * list.length)];
    }
    const availFallback = filterAvailableTypes(CORE_FALLBACK);
    if (availFallback.length > 0) {
      return availFallback[Math.floor(Math.random() * availFallback.length)];
    }
    return fallback || 'sedan';
  }

  function getTargetTrafficCount() {
    const { w, h } = getWorldBounds();
    return (w >= 5500 || h >= 5500) ? 34 : 26;
  }

  function getDistrictTag(x, y) {
    if (World && typeof World.getDistrict === 'function') {
      return String(World.getDistrict(x, y) || '').toUpperCase();
    }
    return '';
  }

  function isExoticDistrict(district) {
    return (
      district.indexOf('DOWNTOWN') !== -1 ||
      district.indexOf('OCEAN BEACH') !== -1 ||
      district.indexOf('OCEAN DRIVE') !== -1 ||
      district.indexOf('VICE BAY') !== -1 ||
      district.indexOf('VICE BEACH') !== -1 ||
      district.indexOf('STARFISH') !== -1 ||
      district.indexOf('GALLERIA') !== -1
    );
  }

  function isHeavyCorridor(lane, district) {
    const roadId = lane && lane.roadId ? String(lane.roadId).toLowerCase() : '';
    const laneId = lane && lane.id ? String(lane.id).toLowerCase() : '';
    if (
      roadId.indexOf('highway') !== -1 ||
      roadId.indexOf('expressway') !== -1 ||
      roadId.indexOf('turnpike') !== -1 ||
      roadId.indexOf('i97') !== -1 ||
      roadId.indexOf('i404') !== -1 ||
      roadId.indexOf('route') !== -1 ||
      roadId.indexOf('blvd') !== -1 ||
      roadId.indexOf('ocean_drive') !== -1 ||
      roadId.indexOf('central_ave') !== -1 ||
      laneId.indexOf('highway') !== -1 ||
      laneId.indexOf('i97') !== -1 ||
      laneId.indexOf('i404') !== -1
    ) {
      return true;
    }
    return (
      district.indexOf('EXPRESSWAY') !== -1 ||
      district.indexOf('TURNPIKE') !== -1 ||
      district.indexOf('HWY') !== -1 ||
      district.indexOf('PORT') !== -1 ||
      district.indexOf('GELLHORN') !== -1 ||
      district.indexOf('AMBROSIA') !== -1 ||
      district.indexOf('AIRPORT') !== -1 ||
      district.indexOf('VCIA') !== -1
    );
  }

  function pickTrafficType(index, lane, x, y) {
    const exotics = filterAvailableTypes(EXOTIC_POOL);
    const everyday = filterAvailableTypes(EVERYDAY_POOL);
    const heavy = filterAvailableTypes(HEAVY_POOL);
    const district = getDistrictTag(x, y);
    const roadId = lane && lane.roadId ? String(lane.roadId).toLowerCase() : '';
    const onHighway =
      roadId.indexOf('highway') !== -1 ||
      roadId.indexOf('turnpike') !== -1 ||
      roadId.indexOf('expressway') !== -1 ||
      roadId.indexOf('i97') !== -1 ||
      roadId.indexOf('i404') !== -1 ||
      district.indexOf('EXPRESSWAY') !== -1 ||
      district.indexOf('TURNPIKE') !== -1 ||
      district.indexOf('HWY') !== -1;

    const r = Math.random();

    if (isExoticDistrict(district)) {
      if (exotics.length > 0 && r < 0.36) return pickFrom(exotics);
      if (heavy.length > 0 && isHeavyCorridor(lane, district) && r < 0.50) return pickFrom(heavy);
      return pickFrom(everyday);
    }

    if (onHighway) {
      if (heavy.length > 0 && r < 0.30) return pickFrom(heavy);
      if (exotics.length > 0 && r < 0.46) return pickFrom(exotics);
      return pickFrom(everyday);
    }

    if (isHeavyCorridor(lane, district)) {
      if (heavy.length > 0 && r < 0.28) return pickFrom(heavy);
      if (exotics.length > 0 && r < 0.36) return pickFrom(exotics);
      return pickFrom(everyday);
    }

    if (exotics.length > 0 && r < 0.08) return pickFrom(exotics);
    if (heavy.length > 0 && r < 0.16) return pickFrom(heavy);
    return pickFrom(everyday);
  }

  function isPositionClear(x, y, vehicles, ignoreVehicle, minDist, radius) {
    const baseDist = minDist || 64;
    const selfRadius = typeof radius === 'number' && isFinite(radius)
      ? radius
      : (ignoreVehicle && typeof ignoreVehicle.radius === 'number'
        ? ignoreVehicle.radius
        : (ignoreVehicle ? Math.max(ignoreVehicle.length || 44, ignoreVehicle.width || 22) * 0.5 : 22));
    if (!Array.isArray(vehicles)) return true;
    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (!other || other === ignoreVehicle) continue;
      const otherRadius = typeof other.radius === 'number' && isFinite(other.radius)
        ? other.radius
        : Math.max(other.length || 44, other.width || 22) * 0.5;
      const requiredDist = Math.max(baseDist, selfRadius + otherRadius + 16);
      if (Math.hypot(other.x - x, other.y - y) < requiredDist) return false;
    }
    return true;
  }

  function isNpcSpotClear(x, y, npcs, ignoreNpc, minDist) {
    const r = minDist || 26;
    if (!Array.isArray(npcs)) return true;
    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === ignoreNpc || !other.alive) continue;
      if (Math.hypot(other.x - x, other.y - y) < r) return false;
    }
    return true;
  }

  function isSpawnableSpot(x, y, pad) {
    const { w: worldW, h: worldH } = getWorldBounds();
    const margin = Math.max(36, pad || 36);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (x < margin || x > worldW - margin || y < margin || y > worldH - margin) return false;
    if (World && typeof World.isWater === 'function' && World.isWater(x, y)) return false;
    if (World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(x, y, pad || 22)) return false;
    return true;
  }

  function isClearOfAllTrafficLanes(px, py, lanes, minDist) {
    if (!Array.isArray(lanes) || lanes.length === 0) return true;
    const minD = typeof minDist === 'number' ? minDist : 26;
    const minD2 = minD * minD;
    for (let k = 0; k < lanes.length; k++) {
      const l = lanes[k];
      if (!l) continue;
      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const len2 = dx * dx + dy * dy;
      let u = 0;
      if (len2 > 1e-6) {
        u = Math.max(0, Math.min(1, ((px - l.x1) * dx + (py - l.y1) * dy) / len2));
      }
      const cx = l.x1 + dx * u;
      const cy = l.y1 + dy * u;
      const dist2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
      if (dist2 < minD2) return false;
    }
    return true;
  }

  function findDrySpotNear(x, y, pad, vehicles, minClear, lanes, laneClearDist) {
    const p = pad || 22;
    const clearR = minClear || 54;
    const laneR = typeof laneClearDist === 'number' ? laneClearDist : 26;
    const checkLanes = Array.isArray(lanes) && lanes.length > 0;
    const valid = (cx, cy) =>
      isSpawnableSpot(cx, cy, p) &&
      (!checkLanes || isClearOfAllTrafficLanes(cx, cy, lanes, laneR)) &&
      isPositionClear(cx, cy, vehicles, null, clearR);

    if (valid(x, y)) {
      return { x, y };
    }
    const radii = [24, 48, 76, 108, 148, 188];
    for (let rIdx = 0; rIdx < radii.length; rIdx++) {
      const rad = radii[rIdx];
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const cx = x + Math.cos(ang) * rad;
        const cy = y + Math.sin(ang) * rad;
        if (valid(cx, cy)) {
          return { x: cx, y: cy };
        }
      }
    }
    return null;
  }

  function resolveRegionalAnchor(spec) {
    if (!spec) return { x: DEFAULT_ANCHOR_X, y: DEFAULT_ANCHOR_Y };
    if (spec.interiorId && World && Array.isArray(World.interiors)) {
      for (let i = 0; i < World.interiors.length; i++) {
        const inter = World.interiors[i];
        if (!inter || inter.id !== spec.interiorId) continue;
        const ix = Number(inter.x) || 0;
        const iy = Number(inter.y) || 0;
        const iw = Number(inter.w) || 120;
        const ih = Number(inter.h) || 100;
        let ax = ix + iw * 0.5;
        let ay = iy + ih + 38;
        if (Array.isArray(inter.doors) && inter.doors.length > 0) {
          const d = inter.doors[0];
          const midOff = (Number(d.offset) || 0) + (Number(d.width) || 40) * 0.5;
          if (d.side === 'n') { ax = ix + midOff; ay = iy - 42; }
          else if (d.side === 's') { ax = ix + midOff; ay = iy + ih + 42; }
          else if (d.side === 'w') { ax = ix - 42; ay = iy + midOff; }
          else if (d.side === 'e') { ax = ix + iw + 42; ay = iy + midOff; }
        }
        return { x: ax + (spec.dx || 0), y: ay + (spec.dy || 0) };
      }
    }
    if (spec.match && World && Array.isArray(World.fastTravelPoints)) {
      for (let i = 0; i < World.fastTravelPoints.length; i++) {
        const pt = World.fastTravelPoints[i];
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        const haystack = `${pt.id || ''} ${pt.name || ''} ${pt.region || ''}`;
        if (spec.match.test(haystack)) {
          return { x: pt.x + (spec.dx || 0), y: pt.y + (spec.dy || 0) };
        }
      }
    }
    return { x: spec.x, y: spec.y };
  }

  // Analytically sample a point on `lane` whose distance to (px, py) lies in [minDist, maxDist].
  // Works seamlessly even for 4,700-unit highways like I-97 and I-404.
  function sampleLaneInRing(lane, px, py, minDist, maxDist) {
    if (!lane) return null;
    const dx = lane.x2 - lane.x1;
    const dy = lane.y2 - lane.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return null;
    const len = Math.sqrt(lenSq);

    const tProj = ((px - lane.x1) * dx + (py - lane.y1) * dy) / lenSq;
    const projX = lane.x1 + dx * tProj;
    const projY = lane.y1 + dy * tProj;
    const perpSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
    const maxSq = maxDist * maxDist;
    if (perpSq > maxSq) return null;

    const outerHalf = Math.sqrt(maxSq - perpSq) / len;
    const tOuterMin = Math.max(0.03, tProj - outerHalf);
    const tOuterMax = Math.min(0.97, tProj + outerHalf);
    if (tOuterMin >= tOuterMax) return null;

    const minSq = minDist * minDist;
    const intervals = [];
    if (perpSq >= minSq) {
      intervals.push([tOuterMin, tOuterMax]);
    } else {
      const innerHalf = Math.sqrt(minSq - perpSq) / len;
      const tInnerMin = tProj - innerHalf;
      const tInnerMax = tProj + innerHalf;
      if (tOuterMin < tInnerMin) intervals.push([tOuterMin, Math.min(tOuterMax, tInnerMin)]);
      if (tInnerMax < tOuterMax) intervals.push([Math.max(tOuterMin, tInnerMax), tOuterMax]);
    }

    if (intervals.length === 0) return null;

    let totalSpan = 0;
    for (let i = 0; i < intervals.length; i++) {
      totalSpan += Math.max(0, intervals[i][1] - intervals[i][0]);
    }
    if (totalSpan <= 0.0001) return null;

    let pick = Math.random() * totalSpan;
    let t = intervals[0][0];
    for (let i = 0; i < intervals.length; i++) {
      const span = Math.max(0, intervals[i][1] - intervals[i][0]);
      if (pick <= span || i === intervals.length - 1) {
        t = intervals[i][0] + Math.min(span, pick);
        break;
      }
      pick -= span;
    }

    const x = lane.x1 + dx * t;
    const y = lane.y1 + dy * t;
    const dist = Math.hypot(x - px, y - py);
    if (dist < minDist - 5 || dist > maxDist + 5) return null;
    return { x, y, t, angle: Math.atan2(lane.vy, lane.vx) };
  }

  function findTrafficSpawnNear(px, py, lanes, vehicles, ignoreVehicle, minDist, maxDist) {
    if (!Array.isArray(lanes) || lanes.length === 0) return null;
    const lo = minDist || SPAWN_MIN_DIST;
    const hi = maxDist || SPAWN_MAX_DIST;

    // Collect candidate lanes whose segment passes within `hi` of (px, py)
    const nearby = [];
    for (let i = 0; i < lanes.length; i++) {
      const lane = lanes[i];
      if (!lane) continue;
      const { dist } = getLaneMetrics(px, py, lane);
      if (dist <= hi) {
        nearby.push(lane);
      }
    }
    if (nearby.length === 0) return null;

    const attempts = Math.min(36, Math.max(12, nearby.length * 3));
    for (let a = 0; a < attempts; a++) {
      const lane = nearby[Math.floor(Math.random() * nearby.length)];
      const sample = sampleLaneInRing(lane, px, py, lo, hi);
      if (!sample) continue;
      if (!isSpawnableSpot(sample.x, sample.y, 20)) continue;
      if (!isPositionClear(sample.x, sample.y, vehicles, ignoreVehicle, 72)) continue;
      return { lane, x: sample.x, y: sample.y, angle: sample.angle };
    }
    return null;
  }

  function findSidewalkSpotNear(px, py, lanes, npcs, ignoreNpc, minDist, maxDist) {
    const lo = minDist || SPAWN_MIN_DIST;
    const hi = maxDist || SPAWN_MAX_DIST;

    // 1. Prefer sidewalks parallel to nearby World.trafficLanes
    if (Array.isArray(lanes) && lanes.length > 0) {
      const nearby = [];
      for (let i = 0; i < lanes.length; i++) {
        const lane = lanes[i];
        if (!lane) continue;
        const { dist } = getLaneMetrics(px, py, lane);
        if (dist <= hi + 70) nearby.push(lane);
      }

      if (nearby.length > 0) {
        for (let a = 0; a < 24; a++) {
          const lane = nearby[Math.floor(Math.random() * nearby.length)];
          const sample = sampleLaneInRing(lane, px, py, lo, hi);
          if (!sample) continue;
          const rightX = -lane.vy;
          const rightY = lane.vx;
          const side = Math.random() < 0.5 ? 1 : -1;
          const offset = 46 + Math.random() * 20;
          const sx = sample.x + rightX * (offset * side);
          const sy = sample.y + rightY * (offset * side);
          const dist = Math.hypot(sx - px, sy - py);
          if (dist < lo || dist > hi) continue;
          if (!isSpawnableSpot(sx, sy, 14)) continue;
          if (!isNpcSpotClear(sx, sy, npcs, ignoreNpc, 28)) continue;
          return { x: sx, y: sy };
        }
      }
    }

    // 2. Fallback: dry ground ring around player (parks, trails, beaches, keys)
    for (let a = 0; a < 18; a++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = lo + Math.random() * (hi - lo);
      const sx = px + Math.cos(ang) * dist;
      const sy = py + Math.sin(ang) * dist;
      if (!isSpawnableSpot(sx, sy, 14)) continue;
      if (!isNpcSpotClear(sx, sy, npcs, ignoreNpc, 28)) continue;
      return { x: sx, y: sy };
    }

    return null;
  }

  function spawnParkedIconicVehicles(vehicles, lanes) {
    let spawned = 0;
    const activeLanes = Array.isArray(lanes) ? lanes : (World && World.trafficLanes) || [];

    // 1. Curated landmark parked vehicles across Vice City, Vice Beach, VCIA, Port Gellhorn, Ambrosia, Kalaga, Grassrivers & Keys
    for (let i = 0; i < CURATED_PARKED_SPOTS.length; i++) {
      const spec = CURATED_PARKED_SPOTS[i];
      const type = hasVehicleType(spec.type) ? spec.type : pickFrom(filterAvailableTypes(EVERYDAY_POOL));
      if (!hasVehicleType(type)) continue;

      const spot = findDrySpotNear(spec.x, spec.y, 22, vehicles, 54, activeLanes, 26);
      if (!spot) continue;
      if (World && typeof World.isWater === 'function' && World.isWater(spot.x, spot.y)) continue;
      if (World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(spot.x, spot.y, 22)) continue;
      if (!isClearOfAllTrafficLanes(spot.x, spot.y, activeLanes, 26)) continue;

      const v = new Vehicle(spot.x, spot.y, type, spec.angle || 0);
      if (spec.color) v.color = spec.color;
      v.isTraffic = false;
      v.isParked = true;
      syncEntityElevation(v);
      vehicles.push(v);
      spawned++;
    }

    // 2. Regional V16 town & landmark parked vehicles (Yorktown, Capri, Waning Sands, Hamlet, Key Lento / Rusty Anchor, Mount Kalaga Lookout)
    for (let i = 0; i < REGIONAL_V16_PARKED_SPOTS.length; i++) {
      const spec = REGIONAL_V16_PARKED_SPOTS[i];
      const type = hasVehicleType(spec.type) ? spec.type : pickFrom(filterAvailableTypes(EVERYDAY_POOL));
      if (!hasVehicleType(type)) continue;

      const anchor = resolveRegionalAnchor(spec);
      const spot = findDrySpotNear(anchor.x, anchor.y, 22, vehicles, 52, activeLanes, 26);
      if (!spot) continue;
      if (World && typeof World.isWater === 'function' && World.isWater(spot.x, spot.y)) continue;
      if (World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(spot.x, spot.y, 22)) continue;
      if (!isClearOfAllTrafficLanes(spot.x, spot.y, activeLanes, 26)) continue;

      const v = new Vehicle(spot.x, spot.y, type, spec.angle || 0);
      if (spec.color) v.color = spec.color;
      v.isTraffic = false;
      v.isParked = true;
      syncEntityElevation(v);
      vehicles.push(v);
      spawned++;
    }

    // 3. Additional curb-side parked cars distributed along dry lanes
    if (activeLanes.length === 0) return spawned;
    const extraTarget = 8;
    const maxAttempts = Math.max(activeLanes.length * 3, extraTarget * 4);
    let extraSpawned = 0;

    for (let i = 0; i < maxAttempts && extraSpawned < extraTarget; i++) {
      const lane = activeLanes[i % activeLanes.length];
      const t = 0.14 + (((i * 0.37) + 0.11) % 0.72);
      const lx = lane.x1 + (lane.x2 - lane.x1) * t;
      const ly = lane.y1 + (lane.y2 - lane.y1) * t;
      const rightX = -lane.vy;
      const rightY = lane.vx;
      const side = 1;
      const px = lx + rightX * (44 * side);
      const py = ly + rightY * (44 * side);

      if (!isSpawnableSpot(px, py, 22)) continue;
      if (!isClearOfAllTrafficLanes(px, py, activeLanes, 26)) continue;
      if (!isPositionClear(px, py, vehicles, null, 58)) continue;

      const angle = Math.atan2(lane.vy, lane.vx);
      const type = pickTrafficType(i, lane, px, py);
      if (!hasVehicleType(type)) continue;

      const v = new Vehicle(px, py, type, angle);
      v.isTraffic = false;
      v.isParked = true;
      syncEntityElevation(v);
      vehicles.push(v);
      extraSpawned++;
      spawned++;
    }

    return spawned;
  }

  function getInitialAnchor() {
    const g = window.Leonida && window.Leonida.Main && window.Leonida.Main.game;
    if (g && g.player && Number.isFinite(g.player.x) && Number.isFinite(g.player.y)) {
      return { x: g.player.x, y: g.player.y };
    }
    return { x: DEFAULT_ANCHOR_X, y: DEFAULT_ANCHOR_Y };
  }

  function spawnInitialTraffic(vehicles) {
    const lanes = World && World.trafficLanes;
    if (!lanes || lanes.length === 0) return;

    const anchor = getInitialAnchor();
    const maxTraffic = getTargetTrafficCount();
    const nearQuota = Math.min(maxTraffic, Math.round(maxTraffic * 0.7));
    const perLane = Math.max(1, Math.ceil(maxTraffic / lanes.length));
    const availableShowcase = filterAvailableTypes(ICONIC_SHOWCASE);
    let exoticCount = 0;
    const maxInitialExotics = 8;

    for (let i = 0; i < maxTraffic; i++) {
      let lane = null;
      let x = 0;
      let y = 0;
      let angle = 0;

      // Bias initial traffic within 350..1100 of player spawn so Downtown Vice City feels immediately alive
      if (i < nearQuota) {
        const nearSpot = findTrafficSpawnNear(anchor.x, anchor.y, lanes, vehicles, null, SPAWN_MIN_DIST, SPAWN_MAX_DIST);
        if (nearSpot) {
          lane = nearSpot.lane;
          x = nearSpot.x;
          y = nearSpot.y;
          angle = nearSpot.angle;
        }
      }

      // Fallback / statewide spread across lanes (always verifying dry land!)
      if (!lane) {
        for (let attempt = 0; attempt < 10; attempt++) {
          const candLane = lanes[(i + attempt * 3) % lanes.length];
          const slot = Math.floor(i / lanes.length);
          const t = Math.max(0.06, Math.min(0.92, ((slot + 0.22 + Math.random() * 0.5) / perLane + attempt * 0.09) % 0.88 + 0.06));
          const cx = candLane.x1 + (candLane.x2 - candLane.x1) * t;
          const cy = candLane.y1 + (candLane.y2 - candLane.y1) * t;
          if (!isSpawnableSpot(cx, cy, 20)) continue;
          if (!isPositionClear(cx, cy, vehicles, null, 74)) continue;
          lane = candLane;
          x = cx;
          y = cy;
          angle = Math.atan2(candLane.vy, candLane.vx);
          break;
        }
      }

      if (!lane) continue;

      let type;
      // Guarantee every available new iconic vehicle spawns in the initial world mix
      if (i < availableShowcase.length) {
        type = availableShowcase[i];
      } else {
        type = pickTrafficType(i, lane, x, y);
      }

      if (EXOTIC_POOL.indexOf(type) !== -1) {
        if (exoticCount >= maxInitialExotics && i >= availableShowcase.length) {
          type = pickFrom(filterAvailableTypes(EVERYDAY_POOL));
        } else {
          exoticCount++;
        }
      }

      if (!hasVehicleType(type)) {
        type = pickFrom(filterAvailableTypes(CORE_FALLBACK));
      }

      const v = new Vehicle(x, y, type, angle);
      v.isTraffic = true;
      v.trafficLane = lane;
      syncEntityElevation(v);
      vehicles.push(v);
    }

    spawnParkedIconicVehicles(vehicles, lanes);
  }

  function recycleTrafficVehicleToSpot(v, spot) {
    v.trafficLane = spot.lane;
    v.x = spot.x;
    v.y = spot.y;
    v.z = 0;
    v.vz = 0;
    v.airborne = false;
    syncEntityElevation(v);
    v.angle = spot.angle;
    v.vx = spot.lane.vx * 48;
    v.vy = spot.lane.vy * 48;
    v.tirePopped = false;
    v.angularVel = 0;
    v.spinoutTimer = 0;
    v.hp = v.maxHp;
    v.smokeTimer = 0;
    v._smokeFxTimer = 0;
    v.fireTimer = 0;
    v._fireFxTimer = 0;
    if ('partsLost' in v) v.partsLost = 0;
    resetTrafficAIState(v);
  }

  // =========================================================================
  // FAIR AI POLICE PURSUIT SPEED CAP (NO RUBBER-BANDING)
  // =========================================================================

  function capPoliceCruiserSpeed(v, wantedLevel) {
    if (!v || !v.isPolice || v.destroyed) return;
    const star = typeof wantedLevel === 'number' ? wantedLevel : 0;
    if (star <= 0) return;
    const baseMax = Math.min(v.maxSpeed || 238, 238);
    // ~88% of 238 (~210 u/s) at 1-2 stars, ~232 u/s at 3+ stars
    const chaseCap = star <= 2
      ? Math.min(210, baseMax * 0.88)
      : Math.min(232, baseMax * 0.975);
    const spd = Math.hypot(v.vx || 0, v.vy || 0);
    if (spd > chaseCap && spd > 0.001) {
      const scale = chaseCap / spd;
      v.vx *= scale;
      v.vy *= scale;
    }
  }

  // =========================================================================
  // CLOSED-LOOP TRACK UTILITIES (GROUND FREIGHT TRAIN)
  // =========================================================================

  function buildTrackLoop(waypoints) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return null;
    const n = waypoints.length;
    const segLens = new Array(n);
    const cumDist = new Array(n + 1);
    cumDist[0] = 0;
    let total = 0;

    for (let i = 0; i < n; i++) {
      const a = waypoints[i];
      const b = waypoints[(i + 1) % n];
      const len = Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
      segLens[i] = len;
      total += len;
      cumDist[i + 1] = total;
    }

    if (total <= 1) return null;
    return {
      source: waypoints,
      points: waypoints,
      segLens,
      cumDist,
      totalLength: total
    };
  }

  function sampleTrackAtDist(loop, dist) {
    if (!loop || loop.totalLength <= 0) return { x: 0, y: 0, angle: 0 };
    const total = loop.totalLength;
    let d = ((dist % total) + total) % total;
    const pts = loop.points;
    const n = pts.length;

    // Binary search for segment containing distance d
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (loop.cumDist[mid] <= d) lo = mid;
      else hi = mid - 1;
    }

    const segIdx = lo;
    const segLen = loop.segLens[segIdx] || 1;
    const localT = Math.max(0, Math.min(1, (d - loop.cumDist[segIdx]) / segLen));
    const a = pts[segIdx];
    const b = pts[(segIdx + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;

    return {
      x: a.x + dx * localT,
      y: a.y + dy * localT,
      angle: Math.atan2(dy, dx)
    };
  }

  // =========================================================================
  // LIVE GROUND FREIGHT TRAIN (Traffic.train / Traffic.getTrain())
  // =========================================================================

  const TRAIN_CAR_SPECS = [
    { kind: 'loco', color: '#dc2626', length: 68, width: 26 },
    { kind: 'boxcar', color: '#b45309', length: 66, width: 24 },
    { kind: 'tanker', color: '#334155', length: 66, width: 24 },
    { kind: 'flatbed', color: '#1d4ed8', length: 66, width: 24 },
    { kind: 'container', color: '#15803d', length: 66, width: 24 }
  ];
  const TRAIN_CAR_SPACING = 78;

  let cachedTrainLoop = null;

  const train = {
    active: false,
    dist: 0,
    speed: 155,
    carSpacing: TRAIN_CAR_SPACING,
    hornCooldown: 0,
    cars: TRAIN_CAR_SPECS.map((spec) => ({
      x: 0,
      y: 0,
      z: 0,
      angle: 0,
      kind: spec.kind,
      color: spec.color,
      length: spec.length,
      width: spec.width
    }))
  };

  function ensureTrainLoop() {
    const rawTrack = World && World.trainTrack;
    if (!Array.isArray(rawTrack) || rawTrack.length < 2) {
      cachedTrainLoop = null;
      train.active = false;
      return null;
    }
    if (!cachedTrainLoop || cachedTrainLoop.source !== rawTrack) {
      cachedTrainLoop = buildTrackLoop(rawTrack);
      train.active = Boolean(cachedTrainLoop);
      if (cachedTrainLoop) {
        syncTrainCars(cachedTrainLoop);
      }
    }
    return cachedTrainLoop;
  }

  function syncTrainCars(loop) {
    for (let i = 0; i < train.cars.length; i++) {
      const sample = sampleTrackAtDist(loop, train.dist - i * TRAIN_CAR_SPACING);
      const car = train.cars[i];
      car.x = sample.x;
      car.y = sample.y;
      car.z = (World && typeof World.getElevation === 'function')
        ? World.getElevation(sample.x, sample.y, car.z || 0)
        : 0;
      car.angle = sample.angle;
    }
  }

  function updateTrain(dt, vehicles, worldEffects, px, py) {
    const hasPlayerPos = typeof px === 'number' && Number.isFinite(px) && typeof py === 'number' && Number.isFinite(py);
    const loop = ensureTrainLoop();
    if (!loop) return train;

    train.active = true;
    train.speed = 155;
    train.dist = (train.dist + train.speed * dt) % loop.totalLength;
    syncTrainCars(loop);

    // Sound train horn when approaching any level crossing (throttled every 8s)
    if (train.hornCooldown > 0) {
      train.hornCooldown = Math.max(0, train.hornCooldown - dt);
    }
    const crossings = World && World.trainCrossings;
    if (train.hornCooldown <= 0 && Array.isArray(crossings) && crossings.length > 0) {
      const loco = train.cars[0];
      for (let i = 0; i < crossings.length; i++) {
        const cr = crossings[i];
        if (!cr) continue;
        if (Math.hypot(loco.x - cr.x, loco.y - cr.y) <= 240) {
          const playerNearHorn = !hasPlayerPos || Math.hypot(loco.x - px, loco.y - py) < 750;
          if (playerNearHorn && Audio && typeof Audio.playTrainHorn === 'function') {
            Audio.playTrainHorn();
          }
          train.hornCooldown = 8.0;
          break;
        }
      }
    }

    // Push / blast away any vehicle caught on the active train locomotive or freight cars
    if (Array.isArray(vehicles) && vehicles.length > 0) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v || (v.isSeaplane && (v.z || 0) > 16)) continue;
        if (v._trainHitCd > 0) {
          v._trainHitCd = Math.max(0, v._trainHitCd - dt);
        }

        const vRad = v.radius || 20;
        for (let c = 0; c < train.cars.length; c++) {
          const car = train.cars[c];
          const dx = v.x - car.x;
          const dy = v.y - car.y;
          const fwdX = Math.cos(car.angle);
          const fwdY = Math.sin(car.angle);
          const rightX = -fwdY;
          const rightY = fwdX;

          const along = dx * fwdX + dy * fwdY;
          const across = dx * rightX + dy * rightY;
          const halfLen = (car.length || 66) * 0.5 + vRad * 0.65;
          const halfWid = (car.width || 24) * 0.5 + vRad * 0.85;

          if (Math.abs(along) < halfLen && Math.abs(across) < halfWid) {
            // Blast perpendicular to the rails so the vehicle is thrown clear of the train
            const side = across >= 0 ? 1 : -1;
            const pushDist = (halfWid - Math.abs(across)) + 16;
            const nx = rightX * side;
            const ny = rightY * side;

            v.x += nx * pushDist;
            v.y += ny * pushDist;
            v.vx = nx * 340 + fwdX * (train.speed * 0.65);
            v.vy = ny * 340 + fwdY * (train.speed * 0.65);
            v.angularVel = (v.angularVel || 0) + side * 6.5;

            if (!v._trainHitCd || v._trainHitCd <= 0) {
              v._trainHitCd = 0.45;
              const playerNearImpact = !hasPlayerPos || Math.hypot(v.x - px, v.y - py) < 560;
              if (playerNearImpact) {
                if (!v.destroyed && typeof v.damage === 'function') {
                  v.damage(c === 0 ? 45 : 30, worldEffects);
                }
                if (worldEffects && typeof worldEffects.spawnParticles === 'function') {
                  worldEffects.spawnParticles(v.x, v.y, 14, '#fb923c', 10, 150);
                }
                if (Audio && typeof Audio.playCollision === 'function') {
                  Audio.playCollision(1.0);
                }
              }
            }
            break;
          }
        }
      }
    }

    return train;
  }

  function getTrain() {
    ensureTrainLoop();
    return train;
  }

  // =========================================================================
  // COLLISIONS & TRAFFIC LANE FLOW
  // =========================================================================

  function resolveAllVehicleCollisions(vehicles, worldEffects) {
    let count = 0;
    for (let i = 0; i < vehicles.length; i++) {
      const a = vehicles[i];
      for (let j = i + 1; j < vehicles.length; j++) {
        const b = vehicles[j];
        if (Vehicle.resolveCollision(a, b, worldEffects)) {
          count++;
        }
      }
    }
    return count;
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function resetTrafficAIState(v) {
    if (!v) return;
    v._stuckTimer = 0;
    v._unstuckTimer = 0;
    v._unstuckSteer = 0;
    v._avoidOffset = 0;
    v._avoidTargetOffset = 0;
    v._avoidTimer = 0;
    v._laneBlockTimer = 0;
    v._blockedTimer = 0;
    v._yieldTimer = 0;
    v._hornCooldown = 0;
    v._panicTimer = 0;
    v._turnCooldown = 0;
    v._pendingTurnLane = null;
    v._pendingTurnPoint = null;
    v._checkedConnKey = null;
    v._sirenYieldOffset = 0;
    v._lastPosX = v.x;
    v._lastPosY = v.y;
  }

  function isWorldObstacle(x, y, radius) {
    const { w: worldW, h: worldH } = getWorldBounds();
    const pad = typeof radius === 'number' ? radius : 16;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
    if (x < pad + 12 || x > worldW - pad - 12 || y < pad + 12 || y > worldH - pad - 12) return true;
    if (World && typeof World.isWater === 'function' && World.isWater(x, y)) return true;
    if (World && typeof World.isBlocked === 'function' && World.isBlocked(x, y, pad)) return true;
    if (World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(x, y, pad)) return true;
    return false;
  }

  function getLaneMetrics(px, py, lane) {
    const dx = lane.x2 - lane.x1;
    const dy = lane.y2 - lane.y1;
    const lenSq = dx * dx + dy * dy || 1;
    const len = Math.sqrt(lenSq);
    const proj = ((px - lane.x1) * dx + (py - lane.y1) * dy) / lenSq;
    const clampedT = Math.max(0, Math.min(1, proj));
    const cx = lane.x1 + dx * clampedT;
    const cy = lane.y1 + dy * clampedT;
    const dist = Math.hypot(px - cx, py - cy);
    const runway = (lane.x2 - px) * lane.vx + (lane.y2 - py) * lane.vy;
    const rightX = -lane.vy;
    const rightY = lane.vx;
    const lateralErr = (px - lane.x1) * rightX + (py - lane.y1) * rightY;
    return { dist, runway, t: clampedT, cx, cy, len, lateralErr };
  }

  // Cast 3 lightweight forward avoidance whiskers (center, front-left, front-right)
  // against buildings, map bounds, and water.
  function castAvoidanceWhiskers(v, spd) {
    const centerLen = clamp(40 + spd * 0.34, 42, 92);
    const sideLen = clamp(34 + spd * 0.22, 34, 66);
    const probeRad = Math.max(10, (v.radius || 18) * 0.56);
    const ang = v.angle || 0;
    const rays = [
      { a: ang, len: centerLen },
      { a: ang - 0.34, len: sideLen },
      { a: ang + 0.34, len: sideLen }
    ];
    const fracs = [0.36, 0.68, 1.0];
    const clears = [1, 1, 1];
    let centerHitDist = Infinity;

    for (let r = 0; r < 3; r++) {
      const cosA = Math.cos(rays[r].a);
      const sinA = Math.sin(rays[r].a);
      const rayLen = rays[r].len;
      for (let f = 0; f < fracs.length; f++) {
        const d = rayLen * fracs[f];
        const px = v.x + cosA * d;
        const py = v.y + sinA * d;
        if (isWorldObstacle(px, py, probeRad)) {
          clears[r] = fracs[f] * 0.85;
          if (r === 0) centerHitDist = d;
          break;
        }
      }
    }

    return {
      centerClear: clears[0],
      leftClear: clears[1],
      rightClear: clears[2],
      centerHit: clears[0] < 1,
      centerHitDist
    };
  }

  // Check if a lateral swerve/overtake offset (+/- 24 units) along `lane` is clear
  // of buildings, water, and oncoming/blocking vehicles.
  function isLateralOffsetClear(v, lane, targetOffset, vehicles, ignoreBlocker) {
    const rightX = -lane.vy;
    const rightY = lane.vx;
    const checkRad = Math.max(13, (v.radius || 18) * 0.78);
    const projDist = (v.x - lane.x1) * lane.vx + (v.y - lane.y1) * lane.vy;
    const baseX = lane.x1 + lane.vx * projDist + rightX * targetOffset;
    const baseY = lane.y1 + lane.vy * projDist + rightY * targetOffset;

    const steps = [18, 56, 98];
    for (let s = 0; s < steps.length; s++) {
      const tx = baseX + lane.vx * steps[s];
      const ty = baseY + lane.vy * steps[s];
      if (isWorldObstacle(tx, ty, checkRad)) {
        return false;
      }
    }

    if (Array.isArray(vehicles)) {
      for (let j = 0; j < vehicles.length; j++) {
        const other = vehicles[j];
        if (!other || other === v || other === ignoreBlocker) continue;
        const dx = other.x - baseX;
        const dy = other.y - baseY;
        const along = dx * lane.vx + dy * lane.vy;
        const across = Math.abs(dx * rightX + dy * rightY);
        const minLat = ((v.radius || 18) + (other.radius || 18)) * 0.78;
        if (along > -24 && along < 135 && across < minLat) {
          return false;
        }
      }
    }

    return true;
  }

  // Dynamically re-acquire the nearest compatible dry traffic lane when displaced
  // off-lane (|lateralErr| > 75) or after a 3-point reverse unstuck maneuver.
  function findNearestCompatibleLane(v, lanes, currentLane, preferDifferent) {
    if (!Array.isArray(lanes) || lanes.length === 0) return currentLane;
    const vFwdX = Math.cos(v.angle || 0);
    const vFwdY = Math.sin(v.angle || 0);
    let bestLane = null;
    let bestScore = Infinity;

    for (let i = 0; i < lanes.length; i++) {
      const cand = lanes[i];
      if (!cand) continue;
      const m = getLaneMetrics(v.x, v.y, cand);
      if (m.runway < 85) continue;
      if (isWorldObstacle(m.cx, m.cy, 15)) continue;
      const align = vFwdX * cand.vx + vFwdY * cand.vy;
      let score = m.dist + (1 - align) * 46;
      if (preferDifferent && cand === currentLane) score += 36;
      if (score < bestScore) {
        bestScore = score;
        bestLane = cand;
      }
    }

    return bestLane || currentLane;
  }

  // Smoothly transition a traffic car near a lane endpoint onto an intersecting
  // perpendicular lane or the opposite return lane without ever teleporting it.
  function findLaneById(lanes, id) {
    if (!id || !Array.isArray(lanes)) return null;
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i] && lanes[i].id === id) return lanes[i];
    }
    return null;
  }

  function findContinuationLane(v, currentLane, lanes) {
    if (currentLane && Array.isArray(currentLane.connections) && currentLane.connections.length > 0) {
      let bestConnLane = null;
      let bestConnDist = 220;
      for (let c = 0; c < currentLane.connections.length; c++) {
        const conn = currentLane.connections[c];
        if (!conn || !conn.to) continue;
        const distToConn = Math.hypot(v.x - conn.x, v.y - conn.y);
        if (distToConn < bestConnDist) {
          const target = findLaneById(lanes, conn.to);
          if (target && target !== currentLane) {
            const { runway } = getLaneMetrics(v.x, v.y, target);
            const targetLen = Math.hypot(target.x2 - target.x1, target.y2 - target.y1);
            if (runway > Math.min(45, targetLen * 0.6)) {
              bestConnDist = distToConn;
              bestConnLane = target;
            }
          }
        }
      }
      if (bestConnLane) return bestConnLane;
    }

    let bestPerp = null;
    let bestPerpDist = 185;
    let bestOpposite = null;
    let bestOppositeDist = Infinity;
    let bestFallback = null;
    let bestFallbackDist = Infinity;

    for (let i = 0; i < lanes.length; i++) {
      const candidate = lanes[i];
      if (candidate === currentLane) continue;

      const { dist, runway } = getLaneMetrics(v.x, v.y, candidate);
      if (runway < 120) continue;

      const dot = candidate.vx * currentLane.vx + candidate.vy * currentLane.vy;

      // 1. Prefer nearby intersecting/perpendicular lane with good runway ahead
      if (Math.abs(dot) < 0.2 && runway > 180 && dist < bestPerpDist) {
        bestPerpDist = dist;
        bestPerp = candidate;
      }

      // 2. Otherwise smoothly U-turn onto the parallel opposite lane
      if (dot < -0.5 && runway > 160 && dist < bestOppositeDist) {
        bestOppositeDist = dist;
        bestOpposite = candidate;
      }

      // 3. Last-resort closest continuing lane
      if (dist < bestFallbackDist) {
        bestFallbackDist = dist;
        bestFallback = candidate;
      }
    }

    return bestPerp || bestOpposite || bestFallback || currentLane;
  }

  // Locate an upcoming intersection box along the current lane (within 15..112 units ahead).
  function findUpcomingIntersection(v, lane) {
    if (!lane) return null;
    let bestPt = null;
    let bestAlong = Infinity;

    if (Array.isArray(lane.connections) && lane.connections.length > 0) {
      for (let c = 0; c < lane.connections.length; c++) {
        const conn = lane.connections[c];
        if (!conn) continue;
        const dx = conn.x - v.x;
        const dy = conn.y - v.y;
        const along = dx * lane.vx + dy * lane.vy;
        const across = Math.abs(dx * (-lane.vy) + dy * lane.vx);
        if (along > 12 && along < 112 && across < 56 && along < bestAlong) {
          bestAlong = along;
          bestPt = { x: conn.x, y: conn.y, along };
        }
      }
    }

    const endAlong = (lane.x2 - v.x) * lane.vx + (lane.y2 - v.y) * lane.vy;
    if (endAlong > 12 && endAlong < 105 && endAlong < bestAlong) {
      bestPt = { x: lane.x2, y: lane.y2, along: endAlong };
    }

    return bestPt;
  }

  const NEAR_MISS_BARKS = [
    "Watch where you're driving!",
    "Hey! I'm walking here!",
    "Are you crazy?!"
  ];

  function updatePedestrianPopulation(dt, npcList, px, py, lanes, vehicles) {
    if (!Array.isArray(npcList)) return;

    // Collect fast-moving vehicles near the player once for pedestrian near-miss callouts
    const fastNearbyCars = [];
    if (Array.isArray(vehicles)) {
      for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
        const v = vehicles[vIdx];
        if (!v || v.destroyed || (v.isSeaplane && (v.z || 0) > 12)) continue;
        if (Math.hypot(v.x - px, v.y - py) > 440) continue;
        const spd = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
        if (spd > 45) {
          fastNearbyCars.push(v);
        }
      }
    }

    let ambientCivCount = 0;
    let recycledThisFrame = 0;

    // Recycle dead non-mission NPC slots from npcList WITHOUT touching Combat.state.downedBodies
    // so persistent bodies stay on the ground for their full 90s lifetime.
    for (let i = npcList.length - 1; i >= 0; i--) {
      const npc = npcList[i];
      if (!npc) {
        npcList.splice(i, 1);
        continue;
      }
      if (!npc.alive && !npc.missionTag && !npc.isBrian && !npc.isPlayer && npc.role !== 'player') {
        if (!npc._bodySpawned && window.Leonida.Combat && typeof window.Leonida.Combat.addDownedBody === 'function') {
          window.Leonida.Combat.addDownedBody(npc);
        }
        npcList.splice(i, 1);
      }
    }

    for (let i = 0; i < npcList.length; i++) {
      const npc = npcList[i];
      if (!npc || npc.vehicle) continue;

      const isAmbientCiv = npc.role === 'civilian' && !npc.missionTag && !npc.isBrian && npc.alive;
      if (isAmbientCiv) {
        ambientCivCount++;
        const dist = Math.hypot(npc.x - px, npc.y - py);
        const inWater = World && typeof World.isWater === 'function' && World.isWater(npc.x, npc.y);

        // Vehicle near-miss / bump vocal reaction
        if (
          dist < 360 &&
          fastNearbyCars.length > 0 &&
          (npc._nearMissCooldown || 0) <= 0 &&
          (npc.speechCooldown || 0) <= 0 &&
          typeof npc.say === 'function'
        ) {
          for (let c = 0; c < fastNearbyCars.length; c++) {
            const car = fastNearbyCars[c];
            const nearDist = (car.radius || 20) + (npc.radius || 10) + 28;
            if (Math.hypot(car.x - npc.x, car.y - npc.y) <= nearDist) {
              npc._nearMissCooldown = 4.2;
              const line = NEAR_MISS_BARKS[Math.floor(Math.random() * NEAR_MISS_BARKS.length)];
              npc.say(line, 2.3, { cooldown: 4.5, playerPos: { x: px, y: py }, priority: 'normal' });
              break;
            }
          }
        }

        if ((dist > FAR_RECYCLE_DIST || inWater) && recycledThisFrame < 3) {
          const spot =
            findSidewalkSpotNear(px, py, lanes, npcList, npc, 480, RECYCLE_MAX_DIST) ||
            findSidewalkSpotNear(px, py, lanes, npcList, npc, SPAWN_MIN_DIST, SPAWN_MAX_DIST);
          if (spot) {
            npc.x = spot.x;
            npc.y = spot.y;
            npc.z = 0;
            npc.vx = 0;
            npc.vy = 0;
            if (npc.state === 'flee' && dist > FAR_RECYCLE_DIST) {
              npc.state = 'wander';
            }
            syncEntityElevation(npc);
            recycledThisFrame++;
          }
        }
      }

      // Keep elevation synced on all on-foot NPCs
      if (World && typeof World.getElevation === 'function') {
        if (typeof npc.syncElevation === 'function') {
          npc.syncElevation(dt);
        } else {
          syncEntityElevation(npc);
        }
      }
    }

    // Top up ambient pedestrians on dry sidewalks within 350..1100 of player
    pedTopUpTimer += dt;
    if (pedTopUpTimer >= 1.2 && ambientCivCount < TARGET_NEARBY_PEDS && typeof Character === 'function') {
      pedTopUpTimer = 0;
      const toSpawn = Math.min(3, TARGET_NEARBY_PEDS - ambientCivCount);
      for (let s = 0; s < toSpawn; s++) {
        const spot =
          findSidewalkSpotNear(px, py, lanes, npcList, null, 420, SPAWN_MAX_DIST) ||
          findSidewalkSpotNear(px, py, lanes, npcList, null, SPAWN_MIN_DIST, SPAWN_MAX_DIST);
        if (!spot) break;
        const ped = new Character(spot.x, spot.y, 'civilian');
        syncEntityElevation(ped);
        npcList.push(ped);
      }
    }
  }

  function update(dt, vehicles, player, worldEffects, npcs) {
    const px = player && player.vehicle ? player.vehicle.x : (player ? player.x : DEFAULT_ANCHOR_X);
    const py = player && player.vehicle ? player.vehicle.y : (player ? player.y : DEFAULT_ANCHOR_Y);
    const lanes = (World && World.trafficLanes) || [];
    const dangerEvents = worldEffects && worldEffects.state && worldEffects.state.dangerEvents
      ? worldEffects.state.dangerEvents
      : null;
    const wantedLevel = worldEffects
      ? (typeof worldEffects.wantedLevel === 'number'
        ? worldEffects.wantedLevel
        : (worldEffects.state && typeof worldEffects.state.wantedLevel === 'number' ? worldEffects.state.wantedLevel : 0))
      : 0;

    let activeTrafficCount = 0;
    let recycledCarsThisFrame = 0;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v) continue;

      // Enforce fair AI police pursuit speed cap (no rubber-banding)
      if (v.isPolice && v.driver !== player && !v.destroyed && wantedLevel > 0) {
        capPoliceCruiserSpeed(v, wantedLevel);
      }

      // Tick burning countdown on unmanned parked / idle vehicles so they still detonate
      if (v.burning && !v.destroyed && !v.driver) {
        if (v.isTraffic) {
          const spd = v.getSpeed();
          v.updatePhysics(dt, spd > 10 ? -0.9 : 0, 0, false, worldEffects);
          continue;
        }
        const activePoliceChase = v.isPolice && wantedLevel > 0;
        if (!activePoliceChase) {
          v.updatePhysics(dt, 0, 0, false, worldEffects);
        }
        continue;
      }

      if (!v.isTraffic || v.driver || v.destroyed || v.burning || !v.trafficLane) {
        if (!v.driver && !v.isSeaplane) {
          syncEntityElevation(v);
        }
        continue;
      }

      activeTrafficCount++;

      // Recycle far-away off-screen traffic cars into the 350..1100 ring around the player
      // so every region across the 6400 x 8000 map stays alive without popping on screen.
      const distToPlayer = Math.hypot(v.x - px, v.y - py);
      if (distToPlayer > FAR_RECYCLE_DIST && recycledCarsThisFrame < 2 && lanes.length > 0) {
        const spot =
          findTrafficSpawnNear(px, py, lanes, vehicles, v, RECYCLE_MIN_DIST, RECYCLE_MAX_DIST) ||
          findTrafficSpawnNear(px, py, lanes, vehicles, v, SPAWN_MIN_DIST, SPAWN_MAX_DIST);
        if (spot) {
          recycleTrafficVehicleToSpot(v, spot);
          recycledCarsThisFrame++;
          continue;
        }
      }

      // Tick AI cooldown timers
      if (v._turnCooldown > 0) v._turnCooldown = Math.max(0, v._turnCooldown - dt);
      if (v._hornCooldown > 0) v._hornCooldown = Math.max(0, v._hornCooldown - dt);
      if (v._panicTimer > 0) v._panicTimer = Math.max(0, v._panicTimer - dt);
      if (v._avoidTimer > 0) v._avoidTimer = Math.max(0, v._avoidTimer - dt);
      if (v._yieldForceTimer > 0) v._yieldForceTimer = Math.max(0, v._yieldForceTimer - dt);
      if (!Number.isFinite(v._lastPosX)) {
        v._lastPosX = v.x;
        v._lastPosY = v.y;
      }

      const spd = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
      let lane = v.trafficLane;
      let laneMetrics = getLaneMetrics(v.x, v.y, lane);

      // 1. Dynamic Off-Lane Re-Acquisition: if knocked > 75 units off-lane, acquire nearest dry lane
      if ((Math.abs(laneMetrics.lateralErr) > 75 || laneMetrics.dist > 75) && lanes.length > 0) {
        const reacquired = findNearestCompatibleLane(v, lanes, lane, false);
        if (reacquired && reacquired !== lane) {
          v.trafficLane = reacquired;
          lane = reacquired;
          laneMetrics = getLaneMetrics(v.x, v.y, lane);
          v._pendingTurnLane = null;
          v._pendingTurnPoint = null;
          v._checkedConnKey = null;
          v._avoidTargetOffset = 0;
          v._avoidTimer = 0;
          v._blockedTimer = 0;
        }
      }

      // 2. Smart 3-Point Reverse Unstuck Recovery (active reverse phase)
      if ((v._unstuckTimer || 0) > 0) {
        v._unstuckTimer = Math.max(0, v._unstuckTimer - dt);
        const revThrottle = -0.68;
        const revSteer = v._unstuckSteer || 0.85;
        v._lastPosX = v.x;
        v._lastPosY = v.y;
        v.updatePhysics(dt, revThrottle, revSteer, false, worldEffects);
        syncEntityElevation(v);

        if (v._unstuckTimer <= 0 && lanes.length > 0) {
          const bestFwd = findNearestCompatibleLane(v, lanes, lane, false);
          if (bestFwd) {
            v.trafficLane = bestFwd;
          }
          v._stuckTimer = 0;
          v._blockedTimer = 0;
          v._laneBlockTimer = 0;
          v._avoidOffset = 0;
          v._avoidTargetOffset = 0;
          v._avoidTimer = 0;
          v._pendingTurnLane = null;
          v._pendingTurnPoint = null;
        }
        continue;
      }

      // 3. Pre-decide upcoming lane turn/intersection for smooth pre-slowing & corner arcing
      if (!v._pendingTurnLane && (v._turnCooldown || 0) <= 0 && v.spinoutTimer <= 0) {
        if (lane && Array.isArray(lane.connections) && lane.connections.length > 0) {
          for (let c = 0; c < lane.connections.length; c++) {
            const conn = lane.connections[c];
            if (!conn || !conn.to) continue;
            const alongToConn = (conn.x - v.x) * lane.vx + (conn.y - v.y) * lane.vy;
            const latToConn = Math.abs((conn.x - v.x) * (-lane.vy) + (conn.y - v.y) * lane.vx);
            if (alongToConn > 24 && alongToConn < 155 && latToConn < 64) {
              const connKey = `${lane.id || ''}:${conn.to}:${Math.round(conn.x)},${Math.round(conn.y)}`;
              if (v._checkedConnKey !== connKey) {
                v._checkedConnKey = connKey;
                if (Math.random() < 0.35) {
                  const targetLane = findLaneById(lanes, conn.to);
                  if (targetLane && targetLane !== lane) {
                    const tm = getLaneMetrics(conn.x, conn.y, targetLane);
                    const targetLen = Math.hypot(targetLane.x2 - targetLane.x1, targetLane.y2 - targetLane.y1);
                    if (tm.runway > Math.min(45, targetLen * 0.6)) {
                      v._pendingTurnLane = targetLane;
                      v._pendingTurnPoint = { x: conn.x, y: conn.y };
                    }
                  }
                }
              }
              break;
            }
          }
        }

        if (!v._pendingTurnLane && laneMetrics.runway < 155 && lanes.length > 1) {
          const cont = findContinuationLane(v, lane, lanes);
          if (cont && cont !== lane) {
            v._pendingTurnLane = cont;
            v._pendingTurnPoint = { x: lane.x2, y: lane.y2 };
          }
        }
      }

      let approachingTurnSlowMult = 1.0;
      if (v._pendingTurnLane && v._pendingTurnPoint) {
        const turnDist = Math.hypot(v._pendingTurnPoint.x - v.x, v._pendingTurnPoint.y - v.y);
        const turnDot = clamp(lane.vx * v._pendingTurnLane.vx + lane.vy * v._pendingTurnLane.vy, -1, 1);
        const turnAngle = Math.acos(turnDot);

        if (turnDist < 150 && turnAngle > 0.35) {
          const targetCornerMult = turnAngle > 2.0 ? 0.45 : (turnAngle > 1.0 ? 0.52 : 0.60);
          const prox = clamp(1 - (turnDist - 40) / 110, 0, 1);
          approachingTurnSlowMult = 1 - prox * (1 - targetCornerMult);
        }

        // Transition onto target lane right as we enter the turn arc
        if (turnDist < 48 || laneMetrics.runway < 40) {
          v.trafficLane = v._pendingTurnLane;
          lane = v._pendingTurnLane;
          laneMetrics = getLaneMetrics(v.x, v.y, lane);
          v._pendingTurnLane = null;
          v._pendingTurnPoint = null;
          v._checkedConnKey = null;
          v._turnCooldown = 4.2;
          v._blockedTimer = 0;
          v._avoidTargetOffset = 0;
          v._avoidTimer = 0;
        }
      }

      const baseAngle = Math.atan2(lane.vy, lane.vx);
      const rightX = -lane.vy;
      const rightY = lane.vx;
      const fwdX = Math.cos(v.angle);
      const fwdY = Math.sin(v.angle);
      const isHeavy = v.type === 'bus' || v.type === 'semitruck';
      const isExotic = EXOTIC_POOL.indexOf(v.type) !== -1;

      // 4. Detect Gunfire / Explosion Panic & Police Siren Yield
      let isPanicked = Boolean(v.panicked) || (v._panicTimer || 0) > 0;
      if (dangerEvents && dangerEvents.length > 0) {
        for (let d = 0; d < dangerEvents.length; d++) {
          const ev = dangerEvents[d];
          if (!ev) continue;
          if (Math.hypot(ev.x - v.x, ev.y - v.y) < (ev.radius || 260) * 0.92) {
            isPanicked = true;
            v._panicTimer = Math.max(v._panicTimer || 0, 4.0);
            break;
          }
        }
      }

      // 5. Cast 3 Forward Avoidance Whiskers (buildings, water, map bounds)
      const whiskers = castAvoidanceWhiskers(v, spd);

      // 6. Vehicle Car-Following, Wreck Avoidance, Police Siren Detection & Intersection Yield
      const stopDist = isHeavy ? 96 : 78;
      const followRange = Math.max(stopDist + 72, 110 + spd * 0.55);
      let blocked = false;
      let blockedByHardHazard = false;
      let blockedByPlayer = false;
      let hazardSlow = false;
      let nearbyPoliceSiren = false;
      let followSpeedCap = Infinity;
      let nearestBlocker = null;
      let nearestBlockerSpd = Infinity;
      let nearestBlockerDist = Infinity;

      // Check on-foot player awareness (unless driver is panicked)
      const playerOnFoot = player && !player.vehicle && player.alive !== false;
      if (playerOnFoot && !isPanicked) {
        const pdx = player.x - v.x;
        const pdy = player.y - v.y;
        const pFwd = pdx * fwdX + pdy * fwdY;
        const pLat = Math.abs(pdx * (-fwdY) + pdy * fwdX);
        if (pFwd > 8 && pFwd < stopDist + 14 && pLat < 28) {
          if (pFwd < 58) {
            blocked = true;
            blockedByPlayer = true;
            nearestBlockerSpd = 0;
            nearestBlockerDist = pFwd;
          } else {
            followSpeedCap = Math.min(followSpeedCap, lane.speed * clamp((pFwd - 48) / 48, 0.12, 0.6));
          }
        }
      }

      // Check nearby pedestrians stepping into forward lane cone (unless panicked)
      const activeNpcs = Array.isArray(npcs)
        ? npcs
        : (window.Leonida.Main && window.Leonida.Main.game && Array.isArray(window.Leonida.Main.game.npcs)
          ? window.Leonida.Main.game.npcs
          : null);
      if (!isPanicked && activeNpcs && activeNpcs.length > 0) {
        for (let n = 0; n < activeNpcs.length; n++) {
          const npc = activeNpcs[n];
          if (!npc || !npc.alive || npc.vehicle) continue;
          const ndx = npc.x - v.x;
          const ndy = npc.y - v.y;
          if (Math.abs(ndx) > 102 || Math.abs(ndy) > 102) continue;
          const nFwd = ndx * fwdX + ndy * fwdY;
          if (nFwd <= 8 || nFwd > 86) continue;
          const nLat = Math.abs(ndx * (-fwdY) + ndy * fwdX);
          if (nLat < 22) {
            if (nFwd < 50) {
              blocked = true;
              nearestBlockerSpd = 0;
              nearestBlockerDist = Math.min(nearestBlockerDist, nFwd);
            } else {
              followSpeedCap = Math.min(followSpeedCap, lane.speed * clamp((nFwd - 42) / 44, 0.15, 0.55));
            }
          }
        }
      }

      // Intersection right-of-way check
      const upcomingBox = findUpcomingIntersection(v, lane);
      let yieldAtIntersection = false;
      const myBoxDist = upcomingBox ? Math.hypot(upcomingBox.x - v.x, upcomingBox.y - v.y) : Infinity;

      const activeAvoid = Math.abs(v._avoidOffset || 0) > 7;
      for (let j = 0; j < vehicles.length; j++) {
        const other = vehicles[j];
        if (!other || other === v) continue;

        const odx = other.x - v.x;
        const ody = other.y - v.y;
        const distSq = odx * odx + ody * ody;

        // Police siren yield detection (within 280 units)
        if (
          !nearbyPoliceSiren &&
          !isPanicked &&
          !v.isPolice &&
          other.isPolice &&
          !other.destroyed &&
          (other.sirenOn || wantedLevel > 0) &&
          distSq < 280 * 280
        ) {
          nearbyPoliceSiren = true;
        }

        // Intersection cross-traffic check
        if (upcomingBox && myBoxDist > 26 && myBoxDist < 105 && !other.destroyed) {
          const oBoxDist = Math.hypot(other.x - upcomingBox.x, other.y - upcomingBox.y);
          if (oBoxDist < 66) {
            const oFwdX = Math.cos(other.angle || 0);
            const oFwdY = Math.sin(other.angle || 0);
            const headDot = Math.abs(oFwdX * lane.vx + oFwdY * lane.vy);
            if (headDot < 0.55) {
              const oSpd = typeof other.getSpeed === 'function' ? other.getSpeed() : Math.hypot(other.vx || 0, other.vy || 0);
              const isStationaryParked = !other.isTraffic && !other.driver && oSpd < 8;
              const movingTowardOrInBox =
                !isStationaryParked &&
                (
                  oBoxDist < 34 ||
                  ((upcomingBox.x - other.x) * oFwdX + (upcomingBox.y - other.y) * oFwdY > 0 && oSpd > 8)
                );
              if (movingTowardOrInBox) {
                const forceProceed = (v._yieldTimer || 0) >= 3.0 || (v._yieldForceTimer || 0) > 0;
                if (forceProceed && (v._yieldTimer || 0) >= 3.0) {
                  v._yieldForceTimer = 1.6;
                  v._yieldTimer = 0;
                }
                const waitedEnough = (v._yieldTimer || 0) >= 0.8;
                const weHavePriority =
                  forceProceed ||
                  (waitedEnough &&
                  (myBoxDist < oBoxDist - 4 || (Math.abs(myBoxDist - oBoxDist) <= 4 && i < j) || (oSpd < 12 && i < j)));
                if (!weHavePriority) {
                  yieldAtIntersection = true;
                }
              }
            }
          }
        }

        if (distSq > (followRange + 120) * (followRange + 120)) continue;

        const oFwd = odx * fwdX + ody * fwdY;
        if (oFwd <= 8) continue;

        const oLat = Math.abs(odx * (-fwdY) + ody * fwdX);
        const isWreck = Boolean(other.burning || other.destroyed);

        // Ignore oncoming traffic in opposite lane unless directly head-on in our path
        if (
          !isWreck &&
          other.isTraffic &&
          other.trafficLane &&
          (other.trafficLane.vx * lane.vx + other.trafficLane.vy * lane.vy) < -0.5 &&
          oLat > ((v.radius || 18) + (other.radius || 18)) * 0.52
        ) {
          continue;
        }

        if (isWreck) {
          const wreckStop = stopDist + (other.radius || 18) * 1.25 + 24;
          const wreckSlow = wreckStop + 64;
          const wreckLat = ((v.radius || 18) + (other.radius || 18)) * 1.15;
          if (oFwd < wreckStop && oLat < wreckLat) {
            blocked = true;
            blockedByHardHazard = true;
            nearestBlocker = other;
            nearestBlockerSpd = 0;
            nearestBlockerDist = Math.min(nearestBlockerDist, oFwd);
            continue;
          }
          if (oFwd < wreckSlow && oLat < wreckLat * 1.25) {
            hazardSlow = true;
          }
          continue;
        }

        const latClearance = Math.min(
          ((v.radius || 18) + (other.radius || 18)) * (activeAvoid ? 0.52 : 0.62),
          ((v.width || 20) + (other.width || 20)) * (activeAvoid ? 0.52 : 0.60)
        );
        if (oLat >= latClearance) continue;

        const oSpd = typeof other.getSpeed === 'function' ? other.getSpeed() : Math.hypot(other.vx || 0, other.vy || 0);
        const leaderFwdSpd = Math.max(0, (other.vx || 0) * fwdX + (other.vy || 0) * fwdY);
        const gap = oFwd - ((v.radius || 18) + (other.radius || 18));
        const minStopGap = isPanicked ? 14 : (isHeavy ? 28 : 22);
        const desiredGap = (isHeavy ? 54 : 38) + spd * (isPanicked ? 0.22 : 0.38);

        if (gap < minStopGap) {
          blocked = true;
          if (player && player.vehicle === other) blockedByPlayer = true;
          if (oFwd < nearestBlockerDist) {
            nearestBlocker = other;
            nearestBlockerSpd = oSpd;
            nearestBlockerDist = oFwd;
          }
        } else if (gap < desiredGap + 56) {
          const ratio = clamp((gap - minStopGap) / Math.max(12, desiredGap), 0, 1.05);
          const matchedSpd = leaderFwdSpd + (lane.speed - leaderFwdSpd) * ratio * 0.55;
          const safeCap = oSpd < 12 ? lane.speed * ratio * 0.65 : Math.min(lane.speed * 1.25, Math.max(0, matchedSpd));
          followSpeedCap = Math.min(followSpeedCap, safeCap);
          if (oSpd < 12 && gap < 42 && oFwd < nearestBlockerDist) {
            nearestBlocker = other;
            nearestBlockerSpd = oSpd;
            nearestBlockerDist = oFwd;
            if (player && player.vehicle === other) blockedByPlayer = true;
          }
        }
      }

      // Update intersection yield timer
      if (yieldAtIntersection && spd < 18) {
        v._yieldTimer = (v._yieldTimer || 0) + dt;
      } else if (!yieldAtIntersection) {
        v._yieldTimer = Math.max(0, (v._yieldTimer || 0) - dt * 2);
      }

      // 7. Smart Overtake / Swerve-Around when blocked by a stationary vehicle or player for > 1.2s
      const stationaryBlocker = (blocked || (nearestBlocker && nearestBlockerSpd < 12 && nearestBlockerDist < stopDist + 20)) && nearestBlockerSpd < 12;
      if (stationaryBlocker && !yieldAtIntersection) {
        v._laneBlockTimer = (v._laneBlockTimer || 0) + dt;
        if (v._laneBlockTimer > 1.2) {
          if (blockedByPlayer && (v._hornCooldown || 0) <= 0) {
            const audioApi = Audio || (window.Leonida && window.Leonida.Audio);
            if (audioApi && typeof audioApi.playHorn === 'function') {
              audioApi.playHorn();
            }
            v._hornCooldown = 5.0;
          }
          if (Math.abs(v._avoidTargetOffset || 0) < 1) {
            const leftOk = isLateralOffsetClear(v, lane, -24, vehicles, nearestBlocker);
            const rightOk = isLateralOffsetClear(v, lane, 24, vehicles, nearestBlocker);
            if (leftOk) {
              v._avoidTargetOffset = -24;
              v._avoidTimer = 2.8;
            } else if (rightOk) {
              v._avoidTargetOffset = 24;
              v._avoidTimer = 2.8;
            }
          }
        }
      } else if (!blocked) {
        v._laneBlockTimer = Math.max(0, (v._laneBlockTimer || 0) - dt * 1.6);
      }

      if ((v._avoidTimer || 0) <= 0) {
        v._avoidTargetOffset = 0;
      }
      const avoidSlew = 44 * dt;
      v._avoidOffset = (v._avoidOffset || 0) + clamp((v._avoidTargetOffset || 0) - (v._avoidOffset || 0), -avoidSlew, avoidSlew);

      // If actively swerving around a stopped blocker and our shifted nose has lateral clearance, allow smooth pass
      if (blocked && !blockedByHardHazard && Math.abs(v._avoidTargetOffset || 0) > 12 && Math.abs(v._avoidOffset || 0) > 6 && !whiskers.centerHit) {
        blocked = false;
        followSpeedCap = Math.min(followSpeedCap, lane.speed * 0.55);
      }

      // 8. Dynamic Police Siren Yield (calm civilians pull slightly right & slow down)
      let desiredSirenOffset = 0;
      if (nearbyPoliceSiren && !isPanicked && !v.isPolice) {
        const rightProbeX = v.x + rightX * 22 + lane.vx * 35;
        const rightProbeY = v.y + rightY * 22 + lane.vy * 35;
        if (!isWorldObstacle(rightProbeX, rightProbeY, (v.radius || 18) * 0.78)) {
          desiredSirenOffset = 18;
        }
      }
      v._sirenYieldOffset = (v._sirenYieldOffset || 0) + clamp(desiredSirenOffset - (v._sirenYieldOffset || 0), -28 * dt, 28 * dt);

      // 9. Pure-Pursuit Lookahead Steering (55-95 units ahead along active/upcoming lane)
      const pullOverOffset = v.tirePopped ? 22 : 0;
      const totalLatOffset = clamp(pullOverOffset + (v._avoidOffset || 0) + (v._sirenYieldOffset || 0), -28, 28);
      let lookahead = clamp(55 + spd * 0.28, 55, 95);
      if (approachingTurnSlowMult < 0.92 || Math.abs(laneMetrics.lateralErr) > 32) {
        lookahead = clamp(lookahead * 0.78, 55, 76);
      }

      const projDist = clamp((v.x - lane.x1) * lane.vx + (v.y - lane.y1) * lane.vy, 0, laneMetrics.len);
      let targetX;
      let targetY;

      if (v._pendingTurnLane && v._pendingTurnPoint) {
        const turnProj = clamp((v._pendingTurnPoint.x - lane.x1) * lane.vx + (v._pendingTurnPoint.y - lane.y1) * lane.vy, 0, laneMetrics.len);
        if (projDist + lookahead > turnProj) {
          const overflow = clamp((projDist + lookahead) - turnProj, 10, lookahead);
          const nextLane = v._pendingTurnLane;
          const nextProj = clamp((v._pendingTurnPoint.x - nextLane.x1) * nextLane.vx + (v._pendingTurnPoint.y - nextLane.y1) * nextLane.vy, 0, Math.hypot(nextLane.x2 - nextLane.x1, nextLane.y2 - nextLane.y1));
          targetX = nextLane.x1 + nextLane.vx * (nextProj + overflow);
          targetY = nextLane.y1 + nextLane.vy * (nextProj + overflow);
        }
      }

      if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) {
        const laDist = Math.min(laneMetrics.len, projDist + lookahead);
        targetX = lane.x1 + lane.vx * laDist + rightX * totalLatOffset;
        targetY = lane.y1 + lane.vy * laDist + rightY * totalLatOffset;
      }

      const desiredAngle = Math.atan2(targetY - v.y, targetX - v.x);
      const diff = wrapAngle(desiredAngle - v.angle);
      let steer = clamp(diff * 2.15, -1, 1);

      // 10. Target Speed Calculation (cruise, cornering, adaptive cruise, siren yield, panic)
      let speedTarget = isExotic
        ? lane.speed * 1.20
        : isHeavy
          ? lane.speed * 0.82
          : lane.speed;

      if (isPanicked) {
        speedTarget = lane.speed * (isHeavy ? 1.18 : 1.48);
      } else if (nearbyPoliceSiren) {
        speedTarget *= 0.52;
      }

      if (hazardSlow) {
        speedTarget *= 0.48;
      }
      speedTarget *= approachingTurnSlowMult;
      if (v.tirePopped) {
        speedTarget = Math.min(speedTarget, lane.speed * 0.35);
      }
      if (Math.abs(diff) > 0.85) {
        speedTarget = Math.min(speedTarget, lane.speed * 0.54);
      }
      if (followSpeedCap < speedTarget) {
        speedTarget = followSpeedCap;
      }

      // Apply proactive building/water whisker avoidance (ALWAYS active, even when panicked!)
      let blockedByWorldObstacle = false;
      if (whiskers.centerHit || whiskers.leftClear < 0.65 || whiskers.rightClear < 0.65) {
        const clearDiff = whiskers.rightClear - whiskers.leftClear;
        if (whiskers.centerHit) {
          const avoidDir = Math.abs(clearDiff) > 0.06 ? Math.sign(clearDiff) : (diff >= 0 ? 1 : -1);
          const urgency = clamp(1.15 - whiskers.centerClear, 0.4, 1.0);
          steer = clamp(steer * 0.35 + avoidDir * urgency * 0.95, -1, 1);
          speedTarget = Math.min(speedTarget, lane.speed * clamp(whiskers.centerClear * 0.65, 0.22, 0.72));
          if (whiskers.centerHitDist < 26) {
            blockedByWorldObstacle = true;
          }
        } else {
          steer = clamp(steer + clearDiff * 0.38, -1, 1);
        }
      }

      // 11. Track blocked/stuck progress and trigger 3-Point Reverse Unstuck if wedged > 1.25s
      const realMoved = Math.hypot(v.x - v._lastPosX, v.y - v._lastPosY);
      const realSpeed = dt > 0.0001 ? realMoved / dt : spd;
      const wallContact = (v._wallContactTimer || 0) > 0;
      const shouldStop = blocked || yieldAtIntersection || blockedByWorldObstacle;

      if (shouldStop && spd < 14) {
        v._blockedTimer = (v._blockedTimer || 0) + dt;
      } else if (!shouldStop && spd > 20) {
        v._blockedTimer = 0;
      }

      const isTryingToMoveButStuck =
        (!yieldAtIntersection && !blocked && (spd < 10 || realSpeed < 10)) ||
        (wallContact && spd < 16) ||
        (blockedByWorldObstacle && spd < 12) ||
        (stationaryBlocker && !yieldAtIntersection && (v._laneBlockTimer || 0) > 1.5 && Math.abs(v._avoidTargetOffset || 0) < 1 && spd < 10) ||
        ((v._blockedTimer || 0) >= 3.5 && spd < 10);

      if (isTryingToMoveButStuck && v.spinoutTimer <= 0) {
        v._stuckTimer = (v._stuckTimer || 0) + dt;
      } else if (realSpeed > 18 && !wallContact) {
        v._stuckTimer = Math.max(0, (v._stuckTimer || 0) - dt * 1.5);
      }

      if ((v._stuckTimer || 0) > 1.25 && v.spinoutTimer <= 0) {
        v._unstuckTimer = 1.05;
        v._stuckTimer = 0;
        // In Vehicle.updatePhysics reverse (dir = -1), positive steer swings nose LEFT (CCW),
        // negative steer swings nose RIGHT (CW) — steer nose toward the clearer whisker side!
        v._unstuckSteer = whiskers.leftClear >= whiskers.rightClear ? 0.85 : -0.85;
        v._lastPosX = v.x;
        v._lastPosY = v.y;
        v.updatePhysics(dt, -0.68, v._unstuckSteer, false, worldEffects);
        syncEntityElevation(v);
        continue;
      }

      // 12. Smooth Proportional Throttle & Braking
      let throttle = 0;
      if (v.spinoutTimer > 0) {
        steer = 0;
        throttle = spd > 15 ? -0.35 : 0;
      } else if (shouldStop) {
        if (!blockedByHardHazard && !blockedByWorldObstacle && !yieldAtIntersection && (v._blockedTimer || 0) >= 2.8) {
          throttle = spd < 36 ? 0.34 : 0;
        } else {
          throttle = spd > 12 ? -clamp(spd / 90, 0.35, 0.92) : 0;
        }
      } else if (spd > speedTarget + 6) {
        throttle = -clamp((spd - speedTarget) / 75, 0.22, 0.78);
      } else if (spd < speedTarget) {
        const accelNeed = clamp((speedTarget - spd) / Math.max(30, speedTarget * 0.55), 0.25, 1.0);
        const maxThrottle = v.tirePopped ? 0.34 : (isPanicked ? 0.95 : (approachingTurnSlowMult < 0.85 ? 0.52 : 0.72));
        throttle = accelNeed * maxThrottle;
      }

      v._lastPosX = v.x;
      v._lastPosY = v.y;
      v.updatePhysics(dt, throttle, steer, false, worldEffects);
      syncEntityElevation(v);

      // Handle lane endpoints without EVER popping cars in or out near the player
      const pastEnd =
        (lane.vx > 0 && v.x > lane.x2) ||
        (lane.vx < 0 && v.x < lane.x2) ||
        (lane.vy > 0 && v.y > lane.y2) ||
        (lane.vy < 0 && v.y < lane.y2);

      if (pastEnd) {
        const endDist = Math.hypot(v.x - px, v.y - py);

        if (endDist > OFF_SCREEN_RECYCLE_DIST) {
          // Prefer recycling onto a nearby lane within 540..1100 of player; fall back to lane start if dry & off-screen
          const nearSpot =
            findTrafficSpawnNear(px, py, lanes, vehicles, v, RECYCLE_MIN_DIST, RECYCLE_MAX_DIST) ||
            findTrafficSpawnNear(px, py, lanes, vehicles, v, SPAWN_MIN_DIST, SPAWN_MAX_DIST);

          if (nearSpot) {
            recycleTrafficVehicleToSpot(v, nearSpot);
          } else {
            const spawnDistToPlayer = Math.hypot(lane.x1 - px, lane.y1 - py);
            if (
              spawnDistToPlayer > OFF_SCREEN_RECYCLE_DIST &&
              isSpawnableSpot(lane.x1, lane.y1, 20) &&
              isPositionClear(lane.x1, lane.y1, vehicles, v, 68)
            ) {
              recycleTrafficVehicleToSpot(v, { lane, x: lane.x1, y: lane.y1, angle: baseAngle });
            } else {
              const nextLane = findContinuationLane(v, lane, lanes);
              if (nextLane && nextLane !== lane) {
                v.trafficLane = nextLane;
                v._pendingTurnLane = null;
                v._pendingTurnPoint = null;
              }
            }
          }
        } else {
          // Near the player: smoothly transition onto an intersecting perpendicular lane or U-turn onto opposite lane
          const nextLane = findContinuationLane(v, lane, lanes);
          if (nextLane && nextLane !== lane) {
            v.trafficLane = nextLane;
            v._pendingTurnLane = null;
            v._pendingTurnPoint = null;
          }
        }
      }
    }

    // Periodically top up traffic density near the player if cars were hijacked or destroyed
    trafficTopUpTimer += dt;
    const targetTraffic = getTargetTrafficCount();
    if (trafficTopUpTimer >= 1.5 && activeTrafficCount < targetTraffic && lanes.length > 0) {
      trafficTopUpTimer = 0;
      const spot =
        findTrafficSpawnNear(px, py, lanes, vehicles, null, RECYCLE_MIN_DIST, RECYCLE_MAX_DIST) ||
        findTrafficSpawnNear(px, py, lanes, vehicles, null, SPAWN_MIN_DIST, SPAWN_MAX_DIST);
      if (spot) {
        let type = pickTrafficType(activeTrafficCount, spot.lane, spot.x, spot.y);
        if (!hasVehicleType(type)) type = pickFrom(filterAvailableTypes(CORE_FALLBACK));
        const v = new Vehicle(spot.x, spot.y, type, spot.angle);
        v.isTraffic = true;
        v.trafficLane = spot.lane;
        v.vx = spot.lane.vx * 48;
        v.vy = spot.lane.vy * 48;
        syncEntityElevation(v);
        vehicles.push(v);
      }
    }

    // Recycle & spawn ambient pedestrians near player and sync elevations on all NPCs
    const npcList = Array.isArray(npcs)
      ? npcs
      : (window.Leonida.Main && window.Leonida.Main.game && Array.isArray(window.Leonida.Main.game.npcs)
        ? window.Leonida.Main.game.npcs
        : null);
    if (npcList) {
      updatePedestrianPopulation(dt, npcList, px, py, lanes, vehicles);
    }

    // Update live Ground Freight Train
    updateTrain(dt, vehicles, worldEffects, px, py);
  }

  // Initialize freight train rail loop if tracks are already available
  ensureTrainLoop();

  return {
    spawnInitialTraffic,
    update,
    resolveAllVehicleCollisions,
    capPoliceCruiserSpeed,
    train,
    getTrain,
    getMetro: () => null,
    updateTrain
  };
})();
