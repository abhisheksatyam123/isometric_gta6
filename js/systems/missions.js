window.Leonida = window.Leonida || {};

window.Leonida.Missions = (function () {
  const Config = window.Leonida.Config || {};
  const { Character, Vehicle } = window.Leonida.Entities;
  const World = window.Leonida.World;
  const Audio = window.Leonida.Audio;

  const STORY_STORAGE_KEY = 'leonida_story_v3_gta6';
  const LEGACY_STORAGE_KEY = 'leonida_story_v2';

  // Complete 18-Mission GTA 6 Story Campaign (Prologue + Chapters 1–5)
  const CAMPAIGN = [
    {
      id: 'm01_prologue',
      num: 1,
      chapter: 0,
      chapterTitle: 'Prologue: Leonida Dept. of Corrections',
      title: 'Prologue',
      protagonist: 'lucia',
      location: 'Leonida Penitentiary',
      summary: 'Complete Lucia\'s parole interview, survive a surprise yard brawl, and sprint to the release gate before lockdown seals.',
      reward: 500
    },
    {
      id: 'm02_gone_fishing',
      num: 2,
      chapter: 1,
      chapterTitle: 'Chapter 1: Just Like Paradise',
      title: 'Gone Fishing',
      protagonist: 'jason',
      location: "Brian's Boat Works & Marina",
      summary: 'Pilot the Keys Speedboat through the channel drop points, fight off rival smuggler enforcers, and outrun Coast Guard heat back to Brian\'s Marina.',
      reward: 2000
    },
    {
      id: 'm03_gear_up',
      num: 3,
      chapter: 1,
      chapterTitle: 'Chapter 1: Just Like Paradise',
      title: 'Gear Up',
      protagonist: 'jason',
      location: "Chuck's Tackle & Shot",
      summary: 'Grab a longarm rifle at Chuck\'s Tackle & Shot and defend Brian\'s dock against 2 waves led by the Keys Runner Captain.',
      reward: 2200
    },
    {
      id: 'm04_hey_arnold',
      num: 4,
      chapter: 1,
      chapterTitle: 'Chapter 1: Just Like Paradise',
      title: 'Hey Arnold!',
      protagonist: 'jason',
      location: 'Rusty Anchor / Key Lento',
      summary: 'Chase down Brian\'s debtor Arnold against the clock, crush his bodyguard ambush, and decide his fate (Moral Choice).',
      reward: 3000
    },
    {
      id: 'm05_swamped',
      num: 5,
      chapter: 1,
      chapterTitle: 'Chapter 1: Just Like Paradise',
      title: 'Swamped & Recalibration',
      protagonist: 'jason',
      location: 'Grassrivers Wetlands',
      summary: 'Pilot the Grassrivers Airboat across the swamp to recover Donnie\'s bricks and defeat the Kingfisher Captain\'s ambush.',
      reward: 2800
    },
    {
      id: 'm06_discharge_time',
      num: 6,
      chapter: 1,
      chapterTitle: 'Chapter 1: Just Like Paradise',
      title: 'Discharge Time',
      protagonist: 'jason',
      location: 'Leonida Penitentiary → Port Gellhorn',
      summary: 'Pick up Lucia at the prison gate. Survive a heavy LPD gate ambush, switch to Lucia, and race a stolen ambulance north to Port Gellhorn.',
      reward: 3500
    },
    {
      id: 'm07_whats_in_the_bag',
      num: 7,
      chapter: 2,
      chapterTitle: 'Chapter 2: Paradise Lost',
      title: "What's in the Bag? & Ambulance Chaser",
      protagonist: 'lucia',
      location: 'Starlet Motel (Port Gellhorn)',
      summary: 'Dump the hot ambulance before LPD\'s trace hits zero, evade the canal patrol ambush, and return to Starlet Motel.',
      reward: 2500
    },
    {
      id: 'm08_moses_daily_driver',
      num: 8,
      chapter: 2,
      chapterTitle: 'Chapter 2: Paradise Lost',
      title: 'Moses & Daily Driver',
      protagonist: 'lucia',
      location: 'Watkins Auto Parts (Port Gellhorn)',
      summary: 'Boost the marked \'82 Canis Crawler from the guarded Port Gellhorn Docks and outrun Kolts pursuit cars to Watkins Auto Parts.',
      reward: 3200
    },
    {
      id: 'm09_slam_dunk',
      num: 9,
      chapter: 2,
      chapterTitle: 'Chapter 2: Paradise Lost',
      title: 'Slam Dunk',
      protagonist: 'lucia',
      location: 'Port Gellhorn Docks',
      summary: 'Storm the Kolts gang at Port Gellhorn Docks, take down the Kolts Enforcer boss, and deliver Dr. Bill\'s medical supplies to Starlet Motel.',
      reward: 3500
    },
    {
      id: 'm10_coffee_break',
      num: 10,
      chapter: 2,
      chapterTitle: 'Chapter 2: Paradise Lost',
      title: 'Coffee Break & Checking Out',
      protagonist: 'both',
      location: 'Starlet Motel → Vice City Causeway',
      summary: 'Unlocks Jason ↔ Lucia switching (Tab)! Hold Starlet Motel against 2 escalating Kolts waves, then race east across the Vice City Causeway.',
      reward: 4500
    },
    {
      id: 'm11_boobie_time',
      num: 11,
      chapter: 3,
      chapterTitle: 'Chapter 3: Tits Ass Drug Money',
      title: 'Welcome to Vice City & Boobie Time',
      protagonist: 'both',
      location: 'Jack of Hearts Club',
      summary: 'Meet Dre\'Quan, Boobie Ike & Real Dimez inside Jack of Hearts Club, then crush a rival VIP lot raid led by the Crosstown Lieutenant.',
      reward: 5000
    },
    {
      id: 'm12_crosstown_traffic',
      num: 12,
      chapter: 3,
      chapterTitle: 'Chapter 3: Tits Ass Drug Money',
      title: 'Meet the Heders & Crosstown Traffic',
      protagonist: 'both',
      location: 'Leonida Galleria Mall',
      summary: 'Meet Raul Bautista, fight through a 2-floor Galleria Mall ambush against the Mall Hitman boss, and escape with the encrypted drive.',
      reward: 6500
    },
    {
      id: 'm13_sinfrontera_bank',
      num: 13,
      chapter: 3,
      chapterTitle: 'Chapter 3: Tits Ass Drug Money',
      title: 'Sinfrontera National Bank',
      protagonist: 'both',
      location: 'Sinfrontera National Bank',
      summary: 'Breach the Sinfrontera vault while fighting 2 waves + the SWAT Commander, then beat the escape clock to New Wave Customs.',
      reward: 15000
    },
    {
      id: 'm14_cartel_heist',
      num: 14,
      chapter: 3,
      chapterTitle: 'Chapter 3: Tits Ass Drug Money',
      title: 'The Cartel Heist',
      protagonist: 'both',
      location: 'Port Vice Harbor Pier',
      summary: 'Raid the Cartel\'s waterfront shipment at Port Vice Harbor, defeat the Cartel Capo boss, and escape across Vice Bay by boat/seaplane.',
      reward: 18000
    },
    {
      id: 'm15_ocean_beach',
      num: 15,
      chapter: 4,
      chapterTitle: 'Chapter 4: Vice City, Baby',
      title: 'Ocean Beach & Party Hard',
      protagonist: 'both',
      location: 'Ocean Beach Strip',
      summary: 'Escort VIPs along Ocean Drive, survive a drive-by assassin ambush, and race to meet attorney Abe Gonzalez.',
      reward: 10000
    },
    {
      id: 'm16_vcia_takedown',
      num: 16,
      chapter: 4,
      chapterTitle: 'Chapter 4: Vice City, Baby',
      title: 'VCIA Takedown',
      protagonist: 'both',
      location: 'VCIA Cargo Hangar',
      summary: 'Storm the VCIA Cargo Hangar, complete a timed runway cargo plane breach against the ORCA Lieutenant & SWAT, and escape the tarmac.',
      reward: 22000
    },
    {
      id: 'm17_savage_glory',
      num: 17,
      chapter: 5,
      chapterTitle: 'Chapter 5: Top of the World, Ma',
      title: 'Operation Savage Glory & Honest Abe',
      protagonist: 'both',
      location: 'Mount Kalaga & Gellhorn Raceway',
      summary: 'Ambush Vinny Capsik\'s ORCAs at Mount Kalaga lookout, then beat the clock in a high-speed 2-lap pursuit across Gellhorn Raceway.',
      reward: 25000
    },
    {
      id: 'm18_end_of_road',
      num: 18,
      chapter: 5,
      chapterTitle: 'Chapter 5: Top of the World, Ma',
      title: 'The End of the Road',
      protagonist: 'both',
      location: 'Downtown Vice City → Vice Harbor Finale',
      summary: '5★ grand showdown against Vinny Capsik (ORCA Commander) & tactical ORCA waves, culminating in Jason & Lucia\'s Final Fate Choice.',
      reward: 50000
    }
  ];

  const CHAPTER_ORDER = CAMPAIGN.map((m) => m.id);
  const CAMPAIGN_BY_ID = {};
  for (let i = 0; i < CAMPAIGN.length; i++) {
    CAMPAIGN_BY_ID[CAMPAIGN[i].id] = CAMPAIGN[i];
  }

  // Backward-compatible legacy alias map
  const LEGACY_ALIASES = {
    rent: 'm04_hey_arnold',
    mall: 'm12_crosstown_traffic',
    seaplane: 'm14_cartel_heist',
    heist: 'm13_sinfrontera_bank',
    raceway: 'm17_savage_glory'
  };

  // Legacy CHAPTERS array preserved for any HUD chip expecting short labels
  const CHAPTERS = [
    { id: 'm04_hey_arnold', legacyId: 'rent', num: 1, shortLabel: '1. Hey Arnold!', title: 'HEY ARNOLD!', reward: 3000 },
    { id: 'm12_crosstown_traffic', legacyId: 'mall', num: 2, shortLabel: '2. Galleria Mall', title: 'CROSSTOWN TRAFFIC', reward: 6500 },
    { id: 'm14_cartel_heist', legacyId: 'seaplane', num: 3, shortLabel: '3. Cartel Heist', title: 'THE CARTEL HEIST', reward: 18000 },
    { id: 'm13_sinfrontera_bank', legacyId: 'heist', num: 4, shortLabel: '4. Sinfrontera Bank', title: 'SINFRONTERA NATIONAL BANK', reward: 15000 },
    { id: 'm17_savage_glory', legacyId: 'raceway', num: 5, shortLabel: '5. Savage Glory', title: 'OPERATION SAVAGE GLORY', reward: 25000 }
  ];

  // Fallback coordinates for all Leonida story landmarks (6400 x 8000 V16 map)
  const LANDMARKS = {
    DOWNTOWN_VICE: { x: 4460, y: 4220 },
    BRIAN_START: { x: 4410, y: 4240 },
    BRIANS_MARINA: { x: 2080, y: 7180, dockWaterX: 2145, dockWaterY: 7245 },
    CHUCKS_TACKLE: { x: 1760, y: 7060 },
    RUSTY_ANCHOR: { x: 1920, y: 7040 },
    GRASSRIVERS: { x: 3750, y: 5750, waterX: 3790, waterY: 5790 },
    PENITENTIARY: { x: 2450, y: 4380 },
    STARLET_MOTEL: { x: 1920, y: 2660 },
    WATKINS_AUTO: { x: 2140, y: 2760 },
    PORT_GELLHORN_DOCKS: { x: 1680, y: 2740 },
    VICE_CAUSEWAY: { x: 3650, y: 4120 },
    JACK_OF_HEARTS: { x: 4620, y: 4120 },
    GALLERIA_MALL: { x: 4368, y: 3926 },
    SINFRONTERA_BANK: { x: 4752, y: 3879 },
    NEW_WAVE_CUSTOMS: { x: 4325, y: 4360 },
    VICE_HARBOR_PIER: { x: 4960, y: 4660, dockWaterX: 5110, dockWaterY: 4660 },
    OCEAN_BEACH: { x: 5580, y: 4260 },
    VCIA_HANGAR: { x: 4060, y: 4980, runwayX: 3980, runwayY: 4950 },
    MOUNT_KALAGA: { x: 3450, y: 1220 },
    GELLHORN_RACEWAY: { x: 2050, y: 3150 },
    AMBROSIA: { x: 3520, y: 2550 }
  };

  const BRIAN_TRIGGER_RADIUS = 38;
  const BRIAN_REARM_RADIUS = 95;

  // Persistent Campaign State
  const completedMissions = new Set();
  let karmaScore = 0; // >= 1 HONORABLE, 0 OUTLAW, <= -1 RUTHLESS
  let switchUnlocked = false;
  let pendingChoice = null; // { title, desc, optA, optB, onSelect }

  function loadStoryProgress() {
    const completedMap = {};
    for (let i = 0; i < CHAPTER_ORDER.length; i++) completedMap[CHAPTER_ORDER[i]] = false;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORY_STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            if (typeof parsed.karmaScore === 'number' && Number.isFinite(parsed.karmaScore)) {
              karmaScore = parsed.karmaScore;
            }
            if (parsed.switchUnlocked) switchUnlocked = true;
            const src = parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : parsed;
            if (Array.isArray(parsed.completedList)) {
              parsed.completedList.forEach((id) => {
                const resolved = LEGACY_ALIASES[id] || id;
                if (CAMPAIGN_BY_ID[resolved]) {
                  completedMap[resolved] = true;
                  completedMissions.add(resolved);
                }
              });
            }
            Object.keys(src).forEach((k) => {
              if (!src[k]) return;
              const resolved = LEGACY_ALIASES[k] || k;
              if (CAMPAIGN_BY_ID[resolved]) {
                completedMap[resolved] = true;
                completedMissions.add(resolved);
              }
            });
          }
        }
      }
    } catch (_) {}
    if (completedMissions.has('m10_coffee_break')) switchUnlocked = true;
    return completedMap;
  }

  function saveStoryProgress() {
    try {
      if (typeof localStorage !== 'undefined') {
        const completedList = Array.from(completedMissions);
        const completed = {};
        for (let i = 0; i < CHAPTER_ORDER.length; i++) {
          const id = CHAPTER_ORDER[i];
          completed[id] = completedMissions.has(id);
        }
        localStorage.setItem(STORY_STORAGE_KEY, JSON.stringify({
          completed,
          completedList,
          karmaScore,
          switchUnlocked
        }));
      }
    } catch (_) {}
  }

  const state = {
    active: null, // null or mission id ('m01_prologue'..'m18_end_of_road')
    stage: 0,
    title: 'FREE ROAM',
    objective: 'Explore Leonida, press Story Log to pick any GTA 6 mission, or meet Brian (gold marker).',
    subtitle: '',
    subtitleTimer: 0,
    targets: [],
    breachProgress: null, // 0..100 during timed vault/cargo breach
    timer: null,          // countdown seconds remaining (null if untimed)
    timerMax: null,       // initial countdown duration for timed stage
    elapsed: 0,           // total mission seconds elapsed
    boss: null,           // null or { name, entity, hp, maxHp }
    challenge: null,      // null or { label, bonus, done, failed }
    musicMood: 'off',     // 'tension' | 'chase' | 'heist' | 'club' | 'boss' | 'off'
    lastRank: null,       // 'S' | 'A' | 'B'
    missionTarget: null,  // { x, y, label } always kept live for HUD/arrow
    seaplaneRef: null,
    truckRef: null,
    tenantRef: null,
    supercarRef: null,
    brianRef: null,
    droppedPackages: [],
    completed: loadStoryProgress()
  };

  // Runtime mission helper state
  let brianTriggerArmed = true;
  let brianInteractPressed = false;
  let brianKeyBound = false;
  let mState = {}; // per-mission transient entities, timers, counters

  function bindBrianInteractKey() {
    if (brianKeyBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    brianKeyBound = true;
    window.addEventListener('keydown', (e) => {
      if (e && e.code === 'KeyE' && !e.repeat) {
        brianInteractPressed = true;
      }
    });
    if (typeof document !== 'undefined') {
      const promptEl = document.getElementById('interact-prompt');
      if (promptEl) {
        promptEl.addEventListener('click', () => {
          if (promptEl.dataset && promptEl.dataset.brianPrompt === '1') {
            brianInteractPressed = true;
          }
        });
      }
      const touchInteract = document.getElementById('touch-interact');
      if (touchInteract) {
        touchInteract.addEventListener('click', () => {
          const pEl = document.getElementById('interact-prompt');
          if (pEl && pEl.dataset && pEl.dataset.brianPrompt === '1') {
            brianInteractPressed = true;
          }
        });
      }
    }
  }

  function showBrianInteractPrompt(missionTitle) {
    if (typeof document === 'undefined') return;
    const promptEl = document.getElementById('interact-prompt');
    if (promptEl) {
      const label = missionTitle ? `Press <strong>E</strong> to talk to Brian — ${missionTitle}` : 'Press <strong>E</strong> to talk to Brian';
      if (promptEl.innerHTML !== label) promptEl.innerHTML = label;
      promptEl.dataset.brianPrompt = '1';
      promptEl.classList.add('service-prompt');
      promptEl.classList.remove('cover-prompt', 'hidden');
    }
    const touchBtn = document.getElementById('touch-interact');
    if (touchBtn) {
      touchBtn.dataset.brianPrompt = '1';
      touchBtn.classList.remove('hidden');
    }
  }

  function hideBrianInteractPrompt() {
    if (typeof document === 'undefined') return;
    const promptEl = document.getElementById('interact-prompt');
    if (promptEl && promptEl.dataset && promptEl.dataset.brianPrompt === '1') {
      delete promptEl.dataset.brianPrompt;
      promptEl.classList.remove('service-prompt');
      promptEl.classList.add('hidden');
    }
    const touchBtn = document.getElementById('touch-interact');
    if (touchBtn && touchBtn.dataset && touchBtn.dataset.brianPrompt === '1') {
      delete touchBtn.dataset.brianPrompt;
      touchBtn.classList.add('hidden');
    }
  }

  bindBrianInteractKey();

  // =========================================================================
  // AUDIO, MUSIC MOOD & CHALLENGE HELPERS
  // =========================================================================
  function playAudio(methodName, ...args) {
    const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
    if (audioSys && typeof audioSys[methodName] === 'function') {
      return audioSys[methodName](...args);
    }
    return undefined;
  }

  function setMusicMood(mood) {
    const nextMood = mood || 'off';
    if (state.musicMood === nextMood && nextMood !== 'off') return;
    state.musicMood = nextMood;
    playAudio('setMissionMusic', nextMood);
  }

  function startTimer(seconds, failMessage) {
    if (typeof seconds === 'number' && seconds > 0) {
      state.timer = seconds;
      state.timerMax = seconds;
      mState.timerFailMsg = failMessage || 'Time expired! Regroup and retry the mission.';
    } else {
      state.timer = null;
      state.timerMax = null;
      mState.timerFailMsg = null;
    }
  }

  function clearTimer() {
    state.timer = null;
    state.timerMax = null;
    mState.timerFailMsg = null;
  }

  function initChallenge(label, bonus, opts) {
    state.challenge = {
      label: label || 'Complete mission cleanly',
      bonus: typeof bonus === 'number' ? bonus : 1500,
      done: false,
      failed: false
    };
    mState.challengeRule = opts || {};
  }

  function failChallenge(combat, player) {
    if (!state.challenge || state.challenge.failed || state.challenge.done) return;
    state.challenge.failed = true;
    if (combat && typeof combat.spawnPopup === 'function' && player) {
      combat.spawnPopup(player.x, player.y, 30, 'BONUS CHALLENGE FAILED', '#f87171', 1.3);
    }
  }

  function markChallengeDone(combat, player, onReward) {
    if (!state.challenge || state.challenge.done || state.challenge.failed) return;
    state.challenge.done = true;
    playAudio('playBonusChallenge');
    if (combat && typeof combat.spawnPopup === 'function' && player) {
      combat.spawnPopup(
        player.x,
        player.y,
        34,
        `BONUS COMPLETE! +$${state.challenge.bonus.toLocaleString()}`,
        '#22c55e',
        1.7
      );
    }
    // Bonus cash is paid out cleanly in completeMission to prevent double payout
    mState.challengeAlreadyAnnounced = true;
  }

  function syncMissionTarget() {
    if (!state.active) {
      const t0 = getActiveTarget();
      state.missionTarget = t0 ? { x: t0.x, y: t0.y, label: t0.label || state.title } : null;
      return state.missionTarget;
    }
    const activeT = getActiveTarget();
    if (state.boss && state.boss.entity && state.boss.entity.alive) {
      // Point directly at live boss if current objective is combat / boss target
      if (!activeT || activeT.npc) {
        state.missionTarget = {
          x: state.boss.entity.x,
          y: state.boss.entity.y,
          label: state.boss.name || 'BOSS'
        };
        return state.missionTarget;
      }
    }
    if (activeT) {
      if (activeT.npc && activeT.npc.alive) {
        activeT.x = activeT.npc.x;
        activeT.y = activeT.npc.y;
      }
      state.missionTarget = {
        x: activeT.x,
        y: activeT.y,
        label: activeT.label || state.title
      };
      return state.missionTarget;
    }
    state.missionTarget = null;
    return null;
  }

  function getCriminalProfile() {
    if (karmaScore >= 1) return 'HONORABLE';
    if (karmaScore <= -1) return 'RUTHLESS';
    return 'OUTLAW';
  }

  function markMissionComplete(id) {
    const resolved = LEGACY_ALIASES[id] || id;
    if (!CAMPAIGN_BY_ID[resolved]) return;
    completedMissions.add(resolved);
    state.completed[resolved] = true;
    if (resolved === 'm10_coffee_break') switchUnlocked = true;
    saveStoryProgress();
  }

  function getStoryProgress() {
    const completed = {};
    let completedCount = 0;
    let nextChapter = null;
    for (let i = 0; i < CHAPTER_ORDER.length; i++) {
      const id = CHAPTER_ORDER[i];
      const done = completedMissions.has(id);
      completed[id] = done;
      if (done) completedCount++;
      else if (nextChapter === null) nextChapter = id;
    }
    // Also populate legacy keys for HUD chip compatibility
    completed.rent = completed.m04_hey_arnold;
    completed.mall = completed.m12_crosstown_traffic;
    completed.seaplane = completed.m14_cartel_heist;
    completed.heist = completed.m13_sinfrontera_bank;
    completed.raceway = completed.m17_savage_glory;
    return {
      completed,
      completedCount,
      total: CHAPTER_ORDER.length,
      nextChapter,
      karmaScore,
      profile: getCriminalProfile(),
      switchUnlocked
    };
  }

  function setSubtitle(text, duration) {
    state.subtitle = text || '';
    state.subtitleTimer = text ? (duration || 5.0) : 0;
  }

  function speakDialogue(speakerLabel, line, voiceRole, duration) {
    const full = speakerLabel ? `${speakerLabel}: "${line}"` : line;
    setSubtitle(full, duration || 5.2);
    const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
    if (audioSys) {
      if (typeof audioSys.speakLine === 'function') {
        audioSys.speakLine(line, voiceRole || 'brian', { priority: 3 });
      } else if (typeof audioSys.speak === 'function') {
        audioSys.speak(line, voiceRole || 'brian', { priority: 3 });
      }
    }
  }

  function getGlobalVehicles(vehiclesArg) {
    if (Array.isArray(vehiclesArg)) return vehiclesArg;
    if (window.Leonida.Main && window.Leonida.Main.game && Array.isArray(window.Leonida.Main.game.vehicles)) {
      return window.Leonida.Main.game.vehicles;
    }
    return null;
  }

  function getGlobalPlayer() {
    if (window.Leonida.Main && window.Leonida.Main.game && window.Leonida.Main.game.player) {
      return window.Leonida.Main.game.player;
    }
    return null;
  }

  const LANDMARK_KEY_ALIASES = {
    leonida_penitentiary: 'penitentiary',
    port_gellhorn_docks: 'pgh_docks',
    vice_harbor_pier: 'vice_harbor',
    mount_kalaga: 'mt_kalaga'
  };

  function getLandmark(key, fallbackObj) {
    const resolvedKey = LANDMARK_KEY_ALIASES[key] || key;
    const lm = World && World.storyLandmarks && (World.storyLandmarks[key] || World.storyLandmarks[resolvedKey]);
    if (lm && Number.isFinite(lm.x) && Number.isFinite(lm.y)) {
      return Object.assign({}, fallbackObj || {}, lm);
    }
    return Object.assign({}, fallbackObj || LANDMARKS.DOWNTOWN_VICE);
  }

  function findSafeSpawn(x, y, radius, allowWater) {
    const r = radius || 12;
    const minCoord = r + 16;
    const maxW = ((World && (World.WIDTH || World.SIZE)) || 6400) - r - 16;
    const maxH = ((World && (World.HEIGHT || World.SIZE)) || 8000) - r - 16;
    const clampedX = Math.max(minCoord, Math.min(maxW, Number.isFinite(x) ? x : 4460));
    const clampedY = Math.max(minCoord, Math.min(maxH, Number.isFinite(y) ? y : 4220));

    const hasResolve = World && typeof World.resolveMovement === 'function';
    const hasBuilding = World && typeof World.collidesBuilding === 'function';
    const hasWater = World && typeof World.isWater === 'function';

    const resolved = hasResolve
      ? World.resolveMovement(clampedX, clampedY, r, !!allowWater)
      : { x: clampedX, y: clampedY };

    const isValid = (px, py) =>
      (!hasBuilding || !World.collidesBuilding(px, py, r)) &&
      (allowWater || !hasWater || !World.isWater(px, py));

    if (isValid(resolved.x, resolved.y)) return { x: resolved.x, y: resolved.y };

    const stepRadii = [20, 42, 68, 96, 130, 175, 220];
    for (let s = 0; s < stepRadii.length; s++) {
      const dist = stepRadii[s];
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const cx = Math.max(minCoord, Math.min(maxW, clampedX + Math.cos(ang) * dist));
        const cy = Math.max(minCoord, Math.min(maxH, clampedY + Math.sin(ang) * dist));
        const test = hasResolve ? World.resolveMovement(cx, cy, r, !!allowWater) : { x: cx, y: cy };
        if (isValid(test.x, test.y)) return { x: test.x, y: test.y };
      }
    }
    return { x: resolved.x, y: resolved.y };
  }

  function findSafeWaterSpawn(x, y, radius) {
    const r = radius || 18;
    const hasWater = World && typeof World.isWater === 'function';
    const hasBuilding = World && typeof World.collidesBuilding === 'function';
    const isValidWater = (px, py) =>
      (!hasWater || World.isWater(px, py)) &&
      (!hasBuilding || !World.collidesBuilding(px, py, r));

    if (isValidWater(x, y)) return { x, y };
    const stepRadii = [24, 48, 80, 120, 170, 230, 310];
    for (let s = 0; s < stepRadii.length; s++) {
      const dist = stepRadii[s];
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const cx = x + Math.cos(ang) * dist;
        const cy = y + Math.sin(ang) * dist;
        if (isValidWater(cx, cy)) return { x: cx, y: cy };
      }
    }
    return { x, y };
  }

  function getBrianSpot() {
    return findSafeSpawn(LANDMARKS.BRIAN_START.x, LANDMARKS.BRIAN_START.y, 12, false);
  }

  function ensureBrianNpc(npcs) {
    if (!Array.isArray(npcs) || typeof Character !== 'function') return state.brianRef;
    let brian = state.brianRef && state.brianRef.alive && npcs.indexOf(state.brianRef) !== -1
      ? state.brianRef
      : npcs.find((n) => n && n.isBrian && n.alive);
    const safeSpot = getBrianSpot();
    if (!brian) {
      brian = new Character(safeSpot.x, safeSpot.y, 'tenant_friendly');
      brian.isBrian = true;
      brian.name = 'Brian Heder';
      brian.displayName = 'Brian Heder';
      brian.hp = 9999;
      brian.maxHp = 9999;
      brian.state = 'idle';
      if (World && typeof World.getElevation === 'function') {
        brian.z = World.getElevation(brian.x, brian.y, 0) || 0;
      }
      npcs.push(brian);
    } else {
      if (Math.hypot(brian.x - safeSpot.x, brian.y - safeSpot.y) > 42) {
        brian.x = safeSpot.x;
        brian.y = safeSpot.y;
      }
      brian.vx = 0;
      brian.vy = 0;
      brian.hp = Math.max(brian.hp, 9999);
    }
    state.brianRef = brian;
    return brian;
  }

  function ensureWantedLevel(combat, targetStars) {
    if (!combat || !combat.addHeat) return;
    const currentStars = typeof combat.wantedLevel === 'number' ? combat.wantedLevel : 0;
    if (currentStars >= targetStars) return;
    const targetHeat = Math.max(25, (targetStars - 1) * 85 + 25);
    if (combat.state && typeof combat.state.heatScore === 'number') {
      const delta = Math.max(0, targetHeat - combat.state.heatScore);
      if (delta > 0) combat.addHeat(delta);
    } else {
      combat.addHeat(targetHeat);
    }
  }

  // =========================================================================
  // TACTICAL ENEMY ARCHETYPES, BOSS SPAWNER & AMBUSH WAVES
  // =========================================================================
  function spawnTacticalEnemy(peds, x, y, role, tier, opts) {
    if (!Array.isArray(peds) || typeof Character !== 'function') return null;
    const o = opts || {};
    const t = Math.max(1, Math.min(5, Number(tier) || 1));
    const archetype = role || 'rusher';
    const pos = o.exact ? { x, y } : findSafeSpawn(x, y, archetype === 'boss' ? 13 : 11, false);

    const baseRole = (archetype === 'heavy' || archetype === 'boss')
      ? (o.baseRole || 'swat')
      : (o.baseRole || 'tenant_hostile');

    const npc = new Character(pos.x, pos.y, baseRole);
    npc.missionTag = o.tag || 'story_enemy';
    npc.tacticalRole = archetype;
    npc.tacticalTier = t;
    npc.state = 'combat';
    npc.hostile = true;

    if (archetype === 'rusher') {
      npc.hp = o.hp || (65 + t * 10);
      npc.maxHp = npc.hp;
      npc.armor = o.armor !== undefined ? o.armor : (5 + t * 5);
      npc.pursuitSpeed = 120 + t * 5;
      npc.squadRole = 'flanker';
      npc.tacticalWeapon = o.weapon || (t >= 2 ? 'smg' : 'pistol');
      npc.displayName = o.name || 'Flank Rusher';
    } else if (archetype === 'heavy') {
      npc.hp = o.hp || (170 + t * 15);
      npc.maxHp = npc.hp;
      npc.armor = o.armor !== undefined ? o.armor : (45 + t * 10);
      npc.pursuitSpeed = 84 + t * 2;
      npc.squadRole = 'flanker';
      npc.tacticalWeapon = o.weapon || (t >= 3 ? 'rifle' : 'shotgun');
      npc.radius = 11;
      if (npc.parts) {
        npc.parts.build = 'heavy';
        npc.parts.bodyScale = 1.18;
      }
      npc.displayName = o.name || 'Heavy Enforcer';
    } else if (archetype === 'sniper') {
      npc.hp = o.hp || (75 + t * 8);
      npc.maxHp = npc.hp;
      npc.armor = o.armor !== undefined ? o.armor : (15 + t * 4);
      npc.pursuitSpeed = 82;
      npc.squadRole = 'suppressor';
      npc.weaponSpreadMult = 0.35;
      npc.tacticalWeapon = o.weapon || 'rifle';
      npc.displayName = o.name || 'Marksman';
    } else if (archetype === 'boss') {
      const bossHp = o.hp || Math.min(420, 260 + (t - 1) * 40);
      npc.hp = bossHp;
      npc.maxHp = bossHp;
      npc.armor = o.armor !== undefined ? o.armor : (55 + t * 10);
      npc.pursuitSpeed = 96 + t * 3;
      npc.squadRole = 'flanker';
      npc.tacticalWeapon = o.weapon || 'rifle';
      npc.radius = 12;
      npc.isMissionBoss = true;
      npc.bossName = o.name || 'ELITE BOSS';
      npc.displayName = npc.bossName;
      if (npc.parts) {
        npc.parts.build = 'heavy';
        npc.parts.bodyScale = 1.24;
      }
      state.boss = {
        name: npc.bossName,
        entity: npc,
        hp: npc.hp,
        maxHp: npc.maxHp
      };
      playAudio('playBossIntro');
    }

    if (typeof o.z === 'number') npc.z = o.z;
    if (o.shirt && npc.parts) npc.parts.top = o.shirt;
    peds.push(npc);
    return npc;
  }

  function spawnAmbushWave(peds, cx, cy, waveSpecs, opts) {
    const spawned = [];
    if (!Array.isArray(peds)) return spawned;
    const o = opts || {};
    const specs = Array.isArray(waveSpecs) && waveSpecs.length > 0 ? waveSpecs : ['rusher', 'rusher', 'heavy'];
    const spread = o.spread || 66;
    const tier = o.tier || 2;
    let hasBoss = false;

    for (let i = 0; i < specs.length; i++) {
      const entry = typeof specs[i] === 'string' ? { role: specs[i] } : (specs[i] || { role: 'rusher' });
      const ang = (i / Math.max(1, specs.length)) * Math.PI * 2 + (o.angleOffset || 0.4);
      const r = specs.length === 1 ? 0 : (spread * (0.68 + (i % 2) * 0.34));
      const ex = cx + Math.cos(ang) * r;
      const ey = cy + Math.sin(ang) * r;
      const enemy = spawnTacticalEnemy(peds, ex, ey, entry.role || 'rusher', entry.tier || tier, {
        tag: entry.tag || o.tag || 'story_ambush',
        name: entry.name || o.name,
        shirt: entry.shirt || o.shirt,
        hp: entry.hp,
        armor: entry.armor,
        weapon: entry.weapon,
        z: typeof entry.z === 'number' ? entry.z : o.z,
        exact: Boolean(entry.exact || o.exact),
        baseRole: entry.baseRole || o.baseRole
      });
      if (enemy) {
        spawned.push(enemy);
        if (entry.role === 'boss') hasBoss = true;
      }
    }

    if (!hasBoss) {
      playAudio('playStageAdvance');
    }
    if (o.callout && o.callout.line) {
      speakDialogue(o.callout.speaker || 'Radio', o.callout.line, o.callout.voice || 'jason', o.callout.duration || 5.2);
    }
    if (o.combat && typeof o.combat.spawnPopup === 'function' && o.popup) {
      o.combat.spawnPopup(cx, cy, 32, o.popup, hasBoss ? '#f59e0b' : '#ef4444', 1.6);
    }
    return spawned;
  }

  function spawnEnemySquad(npcs, cx, cy, count, opts) {
    const list = [];
    if (!Array.isArray(npcs)) return list;
    const o = opts || {};
    const spread = o.spread || 55;
    const role = o.role || 'tenant_hostile';
    const hp = o.hp || 75;
    const tag = o.tag || 'story_enemy';
    const zOverride = typeof o.z === 'number' ? o.z : null;

    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (o.angleOffset || 0.35);
      const r = count === 1 ? 0 : (spread * (0.65 + (i % 2) * 0.35));
      const pos = o.exact
        ? { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r }
        : findSafeSpawn(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 11, false);
      const npc = new Character(pos.x, pos.y, role);
      npc.missionTag = tag;
      npc.hp = hp;
      npc.maxHp = hp;
      npc.armor = o.armor || 0;
      npc.state = 'combat';
      npc.displayName = o.name || (role === 'swat' ? 'ORCA Tactical' : 'Enforcer');
      if (zOverride !== null) npc.z = zOverride;
      if (o.shirt && npc.parts) npc.parts.top = o.shirt;
      npcs.push(npc);
      list.push(npc);
    }
    return list;
  }

  function spawnMissionVehicle(vehicles, x, y, type, angle, tag, opts) {
    const list = getGlobalVehicles(vehicles);
    if (!list) return null;
    const o = opts || {};
    const isWater = type === 'boat' || type === 'airboat' || type === 'seaplane';
    const safe = isWater ? findSafeWaterSpawn(x, y, 20) : findSafeSpawn(x, y, 20, false);
    const v = new Vehicle(safe.x, safe.y, type, angle || 0);
    v.missionTag = tag || 'story_vehicle';
    v.isTraffic = false;
    if (o.name) v.name = o.name;
    if (o.color) v.color = o.color;
    if (o.hp) { v.hp = o.hp; v.maxHp = o.hp; }
    list.push(v);
    return v;
  }

  function syncEnemyTargets(enemies, label, color) {
    const alive = [];
    for (let i = 0; i < enemies.length; i++) {
      const n = enemies[i];
      if (n && n.alive) {
        alive.push({
          x: n.x,
          y: n.y,
          z: n.z || 0,
          label: n.isMissionBoss ? (n.bossName || 'BOSS') : (label || 'HOSTILE'),
          color: n.isMissionBoss ? '#f59e0b' : (color || '#ef4444'),
          npc: n,
          collected: false
        });
      }
    }
    state.targets = alive;
    return alive.length;
  }

  function updateTacticalEnemies(dt, player, px, py, npcs, combat) {
    if (!Array.isArray(npcs) || !player || !player.alive || !combat || typeof combat.fireNPCWeapon !== 'function') return;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || !n.tacticalRole) continue;
      const dx = px - n.x;
      const dy = py - n.y;
      const dist = Math.hypot(dx, dy);
      if (n.fireCooldown > 0) continue;

      if (n.tacticalRole === 'sniper' && dist > 165 && dist <= 345) {
        n.angle = Math.atan2(dy, dx);
        n.facingAngle = n.angle;
        combat.fireNPCWeapon(n, n.angle, n.tacticalWeapon || 'rifle');
        n.recoilKick = 1.0;
        n.fireCooldown = 1.55;
      } else if (n.tacticalRole === 'boss' && dist <= 255) {
        n.angle = Math.atan2(dy, dx);
        n.facingAngle = n.angle;
        combat.fireNPCWeapon(n, n.angle, n.tacticalWeapon || 'rifle');
        n.recoilKick = 1.0;
        n.fireCooldown = 0.95;
      } else if (n.tacticalRole === 'heavy' && dist <= 215) {
        n.angle = Math.atan2(dy, dx);
        n.facingAngle = n.angle;
        combat.fireNPCWeapon(n, n.angle, n.tacticalWeapon || 'shotgun');
        n.recoilKick = 1.0;
        n.fireCooldown = 1.3;
      } else if (n.tacticalRole === 'rusher' && dist <= 185) {
        n.angle = Math.atan2(dy, dx);
        n.facingAngle = n.angle;
        combat.fireNPCWeapon(n, n.angle, n.tacticalWeapon || 'smg');
        n.recoilKick = 0.85;
        n.fireCooldown = 0.68;
      }
    }
  }

  function syncBossAndDrops(player, px, py, combat, onReward) {
    // Sync active boss health bar & detect defeat
    if (state.boss && state.boss.entity) {
      const ent = state.boss.entity;
      if (ent.alive && ent.hp > 0) {
        state.boss.hp = Math.max(0, Math.round(ent.hp));
        state.boss.maxHp = Math.max(1, Math.round(ent.maxHp || state.boss.maxHp || 300));
      } else {
        const bx = ent.x;
        const by = ent.y;
        state.boss = null;
        mState.bossDefeatedCount = (mState.bossDefeatedCount || 0) + 1;
        if (onReward) onReward(1000);
        playAudio('playBonusChallenge');
        if (combat && typeof combat.spawnPopup === 'function') {
          combat.spawnPopup(bx, by, 30, '+$1,000 BOSS DEFEATED!', '#ffcf4d', 1.9);
        }
        // Adrenaline boost + medkit/armor drop on boss body
        if (player && player.alive) {
          player.hp = Math.min(player.maxHp || 100, (player.hp || 100) + 15);
        }
        if (!Array.isArray(mState.medDrops)) mState.medDrops = [];
        mState.medDrops.push({ x: bx, y: by, collected: false });
      }
    }

    // Collect boss medkit/armor pickups
    if (Array.isArray(mState.medDrops) && player && player.alive) {
      for (let i = 0; i < mState.medDrops.length; i++) {
        const drop = mState.medDrops[i];
        if (!drop.collected && Math.hypot(px - drop.x, py - drop.y) <= 64) {
          drop.collected = true;
          player.hp = Math.min(player.maxHp || 100, (player.hp || 100) + 45);
          player.armor = Math.min(100, (player.armor || 0) + 35);
          playAudio('playPickup');
          if (combat && typeof combat.spawnPopup === 'function') {
            combat.spawnPopup(drop.x, drop.y, 26, 'BOSS KIT: +45 HP / +35 ARMOR!', '#22c55e', 1.6);
          }
        }
      }
    }
  }

  function evaluateLiveChallenge(player, combat) {
    if (!state.challenge || state.challenge.failed || state.challenge.done) return;
    const rule = mState.challengeRule || {};
    if (rule.minHpPct && player) {
      const pct = (player.hp || 0) / Math.max(1, player.maxHp || 100);
      if (pct < rule.minHpPct) {
        failChallenge(combat, player);
        return;
      }
    }
    if (rule.maxElapsed && state.elapsed > rule.maxElapsed) {
      failChallenge(combat, player);
      return;
    }
    if (rule.minTimerLeft && state.timer !== null && state.timer < rule.minTimerLeft) {
      failChallenge(combat, player);
      return;
    }
  }

  function teleportPlayerNear(x, y, allowWater) {
    const player = getGlobalPlayer();
    if (!player) return;
    if (player.vehicle) {
      player.vehicle.driver = null;
      player.vehicle = null;
    }
    const safe = findSafeSpawn(x, y, player.radius || 10, !!allowWater);
    player.x = safe.x;
    player.y = safe.y;
    player.vx = 0;
    player.vy = 0;
    player.z = World && typeof World.getElevation === 'function' ? (World.getElevation(safe.x, safe.y, 0) || 0) : 0;
    if (window.Leonida.Main && window.Leonida.Main.game && window.Leonida.Main.game.camera) {
      window.Leonida.Main.game.camera.x = safe.x;
      window.Leonida.Main.game.camera.y = safe.y;
    }
  }

  function applyMissionProtagonist(meta) {
    const player = getGlobalPlayer();
    if (!player || !meta) return;
    if (meta.protagonist === 'jason' || meta.protagonist === 'lucia') {
      if (typeof player.setProtagonist === 'function') {
        player.setProtagonist(meta.protagonist);
      } else {
        player.protagonist = meta.protagonist;
      }
    }
  }

  function resolveViceBankSpot() {
    const lm = World && World.storyLandmarks && World.storyLandmarks.sinfrontera_bank;
    if (lm && Number.isFinite(lm.x) && Number.isFinite(lm.y)) {
      const safe = findSafeSpawn(lm.x, lm.y, 14, false);
      return { x: safe.x, y: safe.y };
    }
    const buildings = Array.isArray(World.buildings) ? World.buildings : [];
    const bank = buildings.find((b) => b && (b.label === 'BANK' || b.kind === 'bank' || String(b.label || '').toUpperCase().includes('SINFRONTERA')));
    if (bank) {
      const safe = findSafeSpawn(bank.x + bank.w * 0.5, bank.y + (bank.d || bank.h || 80) + 24, 14, false);
      return { x: safe.x, y: safe.y };
    }
    return findSafeSpawn(LANDMARKS.SINFRONTERA_BANK.x, LANDMARKS.SINFRONTERA_BANK.y, 14, false);
  }

  function resolveNewWaveCustomsSpot() {
    const buildings = Array.isArray(World.buildings) ? World.buildings : [];
    const garage = buildings.find((b) => b && (b.label === 'NEW WAVE' || b.kind === 'spray'));
    if (garage) {
      return findSafeSpawn(garage.x + garage.w * 0.5, garage.y + (garage.d || garage.h || 80) + 28, 16, false);
    }
    return findSafeSpawn(LANDMARKS.NEW_WAVE_CUSTOMS.x, LANDMARKS.NEW_WAVE_CUSTOMS.y, 16, false);
  }

  function resolveGalleriaMall() {
    if (World && Array.isArray(World.interiors)) {
      const found = World.interiors.find((it) => it && it.id === 'int_galleria_mall');
      if (found) return found;
    }
    return { id: 'int_galleria_mall', name: 'Leonida Galleria Mall', x: 4234, y: 3742, w: 268, h: 214 };
  }

  function resolveJackOfHearts() {
    if (World && Array.isArray(World.interiors)) {
      const found = World.interiors.find((it) => it && it.id === 'int_jack_of_hearts');
      if (found) return found;
    }
    const lm = getLandmark('jack_of_hearts', LANDMARKS.JACK_OF_HEARTS);
    return { id: 'int_jack_of_hearts', name: 'Jack of Hearts Club', x: lm.x - 60, y: lm.y - 50, w: 120, h: 100 };
  }

  function resolveRacewayGeometry() {
    const tracks = Array.isArray(World.racetracks) ? World.racetracks : [];
    const rt = tracks[0] || { cx: LANDMARKS.GELLHORN_RACEWAY.x, cy: LANDMARKS.GELLHORN_RACEWAY.y, w: 560, h: 320, trackW: 68 };
    const tw = rt.w !== undefined ? rt.w : (rt.rx !== undefined ? rt.rx * 2 : 560);
    const th = rt.h !== undefined ? rt.h : (rt.d !== undefined ? rt.d : (rt.ry !== undefined ? rt.ry * 2 : 320));
    const cx = rt.cx !== undefined ? rt.cx : ((rt.x !== undefined ? rt.x : LANDMARKS.GELLHORN_RACEWAY.x - tw * 0.5) + tw * 0.5);
    const cy = rt.cy !== undefined ? rt.cy : ((rt.y !== undefined ? rt.y : LANDMARKS.GELLHORN_RACEWAY.y - th * 0.5) + th * 0.5);
    const midRx = Math.max(40, tw * 0.5 - (rt.trackW || 68) * 0.5);
    const midRy = Math.max(40, th * 0.5 - (rt.trackW || 68) * 0.5);
    const north = findSafeSpawn(cx, cy - midRy, 18, false);
    const west = findSafeSpawn(cx - midRx, cy, 18, false);
    const south = findSafeSpawn(cx, cy + midRy, 18, false);
    const east = findSafeSpawn(cx + midRx, cy, 18, false);
    return {
      cx, cy, entry: east,
      checkpoints: [
        { x: north.x, y: north.y, label: 'CP 1: NORTH STRAIGHT', color: '#ffcf4d' },
        { x: west.x, y: west.y, label: 'CP 2: WEST BANKING', color: '#ff4fa3' },
        { x: south.x, y: south.y, label: 'CP 3: SOUTH STRAIGHT', color: '#2ee6d6' },
        { x: east.x, y: east.y, label: 'CP 4: EAST BANKING', color: '#ffcf4d' }
      ]
    };
  }

  function resetToFreeRoam(npcs, vehicles, preserveSubtitle) {
    state.active = null;
    state.stage = 0;
    state.title = 'FREE ROAM';
    state.objective = 'Explore Leonida, open Story Log for all 18 GTA 6 missions, or meet Brian (gold marker).';
    state.targets = [];
    state.breachProgress = null;
    state.timer = null;
    state.timerMax = null;
    state.elapsed = 0;
    state.boss = null;
    state.challenge = null;
    state.missionTarget = null;
    state.seaplaneRef = null;
    state.truckRef = null;
    state.tenantRef = null;
    state.supercarRef = null;
    state.droppedPackages = [];
    pendingChoice = null;
    brianTriggerArmed = false;
    brianInteractPressed = false;
    hideBrianInteractPrompt();
    mState = {};
    setMusicMood('off');

    if (!preserveSubtitle) {
      state.subtitle = '';
      state.subtitleTimer = 0;
    }

    if (Array.isArray(npcs)) {
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (npcs[i].missionTag && !npcs[i].isBrian) {
          if (npcs[i].vehicle && npcs[i].vehicle.driver === npcs[i]) npcs[i].vehicle.driver = null;
          npcs.splice(i, 1);
        }
      }
    }

    const list = getGlobalVehicles(vehicles);
    if (list) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].missionTag && (!list[i].driver || list[i].driver.role !== 'player')) {
          list.splice(i, 1);
        }
      }
    }
  }

  function failMission(reason, npcs, vehicles, combat, onBanner) {
    const msg = reason || mState.timerFailMsg || 'Mission failed! Open Story Log or visit Brian to retry.';
    playAudio('playWasted');
    setMusicMood('off');
    setSubtitle(msg, 5.5);
    if (onBanner) {
      onBanner('MISSION FAILED', msg, true);
    }
    if (combat && combat.clearWanted) {
      combat.clearWanted();
    }
    resetToFreeRoam(npcs, vehicles, true);
  }

  function completeMission(id, payout, bannerTitle, bannerSub, npcs, vehicles, combat, onReward, onBanner, opts) {
    const meta = CAMPAIGN_BY_ID[id];
    const cash = typeof payout === 'number' ? payout : (meta ? meta.reward : 2500);
    const player = getGlobalPlayer();

    // Finalize bonus challenge if still alive & not failed
    let bonusDone = false;
    let bonusCash = 0;
    if (state.challenge && !state.challenge.failed) {
      state.challenge.done = true;
      bonusDone = true;
      bonusCash = state.challenge.bonus || 0;
    }

    const hpPct = player ? ((player.hp || 0) / Math.max(1, player.maxHp || 100)) : 1.0;
    let rank = 'B';
    if (bonusDone && hpPct >= 0.50) rank = 'S';
    else if (bonusDone || hpPct >= 0.65) rank = 'A';
    state.lastRank = rank;

    const rankCash = rank === 'S' ? 1500 : (rank === 'A' ? 750 : 0);
    const totalCash = cash + bonusCash + rankCash;

    markMissionComplete(id);
    if (onReward && totalCash > 0) onReward(totalCash);

    if (bonusDone || rank === 'S') {
      playAudio('playBonusChallenge');
    }
    if (opts && opts.finale) {
      playAudio('playFinale');
    } else {
      playAudio('playMissionComplete');
    }

    setMusicMood('off');

    if (onBanner) {
      const baseSub = bannerSub || `${meta ? meta.title : id}  +$${cash.toLocaleString()}`;
      const bonusPart = bonusCash > 0 ? ` +$${bonusCash.toLocaleString()} BONUS` : '';
      onBanner(
        bannerTitle || 'MISSION PASSED',
        `${baseSub} • RANK ${rank}${bonusPart}`,
        false
      );
    }
    if (combat && combat.clearWanted && !(opts && opts.keepWanted)) {
      combat.clearWanted();
    }
    resetToFreeRoam(npcs, vehicles, true);
  }

  function triggerChoice(choiceObj) {
    pendingChoice = choiceObj;
    playAudio('playChoice');
  }

  function resolveChoice(choiceKey) {
    if (!pendingChoice) return false;
    const chosen = String(choiceKey || '').toLowerCase() === 'b' ? 'b' : 'a';
    const cb = pendingChoice.onSelect;
    pendingChoice = null;
    if (typeof cb === 'function') cb(chosen);
    return true;
  }

  // =========================================================================
  // START ANY OF THE 18 CAMPAIGN MISSIONS
  // =========================================================================
  function startMission(rawId, npcs, vehicles, combat, opts) {
    const id = LEGACY_ALIASES[rawId] || rawId;
    const meta = CAMPAIGN_BY_ID[id];
    if (!meta) return false;

    const vehList = getGlobalVehicles(vehicles);
    resetToFreeRoam(npcs, vehList, false);
    if (combat && combat.clearWanted) combat.clearWanted();
    applyMissionProtagonist(meta);

    playAudio('playMissionStart');
    state.active = id;
    state.stage = 0;
    state.elapsed = 0;
    state.timer = null;
    state.timerMax = null;
    state.boss = null;
    state.title = `${String(meta.num).padStart(2, '0')}. ${meta.title.toUpperCase()}`;
    mState.medDrops = [];

    const player = getGlobalPlayer();
    const shouldTeleport = Boolean(opts && opts.teleport);
    const maybeTp = (tx, ty) => {
      if (!player) return;
      if (shouldTeleport || Math.hypot(player.x - tx, player.y - ty) > 1350) {
        teleportPlayerNear(tx, ty, false);
      }
    };

    switch (id) {
      case 'm01_prologue': {
        const pen = getLandmark('leonida_penitentiary', LANDMARKS.PENITENTIARY);
        maybeTp(pen.x - 45, pen.y - 30);
        setMusicMood('tension');
        initChallenge('Escape yard lockdown with HP >= 70% & >15s left', 1000, { minHpPct: 0.70, minTimerLeft: 15 });
        state.objective = 'Meet the Parole Counselor inside Leonida Penitentiary yard (gold marker).';
        speakDialogue('Lucia', "Bad luck, I guess. Just trying to do my time and get back to Jason.", 'lucia', 5.2);
        state.targets = [{ x: pen.x, y: pen.y, label: 'PAROLE COUNSELOR', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm02_gone_fishing': {
        const marina = getLandmark('brians_marina', LANDMARKS.BRIANS_MARINA);
        const dockX = marina.dockWaterX || (marina.x + 65);
        const dockY = marina.dockWaterY || (marina.y + 65);
        maybeTp(marina.x - 24, marina.y - 20);
        setMusicMood('tension');
        initChallenge('Return to Brian\'s Marina with >30s left on chase timer', 1500, { minTimerLeft: 30 });
        const boat = spawnMissionVehicle(vehList, dockX, dockY, 'boat', 0.4, 'm02_boat', { name: 'Keys Speedboat', color: '#2ee6d6' });
        mState.boat = boat;
        mState.marina = marina;
        state.objective = "Board the Keys Speedboat at Brian's Boat Works & Marina (press F near dock).";
        speakDialogue('Cal', "Jason! Donnie spotted three cartel bricks floating off Key Lento. Grab Brian's speedboat and let's skim 'em!", 'cal', 5.4);
        state.targets = [{ x: boat ? boat.x : dockX, y: boat ? boat.y : dockY, label: 'KEYS SPEEDBOAT', color: '#2ee6d6', collected: false }];
        break;
      }

      case 'm03_gear_up': {
        const chucks = getLandmark('chucks_tackle', LANDMARKS.CHUCKS_TACKLE);
        const marina = getLandmark('brians_marina', LANDMARKS.BRIANS_MARINA);
        maybeTp(chucks.x - 75, chucks.y - 20);
        setMusicMood('tension');
        initChallenge('Defeat Keys Runner Captain keeping HP >= 65%', 1500, { minHpPct: 0.65 });
        mState.chucks = chucks;
        mState.marina = marina;
        state.objective = "Head to Chuck's Tackle & Shot in Key Lento to pick up a longarm rifle.";
        speakDialogue('Brian', "Rival runners are sniffing around my marina, Jason. Swing by Chuck's Tackle & Shot and grab a rifle.", 'brian', 5.2);
        state.targets = [{ x: chucks.x, y: chucks.y, label: "CHUCK'S TACKLE & SHOT", color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm04_hey_arnold': {
        const anchor = getLandmark('rusty_anchor', LANDMARKS.RUSTY_ANCHOR);
        maybeTp(anchor.x - 95, anchor.y - 35);
        setMusicMood('chase');
        initChallenge('Corner Arnold with >25s left on pursuit timer', 2000, { minTimerLeft: 25 });
        const arnoldPos = findSafeSpawn(anchor.x + 20, anchor.y + 10, 12, false);
        const arnold = new Character(arnoldPos.x, arnoldPos.y, 'tenant_friendly');
        arnold.missionTag = 'm04_arnold';
        arnold.displayName = 'Arnold';
        arnold.hp = 120;
        arnold.maxHp = 120;
        if (Array.isArray(npcs)) npcs.push(arnold);
        const car = spawnMissionVehicle(vehList, arnoldPos.x + 36, arnoldPos.y + 18, 'pickup', 0, 'm04_arnold_car', { name: "Arnold's Pickup", color: '#f59e0b' });
        mState.arnold = arnold;
        mState.car = car;
        mState.fleeIdx = 0;
        mState.fleePts = [
          findSafeSpawn(anchor.x + 280, anchor.y - 40, 18, false),
          findSafeSpawn(anchor.x + 520, anchor.y - 160, 18, false),
          findSafeSpawn(anchor.x + 240, anchor.y - 260, 18, false),
          findSafeSpawn(anchor.x - 160, anchor.y - 120, 18, false)
        ];
        state.tenantRef = arnold;
        state.truckRef = car;
        state.objective = 'Confront Brian\'s debtor Arnold outside the Rusty Anchor in Key Lento.';
        speakDialogue('Brian', "Arnold's three months behind on my rent, Jason. Track him down by the Rusty Anchor and collect.", 'brian', 5.4);
        state.targets = [{ x: arnold.x, y: arnold.y, label: 'ARNOLD (DEBTOR)', color: '#ffcf4d', npc: arnold, collected: false }];
        break;
      }

      case 'm05_swamped': {
        const swamp = getLandmark('grassrivers_swamp', LANDMARKS.GRASSRIVERS);
        const wx = swamp.waterX || (swamp.x + 45);
        const wy = swamp.waterY || (swamp.y + 45);
        maybeTp(swamp.x - 35, swamp.y - 25);
        setMusicMood('tension');
        initChallenge('Take out Kingfisher Captain before reinforcements arrive', 2000, {});
        const airboat = spawnMissionVehicle(vehList, wx, wy, 'airboat', 0, 'm05_airboat', { name: 'Grassrivers Airboat', color: '#4d7c0f' });
        mState.airboat = airboat;
        mState.swamp = swamp;
        state.objective = 'Board the Grassrivers Airboat at the swamp launch (press F near water).';
        speakDialogue('Donnie', "Jason, my drop went down in the Grassrivers marsh! Take the airboat and grab the bricks before the Kingfishers do.", 'donnie', 5.5);
        state.targets = [{ x: airboat ? airboat.x : wx, y: airboat ? airboat.y : wy, label: 'GRASSRIVERS AIRBOAT', color: '#2ee6d6', collected: false }];
        break;
      }

      case 'm06_discharge_time': {
        const pen = getLandmark('leonida_penitentiary', LANDMARKS.PENITENTIARY);
        const motel = getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        maybeTp(pen.x - 110, pen.y + 40);
        setMusicMood('tension');
        initChallenge('Reach Starlet Motel with >25s left on escape timer', 2000, { minTimerLeft: 25 });
        mState.pen = pen;
        mState.motel = motel;
        state.objective = 'Meet Lucia outside the Leonida Penitentiary parole gate.';
        speakDialogue('Jason', "Today's the day. Picking Lucia up from Leonida Pen — let's keep it clean.", 'jason', 5.0);
        state.targets = [{ x: pen.x, y: pen.y + 24, label: 'LUCIA (PRISON GATE)', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm07_whats_in_the_bag': {
        const motel = getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        const dumpSpot = findSafeSpawn(motel.x - 380, motel.y + 340, 20, false);
        maybeTp(motel.x, motel.y + 32);
        setMusicMood('tension');
        initChallenge('Dump hot ambulance & return with HP >= 70%', 1500, { minHpPct: 0.70 });
        const amb = spawnMissionVehicle(vehList, motel.x + 42, motel.y + 24, 'ambulance', 0, 'm07_ambulance', { name: 'Stolen Ambulance' });
        mState.motel = motel;
        mState.ambulance = amb;
        mState.dumpSpot = dumpSpot;
        state.objective = 'Get in the hot Ambulance outside Starlet Motel and dump it before LPD traces it.';
        speakDialogue('Lucia', "Jason's resting inside Starlet Motel, but that stolen ambulance is glowing hot. Gotta ditch it before LPD sweeps the block.", 'lucia', 5.4);
        state.targets = [{ x: amb ? amb.x : motel.x + 42, y: amb ? amb.y : motel.y + 24, label: 'HOT AMBULANCE', color: '#ff4fa3', collected: false }];
        break;
      }

      case 'm08_moses_daily_driver': {
        const watkins = getLandmark('watkins_auto', LANDMARKS.WATKINS_AUTO);
        const docks = getLandmark('port_gellhorn_docks', LANDMARKS.PORT_GELLHORN_DOCKS);
        maybeTp(watkins.x - 45, watkins.y + 24);
        setMusicMood('tension');
        initChallenge('Deliver Canis Crawler with >30s left on chase timer', 2000, { minTimerLeft: 30 });
        mState.watkins = watkins;
        mState.docks = docks;
        state.objective = 'Meet Moses Watkins at Watkins Auto Parts in Port Gellhorn.';
        speakDialogue('Moses', "Lucia, you want clean wheels? Roll by Watkins Auto Parts — I got a debtor's '82 Canis Crawler sitting down at the docks.", 'moses', 5.5);
        state.targets = [{ x: watkins.x, y: watkins.y, label: 'WATKINS AUTO PARTS', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm09_slam_dunk': {
        const docks = getLandmark('port_gellhorn_docks', LANDMARKS.PORT_GELLHORN_DOCKS);
        const motel = getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        maybeTp(docks.x + 110, docks.y - 30);
        setMusicMood('heist');
        initChallenge('Defeat Kolts Enforcer Boss keeping HP >= 60%', 2500, { minHpPct: 0.60 });
        mState.docks = docks;
        mState.motel = motel;
        mState.enemies = spawnAmbushWave(npcs, docks.x, docks.y, [
          { role: 'rusher', name: 'Kolts Raider', shirt: '#7f1d1d' },
          { role: 'rusher', name: 'Kolts Raider', shirt: '#7f1d1d' },
          { role: 'heavy', name: 'Kolts Bruiser', shirt: '#991b1b' },
          { role: 'sniper', name: 'Kolts Lookout', shirt: '#7f1d1d' }
        ], { tag: 'm09_kolts', tier: 2, spread: 64 });
        state.objective = 'Wave 1: Clear the Kolts gang at Port Gellhorn Docks to reach Dr. Bill\'s med supplies.';
        speakDialogue('Lucia', "Kolts hijacked the clinic shipment Jason needs. Time to clear Port Gellhorn Docks.", 'lucia', 5.2);
        syncEnemyTargets(mState.enemies, 'KOLTS GANG', '#ef4444');
        break;
      }

      case 'm10_coffee_break': {
        const motel = getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        const causeway = getLandmark('vice_causeway', LANDMARKS.VICE_CAUSEWAY);
        maybeTp(motel.x, motel.y + 38);
        setMusicMood('heist');
        initChallenge('Cross Vice City Causeway with >30s left on timer', 2500, { minTimerLeft: 30 });
        switchUnlocked = true;
        saveStoryProgress();
        mState.motel = motel;
        mState.causeway = causeway;
        mState.enemies = spawnAmbushWave(npcs, motel.x + 95, motel.y + 75, [
          { role: 'rusher', name: 'Kolts Raider', shirt: '#991b1b' },
          { role: 'rusher', name: 'Kolts Raider', shirt: '#991b1b' },
          { role: 'heavy', name: 'Kolts Gunner', shirt: '#7f1d1d' },
          { role: 'sniper', name: 'Kolts Marksman', shirt: '#991b1b' }
        ], { tag: 'm10_kolts', tier: 2, spread: 75 });
        state.objective = 'CHARACTER SWITCH UNLOCKED (Tab)! Hold Starlet Motel — Wave 1 Kolts raiders!';
        speakDialogue('Jason', "Back on my feet, Lucia! Hit Tab anytime to switch between us — let's hold Starlet Motel and head east to Vice City!", 'jason', 5.8);
        syncEnemyTargets(mState.enemies, 'KOLTS RAIDER', '#ef4444');
        break;
      }

      case 'm11_boobie_time': {
        const club = resolveJackOfHearts();
        const entryX = club.x + club.w * 0.5;
        const entryY = club.y + club.h * 0.5;
        maybeTp(entryX, club.y + club.h + 45);
        setMusicMood('club');
        initChallenge('Secure Jack of Hearts VIP lot with HP >= 65%', 2500, { minHpPct: 0.65 });
        mState.club = club;
        mState.entryX = entryX;
        mState.entryY = entryY;
        state.objective = 'Step inside Jack of Hearts Club in Crosstown Vice City to meet Dre\'Quan & Boobie Ike.';
        speakDialogue('Dre\'Quan', "Welcome to Vice City, baby! Come inside Jack of Hearts — Boobie Ike and Real Dimez are waiting in VIP!", 'drequan', 5.5);
        state.targets = [{ x: entryX, y: entryY, label: 'JACK OF HEARTS CLUB', color: '#ff4fa3', collected: false }];
        break;
      }

      case 'm12_crosstown_traffic': {
        const mall = resolveGalleriaMall();
        const entryX = mall.x + mall.w * 0.5;
        const entryY = mall.y + mall.h - 26;
        maybeTp(entryX, mall.y + mall.h + 42);
        setMusicMood('tension');
        initChallenge('Clear 2-floor Galleria Mall ambush under 110s', 3000, { maxElapsed: 110 });
        mState.mall = mall;
        mState.enemies1F = [];
        mState.enemies2F = [];
        state.objective = 'Enter Leonida Galleria Mall 1F Atrium to meet Raul Bautista.';
        speakDialogue('Raul', "Brian says you two keep your heads under fire. Meet me inside Leonida Galleria Mall — we got company.", 'raul', 5.5);
        state.targets = [{ x: entryX, y: entryY, label: 'GALLERIA MALL (1F ATRIUM)', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm13_sinfrontera_bank': {
        const bank = resolveViceBankSpot();
        const newWave = resolveNewWaveCustomsSpot();
        maybeTp(bank.x - 110, bank.y + 45);
        setMusicMood('heist');
        initChallenge('Survive vault breach without leaving the ring', 3500, {});
        mState.bank = bank;
        mState.newWave = newWave;
        mState.breachTime = 0;
        mState.breachDuration = 12.0;
        state.breachProgress = 0;
        state.objective = 'Reach Sinfrontera National Bank in Downtown Vice City to begin the vault breach.';
        speakDialogue('Raul', "Sinfrontera National Bank. Vault opens on a twelve-second drill — hold off LPD SWAT, then burn straight to New Wave Customs.", 'raul', 5.8);
        state.targets = [{ x: bank.x, y: bank.y, label: 'SINFRONTERA NATIONAL BANK', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm14_cartel_heist': {
        const pier = getLandmark('vice_harbor_pier', LANDMARKS.VICE_HARBOR_PIER);
        const dockX = pier.dockWaterX || 5110;
        const dockY = pier.dockWaterY || 4660;
        maybeTp(pier.x - 95, pier.y - 20);
        setMusicMood('heist');
        initChallenge('Defeat Cartel Capo & escape Vice Bay under 120s', 4000, { maxElapsed: 120 });
        mState.pier = pier;
        const boat = spawnMissionVehicle(vehList, dockX, dockY, 'boat', Math.PI * 0.5, 'm14_boat', { name: 'Cartel Cigarette Boat', color: '#ff4fa3' });
        mState.boat = boat;
        mState.enemies = spawnAmbushWave(npcs, pier.x + 15, pier.y + 10, [
          { role: 'rusher', name: 'Cartel Gunman', shirt: '#1e293b' },
          { role: 'heavy', name: 'Cartel Bruiser', shirt: '#0f172a' },
          { role: 'heavy', name: 'Cartel Enforcer', shirt: '#1e293b' },
          { role: 'sniper', name: 'Cartel Sniper', shirt: '#0f172a' }
        ], { tag: 'm14_cartel', tier: 3, spread: 68 });
        state.objective = 'Wave 1: Eliminate the Cartel squad guarding Port Vice Harbor Pier.';
        speakDialogue('Raul', "The Cartel's moving liquid reserves off Port Vice Harbor. Hit the pier hard, drop their Capo, and burn out on the water!", 'raul', 5.6);
        syncEnemyTargets(mState.enemies, 'CARTEL SQUAD', '#ef4444');
        break;
      }

      case 'm15_ocean_beach': {
        const beach = getLandmark('ocean_beach', LANDMARKS.OCEAN_BEACH);
        maybeTp(beach.x - 30, beach.y + 65);
        setMusicMood('club');
        initChallenge('Reach Abe Gonzalez with >25s left & HP >= 60%', 3000, { minHpPct: 0.60, minTimerLeft: 25 });
        mState.beach = beach;
        const vipCar = spawnMissionVehicle(vehList, beach.x, beach.y + 20, 'supercar', -Math.PI * 0.5, 'm15_vip_car', { name: 'Boobie VIP Supercar', color: '#ff4fa3' });
        mState.vipCar = vipCar;
        state.objective = 'Escort Boobie Ike\'s VIP convoy up Ocean Beach Strip (gold marker).';
        speakDialogue('Boobie', "Ocean Beach is ours tonight! Escort my VIPs up Ocean Drive — and watch out, feds and hitters are circling.", 'boobie', 5.5);
        state.targets = [{ x: beach.x, y: beach.y - 220, label: 'OCEAN DRIVE VIP DROP', color: '#ffcf4d', collected: false }];
        break;
      }

      case 'm16_vcia_takedown': {
        const vcia = getLandmark('vcia_hangar', LANDMARKS.VCIA_HANGAR);
        const runwayX = vcia.runwayX || 3980;
        const runwayY = vcia.runwayY || 4950;
        maybeTp(vcia.x - 135, vcia.y + 55);
        setMusicMood('heist');
        initChallenge('Complete runway cargo breach without leaving the ring', 4000, {});
        mState.vcia = vcia;
        mState.runway = { x: runwayX, y: runwayY };
        mState.breachTime = 0;
        mState.breachDuration = 12.0;
        mState.enemies = spawnAmbushWave(npcs, vcia.x, vcia.y, [
          { role: 'rusher', name: 'ORCA Breacher', baseRole: 'swat' },
          { role: 'heavy', name: 'ORCA Juggernaut', baseRole: 'swat' },
          { role: 'heavy', name: 'ORCA Guard', baseRole: 'swat' },
          { role: 'sniper', name: 'ORCA Marksman', baseRole: 'swat' }
        ], { tag: 'm16_orca', tier: 4, spread: 70 });
        state.objective = 'Storm the fortified VCIA Cargo Hangar and eliminate the ORCA guards.';
        speakDialogue('Raul', "Armored cartel cargo plane is fueling on the VCIA tarmac. Clear the hangar, crack the cargo hold, and move!", 'raul', 5.6);
        syncEnemyTargets(mState.enemies, 'ORCA GUARD', '#ef4444');
        break;
      }

      case 'm17_savage_glory': {
        const kalaga = getLandmark('mount_kalaga', LANDMARKS.MOUNT_KALAGA);
        const raceway = resolveRacewayGeometry();
        maybeTp(kalaga.x - 95, kalaga.y + 45);
        setMusicMood('boss');
        initChallenge('Win 2-lap Gellhorn Pursuit with >20s remaining', 4500, { minTimerLeft: 20 });
        mState.kalaga = kalaga;
        mState.raceway = raceway;
        mState.lap = 1;
        mState.cpIdx = 0;
        mState.enemies = spawnAmbushWave(npcs, kalaga.x, kalaga.y, [
          { role: 'boss', name: 'ORCA SCOUT CAPTAIN', hp: 320, armor: 70, weapon: 'rifle' },
          { role: 'rusher', name: 'ORCA Flanker', baseRole: 'swat' },
          { role: 'heavy', name: 'ORCA Heavy', baseRole: 'swat' },
          { role: 'sniper', name: 'ORCA Sniper', baseRole: 'swat' }
        ], { tag: 'm17_orca', tier: 4, spread: 72 });
        state.objective = 'Ambush Vinny Capsik\'s ORCA squad & Scout Captain at Mount Kalaga lookout!';
        speakDialogue('Abe', "Vinny Capsik's ORCAs have federal warrants AND your names on a hit list. Hit their Mount Kalaga camp first!", 'abe', 5.6);
        syncEnemyTargets(mState.enemies, 'ORCA OPERATIVE', '#ef4444');
        break;
      }

      case 'm18_end_of_road': {
        const downtown = getLandmark('downtown_vice', LANDMARKS.DOWNTOWN_VICE);
        const harbor = getLandmark('vice_harbor_pier', LANDMARKS.VICE_HARBOR_PIER);
        maybeTp(downtown.x - 85, downtown.y + 30);
        setMusicMood('boss');
        initChallenge('Defeat Vinny Capsik keeping HP >= 50%', 5000, { minHpPct: 0.50 });
        mState.downtown = downtown;
        mState.harbor = harbor;
        mState.enemies = spawnAmbushWave(npcs, downtown.x + 55, downtown.y - 20, [
          { role: 'rusher', name: 'ORCA Vanguard', baseRole: 'swat' },
          { role: 'rusher', name: 'ORCA Vanguard', baseRole: 'swat' },
          { role: 'heavy', name: 'ORCA Enforcer', baseRole: 'swat' },
          { role: 'heavy', name: 'ORCA Enforcer', baseRole: 'swat' },
          { role: 'sniper', name: 'ORCA Overwatch', baseRole: 'swat' }
        ], { tag: 'm18_orca_w1', tier: 5, spread: 80 });
        ensureWantedLevel(combat, 5);
        state.objective = '5★ FEDERAL LOCKDOWN! Break through Vinny Capsik\'s ORCA vanguard in Downtown Vice City.';
        speakDialogue('Vinny Capsik', "End of the road, Duval! ORCAs, lock down Vice City — nobody leaves this harbor alive!", 'cartel', 5.8);
        syncEnemyTargets(mState.enemies, 'ORCA TACTICAL', '#ef4444');
        break;
      }
    }

    syncMissionTarget();
    return true;
  }

  function startChapter(id, npcs, vehicles, combat, opts) {
    return startMission(id, npcs, vehicles, combat, opts);
  }

  // Backward-compatible legacy launchers
  function startRentCollection(npcs, vehiclesOrCombat, maybeCombat) {
    const vehicles = Array.isArray(vehiclesOrCombat) ? vehiclesOrCombat : getGlobalVehicles(null);
    const combat = Array.isArray(vehiclesOrCombat) ? maybeCombat : vehiclesOrCombat;
    return startMission('m04_hey_arnold', npcs, vehicles, combat, { teleport: true });
  }
  function startMallAmbush(npcs, vehicles, combat) {
    return startMission('m12_crosstown_traffic', npcs, vehicles, combat, { teleport: true });
  }
  function startSeaplaneDelivery(npcs, vehicles, combat) {
    return startMission('m14_cartel_heist', npcs, vehicles, combat, { teleport: true });
  }
  function startBankHeist(npcs, vehicles, combat) {
    return startMission('m13_sinfrontera_bank', npcs, vehicles, combat, { teleport: true });
  }
  function startRacewayFinale(npcs, vehicles, combat) {
    return startMission('m17_savage_glory', npcs, vehicles, combat, { teleport: true });
  }

  function dropPackage() {
    return false;
  }

  // =========================================================================
  // PER-FRAME UPDATE FOR ALL 18 MISSIONS
  // =========================================================================
  function updateActiveMission(dt, player, px, py, npcs, vehicles, combat, onReward, onBanner) {
    const id = state.active;
    if (!id || pendingChoice) return;

    const safeDt = Math.max(0, Math.min(0.25, Number(dt) || 0));
    state.elapsed += safeDt;

    // Countdown timer check
    if (typeof state.timer === 'number') {
      state.timer = Math.max(0, state.timer - safeDt);
      if (state.timer <= 0) {
        failMission(mState.timerFailMsg || 'Time ran out! Retry from Story Log.', npcs, getGlobalVehicles(vehicles), combat, onBanner);
        return;
      }
    }

    // Tactical enemy AI + boss health bar sync + medkit drops + live challenge checks
    updateTacticalEnemies(safeDt, player, px, py, npcs, combat);
    syncBossAndDrops(player, px, py, combat, onReward);
    evaluateLiveChallenge(player, combat);

    const vehList = getGlobalVehicles(vehicles);

    switch (id) {
      case 'm01_prologue': {
        const pen = getLandmark('leonida_penitentiary', LANDMARKS.PENITENTIARY);
        if (state.stage === 0) {
          if (Math.hypot(px - pen.x, py - pen.y) <= 55) {
            state.stage = 1;
            mState.brawlers = spawnAmbushWave(npcs, pen.x + 42, pen.y + 18, [
              { role: 'rusher', name: 'Yard Brawler', hp: 55, armor: 0, shirt: '#ea580c', weapon: 'pistol' },
              { role: 'rusher', name: 'Cellblock Enforcer', hp: 60, armor: 0, shirt: '#ea580c', weapon: 'pistol' }
            ], {
              tag: 'm01_yard_brawl',
              tier: 1,
              spread: 38,
              combat,
              popup: 'YARD BRAWL AMBUSH!',
              callout: {
                speaker: 'Guard Radio',
                line: "Code Red in the south yard! Inmate brawl near the parole desk — initiating lockdown drill!",
                voice: 'police',
                duration: 5.0
              }
            });
            state.objective = 'SURPRISE YARD BRAWL! Take down the 2 hostile inmates before lockdown hits!';
            syncEnemyTargets(mState.brawlers, 'YARD BRAWLER', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.brawlers || [], 'YARD BRAWLER', '#ef4444');
          state.objective = `Survive the surprise yard brawl (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(45, 'Lockdown gates sealed! Retry Prologue from Story Log.');
            playAudio('playStageAdvance');
            const gateX = pen.x + 115;
            const gateY = pen.y + 52;
            state.objective = 'LOCKDOWN DRILL (45s)! Sprint across the yard to the Parole Release Gate!';
            speakDialogue('Lucia', "Early release approved — gotta hit that Parole Gate before lockdown seals the yard!", 'lucia', 5.0);
            state.targets = [{ x: gateX, y: gateY, label: 'PAROLE RELEASE GATE', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 2) {
          const t = state.targets[0];
          if (t && Math.hypot(px - t.x, py - t.y) <= 54) {
            clearTimer();
            speakDialogue('Jason', "Lucia's getting out soon. Gotta stack cash with Brian down in Key Lento first.", 'jason', 5.0);
            completeMission(id, 500, 'PROLOGUE COMPLETE', 'Leonida Dept. of Corrections  +$500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm02_gone_fishing': {
        const marina = mState.marina || getLandmark('brians_marina', LANDMARKS.BRIANS_MARINA);
        if (state.stage === 0) {
          if (player.vehicle && (player.vehicle.isWatercraft || player.vehicle.type === 'boat' || player.vehicle.isSeaplane)) {
            state.stage = 1;
            playAudio('playStageAdvance');
            const w1 = findSafeWaterSpawn((marina.dockWaterX || marina.x + 65) + 180, (marina.dockWaterY || marina.y + 65) + 120, 20);
            const w2 = findSafeWaterSpawn((marina.dockWaterX || marina.x + 65) + 390, (marina.dockWaterY || marina.y + 65) + 40, 20);
            const w3 = findSafeWaterSpawn((marina.dockWaterX || marina.x + 65) + 260, (marina.dockWaterY || marina.y + 65) - 160, 20);
            mState.drops = [
              { x: w1.x, y: w1.y, label: 'BRICK DROP 1', color: '#ff4fa3', collected: false },
              { x: w2.x, y: w2.y, label: 'BRICK DROP 2', color: '#ff4fa3', collected: false },
              { x: w3.x, y: w3.y, label: 'BRICK DROP 3', color: '#ff4fa3', collected: false }
            ];
            state.targets = mState.drops;
            state.objective = 'Pilot the Keys Speedboat through all 3 floating cartel brick drops (0/3).';
            speakDialogue('Donnie', "Nice! Skim those three buoys in the channel — watch for Coast Guard and rival smugglers!", 'donnie', 5.0);
          }
        } else if (state.stage === 1) {
          let done = 0;
          for (let i = 0; i < mState.drops.length; i++) {
            const d = mState.drops[i];
            if (!d.collected && Math.hypot(px - d.x, py - d.y) <= 75) {
              d.collected = true;
              playAudio('playPickup');
              if (combat && combat.spawnPopup) combat.spawnPopup(d.x, d.y, 18, 'BRICK RECOVERED!', '#2ee6d6', 1.2);
            }
            if (d.collected) done++;
          }
          if (done >= 2 && !mState.smugglerTwist) {
            mState.smugglerTwist = true;
            setMusicMood('chase');
            spawnAmbushWave(npcs, marina.x + 40, marina.y + 30, [
              { role: 'rusher', name: 'Smuggler Enforcer', shirt: '#0f766e' },
              { role: 'sniper', name: 'Channel Sniper', shirt: '#134e4a' }
            ], {
              tag: 'm02_smugglers',
              tier: 1,
              spread: 52,
              combat,
              popup: 'SMUGGLER AMBUSH!',
              callout: {
                speaker: 'Cal',
                line: "Heads up! Rival smuggler enforcers and Coast Guard just spotted your wake!",
                voice: 'cal',
                duration: 5.0
              }
            });
            ensureWantedLevel(combat, 2);
          }
          state.objective = `Pilot the Keys Speedboat through all 3 floating cartel brick drops (${done}/3).`;
          if (done >= mState.drops.length) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(95, 'Coast Guard cut off the channel! Retry Gone Fishing.');
            playAudio('playStageAdvance');
            ensureWantedLevel(combat, 2);
            const dockX = marina.dockWaterX || marina.x + 65;
            const dockY = marina.dockWaterY || marina.y + 65;
            state.targets = [{ x: dockX, y: dockY, label: "BRIAN'S MARINA DOCK", color: '#ffcf4d', collected: false }];
            state.objective = "COAST GUARD CHASE (95s)! Race back to Brian's Marina Dock (gold marker)!";
            speakDialogue('Cal', "Coast Guard's lighting up the channel! Gun it back to Brian's Marina before they box you in!", 'cal', 5.2);
          }
        } else if (state.stage === 2) {
          const t = state.targets[0];
          if (t && Math.hypot(px - t.x, py - t.y) <= 96) {
            clearTimer();
            speakDialogue('Brian', "Clean work on the water, kid. Here's your cut.", 'brian', 4.8);
            completeMission(id, 2000, 'GONE FISHING PASSED', "Brian's Boat Works & Marina  +$2,000", npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm03_gear_up': {
        const chucks = mState.chucks || getLandmark('chucks_tackle', LANDMARKS.CHUCKS_TACKLE);
        const marina = mState.marina || getLandmark('brians_marina', LANDMARKS.BRIANS_MARINA);
        if (state.stage === 0) {
          if (Math.hypot(px - chucks.x, py - chucks.y) <= 64) {
            state.stage = 1;
            setMusicMood('heist');
            if (combat && typeof combat.unlockWeapon === 'function') combat.unlockWeapon('rifle');
            if (combat && typeof combat.equipWeaponById === 'function') combat.equipWeaponById('rifle');
            mState.enemies = spawnAmbushWave(npcs, marina.x, marina.y, [
              { role: 'rusher', name: 'Keys Runner', shirt: '#b45309' },
              { role: 'rusher', name: 'Keys Runner', shirt: '#b45309' },
              { role: 'sniper', name: 'Dock Marksman', shirt: '#78350f' }
            ], {
              tag: 'm03_runners_w1',
              tier: 1,
              spread: 62,
              combat,
              popup: 'WAVE 1: DOCK RAIDERS!'
            });
            state.objective = "Rifle equipped! Clear Wave 1 rival runners at Brian's dock.";
            speakDialogue('Jason', "Got the rifle from Chuck's. Time to clear those runners off Brian's dock.", 'jason', 5.0);
            syncEnemyTargets(mState.enemies, 'RIVAL RUNNER', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.enemies || [], 'RIVAL RUNNER', '#ef4444');
          state.objective = `Wave 1: Clear rival runners at Brian's dock (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('boss');
            mState.wave2 = spawnAmbushWave(npcs, marina.x + 30, marina.y - 24, [
              { role: 'boss', name: 'KEYS RUNNER CAPTAIN', hp: 260, armor: 50, weapon: 'shotgun', shirt: '#991b1b' },
              { role: 'rusher', name: 'Keys Flanker', shirt: '#b45309' },
              { role: 'rusher', name: 'Keys Flanker', shirt: '#b45309' }
            ], {
              tag: 'm03_runners_w2',
              tier: 1,
              spread: 65,
              combat,
              popup: 'BOSS: KEYS RUNNER CAPTAIN!',
              callout: {
                speaker: 'Brian',
                line: "Watch out, Jason! Their Captain just stormed the pier with reinforcements!",
                voice: 'brian',
                duration: 5.2
              }
            });
            state.objective = 'BOSS WAVE! Defeat the KEYS RUNNER CAPTAIN & his crew at Brian\'s dock!';
            syncEnemyTargets(mState.wave2, 'KEYS RUNNER', '#ef4444');
          }
        } else if (state.stage === 2) {
          const rem = syncEnemyTargets(mState.wave2 || [], 'KEYS RUNNER', '#ef4444');
          state.objective = `Defeat KEYS RUNNER CAPTAIN & reinforcements (${rem} remaining).`;
          if (rem === 0) {
            speakDialogue('Brian', "That'll keep the Keys quiet for a month. Hell of a fight, Jason.", 'brian', 4.8);
            completeMission(id, 2200, 'GEAR UP PASSED', "Chuck's Tackle & Shot  +$2,200", npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm04_hey_arnold': {
        const arnold = mState.arnold;
        const car = mState.car;
        if (state.stage === 0) {
          if (!arnold || !arnold.alive) {
            karmaScore -= 1;
            saveStoryProgress();
            completeMission(id, 3000, 'HEY ARNOLD! PASSED', 'Ruthless Collection  +$3,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
          state.targets[0].x = arnold.x;
          state.targets[0].y = arnold.y;
          if (Math.hypot(px - arnold.x, py - arnold.y) <= 78) {
            state.stage = 1;
            setMusicMood('chase');
            startTimer(85, 'Arnold got away! Retry Hey Arnold! from Story Log.');
            playAudio('playStageAdvance');
            if (car && !car.destroyed) {
              car.driver = arnold;
              arnold.vehicle = car;
            }
            state.objective = "PURSUIT (85s)! Chase down and stop Arnold's fleeing pickup truck!";
            speakDialogue('Jason', "Hey! Get back here, Arnold! Don't make me wreck that truck!", 'jason', 5.0);
            state.targets = [{ x: car ? car.x : arnold.x, y: car ? car.y : arnold.y, label: "ARNOLD'S PICKUP", color: '#ef4444', collected: false }];
          }
        } else if (state.stage === 1) {
          if (car && !car.destroyed && arnold && arnold.alive) {
            const wp = mState.fleePts[mState.fleeIdx % mState.fleePts.length];
            const dx = wp.x - car.x;
            const dy = wp.y - car.y;
            const distWp = Math.hypot(dx, dy);
            if (distWp < 70) mState.fleeIdx = (mState.fleeIdx + 1) % mState.fleePts.length;
            const desired = Math.atan2(dy, dx);
            let diff = desired - car.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            car.update(safeDt, { throttle: 0.82, steer: Math.max(-1, Math.min(1, diff * 1.8)), brake: false, handbrake: false }, vehList, npcs, combat);
            arnold.x = car.x;
            arnold.y = car.y;
            state.targets[0].x = car.x;
            state.targets[0].y = car.y;

            const distToPlayer = Math.hypot(px - car.x, py - car.y);
            if (car.hp <= car.maxHp * 0.55 || (distToPlayer <= 65 && car.getSpeed() < 65)) {
              state.stage = 2;
              if (state.timer !== null && state.timer >= 25) {
                markChallengeDone(combat, player, onReward);
              }
              clearTimer();
              setMusicMood('heist');
              car.vx = 0;
              car.vy = 0;
              car.driver = null;
              arnold.vehicle = null;
              arnold.handsUp = true;
              mState.bodyguards = spawnAmbushWave(npcs, car.x, car.y, [
                { role: 'rusher', name: "Arnold's Gunman", shirt: '#d97706' },
                { role: 'rusher', name: "Arnold's Gunman", shirt: '#d97706' },
                { role: 'heavy', name: "Arnold's Bodyguard", shirt: '#92400e' }
              ], {
                tag: 'm04_bodyguards',
                tier: 1,
                spread: 62,
                combat,
                popup: 'BODYGUARD AMBUSH!',
                callout: {
                  speaker: 'Arnold',
                  line: "Boys, waste him! I ain't paying Brian a dime!",
                  voice: 'civilian_m',
                  duration: 4.8
                }
              });
              state.objective = "TWIST! Clear Arnold's bodyguard ambush to corner him!";
              syncEnemyTargets(mState.bodyguards, "ARNOLD'S GUARD", '#ef4444');
            }
          } else {
            clearTimer();
            karmaScore -= 1;
            saveStoryProgress();
            completeMission(id, 3000, 'HEY ARNOLD! PASSED', 'Debt Settled (+Ruthless)  +$3,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        } else if (state.stage === 2) {
          const rem = syncEnemyTargets(mState.bodyguards || [], "ARNOLD'S GUARD", '#ef4444');
          state.objective = `Clear Arnold's bodyguards (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 3;
            triggerChoice({
              title: 'MORAL CHOICE: ARNOLD\'S FATE',
              desc: 'Arnold\'s guards are down and he\'s begging for mercy. Spare him for half the cash, or finish him and take everything?',
              optA: 'Spare Arnold (+Honorable, $1,500)',
              optB: 'Kill Arnold (+Ruthless, $3,000)',
              onSelect: (pickKey) => {
                if (pickKey === 'a') {
                  karmaScore += 1;
                  saveStoryProgress();
                  speakDialogue('Jason', "Give me what you've got and skip town, Arnold. Don't come back.", 'jason', 5.2);
                  completeMission(id, 1500, 'HEY ARNOLD! PASSED', 'Spared Arnold (+Honorable)  +$1,500', npcs, vehList, combat, onReward, onBanner);
                } else {
                  karmaScore -= 1;
                  saveStoryProgress();
                  if (arnold) { arnold.hp = 0; arnold.alive = false; }
                  speakDialogue('Brian', "Cold as ice, Jason. Word'll get around not to stiff us.", 'brian', 5.2);
                  completeMission(id, 3000, 'HEY ARNOLD! PASSED', 'Eliminated Arnold (+Ruthless)  +$3,000', npcs, vehList, combat, onReward, onBanner);
                }
              }
            });
          }
        }
        break;
      }

      case 'm05_swamped': {
        const swamp = mState.swamp || getLandmark('grassrivers_swamp', LANDMARKS.GRASSRIVERS);
        if (state.stage === 0) {
          if (player.vehicle && (player.vehicle.isWatercraft || player.vehicle.type === 'airboat' || player.vehicle.type === 'boat')) {
            state.stage = 1;
            setMusicMood('chase');
            playAudio('playStageAdvance');
            const b1 = findSafeWaterSpawn(swamp.x + 190, swamp.y + 110, 18);
            const b2 = findSafeWaterSpawn(swamp.x + 280, swamp.y - 120, 18);
            const b3 = findSafeWaterSpawn(swamp.x - 160, swamp.y + 150, 18);
            mState.bricks = [
              { x: b1.x, y: b1.y, label: "DONNIE'S BRICK 1", color: '#ffcf4d', collected: false },
              { x: b2.x, y: b2.y, label: "DONNIE'S BRICK 2", color: '#ffcf4d', collected: false },
              { x: b3.x, y: b3.y, label: "DONNIE'S BRICK 3", color: '#ffcf4d', collected: false }
            ];
            state.targets = mState.bricks;
            state.objective = "Pilot the Grassrivers Airboat to recover Donnie's 3 lost bricks (0/3).";
            speakDialogue('Cal', "Fan boat's purring! Grab those three packages out in the reeds, Jason!", 'cal', 5.0);
          }
        } else if (state.stage === 1) {
          let done = 0;
          for (let i = 0; i < mState.bricks.length; i++) {
            const b = mState.bricks[i];
            if (!b.collected && Math.hypot(px - b.x, py - b.y) <= 76) {
              b.collected = true;
              playAudio('playPickup');
              if (combat && combat.spawnPopup) combat.spawnPopup(b.x, b.y, 18, 'BRICK RECOVERED!', '#ffcf4d', 1.2);
            }
            if (b.collected) done++;
          }
          state.objective = `Pilot the Grassrivers Airboat to recover Donnie's 3 lost bricks (${done}/3).`;
          if (done >= mState.bricks.length) {
            state.stage = 2;
            setMusicMood('boss');
            mState.bossTimer = 0;
            mState.backupSpawned = false;
            mState.enemies = spawnAmbushWave(npcs, swamp.x - 20, swamp.y - 20, [
              { role: 'boss', name: 'KINGFISHER CAPTAIN', hp: 280, armor: 55, weapon: 'shotgun', shirt: '#3f6212' },
              { role: 'rusher', name: 'Kingfisher Raider', shirt: '#4d7c0f' },
              { role: 'rusher', name: 'Kingfisher Raider', shirt: '#4d7c0f' },
              { role: 'sniper', name: 'Marsh Marksman', shirt: '#365314' }
            ], {
              tag: 'm05_kingfishers',
              tier: 2,
              spread: 66,
              combat,
              popup: 'BOSS: KINGFISHER CAPTAIN!',
              callout: {
                speaker: 'Donnie',
                line: "Ambush! The Kingfisher Captain's waiting at the marsh bank — drop him fast before his backup arrives!",
                voice: 'donnie',
                duration: 5.4
              }
            });
            state.objective = 'AMBUSH! Defeat the KINGFISHER CAPTAIN & his marsh crew!';
            syncEnemyTargets(mState.enemies, 'KINGFISHER', '#ef4444');
          }
        } else if (state.stage === 2) {
          mState.bossTimer = (mState.bossTimer || 0) + safeDt;
          if (!mState.backupSpawned && state.boss && mState.bossTimer >= 26) {
            mState.backupSpawned = true;
            failChallenge(combat, player);
            const extra = spawnAmbushWave(npcs, swamp.x + 50, swamp.y - 40, [
              { role: 'rusher', name: 'Kingfisher Backup', shirt: '#4d7c0f' },
              { role: 'rusher', name: 'Kingfisher Backup', shirt: '#4d7c0f' }
            ], {
              tag: 'm05_kingfishers_bkp',
              tier: 2,
              spread: 55,
              combat,
              popup: 'REINFORCEMENTS ARRIVED!'
            });
            mState.enemies = (mState.enemies || []).concat(extra);
          } else if (!state.boss && !mState.backupSpawned) {
            markChallengeDone(combat, player, onReward);
          }
          const rem = syncEnemyTargets(mState.enemies || [], 'KINGFISHER', '#ef4444');
          state.objective = `Eliminate the Kingfisher Captain & swamp crew (${rem} remaining).`;
          if (rem === 0) {
            speakDialogue('Cal', "Bricks are dry and the Kingfishers are swimming with the gators. Good haul!", 'cal', 5.0);
            completeMission(id, 2800, 'SWAMPED PASSED', 'Grassrivers Wetlands  +$2,800', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm06_discharge_time': {
        const pen = mState.pen || getLandmark('leonida_penitentiary', LANDMARKS.PENITENTIARY);
        const motel = mState.motel || getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        if (state.stage === 0) {
          if (Math.hypot(px - pen.x, py - (pen.y + 24)) <= 65) {
            state.stage = 1;
            setMusicMood('heist');
            if (typeof player.setProtagonist === 'function') player.setProtagonist('lucia');
            else player.protagonist = 'lucia';
            const amb = spawnMissionVehicle(vehList, pen.x + 58, pen.y + 42, 'ambulance', -Math.PI * 0.5, 'm06_amb', { name: 'Stolen Ambulance' });
            mState.amb = amb;
            ensureWantedLevel(combat, 3);
            mState.ambush = spawnAmbushWave(npcs, pen.x + 36, pen.y + 52, [
              { role: 'rusher', name: 'LPD Tactical', baseRole: 'police' },
              { role: 'heavy', name: 'LPD Gate Heavy', baseRole: 'swat' },
              { role: 'sniper', name: 'LPD Marksman', baseRole: 'police' }
            ], {
              tag: 'm06_lpd_ambush',
              tier: 2,
              spread: 60,
              combat,
              popup: 'HEAVY LPD AMBUSH!',
              callout: {
                speaker: 'Lucia',
                line: "Jason's hit! Clear these LPD blockers so I can get us into that ambulance!",
                voice: 'lucia',
                duration: 5.4
              }
            });
            state.objective = 'Playing as LUCIA! Clear the LPD ambush blocking the stolen ambulance!';
            syncEnemyTargets(mState.ambush, 'LPD AMBUSH', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.ambush || [], 'LPD AMBUSH', '#ef4444');
          state.objective = `Clear the LPD gate ambush (${rem} remaining) to reach the ambulance!`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(90, 'Jason bled out before reaching Port Gellhorn! Retry Discharge Time.');
            playAudio('playStageAdvance');
            state.objective = 'ESCAPE (90s)! Race the Stolen Ambulance north to Starlet Motel in Port Gellhorn!';
            speakDialogue('Lucia', "Road's open! Hang on, Jason — burning north to Port Gellhorn!", 'lucia', 5.2);
            state.targets = [{ x: motel.x, y: motel.y + 28, label: 'STARLET MOTEL (PORT GELLHORN)', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - motel.x, py - (motel.y + 28)) <= 118) {
            clearTimer();
            speakDialogue('Lucia', "We made it to Starlet Motel. Hang in there, Jason — I'll get us out of this.", 'lucia', 5.2);
            completeMission(id, 3500, 'DISCHARGE TIME PASSED', 'Chapter 1 Complete!  +$3,500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm07_whats_in_the_bag': {
        const motel = mState.motel || getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        const dump = mState.dumpSpot;
        const amb = mState.ambulance;
        if (state.stage === 0) {
          if (player.vehicle && (player.vehicle === amb || player.vehicle.type === 'ambulance')) {
            state.stage = 1;
            setMusicMood('chase');
            startTimer(80, 'LPD traced the ambulance GPS! Retry Ambulance Chaser.');
            playAudio('playStageAdvance');
            ensureWantedLevel(combat, 2);
            state.objective = 'LPD TRACE (80s)! Dump the hot Ambulance at the canal yard (pink marker)!';
            speakDialogue('Lucia', "LPD choppers are tracing this rig's GPS — gotta dump it in the canal yard fast!", 'lucia', 5.2);
            state.targets = [{ x: dump.x, y: dump.y, label: 'AMBULANCE DUMP SITE', color: '#ff4fa3', collected: false }];
          }
        } else if (state.stage === 1) {
          if (Math.hypot(px - dump.x, py - dump.y) <= 98) {
            state.stage = 2;
            clearTimer();
            mState.patrol = spawnAmbushWave(npcs, dump.x + 50, dump.y - 35, [
              { role: 'rusher', name: 'LPD Patrol', baseRole: 'police' },
              { role: 'rusher', name: 'LPD Patrol', baseRole: 'police' },
              { role: 'sniper', name: 'LPD Spotter', baseRole: 'police' }
            ], {
              tag: 'm07_patrol',
              tier: 2,
              spread: 60,
              combat,
              popup: 'LPD PATROL INTERCEPT!',
              callout: {
                speaker: 'Lucia',
                line: "Ambulance is dumped, but LPD rolled right into the yard! Shake 'em and get back to Starlet Motel!",
                voice: 'lucia',
                duration: 5.0
              }
            });
            state.objective = 'Ambulance ditched! Evade the LPD patrol and return to Starlet Motel!';
            state.targets = [{ x: motel.x, y: motel.y + 24, label: 'STARLET MOTEL', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - motel.x, py - (motel.y + 24)) <= 88) {
            if (combat && combat.clearWanted) combat.clearWanted();
            completeMission(id, 2500, 'AMBULANCE CHASER PASSED', 'Starlet Motel Safe  +$2,500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm08_moses_daily_driver': {
        const watkins = mState.watkins || getLandmark('watkins_auto', LANDMARKS.WATKINS_AUTO);
        const docks = mState.docks || getLandmark('port_gellhorn_docks', LANDMARKS.PORT_GELLHORN_DOCKS);
        if (state.stage === 0) {
          if (Math.hypot(px - watkins.x, py - watkins.y) <= 68) {
            state.stage = 1;
            setMusicMood('heist');
            playAudio('playStageAdvance');
            const targetCar = spawnMissionVehicle(vehList, docks.x, docks.y, 'pickup', 0, 'm08_crawler', { name: "'82 Canis Crawler", color: '#22c55e', hp: 220 });
            mState.targetCar = targetCar;
            mState.guards = spawnAmbushWave(npcs, docks.x + 24, docks.y + 16, [
              { role: 'rusher', name: 'Kolts Dock Guard', shirt: '#7f1d1d' },
              { role: 'heavy', name: 'Kolts Watchman', shirt: '#991b1b' },
              { role: 'sniper', name: 'Dock Lookout', shirt: '#7f1d1d' }
            ], { tag: 'm08_guards', tier: 2, spread: 54 });
            state.objective = "Boost the marked green '82 Canis Crawler from the guarded Port Gellhorn Docks.";
            speakDialogue('Moses', "It's a green '82 Canis Crawler down at the docks. Watch the Kolts guards and bring me THAT exact truck!", 'moses', 5.2);
            state.targets = [{ x: targetCar ? targetCar.x : docks.x, y: targetCar ? targetCar.y : docks.y, label: "'82 CANIS CRAWLER", color: '#22c55e', collected: false }];
          }
        } else if (state.stage === 1) {
          if (player.vehicle && player.vehicle === mState.targetCar) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(90, 'Kolts shut down the strip! Retry Daily Driver.');
            spawnMissionVehicle(vehList, docks.x + 110, docks.y + 50, 'coupe', 0, 'm08_kolts_car', { name: 'Kolts Pursuit Car', color: '#991b1b' });
            spawnAmbushWave(npcs, docks.x + 95, docks.y + 40, [
              { role: 'rusher', name: 'Kolts Pursuer', shirt: '#991b1b' },
              { role: 'rusher', name: 'Kolts Pursuer', shirt: '#991b1b' }
            ], {
              tag: 'm08_pursuit',
              tier: 2,
              spread: 45,
              combat,
              popup: 'KOLTS PURSUIT INBOUND!',
              callout: {
                speaker: 'Lucia',
                line: "Got the Crawler! Kolts pursuit cars are right behind me — flooring it to Watkins Auto Parts!",
                voice: 'lucia',
                duration: 4.8
              }
            });
            state.objective = "CHASE (90s)! Outrun Kolts pursuit and deliver the '82 Canis Crawler to Watkins Auto Parts!";
            state.targets = [{ x: watkins.x, y: watkins.y, label: 'WATKINS AUTO PARTS', color: '#ffcf4d', collected: false }];
          } else if (mState.targetCar) {
            state.targets[0].x = mState.targetCar.x;
            state.targets[0].y = mState.targetCar.y;
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - watkins.x, py - watkins.y) <= 95) {
            if (player.vehicle === mState.targetCar) {
              clearTimer();
              speakDialogue('Moses', "Clean paint, zero VIN flags. She's all yours, Lucia.", 'moses', 5.0);
              completeMission(id, 3200, 'DAILY DRIVER PASSED', 'Watkins Auto Parts  +$3,200', npcs, vehList, combat, onReward, onBanner);
              return;
            } else {
              state.objective = "You need to deliver the marked green '82 Canis Crawler to Watkins Auto Parts!";
            }
          }
        }
        break;
      }

      case 'm09_slam_dunk': {
        const docks = mState.docks || getLandmark('port_gellhorn_docks', LANDMARKS.PORT_GELLHORN_DOCKS);
        const motel = mState.motel || getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'KOLTS GANG', '#ef4444');
          state.objective = `Wave 1: Clear Kolts gang at Port Gellhorn Docks (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 1;
            setMusicMood('boss');
            mState.wave2 = spawnAmbushWave(npcs, docks.x - 24, docks.y + 32, [
              { role: 'boss', name: 'KOLTS ENFORCER', hp: 300, armor: 65, weapon: 'shotgun', shirt: '#7f1d1d' },
              { role: 'rusher', name: 'Kolts Gunman', shirt: '#991b1b' },
              { role: 'rusher', name: 'Kolts Gunman', shirt: '#991b1b' }
            ], {
              tag: 'm09_kolts_boss',
              tier: 2,
              spread: 60,
              combat,
              popup: 'BOSS: KOLTS ENFORCER!',
              callout: {
                speaker: 'Lucia',
                line: "More Kolts pouring out of the warehouse — and their Enforcer Boss has a heavy shotgun!",
                voice: 'lucia',
                duration: 5.2
              }
            });
            state.objective = 'BOSS WAVE! Defeat the KOLTS ENFORCER & his backup at the docks!';
            syncEnemyTargets(mState.wave2, 'KOLTS ENFORCER', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.wave2 || [], 'KOLTS ENFORCER', '#ef4444');
          state.objective = `Defeat KOLTS ENFORCER boss wave (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('heist');
            playAudio('playStageAdvance');
            state.objective = "Grab Dr. Bill's medical supplies crate on the dock (cyan marker).";
            speakDialogue('Lucia', "Kolts Enforcer is down! Grabbing the med crate for Jason.", 'lucia', 4.6);
            state.targets = [{ x: docks.x, y: docks.y, label: 'MEDICAL SUPPLIES', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - docks.x, py - docks.y) <= 60) {
            state.stage = 3;
            setMusicMood('chase');
            playAudio('playPickup');
            state.objective = 'Deliver the medical supplies back to Starlet Motel.';
            state.targets = [{ x: motel.x, y: motel.y + 24, label: 'STARLET MOTEL', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 3) {
          if (Math.hypot(px - motel.x, py - (motel.y + 24)) <= 88) {
            speakDialogue('Jason', "Thanks, Lucia. Those antibiotics already got me feeling human again.", 'jason', 5.0);
            completeMission(id, 3500, 'SLAM DUNK PASSED', 'Medical Supplies Delivered  +$3,500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm10_coffee_break': {
        const motel = mState.motel || getLandmark('starlet_motel', LANDMARKS.STARLET_MOTEL);
        const causeway = mState.causeway || getLandmark('vice_causeway', LANDMARKS.VICE_CAUSEWAY);
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'KOLTS RAIDER', '#ef4444');
          state.objective = `Wave 1: Defend Starlet Motel (Tab to switch Jason ↔ Lucia!) — ${rem} left.`;
          if (rem === 0) {
            state.stage = 1;
            mState.wave2 = spawnAmbushWave(npcs, motel.x - 65, motel.y + 85, [
              { role: 'heavy', name: 'Kolts Breacher', shirt: '#7f1d1d' },
              { role: 'rusher', name: 'Kolts Raider', shirt: '#991b1b' },
              { role: 'rusher', name: 'Kolts Raider', shirt: '#991b1b' },
              { role: 'sniper', name: 'Kolts Rifleman', shirt: '#7f1d1d' }
            ], {
              tag: 'm10_kolts_w2',
              tier: 3,
              spread: 70,
              combat,
              popup: 'WAVE 2: KOLTS ASSAULT!',
              callout: {
                speaker: 'Lucia',
                line: "Second Kolts wave hitting the courtyard! Switch angles with Tab and drop 'em!",
                voice: 'lucia',
                duration: 5.0
              }
            });
            state.objective = 'Wave 2: Repel the escalating Kolts retaliation assault!';
            syncEnemyTargets(mState.wave2, 'KOLTS ASSAULT', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.wave2 || [], 'KOLTS ASSAULT', '#ef4444');
          state.objective = `Wave 2: Defend Starlet Motel (${rem} Kolts left).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(95, 'Kolts blockaded the Causeway! Retry Checking Out.');
            playAudio('playStageAdvance');
            spawnMissionVehicle(vehList, px + 48, py + 24, 'coupe', 0, 'm10_getaway', { name: 'Vice Getaway Coupe', color: '#ff4fa3' });
            ensureWantedLevel(combat, 2);
            state.objective = 'CAUSEWAY RUN (95s)! Race east across the Vice City Causeway (gold marker)!';
            speakDialogue('Dre\'Quan', "Yo Jason, Lucia — Vice City's wide open! Hit the Causeway east before they lock the bridge!", 'drequan', 5.5);
            state.targets = [{ x: causeway.x, y: causeway.y, label: 'VICE CITY CAUSEWAY', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - causeway.x, py - causeway.y) <= 135) {
            clearTimer();
            speakDialogue('Lucia', "Look at that skyline, Jason. Vice City, here we come.", 'lucia', 5.0);
            completeMission(id, 4500, 'CHECKING OUT PASSED', 'Chapter 2 Complete! Switch Unlocked  +$4,500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm11_boobie_time': {
        const club = mState.club || resolveJackOfHearts();
        const lotX = club.x + club.w * 0.5;
        const lotY = club.y + club.h + 62;
        if (state.stage === 0) {
          const inClub = (World && typeof World.getInteriorAt === 'function' && World.getInteriorAt(px, py)?.id === 'int_jack_of_hearts') ||
            Math.hypot(px - mState.entryX, py - mState.entryY) <= 68;
          if (inClub) {
            state.stage = 1;
            setMusicMood('heist');
            mState.enemies = spawnAmbushWave(npcs, lotX, lotY, [
              { role: 'rusher', name: 'Rival Crasher', shirt: '#6b21a8' },
              { role: 'rusher', name: 'Rival Crasher', shirt: '#6b21a8' },
              { role: 'heavy', name: 'Rival Bruiser', shirt: '#581c87' },
              { role: 'sniper', name: 'Lot Shooter', shirt: '#6b21a8' }
            ], {
              tag: 'm11_crashers_w1',
              tier: 3,
              spread: 68,
              combat,
              popup: 'VIP LOT RAID!',
              callout: {
                speaker: 'Real Dimez',
                line: "Yo Boobie, rival crew's storming the VIP lot outside! Jason, Lucia — show 'em how we roll!",
                voice: 'dimez',
                duration: 5.5
              }
            });
            state.objective = 'Rival crew crashing the VIP lot! Step outside Jack of Hearts and clear Wave 1.';
            syncEnemyTargets(mState.enemies, 'RIVAL CREW', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.enemies || [], 'RIVAL CREW', '#ef4444');
          state.objective = `Wave 1: Clear rival crew crashers outside VIP lot (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('boss');
            mState.wave2 = spawnAmbushWave(npcs, lotX + 20, lotY + 25, [
              { role: 'boss', name: 'CROSSTOWN LIEUTENANT', hp: 310, armor: 65, weapon: 'rifle', shirt: '#581c87' },
              { role: 'rusher', name: 'Crosstown Hitter', shirt: '#6b21a8' },
              { role: 'rusher', name: 'Crosstown Hitter', shirt: '#6b21a8' }
            ], {
              tag: 'm11_crashers_boss',
              tier: 3,
              spread: 62,
              combat,
              popup: 'BOSS: CROSSTOWN LIEUTENANT!',
              callout: {
                speaker: 'Boobie',
                line: "That's the Crosstown Lieutenant himself! Drop him and Vice City's gonna know your names!",
                voice: 'boobie',
                duration: 5.2
              }
            });
            state.objective = 'BOSS WAVE! Defeat the CROSSTOWN LIEUTENANT outside Jack of Hearts!';
            syncEnemyTargets(mState.wave2, 'CROSSTOWN CREW', '#ef4444');
          }
        } else if (state.stage === 2) {
          const rem = syncEnemyTargets(mState.wave2 || [], 'CROSSTOWN CREW', '#ef4444');
          state.objective = `Defeat CROSSTOWN LIEUTENANT & crew (${rem} remaining).`;
          if (rem === 0) {
            speakDialogue('Boobie', "Hah! Now THAT is how you make an entrance in Vice City! Drinks on the house!", 'boobie', 5.2);
            completeMission(id, 5000, 'BOOBIE TIME PASSED', 'Jack of Hearts Secured  +$5,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm12_crosstown_traffic': {
        const mall = mState.mall || resolveGalleriaMall();
        if (state.stage === 0) {
          const inMall = (World && typeof World.getInteriorAt === 'function' && World.getInteriorAt(px, py)?.id === 'int_galleria_mall') ||
            Math.hypot(px - (mall.x + mall.w * 0.5), py - (mall.y + mall.h - 26)) <= 68;
          if (inMall) {
            state.stage = 1;
            setMusicMood('heist');
            mState.enemies1F = spawnAmbushWave(npcs, mall.x + mall.w * 0.5, mall.y + mall.h * 0.55, [
              { role: 'rusher', name: '1F Cartel Gunman', z: 0, exact: true },
              { role: 'rusher', name: '1F Cartel Gunman', z: 0, exact: true },
              { role: 'heavy', name: '1F Mall Heavy', z: 0, exact: true },
              { role: 'sniper', name: '1F Atrium Sniper', z: 0, exact: true }
            ], {
              tag: 'm12_1f',
              tier: 3,
              spread: 58,
              combat,
              popup: '1F ATRIUM AMBUSH!',
              callout: {
                speaker: 'Raul',
                line: "Setup! Cartel hitters flooded the 1F Atrium — clear the floor then push upstairs!",
                voice: 'raul',
                duration: 5.4
              }
            });
            state.objective = 'AMBUSH! Clear the Cartel wave on Galleria Mall 1F Atrium.';
            syncEnemyTargets(mState.enemies1F, '1F GUNMAN', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.enemies1F || [], '1F GUNMAN', '#ef4444');
          state.objective = `Clear 1F Atrium Cartel gunmen (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('boss');
            const mezzX = mall.x + mall.w * 0.5;
            const mezzY = mall.y + 42;
            mState.drivePos = { x: mezzX, y: mezzY };
            mState.enemies2F = spawnAmbushWave(npcs, mezzX, mezzY, [
              { role: 'boss', name: 'MALL HITMAN', hp: 320, armor: 70, weapon: 'rifle', z: 28, exact: true },
              { role: 'heavy', name: '2F Enforcer', z: 28, exact: true },
              { role: 'rusher', name: '2F Flanker', z: 28, exact: true }
            ], {
              tag: 'm12_2f',
              tier: 3,
              spread: 50,
              combat,
              popup: '2F BOSS: MALL HITMAN!',
              callout: {
                speaker: 'Lucia',
                line: "1F is clear! Watch the escalators — a Cartel Hitman is holding the 2F Mezzanine!",
                voice: 'lucia',
                duration: 5.2
              }
            });
            state.objective = 'Climb to 2F Mezzanine and defeat the MALL HITMAN & his squad!';
            syncEnemyTargets(mState.enemies2F, '2F MEZZANINE', '#ef4444');
          }
        } else if (state.stage === 2) {
          const rem = syncEnemyTargets(mState.enemies2F || [], '2F MEZZANINE', '#ef4444');
          state.objective = `Defeat MALL HITMAN & 2F defenders (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 3;
            setMusicMood('heist');
            playAudio('playStageAdvance');
            state.objective = "Recover Raul's encrypted hard drive on the 2F Mezzanine (cyan marker).";
            state.targets = [{ x: mState.drivePos.x, y: mState.drivePos.y, z: 28, label: 'ENCRYPTED HARD DRIVE', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 3) {
          const d = mState.drivePos;
          if (Math.hypot(px - d.x, py - d.y) <= 58) {
            playAudio('playPickup');
            speakDialogue('Raul', "You got the drive — Sinfrontera National Bank's vault codes are all here. We're in business.", 'raul', 5.5);
            completeMission(id, 6500, 'CROSSTOWN TRAFFIC PASSED', 'Encrypted Drive Secured  +$6,500', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm13_sinfrontera_bank': {
        const bank = mState.bank || resolveViceBankSpot();
        const newWave = mState.newWave || resolveNewWaveCustomsSpot();
        if (state.stage === 0) {
          if (Math.hypot(px - bank.x, py - bank.y) <= 75) {
            state.stage = 1;
            mState.breachTime = 0;
            state.breachProgress = 0;
            ensureWantedLevel(combat, 3);
            playAudio('playVaultAlarm');
            mState.guards = spawnAmbushWave(npcs, bank.x + 18, bank.y + 42, [
              { role: 'rusher', name: 'LPD SWAT Flanker', baseRole: 'swat' },
              { role: 'heavy', name: 'LPD SWAT Breacher', baseRole: 'swat' },
              { role: 'sniper', name: 'LPD SWAT Marksman', baseRole: 'swat' }
            ], {
              tag: 'm13_swat_w1',
              tier: 3,
              spread: 75,
              combat,
              popup: 'VAULT ALARM TRIGGERED!'
            });
            state.objective = 'VAULT BREACH 0% — Stay inside the Sinfrontera Bank ring and hold off SWAT!';
            speakDialogue('Raul', "Drill's running! Stay inside the vault perimeter while the door cracks!", 'raul', 5.4);
            state.targets = [{ x: bank.x, y: bank.y, label: 'HOLD VAULT BREACH', color: '#ff4fa3', collected: false }];
          }
        } else if (state.stage === 1) {
          const inZone = Math.hypot(px - bank.x, py - bank.y) <= 155;
          if (inZone) {
            mState.breachTime = Math.min(mState.breachDuration, mState.breachTime + safeDt);
          } else {
            failChallenge(combat, player);
          }
          const pct = Math.min(100, Math.round((mState.breachTime / mState.breachDuration) * 100));
          state.breachProgress = pct;
          state.objective = inZone
            ? `VAULT BREACH ${pct}% — Hold the ring against SWAT! (Tab to switch)`
            : `VAULT BREACH PAUSED (${pct}%) — Return to Sinfrontera Bank ring!`;

          if (pct >= 50 && !mState.halfSpoken) {
            mState.halfSpoken = true;
            setMusicMood('boss');
            ensureWantedLevel(combat, 4);
            playAudio('playVaultAlarm');
            spawnAmbushWave(npcs, bank.x - 30, bank.y + 55, [
              { role: 'boss', name: 'SWAT COMMANDER', hp: 340, armor: 80, weapon: 'shotgun' },
              { role: 'rusher', name: 'SWAT Pointman', baseRole: 'swat' },
              { role: 'heavy', name: 'SWAT Shield', baseRole: 'swat' }
            ], {
              tag: 'm13_swat_w2',
              tier: 4,
              spread: 68,
              combat,
              popup: 'BOSS: SWAT COMMANDER!',
              callout: {
                speaker: 'Jason',
                line: "Halfway through the vault! Four-star SWAT Commander just breached the lobby — hold the ring!",
                voice: 'jason',
                duration: 5.2
              }
            });
          }
          if (pct >= 100) {
            state.stage = 2;
            state.breachProgress = null;
            if (!state.challenge.failed) markChallengeDone(combat, player, onReward);
            setMusicMood('chase');
            startTimer(105, 'LPD sealed Downtown Vice City! Retry Sinfrontera Bank.');
            playAudio('playStageAdvance');
            spawnMissionVehicle(vehList, bank.x + 56, bank.y + 30, 'supercar', 0, 'm13_getaway', { name: 'Heist Getaway Supercar', color: '#2ee6d6' });
            state.objective = 'VAULT CRACKED (105s)! Escape to New Wave Customs (cyan marker) to lose 4★ heat!';
            speakDialogue('Lucia', "Bags are full! Hit New Wave Customs before the city locks down!", 'lucia', 5.2);
            state.targets = [{ x: newWave.x, y: newWave.y, label: 'NEW WAVE CUSTOMS', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - newWave.x, py - newWave.y) <= 98) {
            clearTimer();
            speakDialogue('Raul', "Fresh coat of paint, zero heat, fifteen grand each. Legendary score!", 'raul', 5.2);
            completeMission(id, 15000, 'SINFRONTERA BANK PASSED', 'Vault Heist Cleared  +$15,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm14_cartel_heist': {
        const pier = mState.pier || getLandmark('vice_harbor_pier', LANDMARKS.VICE_HARBOR_PIER);
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'CARTEL SQUAD', '#ef4444');
          state.objective = `Wave 1: Eliminate Cartel squad at Port Vice Harbor Pier (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 1;
            setMusicMood('boss');
            mState.capoWave = spawnAmbushWave(npcs, pier.x + 24, pier.y - 12, [
              { role: 'boss', name: 'CARTEL CAPO', hp: 360, armor: 80, weapon: 'rifle', shirt: '#0f172a' },
              { role: 'rusher', name: 'Cartel Sicario', shirt: '#1e293b' },
              { role: 'rusher', name: 'Cartel Sicario', shirt: '#1e293b' }
            ], {
              tag: 'm14_cartel_boss',
              tier: 4,
              spread: 62,
              combat,
              popup: 'BOSS: CARTEL CAPO!',
              callout: {
                speaker: 'Raul',
                line: "The Cartel Capo just stepped off the freighter with his sicarios! Drop him and take the reserves!",
                voice: 'raul',
                duration: 5.4
              }
            });
            state.objective = 'BOSS WAVE! Defeat the CARTEL CAPO & his sicarios on the pier!';
            syncEnemyTargets(mState.capoWave, 'CARTEL CAPO', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.capoWave || [], 'CARTEL CAPO', '#ef4444');
          state.objective = `Defeat CARTEL CAPO & sicarios (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            setMusicMood('heist');
            playAudio('playStageAdvance');
            state.objective = 'Grab the Cartel cash reserves on the pier (gold marker).';
            state.targets = [{ x: pier.x, y: pier.y, label: 'CARTEL CASH RESERVES', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - pier.x, py - pier.y) <= 68) {
            state.stage = 3;
            setMusicMood('chase');
            playAudio('playPickup');
            ensureWantedLevel(combat, 3);
            const escapeSpot = findSafeWaterSpawn((pier.dockWaterX || 5110) + 260, (pier.dockWaterY || 4660) + 260, 22);
            mState.escapeSpot = escapeSpot;
            state.objective = 'Cash secured! Escape across Vice Bay by boat/seaplane (cyan marker).';
            speakDialogue('Jason', "Got the cartel cash! Hit the boat and blast out across Vice Bay!", 'jason', 5.0);
            state.targets = [{ x: escapeSpot.x, y: escapeSpot.y, label: 'VICE BAY ESCAPE', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 3) {
          if (Math.hypot(px - mState.escapeSpot.x, py - mState.escapeSpot.y) <= 118) {
            speakDialogue('Raul', "Chapter 3's wrapped — Vice City belongs to us now!", 'raul', 5.0);
            completeMission(id, 18000, 'THE CARTEL HEIST PASSED', 'Chapter 3 Complete!  +$18,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm15_ocean_beach': {
        const beach = mState.beach || getLandmark('ocean_beach', LANDMARKS.OCEAN_BEACH);
        if (state.stage === 0) {
          const t = state.targets[0];
          if (t && Math.hypot(px - t.x, py - t.y) <= 95) {
            state.stage = 1;
            setMusicMood('heist');
            mState.flankSpawned = false;
            mState.enemies = spawnAmbushWave(npcs, t.x, t.y - 35, [
              { role: 'rusher', name: 'Ocean Drive Assassin', shirt: '#be185d' },
              { role: 'rusher', name: 'Ocean Drive Assassin', shirt: '#be185d' },
              { role: 'sniper', name: 'Rooftop Marksman', shirt: '#831843' }
            ], {
              tag: 'm15_hitters',
              tier: 3,
              spread: 68,
              combat,
              popup: 'DRIVE-BY AMBUSH!',
              callout: {
                speaker: 'Boobie',
                line: "Drive-by ambush on Ocean Drive! Clear those assassins off the strip, Jason & Lucia!",
                voice: 'boobie',
                duration: 5.0
              }
            });
            state.objective = 'DRIVE-BY AMBUSH! Clear the assassins targeting the VIP convoy!';
            syncEnemyTargets(mState.enemies, 'ASSASSIN', '#ef4444');
          }
        } else if (state.stage === 1) {
          const rem = syncEnemyTargets(mState.enemies || [], 'ASSASSIN', '#ef4444');
          if (!mState.flankSpawned && rem <= 1) {
            mState.flankSpawned = true;
            const flank = spawnAmbushWave(npcs, px + 85, py + 45, [
              { role: 'heavy', name: 'Cartel Hitman', shirt: '#831843' },
              { role: 'rusher', name: 'Flank Assassin', shirt: '#be185d' }
            ], {
              tag: 'm15_flank',
              tier: 4,
              spread: 52,
              combat,
              popup: 'FLANKERS INBOUND!'
            });
            mState.enemies = (mState.enemies || []).concat(flank);
          }
          const finalRem = syncEnemyTargets(mState.enemies || [], 'ASSASSIN', '#ef4444');
          state.objective = `Clear the Ocean Drive ambush (${finalRem} remaining).`;
          if (finalRem === 0) {
            state.stage = 2;
            setMusicMood('chase');
            startTimer(85, 'Missed the meet with Abe Gonzalez! Retry Ocean Beach.');
            playAudio('playStageAdvance');
            const abeSpot = findSafeSpawn(beach.x - 45, beach.y + 120, 14, false);
            mState.abeSpot = abeSpot;
            state.objective = 'RACE (85s)! Meet criminal defense attorney Abe Gonzalez at the Ocean Beach terrace!';
            speakDialogue('Abe', "Abe Gonzalez, Esq. If the feds and ORCAs are coming, get to my terrace now before they sweep the strip!", 'abe', 5.5);
            state.targets = [{ x: abeSpot.x, y: abeSpot.y, label: 'ABE GONZALEZ (ATTORNEY)', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - mState.abeSpot.x, py - mState.abeSpot.y) <= 74) {
            clearTimer();
            speakDialogue('Abe', "Smart move hiring me. Keep your heads low — next job is VCIA.", 'abe', 4.8);
            completeMission(id, 10000, 'OCEAN BEACH PASSED', 'Abe Gonzalez Retained  +$10,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm16_vcia_takedown': {
        const runway = mState.runway || { x: 3980, y: 4950 };
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'ORCA GUARD', '#ef4444');
          state.objective = `Storm VCIA Cargo Hangar and clear ORCA guards (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 1;
            setMusicMood('boss');
            startTimer(110, 'Cartel cargo plane took off! Retry VCIA Takedown.');
            mState.breachTime = 0;
            state.breachProgress = 0;
            ensureWantedLevel(combat, 4);
            playAudio('playVaultAlarm');
            mState.reinforce = spawnAmbushWave(npcs, runway.x + 65, runway.y + 45, [
              { role: 'boss', name: 'ORCA LIEUTENANT', hp: 370, armor: 85, weapon: 'rifle' },
              { role: 'heavy', name: 'VCIA SWAT Heavy', baseRole: 'swat' },
              { role: 'rusher', name: 'VCIA SWAT Flanker', baseRole: 'swat' },
              { role: 'sniper', name: 'Runway Sniper', baseRole: 'swat' }
            ], {
              tag: 'm16_swat_boss',
              tier: 4,
              spread: 72,
              combat,
              popup: 'BOSS: ORCA LIEUTENANT!',
              callout: {
                speaker: 'Raul',
                line: "Hangar's ours! Hold the runway cargo plane until the hydraulic lock blows — ORCA Lieutenant is right on you!",
                voice: 'raul',
                duration: 5.5
              }
            });
            state.objective = 'CARGO BREACH 0% (110s)! Hold next to the Cartel Cargo Plane & fight ORCA Lieutenant!';
            state.targets = [{ x: runway.x, y: runway.y, label: 'CARTEL CARGO PLANE (BREACH)', color: '#ff4fa3', collected: false }];
          }
        } else if (state.stage === 1) {
          const inZone = Math.hypot(px - runway.x, py - runway.y) <= 155;
          if (inZone) {
            mState.breachTime = Math.min(mState.breachDuration, mState.breachTime + safeDt);
          } else {
            failChallenge(combat, player);
          }
          const pct = Math.min(100, Math.round((mState.breachTime / mState.breachDuration) * 100));
          state.breachProgress = pct;
          state.objective = inZone
            ? `CARGO BREACH ${pct}% — Fight off ORCA Lieutenant & SWAT on the tarmac!`
            : `CARGO BREACH PAUSED (${pct}%) — Return to the runway plane ring!`;
          if (pct >= 100) {
            state.stage = 2;
            state.breachProgress = null;
            if (!state.challenge.failed) markChallengeDone(combat, player, onReward);
            setMusicMood('chase');
            playAudio('playStageAdvance');
            const exitSpot = findSafeSpawn(runway.x + 360, runway.y - 260, 20, false);
            mState.exitSpot = exitSpot;
            spawnMissionVehicle(vehList, runway.x + 52, runway.y - 24, 'supercar', 0, 'm16_escape', { name: 'Tarmac Escape Car', color: '#ffcf4d' });
            state.objective = 'CARGO SECURED! Escape the VCIA tarmac to the highway exit before time runs out!';
            speakDialogue('Lucia', "Cargo's loaded! Punch it off the VCIA tarmac before the feds seal the gates!", 'lucia', 5.2);
            state.targets = [{ x: exitSpot.x, y: exitSpot.y, label: 'VCIA TARMAC EXIT', color: '#2ee6d6', collected: false }];
          }
        } else if (state.stage === 2) {
          if (Math.hypot(px - mState.exitSpot.x, py - mState.exitSpot.y) <= 118) {
            clearTimer();
            speakDialogue('Raul', "Unbelievable! We just robbed the Cartel right off VCIA's runway!", 'raul', 5.2);
            completeMission(id, 22000, 'VCIA TAKEDOWN PASSED', 'Chapter 4 Complete!  +$22,000', npcs, vehList, combat, onReward, onBanner);
            return;
          }
        }
        break;
      }

      case 'm17_savage_glory': {
        const raceway = mState.raceway || resolveRacewayGeometry();
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'ORCA OPERATIVE', '#ef4444');
          state.objective = `Ambush Vinny's ORCA Scout Captain & squad at Mount Kalaga (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 1;
            setMusicMood('chase');
            startTimer(100, 'ORCA interceptors boxed in Gellhorn Raceway! Retry Savage Glory.');
            playAudio('playStageAdvance');
            const car = spawnMissionVehicle(vehList, px + 44, py + 20, 'supercar', Math.PI, 'm17_veyron', { name: 'Leonida Veyron', color: '#ef4444' });
            state.supercarRef = car;
            ensureWantedLevel(combat, 3);
            state.objective = 'PURSUIT (100s)! Race the Leonida Veyron to Gellhorn Raceway for a 2-lap showdown!';
            speakDialogue('Abe', "Vinny's retreating south! Hit Gellhorn Raceway and outrun his interceptors!", 'abe', 5.2);
            state.targets = [{ x: raceway.entry.x, y: raceway.entry.y, label: 'GELLHORN RACEWAY ENTRY', color: '#ffcf4d', collected: false }];
          }
        } else if (state.stage === 1) {
          if (Math.hypot(px - raceway.entry.x, py - raceway.entry.y) <= 125) {
            state.stage = 2;
            playAudio('playStageAdvance');
            mState.lap = 1;
            mState.cpIdx = 0;
            const cp = raceway.checkpoints[0];
            state.targets = [{ x: cp.x, y: cp.y, label: `LAP 1/2 — ${cp.label}`, color: cp.color, collected: false }];
            state.objective = 'GELLHORN PURSUIT — Lap 1/2: Hit every oval checkpoint at top speed!';
            speakDialogue('Jason', "Two laps on Gellhorn Raceway, Lucia! Keep the pedal buried!", 'jason', 5.0);
          }
        } else if (state.stage === 2) {
          const cp = raceway.checkpoints[mState.cpIdx];
          if (cp && Math.hypot(px - cp.x, py - cp.y) <= 108) {
            playAudio('playPickup');
            mState.cpIdx++;
            if (mState.cpIdx >= raceway.checkpoints.length) {
              if (mState.lap < 2) {
                mState.lap = 2;
                mState.cpIdx = 0;
                playAudio('playStageAdvance');
                speakDialogue('Lucia', "Final lap! One more circuit and Vinny's squad is eating dust!", 'lucia', 4.6);
              } else {
                clearTimer();
                speakDialogue('Abe', "You shook the ORCAs! One last showdown left in Downtown Vice City.", 'abe', 5.2);
                completeMission(id, 25000, 'SAVAGE GLORY PASSED', '2-Lap Gellhorn Pursuit Won  +$25,000', npcs, vehList, combat, onReward, onBanner);
                return;
              }
            }
            const nextCp = raceway.checkpoints[mState.cpIdx];
            state.targets = [{ x: nextCp.x, y: nextCp.y, label: `LAP ${mState.lap}/2 — ${nextCp.label}`, color: nextCp.color, collected: false }];
            state.objective = `GELLHORN PURSUIT — Lap ${mState.lap}/2 (${mState.cpIdx + 1}/${raceway.checkpoints.length})`;
          }
        }
        break;
      }

      case 'm18_end_of_road': {
        const harbor = mState.harbor || getLandmark('vice_harbor_pier', LANDMARKS.VICE_HARBOR_PIER);
        if (state.stage === 0) {
          const rem = syncEnemyTargets(mState.enemies || [], 'ORCA TACTICAL', '#ef4444');
          state.objective = `5★ FINALE — Break through Vinny Capsik's Downtown ORCA vanguard (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 1;
            mState.vinnyEnraged = false;
            spawnMissionVehicle(vehList, px + 50, py + 24, 'supercar', 0, 'm18_car', { name: 'Finale Supercar', color: '#ffcf4d' });
            mState.bossWave = spawnAmbushWave(npcs, harbor.x, harbor.y, [
              { role: 'boss', name: 'VINNY CAPSIK (ORCA COMMANDER)', hp: 420, armor: 100, weapon: 'rifle', shirt: '#020617' },
              { role: 'heavy', name: 'ORCA Elite Heavy', baseRole: 'swat' },
              { role: 'sniper', name: 'ORCA Elite Sniper', baseRole: 'swat' },
              { role: 'rusher', name: 'ORCA Elite Rusher', baseRole: 'swat' }
            ], {
              tag: 'm18_boss',
              tier: 5,
              spread: 68,
              combat,
              popup: 'FINAL BOSS: VINNY CAPSIK!',
              callout: {
                speaker: 'Lucia',
                line: "Vinny's making his last stand at Vice Harbor Pier! Let's finish this together, Jason!",
                voice: 'lucia',
                duration: 5.6
              }
            });
            mState.vinnyEntity = mState.bossWave[0];
            state.objective = 'FINAL SHOWDOWN! Defeat VINNY CAPSIK (ORCA COMMANDER) at Vice Harbor Pier!';
            syncEnemyTargets(mState.bossWave, 'VINNY CAPSIK & ORCAS', '#ef4444');
          }
        } else if (state.stage === 1) {
          // Mid-boss twist when Vinny drops below 50% HP
          if (!mState.vinnyEnraged && mState.vinnyEntity && mState.vinnyEntity.alive && mState.vinnyEntity.hp <= mState.vinnyEntity.maxHp * 0.5) {
            mState.vinnyEnraged = true;
            const extra = spawnAmbushWave(npcs, harbor.x - 45, harbor.y + 35, [
              { role: 'rusher', name: 'ORCA Last Stand', baseRole: 'swat' },
              { role: 'heavy', name: 'ORCA Last Stand', baseRole: 'swat' }
            ], {
              tag: 'm18_boss_enrage',
              tier: 5,
              spread: 56,
              combat,
              popup: 'VINNY CALLS REINFORCEMENTS!',
              callout: {
                speaker: 'Vinny Capsik',
                line: "You think you can walk away from me?! All units, converge on Vice Harbor Pier!",
                voice: 'cartel',
                duration: 5.0
              }
            });
            mState.bossWave = (mState.bossWave || []).concat(extra);
          }

          const rem = syncEnemyTargets(mState.bossWave || [], 'VINNY CAPSIK & ORCAS', '#ef4444');
          state.objective = `Defeat VINNY CAPSIK & his ORCA guard at Vice Harbor Pier (${rem} remaining).`;
          if (rem === 0) {
            state.stage = 2;
            triggerChoice({
              title: 'FINAL FATE: THE END OF THE ROAD',
              desc: 'Vinny Capsik is down and the Vice Harbor score sits between you. Do Jason and Lucia trust each other and build a life together, or take the whole score and vanish?',
              optA: 'Trust Each Other (+Honorable, $50,000)',
              optB: 'Take the Score & Run (+Ruthless, $75,000)',
              onSelect: (pickKey) => {
                if (pickKey === 'a') {
                  karmaScore += 2;
                  saveStoryProgress();
                  speakDialogue('Jason', "Trust? Trust. Always, Lucia. Vice City is ours.", 'jason', 6.0);
                  completeMission(id, 50000, 'CAMPAIGN COMPLETE — TRUST', 'Honorable Ending  +$50,000', npcs, vehList, combat, onReward, onBanner, { finale: true });
                } else {
                  karmaScore -= 2;
                  saveStoryProgress();
                  speakDialogue('Lucia', "Every dime, zero loose ends. Leonida will remember our names.", 'lucia', 6.0);
                  completeMission(id, 75000, 'CAMPAIGN COMPLETE — OUTLAW LEGEND', 'Ruthless Ending  +$75,000', npcs, vehList, combat, onReward, onBanner, { finale: true });
                }
              }
            });
          }
        }
        break;
      }
    }

    syncMissionTarget();
  }

  function updateFreeRoamTrigger(player, px, py, npcs, vehicles, combat) {
    const brian = ensureBrianNpc(npcs);
    const brianSpot = brian ? { x: brian.x, y: brian.y } : getBrianSpot();
    const prog = getStoryProgress();

    if (!prog.nextChapter) {
      if (state.targets.length > 0 && state.targets[0].isFreeRoamTrigger) {
        state.targets = [];
      }
      syncMissionTarget();
      return;
    }

    const nextMeta = CAMPAIGN_BY_ID[prog.nextChapter];
    const label = nextMeta ? `STORY ${String(nextMeta.num).padStart(2, '0')}: ${nextMeta.title.toUpperCase()}` : 'BRIAN (STORY START)';

    if (!state.targets[0] || !state.targets[0].isFreeRoamTrigger) {
      state.targets = [{
        x: brianSpot.x,
        y: brianSpot.y,
        label,
        color: '#ffcf4d',
        collected: false,
        isFreeRoamTrigger: true
      }];
    } else {
      state.targets[0].x = brianSpot.x;
      state.targets[0].y = brianSpot.y;
      state.targets[0].label = label;
    }
    syncMissionTarget();

    const onFoot = !player || !player.vehicle;
    const dist = Math.hypot(px - brianSpot.x, py - brianSpot.y);
    if (!brianTriggerArmed) {
      if (dist > BRIAN_REARM_RADIUS) brianTriggerArmed = true;
      brianInteractPressed = false;
      hideBrianInteractPrompt();
      return;
    }
    if (onFoot && dist <= BRIAN_TRIGGER_RADIUS) {
      showBrianInteractPrompt(nextMeta ? nextMeta.title : '');
      if (brianInteractPressed) {
        brianInteractPressed = false;
        brianTriggerArmed = false;
        hideBrianInteractPrompt();
        startMission(prog.nextChapter, npcs, vehicles, combat, { teleport: true });
      }
    } else {
      brianInteractPressed = false;
      hideBrianInteractPrompt();
    }
  }

  function update(dt, player, npcs, vehicles, combat, onReward, onBanner) {
    if (state.subtitleTimer > 0) {
      state.subtitleTimer = Math.max(0, state.subtitleTimer - dt);
      if (state.subtitleTimer <= 0) state.subtitle = '';
    }

    const px = player && player.vehicle ? player.vehicle.x : (player ? player.x : LANDMARKS.DOWNTOWN_VICE.x);
    const py = player && player.vehicle ? player.vehicle.y : (player ? player.y : LANDMARKS.DOWNTOWN_VICE.y);

    if (!state.active) {
      updateFreeRoamTrigger(player, px, py, npcs, vehicles, combat);
      return;
    }

    ensureBrianNpc(npcs);
    updateActiveMission(dt, player, px, py, npcs, vehicles, combat, onReward, onBanner);
  }

  function getActiveTarget() {
    for (let i = 0; i < state.targets.length; i++) {
      if (!state.targets[i].collected) return state.targets[i];
    }
    return null;
  }

  // =========================================================================
  // ALL 22 CANONICAL GTA 6 SIDE MISSION STRANDS & STRANGERS & FREAKS (S01-S22)
  // =========================================================================
  const SIDE_STRANDS = [
    {
      id: 's01_skunk_ape',
      code: 'S01',
      title: 'Skunk Ape Hunt',
      giver: 'Kirk',
      giverRole: 'kirk',
      chapter: 'Ch. 1–2+',
      protagonist: 'both',
      landmarkKey: 'grassrivers_swamp',
      summary: 'Follow Skunk Ape flyers in Key Lento and meet Kirk at night in Grassrivers for tree effigies and a chopper tranquilizer chase.',
      missable: false,
      completed: false
    },
    {
      id: 's02_mckittrick_farm',
      code: 'S02',
      title: 'McKittrick Farm Crop Duster',
      giver: 'Kyle McKittrick',
      giverRole: 'kyle',
      chapter: 'Ch. 2–3',
      protagonist: 'both',
      landmarkKey: 'mckittrick_farm',
      summary: 'Fly low-altitude crop dusting runs for Kyle McKittrick south of Mount Kalaga and raid a chemical warehouse.',
      missable: false,
      completed: false
    },
    {
      id: 's03_thrillbilly_mud_club',
      code: 'S03',
      title: 'Thrillbilly Mud Club',
      giver: 'Billy',
      giverRole: 'billy',
      chapter: 'Ch. 2–3',
      protagonist: 'both',
      landmarkKey: 'thrillbilly_mud_club',
      summary: "Join Billy's North Kelly County dirt-bike crew across a 5-mission motocross & robbery arc.",
      missable: false,
      completed: false
    },
    {
      id: 's04_kentons_treasure_dives',
      code: 'S04',
      title: "Kenton's Treasure Dives",
      giver: 'Kenton Rees',
      giverRole: 'kenton',
      chapter: 'Ch. 1–3',
      protagonist: 'both',
      landmarkKey: 'kentons_dive_shop',
      summary: 'Scuba dive 7 sunken shipwrecks across the Leonida Keys reef and finish the Maritime Disputes cargo finale.',
      missable: false,
      completed: false
    },
    {
      id: 's05_shirleys_rum',
      code: 'S05',
      title: "Get Shirley's Rum",
      giver: 'Shirley',
      giverRole: 'shirley',
      chapter: 'Ch. 1',
      protagonist: 'both',
      landmarkKey: 'shirleys_house',
      summary: "Fetch spiced rum for Jason's Key Lento neighbor Shirley and uncover her ~$1,300 hidden parrot-cage stash.",
      missable: true,
      completed: false
    },
    {
      id: 's06_moses_vehicles',
      code: 'S06',
      title: 'Steal Vehicles for Moses',
      giver: 'Moses Watkins',
      giverRole: 'moses',
      chapter: 'Ch. 2+',
      protagonist: 'both',
      landmarkKey: 'watkins_auto',
      summary: 'Boost marked rides across Port Gellhorn for Watkins Auto Parts to earn fence cash and unlock Scooter Bros.',
      missable: false,
      completed: false
    },
    {
      id: 's07_yasmani_robberies',
      code: 'S07',
      title: "Yasmani's Robbery Jobs",
      giver: 'Yasmani',
      giverRole: 'yasmani',
      chapter: 'Ch. 3+',
      protagonist: 'both',
      landmarkKey: 'jack_of_hearts',
      summary: 'Unlock the Snap Gun and pull jewelry store, ATM, payday loan, and armored security van hits in Vice City.',
      missable: false,
      completed: false
    },
    {
      id: 's08_randys_wish_list',
      code: 'S08',
      title: "Randy's Wish List",
      giver: 'Randy',
      giverRole: 'randy',
      chapter: 'Ch. 3+',
      protagonist: 'both',
      landmarkKey: 'randys_garage',
      summary: "Use the Key Cloner to boost and deliver 16 exotic supercars to Randy's Garage in West Vice City.",
      missable: false,
      completed: false
    },
    {
      id: 's09_eddie_acosta_party',
      code: 'S09',
      title: "Attend Eddie Acosta's Party",
      giver: 'Eddie Acosta',
      giverRole: 'eddie',
      chapter: 'Ch. 4',
      protagonist: 'both',
      landmarkKey: 'ocean_beach',
      summary: 'Meet Eddie Acosta at the Y Hotel pool bar and survive a chaotic Heathcliff Heights afterparty.',
      missable: false,
      completed: false
    },
    {
      id: 's10_brets_hunting',
      code: 'S10',
      title: "Veteran Hunted & Bret's Hunting Decks",
      giver: 'Bret Vogel',
      giverRole: 'bret',
      chapter: 'Ch. 2+',
      protagonist: 'jason',
      landmarkKey: 'brets_hunting_hq',
      summary: 'Team up with Army buddy Bret Vogel at Killtelligence HQ to track 15 hunting target decks and legendary wildlife.',
      missable: false,
      completed: false
    },
    {
      id: 's11_tyrone_kitty_litter',
      code: 'S11',
      title: 'Take Out Kitty Litter & Spin On This',
      giver: 'Tyrone',
      giverRole: 'tyrone',
      chapter: 'Ch. 3+',
      protagonist: 'jason',
      landmarkKey: 'sinfrontera_bank',
      summary: 'Crack door codes and clear heavily guarded Balsero cartel drug labs across Vice City for Tyrone.',
      missable: false,
      completed: false
    },
    {
      id: 's12_yagos_street_races',
      code: 'S12',
      title: "Yago's Street Races",
      giver: 'Yago Jiménez',
      giverRole: 'yago',
      chapter: 'Ch. 3',
      protagonist: 'jason',
      landmarkKey: 'gellhorn_raceway',
      summary: "Run Hit 'n' Run VC street races against Yago Jiménez for race cash and a free custom tuner car (timed).",
      missable: true,
      completed: false
    },
    {
      id: 's13_petes_deliveries',
      code: 'S13',
      title: "The Last Mile & Pete's Deliveries",
      giver: 'Pilot Pete',
      giverRole: 'pete',
      chapter: 'Ch. 4+',
      protagonist: 'jason',
      landmarkKey: 'vcia_hangar',
      summary: 'Fly 5 low-altitude aerial smuggling and cargo-drop runs for Pilot Pete across Leonida airfields.',
      missable: false,
      completed: false
    },
    {
      id: 's14_cellerica_cult',
      code: 'S14',
      title: 'Cellerica MLM Cult Strand',
      giver: 'Andy',
      giverRole: 'andy',
      chapter: 'Ch. 3+',
      protagonist: 'lucia',
      landmarkKey: 'andys_house',
      summary: 'Infiltrate the Cellerica wellness MLM cult in Bellville across a 5-mission initiation arc.',
      missable: false,
      completed: false
    },
    {
      id: 's15_alien_abduction',
      code: 'S15',
      title: 'Alien Abduction / UFO Dream',
      giver: 'Hidden Encounter',
      giverRole: 'cal',
      chapter: 'Ch. 2+',
      protagonist: 'both',
      landmarkKey: 'starlet_motel',
      summary: 'Investigate the flickering abandoned car near Starlet Motel between 2–4 a.m. to trigger the UFO dream.',
      missable: false,
      completed: false
    },
    {
      id: 's16_no_flushers',
      code: 'S16',
      title: 'The No Flushers — The Final Flush',
      giver: 'Dr. Merle',
      giverRole: 'merle',
      chapter: 'Ch. 2–3+',
      protagonist: 'both',
      landmarkKey: 'starlet_motel',
      summary: "Scan a Stop! Don't Flush poster and assist Dr. Merle at the sewage plant for a permanent Max Stamina boost.",
      missable: false,
      completed: false
    },
    {
      id: 's17_freddies_bunker',
      code: 'S17',
      title: "Freddie's Bunker (Hurricane Encounter)",
      giver: 'Freddie',
      giverRole: 'brian',
      chapter: 'Ch. 2+',
      protagonist: 'both',
      landmarkKey: 'freddies_bunker',
      summary: "Explore the NW Lake Leonida bunker tunnel and escape during a hurricane warning in Freddie's Dubsta 6x6.",
      missable: false,
      completed: false
    },
    {
      id: 's18_papa_audacity',
      code: 'S18',
      title: 'Papa Audacity (Stuntman)',
      giver: 'Papa Audacity',
      giverRole: 'audacity',
      chapter: 'Ch. 3+',
      protagonist: 'both',
      landmarkKey: 'ocean_beach',
      summary: 'Meet stunt legend Papa Audacity on South Ocean Beach for Audacity Coin stunt promotions and jump challenges.',
      missable: false,
      completed: false
    },
    {
      id: 's19_dodos_rising',
      code: 'S19',
      title: 'Dodos Rising (Animal Rights Protesters)',
      giver: 'Activists',
      giverRole: 'cal',
      chapter: 'Ch. 3–4',
      protagonist: 'both',
      landmarkKey: 'vcia_hangar',
      summary: 'Check the protest south of VCIA to kick off a 4-mission animal rights & chimp sanctuary comedy strand.',
      missable: false,
      completed: false
    },
    {
      id: 's20_missing_tourists',
      code: 'S20',
      title: "Gellhorn's Missing Tourists (Parts 1–3)",
      giver: 'Investigation',
      giverRole: 'moses',
      chapter: 'Ch. 2+',
      protagonist: 'both',
      landmarkKey: 'watkins_auto',
      summary: 'Inspect the closed hangar beside Watkins Auto Parts and follow crime photos across Kelly County.',
      missable: false,
      completed: false
    },
    {
      id: 's21_dunks_robbery_tips',
      code: 'S21',
      title: "Dunk's Robbery Tips & Timed Calls",
      giver: 'Dunk',
      giverRole: 'donnie',
      chapter: 'Ch. 3–4',
      protagonist: 'both',
      landmarkKey: 'pgh_docks',
      summary: "Follow Dunk's store stick-up leads and answer the time-sensitive 'This is a Free Call From...' hourglass call.",
      missable: true,
      completed: false
    },
    {
      id: 's22_jasons_house_repairs',
      code: 'S22',
      title: "Jason's House Repairs",
      giver: 'Jason Duval',
      giverRole: 'brian',
      chapter: 'Ch. 1',
      protagonist: 'jason',
      landmarkKey: 'jasons_house',
      summary: "Repair all 5 spots around Jason's Key Lento house (steps, roof, railing, wall, paint) for $1,000 and relationship boost.",
      missable: false,
      completed: false
    }
  ];

  const SIDE_LANDMARK_FALLBACKS = {
    grassrivers_swamp: { x: 3750, y: 5750 },
    mckittrick_farm: { x: 2680, y: 1740 },
    thrillbilly_mud_club: { x: 2380, y: 1960 },
    kentons_dive_shop: { x: 1840, y: 7260 },
    shirleys_house: { x: 1960, y: 7020 },
    jasons_house: { x: 1910, y: 7020 },
    watkins_auto: { x: 2270, y: 2678 },
    jack_of_hearts: { x: 4738, y: 4278 },
    randys_garage: { x: 4040, y: 4180 },
    ocean_beach: { x: 5580, y: 4280 },
    brets_hunting_hq: { x: 3820, y: 1280 },
    sinfrontera_bank: { x: 4752, y: 3862 },
    gellhorn_raceway: { x: 2360, y: 3185 },
    vcia_hangar: { x: 3938, y: 5208 },
    andys_house: { x: 3240, y: 3320 },
    starlet_motel: { x: 2065, y: 2495 },
    freddies_bunker: { x: 2880, y: 2480 },
    pgh_docks: { x: 1690, y: 2655 }
  };

  function trackSideStrand(strandId, playerArg, gameArg) {
    const query = String(strandId || '').toLowerCase();
    const strand = SIDE_STRANDS.find((s) =>
      s.id.toLowerCase() === query || s.code.toLowerCase() === query
    );
    if (!strand) return false;

    const lm = getLandmark(strand.landmarkKey, SIDE_LANDMARK_FALLBACKS[strand.landmarkKey] || LANDMARKS.DOWNTOWN_VICE);
    const safePos = findSafeSpawn(lm.x, lm.y, 14, false);

    const player = playerArg || getGlobalPlayer();
    if (player && (strand.protagonist === 'jason' || strand.protagonist === 'lucia')) {
      if (typeof player.setProtagonist === 'function') {
        player.setProtagonist(strand.protagonist);
      } else {
        player.protagonist = strand.protagonist;
      }
    }

    // Teleport player safely near the side strand's landmark
    if (player) {
      if (player.vehicle) {
        player.vehicle.driver = null;
        player.vehicle = null;
      }
      player.x = safePos.x;
      player.y = safePos.y;
      player.vx = 0;
      player.vy = 0;
      player.z = World && typeof World.getElevation === 'function' ? (World.getElevation(safePos.x, safePos.y, 0) || 0) : 0;
      const cam = (gameArg && gameArg.camera) || (window.Leonida.Main && window.Leonida.Main.game && window.Leonida.Main.game.camera);
      if (cam) {
        cam.x = safePos.x;
        cam.y = safePos.y;
      }
    } else {
      teleportPlayerNear(safePos.x, safePos.y, false);
    }

    // Set map waypoint target when in free roam
    if (!state.active) {
      state.title = `${strand.code}: ${strand.title.toUpperCase()}`;
      state.objective = `Meet ${strand.giver} — ${strand.summary}`;
      state.targets = [{
        x: safePos.x,
        y: safePos.y,
        z: 0,
        label: `${strand.code}: ${strand.title}`,
        color: '#ec4899',
        collected: false
      }];
      syncMissionTarget();
    }

    // Speak the quest giver's intro greeting via Audio.speakLine
    const castMap = (window.Leonida.Entities && window.Leonida.Entities.STORY_CAST) || {};
    const castEntry = (strand.giverRole && castMap[strand.giverRole]) || null;
    const greetingLine = (castEntry && castEntry.greeting) || `${strand.title}: ${strand.summary}`;
    const voiceRole = (castEntry && castEntry.voiceRole) || 'brian';
    setSubtitle(`${strand.giver}: "${greetingLine}"`, 5.4);
    const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
    if (audioSys) {
      if (typeof audioSys.speakLine === 'function') {
        audioSys.speakLine(greetingLine, voiceRole, { priority: 3 });
      } else if (typeof audioSys.speak === 'function') {
        audioSys.speak(greetingLine, voiceRole, { priority: 3 });
      }
    }

    // Show crisp toast / popup
    const toastMsg = `📍 ${strand.code} ${strand.title} — ${strand.giver}`;
    if (gameArg && typeof gameArg.showToast === 'function') {
      gameArg.showToast(toastMsg);
    } else if (typeof document !== 'undefined') {
      const toastEl = document.getElementById('map-toast');
      if (toastEl) {
        toastEl.textContent = toastMsg;
        toastEl.classList.remove('hidden');
        setTimeout(() => toastEl.classList.add('hidden'), 3200);
      }
    }
    const combatSys = (gameArg && gameArg.combat) || (window.Leonida && window.Leonida.Combat);
    if (combatSys && typeof combatSys.spawnPopup === 'function') {
      combatSys.spawnPopup(safePos.x, safePos.y, 34, `${strand.code}: ${strand.title}`, '#ec4899', 1.6);
    }

    return true;
  }

  const api = {
    state,
    CAMPAIGN,
    LANDMARKS,
    CHAPTERS,
    CHAPTER_ORDER,
    completedMissions,
    get karmaScore() { return karmaScore; },
    set karmaScore(v) { karmaScore = Number(v) || 0; saveStoryProgress(); },
    get switchUnlocked() { return switchUnlocked; },
    set switchUnlocked(v) { switchUnlocked = !!v; saveStoryProgress(); },
    get pendingChoice() { return pendingChoice; },
    set pendingChoice(v) { pendingChoice = v || null; },
    getCriminalProfile,
    resolveChoice,
    getBrianSpot,
    startMission,
    startChapter,
    startRentCollection,
    startMallAmbush,
    startSeaplaneDelivery,
    startBankHeist,
    startRacewayFinale,
    spawnTacticalEnemy,
    spawnAmbushWave,
    failMission,
    getStoryProgress,
    resetToFreeRoam,
    dropPackage,
    setSubtitle,
    SIDE_STRANDS,
    trackSideStrand,
    update,
    getActiveTarget
  };

  return api;
})();
