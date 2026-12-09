window.Leonida = window.Leonida || {};

window.Leonida.Combat = (function () {
  const { WEAPONS } = window.Leonida.Config;
  const World = window.Leonida.World;
  const Audio = window.Leonida.Audio;
  const { Character, Vehicle } = window.Leonida.Entities;

  const state = {
    selectedWeaponIdx: 1, // Start with 9mm Pistol
    wantedLevel: 0, // 0 to 6 stars
    heatScore: 0,
    wantedDecayTimer: 0,
    policeSpawnTimer: 0,
    wantedPhase: 'CLEAR', // 'CLEAR' | 'REPORTED' | 'SPOTTED' | 'SEARCHING' | 'COOLDOWN'
    spotted: false,
    lastKnownPos: { x: 0, y: 0 },
    searchAngle: 0,
    lastSpottedCar: null,
    playerShotAtPolice: false,
    recentGunshot: null,
    bullets: [],
    particles: [],
    skidMarks: [],
    muzzleFlashes: [],
    dangerEvents: [], // Recent gunshots / explosions that alert nearby civilians
    shake: 0,
    hitMarkerTimer: 0,
    hitMarkerX: 0,
    hitMarkerY: 0,
    hitMarkerKill: false,
    casings: [],
    debris: [],
    meleeArcs: [],
    evading: false,
    busted: false,
    meleeComboStep: 0,
    meleeComboTimer: 0,
    bloodDecals: [],
    downedBodies: [],
    ammo: {},
    reserveAmmo: {},
    ownedWeapons: new Set(),
    reloadTimer: 0,
    reloadDuration: 0,
    popups: [],
    assistTarget: null,
    activeReloadAttempted: false,
    empoweredShots: 0,
    hitstopTimer: 0,
    telegraphs: [],
    comboCount: 0,
    comboTimer: 0,
    comboMaxTimer: 5.5,
    comboMult: 1,
    styleScore: 0,
    lastStyleTag: '',
    locoMeter: 60,
    activeLoco: null,
    locoTimer: 0,
    locoDuration: 0,
    locoIndex: 0,
    locoSpinAngle: 0,
    locoFireAccum: 0,
    goldenShots: 0,
    rewindTokens: 1,
    rewindFlashTimer: 0
  };

  const LOCO_MOVES = ['TORNADO', 'GOLDEN_GUN', 'EL_TORO'];

  // Zero-thrash ring-buffer caps (eliminates splice(0, ...) & shift() inside hot bullet loops)
  const MAX_PARTICLES = 220;
  const MAX_CASINGS = 70;
  const MAX_DEBRIS = 80;
  const MAX_BLOOD_DECALS = 160;
  const MAX_SKID_MARKS = 120;
  const MAX_MUZZLE_FLASHES = 24;
  const MAX_DANGER_EVENTS = 24;
  const MAX_TELEGRAPHS = 32;
  const MAX_POPUPS = 32;
  const MAX_DOWNED_BODIES = 45;

  const ringCursors = {
    particles: 0,
    casings: 0,
    debris: 0,
    bloodDecals: 0,
    skidMarks: 0,
    muzzleFlashes: 0,
    dangerEvents: 0,
    telegraphs: 0,
    popups: 0,
    downedBodies: 0
  };

  function pushCapped(arr, item, maxLen, cursorKey) {
    if (arr.length < maxLen) {
      arr.push(item);
      return;
    }
    const idx = ringCursors[cursorKey] % maxLen;
    ringCursors[cursorKey] = idx + 1;
    arr[idx] = item;
  }

  function swapRemoveAt(arr, idx) {
    const last = arr.length - 1;
    if (idx !== last) {
      arr[idx] = arr[last];
    }
    arr.pop();
  }

  // O(1) spatial hash grid for World.buildings + World.interiors perimeter walls
  const BLDG_CELL = 256;
  let _bldgGrid = null;
  let _bldgGridCount = -1;
  let _bldgQueryStamp = 1;

  function insertRectIntoGrid(grid, rect) {
    const rw = rect.w || 0;
    const rd = rect.d || rect.h || 0;
    if (rw <= 0 || rd <= 0) return;
    const minCx = Math.floor(rect.x / BLDG_CELL);
    const maxCx = Math.floor((rect.x + rw) / BLDG_CELL);
    const minCy = Math.floor(rect.y / BLDG_CELL);
    const maxCy = Math.floor((rect.y + rd) / BLDG_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = cx * 4096 + cy;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(rect);
      }
    }
  }

  function ensureBuildingGrid() {
    const bList = World && Array.isArray(World.buildings) ? World.buildings : [];
    const iList = World && Array.isArray(World.interiors) ? World.interiors : [];
    const sig = bList.length * 1024 + iList.length;
    if (_bldgGrid && _bldgGridCount === sig) return _bldgGrid;
    const grid = new Map();
    for (let i = 0; i < bList.length; i++) {
      if (bList[i]) insertRectIntoGrid(grid, bList[i]);
    }
    const T = 10;
    for (let i = 0; i < iList.length; i++) {
      const inter = iList[i];
      if (!inter) continue;
      const doors = Array.isArray(inter.doors) ? inter.doors : [];
      const splitSpan = (start, length, sideDoors) => {
        const sorted = sideDoors
          .map((d) => ({ a: Math.max(0, d.offset), b: Math.min(length, d.offset + d.width) }))
          .filter((g) => g.b > g.a)
          .sort((u, v) => u.a - v.a);
        const segs = [];
        let cursor = 0;
        for (let k = 0; k < sorted.length; k++) {
          if (sorted[k].a > cursor) segs.push([start + cursor, sorted[k].a - cursor]);
          if (sorted[k].b > cursor) cursor = sorted[k].b;
        }
        if (cursor < length) segs.push([start + cursor, length - cursor]);
        return segs;
      };
      const nSegs = splitSpan(inter.x, inter.w, doors.filter((d) => d.side === 'n'));
      for (let k = 0; k < nSegs.length; k++) {
        insertRectIntoGrid(grid, { x: nSegs[k][0], y: inter.y, w: nSegs[k][1], d: T, interiorId: inter.id, isInteriorWall: true });
      }
      const sSegs = splitSpan(inter.x, inter.w, doors.filter((d) => d.side === 's'));
      for (let k = 0; k < sSegs.length; k++) {
        insertRectIntoGrid(grid, { x: sSegs[k][0], y: inter.y + inter.h - T, w: sSegs[k][1], d: T, interiorId: inter.id, isInteriorWall: true });
      }
      const wSegs = splitSpan(inter.y, inter.h, doors.filter((d) => d.side === 'w'));
      for (let k = 0; k < wSegs.length; k++) {
        insertRectIntoGrid(grid, { x: inter.x, y: wSegs[k][0], w: T, d: wSegs[k][1], interiorId: inter.id, isInteriorWall: true });
      }
      const eSegs = splitSpan(inter.y, inter.h, doors.filter((d) => d.side === 'e'));
      for (let k = 0; k < eSegs.length; k++) {
        insertRectIntoGrid(grid, { x: inter.x + inter.w - T, y: eSegs[k][0], w: T, d: eSegs[k][1], interiorId: inter.id, isInteriorWall: true });
      }
    }
    _bldgGrid = grid;
    _bldgGridCount = sig;
    return grid;
  }

  function queryBuildingAt(x, y, radius) {
    const grid = ensureBuildingGrid();
    const r = radius || 0;
    const minCx = Math.floor((x - r) / BLDG_CELL);
    const maxCx = Math.floor((x + r) / BLDG_CELL);
    const minCy = Math.floor((y - r) / BLDG_CELL);
    const maxCy = Math.floor((y + r) / BLDG_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = grid.get(cx * 4096 + cy);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          const bd = b.d || b.h || 0;
          if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + bd) {
            return b;
          }
        }
      }
    }
    return null;
  }

  function queryNearbyBuildings(x, y, range) {
    const grid = ensureBuildingGrid();
    const r = range || 220;
    const minCx = Math.floor((x - r) / BLDG_CELL);
    const maxCx = Math.floor((x + r) / BLDG_CELL);
    const minCy = Math.floor((y - r) / BLDG_CELL);
    const maxCy = Math.floor((y + r) / BLDG_CELL);
    const out = [];
    _bldgQueryStamp = (_bldgQueryStamp + 1) & 0x3fffffff;
    const stamp = _bldgQueryStamp;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = grid.get(cx * 4096 + cy);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (b.isInteriorWall || b._cbQStamp === stamp) continue;
          b._cbQStamp = stamp;
          out.push(b);
        }
      }
    }
    return out;
  }

  function queryPropHitFast(x, y, radius) {
    const r = radius || 3;
    if (World && typeof World.getNearbyColliders === 'function') {
      const nearby = World.getNearbyColliders(x, y, r + 14);
      for (let i = 0; i < nearby.length; i++) {
        const c = nearby[i];
        if (!c || c.broken || (c.prop && c.prop.broken)) continue;
        const dx = x - c.x;
        const dy = y - c.y;
        const minD = r + (c.r || 4);
        if (dx * dx + dy * dy < minD * minD) return c;
      }
      return null;
    }
    return (World && typeof World.collidesProp === 'function') ? World.collidesProp(x, y, r) : null;
  }

  function initAmmo() {
    state.ownedWeapons.clear();
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i];
      state.ammo[w.id] = w.magSize || 0;
      state.reserveAmmo[w.id] = w.reserveAmmo || 0;
      if (w.ownedByDefault) {
        state.ownedWeapons.add(w.id);
      }
    }
  }
  initAmmo();

  // Cached active world references from update() for chain-reaction explosions
  let activePlayer = null;
  let activeNpcs = null;
  let activeVehicles = null;
  let activeOnKill = null;

  function getWeapon() {
    return WEAPONS[state.selectedWeaponIdx] || WEAPONS[0];
  }

  function spawnPopup(x, y, z, text, color, duration) {
    const maxLife = duration || 0.95;
    pushCapped(state.popups, {
      x,
      y,
      z: z || 26,
      text: String(text || ''),
      color: color || '#ffffff',
      life: maxLife,
      maxLife
    }, MAX_POPUPS, 'popups');
  }

  function isLocoInvincible() {
    return state.activeLoco === 'TORNADO' || state.activeLoco === 'EL_TORO';
  }

  function addStyleEvent(tag, basePoints, x, y, player) {
    const pts = Math.max(0, Number(basePoints) || 0);
    state.comboCount += 1;
    state.comboTimer = state.comboMaxTimer;
    state.comboMult = Math.min(10, 1 + Math.floor(state.comboCount / 2));
    const awarded = Math.round(pts * state.comboMult);
    state.styleScore += awarded;
    state.lastStyleTag = String(tag || '');
    state.locoMeter = Math.min(100, state.locoMeter + Math.min(28, pts * 0.14));

    const p = player || activePlayer;
    const px = (typeof x === 'number' && isFinite(x))
      ? x
      : (p ? (p.vehicle ? p.vehicle.x : p.x) : 0);
    const py = (typeof y === 'number' && isFinite(y))
      ? y
      : (p ? (p.vehicle ? p.vehicle.y : p.y) : 0);
    const pz = p ? ((p.vehicle ? p.vehicle.z : p.z) || 0) : 0;

    const label = state.comboMult > 1
      ? `${state.lastStyleTag} +${awarded} (${state.comboMult}x)`
      : `${state.lastStyleTag} +${awarded}`;
    const popColor = state.comboMult >= 5 ? '#f97316' : '#facc15';
    spawnPopup(px, py, pz + 32, label, popColor, 1.15);
    return awarded;
  }

  function addLocoCharge(amount) {
    const amt = Number(amount) || 0;
    state.locoMeter = Math.max(0, Math.min(100, state.locoMeter + amt));
    return state.locoMeter;
  }

  function addRewindToken(amount) {
    const delta = amount === undefined ? 1 : (Number(amount) || 0);
    state.rewindTokens = Math.max(0, state.rewindTokens + delta);
    return state.rewindTokens;
  }

  function cycleLocoMove() {
    state.locoIndex = (state.locoIndex + 1) % LOCO_MOVES.length;
    if (Audio && typeof Audio.playClick === 'function') {
      Audio.playClick();
    }
    return LOCO_MOVES[state.locoIndex];
  }

  function clearActiveLoco() {
    state.activeLoco = null;
    state.locoTimer = 0;
    state.locoDuration = 0;
    state.locoFireAccum = 0;
    state.goldenShots = 0;
  }

  function triggerLocoMove(player, vehicles, npcs) {
    const p = player || activePlayer;
    if (vehicles) activeVehicles = vehicles;
    if (npcs) activeNpcs = npcs;
    if (state.locoMeter < 100 || state.activeLoco || !p || p.alive === false || p.vehicle) {
      return false;
    }

    const move = LOCO_MOVES[state.locoIndex] || 'TORNADO';
    state.locoMeter = 0;
    state.activeLoco = move;
    state.locoFireAccum = 0;
    state.goldenShots = 0;

    if (Audio && typeof Audio.playLocoActivate === 'function') {
      Audio.playLocoActivate();
    }
    state.hitstopTimer = Math.max(state.hitstopTimer, 0.04);
    state.shake = Math.max(state.shake, 8);

    const px = p.x || 0;
    const py = p.y || 0;
    const pz = p.z || 0;

    if (move === 'TORNADO') {
      state.locoDuration = 3.8;
      state.locoTimer = 3.8;
      state.locoSpinAngle = typeof p.angle === 'number' && isFinite(p.angle) ? p.angle : 0;
      spawnParticles(px, py, pz + 14, '#fb923c', 18, 160);
      spawnPopup(px, py, pz + 36, 'TORNADO!', '#fb923c', 1.35);
    } else if (move === 'GOLDEN_GUN') {
      state.locoDuration = 6.5;
      state.locoTimer = 6.5;
      state.goldenShots = 6;
      spawnParticles(px, py, pz + 14, '#fde047', 18, 150);
      spawnPopup(px, py, pz + 36, 'GOLDEN GUN! (6)', '#fde047', 1.35);
    } else if (move === 'EL_TORO') {
      state.locoDuration = 4.0;
      state.locoTimer = 4.0;
      spawnParticles(px, py, pz + 14, '#ef4444', 20, 175);
      spawnPopup(px, py, pz + 36, 'EL TORO!', '#ef4444', 1.35);
    }

    return move;
  }

  function tryRewind(player, npcs) {
    const p = player || activePlayer;
    const npcList = npcs || activeNpcs || [];
    if (state.rewindTokens <= 0 || !p) {
      return false;
    }

    state.rewindTokens -= 1;
    const maxHp = p.maxHp || 100;
    p.hp = Math.round(maxHp * 0.70);
    p.alive = true;
    p.invulnTimer = Math.max(p.invulnTimer || 0, 1.6);
    state.rewindFlashTimer = 0.65;

    const px = p.vehicle ? p.vehicle.x : (p.x || 0);
    const py = p.vehicle ? p.vehicle.y : (p.y || 0);
    const pz = (p.vehicle ? p.vehicle.z : p.z) || 0;

    // Push & stun nearby hostile NPCs within 160 units
    for (let i = 0; i < npcList.length; i++) {
      const n = npcList[i];
      if (!n || !n.alive || n.vehicle) continue;
      const isHostile = n.role === 'police' || n.role === 'swat' || n.role === 'tenant_hostile' || !!n.hostile;
      if (!isHostile) continue;
      const dx = n.x - px;
      const dy = n.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist <= 160) {
        const nx = dist > 0.01 ? dx / dist : Math.cos(i * 1.3);
        const ny = dist > 0.01 ? dy / dist : Math.sin(i * 1.3);
        const pushDist = 24 + (1 - dist / 160) * 36;
        if (World && typeof World.resolveMovement === 'function') {
          const pushed = World.resolveMovement(n.x + nx * pushDist, n.y + ny * pushDist, n.radius || 10, false);
          n.x = pushed.x;
          n.y = pushed.y;
        } else {
          n.x += nx * pushDist;
          n.y += ny * pushDist;
        }
        n._externalKnockback = true;
        n.hitstunTimer = Math.max(n.hitstunTimer || 0, 1.8);
        n.fireCooldown = Math.max(n.fireCooldown || 0, 1.8);
      }
    }

    // Clear nearby incoming hostile bullets so the player gets a clean second chance
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      if (!b.fromPlayer && Math.hypot(b.x - px, b.y - py) <= 180) {
        state.bullets.splice(i, 1);
      }
    }

    if (Audio && typeof Audio.playRewind === 'function') {
      Audio.playRewind();
    }
    spawnParticles(px, py, pz + 14, '#22d3ee', 20, 155);
    spawnPopup(px, py, pz + 32, '⏪ REWIND!', '#22d3ee', 1.4);
    return true;
  }

  function getStyleInfo() {
    return {
      comboCount: state.comboCount,
      comboMult: state.comboMult,
      comboProgress: state.comboMaxTimer > 0
        ? Math.max(0, Math.min(1, state.comboTimer / state.comboMaxTimer))
        : 0,
      styleScore: state.styleScore,
      lastStyleTag: state.lastStyleTag,
      locoMeter: state.locoMeter,
      activeLoco: state.activeLoco,
      locoProgress: (state.activeLoco && state.locoDuration > 0)
        ? Math.max(0, Math.min(1, state.locoTimer / state.locoDuration))
        : 0,
      nextLocoName: LOCO_MOVES[state.locoIndex] || 'TORNADO',
      goldenShots: state.goldenShots,
      rewindTokens: state.rewindTokens,
      rewindFlashTimer: state.rewindFlashTimer
    };
  }

  function refillMagazineFromReserve(w) {
    if (!w || !w.magSize || w.magSize <= 0) return 0;
    const cur = state.ammo[w.id] !== undefined ? state.ammo[w.id] : 0;
    const needed = Math.max(0, w.magSize - cur);
    if (needed === 0) return 0;
    const avail = state.reserveAmmo[w.id] !== undefined ? state.reserveAmmo[w.id] : 0;
    if (w.ownedByDefault) {
      if (avail > 0) {
        state.reserveAmmo[w.id] = Math.max(0, avail - needed);
      }
      state.ammo[w.id] = w.magSize;
      return needed;
    }
    const take = Math.min(needed, avail);
    state.ammo[w.id] = cur + take;
    state.reserveAmmo[w.id] = Math.max(0, avail - take);
    return take;
  }

  function startReload() {
    const w = getWeapon();
    if (!w || w.melee || !w.magSize || w.magSize <= 0) return false;
    if (state.reloadTimer > 0) return false;
    const cur = state.ammo[w.id] !== undefined ? state.ammo[w.id] : w.magSize;
    if (cur >= w.magSize) return false;

    const reserve = state.reserveAmmo[w.id] !== undefined ? state.reserveAmmo[w.id] : 0;
    if (!w.ownedByDefault && reserve <= 0) {
      if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
      if (activePlayer && activePlayer.alive) {
        const px = activePlayer.vehicle ? activePlayer.vehicle.x : activePlayer.x;
        const py = activePlayer.vehicle ? activePlayer.vehicle.y : activePlayer.y;
        const pz = (activePlayer.vehicle ? activePlayer.vehicle.z : activePlayer.z) || 0;
        spawnPopup(px, py, pz + 28, 'OUT OF AMMO', '#ef4444', 0.9);
      }
      return false;
    }

    state.reloadDuration = w.reloadTime || 1.2;
    state.reloadTimer = state.reloadDuration;
    state.activeReloadAttempted = false;
    state.empoweredShots = 0;
    if (Audio && typeof Audio.playReload === 'function') {
      Audio.playReload();
    }
    if (activePlayer && activePlayer.alive) {
      const px = activePlayer.vehicle ? activePlayer.vehicle.x : activePlayer.x;
      const py = activePlayer.vehicle ? activePlayer.vehicle.y : activePlayer.y;
      const pz = (activePlayer.vehicle ? activePlayer.vehicle.z : activePlayer.z) || 0;
      spawnPopup(px, py, pz + 28, 'RELOAD', '#38bdf8', 0.85);
      if (typeof activePlayer.say === 'function' && (activePlayer.speechCooldown || 0) <= 0 && Math.random() < 0.55) {
        const reloadLine = (Audio && typeof Audio.pickLine === 'function' && (Audio.pickLine('player_reload') || Audio.pickLine('player_combat'))) || 'Reloading!';
        activePlayer.say(reloadLine, 1.6, { cooldown: 5.5 });
      }
    }
    return true;
  }

  function attemptActiveReload(player) {
    if (state.reloadTimer <= 0 || state.activeReloadAttempted || state.reloadDuration <= 0) {
      return false;
    }
    const w = getWeapon();
    const p = player || activePlayer;
    const px = p ? (p.vehicle ? p.vehicle.x : p.x) : 0;
    const py = p ? (p.vehicle ? p.vehicle.y : p.y) : 0;
    const pz = p ? ((p.vehicle ? p.vehicle.z : p.z) || 0) : 0;

    const progress = 1 - state.reloadTimer / state.reloadDuration;
    if (progress >= 0.46 && progress <= 0.74) {
      state.reloadTimer = 0;
      state.reloadDuration = 0;
      state.activeReloadAttempted = false;
      if (w && w.magSize > 0) {
        refillMagazineFromReserve(w);
        state.empoweredShots = state.ammo[w.id] || w.magSize;
      }
      if (Audio) {
        if (typeof Audio.playActiveReload === 'function') {
          Audio.playActiveReload();
        } else if (typeof Audio.playCrit === 'function') {
          Audio.playCrit();
        }
      }
      addStyleEvent('PERFECT RELOAD!', 75, px, py, p);
      return true;
    }

    state.activeReloadAttempted = true;
    state.reloadTimer += 0.35;
    state.reloadDuration += 0.35;
    if (Audio && typeof Audio.playClick === 'function') {
      Audio.playClick();
    }
    if (p && p.alive) {
      spawnPopup(px, py, pz + 30, 'JAMMED!', '#ef4444', 1.0);
    }
    return false;
  }

  function getAmmoInfo() {
    const w = getWeapon();
    const magSize = (w && w.magSize) ? w.magSize : 0;
    const current = magSize > 0
      ? (state.ammo[w.id] !== undefined ? state.ammo[w.id] : magSize)
      : 0;
    const reserve = magSize > 0
      ? (state.reserveAmmo[w.id] !== undefined ? state.reserveAmmo[w.id] : (w.reserveAmmo || 0))
      : 0;
    const reloading = state.reloadTimer > 0;
    const progress = reloading && state.reloadDuration > 0
      ? Math.max(0, Math.min(1, 1 - state.reloadTimer / state.reloadDuration))
      : 1;
    return {
      current,
      magSize,
      reserve,
      reloading,
      progress,
      activeReloadWindow: [0.46, 0.74],
      activeReloadAttempted: state.activeReloadAttempted,
      empowered: state.empoweredShots > 0,
      empoweredShots: state.empoweredShots
    };
  }

  function getVehicles() {
    return activeVehicles;
  }

  function isWeaponOwned(weaponId) {
    return state.ownedWeapons.has(weaponId);
  }

  function getOwnedWeapons() {
    return WEAPONS.filter((w) => state.ownedWeapons.has(w.id));
  }

  function selectWeapon(idx) {
    if (idx < 0 || idx >= WEAPONS.length) return false;
    let targetIdx = idx;
    const candidate = WEAPONS[targetIdx];
    if (!candidate || !state.ownedWeapons.has(candidate.id)) {
      const len = WEAPONS.length;
      const forwardStep = (state.selectedWeaponIdx + 1) % len;
      const backwardStep = (state.selectedWeaponIdx - 1 + len) % len;
      let dir = 0;
      if (idx === forwardStep) dir = 1;
      else if (idx === backwardStep) dir = -1;
      if (dir === 0) return false;
      let found = -1;
      for (let step = 1; step <= len; step++) {
        const probe = (state.selectedWeaponIdx + dir * step + len * 2) % len;
        if (WEAPONS[probe] && state.ownedWeapons.has(WEAPONS[probe].id)) {
          found = probe;
          break;
        }
      }
      if (found === -1) return false;
      targetIdx = found;
    }
    if (state.selectedWeaponIdx !== targetIdx) {
      state.selectedWeaponIdx = targetIdx;
      state.reloadTimer = 0;
      state.reloadDuration = 0;
      state.activeReloadAttempted = false;
      state.empoweredShots = 0;
    }
    return true;
  }

  function cycleWeapon(dir) {
    const stepDir = dir < 0 ? -1 : 1;
    const len = WEAPONS.length;
    for (let step = 1; step <= len; step++) {
      const probe = (state.selectedWeaponIdx + stepDir * step + len * 2) % len;
      if (WEAPONS[probe] && state.ownedWeapons.has(WEAPONS[probe].id)) {
        selectWeapon(probe);
        return WEAPONS[probe];
      }
    }
    return getWeapon();
  }

  function equipWeaponById(weaponId) {
    const idx = WEAPONS.findIndex((w) => w.id === weaponId);
    if (idx === -1 || !state.ownedWeapons.has(weaponId)) return false;
    return selectWeapon(idx);
  }

  function buyWeapon(weaponId, player) {
    const w = WEAPONS.find((x) => x.id === weaponId);
    if (!w) return { ok: false, reason: 'not_found' };
    if (state.ownedWeapons.has(w.id)) return { ok: false, reason: 'already_owned' };
    const p = player || activePlayer;
    if (!p || typeof p.cash !== 'number' || p.cash < (w.price || 0)) {
      return { ok: false, reason: 'insufficient_funds' };
    }
    p.cash -= (w.price || 0);
    state.ownedWeapons.add(w.id);
    state.ammo[w.id] = w.magSize || 0;
    state.reserveAmmo[w.id] = w.reserveAmmo || 0;
    equipWeaponById(w.id);
    p.equippedWeaponId = w.id;
    const px = p.vehicle ? p.vehicle.x : (p.x || 0);
    const py = p.vehicle ? p.vehicle.y : (p.y || 0);
    const pz = (p.vehicle ? p.vehicle.z : p.z) || 0;
    spawnPopup(px, py, pz + 32, `BOUGHT ${w.name.toUpperCase()}!`, '#22c55e', 1.35);
    if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
    return { ok: true, reason: 'purchased', weapon: w };
  }

  function buyAmmo(weaponId, player) {
    const w = WEAPONS.find((x) => x.id === weaponId);
    if (!w) return { ok: false, reason: 'not_found' };
    if (!state.ownedWeapons.has(w.id)) return { ok: false, reason: 'not_owned' };
    if (w.melee || !w.magSize || w.magSize <= 0) return { ok: false, reason: 'no_ammo_needed' };
    const cost = w.ammoPrice || 50;
    const p = player || activePlayer;
    if (!p || typeof p.cash !== 'number' || p.cash < cost) {
      return { ok: false, reason: 'insufficient_funds' };
    }
    p.cash -= cost;
    const pack = Math.max(w.magSize * 2, w.reserveAmmo || (w.magSize * 3));
    state.reserveAmmo[w.id] = (state.reserveAmmo[w.id] || 0) + pack;
    if ((state.ammo[w.id] || 0) <= 0) {
      refillMagazineFromReserve(w);
    }
    const px = p.vehicle ? p.vehicle.x : (p.x || 0);
    const py = p.vehicle ? p.vehicle.y : (p.y || 0);
    const pz = (p.vehicle ? p.vehicle.z : p.z) || 0;
    spawnPopup(px, py, pz + 28, `+${pack} ${(w.short || w.name).toUpperCase()} AMMO`, '#38bdf8', 1.15);
    if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
    return { ok: true, reason: 'purchased', added: pack, reserve: state.reserveAmmo[w.id] };
  }

  const WANTED_DECAY_BY_STAR = [0, 9.0, 10.5, 12.0, 13.5, 15.0, 16.0];

  function addHeat(amount) {
    const prevLevel = state.wantedLevel;
    state.heatScore = Math.min(600, state.heatScore + amount);
    const newLevel = Math.min(6, Math.floor(state.heatScore / 85) + (state.heatScore > 18 ? 1 : 0));
    if (newLevel > state.wantedLevel) {
      state.wantedLevel = newLevel;
      if (prevLevel === 0) {
        state.policeSpawnTimer = Math.max(state.policeSpawnTimer, 3.0);
      }
    }
    if (state.wantedLevel > 0 && state.wantedPhase === 'CLEAR') {
      state.wantedPhase = 'REPORTED';
      if (state.lastKnownPos.x === 0 && state.lastKnownPos.y === 0 && activePlayer) {
        const px = activePlayer.vehicle ? activePlayer.vehicle.x : activePlayer.x;
        const py = activePlayer.vehicle ? activePlayer.vehicle.y : activePlayer.y;
        state.lastKnownPos = { x: px || 0, y: py || 0 };
      }
    }
    state.evading = false;
    state.wantedDecayTimer = WANTED_DECAY_BY_STAR[Math.min(6, state.wantedLevel)] || 9.0;
  }

  function reportCrime(x, y, heatAmount = 22) {
    const fallbackX = activePlayer ? (activePlayer.vehicle ? activePlayer.vehicle.x : activePlayer.x) : 0;
    const fallbackY = activePlayer ? (activePlayer.vehicle ? activePlayer.vehicle.y : activePlayer.y) : 0;
    const cx = (typeof x === 'number' && isFinite(x)) ? x : (fallbackX || 0);
    const cy = (typeof y === 'number' && isFinite(y)) ? y : (fallbackY || 0);
    state.lastKnownPos = { x: cx, y: cy };
    if (state.wantedPhase === 'CLEAR') {
      state.wantedPhase = 'REPORTED';
    }
    addHeat(typeof heatAmount === 'number' && isFinite(heatAmount) ? heatAmount : 22);
  }

  function clearWanted() {
    state.wantedLevel = 0;
    state.heatScore = 0;
    state.wantedDecayTimer = 0;
    state.evading = false;
    state.busted = false;
    state.wantedPhase = 'CLEAR';
    state.spotted = false;
    state.lastKnownPos = { x: 0, y: 0 };
    state.searchAngle = 0;
    state.lastSpottedCar = null;
    state.playerShotAtPolice = false;
    state.recentGunshot = null;
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    if (World && typeof World.hasLineOfSight === 'function') {
      return Boolean(World.hasLineOfSight(x1, y1, x2, y2));
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return true;
    const steps = Math.max(2, Math.ceil(dist / 18));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + dx * t;
      const sy = y1 + dy * t;
      if (queryBuildingAt(sx, sy, 2)) {
        return false;
      }
    }
    return true;
  }

  function hasGunfireWitness(x, y, radius = 320) {
    if (!Array.isArray(activeNpcs) || activeNpcs.length === 0) return false;
    for (let i = 0; i < activeNpcs.length; i++) {
      const n = activeNpcs[i];
      if (!n || !n.alive || n.role === 'player') continue;
      const nx = n.vehicle ? n.vehicle.x : n.x;
      const ny = n.vehicle ? n.vehicle.y : n.y;
      if (Math.hypot(nx - x, ny - y) <= radius) {
        return true;
      }
    }
    return false;
  }

  function getWantedInfo() {
    return {
      level: state.wantedLevel,
      phase: state.wantedPhase,
      spotted: state.spotted,
      lastKnownPos: state.lastKnownPos,
      decayTimer: state.wantedDecayTimer
    };
  }

  function addSkid(x, y, angle) {
    pushCapped(state.skidMarks, { x, y, angle, life: 7 }, MAX_SKID_MARKS, 'skidMarks');
  }

  function emitDanger(x, y, radius, kind) {
    pushCapped(state.dangerEvents, {
      x,
      y,
      radius: radius || 280,
      kind: kind || 'gunshot',
      life: 0.45
    }, MAX_DANGER_EVENTS, 'dangerEvents');
  }

  function emitTelegraph(x1, y1, angle, duration = 0.24) {
    const life = (typeof duration === 'number' && duration > 0) ? duration : 0.24;
    pushCapped(state.telegraphs, {
      x1,
      y1,
      x2: x1 + Math.cos(angle) * 210,
      y2: y1 + Math.sin(angle) * 210,
      life,
      maxLife: life
    }, MAX_TELEGRAPHS, 'telegraphs');
  }

  function spawnParticles(x, y, z, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.7) * (speed || 110);
      pushCapped(state.particles, {
        x, y, z: z || 10,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: 20 + Math.random() * 65,
        color,
        size: 2.5 + Math.random() * 3.5,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7
      }, MAX_PARTICLES, 'particles');
    }
  }

  function spawnCasing(x, y, z, angle, weaponId) {
    // Eject to the right of the barrel with slight random spread
    const ejectAngle = angle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.55;
    const sp = 42 + Math.random() * 48;
    const wDef = WEAPONS.find((x) => x.id === weaponId);
    const isShell = weaponId === 'shotgun' || (wDef && wDef.category === 'shotguns');
    pushCapped(state.casings, {
      x,
      y,
      z: z || 14,
      vx: Math.cos(ejectAngle) * sp,
      vy: Math.sin(ejectAngle) * sp,
      vz: 48 + Math.random() * 38,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 14),
      color: isShell ? '#dc2626' : '#e5c158',
      length: isShell ? 4.2 : 3.0,
      life: 2.4 + Math.random() * 1.2,
      maxLife: 3.6
    }, MAX_CASINGS, 'casings');
  }

  function spawnDebris(x, y, count) {
    const colors = ['#1e293b', '#334155', '#475569', '#b91c1c', '#f97316'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 75 + Math.random() * 165;
      pushCapped(state.debris, {
        x,
        y,
        z: 10 + Math.random() * 10,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: 70 + Math.random() * 110,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 12),
        size: 3 + Math.random() * 4.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1.6 + Math.random() * 1.4,
        maxLife: 3.0
      }, MAX_DEBRIS, 'debris');
    }
  }

  const BLOOD_COLORS = ['#b91c1c', '#dc2626', '#7f1d1d'];

  function spawnBlood(x, y, dirAngle, heavy) {
    const baseAngle = (typeof dirAngle === 'number' && !Number.isNaN(dirAngle))
      ? dirAngle
      : Math.random() * Math.PI * 2;
    const weight = typeof heavy === 'number' ? Math.max(0.5, heavy) : (heavy ? 1.85 : 1.0);
    const isHeavy = weight >= 1.5;

    // Directional crimson splatter droplets into state.particles
    const dropCount = Math.round((isHeavy ? 11 : 6) * (weight > 2 ? 1.25 : 1));
    const coneSpread = isHeavy ? 1.15 : 0.78;
    for (let i = 0; i < dropCount; i++) {
      const a = baseAngle + (Math.random() - 0.5) * coneSpread;
      const sp = (55 + Math.random() * 115) * (isHeavy ? 1.22 : 1.0);
      const life = 0.28 + Math.random() * 0.34;
      pushCapped(state.particles, {
        x: x + Math.cos(a) * (2 + Math.random() * 3),
        y: y + Math.sin(a) * (2 + Math.random() * 3),
        z: 9 + Math.random() * 7,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: 24 + Math.random() * (isHeavy ? 72 : 52),
        color: BLOOD_COLORS[Math.floor(Math.random() * BLOOD_COLORS.length)],
        size: (isHeavy ? 2.4 : 1.9) + Math.random() * 2.5,
        life,
        maxLife: life
      }, MAX_PARTICLES, 'particles');
    }

    // Ground splatter decals into state.bloodDecals (capped at 180)
    const decalCount = weight >= 2 ? 4 : (isHeavy ? 3 : (Math.random() < 0.75 ? 2 : 1));
    for (let i = 0; i < decalCount; i++) {
      const sprayA = baseAngle + (Math.random() - 0.5) * (isHeavy ? 0.95 : 0.65);
      const dist = (4 + Math.random() * (isHeavy ? 20 : 12)) * (i === 0 ? 0.55 : 1.0);
      const dx = x + Math.cos(sprayA) * dist;
      const dy = y + Math.sin(sprayA) * dist;
      const rx = ((isHeavy ? 5.8 : 4.0) + Math.random() * (isHeavy ? 5.2 : 3.2)) * (weight > 2 ? 1.18 : 1.0);
      const ry = rx * (0.48 + Math.random() * 0.34);
      const maxLife = 22 + Math.random() * 10;
      pushCapped(state.bloodDecals, {
        x: dx,
        y: dy,
        rx,
        ry,
        rot: sprayA + (Math.random() - 0.5) * 0.35,
        life: maxLife,
        maxLife,
        targetScale: 1.0,
        curScale: 0.28 + Math.random() * 0.14,
        growSpeed: 6.0,
        color: BLOOD_COLORS[Math.floor(Math.random() * BLOOD_COLORS.length)]
      }, MAX_BLOOD_DECALS, 'bloodDecals');
    }
  }

  function addDownedBody(npc, hitAngle) {
    if (!npc) return null;
    if (npc._bodySpawned) return npc._downedBodyRef || null;
    npc._bodySpawned = true;
    const fallAngle = (typeof hitAngle === 'number' && !Number.isNaN(hitAngle))
      ? hitAngle + (Math.random() - 0.5) * 0.45
      : (npc.angle || 0);
    const maxLife = 90;
    const body = {
      x: npc.x,
      y: npc.y,
      z: npc.z || 0,
      angle: fallAngle,
      role: npc.role || 'civilian',
      outfit: npc.outfit || null,
      personality: npc.personality || 'local',
      parts: npc.parts ? Object.assign({}, npc.parts) : {},
      life: maxLife,
      maxLife
    };
    npc._downedBodyRef = body;
    pushCapped(state.downedBodies, body, MAX_DOWNED_BODIES, 'downedBodies');

    // Spawn an expanding crimson pool under the fallen body
    const poolLife = 95;
    const pool1 = {
      x: npc.x + Math.cos(fallAngle) * 2,
      y: npc.y + Math.sin(fallAngle) * 2,
      rx: 13.5 + Math.random() * 4.0,
      ry: 9.5 + Math.random() * 3.0,
      rot: fallAngle + (Math.random() - 0.5) * 0.3,
      life: poolLife,
      maxLife: poolLife,
      targetScale: 1.0,
      curScale: 0.14,
      growSpeed: 1.6,
      color: '#7f1d1d'
    };
    const pool2 = {
      x: npc.x - Math.cos(fallAngle) * 3.5 + (Math.random() - 0.5) * 4,
      y: npc.y - Math.sin(fallAngle) * 3.5 + (Math.random() - 0.5) * 4,
      rx: 8.5 + Math.random() * 3.5,
      ry: 6.5 + Math.random() * 2.5,
      rot: fallAngle + 0.6 + (Math.random() - 0.5) * 0.5,
      life: poolLife,
      maxLife: poolLife,
      targetScale: 1.0,
      curScale: 0.12,
      growSpeed: 1.35,
      color: '#b91c1c'
    };
    npc._downedBloodRefs = [pool1, pool2];
    pushCapped(state.bloodDecals, pool1, MAX_BLOOD_DECALS, 'bloodDecals');
    pushCapped(state.bloodDecals, pool2, MAX_BLOOD_DECALS, 'bloodDecals');
    return body;
  }

  function syncDownedBodyPosition(npc) {
    if (!npc || !npc._downedBodyRef) return;
    const body = npc._downedBodyRef;
    const dx = npc.x - body.x;
    const dy = npc.y - body.y;
    body.x = npc.x;
    body.y = npc.y;
    body.z = npc.z || 0;
    if (Array.isArray(npc._downedBloodRefs)) {
      for (let i = 0; i < npc._downedBloodRefs.length; i++) {
        const d = npc._downedBloodRefs[i];
        if (d) {
          d.x += dx;
          d.y += dy;
        }
      }
    }
  }

  function triggerExplosion(x, y, radius, damage, sourceVehicle, opts) {
    const options = opts || {};
    const blastRadius = (typeof radius === 'number' && radius > 0) ? radius : 110;
    const baseDmg = (typeof damage === 'number' && damage > 0) ? damage : 115;
    const vehMult = (typeof options.vehicleDamageMult === 'number' && options.vehicleDamageMult > 0)
      ? options.vehicleDamageMult
      : 1.0;
    const isIncendiary = Boolean(options.incendiary);
    const scale = Math.max(0.45, Math.min(1.5, blastRadius / 110));

    spawnParticles(x, y, 12, '#ff6b35', Math.round(22 * scale), 180 * scale);
    spawnParticles(x, y, 16, '#ffcf4d', Math.round(14 * scale), 130 * scale);
    spawnParticles(x, y, 18, '#334155', Math.round(10 * scale), 90 * scale);
    if (isIncendiary) {
      spawnParticles(x, y, 14, '#f97316', Math.round(16 * scale), 150 * scale);
      spawnParticles(x, y, 18, '#facc15', Math.round(10 * scale), 115 * scale);
    }
    spawnDebris(x, y, Math.max(4, Math.round(12 * scale)));
    state.muzzleFlashes.push({ x, y, z: 14, radius: Math.round(95 * scale), color: isIncendiary ? '#f97316' : '#ff9f43', life: 0.22 });
    state.shake = Math.max(state.shake, Math.min(18, 14 * scale));
    state.hitstopTimer = Math.max(state.hitstopTimer, 0.032);
    emitDanger(x, y, Math.max(260, Math.round(420 * scale)), 'explosion');
    if (options.playSound && Audio && typeof Audio.playExplosion === 'function') {
      Audio.playExplosion();
    }

    // Deal blast damage & knockback to nearby NPCs
    if (activeNpcs) {
      for (let i = 0; i < activeNpcs.length; i++) {
        const n = activeNpcs[i];
        if (!n || !n.alive || n.vehicle) continue;
        const dx = n.x - x;
        const dy = n.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist <= blastRadius) {
          const falloff = 1 - (dist / blastRadius) * 0.65;
          const blastDmg = Math.round(baseDmg * falloff);
          const blastAngPre = Math.atan2(dy, dx);
          const killed = n.damage(blastDmg, true, blastAngPre);
          const nx = dist > 0.01 ? dx / dist : Math.cos(Math.random() * Math.PI * 2);
          const ny = dist > 0.01 ? dy / dist : Math.sin(Math.random() * Math.PI * 2);
          const pushed = World.resolveMovement(n.x + nx * 24 * falloff, n.y + ny * 24 * falloff, n.radius, false);
          n.x = pushed.x;
          n.y = pushed.y;
          n._externalKnockback = true;
          syncDownedBodyPosition(n);
          const blastAngle = Math.atan2(ny, nx);
          spawnBlood(n.x, n.y, blastAngle, true);
          if (isIncendiary) {
            spawnParticles(n.x, n.y, 14, '#f97316', 6, 95);
          }
          if (killed) {
            addDownedBody(n, blastAngle);
            addHeat(n.role === 'police' || n.role === 'swat' ? 95 : 42);
            addStyleEvent('BLAST KILL!', 150, n.x, n.y, activePlayer);
            if (activeOnKill) activeOnKill(n);
          }
        }
      }
    }

    // Blast damage to on-foot player if standing inside the blast radius
    if (activePlayer && activePlayer.alive && !activePlayer.vehicle && !isLocoInvincible()) {
      const pDist = Math.hypot(activePlayer.x - x, activePlayer.y - y);
      if (pDist <= blastRadius) {
        const falloff = 1 - (pDist / blastRadius) * 0.7;
        activePlayer.damage(Math.round(Math.min(85, baseDmg * 0.55) * falloff), false);
        spawnBlood(activePlayer.x, activePlayer.y, Math.atan2(activePlayer.y - y, activePlayer.x - x), true);
      }
    }

    // Chain-reaction: ignite or damage nearby vehicles within blast radius
    if (activeVehicles) {
      for (let i = 0; i < activeVehicles.length; i++) {
        const v = activeVehicles[i];
        if (!v || v === sourceVehicle || v.destroyed) continue;
        const dx = v.x - x;
        const dy = v.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist <= blastRadius) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          const falloff = 1 - dist / (blastRadius + 20);
          const impulse = 120 * falloff;
          v.vx += nx * impulse;
          v.vy += ny * impulse;
          const vehDmg = Math.round(Math.max(95, baseDmg * 0.85 * vehMult) * Math.max(0.35, falloff));
          if (typeof v.damage === 'function') {
            v.damage(vehDmg, api);
          }
          if (!v.destroyed && (isIncendiary || falloff > 0.45)) {
            v.burning = true;
            if (typeof v.ignite === 'function') {
              v.ignite(5.5, api);
            }
          }
        }
      }
    }

    // Blast-shatter nearby breakable street props via spatial grid (O(1) lookup)
    if (World && typeof World.getNearbyColliders === 'function') {
      const blastProps = World.getNearbyColliders(x, y, blastRadius);
      for (let i = 0; i < blastProps.length; i++) {
        const c = blastProps[i];
        if (!c || !c.breakable || c.broken || (c.prop && c.prop.broken)) continue;
        const dx = c.x - x;
        const dy = c.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist <= blastRadius) {
          c.broken = true;
          if (c.prop) c.prop.broken = true;
          if (typeof World.launchFlyingProp === 'function') {
            const nx = dist > 0.01 ? dx / dist : 1;
            const ny = dist > 0.01 ? dy / dist : 0;
            const blastSpd = 180 * (1 - dist / (blastRadius + 24));
            World.launchFlyingProp(c, nx * blastSpd, ny * blastSpd, blastSpd, 1.4);
          }
        }
      }
    }
  }

  function spawnExplosion(x, y, sourceVehicle, customRadius) {
    return triggerExplosion(x, y, customRadius || 110, 115, sourceVehicle, { playSound: false });
  }

  function findAimAssistTarget(player, rawAngle, npcs, vehicles, fullAutoLock) {
    if (!player || !player.alive) {
      state.assistTarget = null;
      return null;
    }
    const origin = (player.vehicle && !player.vehicle.destroyed) ? player.vehicle : player;
    const w = getWeapon();
    const maxRange = w.melee ? Math.max(75, w.range * 1.05) : Math.max(90, w.range * 1.05);
    const hasDir = typeof rawAngle === 'number' && !Number.isNaN(rawAngle);
    const baseAngle = hasDir ? rawAngle : (origin.angle || 0);
    const maxHalfCone = fullAutoLock ? (hasDir ? 1.65 : Math.PI) : 0.56;

    function normalizeAngle(a) {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    }

    let best = null;
    let bestScore = Infinity;

    if (Array.isArray(npcs)) {
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.vehicle) continue;
        const isHostile = n.role === 'police' || n.role === 'swat' || n.role === 'tenant_hostile' || !!n.hostile || n.state === 'combat' || n.state === 'fight_back';
        const isMissionThreat = !!n.missionTag;
        if (!isHostile && !isMissionThreat) continue;
        const dx = n.x - origin.x;
        const dy = n.y - origin.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRange || dist < 1) continue;
        const ang = Math.atan2(dy, dx);
        const angDiff = Math.abs(normalizeAngle(ang - baseAngle));
        if (angDiff > maxHalfCone) continue;
        if (!hasLineOfSight(origin.x, origin.y, n.x, n.y)) continue;

        const prioBonus = isHostile ? -160 : -120;
        const score = dist + angDiff * 140 + prioBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { x: n.x, y: n.y, angle: ang, kind: 'npc', ref: n };
        }
      }
    }

    if (Array.isArray(vehicles)) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v || v.destroyed || v === player.vehicle) continue;
        const driverHostile = !!(v.driver && v.driver.alive && (v.driver.role === 'police' || v.driver.role === 'swat' || v.driver.role === 'tenant_hostile' || v.driver.hostile || v.driver.missionTag));
        const isFleeingMission = !!(v.isMissionTarget || v.missionTag || v.fleeing || (v.driver && (v.driver.role === 'tenant_flee' || v.driver.fleeing)));
        const isActivePolice = !!(v.isPolice && state.wantedLevel > 0);
        if (!isFleeingMission && !isActivePolice && !driverHostile) continue;

        const dx = v.x - origin.x;
        const dy = v.y - origin.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRange || dist < 1) continue;
        const ang = Math.atan2(dy, dx);
        const angDiff = Math.abs(normalizeAngle(ang - baseAngle));
        if (angDiff > maxHalfCone) continue;
        if (!hasLineOfSight(origin.x, origin.y, v.x, v.y)) continue;

        const prioBonus = isFleeingMission ? -120 : (isActivePolice ? -80 : -60);
        const score = dist + angDiff * 140 + prioBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { x: v.x, y: v.y, angle: ang, kind: 'vehicle', ref: v };
        }
      }
    }

    state.assistTarget = best;
    return best;
  }

  function firePlayerWeapon(player, aimAngle) {
    const w = getWeapon();
    if (!player || !player.alive || player.fireCooldown > 0) return false;

    const inVehicle = !!(player.vehicle && !player.vehicle.destroyed);
    const origin = inVehicle ? player.vehicle : player;
    const angle = typeof aimAngle === 'number' && !Number.isNaN(aimAngle) ? aimAngle : origin.angle;

    // Offset muzzle cleanly outside the vehicle chassis when firing a drive-by
    const muzzleOffset = inVehicle ? Math.max(18, origin.radius + 6) : 12;
    const sx = origin.x + Math.cos(angle) * muzzleOffset;
    const sy = origin.y + Math.sin(angle) * muzzleOffset;
    const sz = (origin.z || 0) + 15;

    const inheritVx = inVehicle ? (origin.vx || 0) * 0.25 : 0;
    const inheritVy = inVehicle ? (origin.vy || 0) * 0.25 : 0;

    // GOLDEN_GUN Loco Move: ultra-high-damage piercing golden magnum rounds with huge knockback & guaranteed crits
    if (state.activeLoco === 'GOLDEN_GUN' && state.goldenShots > 0) {
      activePlayer = player;
      state.goldenShots -= 1;
      player.fireCooldown = 0.28;
      if (Audio) {
        if (typeof Audio.playGunshot === 'function') Audio.playGunshot('rifle', WEAPONS[4]);
        if (typeof Audio.playCrit === 'function') Audio.playCrit();
      }
      state.shake = Math.min(16, Math.max(state.shake, 6.5));
      spawnCasing(origin.x + Math.cos(angle) * 6, origin.y + Math.sin(angle) * 6, sz, angle, 'rifle');
      pushCapped(state.muzzleFlashes, { x: sx, y: sy, z: sz, radius: 64, color: '#fde047', life: 0.12 }, MAX_MUZZLE_FLASHES, 'muzzleFlashes');
      spawnParticles(sx, sy, sz, '#fde047', 7, 130);
      emitDanger(origin.x, origin.y, 340, 'gunshot');
      state.recentGunshot = { x: origin.x, y: origin.y, ttl: 0.65 };
      if (state.wantedLevel === 0) {
        const witnessed = hasGunfireWitness(origin.x, origin.y, 320);
        if (witnessed) {
          state.lastKnownPos = { x: origin.x, y: origin.y };
          addHeat(6);
        } else {
          addHeat(1.5);
        }
      }

      const goldenSpeed = 860;
      state.bullets.push({
        x: sx,
        y: sy,
        z: sz,
        sx,
        sy,
        vx: Math.cos(angle) * goldenSpeed + inheritVx,
        vy: Math.sin(angle) * goldenSpeed + inheritVy,
        damage: 180,
        fromPlayer: true,
        life: 0.72,
        color: '#fde047',
        melee: false,
        weaponId: 'golden_gun',
        isCrit: true,
        golden: true,
        piercing: true,
        pierceHits: [],
        knockback: 46,
        hitstun: 0.5
      });

      if (state.goldenShots <= 0) {
        clearActiveLoco();
      }
      return true;
    }

    if (w.melee) {
      // 3-hit melee combo: 0 = Jab, 1 = Cross, 2 = Heavy Hook (1.5x damage + strong knockback + hitstun)
      const step = state.meleeComboTimer > 0 ? state.meleeComboStep : 0;
      const isHeavy = step === 2;
      const dmgMult = isHeavy ? 1.5 : (step === 1 ? 1.15 : 1.0);
      const knockback = isHeavy ? 34 : (step === 1 ? 16 : 9);
      const hitstun = isHeavy ? 0.65 : (step === 1 ? 0.25 : 0.14);
      const comboName = isHeavy ? 'heavy_hook' : (step === 1 ? 'cross' : 'jab');

      player.fireCooldown = isHeavy ? w.fireRate * 1.15 : w.fireRate * 0.78;
      state.meleeComboStep = (step + 1) % 3;
      state.meleeComboTimer = 0.95;

      Audio.playGunshot('fists', w);

      // Lunge player slightly forward when on foot
      if (!inVehicle) {
        const lungeDist = isHeavy ? 12 : (step === 1 ? 8 : 5);
        const lunged = World.resolveMovement(
          player.x + Math.cos(angle) * lungeDist,
          player.y + Math.sin(angle) * lungeDist,
          player.radius,
          false,
          { prevX: player.x, prevY: player.y, currentZ: player.z || 0 }
        );
        player.x = lunged.x;
        player.y = lunged.y;
      }

      // Push visual swing arc
      const arcLife = isHeavy ? 0.22 : 0.15;
      state.meleeArcs.push({
        x: origin.x,
        y: origin.y,
        z: sz,
        angle,
        radius: isHeavy ? 34 : 26,
        arcSpan: isHeavy ? 1.75 : 1.2,
        comboStep: step,
        comboName,
        heavy: isHeavy,
        color: isHeavy ? '#ff6b35' : (w.color || '#ffcf4d'),
        life: arcLife,
        maxLife: arcLife
      });

      state.shake = Math.max(state.shake, isHeavy ? 3.2 : 1.0);

      const swingX = origin.x + Math.cos(angle) * (inVehicle ? muzzleOffset : 14);
      const swingY = origin.y + Math.sin(angle) * (inVehicle ? muzzleOffset : 14);
      state.bullets.push({
        x: swingX,
        y: swingY,
        z: sz,
        vx: Math.cos(angle) * w.speed + inheritVx,
        vy: Math.sin(angle) * w.speed + inheritVy,
        damage: Math.round(w.damage * dmgMult),
        fromPlayer: true,
        life: (isHeavy ? w.range * 1.18 : w.range) / w.speed,
        color: isHeavy ? '#ff6b35' : w.color,
        melee: true,
        comboStep: step,
        heavy: isHeavy,
        knockback,
        hitstun
      });
      return true;
    }

    // Firearm reload & magazine checks
    activePlayer = player;
    if (state.reloadTimer > 0) return false;
    if (w.magSize && w.magSize > 0) {
      if (state.ammo[w.id] === undefined) state.ammo[w.id] = w.magSize;
      if (state.ammo[w.id] <= 0) {
        startReload();
        return false;
      }
      state.ammo[w.id]--;
    }

    // Peek briefly when firing from cover
    if (!inVehicle && player.inCover) {
      player.peeking = true;
      player.aimHoldTimer = Math.max(player.aimHoldTimer || 0, 0.45);
    }

    // Firearm / Heavy firing
    const projType = w.projType || 'bullet';
    const projSpeed = w.projSpeed || w.speed || 720;
    const isSilenced = Boolean(w.silenced);
    const isExplosive = projType === 'rocket' || projType === 'homing_rocket' || projType === 'grenade';
    const isRail = projType === 'rail';

    player.fireCooldown = w.fireRate;
    Audio.playGunshot(w.id, w);

    // Weapon-appropriate screen shake scaled by soundPunch / category
    const shakeMap = {
      pistol: 1.8,
      smg: 1.5,
      rifle: 3.4,
      shotgun: 6.0
    };
    const baseShake = shakeMap[w.id] || (
      isSilenced ? 0.9 :
      isExplosive ? 7.2 :
      isRail ? 7.8 :
      w.category === 'snipers' ? 5.8 :
      w.category === 'shotguns' ? 6.2 :
      w.category === 'heavy' ? 4.2 :
      2.2 * (w.soundPunch || 1.0)
    );
    state.shake = Math.min(16, Math.max(state.shake, baseShake) + baseShake * 0.2);

    // Eject spinning brass/shell casing for conventional firearms
    if (!isExplosive && !isRail) {
      spawnCasing(origin.x + Math.cos(angle) * 6, origin.y + Math.sin(angle) * 6, sz, angle, w.id);
    }

    // Muzzle smoke wisps (backblast smoke for rockets)
    const smokeCount = isExplosive ? 5 : (isSilenced ? 1 : 2);
    for (let sm = 0; sm < smokeCount; sm++) {
      const smAng = (isExplosive && sm >= 2 ? angle + Math.PI : angle) + (Math.random() - 0.5) * 0.7;
      const smSpd = (isExplosive ? 35 : 18) + Math.random() * 26;
      pushCapped(state.particles, {
        x: sx,
        y: sy,
        z: sz + Math.random() * 3,
        vx: Math.cos(smAng) * smSpd,
        vy: Math.sin(smAng) * smSpd,
        vz: 24 + Math.random() * 22,
        color: isRail ? '#67e8f9' : (sm === 0 ? '#cbd5e1' : '#94a3b8'),
        size: (isExplosive ? 4.2 : 3.0) + Math.random() * 2.5,
        life: 0.26 + Math.random() * 0.18,
        maxLife: 0.44
      }, MAX_PARTICLES, 'particles');
    }

    const flashColor = w.tracerColor || w.color || '#ffe082';
    pushCapped(state.muzzleFlashes, {
      x: sx,
      y: sy,
      z: sz,
      radius: isSilenced ? 18 : (isExplosive || isRail ? 62 : 42),
      color: flashColor,
      life: isSilenced ? 0.045 : (isRail ? 0.14 : 0.08)
    }, MAX_MUZZLE_FLASHES, 'muzzleFlashes');

    // Silenced weapons do NOT alert nearby civilians or auto-report wanted stars from sound alone
    if (!isSilenced) {
      emitDanger(origin.x, origin.y, isExplosive ? 420 : 300, isExplosive ? 'explosion' : 'gunshot');
      state.recentGunshot = { x: origin.x, y: origin.y, ttl: 0.65 };
      // Witness-aware public gunshot heat: full +6 if witnessed within 320u, +1.5 in an empty alley
      if (state.wantedLevel === 0) {
        const witnessed = hasGunfireWitness(origin.x, origin.y, 320);
        if (witnessed) {
          state.lastKnownPos = { x: origin.x, y: origin.y };
          addHeat(6);
        } else {
          addHeat(1.5);
        }
      }
    }

    // Dynamic spread: tighter in cover (0.55x) or shootdodge (0.65x), wider when sprinting (1.45x)
    let spreadMult = 1.0;
    if (!inVehicle && player.inCover) {
      spreadMult = 0.55;
    } else if (!inVehicle && player.shootdodging) {
      spreadMult = 0.65;
    } else if (!inVehicle && player.sprinting) {
      spreadMult = 1.45;
    }
    const effectiveSpread = w.spread * spreadMult;

    // Precision crit chance: 28% while shootdodging or in cover/standing still with precision weapons -> 1.75x damage
    const standingStill = !inVehicle && Math.hypot(player.vx || 0, player.vy || 0) < 12;
    const critEligible = (!inVehicle && player.shootdodging) || ((
      w.id === 'pistol' || w.id === 'rifle' || w.id === 'revolver' ||
      w.id === 'deagle' || w.id === 'golden_revolver' || w.category === 'snipers'
    ) && ((!inVehicle && player.inCover) || standingStill));
    const isCrit = critEligible && Math.random() < 0.28;
    const isEmpowered = state.empoweredShots > 0;
    if (isEmpowered) state.empoweredShots--;
    let shotDamage = isCrit ? Math.round(w.damage * 1.75) : w.damage;
    if (isEmpowered) shotDamage = Math.round(shotDamage * 1.2);

    const pelletCount = w.pellets || 1;
    const pierceVal = w.pierce || 0;
    for (let p = 0; p < pelletCount; p++) {
      const spread = (Math.random() - 0.5) * effectiveSpread;
      const a = angle + spread;
      const projLife = projType === 'grenade'
        ? 0.85
        : (isRail ? Math.max(0.22, w.range / projSpeed) : (w.range / projSpeed));
      state.bullets.push({
        x: sx,
        y: sy,
        z: sz,
        sx,
        sy,
        vx: Math.cos(a) * projSpeed + inheritVx,
        vy: Math.sin(a) * projSpeed + inheritVy,
        vz: projType === 'grenade' ? 140 : 0,
        gravity: projType === 'grenade' ? 380 : 0,
        bounced: false,
        damage: shotDamage,
        fromPlayer: true,
        life: projLife,
        maxLife: projLife,
        color: (isCrit || isEmpowered) && !isRail ? '#fde047' : flashColor,
        tracerColor: flashColor,
        melee: false,
        weaponId: w.id,
        projType,
        projSpeed,
        splashRadius: w.splashRadius || 0,
        vehicleDamageMult: w.vehicleDamageMult !== undefined ? w.vehicleDamageMult : 0.85,
        pierce: pierceVal,
        pierceRemaining: pierceVal,
        hitSet: pierceVal > 0 ? new Set() : null,
        incendiary: Boolean(w.incendiary),
        silenced: isSilenced,
        isRail,
        turnRate: projType === 'homing_rocket' ? 4.2 : 0,
        homingRange: projType === 'homing_rocket' ? 520 : 0,
        isCrit,
        empowered: isEmpowered
      });
    }
    return true;
  }

  function fireNPCWeapon(npc, aimAngle, weaponId) {
    // At 1 star, police officers pursue to arrest and are non-lethal unless shot at
    if (npc && (npc.role === 'police' || npc.role === 'swat')) {
      if (state.wantedLevel === 1 && !state.playerShotAtPolice) {
        return;
      }
      if (state.wantedLevel > 0 && !state.spotted) {
        return;
      }
    }
    if (npc) {
      npc.recoilKick = 1.0;
    }
    const w = WEAPONS.find((x) => x.id === weaponId) || WEAPONS[1];
    if (Audio && typeof Audio.playGunshot === 'function') {
      Audio.playGunshot(w.id, w);
    }
    const sx = npc.x + Math.cos(aimAngle) * 12;
    const sy = npc.y + Math.sin(aimAngle) * 12;
    const sz = (npc.z || 0) + 15;
    pushCapped(state.muzzleFlashes, { x: sx, y: sy, z: sz, radius: weaponId === 'shotgun' ? 44 : 34, color: '#ffcf4d', life: 0.07 }, MAX_MUZZLE_FLASHES, 'muzzleFlashes');
    emitDanger(npc.x, npc.y, 240, 'gunshot');

    if (weaponId === 'shotgun') {
      const pellets = 3;
      for (let p = 0; p < pellets; p++) {
        const offset = (p - 1) * 0.11 + (Math.random() - 0.5) * 0.07;
        const a = aimAngle + offset;
        state.bullets.push({
          x: sx,
          y: sy,
          z: sz,
          vx: Math.cos(a) * (w.speed * 0.68),
          vy: Math.sin(a) * (w.speed * 0.68),
          damage: Math.max(5, Math.round((w.damage || 18) * 0.24)),
          fromPlayer: false,
          life: 0.42,
          color: '#fb923c',
          melee: false
        });
      }
      return;
    }

    const spread = (Math.random() - 0.5) * 0.16;
    const a = aimAngle + spread;
    state.bullets.push({
      x: sx,
      y: sy,
      z: sz,
      vx: Math.cos(a) * (w.speed * 0.72),
      vy: Math.sin(a) * (w.speed * 0.72),
      damage: Math.max(6, Math.round(w.damage * 0.33)),
      fromPlayer: false,
      life: 0.55,
      color: '#ff4b5c',
      melee: false
    });
  }

  function rayClear(v, angle, maxDist, vehicles) {
    const steps = 4;
    const pad = v.radius * 0.78;
    for (let s = 1; s <= steps; s++) {
      const d = (maxDist * s) / steps;
      const fx = v.x + Math.cos(angle) * d;
      const fy = v.y + Math.sin(angle) * d;
      if (fx < 28 || fx > (World.WIDTH || World.SIZE) - 28 || fy < 28 || fy > (World.HEIGHT || World.SIZE) - 28) return (s - 1) / steps;
      if (World.collidesBuilding(fx, fy, pad) || World.isWater(fx, fy)) return (s - 1) / steps;
      for (let j = 0; j < vehicles.length; j++) {
        const other = vehicles[j];
        if (other === v || (other.driver && other.driver.role === 'player')) continue;
        if (Math.hypot(other.x - fx, other.y - fy) < pad + other.radius * 0.65) {
          return (s - 1) / steps;
        }
      }
    }
    return 1;
  }

  // Strict rebalanced police caps (no overwhelming swarms)
  const POLICE_SPAWN_COOLDOWNS = [11.0, 11.0, 9.0, 7.5, 6.0, 5.0, 4.2];
  const MAX_POLICE_CRUISERS_BY_STAR = [0, 1, 2, 2, 3, 4, 4];
  const MAX_FOOT_OFFICERS_BY_STAR = [0, 2, 3, 4, 5, 6, 6];
  const POLICE_VISION_RANGE = 400;
  const POLICE_GUNSHOT_HEAR_RANGE = 230;
  const SQUAD_SEPARATION_DIST = 56;

  function getPoliceChaseSpeedCap(starLevel, v) {
    const baseMax = Math.min((v && v.maxSpeed) || 238, 238);
    // ~88% of 238 (~210 u/s) at 1-2 stars, ~232 u/s at 3+ stars (zero rubber-banding)
    return (starLevel || 0) <= 2
      ? Math.min(210, baseMax * 0.88)
      : Math.min(232, baseMax * 0.975);
  }

  function assignSquadRole(starLevel, idx) {
    if (starLevel <= 1) return state.playerShotAtPolice ? 'suppress' : 'arrest';
    if (starLevel === 2) return (idx % 2 === 0) ? 'suppress' : 'cover';
    return (idx % 2 === 1) ? 'flanker' : 'suppress';
  }

  function computeSquadSeparation(cop, activeOfficers) {
    let fx = 0;
    let fy = 0;
    if (!cop || !Array.isArray(activeOfficers)) return { fx: 0, fy: 0 };

    for (let i = 0; i < activeOfficers.length; i++) {
      const other = activeOfficers[i];
      if (!other || other === cop || !other.alive || other.vehicle) continue;
      const dx = cop.x - other.x;
      const dy = cop.y - other.y;
      const dist = Math.hypot(dx, dy);
      if (dist < SQUAD_SEPARATION_DIST) {
        const strength = (SQUAD_SEPARATION_DIST - dist) / SQUAD_SEPARATION_DIST;
        if (dist > 0.01) {
          fx += (dx / dist) * strength;
          fy += (dy / dist) * strength;
        } else {
          // Deterministic tie-breaker when two officers start on the exact same pixel
          const ang = (i * 2.39996) % (Math.PI * 2);
          fx += Math.cos(ang);
          fy += Math.sin(ang);
        }
      }
    }

    const mag = Math.hypot(fx, fy);
    if (mag > 1.25) {
      fx = (fx / mag) * 1.25;
      fy = (fy / mag) * 1.25;
    }
    return { fx, fy };
  }

  function isShieldedByVehicle(cx, cy, threatX, threatY, v) {
    if (!v || v.destroyed || v.isSeaplane) return false;
    const vx = v.x - threatX;
    const vy = v.y - threatY;
    const vDist = Math.hypot(vx, vy);
    if (vDist < 1) return false;
    const ux = vx / vDist;
    const uy = vy / vDist;

    // Cover point must lie on the far side of the vehicle away from the threat
    const relX = cx - v.x;
    const relY = cy - v.y;
    const relDist = Math.hypot(relX, relY);
    if (relDist < 1) return false;
    const dot = (relX / relDist) * ux + (relY / relDist) * uy;
    if (dot < 0.45) return false;

    // Ray from threat to cover point should pass through the vehicle's hull radius
    const segX = cx - threatX;
    const segY = cy - threatY;
    const segLenSq = segX * segX + segY * segY;
    if (segLenSq < 1) return false;
    const t = Math.max(0, Math.min(1, (vx * segX + vy * segY) / segLenSq));
    const closestX = threatX + segX * t;
    const closestY = threatY + segY * t;
    return Math.hypot(v.x - closestX, v.y - closestY) <= (v.radius || 20) + 6;
  }

  function computePeekPosition(cx, cy, threatX, threatY, copRadius) {
    const dx = threatX - cx;
    const dy = threatY - cy;
    const d = Math.hypot(dx, dy) || 1;
    const perpX = -dy / d;
    const perpY = dx / d;
    const step = 24;
    const rad = (copRadius || 10) + 2;

    let best = null;
    for (let s = 0; s < 2; s++) {
      const sign = s === 0 ? 1 : -1;
      const px = cx + perpX * step * sign;
      const py = cy + perpY * step * sign;
      if (World.collidesBuilding(px, py, rad) || World.isWater(px, py)) continue;
      const clearShot = hasLineOfSight(px, py, threatX, threatY);
      if (clearShot) {
        return { x: px, y: py };
      }
      if (!best) best = { x: px, y: py };
    }
    return best || { x: cx + perpX * step, y: cy + perpY * step };
  }

  function findTacticalCover(cop, threatX, threatY, vehicles, activeOfficers) {
    if (!cop) return null;
    const copRad = cop.radius || 10;
    const pad = copRad + 8;
    const maxScanDist = 220;
    const worldW = (World && (World.WIDTH || World.SIZE)) || 6400;
    const worldH = (World && (World.HEIGHT || World.SIZE)) || 8000;

    let best = null;
    let bestScore = Infinity;

    const evaluateCandidate = (cx, cy, nx, ny, kind, ref) => {
      if (cx < 24 || cx > worldW - 24 || cy < 24 || cy > worldH - 24) return;
      const distFromCop = Math.hypot(cx - cop.x, cy - cop.y);
      if (distFromCop > maxScanDist) return;

      const distToThreat = Math.hypot(cx - threatX, cy - threatY);
      if (distToThreat < 82 || distToThreat > 325) return;

      if (World.collidesBuilding(cx, cy, copRad + 2) || World.isWater(cx, cy)) return;

      const losBlocked = !hasLineOfSight(cx, cy, threatX, threatY);
      const vehShielded = kind === 'vehicle' && isShieldedByVehicle(cx, cy, threatX, threatY, ref);
      if (!losBlocked && !vehShielded) return;

      // Prefer ideal tactical range 110..270 units from the threat
      let rangePenalty = 0;
      if (distToThreat < 110) rangePenalty = (110 - distToThreat) * 2.2;
      else if (distToThreat > 270) rangePenalty = (distToThreat - 270) * 1.8;
      else rangePenalty = Math.abs(distToThreat - 185) * 0.25;

      // Penalize spots already occupied or claimed by squadmates within 56 units
      let crowdPenalty = 0;
      const squad = activeOfficers || activeNpcs;
      if (Array.isArray(squad)) {
        for (let k = 0; k < squad.length; k++) {
          const other = squad[k];
          if (!other || other === cop || !other.alive || other.vehicle) continue;
          if (other.role !== 'police' && other.role !== 'swat') continue;
          const ox = (other.coverPos && typeof other.coverPos.x === 'number') ? other.coverPos.x : other.x;
          const oy = (other.coverPos && typeof other.coverPos.y === 'number') ? other.coverPos.y : other.y;
          const dOther = Math.hypot(cx - ox, cy - oy);
          if (dOther < SQUAD_SEPARATION_DIST) {
            crowdPenalty += (SQUAD_SEPARATION_DIST - dOther) * 3.5;
          }
        }
      }

      const kindBonus = kind === 'building' ? -14 : 0;
      const score = distFromCop * 0.9 + rangePenalty + crowdPenalty + kindBonus;
      if (score < bestScore) {
        bestScore = score;
        const peekPos = computePeekPosition(cx, cy, threatX, threatY, copRad);
        best = {
          x: cx,
          y: cy,
          peekX: peekPos.x,
          peekY: peekPos.y,
          normalX: nx,
          normalY: ny,
          kind,
          ref,
          distToThreat,
          distFromCop
        };
      }
    };

    // 1. Scan nearby building corners within 220 units via spatial grid
    const buildings = queryNearbyBuildings(cop.x, cop.y, maxScanDist);
    if (Array.isArray(buildings)) {
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (!b) continue;
        const nearX = Math.max(b.x, Math.min(b.x + b.w, cop.x));
        const nearY = Math.max(b.y, Math.min(b.y + b.d, cop.y));
        if (Math.hypot(nearX - cop.x, nearY - cop.y) > maxScanDist) continue;

        const corners = [
          { x: b.x - pad, y: b.y - pad, nx: -0.707, ny: -0.707 },
          { x: b.x + b.w + pad, y: b.y - pad, nx: 0.707, ny: -0.707 },
          { x: b.x - pad, y: b.y + b.d + pad, nx: -0.707, ny: 0.707 },
          { x: b.x + b.w + pad, y: b.y + b.d + pad, nx: 0.707, ny: 0.707 },
          { x: b.x + b.w * 0.5, y: b.y - pad, nx: 0, ny: -1 },
          { x: b.x + b.w * 0.5, y: b.y + b.d + pad, nx: 0, ny: 1 },
          { x: b.x - pad, y: b.y + b.d * 0.5, nx: -1, ny: 0 },
          { x: b.x + b.w + pad, y: b.y + b.d * 0.5, nx: 1, ny: 0 }
        ];
        for (let c = 0; c < corners.length; c++) {
          const pt = corners[c];
          evaluateCandidate(pt.x, pt.y, pt.nx, pt.ny, 'building', b);
        }
      }
    }

    // 2. Scan nearby stationary vehicles within 220 units
    if (Array.isArray(vehicles)) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v || v.destroyed || v.isSeaplane) continue;
        if (typeof v.getSpeed === 'function' && v.getSpeed() > 45) continue;
        const dCop = Math.hypot(v.x - cop.x, v.y - cop.y);
        if (dCop > maxScanDist) continue;

        const awayX = v.x - threatX;
        const awayY = v.y - threatY;
        const awayD = Math.hypot(awayX, awayY);
        if (awayD < 60) continue;
        const ux = awayX / awayD;
        const uy = awayY / awayD;
        const snap = (v.radius || 20) + copRad + 7;
        evaluateCandidate(v.x + ux * snap, v.y + uy * snap, ux, uy, 'vehicle', v);
      }
    }

    return best;
  }

  function pickSearchOffsetAroundLKP(lkpX, lkpY, seedAngle) {
    const worldW = (World && (World.WIDTH || World.SIZE)) || 6400;
    const worldH = (World && (World.HEIGHT || World.SIZE)) || 8000;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = (attempt === 0 && typeof seedAngle === 'number')
        ? seedAngle
        : Math.random() * Math.PI * 2;
      const r = 45 + Math.random() * 115; // within +/-160u of LKP
      const sx = Math.max(40, Math.min(worldW - 40, lkpX + Math.cos(ang) * r));
      const sy = Math.max(40, Math.min(worldH - 40, lkpY + Math.sin(ang) * r));
      if (!World.collidesBuilding(sx, sy, 14) && !World.isWater(sx, sy)) {
        return { x: sx, y: sy };
      }
    }
    return { x: lkpX, y: lkpY };
  }

  function isHidingBehindBuilding(px, py, activeOfficers, vehicles) {
    // Check if player is adjacent to a building that breaks LOS to LKP or nearby police
    const nearWall = (
      World.collidesBuilding(px + 26, py, 4) ||
      World.collidesBuilding(px - 26, py, 4) ||
      World.collidesBuilding(px, py + 26, 4) ||
      World.collidesBuilding(px, py - 26, 4)
    );
    if (!nearWall) return false;
    if (state.lastKnownPos && (state.lastKnownPos.x !== 0 || state.lastKnownPos.y !== 0)) {
      if (!hasLineOfSight(px, py, state.lastKnownPos.x, state.lastKnownPos.y)) {
        return true;
      }
    }
    for (let i = 0; i < activeOfficers.length; i++) {
      const n = activeOfficers[i];
      if (!n || !n.alive) continue;
      if (!hasLineOfSight(n.x, n.y, px, py)) return true;
    }
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v || !v.isPolice || v.destroyed) continue;
      if (!hasLineOfSight(v.x, v.y, px, py)) return true;
    }
    return false;
  }

  function moveOfficerWithAvoidance(cop, dirX, dirY, speed, sep, dt) {
    const baseSpd = Math.max(0, speed || 0);
    let vx = dirX * baseSpd + sep.fx * 82;
    let vy = dirY * baseSpd + sep.fy * 82;
    const totalSpd = Math.hypot(vx, vy);
    const maxAllowed = Math.max(baseSpd, (cop.pursuitSpeed || 100) * 1.12);
    if (totalSpd > maxAllowed && totalSpd > 0.001) {
      vx = (vx / totalSpd) * maxAllowed;
      vy = (vy / totalSpd) * maxAllowed;
    }
    if (Math.hypot(vx, vy) < 1) {
      cop.vx = 0;
      cop.vy = 0;
      return 0;
    }

    let moveAng = Math.atan2(vy, vx);
    const rad = cop.radius || 10;
    const probeX = cop.x + Math.cos(moveAng) * 20;
    const probeY = cop.y + Math.sin(moveAng) * 20;
    if (World.collidesBuilding(probeX, probeY, rad + 2) || World.isWater(probeX, probeY)) {
      const leftClear = !World.collidesBuilding(
        cop.x + Math.cos(moveAng - 0.85) * 22,
        cop.y + Math.sin(moveAng - 0.85) * 22,
        rad + 2
      );
      const rightClear = !World.collidesBuilding(
        cop.x + Math.cos(moveAng + 0.85) * 22,
        cop.y + Math.sin(moveAng + 0.85) * 22,
        rad + 2
      );
      if (leftClear || rightClear) {
        moveAng += leftClear ? -0.85 : 0.85;
        const spdNow = Math.hypot(vx, vy);
        vx = Math.cos(moveAng) * spdNow;
        vy = Math.sin(moveAng) * spdNow;
      }
    }

    const prevX = cop.x;
    const prevY = cop.y;
    const res = World.resolveMovement(cop.x + vx * dt, cop.y + vy * dt, rad, false, { prevX, prevY, currentZ: cop.z || 0 });
    cop.x = res.x;
    cop.y = res.y;
    cop.vx = vx;
    cop.vy = vy;
    cop.moveAngle = moveAng;
    const distMoved = Math.hypot(cop.x - prevX, cop.y - prevY);
    if (typeof cop.updateAnimationState === 'function') {
      cop.updateAnimationState(dt, distMoved);
    }
    return distMoved;
  }

  function pickOfficerWeaponId(cop, distToPlayer) {
    if (cop.role === 'swat') {
      return distToPlayer < 175 && cop.squadRole === 'flanker' ? 'shotgun' : 'rifle';
    }
    if (state.wantedLevel <= 2) {
      return 'pistol';
    }
    // 3-Star+: pistol + shotgun mix
    if (cop.squadRole === 'flanker' && distToPlayer < 195) {
      return 'shotgun';
    }
    return 'pistol';
  }

  function updateTacticalOfficer(cop, idx, dt, px, py, vehicles, activeOfficers, isSearching) {
    if (!cop || !cop.alive || cop.vehicle) return;

    // Prevent entities.js updateNPC from firing its own legacy bursts
    cop.burstCooldown = 99;
    if (cop.hitstunTimer > 0) {
      cop.inCover = false;
      cop.peeking = false;
      return;
    }

    if (cop.tacticFireCd > 0) cop.tacticFireCd = Math.max(0, cop.tacticFireCd - dt);
    if (cop.coverRescanTimer > 0) cop.coverRescanTimer = Math.max(0, cop.coverRescanTimer - dt);
    if (typeof cop.flankSign !== 'number' || cop.flankSign === 0) {
      cop.flankSign = (idx % 2 === 0) ? 1 : -1;
    }

    const sep = computeSquadSeparation(cop, activeOfficers);

    // ------------------------------------------------------------------
    // STATE: SEARCH_LKP (True Blindness — NEVER steer toward player!)
    // ------------------------------------------------------------------
    if (isSearching) {
      cop.tacticState = 'SEARCH_LKP';
      cop.inCover = false;
      cop.takingCover = false;
      cop.peeking = false;
      cop.coverPos = null;
      cop.state = 'combat';

      cop.searchRefreshTimer = (cop.searchRefreshTimer || 0) - dt;
      const distToSearch = cop.searchTarget
        ? Math.hypot(cop.searchTarget.x - cop.x, cop.searchTarget.y - cop.y)
        : Infinity;

      if (!cop.searchTarget || distToSearch < 22 || cop.searchRefreshTimer <= 0) {
        const seedAng = state.searchAngle + idx * 1.57;
        cop.searchTarget = pickSearchOffsetAroundLKP(state.lastKnownPos.x, state.lastKnownPos.y, seedAng);
        cop.searchRefreshTimer = 3.2 + Math.random() * 2.2;
      }

      const sdx = cop.searchTarget.x - cop.x;
      const sdy = cop.searchTarget.y - cop.y;
      const sDist = Math.hypot(sdx, sdy);
      if (sDist > 14) {
        const ang = Math.atan2(sdy, sdx);
        moveOfficerWithAvoidance(cop, sdx / sDist, sdy / sDist, (cop.walkSpeed || 54) * 1.45, sep, dt);
        cop.angle = ang;
        cop.facingAngle = ang;
      } else {
        // Cautiously scan corners around LKP
        moveOfficerWithAvoidance(cop, 0, 0, 0, sep, dt);
        cop.angle = (cop.angle || 0) + Math.sin(state.searchAngle * 2 + idx) * dt * 1.4;
        cop.facingAngle = cop.angle;
      }
      return;
    }

    // ------------------------------------------------------------------
    // PLAYER SPOTTED: Tactical Engagement
    // ------------------------------------------------------------------
    cop.searchTarget = null;
    cop.state = 'combat';
    const dx = px - cop.x;
    const dy = py - cop.y;
    const dist = Math.hypot(dx, dy);
    const angleToPlayer = Math.atan2(dy, dx);
    const pursuitSpd = cop.pursuitSpeed || 100;
    const shootRange = cop.role === 'swat' ? 295 : 265;

    // 1-Star arrest-only unless player shot at police
    if (state.wantedLevel === 1 && !state.playerShotAtPolice) {
      if (cop.tacticState !== 'ARREST' && typeof cop.say === 'function' && (cop.speechCooldown || 0) <= 0 && dist < 380) {
        cop.say(Math.random() < 0.55 ? 'LPD! Freeze!' : 'Hands up! Don\'t move!', 2.4, { cooldown: 6.5, playerPos: { x: px, y: py }, priority: 'high' });
      }
      cop.tacticState = 'ARREST';
      cop.inCover = false;
      cop.takingCover = false;
      cop.peeking = false;
      cop.angle = angleToPlayer;
      cop.facingAngle = angleToPlayer;
      if (dist > 18) {
        moveOfficerWithAvoidance(cop, dx / dist, dy / dist, pursuitSpd * 1.05, sep, dt);
      } else {
        moveOfficerWithAvoidance(cop, 0, 0, 0, sep, dt);
      }
      return;
    }

    // Initialize tactical state when newly entering combat or coming out of SEARCH_LKP
    if (
      !cop.tacticState ||
      cop.tacticState === 'SEARCH_LKP' ||
      cop.tacticState === 'ARREST'
    ) {
      if (cop.squadRole === 'flanker' && state.wantedLevel >= 3) {
        cop.tacticState = 'FLANK';
        cop.tacticTimer = 2.6 + Math.random() * 1.6;
        if (typeof cop.say === 'function' && (cop.speechCooldown || 0) <= 0 && dist < 420 && Math.random() < 0.65) {
          cop.say('Moving to flank!', 2.2, { cooldown: 6.0, playerPos: { x: px, y: py }, priority: 'high' });
        }
      } else {
        const found = findTacticalCover(cop, px, py, vehicles, activeOfficers);
        if (found) {
          cop.coverPos = found;
          cop.tacticState = 'SEEK_COVER';
          if (typeof cop.say === 'function' && (cop.speechCooldown || 0) <= 0 && dist < 420 && Math.random() < 0.55) {
            cop.say('Taking cover!', 2.2, { cooldown: 6.0, playerPos: { x: px, y: py }, priority: 'normal' });
          }
        } else {
          cop.tacticState = 'FLANK';
          cop.tacticTimer = 1.8 + Math.random() * 1.2;
          if (typeof cop.say === 'function' && (cop.speechCooldown || 0) <= 0 && dist < 420 && Math.random() < 0.5) {
            cop.say('Moving to flank!', 2.2, { cooldown: 6.0, playerPos: { x: px, y: py }, priority: 'normal' });
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // STATE: FLANK (Wide +/-60 deg arc around player's side)
    // ------------------------------------------------------------------
    if (cop.tacticState === 'FLANK') {
      cop.inCover = false;
      cop.takingCover = false;
      cop.peeking = false;
      cop.angle = angleToPlayer;
      cop.facingAngle = angleToPlayer;

      // Non-flankers in open-ground fallback re-scan periodically for real cover
      if (cop.squadRole !== 'flanker' && (!cop.coverRescanTimer || cop.coverRescanTimer <= 0)) {
        cop.coverRescanTimer = 1.4;
        const found = findTacticalCover(cop, px, py, vehicles, activeOfficers);
        if (found) {
          cop.coverPos = found;
          cop.tacticState = 'SEEK_COVER';
          return;
        }
      }

      // Flankers can also duck into cover briefly if heavily wounded (< 40% HP)
      if (cop.squadRole === 'flanker' && cop.hp < (cop.maxHp || 65) * 0.40 && (!cop.coverRescanTimer || cop.coverRescanTimer <= 0)) {
        cop.coverRescanTimer = 2.0;
        const found = findTacticalCover(cop, px, py, vehicles, activeOfficers);
        if (found) {
          cop.coverPos = found;
          cop.tacticState = 'SEEK_COVER';
          return;
        }
      }

      cop.tacticTimer = (cop.tacticTimer || 2.4) - dt;
      if (cop.tacticTimer <= 0) {
        cop.tacticTimer = 2.2 + Math.random() * 1.8;
        if (Math.random() < 0.45) cop.flankSign *= -1;
      }

      // +/-60 degree lateral arc (Math.PI / 3) around the player
      const flankArc = cop.flankSign * (Math.PI / 3);
      let moveAng = angleToPlayer + flankArc;
      let moveSpd = pursuitSpd * 0.94;
      if (dist < 115) {
        moveAng = angleToPlayer + Math.PI + cop.flankSign * (Math.PI / 3);
        moveSpd = pursuitSpd * 0.84;
      } else if (dist > 250) {
        moveAng = angleToPlayer + cop.flankSign * (Math.PI / 4);
        moveSpd = pursuitSpd * 1.02;
      }

      moveOfficerWithAvoidance(cop, Math.cos(moveAng), Math.sin(moveAng), moveSpd, sep, dt);

      // Controlled bursts while flanking when in range with LOS
      if (dist <= shootRange && hasLineOfSight(cop.x, cop.y, px, py)) {
        if ((cop.tacticBurstLeft || 0) <= 0 && (!cop.tacticBurstPause || cop.tacticBurstPause <= 0)) {
          cop.tacticBurstLeft = state.wantedLevel <= 2 ? 2 : (Math.random() < 0.5 ? 2 : 3);
          cop.tacticFireCd = 0.28 + Math.random() * 0.12;
          emitTelegraph(cop.x, cop.y, angleToPlayer, 0.24);
        } else if ((cop.tacticBurstLeft || 0) > 0 && cop.tacticFireCd <= 0) {
          const wId = pickOfficerWeaponId(cop, dist);
          fireNPCWeapon(cop, angleToPlayer, wId);
          cop.tacticBurstLeft--;
          if (cop.tacticBurstLeft > 0) {
            cop.tacticFireCd = state.wantedLevel <= 2 ? 0.34 : (wId === 'shotgun' ? 0.48 : 0.22);
          } else {
            cop.tacticBurstPause = state.wantedLevel <= 2 ? (1.5 + Math.random() * 0.6) : (1.15 + Math.random() * 0.55);
          }
        }
      }
      if (cop.tacticBurstPause > 0) {
        cop.tacticBurstPause = Math.max(0, cop.tacticBurstPause - dt);
      }
      return;
    }

    // ------------------------------------------------------------------
    // STATE: SEEK_COVER (Sprint to chosen coverPos, NOT straight at player)
    // ------------------------------------------------------------------
    if (cop.tacticState === 'SEEK_COVER') {
      cop.inCover = false;
      cop.takingCover = false;
      cop.peeking = false;

      if (!cop.coverPos) {
        const found = findTacticalCover(cop, px, py, vehicles, activeOfficers);
        if (found) {
          cop.coverPos = found;
        } else {
          cop.tacticState = 'FLANK';
          return;
        }
      }

      const cdx = cop.coverPos.x - cop.x;
      const cdy = cop.coverPos.y - cop.y;
      const cDist = Math.hypot(cdx, cdy);

      if (cDist <= 16) {
        // Arrived behind cover: crouch low for 1.2-2.2s and reload safely
        cop.tacticState = 'IN_COVER';
        cop.inCover = true;
        cop.takingCover = true;
        cop.peeking = false;
        cop.coverKind = cop.coverPos.kind;
        cop.coverNormalX = cop.coverPos.normalX;
        cop.coverNormalY = cop.coverPos.normalY;
        cop.coverAnchorX = cop.coverPos.x;
        cop.coverAnchorY = cop.coverPos.y;
        cop.tacticTimer = 1.2 + Math.random() * 1.0;
        cop.vx = 0;
        cop.vy = 0;
        cop.angle = angleToPlayer;
        cop.facingAngle = angleToPlayer;
        return;
      }

      const toCoverAng = Math.atan2(cdy, cdx);
      moveOfficerWithAvoidance(cop, cdx / cDist, cdy / cDist, pursuitSpd * 1.04, sep, dt);
      cop.angle = toCoverAng;
      cop.facingAngle = toCoverAng;
      return;
    }

    // ------------------------------------------------------------------
    // STATE: IN_COVER (Crouched low 1.2-2.2s, -55% dmg, safe reload)
    // ------------------------------------------------------------------
    if (cop.tacticState === 'IN_COVER') {
      cop.inCover = true;
      cop.takingCover = true;
      cop.peeking = false;
      cop.angle = angleToPlayer;
      cop.facingAngle = angleToPlayer;
      cop.vx = 0;
      cop.vy = 0;

      // Gently settle onto cover anchor while respecting squad separation
      if (cop.coverPos) {
        const cdx = cop.coverPos.x - cop.x;
        const cdy = cop.coverPos.y - cop.y;
        const cDist = Math.hypot(cdx, cdy);
        if (cDist > 6) {
          moveOfficerWithAvoidance(cop, cdx / cDist, cdy / cDist, 42, sep, dt);
        } else if (Math.hypot(sep.fx, sep.fy) > 0.25) {
          moveOfficerWithAvoidance(cop, 0, 0, 0, sep, dt);
        }
      }

      // If player flanked around our building cover or moved far away, reposition to better cover
      const coverCompromised = !cop.coverPos ||
        dist > 340 ||
        dist < 68 ||
        (cop.coverPos.kind === 'building' && hasLineOfSight(cop.x, cop.y, px, py));
      if (coverCompromised && (!cop.coverRescanTimer || cop.coverRescanTimer <= 0)) {
        cop.coverRescanTimer = 0.8;
        const nextCover = findTacticalCover(cop, px, py, vehicles, activeOfficers);
        if (nextCover) {
          cop.coverPos = nextCover;
          cop.tacticState = 'SEEK_COVER';
          cop.inCover = false;
          cop.takingCover = false;
          return;
        }
      }

      cop.tacticTimer = (cop.tacticTimer || 1.5) - dt;
      if (cop.tacticTimer <= 0) {
        // Recompute lateral 24u peek position relative to player's current position
        const anchorX = cop.coverPos ? cop.coverPos.x : cop.x;
        const anchorY = cop.coverPos ? cop.coverPos.y : cop.y;
        const peekPos = computePeekPosition(anchorX, anchorY, px, py, cop.radius || 10);
        cop.peekPos = peekPos;
        cop.tacticState = 'PEEK_FIRE';
        cop.inCover = false;
        cop.takingCover = false;
        cop.peeking = true;
        cop.tacticTimer = 0.9 + Math.random() * 0.6; // 0.9-1.5s peek window
        cop.peekReactionTimer = 0.24 + Math.random() * 0.14; // fair human reaction delay
        cop.tacticBurstLeft = state.wantedLevel <= 2 ? 2 : (Math.random() < 0.5 ? 2 : 3);
        cop.tacticTelegraphed = false;
      }
      return;
    }

    // ------------------------------------------------------------------
    // STATE: PEEK_FIRE (Step 24u laterally out for 0.9-1.5s, 2-3 round burst)
    // ------------------------------------------------------------------
    if (cop.tacticState === 'PEEK_FIRE') {
      cop.inCover = false;
      cop.takingCover = false;
      cop.peeking = true;
      cop.angle = angleToPlayer;
      cop.facingAngle = angleToPlayer;

      if (cop.peekPos) {
        const pdx = cop.peekPos.x - cop.x;
        const pdy = cop.peekPos.y - cop.y;
        const pDist = Math.hypot(pdx, pdy);
        if (pDist > 5) {
          moveOfficerWithAvoidance(cop, pdx / pDist, pdy / pDist, pursuitSpd * 0.86, sep, dt);
        } else {
          cop.vx = 0;
          cop.vy = 0;
        }
      }

      cop.tacticTimer = (cop.tacticTimer || 1.0) - dt;
      if (cop.peekReactionTimer > 0) {
        cop.peekReactionTimer -= dt;
        if (!cop.tacticTelegraphed && cop.peekReactionTimer <= 0.24 && dist <= shootRange) {
          cop.tacticTelegraphed = true;
          emitTelegraph(cop.x, cop.y, angleToPlayer, 0.24);
        }
      } else if ((cop.tacticBurstLeft || 0) > 0 && cop.tacticFireCd <= 0 && dist <= shootRange) {
        if (hasLineOfSight(cop.x, cop.y, px, py)) {
          if (typeof cop.say === 'function' && (cop.speechCooldown || 0) <= 0 && dist < 400 && Math.random() < 0.25) {
            const fireLines = cop.role === 'swat'
              ? ['SWAT! Engaging!', 'Drop the weapon!', 'Suppressing fire!']
              : ['Drop the weapon!', 'LPD! Freeze!', 'Suspect spotted!'];
            cop.say(fireLines[Math.floor(Math.random() * fireLines.length)], 2.2, { cooldown: 6.5, playerPos: { x: px, y: py }, priority: 'normal' });
          }
          const wId = pickOfficerWeaponId(cop, dist);
          fireNPCWeapon(cop, angleToPlayer, wId);
          cop.tacticBurstLeft--;
          cop.tacticFireCd = state.wantedLevel <= 2 ? 0.34 : (wId === 'shotgun' ? 0.45 : 0.22);
        }
      }

      // Duck back into cover once burst completes or peek window ends
      if (cop.tacticTimer <= 0 || ((cop.tacticBurstLeft || 0) <= 0 && cop.tacticFireCd <= 0.08)) {
        if (cop.coverPos) {
          cop.tacticState = 'IN_COVER';
          cop.inCover = true;
          cop.takingCover = true;
          cop.peeking = false;
          cop.tacticTimer = 1.2 + Math.random() * 1.0;
        } else {
          cop.tacticState = 'SEEK_COVER';
        }
      }
    }
  }

  function computePoliceControl(v, px, py, pvx, pvy, vehicles, dt, playerInVehicle, wantedLevelOverride) {
    const dx = px - v.x;
    const dy = py - v.y;
    const dist = Math.hypot(dx, dy);
    const starLevel = typeof wantedLevelOverride === 'number' ? wantedLevelOverride : state.wantedLevel;

    // Handle active reverse-unstick maneuver
    if (v.reverseTimer > 0) {
      v.reverseTimer -= dt;
      return { throttle: -0.85, steer: v.reverseSteer, handbrake: false, maneuver: 'reverse' };
    }

    const playerSpeed = Math.hypot(pvx || 0, pvy || 0);
    const isFastVehiclePursuit = !!playerInVehicle && playerSpeed > 110;
    const allowPit = starLevel >= 3;

    let tx;
    let ty;
    let maneuver = 'pursue';
    let throttle;

    if (starLevel <= 1) {
      // 1-Star: shadow at safe following distance — NO ramming or PIT maneuvers
      maneuver = 'shadow';
      if (playerSpeed > 30) {
        const pDirX = pvx / playerSpeed;
        const pDirY = pvy / playerSpeed;
        tx = px - pDirX * 72;
        ty = py - pDirY * 72;
      } else {
        tx = px;
        ty = py;
      }
      throttle = dist > 165 ? 0.80 : dist > 115 ? 0.42 : dist > 82 ? 0.05 : -0.35;
    } else if (isFastVehiclePursuit && allowPit) {
      // 3-Star+: PIT maneuvers unlocked; 4-Star+ tactical boxing/PIT intercept
      maneuver = starLevel >= 4 ? 'box_pit' : 'pit';
      const pDirX = pvx / playerSpeed;
      const pDirY = pvy / playerSpeed;
      const relX = v.x - px;
      const relY = v.y - py;
      const side = (pDirX * relY - pDirY * relX) >= 0 ? 1 : -1;
      const perpX = -pDirY * side;
      const perpY = pDirX * side;
      const leadT = dist > 160 ? Math.min(0.35, dist / 600) : Math.min(0.14, dist / 650);
      const rearBias = starLevel >= 4 ? 14 : 20;
      const sideBias = starLevel >= 4 ? 12 : 14;
      tx = px + pvx * leadT - pDirX * rearBias + perpX * sideBias;
      ty = py + pvy * leadT - pDirY * rearBias + perpY * sideBias;
      throttle = dist > 55 ? 0.94 : 0.84;
    } else {
      // 2-Star standard pursuit (NO PIT yet) or on-foot/slow target intercept
      maneuver = starLevel >= 3 ? 'intercept' : 'pursue';
      const leadScale = starLevel === 2 ? 0.30 : 0.40;
      const leadT = dist > 110 ? Math.min(leadScale, dist / 540) : 0;
      tx = px + pvx * leadT;
      ty = py + pvy * leadT;
      if (isFastVehiclePursuit) {
        throttle = dist > 90 ? 0.86 : 0.55;
      } else {
        throttle = dist > 105 ? 0.88 : dist > 62 ? 0.35 : -0.45;
      }
    }

    // Smoothly ease off throttle near fair pursuit speed cap (no rubber-banding)
    const speedCap = getPoliceChaseSpeedCap(starLevel, v);
    const curSpd = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
    if (curSpd >= speedCap * 0.96 && throttle > 0) {
      throttle = Math.min(throttle, 0.15);
    }

    const desiredAngle = Math.atan2(ty - v.y, tx - v.x);

    const lookDist = Math.max(62, Math.min(130, curSpd * 0.52 + 48));
    const cClear = rayClear(v, v.angle, lookDist, vehicles);
    const l1Clear = rayClear(v, v.angle - 0.45, lookDist, vehicles);
    const r1Clear = rayClear(v, v.angle + 0.45, lookDist, vehicles);
    const l2Clear = rayClear(v, v.angle - 0.95, lookDist * 0.85, vehicles);
    const r2Clear = rayClear(v, v.angle + 0.95, lookDist * 0.85, vehicles);

    let targetAngle = desiredAngle;
    let handbrake = false;

    if (cClear < 0.95) {
      const leftScore = l1Clear * 1.2 + l2Clear;
      const rightScore = r1Clear * 1.2 + r2Clear;
      if (leftScore < 0.5 && rightScore < 0.5) {
        v.reverseTimer = 0.7;
        v.reverseSteer = leftScore >= rightScore ? -1 : 1;
        return { throttle: -0.85, steer: v.reverseSteer, handbrake: false, maneuver: 'reverse' };
      }
      const turnDir = leftScore >= rightScore ? -1 : 1;
      const avoidStrength = (1 - cClear) * 1.35 + 0.45;
      targetAngle = v.angle + turnDir * avoidStrength;
      throttle = Math.min(throttle, 0.72);
    }

    let diff = targetAngle - v.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.6));

    if (Math.abs(diff) > 1.25 && curSpd > 140 && cClear > 0.7) {
      handbrake = true;
    }

    if (dist > 110 && throttle > 0.4 && curSpd < 18) {
      v.stuckTimer += dt;
      if (v.stuckTimer > 0.7) {
        v.stuckTimer = 0;
        v.reverseTimer = 0.75;
        v.reverseSteer = (l1Clear + l2Clear) >= (r1Clear + r2Clear) ? -1 : 1;
        return { throttle: -0.85, steer: v.reverseSteer, handbrake: false, maneuver: 'reverse' };
      }
    } else {
      v.stuckTimer = Math.max(0, v.stuckTimer - dt * 2);
    }

    return { throttle, steer, handbrake, maneuver };
  }

  function findSafeExitSpot(v) {
    const offsets = [
      [26, 12], [-26, 12], [12, 26], [-12, -26],
      [30, -14], [-30, -14]
    ];
    for (let i = 0; i < offsets.length; i++) {
      const ox = v.x + offsets[i][0];
      const oy = v.y + offsets[i][1];
      if (!World.collidesBuilding(ox, oy, 11) && !World.isWater(ox, oy)) {
        return { x: ox, y: oy };
      }
    }
    const res = World.resolveMovement(v.x + 24, v.y + 10, 10, false);
    return { x: res.x, y: res.y };
  }

  function updatePoliceAI(dt, player, npcs, vehicles, nowSec, onBustedCallback) {
    if (state.recentGunshot) {
      state.recentGunshot.ttl -= dt;
      if (state.recentGunshot.ttl <= 0) {
        state.recentGunshot = null;
      }
    }

    // When wanted level is 0, shut off police sirens and let unmanned cruisers coast to a stop
    if (state.wantedLevel <= 0) {
      state.evading = false;
      state.spotted = false;
      if (state.wantedPhase !== 'REPORTED') {
        state.wantedPhase = 'CLEAR';
      }
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v || !v.isPolice) continue;
        if (v.driver !== player) {
          v.sirenOn = false;
          v.sirenFlash = false;
          if (!v.destroyed && v.getSpeed() > 2) {
            v.updatePhysics(dt, 0, 0, false, api);
          }
        }
      }
      if (Array.isArray(npcs)) {
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (!n || !n.alive) continue;
          if (n.role === 'police' || n.role === 'swat') {
            n._tacticalManaged = false;
            n.inCover = false;
            n.takingCover = false;
            n.peeking = false;
            n.tacticState = null;
            n.coverPos = null;
            n.searchTarget = null;
          }
        }
      }
      return;
    }

    const playerInVehicle = !!(player.vehicle && !player.vehicle.destroyed);
    const px = playerInVehicle ? player.vehicle.x : player.x;
    const py = playerInVehicle ? player.vehicle.y : player.y;
    const pvx = playerInVehicle ? (player.vehicle.vx || 0) : (player.vx || 0);
    const pvy = playerInVehicle ? (player.vehicle.vy || 0) : (player.vy || 0);

    // Non-omniscient vision range: max 400 units (reduced when player is crouched in cover)
    const visionRange = player.inCover ? Math.round(POLICE_VISION_RANGE * 0.68) : POLICE_VISION_RANGE;

    // Seed lastKnownPos if somehow uninitialized while wanted
    if (state.lastKnownPos.x === 0 && state.lastKnownPos.y === 0) {
      state.lastKnownPos = { x: px, y: py };
    }

    // 1. Collect active officers & evaluate true non-omniscient Line-of-Sight / 230u gunshot hearing
    let copFoot = 0;
    let swatFoot = 0;
    let playerSeen = false;
    let heardGunshot = false;
    const activeOfficers = [];

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive) continue;
      if (n.role === 'police' || n.role === 'swat') {
        // Restore pre-updateNPC tactical position so entities.js never pulls searching/cover cops toward the player
        if (n._tacticalManaged && !n._externalKnockback && !n.vehicle && typeof n._lastTacticalX === 'number') {
          if (Math.hypot(n.x - n._lastTacticalX, n.y - n._lastTacticalY) < 65) {
            n.x = n._lastTacticalX;
            n.y = n._lastTacticalY;
          }
        }
        n._externalKnockback = false;

        n.squadRole = assignSquadRole(state.wantedLevel, copFoot);
        activeOfficers.push(n);
        copFoot++;
        if (n.role === 'swat') swatFoot++;

        const dist = Math.hypot(px - n.x, py - n.y);
        if (dist <= visionRange && hasLineOfSight(n.x, n.y, px, py)) {
          playerSeen = true;
        }
        if (state.recentGunshot && Math.hypot(state.recentGunshot.x - n.x, state.recentGunshot.y - n.y) <= POLICE_GUNSHOT_HEAR_RANGE) {
          heardGunshot = true;
        }

        // 1-Star Arrest check ("BUSTED") within 26 units while on foot or in a stopped car (< 20 speed)
        if (state.wantedLevel === 1 && !n.vehicle && player.alive && hasLineOfSight(n.x, n.y, px, py)) {
          const arrestable = !playerInVehicle || player.vehicle.getSpeed() < 20;
          if (dist <= 26 && arrestable && !state.busted) {
            state.busted = true;
            spawnPopup(px, py, (player.z || 0) + 30, 'BUSTED', '#ef4444', 1.4);
            if (typeof onBustedCallback === 'function') {
              onBustedCallback();
            }
          }
        }
      }
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v || !v.isPolice || v.destroyed || v.driver === player) continue;
      const dist = Math.hypot(px - v.x, py - v.y);
      if (dist <= visionRange && hasLineOfSight(v.x, v.y, px, py)) {
        playerSeen = true;
      }
      if (state.recentGunshot && Math.hypot(state.recentGunshot.x - v.x, state.recentGunshot.y - v.y) <= POLICE_GUNSHOT_HEAR_RANGE) {
        heardGunshot = true;
      }
      if (dist < 460 && Audio && typeof Audio.playSirenPulse === 'function') {
        Audio.playSirenPulse(nowSec);
      }
    }

    // 2. Update 5-State Wanted Machine (CLEAR | REPORTED | SPOTTED | SEARCHING | COOLDOWN)
    if (playerSeen || heardGunshot) {
      state.spotted = true;
      state.wantedPhase = 'SPOTTED';
      state.lastKnownPos = playerSeen
        ? { x: px, y: py }
        : { x: state.recentGunshot.x, y: state.recentGunshot.y };
      if (playerSeen) {
        state.lastSpottedCar = playerInVehicle ? player.vehicle : null;
      }
      state.evading = false;
      state.wantedDecayTimer = WANTED_DECAY_BY_STAR[Math.min(6, state.wantedLevel)] || 9.0;
    } else {
      state.spotted = false;
      state.evading = true;
      // 1.8x faster cooldown when hiding behind buildings or in a fresh unspotted car
      const hidingBehindBuilding = !playerInVehicle && (!!player.inCover || isHidingBehindBuilding(px, py, activeOfficers, vehicles));
      const inFreshCar = !!(playerInVehicle && player.vehicle !== state.lastSpottedCar);
      const decayMult = (hidingBehindBuilding || inFreshCar) ? 1.8 : 1.0;
      state.wantedDecayTimer -= dt * decayMult;
      if (state.wantedDecayTimer <= 0) {
        clearWanted();
        return;
      }
      state.wantedPhase = state.wantedDecayTimer <= 3.5 ? 'COOLDOWN' : 'SEARCHING';
    }

    // Advance patrol sweep angle when searching around lastKnownPos
    state.searchAngle = (state.searchAngle + dt * 0.55) % (Math.PI * 2);
    const isSearching = !state.spotted;

    // 3. Run Smart Tactical Police Officer AI (Cover-Seeking, Squad Separation, Flanking, LKP Search)
    for (let i = 0; i < activeOfficers.length; i++) {
      const cop = activeOfficers[i];
      updateTacticalOfficer(cop, i, dt, px, py, vehicles, activeOfficers, isSearching);
      cop._tacticalManaged = true;
      cop._lastTacticalX = cop.x;
      cop._lastTacticalY = cop.y;
    }

    // 4. Drive police cruisers: live target ONLY when SPOTTED; strict LKP +/-160u patrol when SEARCHING/COOLDOWN
    const maxFootOfficers = MAX_FOOT_OFFICERS_BY_STAR[Math.min(6, state.wantedLevel)] || 2;
    let copCars = 0;
    let swatCars = 0;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v || !v.isPolice || v.destroyed || v.driver === player) continue;
      const carIdx = copCars;
      copCars++;
      if (v.type === 'swat') swatCars++;
      v.sirenOn = true;

      let targetX = px;
      let targetY = py;
      let targetVx = pvx;
      let targetVy = pvy;
      let targetInVehicle = playerInVehicle;

      if (isSearching) {
        v._searchRefreshTimer = (v._searchRefreshTimer || 0) - dt;
        const dSearch = v._searchTarget ? Math.hypot(v._searchTarget.x - v.x, v._searchTarget.y - v.y) : Infinity;
        if (!v._searchTarget || dSearch < 48 || v._searchRefreshTimer <= 0) {
          const seedAng = state.searchAngle + carIdx * 2.094;
          v._searchTarget = pickSearchOffsetAroundLKP(state.lastKnownPos.x, state.lastKnownPos.y, seedAng);
          v._searchRefreshTimer = 4.0 + Math.random() * 2.2;
        }
        targetX = v._searchTarget.x;
        targetY = v._searchTarget.y;
        targetVx = 0;
        targetVy = 0;
        targetInVehicle = false;
      } else {
        v._searchTarget = null;
      }

      const ctrl = computePoliceControl(v, targetX, targetY, targetVx, targetVy, vehicles, dt, targetInVehicle, state.wantedLevel);
      v.updatePhysics(dt, ctrl.throttle, ctrl.steer, ctrl.handbrake, api);

      // Strictly enforce fair AI police chase speed cap (no rubber-banding)
      const chaseCap = getPoliceChaseSpeedCap(state.wantedLevel, v);
      const vSpd = Math.hypot(v.vx || 0, v.vy || 0);
      if (vSpd > chaseCap && vSpd > 0.001) {
        const sc = chaseCap / vSpd;
        v.vx *= sc;
        v.vy *= sc;
      }

      // Deploy officers near active target when cruiser is slowed (< 65 u/s) and within strict star cap
      const distToTarget = Math.hypot(targetX - v.x, targetY - v.y);
      const deployRange = v.type === 'swat' ? 210 : 180;
      const cruiserSlowed = v.getSpeed() < 65 && Math.abs(v.angularVel || 0) < 1.2;
      if (distToTarget < deployRange && cruiserSlowed && copFoot < maxFootOfficers && v.deployCooldown <= 0) {
        const isSwatWave = state.wantedLevel >= 4 || v.type === 'swat';
        const squadSize = isSwatWave && state.wantedLevel >= 5 && copFoot + 1 < maxFootOfficers ? 2 : 1;
        for (let s = 0; s < squadSize && copFoot < maxFootOfficers; s++) {
          const spot = findSafeExitSpot(v);
          const role = isSwatWave ? 'swat' : 'police';
          const officer = new Character(spot.x + s * 22, spot.y, role);
          officer.squadRole = assignSquadRole(state.wantedLevel, copFoot);
          officer.tacticState = isSearching ? 'SEARCH_LKP' : (officer.squadRole === 'flanker' ? 'FLANK' : 'SEEK_COVER');
          officer._tacticalManaged = true;
          officer._lastTacticalX = officer.x;
          officer._lastTacticalY = officer.y;
          if (s === 0 && typeof officer.say === 'function' && Math.hypot(officer.x - px, officer.y - py) < 420) {
            const deployLines = role === 'swat'
              ? ['SWAT on scene!', 'Backup requested! Moving in!']
              : ['LPD! Freeze!', 'Suspect spotted!', 'Backup requested!'];
            officer.say(deployLines[Math.floor(Math.random() * deployLines.length)], 2.4, { cooldown: 6.0, playerPos: { x: px, y: py }, priority: 'high' });
          }
          npcs.push(officer);
          copFoot++;
          if (role === 'swat') swatFoot++;
        }
        v.deployCooldown = isSwatWave ? 6.0 : 7.0;
      }
    }

    // 5. Spawn controlled escalating 1★-6★ police & SWAT waves (strict cruiser caps)
    const desiredCars = MAX_POLICE_CRUISERS_BY_STAR[Math.min(6, state.wantedLevel)] || 0;
    const desiredSwatCars = state.wantedLevel >= 5 ? 2 : state.wantedLevel === 4 ? 1 : 0;

    state.policeSpawnTimer -= dt;
    if (copCars < desiredCars && state.policeSpawnTimer <= 0) {
      state.policeSpawnTimer = POLICE_SPAWN_COOLDOWNS[Math.min(6, state.wantedLevel)] || 9.0;
      const vType = swatCars < desiredSwatCars ? 'swat' : 'police';

      const anchorX = isSearching ? state.lastKnownPos.x : px;
      const anchorY = isSearching ? state.lastKnownPos.y : py;
      const worldW = World.WIDTH || World.SIZE;
      const maxSpawnY = (World.HEIGHT || World.SIZE) - 80;
      for (let attempt = 0; attempt < 16; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const spawnDist = 660 + Math.random() * 180;
        const sx = Math.max(80, Math.min(worldW - 80, anchorX + Math.cos(angle) * spawnDist));
        const sy = Math.max(80, Math.min(maxSpawnY, anchorY + Math.sin(angle) * spawnDist));
        if (Math.hypot(sx - px, sy - py) < 580) continue;
        if (World.collidesBuilding(sx, sy, 32) || World.isWater(sx, sy)) continue;

        let overlaps = false;
        for (let k = 0; k < vehicles.length; k++) {
          if (Math.hypot(vehicles[k].x - sx, vehicles[k].y - sy) < 68) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        const cruiser = new Vehicle(sx, sy, vType, Math.atan2(anchorY - sy, anchorX - sx));
        cruiser.sirenOn = true;
        cruiser.sirenFlash = true;
        vehicles.push(cruiser);
        break;
      }
    }
  }

  function update(dt, player, npcs, vehicles, onKillCallback, nowSec, onBustedCallback) {
    activePlayer = player;
    activeNpcs = npcs;
    activeVehicles = vehicles;
    activeOnKill = onKillCallback;

    // Decay screen shake, hit marker, and melee combo window
    if (state.shake > 0) {
      state.shake = Math.max(0, state.shake * Math.max(0, 1 - 10 * dt) - dt * 6);
      if (state.shake < 0.05) state.shake = 0;
    }
    if (state.hitMarkerTimer > 0) {
      state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
    }
    if (state.reloadTimer > 0) {
      state.reloadTimer -= dt;
      if (state.reloadTimer <= 0) {
        state.reloadTimer = 0;
        const curW = getWeapon();
        if (curW && curW.magSize > 0) {
          refillMagazineFromReserve(curW);
        }
        state.reloadDuration = 0;
        state.activeReloadAttempted = false;
      }
    }
    if (state.meleeComboTimer > 0) {
      state.meleeComboTimer -= dt;
      if (state.meleeComboTimer <= 0) {
        state.meleeComboTimer = 0;
        state.meleeComboStep = 0;
      }
    }
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        state.comboCount = 0;
        state.comboMult = 1;
        state.lastStyleTag = '';
      }
    }
    if (state.rewindFlashTimer > 0) {
      state.rewindFlashTimer = Math.max(0, state.rewindFlashTimer - dt);
    }

    // Update active Total Overdose Loco Move effects
    if (state.activeLoco) {
      state.locoTimer -= dt;
      if (state.locoTimer <= 0 || !player || player.alive === false || player.vehicle) {
        clearActiveLoco();
      } else if (state.activeLoco === 'TORNADO') {
        state.locoSpinAngle += 18 * dt;
        player.angle = state.locoSpinAngle;
        state.locoFireAccum += dt;
        while (state.locoFireAccum >= 0.055) {
          state.locoFireAccum -= 0.055;
          const sz = (player.z || 0) + 15;
          for (let side = 0; side < 2; side++) {
            const a = state.locoSpinAngle + side * Math.PI;
            const mx = player.x + Math.cos(a) * 14;
            const my = player.y + Math.sin(a) * 14;
            const spd = 640;
            state.bullets.push({
              x: mx,
              y: my,
              z: sz,
              sx: mx,
              sy: my,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              damage: 38,
              fromPlayer: true,
              life: 0.58,
              color: side === 0 ? '#fb923c' : '#fde047',
              melee: false,
              weaponId: 'smg',
              isCrit: false,
              isLoco: true
            });
            pushCapped(state.muzzleFlashes, { x: mx, y: my, z: sz, radius: 36, color: '#fb923c', life: 0.06 }, MAX_MUZZLE_FLASHES, 'muzzleFlashes');
          }
          if (Audio && typeof Audio.playGunshot === 'function') {
            Audio.playGunshot('smg', WEAPONS[2]);
          }
          emitDanger(player.x, player.y, 320, 'gunshot');
          state.recentGunshot = { x: player.x, y: player.y, ttl: 0.65 };
        }
        if (Math.random() < 0.55) {
          spawnParticles(player.x, player.y, (player.z || 0) + 8, '#fb923c', 1, 85);
        }
      } else if (state.activeLoco === 'EL_TORO') {
        const bullAngle = typeof player.angle === 'number' && isFinite(player.angle) ? player.angle : 0;
        const baseSprint = player.sprintSpeed || ((player.runSpeed || 132) * 1.35);
        const bullSpeed = baseSprint * 2.3;
        const stepX = Math.cos(bullAngle) * bullSpeed * dt;
        const stepY = Math.sin(bullAngle) * bullSpeed * dt;
        player.vx = Math.cos(bullAngle) * bullSpeed;
        player.vy = Math.sin(bullAngle) * bullSpeed;
        if (World && typeof World.resolveMovement === 'function') {
          const moved = World.resolveMovement(player.x + stepX, player.y + stepY, player.radius || 10, false, { prevX: player.x, prevY: player.y, currentZ: player.z || 0 });
          player.x = moved.x;
          player.y = moved.y;
        } else {
          player.x += stepX;
          player.y += stepY;
        }

        // Fiery dust trail behind the charging player
        const trailX = player.x - Math.cos(bullAngle) * 12;
        const trailY = player.y - Math.sin(bullAngle) * 12;
        spawnParticles(trailX, trailY, (player.z || 0) + 6, Math.random() < 0.5 ? '#f97316' : '#facc15', 2, 95);
        state.shake = Math.max(state.shake, 2.2);

        // Plow through enemies
        if (Array.isArray(npcs)) {
          for (let i = 0; i < npcs.length; i++) {
            const n = npcs[i];
            if (!n || !n.alive || n.vehicle) continue;
            if (n._elToroCooldown && n._elToroCooldown > 0) continue;
            const dist = Math.hypot(n.x - player.x, n.y - player.y);
            if (dist < (player.radius || 10) + (n.radius || 10) + 14) {
              n._elToroCooldown = 0.35;
              const killed = typeof n.damage === 'function' ? n.damage(140, true, bullAngle) : false;
              const kx = Math.cos(bullAngle) * 42;
              const ky = Math.sin(bullAngle) * 42;
              if (World && typeof World.resolveMovement === 'function') {
                const pushed = World.resolveMovement(n.x + kx, n.y + ky, n.radius || 10, false);
                n.x = pushed.x;
                n.y = pushed.y;
              } else {
                n.x += kx;
                n.y += ky;
              }
              n._externalKnockback = true;
              syncDownedBodyPosition(n);
              n.hitstunTimer = Math.max(n.hitstunTimer || 0, 0.75);
              spawnBlood(n.x, n.y, bullAngle, true);
              spawnParticles(n.x, n.y, 14, '#f97316', 8, 150);
              state.shake = Math.max(state.shake, 5.5);
              state.hitstopTimer = Math.max(state.hitstopTimer, 0.025);
              if (Audio && typeof Audio.playPunch === 'function') Audio.playPunch(true);
              if (killed) {
                addDownedBody(n, bullAngle);
                addHeat(n.role === 'police' || n.role === 'swat' ? 95 : 42);
                addStyleEvent('EL TORO!', 150, n.x, n.y, player);
                if (onKillCallback) onKillCallback(n);
              } else {
                addHeat(18);
              }
            }
          }
        }

        // Shove vehicles out of the way
        if (Array.isArray(vehicles)) {
          for (let i = 0; i < vehicles.length; i++) {
            const v = vehicles[i];
            if (!v || v.destroyed || v === player.vehicle) continue;
            const dx = v.x - player.x;
            const dy = v.y - player.y;
            const dist = Math.hypot(dx, dy);
            if (dist < (player.radius || 10) + (v.radius || 20) + 12) {
              const nx = dist > 0.01 ? dx / dist : Math.cos(bullAngle);
              const ny = dist > 0.01 ? dy / dist : Math.sin(bullAngle);
              const shoveX = (nx * 0.55 + Math.cos(bullAngle) * 0.85);
              const shoveY = (ny * 0.55 + Math.sin(bullAngle) * 0.85);
              v.vx = (v.vx || 0) + shoveX * 260 * Math.min(1, dt * 12);
              v.vy = (v.vy || 0) + shoveY * 260 * Math.min(1, dt * 12);
              v.angularVel = (v.angularVel || 0) + (Math.random() < 0.5 ? 1.8 : -1.8) * dt * 8;
              if (!v._elToroShoveCd || v._elToroShoveCd <= 0) {
                v._elToroShoveCd = 0.35;
                if (typeof v.damage === 'function') v.damage(18, api);
                spawnParticles(v.x, v.y, 14, '#fb923c', 7, 130);
                state.shake = Math.max(state.shake, 5.0);
                if (Audio && typeof Audio.playCollision === 'function') Audio.playCollision(0.85);
              }
            }
          }
        }
      }
    }

    // Decay El Toro per-entity hit cooldowns
    if (Array.isArray(npcs)) {
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && npcs[i]._elToroCooldown > 0) {
          npcs[i]._elToroCooldown = Math.max(0, npcs[i]._elToroCooldown - dt);
        }
      }
    }
    if (Array.isArray(vehicles)) {
      for (let i = 0; i < vehicles.length; i++) {
        if (vehicles[i] && vehicles[i]._elToroShoveCd > 0) {
          vehicles[i]._elToroShoveCd = Math.max(0, vehicles[i]._elToroShoveCd - dt);
        }
      }
    }

    // Decay NPC hitstun timers
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n.hitstunTimer > 0) {
          n.hitstunTimer = Math.max(0, n.hitstunTimer - dt);
        }
      }
    }

    // Alert any nearby civilians to active danger events and decay danger event TTLs
    for (let i = state.dangerEvents.length - 1; i >= 0; i--) {
      const ev = state.dangerEvents[i];
      if (!ev.broadcasted) {
        ev.broadcasted = true;
        const panicDur = ev.kind === 'explosion' ? 8.5 : 6.0;
        for (let j = 0; j < npcs.length; j++) {
          const n = npcs[j];
          if (!n.alive || n.vehicle) continue;
          if ((n.role === 'civilian' || n.role === 'tenant_flee') && Math.hypot(n.x - ev.x, n.y - ev.y) <= ev.radius) {
            n.alertThreat(ev.x, ev.y, panicDur);
          }
        }
      }
      ev.life -= dt;
      if (ev.life <= 0) swapRemoveAt(state.dangerEvents, i);
    }

    function distPointToSegment(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
    }

    function detonateProjectile(b) {
      const blastR = b.splashRadius || 110;
      const blastD = b.damage || 160;
      triggerExplosion(b.x, b.y, blastR, blastD, null, {
        incendiary: Boolean(b.incendiary),
        vehicleDamageMult: b.vehicleDamageMult || 2.0,
        playSound: true
      });
      if (b.weaponId === 'cluster_rpg') {
        const subR = Math.round(blastR * 0.55);
        const subD = Math.round(blastD * 0.55);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI * 0.5) + 0.35;
          const dist = 46 + (k % 2) * 14;
          const cx = b.x + Math.cos(ang) * dist;
          const cy = b.y + Math.sin(ang) * dist;
          triggerExplosion(cx, cy, subR, subD, null, {
            incendiary: Boolean(b.incendiary),
            vehicleDamageMult: b.vehicleDamageMult || 2.0,
            playSound: false
          });
        }
      }
    }

    // Update bullets, rockets, grenades, rail beams & melee swings
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      const prevX = b.x;
      const prevY = b.y;
      const pType = b.projType || (b.melee ? 'melee' : 'bullet');
      const isRocket = pType === 'rocket' || pType === 'homing_rocket';
      const isGrenade = pType === 'grenade';
      const isExplosive = isRocket || isGrenade;

      // Heat-seeking steering for homing rockets
      if (pType === 'homing_rocket' && b.fromPlayer) {
        const homingRange = b.homingRange || 520;
        let lockTarget = null;
        let lockDist = homingRange;
        if (Array.isArray(vehicles)) {
          for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
            const v = vehicles[vIdx];
            if (!v || v.destroyed || (player && v === player.vehicle)) continue;
            const hostileVeh = Boolean(
              v.isPolice || v.isMissionTarget || v.fleeing ||
              (v.driver && v.driver.alive && (v.driver.role === 'police' || v.driver.role === 'swat' || v.driver.role === 'tenant_hostile' || v.driver.hostile))
            );
            if (!hostileVeh) continue;
            const d = Math.hypot(v.x - b.x, v.y - b.y);
            if (d < lockDist) {
              lockDist = d;
              lockTarget = v;
            }
          }
        }
        if (Array.isArray(npcs)) {
          for (let nIdx = 0; nIdx < npcs.length; nIdx++) {
            const n = npcs[nIdx];
            if (!n || !n.alive || n.vehicle) continue;
            const isHostile = n.role === 'police' || n.role === 'swat' || n.role === 'tenant_hostile' || !!n.hostile;
            if (!isHostile) continue;
            const d = Math.hypot(n.x - b.x, n.y - b.y);
            if (d < lockDist) {
              lockDist = d;
              lockTarget = n;
            }
          }
        }
        if (lockTarget) {
          const curSpeed = Math.hypot(b.vx, b.vy) || (b.projSpeed || 400);
          const curAng = Math.atan2(b.vy, b.vx);
          const wantAng = Math.atan2(lockTarget.y - b.y, lockTarget.x - b.x);
          let diff = wantAng - curAng;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = (b.turnRate || 4.2) * dt;
          const newAng = curAng + Math.max(-maxTurn, Math.min(maxTurn, diff));
          b.vx = Math.cos(newAng) * curSpeed;
          b.vy = Math.sin(newAng) * curSpeed;
          b.homingTarget = lockTarget;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Parabolic arc & ground bounce for grenades
      if (isGrenade) {
        b.vz = (b.vz !== undefined ? b.vz : 140) - (b.gravity || 380) * dt;
        b.z = (b.z !== undefined ? b.z : 14) + b.vz * dt;
        if (b.z <= 0) {
          b.z = 0;
          if (!b.bounced) {
            b.bounced = true;
            b.vz = Math.abs(b.vz) * 0.42;
            b.vx *= 0.65;
            b.vy *= 0.65;
            spawnParticles(b.x, b.y, 4, '#cbd5e1', 3, 45);
          } else {
            b.vz = 0;
            b.vx *= 0.85;
            b.vy *= 0.85;
          }
        }
      }

      // Rocket exhaust sparks + dense white smoke trail
      if (isRocket) {
        const bSpd = Math.hypot(b.vx, b.vy) || 1;
        const backX = b.x - (b.vx / bSpd) * 8;
        const backY = b.y - (b.vy / bSpd) * 8;
        const rz = b.z !== undefined ? b.z : 15;
        pushCapped(state.particles, {
          x: backX,
          y: backY,
          z: rz,
          vx: -(b.vx / bSpd) * 35 + (Math.random() - 0.5) * 28,
          vy: -(b.vy / bSpd) * 35 + (Math.random() - 0.5) * 28,
          vz: 12 + Math.random() * 18,
          color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
          size: 2.8 + Math.random() * 2.2,
          life: 0.16 + Math.random() * 0.1,
          maxLife: 0.26
        }, MAX_PARTICLES, 'particles');
        pushCapped(state.particles, {
          x: backX,
          y: backY,
          z: rz + 1,
          vx: (Math.random() - 0.5) * 20,
          vy: (Math.random() - 0.5) * 20,
          vz: 16 + Math.random() * 16,
          color: Math.random() < 0.5 ? '#f1f5f9' : '#e2e8f0',
          size: 4.5 + Math.random() * 3.0,
          life: 0.35 + Math.random() * 0.22,
          maxLife: 0.57
        }, MAX_PARTICLES, 'particles');
      }

      // Railgun cyan energy trail sparks
      if (b.isRail) {
        pushCapped(state.particles, {
          x: b.x,
          y: b.y,
          z: b.z !== undefined ? b.z : 15,
          vx: (Math.random() - 0.5) * 30,
          vy: (Math.random() - 0.5) * 30,
          vz: 10 + Math.random() * 15,
          color: '#22d3ee',
          size: 2.5 + Math.random() * 1.8,
          life: 0.18,
          maxLife: 0.18
        }, MAX_PARTICLES, 'particles');
      }

      b.life -= dt;

      const hitBldg = queryBuildingAt(b.x, b.y, 2);
      const hitProp = isExplosive ? queryPropHitFast(b.x, b.y, 3) : null;
      if (b.life <= 0 || hitBldg || hitProp) {
        if (isExplosive) {
          detonateProjectile(b);
        } else if (!b.melee) {
          spawnParticles(b.x, b.y, 12, b.isRail ? '#22d3ee' : '#ffe082', b.isRail ? 7 : 3, b.isRail ? 110 : 60);
          if (hitBldg && b.splashRadius > 0) {
            triggerExplosion(b.x, b.y, b.splashRadius, Math.round(b.damage * 0.45), null, {
              incendiary: Boolean(b.incendiary),
              vehicleDamageMult: b.vehicleDamageMult || 1.5,
              playSound: false
            });
          }
          if (hitBldg && b.fromPlayer && hitBldg.kind === 'gas_station') {
            const nowT = typeof nowSec === 'number' ? nowSec : (Date.now() * 0.001);
            if (!hitBldg._pumpCooldown || nowT >= hitBldg._pumpCooldown) {
              hitBldg._pumpDamage = (hitBldg._pumpDamage || 0) + (b.damage || 10);
              spawnParticles(b.x, b.y, 14, '#f97316', 5, 85);
              if (hitBldg._pumpDamage >= 65) {
                hitBldg._pumpDamage = 0;
                hitBldg._pumpCooldown = nowT + 15;
                const minX = hitBldg.x;
                const maxX = hitBldg.x + hitBldg.w;
                const minY = hitBldg.y;
                const maxY = hitBldg.y + hitBldg.d;
                const cx = Math.max(minX, Math.min(maxX, b.x));
                const cy = Math.max(minY, Math.min(maxY, b.y));
                const dLeft = Math.abs(cx - minX);
                const dRight = Math.abs(maxX - cx);
                const dTop = Math.abs(cy - minY);
                const dBottom = Math.abs(maxY - cy);
                const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
                const padOut = 10;
                let gx = cx;
                let gy = cy;
                if (minEdge === dLeft) gx = minX - padOut;
                else if (minEdge === dRight) gx = maxX + padOut;
                else if (minEdge === dTop) gy = minY - padOut;
                else gy = maxY + padOut;
                spawnExplosion(gx, gy, null, 128);
                if (Audio && typeof Audio.playExplosion === 'function') {
                  Audio.playExplosion();
                }
                addStyleEvent('FUEL BLAST!', 160, gx, gy, player);
              }
            }
          }
        }
        swapRemoveAt(state.bullets, i);
        continue;
      }

      let hit = false;
      if (b.fromPlayer) {
        // Check NPC hits
        for (let j = 0; j < npcs.length; j++) {
          const n = npcs[j];
          if (!n || !n.alive || n.vehicle) continue;
          if (Math.abs((b.z || 0) - ((n.z || 0) + 12)) > 22) continue;
          if (b.hitSet && b.hitSet.has(n)) continue;
          if (b.piercing && b.pierceHits && b.pierceHits.indexOf(n) !== -1) continue;
          const hitPad = (b.melee && b.heavy) || b.golden || b.isRail ? 10 : 9;
          const hitDist = distPointToSegment(n.x, n.y, prevX, prevY, b.x, b.y);
          if (hitDist < n.radius + hitPad) {
            if (isExplosive) {
              detonateProjectile(b);
              state.hitMarkerTimer = 0.18;
              state.hitMarkerX = n.x;
              state.hitMarkerY = n.y;
              state.hitMarkerKill = !n.alive;
              hit = true;
              break;
            }

            let totalDmg = b.incendiary ? Math.round(b.damage * 1.25) : b.damage;
            if (n.role === 'police' || n.role === 'swat') {
              state.playerShotAtPolice = true;
              if (n.inCover && !n.peeking) {
                totalDmg = Math.max(1, Math.round(totalDmg * 0.45));
                spawnParticles(n.x, n.y, 14, '#cbd5e1', 4, 85);
              }
            }
            const killed = n.damage(totalDmg, true, Math.atan2(b.vy, b.vx));
            state.hitMarkerTimer = 0.14;
            state.hitMarkerX = n.x;
            state.hitMarkerY = n.y;
            state.hitMarkerKill = !!killed;

            if (b.incendiary) {
              spawnParticles(n.x, n.y, 14, '#f97316', 7, 105);
              spawnParticles(n.x, n.y, 16, '#facc15', 4, 80);
            }

            if (b.splashRadius > 0) {
              triggerExplosion(b.x, b.y, b.splashRadius, Math.round(b.damage * 0.45), null, {
                incendiary: Boolean(b.incendiary),
                vehicleDamageMult: b.vehicleDamageMult || 1.5,
                playSound: false
              });
            }

            if (b.melee || b.knockback) {
              // Apply melee / golden magnum knockback & hitstun
              const bSpd = Math.hypot(b.vx, b.vy) || 1;
              const kx = (b.vx / bSpd) * (b.knockback || 12);
              const ky = (b.vy / bSpd) * (b.knockback || 12);
              const pushed = World.resolveMovement(n.x + kx, n.y + ky, n.radius, false);
              n.x = pushed.x;
              n.y = pushed.y;
              n._externalKnockback = true;
              syncDownedBodyPosition(n);
              if (b.hitstun) {
                n.hitstunTimer = Math.max(n.hitstunTimer || 0, b.hitstun);
                n.fireCooldown = Math.max(n.fireCooldown || 0, b.hitstun);
              }
              if (b.heavy || b.golden) {
                state.shake = Math.max(state.shake, b.golden ? 6.2 : 4.8);
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.032);
                spawnParticles(n.x, n.y, 15, '#ffcf4d', b.golden ? 12 : 7, b.golden ? 160 : 120);
              } else if (b.melee) {
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.016);
              }
            } else if (b.weaponId === 'shotgun' || b.weaponId === 'sawed_off' || b.weaponId === 'spas12' || b.weaponId === 'dragons_breath') {
              const shotDist = Math.hypot(b.x - (b.sx !== undefined ? b.sx : player.x), b.y - (b.sy !== undefined ? b.sy : player.y));
              if (shotDist <= 120) {
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.032);
              }
            }

            if (b.isCrit) {
              spawnParticles(n.x, n.y, 16, '#fde047', 10, 145);
              if (Audio && typeof Audio.playCrit === 'function') {
                Audio.playCrit();
              }
              if (!killed) {
                spawnPopup(n.x, n.y, 26, 'CRIT!', '#facc15', 0.95);
              }
            }

            const hitAngle = Math.atan2(b.vy, b.vx);
            const bloodWeight = b.weaponId === 'shotgun' || b.golden || b.isRail ? 2.2 : (b.heavy ? true : false);
            spawnBlood(n.x, n.y, hitAngle, bloodWeight);
            if (killed) {
              if (b.isCrit || b.isRail) {
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.032);
              } else {
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.020);
              }
              spawnBlood(n.x, n.y, hitAngle, true);
              addDownedBody(n, hitAngle);
              addHeat(n.role === 'police' || n.role === 'swat' ? 95 : 42);
              if (player && player.shootdodging) {
                addStyleEvent('DIVE KILL!', 180, n.x, n.y, player);
              } else if (b.isCrit) {
                addStyleEvent('CRIT KILL!', 140, n.x, n.y, player);
              } else if (b.isHeadshot) {
                addStyleEvent('HEADSHOT!', 100, n.x, n.y, player);
              } else {
                addStyleEvent('KILL!', 100, n.x, n.y, player);
              }
              if (player && player.alive && typeof player.say === 'function' && (player.speechCooldown || 0) <= 0 && Math.random() < (b.melee || b.isCrit || player.shootdodging ? 0.42 : 0.16)) {
                const takedownLines = player.shootdodging
                  ? ['Too slow!', 'Watch this!', 'Stay down.']
                  : (b.melee ? ['Stay down.', 'Night night.', 'Should have walked away.'] : ['Stay down.', 'Target down.', 'Not today.']);
                player.say(takedownLines[Math.floor(Math.random() * takedownLines.length)], 2.0, { cooldown: 6.5 });
              }
              if (onKillCallback) onKillCallback(n);
            } else if (!b.silenced) {
              addHeat(16);
            }

            if (b.piercing) {
              if (!b.pierceHits) b.pierceHits = [];
              b.pierceHits.push(n);
            } else if (b.pierceRemaining > 0) {
              if (!b.hitSet) b.hitSet = new Set();
              b.hitSet.add(n);
              b.pierceRemaining -= 1;
            } else {
              hit = true;
              break;
            }
          }
        }
        // Check Vehicle hits
        if (!hit) {
          for (let j = 0; j < vehicles.length; j++) {
            const v = vehicles[j];
            if (!v || v === player.vehicle || v.destroyed) continue;
            if (Math.abs((b.z || 0) - ((v.z || 0) + 12)) > 22) continue;
            if (b.hitSet && b.hitSet.has(v)) continue;
            const vehDist = distPointToSegment(v.x, v.y, prevX, prevY, b.x, b.y);
            if (vehDist < v.radius) {
              if (isExplosive) {
                detonateProjectile(b);
                state.hitMarkerTimer = 0.18;
                state.hitMarkerX = v.x;
                state.hitMarkerY = v.y;
                state.hitMarkerKill = !!v.destroyed;
                hit = true;
                break;
              }
              const vehMult = b.vehicleDamageMult !== undefined ? b.vehicleDamageMult : 0.85;
              v.damage(b.damage * vehMult, api);
              state.hitMarkerTimer = 0.14;
              state.hitMarkerX = b.x;
              state.hitMarkerY = b.y;
              state.hitMarkerKill = !!v.destroyed;
              if (b.melee) {
                state.hitstopTimer = Math.max(state.hitstopTimer, 0.016);
              }
              spawnParticles(b.x, b.y, 12, b.isRail ? '#22d3ee' : '#ffcf4d', b.isRail ? 8 : 4, b.isRail ? 130 : 90);
              if (b.incendiary && !v.destroyed) {
                v.burning = true;
                if (typeof v.ignite === 'function') {
                  v.ignite(5.5, api);
                }
                v.damage(Math.round(b.damage * 0.4), api);
                spawnParticles(v.x, v.y, 14, '#f97316', 8, 110);
                spawnParticles(v.x, v.y, 16, '#facc15', 5, 90);
              }
              if (b.splashRadius > 0) {
                triggerExplosion(b.x, b.y, b.splashRadius, Math.round(b.damage * 0.45), null, {
                  incendiary: Boolean(b.incendiary),
                  vehicleDamageMult: vehMult,
                  playSound: false
                });
              }
              if (!b.melee && !v.destroyed && !v.isSeaplane && !v.tirePopped) {
                const vSpd = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
                const popChance = b.weaponId === 'shotgun' ? 0.069 : 0.28;
                if (vSpd > 10 && Math.random() < popChance) {
                  v.tirePopped = true;
                  v.angularVel = (v.angularVel || 0) + (Math.random() < 0.5 ? 2.4 : -2.4);
                  addStyleEvent('TIRE POP!', 90, v.x, v.y, player);
                  spawnParticles(b.x, b.y, 8, '#334155', 6, 80);
                  if (Audio && typeof Audio.playBackfire === 'function') {
                    Audio.playBackfire();
                  }
                }
              }
              if (v.isPolice) { state.playerShotAtPolice = true; addHeat(35); }
              if (b.isRail && b.pierceRemaining > 0) {
                if (!b.hitSet) b.hitSet = new Set();
                b.hitSet.add(v);
                b.pierceRemaining -= 1;
              } else {
                hit = true;
                break;
              }
            }
          }
        }
      } else {
        // Enemy bullet hitting player
        const target = player.vehicle || player;
        const r = player.vehicle ? player.vehicle.radius : player.radius + 3;
        if (Math.abs((b.z || 0) - ((target.z || 0) + 12)) <= 22 && Math.hypot(target.x - b.x, target.y - b.y) < r) {
          if (!player.vehicle && isLocoInvincible()) {
            spawnParticles(b.x, b.y, 14, '#fde047', 6, 120);
            if (Audio && typeof Audio.playRicochet === 'function') {
              Audio.playRicochet();
            }
            hit = true;
          } else if (!player.vehicle && player.inCover && !player.peeking) {
            const bLen = Math.hypot(b.vx, b.vy) || 1;
            const bdx = b.vx / bLen;
            const bdy = b.vy / bLen;
            const dot = bdx * (player.coverNormalX || 0) + bdy * (player.coverNormalY || 0);
            if (dot > 0.1 || Math.random() < 0.75) {
              spawnParticles(b.x, b.y, 13, '#fde047', 6, 110);
              spawnParticles(b.x, b.y, 11, '#cbd5e1', 4, 55);
              if (Audio && typeof Audio.playRicochet === 'function') {
                Audio.playRicochet();
              }
              spawnPopup(player.x, player.y, (player.z || 0) + 26, 'BLOCKED', '#38bdf8', 0.85);
              hit = true;
            }
          }
          if (!hit) {
            if (player.vehicle) {
              const pv = player.vehicle;
              pv.damage(b.damage * 0.5, api);
              player.damage(b.damage * 0.25, false);
              if (state.wantedLevel >= 2 && !pv.destroyed && !pv.isSeaplane && !pv.tirePopped) {
                const pvSpd = typeof pv.getSpeed === 'function' ? pv.getSpeed() : Math.hypot(pv.vx || 0, pv.vy || 0);
                if (pvSpd > 10 && Math.random() < 0.09) {
                  pv.tirePopped = true;
                  pv.angularVel = (pv.angularVel || 0) + (Math.random() < 0.5 ? 2.4 : -2.4);
                  spawnPopup(pv.x, pv.y, (pv.z || 0) + 26, 'TIRE POP!', '#fb923c', 1.0);
                  spawnParticles(b.x, b.y, 8, '#334155', 6, 80);
                  if (Audio && typeof Audio.playBackfire === 'function') {
                    Audio.playBackfire();
                  }
                }
              }
            } else {
              player.damage(b.damage, false);
            }
            if (!player.vehicle) {
              spawnBlood(player.x, player.y, Math.atan2(b.vy, b.vx), false);
            } else {
              spawnParticles(b.x, b.y, 14, '#ff4b5c', 4, 70);
            }
            hit = true;
          }
        }
      }

      if (hit) swapRemoveAt(state.bullets, i);
    }

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 160 * dt;
      p.life -= dt;
      if (p.life <= 0) swapRemoveAt(state.particles, i);
    }

    // Update shell casings
    for (let i = state.casings.length - 1; i >= 0; i--) {
      const c = state.casings[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.vz -= 240 * dt;
      c.rot += c.vrot * dt;
      if (c.z <= 0) {
        c.z = 0;
        if (Math.abs(c.vz) > 14) {
          c.vz = Math.abs(c.vz) * 0.35;
        } else {
          c.vz = 0;
        }
        c.vx *= 0.58;
        c.vy *= 0.58;
        c.vrot *= 0.5;
      }
      c.life -= dt;
      if (c.life <= 0) swapRemoveAt(state.casings, i);
    }

    // Update explosion debris
    for (let i = state.debris.length - 1; i >= 0; i--) {
      const d = state.debris[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.vz -= 220 * dt;
      d.rot += d.vrot * dt;
      if (d.z <= 0) {
        d.z = 0;
        if (Math.abs(d.vz) > 16) {
          d.vz = Math.abs(d.vz) * 0.3;
        } else {
          d.vz = 0;
        }
        d.vx *= 0.6;
        d.vy *= 0.6;
        d.vrot *= 0.55;
      }
      d.life -= dt;
      if (d.life <= 0) swapRemoveAt(state.debris, i);
    }

    // Update melee swing arcs
    for (let i = state.meleeArcs.length - 1; i >= 0; i--) {
      state.meleeArcs[i].life -= dt;
      if (state.meleeArcs[i].life <= 0) swapRemoveAt(state.meleeArcs, i);
    }

    // Update muzzle flashes
    for (let i = state.muzzleFlashes.length - 1; i >= 0; i--) {
      state.muzzleFlashes[i].life -= dt;
      if (state.muzzleFlashes[i].life <= 0) swapRemoveAt(state.muzzleFlashes, i);
    }

    // Update skid marks
    for (let i = state.skidMarks.length - 1; i >= 0; i--) {
      state.skidMarks[i].life -= dt;
      if (state.skidMarks[i].life <= 0) swapRemoveAt(state.skidMarks, i);
    }

    // Update blood decals (smoothly expand curScale toward targetScale and decay life)
    for (let i = state.bloodDecals.length - 1; i >= 0; i--) {
      const d = state.bloodDecals[i];
      if (d.curScale < d.targetScale) {
        d.curScale += (d.targetScale - d.curScale) * Math.min(1, dt * (d.growSpeed || 4.5));
        if (d.targetScale - d.curScale < 0.004) d.curScale = d.targetScale;
      }
      d.life -= dt;
      if (d.life <= 0) swapRemoveAt(state.bloodDecals, i);
    }

    // Update downed bodies
    for (let i = state.downedBodies.length - 1; i >= 0; i--) {
      state.downedBodies[i].life -= dt;
      if (state.downedBodies[i].life <= 0) state.downedBodies.splice(i, 1);
    }

    // Update floating combat text popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.z += 26 * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    // Update telegraphed police laser aim-glint lines
    for (let i = state.telegraphs.length - 1; i >= 0; i--) {
      state.telegraphs[i].life -= dt;
      if (state.telegraphs[i].life <= 0) swapRemoveAt(state.telegraphs, i);
    }

    updatePoliceAI(dt, player, npcs, vehicles, nowSec, onBustedCallback);

    // Resolve any vehicle overlaps introduced by police cruiser movement
    if (window.Leonida.Traffic && window.Leonida.Traffic.resolveAllVehicleCollisions) {
      window.Leonida.Traffic.resolveAllVehicleCollisions(vehicles, api);
    }
  }

  const api = {
    state,
    get wantedLevel() { return state.wantedLevel; },
    getWeapon,
    selectWeapon,
    cycleWeapon,
    isWeaponOwned,
    getOwnedWeapons,
    buyWeapon,
    buyAmmo,
    equipWeaponById,
    startReload,
    attemptActiveReload,
    getAmmoInfo,
    getVehicles,
    spawnPopup,
    addHeat,
    reportCrime,
    clearWanted,
    hasLineOfSight,
    getWantedInfo,
    computePoliceControl,
    findTacticalCover,
    computeSquadSeparation,
    getPoliceChaseSpeedCap,
    MAX_POLICE_CRUISERS_BY_STAR,
    MAX_FOOT_OFFICERS_BY_STAR,
    addSkid,
    spawnParticles,
    spawnBlood,
    addDownedBody,
    spawnExplosion,
    triggerExplosion,
    findAimAssistTarget,
    emitTelegraph,
    firePlayerWeapon,
    fireNPCWeapon,
    LOCO_MOVES,
    addStyleEvent,
    addLocoCharge,
    addRewindToken,
    cycleLocoMove,
    triggerLocoMove,
    tryRewind,
    getStyleInfo,
    update
  };

  return api;
})();
