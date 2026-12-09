window.Leonida = window.Leonida || {};

window.Leonida.Entities = (function () {
  const { VEHICLES, NPC_PARTS } = window.Leonida.Config;
  const World = window.Leonida.World;
  const Audio = window.Leonida.Audio;

  const VEHICLE_MASS = {
    supercar: 0.9,
    coupe: 0.95,
    sedan: 1.0,
    police: 1.15,
    pickup: 1.4,
    van: 1.55,
    icecream: 1.7,
    ambulance: 1.75,
    swat: 2.2,
    seaplane: 1.35,
    swift: 0.82,
    corolla: 0.96,
    porsche: 0.92,
    ferrari: 0.90,
    lamborghini: 0.94,
    fortuner: 1.55,
    bus: 2.6,
    semitruck: 3.0,
    boat: 1.25,
    airboat: 0.95,
    dirtbike: 0.55,
    cropduster: 1.2,
    heli: 1.9,
    jetski: 0.62,
    crawler: 1.45,
    zorruso: 0.88,
    dubsta: 1.85,
    catering: 2.35
  };

  const BODY_BUILDS = ['regular', 'regular', 'woman', 'woman', 'heavy'];
  const BUILD_SCALES = {
    regular: 1.0,
    woman: 0.94,
    heavy: 1.16
  };

  const JACKET_ACCENTS = ['#ff4fa3', '#2ee6d6', '#ffcf4d', '#f8fafc', '#fb923c', '#a855f7', '#38bdf8', null, null];
  const JACKET_STYLES = ['none', 'none', 'bomber', 'blazer', 'vest', 'hoodie'];
  const SHADES_STYLES = ['aviator', 'wayfarer', 'sport'];
  const SHADES_COLORS = ['#0f172a', '#1e293b', '#38bdf8', '#f43f5e', '#fbbf24'];
  const SHOE_COLORS = ['#0f172a', '#f8fafc', '#78350f', '#334155', '#e11d48'];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(current, target, t) {
    const diff = normalizeAngle(target - current);
    return normalizeAngle(current + diff * clamp(t, 0, 1));
  }

  function expSmooth(rate, dt) {
    return 1 - Math.exp(-rate * Math.max(0, dt));
  }

  // Reference speed for moveSpeedNorm (0..1) across all humans
  const HUMAN_REF_SPEED = 132;

  // Stylish Leonida player outfits for Boutique cycling
  const PLAYER_OUTFITS = [
    { name: 'Classic Vice Teal', shirt: '#2ee6d6', pants: '#1e293b', accent: '#ff4fa3', jacketStyle: 'bomber', shoes: '#f8fafc' },
    { name: 'Midnight Tux', shirt: '#0f172a', pants: '#020617', accent: '#e2e8f0', jacketStyle: 'blazer', shoes: '#0f172a' },
    { name: 'Sunset Coral', shirt: '#ff6b6b', pants: '#f1f5f9', accent: '#ffcf4d', jacketStyle: 'none', shoes: '#f8fafc' },
    { name: 'Street Olive', shirt: '#4d7c0f', pants: '#292524', accent: '#f59e0b', jacketStyle: 'vest', shoes: '#334155' },
    { name: 'Miami White', shirt: '#f8fafc', pants: '#e2e8f0', accent: '#38bdf8', jacketStyle: 'blazer', shoes: '#f8fafc' },
    { name: 'Neon Racer', shirt: '#7c3aed', pants: '#0f172a', accent: '#22d3ee', jacketStyle: 'bomber', shoes: '#e11d48' }
  ];

  function sampleElevation(x, y, currentZ) {
    if (World && typeof World.getElevation === 'function') {
      const z = World.getElevation(x, y, Number.isFinite(currentZ) ? currentZ : 0);
      return Number.isFinite(z) ? z : 0;
    }
    return 0;
  }

  function sampleSlope(x, y, heading, currentZ) {
    if (World && typeof World.getSlope === 'function') {
      const s = World.getSlope(x, y, heading || 0, Number.isFinite(currentZ) ? currentZ : 0);
      if (s && typeof s === 'object') {
        const pitch = Number.isFinite(s.pitchSlope)
          ? s.pitchSlope
          : (Number.isFinite(s.pitch) ? s.pitch : 0);
        const roll = Number.isFinite(s.rollSlope)
          ? s.rollSlope
          : (Number.isFinite(s.roll) ? s.roll : 0);
        return { pitch, roll };
      }
    }
    return { pitch: 0, roll: 0 };
  }

  // Multi-body NPC appearance generator using shared modular body parts
  function generateBodyParts(role) {
    if (role === 'police') {
      const hasShades = Math.random() < 0.55;
      const build = Math.random() < 0.28 ? 'woman' : Math.random() < 0.25 ? 'heavy' : 'regular';
      return {
        skin: pick(NPC_PARTS.skins),
        hair: '#111827',
        top: '#1e3a8a',
        bottom: '#0f172a',
        hat: 'police_cap',
        badge: true,
        shades: hasShades,
        shadesStyle: hasShades ? 'aviator' : 'none',
        shadesColor: '#0f172a',
        jacketAccent: '#3b82f6',
        jacketStyle: 'uniform',
        tankTop: false,
        shorts: false,
        shoes: '#020617',
        build,
        bodyScale: BUILD_SCALES[build]
      };
    }
    if (role === 'swat') {
      const build = Math.random() < 0.45 ? 'heavy' : 'regular';
      return {
        skin: pick(NPC_PARTS.skins),
        hair: '#0f172a',
        top: '#111827',
        bottom: '#020617',
        hat: 'helmet',
        badge: true,
        shades: true,
        shadesStyle: 'tactical',
        shadesColor: '#1e293b',
        jacketAccent: '#475569',
        jacketStyle: 'tactical',
        tankTop: false,
        shorts: false,
        shoes: '#020617',
        build,
        bodyScale: BUILD_SCALES[build]
      };
    }
    if (role === 'player') {
      return {
        skin: '#e5b28a',
        hair: '#2b1b12',
        top: '#ff4fa3',
        bottom: '#1e293b',
        hat: 'none',
        badge: false,
        shades: true,
        shadesStyle: 'aviator',
        shadesColor: '#0f172a',
        jacketAccent: '#2ee6d6',
        jacketStyle: 'bomber',
        tankTop: false,
        shorts: false,
        shoes: '#f8fafc',
        build: 'regular',
        bodyScale: 1.0
      };
    }

    const build = pick(BODY_BUILDS);
    const hasShades = Math.random() < 0.38;
    const tankTop = Math.random() < 0.42;
    const shorts = Math.random() < 0.48;
    const jacketStyle = tankTop ? 'none' : pick(JACKET_STYLES);

    return {
      skin: pick(NPC_PARTS.skins),
      hair: pick(NPC_PARTS.hairs),
      top: pick(NPC_PARTS.tops),
      bottom: pick(NPC_PARTS.bottoms),
      hat: pick(NPC_PARTS.hats),
      badge: false,
      shades: hasShades,
      shadesStyle: hasShades ? pick(SHADES_STYLES) : 'none',
      shadesColor: hasShades ? pick(SHADES_COLORS) : null,
      jacketAccent: jacketStyle !== 'none' ? pick(JACKET_ACCENTS) : null,
      jacketStyle,
      tankTop,
      shorts,
      shoes: pick(SHOE_COLORS),
      build,
      bodyScale: BUILD_SCALES[build]
    };
  }

  const MALE_FIRST_NAMES = [
    'Carlos', 'Mateo', 'Devon', 'Marco', 'Trey', 'Diego', 'Rico', 'Dante',
    'Luis', 'Ray', 'Vince', 'Andre', 'Manny', 'Cole', 'Hector', 'Javier'
  ];
  const FEMALE_FIRST_NAMES = [
    'Sofia', 'Elena', 'Camila', 'Maya', 'Valeria', 'Chloe', 'Nadia', 'Carmen',
    'Rosa', 'Tasha', 'Gaby', 'Isabella', 'Sienna', 'Dani', 'Luna', 'Bianca'
  ];
  const CIVILIAN_PERSONALITIES = ['tourist', 'local', 'business', 'beachgoer', 'biker'];

  const AMBIENT_BARKS = {
    tourist: [
      'Vice Beach is packed today.',
      'Need to hit the Galleria Mall.',
      'Love this sunset.',
      'Did you see that supercar?!',
      'Where is Ocean Drive again?'
    ],
    local: [
      'Traffic on I-97 is wild.',
      'Vice Beach is packed today.',
      'Need to hit the Galleria Mall.',
      'Hey, watch the shoes!',
      'Love this sunset.'
    ],
    business: [
      'Traffic on I-97 is wild.',
      'Need to hit the Galleria Mall.',
      'Hey, watch the shoes!',
      'Late for my Downtown meeting.',
      'Did you see that supercar?!'
    ],
    beachgoer: [
      'Vice Beach is packed today.',
      'Love this sunset.',
      'Did you see that supercar?!',
      'Ocean breeze feels amazing.',
      'Need to hit the Galleria Mall.'
    ],
    biker: [
      'Traffic on I-97 is wild.',
      'Did you see that supercar?!',
      'Hey, watch the shoes!',
      'Heading down to Port Gellhorn.',
      'Love this sunset.'
    ]
  };

  const PANIC_BARKS = [
    'Shots fired! Run!',
    'Somebody call 911!',
    'Get down!',
    'Oh no, not again!'
  ];

  const PAIN_BARKS = [
    'Ow! Watch it!',
    "Ugh, I'm hit!",
    'Hey! Back off!',
    'That hurt!'
  ];

  const POLICE_PAIN_BARKS = [
    'Officer hit!',
    'Taking fire!',
    'Backup requested!'
  ];

  const POLICE_COMBAT_BARKS = [
    'LPD! Freeze!',
    'Suspect spotted!',
    'Drop the weapon!',
    'Backup requested!'
  ];

  const NEAR_MISS_BARKS = [
    "Whoa! Watch where you're driving!",
    "Hey! I'm walking here!",
    "Are you crazy?! Slow down!",
    "My life just flashed before my eyes!"
  ];

  const WITNESS_BARKS = [
    "Somebody call 911!",
    "I'm calling the cops right now!",
    "Dispatch, shots fired on my block!",
    "Hold on, I'm getting LPD on the line!"
  ];

  const TOUGH_BARKS = [
    'Hey! Back off!',
    'You picked the wrong local!',
    'Big mistake, pal!',
    'Try that again and see what happens!'
  ];

  const PLAYER_DODGE_BARKS = [
    'Too slow!',
    'Watch this!',
    'Coming through!',
    'Eat lead!'
  ];

  function pickDialogueLine(categories, fallbackArr) {
    const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
    if (audioSys && typeof audioSys.pickLine === 'function') {
      const cats = Array.isArray(categories) ? categories : [categories];
      for (let i = 0; i < cats.length; i++) {
        const cat = cats[i];
        if (!cat) continue;
        const line = audioSys.pickLine(cat);
        if (typeof line === 'string' && line.length > 0) {
          return line;
        }
      }
    }
    return Array.isArray(fallbackArr) && fallbackArr.length > 0 ? pick(fallbackArr) : '';
  }

  function pickCivilianPersonality(x, y) {
    let distTag = '';
    if (World && typeof World.getDistrict === 'function') {
      distTag = String(World.getDistrict(x, y) || '').toUpperCase();
    }
    if (distTag.indexOf('BEACH') !== -1 || distTag.indexOf('OCEAN') !== -1) {
      return Math.random() < 0.55 ? 'beachgoer' : (Math.random() < 0.5 ? 'tourist' : 'local');
    }
    if (distTag.indexOf('DOWNTOWN') !== -1 || distTag.indexOf('GALLERIA') !== -1) {
      return Math.random() < 0.45 ? 'business' : pick(CIVILIAN_PERSONALITIES);
    }
    if (distTag.indexOf('PORT') !== -1 || distTag.indexOf('GELLHORN') !== -1 || distTag.indexOf('AMBROSIA') !== -1) {
      return Math.random() < 0.45 ? 'biker' : pick(CIVILIAN_PERSONALITIES);
    }
    return pick(CIVILIAN_PERSONALITIES);
  }

  function getActivePlayerPos() {
    const p = window.Leonida && window.Leonida.Main && window.Leonida.Main.game && window.Leonida.Main.game.player;
    if (!p) return null;
    const x = p.vehicle ? p.vehicle.x : p.x;
    const y = p.vehicle ? p.vehicle.y : p.y;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }

  class Character {
    constructor(x, y, role) {
      this.id = Math.random().toString(36).slice(2, 9);
      this.x = x;
      this.y = y;
      this.z = 0;
      if (World && typeof World.getElevation === 'function') {
        this.z = sampleElevation(x, y, 0);
      }
      this.vx = 0;
      this.vy = 0;
      this.angle = Math.random() * Math.PI * 2;
      this.facingAngle = this.angle;
      this.role = role || 'civilian'; // player, civilian, police, swat, tenant_friendly, tenant_flee, tenant_hostile
      this.isPlayer = this.role === 'player';
      this.protagonist = this.isPlayer ? 'jason' : null;
      this.weaponSpreadMult = this.isPlayer ? 0.80 : 1.0;
      this.parts = generateBodyParts(this.role);
      this.outfitIndex = 0;
      this.outfit = PLAYER_OUTFITS[0];
      this.radius = this.parts.build === 'heavy' ? 10 : 9;
      this.hp = this.role === 'player' ? 100 : this.role === 'swat' ? 95 : this.role === 'police' ? 65 : 45;
      this.maxHp = this.hp;
      this.armor = this.role === 'player' ? 50 : this.role === 'swat' ? 40 : 0;
      this.alive = true;
      this.walkCycle = 0;
      this.moveSpeedNorm = 0;
      this.vehicle = null;
      this.fireCooldown = 0;
      this.aiTimer = 0;
      this.aiDir = Math.random() * Math.PI * 2;
      this.state = 'wander'; // wander, flee, combat, dead
      this.missionTag = null;
      this.cashDrop = 45 + Math.floor(Math.random() * 90);

      // Fighting, dodge & panic animation state
      this.comboStep = 0;      // 0..2
      this.comboTimer = 0;
      this.punchAnimTimer = 0;
      this.punchDuration = 0.20;
      this.dodgeTimer = 0;
      this.invulnTimer = 0;
      this.dodgeDuration = 0.30;
      this.dodgeCooldown = 0;
      this.dodgeAngle = this.angle;
      this.shootdodging = false;
      this.diveTimer = 0;
      this.diveDuration = 0.72;
      this.diveZ = 0;
      this.diveTrail = [];
      this._diveTrailTimer = 0;
      this.hitstunTimer = 0;
      this.aimHoldTimer = 0;
      this.handsUp = false;

      // Idle life & expressive animation state
      this.idleAction = 'stand'; // 'stand' | 'phone' | 'look' | 'wave'
      this.idleActionTimer = 2 + Math.random() * 4;
      this.headTurn = 0;         // -1..1
      this._headTurnPhase = Math.random() * Math.PI * 2;

      // Combat, panic & cowering state
      this.cowering = false;
      this.hitFlashTimer = 0;
      this.staggerDir = 0;
      this.sprinting = false;
      this.isSwimming = false;
      this.swimCycle = 0;
      this.wasSwimming = false;
      this.swimSpeed = 135;
      this.swimSprintSpeed = 170;

      // Calibrated, realistic human speeds by role & body build
      const buildSpeedMod = this.parts.build === 'heavy' ? 0.94 : this.parts.build === 'woman' ? 1.03 : 1.0;
      this.runSpeed = 132; // Player natural jog speed
      if (this.role === 'swat') {
        this.walkSpeed = clamp((50 + Math.random() * 6) * buildSpeedMod, 46, 56);
        this.pursuitSpeed = clamp((102 + Math.random() * 10) * buildSpeedMod, 96, 112);
      } else if (this.role === 'police') {
        this.walkSpeed = clamp((48 + Math.random() * 6) * buildSpeedMod, 46, 56);
        this.pursuitSpeed = clamp((96 + Math.random() * 10) * buildSpeedMod, 92, 108);
      } else if (this.role === 'tenant_hostile') {
        this.walkSpeed = clamp((46 + Math.random() * 8) * buildSpeedMod, 44, 54);
        this.pursuitSpeed = clamp((94 + Math.random() * 10) * buildSpeedMod, 92, 106);
      } else {
        // Civilian stroll: ~42-56 u/s
        this.walkSpeed = clamp((44 + Math.random() * 10) * buildSpeedMod, 42, 56);
        this.pursuitSpeed = 96;
      }
      // Civilian panic flee: ~105-125 u/s
      this.fleeSpeed = clamp((108 + Math.random() * 14) * buildSpeedMod, 105, 125);
      this.panicTimer = 0;
      this.threatX = x;
      this.threatY = y;
      this.evadeBias = Math.random() < 0.5 ? 1 : -1;

      // Tactical cover & reload-rhythm state
      this.inCover = false;
      this.peeking = false;
      this.coverNormalX = 0;
      this.coverNormalY = 0;
      this.coverKind = null;
      this.coverAnchorX = 0;
      this.coverAnchorY = 0;

      // Tactical police AI state
      this.takingCover = false;
      this.flankSign = Math.random() < 0.5 ? 1 : -1;
      this.burstRemaining = 0;
      this.burstCooldown = 0;
      this.flankTimer = 2.0 + Math.random() * 2.5;
      this.squadRole = 'patrol';

      // Civilian personality traits & 911 witness state
      if (this.role === 'civilian') {
        const traitRoll = Math.random();
        this.trait = traitRoll < 0.45 ? 'timid' : traitRoll < 0.80 ? 'witness' : 'tough';
      } else {
        this.trait = null;
      }
      this.calling911 = false;
      this.call911Timer = 0;
      this.call911Target = null;

      // Procedural animation state fields
      this.breathPhase = Math.random() * Math.PI * 2;
      this.recoilKick = 0;
      this.moveAngle = this.angle;

      // Personality, name, vocal register & speech bubble state
      this.speechText = '';
      this.speechTimer = 0;
      this.speechCooldown = 0;
      this._painGruntCooldown = 0;
      this._nearMissCooldown = 0;
      this._chatterCooldown = 2.5 + Math.random() * 7.5;
      this.voiceGender = this.isPlayer
        ? 'm'
        : (this.parts && this.parts.build === 'woman')
          ? 'f'
          : (Math.random() < 0.2 ? 'f' : 'm');
      this.voicePitch = this.voiceGender === 'f'
        ? (1.06 + Math.random() * 0.18)
        : (0.84 + Math.random() * 0.16);

      if (this.role === 'swat') {
        this.personality = 'swat';
      } else if (this.role === 'police') {
        this.personality = 'cop';
      } else if (this.isPlayer) {
        this.personality = 'local';
      } else {
        this.personality = pickCivilianPersonality(x, y);
      }

      const firstName = this.voiceGender === 'f' ? pick(FEMALE_FIRST_NAMES) : pick(MALE_FIRST_NAMES);
      if (this.isPlayer) {
        this.displayName = 'Jason';
      } else if (this.role === 'swat') {
        this.displayName = 'SWAT ' + firstName;
      } else if (this.role === 'police') {
        this.displayName = 'Officer ' + firstName;
      } else {
        this.displayName = firstName;
      }
    }

    say(text, duration = 2.6, opts = {}) {
      if (!text) return false;
      const options = opts || {};
      if (!options.force && this.speechCooldown > 0) return false;
      this.speechText = String(text);
      this.speechTimer = (typeof duration === 'number' && duration > 0) ? duration : 2.6;
      this.speechCooldown = (typeof options.cooldown === 'number' && options.cooldown >= 0) ? options.cooldown : 4.5;

      const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
      if (options.speak !== false && audioSys && typeof audioSys.speak === 'function') {
        let canSpeak = Boolean(this.isPlayer || options.forceSpeak);
        if (!canSpeak) {
          const pRef = options.playerPos || getActivePlayerPos();
          if (pRef) {
            const px = pRef.vehicle ? pRef.vehicle.x : pRef.x;
            const py = pRef.vehicle ? pRef.vehicle.y : pRef.y;
            if (Number.isFinite(px) && Number.isFinite(py)) {
              canSpeak = Math.hypot(this.x - px, this.y - py) <= 460;
            }
          } else {
            canSpeak = true;
          }
        }
        if (canSpeak) {
          const voiceRole = options.voiceRole
            || (this.isPlayer ? (this.protagonist === 'lucia' ? 'lucia' : 'jason')
              : this.role === 'swat' ? 'swat'
              : this.role === 'police' ? 'police'
              : (this.voiceGender === 'f' ? 'civilian_f' : 'civilian_m'));
          audioSys.speak(this.speechText, voiceRole, {
            pitchOffset: (this.voicePitch || 1.0) - 1.0,
            priority: options.priority
          });
        }
      }
      return true;
    }

    cycleOutfit() {
      this.outfitIndex = ((this.outfitIndex || 0) + 1) % PLAYER_OUTFITS.length;
      const outfit = PLAYER_OUTFITS[this.outfitIndex];
      this.outfit = outfit;
      if (this.parts) {
        this.parts.top = outfit.shirt;
        this.parts.bottom = outfit.pants;
        this.parts.jacketAccent = outfit.accent;
        if (outfit.jacketStyle) this.parts.jacketStyle = outfit.jacketStyle;
        if (outfit.shoes) this.parts.shoes = outfit.shoes;
      }
      return outfit;
    }

    setProtagonist(who) {
      const normalized = String(who || '').toLowerCase() === 'lucia' ? 'lucia' : 'jason';
      this.protagonist = normalized;
      this.weaponSpreadMult = normalized === 'jason' ? 0.80 : 1.0;
      this.displayName = normalized === 'lucia' ? 'Lucia' : 'Jason';
      this.voiceGender = normalized === 'lucia' ? 'f' : 'm';
      this.voicePitch = normalized === 'lucia' ? 1.04 : 0.96;
      if (this.parts) {
        if (normalized === 'lucia') {
          this.parts.build = 'woman';
          this.parts.bodyScale = BUILD_SCALES.woman;
          this.parts.skin = '#d99e73';
          this.parts.hair = '#1c120d';
          this.parts.top = '#ff4fa3';
          this.parts.bottom = '#1e293b';
          this.parts.jacketAccent = '#ffcf4d';
          this.parts.jacketStyle = 'bomber';
        } else {
          this.parts.build = 'regular';
          this.parts.bodyScale = BUILD_SCALES.regular;
          this.parts.skin = '#e5b28a';
          this.parts.hair = '#4a321f';
          this.parts.top = '#2ee6d6';
          this.parts.bottom = '#1e293b';
          this.parts.jacketAccent = '#38bdf8';
          this.parts.jacketStyle = 'bomber';
        }
      }
      return this.protagonist;
    }

    getWeaponSpreadMultiplier() {
      if (!this.isPlayer) return 1.0;
      return this.protagonist === 'jason' ? 0.80 : 1.0;
    }

    updateSwimming(dt, distMoved) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
      this.wasSwimming = !!this.isSwimming;
      const inVeh = !!(this.vehicle || this.inVehicle);
      const inWater = !inVeh && !!(World && typeof World.isWater === 'function' && World.isWater(this.x, this.y));
      if (inWater) {
        this.isSwimming = true;
        this.z = 0;
        if (this.inCover) this.exitCover();
        const curSpd = Math.hypot(this.vx || 0, this.vy || 0);
        const moving = (typeof distMoved === 'number' && distMoved > 0.02) || curSpd > 6;
        this.swimCycle = ((this.swimCycle || 0) + safeDt * (moving ? 6.5 : 2.2)) % (Math.PI * 200);
      } else {
        this.isSwimming = false;
      }
      return this.isSwimming;
    }

    getSwimSpeed(sprinting) {
      return sprinting ? (this.swimSprintSpeed || 170) : (this.swimSpeed || 135);
    }

    moveOnFoot(dirX, dirY, dt, sprinting) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
      const mag = Math.hypot(dirX || 0, dirY || 0);
      const nx = mag > 1 ? dirX / mag : (dirX || 0);
      const ny = mag > 1 ? dirY / mag : (dirY || 0);
      const baseSpeed = this.isSwimming
        ? this.getSwimSpeed(!!sprinting)
        : (sprinting ? Math.max(168, (this.runSpeed || 132) * 1.28) : (this.runSpeed || 132));
      this.vx = nx * baseSpeed;
      this.vy = ny * baseSpeed;
      const prevX = this.x;
      const prevY = this.y;
      const allowWater = !!(this.isPlayer || this.role === 'player');
      const res = World.resolveMovement(
        this.x + this.vx * safeDt,
        this.y + this.vy * safeDt,
        this.radius,
        { allowWater, prevX, prevY, currentZ: this.z || 0 }
      );
      this.x = res.x;
      this.y = res.y;
      const distMoved = Math.hypot(this.x - prevX, this.y - prevY);
      if (distMoved > 0.05) {
        this.moveAngle = Math.atan2(this.y - prevY, this.x - prevX);
        this.angle = this.moveAngle;
        this.facingAngle = this.moveAngle;
      }
      this.updateAnimationState(safeDt, distMoved);
      return res;
    }

    syncElevation(dt) {
      if (this.vehicle || this.inVehicle) {
        this.z = (this.vehicle && this.vehicle.z) || 0;
        this.isSwimming = false;
        return this.z;
      }
      if (World && typeof World.isWater === 'function' && World.isWater(this.x, this.y)) {
        this.isSwimming = true;
        this.z = 0;
        return 0;
      }
      this.isSwimming = false;
      if (!World || typeof World.getElevation !== 'function') {
        return this.z || 0;
      }
      const curZ = Number.isFinite(this.z) ? this.z : 0;
      const targetZ = sampleElevation(this.x, this.y, curZ);
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.05);
      const rate = Math.abs(targetZ - curZ) > 12 ? 14 : 16;
      const alpha = expSmooth(rate, safeDt);
      this.z = curZ + (targetZ - curZ) * alpha;
      if (Math.abs(targetZ - this.z) < 0.04) {
        this.z = targetZ;
      }
      return this.z;
    }

    exitCover() {
      this.inCover = false;
      this.peeking = false;
      this.takingCover = false;
      this.coverKind = null;
      this.coverNormalX = 0;
      this.coverNormalY = 0;
    }

    findNearestCover(vehicles) {
      let best = null;
      let bestDist = Infinity;

      const tryRect = (rx, ry, rw, rd, maxDist, kind, ref) => {
        const cx = clamp(this.x, rx, rx + rw);
        const cy = clamp(this.y, ry, ry + rd);
        const dx = this.x - cx;
        const dy = this.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxDist || dist >= bestDist) return;

        let nx = 0;
        let ny = 0;
        if (dist > 0.001) {
          nx = dx / dist;
          ny = dy / dist;
        } else {
          const left = this.x - rx;
          const right = rx + rw - this.x;
          const top = this.y - ry;
          const bottom = ry + rd - this.y;
          const m = Math.min(left, right, top, bottom);
          if (m === left) nx = -1;
          else if (m === right) nx = 1;
          else if (m === top) ny = -1;
          else ny = 1;
        }

        const anchorX = cx + nx * (this.radius + 3);
        const anchorY = cy + ny * (this.radius + 3);
        bestDist = dist;
        best = { kind, anchorX, anchorY, normalX: nx, normalY: ny, dist, ref };
      };

      // 1. Nearby vehicles (within radius + 24)
      if (Array.isArray(vehicles)) {
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (!v || v.driver === this) continue;
          if ((v.isSeaplane || v.isAircraft || v.isHeli) && (v.z || 0) > 12) continue;
          if (typeof v.getSpeed === 'function' && v.getSpeed() > 60) continue;
          const dx = this.x - v.x;
          const dy = this.y - v.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= v.radius + 24) {
            const surfDist = Math.max(0, dist - v.radius);
            if (surfDist < bestDist) {
              let nx = 1;
              let ny = 0;
              if (dist > 0.001) {
                nx = dx / dist;
                ny = dy / dist;
              } else {
                nx = Math.cos(this.angle + Math.PI);
                ny = Math.sin(this.angle + Math.PI);
              }
              const snapDist = v.radius + this.radius + 3;
              bestDist = surfDist;
              best = {
                kind: 'vehicle',
                anchorX: v.x + nx * snapDist,
                anchorY: v.y + ny * snapDist,
                normalX: nx,
                normalY: ny,
                dist: surfDist,
                ref: v
              };
            }
          }
        }
      }

      // 2. Low walls (within 24)
      if (Array.isArray(World.lowWalls)) {
        for (let i = 0; i < World.lowWalls.length; i++) {
          const lw = World.lowWalls[i];
          tryRect(lw.x, lw.y, lw.w, lw.h, 24, 'lowWall', lw);
        }
      }

      // 3. Buildings (within 22)
      if (Array.isArray(World.buildings)) {
        for (let i = 0; i < World.buildings.length; i++) {
          const b = World.buildings[i];
          tryRect(b.x, b.y, b.w, b.d, 22, 'building', b);
        }
      }

      return best;
    }

    toggleCover(vehicles) {
      if (!this.alive || this.vehicle) {
        this.exitCover();
        return false;
      }
      if (this.inCover) {
        this.exitCover();
        return false;
      }
      const found = this.findNearestCover(vehicles);
      if (!found) return false;

      const res = World.resolveMovement(found.anchorX, found.anchorY, this.radius, false);
      this.x = res.x;
      this.y = res.y;
      this.vx = 0;
      this.vy = 0;
      this.inCover = true;
      this.peeking = false;
      this.coverNormalX = found.normalX;
      this.coverNormalY = found.normalY;
      this.coverKind = found.kind;
      this.coverAnchorX = res.x;
      this.coverAnchorY = res.y;
      this.sprinting = false;
      this.cowering = false;
      this.idleAction = 'stand';
      return true;
    }

    startPunch(step) {
      if (!this.alive || this.vehicle) return false;
      const s = typeof step === 'number' ? step : (this.comboTimer > 0 ? (this.comboStep + 1) % 3 : 0);
      this.comboStep = s;
      this.comboTimer = 0.95;
      this.punchDuration = s === 2 ? 0.28 : 0.20;
      this.punchAnimTimer = this.punchDuration;
      this.idleAction = 'stand';
      this.cowering = false;
      return true;
    }

    startDodge(dirAngle) {
      if (!this.alive || this.vehicle) return false;
      if (this.dodgeTimer > 0 || this.dodgeCooldown > 0) return false;
      const ang = (typeof dirAngle === 'number' && !Number.isNaN(dirAngle)) ? dirAngle : this.angle;
      this.dodgeAngle = ang;
      this.facingAngle = ang;
      this.exitCover();
      this.hitstunTimer = 0;
      this.handsUp = false;
      this.cowering = false;
      this.idleAction = 'stand';

      if (this.isPlayer || this.role === 'player') {
        // Total Overdose-inspired Slow-Mo Shootdodge Dive (aim & fire stay unlocked)
        const isLucia = this.protagonist === 'lucia';
        this.shootdodging = true;
        this.diveDuration = 0.72;
        this.diveTimer = 0.72;
        this.dodgeDuration = 0.72;
        this.dodgeTimer = 0.72;
        this.dodgeCooldown = isLucia ? 0.68 : 0.90;
        this.diveZ = 0;
        this.diveTrail.length = 0;
        this._diveTrailTimer = 0;
        const diveBurst = isLucia ? 265 * 1.25 : 265;
        this.vx = Math.cos(ang) * diveBurst;
        this.vy = Math.sin(ang) * diveBurst;
        if (this.speechCooldown <= 0 && Math.random() < 0.6) {
          this.say(pickDialogueLine(['player_dodge', 'player_combat', 'player'], PLAYER_DODGE_BARKS), 1.9, { cooldown: 5.5, priority: 'high' });
        }
      } else {
        this.angle = ang;
        this.shootdodging = false;
        this.diveTimer = 0;
        this.diveZ = 0;
        this.diveTrail.length = 0;
        this.dodgeDuration = 0.30;
        this.dodgeTimer = this.dodgeDuration;
        this.dodgeCooldown = 0.72;
        const initialBurst = 255;
        this.vx = Math.cos(ang) * initialBurst;
        this.vy = Math.sin(ang) * initialBurst;
      }
      return true;
    }

    startBailOutDive(sideAngle) {
      if (!this.alive) return false;
      const ang = (typeof sideAngle === 'number' && !Number.isNaN(sideAngle))
        ? sideAngle
        : normalizeAngle(this.angle + Math.PI * 0.5);
      this.dodgeAngle = ang;
      this.facingAngle = ang;
      this.shootdodging = true;
      this.diveDuration = 0.85;
      this.diveTimer = 0.85;
      this.dodgeDuration = 0.85;
      this.dodgeTimer = 0.85;
      this.invulnTimer = Math.max(this.invulnTimer || 0, 0.65);
      this.dodgeCooldown = 0.95;
      this.diveZ = 0;
      this.diveTrail.length = 0;
      this._diveTrailTimer = 0;
      this.exitCover();
      this.hitstunTimer = 0;
      this.handsUp = false;
      this.cowering = false;
      this.idleAction = 'stand';
      const bailBurst = 285;
      this.vx = Math.cos(ang) * bailBurst;
      this.vy = Math.sin(ang) * bailBurst;
      return true;
    }

    canFire() {
      if (!this.alive) return false;
      // Normal combat roll locks weapons, but Shootdodge Dive keeps aiming & firing active
      if (this.dodgeTimer > 0 && !this.shootdodging) return false;
      return true;
    }

    stepDodge(dt) {
      const isDive = !!this.shootdodging;
      const dur = isDive ? (this.diveDuration || 0.72) : (this.dodgeDuration || 0.30);
      const activeTimer = isDive ? this.diveTimer : this.dodgeTimer;
      const progress = clamp(1 - activeTimer / dur, 0, 1);
      // Snappy burst that eases smoothly down toward landing/roll recovery
      const isLucia = (this.isPlayer || this.role === 'player') && this.protagonist === 'lucia';
      const baseSpd = (isDive ? 265 : 255) * (isLucia ? 1.25 : 1.0);
      const dashSpeed = baseSpd * (1 - (isDive ? 0.48 : 0.52) * progress * progress);
      this.vx = Math.cos(this.dodgeAngle) * dashSpeed;
      this.vy = Math.sin(this.dodgeAngle) * dashSpeed;
      this.facingAngle = this.dodgeAngle;
      this.moveAngle = this.dodgeAngle;

      const prevX = this.x;
      const prevY = this.y;
      const dodgeRes = World.resolveMovement(this.x + this.vx * dt, this.y + this.vy * dt, this.radius, !!(this.isPlayer || this.role === 'player'), { prevX, prevY, currentZ: this.z || 0 });
      this.x = dodgeRes.x;
      this.y = dodgeRes.y;
      const distMoved = Math.hypot(this.x - prevX, this.y - prevY);
      this.updateAnimationState(dt, distMoved);
      return distMoved;
    }

    updateAnimationState(dt, distMoved) {
      const safeDt = Math.max(dt, 0.0001);
      const actualSpeed = distMoved / safeDt;

      if (distMoved > 0.02 && actualSpeed > 3) {
        // Stride-synchronized walkCycle tied directly to actual ground distance traveled
        this.walkCycle += distMoved * 0.22;
        if (this.walkCycle > Math.PI * 200) {
          this.walkCycle -= Math.PI * 200;
        }
        const targetNorm = clamp(actualSpeed / HUMAN_REF_SPEED, 0, 1);
        this.moveSpeedNorm += (targetNorm - this.moveSpeedNorm) * expSmooth(14, dt);
      } else {
        // Smoothly settle walkCycle to nearest neutral stance (sin = 0) & decay moveSpeedNorm to idle
        const nearestRest = Math.round(this.walkCycle / Math.PI) * Math.PI;
        const decayAlpha = expSmooth(12, dt);
        this.walkCycle += (nearestRest - this.walkCycle) * decayAlpha;
        if (Math.abs(nearestRest - this.walkCycle) < 0.008) {
          this.walkCycle = nearestRest;
        }
        this.moveSpeedNorm += (0 - this.moveSpeedNorm) * decayAlpha;
        if (this.moveSpeedNorm < 0.005) {
          this.moveSpeedNorm = 0;
        }
      }
      this.updateSwimming(dt, distMoved);
      if (!this.vehicle && !this.isSwimming) {
        this.syncElevation(dt);
      }
    }

    updateCombatTimers(dt) {
      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer === 0) this.comboStep = 0;
      }
      if (this.punchAnimTimer > 0) this.punchAnimTimer = Math.max(0, this.punchAnimTimer - dt);
      if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.dodgeCooldown > 0) {
        const cdRate = (this.isPlayer && this.protagonist === 'lucia') ? 1.25 : 1.0;
        this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt * cdRate);
      }
      if (this.shootdodging && this.diveTimer > 0) {
        this.diveTimer = Math.max(0, this.diveTimer - dt);
        if (this.diveTimer <= 0) {
          this.shootdodging = false;
          this.diveTimer = 0;
          this.diveZ = 0;
          this.diveTrail.length = 0;
          this._diveTrailTimer = 0;
        } else {
          const dur = this.diveDuration || 0.72;
          const progress = clamp(1 - this.diveTimer / dur, 0, 1);
          this.diveZ = Math.sin(progress * Math.PI) * 14;
          this._diveTrailTimer = (this._diveTrailTimer || 0) - dt;
          if (this._diveTrailTimer <= 0) {
            this._diveTrailTimer = 0.055;
            this.diveTrail.push({
              x: this.x,
              y: this.y,
              z: (this.z || 0) + this.diveZ,
              angle: this.angle
            });
            if (this.diveTrail.length > 4) {
              this.diveTrail.shift();
            }
          }
        }
      } else if (this.shootdodging || this.diveZ !== 0 || this.diveTrail.length > 0) {
        this.shootdodging = false;
        this.diveTimer = 0;
        this.diveZ = 0;
        this.diveTrail.length = 0;
        this._diveTrailTimer = 0;
      }
      if (this.hitstunTimer > 0) this.hitstunTimer = Math.max(0, this.hitstunTimer - dt);
      if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.aimHoldTimer > 0) this.aimHoldTimer = Math.max(0, this.aimHoldTimer - dt);
      if (this.speechTimer > 0) {
        this.speechTimer = Math.max(0, this.speechTimer - dt);
        if (this.speechTimer <= 0) {
          this.speechText = '';
        }
      }
      if (this.speechCooldown > 0) this.speechCooldown = Math.max(0, this.speechCooldown - dt);
      if (this._painGruntCooldown > 0) this._painGruntCooldown = Math.max(0, this._painGruntCooldown - dt);
      if (this._nearMissCooldown > 0) this._nearMissCooldown = Math.max(0, this._nearMissCooldown - dt);
      if (this._chatterCooldown > 0) this._chatterCooldown = Math.max(0, this._chatterCooldown - dt);

      // Procedural breathing phase & weapon recoil decay
      this.breathPhase += dt * 2.4;
      if (this.breathPhase > Math.PI * 200) {
        this.breathPhase -= Math.PI * 200;
      }
      if (this.recoilKick > 0) {
        this.recoilKick = Math.max(0, this.recoilKick - dt * 7.5);
      }

      // Smooth headTurn (-1..1): glance oscillation in 'look', aim tracking for player, else settle to 0
      if (this.alive && !this.vehicle && this.idleAction === 'look') {
        this._headTurnPhase = (this._headTurnPhase + dt * 2.2) % (Math.PI * 2);
        const targetHead = Math.sin(this._headTurnPhase) * 0.85;
        this.headTurn += (targetHead - this.headTurn) * expSmooth(8, dt);
      } else if (this.alive && !this.vehicle && this.role === 'player') {
        const face = this.facingAngle !== undefined ? this.facingAngle : this.angle;
        const targetHead = clamp(normalizeAngle(this.angle - face) / 0.85, -1, 1);
        this.headTurn += (targetHead - this.headTurn) * expSmooth(10, dt);
      } else {
        this.headTurn += (0 - this.headTurn) * expSmooth(8, dt);
        if (Math.abs(this.headTurn) < 0.005) this.headTurn = 0;
      }

      // Maintain or cleanly exit tactical cover when moving away or entering a vehicle
      if (this.inCover) {
        if (!this.alive || this.vehicle || this.dodgeTimer > 0) {
          this.exitCover();
        } else if (this.role === 'player') {
          if (Math.hypot(this.x - this.coverAnchorX, this.y - this.coverAnchorY) > 18) {
            this.exitCover();
          } else {
            this.peeking = this.aimHoldTimer > 0;
          }
        }
      } else {
        this.peeking = false;
      }

      // Sprinting state: true when moving > 80% of run speed (or actively fleeing on foot)
      if (!this.alive || this.vehicle || this.cowering || this.shootdodging || (this.inCover && !this.peeking)) {
        this.sprinting = false;
      } else {
        const sprintThreshold = (this.runSpeed || HUMAN_REF_SPEED) * 0.8;
        const curSpeed = Math.hypot(this.vx, this.vy);
        this.sprinting = curSpeed > sprintThreshold || (this.state === 'flee' && !this.handsUp && this.panicTimer > 0);
      }
    }

    alertThreat(tx, ty, duration, combatSystem) {
      if (!this.alive || this.vehicle) return;
      if (this.role !== 'civilian' && this.role !== 'tenant_flee') return;
      const dist = Math.hypot(tx - this.x, ty - this.y);
      const wasFleeing = this.state === 'flee' && this.panicTimer > 0;

      if (this.role === 'civilian') {
        if (this.trait === 'witness') {
          if (this.calling911) {
            this.threatX = tx;
            this.threatY = ty;
            this.call911Target = { x: tx, y: ty };
            return;
          }
          if (!wasFleeing && dist >= 85 && dist <= 260) {
            this.calling911 = true;
            this.call911Timer = 2.2;
            this.idleAction = 'phone';
            this.call911Target = { x: tx, y: ty };
            this.threatX = tx;
            this.threatY = ty;
            this.cowering = false;
            this.sprinting = false;
            this.handsUp = false;
            const pPos = getActivePlayerPos();
            const dPlayer = pPos ? Math.hypot(this.x - pPos.x, this.y - pPos.y) : dist;
            if (dPlayer < 380 && this.speechCooldown <= 0) {
              this.say(pickDialogueLine(['witness', 'panic', 'civilian_panic'], WITNESS_BARKS), 2.4, { cooldown: 5.0, playerPos: pPos, priority: 'high' });
              const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
              if (audioSys && typeof audioSys.playVocalGrunt === 'function') {
                audioSys.playVocalGrunt('panic', this.voicePitch || 1.0);
              }
            }
            return;
          }
        } else if (this.trait === 'tough') {
          if (!wasFleeing && dist < 70) {
            this.state = 'fight_back';
            this.idleAction = 'stand';
            this.calling911 = false;
            this.call911Timer = 0;
            this.call911Target = null;
            this.threatX = tx;
            this.threatY = ty;
            this.panicTimer = 0;
            this.cowering = false;
            this.handsUp = false;
            this.sprinting = false;
            const pPos = getActivePlayerPos();
            const dPlayer = pPos ? Math.hypot(this.x - pPos.x, this.y - pPos.y) : dist;
            if (dPlayer < 380 && this.speechCooldown <= 0) {
              this.say(pickDialogueLine(['tough', 'civilian_tough', 'pain'], TOUGH_BARKS), 2.3, { cooldown: 5.0, playerPos: pPos, priority: 'high' });
            }
            return;
          }
        }
      }

      this.calling911 = false;
      this.call911Timer = 0;
      this.call911Target = null;
      this.state = 'flee';
      this.idleAction = 'stand';
      this.threatX = tx;
      this.threatY = ty;
      this.panicTimer = Math.max(this.panicTimer, duration || 6.5);

      if (!wasFleeing) {
        if (this.role === 'civilian' && dist < 95 && Math.random() < 0.35) {
          this.cowering = true;
          this.sprinting = false;
          this.handsUp = false;
        } else {
          this.cowering = false;
          this.sprinting = true;
        }
        const pPos = getActivePlayerPos();
        const dPlayer = pPos ? Math.hypot(this.x - pPos.x, this.y - pPos.y) : dist;
        if (dPlayer < 380) {
          const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
          if (audioSys && typeof audioSys.playVocalGrunt === 'function' && Math.random() < 0.7) {
            audioSys.playVocalGrunt('panic', this.voicePitch || 1.0);
          }
          if (this.speechCooldown <= 0 && Math.random() < 0.72) {
            const line = pickDialogueLine(this.cowering ? ['cower', 'panic', 'civilian_panic'] : ['panic', 'civilian_panic'], PANIC_BARKS);
            this.say(line, 2.4, { cooldown: 5.2, playerPos: pPos, priority: 'high' });
          }
        }
      } else if (!this.cowering) {
        this.sprinting = true;
      }
    }

    damage(amount, attackerIsPlayer, hitAngle) {
      if (!this.alive) return false;
      // Brief invulnerability during combat roll/dash or rewind/bail-out
      if (this.dodgeTimer > 0 || this.invulnTimer > 0) return false;

      let dmg = amount;
      if (this.armor > 0) {
        const absorbed = Math.min(this.armor, dmg * 0.65);
        this.armor -= absorbed;
        dmg -= absorbed;
      }
      this.hp -= dmg;
      if (this.hp <= 0) {
        this.hp = 0;
        this.alive = false;
        this.state = 'dead';
        this.exitCover();
        this.handsUp = false;
        this.cowering = false;
        this.sprinting = false;
        this.calling911 = false;
        this.call911Timer = 0;
        this.call911Target = null;
        this.idleAction = 'stand';
        this.headTurn = 0;
        this.dodgeTimer = 0;
        this.invulnTimer = 0;
        this.shootdodging = false;
        this.diveTimer = 0;
        this.diveZ = 0;
        this.diveTrail.length = 0;
        this.punchAnimTimer = 0;
        this.hitstunTimer = 0;
        this.hitFlashTimer = 0;
        this.vx = 0;
        this.vy = 0;
        this.moveSpeedNorm = 0;
        this.speechText = '';
        this.speechTimer = 0;
        if (!this.isPlayer && this.role !== 'player') {
          if (window.Leonida.Combat && typeof window.Leonida.Combat.addDownedBody === 'function') {
            window.Leonida.Combat.addDownedBody(this, hitAngle);
          }
          const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
          if (audioSys && typeof audioSys.playVocalGrunt === 'function') {
            audioSys.playVocalGrunt('death', this.voicePitch || 1.0);
          }
        }
        return true;
      }
      this.hitFlashTimer = 0.16;
      this.hitstunTimer = Math.max(this.hitstunTimer, 0.22);
      if (typeof hitAngle === 'number' && !Number.isNaN(hitAngle)) {
        this.staggerDir = hitAngle;
      } else if (Math.hypot(this.vx, this.vy) > 5) {
        this.staggerDir = Math.atan2(this.vy, this.vx);
      } else {
        this.staggerDir = normalizeAngle(this.angle + Math.PI);
      }
      this.idleAction = 'stand';
      this.cowering = false;
      const wasCalling911 = this.calling911;
      if (wasCalling911) {
        this.calling911 = false;
        this.call911Timer = 0;
        this.call911Target = null;
      }
      if (this.role === 'civilian') {
        if (attackerIsPlayer && this.trait === 'tough') {
          this.state = 'fight_back';
          this.sprinting = false;
          this.panicTimer = 0;
        } else if (attackerIsPlayer || wasCalling911) {
          this.state = 'flee';
          this.sprinting = true;
          this.panicTimer = Math.max(this.panicTimer, 9.0);
        }
      }
      const audioSys = (window.Leonida && window.Leonida.Audio) || Audio;
      if ((this._painGruntCooldown || 0) <= 0) {
        this._painGruntCooldown = 0.45;
        if (audioSys && typeof audioSys.playVocalGrunt === 'function') {
          audioSys.playVocalGrunt('pain', this.voicePitch || 1.0);
        }
      }
      if (!this.isPlayer && this.role !== 'player' && this.speechCooldown <= 0 && Math.random() < 0.42) {
        const pPos = getActivePlayerPos();
        const isCop = this.role === 'police' || this.role === 'swat';
        const line = isCop ? pickDialogueLine(['police_pain', 'police_combat', 'police'], POLICE_PAIN_BARKS) : pickDialogueLine(['pain', 'civilian_pain'], PAIN_BARKS);
        this.say(line, 2.0, { cooldown: 4.5, playerPos: pPos, priority: 'high' });
      }
      return false;
    }

    updateNPC(dt, player, combatSystem) {
      if (!this.alive || this.vehicle) return;
      if (this.fireCooldown > 0) this.fireCooldown -= dt;
      this.updateCombatTimers(dt);

      // Active combat roll/dash locomotion
      if (this.dodgeTimer > 0) {
        this.stepDodge(dt);
        return;
      }

      // Brief hitstun stagger with smooth damping & stride settle
      if (this.hitstunTimer > 0) {
        const damp = 1 - expSmooth(10, dt);
        this.vx *= damp;
        this.vy *= damp;
        const prevX = this.x;
        const prevY = this.y;
        if (Math.hypot(this.vx, this.vy) > 1) {
          const stagRes = World.resolveMovement(this.x + this.vx * dt, this.y + this.vy * dt, this.radius, false, { prevX, prevY, currentZ: this.z || 0 });
          this.x = stagRes.x;
          this.y = stagRes.y;
        }
        this.updateAnimationState(dt, Math.hypot(this.x - prevX, this.y - prevY));
        return;
      }

      const px = player.vehicle ? player.vehicle.x : player.x;
      const py = player.vehicle ? player.vehicle.y : player.y;
      const dx = px - this.x;
      const dy = py - this.y;
      const dist = Math.hypot(dx, dy);

      // React to nearby gunshots and explosions recorded by Combat
      let nearGunfight = false;
      if ((this.role === 'civilian' || this.role === 'tenant_flee') && combatSystem && combatSystem.state && combatSystem.state.dangerEvents) {
        const events = combatSystem.state.dangerEvents;
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          const ed = Math.hypot(ev.x - this.x, ev.y - this.y);
          if (ed <= ev.radius) {
            const panicDur = ev.kind === 'explosion' ? 8.5 : 6.0;
            if (ed < 150) nearGunfight = true;
            if (this.role === 'civilian' && this.trait === 'tough' && this.state === 'fight_back' && ev.kind !== 'melee') {
              this.state = 'flee';
              this.threatX = ev.x;
              this.threatY = ev.y;
              this.panicTimer = Math.max(this.panicTimer, panicDur);
              this.sprinting = true;
            } else {
              this.alertThreat(ev.x, ev.y, panicDur, combatSystem);
            }
          }
        }
      }

      let moveSpeed = this.walkSpeed;
      let targetVx = 0;
      let targetVy = 0;
      let targetAngle = this.angle;
      let targetFacing = this.facingAngle !== undefined ? this.facingAngle : this.angle;
      let turnRate = 9.0;
      this.handsUp = false;

      if (this.role === 'police' || this.role === 'swat') {
        if (this._tacticalManaged) return;
        const wanted = combatSystem ? combatSystem.wantedLevel : 0;
        const engageRange = this.role === 'swat' ? 480 : 420;
        const shootRange = this.role === 'swat' ? 290 : 250;

        if (dist < engageRange && wanted > 0) {
          const enteredCombat = this.state !== 'combat';
          this.state = 'combat';
          if (enteredCombat && this.speechCooldown <= 0 && dist < 380) {
            this.say(pickDialogueLine(['police_combat', 'police_callout', 'police'], POLICE_COMBAT_BARKS), 2.3, { cooldown: 6.0, playerPos: { x: px, y: py }, priority: 'high' });
          }
          targetAngle = Math.atan2(dy, dx);
          targetFacing = targetAngle;
          turnRate = 14.0;

          if (wanted === 1) {
            // 1-Star: sprint directly to arrest without shooting
            this.takingCover = false;
            this.inCover = false;
            this.peeking = false;
            this.burstRemaining = 0;
            this.burstCooldown = 0;
            if (dist > 16) {
              moveSpeed = this.pursuitSpeed * 1.08;
              let moveAngle = targetAngle;
              const probeX = this.x + Math.cos(moveAngle) * 20;
              const probeY = this.y + Math.sin(moveAngle) * 20;
              if (World.collidesBuilding(probeX, probeY, this.radius + 2)) {
                const leftClear = !World.collidesBuilding(
                  this.x + Math.cos(moveAngle - 0.8) * 22,
                  this.y + Math.sin(moveAngle - 0.8) * 22,
                  this.radius + 2
                );
                moveAngle += leftClear ? -0.85 : 0.85;
              }
              targetVx = Math.cos(moveAngle) * moveSpeed;
              targetVy = Math.sin(moveAngle) * moveSpeed;
              targetFacing = moveAngle;
            }
          } else {
            // 2-Star+: tactical spacing (160..240), lateral flanking, vehicle cover & 2-3 round bursts
            this.flankTimer -= dt;
            if (this.flankTimer <= 0) {
              this.flankTimer = 2.0 + Math.random() * 2.4;
              if (Math.random() < 0.45) this.flankSign *= -1;
            }
            if (this.burstCooldown > 0) {
              this.burstCooldown = Math.max(0, this.burstCooldown - dt);
            }

            // Look for nearby parked/police vehicle cover on the side opposite the player
            const vehicles = (combatSystem && typeof combatSystem.getVehicles === 'function' && combatSystem.getVehicles())
              || (window.Leonida.Main && window.Leonida.Main.game && window.Leonida.Main.game.vehicles)
              || null;
            let carCoverSpot = null;
            if (Array.isArray(vehicles) && dist < 300) {
              let bestScore = Infinity;
              for (let i = 0; i < vehicles.length; i++) {
                const v = vehicles[i];
                if (!v || v.isSeaplane || v.destroyed || v.driver === player) continue;
                if (typeof v.getSpeed === 'function' && v.getSpeed() > 45) continue;
                const dSelf = Math.hypot(v.x - this.x, v.y - this.y);
                if (dSelf > 115) continue;
                const vxFromP = v.x - px;
                const vyFromP = v.y - py;
                const vDistP = Math.hypot(vxFromP, vyFromP);
                if (vDistP < 90 || vDistP > 280) continue;
                const awayX = vxFromP / vDistP;
                const awayY = vyFromP / vDistP;
                const cx = v.x + awayX * (v.radius + this.radius + 6);
                const cy = v.y + awayY * (v.radius + this.radius + 6);
                if (World.collidesBuilding(cx, cy, this.radius + 2) || World.isWater(cx, cy)) continue;
                const dToSpot = Math.hypot(cx - this.x, cy - this.y);
                if (dToSpot < 95 && dToSpot < bestScore) {
                  bestScore = dToSpot;
                  carCoverSpot = { x: cx, y: cy, nx: awayX, ny: awayY, dist: dToSpot };
                }
              }
            }

            if (carCoverSpot && carCoverSpot.dist <= 20) {
              // Tucked behind vehicle cover; peek during active bursts
              this.takingCover = true;
              this.inCover = true;
              this.coverKind = 'vehicle';
              this.coverNormalX = carCoverSpot.nx;
              this.coverNormalY = carCoverSpot.ny;
              this.coverAnchorX = carCoverSpot.x;
              this.coverAnchorY = carCoverSpot.y;
              this.peeking = this.burstCooldown <= 0 && this.burstRemaining > 0;
              if (carCoverSpot.dist > 4) {
                const snapAng = Math.atan2(carCoverSpot.y - this.y, carCoverSpot.x - this.x);
                targetVx = Math.cos(snapAng) * 48;
                targetVy = Math.sin(snapAng) * 48;
              }
            } else if (carCoverSpot && (this.burstCooldown > 0 || carCoverSpot.dist < 68)) {
              // Move into vehicle cover
              this.takingCover = false;
              this.inCover = false;
              this.peeking = false;
              const toSpotAng = Math.atan2(carCoverSpot.y - this.y, carCoverSpot.x - this.x);
              targetVx = Math.cos(toSpotAng) * (this.pursuitSpeed * 0.92);
              targetVy = Math.sin(toSpotAng) * (this.pursuitSpeed * 0.92);
              targetFacing = lerpAngle(targetAngle, toSpotAng, 0.35);
            } else {
              // Open-ground tactical spacing & squad role maneuvers ('arrest', 'flanker', 'suppress', 'patrol')
              this.takingCover = false;
              this.inCover = false;
              this.peeking = false;
              let moveAngle = targetAngle;
              if (this.squadRole === 'flanker') {
                // Steer toward a +/-55 deg flanking offset around the player's position
                const flankOffset = this.flankSign * (55 * Math.PI / 180);
                if (dist > 170) {
                  moveSpeed = this.pursuitSpeed;
                  moveAngle = targetAngle + flankOffset;
                } else if (dist < 110) {
                  moveSpeed = this.pursuitSpeed * 0.82;
                  moveAngle = targetAngle + Math.PI + flankOffset;
                } else {
                  moveSpeed = this.pursuitSpeed * 0.84;
                  moveAngle = targetAngle + this.flankSign * (Math.PI * 0.5);
                }
              } else if (this.squadRole === 'suppress') {
                // Hold 140-210u range and strafe/pause between bursts
                if (dist > 210) {
                  moveSpeed = this.pursuitSpeed * 0.86;
                  moveAngle = targetAngle + this.flankSign * 0.2;
                } else if (dist < 140) {
                  moveSpeed = this.pursuitSpeed * 0.72;
                  moveAngle = targetAngle + Math.PI + this.flankSign * 0.45;
                } else if (this.burstCooldown > 0) {
                  moveSpeed = this.pursuitSpeed * 0.65;
                  moveAngle = targetAngle + this.flankSign * (Math.PI * 0.5);
                } else {
                  moveSpeed = 0;
                }
              } else if (this.squadRole === 'arrest') {
                if (dist > 34) {
                  moveSpeed = this.pursuitSpeed * 1.05;
                  moveAngle = targetAngle;
                } else {
                  moveSpeed = 0;
                }
              } else {
                if (dist > 240) {
                  moveSpeed = this.pursuitSpeed;
                  moveAngle = targetAngle + this.flankSign * 0.26;
                } else if (dist < 160) {
                  moveSpeed = this.pursuitSpeed * 0.78;
                  moveAngle = targetAngle + Math.PI + this.flankSign * 0.65;
                } else {
                  moveSpeed = this.pursuitSpeed * (this.burstCooldown > 0 ? 0.85 : 0.52);
                  moveAngle = targetAngle + this.flankSign * (Math.PI * 0.5);
                }
              }

              const probeX = this.x + Math.cos(moveAngle) * 20;
              const probeY = this.y + Math.sin(moveAngle) * 20;
              if (World.collidesBuilding(probeX, probeY, this.radius + 2) || World.isWater(probeX, probeY)) {
                this.flankSign *= -1;
                const altAngle = targetAngle + this.flankSign * 0.85;
                if (!World.collidesBuilding(this.x + Math.cos(altAngle) * 22, this.y + Math.sin(altAngle) * 22, this.radius + 2)) {
                  moveAngle = altAngle;
                } else {
                  moveSpeed = 0;
                }
              }
              targetVx = Math.cos(moveAngle) * moveSpeed;
              targetVy = Math.sin(moveAngle) * moveSpeed;
              targetFacing = lerpAngle(targetAngle, moveAngle, 0.25);
            }

            // Telegraphed 2-3 round bursts followed by a 1.1s-1.6s reload/reposition pause
            if (dist < shootRange && combatSystem && this.burstCooldown <= 0) {
              if (this.burstRemaining <= 0) {
                this.burstRemaining = this.role === 'swat' ? 3 : (Math.random() < 0.55 ? 2 : 3);
                // Short telegraph aim pause before opening the burst
                this.fireCooldown = Math.max(this.fireCooldown, 0.22);
                const aimAngle = targetAngle;
                if (typeof combatSystem.emitTelegraph === 'function') {
                  combatSystem.emitTelegraph(this.x, this.y, aimAngle, 0.24);
                } else if (combatSystem.state && Array.isArray(combatSystem.state.telegraphs)) {
                  combatSystem.state.telegraphs.push({
                    x1: this.x,
                    y1: this.y,
                    x2: this.x + Math.cos(aimAngle) * 210,
                    y2: this.y + Math.sin(aimAngle) * 210,
                    life: 0.24,
                    maxLife: 0.24
                  });
                  if (combatSystem.state.telegraphs.length > 32) {
                    combatSystem.state.telegraphs.shift();
                  }
                }
              } else if (this.fireCooldown <= 0) {
                const wId = this.role === 'swat' ? 'rifle' : 'pistol';
                combatSystem.fireNPCWeapon(this, this.angle, wId);
                this.recoilKick = 1.0;
                this.burstRemaining--;
                if (this.burstRemaining > 0) {
                  this.fireCooldown = this.role === 'swat' ? 0.16 : 0.24;
                } else {
                  this.burstCooldown = 1.1 + Math.random() * 0.5;
                  if (Math.random() < 0.5) this.flankSign *= -1;
                }
              }
            }
          }
        } else {
          this.state = 'wander';
          this.takingCover = false;
          this.inCover = false;
          this.peeking = false;
          this.burstRemaining = 0;
          this.aiTimer -= dt;
          if (this.aiTimer <= 0) {
            this.aiTimer = 2 + Math.random() * 2;
            this.aiDir = Math.random() * Math.PI * 2;
          }
          targetVx = Math.cos(this.aiDir) * this.walkSpeed;
          targetVy = Math.sin(this.aiDir) * this.walkSpeed;
          targetAngle = this.aiDir;
          targetFacing = this.aiDir;
          turnRate = 9.0;
        }
      } else if (this.role === 'tenant_hostile') {
        const engageRange = 280;
        const shootRange = 210;
        if (dist < engageRange) {
          this.state = 'combat';
          targetAngle = Math.atan2(dy, dx);
          targetFacing = targetAngle;
          turnRate = 14.0;
          if (dist > shootRange * 0.65) {
            moveSpeed = this.pursuitSpeed;
            let moveAngle = targetAngle;
            const probeX = this.x + Math.cos(moveAngle) * 20;
            const probeY = this.y + Math.sin(moveAngle) * 20;
            if (World.collidesBuilding(probeX, probeY, this.radius + 2)) {
              const leftClear = !World.collidesBuilding(
                this.x + Math.cos(moveAngle - 0.8) * 22,
                this.y + Math.sin(moveAngle - 0.8) * 22,
                this.radius + 2
              );
              moveAngle += leftClear ? -0.85 : 0.85;
            }
            targetVx = Math.cos(moveAngle) * moveSpeed;
            targetVy = Math.sin(moveAngle) * moveSpeed;
            targetFacing = lerpAngle(targetAngle, moveAngle, 0.28);
          }
          if (dist < shootRange && this.fireCooldown <= 0 && combatSystem) {
            combatSystem.fireNPCWeapon(this, this.angle, 'pistol');
            this.recoilKick = 1.0;
            this.fireCooldown = 0.72;
          }
        } else {
          this.state = 'wander';
          this.aiTimer -= dt;
          if (this.aiTimer <= 0) {
            this.aiTimer = 2 + Math.random() * 2;
            this.aiDir = Math.random() * Math.PI * 2;
          }
          targetVx = Math.cos(this.aiDir) * this.walkSpeed;
          targetVy = Math.sin(this.aiDir) * this.walkSpeed;
          targetAngle = this.aiDir;
          targetFacing = this.aiDir;
          turnRate = 9.0;
        }
      } else if (this.calling911) {
        const tx = this.call911Target ? this.call911Target.x : this.threatX;
        const ty = this.call911Target ? this.call911Target.y : this.threatY;
        if (dist < 55) {
          // Player rushed the witness: cancel 911 call and flee immediately
          this.calling911 = false;
          this.call911Timer = 0;
          this.call911Target = null;
          this.state = 'flee';
          this.idleAction = 'stand';
          this.threatX = px;
          this.threatY = py;
          this.panicTimer = Math.max(this.panicTimer, 7.0);
          this.cowering = false;
          this.sprinting = true;
          const away = Math.atan2(this.y - py, this.x - px);
          targetAngle = away;
          targetFacing = away;
          turnRate = 14.0;
          targetVx = Math.cos(away) * this.fleeSpeed;
          targetVy = Math.sin(away) * this.fleeSpeed;
        } else {
          // Face the threat, hold phone up, back up slightly if moderately close, and count down 911 call
          this.idleAction = 'phone';
          this.cowering = false;
          this.sprinting = false;
          targetAngle = Math.atan2(ty - this.y, tx - this.x);
          targetFacing = targetAngle;
          turnRate = 11.0;
          const threatD = Math.hypot(tx - this.x, ty - this.y);
          if (threatD < 150) {
            const backAng = Math.atan2(this.y - ty, this.x - tx);
            const backSpd = this.walkSpeed * 0.45;
            targetVx = Math.cos(backAng) * backSpd;
            targetVy = Math.sin(backAng) * backSpd;
          } else {
            targetVx = 0;
            targetVy = 0;
          }
          this.call911Timer -= dt;
          if (this.call911Timer <= 0) {
            this.calling911 = false;
            this.call911Timer = 0;
            this.call911Target = null;
            if (combatSystem) {
              if (typeof combatSystem.reportCrime === 'function') {
                combatSystem.reportCrime(tx, ty, 22);
              } else if (typeof combatSystem.addHeat === 'function') {
                combatSystem.addHeat(22);
              }
              if (typeof combatSystem.spawnPopup === 'function') {
                combatSystem.spawnPopup(this.x, this.y, (this.z || 0) + 30, '911 CALLED!', '#ef4444', 1.35);
              }
            }
            this.state = 'flee';
            this.idleAction = 'stand';
            this.threatX = tx;
            this.threatY = ty;
            this.panicTimer = Math.max(this.panicTimer, 7.0);
            this.cowering = false;
            this.sprinting = true;
          }
        }
      } else if (this.state === 'fight_back') {
        if (nearGunfight) {
          // Give up and flee if a gunfight breaks out nearby
          this.state = 'flee';
          this.idleAction = 'stand';
          this.threatX = px;
          this.threatY = py;
          this.panicTimer = Math.max(this.panicTimer, 7.0);
          this.cowering = false;
          this.sprinting = true;
        } else if (!player || !player.alive || player.vehicle || dist > 260) {
          this.state = 'wander';
          this.idleAction = 'stand';
          this.sprinting = false;
        } else {
          this.idleAction = 'stand';
          this.cowering = false;
          this.handsUp = false;
          targetAngle = Math.atan2(dy, dx);
          targetFacing = targetAngle;
          turnRate = 13.0;
          if (dist > 26) {
            moveSpeed = this.pursuitSpeed * 0.92;
            let chaseAngle = targetAngle;
            const probeX = this.x + Math.cos(chaseAngle) * 20;
            const probeY = this.y + Math.sin(chaseAngle) * 20;
            if (World.collidesBuilding(probeX, probeY, this.radius + 2) || World.isWater(probeX, probeY)) {
              const leftClear = !World.collidesBuilding(
                this.x + Math.cos(chaseAngle - 0.8) * 22,
                this.y + Math.sin(chaseAngle - 0.8) * 22,
                this.radius + 2
              );
              chaseAngle += leftClear ? -0.85 : 0.85;
            }
            targetVx = Math.cos(chaseAngle) * moveSpeed;
            targetVy = Math.sin(chaseAngle) * moveSpeed;
            targetFacing = chaseAngle;
          }
          if (dist <= 32 && this.fireCooldown <= 0) {
            this.startPunch();
            this.fireCooldown = 0.75 + Math.random() * 0.25;
            if (typeof player.damage === 'function') {
              player.damage(7, false, targetAngle);
            }
            if (combatSystem && typeof combatSystem.spawnParticles === 'function') {
              combatSystem.spawnParticles(player.x, player.y, 12, '#ffcf4d', 3, 55);
            }
          }
        }
      } else if (this.state === 'flee' || (this.role === 'tenant_flee' && dist < 170)) {
        this.idleAction = 'stand';
        const useThreat = this.panicTimer > 0 && (this.threatX !== this.x || this.threatY !== this.y);
        const fx = useThreat ? this.x - this.threatX : -dx;
        const fy = useThreat ? this.y - this.threatY : -dy;
        const threatDist = Math.hypot(fx, fy);
        let away = Math.atan2(fy, fx);

        if (this.cowering && this.role === 'civilian') {
          // Kneel/duck in place and cover head
          this.handsUp = false;
          this.sprinting = false;
          targetVx = 0;
          targetVy = 0;
          targetAngle = away;
          targetFacing = away;
          turnRate = 10.0;
        } else {
          // Raise hands in panic when caught at close range during a gunfight
          const activeGunfight = nearGunfight || (combatSystem && combatSystem.wantedLevel > 0);
          if (this.role === 'civilian' && activeGunfight && (threatDist < 135 || dist < 130)) {
            this.handsUp = true;
          }

          // Steer around buildings while fleeing instead of getting wedged
          const lookX = this.x + Math.cos(away) * 22;
          const lookY = this.y + Math.sin(away) * 22;
          if (World.collidesBuilding(lookX, lookY, this.radius + 2) || World.isWater(lookX, lookY)) {
            const alt1 = away + this.evadeBias * 1.1;
            const alt2 = away - this.evadeBias * 1.1;
            const ok1 = !World.collidesBuilding(this.x + Math.cos(alt1) * 24, this.y + Math.sin(alt1) * 24, this.radius + 2) &&
              !World.isWater(this.x + Math.cos(alt1) * 24, this.y + Math.sin(alt1) * 24);
            away = ok1 ? alt1 : alt2;
          }

          targetAngle = away;
          targetFacing = away;
          turnRate = 14.0;
          moveSpeed = this.handsUp ? this.fleeSpeed * 0.72 : this.fleeSpeed;
          this.sprinting = !this.handsUp;
          targetVx = Math.cos(away) * moveSpeed;
          targetVy = Math.sin(away) * moveSpeed;
        }

        if (this.panicTimer > 0) {
          this.panicTimer -= dt;
          if (this.panicTimer <= 0 && this.role === 'civilian') {
            if (threatDist > 240 || (this.cowering && !nearGunfight)) {
              this.state = 'wander';
              this.handsUp = false;
              this.cowering = false;
              this.sprinting = false;
              this.idleAction = 'stand';
              this.idleActionTimer = 2 + Math.random() * 4;
            } else {
              this.panicTimer = 2.0;
            }
          }
        }
      } else if (this.role === 'tenant_friendly') {
        // Stand outside trailer
        targetAngle = Math.atan2(dy, dx);
        targetFacing = targetAngle;
        turnRate = 8.0;
      } else {
        // Near-miss vehicle reaction when a fast car whips past a pedestrian
        if (player && player.vehicle && !player.vehicle.isSeaplane && dist < 50 && (this._nearMissCooldown || 0) <= 0) {
          const pVehSpd = typeof player.vehicle.getSpeed === 'function'
            ? player.vehicle.getSpeed()
            : Math.hypot(player.vehicle.vx || 0, player.vehicle.vy || 0);
          if (pVehSpd > 105) {
            this._nearMissCooldown = 7.5;
            const nmLine = pickDialogueLine(['near_miss', 'traffic_near_miss', 'civilian_nearmiss', 'panic'], NEAR_MISS_BARKS);
            this.say(nmLine, 2.3, { cooldown: 4.5, playerPos: { x: px, y: py }, priority: 'high' });
          }
        }
        // Civilian stroll with lifelike idle pauses (phone, glance around, wave) & ambient Leonida chatter
        if (dist < 260 && this.speechCooldown <= 0 && (this._chatterCooldown || 0) <= 0) {
          this._chatterCooldown = 7.0 + Math.random() * 10.0;
          if (Math.random() < 0.28) {
            const pool = AMBIENT_BARKS[this.personality] || AMBIENT_BARKS.local;
            const ambLine = pickDialogueLine(
              ['ambient_' + this.personality, this.personality, 'ambient', 'civilian_ambient'],
              pool
            );
            this.say(ambLine, 2.8, { cooldown: 8.5, playerPos: { x: px, y: py }, priority: 'low' });
          }
        }
        this.idleActionTimer -= dt;
        if (this.idleAction === 'stand') {
          if (this.idleActionTimer <= 0) {
            if (Math.random() < 0.65) {
              this.idleAction = pick(['phone', 'look', 'wave']);
              this.idleActionTimer = 2 + Math.random() * 2;
            } else {
              this.idleActionTimer = 2.5 + Math.random() * 3.5;
            }
          }
          if (this.idleAction === 'stand') {
            this.aiTimer -= dt;
            if (this.aiTimer <= 0) {
              this.aiTimer = 2.5 + Math.random() * 3.5;
              this.aiDir = Math.random() * Math.PI * 2;
            }
            targetVx = Math.cos(this.aiDir) * this.walkSpeed;
            targetVy = Math.sin(this.aiDir) * this.walkSpeed;
            targetAngle = this.aiDir;
            targetFacing = this.aiDir;
            turnRate = 8.5;
          }
        } else {
          // Paused for 2-4s in 'phone' | 'look' | 'wave'
          targetVx = 0;
          targetVy = 0;
          if (this.idleAction === 'wave' && dist < 160) {
            targetAngle = Math.atan2(dy, dx);
            targetFacing = targetAngle;
            turnRate = 7.5;
          } else {
            targetAngle = this.angle;
            targetFacing = this.facingAngle !== undefined ? this.facingAngle : this.angle;
            turnRate = 6.0;
          }
          if (this.idleActionTimer <= 0) {
            this.idleAction = 'stand';
            this.idleActionTimer = 3.5 + Math.random() * 4.5;
            this.aiTimer = 2.5 + Math.random() * 3.5;
            this.aiDir = Math.random() * Math.PI * 2;
          }
        }
      }

      // Smooth aim & facing rotation
      const rotAlpha = expSmooth(turnRate, dt);
      this.angle = lerpAngle(this.angle, targetAngle, rotAlpha);
      this.facingAngle = lerpAngle(this.facingAngle !== undefined ? this.facingAngle : this.angle, targetFacing, rotAlpha);

      // Crisp acceleration/deceleration smoothing instead of instant velocity snapping
      const targetSpd = Math.hypot(targetVx, targetVy);
      const velRate = targetSpd > 1
        ? ((this.state === 'flee' || this.state === 'combat') ? 12.5 : 9.5)
        : 12.0;
      const velAlpha = expSmooth(velRate, dt);
      this.vx += (targetVx - this.vx) * velAlpha;
      this.vy += (targetVy - this.vy) * velAlpha;
      if (targetSpd <= 1 && Math.hypot(this.vx, this.vy) < 1.5) {
        this.vx = 0;
        this.vy = 0;
      }

      const prevX = this.x;
      const prevY = this.y;
      const res = World.resolveMovement(this.x + this.vx * dt, this.y + this.vy * dt, this.radius, false, { prevX, prevY, currentZ: this.z || 0 });
      this.x = res.x;
      this.y = res.y;
      if (res.hit) {
        this.aiDir = normalizeAngle(this.aiDir + this.evadeBias * (Math.PI * 0.58));
        this.evadeBias *= -1;
      }

      const movedDx = this.x - prevX;
      const movedDy = this.y - prevY;
      const distMoved = Math.hypot(movedDx, movedDy);
      if (distMoved > 0.05) {
        this.moveAngle = Math.atan2(movedDy, movedDx);
      }
      this.updateAnimationState(dt, distMoved);
    }
  }

  const SURFACE_PROPS = {
    asphalt: { gripMult: 1.0, speedMult: 1.0, particleColor: null },
    dirt: { gripMult: 0.72, speedMult: 0.90, particleColor: '#b89b72' },
    sand: { gripMult: 0.62, speedMult: 0.78, particleColor: '#e8d5a3' },
    grass: { gripMult: 0.78, speedMult: 0.90, particleColor: '#6ea844' }
  };

  function spawnTaggedParticles(worldEffects, x, y, z, color, count, speed, tag) {
    if (!worldEffects || typeof worldEffects.spawnParticles !== 'function') return;
    const particles = worldEffects.state && Array.isArray(worldEffects.state.particles)
      ? worldEffects.state.particles
      : null;
    const beforeLen = particles ? particles.length : 0;
    worldEffects.spawnParticles(x, y, z, color, count, speed);
    if (particles && tag) {
      for (let i = beforeLen; i < particles.length; i++) {
        particles[i][tag] = true;
      }
    }
  }

  function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function classifyZoneSurface(z) {
    if (z._surface) return z._surface;
    const name = (z.name || '').toUpperCase();
    let surf = 'grass';
    if (name.includes('DIRT') || name.includes('GRAVEL')) {
      surf = 'dirt';
    } else if (z.color === '#e6cf9c' || name.includes('SAND') || name.includes('COASTLINE')) {
      surf = 'sand';
    } else if (
      name.includes('TARMAC') ||
      name.includes('RUNWAY') ||
      name.includes('HELIPAD') ||
      name.includes('APRON') ||
      name.includes('SIDEWALK') ||
      name.includes('PLAZA') ||
      name.includes('CAUSEWAY') ||
      name.includes('OVAL TRACK') ||
      name.includes('SUGAR YARD')
    ) {
      surf = 'asphalt';
    }
    z._surface = surf;
    return surf;
  }

  if (World && Array.isArray(World.zones)) {
    for (let i = 0; i < World.zones.length; i++) {
      classifyZoneSurface(World.zones[i]);
    }
  }

  function getSurfaceType(x, y) {
    if (!World) return 'asphalt';

    // 1. Grassy highway median islands (checked right before roads so medians stay grass)
    if (Array.isArray(World.highwayMedians)) {
      for (let m = 0; m < World.highwayMedians.length; m++) {
        if (pointInRect(x, y, World.highwayMedians[m])) return 'grass';
      }
    }

    // 2. Roads (early hot-path check for city/highway driving)
    if (Array.isArray(World.roads)) {
      for (let i = 0; i < World.roads.length; i++) {
        if (pointInRect(x, y, World.roads[i])) return 'asphalt';
      }
    }

    // 3. Causeway bridges (asphalt over coastal sand / water)
    if (Array.isArray(World.bridges)) {
      for (let i = 0; i < World.bridges.length; i++) {
        if (pointInRect(x, y, World.bridges[i])) return 'asphalt';
      }
    }

    // 4. Airport & air station runways
    if (Array.isArray(World.runways)) {
      for (let i = 0; i < World.runways.length; i++) {
        if (pointInRect(x, y, World.runways[i])) return 'asphalt';
      }
    }

    // 5. Gellhorn Raceway rounded-oval track (outer corners & infield classify as grass)
    if (Array.isArray(World.racetracks)) {
      for (let i = 0; i < World.racetracks.length; i++) {
        const rt = World.racetracks[i];
        if (pointInRect(x, y, rt)) {
          const rx = rt.w * 0.5;
          const ry = rt.h * 0.5;
          const cx = rt.x + rx;
          const cy = rt.y + ry;
          const r = Math.min(rx, ry);
          const tw = Math.min(r * 0.72, rt.trackW || 72);
          const straightX = Math.max(0, rx - r);
          const straightY = Math.max(0, ry - r);
          const dx = Math.max(0, Math.abs(x - cx) - straightX);
          const dy = Math.max(0, Math.abs(y - cy) - straightY);
          const dist = Math.hypot(dx, dy);
          const innerR = Math.max(6, r - tw);
          return dist <= r && dist >= innerR ? 'asphalt' : 'grass';
        }
      }
    }

    // 6. Driveways (gravel drives -> dirt, concrete aprons -> asphalt)
    if (Array.isArray(World.driveways)) {
      for (let i = 0; i < World.driveways.length; i++) {
        const d = World.driveways[i];
        if (pointInRect(x, y, d)) {
          return d.surface === 'gravel' ? 'dirt' : 'asphalt';
        }
      }
    }

    // 7. Parking lots
    if (Array.isArray(World.parkingLots)) {
      for (let i = 0; i < World.parkingLots.length; i++) {
        if (pointInRect(x, y, World.parkingLots[i])) return 'asphalt';
      }
    }

    // 8. Ground zones (reverse order, using cached z._surface without per-frame allocations)
    if (Array.isArray(World.zones)) {
      for (let i = World.zones.length - 1; i >= 0; i--) {
        const z = World.zones[i];
        if (!pointInRect(x, y, z)) continue;
        return z._surface || classifyZoneSurface(z);
      }
    }

    return 'grass';
  }

  const VEHICLE_STATES = {
    PRISTINE: 'PRISTINE',
    SCRATCHED: 'SCRATCHED',
    SMOKING: 'SMOKING',
    ON_FIRE: 'ON_FIRE',
    EXPLODING: 'EXPLODING',
    WRECKED: 'WRECKED'
  };

  const VEHICLE_STATE_MODIFIERS = {
    PRISTINE: { speedMult: 1.0, accelMult: 1.0, gripMult: 1.0, headlightFlicker: false },
    SCRATCHED: { speedMult: 0.96, accelMult: 0.96, gripMult: 0.98, headlightFlicker: false },
    SMOKING: { speedMult: 0.84, accelMult: 0.80, gripMult: 0.92, headlightFlicker: true },
    ON_FIRE: { speedMult: 0.68, accelMult: 0.62, gripMult: 0.84, headlightFlicker: true },
    EXPLODING: { speedMult: 0, accelMult: 0, gripMult: 0, headlightFlicker: true },
    WRECKED: { speedMult: 0, accelMult: 0, gripMult: 0, headlightFlicker: false }
  };

  const SUSPENSION_SPECS = {
    track: {
      stiffness: 78,
      damping: 14.0,
      pitchGain: 0.42,
      rollGain: 0.36,
      heaveStiff: 112,
      heaveDamp: 12.6,
      maxPitch: 0.058,
      maxRoll: 0.064,
      bumpScale: 0.78
    },
    muscle: {
      stiffness: 50,
      damping: 10.6,
      pitchGain: 0.68,
      rollGain: 0.64,
      heaveStiff: 92,
      heaveDamp: 10.6,
      maxPitch: 0.088,
      maxRoll: 0.092,
      bumpScale: 0.95
    },
    suv: {
      stiffness: 38,
      damping: 9.2,
      pitchGain: 0.66,
      rollGain: 0.72,
      heaveStiff: 88,
      heaveDamp: 10.2,
      maxPitch: 0.092,
      maxRoll: 0.102,
      bumpScale: 1.12
    },
    street: {
      stiffness: 56,
      damping: 11.4,
      pitchGain: 0.56,
      rollGain: 0.56,
      heaveStiff: 95,
      heaveDamp: 11.0,
      maxPitch: 0.075,
      maxRoll: 0.082,
      bumpScale: 0.92
    },
    heavy: {
      stiffness: 32,
      damping: 8.8,
      pitchGain: 0.52,
      rollGain: 0.62,
      heaveStiff: 82,
      heaveDamp: 10.4,
      maxPitch: 0.068,
      maxRoll: 0.082,
      bumpScale: 1.02
    }
  };

  function getSuspensionSpec(type) {
    switch (type) {
      case 'supercar':
      case 'ferrari':
      case 'lamborghini':
      case 'porsche':
        return { ...SUSPENSION_SPECS.track };
      case 'coupe':
        return { ...SUSPENSION_SPECS.muscle };
      case 'fortuner':
      case 'pickup':
      case 'van':
      case 'ambulance':
      case 'icecream':
      case 'suv':
        return { ...SUSPENSION_SPECS.suv };
      case 'semitruck':
      case 'bus':
      case 'swat':
        return { ...SUSPENSION_SPECS.heavy };
      case 'sedan':
      case 'swift':
      case 'corolla':
      case 'police':
      default:
        return { ...SUSPENSION_SPECS.street };
    }
  }

  // Physics-based Vehicle & Seaplane
  class Vehicle {
    constructor(x, y, type, angle) {
      const PHASE2_FALLBACKS = {
        boat: { name: 'Keys Speedboat', width: 22, length: 50, height: 14, maxSpeed: 310, accel: 260, brake: 210, turnRate: 2.6, grip: 0.92, driftGrip: 0.84, hp: 160, colors: ['#f8fafc', '#2ee6d6', '#ff4fa3', '#38bdf8'], isWatercraft: true, allowWater: true },
        airboat: { name: 'Grassrivers Airboat', width: 22, length: 42, height: 16, maxSpeed: 265, accel: 240, brake: 200, turnRate: 3.1, grip: 0.86, driftGrip: 0.76, hp: 150, colors: ['#4d7c0f', '#f59e0b', '#e2e8f0'], isWatercraft: true, allowWater: true },
        jetski: { name: 'Vice Jet Ski', width: 14, length: 28, height: 11, maxSpeed: 300, accel: 310, brake: 240, turnRate: 3.4, grip: 0.90, driftGrip: 0.80, hp: 110, colors: ['#2ee6d6', '#ff4fa3', '#facc15', '#38bdf8'], isWatercraft: true, allowWater: true },
        dirtbike: { name: 'Thrillbilly Sanchez', width: 12, length: 26, height: 14, maxSpeed: 295, accel: 320, brake: 260, turnRate: 3.5, grip: 5.8, driftGrip: 2.8, hp: 105, colors: ['#f97316', '#ef4444', '#22c55e', '#facc15'], isBike: true, isOffroad: true },
        cropduster: { name: 'McKittrick Duster', width: 42, length: 46, height: 18, maxSpeed: 330, accel: 220, brake: 170, turnRate: 2.1, grip: 4.4, driftGrip: 2.6, hp: 190, colors: ['#facc15', '#ef4444', '#f8fafc'], isAircraft: true },
        heli: { name: 'Maverick Chopper', width: 30, length: 56, height: 26, maxSpeed: 300, accel: 260, brake: 240, turnRate: 2.5, grip: 5.5, driftGrip: 4.0, hp: 260, colors: ['#1e293b', '#0284c7', '#ef4444', '#f8fafc'], isHeli: true, isAircraft: true },
        crawler: { name: "'82 Canis Crawler", width: 22, length: 46, height: 19, maxSpeed: 255, accel: 235, brake: 220, turnRate: 2.6, grip: 5.4, driftGrip: 2.5, hp: 210, colors: ['#9e3f35', '#3f6212', '#d97706'], isOffroad: true },
        zorruso: { name: 'Pegassi Zorruso', width: 21, length: 46, height: 12, maxSpeed: 365, accel: 340, brake: 290, turnRate: 3.1, grip: 6.8, driftGrip: 2.9, hp: 165, colors: ['#ff4fa3', '#2ee6d6', '#facc15', '#ef4444'] },
        dubsta: { name: "Freddie's Dubsta 6x6", width: 24, length: 52, height: 22, maxSpeed: 265, accel: 240, brake: 225, turnRate: 2.4, grip: 5.6, driftGrip: 2.6, hp: 270, colors: ['#1f2937', '#3f6212', '#78350f'], isOffroad: true },
        catering: { name: 'VCIA Catering Truck', width: 26, length: 58, height: 28, maxSpeed: 210, accel: 165, brake: 185, turnRate: 1.9, grip: 4.6, driftGrip: 2.2, hp: 280, colors: ['#f8fafc', '#e2e8f0'] }
      };
      const liveVehicles = (window.Leonida.Config && window.Leonida.Config.VEHICLES) || VEHICLES;
      const spec = liveVehicles[type] || VEHICLES[type] || PHASE2_FALLBACKS[type] || VEHICLES.sedan;
      this.id = Math.random().toString(36).slice(2, 9);
      this.type = type;
      this.name = spec.name;
      this.x = x;
      this.y = y;
      this.isWatercraft = !!(spec.isWatercraft || type === 'boat' || type === 'airboat' || type === 'jetski');
      this.isHeli = !!(spec.isHeli || type === 'heli');
      this.isAircraft = !!(spec.isAircraft || spec.isSeaplane || this.isHeli || type === 'cropduster' || type === 'seaplane');
      this.isBike = !!(spec.isBike || type === 'dirtbike');
      this.isOffroad = !!(spec.isOffroad || type === 'dirtbike' || type === 'crawler' || type === 'dubsta');
      this.allowWater = !!(spec.allowWater || spec.isWatercraft || spec.isSeaplane || this.isWatercraft);
      this.z = (spec.isSeaplane || this.isWatercraft) ? 0 : sampleElevation(x, y, 0); // ground elevation or seaplane/boat altitude
      this.rotorAngle = 0;
      this._waterSprayTimer = 0;
      this.vz = 0;
      this.airborne = false;
      this.groundPitch = 0;
      this.groundRoll = 0;
      this._prevGroundSlope = 0;
      this.vx = 0;
      this.vy = 0;
      this.angle = angle || 0;
      this.width = spec.width;
      this.length = spec.length;
      this.height = spec.height;
      this.radius = Math.max(10, Math.min(spec.width, spec.length) * 0.42);
      this.mass = VEHICLE_MASS[type] || 1.0;
      this.maxSpeed = spec.maxSpeed;
      this.accel = spec.accel;
      this.brake = spec.brake;
      this.turnRate = spec.turnRate;
      this.grip = spec.grip;
      this.driftGrip = spec.driftGrip;
      this.hp = spec.hp;
      this.maxHp = spec.hp;
      this.color = pick(spec.colors);
      this.isPolice = !!spec.isPolice;
      this.isEmergency = !!spec.isEmergency;
      this.isSeaplane = !!spec.isSeaplane;
      this.driver = null;
      this.isTraffic = false;
      this.trafficLane = null;
      this.sirenOn = false;
      this.sirenPhase = Math.random() * Math.PI * 2;
      this.sirenFlash = false;
      this.braking = false;
      this.drifting = false;
      this._wasHandbraking = false;
      this._driftExitBoostTimer = 0;

      // Suspension state (spring-damped every frame)
      this.suspensionSpec = getSuspensionSpec(type);
      this.pitch = 0; // positive = squat on accel, negative = nose-dive on braking
      this.roll = 0;  // body lean on hard turns / drifts
      this.pitchVel = 0;
      this.rollVel = 0;
      this.heave = 0; // vertical suspension bounce displacement
      this.heaveVel = 0;
      this.suspPitch = 0;
      this.suspRoll = 0;
      this.suspHeave = 0;
      this.suspHeaveVel = 0;
      this._lastSyncedHeaveVel = 0;
      this.waterBob = 0;
      this._waterBobTime = Math.random() * Math.PI * 2;
      this._wallContactTimer = 0;
      this._prevForwardSpeed = 0;
      this._prevSurface = 'asphalt';
      this._bumpPhase = 0;

      // Explicit damage & destruction state machine
      this.damageState = VEHICLE_STATES.PRISTINE;
      this.stateTime = 0;
      this.burning = false;
      this.fireTimer = 0;
      this.burnTimer = 0;
      this.burnDuration = 7.5;
      this._fireFxTimer = 0;
      this._smokeFxTimer = 0;
      this.partsLost = 0;
      this.detachedParts = {
        frontBumper: false,
        hood: false,
        leftDoor: false,
        rightDoor: false,
        trunk: false,
        wheelsLost: [false, false, false, false]
      };
      this.destroyed = false;
      this.isBailOutBomb = false;
      this.bailOutTimer = 0;
      this._bailOutSparkTimer = 0;

      // Advanced driving feel: yaw spin, tire damage, surface & exhaust state
      this.angularVel = 0;
      this.spinoutTimer = 0;
      this.tirePopped = false;
      this.prevThrottle = 0;
      this._prevHandbrake = false;
      this.surface = 'asphalt';
      this._surfaceFxTimer = 0;
      this._tireSparkTimer = 0;
      this._wobblePhase = Math.random() * Math.PI * 2;
      this._tirePullSign = Math.random() < 0.5 ? 1 : -1;
      this._backfireCooldown = 0;
      this._pitCooldown = 0;
      this._driftAudioCooldown = 0;

      this.skidMarks = [];
      this.collisionCooldown = 0;
      this.stuckTimer = 0;
      this.reverseTimer = 0;
      this.reverseSteer = 1;
      this.deployCooldown = 0;
    }

    getSpeed() {
      return Math.hypot(this.vx, this.vy);
    }

    getSurfaceType(x, y) {
      return getSurfaceType(x !== undefined ? x : this.x, y !== undefined ? y : this.y);
    }

    static getSurfaceType(x, y) {
      return getSurfaceType(x, y);
    }

    static getSuspensionSpec(type) {
      return getSuspensionSpec(type);
    }

    evaluateDamageState() {
      if (this.damageState === VEHICLE_STATES.WRECKED || this.destroyed) {
        return VEHICLE_STATES.WRECKED;
      }
      if (this.damageState === VEHICLE_STATES.EXPLODING) {
        return VEHICLE_STATES.EXPLODING;
      }
      const hpRatio = this.maxHp > 0 ? clamp(this.hp / this.maxHp, 0, 1) : 0;
      if (this.burning === true || hpRatio <= 0.22) {
        return VEHICLE_STATES.ON_FIRE;
      }
      if (hpRatio <= 0.45) {
        return VEHICLE_STATES.SMOKING;
      }
      if (hpRatio <= 0.75) {
        return VEHICLE_STATES.SCRATCHED;
      }
      return VEHICLE_STATES.PRISTINE;
    }

    getStateModifiers() {
      const mods = VEHICLE_STATE_MODIFIERS[this.damageState] || VEHICLE_STATE_MODIFIERS.PRISTINE;
      return {
        speedMult: mods.speedMult,
        accelMult: mods.accelMult,
        gripMult: mods.gripMult,
        headlightFlicker: mods.headlightFlicker
      };
    }

    transitionDamageState(nextState, combatSystem) {
      if (!nextState || nextState === this.damageState) return false;
      if (this.damageState === VEHICLE_STATES.WRECKED && nextState !== VEHICLE_STATES.PRISTINE) {
        return false;
      }

      const prevState = this.damageState;
      this.damageState = nextState;
      this.stateTime = 0;

      const isPlayerVeh = !!(
        this.isPlayerVehicle ||
        (this.driver && (this.driver.isPlayer || this.driver.role === 'player'))
      );

      if (nextState === VEHICLE_STATES.SCRATCHED) {
        if (prevState === VEHICLE_STATES.PRISTINE) {
          this.spawnDebris(combatSystem, 1, 95);
        }
        this._detachPart('frontBumper', 'car_bumper', 95, 115);
      } else if (nextState === VEHICLE_STATES.SMOKING) {
        this._smokeFxTimer = 0;
        const hoodX = this.x + Math.cos(this.angle) * (this.length * 0.28);
        const hoodY = this.y + Math.sin(this.angle) * (this.length * 0.28);
        if (combatSystem && typeof combatSystem.spawnParticles === 'function') {
          combatSystem.spawnParticles(hoodX, hoodY, (this.z || 0) + 14, '#475569', 5, 42);
          combatSystem.spawnParticles(hoodX, hoodY, (this.z || 0) + 16, '#94a3b8', 3, 34);
        }
        this.spawnDebris(combatSystem, 1, 110);
        this._detachPart('hood', 'car_hood', 110, 145);
        if (Math.random() < 0.55) {
          this._detachPart('leftDoor', 'car_door', 105, 130);
        }
        if (isPlayerVeh && Audio && typeof Audio.playBackfire === 'function') {
          Audio.playBackfire();
        }
      } else if (nextState === VEHICLE_STATES.ON_FIRE) {
        this.burning = true;
        this.burnDuration = 7.5;
        this.fireTimer = 7.5;
        this.burnTimer = 7.5;
        this._fireFxTimer = 0;

        if (combatSystem && combatSystem.state && Array.isArray(combatSystem.state.dangerEvents)) {
          combatSystem.state.dangerEvents.push({
            x: this.x,
            y: this.y,
            radius: 260,
            kind: 'fire',
            life: 3.5
          });
          if (combatSystem.state.dangerEvents.length > 24) {
            combatSystem.state.dangerEvents.shift();
          }
        }
        if (isPlayerVeh && !this.isBailOutBomb && combatSystem && typeof combatSystem.spawnPopup === 'function') {
          combatSystem.spawnPopup(this.x, this.y, (this.z || 0) + 34, 'ENGINE FIRE!', '#ff6b35', 1.4);
        }
        this.spawnDebris(combatSystem, 2, 130);
        if (!this.detachedParts.rightDoor && (this.detachedParts.trunk || Math.random() < 0.5)) {
          this._detachPart('rightDoor', 'car_door', 120, 145);
        } else {
          this._detachPart('trunk', 'car_trunk', 125, 155);
        }
        if (combatSystem && typeof combatSystem.spawnParticles === 'function') {
          combatSystem.spawnParticles(this.x, this.y, (this.z || 0) + 12, '#ff6b35', 8, 95);
        }
      } else if (nextState === VEHICLE_STATES.EXPLODING) {
        this._blastOffExplosionParts();
        this.detonate(combatSystem);
        this.transitionDamageState(VEHICLE_STATES.WRECKED, combatSystem);
      } else if (nextState === VEHICLE_STATES.WRECKED) {
        this.destroyed = true;
        this.burning = false;
        this.hp = 0;
        this.fireTimer = 0;
        this.burnTimer = 0;
        this.sirenOn = false;
        this.sirenFlash = false;
      }

      return true;
    }

    _detachPart(partKey, launchKind, baseSpd, baseVz) {
      if (this.isSeaplane || !this.detachedParts || this.detachedParts[partKey]) return false;
      this.detachedParts[partKey] = true;
      this.partsLost = Math.min(6, this.partsLost + 1);

      if (!World || typeof World.launchCarPart !== 'function') return true;

      const fwdX = Math.cos(this.angle);
      const fwdY = Math.sin(this.angle);
      const rightX = -fwdY;
      const rightY = fwdX;
      let ox = 0;
      let oy = 0;
      let dirAng = this.angle + (Math.random() - 0.5) * 0.8;

      if (partKey === 'frontBumper') {
        ox = fwdX * (this.length * 0.48);
        oy = fwdY * (this.length * 0.48);
        dirAng = this.angle + (Math.random() - 0.5) * 0.7;
      } else if (partKey === 'hood') {
        ox = fwdX * (this.length * 0.28);
        oy = fwdY * (this.length * 0.28);
        dirAng = this.angle + (Math.random() - 0.5) * 1.1;
      } else if (partKey === 'leftDoor') {
        ox = -rightX * (this.width * 0.46);
        oy = -rightY * (this.width * 0.46);
        dirAng = this.angle - Math.PI * 0.5 + (Math.random() - 0.5) * 0.5;
      } else if (partKey === 'rightDoor') {
        ox = rightX * (this.width * 0.46);
        oy = rightY * (this.width * 0.46);
        dirAng = this.angle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.5;
      } else if (partKey === 'trunk') {
        ox = -fwdX * (this.length * 0.42);
        oy = -fwdY * (this.length * 0.42);
        dirAng = this.angle + Math.PI + (Math.random() - 0.5) * 0.7;
      }

      const spd = (baseSpd || 110) * (0.85 + Math.random() * 0.45);
      const pvx = this.vx * 0.35 + Math.cos(dirAng) * spd;
      const pvy = this.vy * 0.35 + Math.sin(dirAng) * spd;
      const pvz = (baseVz || 135) + Math.random() * 55;
      const partColor = partKey === 'frontBumper' ? '#334155' : this.color;

      World.launchCarPart(launchKind, this.x + ox, this.y + oy, partColor, pvx, pvy, pvz);
      return true;
    }

    _blastOffExplosionParts() {
      if (this.isSeaplane || !this.detachedParts) return;

      // Blast off 2 to 3 tires with high outward radial velocity (130..240) and high upward vz (180..270)
      const wheelSlots = [0, 1, 2, 3];
      for (let i = wheelSlots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = wheelSlots[i];
        wheelSlots[i] = wheelSlots[j];
        wheelSlots[j] = tmp;
      }
      const tiresToBlast = 2 + (Math.random() < 0.55 ? 1 : 0);
      const fwdX = Math.cos(this.angle);
      const fwdY = Math.sin(this.angle);
      const rightX = -fwdY;
      const rightY = fwdX;
      const wheelOffsets = [
        { fx: 0.34, rx: -0.46 },
        { fx: 0.34, rx: 0.46 },
        { fx: -0.34, rx: -0.46 },
        { fx: -0.34, rx: 0.46 }
      ];

      for (let k = 0; k < tiresToBlast; k++) {
        const idx = wheelSlots[k];
        if (this.detachedParts.wheelsLost[idx]) continue;
        this.detachedParts.wheelsLost[idx] = true;
        if (World && typeof World.launchCarPart === 'function') {
          const wo = wheelOffsets[idx];
          const ox = fwdX * (this.length * wo.fx) + rightX * (this.width * wo.rx);
          const oy = fwdY * (this.length * wo.fx) + rightY * (this.width * wo.rx);
          const outAng = Math.atan2(oy, ox) + (Math.random() - 0.5) * 0.45;
          const radialSpd = 130 + Math.random() * 110; // 130..240
          const vz = 180 + Math.random() * 90;         // 180..270
          World.launchCarPart(
            'car_tire',
            this.x + ox,
            this.y + oy,
            '#1e293b',
            this.vx * 0.2 + Math.cos(outAng) * radialSpd,
            this.vy * 0.2 + Math.sin(outAng) * radialSpd,
            vz
          );
        }
      }

      // Blast off any remaining un-detached body panels
      this._detachPart('frontBumper', 'car_bumper', 155, 165);
      this._detachPart('hood', 'car_hood', 165, 195);
      this._detachPart('leftDoor', 'car_door', 155, 175);
      this._detachPart('rightDoor', 'car_door', 155, 175);
      this._detachPart('trunk', 'car_trunk', 165, 185);
    }

    repair() {
      this.hp = this.maxHp;
      this.damageState = VEHICLE_STATES.PRISTINE;
      this.stateTime = 0;
      this.burning = false;
      this.destroyed = false;
      this.isBailOutBomb = false;
      this.bailOutTimer = 0;
      this._bailOutSparkTimer = 0;
      this.fireTimer = 0;
      this.burnTimer = 0;
      this.burnDuration = 7.5;
      this._fireFxTimer = 0;
      this._smokeFxTimer = 0;
      this.tirePopped = false;
      this.angularVel = 0;
      this.spinoutTimer = 0;
      this.partsLost = 0;
      this.detachedParts = {
        frontBumper: false,
        hood: false,
        leftDoor: false,
        rightDoor: false,
        trunk: false,
        wheelsLost: [false, false, false, false]
      };
    }

    ignite(duration, combatSystem) {
      if (this.damageState === VEHICLE_STATES.WRECKED || this.damageState === VEHICLE_STATES.EXPLODING || this.destroyed) {
        return;
      }
      const dur = (typeof duration === 'number' && duration > 0) ? duration : 7.5;
      this.hp = Math.min(this.hp, Math.floor(this.maxHp * 0.22));
      this.burning = true;
      if (this.damageState !== VEHICLE_STATES.ON_FIRE) {
        this.transitionDamageState(VEHICLE_STATES.ON_FIRE, combatSystem);
      }
      this.burnDuration = dur;
      this.fireTimer = dur;
      this.burnTimer = dur;
      this._fireFxTimer = 0;
    }

    armBailOutBomb(combatSystem) {
      if (this.destroyed || this.damageState === VEHICLE_STATES.WRECKED || this.damageState === VEHICLE_STATES.EXPLODING) {
        return false;
      }
      this.isBailOutBomb = true;
      this.bailOutTimer = 2.8;
      this.burning = true;
      this._bailOutSparkTimer = 0;

      // Boost forward coasting so the driverless ghost car rockets straight ahead
      const fwdX = Math.cos(this.angle);
      const fwdY = Math.sin(this.angle);
      const curFwd = this.vx * fwdX + this.vy * fwdY;
      const boostedFwd = Math.min(
        Math.max(curFwd * 1.18, curFwd + 45, 220),
        (this.maxSpeed || 280) * 1.25
      );
      this.vx = fwdX * boostedFwd;
      this.vy = fwdY * boostedFwd;

      if (combatSystem && typeof combatSystem.spawnParticles === 'function') {
        combatSystem.spawnParticles(this.x, this.y, (this.z || 0) + 12, '#ff6b35', 8, 95);
        combatSystem.spawnParticles(this.x, this.y, (this.z || 0) + 14, '#ffcf4d', 6, 85);
      }
      return true;
    }

    _detonateBailOutBomb(combatSystem) {
      if (!this.isBailOutBomb) return false;
      this.isBailOutBomb = false;
      this.bailOutTimer = 0;
      if (combatSystem && typeof combatSystem.addStyleEvent === 'function') {
        combatSystem.addStyleEvent('CAR BOMB!', 250, this.x, this.y);
      } else if (combatSystem && typeof combatSystem.spawnPopup === 'function') {
        combatSystem.spawnPopup(this.x, this.y, (this.z || 0) + 38, 'CAR BOMB! +250', '#ff6b35', 1.5);
      }
      if (this.damageState !== VEHICLE_STATES.EXPLODING && this.damageState !== VEHICLE_STATES.WRECKED) {
        this.transitionDamageState(VEHICLE_STATES.EXPLODING, combatSystem);
      }
      return true;
    }

    spawnDebris(combatSystem, count, speed) {
      if (!combatSystem || !combatSystem.state) return;
      if (!Array.isArray(combatSystem.state.debris)) {
        combatSystem.state.debris = [];
      }
      const debrisArr = combatSystem.state.debris;
      const n = Math.max(1, count || 1);
      const baseSpd = speed || 115;
      const palette = [this.color, '#1e293b', '#475569', '#94a3b8'];

      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (0.35 + Math.random() * 0.65) * baseSpd;
        debrisArr.push({
          x: this.x + (Math.random() - 0.5) * this.width * 0.7,
          y: this.y + (Math.random() - 0.5) * this.length * 0.5,
          z: (this.z || 0) + 6 + Math.random() * 10,
          vx: this.vx * 0.28 + Math.cos(a) * sp,
          vy: this.vy * 0.28 + Math.sin(a) * sp,
          vz: 45 + Math.random() * 85,
          color: i === 0 ? this.color : pick(palette),
          size: 3 + Math.random() * 4.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          life: 1.6 + Math.random() * 1.4
        });
      }

      if (debrisArr.length > 90) {
        debrisArr.splice(0, debrisArr.length - 90);
      }
      this.partsLost = Math.min(6, this.partsLost + n);
    }

    _updateSuspension(dt, targetPitch, targetRoll, targetHeave) {
      const totalDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
      if (totalDt <= 0) return;

      const susp = this.suspensionSpec || (this.suspensionSpec = getSuspensionSpec(this.type));
      const tPitch = Number.isFinite(targetPitch) ? targetPitch : 0;
      const tRoll = Number.isFinite(targetRoll) ? targetRoll : 0;
      const tHeave = Number.isFinite(targetHeave) ? targetHeave : 0;

      // Guard state against any external NaN/Infinity mutations
      if (!Number.isFinite(this.pitch)) this.pitch = 0;
      if (!Number.isFinite(this.pitchVel)) this.pitchVel = 0;
      if (!Number.isFinite(this.roll)) this.roll = 0;
      if (!Number.isFinite(this.rollVel)) this.rollVel = 0;
      if (!Number.isFinite(this.heave)) this.heave = 0;
      if (!Number.isFinite(this.heaveVel)) this.heaveVel = 0;
      if (Number.isFinite(this.suspHeaveVel) && this.suspHeaveVel !== this._lastSyncedHeaveVel) {
        this.heaveVel += (this.suspHeaveVel - (this._lastSyncedHeaveVel || 0));
      }

      const pitchLimit = Math.max(0.14, susp.maxPitch * 1.35);
      const rollLimit = Math.max(0.16, susp.maxRoll * 1.35);
      const heaveStiff = susp.heaveStiff || 95;
      const heaveDamp = susp.heaveDamp || 11;
      const heaveMin = -3.2;
      const heaveMax = 3.2;

      // Sub-step semi-implicit Euler for unconditional spring-damper stability
      const steps = Math.max(1, Math.ceil(totalDt / (1 / 120)));
      const stepDt = totalDt / steps;

      for (let i = 0; i < steps; i++) {
        this.pitchVel = clamp(
          this.pitchVel + ((tPitch - this.pitch) * susp.stiffness - this.pitchVel * susp.damping) * stepDt,
          -6,
          6
        );
        const nextPitch = this.pitch + this.pitchVel * stepDt;
        if (nextPitch > pitchLimit || nextPitch < -pitchLimit) {
          this.pitch = clamp(nextPitch, -pitchLimit, pitchLimit);
          this.pitchVel *= 0.2;
        } else {
          this.pitch = nextPitch;
        }

        this.rollVel = clamp(
          this.rollVel + ((tRoll - this.roll) * susp.stiffness - this.rollVel * susp.damping) * stepDt,
          -6,
          6
        );
        const nextRoll = this.roll + this.rollVel * stepDt;
        if (nextRoll > rollLimit || nextRoll < -rollLimit) {
          this.roll = clamp(nextRoll, -rollLimit, rollLimit);
          this.rollVel *= 0.2;
        } else {
          this.roll = nextRoll;
        }

        this.heaveVel = clamp(
          this.heaveVel + ((tHeave - this.heave) * heaveStiff - this.heaveVel * heaveDamp) * stepDt,
          -28,
          28
        );
        const nextHeave = this.heave + this.heaveVel * stepDt;
        if (nextHeave > heaveMax || nextHeave < heaveMin) {
          this.heave = clamp(nextHeave, heaveMin, heaveMax);
          this.heaveVel *= 0.2;
        } else {
          this.heave = nextHeave;
        }
      }

      // Export normalized suspension fields for renderers and physics consumers
      this.suspPitch = this.pitch;
      this.suspRoll = this.roll;
      this.suspHeave = this.heave;
      this.suspHeaveVel = this.heaveVel;
      this._lastSyncedHeaveVel = this.heaveVel;
    }

    detonate(combatSystem) {
      if (this.destroyed) return;
      this.burning = false;
      this.fireTimer = 0;
      this.burnTimer = 0;
      this.hp = 0;
      this.sirenOn = false;
      this.sirenFlash = false;
      if (Audio && typeof Audio.playExplosion === 'function') {
        Audio.playExplosion();
      }
      this.spawnDebris(combatSystem, 5, 175);
      if (combatSystem && combatSystem.state) {
        combatSystem.state.hitstopTimer = Math.max(combatSystem.state.hitstopTimer || 0, 0.045);
      }
      if (combatSystem && typeof combatSystem.spawnExplosion === 'function') {
        combatSystem.spawnExplosion(this.x, this.y, this);
      }
      if (this.driver) {
        const d = this.driver;
        d.vehicle = null;
        this.driver = null;
        const allowWater = !!(d.isPlayer || d.role === 'player' || this.isWatercraft || this.isSeaplane);
        const vehList = (window.Leonida.Main && window.Leonida.Main.game && Array.isArray(window.Leonida.Main.game.vehicles))
          ? window.Leonida.Main.game.vehicles
          : [];
        const safeExit = findSafeVehicleExit(this, d.radius, { allowWater, vehicles: vehList });
        const exitRes = World.resolveMovement(safeExit.x, safeExit.y, d.radius, allowWater);
        d.x = exitRes.x;
        d.y = exitRes.y;
        d.z = sampleElevation(d.x, d.y, this.z || 0);
        d.damage(60, false);
      }
    }

    _detonate(combatSystem) {
      if (this.damageState === VEHICLE_STATES.WRECKED || this.destroyed) return;
      if (this.damageState !== VEHICLE_STATES.EXPLODING) {
        this.transitionDamageState(VEHICLE_STATES.EXPLODING, combatSystem);
      } else {
        this.detonate(combatSystem);
        this.transitionDamageState(VEHICLE_STATES.WRECKED, combatSystem);
      }
    }

    updatePhysics(dt, throttle, steer, handbrake, worldEffects) {
      // Smoothly accumulate wheel spin along vehicle heading & interpolate visual front-wheel steer angle
      const _cosW = Math.cos(this.angle || 0);
      const _sinW = Math.sin(this.angle || 0);
      const _fwdSpdW = (this.vx || 0) * _cosW + (this.vy || 0) * _sinW;
      this._wheelSpinPhase = ((this._wheelSpinPhase || 0) + _fwdSpdW * dt * 0.16) % (Math.PI * 2);
      const _targetSteerVis = clamp(Number(steer) || 0, -1, 1);
      this._visSteerAngle = (this._visSteerAngle || 0) + (_targetSteerVis - (this._visSteerAngle || 0)) * Math.min(1, 12 * dt);

      if (this.collisionCooldown > 0) this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
      if (this.deployCooldown > 0) this.deployCooldown = Math.max(0, this.deployCooldown - dt);
      if (this._backfireCooldown > 0) this._backfireCooldown = Math.max(0, this._backfireCooldown - dt);
      if (this._pitCooldown > 0) this._pitCooldown = Math.max(0, this._pitCooldown - dt);
      if (this._driftAudioCooldown > 0) this._driftAudioCooldown = Math.max(0, this._driftAudioCooldown - dt);
      if (this.spinoutTimer > 0) this.spinoutTimer = Math.max(0, this.spinoutTimer - dt);
      if (this._wallContactTimer > 0) this._wallContactTimer = Math.max(0, this._wallContactTimer - dt);
      if (this._driftExitBoostTimer > 0) this._driftExitBoostTimer = Math.max(0, this._driftExitBoostTimer - dt);

      if (this.sirenOn && !this.destroyed) {
        this.sirenPhase = (this.sirenPhase + dt * 9) % (Math.PI * 2);
        this.sirenFlash = Math.sin(this.sirenPhase) >= 0;
      } else {
        this.sirenFlash = false;
      }

      // Advance damage state machine clock and reconcile any external HP/flag mutations
      this.stateTime += dt;
      const evaluatedState = this.evaluateDamageState();
      if (evaluatedState !== this.damageState) {
        this.transitionDamageState(evaluatedState, worldEffects);
      }

      // High-Speed Car-Bomb Bail-Out fuse countdown & fiery trail sparks
      if (this.isBailOutBomb && this.damageState !== VEHICLE_STATES.WRECKED && this.damageState !== VEHICLE_STATES.EXPLODING) {
        this.bailOutTimer = Math.max(0, this.bailOutTimer - dt);
        this._bailOutSparkTimer = (this._bailOutSparkTimer || 0) - dt;
        if (this._bailOutSparkTimer <= 0 && worldEffects && typeof worldEffects.spawnParticles === 'function') {
          this._bailOutSparkTimer = 0.06;
          const rearX = this.x - Math.cos(this.angle) * (this.length * 0.44);
          const rearY = this.y - Math.sin(this.angle) * (this.length * 0.44);
          worldEffects.spawnParticles(rearX, rearY, (this.z || 0) + 8, '#ff6b35', 3, 85);
          worldEffects.spawnParticles(rearX, rearY, (this.z || 0) + 10, '#ffcf4d', 2, 75);
        }
        if (this.bailOutTimer <= 0) {
          this._detonateBailOutBomb(worldEffects);
          return;
        }
      }

      // ON_FIRE cook-off countdown before transitioning to EXPLODING -> WRECKED
      if (this.damageState === VEHICLE_STATES.ON_FIRE) {
        this.fireTimer = Math.max(0, this.fireTimer - dt);
        this.burnTimer = this.fireTimer;
        this._fireFxTimer -= dt;
        if (this._fireFxTimer <= 0 && worldEffects && worldEffects.spawnParticles) {
          const totalBurn = Math.max(1, this.burnDuration || 7.5);
          const burnProgress = clamp(1 - this.fireTimer / totalBurn, 0, 1);
          // Particle cadence accelerates from gentle smoke/flickers to roaring pre-blast flames
          this._fireFxTimer = 0.17 - burnProgress * 0.11;
          const hoodX = this.x + Math.cos(this.angle) * (this.length * 0.28);
          const hoodY = this.y + Math.sin(this.angle) * (this.length * 0.28);
          const smokeCount = burnProgress < 0.45 ? 2 : 1;
          const flameCount = burnProgress < 0.35 ? 1 : (burnProgress < 0.72 ? 2 : 3);
          const flameSpeed = 30 + burnProgress * 46;
          worldEffects.spawnParticles(hoodX, hoodY, (this.z || 0) + 17, '#1e293b', smokeCount, 26 + burnProgress * 22);
          worldEffects.spawnParticles(hoodX, hoodY, (this.z || 0) + 12, '#ff6b35', flameCount, flameSpeed);
          if (burnProgress > 0.28) {
            worldEffects.spawnParticles(hoodX, hoodY, (this.z || 0) + 15, '#ffcf4d', burnProgress > 0.72 ? 2 : 1, 34 + burnProgress * 32);
          }
          if (burnProgress > 0.72) {
            worldEffects.spawnParticles(this.x, this.y, (this.z || 0) + 14, '#fef08a', 1, 74);
          }
        }
        if (this.fireTimer <= 0) {
          this.transitionDamageState(VEHICLE_STATES.EXPLODING, worldEffects);
        }
      }

      if (this.damageState === VEHICLE_STATES.WRECKED || this.damageState === VEHICLE_STATES.EXPLODING) {
        this.sirenOn = false;
        this.prevThrottle = 0;
        this._prevHandbrake = false;
        this.vx *= Math.max(0, 1 - 4 * dt);
        this.vy *= Math.max(0, 1 - 4 * dt);
        if (Math.abs(this.angularVel) > 0.001) {
          this.angle += this.angularVel * dt;
          this.angularVel *= Math.exp(-4.2 * dt);
        } else {
          this.angularVel = 0;
        }
        this._updateSuspension(dt, 0, 0);
        const deadSpd = Math.hypot(this.vx, this.vy);
        if (deadSpd > 1) {
          const deadMass = (typeof this.mass === 'number' && this.mass > 0)
            ? this.mass
            : (VEHICLE_MASS[this.type] || 1.0);
          const res = World.resolveMovement(
            this.x + this.vx * dt,
            this.y + this.vy * dt,
            this.radius,
            this.isSeaplane,
            {
              prevX: this.x,
              prevY: this.y,
              currentZ: Number.isFinite(this.z) ? this.z : 0,
              isVehicle: true,
              speed: deadSpd,
              mass: deadMass,
              airborne: (this.isSeaplane || this.isAircraft || this.isHeli) && (this.z || 0) > 16,
              vx: this.vx,
              vy: this.vy
            }
          );
          this.x = res.x;
          this.y = res.y;
          if (res.hit) {
            this.vx *= -0.2;
            this.vy *= -0.2;
          }
        }
        if (!this.isSeaplane && World && typeof World.getElevation === 'function') {
          const gz = sampleElevation(this.x, this.y, this.z || 0);
          this.z += (gz - (this.z || 0)) * expSmooth(14, dt);
        }
        return;
      }

      // SMOKING engine plume particles
      if (this.damageState === VEHICLE_STATES.SMOKING && worldEffects && worldEffects.spawnParticles) {
        this._smokeFxTimer -= dt;
        if (this._smokeFxTimer <= 0) {
          const hpRatio = this.maxHp > 0 ? clamp(this.hp / this.maxHp, 0, 1) : 0;
          const smokeFactor = clamp((hpRatio - 0.22) / 0.23, 0, 1);
          this._smokeFxTimer = 0.14 + smokeFactor * 0.16;
          const hoodX = this.x + Math.cos(this.angle) * (this.length * 0.28);
          const hoodY = this.y + Math.sin(this.angle) * (this.length * 0.28);
          worldEffects.spawnParticles(hoodX, hoodY, (this.z || 0) + 12, '#475569', 1, 28);
        }
      }

      // State-machine performance & grip modifiers
      const stateMods = this.getStateModifiers();

      // Surface-specific traction & speed multipliers (ground vehicles)
      const liveVehMapEarly = (window.Leonida.Config && window.Leonida.Config.VEHICLES) || VEHICLES;
      const liveSpecEarly = liveVehMapEarly && liveVehMapEarly[this.type];
      const isHeliNow = !!(this.isHeli || (liveSpecEarly && liveSpecEarly.isHeli));
      const isAircraftNow = !!(this.isAircraft || this.isSeaplane || isHeliNow || (liveSpecEarly && (liveSpecEarly.isAircraft || liveSpecEarly.isSeaplane)));
      const isOffroadOrBike = !!(this.isOffroad || this.isBike || (liveSpecEarly && (liveSpecEarly.isOffroad || liveSpecEarly.isBike)));
      const isAirborneFly = (isHeliNow && (this.z || 0) > 14) || (isAircraftNow && !isHeliNow && (this.z || 0) > 16);
      if (isHeliNow) {
        const rotorRate = (this.driver || (this.z || 0) > 4) ? 22 : 3;
        this.rotorAngle = ((this.rotorAngle || 0) + dt * rotorRate) % (Math.PI * 2);
      }

      const surface = (this.isSeaplane || this.isWatercraft || isAirborneFly) ? 'asphalt' : getSurfaceType(this.x, this.y);
      this.surface = surface;
      const surfProps = SURFACE_PROPS[surface] || SURFACE_PROPS.asphalt;
      let effGripMult = surfProps.gripMult * stateMods.gripMult;
      let effSpeedMult = surfProps.speedMult;
      if (!this.isSeaplane && !this.isWatercraft && !isAirborneFly && surface !== 'asphalt') {
        if (isOffroadOrBike && (surface === 'dirt' || surface === 'sand' || surface === 'grass')) {
          effGripMult = Math.max(surfProps.gripMult, 0.94) * stateMods.gripMult;
          effSpeedMult = Math.max(surfProps.speedMult, 0.96);
        } else if (this.type === 'pickup' || this.type === 'suv' || this.type === 'fortuner' || this.type === 'van' || this.type === 'swat') {
          // Pickups, SUVs, and vans handle off-road terrain with better traction and speed
          effGripMult = Math.min(0.95, surfProps.gripMult * 1.18) * stateMods.gripMult;
          effSpeedMult = Math.min(0.97, surfProps.speedMult * 1.09);
        } else if (this.type === 'supercar' || this.type === 'coupe' || this.type === 'ferrari' || this.type === 'lamborghini' || this.type === 'porsche') {
          // Low-slung sports cars feel noticeably looser and slower on sand and dirt
          effGripMult = surfProps.gripMult * (surface === 'sand' ? 0.82 : surface === 'dirt' ? 0.85 : 0.92) * stateMods.gripMult;
          effSpeedMult = surfProps.speedMult * (surface === 'sand' ? 0.96 : surface === 'dirt' ? 0.92 : 0.96);
        }
      }
      const tireSpeedMult = !this.isSeaplane && this.tirePopped ? 0.88 : 1.0;

      const effectiveAccel = this.accel * stateMods.accelMult * effSpeedMult;
      const effectiveMaxSpeed = this.maxSpeed * stateMods.speedMult * effSpeedMult * tireSpeedMult;

      const preSpd = Math.hypot(this.vx, this.vy);
      const preFwdSpeed = this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
      const preAbsFwd = Math.abs(preFwdSpeed);
      const speedFactor = Math.min(1, preAbsFwd / 70);

      // 1. Apply steering, handbrake yaw kick, tire-pop wobble, and angularVel rotation FIRST
      //    so projecting existing (vx, vy) onto the new basis generates authentic drift slip.
      const highSpeedDamp = this.isSeaplane
        ? 1.0
        : 1 - Math.min(0.38, Math.max(0, (preAbsFwd - 150) / 420));
      if (isHeliNow && Math.abs(steer) > 0.05) {
        // Helicopter allows smooth 360-degree hover & flight yaw at any speed
        this.angle += steer * (this.turnRate || 2.5) * dt;
      } else if (Math.abs(steer) > 0.05) {
        const wantReverse = throttle < -0.05;
        const wantMove = Math.abs(throttle) > 0.05;
        const nearWall = (this._wallContactTimer || 0) > 0;
        // Always allow steering & reversing out of tight corners without getting locked
        if (speedFactor > 0.05 || wantReverse || (wantMove && nearWall)) {
          const effSpeedFactor = (wantReverse || nearWall)
            ? Math.max(speedFactor, wantReverse ? 0.50 : 0.38)
            : speedFactor;
          const dir = (preFwdSpeed < -1 || (wantReverse && preFwdSpeed <= 8)) ? -1 : 1;
          const turnBoost = !this.isSeaplane && !isAirborneFly && handbrake ? 1.14 : 1.0;
          this.angle += steer * this.turnRate * turnBoost * effSpeedFactor * highSpeedDamp * dir * dt;
        }
      }

      // Gentle rear-end yaw kick when tapping handbrake while steering above 80 u/s
      if (
        !this.isSeaplane &&
        handbrake &&
        !this._prevHandbrake &&
        Math.abs(steer) > 0.15 &&
        preSpd > 80 &&
        preFwdSpeed > 40
      ) {
        this.angularVel += Math.sign(steer) * clamp(preSpd * 0.0038, 0.38, 0.83);
      }

      // Blown-tire steering pull & wobble
      if (!this.isSeaplane && this.tirePopped && preAbsFwd > 15) {
        this._wobblePhase = (this._wobblePhase + dt * (8 + Math.min(12, preAbsFwd * 0.05))) % (Math.PI * 2);
        const wobble = Math.sin(this._wobblePhase) * 0.45 + this._tirePullSign * 0.32;
        this.angle += wobble * speedFactor * dt;
        this.rollVel += Math.sin(this._wobblePhase) * 0.3 * dt;
      }

      // Integrate PIT / collision / handbrake yaw spin velocity with frame-rate-independent damping
      if (Math.abs(this.angularVel) > 0.001) {
        this.angle += this.angularVel * dt;
        this.angularVel *= Math.exp(-4.2 * dt);
        if (Math.abs(this.angularVel) <= 0.001) this.angularVel = 0;
      } else {
        this.angularVel = 0;
      }

      // 2. Project existing (vx, vy) onto the NEW rotated heading frame
      let fwdX = Math.cos(this.angle);
      let fwdY = Math.sin(this.angle);
      let rightX = -fwdY;
      let rightY = fwdX;

      let forwardSpeed = this.vx * fwdX + this.vy * fwdY;
      let lateralSpeed = this.vx * rightX + this.vy * rightY;

      // Exhaust backfire pops on coupe & sports/supercar throttle lift-off at high speed (> 170 u/s)
      if (
        !this.isSeaplane &&
        (this.type === 'coupe' || this.type === 'supercar' || this.type === 'ferrari' || this.type === 'lamborghini' || this.type === 'porsche') &&
        this.prevThrottle > 0.5 &&
        throttle <= 0 &&
        preSpd > 170 &&
        this._backfireCooldown <= 0
      ) {
        const pipeX = this.x - fwdX * (this.length * 0.52) + rightX * (this.width * 0.2);
        const pipeY = this.y - fwdY * (this.length * 0.52) + rightY * (this.width * 0.2);
        spawnTaggedParticles(worldEffects, pipeX, pipeY, (this.z || 0) + 5, '#ff6b35', 3, 65, 'glow');
        spawnTaggedParticles(worldEffects, pipeX, pipeY, (this.z || 0) + 5, '#2ee6d6', 2, 55, 'glow');
        if (this.driver && (this.driver.isPlayer || this.driver.role === 'player') && Audio && typeof Audio.playBackfire === 'function') {
          Audio.playBackfire();
        }
        this._backfireCooldown = 0.65;
      }

      const isHandbraking = !this.isSeaplane && !this.isAircraft && !!handbrake;
      if (this._wasHandbraking && !isHandbraking && preSpd > 60) {
        this._driftExitBoostTimer = 0.35;
      }
      this._wasHandbraking = isHandbraking;

      this.braking = throttle < -0.1 && forwardSpeed > 15;
      this.drifting = false;

      // 3. Acceleration / braking / rolling drag
      if (throttle > 0) {
        const seaplaneBoost = this.isSeaplane && handbrake ? 1.35 : 1.0;
        const exitBoost = (!this.isSeaplane && this._driftExitBoostTimer > 0) ? 1.28 : 1.0;
        forwardSpeed += throttle * effectiveAccel * seaplaneBoost * exitBoost * dt;
      } else if (throttle < 0) {
        if (forwardSpeed > 10) {
          forwardSpeed += throttle * this.brake * dt;
        } else {
          forwardSpeed += throttle * (effectiveAccel * 0.55) * dt;
        }
      } else {
        // Natural rolling drag (very low drag when armed as a ghost Car-Bomb so it rockets forward)
        const baseDrag = this.isBailOutBomb
          ? 0.12
          : this.isSeaplane
            ? 0.65
            : surface === 'sand'
              ? 1.85
              : surface === 'dirt'
                ? 1.45
                : surface === 'grass'
                  ? 1.35
                  : 1.15;
        forwardSpeed *= Math.max(0, 1 - baseDrag * dt);
      }

      if (isHandbraking && forwardSpeed > 15) {
        forwardSpeed *= Math.exp(-1.15 * dt);
      }

      // Smoothly decay forwardSpeed toward effectiveMaxSpeed when off-road or tirePopped
      const maxSpd = this.isBailOutBomb
        ? Math.max(effectiveMaxSpeed, (this.maxSpeed || 280) * 1.25)
        : (this.isSeaplane && handbrake ? effectiveMaxSpeed * 1.2 : effectiveMaxSpeed);
      if (forwardSpeed > maxSpd) {
        if (!this.isSeaplane && (surface !== 'asphalt' || this.tirePopped)) {
          forwardSpeed = Math.max(maxSpd, forwardSpeed - (forwardSpeed - maxSpd) * Math.min(1, 5.5 * dt));
        } else {
          forwardSpeed = maxSpd;
        }
      } else if (forwardSpeed < -maxSpd * 0.42) {
        forwardSpeed = -maxSpd * 0.42;
      }

      // 4. Lateral grip damping scaled by surface traction & tire condition
      const baseGrip = !this.isSeaplane && handbrake ? this.driftGrip : this.grip;
      const tireGripMult = !this.isSeaplane && this.tirePopped ? 0.84 : 1.0;
      const exitGripMult = (!this.isSeaplane && !handbrake && this._driftExitBoostTimer > 0) ? 1.35 : 1.0;
      const activeGrip = baseGrip * effGripMult * tireGripMult * exitGripMult;
      lateralSpeed *= Math.exp(-activeGrip * dt);

      // Extra lateral slip stabilization during normal non-handbrake turns so asphalt never washes out
      const absFwd = Math.abs(forwardSpeed);
      if (!handbrake && !this.isSeaplane && Math.abs(this.angularVel) < 0.5 && Math.abs(lateralSpeed) > absFwd * 0.28) {
        lateralSpeed *= Math.exp(-7.5 * dt);
      }

      // 5. Drift counter-steer stabilization during handbrake slides > 80 u/s (holds clean 25°-35° powerslides)
      const slideSpd = Math.hypot(forwardSpeed, lateralSpeed);
      if (!this.isSeaplane && handbrake && forwardSpeed > 40 && slideSpd > 80) {
        const slipAngle = Math.atan2(lateralSpeed, Math.max(1, absFwd));
        const targetSlip = 0.52; // ~30 deg ideal powerslide angle
        const absSlip = Math.abs(slipAngle);
        if (absSlip > targetSlip) {
          const excessSlip = absSlip - targetSlip;
          const worldVx = fwdX * forwardSpeed + rightX * lateralSpeed;
          const worldVy = fwdY * forwardSpeed + rightY * lateralSpeed;
          this.angle += Math.sign(slipAngle) * excessSlip * 2.4 * dt;
          fwdX = Math.cos(this.angle);
          fwdY = Math.sin(this.angle);
          rightX = -fwdY;
          rightY = fwdX;
          forwardSpeed = worldVx * fwdX + worldVy * fwdY;
          lateralSpeed = worldVx * rightX + worldVy * rightY;
        }
      }

      // Blown-tire rim sparks (> 60 u/s)
      if (!this.isSeaplane && this.tirePopped && slideSpd > 60 && worldEffects && worldEffects.spawnParticles) {
        this._tireSparkTimer -= dt;
        if (this._tireSparkTimer <= 0) {
          this._tireSparkTimer = 0.14 + Math.random() * 0.14;
          const wheelX = this.x - fwdX * (this.length * 0.34) + rightX * (this.width * 0.42 * this._tirePullSign);
          const wheelY = this.y - fwdY * (this.length * 0.34) + rightY * (this.width * 0.42 * this._tirePullSign);
          spawnTaggedParticles(worldEffects, wheelX, wheelY, (this.z || 0) + 3, '#ffcf4d', 2, 75, 'glow');
        }
      }

      if (!this.isSeaplane && (Math.abs(lateralSpeed) > 48 || (handbrake && Math.abs(forwardSpeed) > 95))) {
        this.drifting = true;
        if (this.driver && (this.driver.isPlayer || this.driver.role === 'player') && (this._driftAudioCooldown || 0) <= 0 && Math.random() < 0.35) {
          this._driftAudioCooldown = 0.18;
          Audio.playDrift();
        }
        if (worldEffects && worldEffects.addSkid) {
          worldEffects.addSkid(this.x, this.y, this.angle);
        }
      }

      // Off-road surface kick-up particles (dirt dust, sand spray, grass turf specks) behind rear wheels
      if (!this.isSeaplane && surfProps.particleColor && slideSpd > 55 && worldEffects && worldEffects.spawnParticles) {
        this._surfaceFxTimer -= dt;
        if (this._surfaceFxTimer <= 0) {
          this._surfaceFxTimer = this.drifting ? 0.06 : 0.11;
          const rearBaseX = this.x - fwdX * (this.length * 0.42);
          const rearBaseY = this.y - fwdY * (this.length * 0.42);
          const wheelOff = this.width * 0.34;
          const pCount = this.drifting ? 2 : 1;
          const pSpeed = 28 + Math.min(45, slideSpd * 0.18);
          spawnTaggedParticles(worldEffects, rearBaseX + rightX * wheelOff, rearBaseY + rightY * wheelOff, 3, surfProps.particleColor, pCount, pSpeed, 'ground');
          spawnTaggedParticles(worldEffects, rearBaseX - rightX * wheelOff, rearBaseY - rightY * wheelOff, 3, surfProps.particleColor, pCount, pSpeed, 'ground');
        }
      }

      // Suspension pitch (squat on accel, nose-dive on braking), roll (lean on turns/drifts) & vertical heave
      const susp = this.suspensionSpec || (this.suspensionSpec = getSuspensionSpec(this.type));
      const longAccel = (forwardSpeed - this._prevForwardSpeed) / Math.max(dt, 0.008);
      this._prevForwardSpeed = forwardSpeed;

      let targetPitch;
      let targetRoll;
      let targetHeave = 0;
      const isWatercraftEarly = !!(this.isWatercraft || (liveSpecEarly && (liveSpecEarly.isWatercraft || (liveSpecEarly.allowWater && !liveSpecEarly.isSeaplane && !liveSpecEarly.isAircraft))));
      if (isWatercraftEarly && !this.isSeaplane) {
        this._waterBobTime = (this._waterBobTime || 0) + dt;
        this.waterBob = Math.sin(this._waterBobTime * 3.2 + this.x * 0.02) * 2.2;
        // Bow-lift proportional to forward speed & banking roll on turns
        targetPitch = clamp(forwardSpeed * 0.00055, -0.04, 0.14);
        targetRoll = clamp(-steer * clamp(forwardSpeed / 180, -1.1, 1.1) * 0.14, -0.16, 0.16);
        targetHeave = this.waterBob * 0.45;
      } else if (this.isSeaplane) {
        if ((this.z || 0) < 4) {
          this._waterBobTime = (this._waterBobTime || 0) + dt;
          this.waterBob = Math.sin(this._waterBobTime * 3.2 + this.x * 0.02) * 1.6;
        } else {
          this.waterBob = 0;
        }
        targetPitch = clamp(forwardSpeed * 0.0008, -0.2, 0.28);
        targetRoll = clamp(steer * speedFactor * 0.25, -0.35, 0.35);
        targetHeave = this.waterBob * 0.3;
      } else {
        this.waterBob = 0;
        // Longitudinal acceleration squat (+pitch) & braking/handbrake/reverse nose-dive (-pitch)
        let pitchInputBias = 0;
        if (this.braking) {
          pitchInputBias = -0.125;
        } else if (handbrake && forwardSpeed > 25) {
          pitchInputBias = -0.092;
        } else if (throttle < -0.1) {
          pitchInputBias = -0.08;
        } else if (throttle > 0.1) {
          pitchInputBias = 0.075 * clamp(throttle, 0, 1);
        }
        const rawPitch = (longAccel * 0.0009 + pitchInputBias) * susp.pitchGain;
        targetPitch = clamp(rawPitch, -susp.maxPitch, susp.maxPitch);

        // Lateral cornering & drift body roll (opposite steering turn proportional to lateral accel)
        const steerRoll = -steer * clamp(forwardSpeed / 150, -1.25, 1.25) * 0.155;
        const driftRoll = -lateralSpeed * 0.0020 * (handbrake || this.drifting ? 1.25 : 1.0);
        targetRoll = clamp((steerRoll + driftRoll) * susp.rollGain, -susp.maxRoll, susp.maxRoll);

        // Hard launch / hard brake / handbrake drift weight-shift heave impulses
        if (throttle > 0.5 && this.prevThrottle <= 0.15 && forwardSpeed < 80) {
          this.heaveVel += 3.6 * susp.bumpScale;
        } else if (this.braking && Math.abs(longAccel) > 100) {
          this.heaveVel -= clamp(Math.abs(longAccel) * 0.012, 0.8, 3.2) * susp.bumpScale * dt * 8;
        }
        if (handbrake && !this._prevHandbrake && slideSpd > 65) {
          this.heaveVel += 4.2 * susp.bumpScale;
        }

        // Curb-hop surface transition impulse (crisp vertical bounce)
        if (surface !== this._prevSurface && slideSpd > 10) {
          const isCurbHop = surface === 'asphalt' || this._prevSurface === 'asphalt';
          const hopMult = (isCurbHop ? 1.0 : 0.65) * clamp(susp.bumpScale, 0.6, 1.2);
          const heaveKick = clamp(8.0 + slideSpd * 0.025, 8.0, 13.0) * hopMult;
          const rollSign = Math.sin(this._bumpPhase + this.x * 0.13 + this.y * 0.07) >= 0 ? 1 : -1;
          this.heaveVel += heaveKick;
          this.pitchVel += clamp(0.24 + slideSpd * 0.0014, 0.24, 0.58) * hopMult;
          this.rollVel += rollSign * clamp(0.20 + slideSpd * 0.0012, 0.18, 0.48) * hopMult;
        }

        // Lively off-road terrain chatter while moving on dirt, sand, or grass
        if ((surface === 'dirt' || surface === 'sand' || surface === 'grass') && slideSpd > 25) {
          this._bumpPhase = (this._bumpPhase + dt * (5.2 + slideSpd * 0.07)) % (Math.PI * 200);
          const roughness = surface === 'dirt' ? 1.2 : surface === 'sand' ? 0.9 : 1.05;
          const offroadAmp = clamp((slideSpd - 25) / 140, 0.3, 1.45) * roughness * susp.bumpScale;
          const rippleHeave = Math.sin(this._bumpPhase * 1.3) * 0.65 + Math.cos(this._bumpPhase * 2.7 + 0.8) * 0.35;
          const ripplePitch = Math.sin(this._bumpPhase * 1.9 + 0.4) * 0.6 + Math.cos(this._bumpPhase * 3.1) * 0.4;
          const rippleRoll = Math.cos(this._bumpPhase * 1.5 + 1.2) * 0.65 + Math.sin(this._bumpPhase * 2.9) * 0.35;
          this.heaveVel += rippleHeave * 22 * offroadAmp * dt;
          this.pitchVel += ripplePitch * 1.1 * offroadAmp * dt;
          this.rollVel += rippleRoll * 1.3 * offroadAmp * dt;
        }
      }
      this._prevSurface = surface;
      this._updateSuspension(dt, targetPitch, targetRoll, targetHeave);

      // Reconstruct world velocity from the updated heading basis
      this.vx = fwdX * forwardSpeed + rightX * lateralSpeed;
      this.vy = fwdY * forwardSpeed + rightY * lateralSpeed;

      this.prevThrottle = throttle || 0;
      this._prevHandbrake = !!handbrake;

      // Helicopter & Fixed-Wing Aircraft / Seaplane altitude lift & descent
      const liveVehMap = (window.Leonida.Config && window.Leonida.Config.VEHICLES) || VEHICLES;
      const liveSpec = liveVehMap && liveVehMap[this.type];
      const isHeli = !!(this.isHeli || (liveSpec && liveSpec.isHeli));
      const isAircraft = !!(this.isAircraft || this.isSeaplane || isHeli || (liveSpec && (liveSpec.isAircraft || liveSpec.isSeaplane)));

      if (isHeli) {
        const absSpeed = Math.hypot(this.vx, this.vy);
        const groundZ = sampleElevation(this.x, this.y, this.z || 0);
        if (throttle > 0.1 || handbrake) {
          this.z += (48 - (this.z || 0)) * Math.min(1, 3 * dt);
        } else if (absSpeed < 18 && throttle < 0) {
          this.z = Math.max(groundZ, (this.z || 0) - 28 * dt);
        } else if (!this.driver && (this.z || 0) > groundZ) {
          this.z = Math.max(groundZ, (this.z || 0) - 20 * dt);
        }
        this.vz = 0;
        this.airborne = (this.z || 0) > 14;
        this.groundPitch = 0;
        this.groundRoll = 0;
      } else if (isAircraft) {
        const spd = Math.abs(forwardSpeed);
        const groundZ = this.isSeaplane ? 0 : sampleElevation(this.x, this.y, this.z || 0);
        if (spd > 190) {
          this.z += (54 - (this.z || 0)) * Math.min(1, 2.6 * dt);
        } else if (this.isSeaplane && spd > 130) {
          const targetZ = Math.min(48, (spd - 130) * 0.45);
          this.z += (targetZ - (this.z || 0)) * Math.min(1, 3 * dt);
        } else if (spd < 150) {
          this.z = Math.max(groundZ, (this.z || 0) - 26 * dt);
        }
        this.vz = 0;
        this.airborne = (this.z || 0) > 16;
        this.groundPitch = 0;
        this.groundRoll = 0;
      }

      // Move & resolve world collision (aircraft bypass ground/water collisions while airborne)
      const isWatercraft = !!(this.isWatercraft || (liveSpec && (liveSpec.isWatercraft || (liveSpec.allowWater && !liveSpec.isSeaplane && !liveSpec.isAircraft))));
      const allowWater = !!(this.isSeaplane || isWatercraft || (liveSpec && (liveSpec.isWatercraft || liveSpec.allowWater)));
      const moveSpeed = Math.hypot(this.vx, this.vy);
      const vehMass = (typeof this.mass === 'number' && this.mass > 0)
        ? this.mass
        : (VEHICLE_MASS[this.type] || 1.0);
      const isAirborne = (isHeli && (this.z || 0) > 14) || (isAircraft && !isHeli && (this.z || 0) > 16);
      const prevX = this.x;
      const prevY = this.y;
      const curZ = Number.isFinite(this.z) ? this.z : 0;

      let res;
      if (isAirborne) {
        const maxW = (World && (World.WIDTH || World.SIZE)) || 6400;
        const maxH = (World && (World.HEIGHT || World.SIZE)) || 8000;
        const nx = clamp(this.x + this.vx * dt, 32, maxW - 32);
        const ny = clamp(this.y + this.vy * dt, 32, maxH - 32);
        res = { x: nx, y: ny, hit: false, hitSolid: false, hitBuilding: false, hitObject: false, hitNormalX: 0, hitNormalY: 0 };
      } else {
        // Resolve X and Y axes independently so vehicles glide cleanly along walls instead of halting both axes
        const stepDx = this.vx * dt;
        const stepDy = this.vy * dt;
        const resX = World.resolveMovement(
          prevX + stepDx,
          prevY,
          this.radius,
          allowWater,
          {
            prevX,
            prevY,
            currentZ: curZ,
            isVehicle: true,
            speed: moveSpeed,
            mass: vehMass,
            airborne: isAirborne,
            vx: this.vx,
            vy: this.vy
          }
        );
        const resY = World.resolveMovement(
          resX.x,
          resX.y + stepDy,
          this.radius,
          allowWater,
          {
            prevX: resX.x,
            prevY: resX.y,
            currentZ: curZ,
            isVehicle: true,
            speed: moveSpeed,
            mass: vehMass,
            airborne: isAirborne,
            vx: this.vx,
            vy: this.vy
          }
        );

        let mergedBroken = null;
        if (Array.isArray(resX.brokenProps) && resX.brokenProps.length > 0) {
          mergedBroken = resX.brokenProps.slice();
        } else if (resX.brokenProp) {
          mergedBroken = [resX.brokenProp];
        }
        if (Array.isArray(resY.brokenProps) && resY.brokenProps.length > 0) {
          mergedBroken = mergedBroken ? mergedBroken.concat(resY.brokenProps) : resY.brokenProps.slice();
        } else if (resY.brokenProp) {
          if (mergedBroken) mergedBroken.push(resY.brokenProp);
          else mergedBroken = [resY.brokenProp];
        }

        let combNx = (resX.hitNormalX || 0) + (resY.hitNormalX || 0);
        let combNy = (resX.hitNormalY || 0) + (resY.hitNormalY || 0);
        if (combNx === 0 && combNy === 0) {
          if (resX.hitSolid && !resY.hitSolid && Math.abs(stepDx) > 0.0001) {
            combNx = stepDx > 0 ? -1 : 1;
          } else if (resY.hitSolid && !resX.hitSolid && Math.abs(stepDy) > 0.0001) {
            combNy = stepDy > 0 ? -1 : 1;
          }
        }
        const combLen = Math.hypot(combNx, combNy);
        res = {
          x: resY.x,
          y: resY.y,
          hit: !!(resX.hit || resY.hit),
          hitBuilding: !!(resX.hitBuilding || resY.hitBuilding),
          hitLowWall: !!(resX.hitLowWall || resY.hitLowWall),
          hitSolid: !!(resX.hitSolid || resY.hitSolid),
          hitObject: resX.hitObject || resY.hitObject || null,
          hitNormalX: combLen > 0.0001 ? combNx / combLen : 0,
          hitNormalY: combLen > 0.0001 ? combNy / combLen : 0,
          brokenProp: (mergedBroken && mergedBroken[0]) || null,
          brokenProps: mergedBroken
        };

        // Escape depenetration (up to 4 iterations) if somehow overlapping a building/corner
        if (!isWatercraft && World && typeof World.collidesBuilding === 'function') {
          for (let escIter = 0; escIter < 4; escIter++) {
            if (!World.collidesBuilding(res.x, res.y, Math.max(4, this.radius - 0.5))) break;
            const esc = World.resolveMovement(res.x, res.y, this.radius + 1.5, allowWater, {
              prevX: res.x,
              prevY: res.y,
              currentZ: curZ,
              isVehicle: true,
              speed: 0,
              mass: vehMass,
              airborne: false
            });
            res.x = esc.x;
            res.y = esc.y;
            if (esc.hitNormalX || esc.hitNormalY) {
              res.hitNormalX = esc.hitNormalX;
              res.hitNormalY = esc.hitNormalY;
            }
            res.hit = true;
            res.hitBuilding = true;
            res.hitSolid = true;
          }
        }
      }

      // Strict vertical terrace retaining wall guard (|targetZ - curZ| > 6.5):
      // Cars cannot climb vertical elevation walls and must use ramps.
      let hitElevationWall = Boolean(res.hitSolid && !res.hitBuilding && !res.hitObject && !this.isSeaplane && !isWatercraft);
      if (!this.isSeaplane && !isAircraft && !isHeli && !isWatercraft && !this.airborne && World && typeof World.getElevation === 'function') {
        const targetZ = sampleElevation(res.x, res.y, curZ);
        if (Math.abs(targetZ - curZ) > 6.5) {
          // Try single-axis slide along the retaining wall so cars glide cleanly instead of sticking
          const zSlideX = sampleElevation(res.x, prevY, curZ);
          const zSlideY = sampleElevation(prevX, res.y, curZ);
          if (Math.abs(zSlideX - curZ) <= 6.5) {
            res.y = prevY;
            if (!res.hitNormalX && !res.hitNormalY) {
              res.hitNormalX = 0;
              res.hitNormalY = this.vy >= 0 ? -1 : 1;
            }
          } else if (Math.abs(zSlideY - curZ) <= 6.5) {
            res.x = prevX;
            if (!res.hitNormalX && !res.hitNormalY) {
              res.hitNormalX = this.vx >= 0 ? -1 : 1;
              res.hitNormalY = 0;
            }
          } else {
            res.x = prevX;
            res.y = prevY;
          }
          res.hit = true;
          res.hitSolid = true;
          hitElevationWall = true;
        }
      }

      // Keep seaplane over water (Vice Bay, Lake Leonida, ocean) unless airborne
      if (this.isSeaplane && this.z < 18 && World && typeof World.isWater === 'function' && !World.isWater(res.x, res.y)) {
        res.x = this.x;
        res.y = this.y;
        res.hit = true;
        this.vx *= 0.35;
        this.vy *= 0.35;
      }

      // Watercraft shoreline damping & bounce so boats/airboats stay in water & near docks
      if (isWatercraft && !this.isSeaplane && World && typeof World.isWater === 'function' && !World.isWater(res.x, res.y)) {
        const slideXWater = World.isWater(res.x, prevY);
        const slideYWater = World.isWater(prevX, res.y);
        if (slideXWater) {
          res.y = prevY;
          this.vy *= -0.25;
          this.vx *= 0.80;
        } else if (slideYWater) {
          res.x = prevX;
          this.vx *= -0.25;
          this.vy *= 0.80;
        } else {
          res.x = prevX;
          res.y = prevY;
          this.vx *= -0.30;
          this.vy *= -0.30;
        }
        res.hit = true;
      }

      this.x = res.x;
      this.y = res.y;

      // Emit subtle white/cyan water spray wake particles when moving on water
      if ((isWatercraft || (this.isSeaplane && (this.z || 0) < 6)) && moveSpeed > 36 && World && typeof World.isWater === 'function' && World.isWater(this.x, this.y)) {
        this._waterSprayTimer = (this._waterSprayTimer || 0) - dt;
        if (this._waterSprayTimer <= 0) {
          this._waterSprayTimer = moveSpeed > 150 ? 0.045 : 0.085;
          const combatSys = window.Leonida && window.Leonida.Combat;
          if (combatSys && typeof combatSys.spawnParticles === 'function') {
            const sternX = this.x - Math.cos(this.angle) * (this.length * 0.44);
            const sternY = this.y - Math.sin(this.angle) * (this.length * 0.44);
            const sprayColor = Math.random() < 0.55 ? '#e0f2fe' : '#2ee6d6';
            combatSys.spawnParticles(sternX, sternY, 2, sprayColor, moveSpeed > 140 ? 2 : 1, Math.min(95, moveSpeed * 0.38));
          }
        }
      }

      // Ground vehicle elevation tracking, brief ramp-crest airtime & terrain slope
      if (isWatercraft) {
        this.z = 0;
        this.vz = 0;
        this.airborne = false;
        this.groundPitch = 0;
        this.groundRoll = 0;
      } else if (!this.isSeaplane && !isAircraft && !isHeli) {
        const prevZ = Number.isFinite(this.z) ? this.z : 0;
        const groundZ = sampleElevation(this.x, this.y, prevZ);
        const slope = sampleSlope(this.x, this.y, this.angle, groundZ);
        const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
        const GRAVITY = 280;
        const curSpd = Math.hypot(this.vx, this.vy);

        if (this.airborne) {
          this.vz -= GRAVITY * safeDt;
          const nextZ = prevZ + this.vz * safeDt;
          if (nextZ <= groundZ) {
            const impactVz = Math.max(0, -this.vz);
            this.z = groundZ;
            this.vz = 0;
            this.airborne = false;
            if (impactVz > 18) {
              const comp = clamp((impactVz - 18) * 0.065, 1.5, 9.0) * clamp(susp.bumpScale, 0.6, 1.15);
              this.heaveVel -= comp;
              this.pitchVel -= clamp(impactVz * 0.0025, 0.05, 0.35);
            }
          } else {
            this.z = nextZ;
          }
        } else {
          const zDrop = prevZ - groundZ;
          if (zDrop > 2.2 && curSpd > 115 && (this._prevGroundSlope || 0) > 0.04) {
            this.airborne = true;
            this.vz = clamp(curSpd * (this._prevGroundSlope || 0) * 0.65, 28, 125);
            this.z = prevZ + this.vz * safeDt;
          } else if (zDrop > 4.5 && curSpd > 95) {
            this.airborne = true;
            this.vz = Math.min(0, (groundZ - prevZ) * 2.5);
            this.z = prevZ + this.vz * safeDt;
          } else {
            const followRate = Math.abs(groundZ - prevZ) > 6 ? 18 : 22;
            const zAlpha = expSmooth(followRate, safeDt);
            this.z = prevZ + (groundZ - prevZ) * zAlpha;
            if (groundZ > prevZ) this.z = Math.max(this.z, groundZ);
            if (Math.abs(groundZ - this.z) < 0.05) this.z = groundZ;
            this.vz = (this.z - prevZ) / safeDt;
          }
        }

        const targetGroundPitch = this.airborne
          ? clamp(this.vz * 0.0014, -0.18, 0.18)
          : clamp(slope.pitch, -0.28, 0.28);
        const targetGroundRoll = this.airborne
          ? 0
          : clamp(slope.roll, -0.24, 0.24);
        const slopeAlpha = expSmooth(12, safeDt);
        this.groundPitch += (targetGroundPitch - this.groundPitch) * slopeAlpha;
        this.groundRoll += (targetGroundRoll - this.groundRoll) * slopeAlpha;
        this._prevGroundSlope = slope.pitch;
      }

      // High-Speed Car-Bomb Bail-Out: detonate immediately on any solid building, prop, or tree impact
      if (this.isBailOutBomb && (res.hitBuilding || res.hitSolid || res.hitObject)) {
        this._detonateBailOutBomb(worldEffects);
        return;
      }

      const isPlayerDriven = !!(this.driver && (this.driver.isPlayer || this.driver.role === 'player'));
      const combatRef = worldEffects && worldEffects.spawnExplosion ? worldEffects : null;

      // Momentum-driven launchable street props (trees stay rooted and never break)
      const smashedList = Array.isArray(res.brokenProps) && res.brokenProps.length > 0
        ? res.brokenProps
        : (res.brokenProp ? [res.brokenProp] : null);
      if (smashedList && smashedList.length > 0) {
        const impactVx = this.vx;
        const impactVy = this.vy;
        let heavyRam = false;

        for (let i = 0; i < smashedList.length; i++) {
          const bp = smashedList[i];
          const isHeavyPole = bp.kind === 'lamp' || bp.kind === 'pole' || bp.kind === 'traffic_light';
          const isPoleProp = isHeavyPole || bp.kind === 'stopsign';
          const isBenchProp = bp.kind === 'bench' || bp.kind === 'picnic';
          const isMediumProp = bp.kind === 'stopsign' || isBenchProp;

          // Launch the exact prop proportionally to momentum (mass * speed) & prop weight
          if (World && typeof World.launchFlyingProp === 'function') {
            World.launchFlyingProp(bp, impactVx, impactVy, moveSpeed, vehMass);
          }

          // Momentum-conserving drag inversely proportional to vehicle mass:
          // v_after = v_before * (M / (M + m_prop))
          const propDragMass = isHeavyPole ? 0.36 : (isMediumProp ? 0.24 : 0.06);
          const keepFrac = vehMass / (vehMass + propDragMass);
          const joltScale = 1.0 / vehMass;

          this.vx *= keepFrac;
          this.vy *= keepFrac;

          if (isHeavyPole) {
            heavyRam = true;
            this.pitchVel -= clamp(0.45 * joltScale, 0.15, 0.68);
            this.rollVel += (Math.random() - 0.5) * clamp(0.40 * joltScale, 0.12, 0.58);
            this.heaveVel += clamp(6.0 * joltScale * susp.bumpScale, 2.0, 9.2);
            this.damage(clamp((moveSpeed * 0.028) * joltScale, 2.5, 11), combatRef);
          } else if (isMediumProp) {
            heavyRam = true;
            this.pitchVel -= clamp(0.32 * joltScale, 0.10, 0.50);
            this.rollVel += (Math.random() - 0.5) * clamp(0.30 * joltScale, 0.08, 0.42);
            this.heaveVel += clamp(4.0 * joltScale * susp.bumpScale, 1.5, 6.8);
            this.damage(clamp((moveSpeed * 0.02) * joltScale, 1.5, 8), combatRef);
          } else {
            this.pitchVel -= clamp(0.12 * joltScale, 0.04, 0.22);
            this.heaveVel += clamp(1.9 * joltScale * susp.bumpScale, 0.6, 3.4);
          }

          if (worldEffects && worldEffects.spawnParticles) {
            if (isPoleProp) {
              // Metallic sparks shower for lamps, poles, stop signs & traffic lights
              worldEffects.spawnParticles(bp.x, bp.y, 16, '#ffcf4d', 9, 130);
              worldEffects.spawnParticles(bp.x, bp.y, 12, '#fef08a', 6, 115);
              worldEffects.spawnParticles(bp.x, bp.y, 10, '#cbd5e1', 4, 95);
            } else if (isBenchProp) {
              // Wood splinters for benches & picnic tables
              worldEffects.spawnParticles(bp.x, bp.y, 10, '#92400e', 8, 110);
              worldEffects.spawnParticles(bp.x, bp.y, 12, '#d97706', 6, 100);
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#78350f', 4, 85);
            } else if (bp.kind === 'hydrant') {
              // Geyser of blue water spray + bright hydrant sparks
              worldEffects.spawnParticles(bp.x, bp.y, 10, '#38bdf8', 10, 125);
              worldEffects.spawnParticles(bp.x, bp.y, 14, '#bae6fd', 7, 145);
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#ffcf4d', 3, 85);
            } else if (bp.kind === 'umbrella') {
              const uCol = (bp.prop && bp.prop.color) || '#ff4fa3';
              worldEffects.spawnParticles(bp.x, bp.y, 12, uCol, 7, 105);
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#e2e8f0', 4, 90);
            } else if (bp.kind === 'trashcan') {
              worldEffects.spawnParticles(bp.x, bp.y, 9, '#64748b', 6, 105);
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#cbd5e1', 5, 95);
              worldEffects.spawnParticles(bp.x, bp.y, 7, '#d97706', 3, 80);
            } else {
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#fb923c', 6, 100);
              worldEffects.spawnParticles(bp.x, bp.y, 8, '#ffcf4d', 3, 85);
            }
          }

          if (combatRef && combatRef.state) {
            if (!Array.isArray(combatRef.state.debris)) combatRef.state.debris = [];
            const dColor = isPoleProp
              ? '#94a3b8'
              : isBenchProp
                ? '#92400e'
                : bp.kind === 'hydrant'
                  ? '#ef4444'
                  : bp.kind === 'umbrella'
                    ? ((bp.prop && bp.prop.color) || '#ff4fa3')
                    : bp.kind === 'trashcan'
                      ? '#475569'
                      : '#fb923c';
            const debrisCount = (isHeavyPole || isMediumProp) ? 3 : 2;
            const debrisScale = clamp((moveSpeed * vehMass) / 140, 0.45, 1.65);
            for (let dIdx = 0; dIdx < debrisCount; dIdx++) {
              const spread = (Math.random() - 0.5) * 0.9;
              const baseAng = Math.atan2(impactVy, impactVx) + spread;
              const launchSpd = Math.max(45, moveSpeed * debrisScale * (0.6 + Math.random() * 0.35));
              combatRef.state.debris.push({
                x: bp.x,
                y: bp.y,
                z: 8 + Math.random() * 6,
                vx: Math.cos(baseAng) * launchSpd,
                vy: Math.sin(baseAng) * launchSpd,
                vz: (40 + Math.random() * 65) * clamp(debrisScale, 0.55, 1.5),
                color: dColor,
                size: 3.5 + Math.random() * 3.5,
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 16,
                life: 1.4 + Math.random() * 1.0
              });
            }
            if (combatRef.state.debris.length > 90) {
              combatRef.state.debris.splice(0, combatRef.state.debris.length - 90);
            }
          }
        }
        if (isPlayerDriven && this.collisionCooldown <= 0 && Audio) {
          if (typeof Audio.playCrash === 'function') {
            Audio.playCrash(moveSpeed * (heavyRam ? 0.85 : 0.55));
          } else if (typeof Audio.playCollision === 'function') {
            Audio.playCollision(clamp(moveSpeed / (heavyRam ? 220 : 320), 0.25, 0.95));
          }
          this.collisionCooldown = 0.14;
        }
      }

      // Solid tree trunk, pole, dumpster, bench, elevation retaining wall, or building/water impact
      if (res.hit || res.hitSolid) {
        const impact = Math.hypot(this.vx, this.vy);
        const impactMomentum = impact * vehMass;
        const hitObj = res.hitObject || null;

        if (hitElevationWall && !hitObj && !res.hitBuilding) {
          // Cleanly damp impact against vertical terrace retaining walls with subtle suspension bump
          const nx = res.hitNormalX || 0;
          const ny = res.hitNormalY || 0;
          if (nx !== 0 || ny !== 0) {
            const vn = this.vx * nx + this.vy * ny;
            if (vn < 0) {
              const tx = -ny;
              const ty = nx;
              const vt = this.vx * tx + this.vy * ty;
              const bounceVn = -vn * 0.22;
              const dampedVt = vt * 0.72;
              this.vx = nx * bounceVn + tx * dampedVt;
              this.vy = ny * bounceVn + ty * dampedVt;
            } else {
              this.vx *= 0.35;
              this.vy *= 0.35;
            }
          } else {
            this.vx *= -0.18;
            this.vy *= -0.18;
          }
          if (impact > 24) {
            this.pitchVel -= clamp(impact * 0.0038, 0.10, 0.52);
            this.heaveVel += clamp(impact * 0.032 * susp.bumpScale, 1.3, 5.2);
            this.rollVel += (Math.random() - 0.5) * clamp(impact * 0.003, 0.06, 0.32);
          }
          if (impact > 110 && this.collisionCooldown <= 0) {
            this.damage((impact - 100) * 0.035, combatRef);
            if (worldEffects && worldEffects.spawnParticles) {
              worldEffects.spawnParticles(this.x, this.y, (this.z || 0) + 8, '#cbd5e1', 3, 65);
            }
            if (isPlayerDriven && Audio) {
              if (typeof Audio.playCrash === 'function') {
                Audio.playCrash(impact * 0.75);
              } else if (typeof Audio.playCollision === 'function') {
                Audio.playCollision(clamp(impact / 240, 0.22, 0.85));
              }
            }
            this.collisionCooldown = 0.20;
          }
        } else if (hitObj) {
          let nx = res.hitNormalX || 0;
          let ny = res.hitNormalY || 0;
          if (nx === 0 && ny === 0) {
            const ddx = this.x - hitObj.x;
            const ddy = this.y - hitObj.y;
            const dLen = Math.hypot(ddx, ddy) || 1;
            nx = ddx / dLen;
            ny = ddy / dLen;
          }
          const vn = this.vx * nx + this.vy * ny;
          const isTreeHit = hitObj.category === 'tree' ||
            hitObj.kind === 'palm' || hitObj.kind === 'tree' || hitObj.kind === 'poinciana';
          const impactThreshold = isTreeHit ? 50 : 55;

          if (impact > impactThreshold) {
            // Shudder rooted tree along the impact vector
            if (isTreeHit && hitObj.prop) {
              if (World && typeof World.triggerPropShake === 'function') {
                World.triggerPropShake(hitObj, impactMomentum, -nx, -ny);
              } else {
                hitObj.prop._shake = Math.min(1, impactMomentum / 220);
                hitObj.prop._shakePhase = 0;
                hitObj.prop._shakeDirX = -nx;
                hitObj.prop._shakeDirY = -ny;
              }
            }

            // Crisp normal bounce with tangential slide damping
            if (vn < 0) {
              const tx = -ny;
              const ty = nx;
              const vt = this.vx * tx + this.vy * ty;
              const bounceVn = -vn * (isTreeHit ? 0.34 : 0.32);
              const dampedVt = vt * 0.65;
              this.vx = nx * bounceVn + tx * dampedVt;
              this.vy = ny * bounceVn + ty * dampedVt;
            } else {
              this.vx *= -0.25;
              this.vy *= -0.25;
            }

            // Chassis pitch, roll & vertical heave jolt (tight, grounded)
            const cross = Math.cos(this.angle) * (-ny) - Math.sin(this.angle) * (-nx);
            this.pitchVel -= clamp(impact * 0.0058, 0.22, 1.15);
            this.rollVel += clamp(cross * impact * 0.0068, -1.0, 1.0);
            this.heaveVel += clamp(impact * 0.046 * susp.bumpScale, 2.5, 11.5);

            // Proportional bumper damage & impact VFX/SFX
            if (this.collisionCooldown <= 0) {
              const crunchDmg = isTreeHit ? (impactMomentum * 0.09) : (impact * 0.08);
              this.damage(crunchDmg, combatRef);
              if (impact > 150) {
                this.spawnDebris(combatRef, impact > 220 ? 2 : 1, Math.min(170, impact * 0.68));
              }
              if (worldEffects && worldEffects.spawnParticles) {
                const hitX = this.x - nx * this.radius;
                const hitY = this.y - ny * this.radius;
                worldEffects.spawnParticles(hitX, hitY, 10, '#ffcf4d', Math.min(7, Math.max(3, Math.floor(impact / 35))), 90);
                if (isTreeHit) {
                  // Shower falling leaves, palm fronds, or red poinciana blossoms from canopy
                  const leafCount = clamp(Math.floor(7 + impactMomentum / 28), 7, 18);
                  const leafCol = hitObj.kind === 'poinciana'
                    ? '#ef4444'
                    : (hitObj.kind === 'palm' ? '#4ade80' : '#22c55e');
                  const accentCol = hitObj.kind === 'poinciana'
                    ? '#f97316'
                    : (hitObj.kind === 'palm' ? '#16a34a' : '#4ade80');
                  worldEffects.spawnParticles(hitObj.x, hitObj.y, 30, leafCol, leafCount, 85);
                  worldEffects.spawnParticles(hitObj.x, hitObj.y, 26, accentCol, Math.max(4, Math.floor(leafCount * 0.6)), 75);
                  worldEffects.spawnParticles(hitObj.x, hitObj.y, 14, '#854d0e', 4, 65);
                }
              }
              if (isTreeHit && combatRef && combatRef.state) {
                if (!Array.isArray(combatRef.state.debris)) combatRef.state.debris = [];
                const canopyCol = hitObj.kind === 'poinciana' ? '#ef4444' : '#4ade80';
                const blossomCount = clamp(Math.floor(3 + impactMomentum / 75), 3, 7);
                for (let bIdx = 0; bIdx < blossomCount; bIdx++) {
                  const ang = Math.random() * Math.PI * 2;
                  const drift = 24 + Math.random() * 55;
                  combatRef.state.debris.push({
                    x: hitObj.x + (Math.random() - 0.5) * 18,
                    y: hitObj.y + (Math.random() - 0.5) * 18,
                    z: 24 + Math.random() * 14,
                    vx: Math.cos(ang) * drift,
                    vy: Math.sin(ang) * drift,
                    vz: 20 + Math.random() * 35,
                    color: canopyCol,
                    size: 2.8 + Math.random() * 2.4,
                    rot: Math.random() * Math.PI * 2,
                    vrot: (Math.random() - 0.5) * 12,
                    life: 1.5 + Math.random() * 1.1
                  });
                }
                if (combatRef.state.debris.length > 90) {
                  combatRef.state.debris.splice(0, combatRef.state.debris.length - 90);
                }
              }
              if (isPlayerDriven && Audio) {
                if (typeof Audio.playCrash === 'function') {
                  Audio.playCrash(impact);
                } else if (typeof Audio.playCollision === 'function') {
                  Audio.playCollision(clamp(impact / 210, 0.28, 1.0));
                }
              }
              this.collisionCooldown = 0.22;
            }
          } else {
            // Low-speed nudge: remove inward normal component cleanly without violent bounce
            if (vn < 0) {
              this.vx -= nx * vn * 1.15;
              this.vy -= ny * vn * 1.15;
            }
          }
        } else {
          this._wallContactTimer = 0.28;
          let nx = res.hitNormalX || 0;
          let ny = res.hitNormalY || 0;
          if (nx === 0 && ny === 0) {
            const pvx = this.x - (prevX + this.vx * dt);
            const pvy = this.y - (prevY + this.vy * dt);
            const pLen = Math.hypot(pvx, pvy);
            if (pLen > 0.001) {
              nx = pvx / pLen;
              ny = pvy / pLen;
            } else if (impact > 0.01) {
              nx = -this.vx / impact;
              ny = -this.vy / impact;
            }
          }

          // Project velocity onto wall tangent (preserve ~72% tangential speed for smooth glancing slide)
          const vn = this.vx * nx + this.vy * ny;
          const normalImpact = Math.max(0, -vn);
          const tx = -ny;
          const ty = nx;
          const vt = this.vx * tx + this.vy * ty;
          if (nx !== 0 || ny !== 0) {
            const slideVt = vt * 0.72;
            const bounceVn = vn < 0 ? Math.min(44, -vn * 0.16) : vn;
            this.vx = tx * slideVt + nx * bounceVn;
            this.vy = ty * slideVt + ny * bounceVn;

            // Clean normal push-out (+2.5u) away from wall so the car never stays embedded or wedged
            const pushX = this.x + nx * 2.5;
            const pushY = this.y + ny * 2.5;
            const blockedPush = World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(pushX, pushY, this.radius);
            const waterPush = !allowWater && World && typeof World.isWater === 'function' && World.isWater(pushX, pushY);
            if (!blockedPush && !waterPush) {
              this.x = pushX;
              this.y = pushY;
            } else {
              const halfX = this.x + nx * 1.2;
              const halfY = this.y + ny * 1.2;
              const blockedHalf = World && typeof World.collidesBuilding === 'function' && World.collidesBuilding(halfX, halfY, this.radius);
              const waterHalf = !allowWater && World && typeof World.isWater === 'function' && World.isWater(halfX, halfY);
              if (!blockedHalf && !waterHalf) {
                this.x = halfX;
                this.y = halfY;
              }
            }
          } else {
            this.vx *= -0.20;
            this.vy *= -0.20;
          }

          // Wall-impact & glancing scrape suspension jolt + sparks without trapping the car
          const joltEnergy = Math.max(normalImpact, impact * 0.55);
          if (normalImpact > 125) {
            this.pitchVel -= clamp(normalImpact * 0.0062, 0.34, 1.32);
            this.rollVel += (Math.random() - 0.5) * clamp(normalImpact * 0.005, 0.16, 0.75);
            this.heaveVel += clamp(normalImpact * 0.05 * susp.bumpScale, 3.2, 13.0);
            this.damage((normalImpact - 110) * 0.052, combatRef);
            if (normalImpact > 155) {
              this.spawnDebris(combatRef, normalImpact > 220 ? 3 : 1, Math.min(180, normalImpact * 0.7));
            }
            if (worldEffects && worldEffects.spawnParticles) {
              const hitX = this.x - nx * this.radius;
              const hitY = this.y - ny * this.radius;
              worldEffects.spawnParticles(hitX, hitY, (this.z || 0) + 10, '#ffcf4d', 5, 90);
            }
            if (isPlayerDriven && this.collisionCooldown <= 0 && Audio) {
              if (typeof Audio.playCrash === 'function') {
                Audio.playCrash(normalImpact);
              } else if (typeof Audio.playCollision === 'function') {
                Audio.playCollision(clamp(normalImpact / 210, 0.35, 1.0));
              }
              this.collisionCooldown = 0.22;
            }
          } else if (joltEnergy > 24) {
            const cross = Math.cos(this.angle) * (-ny) - Math.sin(this.angle) * (-nx);
            this.pitchVel -= clamp(joltEnergy * 0.0032, 0.08, 0.45);
            this.rollVel += clamp(cross * joltEnergy * 0.0045, -0.55, 0.55);
            this.heaveVel += clamp(joltEnergy * 0.034 * susp.bumpScale, 1.2, 5.2);
            if (worldEffects && worldEffects.spawnParticles && impact > 45 && this.collisionCooldown <= 0) {
              const scrapeX = this.x - nx * this.radius;
              const scrapeY = this.y - ny * this.radius;
              worldEffects.spawnParticles(scrapeX, scrapeY, (this.z || 0) + 8, '#ffcf4d', 2, 70);
              this.collisionCooldown = 0.12;
            }
          }
        }
      }

      // Keep exported normalized suspension fields in sync with post-landing/collision impulses
      this.suspPitch = this.pitch;
      this.suspRoll = this.roll;
      this.suspHeave = this.heave;
      this.suspHeaveVel = this.heaveVel;
      this._lastSyncedHeaveVel = this.heaveVel;

      // Sync driver position
      if (this.driver) {
        this.driver.x = this.x;
        this.driver.y = this.y;
        this.driver.z = this.z;
        this.driver.angle = this.angle;
      }
    }

    damage(amount, combatSystem) {
      if (
        this.damageState === VEHICLE_STATES.WRECKED ||
        this.damageState === VEHICLE_STATES.EXPLODING ||
        this.destroyed ||
        amount <= 0
      ) {
        return;
      }

      if (this.damageState === VEHICLE_STATES.ON_FIRE) {
        // Additional hits while on fire shorten the cook-off fuse
        this.hp = Math.max(0, this.hp - amount);
        this.fireTimer = Math.max(0.25, this.fireTimer - amount * 0.008);
        this.burnTimer = this.fireTimer;
        if (amount >= 20) {
          this.spawnDebris(combatSystem, 1, 110);
        }
        return;
      }

      this.hp = Math.max(0, this.hp - amount);

      if (amount >= 24) {
        this.spawnDebris(combatSystem, amount >= 45 ? 2 : 1, 115);
      }
      if (amount >= 35 && this.detachedParts) {
        if (!this.detachedParts.frontBumper) {
          this._detachPart('frontBumper', 'car_bumper', 105, 120);
        } else if (!this.detachedParts.leftDoor && this.hp <= this.maxHp * 0.55) {
          this._detachPart('leftDoor', 'car_door', 110, 130);
        }
      }

      const nextState = this.evaluateDamageState();
      if (nextState !== this.damageState) {
        this.transitionDamageState(nextState, combatSystem);
      }
    }

    static resolveCollision(a, b, combatSystem) {
      if (!a || !b || a === b) return false;
      // Airborne seaplane flies cleanly over ground vehicles
      if (Math.abs((a.z || 0) - (b.z || 0)) > 16) return false;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) return false;

      const dist = Math.sqrt(distSq);
      let nx, ny;
      if (dist > 0.001) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        nx = Math.cos(a.angle || 0);
        ny = Math.sin(a.angle || 0);
      }

      const massA = a.mass || 1.3;
      const massB = b.mass || 1.3;
      const invMassA = a.destroyed ? 0.12 / massA : 1 / massA;
      const invMassB = b.destroyed ? 0.12 / massB : 1 / massB;
      const invMassSum = invMassA + invMassB;
      if (invMassSum <= 0) return false;

      // 1. Positional separation weighted by inverse mass
      const overlap = minDist - dist;
      const sep = overlap + 0.4;
      const ax = a.x - nx * sep * (invMassA / invMassSum);
      const ay = a.y - ny * sep * (invMassA / invMassSum);
      const bx = b.x + nx * sep * (invMassB / invMassSum);
      const by = b.y + ny * sep * (invMassB / invMassSum);

      const resA = World.resolveMovement(ax, ay, a.radius, a.isSeaplane, { prevX: a.x, prevY: a.y, currentZ: a.z || 0, isVehicle: true, speed: 0, airborne: a.isSeaplane && (a.z || 0) > 16 });
      const resB = World.resolveMovement(bx, by, b.radius, b.isSeaplane, { prevX: b.x, prevY: b.y, currentZ: b.z || 0, isVehicle: true, speed: 0, airborne: b.isSeaplane && (b.z || 0) > 16 });
      a.x = resA.x;
      a.y = resA.y;
      b.x = resB.x;
      b.y = resB.y;

      // High-Speed Car-Bomb Bail-Out: detonate immediately on any vehicle-to-vehicle collision
      if (a.isBailOutBomb) {
        a._detonateBailOutBomb(combatSystem);
      }
      if (b.isBailOutBomb) {
        b._detonateBailOutBomb(combatSystem);
      }

      // 2. Elastic impulse along collision normal
      const preSpdA = Math.hypot(a.vx, a.vy);
      const preSpdB = Math.hypot(b.vx, b.vy);
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;

      if (velAlongNormal < 0) {
        const restitution = 0.42;
        const j = -(1 + restitution) * velAlongNormal / invMassSum;
        const impX = j * nx;
        const impY = j * ny;

        a.vx -= impX * invMassA;
        a.vy -= impY * invMassA;
        b.vx += impX * invMassB;
        b.vy += impY * invMassB;

        // Subtle yaw deflection & suspension jolt on glancing hits
        const impact = -velAlongNormal;
        const crossA = Math.cos(a.angle) * ny - Math.sin(a.angle) * nx;
        const crossB = Math.cos(b.angle) * (-ny) - Math.sin(b.angle) * (-nx);
        const spinScale = Math.min(0.28, impact * 0.0014);
        if (!a.destroyed) {
          const bumpA = (a.suspensionSpec && a.suspensionSpec.bumpScale) || 1.0;
          a.angle -= crossA * spinScale * (invMassA / invMassSum);
          a.rollVel += clamp(crossA * impact * 0.0075, -1.15, 1.15);
          a.pitchVel -= clamp(impact * 0.0042, 0, 1.0);
          a.heaveVel = (a.heaveVel || 0) + clamp(impact * 0.046 * bumpA, 1.6, 11.5);
        }
        if (!b.destroyed) {
          const bumpB = (b.suspensionSpec && b.suspensionSpec.bumpScale) || 1.0;
          b.angle -= crossB * spinScale * (invMassB / invMassSum);
          b.rollVel += clamp(crossB * impact * 0.0075, -1.15, 1.15);
          b.pitchVel -= clamp(impact * 0.0042, 0, 1.0);
          b.heaveVel = (b.heaveVel || 0) + clamp(impact * 0.046 * bumpB, 1.6, 11.5);
        }

        // PIT-maneuver spin physics: rear-side quarter strike on moving victim with closing impact > 42
        const hitX = a.x + nx * a.radius;
        const hitY = a.y + ny * a.radius;
        const tryPit = (attacker, victim, atkSpd, vicSpd, atkMass, vicMass) => {
          if (attacker.isSeaplane || victim.isSeaplane || victim.destroyed) return;
          if (impact <= 42 || vicSpd <= 45 || atkSpd <= 75 || (victim._pitCooldown || 0) > 0) return;
          const relX = hitX - victim.x;
          const relY = hitY - victim.y;
          const relLen = Math.hypot(relX, relY);
          if (relLen < 0.001) return;
          const toHitX = relX / relLen;
          const toHitY = relY / relLen;
          const vFwdX = Math.cos(victim.angle);
          const vFwdY = Math.sin(victim.angle);
          const dotFwd = toHitX * vFwdX + toHitY * vFwdY;
          const sideCross = vFwdX * toHitY - vFwdY * toHitX;
          if (dotFwd < -0.22 && Math.abs(sideCross) > 0.18) {
            const spinMag = clamp((atkSpd - 55) * 0.055, 3.2, 7.2) * clamp(atkMass / vicMass, 0.65, 1.5);
            victim.angularVel = (victim.angularVel || 0) + Math.sign(sideCross) * spinMag;
            victim._pitCooldown = 0.65;
            victim.spinoutTimer = 0.75;
            const playerInvolved = !!(
              attacker.isPlayerVehicle ||
              victim.isPlayerVehicle ||
              (attacker.driver && (attacker.driver.isPlayer || attacker.driver.role === 'player')) ||
              (victim.driver && (victim.driver.isPlayer || victim.driver.role === 'player'))
            );
            if (playerInvolved && combatSystem && typeof combatSystem.spawnPopup === 'function') {
              combatSystem.spawnPopup(victim.x, victim.y, (victim.z || 0) + 30, 'PIT!', '#ffcf4d', 1.0);
            }
          }
        };
        tryPit(a, b, preSpdA, preSpdB, massA, massB);
        tryPit(b, a, preSpdB, preSpdA, massB, massA);

        // 3. Impact damage, detachable debris, sparks & police ramming heat
        if (impact > 76) {
          const dmgA = (impact - 66) * 0.085 * (massB / massA);
          const dmgB = (impact - 66) * 0.085 * (massA / massB);
          const combatRef = combatSystem && combatSystem.spawnExplosion ? combatSystem : null;
          a.damage(dmgA, combatRef);
          b.damage(dmgB, combatRef);

          if (impact > 115 && combatRef && (a.collisionCooldown <= 0 || b.collisionCooldown <= 0)) {
            const pieces = impact > 190 ? 2 : 1;
            const debrisSpd = Math.min(170, impact * 0.72);
            if (!a.destroyed) a.spawnDebris(combatRef, pieces, debrisSpd);
            if (!b.destroyed) b.spawnDebris(combatRef, pieces, debrisSpd);
          }

          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          if (combatSystem && combatSystem.spawnParticles && (a.collisionCooldown <= 0 || b.collisionCooldown <= 0)) {
            const count = Math.min(10, Math.max(3, Math.floor(impact / 28)));
            combatSystem.spawnParticles(midX, midY, 10, '#ffcf4d', count, 95);
            a.collisionCooldown = 0.16;
            b.collisionCooldown = 0.16;
          }

          if (combatSystem && combatSystem.addHeat && impact > 85) {
            const aIsPlayer = a.driver && a.driver.role === 'player';
            const bIsPlayer = b.driver && b.driver.role === 'player';
            if ((aIsPlayer && b.isPolice) || (bIsPlayer && a.isPolice)) {
              combatSystem.addHeat(30);
            }
          }
        }
      }

      // Keep drivers synced after positional separation
      if (a.driver) {
        a.driver.x = a.x;
        a.driver.y = a.y;
        a.driver.z = a.z || 0;
      }
      if (b.driver) {
        b.driver.x = b.x;
        b.driver.y = b.y;
        b.driver.z = b.z || 0;
      }
      return true;
    }
  }

  Vehicle.STATES = VEHICLE_STATES;

  // =========================================================================
  // GTA 6 NAMED STORY CAST (26 Canonical Story & Side Characters)
  // =========================================================================
  const STORY_CAST = {
    brian: {
      displayName: 'Brian Heder',
      shirt: '#f8fafc', pants: '#334155', hair: '#94a3b8', skin: '#e0ac82',
      build: 'heavy', voiceRole: 'brian',
      greeting: "Jason! Keys tide's moving—keep the boats gassed and the rent coming in."
    },
    cal: {
      displayName: 'Cal Hampton',
      shirt: '#eab308', pants: '#475569', hair: '#4a321f', skin: '#e5b28a',
      build: 'regular', voiceRole: 'cal',
      greeting: "Keep your voice down, man—Coast Guard drones been sweeping the Keys all morning."
    },
    donnie: {
      displayName: 'Donnie',
      shirt: '#ef4444', pants: '#1e293b', hair: '#1c120d', skin: '#d99e73',
      build: 'regular', voiceRole: 'donnie',
      greeting: "Relax, bro, I got the coordinates locked. One clean run and we're paid."
    },
    moses: {
      displayName: 'Moses Watkins',
      shirt: '#1e3a8a', pants: '#0f172a', hair: '#111827', skin: '#8d5524',
      build: 'regular', voiceRole: 'moses',
      greeting: "Bring me clean iron, no trackers, and Watkins Auto Parts pays top dollar."
    },
    boobie: {
      displayName: 'Boobie Ike',
      shirt: '#7c3aed', pants: '#0f172a', hair: '#111827', skin: '#7a4424',
      build: 'heavy', voiceRole: 'boobie',
      greeting: "Welcome to Jack of Hearts, baby. Vice City runs on music, money, and respect."
    },
    drequan: {
      displayName: "Dre'Quan Priest",
      shirt: '#ec4899', pants: '#0f172a', hair: '#111827', skin: '#8d5524',
      build: 'regular', voiceRole: 'drequan',
      greeting: "Real Dimez about to blow the roof off Vice City—stick with me and we all eat."
    },
    baeluxe: {
      displayName: 'Bae-Luxe',
      shirt: '#ff4fa3', pants: '#1e293b', hair: '#111827', skin: '#9b5c34',
      build: 'woman', voiceRole: 'dimez',
      greeting: "Real Dimez in the building! Don't touch the mic unless you brought a check."
    },
    roxy: {
      displayName: 'Roxy',
      shirt: '#2ee6d6', pants: '#1e293b', hair: '#ec4899', skin: '#a8693e',
      build: 'woman', voiceRole: 'dimez',
      greeting: "Cameras rolling, Vice City watching—let's make this track go platinum."
    },
    raul: {
      displayName: 'Raul Bautista',
      shirt: '#334155', pants: '#0f172a', hair: '#475569', skin: '#c68652',
      build: 'regular', voiceRole: 'raul',
      greeting: "Discipline wins vaults. Hit the mark, hold the breach, and never panic."
    },
    abe: {
      displayName: 'Abe Gonzalez',
      shirt: '#0f172a', pants: '#1e293b', hair: '#334155', skin: '#d99e73',
      build: 'regular', voiceRole: 'abe',
      greeting: "Abe Gonzalez, attorney at law. Don't say another word until my retainer clears."
    },
    vinny: {
      displayName: 'Vinny Capsik',
      shirt: '#111827', pants: '#020617', hair: '#334155', skin: '#d6a37c',
      build: 'heavy', voiceRole: 'cartel',
      greeting: "ORCA squad locks this sector down. Walk away while you still can."
    },
    kirk: {
      displayName: 'Kirk',
      shirt: '#4d7c0f', pants: '#3f3f46', hair: '#78350f', skin: '#e0ac82',
      build: 'regular', voiceRole: 'cal',
      greeting: "You see them tree effigies in Grassrivers? Skunk Ape is out there tonight!"
    },
    kyle: {
      displayName: 'Kyle McKittrick',
      shirt: '#b45309', pants: '#1e3a8a', hair: '#78350f', skin: '#e5b28a',
      build: 'regular', voiceRole: 'brian',
      greeting: "Hop in the crop duster—them strawberry fields ain't gonna spray themselves."
    },
    billy: {
      displayName: 'Billy',
      shirt: '#dc2626', pants: '#292524', hair: '#4a321f', skin: '#e0ac82',
      build: 'heavy', voiceRole: 'donnie',
      greeting: "Welcome to the Thrillbilly Mud Club! Twist the wrist and eat some Kelly County dirt."
    },
    kenton: {
      displayName: 'Kenton Rees',
      shirt: '#0284c7', pants: '#0f172a', hair: '#ca8a04', skin: '#d99e73',
      build: 'regular', voiceRole: 'cal',
      greeting: "Seven sunken wrecks out in the Keys reef—grab a tank and check my dive buoys."
    },
    shirley: {
      displayName: 'Shirley',
      shirt: '#f472b6', pants: '#f8fafc', hair: '#cbd5e1', skin: '#e5b28a',
      build: 'woman', voiceRole: 'civilian_f',
      greeting: "Hey sugar! Be a dear and fetch my spiced rum before the parrots start squawking."
    },
    yasmani: {
      displayName: 'Yasmani',
      shirt: '#14b8a6', pants: '#0f172a', hair: '#111827', skin: '#c68652',
      build: 'regular', voiceRole: 'raul',
      greeting: "I got tips on Vice City jewelry cases, ATMs, and armored vans—ready to score?"
    },
    randy: {
      displayName: 'Randy',
      shirt: '#f97316', pants: '#1e293b', hair: '#1c120d', skin: '#d99e73',
      build: 'regular', voiceRole: 'moses',
      greeting: "Sixteen exotics on my wish list. Roll a Pegassi Zorruso in here and I'll pay big."
    },
    bret: {
      displayName: 'Bret Vogel',
      shirt: '#3f6212', pants: '#292524', hair: '#4a321f', skin: '#e0ac82',
      build: 'heavy', voiceRole: 'jason',
      greeting: "Good to see an Army buddy! Mount Kalaga's crawling with legendary game—take a deck."
    },
    tyrone: {
      displayName: 'Tyrone',
      shirt: '#9333ea', pants: '#0f172a', hair: '#111827', skin: '#7a4424',
      build: 'regular', voiceRole: 'boobie',
      greeting: "Balsero labs are choking my block. Hit their stash houses and keep what you find."
    },
    yago: {
      displayName: 'Yago Jiménez',
      shirt: '#ef4444', pants: '#0f172a', hair: '#111827', skin: '#c68652',
      build: 'regular', voiceRole: 'donnie',
      greeting: "Hit 'n' Run VC runs these streets at midnight. Line it up if you've got the nerve."
    },
    pete: {
      displayName: 'Pilot Pete',
      shirt: '#0369a1', pants: '#334155', hair: '#94a3b8', skin: '#e0ac82',
      build: 'regular', voiceRole: 'brian',
      greeting: "Airspace is clear south of VCIA. Keep it low under radar and drop the cargo clean."
    },
    andy: {
      displayName: 'Andy',
      shirt: '#a855f7', pants: '#f8fafc', hair: '#ca8a04', skin: '#e5b28a',
      build: 'regular', voiceRole: 'cal',
      greeting: "Welcome to Cellerica! Step up the Cellerichain and unlock your limitless potential."
    },
    audacity: {
      displayName: 'Papa Audacity',
      shirt: '#facc15', pants: '#dc2626', hair: '#f8fafc', skin: '#d99e73',
      build: 'regular', voiceRole: 'boobie',
      greeting: "Papa Audacity live on Ocean Beach! Hit the ramps and earn that Audacity Coin!"
    },
    merle: {
      displayName: 'Dr. Merle',
      shirt: '#f8fafc', pants: '#1e293b', hair: '#64748b', skin: '#e5b28a',
      build: 'heavy', voiceRole: 'abe',
      greeting: "Stop! Don't flush! Meet me at the treatment plant—Leonida's pipes are in crisis."
    },
    eddie: {
      displayName: 'Eddie Acosta',
      shirt: '#38bdf8', pants: '#f8fafc', hair: '#1c120d', skin: '#c68652',
      build: 'regular', voiceRole: 'drequan',
      greeting: "Pool bar's open at the Y Hotel, then we're taking the afterparty to Heathcliff Heights!"
    }
  };

  function createStoryNPC(role, x, y) {
    const key = String(role || '').toLowerCase();
    const cast = STORY_CAST[key] || STORY_CAST.brian;
    const c = new Character(x, y, 'tenant_friendly');
    c.storyRole = key || 'brian';
    c.storyName = cast.displayName;
    c.displayName = cast.displayName;
    c.name = cast.displayName;
    c.greeting = cast.greeting;
    c.voiceRole = cast.voiceRole || 'civilian_m';
    c.hp = 9999;
    c.maxHp = 9999;
    c.state = 'idle';
    if (cast.build === 'woman') {
      c.voiceGender = 'f';
      c.voicePitch = 1.08;
    } else {
      c.voiceGender = 'm';
      c.voicePitch = 0.94;
    }
    if (c.parts) {
      c.parts.top = cast.shirt;
      c.parts.bottom = cast.pants;
      c.parts.hair = cast.hair;
      c.parts.skin = cast.skin;
      if (cast.build) {
        c.parts.build = cast.build;
        c.parts.bodyScale = BUILD_SCALES[cast.build] || 1.0;
      }
      c.parts.jacketStyle = 'none';
      c.parts.hat = 'none';
    }
    return c;
  }

  const SAFE_EXIT_ANGLES = [
    Math.PI * 0.5,
    -Math.PI * 0.5,
    Math.PI * 0.75,
    -Math.PI * 0.75,
    Math.PI * 0.25,
    -Math.PI * 0.25,
    Math.PI,
    0
  ];

  function findSafeVehicleExit(vehicle, charRadius, options) {
    const r = charRadius || 9;
    const opts = options || {};
    const allowWater = !!opts.allowWater;
    const vehicles = Array.isArray(opts.vehicles) ? opts.vehicles : [];
    const baseAngle = (vehicle && typeof vehicle.angle === 'number') ? vehicle.angle : 0;
    const dist = opts.distance || Math.max(28, ((vehicle && vehicle.radius) || 18) + r + 4);

    for (let i = 0; i < SAFE_EXIT_ANGLES.length; i++) {
      const ang = baseAngle + SAFE_EXIT_ANGLES[i];
      const px = vehicle.x + Math.cos(ang) * dist;
      const py = vehicle.y + Math.sin(ang) * dist;
      const hitBldg = World.collidesBuilding && World.collidesBuilding(px, py, r + 4);
      if (hitBldg) continue;
      const hitWater = !allowWater && World.isWater && World.isWater(px, py);
      if (hitWater) continue;
      let hitVeh = false;
      for (let j = 0; j < vehicles.length; j++) {
        const other = vehicles[j];
        if (!other || other === vehicle) continue;
        const minDist = (other.radius || 16) + r + 3;
        if (Math.hypot(px - other.x, py - other.y) < minDist) {
          hitVeh = true;
          break;
        }
      }
      if (!hitVeh) {
        return { x: px, y: py, angle: ang, relAngle: SAFE_EXIT_ANGLES[i], safe: true };
      }
    }

    const fallbackAng = baseAngle + Math.PI * 0.5;
    return {
      x: vehicle.x + Math.cos(fallbackAng) * dist,
      y: vehicle.y + Math.sin(fallbackAng) * dist,
      angle: fallbackAng,
      relAngle: Math.PI * 0.5,
      safe: false
    };
  }

  return {
    Character,
    Vehicle,
    PLAYER_OUTFITS,
    STORY_CAST,
    createStoryNPC,
    generateBodyParts,
    getSuspensionSpec,
    findSafeVehicleExit,
    resolveVehicleCollision: Vehicle.resolveCollision
  };
})();
