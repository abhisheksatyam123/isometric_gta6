window.Leonida = window.Leonida || {};

window.Leonida.Main = (function () {
  const Config = window.Leonida.Config;
  const Iso = window.Leonida.Iso;
  const Audio = window.Leonida.Audio;
  const World = window.Leonida.World;
  const Entities = window.Leonida.Entities;
  const { Character, Vehicle } = Entities;
  const Traffic = window.Leonida.Traffic;
  const Combat = window.Leonida.Combat;
  const Missions = window.Leonida.Missions;
  const Renderer = window.Leonida.Renderer;

  let canvas, ctx, minimapCanvas, mctx, fullMapCanvas;
  let mapToastTimer = null;

  const DEFAULT_SPAWN_X = 4460;
  const DEFAULT_SPAWN_Y = 4220;
  const CLINIC_RESPAWN_X = 4320;
  const CLINIC_RESPAWN_Y = 4790;
  const LPD_RESPAWN_X = 4720;
  const LPD_RESPAWN_Y = 4790;
  let rafId = null;
  let lastTs = 0;
  let lastSubtitle = '';
  let lastSpokenSubtitle = '';
  let audioUnlocked = false;
  let introSpoken = false;
  let lastMajorDistrict = '';
  let districtVoiceCooldown = 0;
  let lastInteriorId = '';
  let interiorVoiceCooldown = 0;
  let radioStationIdx = 0;
  let voiceEnabled = true;
  let lastComboCount = 0;
  let lastHudWeaponId = null;
  let lastPromptHtml = null;
  let lastWeatherBadgeHtml = null;
  let lastCompassDeg = null;
  let compassInitialized = false;
  let lastCountdownSec = null;
  let prevActiveMissionId = null;

  const RADIO_STATIONS = [
    { id: 'vice_fm', label: '♫ VICE FM', toast: '♫ Radio: VICE FM' },
    { id: 'sol_tropical', label: '♫ SOL TROPICAL', toast: '♫ Radio: SOL TROPICAL' },
    { id: 'sunset_lofi', label: '♫ SUNSET LO-FI', toast: '♫ Radio: SUNSET LO-FI' },
    { id: 'off', label: '♫ RADIO OFF', toast: '♫ Radio: OFF' }
  ];

  const SHOP_VOICE_LINES = {
    ammunation: 'Welcome to Ammu-Nation. Pick your firepower.',
    boutique: 'Fresh fit! Looking sharp for Vice Beach.',
    diner: 'Hot meal coming right up, enjoy!',
    bar: 'Cold drink and hot conch fritters—welcome to the Rusty Anchor!',
    mart: 'Armor and medkit bagged up. Stay safe out there.',
    coffee: "Double espresso! That'll keep you moving."
  };

  const INTERIOR_SHOP_VOICE_LINES = {
    int_rusty_anchor: 'Cold drink and hot conch fritters—welcome to the Rusty Anchor!',
    int_pgh_diner: "Port Gellhorn's finest gear and grub. What'll it be?",
    int_ambrosia_store: 'Welcome to Ambrosia General! Fresh threads straight from the heartland.'
  };

  function handleAudioUnlock() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    if (Audio && typeof Audio.unlock === 'function') {
      Audio.unlock();
    }
    if (!introSpoken) {
      introSpoken = true;
      if (Audio && typeof Audio.speak === 'function') {
        Audio.speak('Welcome to the State of Leonida. Vice City is yours.', 'narrator', { priority: 3 });
      }
      const st = RADIO_STATIONS[radioStationIdx] || RADIO_STATIONS[0];
      if (st.id !== 'off') {
        if (Audio && typeof Audio.startRadio === 'function') {
          Audio.startRadio(st.id);
        } else if (Audio && typeof Audio.startMusic === 'function') {
          Audio.startMusic(st.id);
        } else if (Audio && typeof Audio.setRadioStation === 'function') {
          Audio.setRadioStation(st.id);
        }
      }
      if (Audio && typeof Audio.setMusicContext === 'function') {
        Audio.setMusicContext(Boolean(game && game.player && game.player.vehicle));
      }
    }
  }

  const PLAYER_CAR_BARKS = [
    "Let's roll.",
    "Nice ride.",
    "Time to burn rubber.",
    "Keys in, let's move."
  ];
  const PLAYER_INTERIOR_BARKS = [
    "Air conditioning feels good.",
    "Let's see what we've got in here.",
    "Stay sharp in close quarters.",
    "Nice place."
  ];
  const PLAYER_COMBAT_BARKS = [
    "Keep 'em coming!",
    "That's how we do it in Vice City!",
    "Unstoppable!",
    "Who's next?!"
  ];

  function pickDialogueLine(categories, fallbackArr) {
    const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
    if (audioSys && typeof audioSys.pickLine === 'function') {
      const cats = Array.isArray(categories) ? categories : [categories];
      for (let i = 0; i < cats.length; i++) {
        const cat = cats[i];
        if (!cat) continue;
        const line = audioSys.pickLine(cat);
        if (typeof line === 'string' && line.length > 0) return line;
      }
    }
    if (Array.isArray(fallbackArr) && fallbackArr.length > 0) {
      return fallbackArr[Math.floor(Math.random() * fallbackArr.length)];
    }
    return '';
  }

  function playerSay(text, duration) {
    const p = game && game.player;
    if (!p || !text) return;
    const dur = duration || 2.4;
    if (typeof p.say === 'function') {
      p.say(text, dur);
    } else {
      p.speechText = text;
      p.speechTimer = dur;
      p.speechMaxTimer = dur;
      if (Audio && typeof Audio.speak === 'function') {
        Audio.speak(text, 'player', { priority: 1 });
      }
    }
  }

  function speakShopkeeper(interior, counter, action) {
    const interiorId = interior && interior.id ? String(interior.id) : '';
    const fallbackLine = (interiorId && INTERIOR_SHOP_VOICE_LINES[interiorId]) ||
      (counter && counter.voiceLine) ||
      INTERIOR_SHOP_VOICE_LINES[action] ||
      SHOP_VOICE_LINES[action];
    const line = pickDialogueLine(
      [interiorId ? ('shop_' + interiorId) : null, action ? ('shop_' + action) : null, 'shopkeeper'],
      fallbackLine ? [fallbackLine] : []
    ) || fallbackLine;
    if (!line) return;
    if (Audio && typeof Audio.speak === 'function') {
      Audio.speak(line, 'shopkeeper', { priority: 2 });
    }
    if (interior && Array.isArray(interior.npcs) && interior.npcs.length > 0) {
      const cx = (counter && typeof counter.x === 'number')
        ? counter.x + (counter.w || 0) * 0.5
        : (game.player ? game.player.x : 0);
      const cy = (counter && typeof counter.y === 'number')
        ? counter.y + (counter.d || counter.h || 0) * 0.5
        : (game.player ? game.player.y : 0);
      const cz = (counter && typeof counter.z === 'number')
        ? counter.z
        : (game.player ? (game.player.z || 0) : 0);
      let bestNpc = interior.npcs[0];
      let bestDist = Infinity;
      for (let i = 0; i < interior.npcs.length; i++) {
        const n = interior.npcs[i];
        if (!n) continue;
        const d = Math.hypot((n.x || 0) - cx, (n.y || 0) - cy) + Math.abs((n.z || 0) - cz) * 4;
        if (d < bestDist) {
          bestDist = d;
          bestNpc = n;
        }
      }
      if (bestNpc) {
        bestNpc.speechText = line;
        bestNpc.speechTimer = 3.0;
        bestNpc.speechMaxTimer = 3.0;
      }
    }
  }

  function syncRadioButton(overrideLabel) {
    const btn = dom('btn-radio');
    if (!btn) return;
    const st = RADIO_STATIONS[radioStationIdx] || RADIO_STATIONS[0];
    const label = overrideLabel || st.label;
    btn.textContent = label;
    const isOff = st.id === 'off' || /off/i.test(label);
    btn.classList.toggle('radio-off', isOff);
  }

  function cycleRadioStation() {
    handleAudioUnlock();
    let labelOverride = null;
    let toastText = null;
    if (Audio && typeof Audio.cycleRadioStation === 'function') {
      const res = Audio.cycleRadioStation();
      if (typeof res === 'string' && res) {
        const matchedIdx = RADIO_STATIONS.findIndex((s) =>
          s.id.toLowerCase() === res.toLowerCase() || s.label.toLowerCase().includes(res.toLowerCase())
        );
        if (matchedIdx >= 0) {
          radioStationIdx = matchedIdx;
        } else {
          radioStationIdx = (radioStationIdx + 1) % RADIO_STATIONS.length;
          labelOverride = res.startsWith('♫') ? res : ('♫ ' + res.toUpperCase());
          toastText = '♫ Radio: ' + res.toUpperCase();
        }
      } else if (res && typeof res === 'object') {
        const name = res.label || res.name || res.title || res.id || '';
        const matchedIdx = RADIO_STATIONS.findIndex((s) =>
          s.id === res.id || (name && s.label.toLowerCase().includes(String(name).toLowerCase()))
        );
        if (matchedIdx >= 0) {
          radioStationIdx = matchedIdx;
        } else {
          radioStationIdx = (radioStationIdx + 1) % RADIO_STATIONS.length;
          if (name) {
            labelOverride = String(name).startsWith('♫') ? String(name) : ('♫ ' + String(name).toUpperCase());
            toastText = '♫ Radio: ' + String(name).toUpperCase();
          }
        }
      } else {
        radioStationIdx = (radioStationIdx + 1) % RADIO_STATIONS.length;
      }
    } else {
      radioStationIdx = (radioStationIdx + 1) % RADIO_STATIONS.length;
      const st = RADIO_STATIONS[radioStationIdx];
      if (Audio && typeof Audio.setRadioStation === 'function') {
        Audio.setRadioStation(st.id);
      } else if (Audio && typeof Audio.setStation === 'function') {
        Audio.setStation(st.id);
      }
    }
    const st = RADIO_STATIONS[radioStationIdx] || RADIO_STATIONS[0];
    syncRadioButton(labelOverride);
    if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
    showMapToast(toastText || st.toast);
  }

  function toggleVoiceover() {
    handleAudioUnlock();
    voiceEnabled = !voiceEnabled;
    if (Audio && typeof Audio.setVoiceEnabled === 'function') {
      Audio.setVoiceEnabled(voiceEnabled);
    }
    const btn = dom('btn-voice');
    if (btn) {
      btn.textContent = voiceEnabled ? 'VO ON' : 'VO OFF';
      btn.classList.toggle('voice-off', !voiceEnabled);
      btn.classList.toggle('active', voiceEnabled);
    }
    if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
    showMapToast(voiceEnabled ? 'VOICEOVER: ON' : 'VOICEOVER: OFF');
  }

  function maybeCommentOnDistrict(districtName) {
    if (!districtName) return;
    if (!lastMajorDistrict) {
      lastMajorDistrict = districtName;
      return;
    }
    if (districtName === lastMajorDistrict) return;
    lastMajorDistrict = districtName;
    if (!introSpoken || districtVoiceCooldown > 0) return;
    if (Math.random() > 0.65) return;

    const lower = String(districtName).toLowerCase();
    let line = `Entering ${districtName}.`;
    let asPlayer = false;
    if (lower.includes('beach')) {
      line = 'Vice Beach. Sun, neon, and ocean breeze.';
    } else if (lower.includes('kalaga') || lower.includes('mount')) {
      line = 'Mount Kalaga. Keep an eye on the ridge trails.';
    } else if (lower.includes('grass') || lower.includes('swamp') || lower.includes('everglades')) {
      line = 'Grassrivers wetlands. Watch the water line.';
    } else if (lower.includes('keys')) {
      line = 'Leonida Keys. Turquoise water for miles.';
      asPlayer = true;
    } else if (lower.includes('gellhorn') || lower.includes('port')) {
      line = 'Port Gellhorn. Heavy industry and fast money.';
    } else if (lower.includes('ambrosia')) {
      line = 'Ambrosia. Sugar mills and wide open highways.';
    } else if (lower.includes('downtown') || lower.includes('vice city')) {
      line = 'Back in the heart of Vice City.';
      asPlayer = true;
    }

    districtVoiceCooldown = 25.0;
    if (asPlayer) {
      playerSay(line, 2.6);
    } else if (Audio && typeof Audio.speak === 'function') {
      Audio.speak(line, 'narrator', { priority: 1 });
    }
  }

  const USER_ZOOM_MIN = 0.62;
  const USER_ZOOM_MAX = 1.85;

  function clampUserZoom(z) {
    return Math.max(USER_ZOOM_MIN, Math.min(USER_ZOOM_MAX, Number.isFinite(z) ? z : 1.0));
  }

  const keys = {};
  const mouse = { x: 0, y: 0, down: false, moved: false };
  const joy = { active: false, id: null, dx: 0, dy: 0, rootX: 0, rootY: 0 };
  const activeTouchPointers = new Map();
  const pinch = { active: false, startDist: 0, startZoom: 1.0 };
  let cancelActiveJoystick = null;
  let touchFireDown = false;
  const touchFireAim = { active: false, startX: 0, startY: 0, dx: 0, dy: 0, angle: 0 };
  let lastActiveMissionState = undefined;
  let wheelJoystickIdx = null;
  let activeShopCategory = 'all';
  let lastWeaponScrollTs = 0;
  const fallbackOwnedIds = new Set();
  let fallbackOwnedInitialized = false;

  const CASH_STORAGE_KEY = 'leonida_iso_cash';
  const SAVE_STORAGE_KEY = 'leonida_iso_save_v1';
  window.Leonida.RenderSettings = window.Leonida.RenderSettings || {
    artStyle: 'atmospheric',
    vehicleLightIntensity: 1.0,
    waterFlowSpeed: 1.0,
    foliageDensity: 1.25,
    shadowIntensity: 1.15,
    showSkeleton: false
  };
  const RESPRAY_COLORS = [
    '#ff4fa3', '#2ee6d6', '#ffcf4d', '#38bdf8', '#f97316',
    '#a855f7', '#22c55e', '#ef4444', '#ec4899', '#14b8a6'
  ];
  let lastSavedCash = null;
  let lastWantedLevel = 0;
  let wastedAudioPlayed = false;
  let stuntAirtime = 0;
  let swimStrokeTimer = 0;

  function loadSavedCash() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(CASH_STORAGE_KEY);
        if (raw !== null && raw !== '') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= 0) {
            return Math.floor(parsed);
          }
        }
      }
    } catch (_) {}
    return 2500;
  }

  function saveCash(amount) {
    const rounded = Math.max(0, Math.floor(Number(amount) || 0));
    if (rounded === lastSavedCash) return;
    lastSavedCash = rounded;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(CASH_STORAGE_KEY, String(rounded));
      }
    } catch (_) {}
  }

  function readSavedGame() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveGameState() {
    if (!game || !game.player || game.onStartupScreen) return;
    const p = game.player;
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const district = (World && typeof World.getDistrict === 'function') ? World.getDistrict(px, py) : 'Leonida';
    const owned = (Combat && Combat.state && Array.isArray(Combat.state.ownedWeapons))
      ? Combat.state.ownedWeapons.slice()
      : ['fists', 'pistol'];
    const payload = {
      x: Math.round(px),
      y: Math.round(py),
      protagonist: p.protagonist || 'jason',
      cash: Math.max(0, Math.floor(game.cash || 0)),
      timeOfDay: Math.round(game.timeOfDay || 810),
      weather: game.weather || 'clear',
      equippedWeaponId: p.equippedWeaponId || 'pistol',
      ownedWeapons: owned,
      district: district,
      savedAt: Date.now()
    };
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch (_) {}
  }

  const game = {
    player: null,
    npcs: [],
    vehicles: [],
    combat: Combat,
    missions: Missions,
    mouse: mouse,
    cash: loadSavedCash(),
    timeOfDay: 13 * 60 + 30, // Sunny Leonida afternoon; press T or click ☀/☾ for sunset & neon night
    nowSec: 0,
    realTimeSec: 0,
    timeScale: 1.0,
    slowMoActive: false,
    wheelOpen: false,
    shopOpen: false,
    mapOpen: false,
    storyOpen: false,
    hoveredFastTravelId: null,
    paused: false,
    onStartupScreen: true,
    busted: false,
    bannerTimer: 0,
    coffeeBoostTimer: 0,
    autoAimEnabled: true,
    weather: 'clear', // 'clear' | 'rain' | 'hurricane'
    lightningFlash: 0,
    drone: { active: false, x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y, vx: 0, vy: 0, angle: 0 },
    houseRepairsDone: 0,
    camera: { x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y, z: 0, zoom: 1.18, targetZoom: 1.18, userZoom: 1.0, targetUserZoom: 1.0, leadX: 0, leadY: 0 }
  };
  let activeStoryTab = 'main'; // 'main' | 'side'
  let hurricaneThunderTimer = 6.5;

  function dom(id) {
    return document.getElementById(id);
  }

  function isInHitstop() {
    return Boolean(Combat && Combat.state && Combat.state.hitstopTimer > 0);
  }

  function tryLockLandscape() {
    if (typeof screen !== 'undefined' && screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(current, target, t) {
    const diff = normalizeAngle(target - current);
    return normalizeAngle(current + diff * Math.max(0, Math.min(1, t)));
  }

  function resize() {
    if (!canvas) return;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (game.mapOpen && fullMapCanvas && Renderer && typeof Renderer.renderFullMap === 'function') {
      Renderer.renderFullMap(fullMapCanvas, game);
    }
  }

  function showBanner(title, sub, showRespawn) {
    dom('banner-title').textContent = title;
    dom('banner-sub').textContent = sub;
    const btn = dom('banner-btn');
    if (showRespawn) {
      btn.classList.remove('hidden');
      game.bannerTimer = 0;
    } else {
      btn.classList.add('hidden');
      game.bannerTimer = 3.5;
    }
    dom('center-banner').classList.remove('hidden');
  }

  function hideBanner() {
    dom('center-banner').classList.add('hidden');
  }

  let activeChoiceRendered = null;

  function firePlayerWithPerk(p, angle) {
    const w = Combat && typeof Combat.getWeapon === 'function' ? Combat.getWeapon() : null;
    const mult = (p && typeof p.getWeaponSpreadMultiplier === 'function')
      ? p.getWeaponSpreadMultiplier()
      : ((p && p.protagonist === 'jason') ? 0.80 : 1.0);
    const hasSpread = w && typeof w.spread === 'number' && mult !== 1.0;
    const origSpread = hasSpread ? w.spread : 0;
    if (hasSpread) w.spread = origSpread * mult;
    try {
      return Combat.firePlayerWeapon(p, angle);
    } finally {
      if (hasSpread) w.spread = origSpread;
    }
  }

  function syncProtagonistUI() {
    const p = game.player;
    const who = (p && p.protagonist === 'lucia') ? 'lucia' : 'jason';
    const btn = dom('protagonist-btn');
    if (btn) {
      btn.textContent = who === 'lucia' ? 'LUCIA' : 'JASON';
      btn.classList.toggle('is-lucia', who === 'lucia');
      btn.classList.toggle('is-jason', who === 'jason');
      btn.dataset.protagonist = who;
    }
    const karmaEl = dom('karma-badge');
    if (karmaEl && Missions && typeof Missions.getCriminalProfile === 'function') {
      const profile = Missions.getCriminalProfile();
      karmaEl.textContent = profile;
      karmaEl.dataset.profile = profile.toLowerCase();
      karmaEl.classList.toggle('karma-honorable', profile === 'HONORABLE');
      karmaEl.classList.toggle('karma-outlaw', profile === 'OUTLAW');
      karmaEl.classList.toggle('karma-ruthless', profile === 'RUTHLESS');
    }
  }

  function toggleProtagonist() {
    if (!game.player || !game.player.alive) return;
    handleAudioUnlock();
    const next = game.player.protagonist === 'lucia' ? 'jason' : 'lucia';
    if (typeof game.player.setProtagonist === 'function') {
      game.player.setProtagonist(next);
    } else {
      game.player.protagonist = next;
    }
    if (Audio && typeof Audio.playCharSwitch === 'function') {
      Audio.playCharSwitch();
    } else if (Audio && typeof Audio.playClick === 'function') {
      Audio.playClick();
    }
    const fullName = next === 'lucia' ? 'LUCIA CAMINOS' : 'JASON DUVAL';
    const perkHint = next === 'lucia' ? '+25% Shootdodge Speed' : '+20% Weapon Accuracy';
    showMapToast(`SWITCHED TO ${fullName} (${perkHint})`);
    if (Combat && typeof Combat.spawnPopup === 'function') {
      const px = game.player.vehicle ? game.player.vehicle.x : game.player.x;
      const py = game.player.vehicle ? game.player.vehicle.y : game.player.y;
      Combat.spawnPopup(px, py, (game.player.z || 0) + 34, `SWITCHED TO ${fullName}`, next === 'lucia' ? '#ff4fa3' : '#2ee6d6', 1.45);
    }
    syncProtagonistUI();
    syncHUD();
  }

  function renderStoryModal() {
    const listEl = dom('story-list');
    if (!listEl || !Missions) return;
    listEl.innerHTML = '';

    const tabMain = dom('story-tab-main');
    const tabSide = dom('story-tab-side');
    if (tabMain) tabMain.classList.toggle('active', activeStoryTab === 'main');
    if (tabSide) tabSide.classList.toggle('active', activeStoryTab === 'side');

    if (activeStoryTab === 'side') {
      const strands = Array.isArray(Missions.SIDE_STRANDS) ? Missions.SIDE_STRANDS : [];
      const header = document.createElement('div');
      header.className = 'story-chapter-heading';
      header.textContent = `SIDE MISSIONS & STRANGERS & FREAKS (${strands.length} STRANDS)`;
      listEl.appendChild(header);

      for (let i = 0; i < strands.length; i++) {
        const s = strands[i];
        const row = document.createElement('div');
        row.className = 'story-mission-row' + (s.completed ? ' completed' : '');

        const protLabel = s.protagonist === 'both' ? 'JASON ↔ LUCIA' : (s.protagonist === 'lucia' ? 'LUCIA' : 'JASON');
        const check = s.completed ? '✓ ' : '';
        const missableHtml = s.missable ? ' <span class="story-missable-badge">MISSABLE</span>' : '';

        const info = document.createElement('div');
        info.className = 'story-mission-info';
        info.innerHTML = `
          <div class="story-mission-title">${check}${s.code}. ${s.title}
            <span class="story-protagonist-badge badge-${s.protagonist || 'both'}">${protLabel}</span>${missableHtml}
          </div>
          <div class="story-mission-meta">Giver: ${s.giver} • ${s.chapter}</div>
          <div class="story-mission-summary">${s.summary || ''}</div>
        `;

        const btn = document.createElement('button');
        btn.className = 'story-launch-btn';
        btn.textContent = 'TRACK / GO';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          handleAudioUnlock();
          if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
          game.showToast = showMapToast;
          if (typeof Missions.trackSideStrand === 'function') {
            Missions.trackSideStrand(s.id, game.player, game);
          }
          toggleStoryModal(false);
          syncProtagonistUI();
          syncHUD();
        });

        row.appendChild(info);
        row.appendChild(btn);
        listEl.appendChild(row);
      }
      return;
    }

    if (!Array.isArray(Missions.CAMPAIGN)) return;

    const completedSet = Missions.completedMissions;
    const isDone = (id) => {
      if (completedSet instanceof Set) return completedSet.has(id);
      if (Array.isArray(completedSet)) return completedSet.includes(id);
      return !!(Missions.state && Missions.state.completed && Missions.state.completed[id]);
    };

    const chaptersMap = new Map();
    for (let i = 0; i < Missions.CAMPAIGN.length; i++) {
      const m = Missions.CAMPAIGN[i];
      if (!chaptersMap.has(m.chapter)) {
        chaptersMap.set(m.chapter, { title: m.chapterTitle, items: [] });
      }
      chaptersMap.get(m.chapter).items.push(m);
    }

    chaptersMap.forEach((group, chNum) => {
      const section = document.createElement('div');
      section.className = 'story-chapter-group';

      const heading = document.createElement('div');
      heading.className = 'story-chapter-heading';
      heading.textContent = group.title || `Chapter ${chNum}`;
      section.appendChild(heading);

      for (let i = 0; i < group.items.length; i++) {
        const m = group.items[i];
        const done = isDone(m.id);
        const isActive = Missions.state && Missions.state.active === m.id;
        const row = document.createElement('div');
        row.className = 'story-mission-row' + (done ? ' completed' : '') + (isActive ? ' active' : '');

        const protLabel = m.protagonist === 'both' ? 'JASON ↔ LUCIA' : (m.protagonist === 'lucia' ? 'LUCIA' : 'JASON');
        const check = done ? '✓ ' : '';
        const info = document.createElement('div');
        info.className = 'story-mission-info';
        info.innerHTML = `
          <div class="story-mission-title">${check}${String(m.num).padStart(2, '0')}. ${m.title}
            <span class="story-protagonist-badge badge-${m.protagonist}">${protLabel}</span>
          </div>
          <div class="story-mission-meta">${m.location} • $${(m.reward || 0).toLocaleString()}</div>
          <div class="story-mission-summary">${m.summary || ''}</div>
        `;

        const btn = document.createElement('button');
        btn.className = 'story-launch-btn';
        btn.textContent = isActive ? 'ACTIVE' : (done ? 'REPLAY' : 'LAUNCH');
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          handleAudioUnlock();
          if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
          if (typeof Missions.startMission === 'function') {
            Missions.startMission(m.id, game.npcs, game.vehicles, Combat, { teleport: true });
          } else if (typeof Missions.startChapter === 'function') {
            Missions.startChapter(m.id, game.npcs, game.vehicles, Combat, { teleport: true });
          }
          toggleStoryModal(false);
          syncProtagonistUI();
          syncHUD();
        });

        row.appendChild(info);
        row.appendChild(btn);
        section.appendChild(row);
      }

      listEl.appendChild(section);
    });
  }

  function toggleStoryModal(forceState) {
    const modal = dom('story-modal');
    if (!modal) return;
    const willOpen = typeof forceState === 'boolean' ? forceState : modal.classList.contains('hidden');
    game.storyOpen = willOpen;
    if (willOpen) {
      game.wheelOpen = false;
      const wheel = dom('weapon-wheel-overlay');
      if (wheel) wheel.classList.add('hidden');
      renderStoryModal();
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  }

  function syncChoiceModal() {
    const modal = dom('choice-modal');
    if (!modal) return;
    const pending = Missions && Missions.pendingChoice ? Missions.pendingChoice : null;
    if (!pending) {
      if (activeChoiceRendered !== null) {
        activeChoiceRendered = null;
        modal.classList.add('hidden');
      }
      return;
    }
    if (activeChoiceRendered !== pending) {
      activeChoiceRendered = pending;
      mouse.down = false;
      touchFireDown = false;
      const titleEl = dom('choice-title');
      const descEl = dom('choice-desc');
      const optAEl = dom('choice-opt-a');
      const optBEl = dom('choice-opt-b');
      if (titleEl) titleEl.textContent = pending.title || 'STORY CHOICE';
      if (descEl) descEl.textContent = pending.desc || '';
      if (optAEl) optAEl.textContent = pending.optA || 'Option A';
      if (optBEl) optBEl.textContent = pending.optB || 'Option B';
      modal.classList.remove('hidden');
    }
  }

  function getSafeLandSpawn(x, y) {
    const isDry = (tx, ty) => {
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
      const w = World.WIDTH || World.SIZE || 6400;
      const h = World.HEIGHT || World.SIZE || 8000;
      if (tx < 20 || ty < 20 || tx > w - 20 || ty > h - 20) return false;
      return !(World.isWater && World.isWater(tx, ty));
    };
    if (isDry(x, y)) return { x, y };
    if (isDry(DEFAULT_SPAWN_X, DEFAULT_SPAWN_Y)) return { x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y };
    return { x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y };
  }

  function spawnWorldEntities() {
    game.npcs = [];
    game.vehicles = [];

    // Player starts in Downtown Vice City (4460, 4220) right beside Leonida Galleria Mall & Ammu-Nation
    const safeStart = getSafeLandSpawn(DEFAULT_SPAWN_X, DEFAULT_SPAWN_Y);
    game.player = new Character(safeStart.x, safeStart.y, 'player');
    game.player.flashlightOn = true;
    game.player.z = typeof World.getElevation === 'function' ? World.getElevation(safeStart.x, safeStart.y, 0) : 0;
    game.camera.x = safeStart.x;
    game.camera.y = safeStart.y;
    game.camera.leadX = 0;
    game.camera.leadY = 0;

    // Starter pink Leonida GT coupe parked right beside the player in Downtown Vice City
    const viceStarterX = safeStart.x + 52;
    const viceStarterY = safeStart.y + 18;
    if ((!World.isWater || !World.isWater(viceStarterX, viceStarterY)) &&
        (!World.collidesBuilding || !World.collidesBuilding(viceStarterX, viceStarterY, 16))) {
      const viceStarterCar = new Vehicle(viceStarterX, viceStarterY, 'coupe', 0);
      viceStarterCar.color = '#ff4fa3';
      game.vehicles.push(viceStarterCar);
    }

    // Valid V16 parked vehicles across Downtown Vice City, Galleria Mall, Vice Beach, Key Lento & Port Gellhorn
    const parkedSpecs = [
      // Galleria Mall curb
      { x: 4360, y: 4000, type: 'supercar', angle: 0, color: '#2ee6d6' },
      // Vice Beach (Ocean Drive)
      { x: 5580, y: 4240, type: 'coupe', angle: Math.PI * 0.5, color: '#ff4fa3' },
      { x: 5580, y: 4340, type: 'supercar', angle: Math.PI * 0.5 },
      // Key Lento
      { x: 1926, y: 7060, type: 'pickup', angle: 0, color: '#9e3f35' },
      // Port Gellhorn
      { x: 1850, y: 2510, type: 'pickup', angle: Math.PI * 0.5 },
      { x: 1890, y: 2580, type: 'sedan', angle: 0, color: '#38bdf8' }
    ];
    for (let vi = 0; vi < parkedSpecs.length; vi++) {
      const sp = parkedSpecs[vi];
      if ((!World.isWater || !World.isWater(sp.x, sp.y)) &&
          (!World.collidesBuilding || !World.collidesBuilding(sp.x, sp.y, 16))) {
        const veh = new Vehicle(sp.x, sp.y, sp.type, sp.angle);
        if (sp.color) veh.color = sp.color;
        game.vehicles.push(veh);
      }
    }

    // Free-roam Skimmer Seaplane docked in Vice Harbor Pier water
    game.vehicles.push(new Vehicle(5110, 4660, 'seaplane', 0));

    // Free-roam abundant moored watercraft & ambient cruising AI fleet across Leonida
    const findWaterSpot = (wx, wy) => {
      if (!World.isWater || World.isWater(wx, wy)) return { x: wx, y: wy };
      const rings = [24, 48, 80, 120, 170, 230];
      for (let r = 0; r < rings.length; r++) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const tx = wx + Math.cos(ang) * rings[r];
          const ty = wy + Math.sin(ang) * rings[r];
          if (World.isWater(tx, ty)) return { x: tx, y: ty };
        }
      }
      return { x: wx, y: wy };
    };

    const marinaLm = World.storyLandmarks && World.storyLandmarks.brians_marina;
    const kentonLmEarly = World.storyLandmarks && World.storyLandmarks.kentons_dive_shop;
    const swampLm = World.storyLandmarks && World.storyLandmarks.grassrivers_swamp;

    const mooredWatercraftSpecs = [
      // Brian's Marina (Keys) — Speedboats & Seashark Jet Ski
      {
        x: (marinaLm && Number.isFinite(marinaLm.dockWaterX)) ? marinaLm.dockWaterX : 2225,
        y: (marinaLm && Number.isFinite(marinaLm.dockWaterY)) ? marinaLm.dockWaterY : 7270,
        type: 'boat', angle: 0.35, color: '#2ee6d6'
      },
      { x: 2190, y: 7255, type: 'boat', angle: 0.52, color: '#f8fafc' },
      { x: 2160, y: 7305, type: 'jetski', angle: 0.25, color: '#ff4fa3' },
      // Kenton's Dive Shop (Keys) — Speedboat & Seashark Jet Ski
      {
        x: (kentonLmEarly && Number.isFinite(kentonLmEarly.waterX)) ? kentonLmEarly.waterX : 2285,
        y: (kentonLmEarly && Number.isFinite(kentonLmEarly.waterY)) ? kentonLmEarly.waterY : 7175,
        type: 'jetski', angle: 0.2, color: '#2ee6d6'
      },
      { x: 2325, y: 7205, type: 'boat', angle: -0.25, color: '#38bdf8' },
      // Vice Harbor Pier — Speedboats & Seashark Jet Skis
      { x: 5065, y: 4645, type: 'boat', angle: 0.12, color: '#f8fafc' },
      { x: 5145, y: 4695, type: 'boat', angle: -0.35, color: '#ff4fa3' },
      { x: 5075, y: 4725, type: 'jetski', angle: 0.45, color: '#facc15' },
      { x: 5165, y: 4635, type: 'jetski', angle: -0.15, color: '#2ee6d6' },
      // Ocean Beach Shoreline — Speedboats & Seashark Jet Skis
      { x: 5955, y: 4120, type: 'boat', angle: 1.57, color: '#2ee6d6' },
      { x: 5945, y: 4270, type: 'jetski', angle: 1.48, color: '#ff4fa3' },
      { x: 5960, y: 4460, type: 'boat', angle: 1.62, color: '#f8fafc' },
      { x: 5950, y: 4640, type: 'jetski', angle: 1.55, color: '#facc15' },
      // Port Gellhorn Docks — Speedboats & Seashark Jet Ski
      { x: 1435, y: 2655, type: 'boat', angle: Math.PI, color: '#38bdf8' },
      { x: 1425, y: 2735, type: 'jetski', angle: Math.PI * 0.92, color: '#2ee6d6' },
      { x: 1390, y: 2810, type: 'boat', angle: Math.PI * 0.85, color: '#f8fafc' },
      // Grassrivers Wetlands — Airboats
      {
        x: (swampLm && Number.isFinite(swampLm.waterX)) ? swampLm.waterX : 3460,
        y: (swampLm && Number.isFinite(swampLm.waterY)) ? swampLm.waterY : 5720,
        type: 'airboat', angle: 0, color: '#4d7c0f'
      },
      { x: 3460, y: 6370, type: 'airboat', angle: 0.4, color: '#f59e0b' },
      { x: 3100, y: 6390, type: 'airboat', angle: -0.3, color: '#4d7c0f' },
      // Lake Leonida Shore — Airboats
      { x: 3850, y: 2480, type: 'airboat', angle: 0.15, color: '#4d7c0f' },
      { x: 4150, y: 2170, type: 'airboat', angle: 1.4, color: '#f59e0b' },
      { x: 4280, y: 2480, type: 'airboat', angle: Math.PI, color: '#e2e8f0' }
    ];

    for (let wi = 0; wi < mooredWatercraftSpecs.length; wi++) {
      const ws = mooredWatercraftSpecs[wi];
      const spot = findWaterSpot(ws.x, ws.y);
      if (!World.isWater || World.isWater(spot.x, spot.y)) {
        const wc = new Vehicle(spot.x, spot.y, ws.type, ws.angle || 0);
        if (ws.color) wc.color = ws.color;
        game.vehicles.push(wc);
      }
    }

    // 6 Ambient Cruising AI Boats & Jet Skis patrolling Vice Bay, Ocean Beach coast & Leonida Straits
    const ambientBoatSpecs = [
      {
        type: 'boat', color: '#2ee6d6', cruiseSpeed: 125,
        route: [[5120, 4560], [5230, 4580], [5230, 4820], [5120, 4820]]
      },
      {
        type: 'jetski', color: '#ff4fa3', cruiseSpeed: 145,
        route: [[5060, 3960], [5200, 3960], [5200, 4120], [5060, 4120]]
      },
      {
        type: 'boat', color: '#f8fafc', cruiseSpeed: 140,
        route: [[6020, 3820], [6160, 4250], [6140, 4850], [6010, 4600]]
      },
      {
        type: 'jetski', color: '#facc15', cruiseSpeed: 155,
        route: [[5990, 4050], [6090, 4350], [6080, 4720], [5990, 4420]]
      },
      {
        type: 'boat', color: '#38bdf8', cruiseSpeed: 145,
        route: [[1800, 7480], [2700, 7520], [3600, 7460], [2700, 7660]]
      },
      {
        type: 'jetski', color: '#fb7185', cruiseSpeed: 155,
        route: [[4250, 6980], [5020, 6820], [5200, 6220], [4860, 6460]]
      }
    ];
    for (let bi = 0; bi < ambientBoatSpecs.length; bi++) {
      const bs = ambientBoatSpecs[bi];
      const startPt = findWaterSpot(bs.route[0][0], bs.route[0][1]);
      if (World.isWater && !World.isWater(startPt.x, startPt.y)) continue;
      const nextPt = bs.route[1] || bs.route[0];
      const initAng = Math.atan2(nextPt[1] - startPt.y, nextPt[0] - startPt.x);
      const ab = new Vehicle(startPt.x, startPt.y, bs.type, initAng);
      ab.color = bs.color;
      ab.isAmbientBoat = true;
      ab.isTraffic = false;
      ab.boatRoute = bs.route;
      ab.boatWaypointIdx = 1 % bs.route.length;
      ab.boatCruiseSpeed = bs.cruiseSpeed;
      game.vehicles.push(ab);
    }

    // Spawn autonomous traffic cars
    Traffic.spawnInitialTraffic(game.vehicles);

    // Scatter civilian NPCs across V16 Downtown Vice City, Galleria Mall, Vice Beach, Key Lento & Port Gellhorn
    const pedSpots = [
      // Downtown Vice City (4460, 4220)
      [4435, 4215], [4485, 4215], [4445, 4245], [4500, 4235],
      // Galleria Mall curb
      [4290, 3995], [4350, 3995], [4410, 3995], [4460, 3995],
      // Vice Beach (Ocean Drive)
      [5550, 4220], [5610, 4260], [5550, 4320], [5610, 4380],
      // Key Lento
      [1890, 7080], [1950, 7095], [1915, 7120], [1965, 7065],
      // Port Gellhorn
      [1820, 2530], [1875, 2540], [1840, 2580], [1895, 2565]
    ];
    pedSpots.forEach(([x, y]) => {
      if (!World.collidesBuilding(x, y, 10) && !World.isWater(x, y)) {
        game.npcs.push(new Character(x, y, 'civilian'));
      }
    });

    // =========================================================================
    // PHASE 2 AMBIENT VEHICLES & NAMED STORY CAST HUBS ACROSS LEONIDA
    // =========================================================================
    const lmMap = (World && World.storyLandmarks) || {};
    const phase2FallbackLandmarks = {
      brians_marina: { x: 2070, y: 7214, dockWaterX: 2225, dockWaterY: 7270 },
      kentons_dive_shop: { x: 1840, y: 7260, waterX: 1840, waterY: 7340 },
      shirleys_house: { x: 1960, y: 7020 },
      jasons_house: { x: 1910, y: 7020 },
      thrillbilly_mud_club: { x: 2380, y: 1960 },
      mckittrick_farm: { x: 2680, y: 1740 },
      vcia_hangar: { x: 3938, y: 5208 },
      vice_harbor: { x: 4990, y: 4663 },
      watkins_auto: { x: 2270, y: 2678 },
      randys_garage: { x: 4040, y: 4180 },
      freddies_bunker: { x: 2880, y: 2480 },
      jack_of_hearts: { x: 4738, y: 4278 },
      brets_hunting_hq: { x: 3820, y: 1280 },
      grassrivers_swamp: { x: 3750, y: 5750 },
      andys_house: { x: 3240, y: 3320 },
      ocean_beach: { x: 5580, y: 4280 }
    };
    const getPhase2Lm = (key) => {
      const live = lmMap[key];
      const fb = phase2FallbackLandmarks[key];
      if (live && Number.isFinite(live.x) && Number.isFinite(live.y)) return Object.assign({}, fb || {}, live);
      return fb || null;
    };
    const findDrySpotNear = (bx, by, rad) => {
      const r = rad || 16;
      const isOk = (tx, ty) =>
        (!World.isWater || !World.isWater(tx, ty)) &&
        (!World.collidesBuilding || !World.collidesBuilding(tx, ty, r));
      if (isOk(bx, by)) return { x: bx, y: by };
      const rings = [24, 48, 76, 110, 150];
      for (let i = 0; i < rings.length; i++) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const tx = bx + Math.cos(ang) * rings[i];
          const ty = by + Math.sin(ang) * rings[i];
          if (isOk(tx, ty)) return { x: tx, y: ty };
        }
      }
      return { x: bx, y: by };
    };

    // Phase 2 Ambient Land & Air Vehicles (Kenton's Dive Shop watercraft are spawned in the moored fleet above)

    const phase2DryVehicles = [
      { key: 'thrillbilly_mud_club', type: 'dirtbike', dx: 26, dy: 16, angle: 0, color: '#f97316' },
      { key: 'mckittrick_farm', type: 'cropduster', dx: 48, dy: 0, angle: 0, color: '#facc15' },
      { key: 'vcia_hangar', type: 'heli', dx: 74, dy: -36, angle: 0, color: '#0284c7' },
      { key: 'vice_harbor', type: 'heli', dx: -44, dy: -36, angle: 0, color: '#1e293b' },
      { key: 'watkins_auto', type: 'crawler', dx: 36, dy: 24, angle: Math.PI * 0.5, color: '#9e3f35' },
      { key: 'randys_garage', type: 'zorruso', dx: 34, dy: 22, angle: 0, color: '#ff4fa3' },
      { key: 'freddies_bunker', type: 'dubsta', dx: 38, dy: 24, angle: 0, color: '#1f2937' },
      { key: 'vcia_hangar', type: 'catering', dx: -48, dy: 28, angle: 0, color: '#f8fafc' }
    ];
    for (let i = 0; i < phase2DryVehicles.length; i++) {
      const spec = phase2DryVehicles[i];
      const lm = getPhase2Lm(spec.key);
      if (!lm) continue;
      const spot = findDrySpotNear(lm.x + spec.dx, lm.y + spec.dy, 18);
      const veh = new Vehicle(spot.x, spot.y, spec.type, spec.angle || 0);
      if (spec.color) veh.color = spec.color;
      game.vehicles.push(veh);
    }

    // Phase 2 Ambient Named Story Cast NPCs at Canonical Hubs
    if (Entities && typeof Entities.createStoryNPC === 'function') {
      const storyHubs = [
        { role: 'brian', key: 'brians_marina', dx: 14, dy: -10 },
        { role: 'moses', key: 'watkins_auto', dx: -16, dy: 12 },
        { role: 'boobie', key: 'jack_of_hearts', dx: -18, dy: 14 },
        { role: 'drequan', key: 'jack_of_hearts', dx: 18, dy: 14 },
        { role: 'kenton', key: 'kentons_dive_shop', dx: 12, dy: 10 },
        { role: 'shirley', key: 'shirleys_house', dx: 12, dy: 14 },
        { role: 'kyle', key: 'mckittrick_farm', dx: -18, dy: 16 },
        { role: 'billy', key: 'thrillbilly_mud_club', dx: -16, dy: 12 },
        { role: 'bret', key: 'brets_hunting_hq', dx: 12, dy: 14 },
        { role: 'kirk', key: 'grassrivers_swamp', dx: -24, dy: -16 },
        { role: 'randy', key: 'randys_garage', dx: -14, dy: 14 },
        { role: 'andy', key: 'andys_house', dx: 12, dy: 12 },
        { role: 'audacity', key: 'ocean_beach', dx: -22, dy: 16 }
      ];
      for (let i = 0; i < storyHubs.length; i++) {
        const hub = storyHubs[i];
        const lm = getPhase2Lm(hub.key);
        if (!lm) continue;
        const pos = findDrySpotNear(lm.x + hub.dx, lm.y + hub.dy, 11);
        const npc = Entities.createStoryNPC(hub.role, pos.x, pos.y);
        if (npc) game.npcs.push(npc);
      }
    }

    // Ensure Jason's House repair spots exist (prefer World.repairSpots if defined by world.js)
    if (World && !Array.isArray(World.repairSpots) && !Array.isArray(World.houseRepairs)) {
      const jh = getPhase2Lm('jasons_house');
      if (jh) {
        World.repairSpots = [
          { id: 'steps', label: 'Fix Front Steps', x: jh.x - 16, y: jh.y + 18, repaired: false },
          { id: 'roof', label: 'Fix Leaky Roof', x: jh.x, y: jh.y - 16, repaired: false },
          { id: 'railing', label: 'Fix Porch Railing', x: jh.x + 18, y: jh.y + 14, repaired: false },
          { id: 'wall', label: 'Fix Side Wall', x: jh.x - 22, y: jh.y - 4, repaired: false },
          { id: 'paint', label: 'Paint Exterior Wall', x: jh.x + 20, y: jh.y - 6, repaired: false }
        ];
      }
    }
  }

  // Crisp, high-contrast tactical cel-shaded SVG silhouettes for HUD, Weapon Wheel & Ammu-Nation
  const WEAPON_SVG_ICONS = {
    fists: '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="24" viewBox="0 0 44 24"><rect x="10" y="9" width="22" height="10.5" rx="4.2" fill="#f1f5f9" stroke="#141820" stroke-width="1.6" stroke-linejoin="round"/><path d="M12.5 9V6.2a2.1 2.1 0 0 1 4.2 0V9M16.7 9V5.2a2.1 2.1 0 0 1 4.2 0V9M20.9 9V5.6a2.1 2.1 0 0 1 4.2 0V9M25.1 9V6.6a2.1 2.1 0 0 1 4.2 0V9" fill="#cbd5e1" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><rect x="12" y="14.2" width="18" height="4.8" rx="2" fill="#f59e0b" stroke="#141820" stroke-width="1.35"/><path d="M8 12.2h5.2a2.1 2.1 0 0 1 0 4.2H8z" fill="#f1f5f9" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><line x1="14" y1="11.4" x2="28" y2="11.4" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity="0.85"/></svg>',
    pistol: '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="24" viewBox="0 0 52 24"><path d="M12 5.5h28.5l1 2.2v3.3H12z" fill="#e2e8f0" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><path d="M13.5 6.8h25.5" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round"/><rect x="24.5" y="6.2" width="5.2" height="2.4" rx="0.5" fill="#1e293b"/><line x1="15" y1="6.8" x2="15" y2="9.8" stroke="#475569" stroke-width="1.1"/><line x1="17.2" y1="6.8" x2="17.2" y2="9.8" stroke="#475569" stroke-width="1.1"/><rect x="37.8" y="3.8" width="2.4" height="1.8" rx="0.4" fill="#f8fafc" stroke="#141820" stroke-width="1"/><path d="M11 11h27.5l-1.5 2.8H21l-2.6 7.4h-6.6l2.5-7.4H11z" fill="#475569" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 14h4.4l-2 6.2h-4.4z" fill="#1e293b" stroke="#141820" stroke-width="1.25" stroke-linejoin="round"/><path d="M21 11.2v3.8h5.2v-3.8" fill="none" stroke="#141820" stroke-width="1.35" stroke-linejoin="round"/><path d="M23.6 11.6l-0.8 2.1" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round"/></svg>',
    silenced: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24"><path d="M6 6h22l1 2v3H6z" fill="#cbd5e1" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><rect x="29" y="6.5" width="23.5" height="4.4" rx="1.6" fill="#1e293b" stroke="#141820" stroke-width="1.4"/><line x1="31" y1="7.8" x2="50.5" y2="7.8" stroke="#38bdf8" stroke-width="1" opacity="0.8"/><path d="M5.5 11h22l-1.2 2.5H14.5l-2.4 7.5H6.2l2.3-7.5h-3z" fill="#334155" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><path d="M8.5 14h4l-1.8 6H6.7z" fill="#0f172a" stroke="#141820" stroke-width="1.2"/><path d="M14.5 11.2v3.6h4.5v-3.6" fill="none" stroke="#141820" stroke-width="1.25"/></svg>',
    revolver: '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="24" viewBox="0 0 52 24"><rect x="27" y="5.8" width="21" height="4.4" rx="0.8" fill="#e2e8f0" stroke="#141820" stroke-width="1.5"/><line x1="28.5" y1="7.2" x2="46.5" y2="7.2" stroke="#ffffff" stroke-width="1"/><rect x="44.5" y="4" width="2.4" height="1.8" fill="#f8fafc" stroke="#141820" stroke-width="1"/><rect x="17" y="6.2" width="10.2" height="6.8" rx="1.8" fill="#94a3b8" stroke="#141820" stroke-width="1.5"/><line x1="19" y1="8.2" x2="25.2" y2="8.2" stroke="#1e293b" stroke-width="1.2"/><line x1="19" y1="10.6" x2="25.2" y2="10.6" stroke="#1e293b" stroke-width="1.2"/><path d="M13 7l4-0.8v7.2H26l-1.2 2.5H16.5l-3.4 5.6H6.8l4.4-7.8L10 9.2z" fill="#64748b" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><path d="M12.2 13.8l4.4 0.6-3.2 6.8H7.8z" fill="#9a5b2c" stroke="#141820" stroke-width="1.35" stroke-linejoin="round"/><path d="M17.5 13.4v3.4h4.8v-3.4" fill="none" stroke="#141820" stroke-width="1.25"/></svg>',
    smg: '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="24" viewBox="0 0 52 24"><path d="M4.5 7.5h5.5v4.5H4.5z" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"/><rect x="10" y="5.5" width="24" height="6.8" rx="1.2" fill="#475569" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><rect x="11.5" y="6.7" width="21" height="1.8" rx="0.5" fill="#e2e8f0"/><rect x="21" y="7" width="4.8" height="2.4" rx="0.5" fill="#141820"/><rect x="34" y="7" width="9.5" height="3.6" rx="0.8" fill="#94a3b8" stroke="#141820" stroke-width="1.4"/><rect x="43.5" y="7.8" width="3" height="2" fill="#cbd5e1" stroke="#141820" stroke-width="1.2"/><path d="M14.2 12.3h4.6l-1.7 8.4h-4.6z" fill="#1e293b" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><path d="M22.2 12.3h3.8l1.2 10.2h-3.8z" fill="#334155" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><line x1="24.2" y1="13.5" x2="25" y2="21" stroke="#94a3b8" stroke-width="0.9"/><path d="M29.2 12.3h3.2l-0.4 5.2h-2.8z" fill="#1e293b" stroke="#141820" stroke-width="1.3" stroke-linejoin="round"/></svg>',
    tommy: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24"><path d="M2.5 11.5l11-3.2v5.4l-11 3.8z" fill="#9a5b2c" stroke="#141820" stroke-width="1.45" stroke-linejoin="round"/><rect x="13.5" y="7.2" width="18" height="5.2" rx="0.8" fill="#475569" stroke="#141820" stroke-width="1.45"/><rect x="15" y="8.2" width="14.5" height="1.3" fill="#e2e8f0"/><rect x="31.5" y="8.2" width="19.5" height="3.1" rx="0.6" fill="#64748b" stroke="#141820" stroke-width="1.35"/><line x1="34" y1="8.2" x2="34" y2="11.3" stroke="#141820" stroke-width="1"/><line x1="36.5" y1="8.2" x2="36.5" y2="11.3" stroke="#141820" stroke-width="1"/><line x1="39" y1="8.2" x2="39" y2="11.3" stroke="#141820" stroke-width="1"/><circle cx="27.5" cy="16.4" r="5.4" fill="#334155" stroke="#141820" stroke-width="1.5"/><circle cx="27.5" cy="16.4" r="2.2" fill="#94a3b8" stroke="#141820" stroke-width="1.1"/><path d="M15.2 12.4h3.8l-1.8 6.4h-3.6z" fill="#9a5b2c" stroke="#141820" stroke-width="1.35" stroke-linejoin="round"/><path d="M35.5 11.4h3.6l1 6.2h-3.6z" fill="#9a5b2c" stroke="#141820" stroke-width="1.3" stroke-linejoin="round"/></svg>',
    shotgun: '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="24" viewBox="0 0 52 24"><path d="M3 13.5l11.2-3.8h3.8v4.6L5.2 18.6 3 17.5z" fill="#9a5b2c" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.2 14.3l8.6-2.8" stroke="#d6955a" stroke-width="1.1" stroke-linecap="round"/><rect x="17" y="8" width="12.5" height="5.4" rx="0.8" fill="#475569" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><rect x="18.2" y="9" width="10" height="1.3" fill="#e2e8f0"/><rect x="21.5" y="9.4" width="4.4" height="2" rx="0.4" fill="#141820"/><rect x="29.5" y="7.5" width="19" height="2.6" rx="0.5" fill="#94a3b8" stroke="#141820" stroke-width="1.4"/><line x1="30.5" y1="8.3" x2="47.5" y2="8.3" stroke="#f8fafc" stroke-width="0.9"/><rect x="46.6" y="6.1" width="1.6" height="1.4" fill="#f8fafc" stroke="#141820" stroke-width="0.8"/><rect x="29.5" y="10.2" width="15.5" height="2.3" rx="0.5" fill="#64748b" stroke="#141820" stroke-width="1.3"/><rect x="30.8" y="10.4" width="9.5" height="3.9" rx="1" fill="#b46b32" stroke="#141820" stroke-width="1.4"/><line x1="33.2" y1="10.8" x2="33.2" y2="13.9" stroke="#141820" stroke-width="1.1"/><line x1="35.6" y1="10.8" x2="35.6" y2="13.9" stroke="#141820" stroke-width="1.1"/><line x1="38.0" y1="10.8" x2="38.0" y2="13.9" stroke="#141820" stroke-width="1.1"/></svg>',
    rifle: '<svg xmlns="http://www.w3.org/2000/svg" width="52" height="24" viewBox="0 0 52 24"><path d="M2.5 9.5l9.5-1.2v5.8L2.5 16.4z" fill="#1e293b" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><path d="M4.2 10.6h6.2" stroke="#64748b" stroke-width="1.1" stroke-linecap="round"/><rect x="12" y="7.8" width="16.5" height="5.4" rx="0.8" fill="#475569" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><rect x="13.2" y="8.8" width="14" height="1.3" fill="#e2e8f0"/><rect x="16.2" y="4.5" width="7.8" height="3.2" rx="0.7" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><rect x="21.4" y="5.3" width="1.6" height="1.6" rx="0.4" fill="#38bdf8"/><rect x="28.5" y="8.2" width="11.2" height="4.2" rx="0.7" fill="#334155" stroke="#141820" stroke-width="1.4"/><line x1="30.8" y1="10.3" x2="32.4" y2="10.3" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round"/><line x1="34.2" y1="10.3" x2="35.8" y2="10.3" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round"/><rect x="39.7" y="9.1" width="6.5" height="2.3" fill="#94a3b8" stroke="#141820" stroke-width="1.3"/><rect x="46.2" y="8.6" width="3.8" height="3.3" rx="0.5" fill="#334155" stroke="#141820" stroke-width="1.3"/><path d="M13.6 13.2h3.8l-1.8 6.4h-3.6z" fill="#1e293b" stroke="#141820" stroke-width="1.35" stroke-linejoin="round"/><path d="M21.8 13.2h4.2l2.4 7.8-3.8 0.8-2.8-8.6z" fill="#334155" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><path d="M23.8 14.3l1.6 5.6" stroke="#94a3b8" stroke-width="1" stroke-linecap="round"/></svg>',
    ak: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24"><path d="M2 11.2l11.5-2.6v5.4L2 17.5z" fill="#a16207" stroke="#141820" stroke-width="1.45" stroke-linejoin="round"/><rect x="13.5" y="8" width="16.5" height="5.2" rx="0.7" fill="#334155" stroke="#141820" stroke-width="1.45"/><rect x="14.8" y="9" width="13.8" height="1.3" fill="#cbd5e1"/><rect x="30" y="8.4" width="10.5" height="4.2" rx="0.8" fill="#b45309" stroke="#141820" stroke-width="1.4"/><path d="M31.5 8.4L34 6.5h6.5v1.9" fill="#64748b" stroke="#141820" stroke-width="1.2" stroke-linejoin="round"/><rect x="40.5" y="9.2" width="12" height="2.4" fill="#94a3b8" stroke="#141820" stroke-width="1.3"/><path d="M49.5 6.4l1.8 2.8h-2.4z" fill="#cbd5e1" stroke="#141820" stroke-width="1"/><path d="M15 13.2h3.6l-2 6.4h-3.4z" fill="#a16207" stroke="#141820" stroke-width="1.3" stroke-linejoin="round"/><path d="M23.5 13.2h4.2c0.6 3.2 2.4 6.4 4.8 8.4l-3.8 1.2c-2.6-2.4-4.5-5.6-5.2-9.6z" fill="#475569" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/></svg>',
    lmg: '<svg xmlns="http://www.w3.org/2000/svg" width="58" height="24" viewBox="0 0 58 24"><path d="M2 9.5l9-1.2v6.6L2 16.5z" fill="#1e293b" stroke="#141820" stroke-width="1.45" stroke-linejoin="round"/><rect x="11" y="7" width="21" height="6.6" rx="1" fill="#475569" stroke="#141820" stroke-width="1.5"/><path d="M15 7V4.4h11V7" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"/><rect x="32" y="7.8" width="16.5" height="4.4" rx="0.8" fill="#334155" stroke="#141820" stroke-width="1.4"/><line x1="35" y1="10" x2="46" y2="10" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="2.2 1.8"/><rect x="48.5" y="8.8" width="7" height="2.6" fill="#94a3b8" stroke="#141820" stroke-width="1.3"/><rect x="20" y="13.6" width="9.5" height="7.6" rx="1.2" fill="#3f6212" stroke="#141820" stroke-width="1.45"/><line x1="22" y1="15.4" x2="27.5" y2="15.4" stroke="#facc15" stroke-width="1.3"/><path d="M12.5 13.6h3.8l-1.6 6.2h-3.6z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><path d="M42 12.2l4.5 9.2M42 12.2l-1.5 9.2" stroke="#94a3b8" stroke-width="1.4" stroke-linecap="round"/></svg>',
    sniper: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="24" viewBox="0 0 60 24"><path d="M2 11l11-2v5.4L2 17z" fill="#1e293b" stroke="#141820" stroke-width="1.45" stroke-linejoin="round"/><rect x="4.5" y="11.2" width="5.5" height="2.2" rx="0.6" fill="#475569"/><rect x="13" y="8.6" width="18" height="4.6" rx="0.8" fill="#475569" stroke="#141820" stroke-width="1.45"/><rect x="15.5" y="3.4" width="15" height="3.2" rx="1.2" fill="#0f172a" stroke="#141820" stroke-width="1.35"/><rect x="28.5" y="2.8" width="3.5" height="4.4" rx="0.8" fill="#1e293b" stroke="#141820" stroke-width="1.2"/><line x1="18.5" y1="6.6" x2="18.5" y2="8.6" stroke="#94a3b8" stroke-width="1.5"/><line x1="25.5" y1="6.6" x2="25.5" y2="8.6" stroke="#94a3b8" stroke-width="1.5"/><rect x="31" y="9.4" width="23.5" height="2.4" fill="#94a3b8" stroke="#141820" stroke-width="1.3"/><rect x="54" y="8.4" width="4.4" height="4.4" rx="0.7" fill="#334155" stroke="#141820" stroke-width="1.25"/><path d="M14.8 13.2h3.4l-1.5 5.8h-3.2z" fill="#1e293b" stroke="#141820" stroke-width="1.25"/><rect x="21.5" y="13.2" width="5.2" height="5.4" rx="0.7" fill="#334155" stroke="#141820" stroke-width="1.3"/><path d="M39 11.8l4.5 9.4M39 11.8l-1.2 9.4" stroke="#cbd5e1" stroke-width="1.35" stroke-linecap="round"/></svg>',
    rpg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="24" viewBox="0 0 60 24"><path d="M2 8.2l5 2v3.6l-5 2z" fill="#475569" stroke="#141820" stroke-width="1.4" stroke-linejoin="round"/><rect x="7" y="9.4" width="34.5" height="5.2" rx="1" fill="#64748b" stroke="#141820" stroke-width="1.5"/><rect x="16" y="8.8" width="12.5" height="6.4" rx="1" fill="#9a5b2c" stroke="#141820" stroke-width="1.4"/><path d="M41.5 9.2l7-3.4c3.6 0.6 7.5 3 9.5 6.2-2 3.2-5.9 5.6-9.5 6.2l-7-3.4z" fill="#4d7c0f" stroke="#141820" stroke-width="1.5" stroke-linejoin="round"/><line x1="48.5" y1="6.4" x2="48.5" y2="17.6" stroke="#facc15" stroke-width="1.3"/><path d="M21 15.2h3.6l-1.2 5.6h-3.4z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><path d="M31.5 14.6h3.2l0.8 5.8h-3.2z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><rect x="33.5" y="6.2" width="2.4" height="3.2" fill="#e2e8f0" stroke="#141820" stroke-width="1.1"/></svg>',
    quad_rpg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="24" viewBox="0 0 60 24"><rect x="6" y="5.5" width="44" height="11.5" rx="1.6" fill="#3f6212" stroke="#141820" stroke-width="1.6"/><line x1="7" y1="11.2" x2="49" y2="11.2" stroke="#141820" stroke-width="1.3"/><rect x="4" y="4.8" width="4.5" height="12.9" rx="1" fill="#334155" stroke="#141820" stroke-width="1.3"/><rect x="48.5" y="4.8" width="6.5" height="12.9" rx="1" fill="#1e293b" stroke="#141820" stroke-width="1.4"/><circle cx="51.8" cy="8.4" r="1.6" fill="#ef4444"/><circle cx="51.8" cy="14.1" r="1.6" fill="#ef4444"/><rect x="20" y="2.8" width="12" height="2.7" rx="0.8" fill="#facc15" stroke="#141820" stroke-width="1.2"/><path d="M22 17h4l-1.4 5h-3.6z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><path d="M34 17h3.6l1 5h-3.6z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/></svg>',
    grenade_launcher: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="24" viewBox="0 0 56 24"><path d="M3 10.5l9.5-1.5v5.5L3 16.8z" fill="#1e293b" stroke="#141820" stroke-width="1.45" stroke-linejoin="round"/><rect x="12.5" y="7.8" width="8" height="5.5" rx="0.8" fill="#475569" stroke="#141820" stroke-width="1.4"/><rect x="20.5" y="6.8" width="12.5" height="9.2" rx="2.6" fill="#334155" stroke="#141820" stroke-width="1.55"/><line x1="21.5" y1="9.8" x2="32" y2="9.8" stroke="#94a3b8" stroke-width="1.1"/><line x1="21.5" y1="13" x2="32" y2="13" stroke="#94a3b8" stroke-width="1.1"/><rect x="33" y="7.5" width="18" height="5.4" rx="1" fill="#64748b" stroke="#141820" stroke-width="1.5"/><rect x="48.5" y="6.8" width="3.5" height="6.8" rx="0.6" fill="#1e293b" stroke="#141820" stroke-width="1.2"/><path d="M14.2 13.3h3.8l-1.8 6.4h-3.6z" fill="#1e293b" stroke="#141820" stroke-width="1.35"/><path d="M37 12.9h3.4l0.8 6.2h-3.4z" fill="#1e293b" stroke="#141820" stroke-width="1.3"/><rect x="23" y="4.2" width="7" height="2.6" rx="0.6" fill="#f97316" stroke="#141820" stroke-width="1.1"/></svg>',
    minigun: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="24" viewBox="0 0 60 24"><path d="M9 8.5V4.5h13v4" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linejoin="round"/><rect x="6" y="8" width="21" height="9.5" rx="2" fill="#334155" stroke="#141820" stroke-width="1.6"/><rect x="8.5" y="10" width="16" height="2.2" rx="0.6" fill="#facc15"/><rect x="27" y="8.8" width="29" height="2.1" fill="#cbd5e1" stroke="#141820" stroke-width="1.1"/><rect x="27" y="11.6" width="29" height="2.1" fill="#94a3b8" stroke="#141820" stroke-width="1.1"/><rect x="27" y="14.4" width="29" height="2.1" fill="#cbd5e1" stroke="#141820" stroke-width="1.1"/><rect x="36" y="8" width="3.2" height="9.4" rx="0.6" fill="#475569" stroke="#141820" stroke-width="1.2"/><rect x="49" y="8" width="3.2" height="9.4" rx="0.6" fill="#475569" stroke="#141820" stroke-width="1.2"/><rect x="12" y="17.5" width="10" height="4.8" rx="1" fill="#ef4444" stroke="#141820" stroke-width="1.3"/></svg>'
  };

  function getAllWeapons() {
    return Array.isArray(Config.WEAPONS) ? Config.WEAPONS : [];
  }

  function ensureFallbackOwnedInit() {
    if (fallbackOwnedInitialized) return;
    fallbackOwnedInitialized = true;
    const all = getAllWeapons();
    all.forEach((w) => {
      if (w && w.ownedByDefault !== false) {
        fallbackOwnedIds.add(w.id);
      }
    });
    if (fallbackOwnedIds.size === 0 && all.length > 0) {
      fallbackOwnedIds.add(all[0].id);
    }
  }

  function getWeaponDesc(w) {
    if (!w) return '';
    return w.description || w.desc || '';
  }

  function getWeaponShort(w) {
    if (!w) return '';
    return w.short || w.name || w.id || '';
  }

  function getWeaponCategory(w) {
    if (!w) return 'pistols';
    if (w.category) return String(w.category).toLowerCase();
    if (w.melee || w.id === 'fists') return 'melee';
    const id = String(w.id || '').toLowerCase();
    if (id.includes('smg') || id.includes('uzi') || id.includes('tommy') || id.includes('mp5') || id.includes('p90')) return 'smgs';
    if (id.includes('shotgun') || id.includes('spas') || id.includes('sawed') || id.includes('db')) return 'shotguns';
    if (id.includes('sniper') || id.includes('awp') || id.includes('barrett') || id.includes('svd') || id.includes('marksman')) return 'snipers';
    if (id.includes('rpg') || id.includes('minigun') || id.includes('grenade') || id.includes('launcher') || id.includes('flame') || id.includes('rail') || id.includes('stinger')) return 'heavy';
    if (id.includes('rifle') || id.includes('ak') || id.includes('m4') || id.includes('lmg') || id.includes('carbine') || id.includes('scar')) return 'rifles';
    return 'pistols';
  }

  function isWeaponOwnedSafe(wOrId) {
    const id = typeof wOrId === 'string' ? wOrId : (wOrId && wOrId.id);
    if (!id) return false;
    if (Combat && typeof Combat.isWeaponOwned === 'function') {
      return !!Combat.isWeaponOwned(id);
    }
    ensureFallbackOwnedInit();
    return fallbackOwnedIds.has(id);
  }

  function getOwnedWeaponsSafe() {
    const all = getAllWeapons();
    if (Combat && typeof Combat.getOwnedWeapons === 'function') {
      const owned = Combat.getOwnedWeapons();
      if (Array.isArray(owned) && owned.length > 0) return owned;
    }
    ensureFallbackOwnedInit();
    const filtered = all.filter((w) => w && isWeaponOwnedSafe(w));
    return filtered.length > 0 ? filtered : (all.length > 0 ? [all[0]] : []);
  }

  function equipWeaponByIdSafe(id) {
    if (!id) return false;
    const all = getAllWeapons();
    const idx = all.findIndex((w) => w && w.id === id);
    if (Combat && typeof Combat.equipWeaponById === 'function') {
      const res = Combat.equipWeaponById(id);
      if (game.player) game.player.equippedWeaponId = id;
      return res !== false;
    }
    if (idx >= 0) {
      Combat.selectWeapon(idx);
      if (game.player) game.player.equippedWeaponId = id;
      return true;
    }
    return false;
  }

  function cycleOwnedWeapon(dir) {
    const owned = getOwnedWeaponsSafe();
    if (owned.length <= 1) return;
    const cur = Combat.getWeapon();
    let curIdx = cur ? owned.findIndex((w) => w.id === cur.id) : 0;
    if (curIdx < 0) curIdx = 0;
    const nextIdx = (curIdx + (dir >= 0 ? 1 : -1) + owned.length) % owned.length;
    const nextW = owned[nextIdx];
    if (!nextW) return;
    equipWeaponByIdSafe(nextW.id);
    if (Audio.playClick) Audio.playClick();
    if (game.wheelOpen) {
      updateWheelPreview(nextW.id);
    }
    syncHUD();
  }

  function getWeaponSvg(w) {
    if (!w) return '';
    const style = String(w.visualStyle || '').toLowerCase();
    const id = String(w.id || '').toLowerCase();
    const name = String(w.name || '').toLowerCase();
    const cat = getWeaponCategory(w);

    if (style && WEAPON_SVG_ICONS[style]) return WEAPON_SVG_ICONS[style];
    if (style === 'snipers') return WEAPON_SVG_ICONS.sniper;
    if (id && WEAPON_SVG_ICONS[id]) return WEAPON_SVG_ICONS[id];

    const key = `${style} ${id} ${name}`;
    if (key.includes('quad')) return WEAPON_SVG_ICONS.quad_rpg;
    if (key.includes('grenade') || key.includes('mgl') || key.includes('thumper') || key.includes('m79')) return WEAPON_SVG_ICONS.grenade_launcher;
    if (key.includes('minigun') || key.includes('gatling') || key.includes('vulcan') || key.includes('chaingun')) return WEAPON_SVG_ICONS.minigun;
    if (key.includes('rpg') || key.includes('rocket') || key.includes('stinger') || key.includes('homing') || key.includes('javelin') || key.includes('bazooka') || key.includes('launcher')) return WEAPON_SVG_ICONS.rpg;
    if (key.includes('sniper') || key.includes('barrett') || key.includes('awp') || key.includes('svd') || key.includes('marksman') || key.includes('railgun') || key.includes('anti-materiel')) return WEAPON_SVG_ICONS.sniper;
    if (key.includes('ak') || key.includes('kalash')) return WEAPON_SVG_ICONS.ak;
    if (key.includes('lmg') || key.includes('m249') || key.includes('m60') || key.includes('saw') || key.includes('machine gun')) return WEAPON_SVG_ICONS.lmg;
    if (key.includes('tommy') || key.includes('thompson') || key.includes('gusenberg')) return WEAPON_SVG_ICONS.tommy;
    if (key.includes('revolver') || key.includes('magnum') || key.includes('python') || key.includes('.357') || key.includes('.44')) return WEAPON_SVG_ICONS.revolver;
    if (w.silenced || key.includes('silenc') || key.includes('suppress') || key.includes('stealth')) return WEAPON_SVG_ICONS.silenced;

    if (cat === 'melee') return WEAPON_SVG_ICONS.fists;
    if (cat === 'pistols') return WEAPON_SVG_ICONS.pistol;
    if (cat === 'smgs') return WEAPON_SVG_ICONS.smg;
    if (cat === 'shotguns') return WEAPON_SVG_ICONS.shotgun;
    if (cat === 'rifles') return WEAPON_SVG_ICONS.rifle;
    if (cat === 'snipers') return WEAPON_SVG_ICONS.sniper;
    if (cat === 'heavy') return WEAPON_SVG_ICONS.rpg;

    return w.svg || w.icon || WEAPON_SVG_ICONS.pistol;
  }

  function updateWheelPreview(weaponIdOrIdx) {
    const owned = getOwnedWeaponsSafe();
    const all = getAllWeapons();
    let w = null;
    if (typeof weaponIdOrIdx === 'string') {
      w = owned.find((item) => item.id === weaponIdOrIdx) || all.find((item) => item.id === weaponIdOrIdx);
    } else if (typeof weaponIdOrIdx === 'number') {
      w = all[weaponIdOrIdx] || owned[weaponIdOrIdx];
    }
    if (!w) w = Combat.getWeapon() || owned[0];
    if (!w) return;

    const spriteEl = dom('wheel-selected-sprite');
    if (spriteEl) spriteEl.innerHTML = getWeaponSvg(w);
    const nameEl = dom('wheel-selected-name');
    if (nameEl) nameEl.textContent = w.name;
    const descEl = dom('wheel-selected-desc');
    if (descEl) descEl.textContent = getWeaponDesc(w);
    const overlay = dom('weapon-wheel-overlay');
    if (overlay) {
      overlay.querySelectorAll('.wheel-slot').forEach((el) => {
        el.classList.toggle('selected', el.dataset.weaponId === w.id);
      });
    }
  }

  function selectWheelWeapon(weaponIdOrIdx) {
    const all = getAllWeapons();
    const owned = getOwnedWeaponsSafe();
    let w = null;
    if (typeof weaponIdOrIdx === 'string') {
      w = owned.find((item) => item.id === weaponIdOrIdx) || all.find((item) => item.id === weaponIdOrIdx);
    } else if (typeof weaponIdOrIdx === 'number') {
      w = owned[weaponIdOrIdx] || all[weaponIdOrIdx];
    }
    if (!w) return;
    equipWeaponByIdSafe(w.id);
    if (Audio.playClick) Audio.playClick();
    wheelJoystickIdx = null;
    toggleWeaponWheel(false);
    syncHUD();
  }

  function buildWeaponWheel() {
    const container = dom('wheel-slots');
    if (!container) return;
    container.innerHTML = '';
    const wheelBox = dom('wheel-container') || container.parentElement;
    const owned = getOwnedWeaponsSafe();
    const useGrid = owned.length > 6;
    if (wheelBox) {
      wheelBox.classList.toggle('grid-mode', useGrid);
    }
    const radius = 112;

    owned.forEach((w, oIdx) => {
      const btn = document.createElement('button');
      btn.className = 'wheel-slot';
      if (!useGrid) {
        const angle = (oIdx / Math.max(1, owned.length)) * Math.PI * 2 - Math.PI * 0.5;
        const cx = 155 + Math.cos(angle) * radius;
        const cy = 155 + Math.sin(angle) * radius;
        btn.style.left = cx + 'px';
        btn.style.top = cy + 'px';
      }
      btn.dataset.weaponId = w.id;
      btn.dataset.ownedIdx = String(oIdx);
      const keyBadge = oIdx < 9 ? `<span class="wheel-slot-key">${oIdx + 1}</span>` : '';
      btn.innerHTML = `${keyBadge}<span class="wheel-slot-sprite">${getWeaponSvg(w)}</span><span class="wheel-slot-label">${getWeaponShort(w)}</span>`;
      btn.addEventListener('mouseenter', () => {
        updateWheelPreview(w.id);
      });
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectWheelWeapon(w.id);
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (game.wheelOpen) {
          selectWheelWeapon(w.id);
        }
      });
      container.appendChild(btn);
    });
  }

  function toggleWeaponWheel(forceState) {
    if ((game.shopOpen || game.mapOpen) && forceState !== false) return;
    game.wheelOpen = typeof forceState === 'boolean' ? forceState : !game.wheelOpen;
    const overlay = dom('weapon-wheel-overlay');
    wheelJoystickIdx = null;
    if (game.wheelOpen) {
      buildWeaponWheel();
      overlay.classList.remove('hidden');
      const cur = Combat.getWeapon();
      updateWheelPreview(cur ? cur.id : 0);
    } else {
      overlay.classList.add('hidden');
    }
  }

  // =========================================================================
  // AMMU-NATION GUN SHOP UI & TRANSACTIONS
  // =========================================================================
  function setShopStatus(msg, isHighlight) {
    const el = dom('shop-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('highlight', !!isHighlight);
  }

  function getWeaponPersonalityBadge(w) {
    if (!w) return null;
    if (w.personality) {
      const label = String(w.personality).toUpperCase();
      let cls = 'trait-default';
      if (label.includes('HEAT') || label.includes('HOMING') || label.includes('LOCK')) cls = 'trait-heat';
      else if (label.includes('EXPLOS') || label.includes('ROCKET') || label.includes('BLAST') || label.includes('GRENADE')) cls = 'trait-explosive';
      else if (label.includes('SILENC') || label.includes('STEALTH') || label.includes('SUPPRESS')) cls = 'trait-silenced';
      else if (label.includes('INCEND') || label.includes('FIRE') || label.includes('FLAME') || label.includes('DRAGON')) cls = 'trait-incendiary';
      else if (label.includes('ANTI-VEH') || label.includes('ARMOR') || label.includes('PIERC') || label.includes('HEAVY')) cls = 'trait-anti-vehicle';
      return { label, cls };
    }
    if (w.silenced) return { label: 'SILENCED', cls: 'trait-silenced' };
    if (w.incendiary) return { label: 'INCENDIARY', cls: 'trait-incendiary' };
    const pt = String(w.projType || '').toLowerCase();
    if (pt.includes('homing') || pt.includes('heat')) return { label: 'HEAT-SEEKING', cls: 'trait-heat' };
    if ((w.splashRadius || 0) > 0 || pt.includes('rocket') || pt.includes('grenade')) return { label: 'EXPLOSIVE', cls: 'trait-explosive' };
    return null;
  }

  function computeWeaponStatPercents(w) {
    const pellets = Math.max(1, Number(w.pellets) || 1);
    const baseDmg = (Number(w.damage) || 0) * pellets;
    const splashBonus = (Number(w.splashRadius) || 0) > 0 ? 75 : 0;
    const dmg = Math.min(100, Math.max(6, Math.round(((baseDmg + splashBonus) / 185) * 100)));

    const fr = Number(w.fireRate) || 0.5;
    const rps = fr > 0 ? 1 / fr : 1;
    const rof = Math.min(100, Math.max(6, Math.round((Math.sqrt(rps) / Math.sqrt(18)) * 100)));

    const rng = Math.min(100, Math.max(5, Math.round(((Number(w.range) || 0) / 720) * 100)));
    return { dmg, rof, rng };
  }

  function buyWeaponSafe(w) {
    if (!w) return false;
    const price = Math.max(0, Number(w.price) || 0);
    if (isWeaponOwnedSafe(w)) {
      equipWeaponByIdSafe(w.id);
      return true;
    }
    if (game.cash < price) {
      setShopStatus(`Need $${price.toLocaleString()} for ${w.name} — tap "+ $25K TEST CASH" to test immediately!`, true);
      return false;
    }

    const prevCash = game.cash;
    const cashHost = game.player || { cash: game.cash };
    cashHost.cash = game.cash;

    let bought = false;
    if (Combat && typeof Combat.buyWeapon === 'function') {
      const res = Combat.buyWeapon(w.id, cashHost);
      const ok = res === true || (res && typeof res === 'object' && (res.ok || res.success));
      if (ok || isWeaponOwnedSafe(w)) {
        bought = true;
        if (typeof cashHost.cash === 'number' && cashHost.cash !== prevCash) {
          game.cash = Math.max(0, Math.floor(cashHost.cash));
        } else {
          game.cash = Math.max(0, prevCash - price);
        }
      }
    } else {
      ensureFallbackOwnedInit();
      fallbackOwnedIds.add(w.id);
      if (Combat && Combat.state && Combat.state.ammo && w.magSize > 0) {
        Combat.state.ammo[w.id] = w.magSize;
      }
      game.cash = Math.max(0, prevCash - price);
      bought = true;
    }

    if (bought) {
      equipWeaponByIdSafe(w.id);
      if (Audio.playCash) Audio.playCash();
      saveCash(game.cash);
      buildWeaponWheel();
      setShopStatus(`Purchased & equipped ${w.name}! (-$${price.toLocaleString()})`, true);
      syncHUD();
      renderGunShop();
      return true;
    }

    setShopStatus(`Could not purchase ${w.name}.`, true);
    return false;
  }

  function buyAmmoSafe(w) {
    if (!w) return false;
    const ammoPrice = Math.max(0, Number(w.ammoPrice) || 100);
    if (game.cash < ammoPrice) {
      setShopStatus(`Need $${ammoPrice.toLocaleString()} for ${w.name} ammo.`, true);
      return false;
    }

    const prevCash = game.cash;
    const cashHost = game.player || { cash: game.cash };
    cashHost.cash = game.cash;

    let bought = false;
    if (Combat && typeof Combat.buyAmmo === 'function') {
      const res = Combat.buyAmmo(w.id, cashHost);
      const ok = res === true || (res && typeof res === 'object' && (res.ok || res.success));
      if (ok) {
        bought = true;
        if (typeof cashHost.cash === 'number' && cashHost.cash !== prevCash) {
          game.cash = Math.max(0, Math.floor(cashHost.cash));
        } else {
          game.cash = Math.max(0, prevCash - ammoPrice);
        }
      }
    } else {
      if (Combat && Combat.state && Combat.state.ammo && w.magSize > 0) {
        Combat.state.ammo[w.id] = w.magSize;
        if (Combat.state.reserveAmmo) {
          Combat.state.reserveAmmo[w.id] = (Combat.state.reserveAmmo[w.id] || 0) + (w.reserveAmmo || w.magSize * 3);
        }
      }
      game.cash = Math.max(0, prevCash - ammoPrice);
      bought = true;
    }

    if (bought) {
      if (Audio.playReload) Audio.playReload();
      if (Audio.playCash) Audio.playCash();
      saveCash(game.cash);
      setShopStatus(`Restocked ${w.name} ammo! (-$${ammoPrice.toLocaleString()})`, true);
      syncHUD();
      renderGunShop();
      return true;
    }

    setShopStatus(`${w.name} ammo is already full.`, false);
    return false;
  }

  function renderGunShop() {
    const grid = dom('gun-shop-grid');
    if (!grid) return;

    const cashEl = dom('shop-cash-display');
    if (cashEl) cashEl.textContent = '$' + game.cash.toLocaleString();

    const all = getAllWeapons();
    const ownedCount = all.filter((w) => isWeaponOwnedSafe(w)).length;
    const countEl = dom('shop-owned-count');
    if (countEl) countEl.textContent = `${ownedCount} / ${all.length} OWNED`;

    const tabsWrap = dom('gun-shop-tabs');
    if (tabsWrap) {
      tabsWrap.querySelectorAll('.shop-tab').forEach((btn) => {
        const isAct = btn.dataset.category === activeShopCategory;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
    }

    const equipped = Combat.getWeapon();
    const equippedId = equipped ? equipped.id : '';

    const filtered = all.filter((w) => {
      if (!w) return false;
      if (activeShopCategory === 'all') return true;
      return getWeaponCategory(w) === activeShopCategory;
    });

    const frag = document.createDocumentFragment();
    filtered.forEach((w) => {
      const owned = isWeaponOwnedSafe(w);
      const isEquipped = owned && w.id === equippedId;
      const price = Math.max(0, Number(w.price) || 0);
      const ammoPrice = Math.max(0, Number(w.ammoPrice) || (w.magSize > 0 ? 100 : 0));
      const cat = getWeaponCategory(w);
      const trait = getWeaponPersonalityBadge(w);
      const stats = computeWeaponStatPercents(w);
      const canAfford = game.cash >= price;
      const usesAmmo = !w.melee && (Number(w.magSize) || 0) > 0;

      const card = document.createElement('div');
      card.className = 'shop-card' + (isEquipped ? ' equipped' : (owned ? ' owned' : ''));
      card.dataset.weaponId = w.id;

      let statusPill = `<span class="shop-price-pill price">$${price.toLocaleString()}</span>`;
      if (isEquipped) {
        statusPill = '<span class="shop-price-pill equipped">EQUIPPED</span>';
      } else if (owned) {
        statusPill = '<span class="shop-price-pill owned">OWNED</span>';
      }

      const traitHtml = trait
        ? `<span class="shop-trait-badge ${trait.cls}">${trait.label}</span>`
        : '';

      let primaryButtons = '';
      if (!owned) {
        primaryButtons = `<button class="shop-action-btn shop-btn-buy${canAfford ? '' : ' cant-afford'}" data-action="buy" data-id="${w.id}">BUY ($${price.toLocaleString()})</button>`;
      } else {
        const equipLabel = isEquipped ? '✓ EQUIPPED' : 'EQUIP';
        const equipCls = isEquipped ? ' is-equipped' : '';
        const ammoBtn = usesAmmo
          ? `<button class="shop-action-btn shop-btn-ammo" data-action="ammo" data-id="${w.id}">+AMMO ($${ammoPrice.toLocaleString()})</button>`
          : '';
        primaryButtons = `<button class="shop-action-btn shop-btn-equip${equipCls}" data-action="equip" data-id="${w.id}">${equipLabel}</button>${ammoBtn}`;
      }

      card.innerHTML = `
        <div class="shop-card-top">
          <div class="shop-card-badges">
            <span class="shop-cat-badge">${cat}</span>
            ${traitHtml}
          </div>
          ${statusPill}
        </div>
        <div class="shop-card-visual">${getWeaponSvg(w)}</div>
        <div class="shop-card-title-row">
          <div class="shop-card-name">${w.name}</div>
          <div class="shop-card-desc">${getWeaponDesc(w)}</div>
        </div>
        <div class="shop-stats">
          <div class="shop-stat-row">
            <span class="shop-stat-label">DMG</span>
            <div class="shop-stat-track"><div class="shop-stat-fill stat-dmg" style="width:${stats.dmg}%"></div></div>
          </div>
          <div class="shop-stat-row">
            <span class="shop-stat-label">ROF</span>
            <div class="shop-stat-track"><div class="shop-stat-fill stat-rof" style="width:${stats.rof}%"></div></div>
          </div>
          <div class="shop-stat-row">
            <span class="shop-stat-label">RNG</span>
            <div class="shop-stat-track"><div class="shop-stat-fill stat-rng" style="width:${stats.rng}%"></div></div>
          </div>
        </div>
        <div class="shop-card-actions">
          ${primaryButtons}
          <button class="shop-action-btn shop-btn-test" data-action="test" data-id="${w.id}" title="Audition ${w.name} gunshot sound">TEST</button>
        </div>
      `;
      frag.appendChild(card);
    });

    grid.innerHTML = '';
    grid.appendChild(frag);
  }

  function toggleGunShop(forceState) {
    const nextState = typeof forceState === 'boolean' ? forceState : !game.shopOpen;
    if (nextState === game.shopOpen) return;
    game.shopOpen = nextState;

    const overlay = dom('gun-shop-overlay');
    if (!overlay) return;

    if (game.shopOpen) {
      if (game.wheelOpen) toggleWeaponWheel(false);
      if (game.mapOpen) toggleFullMap(false);
      mouse.down = false;
      touchFireDown = false;
      if (cancelActiveJoystick) cancelActiveJoystick();
      keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
      keys.ArrowUp = keys.ArrowDown = keys.ArrowLeft = keys.ArrowRight = false;
      keys.Space = false;
      if (Audio.updateEngineSound) Audio.updateEngineSound(0, false, null, 0);
      renderGunShop();
      overlay.classList.remove('hidden');
      if (Audio.playClick) Audio.playClick();
    } else {
      overlay.classList.add('hidden');
      if (Audio.playClick) Audio.playClick();
      syncHUD();
    }
  }

  function openGunShop() {
    toggleGunShop(true);
  }

  // =========================================================================
  // STATE OF LEONIDA V16 INTERACTIVE FULL-SCREEN MAP & FAST TRAVEL
  // =========================================================================
  function showMapToast(msg) {
    const toast = dom('map-toast');
    if (toast) {
      toast.textContent = msg;
      toast.classList.remove('hidden');
      if (mapToastTimer) clearTimeout(mapToastTimer);
      mapToastTimer = setTimeout(() => {
        toast.classList.add('hidden');
        mapToastTimer = null;
      }, 3200);
    }
  }

  function setMapStatus(msg) {
    const el = dom('full-map-status');
    if (el) el.textContent = msg;
  }

  function getFastTravelPointsSafe() {
    if (Array.isArray(World.fastTravelPoints) && World.fastTravelPoints.length > 0) {
      return World.fastTravelPoints;
    }
    return [
      { id: 'downtown_vc', name: 'Downtown Vice City', region: 'Vice City', x: DEFAULT_SPAWN_X, y: DEFAULT_SPAWN_Y, color: '#ff4fa3' }
    ];
  }

  function getFastTravelRegionMeta(regionRaw) {
    const upper = String(regionRaw || 'LEONIDA').trim().toUpperCase();
    if (upper.includes('VICE BEACH') || upper.includes('OCEAN DRIVE')) {
      return { label: 'VICE BEACH', cls: 'region-vice-beach', color: '#2ee6d6' };
    }
    if (upper.includes('VICE CITY') || upper.includes('DOWNTOWN') || upper.includes('VCIA')) {
      return { label: 'VICE CITY', cls: 'region-vice-city', color: '#ff4fa3' };
    }
    if (upper.includes('GELLHORN')) {
      return { label: 'PORT GELLHORN', cls: 'region-port-gellhorn', color: '#f97316' };
    }
    if (upper.includes('AMBROSIA')) {
      return { label: 'AMBROSIA', cls: 'region-ambrosia', color: '#eab308' };
    }
    if (upper.includes('KALAGA')) {
      return { label: 'MOUNT KALAGA', cls: 'region-mount-kalaga', color: '#22c55e' };
    }
    if (upper.includes('GRASSRIVERS') || upper.includes('HAMLET')) {
      return { label: 'GRASSRIVERS', cls: 'region-grassrivers', color: '#84cc16' };
    }
    if (upper.includes('KEYS') || upper.includes('KEY LENTO') || upper.includes('GATOR KEY')) {
      return { label: 'LEONIDA KEYS', cls: 'region-leonida-keys', color: '#38bdf8' };
    }
    if (upper.includes('PENITENTIARY')) {
      return { label: upper, cls: 'region-penitentiary', color: '#f43f5e' };
    }
    return { label: upper || 'LEONIDA', cls: 'region-default', color: '#2ee6d6' };
  }

  function ensureFastTravelLegend(list) {
    const sidebar = list && list.parentElement;
    if (!sidebar) return;
    if (dom('full-map-legend')) return;
    const legend = document.createElement('div');
    legend.id = 'full-map-legend';
    legend.className = 'full-map-legend';
    legend.setAttribute('aria-label', 'Map Legend');
    legend.innerHTML = `
      <span class="full-map-legend-item">BLUE = Enterable Interior</span>
      <span class="full-map-legend-item">CLICK PIN OR LAND TO FAST-TRAVEL</span>
    `;
    sidebar.appendChild(legend);
  }

  function populateFastTravelSidebar() {
    const list = dom('full-map-waypoints');
    if (!list) return;
    const points = getFastTravelPointsSafe();
    const countEl = dom('full-map-pin-count');
    if (countEl) countEl.textContent = `${points.length} PIN${points.length === 1 ? '' : 'S'}`;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'full-map-wp-btn';
      btn.dataset.wpId = pt.id || String(i);
      const regionMeta = getFastTravelRegionMeta(pt.region);
      const col = pt.color || regionMeta.color;
      const region = regionMeta.label;
      btn.innerHTML = `
        <span class="full-map-wp-dot" style="background:${col}"></span>
        <span class="full-map-wp-info">
          <span class="full-map-wp-name">${pt.name || pt.id}</span>
          <span class="full-map-wp-region-badge ${regionMeta.cls}">${region}</span>
        </span>
        <span class="full-map-wp-go">GO →</span>
      `;
      btn.addEventListener('mouseenter', () => {
        game.hoveredFastTravelId = pt.id || null;
        setMapStatus(`Fast travel to ${pt.name} (${region}) — (${Math.round(pt.x)}, ${Math.round(pt.y)})`);
      });
      btn.addEventListener('mouseleave', () => {
        if (game.hoveredFastTravelId === pt.id) game.hoveredFastTravelId = null;
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        fastTravelTo(pt.x, pt.y, pt.name || region);
      });
      frag.appendChild(btn);
    }
    list.innerHTML = '';
    list.appendChild(frag);
    ensureFastTravelLegend(list);
  }

  function fastTravelTo(tx, ty, label) {
    const p = game.player;
    if (!p) return;
    if (!p.alive || game.busted) {
      setMapStatus('Cannot fast travel while wasted or busted.');
      showMapToast('Cannot fast travel right now');
      return;
    }
    if (Missions && Missions.state && Missions.state.active) {
      setMapStatus('Finish or abort your active mission before fast traveling.');
      showMapToast('Fast travel disabled during an active mission');
      return;
    }
    const worldW = World.WIDTH || World.SIZE || 6400;
    const worldH = World.HEIGHT || World.SIZE || 8000;
    let targetX = Math.max(24, Math.min(worldW - 24, Number(tx) || DEFAULT_SPAWN_X));
    let targetY = Math.max(24, Math.min(worldH - 24, Number(ty) || DEFAULT_SPAWN_Y));
    const targetZ = typeof World.getElevation === 'function' ? World.getElevation(targetX, targetY, 0) : 0;

    // Eject from vehicle if destination is inside an interior or if flying a seaplane to dry land
    if (p.vehicle) {
      const v = p.vehicle;
      const destInterior = typeof World.getInteriorAt === 'function' ? World.getInteriorAt(targetX, targetY) : null;
      const seaplaneToLand = Boolean(v.isSeaplane && typeof World.isWater === 'function' && !World.isWater(targetX, targetY));
      if (destInterior || seaplaneToLand) {
        v.driver = null;
        p.vehicle = null;
      }
    }

    p.dodgeTimer = 0;
    p.shootdodging = false;
    p.inCover = false;
    p.peeking = false;

    if (p.vehicle) {
      const v = p.vehicle;
      const resolved = (!v.isSeaplane && typeof World.resolveMovement === 'function')
        ? World.resolveMovement(targetX, targetY, v.radius || 16, false)
        : { x: targetX, y: targetY };
      v.x = resolved.x;
      v.y = resolved.y;
      v.z = typeof World.getElevation === 'function' ? World.getElevation(v.x, v.y, 0) : targetZ;
      v.vx = 0;
      v.vy = 0;
      v.vz = 0;
      p.x = v.x;
      p.y = v.y;
      p.z = v.z;
      p.vx = 0;
      p.vy = 0;
    } else {
      const resolved = typeof World.resolveMovement === 'function'
        ? World.resolveMovement(targetX, targetY, p.radius || 9, false)
        : { x: targetX, y: targetY };
      p.x = resolved.x;
      p.y = resolved.y;
      p.z = typeof World.getElevation === 'function' ? World.getElevation(p.x, p.y, 0) : targetZ;
      p.vx = 0;
      p.vy = 0;
    }

    // Snap camera immediately to destination with elevation compensation
    const camZ = p.vehicle ? (p.vehicle.z || 0) : (p.z || 0);
    game.camera.z = camZ;
    game.camera.x = p.x - camZ * 1.15;
    game.camera.y = p.y - camZ * 1.15;
    game.camera.leadX = 0;
    game.camera.leadY = 0;

    toggleFullMap(false);
    if (Audio.playClick) Audio.playClick();
    const destLabel = label || (typeof World.getDistrict === 'function' ? World.getDistrict(p.x, p.y) : 'Leonida');
    showMapToast('Fast traveled to ' + destLabel);
    syncHUD();
  }

  function findNearestFastTravelPin(sx, sy, maxPx) {
    if (!fullMapCanvas || !fullMapCanvas._mapTransform) return null;
    const t = fullMapCanvas._mapTransform;
    const points = getFastTravelPointsSafe();
    let best = null;
    let bestDist = maxPx;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const px = t.offX + pt.x * t.scale;
      const py = t.offY + pt.y * t.scale;
      // Check distance against both pin tip and pin head
      const d = Math.min(Math.hypot(sx - px, sy - py), Math.hypot(sx - px, sy - (py - 8)));
      if (d <= bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return best;
  }

  function toggleFullMap(forceState) {
    const nextState = typeof forceState === 'boolean' ? forceState : !game.mapOpen;
    if (nextState === game.mapOpen) return;
    game.mapOpen = nextState;

    const overlay = dom('full-map-overlay');
    if (!overlay) return;

    if (game.mapOpen) {
      if (game.wheelOpen) toggleWeaponWheel(false);
      if (game.shopOpen) toggleGunShop(false);
      game.hoveredFastTravelId = null;
      mouse.down = false;
      touchFireDown = false;
      if (cancelActiveJoystick) cancelActiveJoystick();
      keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
      keys.ArrowUp = keys.ArrowDown = keys.ArrowLeft = keys.ArrowRight = false;
      keys.Space = false;
      if (Audio.updateEngineSound) Audio.updateEngineSound(0, false, null, 0);

      const locEl = dom('full-map-player-loc');
      if (locEl && game.player && typeof World.getDistrict === 'function') {
        const px = game.player.vehicle ? game.player.vehicle.x : game.player.x;
        const py = game.player.vehicle ? game.player.vehicle.y : game.player.y;
        locEl.textContent = String(World.getDistrict(px, py) || 'LEONIDA').toUpperCase();
      }
      populateFastTravelSidebar();
      setMapStatus('Click a waypoint pin or dry land to fast travel');
      overlay.classList.remove('hidden');
      if (!fullMapCanvas) fullMapCanvas = dom('full-map-canvas');
      if (fullMapCanvas && Renderer && typeof Renderer.renderFullMap === 'function') {
        Renderer.renderFullMap(fullMapCanvas, game);
      }
      if (Audio.playClick) Audio.playClick();
    } else {
      game.hoveredFastTravelId = null;
      overlay.classList.add('hidden');
      if (Audio.playClick) Audio.playClick();
      syncHUD();
    }
  }

  function getAimAssist(p, rawAim, isTouch) {
    if (Combat && typeof Combat.findAimAssistTarget === 'function') {
      return Combat.findAimAssistTarget(p, rawAim, game.npcs, game.vehicles, isTouch);
    }
    return null;
  }

  function isWatercraftVehicle(v) {
    if (!v) return false;
    return !!(
      v.isWatercraft ||
      v.allowWater ||
      v.isSeaplane ||
      v.type === 'boat' ||
      v.type === 'jetski' ||
      v.type === 'airboat' ||
      v.type === 'seaplane'
    );
  }

  function spawnWaterSplashParticles(x, y, intensity) {
    if (!Combat || typeof Combat.spawnParticles !== 'function') return;
    const scale = typeof intensity === 'number' ? intensity : 1.0;
    Combat.spawnParticles(x, y, 6, '#e0f7ff', Math.max(4, Math.round(9 * scale)), 82 * scale);
    Combat.spawnParticles(x, y, 4, '#38bdf8', Math.max(3, Math.round(6 * scale)), 60 * scale);
  }

  function findNearestVehicle(maxDist) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < game.vehicles.length; i++) {
      const v = game.vehicles[i];
      if (v.destroyed) continue;
      const isWaterVeh = isWatercraftVehicle(v);
      const limit = isWaterVeh ? Math.max(maxDist, 110) : maxDist;
      const d = Math.hypot(v.x - game.player.x, v.y - game.player.y);
      if (d <= limit && d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  function hasNearbyCover(p) {
    if (!p || p.vehicle) return false;
    if (typeof p.findNearestCover === 'function') {
      return !!p.findNearestCover(game.vehicles);
    }
    if (typeof p.canTakeCover === 'function') {
      return !!p.canTakeCover(game.vehicles);
    }
    const probeDist = (p.radius || 9) + 18;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (World.collidesBuilding(p.x + Math.cos(a) * probeDist, p.y + Math.sin(a) * probeDist, 4)) {
        return true;
      }
    }
    return false;
  }

  function toggleEnterExitVehicle() {
    if (!game.player || !game.player.alive) return;
    Audio.unlock();
    if (game.player.vehicle) {
      const v = game.player.vehicle;
      const bailSpeed = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
      const isWaterVeh = isWatercraftVehicle(v);
      const isBailOutBomb = !isWaterVeh && bailSpeed >= 135;
      const safeExit = (Entities && typeof Entities.findSafeVehicleExit === 'function')
        ? Entities.findSafeVehicleExit(v, game.player.radius || 9, { allowWater: false, vehicles: game.vehicles })
        : {
            x: v.x + Math.cos((v.angle || 0) + Math.PI * 0.5) * 28,
            y: v.y + Math.sin((v.angle || 0) + Math.PI * 0.5) * 28,
            angle: (v.angle || 0) + Math.PI * 0.5
          };
      const sideAngle = safeExit.angle;
      if (isBailOutBomb && typeof v.armBailOutBomb === 'function') {
        v.armBailOutBomb(Combat);
      }
      v.driver = null;
      game.player.vehicle = null;
      let snapToPier = false;
      if (v.isSeaplane && World.pier) {
        const pr = World.pier;
        const nearPierX = Math.max(pr.x, Math.min(v.x, pr.x + pr.w));
        const nearPierY = Math.max(pr.y, Math.min(v.y, pr.y + pr.h));
        if (Math.hypot(v.x - nearPierX, v.y - nearPierY) <= 140) {
          snapToPier = true;
        }
      }
      let exitX = snapToPier ? World.pier.x + World.pier.w * 0.5 : safeExit.x;
      let exitY = snapToPier ? World.pier.y + World.pier.h - 24 : safeExit.y;
      let allowWaterExit = false;
      if (isWaterVeh && !snapToPier && World.isWater) {
        // Step onto an adjacent dock/beach if right beside dry land (<= 68u); otherwise jump into water & swim!
        let foundShore = null;
        const radii = [28, 48, 68];
        for (let ri = 0; ri < radii.length && !foundShore; ri++) {
          for (let ai = 0; ai < 16; ai++) {
            const ang = (ai / 16) * Math.PI * 2;
            const tx = v.x + Math.cos(ang) * radii[ri];
            const ty = v.y + Math.sin(ang) * radii[ri];
            const hitB = World.collidesBuilding && World.collidesBuilding(tx, ty, (game.player.radius || 9) + 2);
            if (!World.isWater(tx, ty) && !hitB) {
              foundShore = { x: tx, y: ty };
              break;
            }
          }
        }
        if (foundShore) {
          exitX = foundShore.x;
          exitY = foundShore.y;
        } else {
          // Offshore exit: smoothly splash right into swimming beside the watercraft
          allowWaterExit = true;
        }
      }
      const res = World.resolveMovement(exitX, exitY, game.player.radius, {
        allowWater: allowWaterExit,
        prevX: v.x,
        prevY: v.y,
        currentZ: allowWaterExit ? 0 : (v.z || 0)
      });
      game.player.x = res.x;
      game.player.y = res.y;
      const exitedInWater = !!(World.isWater && World.isWater(res.x, res.y));
      game.player.isSwimming = exitedInWater;
      game.player.z = exitedInWater
        ? 0
        : (typeof World.getElevation === 'function' ? World.getElevation(res.x, res.y, v.z || 0) : (v.z || 0));
      if (bailSpeed > 35 && !isBailOutBomb) {
        game.player.vx = (v.vx || 0) * 0.35;
        game.player.vy = (v.vy || 0) * 0.35;
        game.player.moveSpeedNorm = Math.min(1, Math.hypot(game.player.vx, game.player.vy) / (game.player.runSpeed || 132));
        game.player.moveAngle = Math.atan2(game.player.vy, game.player.vx);
      } else {
        game.player.vx = 0;
        game.player.vy = 0;
        game.player.moveSpeedNorm = 0;
        game.player.moveAngle = game.player.angle;
      }
      game.player.facingAngle = game.player.angle;
      game.player.recoilKick = 0;
      if (isBailOutBomb) {
        if (typeof game.player.startBailOutDive === 'function') {
          game.player.startBailOutDive(sideAngle);
        }
        if (Combat.spawnPopup) {
          Combat.spawnPopup(game.player.x, game.player.y, (game.player.z || 0) + 34, 'BAIL-OUT BOMB!', '#ffcf4d', 1.45);
        }
      }
      if (exitedInWater) {
        swimStrokeTimer = 0.28;
        if (Audio && typeof Audio.playSplash === 'function') Audio.playSplash();
        spawnWaterSplashParticles(game.player.x, game.player.y, 1.0);
      } else {
        Audio.playDoor();
      }
    } else {
      const near = findNearestVehicle(78);
      if (near) {
        const wasSwimming = !!game.player.isSwimming;
        if (near.isTraffic || near.isPolice) {
          near.isTraffic = false;
          Combat.addHeat(near.isPolice ? 85 : 32);
        }
        if (near.isAmbientBoat) {
          near.isAmbientBoat = false;
          Combat.addHeat(24);
        }
        near.driver = game.player;
        game.player.vehicle = near;
        game.player.isSwimming = false;
        game.player.inCover = false;
        game.player.peeking = false;
        game.player.vx = 0;
        game.player.vy = 0;
        game.player.moveSpeedNorm = 0;
        if (wasSwimming && isWatercraftVehicle(near)) {
          if (Audio && typeof Audio.playSplash === 'function') Audio.playSplash();
          spawnWaterSplashParticles(near.x, near.y, 0.75);
        } else {
          Audio.playDoor();
        }
        if (Math.random() < 0.65) {
          const carLine = pickDialogueLine(
            [near.isPolice ? 'player_car_police' : null, near.isSeaplane ? 'player_plane' : null, 'player_car', 'player_vehicle'],
            PLAYER_CAR_BARKS
          );
          if (carLine) playerSay(carLine, 2.3);
        }
      }
    }
  }

  function getCombinedMoveInput() {
    if (game.drone && game.drone.active) {
      return { ix: 0, iy: 0, mag: 0 };
    }
    const up = keys.KeyW || keys.ArrowUp;
    const down = keys.KeyS || keys.ArrowDown;
    const left = keys.KeyA || keys.ArrowLeft;
    const right = keys.KeyD || keys.ArrowRight;

    let ix = (right ? 1 : 0) - (left ? 1 : 0);
    let iy = (down ? 1 : 0) - (up ? 1 : 0);

    if (joy.active) {
      if (Math.abs(joy.dx) > 0.08) ix += joy.dx;
      if (Math.abs(joy.dy) > 0.08) iy += joy.dy;
    }

    const mag = Math.hypot(ix, iy);
    if (mag > 1) {
      ix /= mag;
      iy /= mag;
    }
    return { ix, iy, mag: Math.min(1, mag) };
  }

  function triggerPlayerDodge() {
    const p = game.player;
    if (!p || !p.alive || p.vehicle || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen || isInHitstop()) return;
    p.inCover = false;
    p.peeking = false;
    const { ix, iy, mag } = getCombinedMoveInput();
    let moveAngle = p.angle;
    if (mag > 0.12) {
      const wx = ix + iy;
      const wy = iy - ix;
      moveAngle = Math.atan2(wy, wx);
    }
    if (p.startDodge) {
      p.startDodge(moveAngle);
    }
  }

  function triggerPlayerCover() {
    const p = game.player;
    if (!p || !p.alive || p.vehicle || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen || isInHitstop()) return;
    if (p.toggleCover) {
      p.toggleCover(game.vehicles);
    }
  }

  function triggerPlayerReload() {
    const p = game.player;
    if (!p || !p.alive || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen || isInHitstop()) return;
    if (Combat.getAmmoInfo && Combat.getAmmoInfo().reloading && Combat.attemptActiveReload) {
      Combat.attemptActiveReload(p);
    } else if (Combat.startReload) {
      Combat.startReload();
    }
  }

  function triggerLocoMove() {
    const p = game.player;
    if (!p || !p.alive || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen || isInHitstop()) return;
    Audio.unlock();
    if (Combat && typeof Combat.triggerLocoMove === 'function') {
      Combat.triggerLocoMove(p, game.vehicles, game.npcs);
      syncHUD();
    } else if (Combat && typeof Combat.activateLoco === 'function') {
      Combat.activateLoco(p, game.vehicles, game.npcs);
      syncHUD();
    }
  }

  function cycleLocoMove() {
    if (game.paused || game.shopOpen || game.mapOpen || game.wheelOpen) return;
    Audio.unlock();
    if (Combat && typeof Combat.cycleLocoMove === 'function') {
      Combat.cycleLocoMove();
      if (Audio.playClick) Audio.playClick();
      syncHUD();
    } else if (Combat && typeof Combat.cycleLoco === 'function') {
      Combat.cycleLoco();
      if (Audio.playClick) Audio.playClick();
      syncHUD();
    }
  }

  function checkPlayerWasted() {
    const p = game.player;
    if (!p || game.busted) return;
    if (!p.alive || p.hp <= 0) {
      if (Combat && typeof Combat.tryRewind === 'function' && Combat.tryRewind(p, game.npcs)) {
        return;
      }
      if (!p.alive) {
        if (!wastedAudioPlayed) {
          wastedAudioPlayed = true;
          if (Audio && typeof Audio.playWasted === 'function') {
            Audio.playWasted();
          }
        }
        showBanner('WASTED', 'Hospital Bill -$500', true);
      }
    }
  }

  function tryDropSeaplanePackage() {
    const p = game.player;
    if (!p || !p.alive || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen) return false;
    if (!p.vehicle || !p.vehicle.isSeaplane) return false;
    if (Missions.state.active !== 'seaplane' || Missions.state.stage !== 2) return false;
    return Missions.dropPackage(p, Combat);
  }

  function distToBuilding(px, py, b) {
    const bx = b.x || 0;
    const by = b.y || 0;
    const bw = b.w || 0;
    const bd = b.d || 0;
    const cx = Math.max(bx, Math.min(px, bx + bw));
    const cy = Math.max(by, Math.min(py, by + bd));
    return Math.hypot(px - cx, py - cy);
  }

  function showShopToast(toastMsg, popupText, popupColor, px, py, pz) {
    if (Missions && typeof Missions.setSubtitle === 'function' && toastMsg) {
      lastSpokenSubtitle = toastMsg;
      Missions.setSubtitle(toastMsg, 3.2);
    }
    if (Combat && typeof Combat.spawnPopup === 'function' && popupText) {
      Combat.spawnPopup(px, py, (pz || 0) + 34, popupText, popupColor || '#2ee6d6', 1.35);
    }
  }

  function playShopChime() {
    if (Audio && typeof Audio.playPickup === 'function') {
      Audio.playPickup();
    } else if (Audio && typeof Audio.playCash === 'function') {
      Audio.playCash();
    } else if (Audio && typeof Audio.playClick === 'function') {
      Audio.playClick();
    }
  }

  function findNearbyShopCounter(p) {
    if (!p || !p.alive || p.vehicle || !World || typeof World.getNearestShopCounter !== 'function') {
      return null;
    }
    const hit = World.getNearestShopCounter(p.x, p.y, p.z || 0, 56);
    if (!hit) return null;
    return hit.counter ? hit : { interior: hit.interior || null, counter: hit };
  }

  function tryUseShopCounter() {
    const p = game.player;
    if (!p || !p.alive || p.vehicle || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen) return false;
    const hit = findNearbyShopCounter(p);
    if (!hit || !hit.counter) return false;

    const { interior, counter } = hit;
    const action = counter.action || '';
    const placeName = (interior && interior.name) ? interior.name : (counter.label || 'Shop');
    const px = p.x;
    const py = p.y;
    const pz = p.z || 0;

    if (action === 'ammunation') {
      speakShopkeeper(interior, counter, 'ammunation');
      openGunShop();
      return true;
    }

    const defaultPrices = { boutique: 100, diner: 40, bar: 35, mart: 150, coffee: 25 };
    const price = typeof counter.price === 'number' ? counter.price : (defaultPrices[action] || 0);

    if (price > 0 && game.cash < price) {
      showShopToast(`Not enough cash ($${price} needed)`, `NEED $${price}`, '#ff4b5c', px, py, pz);
      return true;
    }

    if (action === 'boutique') {
      game.cash -= price;
      let outfitRes = null;
      if (typeof p.cycleOutfit === 'function') {
        outfitRes = p.cycleOutfit();
      }
      const outfitName = typeof outfitRes === 'string'
        ? outfitRes
        : (outfitRes && outfitRes.name ? outfitRes.name : (p.outfitName || 'Fresh Fit'));
      playShopChime();
      if (Combat && Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 16, '#ff4fa3', 14, 85);
      speakShopkeeper(interior, counter, 'boutique');
      showShopToast(`Equipped ${outfitName} (-$${price})`, outfitName.toUpperCase(), '#ff4fa3', px, py, pz);
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    if (action === 'diner' || action === 'bar') {
      game.cash -= price;
      p.hp = p.maxHp || 100;
      playShopChime();
      if (Combat && Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 16, '#8cf052', 14, 80);
      speakShopkeeper(interior, counter, action);
      showShopToast(`Refreshed at ${placeName} (+Full HP)`, '+FULL HP', '#8cf052', px, py, pz);
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    if (action === 'mart') {
      game.cash -= price;
      p.armor = Math.min(p.maxArmor || 100, (p.armor || 0) + 60);
      p.hp = Math.min(p.maxHp || 100, (p.hp || 0) + 40);
      playShopChime();
      if (Combat && Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 16, '#2ee6d6', 16, 85);
      speakShopkeeper(interior, counter, 'mart');
      showShopToast('Picked up Medkit & Armor', '+60 ARMOR / +40 HP', '#2ee6d6', px, py, pz);
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    if (action === 'coffee') {
      game.cash -= price;
      p.hp = Math.min(p.maxHp || 100, (p.hp || 0) + 35);
      if (typeof p.stamina === 'number') {
        p.stamina = p.maxStamina || 100;
      }
      game.coffeeBoostTimer = 10.0;
      playShopChime();
      if (Combat && Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 16, '#ffcf4d', 12, 75);
      speakShopkeeper(interior, counter, 'coffee');
      showShopToast(`Fresh Espresso at ${placeName} (+35 HP & Sprint Boost)`, '+35 HP • CAFFEINE RUSH!', '#ffcf4d', px, py, pz);
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    return false;
  }

  function distToDoorway(px, py, door) {
    if (!door) return Infinity;
    if (typeof door.x === 'number' && typeof door.y === 'number') {
      if (typeof door.w === 'number' && typeof door.h === 'number') {
        const cx = Math.max(door.x, Math.min(px, door.x + door.w));
        const cy = Math.max(door.y, Math.min(py, door.y + door.h));
        return Math.hypot(px - cx, py - cy);
      }
      return Math.hypot(px - door.x, py - door.y);
    }
    if (typeof door.x1 === 'number' && typeof door.y1 === 'number' && typeof door.x2 === 'number' && typeof door.y2 === 'number') {
      const mx = (door.x1 + door.x2) * 0.5;
      const my = (door.y1 + door.y2) * 0.5;
      return Math.hypot(px - mx, py - my);
    }
    return Infinity;
  }

  function updateInteriorRoofs(rawDt) {
    const p = game.player;
    if (!p || !World || !Array.isArray(World.interiors)) return;
    const onFoot = !p.vehicle;
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const highSeaplane = Boolean(p.vehicle && p.vehicle.isSeaplane && (p.vehicle.z || 0) >= 40);
    const activeInterior = (!highSeaplane && typeof World.getInteriorAt === 'function') ? World.getInteriorAt(px, py) : null;
    if (interiorVoiceCooldown > 0) interiorVoiceCooldown = Math.max(0, interiorVoiceCooldown - rawDt);
    const curInterId = (onFoot && activeInterior && activeInterior.id) ? String(activeInterior.id) : '';
    if (curInterId && curInterId !== lastInteriorId) {
      lastInteriorId = curInterId;
      if (introSpoken && interiorVoiceCooldown <= 0 && (!Missions || !Missions.state || !Missions.state.active)) {
        interiorVoiceCooldown = 14.0;
        const interLine = pickDialogueLine(
          ['interior_' + curInterId, 'player_interior', 'interior_enter'],
          PLAYER_INTERIOR_BARKS
        );
        if (interLine) playerSay(interLine, 2.4);
      }
    } else if (!curInterId) {
      lastInteriorId = '';
    }
    const step = 1 - Math.exp(-8 * Math.max(0, rawDt));

    for (let i = 0; i < World.interiors.length; i++) {
      const inter = World.interiors[i];
      if (!inter) continue;

      let insideOrNearDoor = Boolean(activeInterior && (activeInterior === inter || (activeInterior.id && activeInterior.id === inter.id)));

      if (!insideOrNearDoor && onFoot) {
        const doors = Array.isArray(inter.doorways)
          ? inter.doorways
          : (Array.isArray(inter.doors) ? inter.doors : (inter.door ? [inter.door] : []));
        for (let j = 0; j < doors.length; j++) {
          if (distToDoorway(p.x, p.y, doors[j]) <= 24) {
            insideOrNearDoor = true;
            break;
          }
        }
        if (!insideOrNearDoor && typeof inter.doorX === 'number' && typeof inter.doorY === 'number') {
          if (Math.hypot(p.x - inter.doorX, p.y - inter.doorY) <= 24) {
            insideOrNearDoor = true;
          }
        }
      }

      const target = insideOrNearDoor ? 0.0 : 1.0;
      if (typeof inter.roofAlpha !== 'number') {
        inter.roofAlpha = target;
      } else {
        inter.roofAlpha += (target - inter.roofAlpha) * step;
        if (Math.abs(inter.roofAlpha - target) < 0.005) inter.roofAlpha = target;
      }

      if (Array.isArray(inter.npcs)) {
        for (let ni = 0; ni < inter.npcs.length; ni++) {
          const inpc = inter.npcs[ni];
          if (inpc && inpc.speechTimer > 0) {
            inpc.speechTimer = Math.max(0, inpc.speechTimer - rawDt);
            if (inpc.speechTimer <= 0) inpc.speechText = '';
          }
        }
      }
    }
  }

  function findNearbyWorldService(p) {
    if (!p || !p.alive || !World) return null;
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const inVeh = !!(p.vehicle && !p.vehicle.destroyed);

    let best = null;
    let bestDist = Infinity;

    const buildings = (Array.isArray(World.serviceBuildings) && World.serviceBuildings.length > 0)
      ? World.serviceBuildings
      : (Array.isArray(World.buildings) ? World.buildings : []);
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b) continue;
      const kind = b.kind || '';
      const labelUpper = String(b.label || '').toUpperCase();
      const isSpray = kind === 'spray';
      const isAmmu = kind === 'ammu' || labelUpper.includes('AMMU');
      const isDiner = kind === 'diner';
      const isClinic = kind === 'clinic';

      if (!isSpray && !isAmmu && !isDiner && !isClinic) continue;

      if (isSpray) {
        if (!inVeh) continue;
        const d = distToBuilding(px, py, b);
        if (d <= 95 && d < bestDist) {
          bestDist = d;
          best = {
            type: 'spray',
            building: b,
            cost: 300,
            name: "Pay 'n' Spray",
            actionText: 'Repair, Respray & Clear Heat'
          };
        }
      } else if (isAmmu) {
        const d = distToBuilding(px, py, b);
        if (d <= 90 && d < bestDist) {
          bestDist = d;
          best = {
            type: 'ammu',
            building: b,
            cost: 0,
            name: 'Ammu-Nation',
            actionText: 'Open Gun Shop'
          };
        }
      } else if (isDiner || isClinic) {
        if (inVeh) continue;
        const d = distToBuilding(px, py, b);
        if (d <= 90 && d < bestDist) {
          bestDist = d;
          let placeName = 'Clinic';
          if (isDiner) {
            placeName = (b.poleSign && b.poleSign.topText)
              ? "Dot's Diner"
              : (b.label && b.label !== 'EAT' ? b.label : "Dot's Diner");
          }
          best = {
            type: isClinic ? 'clinic' : 'diner',
            building: b,
            cost: 150,
            name: placeName,
            actionText: 'Full Heal'
          };
        }
      }
    }

    return best;
  }


  // =========================================================================
  // PHASE 2 OPEN-WORLD SYSTEMS: WEATHER, SPY DRONE, SCUBA DIVES, REPAIRS & CAST
  // =========================================================================
  const WEATHER_MODES = ['clear', 'rain', 'hurricane'];

  function getTimeOfDayPeriod(mins) {
    const hour = Math.floor(((mins % 1440) + 1440) % 1440 / 60);
    if (hour >= 5 && hour < 8) return 'DAWN';
    if (hour >= 8 && hour < 12) return 'MORNING';
    if (hour >= 12 && hour < 17) return 'AFTERNOON';
    if (hour >= 17 && hour < 20) return 'DUSK';
    return 'NIGHT';
  }

  function syncWeatherBadge() {
    const badge = dom('weather-badge');
    if (!badge) return;
    const mode = game.weather || 'clear';
    const condMap = {
      clear: 'CLEAR',
      rain: 'RAIN',
      hurricane: 'HURRICANE'
    };
    const mins = Math.floor(((game.timeOfDay || 0) % 1440 + 1440) % 1440);
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const period = getTimeOfDayPeriod(mins);
    const condLabel = condMap[mode] || 'CLEAR';
    const nextHtml = `<span class="wb-time">${hh}:${mm}</span><span class="wb-cond">${period} · ${condLabel}</span>`;
    if (nextHtml !== lastWeatherBadgeHtml) {
      badge.innerHTML = nextHtml;
      lastWeatherBadgeHtml = nextHtml;
    }
    badge.dataset.weather = mode;
    badge.classList.toggle('weather-clear', mode === 'clear');
    badge.classList.toggle('weather-rain', mode === 'rain');
    badge.classList.toggle('weather-hurricane', mode === 'hurricane');
  }

  function setWeather(mode) {
    const normalized = WEATHER_MODES.includes(String(mode || '').toLowerCase())
      ? String(mode).toLowerCase()
      : 'clear';
    game.weather = normalized;
    if (normalized === 'hurricane') {
      game.lightningFlash = 1.0;
      hurricaneThunderTimer = 5.5 + Math.random() * 5.0;
      if (Audio && typeof Audio.playThunder === 'function') Audio.playThunder();
    } else {
      game.lightningFlash = 0;
    }
    syncWeatherBadge();
    const toastMap = {
      clear: 'WEATHER: CLEAR SKIES',
      rain: 'WEATHER: TROPICAL RAIN',
      hurricane: 'WEATHER: LEONIDA HURRICANE'
    };
    showMapToast(toastMap[normalized] || 'WEATHER: CLEAR');
    return normalized;
  }

  function toggleFlashlight() {
    const p = game.player;
    if (!p || !p.alive) return false;
    p.flashlightOn = p.flashlightOn === false ? true : false;
    if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
    showMapToast(p.flashlightOn ? 'FLASHLIGHT: ON' : 'FLASHLIGHT: OFF');
    return p.flashlightOn;
  }

  function findNearbyInteriorDoor(p) {
    if (!p || !p.alive || p.vehicle || !World || typeof World.getNearestInteriorDoor !== 'function') {
      return null;
    }
    return World.getNearestInteriorDoor(p.x, p.y);
  }

  function tryToggleInteriorDoor() {
    const p = game.player;
    if (!p || !p.alive || p.vehicle || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen) return false;
    if (!World || typeof World.getNearestInteriorDoor !== 'function' || typeof World.toggleNearestInteriorDoor !== 'function') {
      return false;
    }
    const door = World.getNearestInteriorDoor(p.x, p.y);
    if (!door) return false;
    const toggled = World.toggleNearestInteriorDoor(p.x, p.y);
    if (toggled !== false) {
      if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
      return true;
    }
    return false;
  }

  function updateCompass(p) {
    const track = dom('hud-compass-track');
    if (!track || !p) return;

    if (!compassInitialized) {
      compassInitialized = true;
      if (track.children.length === 0) {
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const frag = document.createDocumentFragment();
        for (let cycle = 0; cycle < 3; cycle++) {
          for (let i = 0; i < dirs.length; i++) {
            const sp = document.createElement('span');
            sp.className = 'compass-dir' + (i % 2 === 0 ? ' cardinal' : '');
            sp.textContent = dirs[i];
            frag.appendChild(sp);
          }
        }
        track.appendChild(frag);
      }
    }

    const headingRad = (game.drone && game.drone.active)
      ? (game.drone.angle || 0)
      : (p.vehicle ? (p.vehicle.angle || 0) : (p.angle || 0));
    const bearingDeg = (((headingRad * 180) / Math.PI) + 90 + 360) % 360;
    if (lastCompassDeg !== null && Math.abs(bearingDeg - lastCompassDeg) < 0.15) {
      return;
    }
    lastCompassDeg = bearingDeg;

    const children = track.children;
    const nPositions = [];
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (el && el.textContent && el.textContent.trim().toUpperCase() === 'N') {
        nPositions.push(el.offsetLeft + el.offsetWidth * 0.5);
      }
    }

    let cyclePx = 360;
    let baseN = 360;
    if (nPositions.length >= 2 && nPositions[1] > nPositions[0]) {
      cyclePx = nPositions[1] - nPositions[0];
      baseN = (nPositions.length >= 3) ? nPositions[1] : nPositions[0];
    } else if (track.scrollWidth > 0) {
      cyclePx = track.scrollWidth / 3;
      baseN = cyclePx;
    }

    const viewW = (track.parentElement && track.parentElement.clientWidth) ? track.parentElement.clientWidth : 220;
    const targetX = baseN + (bearingDeg / 360) * cyclePx;
    const shiftX = (viewW * 0.5) - targetX;
    track.style.transform = `translate3d(${shiftX.toFixed(1)}px, 0, 0)`;
    track.dataset.heading = String(Math.round(bearingDeg));
  }

  function cycleWeather() {
    const idx = WEATHER_MODES.indexOf(game.weather || 'clear');
    const next = WEATHER_MODES[(idx + 1) % WEATHER_MODES.length];
    return setWeather(next);
  }

  // Expose window.Leonida.setWeather(mode)
  window.Leonida.setWeather = setWeather;

  function toggleSpyDrone(forceState) {
    const p = game.player;
    if (!p || !p.alive) return false;
    const next = typeof forceState === 'boolean' ? forceState : !game.drone.active;
    if (next === game.drone.active) return next;
    game.drone.active = next;
    if (Audio && typeof Audio.playDroneBeep === 'function') Audio.playDroneBeep();
    else if (Audio && typeof Audio.playClick === 'function') Audio.playClick();

    if (next) {
      const px = p.vehicle ? p.vehicle.x : p.x;
      const py = p.vehicle ? p.vehicle.y : p.y;
      game.drone.x = px;
      game.drone.y = py;
      game.drone.vx = 0;
      game.drone.vy = 0;
      game.drone.angle = p.angle || 0;
      showMapToast('SPY DRONE ACTIVE — WASD to recon (max 650u), V/Esc to exit');
    } else {
      game.drone.vx = 0;
      game.drone.vy = 0;
      showMapToast('SPY DRONE RECALLED');
    }
    return next;
  }

  function updateSpyDrone(dt) {
    if (!game.drone || !game.drone.active) return;
    const p = game.player;
    if (!p || !p.alive) {
      game.drone.active = false;
      return;
    }
    const up = keys.KeyW || keys.ArrowUp;
    const down = keys.KeyS || keys.ArrowDown;
    const left = keys.KeyA || keys.ArrowLeft;
    const right = keys.KeyD || keys.ArrowRight;

    const sx = (right ? 1 : 0) - (left ? 1 : 0);
    const sy = (down ? 1 : 0) - (up ? 1 : 0);
    let wx = sx + sy;
    let wy = sy - sx;
    const mag = Math.hypot(wx, wy);
    const maxSpeed = 280;
    const targetVx = mag > 0.01 ? (wx / mag) * maxSpeed : 0;
    const targetVy = mag > 0.01 ? (wy / mag) * maxSpeed : 0;
    const accelAlpha = 1 - Math.exp(-8 * Math.max(0, dt));
    game.drone.vx += (targetVx - game.drone.vx) * accelAlpha;
    game.drone.vy += (targetVy - game.drone.vy) * accelAlpha;
    game.drone.x += game.drone.vx * dt;
    game.drone.y += game.drone.vy * dt;

    if (Math.hypot(game.drone.vx, game.drone.vy) > 10) {
      game.drone.angle = Math.atan2(game.drone.vy, game.drone.vx);
    }

    // Clamp drone within 650u tether radius from player
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const dx = game.drone.x - px;
    const dy = game.drone.y - py;
    const dist = Math.hypot(dx, dy);
    if (dist > 650) {
      const scale = 650 / dist;
      game.drone.x = px + dx * scale;
      game.drone.y = py + dy * scale;
    }
  }

  function getHouseRepairSpots() {
    if (World && Array.isArray(World.repairSpots)) return World.repairSpots;
    if (World && Array.isArray(World.houseRepairs)) return World.houseRepairs;
    return [];
  }

  function findNearbyPhase2Interaction(p) {
    if (!p || !p.alive) return null;
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;

    // 1. Scuba / Treasure Dive Sites (within 90u — available while swimming OR aboard a boat/jetski/watercraft)
    const canDiveHere = (!p.vehicle) || isWatercraftVehicle(p.vehicle);
    if (canDiveHere && World && Array.isArray(World.diveSites)) {
      let bestSite = null;
      let bestD = 90;
      for (let i = 0; i < World.diveSites.length; i++) {
        const s = World.diveSites[i];
        if (!s || s.dived) continue;
        const d = Math.hypot(s.x - px, s.y - py);
        if (d <= bestD) {
          bestD = d;
          bestSite = s;
        }
      }
      if (bestSite) {
        return { kind: 'dive', target: bestSite, label: `Dive at ${bestSite.name || 'Sunken Wreck'} (+$2,500)` };
      }
    }

    // 2. Jason's House Repair Spots (within 75u, on foot)
    if (!p.vehicle) {
      const spots = getHouseRepairSpots();
      let bestSpot = null;
      let bestD = 75;
      for (let i = 0; i < spots.length; i++) {
        const sp = spots[i];
        if (!sp || sp.repaired) continue;
        const d = Math.hypot(sp.x - px, sp.y - py);
        if (d <= bestD) {
          bestD = d;
          bestSpot = sp;
        }
      }
      if (bestSpot) {
        return { kind: 'repair', target: bestSpot, label: `${bestSpot.label || 'Repair House Spot'}` };
      }
    }

    // 3. Gang Hideouts (within 85u, uncleared)
    if (World && Array.isArray(World.gangHideouts)) {
      let bestHideout = null;
      let bestD = 85;
      for (let i = 0; i < World.gangHideouts.length; i++) {
        const gh = World.gangHideouts[i];
        if (!gh || gh.cleared) continue;
        const d = Math.hypot(gh.x - px, gh.y - py);
        if (d <= bestD) {
          bestD = d;
          bestHideout = gh;
        }
      }
      if (bestHideout) {
        return { kind: 'hideout', target: bestHideout, label: `Raid ${bestHideout.name || 'Gang Hideout'}` };
      }
    }

    // 4. Named Story Cast NPCs (within 65u, on foot)
    if (!p.vehicle && Array.isArray(game.npcs)) {
      let bestNpc = null;
      let bestD = 65;
      for (let i = 0; i < game.npcs.length; i++) {
        const n = game.npcs[i];
        if (!n || !n.alive || !n.storyRole) continue;
        const d = Math.hypot(n.x - px, n.y - py);
        if (d <= bestD) {
          bestD = d;
          bestNpc = n;
        }
      }
      if (bestNpc) {
        return { kind: 'story_npc', target: bestNpc, label: `Talk to ${bestNpc.storyName || bestNpc.displayName}` };
      }
    }

    return null;
  }

  function tryPhase2Interaction() {
    const p = game.player;
    const found = findNearbyPhase2Interaction(p);
    if (!found) return false;

    if (found.kind === 'dive') {
      const site = found.target;
      site.dived = true;
      if (Audio && typeof Audio.playSplash === 'function') Audio.playSplash();
      spawnWaterSplashParticles(site.x, site.y, 1.25);
      game.cash += 2500;
      saveCash(game.cash);
      if (Combat && typeof Combat.spawnPopup === 'function') {
        Combat.spawnPopup(site.x, site.y, 26, 'TREASURE RECOVERED! +$2,500', '#2ee6d6', 1.6);
      }
      showMapToast(`TREASURE RECOVERED! +$2,500 (${site.name || 'Keys Wreck'})`);
      syncHUD();
      return true;
    }

    if (found.kind === 'repair') {
      const spot = found.target;
      spot.repaired = true;
      if (Audio && typeof Audio.playRepairHammer === 'function') Audio.playRepairHammer();
      const spots = getHouseRepairSpots();
      const total = Math.max(5, spots.length);
      const done = spots.filter((s) => s && s.repaired).length;
      game.houseRepairsDone = done;
      if (done >= 5) {
        game.cash += 1000;
        saveCash(game.cash);
        if (Missions && Array.isArray(Missions.SIDE_STRANDS)) {
          const s22 = Missions.SIDE_STRANDS.find((s) => s.id === 's22_jasons_house_repairs');
          if (s22) s22.completed = true;
        }
        if (Combat && typeof Combat.spawnPopup === 'function') {
          Combat.spawnPopup(spot.x, spot.y, 32, 'HOUSE REPAIRED! +$1,000', '#22c55e', 1.7);
        }
        showMapToast('HOUSE REPAIRED! +$1,000 (5/5)');
      } else {
        if (Combat && typeof Combat.spawnPopup === 'function') {
          Combat.spawnPopup(spot.x, spot.y, 26, `REPAIRED (${done}/${total})`, '#facc15', 1.25);
        }
        showMapToast(`${spot.label || 'House Repair'} complete (${done}/${total})`);
      }
      syncHUD();
      return true;
    }

    if (found.kind === 'hideout') {
      const gh = found.target;
      gh.cleared = true;
      const reward = gh.reward || 1500;
      game.cash += reward;
      saveCash(game.cash);
      if (Audio && typeof Audio.playMissionComplete === 'function') Audio.playMissionComplete();
      if (Combat && typeof Combat.spawnPopup === 'function') {
        Combat.spawnPopup(gh.x, gh.y, 32, `HIDEOUT CLEARED! +$${reward.toLocaleString()}`, '#f97316', 1.6);
      }
      showMapToast(`${gh.name || 'Gang Hideout'} CLEARED! +$${reward.toLocaleString()}`);
      syncHUD();
      return true;
    }

    if (found.kind === 'story_npc') {
      const npc = found.target;
      const line = npc.greeting || `Hey there, welcome to Leonida.`;
      const role = npc.voiceRole || 'brian';
      if (typeof npc.say === 'function') {
        npc.say(line, 4.0, { force: true, forceSpeak: true, voiceRole: role, priority: 3 });
      } else if (Audio && typeof Audio.speakLine === 'function') {
        Audio.speakLine(line, role, { priority: 3 });
      }
      if (Missions && typeof Missions.setSubtitle === 'function') {
        Missions.setSubtitle(`${npc.storyName || npc.displayName}: "${line}"`, 4.5);
      }
      showMapToast(`${npc.storyName || npc.displayName}`);
      return true;
    }

    return false;
  }

  function tryUseWorldService() {
    const p = game.player;
    if (!p || !p.alive || game.paused || game.shopOpen || game.mapOpen || game.wheelOpen) return false;
    const svc = findNearbyWorldService(p);
    if (!svc) return false;

    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const pz = (p.vehicle ? p.vehicle.z : p.z) || 0;

    if (svc.type === 'spray') {
      const v = p.vehicle;
      if (!v || v.destroyed) return false;
      if (game.cash < svc.cost) {
        if (Combat.spawnPopup) Combat.spawnPopup(px, py, pz + 32, `NEED $${svc.cost}`, '#ff4b5c', 1.2);
        if (Missions.setSubtitle) Missions.setSubtitle(`New Wave Customs: "You're short — respray & heat wipe costs $${svc.cost}."`, 3.2);
        return true;
      }
      game.cash -= svc.cost;
      if (typeof v.repair === 'function') {
        v.repair();
      } else {
        v.hp = v.maxHp || 100;
        v.burning = false;
        v.tirePopped = false;
        if (v.damageState !== undefined) v.damageState = 'PRISTINE';
      }
      v.angularVel = 0;
      const choices = RESPRAY_COLORS.filter((c) => c.toLowerCase() !== String(v.color || '').toLowerCase());
      v.color = choices[Math.floor(Math.random() * choices.length)] || '#2ee6d6';
      if (Combat.clearWanted) Combat.clearWanted();
      if (Audio.playCash) Audio.playCash();
      if (Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 14, v.color, 20, 110);
      if (Combat.spawnPopup) Combat.spawnPopup(px, py, pz + 34, 'RESPRAYED • HEAT CLEARED!', '#2ee6d6', 1.5);
      if (Missions.setSubtitle) Missions.setSubtitle('New Wave Customs: "Fresh coat, 100% body work, and LPD lost your plates! (-$300)"', 4.0);
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    if (svc.type === 'ammu') {
      toggleGunShop(true);
      return true;
    }

    if (svc.type === 'diner' || svc.type === 'clinic') {
      const maxHp = p.maxHp || 100;
      if (p.hp >= maxHp) {
        if (Combat.spawnPopup) Combat.spawnPopup(px, py, pz + 32, 'HEALTH FULL', '#8cf052', 1.1);
        return true;
      }
      if (game.cash < svc.cost) {
        if (Combat.spawnPopup) Combat.spawnPopup(px, py, pz + 32, `NEED $${svc.cost}`, '#ff4b5c', 1.2);
        if (Missions.setSubtitle) Missions.setSubtitle(`${svc.name}: "Service costs $${svc.cost}."`, 3.0);
        return true;
      }
      game.cash -= svc.cost;
      p.hp = maxHp;
      if (Audio.playCash) Audio.playCash();
      if (Combat.spawnParticles) Combat.spawnParticles(px, py, pz + 16, '#8cf052', 14, 80);
      if (Combat.spawnPopup) Combat.spawnPopup(px, py, pz + 34, 'HEALED 100% HP!', '#8cf052', 1.4);
      if (Missions.setSubtitle) {
        const msg = svc.type === 'clinic'
          ? 'Leonida Clinic: "Patched you right up — back to 100% HP! (-$150)"'
          : `${svc.name}: "Hot Cuban cafecito & burger — you're back to 100% HP! (-$150)"`;
        Missions.setSubtitle(msg, 3.8);
      }
      saveCash(game.cash);
      syncHUD();
      return true;
    }

    return false;
  }

  function handleBusted() {
    const p = game.player;
    if (!p || game.busted || !p.alive) return;
    game.busted = true;
    p.alive = false;
    p.inCover = false;
    p.peeking = false;
    p.vx = 0;
    p.vy = 0;
    if (p.vehicle) {
      p.vehicle.driver = null;
      p.vehicle = null;
    }
    if (Audio.updateEngineSound) Audio.updateEngineSound(0, false, null, 0);
    if (Audio.playBusted) Audio.playBusted();
    showBanner('BUSTED', 'Bail -$500', true);
  }

  function respawnPlayer() {
    const wasBusted = !!game.busted;
    game.busted = false;
    game.timeScale = 1.0;
    game.slowMoActive = false;
    if (Audio.setSlowMo) Audio.setSlowMo(false);
    hideBanner();
    Combat.clearWanted();
    Missions.resetToFreeRoam(game.npcs, game.vehicles);
    game.cash = Math.max(0, game.cash - 500);
    wastedAudioPlayed = false;
    stuntAirtime = 0;
    game.player.alive = true;
    game.player.hp = 100;
    game.player.armor = 50;
    game.player.vehicle = null;
    game.coffeeBoostTimer = 0;
    game.player.inCover = false;
    game.player.peeking = false;
    game.player.vx = 0;
    game.player.vy = 0;
    game.player.z = 0;
    game.player.moveSpeedNorm = 0;
    game.player.punchAnimTimer = 0;
    game.player.dodgeTimer = 0;
    game.player.aimHoldTimer = 0;
    game.player.facingAngle = game.player.angle;
    game.player.moveAngle = game.player.angle;
    game.player.recoilKick = 0;

    if (wasBusted) {
      const safeLpd = getSafeLandSpawn(LPD_RESPAWN_X, LPD_RESPAWN_Y);
      const pos = World.resolveMovement(safeLpd.x, safeLpd.y, game.player.radius, false);
      game.player.x = pos.x;
      game.player.y = pos.y;
    } else {
      const safeClinic = getSafeLandSpawn(CLINIC_RESPAWN_X, CLINIC_RESPAWN_Y);
      const pos = World.resolveMovement(safeClinic.x, safeClinic.y, game.player.radius, false);
      game.player.x = pos.x;
      game.player.y = pos.y;
    }
    game.player.z = typeof World.getElevation === 'function' ? World.getElevation(game.player.x, game.player.y, 0) : 0;
    game.camera.x = game.player.x;
    game.camera.y = game.player.y;
    game.camera.leadX = 0;
    game.camera.leadY = 0;
    syncHUD();
  }

  function updatePlayer(dt, rawDt) {
    const p = game.player;
    const aimDt = typeof rawDt === 'number' ? rawDt : dt;
    if (!p.alive) {
      checkPlayerWasted();
      return;
    }
    game.player.equippedWeaponId = Combat.getWeapon().id;
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - (p.shootdodging ? (dt * 0.35 + aimDt * 0.65) : dt));
    if (game.coffeeBoostTimer > 0) game.coffeeBoostTimer = Math.max(0, game.coffeeBoostTimer - dt);
    if ((p.recoilKick || 0) > 0) p.recoilKick = Math.max(0, p.recoilKick - dt * 7.5);
    if (p.updateCombatTimers) p.updateCombatTimers(dt);
    if (typeof p.say !== 'function' && p.speechTimer > 0) {
      p.speechTimer = Math.max(0, p.speechTimer - dt);
      if (p.speechTimer <= 0) p.speechText = '';
    }
    if (Audio && typeof Audio.setMusicContext === 'function') {
      Audio.setMusicContext(Boolean(p.vehicle));
    }

    const up = keys.KeyW || keys.ArrowUp;
    const down = keys.KeyS || keys.ArrowDown;
    const left = keys.KeyA || keys.ArrowLeft;
    const right = keys.KeyD || keys.ArrowRight;
    const space = keys.Space;
    const firing = mouse.down || touchFireDown;

    // World-space mouse aim compensated for player elevation plane (works on foot and for drive-by shooting)
    const aimZ = p.vehicle ? (p.vehicle.z || 0) : (p.z || 0);
    const worldAim = Iso.screenToWorld(
      mouse.x, mouse.y + aimZ * 1.15 * game.camera.zoom,
      game.camera.x, game.camera.y,
      canvas.clientWidth * 0.5, canvas.clientHeight * 0.5,
      game.camera.zoom
    );

    let currentThrottle = 0;

    if (game.drone && game.drone.active) {
      updateSpyDrone(dt);
    } else if (p.vehicle) {
      p.inCover = false;
      p.peeking = false;
      let throttle = (up ? 1 : 0) - (down ? 1 : 0);
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      const joyMag = Math.hypot(joy.dx, joy.dy);
      if (joy.active && joyMag > 0.14) {
        const wx = joy.dx / 0.866 + joy.dy / 0.5;
        const wy = joy.dy / 0.5 - joy.dx / 0.866;
        const desiredAngle = Math.atan2(wy, wx);
        const diff = normalizeAngle(desiredAngle - p.vehicle.angle);
        const absDiff = Math.abs(diff);
        const forwardSpeed = (p.vehicle.vx || 0) * Math.cos(p.vehicle.angle) + (p.vehicle.vy || 0) * Math.sin(p.vehicle.angle);
        const pullingOpposite = absDiff > Math.PI * 0.72;
        if (pullingOpposite) {
          if (forwardSpeed > 25) {
            p.vehicle._joyReversing = false;
            throttle = -0.85;
            steer = 0;
          } else {
            p.vehicle._joyReversing = true;
            const rearDiff = normalizeAngle(desiredAngle - (p.vehicle.angle + Math.PI));
            throttle = -Math.min(1, joyMag);
            steer = Math.max(-1, Math.min(1, -rearDiff * 2.3));
          }
        } else if (p.vehicle._joyReversing && absDiff > Math.PI * 0.58 && forwardSpeed <= 10) {
          const rearDiff = normalizeAngle(desiredAngle - (p.vehicle.angle + Math.PI));
          throttle = -Math.min(1, joyMag);
          steer = Math.max(-1, Math.min(1, -rearDiff * 2.3));
        } else {
          p.vehicle._joyReversing = false;
          throttle = Math.min(1, joyMag);
          steer = Math.max(-1, Math.min(1, diff * 2.3));
        }
      } else {
        p.vehicle._joyReversing = false;
      }
      throttle = Math.max(-1, Math.min(1, throttle));
      steer = Math.max(-1, Math.min(1, steer));
      currentThrottle = throttle;

      p.vehicle.updatePhysics(dt, throttle, steer, !!space, Combat);

      // Airtime Stunt Jump detector (> 0.85s ground-vehicle airtime -> $500-$1,500 bonus) + landing suspension thud
      if (!p.vehicle.isSeaplane && !p.vehicle.destroyed) {
        if (p.vehicle.airborne) {
          stuntAirtime += dt;
        } else if (stuntAirtime > 0) {
          if (stuntAirtime > 0.14 && !isWatercraftVehicle(p.vehicle) && Audio && typeof Audio.playSuspBounce === 'function') {
            Audio.playSuspBounce(Math.min(1.15, 0.55 + stuntAirtime * 0.55));
          }
          if (stuntAirtime > 0.85) {
            const bonus = Math.min(1500, Math.round((500 + (stuntAirtime - 0.85) * 900) / 50) * 50);
            game.cash += bonus;
            saveCash(game.cash);
            if (Combat && typeof Combat.spawnPopup === 'function') {
              Combat.spawnPopup(p.vehicle.x, p.vehicle.y, (p.vehicle.z || 0) + 38, `INSANE STUNT BONUS! +$${bonus.toLocaleString()}`, '#ffcf4d', 1.6);
            }
            if (Audio && typeof Audio.playPickup === 'function') {
              Audio.playPickup();
            }
          }
          stuntAirtime = 0;
        }
      } else {
        stuntAirtime = 0;
      }

      // Drive-by shooting from vehicle
      if (firing && !game.wheelOpen && !p.vehicle.isSeaplane) {
        let aimAng;
        if (touchFireDown && !mouse.down) {
          const rawTouchAng = touchFireAim.active ? touchFireAim.angle : p.vehicle.angle;
          const assist = getAimAssist(p, rawTouchAng, !touchFireAim.active);
          aimAng = assist ? assist.angle : rawTouchAng;
        } else {
          const rawAim = Math.atan2(worldAim.y - p.vehicle.y, worldAim.x - p.vehicle.x);
          const assist = (!mouse.moved && !mouse.down) ? getAimAssist(p, rawAim, false) : null;
          aimAng = assist ? assist.angle : rawAim;
        }
        if (firePlayerWithPerk(p, aimAng)) {
          p.recoilKick = 1.0;
        }
      }

      // Run over hostile / civilian NPCs at high speed
      const spd = p.vehicle.getSpeed();
      if (spd > 70 && !p.vehicle.isSeaplane) {
        for (let i = 0; i < game.npcs.length; i++) {
          const n = game.npcs[i];
          if (!n.alive || n.vehicle) continue;
          if (Math.hypot(n.x - p.vehicle.x, n.y - p.vehicle.y) < p.vehicle.radius + n.radius) {
            const killed = n.damage(spd * 0.7, true);
            Combat.spawnParticles(n.x, n.y, 10, '#ff4b5c', 6, 95);
            if (killed) {
              Combat.addHeat(n.role === 'police' || n.role === 'swat' ? 90 : 40);
              game.cash += n.cashDrop;
            }
          }
        }
      }
    } else if (p.dodgeTimer > 0) {
      p.inCover = false;
      p.peeking = false;
      // Active combat dodge roll dash with smooth velocity taper & ground-synced animation
      if (typeof p.dodgeAngle === 'number') p.moveAngle = p.dodgeAngle;
      if (p.stepDodge) {
        p.stepDodge(dt);
      } else {
        const prevX = p.x;
        const prevY = p.y;
        const dashSpeed = 240;
        p.vx = Math.cos(p.dodgeAngle) * dashSpeed;
        p.vy = Math.sin(p.dodgeAngle) * dashSpeed;
        const dodgeRes = World.resolveMovement(p.x + p.vx * dt, p.y + p.vy * dt, p.radius, { allowWater: true, prevX, prevY, currentZ: p.z || 0 });
        p.x = dodgeRes.x;
        p.y = dodgeRes.y;
        if (p.updateAnimationState) {
          p.updateAnimationState(dt, Math.hypot(p.x - prevX, p.y - prevY));
        }
      }
      // Mid-air Shootdodge aiming & firing (responsive aim using unscaled aimDt)
      if (p.shootdodging) {
        const joyMag = joy.active ? Math.hypot(joy.dx, joy.dy) : 0;
        const usingTouchAim = (touchFireDown || joyMag > 0.14) && !mouse.down;
        let targetAim = p.angle;
        if (usingTouchAim) {
          let rawAim = p.angle;
          if (touchFireAim.active) {
            rawAim = touchFireAim.angle;
          } else if (joyMag > 0.14) {
            const jwx = joy.dx + joy.dy;
            const jwy = joy.dy - joy.dx;
            rawAim = Math.atan2(jwy, jwx);
          }
          const assist = getAimAssist(p, rawAim, !touchFireAim.active);
          targetAim = assist ? assist.angle : rawAim;
        } else {
          const rawAim = Math.atan2(worldAim.y - p.y, worldAim.x - p.x);
          const assist = (!mouse.moved && !mouse.down) ? getAimAssist(p, rawAim, false) : null;
          targetAim = assist ? assist.angle : rawAim;
        }
        const aimAlpha = 1 - Math.exp(-26 * Math.max(0, aimDt));
        p.angle = lerpAngle(p.angle, targetAim, aimAlpha);
        p.facingAngle = p.angle;
        if (firing && !game.wheelOpen) {
          const fired = firePlayerWithPerk(p, p.angle);
          if (fired) {
            p.aimHoldTimer = 0.45;
            p.recoilKick = 1.0;
          }
        }
      }
    } else {
      // On-foot isometric 360-degree directional movement (WASD/Arrows + analog joystick)
      const { ix, iy, mag } = getCombinedMoveInput();

      // Tactical cover peek-to-fire and movement exit
      if (p.inCover) {
        if (mag > 0.22) {
          p.inCover = false;
          p.peeking = false;
        } else {
          p.peeking = (mouse.down || touchFireDown) && !game.wheelOpen;
        }
      } else {
        p.peeking = false;
      }

      const wasSwimming = !!p.isSwimming;
      const swimSpeedMult = wasSwimming ? 0.72 : 1.0;
      const maxJogSpeed = (p.runSpeed || 132) * (game.coffeeBoostTimer > 0 ? 1.22 : 1.0) * swimSpeedMult;
      const hasInput = !p.inCover && mag > 0.08;
      let targetVx = 0;
      let targetVy = 0;
      let moveAngle = p.facingAngle !== undefined ? p.facingAngle : p.angle;

      if (hasInput) {
        const wx = ix + iy;
        const wy = iy - ix;
        const len = Math.hypot(wx, wy) || 1;
        const moveSpd = maxJogSpeed * mag;
        targetVx = (wx / len) * moveSpd;
        targetVy = (wy / len) * moveSpd;
        moveAngle = Math.atan2(targetVy, targetVx);
      }

      // Crisp acceleration/deceleration smoothing (fluid drag in water, snappy on land)
      const curSpd = Math.hypot(p.vx, p.vy);
      const reversing = hasInput && curSpd > 15 && (p.vx * targetVx + p.vy * targetVy) < 0;
      const velRate = wasSwimming ? (hasInput ? 9 : 7) : (hasInput ? (reversing ? 21 : 16) : 19);
      const velAlpha = 1 - Math.exp(-velRate * Math.max(0, dt));
      p.vx += (targetVx - p.vx) * velAlpha;
      p.vy += (targetVy - p.vy) * velAlpha;

      if (!hasInput && Math.hypot(p.vx, p.vy) < 1.5) {
        p.vx = 0;
        p.vy = 0;
      }

      const prevX = p.x;
      const prevY = p.y;
      if (Math.hypot(p.vx, p.vy) > 0.01) {
        const res = World.resolveMovement(p.x + p.vx * dt, p.y + p.vy * dt, p.radius, { allowWater: true, prevX, prevY, currentZ: p.z || 0 });
        p.x = res.x;
        p.y = res.y;
      }
      const moveX = hasInput ? targetVx : p.vx;
      const moveY = hasInput ? targetVy : p.vy;
      if (Math.hypot(moveX, moveY) > 6) {
        p.moveAngle = Math.atan2(moveY, moveX);
      } else {
        p.moveAngle = p.angle;
      }
      const distMoved = Math.hypot(p.x - prevX, p.y - prevY);
      const nowInWater = !!(World && typeof World.isWater === 'function' && World.isWater(p.x, p.y) && (p.z || 0) <= 4);
      p.isSwimming = nowInWater;
      if (p.isSwimming) {
        p.z = 0;
        p.inCover = false;
        p.peeking = false;
        p.swimPhase = ((p.swimPhase || 0) + dt * (distMoved > 0.35 ? 6.5 : 2.2)) % (Math.PI * 2);
        if (!wasSwimming) {
          if (Audio && typeof Audio.playSplash === 'function') Audio.playSplash();
          spawnWaterSplashParticles(p.x, p.y, 1.0);
          swimStrokeTimer = 0.28;
        } else if (distMoved > 0.4 || Math.hypot(p.vx, p.vy) > 18) {
          swimStrokeTimer -= dt;
          if (swimStrokeTimer <= 0) {
            if (Audio && typeof Audio.playSwimStroke === 'function') Audio.playSwimStroke();
            if (Combat && typeof Combat.spawnParticles === 'function') {
              Combat.spawnParticles(p.x, p.y, 3, '#bae6fd', 3, 30);
            }
            swimStrokeTimer = 0.55;
          }
        } else {
          swimStrokeTimer = Math.min(swimStrokeTimer, 0.22);
        }
      } else {
        swimStrokeTimer = 0;
      }
      if (p.updateAnimationState) {
        p.updateAnimationState(dt, distMoved);
      }

      // Smooth aim rotation + smart aim assist + directional facing alignment
      const joyMag = joy.active ? Math.hypot(joy.dx, joy.dy) : 0;
      const usingTouchAim = (touchFireDown || joyMag > 0.14) && !mouse.down;
      const autoAimOn = game.autoAimEnabled !== false;
      let targetAim = p.angle;
      let hasAssist = false;

      if (usingTouchAim) {
        let rawAim = p.angle;
        if (touchFireAim.active) {
          rawAim = touchFireAim.angle;
        } else if (joyMag > 0.14) {
          const jwx = joy.dx + joy.dy;
          const jwy = joy.dy - joy.dx;
          rawAim = Math.atan2(jwy, jwx);
        }
        const assist = autoAimOn ? getAimAssist(p, rawAim, !touchFireAim.active) : null;
        if (assist) {
          targetAim = assist.angle;
          hasAssist = true;
        } else {
          targetAim = rawAim;
          if (!autoAimOn && Combat && Combat.state) Combat.state.assistTarget = null;
        }
      } else {
        const hasPointerAim = Boolean(mouse.moved || mouse.down);
        const rawAim = hasPointerAim ? Math.atan2(worldAim.y - p.y, worldAim.x - p.x) : p.angle;
        const allowAutoAssist = autoAimOn && !hasPointerAim;
        const assist = allowAutoAssist ? getAimAssist(p, rawAim, true) : null;
        if (assist) {
          targetAim = assist.angle;
          hasAssist = true;
        } else {
          targetAim = rawAim;
          if (Combat && Combat.state && (!autoAimOn || hasPointerAim)) {
            Combat.state.assistTarget = null;
          }
        }
      }

      const activeAim = firing || (p.aimHoldTimer > 0) || hasAssist;
      const aimAlpha = 1 - Math.exp(-(activeAim ? 26 : 16) * Math.max(0, aimDt));
      p.angle = lerpAngle(p.angle, targetAim, aimAlpha);

      let targetFacing = p.angle;
      if (!activeAim && hasInput) {
        targetFacing = usingTouchAim ? moveAngle : lerpAngle(moveAngle, targetAim, 0.32);
      }
      const faceRate = activeAim ? 20 : (hasInput ? 11 : 9);
      const faceAlpha = 1 - Math.exp(-faceRate * Math.max(0, aimDt));
      p.facingAngle = lerpAngle(p.facingAngle !== undefined ? p.facingAngle : p.angle, targetFacing, faceAlpha);

      if (firing && !game.wheelOpen) {
        const fired = firePlayerWithPerk(p, p.angle);
        if (fired) {
          p.aimHoldTimer = 0.45;
          p.recoilKick = 1.0;
          const w = Combat.getWeapon();
          if (w && w.melee && p.startPunch) {
            const executedStep = Combat.state ? ((Combat.state.meleeComboStep + 2) % 3) : 0;
            p.startPunch(executedStep);
          }
        }
      }
    }

    if (Audio.updateEngineSound) {
      if (p.vehicle && !p.vehicle.destroyed) {
        const v = p.vehicle;
        Audio.updateEngineSound(v.getSpeed(), !!v.isSeaplane, v.type, currentThrottle);
      } else {
        Audio.updateEngineSound(0, false, null, 0);
      }
    }

    checkPlayerWasted();
  }

  function syncSubtitleBar() {
    const subBar = dom('subtitle-bar');
    if (!subBar) return;
    const subText = (Missions.state && Missions.state.subtitle) ? Missions.state.subtitle : '';
    if (subText && subText !== lastSpokenSubtitle) {
      const isVoiceOn = (Audio && typeof Audio.isVoiceEnabled === 'function') ? Audio.isVoiceEnabled() : voiceEnabled;
      if (!isVoiceOn || !Audio || typeof Audio.speak !== 'function') {
        lastSpokenSubtitle = subText;
      } else {
        const lowerSub = subText.toLowerCase();
        let speakerRole = 'brian';
        if (lowerSub.startsWith('jason:')) speakerRole = 'jason';
        else if (lowerSub.startsWith('lucia:')) speakerRole = 'lucia';
        else if (lowerSub.startsWith('brian:')) speakerRole = 'brian';
        else if (lowerSub.startsWith('cal:')) speakerRole = 'cal';
        else if (lowerSub.startsWith('donnie:')) speakerRole = 'donnie';
        else if (lowerSub.startsWith('moses:')) speakerRole = 'moses';
        else if (lowerSub.startsWith('boobie:')) speakerRole = 'boobie';
        else if (lowerSub.startsWith("dre'quan:") || lowerSub.startsWith('drequan:')) speakerRole = 'drequan';
        else if (lowerSub.startsWith('real dimez:') || lowerSub.startsWith('dimez:')) speakerRole = 'dimez';
        else if (lowerSub.startsWith('raul:')) speakerRole = 'raul';
        else if (lowerSub.startsWith('abe:')) speakerRole = 'abe';
        else if (lowerSub.startsWith('vinny') || lowerSub.startsWith('cartel') || lowerSub.startsWith('deadbeat')) speakerRole = 'cartel';
        else if (lowerSub.startsWith('lpd') || lowerSub.startsWith('dispatch')) speakerRole = 'police';
        const spokenText = subText
          .replace(/^[^:]{1,28}:\s*/, '')
          .replace(/\s*—.*$/, '')
          .replace(/\s*\([^)]*\)/g, '')
          .replace(/^["'“”]+|["'“”]+$/g, '')
          .trim();
        if (!spokenText) {
          lastSpokenSubtitle = subText;
        } else if (Audio.speak(spokenText, speakerRole, { priority: 3 }) === true) {
          lastSpokenSubtitle = subText;
        }
      }
    } else if (!subText) {
      lastSpokenSubtitle = '';
    }
    if (subText === lastSubtitle) return;
    lastSubtitle = subText;

    if (!subText) {
      subBar.textContent = '';
      subBar.classList.add('hidden');
      return;
    }

    subBar.textContent = '';
    const colonIdx = subText.indexOf(':');
    if (colonIdx > 0 && colonIdx < 24) {
      const speakerSpan = document.createElement('span');
      speakerSpan.className = 'speaker';
      speakerSpan.textContent = subText.slice(0, colonIdx + 1);
      subBar.appendChild(speakerSpan);
      subBar.appendChild(document.createTextNode(subText.slice(colonIdx + 1)));
    } else {
      subBar.textContent = subText;
    }
    subBar.classList.remove('hidden');
  }

  function syncHUD() {
    const p = game.player;
    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;

    const baseDistrict = World.getDistrict(px, py);
    maybeCommentOnDistrict(baseDistrict);
    let locationLabel = baseDistrict;
    if (World && typeof World.getInteriorAt === 'function') {
      const interior = World.getInteriorAt(px, py);
      if (interior && interior.name) {
        if (interior.kind === 'mall') {
          locationLabel = interior.name + ((p.z || 0) > 14 ? ' · 2F Mezzanine' : ' · 1F Atrium');
        } else {
          locationLabel = interior.name;
        }
      }
    }
    dom('district-name').textContent = locationLabel;

    const mins = Math.floor(game.timeOfDay) % 1440;
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const clockEl = dom('clock-display');
    if (clockEl) clockEl.textContent = `${hh}:${mm}`;
    syncWeatherBadge();
    updateCompass(p);

    saveCash(game.cash);
    dom('cash-display').textContent = '$' + game.cash.toLocaleString();
    const maxHpVal = p.maxHp || 100;
    const maxArmorVal = p.maxArmor || 100;
    dom('hp-fill').style.width = Math.min(100, Math.max(0, (p.hp / maxHpVal) * 100)) + '%';
    dom('armor-fill').style.width = Math.min(100, Math.max(0, ((p.armor || 0) / maxArmorVal) * 100)) + '%';

    const w = Combat.getWeapon();
    game.player.equippedWeaponId = w.id;
    const hudSprite = dom('hud-weapon-sprite');
    if (hudSprite && w.id !== lastHudWeaponId) {
      hudSprite.innerHTML = getWeaponSvg(w);
      lastHudWeaponId = w.id;
    }
    dom('hud-weapon-name').textContent = w.name;

    // Weapon ammo / reload readout & Active Reload empowered glow / badge
    const ammoInfo = Combat.getAmmoInfo ? Combat.getAmmoInfo() : null;
    const isEmpowered = Boolean(ammoInfo && ammoInfo.empowered);
    const empShots = (Combat && Combat.state && typeof Combat.state.empoweredShots === 'number')
      ? Combat.state.empoweredShots
      : 0;
    const weaponHudBtn = dom('weapon-hud-btn');
    if (weaponHudBtn) {
      weaponHudBtn.classList.toggle('empowered', isEmpowered);
      weaponHudBtn.dataset.empoweredShots = isEmpowered
        ? (empShots > 0 ? `EMP ${empShots}` : 'EMP')
        : '';
    }
    const ammoEl = dom('hud-weapon-ammo');
    if (ammoEl) {
      let ammoText = w.melee ? 'MELEE' : '∞';
      let isReloading = false;
      if (ammoInfo) {
        isReloading = !!ammoInfo.reloading;
        if (ammoInfo.melee || w.melee) {
          ammoText = 'MELEE';
        } else if (isReloading) {
          ammoText = 'RELOADING...';
        } else if (typeof ammoInfo.label === 'string') {
          ammoText = ammoInfo.label;
        } else {
          const cur = ammoInfo.current !== undefined ? ammoInfo.current : (ammoInfo.ammo !== undefined ? ammoInfo.ammo : ammoInfo.clip);
          const max = ammoInfo.max !== undefined ? ammoInfo.max : (ammoInfo.magSize !== undefined ? ammoInfo.magSize : ammoInfo.maxClip);
          if (typeof cur === 'number' && typeof max === 'number') {
            ammoText = `${cur} / ${max}`;
          }
        }
      }
      ammoEl.textContent = ammoText;
      ammoEl.classList.toggle('reloading', isReloading);
      ammoEl.classList.toggle('empowered', isEmpowered);
    }

    // Active Reload mobile button sweet-spot pulse & jammed flash
    const touchReloadBtn = dom('touch-reload');
    if (touchReloadBtn) {
      const win = (ammoInfo && Array.isArray(ammoInfo.activeReloadWindow) && ammoInfo.activeReloadWindow.length >= 2)
        ? ammoInfo.activeReloadWindow
        : [0.46, 0.74];
      const isReloadingNow = Boolean(ammoInfo && ammoInfo.reloading);
      const reloadProgress = (ammoInfo && typeof ammoInfo.progress === 'number') ? ammoInfo.progress : 0;
      const isJammed = Boolean(isReloadingNow && ammoInfo && ammoInfo.activeReloadAttempted);
      const inSweetSpot = Boolean(
        isReloadingNow && !isJammed && reloadProgress >= win[0] && reloadProgress <= win[1]
      );
      touchReloadBtn.classList.toggle('sweet-spot', inSweetSpot);
      touchReloadBtn.classList.toggle('jammed', isJammed);
    }

    const touchControls = dom('touch-controls');
    if (touchControls) {
      touchControls.classList.toggle('in-vehicle', !!p.vehicle);
    }

    const touchCoverBtn = dom('touch-cover');
    if (touchCoverBtn) {
      touchCoverBtn.classList.toggle('active', !!p.inCover);
      touchCoverBtn.classList.toggle('hidden', !!p.vehicle || !!p.isSwimming);
    }

    // Total Overdose–inspired Style Combo, Loco Gauge & Rewind HUD
    const styleInfo = (Combat && typeof Combat.getStyleInfo === 'function') ? Combat.getStyleInfo() : null;
    const comboBox = dom('hud-combo-box');
    const comboCountEl = dom('hud-combo-count');
    const comboTagEl = dom('hud-combo-tag');
    const comboBarEl = dom('hud-combo-bar');
    const locoPill = dom('hud-loco-pill');
    const locoLabelEl = dom('hud-loco-label');
    const locoFillEl = dom('hud-loco-fill');
    const rewindPipEl = dom('hud-rewind-pip');
    const touchLocoBtn = dom('touch-loco');

    const comboCount = styleInfo ? (styleInfo.comboCount ?? styleInfo.combo ?? 0) : 0;
    const comboTag = styleInfo ? (styleInfo.comboLabel || styleInfo.lastStyleTag || styleInfo.label || '') : '';
    let comboFrac = 0;
    if (styleInfo) {
      if (typeof styleInfo.comboProgress === 'number') {
        comboFrac = styleInfo.comboProgress;
      } else if (typeof styleInfo.comboTimerFrac === 'number') {
        comboFrac = styleInfo.comboTimerFrac;
      } else if (typeof styleInfo.comboTimer === 'number') {
        const maxDur = styleInfo.comboDuration || styleInfo.maxComboTimer || 4.0;
        comboFrac = maxDur > 0 ? styleInfo.comboTimer / maxDur : 0;
      }
    }

    if (comboBox) {
      if (comboCount > 0) {
        comboBox.classList.remove('hidden');
        if (comboCountEl) comboCountEl.textContent = `×${comboCount} COMBO`;
        if (comboTagEl) comboTagEl.textContent = comboTag || 'STYLE KILL!';
        if (comboBarEl) comboBarEl.style.width = `${Math.max(0, Math.min(100, comboFrac * 100)).toFixed(1)}%`;
        if (comboCount > lastComboCount) {
          comboBox.classList.remove('pop');
          void comboBox.offsetWidth;
          comboBox.classList.add('pop');
        }
      } else {
        comboBox.classList.add('hidden');
        comboBox.classList.remove('pop');
      }
    }
    if (comboCount > lastComboCount && (comboCount === 3 || comboCount === 5 || comboCount === 8)) {
      const combatLine = pickDialogueLine(['player_combat', 'player_kill', 'player_action'], PLAYER_COMBAT_BARKS);
      if (combatLine) playerSay(combatLine, 2.2);
    }
    lastComboCount = comboCount;

    const locoMeter = styleInfo ? Math.max(0, Math.min(100, Number(styleInfo.locoMeter ?? styleInfo.loco ?? 0) || 0)) : 0;
    const rawLocoId = styleInfo ? String(styleInfo.activeLoco || styleInfo.nextLocoName || styleInfo.selectedLoco || styleInfo.locoMove || 'TORNADO') : 'TORNADO';
    const locoDisplayName = rawLocoId.replace(/_/g, ' ');
    const isLocoActive = Boolean(styleInfo && styleInfo.activeLoco);
    const isLocoReady = !isLocoActive && locoMeter >= 100;
    const rewinds = styleInfo ? Math.max(0, Math.floor(Number(styleInfo.rewinds ?? styleInfo.rewindTokens ?? 0) || 0)) : 0;

    if (locoPill) {
      locoPill.classList.toggle('ready', isLocoReady);
      locoPill.classList.toggle('active', isLocoActive);
      if (locoLabelEl) {
        if (isLocoActive) {
          locoLabelEl.textContent = `${locoDisplayName} ACTIVE`;
        } else if (isLocoReady) {
          locoLabelEl.textContent = `[X] ${locoDisplayName} READY!`;
        } else {
          locoLabelEl.textContent = `[X] ${locoDisplayName} ${Math.floor(locoMeter)}%`;
        }
      }
      if (locoFillEl) {
        const activeLocoProgress = typeof styleInfo.locoProgress === 'number'
          ? styleInfo.locoProgress
          : styleInfo.activeLocoFrac;
        const fillPct = isLocoActive && typeof activeLocoProgress === 'number'
          ? activeLocoProgress * 100
          : locoMeter;
        locoFillEl.style.width = `${Math.max(0, Math.min(100, fillPct)).toFixed(1)}%`;
      }
      if (rewindPipEl) {
        if (rewinds > 0) {
          rewindPipEl.textContent = `REWIND ×${rewinds}`;
          rewindPipEl.classList.remove('hidden');
        } else {
          rewindPipEl.classList.add('hidden');
        }
      }
    }

    if (touchLocoBtn) {
      touchLocoBtn.classList.toggle('ready', isLocoReady);
      touchLocoBtn.classList.toggle('active', isLocoActive);
      touchLocoBtn.classList.toggle('hidden', !!p.vehicle);
    }

    // Wanted stars & SEARCHING / evading flashing pulse state
    const wantedInfo = (Combat && typeof Combat.getWantedInfo === 'function') ? Combat.getWantedInfo() : null;
    const wantedLevel = (wantedInfo && typeof wantedInfo.level === 'number') ? wantedInfo.level : Combat.wantedLevel;
    const isSearching = Boolean(
      wantedLevel > 0 && (
        (wantedInfo && wantedInfo.phase === 'SEARCHING') ||
        (Combat.state && Combat.state.evading)
      )
    );
    const starsWrap = dom('wanted-stars');
    if (starsWrap) {
      const stars = starsWrap.querySelectorAll('.star');
      stars.forEach((s, i) => s.classList.toggle('active', i < wantedLevel));
      starsWrap.classList.toggle('flashing', wantedLevel > 0);
      starsWrap.classList.toggle('evading', isSearching);
      if (isSearching) {
        const pulseOpacity = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin((game.realTimeSec || game.nowSec || 0) * 9.5));
        starsWrap.style.opacity = pulseOpacity.toFixed(3);
      } else {
        starsWrap.style.opacity = '';
      }
    }

    // Mission HUD & GTA-style subtitle bar
    dom('mission-title').textContent = Missions.state.title;
    dom('mission-objective').textContent = Missions.state.objective;
    const m1Btn = dom('btn-m1');
    const m2Btn = dom('btn-m2');
    const m3Btn = dom('btn-m3');
    const m4Btn = dom('btn-m4');
    const m5Btn = dom('btn-m5');
    const activeMission = Missions.state.active;
    if (m1Btn) m1Btn.classList.toggle('active', activeMission === 'rent');
    if (m2Btn) m2Btn.classList.toggle('active', activeMission === 'mall');
    if (m3Btn) m3Btn.classList.toggle('active', activeMission === 'seaplane');
    if (m4Btn) m4Btn.classList.toggle('active', activeMission === 'heist' || activeMission === 'bank' || activeMission === 'bank_heist');
    if (m5Btn) m5Btn.classList.toggle('active', activeMission === 'raceway' || activeMission === 'race' || activeMission === 'raceway_finale');
    if (typeof Missions.getStoryProgress === 'function') {
      const prog = Missions.getStoryProgress();
      const isDone = (keysList) => {
        if (!prog) return false;
        const srcProg = prog.completed || prog;
        if (Array.isArray(srcProg)) return keysList.some((k) => srcProg.includes(k));
        if (srcProg instanceof Set) return keysList.some((k) => srcProg.has(k));
        return keysList.some((k) => !!srcProg[k]);
      };
      if (m1Btn) m1Btn.classList.toggle('completed', isDone(['rent', 'm1', 'ch1', 1]));
      if (m2Btn) m2Btn.classList.toggle('completed', isDone(['mall', 'galleria', 'm2', 'ch2', 2]));
      if (m3Btn) m3Btn.classList.toggle('completed', isDone(['seaplane', 'm3', 'ch3', 3]));
      if (m4Btn) m4Btn.classList.toggle('completed', isDone(['heist', 'bank', 'bank_heist', 'bankHeist', 'm4', 'ch4', 4]));
      if (m5Btn) m5Btn.classList.toggle('completed', isDone(['raceway', 'race', 'raceway_finale', 'racewayFinale', 'm5', 'ch5', 5]));
    }
    const cancelM = dom('btn-m-cancel');
    if (cancelM) cancelM.classList.toggle('hidden', !activeMission);
    const missionBoxEl = dom('hud-mission-box');
    if (missionBoxEl && activeMission !== lastActiveMissionState) {
      lastActiveMissionState = activeMission;
      missionBoxEl.classList.toggle('collapsed', !activeMission);
      const collapseBtnEl = dom('mission-collapse-btn');
      if (collapseBtnEl) {
        collapseBtnEl.setAttribute('aria-expanded', missionBoxEl.classList.contains('collapsed') ? 'false' : 'true');
      }
    }
    syncProtagonistUI();
    syncChoiceModal();
    syncSubtitleBar();

    // Mission Tension HUD: Countdown Timer, Bonus Challenge, Boss Health Bar & Mission End Rank
    const ms = Missions && Missions.state ? Missions.state : null;
    const isMissionRunning = Boolean(ms && ms.active);

    // 1) Mission Countdown Timer (#mission-timer)
    const timerEl = dom('mission-timer');
    const rawTimer = ms && typeof ms.timer === 'number' && Number.isFinite(ms.timer) ? ms.timer : null;
    if (isMissionRunning && rawTimer !== null && rawTimer >= 0) {
      const clampedSec = Math.max(0, Math.ceil(rawTimer));
      const mins = Math.floor(clampedSec / 60);
      const secs = clampedSec % 60;
      const formattedTime = String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
      if (timerEl) {
        timerEl.textContent = formattedTime;
        timerEl.classList.remove('hidden');
        timerEl.classList.toggle('urgent', rawTimer <= 15);
      }
      if (rawTimer <= 10 && rawTimer > 0) {
        const intSec = Math.ceil(rawTimer);
        if (intSec !== lastCountdownSec) {
          lastCountdownSec = intSec;
          if (Audio && typeof Audio.playCountdownTick === 'function') {
            Audio.playCountdownTick(rawTimer <= 5);
          }
        }
      } else if (rawTimer > 10) {
        lastCountdownSec = null;
      }
    } else {
      if (timerEl) {
        timerEl.classList.add('hidden');
        timerEl.classList.remove('urgent');
      }
      lastCountdownSec = null;
    }

    // 2) Mission Bonus Challenge (#mission-challenge)
    const challengeEl = dom('mission-challenge');
    if (challengeEl) {
      const ch = isMissionRunning && ms ? ms.challenge : null;
      const chTextRaw = typeof ch === 'string'
        ? ch.trim()
        : (ch && typeof ch === 'object' ? String(ch.text || ch.label || ch.desc || '').trim() : '');
      if (chTextRaw) {
        const displayCh = (chTextRaw.startsWith('★') || /^BONUS/i.test(chTextRaw))
          ? chTextRaw
          : ('★ BONUS: ' + chTextRaw);
        const isCompleted = Boolean(ch && typeof ch === 'object' && (ch.completed === true || ch.achieved === true || ch.status === 'completed'));
        const isFailed = Boolean(ch && typeof ch === 'object' && (ch.failed === true || ch.status === 'failed'));
        challengeEl.textContent = displayCh;
        challengeEl.classList.remove('hidden');
        challengeEl.classList.toggle('completed', isCompleted);
        challengeEl.classList.toggle('failed', !isCompleted && isFailed);
      } else {
        challengeEl.classList.add('hidden');
        challengeEl.classList.remove('completed', 'failed');
      }
    }

    // 3) Boss Health Bar (#boss-bar-wrap)
    const bossWrapEl = dom('boss-bar-wrap');
    const bossNameEl = dom('boss-name');
    const bossFillEl = dom('boss-hp-fill');
    const bossTextEl = dom('boss-hp-text');
    const boss = ms && ms.boss ? ms.boss : null;
    const bossAlive = Boolean(
      boss &&
      typeof boss.hp === 'number' &&
      Number.isFinite(boss.hp) &&
      boss.hp > 0 &&
      boss.alive !== false
    );
    if (bossWrapEl) {
      if (bossAlive) {
        const maxHp = Math.max(1, Number(boss.maxHp) || 100);
        const pct = Math.max(0, Math.min(100, (boss.hp / maxHp) * 100));
        if (bossNameEl) bossNameEl.textContent = String(boss.name || boss.bossName || 'BOSS').toUpperCase();
        if (bossFillEl) bossFillEl.style.width = pct.toFixed(1) + '%';
        if (bossTextEl) bossTextEl.textContent = Math.round(pct) + '%';
        bossWrapEl.classList.remove('hidden');
      } else {
        bossWrapEl.classList.add('hidden');
      }
    }

    // 4) Clean mission end: stop mission music & display mission grade (RANK S / A / B)
    const curMissionId = isMissionRunning ? ms.active : null;
    if (prevActiveMissionId && !curMissionId) {
      if (Audio && typeof Audio.setMissionMusic === 'function') {
        Audio.setMissionMusic('off');
      }
      if (ms && ms.lastRank) {
        const rawRank = String(ms.lastRank).trim().toUpperCase();
        const rankLabel = rawRank.startsWith('RANK') ? rawRank : ('RANK ' + rawRank);
        const bannerEl = dom('center-banner');
        const bannerSubEl = dom('banner-sub');
        if (bannerEl && !bannerEl.classList.contains('hidden') && bannerSubEl) {
          const curSub = bannerSubEl.textContent || '';
          if (!/RANK/i.test(curSub)) {
            bannerSubEl.textContent = curSub ? (curSub + ' • ' + rankLabel) : rankLabel;
          }
        } else {
          showMapToast('★ MISSION GRADE: ' + rankLabel);
        }
      }
    }
    prevActiveMissionId = curMissionId;

    // Vehicle HUD & World-Anchored Interaction Prompt
    const vehHud = dom('vehicle-hud');
    if (vehHud) {
      if (p.vehicle) {
        vehHud.classList.remove('hidden');
        const mph = Math.round(p.vehicle.getSpeed() * 0.42);
        const speedVal = dom('speed-val');
        const speedUnit = dom('speed-unit');
        const vehName = dom('vehicle-name');
        const vehHpFill = dom('veh-hp-fill');
        if (speedVal) speedVal.textContent = String(mph);
        if (speedUnit) speedUnit.textContent = (p.vehicle.isSeaplane || p.vehicle.isWatercraft) ? 'KTS' : 'MPH';
        if (vehName) vehName.textContent = p.vehicle.name;
        if (vehHpFill) vehHpFill.style.width = Math.max(0, (p.vehicle.hp / p.vehicle.maxHp) * 100) + '%';
      } else {
        vehHud.classList.add('hidden');
      }
    }
    updateInteractPrompt(p);
  }

  function updateInteractPrompt(p) {
    const prompt = dom('interact-prompt');
    const touchInteractBtn = dom('touch-interact');
    const nearCounter = findNearbyShopCounter(p);
    const nearService = nearCounter ? null : findNearbyWorldService(p);
    const nearPhase2 = (nearCounter || nearService) ? null : findNearbyPhase2Interaction(p);
    const nearDoor = (nearCounter || nearService || nearPhase2) ? null : findNearbyInteriorDoor(p);

    if (touchInteractBtn) {
      touchInteractBtn.classList.toggle('hidden', !(nearCounter || nearService || nearPhase2 || nearDoor));
    }
    if (!prompt) return;

    const px = p.vehicle ? p.vehicle.x : p.x;
    const py = p.vehicle ? p.vehicle.y : p.y;
    const pz = p.vehicle ? (p.vehicle.z || 0) : (p.z || 0);

    let nextPromptHtml = '';
    let anchor = null;
    let promptClass = '';

    const formatServicePrompt = (svc) => {
      const priceTag = svc.cost > 0 ? ` <span class="service-price">$${svc.cost}</span>` : '';
      if (svc.type === 'ammu') return '<strong>E</strong> SHOP';
      if (svc.type === 'paynspray') return `<strong>E</strong> RESPRAY${priceTag}`;
      if (svc.type === 'clinic') return `<strong>E</strong> HEAL${priceTag}`;
      if (svc.type === 'diner') return `<strong>E</strong> EAT${priceTag}`;
      return `<strong>E</strong> USE${priceTag}`;
    };

    const formatPhase2Prompt = (ph2) => {
      if (ph2.kind === 'dive') return '<strong>E</strong> DIVE';
      if (ph2.kind === 'repair') return '<strong>E</strong> REPAIR';
      if (ph2.kind === 'hideout') return '<strong>E</strong> RAID';
      if (ph2.kind === 'story_npc') {
        const who = String((ph2.target && (ph2.target.storyName || ph2.target.displayName)) || 'NPC').toUpperCase();
        return `<strong>E</strong> TALK TO ${who}`;
      }
      return '<strong>E</strong> INTERACT';
    };

    if (p.vehicle) {
      if (nearService) {
        nextPromptHtml = formatServicePrompt(nearService);
        promptClass = 'service-prompt';
        const b = nearService.building;
        anchor = b
          ? { x: b.x + (b.w || 0) * 0.5, y: b.y + (b.d || b.h || 0) * 0.5, z: pz + 28 }
          : { x: px, y: py, z: pz + 28 };
      } else if (nearPhase2) {
        nextPromptHtml = formatPhase2Prompt(nearPhase2);
        promptClass = 'service-prompt';
        const t = nearPhase2.target;
        anchor = (t && Number.isFinite(t.x) && Number.isFinite(t.y))
          ? { x: t.x, y: t.y, z: (Number.isFinite(t.z) ? t.z : pz) + 26 }
          : { x: px, y: py, z: pz + 26 };
      }
    } else {
      const near = findNearestVehicle(78);
      if (nearCounter) {
        const c = nearCounter.counter;
        const action = String(c.action || '').toLowerCase();
        const priceTag = typeof c.price === 'number' && c.price > 0
          ? ` <span class="service-price">$${c.price}</span>`
          : '';
        if (action === 'ammunation') nextPromptHtml = '<strong>E</strong> SHOP';
        else if (action === 'boutique') nextPromptHtml = `<strong>E</strong> OUTFIT${priceTag}`;
        else if (action === 'diner') nextPromptHtml = `<strong>E</strong> EAT${priceTag}`;
        else if (action === 'bar') nextPromptHtml = `<strong>E</strong> DRINK${priceTag}`;
        else if (action === 'mart') nextPromptHtml = `<strong>E</strong> GEAR${priceTag}`;
        else if (action === 'coffee') nextPromptHtml = `<strong>E</strong> COFFEE${priceTag}`;
        else nextPromptHtml = `<strong>E</strong> SHOP${priceTag}`;
        promptClass = 'service-prompt';
        anchor = {
          x: Number.isFinite(c.x) ? c.x + (c.w || 0) * 0.5 : px,
          y: Number.isFinite(c.y) ? c.y + (c.d || c.h || 0) * 0.5 : py,
          z: (Number.isFinite(c.z) ? c.z : pz) + 24
        };
      } else if (nearService) {
        nextPromptHtml = formatServicePrompt(nearService);
        promptClass = 'service-prompt';
        const b = nearService.building;
        anchor = b
          ? { x: b.x + (b.w || 0) * 0.5, y: b.y + (b.d || b.h || 0) * 0.5, z: pz + 28 }
          : { x: px, y: py, z: pz + 28 };
      } else if (nearPhase2) {
        nextPromptHtml = formatPhase2Prompt(nearPhase2);
        promptClass = 'service-prompt';
        const t = nearPhase2.target;
        anchor = (t && Number.isFinite(t.x) && Number.isFinite(t.y))
          ? { x: t.x, y: t.y, z: (Number.isFinite(t.z) ? t.z : pz) + 26 }
          : { x: px, y: py, z: pz + 26 };
      } else if (nearDoor) {
        const doorObj = nearDoor.door || nearDoor;
        const isOpen = Boolean(
          nearDoor.open || nearDoor.isOpen ||
          (doorObj && (doorObj.open || doorObj.isOpen))
        );
        nextPromptHtml = isOpen ? '<strong>E</strong> CLOSE DOOR' : '<strong>E</strong> OPEN DOOR';
        promptClass = 'service-prompt';
        const dx = Number.isFinite(nearDoor.x) ? nearDoor.x
          : (doorObj && Number.isFinite(doorObj.x) ? doorObj.x + (doorObj.w || 0) * 0.5 : px);
        const dy = Number.isFinite(nearDoor.y) ? nearDoor.y
          : (doorObj && Number.isFinite(doorObj.y) ? doorObj.y + (doorObj.d || doorObj.h || 0) * 0.5 : py);
        const dz = Number.isFinite(nearDoor.z) ? nearDoor.z
          : (doorObj && Number.isFinite(doorObj.z) ? doorObj.z : pz);
        anchor = { x: dx, y: dy, z: dz + 22 };
      } else if (p.inCover) {
        nextPromptHtml = '<strong>C</strong> LEAVE COVER';
        promptClass = 'cover-prompt';
        anchor = { x: px, y: py, z: pz + 28 };
      } else if (near) {
        nextPromptHtml = '<strong>F</strong> ENTER';
        anchor = { x: near.x, y: near.y, z: (near.z || 0) + 24 };
      } else if (hasNearbyCover(p)) {
        nextPromptHtml = '<strong>C</strong> COVER';
        promptClass = 'cover-prompt';
        const coverSpot = typeof p.findNearestCover === 'function' ? p.findNearestCover(game.vehicles) : null;
        anchor = (coverSpot && Number.isFinite(coverSpot.x) && Number.isFinite(coverSpot.y))
          ? { x: coverSpot.x, y: coverSpot.y, z: pz + 22 }
          : { x: px, y: py, z: pz + 24 };
      }
    }

    if (!nextPromptHtml) {
      prompt.classList.add('hidden');
      prompt.classList.remove('cover-prompt', 'service-prompt', 'world-anchored');
      prompt.style.transform = '';
      return;
    }

    prompt.classList.remove('hidden', 'cover-prompt', 'service-prompt');
    if (promptClass) prompt.classList.add(promptClass);

    if (nextPromptHtml !== lastPromptHtml) {
      prompt.innerHTML = nextPromptHtml;
      lastPromptHtml = nextPromptHtml;
    }

    if (anchor && Iso && typeof Iso.worldToScreen === 'function' && canvas) {
      const vw = canvas.clientWidth || window.innerWidth;
      const vh = canvas.clientHeight || window.innerHeight;
      const sp = Iso.worldToScreen(
        anchor.x, anchor.y, anchor.z || 0,
        game.camera.x, game.camera.y,
        vw * 0.5, vh * 0.5,
        game.camera.zoom
      );
      if (sp && Number.isFinite(sp.x) && Number.isFinite(sp.y)) {
        const pw = prompt.offsetWidth || 120;
        const ph = prompt.offsetHeight || 28;
        const marginX = 16;
        const marginTop = 64;
        const marginBottom = 72;
        const clampedX = Math.max(marginX, Math.min(vw - pw - marginX, sp.x - pw * 0.5));
        const clampedY = Math.max(marginTop, Math.min(vh - ph - marginBottom, sp.y - ph - 12));
        prompt.classList.add('world-anchored');
        prompt.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
      } else {
        prompt.classList.remove('world-anchored');
        prompt.style.transform = '';
      }
    } else {
      prompt.classList.remove('world-anchored');
      prompt.style.transform = '';
    }
  }

  function updateAmbientBoats(dt) {
    if (!World || typeof World.isWater !== 'function' || !Array.isArray(game.vehicles)) return;
    for (let i = 0; i < game.vehicles.length; i++) {
      const v = game.vehicles[i];
      if (!v || !v.isAmbientBoat || v.driver || v.destroyed || v.burning) continue;
      const route = Array.isArray(v.boatRoute) && v.boatRoute.length >= 2 ? v.boatRoute : null;
      let desiredAngle = v.angle || 0;
      let throttle = 0.58;

      if (route) {
        let wpIdx = (typeof v.boatWaypointIdx === 'number' ? v.boatWaypointIdx : 0) % route.length;
        let wp = route[wpIdx];
        const distWp = Math.hypot(wp[0] - v.x, wp[1] - v.y);
        if (distWp < 95) {
          wpIdx = (wpIdx + 1) % route.length;
          v.boatWaypointIdx = wpIdx;
          wp = route[wpIdx];
        }
        desiredAngle = Math.atan2(wp[1] - v.y, wp[0] - v.x);
      }

      // Smooth shoreline avoidance via World.isWater lookahead
      const ang = v.angle || 0;
      const aheadNearOk = World.isWater(v.x + Math.cos(ang) * 55, v.y + Math.sin(ang) * 55);
      const aheadFarOk = World.isWater(v.x + Math.cos(ang) * 110, v.y + Math.sin(ang) * 110);
      let steer = 0;
      if (!aheadNearOk || !aheadFarOk) {
        const leftAng = ang - 0.62;
        const rightAng = ang + 0.62;
        const leftOk = World.isWater(v.x + Math.cos(leftAng) * 78, v.y + Math.sin(leftAng) * 78);
        const rightOk = World.isWater(v.x + Math.cos(rightAng) * 78, v.y + Math.sin(rightAng) * 78);
        if (leftOk && !rightOk) {
          steer = -0.92;
        } else if (rightOk && !leftOk) {
          steer = 0.92;
        } else {
          steer = (i % 2 === 0 ? 1 : -1) * 0.95;
        }
        throttle = aheadNearOk ? 0.34 : 0.16;
      } else {
        const diff = normalizeAngle(desiredAngle - ang);
        steer = Math.max(-0.85, Math.min(0.85, diff * 1.45));
        const curSpd = typeof v.getSpeed === 'function' ? v.getSpeed() : Math.hypot(v.vx || 0, v.vy || 0);
        const targetSpd = v.boatCruiseSpeed || 135;
        if (curSpd > targetSpd * 1.05) {
          throttle = 0.15;
        } else if (Math.abs(diff) > 0.85) {
          throttle = 0.38;
        } else {
          throttle = 0.62;
        }
      }

      if (typeof v.updatePhysics === 'function') {
        v.updatePhysics(dt, throttle, steer, false, Combat);
      }
    }
  }

  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (game.mapOpen) {
      game.realTimeSec += rawDt;
    if (districtVoiceCooldown > 0) districtVoiceCooldown = Math.max(0, districtVoiceCooldown - rawDt);
      if (fullMapCanvas && Renderer && typeof Renderer.renderFullMap === 'function') {
        Renderer.renderFullMap(fullMapCanvas, game);
      }
      return;
    }
    syncChoiceModal();
    if (game.paused || game.shopOpen || game.mapOpen || game.storyOpen || (Missions && Missions.pendingChoice)) return;

    game.realTimeSec += rawDt;
    if (districtVoiceCooldown > 0) districtVoiceCooldown = Math.max(0, districtVoiceCooldown - rawDt);

    if (game.bannerTimer > 0) {
      game.bannerTimer -= rawDt;
      if (game.bannerTimer <= 0) hideBanner();
    }

    // Hitstop micro-freeze: briefly pause simulation on heavy impacts while still rendering
    const inHitstop = isInHitstop();
    if (inHitstop) {
      Combat.state.hitstopTimer = Math.max(0, Combat.state.hitstopTimer - rawDt);
    } else {
      // Smooth Total Overdose Slow-Mo time-scale lerp during Shootdodge
      const isShootdodging = Boolean(game.player && game.player.alive && game.player.shootdodging);
      const targetTimeScale = isShootdodging ? 0.36 : 1.0;
      const tsRate = targetTimeScale < game.timeScale ? 12 : 8;
      const tsAlpha = 1 - Math.exp(-tsRate * Math.max(0, rawDt));
      game.timeScale += (targetTimeScale - game.timeScale) * tsAlpha;
      if (Math.abs(game.timeScale - targetTimeScale) < 0.004) game.timeScale = targetTimeScale;

      const nowSlowMo = game.timeScale < 0.72;
      if (nowSlowMo && !game.slowMoActive && Audio.playSlowMoEnter) {
        Audio.playSlowMoEnter();
      }
      game.slowMoActive = nowSlowMo;
      if (Audio.setSlowMo) Audio.setSlowMo(nowSlowMo);

      const dt = game.wheelOpen ? rawDt * 0.18 : rawDt * game.timeScale;
      game.nowSec += dt;

      game.timeOfDay = (game.timeOfDay + Config.TIME_SPEED * dt) % 1440;

      // Dynamic Hurricane Lightning & Thunder
      if (game.lightningFlash > 0) {
        game.lightningFlash = Math.max(0, game.lightningFlash - rawDt * 2.4);
      }
      if (game.weather === 'hurricane') {
        hurricaneThunderTimer -= rawDt;
        if (hurricaneThunderTimer <= 0) {
          hurricaneThunderTimer = 6.0 + Math.random() * 6.5;
          game.lightningFlash = 1.0;
          if (Audio && typeof Audio.playThunder === 'function') Audio.playThunder();
        }
      }

      if (!game.onStartupScreen) {
        updatePlayer(dt, rawDt);
        autoSaveTimer += rawDt;
        if (autoSaveTimer >= 8.0) {
          autoSaveTimer = 0;
          saveGameState();
        }
      } else {
        // Gentle scenic camera pan behind the Startup Screen
        const panA = game.realTimeSec * 0.14;
        game.camera.x = DEFAULT_SPAWN_X + Math.cos(panA) * 180;
        game.camera.y = DEFAULT_SPAWN_Y + Math.sin(panA) * 140;
      }
      updateStudioShowcase(rawDt);
      updateInteriorRoofs(rawDt);
      if (World.updatePickups) World.updatePickups(dt, game.player, Combat);
      if (World.updateFlyingProps) World.updateFlyingProps(dt);
      Traffic.update(dt, game.vehicles, game.player, Combat);
      updateAmbientBoats(dt);
      for (let i = 0; i < game.npcs.length; i++) {
        game.npcs[i].updateNPC(dt, game.player, Combat);
      }
      Combat.update(
        dt,
        game.player,
        game.npcs,
        game.vehicles,
        (killedNpc) => {
          game.cash += killedNpc.cashDrop;
        },
        game.nowSec,
        handleBusted
      );
      checkPlayerWasted();

      // Dynamic combat intensity & wanted-cleared voice line
      const curWanted = Combat ? (Combat.wantedLevel || 0) : 0;
      if (lastWantedLevel > 0 && curWanted === 0 && game.player && game.player.alive) {
        if (Audio && typeof Audio.pickLine === 'function') {
          const clearLine = Audio.pickLine('player_wanted_clear');
          if (clearLine) playerSay(clearLine, 2.8);
        }
      }
      lastWantedLevel = curWanted;
      if (Audio && typeof Audio.setCombatIntensity === 'function') {
        const activeGunfight = Boolean(
          Combat && Combat.state && (
            (Combat.state.recentGunshot && Combat.state.recentGunshot.ttl > 0) ||
            (Combat.state.bullets && Combat.state.bullets.length > 0) ||
            Combat.state.activeLoco
          )
        );
        const wantedIntensity = Math.min(1, curWanted / 5);
        const intensity = Math.max(wantedIntensity, activeGunfight ? 0.45 : 0);
        Audio.setCombatIntensity(intensity);
      }

      Missions.update(
        dt,
        game.player,
        game.npcs,
        game.vehicles,
        Combat,
        (reward) => { game.cash += reward; },
        showBanner
      );

      if (Audio && typeof Audio.updateMissionMusic === 'function') {
        Audio.updateMissionMusic(dt);
      }

      // Dynamic screen-space camera look-ahead (radial clamp + 0.866:0.5 iso compensation)
      const p = game.player;
      let baseX = p.x;
      let baseY = p.y;
      let desiredLeadX = 0;
      let desiredLeadY = 0;

      const screenLeadToWorld = (lsx, lsy) => {
        const nx = lsx / 0.866;
        const ny = lsy / 0.5;
        return { x: (nx + ny) * 0.5, y: (ny - nx) * 0.5 };
      };

      const studioSubject = getActiveStudioSubject();
      if (game.onStartupScreen) {
        baseX = game.camera.x;
        baseY = game.camera.y;
        desiredLeadX = 0;
        desiredLeadY = 0;
      } else if (studioSubject) {
        baseX = studioSubject.x;
        baseY = studioSubject.y;
        desiredLeadX = 0;
        desiredLeadY = 0;
      } else if (game.drone && game.drone.active) {
        baseX = game.drone.x;
        baseY = game.drone.y;
        desiredLeadX = 0;
        desiredLeadY = 0;
      } else if (p.vehicle) {
        const v = p.vehicle;
        baseX = v.x;
        baseY = v.y;
        const svx = ((v.vx || 0) - (v.vy || 0)) * 0.866;
        const svy = ((v.vx || 0) + (v.vy || 0)) * 0.5;
        let leadSx = svx * 0.38;
        let leadSy = svy * 0.38;
        const leadMag = Math.hypot(leadSx, leadSy);
        const maxScreenLead = 155;
        if (leadMag > maxScreenLead) {
          const s = maxScreenLead / leadMag;
          leadSx *= s;
          leadSy *= s;
        }
        const wl = screenLeadToWorld(leadSx, leadSy);
        desiredLeadX = wl.x;
        desiredLeadY = wl.y;
      } else if (p.alive) {
        const activeWeapon = (Combat && typeof Combat.getWeapon === 'function') ? Combat.getWeapon() : null;
        const wRange = (activeWeapon && typeof activeWeapon.range === 'number') ? activeWeapon.range : 340;
        const maxFootScreenLead = (activeWeapon && activeWeapon.melee)
          ? 28
          : Math.max(28, Math.min(135, 28 + ((wRange - 34) / (920 - 34)) * (135 - 28)));
        const joyMagNow = joy.active ? Math.hypot(joy.dx, joy.dy) : 0;
        const usingTouch = (touchFireDown || joyMagNow > 0.14) && !mouse.down;
        const assist = (usingTouch || !mouse.moved) && Combat && Combat.state && Combat.state.assistTarget;

        if (assist && typeof assist.x === 'number' && typeof assist.y === 'number') {
          const adx = assist.x - p.x;
          const ady = assist.y - p.y;
          const asx = (adx - ady) * 0.866;
          const asy = (adx + ady) * 0.5;
          const amag = Math.hypot(asx, asy);
          if (amag > 1) {
            const wl = screenLeadToWorld((asx / amag) * maxFootScreenLead, (asy / amag) * maxFootScreenLead);
            desiredLeadX = wl.x;
            desiredLeadY = wl.y;
          }
        } else if (!usingTouch && mouse.moved) {
          const pScr = Iso.worldToScreen(
            p.x, p.y, p.z || 0,
            game.camera.x, game.camera.y,
            canvas.clientWidth * 0.5, canvas.clientHeight * 0.5,
            game.camera.zoom
          );
          const mdx = mouse.x - pScr.x;
          const mdy = mouse.y - pScr.y;
          const mdist = Math.hypot(mdx, mdy);
          if (mdist > 1) {
            const t = Math.max(0, Math.min(1, mdist / 90));
            const ramp = t * t * (3 - 2 * t);
            const lsx = (mdx / mdist) * maxFootScreenLead * ramp;
            const lsy = (mdy / mdist) * maxFootScreenLead * ramp;
            const wl = screenLeadToWorld(lsx, lsy);
            desiredLeadX = wl.x;
            desiredLeadY = wl.y;
          }
        } else {
          const ax = Math.cos(p.angle || 0);
          const ay = Math.sin(p.angle || 0);
          const asx = (ax - ay) * 0.866;
          const asy = (ax + ay) * 0.5;
          const amag = Math.hypot(asx, asy) || 1;
          const wl = screenLeadToWorld((asx / amag) * maxFootScreenLead, (asy / amag) * maxFootScreenLead);
          desiredLeadX = wl.x;
          desiredLeadY = wl.y;
        }
      }

      const leadRate = 8.5;
      const leadAlpha = 1 - Math.exp(-leadRate * Math.max(0, rawDt));
      game.camera.leadX = (game.camera.leadX || 0) + (desiredLeadX - (game.camera.leadX || 0)) * leadAlpha;
      game.camera.leadY = (game.camera.leadY || 0) + (desiredLeadY - (game.camera.leadY || 0)) * leadAlpha;

      const targetZ = (game.drone && game.drone.active) ? 42 : (p.vehicle ? (p.vehicle.z || 0) : (p.z || 0));
      const camPosAlpha = 1 - Math.exp(-7 * Math.max(0, rawDt));
      game.camera.z = (game.camera.z || 0) + (targetZ - (game.camera.z || 0)) * camPosAlpha;
      const targetX = baseX + game.camera.leadX - game.camera.z * 1.15;
      const targetY = baseY + game.camera.leadY - game.camera.z * 1.15;
      game.camera.x += (targetX - game.camera.x) * camPosAlpha;
      game.camera.y += (targetY - game.camera.y) * camPosAlpha;
      const spd = p.vehicle ? p.vehicle.getSpeed() : 0;
      let baseZoom = 1.18;
      if (game.drone && game.drone.active) {
        baseZoom = 0.94;
      } else if (p.vehicle) {
        baseZoom = (p.vehicle.isSeaplane || p.vehicle.isAircraft || p.vehicle.isHeli)
          ? 0.82
          : Math.max(0.94, Math.min(1.12, 1.12 - spd * 0.0006));
      }
      game.camera.targetUserZoom = clampUserZoom(game.camera.targetUserZoom);
      const userZoomAlpha = 1 - Math.exp(-(pinch.active ? 18 : 12) * Math.max(0, rawDt));
      game.camera.userZoom += (game.camera.targetUserZoom - game.camera.userZoom) * userZoomAlpha;
      game.camera.targetZoom = baseZoom * game.camera.targetUserZoom;
      const camZoomRate = pinch.active ? 14 : 4.5;
      const camZoomAlpha = 1 - Math.exp(-camZoomRate * Math.max(0, rawDt));
      game.camera.zoom += (game.camera.targetZoom - game.camera.zoom) * camZoomAlpha;
    }

    Renderer.renderWorld(ctx, canvas.clientWidth, canvas.clientHeight, game);
    Renderer.renderMinimap(mctx, minimapCanvas.width, minimapCanvas.height, game);
    syncHUD();
  }

  function bindVirtualJoystick() {
    const zone = dom('touch-joystick-zone');
    const base = dom('touch-joystick');
    const knob = dom('joystick-knob');
    if (!base || !knob) return;
    const targetEl = zone || base;
    const DEADZONE = 0.10;

    function anchorBaseAt(clientX, clientY) {
      const halfW = (base.offsetWidth || 112) * 0.5;
      const halfH = (base.offsetHeight || 112) * 0.5;
      const pad = 8;
      const minX = halfW + pad;
      const maxX = Math.max(minX, window.innerWidth - halfW - pad);
      const minY = halfH + pad;
      const maxY = Math.max(minY, window.innerHeight - halfH - pad);

      joy.rootX = Math.max(minX, Math.min(maxX, clientX));
      joy.rootY = Math.max(minY, Math.min(maxY, clientY));

      base.style.left = `${joy.rootX.toFixed(1)}px`;
      base.style.top = `${joy.rootY.toFixed(1)}px`;
      base.style.bottom = 'auto';
      base.classList.add('floating', 'active');
    }

    function updateKnobFromClient(clientX, clientY) {
      const maxR = Math.max(26, (base.offsetWidth || 112) * 0.40);
      let ox = clientX - joy.rootX;
      let oy = clientY - joy.rootY;
      const dist = Math.hypot(ox, oy);
      let clampedOx = ox;
      let clampedOy = oy;
      if (dist > maxR) {
        clampedOx = (ox / dist) * maxR;
        clampedOy = (oy / dist) * maxR;
      }

      const normMag = Math.min(1, dist / maxR);
      if (normMag <= DEADZONE || dist < 1e-4) {
        joy.dx = 0;
        joy.dy = 0;
      } else {
        const scaled = (normMag - DEADZONE) / (1 - DEADZONE);
        joy.dx = (ox / dist) * scaled;
        joy.dy = (oy / dist) * scaled;
      }

      knob.style.transform = `translate(calc(-50% + ${clampedOx.toFixed(1)}px), calc(-50% + ${clampedOy.toFixed(1)}px))`;

      if (game.wheelOpen && Math.hypot(joy.dx, joy.dy) > 0.35) {
        const owned = getOwnedWeaponsSafe();
        const joyAng = Math.atan2(joy.dy, joy.dx);
        let bestIdx = 0;
        let bestDiff = Infinity;
        for (let i = 0; i < owned.length; i++) {
          const slotAng = (i / Math.max(1, owned.length)) * Math.PI * 2 - Math.PI * 0.5;
          const diff = Math.abs(normalizeAngle(joyAng - slotAng));
          if (diff < bestDiff) {
            bestDiff = diff;
            bestIdx = i;
          }
        }
        const chosen = owned[bestIdx];
        if (chosen) {
          wheelJoystickIdx = chosen.id;
          updateWheelPreview(chosen.id);
        }
      }
    }

    function resetJoystick(commitWheel = true) {
      if (commitWheel && game.wheelOpen && wheelJoystickIdx !== null) {
        selectWheelWeapon(wheelJoystickIdx);
      }
      if (!commitWheel) {
        wheelJoystickIdx = null;
      }
      joy.active = false;
      joy.id = null;
      joy.dx = 0;
      joy.dy = 0;
      base.classList.remove('active', 'floating');
      base.style.left = '';
      base.style.top = '';
      base.style.bottom = '';
      knob.style.transform = 'translate(-50%, -50%)';
    }

    cancelActiveJoystick = () => {
      if (joy.active) {
        resetJoystick(false);
      }
    };

    targetEl.addEventListener('pointerdown', (e) => {
      if (game.paused || game.shopOpen || game.mapOpen) return;
      if (pinch.active || activeTouchPointers.size >= 2) return;
      if (joy.active) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      Audio.unlock();
      joy.active = true;
      joy.id = e.pointerId;
      anchorBaseAt(e.clientX, e.clientY);
      updateKnobFromClient(e.clientX, e.clientY);
    });

    const onMove = (e) => {
      if (pinch.active) return;
      if (!joy.active || e.pointerId !== joy.id) return;
      e.preventDefault();
      updateKnobFromClient(e.clientX, e.clientY);
    };

    const onEnd = (e) => {
      if (!joy.active || e.pointerId !== joy.id) return;
      e.preventDefault();
      resetJoystick(true);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function bindPinchAndWheelZoom() {
    const zone = dom('touch-joystick-zone');

    function getTwoPointers() {
      const iter = activeTouchPointers.values();
      const first = iter.next().value;
      const second = iter.next().value;
      return first && second ? [first, second] : null;
    }

    function enterPinchIfReady() {
      if (activeTouchPointers.size < 2) return;
      const pair = getTwoPointers();
      if (!pair) return;
      const [p1, p2] = pair;
      if (cancelActiveJoystick) cancelActiveJoystick();
      mouse.down = false;
      pinch.active = true;
      pinch.startDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      pinch.startZoom = game.camera.targetUserZoom;
    }

    function onScreenPointerDown(e) {
      if (e.pointerType === 'mouse') return;
      if (game.paused || game.shopOpen || game.mapOpen) return;
      e.preventDefault();
      Audio.unlock();
      activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchPointers.size >= 2) {
        enterPinchIfReady();
      }
    }

    canvas.addEventListener('pointerdown', onScreenPointerDown, { passive: false });
    if (zone) {
      zone.addEventListener('pointerdown', onScreenPointerDown, { passive: false });
    }

    window.addEventListener('pointermove', (e) => {
      if (!activeTouchPointers.has(e.pointerId)) return;
      activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.active && activeTouchPointers.size >= 2) {
        e.preventDefault();
        const pair = getTwoPointers();
        if (pair) {
          const [p1, p2] = pair;
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          if (pinch.startDist > 0 && dist > 0) {
            game.camera.targetUserZoom = clampUserZoom(pinch.startZoom * (dist / pinch.startDist));
          }
        }
      }
    }, { passive: false });

    const onScreenPointerEnd = (e) => {
      if (!activeTouchPointers.has(e.pointerId)) return;
      activeTouchPointers.delete(e.pointerId);
      if (activeTouchPointers.size < 2) {
        pinch.active = false;
      } else if (pinch.active) {
        enterPinchIfReady();
      }
    };

    window.addEventListener('pointerup', onScreenPointerEnd);
    window.addEventListener('pointercancel', onScreenPointerEnd);

    window.addEventListener('blur', () => {
      for (const k in keys) keys[k] = false;
      mouse.down = false;
      touchFireDown = false;
      activeTouchPointers.clear();
      pinch.active = false;
      if (cancelActiveJoystick) cancelActiveJoystick();
    });

    const onWheelZoom = (e) => {
      if (game.paused || game.shopOpen || game.mapOpen) return;
      e.preventDefault();
      const delta = e.deltaY;
      if (!delta) return;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-delta * 0.0012);
        game.camera.targetUserZoom = clampUserZoom(game.camera.targetUserZoom * factor);
        return;
      }
      const now = performance.now();
      if (now - lastWeaponScrollTs < 105) return;
      lastWeaponScrollTs = now;
      cycleOwnedWeapon(delta > 0 ? 1 : -1);
    };
    canvas.addEventListener('wheel', onWheelZoom, { passive: false });
    if (zone) {
      zone.addEventListener('wheel', onWheelZoom, { passive: false });
    }
  }

  function setHelpModalOpen(open) {
    const modal = dom('help-modal');
    if (open) {
      if (game.wheelOpen) toggleWeaponWheel(false);
      if (modal) modal.classList.remove('hidden');
      game.paused = true;
      for (const k in keys) keys[k] = false;
      mouse.down = false;
      touchFireDown = false;
      if (cancelActiveJoystick) cancelActiveJoystick();
      if (Audio && typeof Audio.updateEngineSound === 'function') {
        Audio.updateEngineSound(0, false, null, 0);
      }
    } else {
      if (modal) modal.classList.add('hidden');
      game.paused = false;
    }
  }

  function bindEvents() {
    window.addEventListener('resize', resize);
    window.addEventListener('pointerdown', () => {
      handleAudioUnlock();
      tryLockLandscape();
    }, { once: true });

    const rotateDismissBtn = dom('btn-rotate-dismiss');
    if (rotateDismissBtn) {
      rotateDismissBtn.addEventListener('click', () => {
        const overlay = dom('rotate-overlay');
        if (overlay) overlay.classList.add('dismissed');
        handleAudioUnlock();
        tryLockLandscape();
      });
    }

    window.addEventListener('keydown', (e) => {
      handleAudioUnlock();
      if (e.code === 'KeyK') {
        if (!e.repeat && !game.paused && !game.mapOpen && !game.shopOpen) {
          e.preventDefault();
          cycleRadioStation();
        }
        return;
      }
      if (e.code === 'KeyM') {
        if (!e.repeat && !game.paused) {
          e.preventDefault();
          toggleFullMap();
        }
        return;
      }
      if (e.code === 'Escape' && game.mapOpen) {
        if (e.repeat) return;
        e.preventDefault();
        toggleFullMap(false);
        return;
      }
      if (game.mapOpen) {
        return;
      }
      if (e.code === 'KeyB') {
        if (!e.repeat && !game.paused) {
          e.preventDefault();
          toggleGunShop();
        }
        return;
      }
      if (e.code === 'Escape' && game.shopOpen) {
        if (e.repeat) return;
        e.preventDefault();
        toggleGunShop(false);
        return;
      }
      if (game.shopOpen) {
        return;
      }
      if (e.code === 'Escape' && game.drone && game.drone.active) {
        if (e.repeat) return;
        e.preventDefault();
        toggleSpyDrone(false);
        return;
      }
      if (e.code === 'KeyH' || e.code === 'Escape') {
        if (e.repeat) return;
        if (game.wheelOpen) {
          toggleWeaponWheel(false);
        } else {
          const modal = dom('help-modal');
          const willOpen = modal ? modal.classList.contains('hidden') : !game.paused;
          setHelpModalOpen(willOpen);
        }
        return;
      }
      if (game.paused) {
        return;
      }
      if (e.code === 'Escape' && game.storyOpen) {
        if (e.repeat) return;
        e.preventDefault();
        toggleStoryModal(false);
        return;
      }
      if (game.storyOpen || (Missions && Missions.pendingChoice)) {
        if (e.code === 'Tab') e.preventDefault();
        return;
      }
      if (e.code === 'Tab') {
        if (e.repeat) return;
        e.preventDefault();
        toggleProtagonist();
        return;
      }
      if (e.code === 'KeyQ') {
        if (e.repeat) return;
        e.preventDefault();
        toggleWeaponWheel();
        return;
      }
      if (e.code === 'KeyF') {
        if (e.repeat) return;
        toggleEnterExitVehicle();
        return;
      }
      if (e.code === 'KeyC') {
        if (!e.repeat) triggerPlayerCover();
        return;
      }
      if (e.code === 'KeyR') {
        if (!e.repeat) triggerPlayerReload();
        return;
      }
      if (e.code === 'KeyX') {
        if (!e.repeat) triggerLocoMove();
        return;
      }
      if (e.code === 'KeyZ') {
        if (!e.repeat) cycleLocoMove();
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (!e.repeat) triggerPlayerDodge();
        keys[e.code] = true;
        return;
      }
      if (e.code === 'KeyV') {
        if (!e.repeat) toggleSpyDrone();
        return;
      }
      if (e.code === 'KeyU') {
        if (!e.repeat) cycleWeather();
        return;
      }
      if (e.code === 'KeyL') {
        if (!e.repeat) toggleFlashlight();
        return;
      }
      if (e.code === 'KeyE') {
        if (!e.repeat) {
          if (!tryDropSeaplanePackage() && !tryUseShopCounter() && !tryUseWorldService() && !tryPhase2Interaction()) {
            tryToggleInteriorDoor();
          }
        }
      } else if (e.code === 'Space') {
        if (!e.repeat) tryDropSeaplanePackage();
      }
      if (e.code === 'KeyT') {
        if (e.repeat) return;
        game.timeOfDay = (game.timeOfDay + 240) % 1440;
        syncWeatherBadge();
        return;
      }
      if (e.code >= 'Digit1' && e.code <= 'Digit9') {
        const slotIdx = Number(e.code.slice(5)) - 1;
        const owned = getOwnedWeaponsSafe();
        if (owned[slotIdx]) {
          equipWeaponByIdSafe(owned[slotIdx].id);
          if (Audio.playClick) Audio.playClick();
          syncHUD();
        }
      }
      keys[e.code] = true;
    });

    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.moved = true;
    });

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || game.shopOpen || game.mapOpen || game.storyOpen || (Missions && Missions.pendingChoice)) return;
      Audio.unlock();
      mouse.moved = true;
      if (game.wheelOpen) {
        toggleWeaponWheel(false);
        return;
      }
      mouse.down = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 || e.button === undefined) {
        mouse.down = false;
      }
    });

    dom('weapon-hud-btn').addEventListener('click', () => toggleWeaponWheel());
    const locoPillBtn = dom('hud-loco-pill');
    if (locoPillBtn) {
      locoPillBtn.addEventListener('click', () => {
        const info = (Combat && typeof Combat.getStyleInfo === 'function') ? Combat.getStyleInfo() : null;
        const meter = info ? (info.locoMeter ?? info.loco ?? 0) : 0;
        if (meter >= 100 && !(info && info.activeLoco)) {
          triggerLocoMove();
        } else {
          cycleLocoMove();
        }
      });
      locoPillBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        cycleLocoMove();
      });
    }
    const wheelOverlay = dom('weapon-wheel-overlay');
    if (wheelOverlay) {
      const closeOnBackdrop = (e) => {
        if (e.target === wheelOverlay && game.wheelOpen) {
          e.stopPropagation();
          toggleWeaponWheel(false);
        }
      };
      wheelOverlay.addEventListener('pointerdown', closeOnBackdrop);
      wheelOverlay.addEventListener('click', closeOnBackdrop);
    }
    const btnMap = dom('btn-map');
    if (btnMap) {
      btnMap.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        toggleFullMap();
      });
    }

    const mmWrap = minimapCanvas ? minimapCanvas.parentElement : null;
    const onMinimapTap = (e) => {
      e.stopPropagation();
      handleAudioUnlock();
      if (!game.paused) toggleFullMap();
    };
    if (mmWrap) {
      mmWrap.addEventListener('click', onMinimapTap);
    } else if (minimapCanvas) {
      minimapCanvas.addEventListener('click', onMinimapTap);
    }

    const btnCloseFullMap = dom('btn-close-full-map');
    if (btnCloseFullMap) {
      btnCloseFullMap.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFullMap(false);
      });
    }

    const fullMapOverlay = dom('full-map-overlay');
    if (fullMapOverlay) {
      fullMapOverlay.addEventListener('click', (e) => {
        if (e.target === fullMapOverlay && game.mapOpen) {
          e.stopPropagation();
          toggleFullMap(false);
        }
      });
    }

    if (fullMapCanvas) {
      fullMapCanvas.addEventListener('mousemove', (e) => {
        if (!game.mapOpen || !Renderer || typeof Renderer.screenToMapWorld !== 'function') return;
        const pos = Renderer.screenToMapWorld(fullMapCanvas, e.clientX, e.clientY);
        if (!pos) return;
        const pin = findNearestFastTravelPin(pos.sx, pos.sy, 28);
        game.hoveredFastTravelId = pin ? pin.id : null;
        fullMapCanvas.style.cursor = pin ? 'pointer' : 'crosshair';
        if (pin) {
          setMapStatus(`Fast travel to ${pin.name} (${pin.region || 'Leonida'})`);
        } else {
          const worldW = World.WIDTH || World.SIZE || 6400;
          const worldH = World.HEIGHT || World.SIZE || 8000;
          const inBounds = pos.x >= 0 && pos.x <= worldW && pos.y >= 0 && pos.y <= worldH;
          if (inBounds) {
            const water = World.isWater && World.isWater(pos.x, pos.y);
            const dist = typeof World.getDistrict === 'function' ? World.getDistrict(pos.x, pos.y) : 'Leonida';
            setMapStatus(water
              ? `Open Water (${Math.round(pos.x)}, ${Math.round(pos.y)}) — click dry land or a pin`
              : `${dist} (${Math.round(pos.x)}, ${Math.round(pos.y)}) — click to fast travel`);
          } else {
            setMapStatus('Click a waypoint pin or dry land to fast travel');
          }
        }
      });

      fullMapCanvas.addEventListener('mouseleave', () => {
        game.hoveredFastTravelId = null;
      });

      fullMapCanvas.addEventListener('click', (e) => {
        if (!game.mapOpen || !Renderer || typeof Renderer.screenToMapWorld !== 'function') return;
        e.stopPropagation();
        handleAudioUnlock();
        const pos = Renderer.screenToMapWorld(fullMapCanvas, e.clientX, e.clientY);
        if (!pos) return;
        // 1. Snap to nearest fastTravelPoints pin within 28px
        const pin = findNearestFastTravelPin(pos.sx, pos.sy, 28);
        if (pin) {
          fastTravelTo(pin.x, pin.y, pin.name || pin.region || 'Waypoint');
          return;
        }
        // 2. Otherwise allow clicking any dry-land spot within world bounds
        const worldW = World.WIDTH || World.SIZE || 6400;
        const worldH = World.HEIGHT || World.SIZE || 8000;
        if (pos.x < 0 || pos.x > worldW || pos.y < 0 || pos.y > worldH) {
          setMapStatus('Click inside Leonida dry land or select a waypoint pin.');
          return;
        }
        if (World.isWater && World.isWater(pos.x, pos.y)) {
          setMapStatus('Cannot fast travel into open water — click dry land or a waypoint pin.');
          return;
        }
        const label = typeof World.getDistrict === 'function' ? World.getDistrict(pos.x, pos.y) : 'Leonida';
        fastTravelTo(pos.x, pos.y, label);
      });
    }

    const btnShop = dom('btn-shop');
    if (btnShop) {
      btnShop.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        toggleGunShop();
      });
    }

    const btnCloseShop = dom('btn-close-gun-shop');
    if (btnCloseShop) {
      btnCloseShop.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleGunShop(false);
      });
    }

    const btnTestCash = dom('btn-shop-test-cash');
    if (btnTestCash) {
      btnTestCash.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        game.cash += 25000;
        saveCash(game.cash);
        if (Audio.playCash) Audio.playCash();
        setShopStatus('Added +$25,000 Sandbox Cash! Test any RPG, Sniper, or Minigun.', true);
        renderGunShop();
        syncHUD();
      });
    }

    const shopTabs = dom('gun-shop-tabs');
    if (shopTabs) {
      shopTabs.addEventListener('click', (e) => {
        const tabBtn = e.target.closest('.shop-tab');
        if (!tabBtn) return;
        e.stopPropagation();
        activeShopCategory = tabBtn.dataset.category || 'all';
        if (Audio.playClick) Audio.playClick();
        renderGunShop();
      });
    }

    const shopGrid = dom('gun-shop-grid');
    if (shopGrid) {
      shopGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.shop-action-btn');
        if (!btn) return;
        e.stopPropagation();
        handleAudioUnlock();
        const action = btn.dataset.action;
        const wId = btn.dataset.id;
        const w = getAllWeapons().find((item) => item && item.id === wId);
        if (!w) return;

        if (action === 'test') {
          if (Audio && typeof Audio.playGunshot === 'function') {
            Audio.playGunshot(w.id, w);
          } else if (Audio && typeof Audio.playClick === 'function') {
            Audio.playClick();
          }
          btn.classList.add('playing');
          setTimeout(() => btn.classList.remove('playing'), 220);
          setShopStatus(`Auditioning ${w.name} gunshot audio...`, false);
        } else if (action === 'buy') {
          buyWeaponSafe(w);
        } else if (action === 'equip') {
          if (isWeaponOwnedSafe(w)) {
            equipWeaponByIdSafe(w.id);
            if (Audio.playClick) Audio.playClick();
            setShopStatus(`Equipped ${w.name}.`, true);
            syncHUD();
            renderGunShop();
          }
        } else if (action === 'ammo') {
          buyAmmoSafe(w);
        }
      });
    }

    const shopOverlay = dom('gun-shop-overlay');
    if (shopOverlay) {
      shopOverlay.addEventListener('click', (e) => {
        if (e.target === shopOverlay && game.shopOpen) {
          e.stopPropagation();
          toggleGunShop(false);
        }
      });
    }

    const menuToggleBtn = dom('hud-menu-toggle');
    const utilityDrawer = dom('hud-utility-drawer');
    if (utilityDrawer) {
      utilityDrawer.classList.add('drawer-collapsed');
    }
    if (menuToggleBtn && utilityDrawer) {
      menuToggleBtn.setAttribute('aria-expanded', 'false');
      menuToggleBtn.classList.remove('active');
      menuToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        const isCollapsed = utilityDrawer.classList.toggle('drawer-collapsed');
        menuToggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
        menuToggleBtn.classList.toggle('active', !isCollapsed);
        if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
      });
    }
    const btnTime = dom('btn-time');
    if (btnTime) {
      btnTime.addEventListener('click', () => {
        game.timeOfDay = (game.timeOfDay + 240) % 1440;
        syncWeatherBadge();
      });
    }
    const btnRadio = dom('btn-radio');
    if (btnRadio) {
      syncRadioButton();
      btnRadio.addEventListener('click', (e) => {
        e.stopPropagation();
        cycleRadioStation();
      });
    }
    const btnVoice = dom('btn-voice');
    if (btnVoice) {
      btnVoice.textContent = voiceEnabled ? 'VO ON' : 'VO OFF';
      btnVoice.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleVoiceover();
      });
    }
    const btnMute = dom('btn-mute');
    if (btnMute) {
      btnMute.addEventListener('click', () => {
        handleAudioUnlock();
        const muted = Audio.toggleMute();
        btnMute.textContent = muted ? 'MUTE' : 'SFX';
      });
    }
    dom('btn-help').addEventListener('click', () => {
      setHelpModalOpen(true);
    });
    dom('btn-close-help').addEventListener('click', () => {
      setHelpModalOpen(false);
    });
    dom('btn-resume-help').addEventListener('click', () => {
      setHelpModalOpen(false);
    });
    dom('banner-btn').addEventListener('click', respawnPlayer);

    // Configure all 5 Story Chapter buttons dynamically (injecting btn-m5 if not present in HTML)
    const cancelBtn = dom('btn-m-cancel');
    if (cancelBtn && cancelBtn.parentElement && !dom('btn-m5')) {
      const m5 = document.createElement('button');
      m5.id = 'btn-m5';
      m5.className = 'mission-chip';
      m5.dataset.mission = 'raceway';
      m5.textContent = '5. Midnight Run';
      cancelBtn.parentElement.insertBefore(m5, cancelBtn);
    }
    const chapterBindings = [
      { id: 'btn-m1', chapter: 'rent', label: '1. Vice Debt', fn: () => Missions.startRentCollection(game.npcs, game.vehicles, Combat) },
      { id: 'btn-m2', chapter: 'mall', label: '2. Mall Ambush', fn: () => (typeof Missions.startMallAmbush === 'function' ? Missions.startMallAmbush(game.npcs, game.vehicles, Combat) : Missions.startChapter('mall', game.npcs, game.vehicles, Combat)) },
      { id: 'btn-m3', chapter: 'seaplane', label: '3. Skimmer', fn: () => Missions.startSeaplaneDelivery(game.npcs, game.vehicles, Combat) },
      { id: 'btn-m4', chapter: 'heist', label: '4. Bank Score', fn: () => Missions.startBankHeist(game.npcs, game.vehicles, Combat) },
      { id: 'btn-m5', chapter: 'raceway', label: '5. Midnight Run', fn: () => Missions.startRacewayFinale(game.npcs, game.vehicles, Combat) }
    ];
    for (let ci = 0; ci < chapterBindings.length; ci++) {
      const cb = chapterBindings[ci];
      const btn = dom(cb.id);
      if (!btn) continue;
      btn.textContent = cb.label;
      btn.dataset.mission = cb.chapter;
      btn.addEventListener('click', () => {
        handleAudioUnlock();
        cb.fn();
        syncHUD();
      });
    }
    const btnMCancel = dom('btn-m-cancel');
    if (btnMCancel) {
      btnMCancel.addEventListener('click', () => {
        Missions.resetToFreeRoam(game.npcs, game.vehicles);
        syncHUD();
      });
    }

    // GTA 6 Protagonist Switch button (#protagonist-btn)
    const protBtn = dom('protagonist-btn');
    if (protBtn) {
      protBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleProtagonist();
      });
    }

    // GTA 6 Story Campaign Log Modal (#story-btn, #story-modal, #story-modal-close)
    const storyBtn = dom('story-btn');
    if (storyBtn) {
      storyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        toggleStoryModal();
      });
    }
    const storyCloseBtn = dom('story-modal-close');
    if (storyCloseBtn) {
      storyCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleStoryModal(false);
      });
    }
    const storyModalEl = dom('story-modal');
    if (storyModalEl) {
      storyModalEl.addEventListener('click', (e) => {
        if (e.target === storyModalEl) toggleStoryModal(false);
      });
    }
    const storyTabMain = dom('story-tab-main');
    if (storyTabMain) {
      storyTabMain.addEventListener('click', (e) => {
        e.stopPropagation();
        activeStoryTab = 'main';
        if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
        renderStoryModal();
      });
    }
    const storyTabSide = dom('story-tab-side');
    if (storyTabSide) {
      storyTabSide.addEventListener('click', (e) => {
        e.stopPropagation();
        activeStoryTab = 'side';
        if (Audio && typeof Audio.playClick === 'function') Audio.playClick();
        renderStoryModal();
      });
    }
    const weatherBadgeEl = dom('weather-badge');
    if (weatherBadgeEl) {
      weatherBadgeEl.addEventListener('click', (e) => {
        e.stopPropagation();
        handleAudioUnlock();
        cycleWeather();
      });
    }

    // GTA 6 Moral Choice Modal (#choice-modal, #choice-opt-a, #choice-opt-b)
    const choiceOptA = dom('choice-opt-a');
    if (choiceOptA) {
      choiceOptA.addEventListener('click', (e) => {
        e.stopPropagation();
        if (Audio && typeof Audio.playChoice === 'function') Audio.playChoice();
        const modal = dom('choice-modal');
        if (modal) modal.classList.add('hidden');
        activeChoiceRendered = null;
        if (Missions && typeof Missions.resolveChoice === 'function') {
          Missions.resolveChoice('a');
        }
        syncProtagonistUI();
        syncHUD();
      });
    }
    const choiceOptB = dom('choice-opt-b');
    if (choiceOptB) {
      choiceOptB.addEventListener('click', (e) => {
        e.stopPropagation();
        if (Audio && typeof Audio.playChoice === 'function') Audio.playChoice();
        const modal = dom('choice-modal');
        if (modal) modal.classList.add('hidden');
        activeChoiceRendered = null;
        if (Missions && typeof Missions.resolveChoice === 'function') {
          Missions.resolveChoice('b');
        }
        syncProtagonistUI();
        syncHUD();
      });
    }

    const interactPrompt = dom('interact-prompt');
    if (interactPrompt) {
      interactPrompt.addEventListener('click', (e) => {
        e.stopPropagation();
        Audio.unlock();
        if (tryUseShopCounter()) return;
        if (tryUseWorldService()) return;
        if (tryPhase2Interaction()) return;
        if (tryToggleInteriorDoor()) return;
        if (game.player && !game.player.vehicle) {
          if (findNearestVehicle(78)) {
            toggleEnterExitVehicle();
          } else if (hasNearbyCover(game.player)) {
            triggerPlayerCover();
          }
        }
      });
    }

    // 2-finger pinch-to-zoom, mouse wheel zoom & floating left-half virtual joystick
    bindPinchAndWheelZoom();
    bindVirtualJoystick();

    const touchInteract = dom('touch-interact');
    if (touchInteract) {
      touchInteract.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        if (!tryDropSeaplanePackage() && !tryUseShopCounter() && !tryUseWorldService() && !tryPhase2Interaction()) {
          tryToggleInteriorDoor();
        }
      });
    }

    const touchEnter = dom('touch-enter');
    if (touchEnter) {
      touchEnter.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        toggleEnterExitVehicle();
      });
    }

    const touchWheel = dom('touch-wheel');
    if (touchWheel) {
      touchWheel.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        toggleWeaponWheel();
      });
    }

    const touchCover = dom('touch-cover');
    if (touchCover) {
      touchCover.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        triggerPlayerCover();
      });
    }

    const touchReload = dom('touch-reload');
    if (touchReload) {
      touchReload.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        triggerPlayerReload();
      });
    }

    const touchDodge = dom('touch-dodge');
    if (touchDodge) {
      touchDodge.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        triggerPlayerDodge();
      });
    }

    const touchLoco = dom('touch-loco');
    if (touchLoco) {
      touchLoco.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        triggerLocoMove();
      });
    }

    const touchDrift = dom('touch-drift');
    if (touchDrift) {
      touchDrift.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        keys.Space = true;
        tryDropSeaplanePackage();
      });
      const releaseDrift = () => { keys.Space = false; };
      touchDrift.addEventListener('pointerup', releaseDrift);
      touchDrift.addEventListener('pointercancel', releaseDrift);
      touchDrift.addEventListener('pointerleave', releaseDrift);
    }

    const missionCollapseBtn = dom('mission-collapse-btn');
    const missionBoxForCollapse = dom('hud-mission-box');
    if (missionCollapseBtn && missionBoxForCollapse) {
      missionCollapseBtn.addEventListener('click', () => {
        missionBoxForCollapse.classList.toggle('collapsed');
        missionCollapseBtn.setAttribute(
          'aria-expanded',
          missionBoxForCollapse.classList.contains('collapsed') ? 'false' : 'true'
        );
      });
    }

    const touchFire = dom('touch-fire');
    if (touchFire) {
      let touchFirePointerId = null;

      touchFire.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        Audio.unlock();
        touchFireDown = true;
        touchFirePointerId = e.pointerId;
        touchFireAim.startX = e.clientX;
        touchFireAim.startY = e.clientY;
        touchFireAim.dx = 0;
        touchFireAim.dy = 0;
        touchFireAim.active = false;
        if (touchFire.setPointerCapture) {
          try { touchFire.setPointerCapture(e.pointerId); } catch (_) {}
        }
        if (game.player && !game.wheelOpen && !isInHitstop()) {
          if (game.player.inCover) game.player.peeking = true;
          const rawAng = game.player.vehicle ? game.player.vehicle.angle : game.player.angle;
          const assist = getAimAssist(game.player, rawAng, true);
          const aimAng = assist ? assist.angle : rawAng;
          if (!game.player.vehicle && assist) {
            game.player.angle = aimAng;
          }
          const fired = firePlayerWithPerk(game.player, aimAng);
          if (fired) {
            game.player.aimHoldTimer = 0.45;
            game.player.recoilKick = 1.0;
            const w = Combat.getWeapon();
            if (w && w.melee && !game.player.vehicle && game.player.startPunch) {
              const executedStep = Combat.state ? ((Combat.state.meleeComboStep + 2) % 3) : 0;
              game.player.startPunch(executedStep);
            }
          }
        }
      });
      touchFire.addEventListener('pointermove', (e) => {
        if (!touchFireDown || e.pointerId !== touchFirePointerId) return;
        e.preventDefault();
        const dx = e.clientX - touchFireAim.startX;
        const dy = e.clientY - touchFireAim.startY;
        if (Math.hypot(dx, dy) >= 10) {
          touchFireAim.active = true;
          touchFireAim.dx = dx;
          touchFireAim.dy = dy;
          const wx = dx + dy;
          const wy = dy - dx;
          touchFireAim.angle = Math.atan2(wy, wx);
        } else {
          touchFireAim.active = false;
        }
      });
      const releaseFire = (e) => {
        if (touchFirePointerId !== null && e.pointerId !== undefined && e.pointerId !== touchFirePointerId) return;
        touchFireDown = false;
        touchFirePointerId = null;
        touchFireAim.active = false;
        touchFireAim.dx = 0;
        touchFireAim.dy = 0;
      };
      touchFire.addEventListener('pointerup', releaseFire);
      touchFire.addEventListener('pointercancel', releaseFire);
      window.addEventListener('pointerup', releaseFire);
      window.addEventListener('pointercancel', releaseFire);
    }
  }


  let autoSaveTimer = 0;
  const studioState = {
    open: false,
    tab: 'animations',
    animSubject: 'npc', // 'npc' | 'vehicle' | 'off'
    npcArch: 'jason',   // 'jason' | 'lucia' | 'civilian' | 'police' | 'swat'
    npcState: 'walk',
    vehType: 'pickup',
    vehState: 'cruise',
    vehPaint: '',
    vehZoom: 1.95,
    speed: 1.0,
    paused: false,
    turntable: true,
    turntableAngle: 0.65,
    lightsPreview: true,
    dragging: false,
    dragLastX: 0,
    npcRef: null,
    vehRef: null,
    animClock: 0
  };

  function applyStudioNpcArchetype(n, arch) {
    if (!n) return;
    n.protagonist = (arch === 'jason' || arch === 'lucia') ? arch : null;
    if (arch === 'jason') {
      n.role = 'player';
      n.parts = { top: '#5b6e44', bottom: '#2b4c7e', skin: '#e2ae84', hair: '#8c6b45', shoes: '#3b2a1e', build: 'regular', hat: 'none' };
    } else if (arch === 'lucia') {
      n.role = 'player';
      n.parts = { top: '#b93855', bottom: '#1e2433', skin: '#d69b72', hair: '#1b1411', shoes: '#18181b', build: 'woman', hat: 'none' };
    } else if (arch === 'police') {
      n.role = 'police';
      n.parts = { top: '#1e3a5f', bottom: '#152238', skin: '#d9a47c', hair: '#2b1b12', shoes: '#111827', build: 'regular', hat: 'police_cap', badge: true };
    } else if (arch === 'swat') {
      n.role = 'swat';
      n.parts = { top: '#1f2937', bottom: '#111827', skin: '#c89672', hair: '#18181b', shoes: '#0f172a', build: 'heavy', hat: 'helmet', badge: true };
    } else {
      n.role = 'civilian';
      n.parts = { top: '#7c6f5b', bottom: '#2f3a45', skin: '#d8a27a', hair: '#3b2719', shoes: '#27201a', build: 'regular', hat: 'none' };
    }
  }

  function getActiveStudioSubject() {
    if (!studioState.open || studioState.tab !== 'animations' || studioState.animSubject === 'off') {
      return null;
    }
    return studioState.animSubject === 'vehicle' ? studioState.vehRef : studioState.npcRef;
  }

  function ensureStudioSubjects() {
    if (!game.player) return;
    const anchorX = game.player.x + 56;
    const anchorY = game.player.y + 42;
    if (!studioState.npcRef && Entities && Entities.Character) {
      studioState.npcRef = new Entities.Character({
        x: anchorX,
        y: anchorY,
        role: 'studio_npc',
        protagonist: 'jason',
        parts: { top: '#ff4fa3', bottom: '#1e293b', skin: '#e2ae84', hair: '#3b2a1e', build: 'regular' }
      });
      studioState.npcRef.equippedWeaponId = 'rifle';
    }
    if (!studioState.vehRef && Entities && Entities.Vehicle) {
      studioState.vehRef = new Entities.Vehicle({
        x: anchorX,
        y: anchorY,
        type: studioState.vehType || 'sedan',
        angle: studioState.turntableAngle
      });
    }
  }

  function syncStudioShowcaseMembership() {
    const wantNpc = studioState.open && studioState.tab === 'animations' && studioState.animSubject === 'npc';
    const wantVeh = studioState.open && studioState.tab === 'animations' && studioState.animSubject === 'vehicle';
    if (wantNpc || wantVeh) ensureStudioSubjects();

    if (studioState.npcRef) {
      const idx = game.npcs.indexOf(studioState.npcRef);
      if (idx !== -1) game.npcs.splice(idx, 1);
      applyStudioNpcArchetype(studioState.npcRef, studioState.npcArch);
    }
    if (studioState.vehRef) {
      const idx = game.vehicles.indexOf(studioState.vehRef);
      if (idx !== -1) game.vehicles.splice(idx, 1);
    }
    const dioActive = wantNpc || wantVeh;
    document.body.classList.toggle('studio-diorama-active', dioActive);
    game.studioDiorama = {
      active: dioActive,
      kind: wantVeh ? 'vehicle' : 'npc',
      subject: wantVeh ? studioState.vehRef : studioState.npcRef,
      archetype: studioState.npcArch,
      vehType: studioState.vehType,
      stateName: wantVeh ? studioState.vehState : studioState.npcState,
      speed: studioState.speed,
      lightsPreview: studioState.lightsPreview,
      vehZoom: studioState.vehZoom
    };
  }

  function updateStudioShowcase(rawDt) {
    if (!studioState.open || studioState.tab !== 'animations' || studioState.animSubject === 'off') return;
    ensureStudioSubjects();
    syncStudioShowcaseMembership();

    const dt = studioState.paused ? 0 : rawDt * (studioState.speed || 1.0);
    studioState.animClock += dt;
    if (studioState.turntable && !studioState.paused) {
      studioState.turntableAngle = (studioState.turntableAngle + dt * 0.65) % (Math.PI * 2);
    }

    const anchorX = game.player ? game.player.x + 56 : DEFAULT_SPAWN_X;
    const anchorY = game.player ? game.player.y + 42 : DEFAULT_SPAWN_Y;

    if (studioState.animSubject === 'npc' && studioState.npcRef) {
      const n = studioState.npcRef;
      n.alive = true;
      n.x = anchorX;
      n.y = anchorY;
      n.z = World && typeof World.getElevation === 'function' ? World.getElevation(n.x, n.y, 0) : 0;
      n.angle = studioState.turntableAngle;
      n.facingAngle = studioState.turntableAngle;
      n.moveAngle = studioState.turntableAngle;
      n.sprinting = false;
      n.inCover = false;
      n.peeking = false;
      n.dodgeTimer = 0;
      n.shootdodging = false;
      n.diveZ = 0;
      n.isSwimming = false;
      n.idleAction = 'stand';
      n.fireCooldown = 0;
      n.recoilKick = 0;
      n.equippedWeaponId = 'fists';

      const st = studioState.npcState;
      if (st === 'walk') {
        n.vx = Math.cos(n.angle) * 65;
        n.vy = Math.sin(n.angle) * 65;
        n.moveSpeedNorm = 0.55;
        n.walkCycle = (n.walkCycle || 0) + dt * 6.5;
      } else if (st === 'run') {
        n.sprinting = true;
        n.vx = Math.cos(n.angle) * 145;
        n.vy = Math.sin(n.angle) * 145;
        n.moveSpeedNorm = 1.05;
        n.walkCycle = (n.walkCycle || 0) + dt * 11.2;
      } else if (st === 'aim') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.equippedWeaponId = 'rifle';
        n.aimHoldTimer = 0.4;
      } else if (st === 'shoot') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.equippedWeaponId = 'rifle';
        n.aimHoldTimer = 0.4;
        const pulse = (studioState.animClock * 4.5) % 1;
        n.fireCooldown = pulse < 0.35 ? 0.14 : 0;
        n.recoilKick = pulse < 0.35 ? (1 - pulse / 0.35) : 0;
      } else if (st === 'dodge') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.dodgeAngle = n.angle;
        n.dodgeTimer = 0.28 * (1 - ((studioState.animClock * 1.1) % 1));
      } else if (st === 'shootdodge') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.equippedWeaponId = 'pistol';
        n.shootdodging = true;
        n.diveAngle = n.angle;
        const prog = (studioState.animClock * 0.9) % 1;
        n.diveZ = Math.sin(prog * Math.PI) * 14;
      } else if (st === 'swim') {
        n.isSwimming = true;
        n.vx = Math.cos(n.angle) * 55;
        n.vy = Math.sin(n.angle) * 55;
        n.moveSpeedNorm = 0.72;
        n.swimCycle = (n.swimCycle || 0) + dt * 6.2;
      } else if (st === 'phone') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.idleAction = 'phone';
      } else if (st === 'wave') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.idleAction = 'wave';
      } else if (st === 'cover') {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.equippedWeaponId = 'pistol';
        n.inCover = true;
        n.coverAngle = n.angle;
        n.peeking = Math.sin(studioState.animClock * 2.2) > 0.2;
      } else {
        n.vx = 0; n.vy = 0; n.moveSpeedNorm = 0;
        n.breathPhase = (n.breathPhase || 0) + dt * 2.4;
      }
    } else if (studioState.animSubject === 'vehicle' && studioState.vehRef) {
      const v = studioState.vehRef;
      if (v.type !== studioState.vehType && Entities && Entities.Vehicle) {
        const idx = game.vehicles.indexOf(v);
        const replacement = new Entities.Vehicle({ x: anchorX, y: anchorY, type: studioState.vehType, angle: studioState.turntableAngle });
        studioState.vehRef = replacement;
        if (idx !== -1) game.vehicles[idx] = replacement;
      }
      const veh = studioState.vehRef;
      if (studioState.vehPaint) veh.color = studioState.vehPaint;
      veh.destroyed = false;
      veh.x = anchorX;
      veh.y = anchorY;
      veh.z = World && typeof World.getElevation === 'function' ? World.getElevation(veh.x, veh.y, 0) : 0;
      veh.angle = studioState.turntableAngle;
      veh.driver = { role: 'studio_driver', alive: true };
      veh.braking = false;

      const vs = studioState.vehState;
      let simSpd = 0;
      let targetSteer = 0;
      let targetPitch = 0;
      let targetRoll = 0;
      if (vs === 'cruise') {
        simSpd = 120;
      } else if (vs === 'accel') {
        simSpd = 175;
        targetPitch = 0.085;
      } else if (vs === 'brake') {
        simSpd = 45;
        veh.braking = true;
        targetPitch = -0.095;
      } else if (vs === 'steer_left') {
        simSpd = 135;
        targetSteer = -0.95;
        targetRoll = 0.09;
      } else if (vs === 'steer_right') {
        simSpd = 135;
        targetSteer = 0.95;
        targetRoll = -0.09;
      }
      veh.vx = Math.cos(veh.angle) * simSpd;
      veh.vy = Math.sin(veh.angle) * simSpd;
      veh._wheelSpinPhase = ((veh._wheelSpinPhase || 0) + simSpd * dt * 0.16) % (Math.PI * 2);
      veh._visSteerAngle = (veh._visSteerAngle || 0) + (targetSteer - (veh._visSteerAngle || 0)) * Math.min(1, 10 * rawDt);
      veh.suspPitch = (veh.suspPitch || 0) + (targetPitch - (veh.suspPitch || 0)) * Math.min(1, 10 * rawDt);
      veh.suspRoll = (veh.suspRoll || 0) + (targetRoll - (veh.suspRoll || 0)) * Math.min(1, 10 * rawDt);
    }
    if (game.studioDiorama && game.studioDiorama.active) {
      game.studioDiorama.subject = studioState.animSubject === 'vehicle' ? studioState.vehRef : studioState.npcRef;
      game.studioDiorama.archetype = studioState.npcArch;
      game.studioDiorama.vehType = studioState.vehType;
      game.studioDiorama.stateName = studioState.animSubject === 'vehicle' ? studioState.vehState : studioState.npcState;
      game.studioDiorama.speed = studioState.speed;
      game.studioDiorama.lightsPreview = studioState.lightsPreview;
      game.studioDiorama.vehZoom = studioState.vehZoom;
    }
  }

  function refreshStartupContinueMeta() {
    const btn = dom('btn-startup-continue');
    const meta = dom('startup-continue-meta');
    const saved = readSavedGame();
    if (!btn || !meta) return;
    if (saved) {
      btn.disabled = false;
      const who = (saved.protagonist || 'jason').toUpperCase();
      meta.textContent = `${who} • ${saved.district || 'Leonida'} • $${Number(saved.cash || 0).toLocaleString()}`;
    } else {
      btn.disabled = true;
      meta.textContent = 'No saved game yet — start New Game first';
    }
  }

  function showStartupScreen() {
    game.onStartupScreen = true;
    document.body.classList.add('startup-active');
    const overlay = dom('startup-overlay');
    if (overlay) overlay.classList.remove('hidden');
    closeStudioPanel();
    refreshStartupContinueMeta();
  }

  function dismissStartupScreen() {
    game.onStartupScreen = false;
    document.body.classList.remove('startup-active');
    const overlay = dom('startup-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function startNewGame() {
    dismissStartupScreen();
    if (game.player) {
      if (game.player.vehicle) game.player.vehicle = null;
      game.player.x = DEFAULT_SPAWN_X;
      game.player.y = DEFAULT_SPAWN_Y;
      game.player.hp = game.player.maxHp || 100;
      game.player.armor = 50;
      game.player.alive = true;
    }
    game.cash = 2500;
    game.timeOfDay = 13 * 60 + 30;
    setWeather('clear');
    saveCash(game.cash);
    saveGameState();
    syncWeatherBadge();
    syncHUD();
  }

  function continueSavedGame() {
    const saved = readSavedGame();
    if (!saved) {
      startNewGame();
      return;
    }
    dismissStartupScreen();
    if (game.player) {
      if (game.player.vehicle) game.player.vehicle = null;
      game.player.x = saved.x;
      game.player.y = saved.y;
      if (saved.protagonist) game.player.protagonist = saved.protagonist;
      if (saved.equippedWeaponId) game.player.equippedWeaponId = saved.equippedWeaponId;
      game.player.alive = true;
      game.player.hp = game.player.maxHp || 100;
    }
    if (Combat && Combat.state && Array.isArray(saved.ownedWeapons)) {
      Combat.state.ownedWeapons = saved.ownedWeapons.slice();
    }
    if (typeof saved.cash === 'number') game.cash = saved.cash;
    if (typeof saved.timeOfDay === 'number') game.timeOfDay = saved.timeOfDay;
    if (saved.weather) setWeather(saved.weather);
    game.camera.x = saved.x;
    game.camera.y = saved.y;
    syncProtagonistUI();
    syncWeatherBadge();
    syncHUD();
  }

  function openStudioPanel(tabName) {
    dismissStartupScreen();
    studioState.open = true;
    if (tabName) studioState.tab = tabName;
    const panel = dom('studio-panel');
    if (panel) panel.classList.remove('hidden');
    if (studioState.tab === 'animations' && studioState.animSubject !== 'off') {
      game.camera.targetUserZoom = 1.6;
    }
    syncStudioUI();
    syncStudioShowcaseMembership();
  }

  function closeStudioPanel() {
    studioState.open = false;
    const panel = dom('studio-panel');
    if (panel) panel.classList.add('hidden');
    syncStudioShowcaseMembership();
    game.camera.targetUserZoom = 1.0;
  }

  function syncStudioUI() {
    const tabs = document.querySelectorAll('.studio-tab');
    tabs.forEach((b) => {
      const active = b.dataset.tab === studioState.tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    const sections = {
      animations: dom('studio-tab-animations'),
      rendering: dom('studio-tab-rendering'),
      maps: dom('studio-tab-maps')
    };
    Object.keys(sections).forEach((k) => {
      if (sections[k]) {
        sections[k].classList.toggle('hidden', k !== studioState.tab);
      }
    });
    const npcCtrls = dom('studio-npc-controls');
    const vehCtrls = dom('studio-veh-controls');
    if (npcCtrls) npcCtrls.classList.toggle('hidden', studioState.animSubject !== 'npc');
    if (vehCtrls) vehCtrls.classList.toggle('hidden', studioState.animSubject !== 'vehicle');

    const tSlider = dom('studio-time-slider');
    const tVal = dom('studio-time-val');
    if (tSlider && tVal) {
      const mins = Math.floor(game.timeOfDay) % 1440;
      tSlider.value = String(mins);
      const hh = String(Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      tVal.textContent = `${hh}:${mm}`;
    }
  }

  function bindStudioAndStartupEvents() {
    const btnNew = dom('btn-startup-new');
    const btnCont = dom('btn-startup-continue');
    const btnStudio = dom('btn-startup-studio');
    if (btnNew) btnNew.addEventListener('click', () => { handleAudioUnlock(); startNewGame(); });
    if (btnCont) btnCont.addEventListener('click', () => { handleAudioUnlock(); continueSavedGame(); });
    if (btnStudio) btnStudio.addEventListener('click', () => { handleAudioUnlock(); openStudioPanel('animations'); });

    const hudStudio = dom('btn-studio');
    if (hudStudio) hudStudio.addEventListener('click', (e) => { e.stopPropagation(); openStudioPanel(); });
    const hudTitle = dom('btn-title-screen');
    if (hudTitle) hudTitle.addEventListener('click', (e) => { e.stopPropagation(); saveGameState(); showStartupScreen(); });
    const stTitle = dom('studio-title-btn');
    if (stTitle) stTitle.addEventListener('click', () => { saveGameState(); showStartupScreen(); });
    const stClose = dom('studio-close-btn');
    if (stClose) stClose.addEventListener('click', closeStudioPanel);

    document.querySelectorAll('.studio-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.tab = btn.dataset.tab || 'animations';
        syncStudioUI();
        syncStudioShowcaseMembership();
        if (studioState.tab === 'animations' && studioState.animSubject !== 'off') {
          game.camera.targetUserZoom = 1.6;
        } else {
          game.camera.targetUserZoom = 1.0;
        }
      });
    });

    document.querySelectorAll('[data-anim-subject]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.animSubject = btn.dataset.animSubject;
        document.querySelectorAll('[data-anim-subject]').forEach((b) => b.classList.toggle('active', b === btn));
        syncStudioUI();
        syncStudioShowcaseMembership();
        game.camera.targetUserZoom = studioState.animSubject === 'off' ? 1.0 : 1.6;
      });
    });

    document.querySelectorAll('[data-npc-state]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.npcState = btn.dataset.npcState;
        document.querySelectorAll('[data-npc-state]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    document.querySelectorAll('[data-veh-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.vehType = btn.dataset.vehType;
        document.querySelectorAll('[data-veh-type]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    document.querySelectorAll('[data-veh-paint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.vehPaint = btn.dataset.vehPaint || '';
        document.querySelectorAll('[data-veh-paint]').forEach((b) => b.classList.toggle('active', b === btn));
        if (!studioState.vehPaint && studioState.vehRef && Entities && Entities.Vehicle) {
          const fresh = new Entities.Vehicle({ x: studioState.vehRef.x, y: studioState.vehRef.y, type: studioState.vehType, angle: studioState.turntableAngle });
          studioState.vehRef = fresh;
        }
      });
    });

    document.querySelectorAll('[data-veh-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.vehZoom = Number(btn.dataset.vehZoom) || 1.95;
        document.querySelectorAll('[data-veh-zoom]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    document.querySelectorAll('[data-veh-state]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.vehState = btn.dataset.vehState;
        document.querySelectorAll('[data-veh-state]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const speedSlider = dom('studio-anim-speed');
    const speedVal = dom('studio-speed-val');
    if (speedSlider && speedVal) {
      speedSlider.addEventListener('input', () => {
        studioState.speed = Number(speedSlider.value) || 1.0;
        speedVal.textContent = `${studioState.speed.toFixed(2).replace(/\.00$/, '.0')}×`;
      });
    }

    const pauseBtn = dom('studio-anim-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        studioState.paused = !studioState.paused;
        pauseBtn.classList.toggle('active', studioState.paused);
        pauseBtn.textContent = studioState.paused ? 'PLAY' : 'PAUSE';
      });
    }

    const turnBtn = dom('studio-anim-turntable');
    if (turnBtn) {
      turnBtn.addEventListener('click', () => {
        studioState.turntable = !studioState.turntable;
        turnBtn.classList.toggle('active', studioState.turntable);
        turnBtn.textContent = studioState.turntable ? 'TURNTABLE: ON' : 'TURNTABLE: OFF';
      });
    }

    const timeSlider = dom('studio-time-slider');
    const timeVal = dom('studio-time-val');
    if (timeSlider && timeVal) {
      timeSlider.addEventListener('input', () => {
        game.timeOfDay = Number(timeSlider.value) || 0;
        const mins = Math.floor(game.timeOfDay) % 1440;
        timeVal.textContent = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
        syncWeatherBadge();
      });
    }

    document.querySelectorAll('[data-time-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        game.timeOfDay = Number(btn.dataset.timePreset) || 810;
        syncStudioUI();
        syncWeatherBadge();
      });
    });

    document.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setWeather(btn.dataset.weather);
        document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const lightsSlider = dom('studio-lights-slider');
    const lightsVal = dom('studio-lights-val');
    if (lightsSlider && lightsVal) {
      lightsSlider.addEventListener('input', () => {
        const val = Number(lightsSlider.value);
        window.Leonida.RenderSettings.vehicleLightIntensity = val;
        lightsVal.textContent = `${val.toFixed(1)}×`;
      });
    }

    const waterSlider = dom('studio-water-slider');
    const waterVal = dom('studio-water-val');
    if (waterSlider && waterVal) {
      waterSlider.addEventListener('input', () => {
        const val = Number(waterSlider.value);
        window.Leonida.RenderSettings.waterFlowSpeed = val;
        waterVal.textContent = `${val.toFixed(1)}×`;
      });
    }

    const autoAimBtn = dom('studio-autoaim-toggle');
    if (autoAimBtn) {
      autoAimBtn.addEventListener('click', () => {
        game.autoAimEnabled = !game.autoAimEnabled;
        autoAimBtn.classList.toggle('active', game.autoAimEnabled);
        autoAimBtn.textContent = game.autoAimEnabled ? 'AUTO-AIM: ON' : 'AUTO-AIM: OFF';
      });
    }

    document.querySelectorAll('[data-npc-arch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studioState.npcArch = btn.dataset.npcArch || 'jason';
        document.querySelectorAll('[data-npc-arch]').forEach((b) => b.classList.toggle('active', b === btn));
        applyStudioNpcArchetype(studioState.npcRef, studioState.npcArch);
      });
    });

    const skelBtn = dom('studio-skeleton-toggle');
    if (skelBtn) {
      skelBtn.addEventListener('click', () => {
        window.Leonida.RenderSettings.showSkeleton = !window.Leonida.RenderSettings.showSkeleton;
        const on = window.Leonida.RenderSettings.showSkeleton;
        skelBtn.classList.toggle('active', on);
        skelBtn.textContent = on ? 'SKELETON RIG: ON' : 'SKELETON RIG: OFF';
      });
    }

    const vehLightsBtn = dom('studio-veh-lights-toggle');
    if (vehLightsBtn) {
      vehLightsBtn.addEventListener('click', () => {
        studioState.lightsPreview = !studioState.lightsPreview;
        vehLightsBtn.classList.toggle('active', studioState.lightsPreview);
        vehLightsBtn.textContent = studioState.lightsPreview ? 'HEADLIGHTS: ON' : 'HEADLIGHTS: OFF';
      });
    }

    document.querySelectorAll('[data-art-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.Leonida.RenderSettings.artStyle = btn.dataset.artStyle || 'atmospheric';
        document.querySelectorAll('[data-art-style]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const foliageSlider = dom('studio-foliage-slider');
    const foliageVal = dom('studio-foliage-val');
    if (foliageSlider && foliageVal) {
      foliageSlider.addEventListener('input', () => {
        const val = Number(foliageSlider.value);
        window.Leonida.RenderSettings.foliageDensity = val;
        foliageVal.textContent = `${val.toFixed(2).replace(/0$/, '')}×`;
      });
    }

    // Direct 360° Drag-to-Orbit on canvas when Studio Diorama is active
    const stageCanvas = dom('game-canvas');
    if (stageCanvas) {
      const startDrag = (clientX) => {
        if (!game.studioDiorama || !game.studioDiorama.active) return;
        studioState.dragging = true;
        studioState.dragLastX = clientX;
      };
      const moveDrag = (clientX) => {
        if (!studioState.dragging || !game.studioDiorama || !game.studioDiorama.active) return;
        const dx = clientX - studioState.dragLastX;
        studioState.dragLastX = clientX;
        studioState.turntableAngle = (studioState.turntableAngle + dx * 0.012) % (Math.PI * 2);
      };
      const endDrag = () => { studioState.dragging = false; };
      stageCanvas.addEventListener('mousedown', (e) => startDrag(e.clientX));
      window.addEventListener('mousemove', (e) => moveDrag(e.clientX));
      window.addEventListener('mouseup', endDrag);
      stageCanvas.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 1) startDrag(e.touches[0].clientX);
      }, { passive: true });
      stageCanvas.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length === 1) moveDrag(e.touches[0].clientX);
      }, { passive: true });
      stageCanvas.addEventListener('touchend', endDrag);
    }

    // Programmatic QA & Studio Inspection API
    window.Leonida.StudioAPI = {
      startNewGame,
      openStudio: (tab) => openStudioPanel(tab || 'animations'),
      closeStudio: closeStudioPanel,
      setSubject: (subj) => {
        studioState.animSubject = subj;
        syncStudioUI();
        syncStudioShowcaseMembership();
      },
      setNpcArch: (arch) => {
        studioState.npcArch = arch;
        applyStudioNpcArchetype(studioState.npcRef, arch);
      },
      setNpcState: (st) => { studioState.npcState = st; },
      setVehType: (vt) => { studioState.vehType = vt; },
      setVehState: (vs) => { studioState.vehState = vs; },
      setSkeleton: (on) => { window.Leonida.RenderSettings.showSkeleton = Boolean(on); },
      setArtStyle: (style) => { window.Leonida.RenderSettings.artStyle = style; },
      setTimeOfDay: (mins) => { game.timeOfDay = mins; syncWeatherBadge(); },
      teleport: (x, y, label) => { fastTravelTo(x, y, label || 'Test'); }
    };

    document.querySelectorAll('.studio-map-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tx = Number(btn.dataset.x);
        const ty = Number(btn.dataset.y);
        const label = btn.dataset.name || 'Location';
        if (Number.isFinite(tx) && Number.isFinite(ty)) {
          fastTravelTo(tx, ty, label);
          saveGameState();
        }
      });
    });

    document.querySelectorAll('[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const z = Number(btn.dataset.zoom) || 1.0;
        game.camera.targetUserZoom = z;
        document.querySelectorAll('[data-zoom]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
  }

  function init() {
    if (rafId) cancelAnimationFrame(rafId);
    canvas = dom('game-canvas');
    ctx = canvas.getContext('2d');
    minimapCanvas = dom('minimap-canvas');
    mctx = minimapCanvas.getContext('2d');
    fullMapCanvas = dom('full-map-canvas');

    game.camera.userZoom = 1.0;
    game.camera.targetUserZoom = 1.0;
    game.timeScale = 1.0;
    game.slowMoActive = false;
    activeTouchPointers.clear();
    pinch.active = false;

    resize();
    buildWeaponWheel();
    spawnWorldEntities();
    bindEvents();
    bindStudioAndStartupEvents();
    showStartupScreen();
    syncWeatherBadge();
    syncHUD();
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener('load', init);

  return { init, game, setWeather, cycleWeather, toggleSpyDrone, toggleFlashlight };
})();
