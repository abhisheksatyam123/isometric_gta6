window.Leonida = window.Leonida || {};

window.Leonida.Audio = (function () {
  let ctx = null;
  let muted = false;
  let lastSirenTime = 0;
  let lastCollisionMs = 0;
  let lastFireCrackleMs = 0;
  let lastBackfireMs = 0;
  let lastCarGear = 0;
  let lastEngineSpeed = 0;
  let lastVehicleProfileKey = '';
  let dualPistolAlt = 0;
  let engineSilenced = true;
  let lastEngineUpdateMs = 0;
  let activeVoices = 0;
  const MAX_ACTIVE_VOICES = 28;
  let activeGunVoices = 0;
  let lastGunshotMs = 0;
  let lastExplosionMs = 0;
  let lastHornMs = 0;
  const MAX_GUN_VOICES = 7;
  let gestureResumeBound = false;
  let unlocked = false;

  // Dynamic Procedural Leonida Radio / Music Sequencer state
  const RADIO_STATIONS = [
    { id: 'vice_fm', name: 'VICE FM', bpm: 112, genre: '80s Synthwave' },
    { id: 'sol_tropical', name: 'SOL TROPICAL', bpm: 102, genre: 'Miami Sunset' },
    { id: 'sunset_lofi', name: 'SUNSET LO-FI', bpm: 84, genre: 'Chill Cruise' },
    { id: 'off', name: 'RADIO OFF', bpm: 0, genre: 'Muted' }
  ];
  let currentStationIdx = 0;
  let musicGain = null;
  let musicFilter = null;
  let musicInVehicle = false;
  let musicStep = 0;
  let musicTimer = null;
  let voiceDuckActive = false;
  let combatIntensity = 0;

  // Dynamic Adaptive Mission Soundtrack Engine state
  let missionMusicMood = 'off';
  let missionMusicGain = null;
  let missionMusicFilter = null;
  let missionMusicStep = 0;
  let missionMusicAccum = 0;

  // Spoken Voiceover & NPC Vocal System state
  let voiceEnabled = true;
  let lastPriority1SpeakMs = -10000;
  let lastPriority2SpeakMs = -10000;
  let activeSpeechPriority = 0;
  let activeSpeechId = 0;
  let speechDuckTimeout = null;
  let lastVocalGruntMs = -1000;
  let cachedSpeechVoices = [];
  let visibilityBound = false;

  if (typeof window !== 'undefined' && window.speechSynthesis) {
    const refreshVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        if (list && list.length) cachedSpeechVoices = list;
      } catch (_) {}
    };
    refreshVoices();
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = refreshVoices;
      }
    } catch (_) {}
  }

  // Shared master bus (masterGain -> masterFilter [slowMoFilter] -> DynamicsCompressorNode -> destination)
  let masterGain = null;
  let masterFilter = null;
  let masterCompressor = null;
  let slowMoActive = false;
  const MASTER_HEADROOM = 0.78;
  const MASTER_WARM_CUTOFF = 15500;
  const MASTER_SLOWMO_CUTOFF = 1150;
  let cachedNoiseBuffer = null;
  const cachedShaperCurves = {};

  // Persistent multi-layer engine / propeller synthesizer graph
  let engineNodes = null;

  // Nine unmistakably distinct vehicle engine archetypes
  // Warm musical lowpass ceiling (<= 1050 Hz) with zero raw sawtooth buzz on high-speed cars.
  const ENGINE_PROFILES = {
    supercar: {
      key: 'supercar',
      label: 'Exotic V10 / Velvety Italian Sing',
      isPropeller: false,
      maxRef: 405,
      minFreq: 64,
      maxFreq: 205,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'sine',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,       // Perfect 5th (singing Italian V10)
      harmDetune: 3,
      overtoneRatio: 2.0,   // Octave
      upperRatio: 2.5,      // Subtle major 10th warmth
      subLevel: 0.28,
      fundLevel: 0.48,
      harmLevel: 0.32,
      overtoneLevel: 0.2,
      upperLevel: 0.08,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,        // Smooth even firing — zero lope
      lopeAmHigh: 0,
      lopeFmIdle: 0,
      lopeFmHigh: 0,
      modRatio: 0.5,
      modDepthBase: 0.3,
      modDepthThrottle: 0.75,
      shaperAmount: 1.45,
      driveBase: 0.95,
      driveThrottle: 0.5,
      exhaustMin: 260,
      exhaustMax: 780,
      exhaustQ: 0.95,
      exhaustGain: 0.64,
      intakeMin: 380,
      intakeMax: 960,
      intakeQ: 1.0,
      intakeBaseGain: 0.14,
      intakeThrottleGain: 0.38,
      ceilingFreq: 1050,
      turboEnabled: false,
      turboMinFreq: 620,
      turboMaxFreq: 1050,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: true,
      masterBase: 0.026,
      masterRpm: 0.044,
      masterNorm: 0.015,
      gearTops: [0.16, 0.32, 0.49, 0.67, 0.87, 1.2], // 6-speed smooth shifts
      gearFloors: [0.16, 0.44, 0.52, 0.58, 0.63, 0.68],
      shiftTau: 0.016,
      normalTau: 0.038
    },
    coupe: {
      key: 'coupe',
      label: 'Cross-Plane American Muscle V8',
      isPropeller: false,
      maxRef: 330,
      minFreq: 38,
      maxFreq: 132,
      subType: 'triangle',  // Deep warm throaty sub-harmonic (zero sharp buzz)
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 11,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.48,
      fundLevel: 0.48,
      harmLevel: 0.24,
      overtoneLevel: 0.11,
      upperLevel: 0.02,
      lopeType: 'sawtooth', // Asymmetric cross-plane V8 blub-blub lope / burble
      lopeRatio: 0.5,
      lopeMinFreq: 12,
      lopeMaxFreq: 36,
      lopeAmIdle: 0.34,
      lopeAmHigh: 0.12,
      lopeFmIdle: 5.5,
      lopeFmHigh: 1.8,
      modRatio: 0.5,
      modDepthBase: 2.6,
      modDepthThrottle: 4.0,
      shaperAmount: 1.75,   // Rich warm analog saturation
      driveBase: 1.12,
      driveThrottle: 0.7,
      exhaustMin: 200,
      exhaustMax: 640,
      exhaustQ: 1.25,
      exhaustGain: 0.72,
      intakeMin: 280,
      intakeMax: 740,
      intakeQ: 1.2,
      intakeBaseGain: 0.1,
      intakeThrottleGain: 0.36,
      ceilingFreq: 840,
      turboEnabled: false,
      turboMinFreq: 500,
      turboMaxFreq: 900,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.028,
      masterRpm: 0.042,
      masterNorm: 0.014,
      gearTops: [0.25, 0.52, 0.82, 1.2], // 4-speed heavy shifts
      gearFloors: [0.12, 0.34, 0.42, 0.48],
      shiftTau: 0.032,
      normalTau: 0.055
    },
    police: {
      key: 'police',
      label: 'LPD Interceptor Pursuit V8',
      isPropeller: false,
      maxRef: 355,
      minFreq: 48,
      maxFreq: 158,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'sine',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 6,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.4,
      fundLevel: 0.48,
      harmLevel: 0.28,
      overtoneLevel: 0.15,
      upperLevel: 0.03,
      lopeType: 'triangle',
      lopeRatio: 0.5,
      lopeMinFreq: 15,
      lopeMaxFreq: 38,
      lopeAmIdle: 0.07,     // Tight modern high-compression V8 — minimal lope
      lopeAmHigh: 0.02,
      lopeFmIdle: 1.3,
      lopeFmHigh: 0.45,
      modRatio: 0.45,
      modDepthBase: 1.1,
      modDepthThrottle: 2.2,
      shaperAmount: 1.55,
      driveBase: 1.02,
      driveThrottle: 0.6,
      exhaustMin: 240,
      exhaustMax: 620,
      exhaustQ: 1.15,
      exhaustGain: 0.66,
      intakeMin: 320,       // Muscular intake snarl under throttle
      intakeMax: 820,
      intakeQ: 1.2,
      intakeBaseGain: 0.11,
      intakeThrottleGain: 0.42,
      ceilingFreq: 950,
      turboEnabled: true,   // Very soft clean supercharger whine capped <= 1050 Hz
      turboMinFreq: 620,
      turboMaxFreq: 1050,
      turboGain: 0.011,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.026,
      masterRpm: 0.04,
      masterNorm: 0.014,
      gearTops: [0.2, 0.4, 0.62, 0.86, 1.2], // 5-speed brisk pursuit shifts
      gearFloors: [0.14, 0.38, 0.46, 0.52, 0.58],
      shiftTau: 0.022,
      normalTau: 0.046
    },
    sedan: {
      key: 'sedan',
      label: 'Civilian Inline-4 / Swift / Corolla',
      isPropeller: false,
      maxRef: 310,
      minFreq: 46,
      maxFreq: 150,
      subType: 'sine',
      fundType: 'triangle', // Clean polite Inline-4
      harmType: 'sine',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 2.0,       // Soft 2.0x harmonic
      harmDetune: 2,
      overtoneRatio: 1.5,
      upperRatio: 3.0,
      subLevel: 0.28,
      fundLevel: 0.48,
      harmLevel: 0.22,
      overtoneLevel: 0.04,
      upperLevel: 0,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,        // Smooth even-firing Inline-4 — zero lope
      lopeAmHigh: 0,
      lopeFmIdle: 0,
      lopeFmHigh: 0,
      modRatio: 0.4,
      modDepthBase: 0.4,
      modDepthThrottle: 1.0,
      shaperAmount: 1.15,
      driveBase: 0.8,
      driveThrottle: 0.35,
      exhaustMin: 210,      // Modest quiet commuter exhaust
      exhaustMax: 560,
      exhaustQ: 0.9,
      exhaustGain: 0.58,
      intakeMin: 280,
      intakeMax: 640,
      intakeQ: 0.95,
      intakeBaseGain: 0.05,
      intakeThrottleGain: 0.2,
      ceilingFreq: 780,
      turboEnabled: false,
      turboMinFreq: 480,
      turboMaxFreq: 860,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.019,
      masterRpm: 0.03,
      masterNorm: 0.01,
      gearTops: [0.26, 0.54, 0.84, 1.2], // 4-speed commuter
      gearFloors: [0.12, 0.34, 0.42, 0.48],
      shiftTau: 0.03,
      normalTau: 0.055
    },
    heavy: {
      key: 'heavy',
      label: 'Turbo-Diesel Semi Truck / Bus / Pickup / SWAT',
      isPropeller: false,
      maxRef: 270,
      minFreq: 30,
      maxFreq: 98,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 7,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.64,       // Deep chesty low-end rumble
      fundLevel: 0.44,
      harmLevel: 0.2,
      overtoneLevel: 0.08,
      upperLevel: 0,
      lopeType: 'triangle',
      lopeRatio: 0.5,
      lopeMinFreq: 13,
      lopeMaxFreq: 32,
      lopeAmIdle: 0.1,
      lopeAmHigh: 0.04,
      lopeFmIdle: 1.6,
      lopeFmHigh: 0.6,
      modRatio: 0.3,
      modDepthBase: 1.8,
      modDepthThrottle: 2.8,
      shaperAmount: 1.75,
      driveBase: 1.05,
      driveThrottle: 0.55,
      exhaustMin: 125,      // Deep chesty diesel exhaust
      exhaustMax: 390,
      exhaustQ: 1.15,
      exhaustGain: 0.78,
      intakeMin: 220,
      intakeMax: 520,
      intakeQ: 1.1,
      intakeBaseGain: 0.06,
      intakeThrottleGain: 0.22,
      ceilingFreq: 920,
      turboEnabled: true,   // Gentle turbo spool whistle on heavy throttle
      turboMinFreq: 520,
      turboMaxFreq: 940,
      turboGain: 0.014,
      clatterEnabled: true, // Soft warm rhythmic diesel injector clatter
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0.14,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.028,
      masterRpm: 0.038,
      masterNorm: 0.012,
      gearTops: [0.24, 0.5, 0.78, 1.2], // 4-speed heavy shifts
      gearFloors: [0.14, 0.32, 0.4, 0.46],
      shiftTau: 0.038,
      normalTau: 0.068
    },
    icecream: {
      key: 'icecream',
      label: 'Classic Step-Van Utility Chug',
      isPropeller: false,
      maxRef: 255,
      minFreq: 38,
      maxFreq: 118,
      subType: 'triangle',
      fundType: 'triangle',
      harmType: 'triangle', // Warm boxy utility harmonics
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 12,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.44,
      fundLevel: 0.44,
      harmLevel: 0.24,
      overtoneLevel: 0.1,
      upperLevel: 0,
      lopeType: 'sawtooth', // Slight uneven utility chug
      lopeRatio: 0.5,
      lopeMinFreq: 14,
      lopeMaxFreq: 32,
      lopeAmIdle: 0.18,
      lopeAmHigh: 0.08,
      lopeFmIdle: 2.8,
      lopeFmHigh: 1.2,
      modRatio: 0.38,
      modDepthBase: 2.0,
      modDepthThrottle: 2.6,
      shaperAmount: 1.55,
      driveBase: 0.95,
      driveThrottle: 0.45,
      exhaustMin: 195,
      exhaustMax: 520,
      exhaustQ: 1.25,
      exhaustGain: 0.62,
      intakeMin: 280,       // Resonant hollow mid-box formant (280 -> 580 Hz)
      intakeMax: 580,
      intakeQ: 1.9,
      intakeBaseGain: 0.2,
      intakeThrottleGain: 0.3,
      ceilingFreq: 880,
      turboEnabled: false,
      turboMinFreq: 500,
      turboMaxFreq: 860,
      turboGain: 0,
      clatterEnabled: true, // Light vintage mechanical tappet tick
      clatterMinFreq: 740,
      clatterMaxFreq: 940,
      clatterQ: 2.0,
      clatterGain: 0.06,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.025,
      masterRpm: 0.035,
      masterNorm: 0.011,
      gearTops: [0.25, 0.52, 0.8, 1.2],
      gearFloors: [0.14, 0.34, 0.42, 0.48],
      shiftTau: 0.036,
      normalTau: 0.064
    },
    seaplane: {
      key: 'seaplane',
      label: 'Skimmer Radial Propeller Plane',
      isPropeller: true,
      maxRef: 360,
      minFreq: 66,          // Warm radial drone (66 -> 168 Hz)
      maxFreq: 168,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 7,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.46,
      fundLevel: 0.46,
      harmLevel: 0.28,
      overtoneLevel: 0.14,
      upperLevel: 0.04,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,
      lopeAmHigh: 0,
      lopeFmIdle: 1.8,
      lopeFmHigh: 0.9,
      modRatio: 0.35,
      modDepthBase: 1.4,
      modDepthThrottle: 2.2,
      shaperAmount: 1.5,
      driveBase: 0.95,
      driveThrottle: 0.45,
      exhaustMin: 220,
      exhaustMax: 680,
      exhaustQ: 1.2,
      exhaustGain: 0.68,
      intakeMin: 300,
      intakeMax: 800,
      intakeQ: 1.15,
      intakeBaseGain: 0.12,
      intakeThrottleGain: 0.26,
      ceilingFreq: 940,
      turboEnabled: false,
      turboMinFreq: 500,
      turboMaxFreq: 900,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 16,  // Strong rhythmic propeller blade-pass AM chop (16 -> 56 Hz)
      propChopMaxFreq: 56,
      propChopDepth: 0.44,
      propWashMinFreq: 300, // Bandpassed prop-wash air whoosh (300 -> 880 Hz)
      propWashMaxFreq: 880,
      propWashGain: 0.34,
      upshiftBark: false,
      masterBase: 0.03,
      masterRpm: 0.046,
      masterNorm: 0.016,
      gearTops: [1.2],
      gearFloors: [0],
      shiftTau: 0.055,
      normalTau: 0.055
    },
    porsche: {
      key: 'porsche',
      label: 'Porsche 911 GT3 Flat-6 Boxer',
      isPropeller: false,
      maxRef: 385,
      minFreq: 54,
      maxFreq: 178,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',   // Warm mechanical flat-6 boxer purr (zero raw sawtooth)
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,         // Signature 3rd-order / perfect-5th boxer purr
      harmDetune: 5,
      overtoneRatio: 2.0,
      upperRatio: 3.0,
      subLevel: 0.3,
      fundLevel: 0.46,
      harmLevel: 0.34,
      overtoneLevel: 0.2,
      upperLevel: 0.06,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,          // Even flat-6 firing — zero lope
      lopeAmHigh: 0,
      lopeFmIdle: 0,
      lopeFmHigh: 0,
      modRatio: 0.5,
      modDepthBase: 0.55,
      modDepthThrottle: 1.2,
      shaperAmount: 1.5,
      driveBase: 0.98,
      driveThrottle: 0.54,
      exhaustMin: 220,        // Warm boxer exhaust formant (220 -> 680 Hz)
      exhaustMax: 680,
      exhaustQ: 1.1,
      exhaustGain: 0.66,
      intakeMin: 340,
      intakeMax: 840,
      intakeQ: 1.05,
      intakeBaseGain: 0.14,
      intakeThrottleGain: 0.4,
      ceilingFreq: 980,
      turboEnabled: false,
      turboMinFreq: 620,
      turboMaxFreq: 980,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: true,      // Crisp warm upshift exhaust pop
      masterBase: 0.026,
      masterRpm: 0.043,
      masterNorm: 0.015,
      gearTops: [0.17, 0.34, 0.51, 0.69, 0.88, 1.2], // 6-speed crisp shifts
      gearFloors: [0.16, 0.42, 0.5, 0.56, 0.62, 0.67],
      shiftTau: 0.018,
      normalTau: 0.04
    },
    suv: {
      key: 'suv',
      label: 'Toyota Fortuner Torquey SUV',
      isPropeller: false,
      maxRef: 300,
      minFreq: 40,
      maxFreq: 128,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 5,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.52,         // Smooth torquey low-end rumble
      fundLevel: 0.46,
      harmLevel: 0.24,
      overtoneLevel: 0.1,
      upperLevel: 0.02,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,
      lopeAmHigh: 0,
      lopeFmIdle: 0,
      lopeFmHigh: 0,
      modRatio: 0.35,
      modDepthBase: 1.1,
      modDepthThrottle: 2.0,
      shaperAmount: 1.5,
      driveBase: 0.98,
      driveThrottle: 0.5,
      exhaustMin: 175,
      exhaustMax: 520,
      exhaustQ: 1.1,
      exhaustGain: 0.7,
      intakeMin: 250,
      intakeMax: 640,
      intakeQ: 1.05,
      intakeBaseGain: 0.08,
      intakeThrottleGain: 0.28,
      ceilingFreq: 760,
      turboEnabled: true,     // Subtle smooth turbo spool
      turboMinFreq: 560,
      turboMaxFreq: 960,
      turboGain: 0.011,
      clatterEnabled: false,  // Clean SUV rumble without clatter
      clatterMinFreq: 720,
      clatterMaxFreq: 980,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: false,
      masterBase: 0.025,
      masterRpm: 0.036,
      masterNorm: 0.012,
      gearTops: [0.22, 0.45, 0.68, 0.9, 1.2], // 5-speed smooth SUV shifts
      gearFloors: [0.13, 0.35, 0.43, 0.49, 0.54],
      shiftTau: 0.032,
      normalTau: 0.056
    },
    boat: {
      key: 'boat',
      label: 'Keys Speedboat / Throaty Marine Outboard',
      isPropeller: false,
      isWatercraft: true,
      maxRef: 340,
      minFreq: 42,
      maxFreq: 144,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 9,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.54,         // Throaty low-end outboard rumble
      fundLevel: 0.46,
      harmLevel: 0.28,
      overtoneLevel: 0.12,
      upperLevel: 0.02,
      lopeType: 'triangle',   // Warm marine exhaust burble at idle
      lopeRatio: 0.5,
      lopeMinFreq: 11,
      lopeMaxFreq: 28,
      lopeAmIdle: 0.26,
      lopeAmHigh: 0.08,
      lopeFmIdle: 3.6,
      lopeFmHigh: 1.1,
      modRatio: 0.42,
      modDepthBase: 1.9,
      modDepthThrottle: 3.2,
      shaperAmount: 1.65,
      driveBase: 1.05,
      driveThrottle: 0.62,
      exhaustMin: 170,
      exhaustMax: 580,
      exhaustQ: 1.2,
      exhaustGain: 0.74,
      intakeMin: 240,
      intakeMax: 720,
      intakeQ: 1.15,
      intakeBaseGain: 0.12,
      intakeThrottleGain: 0.34,
      ceilingFreq: 860,       // Warm lowpass strictly <= 1050 Hz
      turboEnabled: false,
      turboMinFreq: 500,
      turboMaxFreq: 860,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 700,
      clatterMaxFreq: 920,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 240,   // Soft hull-wake water wash on plane
      propWashMaxFreq: 740,
      propWashGain: 0.22,
      upshiftBark: false,
      masterBase: 0.028,
      masterRpm: 0.042,
      masterNorm: 0.015,
      gearTops: [0.42, 1.2],  // Smooth 2-stage planing drive
      gearFloors: [0.14, 0.36],
      shiftTau: 0.06,
      normalTau: 0.055
    },
    airboat: {
      key: 'airboat',
      label: 'Grassrivers Swamp Airboat / Buzzy Fan Hum',
      isPropeller: true,
      isWatercraft: true,
      maxRef: 310,
      minFreq: 56,
      maxFreq: 162,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',   // Warm buzzy cage-fan hum without screeching
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 2.0,
      harmDetune: 8,
      overtoneRatio: 1.5,
      upperRatio: 3.0,
      subLevel: 0.38,
      fundLevel: 0.46,
      harmLevel: 0.34,
      overtoneLevel: 0.18,
      upperLevel: 0.05,
      lopeType: 'triangle',
      lopeRatio: 0.5,
      lopeMinFreq: 14,
      lopeMaxFreq: 34,
      lopeAmIdle: 0.14,
      lopeAmHigh: 0.06,
      lopeFmIdle: 2.0,
      lopeFmHigh: 0.9,
      modRatio: 0.45,
      modDepthBase: 1.8,
      modDepthThrottle: 2.8,
      shaperAmount: 1.6,
      driveBase: 1.0,
      driveThrottle: 0.55,
      exhaustMin: 210,
      exhaustMax: 660,
      exhaustQ: 1.3,
      exhaustGain: 0.64,
      intakeMin: 310,
      intakeMax: 840,
      intakeQ: 1.25,
      intakeBaseGain: 0.16,
      intakeThrottleGain: 0.34,
      ceilingFreq: 960,       // Warm lowpass strictly <= 1050 Hz
      turboEnabled: false,
      turboMinFreq: 520,
      turboMaxFreq: 900,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 960,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 22,    // Rhythmic cage-fan blade-pass AM hum
      propChopMaxFreq: 68,
      propChopDepth: 0.36,
      propWashMinFreq: 280,   // Warm bandpassed fan-wash air whoosh (<= 860 Hz)
      propWashMaxFreq: 860,
      propWashGain: 0.36,
      upshiftBark: false,
      masterBase: 0.028,
      masterRpm: 0.044,
      masterNorm: 0.015,
      gearTops: [1.2],
      gearFloors: [0],
      shiftTau: 0.05,
      normalTau: 0.05
    },
    dirtbike: {
      key: 'dirtbike',
      label: 'Motocross 2-Stroke Dirt Bike',
      isPropeller: false,
      isWatercraft: false,
      maxRef: 345,
      minFreq: 62,
      maxFreq: 210,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 2.0,
      harmDetune: 10,
      overtoneRatio: 1.5,
      upperRatio: 3.0,
      subLevel: 0.24,
      fundLevel: 0.5,
      harmLevel: 0.36,
      overtoneLevel: 0.18,
      upperLevel: 0.06,
      lopeType: 'sawtooth',
      lopeRatio: 0.5,
      lopeMinFreq: 16,
      lopeMaxFreq: 42,
      lopeAmIdle: 0.22,
      lopeAmHigh: 0.06,
      lopeFmIdle: 3.2,
      lopeFmHigh: 1.0,
      modRatio: 0.5,
      modDepthBase: 1.6,
      modDepthThrottle: 3.2,
      shaperAmount: 1.7,
      driveBase: 1.05,
      driveThrottle: 0.68,
      exhaustMin: 260,
      exhaustMax: 780,
      exhaustQ: 1.35,
      exhaustGain: 0.68,
      intakeMin: 360,
      intakeMax: 920,
      intakeQ: 1.25,
      intakeBaseGain: 0.14,
      intakeThrottleGain: 0.42,
      ceilingFreq: 980,
      turboEnabled: false,
      turboMinFreq: 560,
      turboMaxFreq: 940,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 720,
      clatterMaxFreq: 960,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 0,
      propWashMaxFreq: 0,
      propWashGain: 0,
      upshiftBark: true,
      masterBase: 0.025,
      masterRpm: 0.044,
      masterNorm: 0.015,
      gearTops: [0.18, 0.36, 0.56, 0.8, 1.2],
      gearFloors: [0.16, 0.4, 0.48, 0.55, 0.62],
      shiftTau: 0.018,
      normalTau: 0.036
    },
    cropduster: {
      key: 'cropduster',
      label: 'McKittrick Radial Crop Duster',
      isPropeller: true,
      isWatercraft: false,
      maxRef: 340,
      minFreq: 58,
      maxFreq: 152,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'triangle',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 9,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.52,
      fundLevel: 0.46,
      harmLevel: 0.28,
      overtoneLevel: 0.14,
      upperLevel: 0.03,
      lopeType: 'triangle',
      lopeRatio: 0.5,
      lopeMinFreq: 11,
      lopeMaxFreq: 26,
      lopeAmIdle: 0.16,
      lopeAmHigh: 0.06,
      lopeFmIdle: 2.2,
      lopeFmHigh: 0.9,
      modRatio: 0.36,
      modDepthBase: 1.6,
      modDepthThrottle: 2.5,
      shaperAmount: 1.55,
      driveBase: 0.98,
      driveThrottle: 0.48,
      exhaustMin: 190,
      exhaustMax: 620,
      exhaustQ: 1.2,
      exhaustGain: 0.72,
      intakeMin: 270,
      intakeMax: 760,
      intakeQ: 1.15,
      intakeBaseGain: 0.12,
      intakeThrottleGain: 0.28,
      ceilingFreq: 920,
      turboEnabled: false,
      turboMinFreq: 480,
      turboMaxFreq: 860,
      turboGain: 0,
      clatterEnabled: false,
      clatterMinFreq: 700,
      clatterMaxFreq: 900,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 14,
      propChopMaxFreq: 48,
      propChopDepth: 0.48,
      propWashMinFreq: 260,
      propWashMaxFreq: 820,
      propWashGain: 0.34,
      upshiftBark: false,
      masterBase: 0.03,
      masterRpm: 0.045,
      masterNorm: 0.015,
      gearTops: [1.2],
      gearFloors: [0],
      shiftTau: 0.06,
      normalTau: 0.06
    },
    heli: {
      key: 'heli',
      label: 'Helicopter Main-Rotor Blade Chop',
      isPropeller: true,
      isWatercraft: false,
      maxRef: 330,
      minFreq: 44,
      maxFreq: 112,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'sine',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 6,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.62,
      fundLevel: 0.42,
      harmLevel: 0.22,
      overtoneLevel: 0.1,
      upperLevel: 0.02,
      lopeType: 'triangle',
      lopeRatio: 0.5,
      lopeMinFreq: 7,
      lopeMaxFreq: 15,
      lopeAmIdle: 0.28,
      lopeAmHigh: 0.22,
      lopeFmIdle: 1.8,
      lopeFmHigh: 1.1,
      modRatio: 0.3,
      modDepthBase: 1.5,
      modDepthThrottle: 2.2,
      shaperAmount: 1.45,
      driveBase: 0.94,
      driveThrottle: 0.42,
      exhaustMin: 140,
      exhaustMax: 480,
      exhaustQ: 1.15,
      exhaustGain: 0.72,
      intakeMin: 220,
      intakeMax: 620,
      intakeQ: 1.1,
      intakeBaseGain: 0.1,
      intakeThrottleGain: 0.22,
      ceilingFreq: 760,
      turboEnabled: true,
      turboMinFreq: 460,
      turboMaxFreq: 740,
      turboGain: 0.012,
      clatterEnabled: false,
      clatterMinFreq: 680,
      clatterMaxFreq: 760,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 7,
      propChopMaxFreq: 16,
      propChopDepth: 0.62,
      propWashMinFreq: 180,
      propWashMaxFreq: 620,
      propWashGain: 0.38,
      upshiftBark: false,
      masterBase: 0.032,
      masterRpm: 0.044,
      masterNorm: 0.014,
      gearTops: [1.2],
      gearFloors: [0],
      shiftTau: 0.065,
      normalTau: 0.065
    },
    jetski: {
      key: 'jetski',
      label: 'Personal Watercraft Jet Turbine + Spray',
      isPropeller: false,
      isWatercraft: true,
      maxRef: 335,
      minFreq: 66,
      maxFreq: 194,
      subType: 'sine',
      fundType: 'triangle',
      harmType: 'sine',
      overtoneType: 'sine',
      upperType: 'sine',
      harmRatio: 1.5,
      harmDetune: 5,
      overtoneRatio: 2.0,
      upperRatio: 2.5,
      subLevel: 0.3,
      fundLevel: 0.48,
      harmLevel: 0.3,
      overtoneLevel: 0.16,
      upperLevel: 0.04,
      lopeType: 'sine',
      lopeRatio: 0.5,
      lopeMinFreq: 0,
      lopeMaxFreq: 0,
      lopeAmIdle: 0,
      lopeAmHigh: 0,
      lopeFmIdle: 0,
      lopeFmHigh: 0,
      modRatio: 0.45,
      modDepthBase: 0.9,
      modDepthThrottle: 1.8,
      shaperAmount: 1.4,
      driveBase: 0.92,
      driveThrottle: 0.52,
      exhaustMin: 240,
      exhaustMax: 720,
      exhaustQ: 1.1,
      exhaustGain: 0.64,
      intakeMin: 340,
      intakeMax: 880,
      intakeQ: 1.15,
      intakeBaseGain: 0.14,
      intakeThrottleGain: 0.36,
      ceilingFreq: 960,
      turboEnabled: true,
      turboMinFreq: 560,
      turboMaxFreq: 960,
      turboGain: 0.016,
      clatterEnabled: false,
      clatterMinFreq: 700,
      clatterMaxFreq: 920,
      clatterQ: 1.8,
      clatterGain: 0,
      propChopMinFreq: 0,
      propChopMaxFreq: 0,
      propChopDepth: 0,
      propWashMinFreq: 300,
      propWashMaxFreq: 900,
      propWashGain: 0.28,
      upshiftBark: false,
      masterBase: 0.025,
      masterRpm: 0.042,
      masterNorm: 0.015,
      gearTops: [1.2],
      gearFloors: [0.14],
      shiftTau: 0.045,
      normalTau: 0.045
    }
  };

  // Five unmistakably distinct AAA explosive 6-layer firearm sound architectures
  // Full-bandwidth supersonic shockwave snap (3.2-6.2 kHz), saturated chest-thumping sub kick,
  // hard-driven muzzle blast body, weapon-specific high-mid bark, crisp mechanical action, and urban slapback tail.
  const WEAPON_PROFILES = {
    pistol: {
      key: 'pistol',
      label: '9mm Handgun (Sharp, Snappy, Punchy Bark)',
      // Layer 1: Instant Shockwave Snap + Hard-Clipped Impulse Thwack
      snapFreq: 4800,
      snapShelfGain: 4.5,
      snapDur: 0.010,
      snapGain: 0.55,
      thwackStart: 2200,
      thwackEnd: 190,
      thwackDur: 0.003,
      thwackGain: 0.36,
      // Layer 2: Chest-Thumping Sub-Bass Kick -> Dedicated Gunshot Waveshaper
      subStart: 155,
      subEnd: 58,
      subDur: 0.055,
      subGain: 0.62,
      kickDrive: 3.2,
      // Layer 3: Saturated Explosive Muzzle Blast Body
      bodyFreq: 820,
      bodyQ: 1.05,
      bodyDur: 0.085,
      bodyGain: 0.48,
      bodyDrive: 3.2,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      // Layer 4: Supersonic Crack / Barrel Bark (High-Mid Bite)
      barkFreq: 2750,
      barkQ: 1.15,
      barkDur: 0.022,
      barkGain: 0.38,
      // Layer 5: Crisp Metallic Mechanical Action (bright 2600 Hz slide snap at +22ms)
      mechDelay: 0.022,
      mechNoiseFreq: 2600,
      mechNoiseQ: 1.9,
      mechNoiseDur: 0.015,
      mechNoiseGain: 0.12,
      mechToneStart: 2600,
      mechToneEnd: 1450,
      mechToneDur: 0.022,
      mechToneGain: 0.10,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      // Layer 6: Wide Urban / Outdoor Slapback Tail
      reverbDelay1: 0.038,
      reverbDelay2: 0.086,
      reverbFreq: 1350,
      reverbDur: 0.13,
      reverbGain: 0.11
    },
    smg: {
      key: 'smg',
      label: 'Micro SMG / Uzi (Blistering, Tight Whip-Snap)',
      // Layer 1: Ultra-fast 5800 Hz whip-crack + razor click
      snapFreq: 5800,
      snapShelfGain: 5.0,
      snapDur: 0.007,
      snapGain: 0.48,
      thwackStart: 2800,
      thwackEnd: 260,
      thwackDur: 0.0025,
      thwackGain: 0.32,
      // Layer 2: Tight punchy 175 -> 82 Hz pop
      subStart: 175,
      subEnd: 82,
      subDur: 0.032,
      subGain: 0.48,
      kickDrive: 3.2,
      // Layer 3: Short aggressive 1150 Hz bark
      bodyFreq: 1150,
      bodyQ: 1.2,
      bodyDur: 0.048,
      bodyGain: 0.44,
      bodyDrive: 3.0,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      // Layer 4: Laser-tight high-mid whip bite
      barkFreq: 3650,
      barkQ: 1.3,
      barkDur: 0.014,
      barkGain: 0.34,
      // Layer 5: Sharp metallic 3200 Hz open-bolt clack at +13ms
      mechDelay: 0.013,
      mechNoiseFreq: 3200,
      mechNoiseQ: 2.1,
      mechNoiseDur: 0.011,
      mechNoiseGain: 0.13,
      mechToneStart: 3200,
      mechToneEnd: 1900,
      mechToneDur: 0.014,
      mechToneGain: 0.11,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      // Layer 6: Short dry tail
      reverbDelay1: 0.028,
      reverbDelay2: 0.058,
      reverbFreq: 1650,
      reverbDur: 0.075,
      reverbGain: 0.075
    },
    shotgun: {
      key: 'shotgun',
      label: '12-Gauge Pump-Action (Cannon Boom + Loud CH-CHK!)',
      // Layer 1: Huge broadband 3200 Hz shockwave crack + heavy thwack
      snapFreq: 3200,
      snapShelfGain: 4.5,
      snapDur: 0.018,
      snapGain: 0.65,
      thwackStart: 1500,
      thwackEnd: 110,
      thwackDur: 0.005,
      thwackGain: 0.46,
      // Layer 2: Massive 105 -> 32 Hz chest-shaker kick
      subStart: 105,
      subEnd: 32,
      subDur: 0.16,
      subGain: 0.85,
      kickDrive: 3.2,
      // Layer 3: Roaring wide low-mid blast (280 Hz low-Q + 780 Hz pellet roar)
      bodyFreq: 280,
      bodyQ: 0.55,
      bodyDur: 0.28,
      bodyGain: 0.68,
      bodyDrive: 4.2,
      roarFreq: 780,
      roarQ: 0.72,
      roarDur: 0.28,
      roarGain: 0.44,
      // Layer 4: Wide aggressive blast bark
      barkFreq: 1950,
      barkQ: 0.8,
      barkDur: 0.036,
      barkGain: 0.46,
      // Layer 5: Recoil breech clunk + loud 2-stroke CH-CHK! pump rack (+205ms & +325ms)
      mechDelay: 0.028,
      mechNoiseFreq: 2100,
      mechNoiseQ: 1.5,
      mechNoiseDur: 0.022,
      mechNoiseGain: 0.09,
      mechToneStart: 1450,
      mechToneEnd: 620,
      mechToneDur: 0.026,
      mechToneGain: 0.075,
      hasBoltSlam: false,
      hasPumpRack: true,
      cannonRing: false,
      // Layer 6: Booming street echo
      reverbDelay1: 0.058,
      reverbDelay2: 0.155,
      reverbFreq: 880,
      reverbDur: 0.34,
      reverbGain: 0.18
    },
    rifle: {
      key: 'rifle',
      label: '5.56/7.62 Assault Rifle (Violent Supersonic Crack + Heavy Bolt)',
      // Layer 1: Searing 6200 Hz supersonic ballistic whip-crack
      snapFreq: 6200,
      snapShelfGain: 5.5,
      snapDur: 0.012,
      snapGain: 0.70,
      thwackStart: 3100,
      thwackEnd: 220,
      thwackDur: 0.0035,
      thwackGain: 0.44,
      // Layer 2: Heavy 130 -> 46 Hz recoil kick
      subStart: 130,
      subEnd: 46,
      subDur: 0.075,
      subGain: 0.72,
      kickDrive: 3.2,
      // Layer 3: Muscular 520 Hz saturated barrel bark
      bodyFreq: 520,
      bodyQ: 0.88,
      bodyDur: 0.145,
      bodyGain: 0.58,
      bodyDrive: 3.8,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      // Layer 4: Aggressive supersonic high-mid whip crack
      barkFreq: 4100,
      barkQ: 0.95,
      barkDur: 0.024,
      barkGain: 0.52,
      // Layer 5: Heavy steel bolt-carrier clank (2800 Hz + 420 Hz buffer thump at +26ms)
      mechDelay: 0.026,
      mechNoiseFreq: 2800,
      mechNoiseQ: 1.85,
      mechNoiseDur: 0.019,
      mechNoiseGain: 0.15,
      mechToneStart: 2800,
      mechToneEnd: 1480,
      mechToneDur: 0.032,
      mechToneGain: 0.14,
      hasBoltSlam: true,
      hasPumpRack: false,
      cannonRing: false,
      // Layer 6: Big outdoor canyon slapback (+62ms & +145ms)
      reverbDelay1: 0.062,
      reverbDelay2: 0.145,
      reverbFreq: 1280,
      reverbDur: 0.28,
      reverbGain: 0.17
    },
    golden: {
      key: 'golden',
      label: 'Golden Gun / .50 Hand Cannon (Thunderous Artillery Boom + Gold Ring)',
      // Layer 1: Explosive 4500 Hz crack + colossal thwack
      snapFreq: 4500,
      snapShelfGain: 5.0,
      snapDur: 0.016,
      snapGain: 0.72,
      thwackStart: 1850,
      thwackEnd: 120,
      thwackDur: 0.005,
      thwackGain: 0.48,
      // Layer 2: Earth-shaking 95 -> 28 Hz sub-boom
      subStart: 95,
      subEnd: 28,
      subDur: 0.20,
      subGain: 0.90,
      kickDrive: 3.2,
      // Layer 3: Massive saturated cannon blast (380 Hz, drive 4.5)
      bodyFreq: 380,
      bodyQ: 0.65,
      bodyDur: 0.30,
      bodyGain: 0.72,
      bodyDrive: 4.5,
      roarFreq: 820,
      roarQ: 0.75,
      roarDur: 0.26,
      roarGain: 0.32,
      // Layer 4: Commanding hand-cannon high-mid crack
      barkFreq: 2500,
      barkQ: 0.85,
      barkDur: 0.032,
      barkGain: 0.50,
      // Layer 5: Metallic action + iconic shimmering golden harmonic ring (880 + 1320 + 2640 Hz)
      mechDelay: 0.026,
      mechNoiseFreq: 2400,
      mechNoiseQ: 1.7,
      mechNoiseDur: 0.020,
      mechNoiseGain: 0.12,
      mechToneStart: 2400,
      mechToneEnd: 1180,
      mechToneDur: 0.030,
      mechToneGain: 0.11,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: true,
      // Layer 6: Stadium tail
      reverbDelay1: 0.070,
      reverbDelay2: 0.180,
      reverbFreq: 1050,
      reverbDur: 0.40,
      reverbGain: 0.20
    },
    silenced: {
      key: 'silenced',
      label: 'Suppressed Covert Pistol (Pneumatic PFFFT/THWIP + Slide Click)',
      isSilenced: true,
      // Pneumatic air puff: 1800 -> 650 Hz tight filtered puff, 18ms
      puffStart: 1800,
      puffEnd: 650,
      puffQ: 2.4,
      puffDur: 0.018,
      puffGain: 0.42,
      // Subtle damped snap & thwip
      snapFreq: 3400,
      snapShelfGain: 2.0,
      snapDur: 0.008,
      snapGain: 0.16,
      thwackStart: 1600,
      thwackEnd: 240,
      thwackDur: 0.0025,
      thwackGain: 0.14,
      subStart: 185,
      subEnd: 90,
      subDur: 0.018,
      subGain: 0.18,
      kickDrive: 2.0,
      bodyFreq: 1150,
      bodyQ: 1.8,
      bodyDur: 0.020,
      bodyGain: 0.16,
      bodyDrive: 1.8,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      barkFreq: 2400,
      barkQ: 1.8,
      barkDur: 0.010,
      barkGain: 0.10,
      // Quiet mechanical slide click at +16ms
      mechDelay: 0.016,
      mechNoiseFreq: 2900,
      mechNoiseQ: 2.4,
      mechNoiseDur: 0.011,
      mechNoiseGain: 0.11,
      mechToneStart: 2750,
      mechToneEnd: 1600,
      mechToneDur: 0.014,
      mechToneGain: 0.09,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      // Near-zero tail
      reverbDelay1: 0.020,
      reverbDelay2: 0.042,
      reverbFreq: 1200,
      reverbDur: 0.030,
      reverbGain: 0.014
    },
    revolver: {
      key: 'revolver',
      label: 'Heavy Hand-Cannon Revolver (.357/.44/.50 Bark + Hammer Ping)',
      snapFreq: 5200,
      snapShelfGain: 5.0,
      snapDur: 0.013,
      snapGain: 0.66,
      thwackStart: 2400,
      thwackEnd: 160,
      thwackDur: 0.004,
      thwackGain: 0.44,
      subStart: 125,
      subEnd: 42,
      subDur: 0.11,
      subGain: 0.80,
      kickDrive: 3.6,
      bodyFreq: 560,
      bodyQ: 0.82,
      bodyDur: 0.14,
      bodyGain: 0.64,
      bodyDrive: 4.0,
      roarFreq: 960,
      roarQ: 0.85,
      roarDur: 0.12,
      roarGain: 0.22,
      barkFreq: 3100,
      barkQ: 1.05,
      barkDur: 0.028,
      barkGain: 0.48,
      mechDelay: 0.024,
      mechNoiseFreq: 2800,
      mechNoiseQ: 2.0,
      mechNoiseDur: 0.018,
      mechNoiseGain: 0.13,
      mechToneStart: 2950,
      mechToneEnd: 1550,
      mechToneDur: 0.024,
      mechToneGain: 0.12,
      hasHammerPing: true,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.052,
      reverbDelay2: 0.132,
      reverbFreq: 1180,
      reverbDur: 0.24,
      reverbGain: 0.16
    },
    ak47: {
      key: 'ak47',
      label: '7.62 Kalashnikov Assault Rifle (Throaty 380 Hz Bark + Heavy AK Bolt)',
      snapFreq: 5100,
      snapShelfGain: 4.8,
      snapDur: 0.014,
      snapGain: 0.66,
      thwackStart: 2350,
      thwackEnd: 165,
      thwackDur: 0.004,
      thwackGain: 0.44,
      subStart: 112,
      subEnd: 40,
      subDur: 0.095,
      subGain: 0.78,
      kickDrive: 3.5,
      bodyFreq: 380,
      bodyQ: 0.78,
      bodyDur: 0.165,
      bodyGain: 0.66,
      bodyDrive: 4.2,
      roarFreq: 760,
      roarQ: 0.85,
      roarDur: 0.13,
      roarGain: 0.24,
      barkFreq: 3150,
      barkQ: 0.92,
      barkDur: 0.028,
      barkGain: 0.48,
      // Coarser metallic AK bolt clank (+28ms, 2100 Hz + 320 Hz heavy thump)
      mechDelay: 0.028,
      mechNoiseFreq: 2100,
      mechNoiseQ: 1.6,
      mechNoiseDur: 0.024,
      mechNoiseGain: 0.18,
      mechToneStart: 2100,
      mechToneEnd: 1020,
      mechToneDur: 0.036,
      mechToneGain: 0.16,
      hasBoltSlam: true,
      boltSlamFreq: 320,
      boltSlamEnd: 135,
      boltSlamGain: 0.18,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.064,
      reverbDelay2: 0.152,
      reverbFreq: 1100,
      reverbDur: 0.30,
      reverbGain: 0.18
    },
    lmg: {
      key: 'lmg',
      label: 'M249 SAW Belt-Fed LMG (Heavy 5.56 Roar + Metallic Belt-Link Rattle)',
      snapFreq: 5700,
      snapShelfGain: 5.2,
      snapDur: 0.013,
      snapGain: 0.68,
      thwackStart: 2750,
      thwackEnd: 195,
      thwackDur: 0.0038,
      thwackGain: 0.44,
      subStart: 120,
      subEnd: 42,
      subDur: 0.090,
      subGain: 0.76,
      kickDrive: 3.5,
      bodyFreq: 470,
      bodyQ: 0.82,
      bodyDur: 0.16,
      bodyGain: 0.64,
      bodyDrive: 4.0,
      roarFreq: 940,
      roarQ: 0.8,
      roarDur: 0.14,
      roarGain: 0.30,
      barkFreq: 3750,
      barkQ: 0.95,
      barkDur: 0.026,
      barkGain: 0.50,
      mechDelay: 0.020,
      mechNoiseFreq: 2950,
      mechNoiseQ: 1.9,
      mechNoiseDur: 0.020,
      mechNoiseGain: 0.15,
      mechToneStart: 2850,
      mechToneEnd: 1550,
      mechToneDur: 0.026,
      mechToneGain: 0.13,
      hasBoltSlam: true,
      boltSlamFreq: 370,
      boltSlamEnd: 165,
      boltSlamGain: 0.14,
      hasBeltRattle: true,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.056,
      reverbDelay2: 0.138,
      reverbFreq: 1220,
      reverbDur: 0.26,
      reverbGain: 0.16
    },
    minigun: {
      key: 'minigun',
      label: 'M134 Vulcan Rotary Minigun (High-Speed Brrrrt + 420 Hz Motor Whine)',
      isMinigun: true,
      snapFreq: 3800,
      snapShelfGain: 4.8,
      snapDur: 0.008,
      snapGain: 0.56,
      thwackStart: 2200,
      thwackEnd: 180,
      thwackDur: 0.0028,
      thwackGain: 0.38,
      subStart: 138,
      subEnd: 56,
      subDur: 0.044,
      subGain: 0.62,
      kickDrive: 3.6,
      bodyFreq: 420,
      bodyQ: 0.95,
      bodyDur: 0.058,
      bodyGain: 0.54,
      bodyDrive: 3.8,
      roarFreq: 860,
      roarQ: 0.9,
      roarDur: 0.050,
      roarGain: 0.24,
      barkFreq: 3800,
      barkQ: 1.25,
      barkDur: 0.015,
      barkGain: 0.42,
      rotaryBurstFreq: 220,
      motorWhineFreq: 420,
      mechDelay: 0.012,
      mechNoiseFreq: 3400,
      mechNoiseQ: 2.2,
      mechNoiseDur: 0.012,
      mechNoiseGain: 0.12,
      mechToneStart: 3100,
      mechToneEnd: 1800,
      mechToneDur: 0.014,
      mechToneGain: 0.09,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.032,
      reverbDelay2: 0.072,
      reverbFreq: 1350,
      reverbDur: 0.10,
      reverbGain: 0.09
    },
    sniper: {
      key: 'sniper',
      label: 'High-Caliber Sniper Rifle (6800 Hz Whip-Crack + 88->28 Hz Boom + Valley Echo)',
      snapFreq: 6800,
      snapShelfGain: 6.0,
      snapDur: 0.016,
      snapGain: 0.78,
      thwackStart: 3400,
      thwackEnd: 160,
      thwackDur: 0.0045,
      thwackGain: 0.50,
      subStart: 88,
      subEnd: 28,
      subDur: 0.22,
      subGain: 0.92,
      kickDrive: 3.8,
      bodyFreq: 360,
      bodyQ: 0.68,
      bodyDur: 0.26,
      bodyGain: 0.72,
      bodyDrive: 4.2,
      roarFreq: 920,
      roarQ: 0.75,
      roarDur: 0.24,
      roarGain: 0.36,
      barkFreq: 4600,
      barkQ: 0.9,
      barkDur: 0.032,
      barkGain: 0.56,
      mechDelay: 0.028,
      mechNoiseFreq: 2600,
      mechNoiseQ: 1.8,
      mechNoiseDur: 0.020,
      mechNoiseGain: 0.12,
      mechToneStart: 2500,
      mechToneEnd: 1200,
      mechToneDur: 0.028,
      mechToneGain: 0.10,
      hasBoltSlam: false,
      hasBoltCycle: true,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.075,
      reverbDelay2: 0.195,
      reverbFreq: 1050,
      reverbDur: 0.42,
      reverbGain: 0.24
    },
    rail: {
      key: 'rail',
      label: 'Electromagnetic Railgun (2400->140 Hz ZAP-CRACK + 7200 Hz Plasma + Coil Hum)',
      isRailgun: true,
      snapFreq: 7200,
      snapShelfGain: 6.5,
      snapDur: 0.018,
      snapGain: 0.74,
      thwackStart: 3800,
      thwackEnd: 240,
      thwackDur: 0.004,
      thwackGain: 0.46,
      subStart: 102,
      subEnd: 32,
      subDur: 0.14,
      subGain: 0.76,
      kickDrive: 3.6,
      bodyFreq: 640,
      bodyQ: 1.1,
      bodyDur: 0.15,
      bodyGain: 0.46,
      bodyDrive: 3.4,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      barkFreq: 5200,
      barkQ: 1.2,
      barkDur: 0.026,
      barkGain: 0.52,
      chirpStart: 2400,
      chirpEnd: 140,
      chirpDur: 0.075,
      humDur: 0.34,
      mechDelay: 0.020,
      mechNoiseFreq: 3600,
      mechNoiseQ: 2.2,
      mechNoiseDur: 0.016,
      mechNoiseGain: 0.10,
      mechToneStart: 3200,
      mechToneEnd: 1900,
      mechToneDur: 0.022,
      mechToneGain: 0.08,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.065,
      reverbDelay2: 0.165,
      reverbFreq: 1450,
      reverbDur: 0.34,
      reverbGain: 0.18
    },
    rocket: {
      key: 'rocket',
      label: 'Rocket Launcher (110->38 Hz Propellant Pop + 450->1600->600 Hz Jet Whoosh)',
      isRocket: true,
      snapFreq: 2800,
      snapShelfGain: 3.5,
      snapDur: 0.016,
      snapGain: 0.36,
      thwackStart: 1200,
      thwackEnd: 110,
      thwackDur: 0.005,
      thwackGain: 0.32,
      subStart: 110,
      subEnd: 38,
      subDur: 0.15,
      subGain: 0.84,
      kickDrive: 3.4,
      bodyFreq: 310,
      bodyQ: 0.65,
      bodyDur: 0.18,
      bodyGain: 0.48,
      bodyDrive: 3.6,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      barkFreq: 1900,
      barkQ: 0.85,
      barkDur: 0.028,
      barkGain: 0.24,
      whooshDelay: 0.018,
      whooshDur: 0.42,
      whooshStartFreq: 450,
      whooshPeakFreq: 1600,
      whooshEndFreq: 600,
      whooshGain: 0.68,
      hasLockBeep: false,
      mechDelay: 0.022,
      mechNoiseFreq: 1800,
      mechNoiseQ: 1.6,
      mechNoiseDur: 0.018,
      mechNoiseGain: 0.08,
      mechToneStart: 1400,
      mechToneEnd: 700,
      mechToneDur: 0.022,
      mechToneGain: 0.06,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.080,
      reverbDelay2: 0.195,
      reverbFreq: 760,
      reverbDur: 0.36,
      reverbGain: 0.16
    },
    grenade: {
      key: 'grenade',
      label: 'Grenade Launcher (Hollow Metallic THOOMP! 185->68 Hz + 420 Hz Tube Knock)',
      isGrenade: true,
      snapFreq: 2600,
      snapShelfGain: 2.5,
      snapDur: 0.012,
      snapGain: 0.24,
      thwackStart: 950,
      thwackEnd: 140,
      thwackDur: 0.004,
      thwackGain: 0.28,
      subStart: 185,
      subEnd: 68,
      subDur: 0.115,
      subGain: 0.82,
      kickDrive: 2.8,
      bodyFreq: 240,
      bodyQ: 1.6,
      bodyDur: 0.095,
      bodyGain: 0.56,
      bodyDrive: 2.6,
      roarFreq: 0,
      roarQ: 0.75,
      roarDur: 0,
      roarGain: 0,
      barkFreq: 1850,
      barkQ: 1.1,
      barkDur: 0.018,
      barkGain: 0.18,
      tubeStart: 185,
      tubeEnd: 68,
      knockFreq: 420,
      gasDur: 0.090,
      mechDelay: 0.020,
      mechNoiseFreq: 2100,
      mechNoiseQ: 2.0,
      mechNoiseDur: 0.015,
      mechNoiseGain: 0.10,
      mechToneStart: 1800,
      mechToneEnd: 920,
      mechToneDur: 0.020,
      mechToneGain: 0.09,
      hasBoltSlam: false,
      hasPumpRack: false,
      cannonRing: false,
      reverbDelay1: 0.044,
      reverbDelay2: 0.105,
      reverbFreq: 680,
      reverbDur: 0.18,
      reverbGain: 0.12
    }
  };

  // Per-weapon parametric overrides for all distinct Ammu-Nation variants
  const WEAPON_OVERRIDES = {
    dual_pistols: {
      base: 'pistol',
      label: 'Dual 9mm Pistols (Alternating Pitch Snap)',
      isDualAlternating: true,
      bodyDur: 0.074,
      reverbDur: 0.11
    },
    revolver: {
      base: 'revolver',
      label: '.44 Magnum Revolver (Heavy Barrel Bark + Cylinder Ping)',
      hasHammerPing: true
    },
    deagle: {
      base: 'revolver',
      label: 'Desert Eagle .50 AE (Deep Semi-Auto Hand-Cannon + Heavy Slide)',
      pitchScale: 0.90,
      punchScale: 1.08,
      bodyDrive: 4.3,
      bodyDur: 0.155,
      hasHammerPing: false,
      hasBoltSlam: true,
      boltSlamFreq: 350,
      boltSlamEnd: 160,
      boltSlamGain: 0.15
    },
    golden_revolver: {
      base: 'revolver',
      label: 'Golden Revolver (Heavy Hand-Cannon + Shimmering Gold Ring)',
      pitchScale: 0.94,
      punchScale: 1.12,
      bodyDrive: 4.4,
      hasHammerPing: true,
      cannonRing: true,
      reverbDur: 0.34,
      reverbGain: 0.20
    },
    mp5: {
      base: 'smg',
      label: 'MP5 Tactical SMG (Controlled 9mm Mid-Snap)',
      pitchScale: 1.08,
      bodyFreq: 980,
      bodyDur: 0.046,
      barkFreq: 3400,
      reverbDur: 0.085
    },
    p90: {
      base: 'smg',
      label: 'FN P90 PDW (Crisp 5.7mm High-Velocity Tactical Snap)',
      pitchScale: 1.08,
      snapFreq: 6100,
      bodyFreq: 1080,
      bodyDur: 0.042,
      barkFreq: 3950,
      mechDelay: 0.011
    },
    tommy: {
      base: 'smg',
      label: 'Tommy Gun (.45 ACP Heavy Deep Chug)',
      pitchScale: 0.78,
      subStart: 145,
      subEnd: 62,
      subDur: 0.052,
      subGain: 0.60,
      bodyFreq: 680,
      bodyQ: 0.95,
      bodyDur: 0.068,
      bodyGain: 0.54,
      bodyDrive: 3.4,
      barkFreq: 2650,
      mechDelay: 0.018,
      reverbDur: 0.115
    },
    vector: {
      base: 'smg',
      label: 'KRISS Vector (Ultra-Crisp High-Pitch Buzz-Snap)',
      pitchScale: 1.22,
      snapFreq: 6300,
      snapDur: 0.0055,
      subDur: 0.024,
      bodyFreq: 1260,
      bodyDur: 0.036,
      barkFreq: 4200,
      barkDur: 0.011,
      mechDelay: 0.010,
      reverbDur: 0.058
    },
    sawed_off: {
      base: 'shotgun',
      label: 'Sawed-Off Double Barrel (Raw Wide 220 Hz Blast)',
      pitchScale: 0.92,
      punchScale: 1.10,
      subStart: 98,
      subEnd: 28,
      subDur: 0.19,
      subGain: 0.92,
      bodyFreq: 220,
      bodyQ: 0.48,
      bodyDur: 0.31,
      bodyGain: 0.76,
      bodyDrive: 4.6,
      roarFreq: 660,
      roarGain: 0.52,
      hasPumpRack: false,
      reverbDur: 0.36,
      reverbGain: 0.21
    },
    spas12: {
      base: 'shotgun',
      label: 'SPAS-12 Combat Shotgun (Fast Semi-Auto Blast + Heavy Bolt Clank)',
      pitchScale: 1.04,
      bodyDur: 0.23,
      roarDur: 0.22,
      hasPumpRack: false,
      hasBoltSlam: true,
      boltSlamFreq: 380,
      boltSlamEnd: 165,
      boltSlamGain: 0.18,
      mechDelay: 0.026,
      mechNoiseFreq: 2550,
      mechNoiseGain: 0.16,
      mechToneStart: 2300,
      mechToneEnd: 1120,
      mechToneGain: 0.14,
      reverbDur: 0.29
    },
    aa12: {
      base: 'shotgun',
      label: 'AA-12 Auto Shotgun (Punchy Full-Auto Drum Blast + Heavy Bolt)',
      pitchScale: 0.94,
      subDur: 0.13,
      bodyFreq: 310,
      bodyDur: 0.19,
      roarDur: 0.18,
      hasPumpRack: false,
      hasBoltSlam: true,
      boltSlamFreq: 340,
      boltSlamEnd: 145,
      boltSlamGain: 0.17,
      mechDelay: 0.022,
      mechNoiseFreq: 2350,
      mechNoiseGain: 0.15,
      reverbDur: 0.24
    },
    dragons_breath: {
      base: 'shotgun',
      label: "Dragon's Breath 12-Gauge (Shotgun Boom + Crackling Fiery Flame-Whoosh Tail)",
      hasPumpRack: true,
      hasFlameTail: true,
      flameStartFreq: 650,
      flameEndFreq: 1800,
      flameDur: 0.30,
      flameGain: 0.44
    },
    famas: {
      base: 'rifle',
      label: 'FAMAS Bullpup (Snappy High-ROF 5.56 Burst Crack)',
      pitchScale: 1.14,
      subDur: 0.058,
      bodyFreq: 620,
      bodyDur: 0.105,
      barkFreq: 4550,
      mechDelay: 0.018,
      reverbDur: 0.20
    },
    scar: {
      base: 'ak47',
      label: 'SCAR-H 7.62 NATO (Heavy Tactical Battle Rifle Bark)',
      pitchScale: 0.93,
      punchScale: 1.06,
      snapFreq: 5600,
      bodyFreq: 410,
      bodyDur: 0.16,
      mechDelay: 0.024,
      boltSlamFreq: 345
    },
    aug: {
      base: 'rifle',
      label: 'Steyr AUG (Clean Tight Bullpup 5.56 Tactical Snap)',
      pitchScale: 1.06,
      bodyFreq: 590,
      bodyDur: 0.125,
      barkFreq: 4450,
      mechDelay: 0.022,
      reverbDur: 0.22
    },
    sniper_bolt: {
      base: 'sniper',
      label: 'Bolt-Action Sniper (.308 Whip-Crack + Bolt Cycle CLACK-CLACK)',
      hasBoltCycle: true
    },
    dragunov: {
      base: 'sniper',
      label: 'SVD Dragunov (Semi-Auto 7.62x54R Marksman Crack + Heavy Bolt)',
      pitchScale: 1.05,
      subDur: 0.17,
      bodyDur: 0.21,
      hasBoltCycle: false,
      hasBoltSlam: true,
      boltSlamFreq: 340,
      boltSlamEnd: 150,
      boltSlamGain: 0.17,
      reverbDur: 0.36
    },
    awm: {
      base: 'sniper',
      label: 'AWM .338 Lapua Magnum (Thunderous Crack-Boom + Bolt Cycle CLACK-CLACK)',
      pitchScale: 0.90,
      punchScale: 1.08,
      bodyDrive: 4.4,
      hasBoltCycle: true,
      reverbDur: 0.45,
      reverbGain: 0.26
    },
    barrett50: {
      base: 'sniper',
      label: 'Barrett M82 .50 BMG (Earth-Shaking Anti-Materiel Cannon + 0.48s Seismic Echo)',
      pitchScale: 0.88,
      punchScale: 1.15,
      snapFreq: 6400,
      subStart: 78,
      subEnd: 24,
      subDur: 0.28,
      subGain: 0.98,
      kickDrive: 4.4,
      bodyFreq: 290,
      bodyQ: 0.58,
      bodyDur: 0.34,
      bodyGain: 0.80,
      bodyDrive: 4.8,
      roarFreq: 760,
      roarDur: 0.30,
      roarGain: 0.44,
      hasBoltCycle: false,
      hasBoltSlam: true,
      boltSlamFreq: 240,
      boltSlamEnd: 95,
      boltSlamGain: 0.22,
      reverbDelay1: 0.082,
      reverbDelay2: 0.215,
      reverbFreq: 920,
      reverbDur: 0.48,
      reverbGain: 0.28
    },
    stinger: {
      base: 'rocket',
      label: 'FIM-92 Stinger (2-Chirp Lock-On BEEP-BEEP + Heat-Seeker Whoosh)',
      pitchScale: 1.08,
      hasLockBeep: true,
      whooshDelay: 0.085,
      whooshDur: 0.40,
      whooshPeakFreq: 1850
    },
    quad_launcher: {
      base: 'rocket',
      label: 'Quad Rocket Launcher (Punchy Fast Salvo Launch Whoosh)',
      pitchScale: 1.12,
      subDur: 0.11,
      whooshDelay: 0.012,
      whooshDur: 0.26,
      whooshStartFreq: 520,
      whooshPeakFreq: 1750,
      whooshEndFreq: 680,
      reverbDur: 0.26
    },
    cluster_rpg: {
      base: 'rocket',
      label: 'Cluster RPG (Heavy Multi-Warhead Ignition Boom + Deep Roaring Whoosh)',
      pitchScale: 0.86,
      punchScale: 1.10,
      subStart: 96,
      subEnd: 30,
      subDur: 0.19,
      subGain: 0.92,
      whooshDelay: 0.020,
      whooshDur: 0.46,
      whooshStartFreq: 380,
      whooshPeakFreq: 1450,
      whooshEndFreq: 500,
      whooshGain: 0.74,
      reverbDur: 0.42
    }
  };

  function resolveEngineProfile(vehicleType, isSeaplane) {
    const t = typeof vehicleType === 'string' ? vehicleType.toLowerCase() : '';
    if (t === 'heli' || t === 'helicopter' || t === 'chopper' || t === 'maverick' || t === 'buzzard') {
      return ENGINE_PROFILES.heli;
    }
    if (t === 'cropduster' || t === 'duster' || t === 'biplane' || t === 'bushplane') {
      return ENGINE_PROFILES.cropduster;
    }
    if (isSeaplane || t === 'seaplane' || t === 'skimmer' || t === 'plane') {
      return ENGINE_PROFILES.seaplane;
    }
    if (t === 'airboat' || t === 'swampboat' || t === 'fanboat') {
      return ENGINE_PROFILES.airboat;
    }
    if (t === 'jetski' || t === 'seashark' || t === 'pwc' || t === 'waverunner') {
      return ENGINE_PROFILES.jetski;
    }
    if (t === 'boat' || t === 'speedboat' || t === 'skiff' || t === 'watercraft') {
      return ENGINE_PROFILES.boat;
    }
    if (t === 'dirtbike' || t === 'motocross' || t === 'sanchez' || t === 'bike' || t === 'moto' || t === 'motorcycle') {
      return ENGINE_PROFILES.dirtbike;
    }
    if (t === 'supercar' || t === 'exotic' || t === 'ferrari' || t === 'lamborghini' || t === 'zorruso') {
      return ENGINE_PROFILES.supercar;
    }
    if (t === 'porsche') return ENGINE_PROFILES.porsche;
    if (t === 'coupe' || t === 'muscle' || t === 'sports') return ENGINE_PROFILES.coupe;
    if (t === 'fortuner' || t === 'crawler' || t === 'dubsta') return ENGINE_PROFILES.suv;
    if (t === 'police' || t === 'cruiser' || t === 'interceptor') return ENGINE_PROFILES.police;
    if (t === 'icecream' || t === 'stepvan') return ENGINE_PROFILES.icecream;
    if (
      t === 'heavy' ||
      t === 'pickup' ||
      t === 'van' ||
      t === 'swat' ||
      t === 'ambulance' ||
      t === 'truck' ||
      t === 'catering' ||
      t === 'suv' ||
      t === 'semitruck' ||
      t === 'bus'
    ) {
      return ENGINE_PROFILES.heavy;
    }
    if (t === 'swift' || t === 'corolla') return ENGINE_PROFILES.sedan;
    return ENGINE_PROFILES.sedan;
  }

  function resolveWeaponProfile(weaponId) {
    const id = typeof weaponId === 'string' ? weaponId.toLowerCase() : '';
    if (WEAPON_OVERRIDES[id]) {
      const ov = WEAPON_OVERRIDES[id];
      const base = WEAPON_PROFILES[ov.base] || WEAPON_PROFILES.pistol;
      return Object.assign({}, base, ov, { key: id });
    }
    if (id === 'silenced_pistol' || id === 'silenced' || id === 'suppressed') {
      return WEAPON_PROFILES.silenced;
    }
    if (id === 'ak47' || id === 'ak') return WEAPON_PROFILES.ak47;
    if (id === 'm249' || id === 'lmg' || id === 'saw') return WEAPON_PROFILES.lmg;
    if (id === 'minigun' || id === 'vulcan' || id === 'gatling') return WEAPON_PROFILES.minigun;
    if (id === 'rail_sniper' || id === 'railgun' || id === 'rail') return WEAPON_PROFILES.rail;
    if (id === 'rpg7' || id === 'rpg' || id === 'rocket' || id === 'launcher') {
      return WEAPON_PROFILES.rocket;
    }
    if (id === 'grenade_launcher' || id === 'grenade' || id === 'gl' || id === 'm79') {
      return WEAPON_PROFILES.grenade;
    }
    if (id === 'sniper') return WEAPON_PROFILES.sniper;
    if (id === 'shotgun') return WEAPON_PROFILES.shotgun;
    if (id === 'smg' || id === 'microsmg' || id === 'micro_smg' || id === 'uzi') {
      return WEAPON_PROFILES.smg;
    }
    if (id === 'rifle' || id === 'carbine' || id === 'assault' || id === 'ar') {
      return WEAPON_PROFILES.rifle;
    }
    if (
      id === 'golden' ||
      id === 'goldengun' ||
      id === 'golden_gun' ||
      id === 'cannon'
    ) {
      return WEAPON_PROFILES.golden;
    }
    return WEAPON_PROFILES.pistol;
  }

  function getSoftClipCurve(amount) {
    const k = Math.max(0.5, typeof amount === 'number' && isFinite(amount) ? amount : 2.5);
    const key = k.toFixed(2);
    if (cachedShaperCurves[key]) return cachedShaperCurves[key];
    const samples = 512;
    const curve = new Float32Array(samples);
    const norm = Math.tanh(k) || 1;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(k * x) / norm;
    }
    cachedShaperCurves[key] = curve;
    return curve;
  }

  function safeSetTarget(param, val, now, tau) {
    if (!param || typeof val !== 'number' || !isFinite(val)) return;
    if (typeof now !== 'number' || !isFinite(now)) return;
    if (typeof tau !== 'number' || !isFinite(tau) || tau <= 0) return;
    param.setTargetAtTime(val, now, tau);
  }

  function getMasterBus(c) {
    if (!c) return null;
    if (masterGain && masterFilter && masterCompressor) return masterGain;
    try {
      masterGain = c.createGain();
      masterGain.gain.setValueAtTime(muted ? 0 : MASTER_HEADROOM, c.currentTime);
      masterFilter = c.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.setValueAtTime(slowMoActive ? MASTER_SLOWMO_CUTOFF : MASTER_WARM_CUTOFF, c.currentTime);
      masterFilter.Q.setValueAtTime(0.7, c.currentTime);
      masterCompressor = c.createDynamicsCompressor();
      masterCompressor.threshold.setValueAtTime(-6, c.currentTime);
      masterCompressor.knee.setValueAtTime(14, c.currentTime);
      masterCompressor.ratio.setValueAtTime(3, c.currentTime);
      masterCompressor.attack.setValueAtTime(0.012, c.currentTime);
      masterCompressor.release.setValueAtTime(0.085, c.currentTime);
      masterGain.connect(masterFilter);
      masterFilter.connect(masterCompressor);
      masterCompressor.connect(c.destination);
      return masterGain;
    } catch (_) {
      return c.destination;
    }
  }

  function createVoiceBus(c, totalDurationSec, gainScale, onCleanup) {
    if (activeVoices >= MAX_ACTIVE_VOICES) {
      if (typeof onCleanup === 'function') {
        try {
          onCleanup();
        } catch (_) {}
      }
      return { bus: null, cleanup: () => {}, capped: true };
    }
    const master = getMasterBus(c);
    const voiceBus = c.createGain();
    const g = typeof gainScale === 'number' && isFinite(gainScale) ? Math.max(0.001, gainScale) : 1.0;
    voiceBus.gain.setValueAtTime(g, c.currentTime);
    voiceBus.connect(master);
    activeVoices++;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      activeVoices = Math.max(0, activeVoices - 1);
      try {
        voiceBus.disconnect();
      } catch (_) {}
      if (typeof onCleanup === 'function') {
        try {
          onCleanup();
        } catch (_) {}
      }
    };
    const safeDur = typeof totalDurationSec === 'number' && isFinite(totalDurationSec) ? Math.max(0.02, totalDurationSec) : 0.1;
    const delayMs = Math.max(40, Math.ceil((safeDur + 0.08) * 1000));
    setTimeout(cleanup, delayMs);
    return { bus: voiceBus, cleanup };
  }

  function getNoiseBuffer(c) {
    if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === c.sampleRate) {
      return cachedNoiseBuffer;
    }
    const len = Math.max(1, Math.floor(c.sampleRate * 1.0));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    cachedNoiseBuffer = buf;
    return cachedNoiseBuffer;
  }

  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function bindVisibilityHandler() {
    if (visibilityBound) return;
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        silenceEngine();
        stopMusicScheduler();
      } else if (unlocked && !muted) {
        if (ctx && ctx.state !== 'running') {
          try {
            ctx.resume().then(() => {
              if (!document.hidden && !muted && musicTimer === null && getCurrentStation().id !== 'off') {
                ensureMusicBus(ctx);
                startMusicScheduler();
              }
            }).catch(() => {});
          } catch (_) {}
        } else if (ctx && ctx.state === 'running' && musicTimer === null && getCurrentStation().id !== 'off') {
          ensureMusicBus(ctx);
          startMusicScheduler();
        }
      }
    });
  }

  function bindGestureResume() {
    bindVisibilityHandler();
    if (gestureResumeBound) return;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    gestureResumeBound = true;
    const resumeOnGesture = () => {
      unlocked = true;
      if (muted) return;
      if (!ctx) {
        ensureCtx();
      }
      if (ctx && ctx.state !== 'running') {
        try {
          ctx.resume().then(() => {
            if (!muted && musicTimer === null) {
              ensureMusicBus(ctx);
              updateMusicGain(0.18);
              startMusicScheduler();
            }
          }).catch(() => {});
        } catch (_) {}
      } else if (ctx && ctx.state === 'running' && musicTimer === null) {
        ensureMusicBus(ctx);
        updateMusicGain(0.18);
        startMusicScheduler();
      }
    };
    try {
      window.addEventListener('pointerdown', resumeOnGesture, { passive: true });
      window.addEventListener('touchstart', resumeOnGesture, { passive: true });
      window.addEventListener('keydown', resumeOnGesture, { passive: true });
    } catch (_) {
      try {
        window.addEventListener('pointerdown', resumeOnGesture, false);
        window.addEventListener('touchstart', resumeOnGesture, false);
        window.addEventListener('keydown', resumeOnGesture, false);
      } catch (__) {}
    }
  }

  function ensureCtx() {
    if (muted) return null;
    try {
      bindGestureResume();
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          ctx = new AC();
          // Pre-allocate shared white-noise buffer once on init (zero per-shot allocation)
          getNoiseBuffer(ctx);
        }
      }
      if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch (_) {
      return null;
    }
  }

  function silenceEngine() {
    if (engineSilenced) return;
    engineSilenced = true;
    if (!engineNodes || !ctx) return;
    try {
      const now = ctx.currentTime;
      lastCarGear = 0;
      lastEngineSpeed = 0;
      engineNodes.outGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.outGain.gain, 0, now, 0.035);
      engineNodes.tireGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.tireGain.gain, 0, now, 0.045);
      engineNodes.turboGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.turboGain.gain, 0, now, 0.04);
      engineNodes.propLfoGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.propLfoGain.gain, 0, now, 0.035);
      engineNodes.lopeAmGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.lopeAmGain.gain, 0, now, 0.035);
      engineNodes.lopeFmGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.lopeFmGain.gain, 0, now, 0.035);
      engineNodes.clatterGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.clatterGain.gain, 0, now, 0.035);
      engineNodes.propWashGain.gain.cancelScheduledValues(now);
      safeSetTarget(engineNodes.propWashGain.gain, 0, now, 0.04);
    } catch (_) {
      // Ignore if AudioContext is closed or suspended
    }
  }

  function initEngineNodes(c) {
    if (engineNodes) return engineNodes;
    try {
      const now = c.currentTime;
      const bus = getMasterBus(c);
      const noiseBuf = getNoiseBuffer(c);

      // 1. Five-voice firing-order harmonic bank: sub (0.5x), fundamental (1x), harmonic (1.5x/2x), overtone (2x), upper (2.5x)
      const subOsc = c.createOscillator();
      const fundOsc = c.createOscillator();
      const harmOsc = c.createOscillator();
      const overtoneOsc = c.createOscillator();
      const upperOsc = c.createOscillator();

      subOsc.type = 'sine';
      fundOsc.type = 'triangle';
      harmOsc.type = 'sine';
      overtoneOsc.type = 'sine';
      upperOsc.type = 'sine';

      subOsc.frequency.setValueAtTime(27, now);
      fundOsc.frequency.setValueAtTime(54, now);
      harmOsc.frequency.setValueAtTime(108, now);
      overtoneOsc.frequency.setValueAtTime(81, now);
      upperOsc.frequency.setValueAtTime(135, now);

      const subGain = c.createGain();
      const fundGain = c.createGain();
      const harmGain = c.createGain();
      const overtoneGain = c.createGain();
      const upperGain = c.createGain();

      subGain.gain.setValueAtTime(0.32, now);
      fundGain.gain.setValueAtTime(0.45, now);
      harmGain.gain.setValueAtTime(0.22, now);
      overtoneGain.gain.setValueAtTime(0.08, now);
      upperGain.gain.setValueAtTime(0, now);

      // Combustion micro-FM LFO
      const engineModOsc = c.createOscillator();
      const engineModGain = c.createGain();
      engineModOsc.type = 'sine';
      engineModOsc.frequency.setValueAtTime(18, now);
      engineModGain.gain.setValueAtTime(0.8, now);

      engineModOsc.connect(engineModGain);
      engineModGain.connect(fundOsc.frequency);
      engineModGain.connect(harmOsc.frequency);

      // Dedicated asymmetric AM + FM lope modulator (American Muscle V8 burble & step-van chug)
      const lopeOsc = c.createOscillator();
      const lopeAmGain = c.createGain();
      const lopeFmGain = c.createGain();
      lopeOsc.type = 'sawtooth';
      lopeOsc.frequency.setValueAtTime(20, now);
      lopeAmGain.gain.setValueAtTime(0, now);
      lopeFmGain.gain.setValueAtTime(0, now);

      lopeOsc.connect(lopeAmGain);
      lopeOsc.connect(lopeFmGain);
      lopeFmGain.connect(fundOsc.frequency);
      lopeFmGain.connect(subOsc.frequency);

      // 2. Pre-drive gain -> analog tanh WaveShaperNode (curve swaps per vehicle archetype)
      const driveGain = c.createGain();
      driveGain.gain.setValueAtTime(0.9, now);

      const waveShaper = c.createWaveShaper();
      waveShaper.curve = getSoftClipCurve(1.4);
      waveShaper.oversample = '2x';

      subOsc.connect(subGain);
      fundOsc.connect(fundGain);
      harmOsc.connect(harmGain);
      overtoneOsc.connect(overtoneGain);
      upperOsc.connect(upperGain);

      subGain.connect(driveGain);
      fundGain.connect(driveGain);
      harmGain.connect(driveGain);
      overtoneGain.connect(driveGain);
      upperGain.connect(driveGain);
      driveGain.connect(waveShaper);

      // 3. Dual formant filters: resonant exhaust lowpass + vocal intake/box bandpass
      const exhaustFilter = c.createBiquadFilter();
      exhaustFilter.type = 'lowpass';
      exhaustFilter.frequency.setValueAtTime(280, now);
      exhaustFilter.Q.setValueAtTime(1.1, now);

      const exhaustGain = c.createGain();
      exhaustGain.gain.setValueAtTime(0.6, now);

      const intakeFilter = c.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.setValueAtTime(480, now);
      intakeFilter.Q.setValueAtTime(1.2, now);

      const intakeGain = c.createGain();
      intakeGain.gain.setValueAtTime(0.08, now);

      waveShaper.connect(exhaustFilter);
      exhaustFilter.connect(exhaustGain);

      waveShaper.connect(intakeFilter);
      intakeFilter.connect(intakeGain);

      // Shared AM VCA (driven by V8 lopeAmGain or seaplane propLfoGain around unity gain 1.0)
      const lopeVca = c.createGain();
      lopeVca.gain.setValueAtTime(1.0, now);
      lopeAmGain.connect(lopeVca.gain);

      const propLfo = c.createOscillator();
      const propLfoGain = c.createGain();
      propLfo.type = 'sine';
      propLfo.frequency.setValueAtTime(22, now);
      propLfoGain.gain.setValueAtTime(0, now);
      propLfo.connect(propLfoGain);
      propLfoGain.connect(lopeVca.gain);

      exhaustGain.connect(lopeVca);
      intakeGain.connect(lopeVca);

      // Warm musical lowpass ceiling (<= 1050 Hz) preventing any harsh high-frequency buzz
      const engineCeilingFilter = c.createBiquadFilter();
      engineCeilingFilter.type = 'lowpass';
      engineCeilingFilter.frequency.setValueAtTime(1050, now);
      engineCeilingFilter.Q.setValueAtTime(0.7, now);

      lopeVca.connect(engineCeilingFilter);

      // 4. Police supercharger whine / diesel turbo spool whistle (clean sine tracking RPM)
      const turboOsc = c.createOscillator();
      const turboFilter = c.createBiquadFilter();
      const turboGain = c.createGain();
      turboOsc.type = 'sine';
      turboOsc.frequency.setValueAtTime(620, now);
      turboFilter.type = 'bandpass';
      turboFilter.frequency.setValueAtTime(620, now);
      turboFilter.Q.setValueAtTime(1.6, now);
      turboGain.gain.setValueAtTime(0, now);

      turboOsc.connect(turboFilter);
      turboFilter.connect(turboGain);

      // 5. Rhythmic diesel injector clatter layer (bandpassed noise pulse-modulated at firing rate)
      const clatterSource = c.createBufferSource();
      clatterSource.buffer = noiseBuf;
      clatterSource.loop = true;

      const clatterFilter = c.createBiquadFilter();
      clatterFilter.type = 'bandpass';
      clatterFilter.frequency.setValueAtTime(840, now);
      clatterFilter.Q.setValueAtTime(1.8, now);

      const clatterPulseVca = c.createGain();
      clatterPulseVca.gain.setValueAtTime(0.5, now);

      const clatterLfo = c.createOscillator();
      const clatterLfoDepth = c.createGain();
      clatterLfo.type = 'square';
      clatterLfo.frequency.setValueAtTime(34, now);
      clatterLfoDepth.gain.setValueAtTime(0.48, now);
      clatterLfo.connect(clatterLfoDepth);
      clatterLfoDepth.connect(clatterPulseVca.gain);

      const clatterGain = c.createGain();
      clatterGain.gain.setValueAtTime(0, now);

      clatterSource.connect(clatterFilter);
      clatterFilter.connect(clatterPulseVca);
      clatterPulseVca.connect(clatterGain);

      // 6. Seaplane bandpassed prop-wash air whoosh (320 -> 1050 Hz)
      const propWashSource = c.createBufferSource();
      propWashSource.buffer = noiseBuf;
      propWashSource.loop = true;

      const propWashFilter = c.createBiquadFilter();
      propWashFilter.type = 'bandpass';
      propWashFilter.frequency.setValueAtTime(420, now);
      propWashFilter.Q.setValueAtTime(1.1, now);

      const propWashGain = c.createGain();
      propWashGain.gain.setValueAtTime(0, now);

      propWashSource.connect(propWashFilter);
      propWashFilter.connect(propWashGain);

      // Engine output gain summing all vehicle layers
      const outGain = c.createGain();
      outGain.gain.setValueAtTime(0, now);

      engineCeilingFilter.connect(outGain);
      turboGain.connect(outGain);
      clatterGain.connect(outGain);
      propWashGain.connect(outGain);
      outGain.connect(bus);

      // 7. Asphalt tire-roll noise layer (soft lowpass < 210 Hz scaling above 35 u/s)
      const tireSource = c.createBufferSource();
      tireSource.buffer = noiseBuf;
      tireSource.loop = true;

      const tireFilter = c.createBiquadFilter();
      tireFilter.type = 'lowpass';
      tireFilter.frequency.setValueAtTime(155, now);
      tireFilter.Q.setValueAtTime(0.7, now);

      const tireGain = c.createGain();
      tireGain.gain.setValueAtTime(0, now);

      tireSource.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(bus);

      // Start all continuous engine oscillators and noise beds once
      subOsc.start(now);
      fundOsc.start(now);
      harmOsc.start(now);
      overtoneOsc.start(now);
      upperOsc.start(now);
      engineModOsc.start(now);
      lopeOsc.start(now);
      turboOsc.start(now);
      propLfo.start(now);
      clatterLfo.start(now);
      clatterSource.start(now);
      propWashSource.start(now);
      tireSource.start(now);

      engineNodes = {
        subOsc,
        fundOsc,
        harmOsc,
        overtoneOsc,
        upperOsc,
        subGain,
        fundGain,
        harmGain,
        overtoneGain,
        upperGain,
        engineModOsc,
        engineModGain,
        lopeOsc,
        lopeAmGain,
        lopeFmGain,
        lopeVca,
        driveGain,
        waveShaper,
        exhaustFilter,
        exhaustGain,
        intakeFilter,
        intakeGain,
        engineCeilingFilter,
        turboOsc,
        turboFilter,
        turboGain,
        clatterSource,
        clatterFilter,
        clatterPulseVca,
        clatterLfo,
        clatterLfoDepth,
        clatterGain,
        propWashSource,
        propWashFilter,
        propWashGain,
        outGain,
        propLfo,
        propLfoGain,
        tireSource,
        tireFilter,
        tireGain
      };
      return engineNodes;
    } catch (_) {
      return null;
    }
  }

  function playTone(freq, endFreq, duration, type, gainVal, delaySec, targetBus) {
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    try {
      const dly = delaySec || 0;
      const dur = Math.max(0.005, duration || 0.05);
      const start = c.currentTime + dly;
      const outBus = targetBus || createVoiceBus(c, dly + dur).bus;
      if (!outBus) return;
      if (!outBus) return;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
      gain.gain.setValueAtTime(Math.max(0.001, gainVal || 0.12), start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(outBus);
      osc.start(start);
      osc.stop(start + dur);
    } catch (_) {
      // Safe no-op if AudioContext is unavailable or locked
    }
  }

  function playNoise(duration, gainVal, filterFreq, filterType, delaySec, targetBus) {
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    try {
      const dly = delaySec || 0;
      const start = c.currentTime + dly;
      const dur = Math.max(0.005, duration || 0.05);
      const outBus = targetBus || createVoiceBus(c, dly + dur).bus;
      const src = c.createBufferSource();
      src.buffer = getNoiseBuffer(c);
      src.loop = dur > 1.0;

      const filter = c.createBiquadFilter();
      filter.type = filterType || (filterFreq ? 'highpass' : 'lowpass');
      filter.frequency.value = filterFreq || 900;

      const gain = c.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, gainVal || 0.15), start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(outBus);

      const maxOffset = Math.max(0, 1.0 - dur);
      const offset = maxOffset > 0.02 ? Math.random() * maxOffset : 0;
      src.start(start, offset, dur);
    } catch (_) {
      // Safe no-op if AudioContext is unavailable or locked
    }
  }

  function triggerUpshiftBark() {
    const t = nowMs();
    if (t - lastBackfireMs < 160) return;
    lastBackfireMs = t;
    // Warm, brief exotic V10 / flat-6 upshift exhaust bark (<= 900 Hz)
    playNoise(0.042, 0.075, 760, 'bandpass', 0);
    playNoise(0.055, 0.085, 420, 'lowpass', 0);
    playTone(155, 68, 0.052, 'triangle', 0.08, 0);
  }

  function estimateGunshotDuration(profile) {
    if (!profile) return 0.35;
    if (profile.isSilenced) {
      return Math.max(
        (profile.puffDur || 0.018) + 0.01,
        (profile.subDur || 0.018) + 0.01,
        (profile.mechDelay || 0.016) + Math.max(profile.mechNoiseDur || 0.011, profile.mechToneDur || 0.014) + 0.01
      );
    }
    if (profile.isRocket) {
      const launchOffset = profile.hasLockBeep ? 0.075 : 0;
      return launchOffset + (profile.whooshDelay || 0.018) + (profile.whooshDur || 0.42) + 0.03;
    }
    if (profile.isGrenade) {
      return Math.max(profile.subDur || 0.115, profile.gasDur || 0.09, 0.065) + 0.04;
    }
    return Math.max(
      (profile.snapDur || 0.012) + 0.01,
      (profile.thwackDur || 0.005) + 0.01,
      (profile.subDur || 0.06) + 0.02,
      (profile.bodyDur || 0.1) + 0.02,
      (profile.roarDur || 0) + 0.02,
      (profile.barkDur || 0.03) + 0.01,
      profile.isMinigun ? 0.095 : 0,
      profile.isRailgun ? (profile.humDur || 0.34) + 0.02 : 0,
      profile.hasFlameTail ? 0.025 + (profile.flameDur || 0.3) + 0.02 : 0,
      (profile.mechDelay || 0.025) + Math.max(profile.mechNoiseDur || 0.02, profile.mechToneDur || 0.025, profile.hasBoltSlam ? 0.045 : 0) + 0.01,
      profile.hasBeltRattle ? 0.07 : 0,
      profile.hasBoltCycle ? 0.43 : 0,
      profile.hasPumpRack ? 0.38 : 0,
      profile.cannonRing ? 0.34 : 0,
      (profile.reverbDelay2 || 0) + (profile.reverbDur || 0) + 0.02
    );
  }

  function synthesizeGunshot(c, profile, weaponCfg, voiceGainScale, onVoiceDone) {
    const now = c.currentTime;
    const totalDuration = estimateGunshotDuration(profile);
    const voice = createVoiceBus(c, totalDuration, voiceGainScale, onVoiceDone);
    const bus = voice.bus;
    if (!bus) return;
    const noiseBuf = getNoiseBuffer(c);

    // Parametric per-weapon pitch & punch multipliers (honoring optional weaponCfg.soundPitch / soundPunch)
    const cfgPitch =
      weaponCfg && typeof weaponCfg.soundPitch === 'number' && isFinite(weaponCfg.soundPitch)
        ? Math.max(0.5, Math.min(2.0, weaponCfg.soundPitch))
        : 1.0;
    const cfgPunch =
      weaponCfg && typeof weaponCfg.soundPunch === 'number' && isFinite(weaponCfg.soundPunch)
        ? Math.max(0.4, Math.min(1.8, weaponCfg.soundPunch))
        : 1.0;

    let altScale = 1.0;
    if (profile.isDualAlternating) {
      dualPistolAlt = 1 - dualPistolAlt;
      altScale = dualPistolAlt ? 1.07 : 0.94;
    }

    const pitchScale = (typeof profile.pitchScale === 'number' ? profile.pitchScale : 1.0) * cfgPitch * altScale;
    const punchScale = (typeof profile.punchScale === 'number' ? profile.punchScale : 1.0) * cfgPunch;

    // Subtle +/-4% per-shot pitch & filter randomization so rapid fire sounds organic
    const rPitch = (0.96 + Math.random() * 0.08) * pitchScale;
    const rFilter = (0.96 + Math.random() * 0.08) * pitchScale;
    const safeOffset = (dur) => {
      const maxOff = Math.max(0, 0.94 - dur);
      return maxOff > 0.02 ? Math.random() * maxOff : 0;
    };

    // =================================================================
    // SPECIALIZED ARCHETYPE: SILENCED / COVERT SUPPRESSOR (PFFFT / THWIP)
    // =================================================================
    if (profile.isSilenced) {
      try {
        // 1. Crisp pneumatic air puff: 1800 -> 650 Hz tight filtered puff (18ms)
        const puffDur = profile.puffDur || 0.018;
        const puffSrc = c.createBufferSource();
        puffSrc.buffer = noiseBuf;

        const puffBp = c.createBiquadFilter();
        puffBp.type = 'bandpass';
        const pStart = Math.max(400, Math.min(4800, (profile.puffStart || 1800) * rFilter));
        const pEnd = Math.max(220, Math.min(pStart, (profile.puffEnd || 650) * rFilter));
        puffBp.frequency.setValueAtTime(pStart, now);
        puffBp.frequency.exponentialRampToValueAtTime(pEnd, now + puffDur);
        puffBp.Q.setValueAtTime(profile.puffQ || 2.4, now);

        const puffGain = c.createGain();
        puffGain.gain.setValueAtTime(0.001, now);
        puffGain.gain.linearRampToValueAtTime(Math.max(0.001, (profile.puffGain || 0.42) * punchScale), now + 0.0012);
        puffGain.gain.exponentialRampToValueAtTime(0.001, now + puffDur);

        puffSrc.connect(puffBp);
        puffBp.connect(puffGain);
        puffGain.connect(bus);
        puffSrc.start(now, safeOffset(puffDur + 0.005), puffDur + 0.005);

        // 2. Soft high-air transient hiss + damped sub-thwip
        const airSrc = c.createBufferSource();
        airSrc.buffer = noiseBuf;
        const airHp = c.createBiquadFilter();
        airHp.type = 'highpass';
        airHp.frequency.setValueAtTime(Math.max(1800, (profile.snapFreq || 3400) * rFilter), now);
        const airGain = c.createGain();
        airGain.gain.setValueAtTime(0.001, now);
        airGain.gain.linearRampToValueAtTime(Math.max(0.001, (profile.snapGain || 0.16) * punchScale), now + 0.0008);
        airGain.gain.exponentialRampToValueAtTime(0.001, now + (profile.snapDur || 0.008));
        airSrc.connect(airHp);
        airHp.connect(airGain);
        airGain.connect(bus);
        airSrc.start(now, safeOffset(0.015), 0.014);

        const thwipOsc = c.createOscillator();
        const thwipGain = c.createGain();
        thwipOsc.type = 'triangle';
        thwipOsc.frequency.setValueAtTime(Math.max(50, (profile.subStart || 185) * rPitch), now);
        thwipOsc.frequency.exponentialRampToValueAtTime(Math.max(35, (profile.subEnd || 90) * rPitch), now + (profile.subDur || 0.018));
        thwipGain.gain.setValueAtTime(Math.max(0.001, (profile.subGain || 0.18) * punchScale), now);
        thwipGain.gain.exponentialRampToValueAtTime(0.001, now + (profile.subDur || 0.018));
        thwipOsc.connect(thwipGain);
        thwipGain.connect(bus);
        thwipOsc.start(now);
        thwipOsc.stop(now + (profile.subDur || 0.018) + 0.004);

        // 3. Quiet mechanical slide click at +16ms
        const mStart = now + (profile.mechDelay || 0.016);
        const mSrc = c.createBufferSource();
        mSrc.buffer = noiseBuf;
        const mBp = c.createBiquadFilter();
        mBp.type = 'bandpass';
        mBp.frequency.setValueAtTime(Math.max(1200, Math.min(5200, (profile.mechNoiseFreq || 2900) * rFilter)), mStart);
        mBp.Q.setValueAtTime(profile.mechNoiseQ || 2.4, mStart);
        const mGain = c.createGain();
        mGain.gain.setValueAtTime(Math.max(0.001, (profile.mechNoiseGain || 0.11) * punchScale), mStart);
        mGain.gain.exponentialRampToValueAtTime(0.001, mStart + (profile.mechNoiseDur || 0.011));
        mSrc.connect(mBp);
        mBp.connect(mGain);
        mGain.connect(bus);
        mSrc.start(mStart, safeOffset(0.02), (profile.mechNoiseDur || 0.011) + 0.004);

        const mOsc = c.createOscillator();
        const mOscGain = c.createGain();
        mOsc.type = 'triangle';
        mOsc.frequency.setValueAtTime(Math.min(4800, (profile.mechToneStart || 2750) * rPitch), mStart);
        mOsc.frequency.exponentialRampToValueAtTime(Math.max(400, (profile.mechToneEnd || 1600) * rPitch), mStart + (profile.mechToneDur || 0.014));
        mOscGain.gain.setValueAtTime(Math.max(0.001, (profile.mechToneGain || 0.09) * punchScale), mStart);
        mOscGain.gain.exponentialRampToValueAtTime(0.001, mStart + (profile.mechToneDur || 0.014));
        mOsc.connect(mOscGain);
        mOscGain.connect(bus);
        mOsc.start(mStart);
        mOsc.stop(mStart + (profile.mechToneDur || 0.014) + 0.004);
      } catch (_) {}
      return;
    }

    // =================================================================
    // SPECIALIZED ARCHETYPE: ROCKET LAUNCHERS (RPG7 / STINGER / QUAD / CLUSTER)
    // =================================================================
    if (profile.isRocket) {
      try {
        // Optional Stinger 2-chirp heat-seeker lock-on beep (2400 Hz at 0ms & 45ms)
        if (profile.hasLockBeep) {
          const beepFreq = Math.max(1200, Math.min(4200, 2400 * rPitch));
          playTone(beepFreq, beepFreq, 0.032, 'sine', Math.min(0.28, 0.16 * punchScale), 0, bus);
          playTone(beepFreq * 1.04, beepFreq * 1.04, 0.036, 'sine', Math.min(0.28, 0.17 * punchScale), 0.045, bus);
        }

        const launchAt = now + (profile.hasLockBeep ? 0.075 : 0);

        // 1. Explosive propellant ignition pop (110 -> 38 Hz launch thump)
        const popShaper = c.createWaveShaper();
        popShaper.curve = getSoftClipCurve(profile.kickDrive || 3.4);
        popShaper.oversample = '2x';

        const popOsc = c.createOscillator();
        const popGain = c.createGain();
        popOsc.type = 'sine';
        const pSubStart = Math.max(30, Math.min(220, profile.subStart * rPitch));
        const pSubEnd = Math.max(20, Math.min(pSubStart, profile.subEnd * rPitch));
        popOsc.frequency.setValueAtTime(pSubStart, launchAt);
        popOsc.frequency.exponentialRampToValueAtTime(pSubEnd, launchAt + profile.subDur);
        popGain.gain.setValueAtTime(0.001, launchAt);
        popGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.subGain * punchScale), launchAt + 0.003);
        popGain.gain.exponentialRampToValueAtTime(0.001, launchAt + profile.subDur + 0.02);
        popOsc.connect(popGain);
        popGain.connect(popShaper);
        popShaper.connect(bus);
        popOsc.start(launchAt);
        popOsc.stop(launchAt + profile.subDur + 0.03);

        // Backblast lowpass pressure punch
        const blastSrc = c.createBufferSource();
        blastSrc.buffer = noiseBuf;
        const blastLp = c.createBiquadFilter();
        blastLp.type = 'lowpass';
        blastLp.frequency.setValueAtTime(Math.max(160, 480 * rFilter), launchAt);
        blastLp.frequency.exponentialRampToValueAtTime(140, launchAt + 0.16);
        const blastGain = c.createGain();
        blastGain.gain.setValueAtTime(0.001, launchAt);
        blastGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.52 * punchScale), launchAt + 0.004);
        blastGain.gain.exponentialRampToValueAtTime(0.001, launchAt + 0.18);
        blastSrc.connect(blastLp);
        blastLp.connect(blastGain);
        blastGain.connect(bus);
        blastSrc.start(launchAt, safeOffset(0.20), 0.20);

        // 2. Roaring rocket motor jet WHOOSH (450 -> 1600 -> 600 Hz over 0.42s)
        const wStart = launchAt + (profile.whooshDelay || 0.018);
        const wDur = profile.whooshDur || 0.42;
        const wSrc = c.createBufferSource();
        wSrc.buffer = noiseBuf;

        const wBp = c.createBiquadFilter();
        wBp.type = 'bandpass';
        const wF0 = Math.max(200, (profile.whooshStartFreq || 450) * rFilter);
        const wFPeak = Math.max(500, Math.min(3400, (profile.whooshPeakFreq || 1600) * rFilter));
        const wFEnd = Math.max(220, (profile.whooshEndFreq || 600) * rFilter);
        wBp.frequency.setValueAtTime(wF0, wStart);
        wBp.frequency.exponentialRampToValueAtTime(wFPeak, wStart + wDur * 0.32);
        wBp.frequency.exponentialRampToValueAtTime(wFEnd, wStart + wDur);
        wBp.Q.setValueAtTime(1.15, wStart);

        const wShaper = c.createWaveShaper();
        wShaper.curve = getSoftClipCurve(2.4);
        wShaper.oversample = '2x';

        const wGain = c.createGain();
        const wPeak = Math.max(0.001, (profile.whooshGain || 0.68) * punchScale);
        wGain.gain.setValueAtTime(0.001, wStart);
        wGain.gain.linearRampToValueAtTime(wPeak, wStart + wDur * 0.22);
        wGain.gain.exponentialRampToValueAtTime(0.001, wStart + wDur);

        wSrc.connect(wBp);
        wBp.connect(wGain);
        wGain.connect(wShaper);
        wShaper.connect(bus);
        wSrc.start(wStart, safeOffset(wDur + 0.02), wDur + 0.02);

        // High-air rocket sizzle accompaniment
        const sSrc = c.createBufferSource();
        sSrc.buffer = noiseBuf;
        const sHp = c.createBiquadFilter();
        sHp.type = 'highpass';
        sHp.frequency.setValueAtTime(Math.max(1400, 2200 * rFilter), wStart);
        const sGain = c.createGain();
        sGain.gain.setValueAtTime(0.001, wStart);
        sGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.22 * punchScale), wStart + wDur * 0.25);
        sGain.gain.exponentialRampToValueAtTime(0.001, wStart + wDur * 0.92);
        sSrc.connect(sHp);
        sHp.connect(sGain);
        sGain.connect(bus);
        sSrc.start(wStart, safeOffset(wDur), wDur);
      } catch (_) {}
      return;
    }

    // =================================================================
    // SPECIALIZED ARCHETYPE: GRENADE LAUNCHER (HOLLOW METALLIC THOOMP!)
    // =================================================================
    if (profile.isGrenade) {
      try {
        // 1. Deep resonant low-mid tube pop (185 -> 68 Hz resonant bandpass + sine/triangle core)
        const tubeDur = profile.subDur || 0.115;
        const tStartF = Math.max(60, (profile.tubeStart || 185) * rPitch);
        const tEndF = Math.max(30, (profile.tubeEnd || 68) * rPitch);

        const tubeOsc = c.createOscillator();
        const tubeGain = c.createGain();
        tubeOsc.type = 'sine';
        tubeOsc.frequency.setValueAtTime(tStartF, now);
        tubeOsc.frequency.exponentialRampToValueAtTime(tEndF, now + tubeDur);
        tubeGain.gain.setValueAtTime(0.001, now);
        tubeGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.82 * punchScale), now + 0.003);
        tubeGain.gain.exponentialRampToValueAtTime(0.001, now + tubeDur + 0.02);

        const tubeShaper = c.createWaveShaper();
        tubeShaper.curve = getSoftClipCurve(2.6);
        tubeShaper.oversample = '2x';
        tubeOsc.connect(tubeGain);
        tubeGain.connect(tubeShaper);
        tubeShaper.connect(bus);
        tubeOsc.start(now);
        tubeOsc.stop(now + tubeDur + 0.025);

        // Resonant tube bandpass noise sweep (185 -> 68 Hz, Q 3.2)
        const tbSrc = c.createBufferSource();
        tbSrc.buffer = noiseBuf;
        const tbBp = c.createBiquadFilter();
        tbBp.type = 'bandpass';
        tbBp.frequency.setValueAtTime(tStartF, now);
        tbBp.frequency.exponentialRampToValueAtTime(tEndF, now + tubeDur);
        tbBp.Q.setValueAtTime(3.2, now);
        const tbGain = c.createGain();
        tbGain.gain.setValueAtTime(0.001, now);
        tbGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.64 * punchScale), now + 0.003);
        tbGain.gain.exponentialRampToValueAtTime(0.001, now + tubeDur);
        tbSrc.connect(tbBp);
        tbBp.connect(tbGain);
        tbGain.connect(bus);
        tbSrc.start(now, safeOffset(tubeDur + 0.01), tubeDur + 0.01);

        // 2. 420 Hz hollow metallic cylinder knock
        const kFreq = Math.max(160, (profile.knockFreq || 420) * rPitch);
        const kOsc = c.createOscillator();
        const kGain = c.createGain();
        kOsc.type = 'triangle';
        kOsc.frequency.setValueAtTime(kFreq, now);
        kOsc.frequency.exponentialRampToValueAtTime(Math.max(110, kFreq * 0.62), now + 0.055);
        kGain.gain.setValueAtTime(0.001, now);
        kGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.42 * punchScale), now + 0.002);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.060);
        kOsc.connect(kGain);
        kGain.connect(bus);
        kOsc.start(now);
        kOsc.stop(now + 0.065);

        // 3. 90ms muted gas thump
        const gDur = profile.gasDur || 0.090;
        const gSrc = c.createBufferSource();
        gSrc.buffer = noiseBuf;
        const gLp = c.createBiquadFilter();
        gLp.type = 'lowpass';
        gLp.frequency.setValueAtTime(Math.max(240, 620 * rFilter), now);
        gLp.frequency.exponentialRampToValueAtTime(180, now + gDur);
        const gGain = c.createGain();
        gGain.gain.setValueAtTime(0.001, now);
        gGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.46 * punchScale), now + 0.003);
        gGain.gain.exponentialRampToValueAtTime(0.001, now + gDur);
        gSrc.connect(gLp);
        gLp.connect(gGain);
        gGain.connect(bus);
        gSrc.start(now, safeOffset(gDur + 0.01), gDur + 0.01);

        // 4. Short breech latch click at +20ms
        playTone(1800 * rPitch, 920 * rPitch, 0.020, 'triangle', Math.min(0.22, 0.09 * punchScale), 0.020, bus);
      } catch (_) {}
      return;
    }

    // -----------------------------------------------------------------
    // LAYER 1: Instant Explosive Impulse / Shockwave Snap (0-18ms)
    //   1a. Full-bandwidth supersonic high-pass / high-shelf shockwave snap (3.2-7.2 kHz)
    //   1b. Ultra-short (2.5-5ms) hard-clipped click/transient hammer thwack at t = 0
    // -----------------------------------------------------------------
    try {
      const snapSrc = c.createBufferSource();
      snapSrc.buffer = noiseBuf;

      const snapHp = c.createBiquadFilter();
      snapHp.type = 'highpass';
      const snapFreq = Math.max(2400, Math.min(8600, profile.snapFreq * rFilter));
      snapHp.frequency.setValueAtTime(snapFreq, now);
      snapHp.Q.setValueAtTime(0.85, now);

      const snapShelf = c.createBiquadFilter();
      snapShelf.type = 'highshelf';
      snapShelf.frequency.setValueAtTime(Math.max(3000, snapFreq * 0.95), now);
      snapShelf.gain.setValueAtTime(profile.snapShelfGain || 4.5, now);

      const snapGain = c.createGain();
      snapGain.gain.setValueAtTime(0.001, now);
      snapGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.snapGain * punchScale), now + 0.0005);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + profile.snapDur);

      snapSrc.connect(snapHp);
      snapHp.connect(snapShelf);
      snapShelf.connect(snapGain);
      snapGain.connect(bus);
      snapSrc.start(now, safeOffset(profile.snapDur + 0.004), profile.snapDur + 0.004);

      // 1b. Hard-clipped 2.5-5ms transient impulse thwack right at t = 0
      const thwackOsc = c.createOscillator();
      const thwackGain = c.createGain();
      const thwackShaper = c.createWaveShaper();
      thwackShaper.curve = getSoftClipCurve(4.5);
      thwackShaper.oversample = '2x';

      thwackOsc.type = 'sawtooth';
      thwackOsc.frequency.setValueAtTime(Math.max(350, profile.thwackStart * rPitch), now);
      thwackOsc.frequency.exponentialRampToValueAtTime(
        Math.max(55, profile.thwackEnd * rPitch),
        now + profile.thwackDur
      );

      thwackGain.gain.setValueAtTime(Math.max(0.001, profile.thwackGain * punchScale), now);
      thwackGain.gain.exponentialRampToValueAtTime(0.001, now + profile.thwackDur);

      thwackOsc.connect(thwackGain);
      thwackGain.connect(thwackShaper);
      thwackShaper.connect(bus);
      thwackOsc.start(now);
      thwackOsc.stop(now + profile.thwackDur + 0.004);
    } catch (_) {}

    // -----------------------------------------------------------------
    // LAYER 2: Chest-Thumping Sub-Bass Kick (24-175 Hz -> tanh(3.2-4.4 * x))
    //   Pitch-swept sine + triangle kick driven into dedicated gunshot waveshaper
    //   so recoil hits hard on both subwoofers and small laptop/phone speakers.
    // -----------------------------------------------------------------
    try {
      const kickShaper = c.createWaveShaper();
      kickShaper.curve = getSoftClipCurve(profile.kickDrive || 3.2);
      kickShaper.oversample = '2x';

      const kickOutGain = c.createGain();
      kickOutGain.gain.setValueAtTime(0.68, now);

      const subOsc = c.createOscillator();
      const subGain = c.createGain();
      subOsc.type = 'sine';
      const subStartFreq = Math.max(28, Math.min(260, profile.subStart * rPitch));
      const subEndFreq = Math.max(20, Math.min(subStartFreq, profile.subEnd * rPitch));
      subOsc.frequency.setValueAtTime(subStartFreq, now);
      subOsc.frequency.exponentialRampToValueAtTime(subEndFreq, now + profile.subDur);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.subGain * punchScale), now + 0.001);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + profile.subDur + 0.012);

      // Tight triangle upper-punch companion for immediate chest-thump attack
      const punchOsc = c.createOscillator();
      const punchGain = c.createGain();
      punchOsc.type = 'triangle';
      const punchDur = Math.max(0.024, profile.subDur * 0.72);
      punchOsc.frequency.setValueAtTime(Math.max(55, subStartFreq * 1.45), now);
      punchOsc.frequency.exponentialRampToValueAtTime(Math.max(24, subEndFreq * 1.15), now + punchDur);
      punchGain.gain.setValueAtTime(Math.max(0.001, profile.subGain * 0.36 * punchScale), now);
      punchGain.gain.exponentialRampToValueAtTime(0.001, now + punchDur);

      subOsc.connect(subGain);
      subGain.connect(kickShaper);
      punchOsc.connect(punchGain);
      punchGain.connect(kickShaper);

      kickShaper.connect(kickOutGain);
      kickOutGain.connect(bus);

      subOsc.start(now);
      subOsc.stop(now + profile.subDur + 0.018);
      punchOsc.start(now);
      punchOsc.stop(now + punchDur + 0.01);
    } catch (_) {}

    // -----------------------------------------------------------------
    // LAYER 3: Saturated Explosive Muzzle Blast Body (180-1800 Hz)
    //   Wideband explosive noise -> resonant filter -> hard analog tanh(3.0-4.8 * x)
    //   + optional secondary wide pellet/cannon roar (shotgun 780 Hz / golden 820 Hz)
    // -----------------------------------------------------------------
    try {
      const bodyShaper = c.createWaveShaper();
      bodyShaper.curve = getSoftClipCurve(profile.bodyDrive || 3.2);
      bodyShaper.oversample = '2x';

      const bodyOutGain = c.createGain();
      bodyOutGain.gain.setValueAtTime(0.62, now);

      const bodySrc = c.createBufferSource();
      bodySrc.buffer = noiseBuf;

      const bodyBp = c.createBiquadFilter();
      bodyBp.type = 'bandpass';
      const bodyStartFreq = Math.max(170, Math.min(1800, profile.bodyFreq * rFilter));
      bodyBp.frequency.setValueAtTime(bodyStartFreq, now);
      bodyBp.frequency.exponentialRampToValueAtTime(
        Math.max(120, bodyStartFreq * 0.54),
        now + profile.bodyDur
      );
      bodyBp.Q.setValueAtTime(profile.bodyQ || 0.9, now);

      const bodyNoiseGain = c.createGain();
      bodyNoiseGain.gain.setValueAtTime(0.001, now);
      bodyNoiseGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.bodyGain * punchScale), now + 0.001);
      bodyNoiseGain.gain.exponentialRampToValueAtTime(0.001, now + profile.bodyDur);

      bodySrc.connect(bodyBp);
      bodyBp.connect(bodyNoiseGain);
      bodyNoiseGain.connect(bodyShaper);

      // Optional secondary wide pellet-roar / cannon-roar layer
      if (profile.roarGain > 0 && profile.roarFreq > 0) {
        const roarSrc = c.createBufferSource();
        roarSrc.buffer = noiseBuf;

        const roarBp = c.createBiquadFilter();
        roarBp.type = 'bandpass';
        const rFreq = Math.max(320, Math.min(1600, profile.roarFreq * rFilter));
        roarBp.frequency.setValueAtTime(rFreq, now);
        roarBp.frequency.exponentialRampToValueAtTime(Math.max(200, rFreq * 0.58), now + profile.roarDur);
        roarBp.Q.setValueAtTime(profile.roarQ || 0.72, now);

        const roarGain = c.createGain();
        roarGain.gain.setValueAtTime(0.001, now);
        roarGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.roarGain * punchScale), now + 0.0015);
        roarGain.gain.exponentialRampToValueAtTime(0.001, now + profile.roarDur);

        roarSrc.connect(roarBp);
        roarBp.connect(roarGain);
        roarGain.connect(bodyShaper);
        roarSrc.start(now, safeOffset(profile.roarDur + 0.01), profile.roarDur + 0.01);
      }

      bodyShaper.connect(bodyOutGain);
      bodyOutGain.connect(bus);

      bodySrc.start(now, safeOffset(profile.bodyDur + 0.01), profile.bodyDur + 0.01);
    } catch (_) {}

    // -----------------------------------------------------------------
    // LAYER 4: Supersonic Crack / Barrel Bark (1600-6200 Hz High-Mid Bite)
    //   Aggressive weapon-specific mid-high crack tailored to caliber & barrel length
    // -----------------------------------------------------------------
    try {
      const barkSrc = c.createBufferSource();
      barkSrc.buffer = noiseBuf;

      const barkBp = c.createBiquadFilter();
      barkBp.type = 'bandpass';
      const barkFreq = Math.max(1600, Math.min(6200, profile.barkFreq * rFilter));
      barkBp.frequency.setValueAtTime(barkFreq, now);
      barkBp.frequency.exponentialRampToValueAtTime(
        Math.max(1100, barkFreq * 0.68),
        now + profile.barkDur
      );
      barkBp.Q.setValueAtTime(profile.barkQ || 1.0, now);

      const barkShaper = c.createWaveShaper();
      barkShaper.curve = getSoftClipCurve(2.8);
      barkShaper.oversample = '2x';

      const barkGain = c.createGain();
      barkGain.gain.setValueAtTime(0.001, now);
      barkGain.gain.linearRampToValueAtTime(Math.max(0.001, profile.barkGain * punchScale), now + 0.0008);
      barkGain.gain.exponentialRampToValueAtTime(0.001, now + profile.barkDur);

      barkSrc.connect(barkBp);
      barkBp.connect(barkGain);
      barkGain.connect(barkShaper);
      barkShaper.connect(bus);
      barkSrc.start(now, safeOffset(profile.barkDur + 0.006), profile.barkDur + 0.006);
    } catch (_) {}

    // -----------------------------------------------------------------
    // LAYER 4B: Specialty Signature Synthesis
    //   Minigun rotary brrrrt (220 Hz saw/pulse + 420 Hz electric motor whine),
    //   Railgun electromagnetic ZAP-CRACK (2400 -> 140 Hz chirp + 0.34s coil hum),
    //   Dragon's Breath crackling fiery flame-whoosh tail (650 -> 1800 Hz, 0.30s)
    // -----------------------------------------------------------------
    if (profile.isMinigun) {
      try {
        // Ultra-punchy low-mid 220 Hz saw/pulse rotary burst
        const brrtOsc = c.createOscillator();
        const brrtGain = c.createGain();
        const brrtShaper = c.createWaveShaper();
        brrtShaper.curve = getSoftClipCurve(3.8);
        brrtShaper.oversample = '2x';
        brrtOsc.type = 'sawtooth';
        const bFreq = Math.max(110, (profile.rotaryBurstFreq || 220) * rPitch);
        brrtOsc.frequency.setValueAtTime(bFreq, now);
        brrtOsc.frequency.exponentialRampToValueAtTime(Math.max(70, bFreq * 0.72), now + 0.045);
        brrtGain.gain.setValueAtTime(0.001, now);
        brrtGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.36 * punchScale), now + 0.002);
        brrtGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
        brrtOsc.connect(brrtGain);
        brrtGain.connect(brrtShaper);
        brrtShaper.connect(bus);
        brrtOsc.start(now);
        brrtOsc.stop(now + 0.052);

        // Electric rotary motor whine (420 Hz + subtle octave overtone)
        const mWhine = c.createOscillator();
        const mWhineGain = c.createGain();
        const mWhineBp = c.createBiquadFilter();
        mWhine.type = 'sawtooth';
        const wFreq = Math.max(220, (profile.motorWhineFreq || 420) * rPitch);
        mWhine.frequency.setValueAtTime(wFreq, now);
        mWhine.frequency.exponentialRampToValueAtTime(wFreq * 1.06, now + 0.075);
        mWhineBp.type = 'bandpass';
        mWhineBp.frequency.setValueAtTime(wFreq * 2.0, now);
        mWhineBp.Q.setValueAtTime(2.6, now);
        mWhineGain.gain.setValueAtTime(0.001, now);
        mWhineGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.16 * punchScale), now + 0.004);
        mWhineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        mWhine.connect(mWhineBp);
        mWhineBp.connect(mWhineGain);
        mWhineGain.connect(bus);
        mWhine.start(now);
        mWhine.stop(now + 0.090);
      } catch (_) {}
    }

    if (profile.isRailgun) {
      try {
        // High-voltage ZAP-CRACK magnetic chirp (2400 -> 140 Hz rapid sweep)
        const cDur = profile.chirpDur || 0.075;
        const cStart = Math.max(600, (profile.chirpStart || 2400) * rPitch);
        const cEnd = Math.max(60, (profile.chirpEnd || 140) * rPitch);

        const chirpShaper = c.createWaveShaper();
        chirpShaper.curve = getSoftClipCurve(3.6);
        chirpShaper.oversample = '2x';

        const chirpOsc = c.createOscillator();
        const chirpGain = c.createGain();
        chirpOsc.type = 'sawtooth';
        chirpOsc.frequency.setValueAtTime(cStart, now);
        chirpOsc.frequency.exponentialRampToValueAtTime(cEnd, now + cDur);
        chirpGain.gain.setValueAtTime(0.001, now);
        chirpGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.44 * punchScale), now + 0.001);
        chirpGain.gain.exponentialRampToValueAtTime(0.001, now + cDur);
        chirpOsc.connect(chirpGain);
        chirpGain.connect(chirpShaper);
        chirpShaper.connect(bus);
        chirpOsc.start(now);
        chirpOsc.stop(now + cDur + 0.008);

        // Resonant metallic electromagnetic coil hum tail (0.34s)
        const hDur = profile.humDur || 0.34;
        const humPartials = [
          { freq: 180, endFreq: 168, type: 'triangle', gain: 0.16 },
          { freq: 540, endFreq: 515, type: 'sine', gain: 0.11 },
          { freq: 1620, endFreq: 1490, type: 'sine', gain: 0.075 }
        ];
        for (let i = 0; i < humPartials.length; i++) {
          const hp = humPartials[i];
          const hOsc = c.createOscillator();
          const hGain = c.createGain();
          hOsc.type = hp.type;
          hOsc.frequency.setValueAtTime(hp.freq * rPitch, now);
          hOsc.frequency.exponentialRampToValueAtTime(Math.max(40, hp.endFreq * rPitch), now + hDur);
          hGain.gain.setValueAtTime(0.001, now);
          hGain.gain.linearRampToValueAtTime(Math.max(0.001, hp.gain * punchScale), now + 0.008);
          hGain.gain.exponentialRampToValueAtTime(0.001, now + hDur);
          hOsc.connect(hGain);
          hGain.connect(bus);
          hOsc.start(now);
          hOsc.stop(now + hDur + 0.01);
        }
      } catch (_) {}
    }

    if (profile.hasFlameTail) {
      try {
        // Dragon's Breath crackling fiery flame-whoosh tail (650 -> 1800 Hz over 0.30s)
        const fStart = now + 0.025;
        const fDur = profile.flameDur || 0.30;
        const fSrc = c.createBufferSource();
        fSrc.buffer = noiseBuf;

        const fBp = c.createBiquadFilter();
        fBp.type = 'bandpass';
        fBp.frequency.setValueAtTime(Math.max(300, (profile.flameStartFreq || 650) * rFilter), fStart);
        fBp.frequency.exponentialRampToValueAtTime(Math.min(3600, (profile.flameEndFreq || 1800) * rFilter), fStart + fDur * 0.72);
        fBp.Q.setValueAtTime(1.25, fStart);

        const fGain = c.createGain();
        fGain.gain.setValueAtTime(0.001, fStart);
        fGain.gain.linearRampToValueAtTime(Math.max(0.001, (profile.flameGain || 0.44) * punchScale), fStart + 0.045);
        fGain.gain.exponentialRampToValueAtTime(0.001, fStart + fDur);

        fSrc.connect(fBp);
        fBp.connect(fGain);
        fGain.connect(bus);
        fSrc.start(fStart, safeOffset(fDur + 0.01), fDur + 0.01);

        // Fiery ember crackle pops along the flame tail
        const crackleOffsets = [0.065, 0.135, 0.215];
        for (let i = 0; i < crackleOffsets.length; i++) {
          playNoise(0.018, 0.11 * punchScale, (2600 + i * 650) * rFilter, 'highpass', crackleOffsets[i], bus);
        }
      } catch (_) {}
    }

    // -----------------------------------------------------------------
    // LAYER 5: Crisp Metallic Mechanical Action
    //   Pistol slide snap (+22ms), SMG open-bolt clack (+13ms),
    //   Shotgun loud 2-stroke CH-CHK! pump rack (+205ms & +325ms),
    //   Rifle/AK heavy bolt-carrier & buffer-spring slam (+26/+28ms),
    //   Revolver hammer/cylinder ping, M249 belt-link rattle (+20ms),
    //   Sniper bolt-action CLACK-CLACK (+240ms & +390ms),
    //   Golden Gun / Golden Revolver shimmering harmonic ring (880 + 1320 + 2640 Hz)
    // -----------------------------------------------------------------
    try {
      const mStart = now + profile.mechDelay;
      const mSrc = c.createBufferSource();
      mSrc.buffer = noiseBuf;

      const mBp = c.createBiquadFilter();
      mBp.type = 'bandpass';
      const mechFreq = Math.max(1100, Math.min(5200, profile.mechNoiseFreq * rFilter));
      mBp.frequency.setValueAtTime(mechFreq, mStart);
      mBp.Q.setValueAtTime(profile.mechNoiseQ || 1.8, mStart);

      const mGain = c.createGain();
      mGain.gain.setValueAtTime(Math.max(0.001, profile.mechNoiseGain * punchScale), mStart);
      mGain.gain.exponentialRampToValueAtTime(0.001, mStart + profile.mechNoiseDur);

      mSrc.connect(mBp);
      mBp.connect(mGain);
      mGain.connect(bus);
      mSrc.start(mStart, safeOffset(profile.mechNoiseDur + 0.006), profile.mechNoiseDur + 0.006);

      const mOsc = c.createOscillator();
      const mOscGain = c.createGain();
      mOsc.type = 'triangle';
      mOsc.frequency.setValueAtTime(Math.min(4800, profile.mechToneStart * rPitch), mStart);
      mOsc.frequency.exponentialRampToValueAtTime(
        Math.max(300, Math.min(3400, profile.mechToneEnd * rPitch)),
        mStart + profile.mechToneDur
      );
      mOscGain.gain.setValueAtTime(Math.max(0.001, profile.mechToneGain * punchScale), mStart);
      mOscGain.gain.exponentialRampToValueAtTime(0.001, mStart + profile.mechToneDur);

      mOsc.connect(mOscGain);
      mOscGain.connect(bus);
      mOsc.start(mStart);
      mOsc.stop(mStart + profile.mechToneDur + 0.006);

      // Revolver distinct hammer/cylinder metallic ping
      if (profile.hasHammerPing) {
        playTone(3450 * rPitch, 2150 * rPitch, 0.045, 'sine', Math.min(0.24, 0.11 * punchScale), 0.004, bus);
        playTone(4650 * rPitch, 3200 * rPitch, 0.036, 'triangle', Math.min(0.20, 0.08 * punchScale), 0.022, bus);
      }

      // Assault Rifle / AK / Combat Shotgun heavy steel bolt-carrier clank & buffer-spring thump
      if (profile.hasBoltSlam) {
        const bStartFreq = (profile.boltSlamFreq || 420) * rPitch;
        const bEndFreq = (profile.boltSlamEnd || 185) * rPitch;
        const bGainVal = (profile.boltSlamGain || 0.14) * punchScale;
        const bOsc = c.createOscillator();
        const bGain = c.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(Math.max(80, bStartFreq), mStart);
        bOsc.frequency.exponentialRampToValueAtTime(Math.max(50, bEndFreq), mStart + 0.038);
        bGain.gain.setValueAtTime(Math.max(0.001, bGainVal), mStart);
        bGain.gain.exponentialRampToValueAtTime(0.001, mStart + 0.038);
        bOsc.connect(bGain);
        bGain.connect(bus);
        bOsc.start(mStart);
        bOsc.stop(mStart + 0.042);
      }

      // M249 metallic belt-link rattle (+20ms, +34ms, +48ms)
      if (profile.hasBeltRattle) {
        const links = [
          { delay: 0.020, freq: 3850, gain: 0.11 },
          { delay: 0.034, freq: 4450, gain: 0.095 },
          { delay: 0.048, freq: 3400, gain: 0.08 }
        ];
        for (let i = 0; i < links.length; i++) {
          const lk = links[i];
          playNoise(0.014, lk.gain * punchScale, lk.freq * rFilter, 'bandpass', lk.delay, bus);
          playTone(lk.freq * 0.82 * rPitch, lk.freq * 0.56 * rPitch, 0.016, 'triangle', lk.gain * 0.65 * punchScale, lk.delay, bus);
        }
      }

      // Bolt-action sniper rifle crisp 2-stroke bolt cycle ("CLACK-CLACK" at +240ms & +390ms)
      if (profile.hasBoltCycle) {
        const liftDelay = 0.240;
        const lockDelay = 0.390;

        // Stroke 1 (+240ms): bolt lift & pull back
        playNoise(0.032, 0.18 * punchScale, 3200 * rFilter, 'bandpass', liftDelay, bus);
        playTone(1950 * rPitch, 1120 * rPitch, 0.034, 'triangle', 0.13 * punchScale, liftDelay, bus);
        playTone(680 * rPitch, 420 * rPitch, 0.030, 'sine', 0.11 * punchScale, liftDelay + 0.004, bus);

        // Stroke 2 (+390ms): bolt push forward & lock down
        playNoise(0.028, 0.21 * punchScale, 3650 * rFilter, 'bandpass', lockDelay, bus);
        playTone(2650 * rPitch, 1480 * rPitch, 0.030, 'triangle', 0.15 * punchScale, lockDelay, bus);
        playTone(840 * rPitch, 460 * rPitch, 0.032, 'sine', 0.13 * punchScale, lockDelay + 0.003, bus);
      }

      // Loud, unmistakable 2-stroke pump-action shotgun rack ("CH-CHK!" at +205ms & +325ms)
      if (profile.hasPumpRack) {
        const pullDelay = 0.205;
        const pushDelay = 0.325;

        // Stroke 1 (+205ms "CH-"): pull back — 2400 Hz steel slide + 620 Hz wood/metal clunk
        const p1Start = now + pullDelay;
        const p1Src = c.createBufferSource();
        p1Src.buffer = noiseBuf;
        const p1Bp = c.createBiquadFilter();
        p1Bp.type = 'bandpass';
        p1Bp.frequency.setValueAtTime(2400 * rFilter, p1Start);
        p1Bp.Q.setValueAtTime(1.9, p1Start);
        const p1Gain = c.createGain();
        p1Gain.gain.setValueAtTime(0.001, p1Start);
        p1Gain.gain.linearRampToValueAtTime(0.24 * punchScale, p1Start + 0.006);
        p1Gain.gain.exponentialRampToValueAtTime(0.001, p1Start + 0.056);
        p1Src.connect(p1Bp);
        p1Bp.connect(p1Gain);
        p1Gain.connect(bus);
        p1Src.start(p1Start, safeOffset(0.062), 0.062);

        playTone(620 * rPitch, 340 * rPitch, 0.048, 'triangle', 0.17 * punchScale, pullDelay, bus);
        playTone(2400 * rPitch, 1480 * rPitch, 0.040, 'triangle', 0.12 * punchScale, pullDelay + 0.004, bus);

        // Stroke 2 (+325ms "-CHK!"): push forward — 3100 Hz metallic lock + 780 Hz slam
        const p2Start = now + pushDelay;
        const p2Src = c.createBufferSource();
        p2Src.buffer = noiseBuf;
        const p2Bp = c.createBiquadFilter();
        p2Bp.type = 'bandpass';
        p2Bp.frequency.setValueAtTime(3100 * rFilter, p2Start);
        p2Bp.Q.setValueAtTime(2.2, p2Start);
        const p2Gain = c.createGain();
        p2Gain.gain.setValueAtTime(0.001, p2Start);
        p2Gain.gain.linearRampToValueAtTime(0.28 * punchScale, p2Start + 0.004);
        p2Gain.gain.exponentialRampToValueAtTime(0.001, p2Start + 0.044);
        p2Src.connect(p2Bp);
        p2Bp.connect(p2Gain);
        p2Gain.connect(bus);
        p2Src.start(p2Start, safeOffset(0.05), 0.05);

        playTone(780 * rPitch, 410 * rPitch, 0.046, 'triangle', 0.19 * punchScale, pushDelay, bus);
        playTone(3100 * rPitch, 1820 * rPitch, 0.036, 'triangle', 0.14 * punchScale, pushDelay + 0.003, bus);
      }

      // Golden Gun / Golden Revolver signature shimmering metallic chime/ring (880 + 1320 + 2640 Hz, 0.32s)
      if (profile.cannonRing) {
        const ringPartials = [
          { freq: 880, endFreq: 865, type: 'triangle', gain: 0.16, attack: 0.005 },
          { freq: 1320, endFreq: 1304, type: 'sine', gain: 0.12, attack: 0.007 },
          { freq: 2640, endFreq: 2610, type: 'sine', gain: 0.085, attack: 0.008 }
        ];
        for (let i = 0; i < ringPartials.length; i++) {
          const p = ringPartials[i];
          const ringOsc = c.createOscillator();
          const ringGain = c.createGain();
          ringOsc.type = p.type;
          ringOsc.frequency.setValueAtTime(p.freq * rPitch, now);
          ringOsc.frequency.exponentialRampToValueAtTime(p.endFreq * rPitch, now + 0.32);
          ringGain.gain.setValueAtTime(0.001, now);
          ringGain.gain.linearRampToValueAtTime(Math.max(0.001, p.gain * punchScale), now + p.attack);
          ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
          ringOsc.connect(ringGain);
          ringGain.connect(bus);
          ringOsc.start(now);
          ringOsc.stop(now + 0.33);
        }
      }
    } catch (_) {}

    // -----------------------------------------------------------------
    // LAYER 6: Wide Urban / Outdoor Slapback Tail
    //   Distinct early street reflection + stereo dual-tap decaying urban canyon tail
    // -----------------------------------------------------------------
    try {
      const taps = [
        { delay: profile.reverbDelay1, gainScale: 1.0, freqScale: 1.15, pan: -0.34 },
        { delay: profile.reverbDelay2, gainScale: 0.65, freqScale: 0.82, pan: 0.36 }
      ];
      for (let i = 0; i < taps.length; i++) {
        const tap = taps[i];
        const tStart = now + tap.delay;
        const tDur = profile.reverbDur * (i === 0 ? 0.85 : 1.0);
        const rSrc = c.createBufferSource();
        rSrc.buffer = noiseBuf;

        const rBp = c.createBiquadFilter();
        rBp.type = 'bandpass';
        const rFreq = Math.max(380, Math.min(2800, profile.reverbFreq * tap.freqScale * rFilter));
        rBp.frequency.setValueAtTime(rFreq, tStart);
        rBp.frequency.exponentialRampToValueAtTime(Math.max(240, rFreq * 0.55), tStart + tDur);
        rBp.Q.setValueAtTime(0.95, tStart);

        const rGain = c.createGain();
        const peak = Math.max(0.001, profile.reverbGain * tap.gainScale * punchScale);
        rGain.gain.setValueAtTime(0.001, tStart);
        rGain.gain.linearRampToValueAtTime(peak, tStart + 0.009);
        rGain.gain.exponentialRampToValueAtTime(0.001, tStart + tDur);

        rSrc.connect(rBp);
        rBp.connect(rGain);

        if (typeof c.createStereoPanner === 'function') {
          const panner = c.createStereoPanner();
          panner.pan.setValueAtTime(tap.pan, tStart);
          rGain.connect(panner);
          panner.connect(bus);
        } else {
          rGain.connect(bus);
        }

        rSrc.start(tStart, safeOffset(tDur + 0.01), tDur + 0.01);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 1. Dynamic Procedural Leonida Radio / Music Sequencer (3 Stations + OFF)
  // =========================================================================
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function getCurrentStation() {
    return RADIO_STATIONS[currentStationIdx] || RADIO_STATIONS[0];
  }

  function ensureMusicBus(c) {
    if (!c) return null;
    if (musicGain && musicFilter) return musicFilter;
    try {
      const master = getMasterBus(c);
      musicGain = c.createGain();
      const base = musicInVehicle ? 0.36 : 0.16;
      const station = getCurrentStation();
      const initLevel = (muted || station.id === 'off' || missionMusicMood !== 'off') ? 0 : (voiceDuckActive ? base * 0.55 : base);
      musicGain.gain.setValueAtTime(initLevel, c.currentTime);

      musicFilter = c.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.setValueAtTime(9500 + combatIntensity * 4000, c.currentTime);
      musicFilter.Q.setValueAtTime(0.6 + combatIntensity * 0.35, c.currentTime);

      musicFilter.connect(musicGain);
      musicGain.connect(master);
      return musicFilter;
    } catch (_) {
      return null;
    }
  }

  function updateMusicGain(tau) {
    if (!ctx) return;
    const timeConst = (typeof tau === 'number' && tau > 0) ? tau : 0.22;
    if (musicGain) {
      try {
        const station = getCurrentStation();
        const base = musicInVehicle ? 0.36 : 0.16;
        const radioMuted = muted || station.id === 'off' || missionMusicMood !== 'off';
        const target = radioMuted ? 0 : (voiceDuckActive ? base * 0.55 : base);
        safeSetTarget(musicGain.gain, target, ctx.currentTime, timeConst);
      } catch (_) {}
    }
    updateMissionMusicGain(timeConst);
  }

  function attachMusicCleanup(sourceNode, nodes) {
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch (_) {}
      }
    };
    if (sourceNode) {
      sourceNode.onended = cleanup;
    }
    return cleanup;
  }

  function playMusicOsc(c, bus, freq, endFreq, type, startTime, dur, peakGain, attack, filterFreq, detuneCents) {
    try {
      const osc = c.createOscillator();
      const env = c.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(Math.max(20, freq), startTime);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
      }
      if (detuneCents) {
        osc.detune.setValueAtTime(detuneCents, startTime);
      }

      const atk = Math.min(dur * 0.45, Math.max(0.004, attack || 0.01));
      env.gain.setValueAtTime(0.0005, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + atk);
      env.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

      const nodes = [osc, env];
      if (filterFreq) {
        const flt = c.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(filterFreq, startTime);
        flt.Q.setValueAtTime(0.9, startTime);
        osc.connect(flt);
        flt.connect(env);
        nodes.push(flt);
      } else {
        osc.connect(env);
      }
      env.connect(bus);
      attachMusicCleanup(osc, nodes);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.02);
    } catch (_) {}
  }

  function playMusicNoise(c, bus, startTime, dur, peakGain, filterType, filterFreq, filterQ) {
    try {
      const src = c.createBufferSource();
      src.buffer = getNoiseBuffer(c);
      const flt = c.createBiquadFilter();
      flt.type = filterType || 'highpass';
      flt.frequency.setValueAtTime(filterFreq || 6000, startTime);
      flt.Q.setValueAtTime(filterQ || 1.2, startTime);

      const env = c.createGain();
      env.gain.setValueAtTime(0.0005, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

      src.connect(flt);
      flt.connect(env);
      env.connect(bus);
      attachMusicCleanup(src, [src, flt, env]);
      src.start(startTime, Math.random() * 0.4, dur + 0.015);
    } catch (_) {}
  }

  // Station 0: VICE FM (112 BPM — 80s Synthwave: Am - F - C - G)
  const VICE_FM_CHORDS = [
    { notes: [57, 60, 64, 69], bass: 33 }, // Am
    { notes: [53, 57, 60, 65], bass: 29 }, // F
    { notes: [55, 60, 64, 67], bass: 36 }, // C
    { notes: [55, 59, 62, 67], bass: 31 }  // G
  ];
  const VICE_ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];

  function scheduleViceFmStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = VICE_FM_CHORDS[bar];

    // Lush warm Juno-style detuned triangle/sine pad chords on bar start
    if (s === 0) {
      const padDur = stepSec * 15.8;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMusicOsc(c, bus, f, f, 'triangle', now, padDur, 0.045, 0.16, 1350, -7);
        playMusicOsc(c, bus, f, f, 'sine', now, padDur, 0.042, 0.18, 1600, 7);
      }
    }

    // Punchy rolling 8th/16th analog bassline (octave pulse)
    if (s % 2 === 0 || s === 7 || s === 15) {
      const octaveBoost = (s % 4 === 2 || s === 15) ? 12 : 0;
      const bf = midiToFreq(chord.bass + octaveBoost);
      const bDur = stepSec * (s % 2 === 0 ? 1.55 : 0.85);
      try {
        const osc = c.createOscillator();
        const flt = c.createBiquadFilter();
        const env = c.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(bf, now);
        flt.type = 'lowpass';
        flt.Q.setValueAtTime(2.6, now);
        flt.frequency.setValueAtTime(760, now);
        flt.frequency.exponentialRampToValueAtTime(190, now + bDur);
        env.gain.setValueAtTime(0.0008, now);
        env.gain.linearRampToValueAtTime(0.115, now + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0008, now + bDur);
        osc.connect(flt);
        flt.connect(env);
        env.connect(bus);
        attachMusicCleanup(osc, [osc, flt, env]);
        osc.start(now);
        osc.stop(now + bDur + 0.02);
      } catch (_) {}
      // Warm sub reinforcement
      playMusicOsc(c, bus, bf, bf, 'sine', now, bDur, 0.095, 0.006, 0, 0);
    }

    // Soft punchy kick on 4-on-the-floor
    if (s === 0 || s === 4 || s === 8 || s === 12) {
      playMusicOsc(c, bus, 118, 43, 'sine', now, 0.145, 0.22, 0.004, 0, 0);
    }

    // Gated 80s snare on 4 & 12
    if (s === 4 || s === 12) {
      playMusicOsc(c, bus, 195, 118, 'triangle', now, 0.11, 0.10, 0.004, 900, 0);
      playMusicNoise(c, bus, now, 0.155, 0.115, 'bandpass', 1450, 0.9);
    }

    // Soft off-beat synth hi-hat
    if (s % 2 === 1) {
      const accent = (s % 4 === 3) ? 0.038 : 0.022;
      playMusicNoise(c, bus, now, 0.032, accent, 'highpass', 7400, 1.0);
    }

    // Sparkling retro synth arpeggio
    if (s % 2 === 0 || s === 5 || s === 11 || s === 14) {
      const idx = VICE_ARP_PATTERN[s] % chord.notes.length;
      const arpMidi = chord.notes[idx] + 12;
      const af = midiToFreq(arpMidi);
      playMusicOsc(c, bus, af, af, 'triangle', now, stepSec * 1.15, 0.044, 0.005, 3400, 3);
      playMusicOsc(c, bus, af * 2, af * 2, 'sine', now, stepSec * 0.65, 0.016, 0.004, 4800, 0);
    }
  }

  // Station 1: SOL TROPICAL (102 BPM — Miami Sunset: Dm7 - G7 - Cmaj7 - Am7)
  const SOL_TROPICAL_CHORDS = [
    { notes: [50, 53, 57, 60], bass: 38, fifth: 45, lead: [69, 72, 74, 72, 69, 65, 69, 72] }, // Dm7
    { notes: [50, 53, 55, 59], bass: 43, fifth: 38, lead: [71, 74, 77, 74, 71, 67, 71, 74] }, // G7
    { notes: [48, 52, 55, 59], bass: 36, fifth: 43, lead: [72, 76, 79, 76, 72, 67, 71, 72] }, // Cmaj7
    { notes: [48, 52, 55, 57], bass: 45, fifth: 40, lead: [72, 69, 67, 69, 72, 76, 72, 69] }  // Am7
  ];

  function scheduleSolTropicalStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = SOL_TROPICAL_CHORDS[bar];

    // Warm electric piano syncopated sunset chords
    if (s === 0 || s === 3 || s === 6 || s === 10) {
      const epDur = stepSec * (s === 10 ? 5.2 : 2.8);
      const vel = (s === 0) ? 0.052 : 0.038;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMusicOsc(c, bus, f, f, 'sine', now, epDur, vel, 0.01, 1900, 0);
        playMusicOsc(c, bus, f * 2, f * 2, 'triangle', now, epDur * 0.45, vel * 0.28, 0.005, 2400, 4);
      }
    }

    // Bouncy tropical bassline
    if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14) {
      const useFifth = (s === 6 || s === 11 || s === 14);
      const bf = midiToFreq(useFifth ? chord.fifth : chord.bass);
      const bDur = stepSec * 1.9;
      playMusicOsc(c, bus, bf, bf, 'triangle', now, bDur, 0.135, 0.008, 540, 0);
      playMusicOsc(c, bus, bf, bf, 'sine', now, bDur, 0.10, 0.008, 0, 0);
    }

    // Bright marimba / steel-pan lead riff
    if (s === 0 || s === 2 || s === 5 || s === 8 || s === 10 || s === 12 || s === 14) {
      const leadIdx = Math.floor(s / 2) % chord.lead.length;
      const lf = midiToFreq(chord.lead[leadIdx]);
      playMusicOsc(c, bus, lf, lf, 'sine', now, stepSec * 1.3, 0.068, 0.004, 4200, 0);
      playMusicOsc(c, bus, lf * 2, lf * 2, 'sine', now, stepSec * 0.5, 0.026, 0.003, 5200, 6);
      playMusicOsc(c, bus, lf * 4, lf * 4, 'triangle', now, stepSec * 0.18, 0.012, 0.002, 6000, 0);
    }

    // Warm tropical kick
    if (s === 0 || s === 6 || s === 8 || s === 12) {
      playMusicOsc(c, bus, 108, 46, 'sine', now, 0.13, 0.18, 0.004, 0, 0);
    }

    // Woody rimshot percussion
    if (s === 3 || s === 6 || s === 10 || s === 14) {
      playMusicOsc(c, bus, 940, 620, 'triangle', now, 0.032, 0.052, 0.002, 2200, 0);
      playMusicNoise(c, bus, now, 0.022, 0.045, 'bandpass', 1800, 2.4);
    }

    // Gentle 16th shaker groove
    const shakerGain = (s % 4 === 0) ? 0.036 : ((s % 2 === 0) ? 0.024 : 0.015);
    playMusicNoise(c, bus, now, 0.026, shakerGain, 'bandpass', 6400, 1.8);
  }

  // Station 2: SUNSET LO-FI (84 BPM — Chill Cruise: Fmaj7 - Em7 - Dm7 - Cmaj7)
  const SUNSET_LOFI_CHORDS = [
    { notes: [53, 57, 60, 64], bass: 41 }, // Fmaj7
    { notes: [52, 55, 59, 62], bass: 40 }, // Em7
    { notes: [50, 53, 57, 60], bass: 38 }, // Dm7
    { notes: [48, 52, 55, 59], bass: 36 }  // Cmaj7
  ];

  function scheduleSunsetLofiStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = SUNSET_LOFI_CHORDS[bar];

    // Lush Rhodes 7th chords (gentle warm re-trigger on step 10)
    if (s === 0 || s === 10) {
      const rhDur = stepSec * (s === 0 ? 10.2 : 5.8);
      const vel = (s === 0) ? 0.056 : 0.036;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMusicOsc(c, bus, f, f, 'sine', now, rhDur, vel, 0.025, 1350, (i % 2 === 0 ? -4 : 4));
        playMusicOsc(c, bus, f * 3, f * 3, 'sine', now, rhDur * 0.22, vel * 0.16, 0.006, 2200, 0);
      }
    }

    // Mellow sine sub-bass
    if (s === 0 || s === 7 || s === 10 || s === 14) {
      const bf = midiToFreq(chord.bass + (s === 14 ? 7 : 0));
      const bDur = stepSec * (s === 0 ? 4.8 : 2.6);
      playMusicOsc(c, bus, bf, bf, 'sine', now, bDur, 0.165, 0.022, 320, 0);
    }

    // Soft dusty boom-bap kick
    if (s === 0 || s === 7 || s === 10) {
      playMusicOsc(c, bus, 96, 40, 'sine', now, 0.16, 0.185, 0.006, 260, 0);
    }

    // Dusty lo-fi snare on 4 & 12
    if (s === 4 || s === 12) {
      playMusicOsc(c, bus, 168, 108, 'triangle', now, 0.095, 0.075, 0.005, 720, 0);
      playMusicNoise(c, bus, now, 0.115, 0.068, 'bandpass', 1150, 1.1);
    }

    // Soft brushed 8th hi-hat
    if (s % 2 === 0) {
      const hatGain = (s % 4 === 0) ? 0.026 : 0.016;
      playMusicNoise(c, bus, now, 0.036, hatGain, 'bandpass', 5200, 1.4);
    }
  }

  function tickMusicStep() {
    if (muted || !unlocked || !ctx || ctx.state !== 'running') return;
    if (missionMusicMood !== 'off') return;
    const station = getCurrentStation();
    if (!station || station.id === 'off' || station.bpm <= 0) return;
    const bus = ensureMusicBus(ctx);
    if (!bus) return;

    const now = ctx.currentTime + 0.015;
    const stepSec = 60 / (station.bpm * 4);
    const step = musicStep;
    musicStep = (musicStep + 1) % 64;

    if (station.id === 'vice_fm') {
      scheduleViceFmStep(ctx, bus, now, step, stepSec);
    } else if (station.id === 'sol_tropical') {
      scheduleSolTropicalStep(ctx, bus, now, step, stepSec);
    } else if (station.id === 'sunset_lofi') {
      scheduleSunsetLofiStep(ctx, bus, now, step, stepSec);
    }

    // Dynamic combat / chase percussion layer when heat or shootout intensity rises
    if (combatIntensity >= 0.35) {
      const intensityNorm = Math.min(1, (combatIntensity - 0.35) / 0.65);
      const s = step % 16;
      const isAccent = (s % 4 === 2);
      const isOffbeat = (s % 2 === 1);
      const hatGain = (0.012 + intensityNorm * 0.024) * (isAccent ? 1.35 : (isOffbeat ? 1.0 : 0.72));
      const hatDur = isAccent ? 0.042 : 0.024;
      playMusicNoise(ctx, bus, now, hatDur, hatGain, 'highpass', 7800 + intensityNorm * 900, 1.25);

      // Subtle driving syncopated pulse at higher combat intensity
      if (combatIntensity >= 0.6 && (s === 2 || s === 6 || s === 10 || s === 14)) {
        const percGain = 0.018 + intensityNorm * 0.022;
        playMusicOsc(ctx, bus, 175, 88, 'triangle', now, 0.048, percGain, 0.003, 950, 0);
      }
    }
  }

  function stopMusicScheduler() {
    if (musicTimer !== null) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  function startMusicScheduler(forceRestart) {
    if (!forceRestart && musicTimer !== null) return;
    stopMusicScheduler();
    const station = getCurrentStation();
    if (!station || station.id === 'off' || station.bpm <= 0) return;
    const stepMs = Math.max(90, Math.round(60000 / (station.bpm * 4)));
    musicTimer = setInterval(tickMusicStep, stepMs);
  }

  function setRadioStationInternal(idx) {
    let nextIdx = currentStationIdx;
    if (typeof idx === 'string') {
      const found = RADIO_STATIONS.findIndex((st) => st.id === idx || st.name === idx);
      if (found >= 0) nextIdx = found;
    } else if (typeof idx === 'number' && isFinite(idx)) {
      const n = RADIO_STATIONS.length;
      nextIdx = ((Math.floor(idx) % n) + n) % n;
    }
    currentStationIdx = nextIdx;
    musicStep = 0;

    const station = getCurrentStation();
    if (station.id === 'off') {
      stopMusicScheduler();
      updateMusicGain(0.18);
    } else {
      if (ctx) {
        ensureMusicBus(ctx);
        updateMusicGain(0.22);
      }
      if (unlocked && !muted) {
        startMusicScheduler(true);
      }
    }
    return getRadioStationInternal();
  }

  function cycleRadioStationInternal() {
    return setRadioStationInternal((currentStationIdx + 1) % RADIO_STATIONS.length);
  }

  function getRadioStationInternal() {
    const st = getCurrentStation();
    return {
      index: currentStationIdx,
      id: st.id,
      name: st.name,
      bpm: st.bpm,
      genre: st.genre
    };
  }

  function setMusicContextInternal(inVehicle) {
    const next = !!inVehicle;
    if (next === musicInVehicle) return;
    musicInVehicle = next;
    if (ctx) {
      ensureMusicBus(ctx);
      updateMusicGain(0.28);
    }
  }

  function setCombatIntensityInternal(level) {
    const clamped = (typeof level === 'number' && isFinite(level))
      ? Math.max(0, Math.min(1, level))
      : 0;
    combatIntensity = clamped;
    if (musicFilter && ctx) {
      try {
        const targetCutoff = 9500 + combatIntensity * 4000;
        const targetQ = 0.6 + combatIntensity * 0.35;
        safeSetTarget(musicFilter.frequency, targetCutoff, ctx.currentTime, 0.35);
        safeSetTarget(musicFilter.Q, targetQ, ctx.currentTime, 0.35);
      } catch (_) {}
    }
    return combatIntensity;
  }

  // =========================================================================
  // 1B. Dynamic Adaptive Mission Soundtrack Engine (5 Moods + Smooth Ducking)
  // =========================================================================
  const MISSION_MUSIC_MOODS = {
    tension: { bpm: 104, gain: 0.16, filterFreq: 3200, filterQ: 0.8 },
    chase:   { bpm: 132, gain: 0.20, filterFreq: 9500, filterQ: 0.9 },
    heist:   { bpm: 124, gain: 0.19, filterFreq: 8200, filterQ: 1.0 },
    club:    { bpm: 118, gain: 0.18, filterFreq: 8800, filterQ: 0.75 },
    boss:    { bpm: 138, gain: 0.21, filterFreq: 10500, filterQ: 1.05 }
  };

  // Mood progressions
  // Tension: Dm - Bb - Gm - A7 (moody 80s Vice City suspense)
  const MISSION_TENSION_CHORDS = [
    { notes: [50, 53, 57, 62], bass: 38 }, // Dm
    { notes: [46, 50, 53, 58], bass: 34 }, // Bb
    { notes: [43, 46, 50, 55], bass: 31 }, // Gm
    { notes: [45, 49, 52, 55], bass: 33 }  // A7
  ];

  // Chase: Am - F - G - Em (high-octane Miami synthwave / outrun)
  const MISSION_CHASE_CHORDS = [
    { bass: 33, arp: [45, 48, 52, 57], lead: [69, 0, 72, 0, 76, 72, 74, 0, 69, 0, 72, 74, 76, 0, 79, 76] },
    { bass: 29, arp: [41, 45, 48, 53], lead: [65, 0, 69, 0, 72, 69, 72, 0, 77, 0, 76, 72, 69, 0, 72, 0] },
    { bass: 31, arp: [43, 47, 50, 55], lead: [67, 0, 71, 0, 74, 71, 74, 0, 79, 0, 76, 74, 71, 0, 74, 0] },
    { bass: 28, arp: [40, 43, 47, 52], lead: [64, 0, 67, 0, 71, 67, 71, 74, 76, 0, 74, 71, 67, 0, 71, 0] }
  ];

  // Heist: Cm - Ab - Fm - G7 (dark urgent vault heist)
  const MISSION_HEIST_CHORDS = [
    { notes: [48, 51, 55, 60], bass: 36, tension: 72 }, // Cm
    { notes: [44, 48, 51, 56], bass: 32, tension: 75 }, // Ab
    { notes: [41, 44, 48, 53], bass: 29, tension: 77 }, // Fm
    { notes: [43, 47, 50, 53], bass: 31, tension: 79 }  // G7
  ];

  // Club: Fm7 - DbMaj7 - Bbm7 - C7 (groovy Vice City nightclub)
  const MISSION_CLUB_CHORDS = [
    { notes: [53, 56, 60, 63], bass: 41, fifth: 48 }, // Fm7
    { notes: [49, 53, 56, 60], bass: 37, fifth: 44 }, // DbMaj7
    { notes: [46, 49, 53, 56], bass: 34, fifth: 41 }, // Bbm7
    { notes: [48, 52, 55, 58], bass: 36, fifth: 43 }  // C7
  ];

  // Boss: Em - C - D - B7 (dramatic epic finale)
  const MISSION_BOSS_CHORDS = [
    { notes: [52, 55, 59, 64], bass: 40, lead: [64, 0, 67, 71, 76, 0, 74, 71, 67, 0, 71, 0, 76, 74, 71, 67] },
    { notes: [48, 52, 55, 60], bass: 36, lead: [72, 0, 71, 67, 72, 0, 76, 0, 79, 0, 76, 72, 71, 0, 67, 0] },
    { notes: [50, 54, 57, 62], bass: 38, lead: [74, 0, 71, 69, 74, 0, 78, 0, 81, 0, 78, 74, 71, 0, 74, 0] },
    { notes: [47, 51, 54, 57], bass: 35, lead: [71, 0, 75, 0, 78, 0, 75, 71, 78, 75, 71, 66, 71, 0, 75, 78] }
  ];

  function ensureMissionMusicBus(c) {
    if (!c) return null;
    if (missionMusicGain && missionMusicFilter) return missionMusicFilter;
    try {
      const master = getMasterBus(c);
      missionMusicGain = c.createGain();
      const cfg = MISSION_MUSIC_MOODS[missionMusicMood];
      const base = cfg ? cfg.gain : 0;
      const initLevel = (muted || !cfg) ? 0 : (voiceDuckActive ? base * 0.55 : base);
      missionMusicGain.gain.setValueAtTime(initLevel, c.currentTime);

      missionMusicFilter = c.createBiquadFilter();
      missionMusicFilter.type = 'lowpass';
      missionMusicFilter.frequency.setValueAtTime(cfg ? cfg.filterFreq : 8500, c.currentTime);
      missionMusicFilter.Q.setValueAtTime(cfg ? cfg.filterQ : 0.85, c.currentTime);

      missionMusicFilter.connect(missionMusicGain);
      missionMusicGain.connect(master);
      return missionMusicFilter;
    } catch (_) {
      return null;
    }
  }

  function updateMissionMusicGain(tau) {
    if (!missionMusicGain || !ctx) return;
    try {
      const cfg = MISSION_MUSIC_MOODS[missionMusicMood];
      const base = cfg ? cfg.gain : 0;
      const target = (muted || !cfg) ? 0 : (voiceDuckActive ? base * 0.55 : base);
      const timeConst = (typeof tau === 'number' && tau > 0) ? tau : 0.22;
      safeSetTarget(missionMusicGain.gain, target, ctx.currentTime, timeConst);
      if (missionMusicFilter && cfg) {
        safeSetTarget(missionMusicFilter.frequency, cfg.filterFreq, ctx.currentTime, Math.max(0.18, timeConst));
        safeSetTarget(missionMusicFilter.Q, cfg.filterQ, ctx.currentTime, Math.max(0.18, timeConst));
      }
    } catch (_) {}
  }

  function playMissionFilteredSaw(c, bus, freq, now, dur, peakGain, startCutoff, endCutoff, q, detuneCents) {
    try {
      const osc = c.createOscillator();
      const flt = c.createBiquadFilter();
      const env = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      if (detuneCents) osc.detune.setValueAtTime(detuneCents, now);

      flt.type = 'lowpass';
      flt.Q.setValueAtTime(q || 2.2, now);
      flt.frequency.setValueAtTime(Math.max(60, startCutoff || 900), now);
      if (endCutoff && endCutoff !== startCutoff) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(60, endCutoff), now + dur);
      }

      env.gain.setValueAtTime(0.0008, now);
      env.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.012, dur * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      osc.connect(flt);
      flt.connect(env);
      env.connect(bus);
      attachMusicCleanup(osc, [osc, flt, env]);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  }

  function scheduleMissionTensionStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = MISSION_TENSION_CHORDS[bar];

    // Moody 80s Vice City synth bass pulse (lowpass-filtered saw + triangle sub)
    if (s % 2 === 0) {
      const oct = (s === 6 || s === 14) ? 12 : 0;
      const bf = midiToFreq(chord.bass + oct);
      const bDur = stepSec * 1.65;
      playMissionFilteredSaw(c, bus, bf, now, bDur, 0.145, 580, 170, 2.4, 0);
      playMusicOsc(c, bus, bf, bf, 'triangle', now, bDur, 0.115, 0.008, 340, 0);
    }

    // Atmospheric minor pad chord swells on bar start
    if (s === 0) {
      const padDur = stepSec * 15.6;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMusicOsc(c, bus, f, f, 'triangle', now, padDur, 0.042, 0.28, 1050, -8);
        playMusicOsc(c, bus, f, f, 'sine', now, padDur, 0.036, 0.34, 1250, 8);
      }
    }

    // Deep subtle heartbeat kick
    if (s === 0 || s === 10) {
      playMusicOsc(c, bus, 92, 38, 'sine', now, 0.16, 0.21, 0.005, 220, 0);
    }

    // Subtle rimshot ticks
    if (s === 6 || s === 10 || s === 14) {
      const rimGain = (s === 10) ? 0.032 : 0.048;
      playMusicOsc(c, bus, 1020, 680, 'triangle', now, 0.026, rimGain, 0.002, 2400, 0);
      playMusicNoise(c, bus, now, 0.018, rimGain * 0.85, 'bandpass', 2100, 2.6);
    }
  }

  function scheduleMissionChaseStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = MISSION_CHASE_CHORDS[bar];

    // Driving 16th-note arpeggiated synthwave bassline
    const bassOct = (s % 4 === 2 || s === 15) ? 12 : 0;
    const arpNote = (s % 2 === 1) ? chord.arp[(s >> 1) % chord.arp.length] : (chord.bass + bassOct);
    const bf = midiToFreq(arpNote);
    playMissionFilteredSaw(c, bus, bf, now, stepSec * 0.92, 0.135, 1180, 260, 2.8, 0);
    if (s % 2 === 0) {
      playMusicOsc(c, bus, midiToFreq(chord.bass), midiToFreq(chord.bass), 'sine', now, stepSec * 1.4, 0.11, 0.005, 0, 0);
    }

    // Punchy four-on-the-floor kick drum
    if (s === 0 || s === 4 || s === 8 || s === 12) {
      playMusicOsc(c, bus, 132, 42, 'sine', now, 0.135, 0.26, 0.003, 0, 0);
      playMusicOsc(c, bus, 220, 68, 'triangle', now, 0.045, 0.09, 0.002, 520, 0);
    }

    // Crisp gated snare on beats 2 & 4
    if (s === 4 || s === 12) {
      playMusicOsc(c, bus, 210, 118, 'triangle', now, 0.105, 0.13, 0.003, 1100, 0);
      playMusicNoise(c, bus, now, 0.145, 0.14, 'bandpass', 1850, 0.95);
    }

    // Crisp 16th hi-hats
    const hatAccent = (s % 4 === 2) ? 0.048 : ((s % 2 === 1) ? 0.032 : 0.018);
    playMusicNoise(c, bus, now, (s % 4 === 2) ? 0.042 : 0.022, hatAccent, 'highpass', 7800, 1.1);

    // Bright lead synth hook
    const leadMidi = chord.lead[s];
    if (leadMidi > 0) {
      const lf = midiToFreq(leadMidi);
      playMissionFilteredSaw(c, bus, lf, now, stepSec * 1.6, 0.072, 3800, 1400, 1.4, -5);
      playMusicOsc(c, bus, lf, lf, 'triangle', now, stepSec * 1.5, 0.045, 0.006, 4200, 6);
    }
  }

  function scheduleMissionHeistStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = MISSION_HEIST_CHORDS[bar];

    // Intense dark pulsing synth bass
    if (s % 2 === 0 || s === 7 || s === 11 || s === 15) {
      const oct = (s === 6 || s === 11 || s === 15) ? 12 : 0;
      const bf = midiToFreq(chord.bass + oct);
      const bDur = stepSec * (s % 2 === 0 ? 1.45 : 0.85);
      playMissionFilteredSaw(c, bus, bf, now, bDur, 0.15, 920 + bar * 90, 210, 3.0, 0);
      playMusicOsc(c, bus, bf, bf, 'sine', now, bDur, 0.105, 0.005, 0, 0);
    }

    // Tight heist kick & snare
    if (s === 0 || s === 6 || s === 8 || s === 12) {
      playMusicOsc(c, bus, 122, 40, 'sine', now, 0.13, 0.24, 0.003, 0, 0);
    }
    if (s === 4 || s === 12) {
      playMusicOsc(c, bus, 195, 110, 'triangle', now, 0.095, 0.115, 0.003, 980, 0);
      playMusicNoise(c, bus, now, 0.12, 0.125, 'bandpass', 1650, 1.0);
    }

    // Syncopated hi-hats
    if (s % 2 === 1 || s === 2 || s === 6 || s === 10 || s === 14) {
      const isOpen = (s === 14);
      const hg = isOpen ? 0.052 : ((s % 4 === 2) ? 0.04 : 0.026);
      playMusicNoise(c, bus, now, isOpen ? 0.075 : 0.024, hg, 'highpass', 7600, 1.3);
    }

    // Urgent brassy minor stabs
    if (s === 0 || s === 3 || s === 10) {
      const stabDur = stepSec * (s === 10 ? 2.4 : 1.5);
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMissionFilteredSaw(c, bus, f, now, stabDur, 0.046, 2100, 480, 1.6, i % 2 === 0 ? -6 : 6);
      }
    }

    // Escalating tension ostinato layer (grows brighter & denser across bars 0..3)
    if (s % 4 === 2 || (bar >= 2 && s % 2 === 1)) {
      const tf = midiToFreq(chord.tension + (s % 8 === 6 ? 3 : 0));
      const tGain = 0.024 + bar * 0.008;
      playMusicOsc(c, bus, tf, tf, 'triangle', now, stepSec * 0.85, tGain, 0.004, 2400 + bar * 450, 0);
    }
  }

  function scheduleMissionClubStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = MISSION_CLUB_CHORDS[bar];

    // Groovy Vice City nightclub bassline (funky octave bounce)
    if (s === 0 || s === 2 || s === 3 || s === 6 || s === 8 || s === 10 || s === 11 || s === 14) {
      const useOct = (s === 2 || s === 6 || s === 10 || s === 14);
      const note = (s === 11) ? chord.fifth : (chord.bass + (useOct ? 12 : 0));
      const bf = midiToFreq(note);
      const bDur = stepSec * (useOct ? 1.1 : 1.5);
      playMissionFilteredSaw(c, bus, bf, now, bDur, 0.135, 1080, 260, 2.5, 0);
      playMusicOsc(c, bus, bf, bf, 'sine', now, bDur, 0.11, 0.005, 0, 0);
    }

    // Funky off-beat chord stabs
    if (s === 2 || s === 6 || s === 10 || s === 14) {
      const stabDur = stepSec * 1.45;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMusicOsc(c, bus, f, f, 'triangle', now, stabDur, 0.044, 0.008, 2600, i % 2 === 0 ? -5 : 5);
        playMusicOsc(c, bus, f, f, 'sine', now, stabDur * 0.8, 0.032, 0.006, 3200, 0);
      }
    }

    // Steady four-on-the-floor dance kick
    if (s === 0 || s === 4 || s === 8 || s === 12) {
      playMusicOsc(c, bus, 126, 44, 'sine', now, 0.145, 0.25, 0.003, 0, 0);
    }

    // Crisp dance clap / snare on 2 & 4
    if (s === 4 || s === 12) {
      playMusicNoise(c, bus, now, 0.11, 0.125, 'bandpass', 1950, 1.15);
      playMusicOsc(c, bus, 220, 130, 'triangle', now, 0.075, 0.075, 0.003, 1200, 0);
    }

    // Disco off-beat open/closed hi-hat
    if (s % 2 === 0) {
      const isOff = (s % 4 === 2);
      playMusicNoise(c, bus, now, isOff ? 0.085 : 0.022, isOff ? 0.052 : 0.022, 'highpass', 7400, 1.1);
    }
  }

  function scheduleMissionBossStep(c, bus, now, step, stepSec) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = MISSION_BOSS_CHORDS[bar];

    // Epic minor-key driving 16th bass
    const oct = (s % 4 === 2 || s === 15) ? 12 : 0;
    const bf = midiToFreq(chord.bass + oct);
    playMissionFilteredSaw(c, bus, bf, now, stepSec * 0.92, 0.155, 1350, 240, 2.9, 0);
    if (s % 2 === 0) {
      playMusicOsc(c, bus, midiToFreq(chord.bass), midiToFreq(chord.bass), 'sine', now, stepSec * 1.4, 0.125, 0.004, 0, 0);
    }

    // Dramatic dark brass pad swell on bar 0 & 2
    if (s === 0 && (bar === 0 || bar === 2)) {
      const padDur = stepSec * 15.5;
      for (let i = 0; i < chord.notes.length; i++) {
        const f = midiToFreq(chord.notes[i]);
        playMissionFilteredSaw(c, bus, f, now, padDur, 0.032, 1250, 620, 1.1, i % 2 === 0 ? -9 : 9);
      }
    }

    // Heavy driving kick & double-kick percussion
    if (s === 0 || s === 3 || s === 4 || s === 8 || s === 10 || s === 12 || s === 14) {
      const strong = (s % 4 === 0);
      playMusicOsc(c, bus, strong ? 138 : 118, 38, 'sine', now, 0.135, strong ? 0.27 : 0.18, 0.003, 0, 0);
    }

    // Heavy snare on 2 & 4
    if (s === 4 || s === 12) {
      playMusicOsc(c, bus, 215, 108, 'triangle', now, 0.115, 0.145, 0.003, 1200, 0);
      playMusicNoise(c, bus, now, 0.16, 0.155, 'bandpass', 1700, 0.85);
    }

    // Dramatic tom fills on end of bar 3
    if (bar === 3 && (s === 13 || s === 14 || s === 15)) {
      const tomStart = s === 13 ? 175 : (s === 14 ? 142 : 112);
      playMusicOsc(c, bus, tomStart, tomStart * 0.48, 'triangle', now, 0.13, 0.18, 0.003, 720, 0);
      playMusicNoise(c, bus, now, 0.06, 0.065, 'bandpass', 900, 1.2);
    }

    // Aggressive 16th hi-hats
    if (s % 2 === 1) {
      playMusicNoise(c, bus, now, 0.03, 0.038, 'highpass', 8200, 1.15);
    }

    // Heroic / menacing synth lead
    const leadMidi = chord.lead[s];
    if (leadMidi > 0) {
      const lf = midiToFreq(leadMidi);
      playMissionFilteredSaw(c, bus, lf, now, stepSec * 1.65, 0.078, 4200, 1600, 1.5, -7);
      playMusicOsc(c, bus, lf, lf, 'square', now, stepSec * 1.35, 0.032, 0.005, 2800, 7);
    }
  }

  function setMissionMusicInternal(mood) {
    let next = 'off';
    if (typeof mood === 'string') {
      const key = mood.trim().toLowerCase();
      if (key && key !== 'off' && key !== 'none' && MISSION_MUSIC_MOODS[key]) {
        next = key;
      }
    }
    const prev = missionMusicMood;
    missionMusicMood = next;

    if (next !== prev) {
      missionMusicStep = 0;
      const cfg = MISSION_MUSIC_MOODS[next];
      // Pre-seed accumulator so beat 0 triggers cleanly on first updateMissionMusic(dt)
      missionMusicAccum = cfg ? (60 / (cfg.bpm * 4)) * 0.99 : 0;
    }

    if (ctx) {
      if (next !== 'off') {
        ensureMissionMusicBus(ctx);
        updateMissionMusicGain(0.22);
        updateMusicGain(0.22);
      } else {
        updateMissionMusicGain(0.28);
        updateMusicGain(0.35);
        if (unlocked && !muted && musicTimer === null && getCurrentStation().id !== 'off') {
          ensureMusicBus(ctx);
          startMusicScheduler();
        }
      }
    }
    return missionMusicMood;
  }

  function updateMissionMusicInternal(dt) {
    if (muted || missionMusicMood === 'off') return;
    if (typeof dt !== 'number' || !isFinite(dt) || dt <= 0) return;
    const cfg = MISSION_MUSIC_MOODS[missionMusicMood];
    if (!cfg) return;
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    const bus = ensureMissionMusicBus(c);
    if (!bus) return;

    const safeDt = Math.min(dt, 0.15);
    const stepSec = 60 / (cfg.bpm * 4);
    missionMusicAccum += safeDt;

    let stepsScheduled = 0;
    while (missionMusicAccum >= stepSec && stepsScheduled < 2) {
      missionMusicAccum -= stepSec;
      const now = c.currentTime + 0.015 + stepsScheduled * stepSec;
      const step = missionMusicStep;
      missionMusicStep = (missionMusicStep + 1) % 64;
      stepsScheduled++;

      if (missionMusicMood === 'tension') {
        scheduleMissionTensionStep(c, bus, now, step, stepSec);
      } else if (missionMusicMood === 'chase') {
        scheduleMissionChaseStep(c, bus, now, step, stepSec);
      } else if (missionMusicMood === 'heist') {
        scheduleMissionHeistStep(c, bus, now, step, stepSec);
      } else if (missionMusicMood === 'club') {
        scheduleMissionClubStep(c, bus, now, step, stepSec);
      } else if (missionMusicMood === 'boss') {
        scheduleMissionBossStep(c, bus, now, step, stepSec);
      }
    }
    if (missionMusicAccum > stepSec) {
      missionMusicAccum = missionMusicAccum % stepSec;
    }
  }

  // =========================================================================
  // 2. Spoken Voiceover & NPC Vocal System (Web Speech API + Formant Synth)
  // =========================================================================
  // Rich 146-line Leonida Dialogue Bank (GTA / Vice City / Total Overdose flavor)
  const DIALOGUE = {
    player_car: [
      "Now we're talking.",
      "Purrs like a gator in the Keys.",
      "Hope they've got good insurance.",
      "Borrowed—indefinitely.",
      "Nice leather. I'll try not to scratch it.",
      "Keys in the ignition? Don't mind if I do.",
      "Built for Ocean Drive, driven like a getaway.",
      "Ooh, still got that new-car smell.",
      "Let's see what this baby does on the causeway.",
      "Sorry pal, I'm in a bit of a rush."
    ],
    player_combat: [
      "Too slow!",
      "Stay down!",
      "Welcome to Vice City!",
      "Reloading—cover me!",
      "That's gonna leave a mark.",
      "Should've stayed off my block!",
      "Special delivery from Leonida!",
      "Who else wants a piece?",
      "Wrong neighborhood, wrong day!",
      "Keep your head down—it's raining brass!",
      "Lights out, amigo!",
      "Just getting warmed up!"
    ],
    player_wanted_clear: [
      "Lost 'em in the palms.",
      "Too fast for LPD.",
      "All clear. Back to business.",
      "Nothing but sunset and open road.",
      "Heat's off. Time to breathe.",
      "Better luck next shift, officers."
    ],
    player_interior: [
      "Let's see what's inside.",
      "Air conditioning—finally.",
      "Place looks busy tonight.",
      "Alright, keep it cool and look around.",
      "Beats the humidity out there.",
      "Smells like neon and bad decisions."
    ],
    player_reload: [
      "Reloading—cover me!",
      "Fresh mag, back in business!",
      "Hold on, swapping mags!",
      "Dry—give me a second!"
    ],
    player_switch: [
      "I've got point.",
      "My turn. Stay sharp.",
      "Alright, let's handle this.",
      "Switching over—watch my six."
    ],
    jason_car: [
      "Keys in the dash—classic Leonida.",
      "Handles way smoother than Brian's old skiff.",
      "Let's open her up on the causeway.",
      "Alright, steady hands. Let's roll.",
      "Not bad. Just hope the plates are clean.",
      "Easy ride. Lucia's gonna want the wheel next."
    ],
    jason_combat: [
      "Stay down and stay quiet!",
      "Just like basic—keep your head low!",
      "Check your corners!",
      "You picked the wrong guy to corner!",
      "Reloading—watch the flank!",
      "Drop 'em before they call backup!"
    ],
    jason_switch: [
      "Got it from here, Lucia.",
      "Jason on point. Let's move.",
      "I'll take the heavy lift.",
      "Alright, I'm up. Stay behind cover."
    ],
    jason_wanted_clear: [
      "Heat's gone. Back to the Keys rhythm.",
      "Shook 'em clean. Let's lay low.",
      "No sirens, no problem.",
      "All clear—keep it under the radar."
    ],
    lucia_car: [
      "Ooh, yeah—now this is my kind of ride.",
      "Hope they won't miss it too much.",
      "Hold on tight, I don't drive slow.",
      "Vice City looks better at a hundred miles an hour.",
      "Let's see what she's got!",
      "Better than a parole bus, that's for sure."
    ],
    lucia_combat: [
      "Come on, is that all you've got?!",
      "Back off—I'm not going back inside!",
      "Keep moving! Don't let 'em box us in!",
      "Too slow, sweetheart!",
      "Lights out—next!",
      "Try that again and see what happens!"
    ],
    lucia_switch: [
      "My turn, Jason. Watch and learn.",
      "Lucia's up—let's finish this.",
      "Step aside, I've got a cleaner angle.",
      "I'm on it. Keep your eyes open."
    ],
    lucia_wanted_clear: [
      "Too quick for LPD. We're ghosts.",
      "Coast is clear. Breathe easy.",
      "They'll never pin that one on us.",
      "Back in the clear—let's keep moving."
    ],
    civ_tourist: [
      "Take a picture by the palms before the sun drops!",
      "Is this Ocean Drive or did we take a wrong turn?",
      "Wait—was that a supercar or a spaceship?",
      "Honey, check the map, I think we missed the boardwalk.",
      "I love the neon here, it's just like the postcards!",
      "Do all the locals drive like stunt performers?",
      "Twelve bucks for a coconut? Must be tourist season.",
      "We're staying down by Vice Beach—assuming we survive crossing the street.",
      "Look at the flamingos on that hotel sign!",
      "My sunscreen gave up twenty minutes ago.",
      "Is that siren part of the ambiance?",
      "Best vacation ever—just don't tell my insurance agent."
    ],
    civ_local: [
      "Humidity's ninety percent and my AC just quit.",
      "Another Tuesday on the Vice Causeway.",
      "If you're not doing eighty in the left lane, move over.",
      "You can smell the cafecito from three blocks away.",
      "Tourists stop in the middle of the crosswalk every single time.",
      "Rain at three, sunshine at three-oh-five—classic Leonida.",
      "I've lived here ten years and I still don't trust that intersection.",
      "Grab a Cuban sandwich before the lunch rush hits.",
      "Rent went up again, and my view is still a parking garage.",
      "Watch the iguanas—they drop out of the palms when it cools off.",
      "Everybody's a DJ or a boat captain down here.",
      "Keep it moving, pal, some of us actually work in this town."
    ],
    civ_business: [
      "Tell the broker we close before five or I walk.",
      "No, I don't care what the permit says—get it signed.",
      "My dry cleaner charges more than my marina slip.",
      "Put it on the corporate card and don't ask questions.",
      "I'm late for a waterfront pitch—watch the suit!",
      "If the deal goes south, we're moving the office to the Keys.",
      "Half this skyline was built on handshake deals and espresso.",
      "Reschedule the call—some maniac's tearing up the boulevard.",
      "Time is money, and Vice traffic is robbing me blind.",
      "Send the wire now, ask the lawyers later."
    ],
    civ_beachgoer: [
      "Water's warm, waves are clean—couldn't ask for better.",
      "Pass the shades, that glare off the bay is brutal.",
      "Sand in my sandals, salt in my hair, zero regrets.",
      "Turn up the radio—that's my track!",
      "Saw a pod of dolphins out past the pier this morning.",
      "I'm not leaving this beach until the neon comes on.",
      "Who needs a nine-to-five when you've got Vice Beach?",
      "Grab a cold drink before the sunset crowd rolls in.",
      "Perfect breeze off the Atlantic today.",
      "Watch the volleyball, dude!"
    ],
    civ_biker: [
      "Two wheels, open throttle, nothing else matters.",
      "Loud pipes save lives, brother.",
      "Chrome's polished and the tank's full—let's ride.",
      "Four-wheelers never check their mirrors in this city.",
      "See you at the roadhouse down by the docks.",
      "That engine sounds sweet—what's under the hood?",
      "Don't touch the bike unless you want a problem.",
      "Nothing beats a midnight run across the causeway.",
      "Keep your bumper off my tailpipe, pal.",
      "Born for the highway, stuck in Vice traffic."
    ],
    civ_panic: [
      "Whoa—get down! Somebody's shooting!",
      "I'm out of here! Run!",
      "Call nine-one-one! He's crazy!",
      "Not today—I'm not dying on Ocean Drive!",
      "Get off the street! Take cover!",
      "Are you insane?! Put that thing away!",
      "Somebody stop this maniac!",
      "Oh no, oh no—run for the alley!",
      "I just moved to Leonida last week!",
      "Forget my bag, I'm running!",
      "Clear out! Shots fired!",
      "Nope! Way above my pay grade!"
    ],
    civ_nearmiss: [
      "Hey! I'm walking here!",
      "You almost clipped me, you maniac!",
      "Watch the sidewalk! Where'd you get your license?",
      "Whoa—easy on the gas, Speed Racer!",
      "My life just flashed before my eyes!",
      "Learn to steer before you kill somebody!",
      "Hey! That's a crosswalk, not a runway!",
      "Too close! Way too close!",
      "Use the brakes, genius!",
      "You owe me a clean pair of sneakers!"
    ],
    cop_spot: [
      "LPD! Freeze right there!",
      "Dispatch, we've got eyes on the suspect!",
      "Drop the weapon and put your hands up!",
      "Hold it! Leonida Police—don't move!",
      "Visual confirmed! Suspect is armed and dangerous!",
      "You're under arrest—don't make this harder!",
      "All units, suspect spotted near the strip!",
      "Stop right there! Do not run!",
      "We got a live one! Requesting immediate backup!",
      "Step away from the vehicle—now!"
    ],
    cop_tactical: [
      "Flank left! Pin 'em behind cover!",
      "Reloading—keep suppressing fire!",
      "Watch the crossfire! Move up!",
      "Suspect's digging in—push the perimeter!",
      "Cover me, I'm advancing!",
      "Shots fired! Stay behind the cruiser!",
      "Don't let 'em break the line!",
      "Light 'em up—watch for civilians!",
      "Need SWAT on this block—we're taking heavy fire!",
      "Keep the pressure on! Nowhere to run!"
    ],
    cop_chase: [
      "Pull over immediately! This is the LPD!",
      "Suspect is fleeing at high speed—in pursuit!",
      "Set up a roadblock on the next intersection!",
      "He's weaving through traffic—stay on his bumper!",
      "Chopper's inbound—you can't outrun the radio!",
      "Cut 'em off at the causeway!",
      "Pit maneuver authorized—box that car in!",
      "We're not losing this one! Pedal to the floor!"
    ],
    shop_greetings: [
      "Welcome in! Best gear in Leonida, no questions asked.",
      "Looking to upgrade? You came to the right counter.",
      "Step right up—fresh stock just off the docks.",
      "Cash is king, friend. What can I get you today?",
      "Need a little extra persuasion? Take a look around.",
      "Hey there—keep the heat outside and browse all you want.",
      "Top-shelf hardware, Vice City prices. Take your pick.",
      "Good to see a paying customer! What'll it be?"
    ]
  };

  const dialogueDecks = {};
  const dialogueLastIdx = {};

  const DIALOGUE_CATEGORY_ALIASES = {
    shopkeeper: 'shop_greetings',
    shop_buy: 'shop_greetings',
    shop_greet: 'shop_greetings',
    shop_heal: 'shop_greetings',
    shop_ammo: 'shop_greetings',
    shop_repair: 'shop_greetings',
    civilian_panic: 'civ_panic',
    panic: 'civ_panic',
    civilian_nearmiss: 'civ_nearmiss',
    near_miss: 'civ_nearmiss',
    police_combat: 'cop_tactical',
    police_tactical: 'cop_tactical',
    police_callout: 'cop_spot',
    police_spot: 'cop_spot',
    police_chase: 'cop_chase',
    police: 'cop_chase',
    tourist: 'civ_tourist',
    local: 'civ_local',
    business: 'civ_business',
    beachgoer: 'civ_beachgoer',
    biker: 'civ_biker'
  };

  function pickLineInternal(category) {
    const key = DIALOGUE_CATEGORY_ALIASES[category] || category;
    const list = DIALOGUE[key];
    if (!list || !list.length) return '';
    if (list.length === 1) return list[0];

    let deck = dialogueDecks[key];
    if (!deck || deck.length === 0) {
      deck = [];
      for (let i = 0; i < list.length; i++) deck.push(i);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
      }
      // Prevent back-to-back repeat across reshuffle boundary
      const last = dialogueLastIdx[key];
      if (last !== undefined && deck[deck.length - 1] === last) {
        const tmp = deck[deck.length - 1];
        deck[deck.length - 1] = deck[0];
        deck[0] = tmp;
      }
      dialogueDecks[key] = deck;
    }

    const idx = deck.pop();
    dialogueLastIdx[key] = idx;
    return list[idx];
  }

  function getVoiceProfile(role, opts) {
    const o = opts || {};
    const rawRole = typeof role === 'string' ? role.trim().toLowerCase() : 'civilian_m';
    const normalizedRole = rawRole === 'police' ? 'cop' : rawRole;
    const pitchOffset = typeof o.pitchOffset === 'number' && isFinite(o.pitchOffset)
      ? Math.max(-0.04, Math.min(0.04, o.pitchOffset * 0.25))
      : 0;
    let base;
    switch (normalizedRole) {
      // Full GTA 6 Cast Voice Profiles
      case 'jason':
        // Steady gritty male lead
        base = { rate: 1.00, pitch: 0.96, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'lucia':
        // Warm sharp female lead
        base = { rate: 1.02, pitch: 1.04, volume: 0.92, priority: 3, gender: 'female' };
        break;
      case 'brian':
        // Raspy older Southern/Florida male
        base = { rate: 0.96, pitch: 0.88, volume: 0.95, priority: 3, gender: 'male' };
        break;
      case 'cal':
        // Nervous upbeat male
        base = { rate: 1.06, pitch: 1.05, volume: 0.90, priority: 3, gender: 'male' };
        break;
      case 'donnie':
        // Laid-back male
        base = { rate: 1.01, pitch: 0.98, volume: 0.90, priority: 3, gender: 'male' };
        break;
      case 'moses':
        // Deep calm male
        base = { rate: 0.95, pitch: 0.87, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'boobie':
        // Booming charismatic male
        base = { rate: 0.98, pitch: 0.86, volume: 0.95, priority: 3, gender: 'male' };
        break;
      case 'drequan':
        // Energetic smooth male
        base = { rate: 1.05, pitch: 1.02, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'dimez':
        // Expressive female
        base = { rate: 1.05, pitch: 1.08, volume: 0.92, priority: 3, gender: 'female' };
        break;
      case 'raul':
        // Cool gravelly male
        base = { rate: 0.96, pitch: 0.89, volume: 0.94, priority: 3, gender: 'male' };
        break;
      case 'abe':
        // Slick fast-talking male
        base = { rate: 1.08, pitch: 1.01, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'cartel':
        // Hard-edged tactical male
        base = { rate: 0.99, pitch: 0.86, volume: 0.92, priority: 2, gender: 'male' };
        break;

      // Phase 2 Extended Story & Strangers & Freaks Cast Profiles
      case 'kirk':
        // Eccentric cryptid tracker
        base = { rate: 1.05, pitch: 0.99, volume: 0.91, priority: 3, gender: 'male' };
        break;
      case 'kyle':
        // Enthusiastic rural strawberry farmer
        base = { rate: 1.04, pitch: 1.03, volume: 0.91, priority: 3, gender: 'male' };
        break;
      case 'billy':
        // Rowdy dirt-bike outlaw
        base = { rate: 1.06, pitch: 0.95, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'kenton':
        // Laid-back Keys diver
        base = { rate: 0.96, pitch: 0.94, volume: 0.91, priority: 3, gender: 'male' };
        break;
      case 'shirley':
        // Feisty older Keys neighbor
        base = { rate: 0.98, pitch: 0.97, volume: 0.92, priority: 3, gender: 'female' };
        break;
      case 'yasmani':
        // Smooth Vice City robbery fence
        base = { rate: 1.02, pitch: 0.93, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'randy':
        // Flashy exotic car fence
        base = { rate: 1.07, pitch: 1.04, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'bret':
        // Gruff ex-Army sniper/hunter
        base = { rate: 0.94, pitch: 0.85, volume: 0.94, priority: 3, gender: 'male' };
        break;
      case 'tyrone':
        // Deep Vice City street hustler
        base = { rate: 0.97, pitch: 0.85, volume: 0.94, priority: 3, gender: 'male' };
        break;
      case 'yago':
        // Energetic young street racer
        base = { rate: 1.08, pitch: 1.06, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'pete':
        // Weathered bush pilot
        base = { rate: 0.95, pitch: 0.88, volume: 0.93, priority: 3, gender: 'male' };
        break;
      case 'andy':
        // Bubbly Cellerica MLM recruiter
        base = { rate: 1.07, pitch: 1.09, volume: 0.92, priority: 3, gender: 'female' };
        break;
      case 'audacity':
        // Hyper stuntman Papa Audacity
        base = { rate: 1.09, pitch: 1.05, volume: 0.94, priority: 3, gender: 'male' };
        break;
      case 'merle':
        // Intense conspiracy doctor Dr. Merle
        base = { rate: 1.05, pitch: 0.92, volume: 0.92, priority: 3, gender: 'male' };
        break;
      case 'eddie':
        // Slick tech-bro Eddie Acosta
        base = { rate: 1.08, pitch: 1.03, volume: 0.91, priority: 3, gender: 'male' };
        break;
      case 'dunk':
        // Friendly Gellhorn local
        base = { rate: 0.99, pitch: 0.96, volume: 0.91, priority: 3, gender: 'male' };
        break;
      case 'vicki':
        // Lively Gellhorn friend
        base = { rate: 1.03, pitch: 1.06, volume: 0.91, priority: 3, gender: 'female' };
        break;
      case 'nicole':
        // Sharp security tech specialist
        base = { rate: 1.01, pitch: 1.01, volume: 0.92, priority: 3, gender: 'female' };
        break;
      case 'lori':
        // Sharp Florida woman Lori Heder
        base = { rate: 1.00, pitch: 1.00, volume: 0.92, priority: 3, gender: 'female' };
        break;

      // Existing Legacy & Ambient Aliases (kept intact)
      case 'narrator':
        base = { rate: 0.98, pitch: 0.95, volume: 0.95, priority: 3, gender: 'male' };
        break;
      case 'hero':
      case 'player':
        base = { rate: 1.01, pitch: 0.98, volume: 0.88, priority: 2, gender: 'male' };
        break;
      case 'swat':
        base = { rate: 0.99, pitch: 0.88, volume: 0.90, priority: 2, gender: 'male' };
        break;
      case 'gang':
        base = { rate: 1.00, pitch: 0.92, volume: 0.88, priority: 2, gender: 'male' };
        break;
      case 'cop':
        base = { rate: 1.03, pitch: 0.95, volume: 0.85, priority: 2, gender: 'male' };
        break;
      case 'shopkeeper':
        base = { rate: 1.00, pitch: 1.03, volume: 0.85, priority: 2, gender: 'male' };
        break;
      case 'fem':
      case 'civilian_f':
        base = { rate: 1.02, pitch: 1.04 + pitchOffset, volume: 0.76, priority: 1, gender: 'female' };
        break;
      case 'npc':
      case 'civilian_m':
      default:
        base = { rate: 1.00, pitch: 0.96 + pitchOffset, volume: 0.76, priority: 1, gender: 'male' };
        break;
    }
    // Subtle ±0.025 organic variation per line, clamped to natural human ranges
    const rateJitter = (Math.random() * 2 - 1) * 0.025;
    const pitchJitter = (Math.random() * 2 - 1) * 0.025;
    const rawRate = (typeof o.rate === 'number' && isFinite(o.rate) ? o.rate : base.rate) + rateJitter;
    const rawPitch = (typeof o.pitch === 'number' && isFinite(o.pitch) ? o.pitch : base.pitch) + pitchJitter;
    return {
      role: normalizedRole,
      rate: Math.max(0.92, Math.min(1.10, rawRate)),
      pitch: Math.max(0.84, Math.min(1.10, rawPitch)),
      volume: Math.max(0.0, Math.min(1.0, typeof o.volume === 'number' ? o.volume : base.volume)),
      priority: typeof o.priority === 'number' ? o.priority : base.priority,
      gender: base.gender
    };
  }

  function scoreSpeechVoice(voice, role) {
    if (!voice || !voice.name) return -1000;
    const name = voice.name;
    const lang = voice.lang || '';
    const rawRole = typeof role === 'string' ? role.trim().toLowerCase() : 'civilian_m';
    const normalizedRole = rawRole === 'police' ? 'cop' : rawRole;
    let score = 0;

    // Strongly prefer realistic neural/natural voices
    if (/natural|neural|online/i.test(name)) score += 100;
    if (/google|premium|enhanced|siri/i.test(name)) score += 60;
    if (/\b(samantha|daniel|ava|aria|guy|jenny|karen|moira|tessa|alex|andrew|christopher|ryan|brian|emma|michelle)\b/i.test(name)) score += 40;
    if (/espeak|festival|compact|fred|zarvox/i.test(name)) score -= 50;

    // Language locality preference (en-US / en-GB slight edge)
    if (/^en[-_]US$/i.test(lang)) score += 10;
    else if (/^en[-_]GB$/i.test(lang)) score += 6;
    else if (/^en/i.test(lang)) score += 3;

    // Subtle role-appropriate gender affinity (never overrides neural/natural quality)
    const isFemaleRole =
      normalizedRole === 'lucia' ||
      normalizedRole === 'dimez' ||
      normalizedRole === 'shirley' ||
      normalizedRole === 'andy' ||
      normalizedRole === 'vicki' ||
      normalizedRole === 'nicole' ||
      normalizedRole === 'lori' ||
      normalizedRole === 'civilian_f' ||
      normalizedRole === 'fem';
    const isMaleRole = !isFemaleRole && (
      normalizedRole === 'jason' ||
      normalizedRole === 'brian' ||
      normalizedRole === 'cal' ||
      normalizedRole === 'donnie' ||
      normalizedRole === 'moses' ||
      normalizedRole === 'boobie' ||
      normalizedRole === 'drequan' ||
      normalizedRole === 'raul' ||
      normalizedRole === 'abe' ||
      normalizedRole === 'cartel' ||
      normalizedRole === 'kirk' ||
      normalizedRole === 'kyle' ||
      normalizedRole === 'billy' ||
      normalizedRole === 'kenton' ||
      normalizedRole === 'yasmani' ||
      normalizedRole === 'randy' ||
      normalizedRole === 'bret' ||
      normalizedRole === 'tyrone' ||
      normalizedRole === 'yago' ||
      normalizedRole === 'pete' ||
      normalizedRole === 'audacity' ||
      normalizedRole === 'merle' ||
      normalizedRole === 'eddie' ||
      normalizedRole === 'dunk' ||
      normalizedRole === 'swat' ||
      normalizedRole === 'gang' ||
      normalizedRole === 'cop' ||
      normalizedRole === 'hero' ||
      normalizedRole === 'player' ||
      normalizedRole === 'narrator' ||
      normalizedRole === 'shopkeeper' ||
      normalizedRole === 'npc' ||
      normalizedRole === 'civilian_m'
    );
    if (isFemaleRole && /female|samantha|ava|aria|jenny|karen|moira|tessa|victoria|zira|allison|susan|emma|michelle|sonia/i.test(name)) {
      score += 25;
    } else if (isMaleRole && /\bmale\b|daniel|guy|alex|david|mark|aaron|andrew|christopher|ryan|brian|nathan|eric|roger|steffan/i.test(name)) {
      score += 25;
    }

    // Light character-specific voice variety tie-breaker (max +4, never overrides quality/gender)
    if (normalizedRole === 'brian' && /brian|roger|david/i.test(name)) score += 4;
    else if (normalizedRole === 'jason' && /andrew|guy|ryan/i.test(name)) score += 4;
    else if (normalizedRole === 'lucia' && /ava|aria|samantha/i.test(name)) score += 4;
    else if (normalizedRole === 'dimez' && /jenny|michelle|emma/i.test(name)) score += 4;
    else if (normalizedRole === 'raul' && /christopher|daniel|steffan/i.test(name)) score += 4;
    else if (normalizedRole === 'boobie' && /eric|guy|david/i.test(name)) score += 4;
    else if (normalizedRole === 'moses' && /roger|daniel|mark/i.test(name)) score += 4;
    else if (normalizedRole === 'abe' && /alex|nathan|aaron/i.test(name)) score += 4;
    else if ((normalizedRole === 'bret' || normalizedRole === 'pete' || normalizedRole === 'tyrone') && /roger|david|eric/i.test(name)) score += 4;
    else if ((normalizedRole === 'kirk' || normalizedRole === 'merle' || normalizedRole === 'kenton') && /daniel|mark|christopher/i.test(name)) score += 4;
    else if ((normalizedRole === 'billy' || normalizedRole === 'kyle' || normalizedRole === 'dunk') && /ryan|brian|andrew/i.test(name)) score += 4;
    else if ((normalizedRole === 'yasmani' || normalizedRole === 'randy' || normalizedRole === 'yago' || normalizedRole === 'audacity' || normalizedRole === 'eddie') && /alex|aaron|nathan|guy/i.test(name)) score += 4;
    else if ((normalizedRole === 'shirley' || normalizedRole === 'lori') && /karen|moira|susan|victoria/i.test(name)) score += 4;
    else if ((normalizedRole === 'andy' || normalizedRole === 'vicki') && /jenny|emma|michelle/i.test(name)) score += 4;
    else if (normalizedRole === 'nicole' && /samantha|aria|sonia|tessa/i.test(name)) score += 4;

    return score;
  }

  function pickSpeechVoice(synthOrRole, maybeRole) {
    try {
      let synth = synthOrRole;
      let role = maybeRole;
      if (typeof synthOrRole === 'string' || !synthOrRole) {
        role = synthOrRole || maybeRole;
        synth = (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null;
      }
      if (!synth) return null;

      const voices = (cachedSpeechVoices && cachedSpeechVoices.length)
        ? cachedSpeechVoices
        : (synth.getVoices ? synth.getVoices() : []);
      if (voices && voices.length && (!cachedSpeechVoices || !cachedSpeechVoices.length)) {
        cachedSpeechVoices = voices;
      }
      if (!voices || !voices.length) return null;

      const enVoices = voices.filter((v) => v && v.lang && /^en/i.test(v.lang));
      const pool = enVoices.length ? enVoices : voices;

      let bestVoice = null;
      let bestScore = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const v = pool[i];
        const s = scoreSpeechVoice(v, role);
        if (s > bestScore) {
          bestScore = s;
          bestVoice = v;
        }
      }
      return bestVoice || pool[0] || null;
    } catch (_) {
      return null;
    }
  }

  function restoreVoiceDuck(speechId) {
    if (speechId !== undefined && speechId !== activeSpeechId) return;
    if (speechDuckTimeout !== null) {
      clearTimeout(speechDuckTimeout);
      speechDuckTimeout = null;
    }
    activeSpeechPriority = 0;
    if (voiceDuckActive) {
      voiceDuckActive = false;
      updateMusicGain(0.32);
    }
  }

  function speakInternal(text, role, opts) {
    if (!text || typeof text !== 'string') return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    if (!voiceEnabled || muted) return false;

    const synth = window.speechSynthesis;
    const resolvedRole = role || 'civilian_m';
    const profile = getVoiceProfile(resolvedRole, opts);
    const t = nowMs();
    const isBusy = !!(synth.speaking || synth.pending || activeSpeechPriority > 0);

    // Anti-spam & priority queue rules
    let didCancel = false;
    if (profile.priority <= 1) {
      if (isBusy) return false;
      if (t - lastPriority1SpeakMs < 3200) return false;
      lastPriority1SpeakMs = t;
    } else if (profile.priority === 2) {
      if (activeSpeechPriority >= 3 && isBusy) return false;
      if (t - lastPriority2SpeakMs < 1600 && !(opts && opts.force)) return false;
      if (isBusy && activeSpeechPriority >= 2 && !(opts && opts.force)) return false;
      if (isBusy && activeSpeechPriority <= 1) {
        try { synth.cancel(); didCancel = true; } catch (_) {}
      }
      lastPriority2SpeakMs = t;
    } else {
      // Priority 3 (mission / intro voiceover) cancels any lower-priority utterance
      if (isBusy) {
        try { synth.cancel(); didCancel = true; } catch (_) {}
      }
    }

    try {
      const utter = new SpeechSynthesisUtterance(trimmed);
      utter.rate = profile.rate;
      utter.pitch = profile.pitch;
      utter.volume = profile.volume;
      const chosenVoice = pickSpeechVoice(synth, resolvedRole);
      if (chosenVoice) utter.voice = chosenVoice;

      const mySpeechId = ++activeSpeechId;
      activeSpeechPriority = profile.priority;

      if (profile.priority >= 2) {
        voiceDuckActive = true;
        updateMusicGain(0.14);
      }

      const onFinish = () => {
        restoreVoiceDuck(mySpeechId);
      };
      utter.onend = onFinish;
      utter.onerror = onFinish;

      if (speechDuckTimeout !== null) {
        clearTimeout(speechDuckTimeout);
      }
      const maxWaitMs = Math.min(18000, Math.max(3500, trimmed.length * 115));
      speechDuckTimeout = setTimeout(onFinish, maxWaitMs);

      // Always defer synth.speak off the current frame so Web Speech never stalls movement/gunfire
      const speakDelayMs = didCancel ? 40 : 0;
      setTimeout(() => {
        if (mySpeechId !== activeSpeechId || !voiceEnabled || muted) return;
        try {
          try { synth.resume(); } catch (_) {}
          synth.speak(utter);
        } catch (_) {
          restoreVoiceDuck(mySpeechId);
        }
      }, speakDelayMs);
      return true;
    } catch (_) {
      restoreVoiceDuck();
      return false;
    }
  }

  function playVocalGruntInternal(kind, pitch) {
    if (muted) return;
    const t = nowMs();
    if (t - lastVocalGruntMs < 55) return;
    const c = ensureCtx();
    if (!c || c.state !== 'running') return;
    lastVocalGruntMs = t;

    const pScale = (typeof pitch === 'number' && isFinite(pitch)) ? Math.max(0.55, Math.min(1.8, pitch)) : 1.0;
    const k = kind || 'effort';

    // Formant vocal profiles: glottal F0 curve + 2 parallel bandpass formant filters (F1 ~450-750Hz, F2 ~1100-1800Hz)
    let f0Start = 140, f0Mid = 125, f0End = 102;
    let f1Start = 500, f1End = 460;
    let f2Start = 1200, f2End = 1120;
    let dur = 0.14;
    let gainVal = 0.17;
    let waveType = 'sawtooth';
    let breathGain = 0.04;

    if (k === 'pain') {
      f0Start = 175; f0Mid = 148; f0End = 108;
      f1Start = 690; f1End = 560;
      f2Start = 1320; f2End = 1180;
      dur = 0.17;
      gainVal = 0.21;
      waveType = 'sawtooth';
      breathGain = 0.06;
    } else if (k === 'death') {
      f0Start = 158; f0Mid = 116; f0End = 68;
      f1Start = 720; f1End = 470;
      f2Start = 1380; f2End = 1100;
      dur = 0.44;
      gainVal = 0.22;
      waveType = 'sawtooth';
      breathGain = 0.075;
    } else if (k === 'panic') {
      f0Start = 205; f0Mid = 305; f0End = 235;
      f1Start = 740; f1End = 680;
      f2Start = 1760; f2End = 1540;
      dur = 0.22;
      gainVal = 0.19;
      waveType = 'triangle';
      breathGain = 0.055;
    } else if (k === 'shout') {
      f0Start = 185; f0Mid = 228; f0End = 158;
      f1Start = 710; f1End = 630;
      f2Start = 1620; f2End = 1420;
      dur = 0.25;
      gainVal = 0.22;
      waveType = 'sawtooth';
      breathGain = 0.065;
    } else {
      // 'effort'
      f0Start = 138; f0Mid = 122; f0End = 98;
      f1Start = 480; f1End = 450;
      f2Start = 1150; f2End = 1100;
      dur = 0.13;
      gainVal = 0.16;
      waveType = 'triangle';
      breathGain = 0.045;
    }

    try {
      const now = c.currentTime;
      const bus = createVoiceBus(c, dur + 0.06).bus;

      // Glottal pulse oscillator + subtle triangle body
      const glottal = c.createOscillator();
      glottal.type = waveType;
      glottal.frequency.setValueAtTime(f0Start * pScale, now);
      glottal.frequency.linearRampToValueAtTime(f0Mid * pScale, now + dur * 0.35);
      glottal.frequency.exponentialRampToValueAtTime(Math.max(45, f0End * pScale), now + dur);

      const subBody = c.createOscillator();
      subBody.type = 'triangle';
      subBody.frequency.setValueAtTime(f0Start * pScale, now);
      subBody.frequency.exponentialRampToValueAtTime(Math.max(45, f0End * pScale), now + dur);

      // Parallel vocal tract formants F1 & F2
      const f1 = c.createBiquadFilter();
      f1.type = 'bandpass';
      f1.Q.setValueAtTime(4.2, now);
      f1.frequency.setValueAtTime(f1Start, now);
      f1.frequency.exponentialRampToValueAtTime(f1End, now + dur);

      const f2 = c.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.setValueAtTime(5.0, now);
      f2.frequency.setValueAtTime(f2Start, now);
      f2.frequency.exponentialRampToValueAtTime(f2End, now + dur);

      const f1Gain = c.createGain();
      f1Gain.gain.setValueAtTime(0.72, now);
      const f2Gain = c.createGain();
      f2Gain.gain.setValueAtTime(0.42, now);

      const env = c.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.018, dur * 0.2));
      env.gain.exponentialRampToValueAtTime(0.001, now + dur);

      glottal.connect(f1);
      glottal.connect(f2);
      subBody.connect(f1);
      f1.connect(f1Gain);
      f2.connect(f2Gain);
      f1Gain.connect(env);
      f2Gain.connect(env);
      env.connect(bus);

      glottal.start(now);
      subBody.start(now);
      glottal.stop(now + dur + 0.02);
      subBody.stop(now + dur + 0.02);

      // Short breath aspiration layer through F2
      const breathSrc = c.createBufferSource();
      breathSrc.buffer = getNoiseBuffer(c);
      const breathFlt = c.createBiquadFilter();
      breathFlt.type = 'bandpass';
      breathFlt.frequency.setValueAtTime(f2Start, now);
      breathFlt.Q.setValueAtTime(2.2, now);
      const breathEnv = c.createGain();
      breathEnv.gain.setValueAtTime(0.001, now);
      breathEnv.gain.linearRampToValueAtTime(breathGain, now + 0.012);
      breathEnv.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.8);
      breathSrc.connect(breathFlt);
      breathFlt.connect(breathEnv);
      breathEnv.connect(bus);
      breathSrc.start(now, Math.random() * 0.4, dur * 0.85);
    } catch (_) {
      // Safe no-op
    }
  }

  return {
    unlock() {
      unlocked = true;
      const c = ensureCtx();
      if (c) {
        getNoiseBuffer(c);
      }
      if (c && !muted) {
        ensureMusicBus(c);
        updateMusicGain(0.18);
        startMusicScheduler();
      }
    },

    toggleMute() {
      muted = !muted;
      if (muted) {
        silenceEngine();
        stopMusicScheduler();
        if (typeof window !== 'undefined' && window.speechSynthesis) {
          try { window.speechSynthesis.cancel(); } catch (_) {}
        }
        restoreVoiceDuck();
        updateMusicGain(0.02);
        if (masterGain && ctx) {
          try {
            safeSetTarget(masterGain.gain, 0, ctx.currentTime, 0.015);
          } catch (_) {}
        }
      } else {
        if (masterGain && ctx) {
          try {
            safeSetTarget(masterGain.gain, MASTER_HEADROOM, ctx.currentTime, 0.015);
          } catch (_) {}
        }
        updateMusicGain(0.08);
        if (unlocked && getCurrentStation().id !== 'off') {
          startMusicScheduler();
        }
      }
      return muted;
    },

    isMuted() {
      return muted;
    },

    playGunshot(weaponId, weaponCfg) {
      if (muted) return;
      if (weaponId === 'fists') {
        playTone(150, 70, 0.08, 'triangle', 0.12);
        return;
      }
      const t = nowMs();
      if (t - lastGunshotMs < 36) return;
      if (activeGunVoices >= MAX_GUN_VOICES) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      lastGunshotMs = t;
      activeGunVoices++;
      const voiceGainScale = 1 / Math.sqrt(Math.max(1, activeGunVoices));
      const profile = resolveWeaponProfile(weaponId);
      try {
        synthesizeGunshot(c, profile, weaponCfg, voiceGainScale, () => {
          activeGunVoices = Math.max(0, activeGunVoices - 1);
        });
      } catch (_) {
        activeGunVoices = Math.max(0, activeGunVoices - 1);
      }
    },

    playShoot(weaponId, weaponCfg) {
      return this.playGunshot(weaponId, weaponCfg);
    },

    playReload() {
      if (muted || !ensureCtx()) return;
      // 1. Metallic mag-out release click + hollow mag slide
      playNoise(0.025, 0.08, 2300, 'highpass', 0);
      playTone(1380, 560, 0.045, 'triangle', 0.075, 0);
      playTone(250, 125, 0.055, 'sine', 0.055, 0.018);

      // 2. Fresh mag seat click
      playNoise(0.022, 0.06, 2600, 'highpass', 0.14);
      playTone(640, 980, 0.036, 'triangle', 0.065, 0.14);

      // 3. Slide-rack double click (pull back + snap forward)
      playNoise(0.035, 0.085, 3000, 'bandpass', 0.27);
      playTone(1820, 940, 0.038, 'square', 0.04, 0.27);

      playNoise(0.028, 0.095, 3500, 'highpass', 0.35);
      playTone(2320, 1180, 0.045, 'triangle', 0.075, 0.35);
      playTone(540, 220, 0.042, 'triangle', 0.065, 0.355);
    },

    playActiveReload() {
      if (muted || !ensureCtx()) return;
      // 1. Snappy high metallic lock-in
      playNoise(0.022, 0.09, 3600, 'highpass', 0);
      playTone(2180, 1260, 0.038, 'triangle', 0.085, 0);
      playTone(760, 1180, 0.032, 'square', 0.045, 0.012);

      // 2. Bright empowered chime (ascending fifth + octave sparkle)
      playTone(1046.5, 1046.5, 0.09, 'triangle', 0.09, 0.032);
      playTone(1567.98, 1567.98, 0.13, 'sine', 0.1, 0.062);
      playTone(2093.0, 2217.46, 0.18, 'sine', 0.075, 0.095);
    },

    playBackfire() {
      if (muted || !ensureCtx()) return;
      const t = nowMs();
      if (t - lastBackfireMs < 80) return;
      lastBackfireMs = t;

      // Warm low exhaust pop + mid thump + secondary tail pop
      playNoise(0.085, 0.2, 300, 'lowpass', 0);
      playNoise(0.032, 0.1, 980, 'bandpass', 0.005);
      playTone(125, 42, 0.095, 'triangle', 0.15, 0);
      playNoise(0.04, 0.08, 420, 'lowpass', 0.065);
      playTone(94, 44, 0.055, 'triangle', 0.08, 0.065);
    },

    playRicochet() {
      if (muted || !ensureCtx()) return;
      // Sharp metallic cover-block ping with slight pitch variation
      const base = 2450 + Math.random() * 750;
      playNoise(0.03, 0.085, 3200, 'highpass', 0);
      playTone(base, base * 0.42, 0.145, 'sine', 0.095, 0);
      playTone(base * 1.48, base * 0.78, 0.11, 'triangle', 0.055, 0.004);
    },

    playCrit() {
      if (muted || !ensureCtx()) return;
      // Crisp high-impact accent chime
      playNoise(0.024, 0.08, 2800, 'highpass', 0);
      playTone(1318.5, 1318.5, 0.085, 'triangle', 0.1, 0);
      playTone(1975.5, 2093, 0.15, 'sine', 0.11, 0.032);
      playTone(2637, 2637, 0.12, 'sine', 0.05, 0.032);
    },

    playPunch(heavy) {
      const c = ensureCtx();
      if (!c) return;
      const isHeavy = !!heavy;
      const impactDelay = isHeavy ? 0.042 : 0.028;
      const totalDur = impactDelay + (isHeavy ? 0.21 : 0.11);
      let bus;
      try {
        bus = createVoiceBus(c, totalDur).bus;
      } catch (_) {
        return;
      }

      // 1. Melee air whoosh (bandpass-filtered noise sweep)
      try {
        const now = c.currentTime;
        const whooshDur = isHeavy ? 0.11 : 0.075;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.4, now);
        bp.frequency.setValueAtTime(isHeavy ? 1150 : 1450, now);
        bp.frequency.exponentialRampToValueAtTime(isHeavy ? 280 : 420, now + whooshDur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(isHeavy ? 0.14 : 0.1, now + whooshDur * 0.45);
        g.gain.exponentialRampToValueAtTime(0.001, now + whooshDur);

        src.connect(bp);
        bp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.5, whooshDur);
      } catch (_) {
        // Safe fallback
      }

      // 2. Meaty body impact thump + crisp slap transient
      playTone(
        isHeavy ? 138 : 185,
        isHeavy ? 34 : 56,
        isHeavy ? 0.16 : 0.1,
        'triangle',
        isHeavy ? 0.22 : 0.15,
        impactDelay,
        bus
      );
      playNoise(
        isHeavy ? 0.11 : 0.065,
        isHeavy ? 0.18 : 0.11,
        isHeavy ? 520 : 780,
        'lowpass',
        impactDelay,
        bus
      );
      if (isHeavy) {
        // Sub-bass body punch layer for heavy haymakers
        playTone(82, 28, 0.2, 'sine', 0.18, impactDelay, bus);
      }
    },

    playBusted() {
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 1.1).bus;
        // Dramatic low brass minor chord sting (D2, A1, F2) with slight ominous pitch sag
        const brassFreqs = [73.42, 55.0, 87.31];
        for (let i = 0; i < brassFreqs.length; i++) {
          const f = brassFreqs[i];
          const osc = c.createOscillator();
          const filter = c.createBiquadFilter();
          const gain = c.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 1.015, now);
          osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.95);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(680, now);
          filter.frequency.exponentialRampToValueAtTime(160, now + 0.95);
          filter.Q.setValueAtTime(2.2, now);

          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.11, now + 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(bus);
          osc.start(now);
          osc.stop(now + 1.08);
        }

        // Low timpani / bass boom accent
        playTone(92, 32, 0.55, 'triangle', 0.2, 0, bus);

        // Descending police siren sting tail
        playTone(840, 520, 0.34, 'sine', 0.065, 0.12, bus);
        playTone(520, 390, 0.42, 'sine', 0.045, 0.46, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playPackageDrop() {
      const c = ensureCtx();
      if (!c) return;
      // Bay latch release clunk + descending whistle + airy fall noise
      playTone(215, 95, 0.045, 'triangle', 0.08, 0);
      playTone(960, 270, 0.42, 'sine', 0.085, 0.03);
      playTone(640, 210, 0.38, 'triangle', 0.04, 0.05);
      playNoise(0.32, 0.04, 1150, 'bandpass', 0.04);
    },

    playFireCrackle() {
      if (muted) return;
      const t = nowMs();
      if (t - lastFireCrackleMs < 95) return;
      lastFireCrackleMs = t;

      // Subtle random fire crackle pop + occasional soft low flame rumble
      const popDur = 0.024 + Math.random() * 0.03;
      const popFreq = 1800 + Math.random() * 1900;
      const popGain = 0.018 + Math.random() * 0.026;
      playNoise(popDur, popGain, popFreq, 'highpass');

      if (Math.random() < 0.38) {
        playNoise(0.085, 0.022, 240, 'lowpass');
      }
    },

    playExplosion() {
      if (muted) return;
      const t = nowMs();
      if (t - lastExplosionMs < 120) return;
      lastExplosionMs = t;
      playNoise(0.55, 0.3, 90);
      playTone(95, 28, 0.45, 'sawtooth', 0.2);
    },

    playCash() {
      playTone(587, 587, 0.09, 'sine', 0.12, 0);
      playTone(880, 1046, 0.16, 'sine', 0.13, 0.08);
    },

    playWasted() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 1.9).bus;

        // Dramatic lowpass sub-boom
        const subOsc = c.createOscillator();
        const subFilter = c.createBiquadFilter();
        const subGain = c.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(108, now);
        subOsc.frequency.exponentialRampToValueAtTime(28, now + 1.15);
        subFilter.type = 'lowpass';
        subFilter.frequency.setValueAtTime(240, now);
        subFilter.frequency.exponentialRampToValueAtTime(65, now + 1.15);
        subGain.gain.setValueAtTime(0.001, now);
        subGain.gain.linearRampToValueAtTime(0.32, now + 0.025);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
        subOsc.connect(subFilter);
        subFilter.connect(subGain);
        subGain.connect(bus);
        subOsc.start(now);
        subOsc.stop(now + 1.3);

        // Filtered dark impact air thump
        playNoise(0.45, 0.16, 220, 'lowpass', 0, bus);

        // Descending muted synth chime (D4 -> C4 -> A3)
        const chimeNotes = [
          { freq: 293.66, start: 0.12, dur: 0.55 },
          { freq: 261.63, start: 0.42, dur: 0.62 },
          { freq: 220.00, start: 0.74, dur: 1.05 }
        ];
        for (let i = 0; i < chimeNotes.length; i++) {
          const n = chimeNotes[i];
          const t0 = now + n.start;
          const osc1 = c.createOscillator();
          const osc2 = c.createOscillator();
          const flt = c.createBiquadFilter();
          const env = c.createGain();

          osc1.type = 'triangle';
          osc1.frequency.setValueAtTime(n.freq, t0);
          osc1.frequency.exponentialRampToValueAtTime(n.freq * 0.985, t0 + n.dur);

          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(n.freq * 0.5, t0);
          osc2.detune.setValueAtTime(-6, t0);

          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(1150, t0);
          flt.frequency.exponentialRampToValueAtTime(300, t0 + n.dur);
          flt.Q.setValueAtTime(1.1, t0);

          env.gain.setValueAtTime(0.001, t0);
          env.gain.linearRampToValueAtTime(0.11, t0 + 0.025);
          env.gain.exponentialRampToValueAtTime(0.001, t0 + n.dur);

          osc1.connect(flt);
          osc2.connect(flt);
          flt.connect(env);
          env.connect(bus);
          osc1.start(t0);
          osc2.start(t0);
          osc1.stop(t0 + n.dur + 0.03);
          osc2.stop(t0 + n.dur + 0.03);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playMissionStart() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 1.6).bus;

        // Punchy 3-chord Vice City brass/synth sting (Am -> G -> Am add9)
        const chords = [
          { freqs: [220.0, 261.63, 329.63], bass: 110.0, start: 0.0, dur: 0.22 },
          { freqs: [196.0, 246.94, 293.66], bass: 98.0, start: 0.22, dur: 0.22 },
          { freqs: [220.0, 261.63, 329.63, 493.88], bass: 110.0, start: 0.45, dur: 0.92 }
        ];
        for (let ci = 0; ci < chords.length; ci++) {
          const ch = chords[ci];
          const t0 = now + ch.start;
          // Punchy bass foundation
          playTone(ch.bass * 1.02, ch.bass, ch.dur * 0.9, 'triangle', 0.14, ch.start, bus);
          // Tight snare/kick accent on each chord hit
          playTone(130, 48, 0.11, 'sine', 0.14, ch.start, bus);

          for (let ni = 0; ni < ch.freqs.length; ni++) {
            const f = ch.freqs[ni];
            const oscA = c.createOscillator();
            const oscB = c.createOscillator();
            const flt = c.createBiquadFilter();
            const env = c.createGain();

            oscA.type = 'sawtooth';
            oscA.frequency.setValueAtTime(f, t0);
            oscB.type = 'sawtooth';
            oscB.frequency.setValueAtTime(f, t0);
            oscB.detune.setValueAtTime(7, t0);

            flt.type = 'lowpass';
            flt.frequency.setValueAtTime(620, t0);
            flt.frequency.exponentialRampToValueAtTime(2600, t0 + 0.055);
            flt.frequency.exponentialRampToValueAtTime(980, t0 + ch.dur);
            flt.Q.setValueAtTime(1.8, t0);

            env.gain.setValueAtTime(0.001, t0);
            env.gain.linearRampToValueAtTime(0.068, t0 + 0.018);
            env.gain.exponentialRampToValueAtTime(0.001, t0 + ch.dur);

            oscA.connect(flt);
            oscB.connect(flt);
            flt.connect(env);
            env.connect(bus);
            oscA.start(t0);
            oscB.start(t0);
            oscA.stop(t0 + ch.dur + 0.03);
            oscB.stop(t0 + ch.dur + 0.03);
          }
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playMissionComplete(isFinale) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        if (isFinale === true) {
          // Celebratory Miami synth-brass fanfare (Cmaj -> Fmaj -> Gmaj -> Cmaj9)
          const bus = createVoiceBus(c, 2.6).bus;
          const fanfare = [
            { freqs: [261.63, 329.63, 392.0], bass: 130.81, start: 0.0, dur: 0.28 },
            { freqs: [349.23, 440.0, 523.25], bass: 174.61, start: 0.28, dur: 0.28 },
            { freqs: [392.0, 493.88, 587.33], bass: 196.0, start: 0.56, dur: 0.30 },
            { freqs: [261.63, 329.63, 392.0, 523.25, 587.33], bass: 130.81, start: 0.88, dur: 1.45 }
          ];
          for (let ci = 0; ci < fanfare.length; ci++) {
            const ch = fanfare[ci];
            const t0 = now + ch.start;
            playTone(ch.bass, ch.bass, ch.dur * 0.95, 'triangle', 0.15, ch.start, bus);
            playTone(135, 45, 0.13, 'sine', 0.16, ch.start, bus);

            for (let ni = 0; ni < ch.freqs.length; ni++) {
              const f = ch.freqs[ni];
              const oscA = c.createOscillator();
              const oscB = c.createOscillator();
              const flt = c.createBiquadFilter();
              const env = c.createGain();

              oscA.type = 'sawtooth';
              oscA.frequency.setValueAtTime(f, t0);
              oscB.type = 'sawtooth';
              oscB.frequency.setValueAtTime(f, t0);
              oscB.detune.setValueAtTime(9, t0);

              flt.type = 'lowpass';
              flt.frequency.setValueAtTime(780, t0);
              flt.frequency.exponentialRampToValueAtTime(3400, t0 + 0.07);
              flt.frequency.exponentialRampToValueAtTime(1400, t0 + ch.dur);
              flt.Q.setValueAtTime(1.6, t0);

              env.gain.setValueAtTime(0.001, t0);
              env.gain.linearRampToValueAtTime(0.062, t0 + 0.022);
              env.gain.exponentialRampToValueAtTime(0.001, t0 + ch.dur);

              oscA.connect(flt);
              oscB.connect(flt);
              flt.connect(env);
              env.connect(bus);
              oscA.start(t0);
              oscB.start(t0);
              oscA.stop(t0 + ch.dur + 0.03);
              oscB.stop(t0 + ch.dur + 0.03);
            }
          }
          // Sparkling Miami synth bell arpeggio over the finale resolve
          const bells = [523.25, 659.25, 783.99, 1046.5];
          for (let i = 0; i < bells.length; i++) {
            playTone(bells[i], bells[i], 0.42, 'sine', 0.075, 0.92 + i * 0.09, bus);
          }
          playNoise(0.55, 0.045, 5200, 'highpass', 0.88, bus);
          return;
        }

        // Upgraded crisp chapter victory chord
        const bus = createVoiceBus(c, 1.2).bus;
        playTone(523.25, 523.25, 0.14, 'triangle', 0.13, 0, bus);
        playTone(659.25, 659.25, 0.14, 'triangle', 0.13, 0.11, bus);
        playTone(783.99, 1046.5, 0.38, 'triangle', 0.15, 0.22, bus);

        // Warm resolved major triad shimmer on beat 3
        const triad = [523.25, 659.25, 783.99, 1046.5];
        for (let i = 0; i < triad.length; i++) {
          const t0 = now + 0.22;
          const osc = c.createOscillator();
          const flt = c.createBiquadFilter();
          const env = c.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(triad[i], t0);
          osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, t0);
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(2400, t0);
          flt.frequency.exponentialRampToValueAtTime(900, t0 + 0.65);
          env.gain.setValueAtTime(0.001, t0);
          env.gain.linearRampToValueAtTime(0.038, t0 + 0.02);
          env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.68);
          osc.connect(flt);
          flt.connect(env);
          env.connect(bus);
          osc.start(t0);
          osc.stop(t0 + 0.72);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playDoor() {
      playTone(180, 120, 0.08, 'triangle', 0.1);
    },

    playDrift() {
      playNoise(0.06, 0.035, 1600);
    },

    playCollision(intensity) {
      if (muted) return;
      const t = nowMs();
      if (t - lastCollisionMs < 65) return;
      lastCollisionMs = t;

      const raw = typeof intensity === 'number' && isFinite(intensity) ? intensity : 0.5;
      // Accept either normalized 0..1 intensity or raw impact speed (> 1)
      const norm = Math.max(0.15, Math.min(1, raw > 1 ? raw / 280 : raw));

      // Low-end body thump + muffled metal crunch
      playTone(115 + norm * 45, 34, 0.1 + norm * 0.12, 'triangle', 0.09 + norm * 0.14);
      playNoise(0.065 + norm * 0.085, 0.06 + norm * 0.11, 420 + norm * 520, 'lowpass');
    },

    playClick() {
      if (muted) return;
      playTone(980, 620, 0.032, 'triangle', 0.065);
      playNoise(0.018, 0.03, 2400, 'highpass');
    },

    updateEngineSound(speed, isSeaplane, vehicleType, throttle) {
      if (muted || !ctx) {
        silenceEngine();
        return;
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        try {
          ctx.resume().catch(() => {});
        } catch (_) {}
        silenceEngine();
        return;
      }
      if (ctx.state !== 'running') {
        silenceEngine();
        return;
      }

      const spd = typeof speed === 'number' && isFinite(speed) ? Math.abs(speed) : 0;
      const hasThrottle = typeof throttle === 'number' && isFinite(throttle);
      const explicitLoad = hasThrottle ? Math.max(0, Math.min(1, Math.abs(throttle))) : null;

      // Keep engine idling smoothly whenever player is in a vehicle; only silence on foot
      if (!vehicleType && !isSeaplane && spd < 1 && (!explicitLoad || explicitLoad < 0.05)) {
        silenceEngine();
        return;
      }

      const profile = resolveEngineProfile(vehicleType, !!isSeaplane);
      const switchedProfile = profile.key !== lastVehicleProfileKey;
      const nowTimeMs = nowMs();
      if (!switchedProfile && !engineSilenced && nowTimeMs - lastEngineUpdateMs < 38) {
        return;
      }
      lastEngineUpdateMs = nowTimeMs;

      const nodes = initEngineNodes(ctx);
      if (!nodes) return;

      engineSilenced = false;

      try {
        const now = ctx.currentTime;

        // Infer throttle smoothly if caller used legacy 2-arg signature
        let load = explicitLoad;
        if (load === null) {
          const delta = spd - lastEngineSpeed;
          if (delta > 0.35) {
            load = Math.min(1, 0.65 + delta * 0.08);
          } else if (delta < -0.5) {
            load = 0.12;
          } else {
            load = Math.max(0.18, Math.min(0.6, spd / 260));
          }
        }
        lastEngineSpeed = spd;

        if (switchedProfile) {
          lastCarGear = 0;
          lastVehicleProfileKey = profile.key;
          // Immediately update waveforms & saturation curve cleanly on vehicle switch
          if (nodes.subOsc.type !== profile.subType) nodes.subOsc.type = profile.subType;
          if (nodes.fundOsc.type !== profile.fundType) nodes.fundOsc.type = profile.fundType;
          if (nodes.harmOsc.type !== profile.harmType) nodes.harmOsc.type = profile.harmType;
          if (nodes.overtoneOsc.type !== profile.overtoneType) nodes.overtoneOsc.type = profile.overtoneType;
          if (nodes.upperOsc.type !== profile.upperType) nodes.upperOsc.type = profile.upperType;
          if (nodes.lopeOsc.type !== profile.lopeType) nodes.lopeOsc.type = profile.lopeType;
          nodes.waveShaper.curve = getSoftClipCurve(profile.shaperAmount);
        }

        const norm = Math.min(1.2, spd / profile.maxRef);
        let rpm = 0;
        let gear = 0;
        let upshifted = false;

        if (profile.isPropeller) {
          rpm = Math.max(0, Math.min(1, norm * 0.8 + load * 0.25));
        } else {
          const gearTops = profile.gearTops;
          const gearFloors = profile.gearFloors;
          const gearHyst = 0.03;

          gear = Math.max(0, Math.min(gearTops.length - 1, lastCarGear));
          while (gear < gearTops.length - 1 && norm > gearTops[gear] + gearHyst) {
            gear++;
          }
          while (gear > 0 && norm < gearTops[gear - 1] - gearHyst) {
            gear--;
          }

          const gMin = gear === 0 ? 0 : gearTops[gear - 1];
          const gSpan = Math.max(0.01, gearTops[gear] - gMin);
          const gearFrac = Math.max(0, Math.min(1, (norm - gMin) / gSpan));
          rpm = gearFloors[gear] + gearFrac * (1 - gearFloors[gear]);
          upshifted = !switchedProfile && gear > lastCarGear;
          lastCarGear = gear;
        }

        const tau = switchedProfile ? 0.032 : (upshifted ? profile.shiftTau : profile.normalTau);
        const firingFreq =
          profile.minFreq + rpm * (profile.maxFreq - profile.minFreq) + (profile.isPropeller ? 0 : gear * 3.5);

        // Exotic V10 smooth upshift exhaust bark
        if (upshifted && profile.upshiftBark && norm > 0.22 && load > 0.28) {
          triggerUpshiftBark();
        }

        // 1. Five-voice firing-order harmonic bank
        safeSetTarget(nodes.subOsc.frequency, Math.max(18, firingFreq * 0.5), now, tau);
        safeSetTarget(nodes.fundOsc.frequency, firingFreq, now, tau);
        safeSetTarget(nodes.harmOsc.frequency, firingFreq * profile.harmRatio, now, tau);
        safeSetTarget(nodes.harmOsc.detune, profile.harmDetune, now, 0.05);
        safeSetTarget(nodes.overtoneOsc.frequency, firingFreq * profile.overtoneRatio, now, tau);
        safeSetTarget(nodes.upperOsc.frequency, firingFreq * profile.upperRatio, now, tau);

        safeSetTarget(nodes.subGain.gain, profile.subLevel, now, 0.045);
        safeSetTarget(nodes.fundGain.gain, profile.fundLevel, now, 0.045);
        safeSetTarget(nodes.harmGain.gain, profile.harmLevel * (0.82 + load * 0.34), now, 0.045);
        safeSetTarget(nodes.overtoneGain.gain, profile.overtoneLevel * (0.72 + load * 0.48), now, 0.045);
        safeSetTarget(nodes.upperGain.gain, profile.upperLevel * (0.65 + rpm * 0.55), now, 0.045);

        // Micro-FM combustion pulse
        const modFreq = Math.max(7, firingFreq * profile.modRatio);
        const modDepth = profile.modDepthBase + load * profile.modDepthThrottle * (1 - rpm * 0.25);
        safeSetTarget(nodes.engineModOsc.frequency, modFreq, now, tau);
        safeSetTarget(nodes.engineModGain.gain, modDepth, now, 0.045);

        // Asymmetric AM + FM lope modulator (Muscle V8 blub-blub-blub / step-van chug)
        if (profile.lopeAmIdle > 0 || profile.lopeFmIdle > 0) {
          const lopeFreq = Math.max(
            profile.lopeMinFreq || 12,
            Math.min(profile.lopeMaxFreq || 38, firingFreq * profile.lopeRatio)
          );
          const lopeAm = profile.lopeAmIdle + (profile.lopeAmHigh - profile.lopeAmIdle) * rpm;
          const lopeFm = profile.lopeFmIdle + (profile.lopeFmHigh - profile.lopeFmIdle) * rpm;
          safeSetTarget(nodes.lopeOsc.frequency, lopeFreq, now, tau);
          safeSetTarget(nodes.lopeAmGain.gain, Math.max(0, lopeAm), now, 0.04);
          safeSetTarget(nodes.lopeFmGain.gain, Math.max(0, lopeFm), now, 0.04);
        } else {
          safeSetTarget(nodes.lopeAmGain.gain, 0, now, 0.035);
          safeSetTarget(nodes.lopeFmGain.gain, 0, now, 0.035);
        }

        // 2. Throttle-modulated soft-clipping drive
        const drive = profile.driveBase + load * profile.driveThrottle;
        safeSetTarget(nodes.driveGain.gain, drive, now, 0.045);

        // 3. Resonant exhaust & intake formants + warm musical ceiling (<= 1100 Hz)
        const exhaustCutoff = Math.max(
          110,
          Math.min(
            profile.ceilingFreq,
            profile.exhaustMin +
              rpm * (profile.exhaustMax - profile.exhaustMin) * (0.76 + load * 0.24)
          )
        );
        safeSetTarget(nodes.exhaustFilter.frequency, exhaustCutoff, now, tau);
        safeSetTarget(nodes.exhaustFilter.Q, profile.exhaustQ, now, 0.05);
        safeSetTarget(nodes.exhaustGain.gain, profile.exhaustGain, now, 0.045);

        const intakeOpen = load > 0.02 ? load : 0;
        const intakeCutoff = Math.max(
          200,
          Math.min(
            profile.ceilingFreq,
            profile.intakeMin +
              (profile.intakeMax - profile.intakeMin) * (rpm * 0.5 + intakeOpen * 0.5)
          )
        );
        const intakeLvl = profile.intakeBaseGain + intakeOpen * profile.intakeThrottleGain;
        safeSetTarget(nodes.intakeFilter.frequency, intakeCutoff, now, 0.045);
        safeSetTarget(nodes.intakeFilter.Q, profile.intakeQ, now, 0.05);
        safeSetTarget(nodes.intakeGain.gain, intakeLvl, now, 0.045);

        safeSetTarget(
          nodes.engineCeilingFilter.frequency,
          Math.min(1050, profile.ceilingFreq || 1050),
          now,
          0.045
        );

        // 4. Supercharger whine (police) / turbo spool whistle (diesel heavy / suv)
        if (profile.turboEnabled && profile.turboGain > 0) {
          const spool = Math.max(0, Math.min(1, load * 0.65 + rpm * 0.35));
          const turboFreq = Math.min(
            1050,
            profile.turboMinFreq + (profile.turboMaxFreq - profile.turboMinFreq) * Math.min(1, rpm)
          );
          const turboLvl = profile.turboGain * spool;
          safeSetTarget(nodes.turboOsc.frequency, turboFreq, now, 0.055);
          safeSetTarget(nodes.turboFilter.frequency, turboFreq, now, 0.055);
          safeSetTarget(nodes.turboGain.gain, turboLvl, now, 0.055);
        } else {
          safeSetTarget(nodes.turboGain.gain, 0, now, 0.04);
        }

        // 5. Rhythmic diesel injector clatter (audible at idle & low RPM)
        if (profile.clatterEnabled && profile.clatterGain > 0) {
          const clatterFreq =
            profile.clatterMinFreq + (profile.clatterMaxFreq - profile.clatterMinFreq) * rpm;
          const clatterLvl = profile.clatterGain * (1.0 - rpm * 0.35) * (0.85 + load * 0.25);
          safeSetTarget(nodes.clatterFilter.frequency, clatterFreq, now, 0.05);
          safeSetTarget(nodes.clatterFilter.Q, profile.clatterQ || 2.2, now, 0.05);
          safeSetTarget(nodes.clatterLfo.frequency, Math.max(18, firingFreq), now, tau);
          safeSetTarget(nodes.clatterGain.gain, clatterLvl, now, 0.045);
        } else {
          safeSetTarget(nodes.clatterGain.gain, 0, now, 0.035);
        }

        // 6. Propeller / airboat blade-pass AM chop + prop-wash / boat hull-wake wash (<= 1050 Hz)
        if (profile.isPropeller) {
          const chopFreq =
            profile.propChopMinFreq + (profile.propChopMaxFreq - profile.propChopMinFreq) * rpm;
          safeSetTarget(nodes.propLfo.frequency, chopFreq, now, 0.06);
          safeSetTarget(nodes.propLfoGain.gain, profile.propChopDepth * (0.85 + load * 0.15), now, 0.06);

          const washFreq = Math.min(
            1050,
            profile.propWashMinFreq + (profile.propWashMaxFreq - profile.propWashMinFreq) * rpm
          );
          const washLvl = profile.propWashGain * (0.35 + rpm * 0.45 + load * 0.35);
          safeSetTarget(nodes.propWashFilter.frequency, washFreq, now, 0.06);
          safeSetTarget(nodes.propWashGain.gain, washLvl, now, 0.06);
        } else if (profile.isWatercraft && profile.propWashGain > 0) {
          safeSetTarget(nodes.propLfoGain.gain, 0, now, 0.04);
          const wakeScale = Math.max(0, Math.min(1, norm));
          const washFreq = Math.min(
            1050,
            profile.propWashMinFreq + (profile.propWashMaxFreq - profile.propWashMinFreq) * wakeScale
          );
          const washLvl = profile.propWashGain * (0.12 + wakeScale * 0.88);
          safeSetTarget(nodes.propWashFilter.frequency, washFreq, now, 0.06);
          safeSetTarget(nodes.propWashGain.gain, washLvl, now, 0.06);
        } else {
          safeSetTarget(nodes.propLfoGain.gain, 0, now, 0.04);
          safeSetTarget(nodes.propWashGain.gain, 0, now, 0.04);
        }

        // Master engine volume
        const vol =
          (profile.masterBase + rpm * profile.masterRpm + norm * profile.masterNorm) *
          (0.76 + load * 0.34);
        safeSetTarget(nodes.outGain.gain, vol, now, 0.045);

        // 7. Asphalt tire-roll noise layer scaling smoothly above 35 u/s (ground vehicles only)
        if (!profile.isPropeller && !profile.isWatercraft && spd > 35) {
          const tireNorm = Math.min(1, (spd - 35) / 260);
          safeSetTarget(nodes.tireFilter.frequency, Math.min(205, 135 + tireNorm * 65), now, 0.08);
          safeSetTarget(nodes.tireGain.gain, tireNorm * 0.028, now, 0.08);
        } else {
          safeSetTarget(nodes.tireGain.gain, 0, now, 0.06);
        }
      } catch (_) {
        // Never throw from animation-loop audio modulation
      }
    },

    playSirenPulse(nowSec) {
      if (muted) return;
      if (nowSec - lastSirenTime < 0.75) return;
      lastSirenTime = nowSec;
      playTone(620, 890, 0.32, 'sine', 0.045, 0);
      playTone(890, 620, 0.32, 'sine', 0.045, 0.34);
    },

    playHorn() {
      if (muted) return;
      const t = nowMs();
      if (t - lastHornMs < 400) return;
      lastHornMs = t;
      const c = ensureCtx();
      if (!c) return;
      try {
        const bus = createVoiceBus(c, 0.24).bus;
        if (!bus) return;
        playTone(390, 390, 0.18, 'sawtooth', 0.055, 0, bus);
        playTone(490, 490, 0.18, 'sawtooth', 0.055, 0, bus);
      } catch (_) {}
    },

    setSlowMo(active) {
      slowMoActive = !!active;
      const c = ctx;
      if (!c) return;
      if (!masterFilter) getMasterBus(c);
      if (!masterFilter) return;
      try {
        const now = c.currentTime;
        const targetFreq = slowMoActive ? MASTER_SLOWMO_CUTOFF : MASTER_WARM_CUTOFF;
        masterFilter.frequency.cancelScheduledValues(now);
        safeSetTarget(masterFilter.frequency, targetFreq, now, slowMoActive ? 0.045 : 0.065);
      } catch (_) {
        // Safe no-op if AudioContext is closed or suspended
      }
    },

    playSlowMoEnter() {
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.46).bus;
        // Deep bass drop punch
        playTone(118, 30, 0.44, 'sine', 0.24, 0, bus);
        playTone(76, 26, 0.38, 'triangle', 0.16, 0.01, bus);

        // Sweeping lowpass noise whoosh
        const dur = 0.38;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.setValueAtTime(1.8, now);
        lp.frequency.setValueAtTime(1850, now);
        lp.frequency.exponentialRampToValueAtTime(160, now + dur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.16, now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);

        src.connect(lp);
        lp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.4, dur);
      } catch (_) {
        // Safe no-op
      }
    },

    playLocoActivate() {
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.86).bus;
        // Quick mariachi trumpet grace flourish into bold D-major brass power chord
        playTone(587.33, 659.25, 0.075, 'sawtooth', 0.08, 0, bus);
        playTone(659.25, 739.99, 0.08, 'sawtooth', 0.09, 0.065, bus);

        const chordStart = now + 0.12;
        const brassFreqs = [146.83, 220.0, 293.66, 369.99, 440.0]; // D3, A3, D4, F#4, A4
        for (let i = 0; i < brassFreqs.length; i++) {
          const f = brassFreqs[i];
          const osc = c.createOscillator();
          const filter = c.createBiquadFilter();
          const gain = c.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 0.992, chordStart);
          osc.frequency.exponentialRampToValueAtTime(f, chordStart + 0.045);

          filter.type = 'lowpass';
          filter.Q.setValueAtTime(2.0, chordStart);
          filter.frequency.setValueAtTime(2600, chordStart);
          filter.frequency.exponentialRampToValueAtTime(880, chordStart + 0.62);

          gain.gain.setValueAtTime(0.001, chordStart);
          gain.gain.linearRampToValueAtTime(0.085, chordStart + 0.035);
          gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.68);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(bus);
          osc.start(chordStart);
          osc.stop(chordStart + 0.72);
        }

        // Low timpani slam + crisp brass snap
        playTone(112, 40, 0.34, 'triangle', 0.22, 0.12, bus);
        playNoise(0.09, 0.14, 1600, 'bandpass', 0.12, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playPickup() {
      if (muted || !ensureCtx()) return;
      // Bright ascending arcade chime (C5 -> E5 -> G5 -> C6)
      playTone(523.25, 523.25, 0.08, 'triangle', 0.1, 0);
      playTone(659.25, 659.25, 0.085, 'triangle', 0.11, 0.055);
      playTone(783.99, 783.99, 0.095, 'sine', 0.11, 0.11);
      playTone(1046.5, 1108.73, 0.18, 'sine', 0.12, 0.165);
    },

    playRewind() {
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const dur = 0.42;
        const bus = createVoiceBus(c, dur + 0.2).bus;

        // Rising reverse-tape noise swell (crescendo -> sharp cutoff)
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.4, now);
        bp.frequency.setValueAtTime(260, now);
        bp.frequency.exponentialRampToValueAtTime(3400, now + dur);

        const ng = c.createGain();
        ng.gain.setValueAtTime(0.002, now);
        ng.gain.exponentialRampToValueAtTime(0.18, now + dur * 0.9);
        ng.gain.linearRampToValueAtTime(0.001, now + dur);

        src.connect(bp);
        bp.connect(ng);
        ng.connect(bus);
        src.start(now, Math.random() * 0.4, dur);

        // Rising pitch-bent tape oscillator sweep
        const osc = c.createOscillator();
        const og = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.exponentialRampToValueAtTime(1480, now + dur);
        og.gain.setValueAtTime(0.004, now);
        og.gain.exponentialRampToValueAtTime(0.16, now + dur * 0.88);
        og.gain.linearRampToValueAtTime(0.001, now + dur);
        osc.connect(og);
        og.connect(bus);
        osc.start(now);
        osc.stop(now + dur + 0.01);

        // Crisp crystalline chime tail at rewind snap
        playTone(1046.5, 1046.5, 0.12, 'sine', 0.1, dur - 0.04, bus);
        playTone(1567.98, 1567.98, 0.18, 'sine', 0.11, dur, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playTrainHorn() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const attack = 0.15;
        const sustain = 0.65;
        const release = 0.35;
        const totalDur = attack + sustain + release;
        const bus = createVoiceBus(c, totalDur + 0.05).bus;

        // Shared 950 Hz lowpass brass formant + horn envelope
        const formant = c.createBiquadFilter();
        formant.type = 'lowpass';
        formant.frequency.setValueAtTime(950, now);
        formant.Q.setValueAtTime(1.8, now);

        const env = c.createGain();
        env.gain.setValueAtTime(0.001, now);
        env.gain.linearRampToValueAtTime(0.22, now + attack);
        env.gain.setValueAtTime(0.22, now + attack + sustain);
        env.gain.exponentialRampToValueAtTime(0.001, now + totalDur);

        formant.connect(env);
        env.connect(bus);

        // 3-note North American diesel freight locomotive airhorn chord (C#4, E4, G#4)
        const chordFreqs = [277, 330, 415];
        for (let i = 0; i < chordFreqs.length; i++) {
          const f = chordFreqs[i];
          const saw = c.createOscillator();
          const sawGain = c.createGain();
          saw.type = 'sawtooth';
          saw.frequency.setValueAtTime(f * 0.994, now);
          saw.frequency.linearRampToValueAtTime(f, now + attack);
          sawGain.gain.setValueAtTime(0.32, now);
          saw.connect(sawGain);
          sawGain.connect(formant);
          saw.start(now);
          saw.stop(now + totalDur + 0.02);

          const tri = c.createOscillator();
          const triGain = c.createGain();
          tri.type = 'triangle';
          tri.frequency.setValueAtTime(f * 1.002, now);
          tri.frequency.linearRampToValueAtTime(f, now + attack);
          triGain.gain.setValueAtTime(0.26, now);
          tri.connect(triGain);
          triGain.connect(formant);
          tri.start(now);
          tri.stop(now + totalDur + 0.02);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playMetroChime() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const noteDelay = 0.18;
        const decay = 0.35;
        const totalDur = noteDelay + decay + 0.06;
        const bus = createVoiceBus(c, totalDur).bus;

        // Warm 2-note modern rapid-transit door chime (D5 587 Hz -> A5 880 Hz soft sine bells)
        const notes = [
          { freq: 587, start: now, peak: 0.11 },
          { freq: 880, start: now + noteDelay, peak: 0.12 }
        ];
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(n.freq, n.start);

          gain.gain.setValueAtTime(0.0008, n.start);
          gain.gain.linearRampToValueAtTime(n.peak, n.start + 0.014);
          gain.gain.exponentialRampToValueAtTime(0.0008, n.start + decay);

          osc.connect(gain);
          gain.connect(bus);
          osc.start(n.start);
          osc.stop(n.start + decay + 0.02);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    setRadioStation(idx) {
      return setRadioStationInternal(idx);
    },

    cycleRadioStation() {
      return cycleRadioStationInternal();
    },

    getRadioStation() {
      return getRadioStationInternal();
    },

    setMusicContext(inVehicle) {
      setMusicContextInternal(inVehicle);
    },

    setCombatIntensity(level) {
      return setCombatIntensityInternal(level);
    },

    playCharSwitch() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.56).bus;

        // 1. Subtle cinematic low-end thump
        playTone(96, 38, 0.26, 'sine', 0.22, 0, bus);
        playTone(64, 32, 0.22, 'triangle', 0.12, 0.012, bus);

        // 2. Sleek sweeping cinematic whoosh
        const whooshDur = 0.38;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.5, now);
        bp.frequency.setValueAtTime(260, now);
        bp.frequency.exponentialRampToValueAtTime(1750, now + whooshDur * 0.45);
        bp.frequency.exponentialRampToValueAtTime(380, now + whooshDur);

        const ng = c.createGain();
        ng.gain.setValueAtTime(0.001, now);
        ng.gain.linearRampToValueAtTime(0.15, now + 0.11);
        ng.gain.exponentialRampToValueAtTime(0.001, now + whooshDur);

        src.connect(bp);
        bp.connect(ng);
        ng.connect(bus);
        src.start(now, Math.random() * 0.4, whooshDur);

        // 3. Clean harmonic camera-zoom shimmer (E4 -> B4 -> E5)
        playTone(329.63, 493.88, 0.22, 'triangle', 0.06, 0.04, bus);
        playTone(659.25, 659.25, 0.18, 'sine', 0.048, 0.16, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playChoice() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 1.38).bus;

        // Dramatic resonant two-tone chord for Moral Choice selection
        // Chord 1 (t = 0.00s): D minor tension dyad (D3, A3, F4) + deep sub pulse
        const chord1Start = now;
        const chord1Freqs = [146.83, 220.0, 349.23];
        for (let i = 0; i < chord1Freqs.length; i++) {
          const f = chord1Freqs[i];
          const osc = c.createOscillator();
          const flt = c.createBiquadFilter();
          const g = c.createGain();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, chord1Start);

          flt.type = 'lowpass';
          flt.Q.setValueAtTime(1.1, chord1Start);
          flt.frequency.setValueAtTime(1400, chord1Start);
          flt.frequency.exponentialRampToValueAtTime(460, chord1Start + 0.52);

          g.gain.setValueAtTime(0.001, chord1Start);
          g.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.085, chord1Start + 0.028);
          g.gain.exponentialRampToValueAtTime(0.001, chord1Start + 0.56);

          osc.connect(flt);
          flt.connect(g);
          g.connect(bus);
          osc.start(chord1Start);
          osc.stop(chord1Start + 0.58);
        }
        playTone(73.42, 69.3, 0.32, 'sine', 0.15, 0, bus);

        // Chord 2 (t = 0.22s): Weighty resolving resonant fifth/octave (A2, E3, A3, E4)
        const chord2Start = now + 0.22;
        const chord2Freqs = [110.0, 164.81, 220.0, 329.63];
        for (let i = 0; i < chord2Freqs.length; i++) {
          const f = chord2Freqs[i];
          const osc = c.createOscillator();
          const flt = c.createBiquadFilter();
          const g = c.createGain();
          osc.type = i < 2 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f * 0.996, chord2Start);
          osc.frequency.linearRampToValueAtTime(f, chord2Start + 0.04);

          flt.type = 'lowpass';
          flt.Q.setValueAtTime(1.2, chord2Start);
          flt.frequency.setValueAtTime(1650, chord2Start);
          flt.frequency.exponentialRampToValueAtTime(420, chord2Start + 0.92);

          g.gain.setValueAtTime(0.001, chord2Start);
          g.gain.linearRampToValueAtTime(i === 0 ? 0.13 : 0.085, chord2Start + 0.032);
          g.gain.exponentialRampToValueAtTime(0.001, chord2Start + 0.98);

          osc.connect(flt);
          flt.connect(g);
          g.connect(bus);
          osc.start(chord2Start);
          osc.stop(chord2Start + 1.02);
        }
        playTone(55.0, 48.0, 0.45, 'sine', 0.14, 0.22, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playSplash() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.95).bus;

        // 1. Low water plunge thump
        playTone(135, 42, 0.24, 'sine', 0.26, 0, bus);
        playTone(88, 34, 0.18, 'triangle', 0.14, 0.01, bus);

        // 2. Crisp bandpass filtered water splash noise burst
        const splashDur = 0.46;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.3, now);
        bp.frequency.setValueAtTime(620, now);
        bp.frequency.exponentialRampToValueAtTime(2200, now + 0.08);
        bp.frequency.exponentialRampToValueAtTime(480, now + splashDur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, now + splashDur);

        src.connect(bp);
        bp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.5, splashDur);

        // 3. Soft spray & foam tail
        const sprayDur = 0.55;
        const spraySrc = c.createBufferSource();
        spraySrc.buffer = getNoiseBuffer(c);

        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1400, now + 0.05);

        const sg = c.createGain();
        sg.gain.setValueAtTime(0.001, now + 0.05);
        sg.gain.linearRampToValueAtTime(0.095, now + 0.13);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.05 + sprayDur);

        spraySrc.connect(hp);
        hp.connect(sg);
        sg.connect(bus);
        spraySrc.start(now + 0.05, Math.random() * 0.5, sprayDur);
      } catch (_) {
        // Safe no-op
      }
    },

    playSwimStroke() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.52).bus;

        // 1. Soft rhythmic water swoosh / paddle sweep
        const strokeDur = 0.34;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.15, now);
        bp.frequency.setValueAtTime(320, now);
        bp.frequency.exponentialRampToValueAtTime(760, now + 0.11);
        bp.frequency.exponentialRampToValueAtTime(260, now + strokeDur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + strokeDur);

        src.connect(bp);
        bp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.5, strokeDur);

        // 2. Subtle low water displacement bubble / glide body
        playTone(112, 62, 0.15, 'sine', 0.065, 0.015, bus);

        // 3. Light surface ripple tail
        const ripDur = 0.24;
        const ripSrc = c.createBufferSource();
        ripSrc.buffer = getNoiseBuffer(c);

        const rbp = c.createBiquadFilter();
        rbp.type = 'bandpass';
        rbp.Q.setValueAtTime(1.5, now + 0.08);
        rbp.frequency.setValueAtTime(1080, now + 0.08);
        rbp.frequency.exponentialRampToValueAtTime(620, now + 0.08 + ripDur);

        const rg = c.createGain();
        rg.gain.setValueAtTime(0.001, now + 0.08);
        rg.gain.linearRampToValueAtTime(0.036, now + 0.14);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + ripDur);

        ripSrc.connect(rbp);
        rbp.connect(rg);
        rg.connect(bus);
        ripSrc.start(now + 0.08, Math.random() * 0.5, ripDur);
      } catch (_) {
        // Safe no-op
      }
    },

    playSuspBounce(intensity) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const amp = Math.max(0.25, Math.min(1.2, typeof intensity === 'number' ? intensity : 0.72));
        const bus = createVoiceBus(c, 0.42).bus;

        // 1. Damped chassis / spring compression thud
        playTone(94, 34, 0.15, 'sine', 0.19 * amp, 0, bus);
        playTone(62, 28, 0.19, 'triangle', 0.11 * amp, 0.008, bus);

        // 2. Soft damped rebound settle
        playTone(68, 42, 0.10, 'sine', 0.062 * amp, 0.085, bus);

        // 3. Low-passed tire/damper bump transient
        const hitDur = 0.11;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.setValueAtTime(1.1, now);
        lp.frequency.setValueAtTime(380, now);
        lp.frequency.exponentialRampToValueAtTime(135, now + hitDur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.11 * amp, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + hitDur);

        src.connect(lp);
        lp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.4, hitDur);
      } catch (_) {
        // Safe no-op
      }
    },

    playThunder() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 2.85).bus;

        // 1. Initial high-energy lightning crackle decay
        const crackDur = 0.34;
        const crackSrc = c.createBufferSource();
        crackSrc.buffer = getNoiseBuffer(c);

        const crackFlt = c.createBiquadFilter();
        crackFlt.type = 'bandpass';
        crackFlt.Q.setValueAtTime(1.1, now);
        crackFlt.frequency.setValueAtTime(1750, now);
        crackFlt.frequency.exponentialRampToValueAtTime(340, now + crackDur);

        const crackGain = c.createGain();
        crackGain.gain.setValueAtTime(0.001, now);
        crackGain.gain.linearRampToValueAtTime(0.18, now + 0.015);
        crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);

        crackSrc.connect(crackFlt);
        crackFlt.connect(crackGain);
        crackGain.connect(bus);
        crackSrc.start(now, Math.random() * 0.4, crackDur);

        // 2. Deep low-passed rolling hurricane thunder rumble
        const rumbleDur = 2.45;
        const rumbleSrc = c.createBufferSource();
        rumbleSrc.buffer = getNoiseBuffer(c);
        rumbleSrc.loop = true;

        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.setValueAtTime(1.25, now);
        lp.frequency.setValueAtTime(210, now);
        lp.frequency.exponentialRampToValueAtTime(130, now + 0.6);
        lp.frequency.exponentialRampToValueAtTime(64, now + rumbleDur);

        const rg = c.createGain();
        rg.gain.setValueAtTime(0.001, now);
        rg.gain.linearRampToValueAtTime(0.34, now + 0.09);
        rg.gain.linearRampToValueAtTime(0.22, now + 0.42);
        rg.gain.linearRampToValueAtTime(0.28, now + 0.68);
        rg.gain.exponentialRampToValueAtTime(0.001, now + rumbleDur);

        rumbleSrc.connect(lp);
        lp.connect(rg);
        rg.connect(bus);
        rumbleSrc.start(now, Math.random() * 0.3);
        rumbleSrc.stop(now + rumbleDur + 0.05);

        // 3. Sub-bass pressure wave
        playTone(58, 28, 1.35, 'sine', 0.24, 0.02, bus);
        playTone(44, 24, 1.75, 'triangle', 0.12, 0.25, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playDroneBeep() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const bus = createVoiceBus(c, 0.65).bus;

        // Subtle high-tech recon drone activation telemetry chime (A5 -> D6 -> A6)
        playTone(880.0, 880.0, 0.065, 'sine', 0.085, 0, bus);
        playTone(1174.66, 1174.66, 0.065, 'sine', 0.09, 0.075, bus);
        playTone(1760.0, 1760.0, 0.16, 'sine', 0.08, 0.15, bus);
        playTone(1318.51, 1318.51, 0.14, 'triangle', 0.032, 0.15, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playRepairHammer() {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.48).bus;

        // 1. Solid wooden frame thud
        playTone(175, 58, 0.12, 'triangle', 0.28, 0, bus);
        playTone(115, 44, 0.15, 'sine', 0.22, 0, bus);

        // 2. Crisp metallic nail-head ping
        playTone(1480, 1120, 0.075, 'triangle', 0.09, 0.004, bus);
        playTone(2340, 1890, 0.055, 'sine', 0.05, 0.004, bus);

        // 3. Short percussive impact transient
        const hitDur = 0.065;
        const src = c.createBufferSource();
        src.buffer = getNoiseBuffer(c);

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.6, now);
        bp.frequency.setValueAtTime(950, now);
        bp.frequency.exponentialRampToValueAtTime(340, now + hitDur);

        const g = c.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, now + hitDur);

        src.connect(bp);
        bp.connect(g);
        g.connect(bus);
        src.start(now, Math.random() * 0.4, hitDur);
      } catch (_) {
        // Safe no-op
      }
    },

    setMissionMusic(mood) {
      return setMissionMusicInternal(mood);
    },

    updateMissionMusic(dt) {
      updateMissionMusicInternal(dt);
    },

    getMissionMusic() {
      return missionMusicMood;
    },

    playStageAdvance() {
      if (muted) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.85).bus;

        // 1. Exhilarating rising synth swell (detuned sawtooth pair sweeping filter open)
        const swellDur = 0.42;
        const swellNotes = [293.66, 440.0, 587.33]; // D4 - A4 - D5 power swell
        for (let i = 0; i < swellNotes.length; i++) {
          const osc = c.createOscillator();
          const flt = c.createBiquadFilter();
          const env = c.createGain();
          osc.type = i === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(swellNotes[i] * 0.88, now);
          osc.frequency.exponentialRampToValueAtTime(swellNotes[i] * 1.12, now + swellDur);
          osc.detune.setValueAtTime(i === 1 ? -7 : (i === 2 ? 7 : 0), now);

          flt.type = 'lowpass';
          flt.Q.setValueAtTime(1.6, now);
          flt.frequency.setValueAtTime(420, now);
          flt.frequency.exponentialRampToValueAtTime(4200, now + swellDur);

          env.gain.setValueAtTime(0.001, now);
          env.gain.linearRampToValueAtTime(0.085, now + 0.24);
          env.gain.exponentialRampToValueAtTime(0.001, now + swellDur + 0.14);

          osc.connect(flt);
          flt.connect(env);
          env.connect(bus);
          osc.start(now);
          osc.stop(now + swellDur + 0.18);
        }

        // 2. Crisp snare / clap impact hit at the apex
        const hitTime = 0.22;
        playNoise(0.15, 0.16, 1950, 'bandpass', hitTime, bus);
        playNoise(0.06, 0.09, 4200, 'highpass', hitTime + 0.012, bus);
        playTone(220, 115, 0.095, 'triangle', 0.14, hitTime, bus);

        // 3. Sparkling heroic fifth chime on impact
        playTone(880.0, 880.0, 0.26, 'sine', 0.09, hitTime, bus);
        playTone(1318.51, 1318.51, 0.32, 'triangle', 0.07, hitTime + 0.03, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    playVaultAlarm() {
      if (muted) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 0.72).bus;

        // Two pulsing muffled bank/airport klaxon bursts
        const pulses = [0.0, 0.28];
        for (let p = 0; p < pulses.length; p++) {
          const t0 = now + pulses[p];
          const dur = 0.22;
          const freqs = [520, 780];
          for (let i = 0; i < freqs.length; i++) {
            const osc = c.createOscillator();
            const flt = c.createBiquadFilter();
            const env = c.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freqs[i], t0);
            osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.88, t0 + dur);
            osc.detune.setValueAtTime(i === 0 ? -9 : 9, t0);

            flt.type = 'bandpass';
            flt.Q.setValueAtTime(1.8, t0);
            flt.frequency.setValueAtTime(1150, t0);

            env.gain.setValueAtTime(0.001, t0);
            env.gain.linearRampToValueAtTime(i === 0 ? 0.135 : 0.085, t0 + 0.018);
            env.gain.setValueAtTime(i === 0 ? 0.125 : 0.075, t0 + dur - 0.04);
            env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

            osc.connect(flt);
            flt.connect(env);
            env.connect(bus);
            osc.start(t0);
            osc.stop(t0 + dur + 0.02);
          }
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playCountdownTick(urgent) {
      if (muted) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      try {
        const isUrgent = !!urgent;
        const bus = createVoiceBus(c, isUrgent ? 0.24 : 0.12).bus;

        if (isUrgent) {
          // Higher-pitched urgent double-click for final countdown seconds
          playTone(1680, 1220, 0.034, 'triangle', 0.11, 0, bus);
          playNoise(0.016, 0.065, 3800, 'highpass', 0, bus);
          playTone(2120, 1560, 0.045, 'triangle', 0.125, 0.075, bus);
          playTone(3180, 2640, 0.038, 'sine', 0.055, 0.075, bus);
          playNoise(0.018, 0.075, 4400, 'highpass', 0.075, bus);
        } else {
          // Crisp single clock tick
          playTone(1150, 780, 0.032, 'triangle', 0.085, 0, bus);
          playNoise(0.014, 0.048, 3200, 'highpass', 0, bus);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playBossIntro() {
      if (muted) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      try {
        const now = c.currentTime;
        const bus = createVoiceBus(c, 1.45).bus;

        // 1. Deep cinematic sub-bass horn drop
        playTone(68, 32, 1.15, 'sine', 0.28, 0, bus);

        // 2. Heavy impact thud + low-passed percussion boom
        playTone(145, 42, 0.24, 'triangle', 0.22, 0, bus);
        playNoise(0.32, 0.22, 260, 'lowpass', 0, bus);

        // 3. Menacing detuned brassy fifth/octave horn stack
        const hornDur = 1.12;
        const hornFreqs = [55.0, 55.45, 82.41, 110.0];
        for (let i = 0; i < hornFreqs.length; i++) {
          const osc = c.createOscillator();
          const flt = c.createBiquadFilter();
          const env = c.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(hornFreqs[i], now);
          osc.frequency.exponentialRampToValueAtTime(hornFreqs[i] * 0.96, now + hornDur);
          osc.detune.setValueAtTime((i % 2 === 0 ? -8 : 8), now);

          flt.type = 'lowpass';
          flt.Q.setValueAtTime(2.0, now);
          flt.frequency.setValueAtTime(1350, now);
          flt.frequency.exponentialRampToValueAtTime(260, now + hornDur);

          env.gain.setValueAtTime(0.001, now);
          env.gain.linearRampToValueAtTime(i < 2 ? 0.115 : 0.08, now + 0.045);
          env.gain.exponentialRampToValueAtTime(0.001, now + hornDur);

          osc.connect(flt);
          flt.connect(env);
          env.connect(bus);
          osc.start(now);
          osc.stop(now + hornDur + 0.04);
        }
      } catch (_) {
        // Safe no-op
      }
    },

    playBonusChallenge() {
      if (muted) return;
      const c = ensureCtx();
      if (!c || c.state !== 'running') return;
      try {
        const bus = createVoiceBus(c, 0.95).bus;

        // 1. Bright celebratory ascending synth arpeggio (C5 - E5 - G5 - B5 - D6 - G6)
        const arp = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
        for (let i = 0; i < arp.length; i++) {
          const dly = i * 0.055;
          playTone(arp[i], arp[i], 0.14, 'triangle', 0.085, dly, bus);
          playTone(arp[i] * 2, arp[i] * 2, 0.09, 'sine', 0.032, dly, bus);
        }

        // 2. Crisp cash-register bell chime at the climax
        const chimeDly = 0.31;
        playTone(2093.0, 2093.0, 0.38, 'sine', 0.10, chimeDly, bus);
        playTone(2637.02, 2637.02, 0.34, 'sine', 0.075, chimeDly + 0.015, bus);
        playTone(3135.96, 3135.96, 0.30, 'triangle', 0.05, chimeDly + 0.03, bus);
        playNoise(0.045, 0.055, 5600, 'highpass', chimeDly, bus);
      } catch (_) {
        // Safe no-op
      }
    },

    getVoiceProfile(role, opts) {
      return getVoiceProfile(role, opts);
    },

    resolveEngineProfile(vehicleType, isSeaplane) {
      return resolveEngineProfile(vehicleType, isSeaplane);
    },

    speak(text, role, opts) {
      return speakInternal(text, role, opts);
    },

    speakLine(text, role, opts) {
      return speakInternal(text, role, opts);
    },

    playVocalGrunt(kind, pitch) {
      playVocalGruntInternal(kind, pitch);
    },

    setVoiceEnabled(enabled) {
      voiceEnabled = !!enabled;
      if (!voiceEnabled) {
        if (typeof window !== 'undefined' && window.speechSynthesis) {
          try { window.speechSynthesis.cancel(); } catch (_) {}
        }
        restoreVoiceDuck();
      }
      return voiceEnabled;
    },

    isVoiceEnabled() {
      return voiceEnabled;
    },

    DIALOGUE,

    pickLine(category) {
      return pickLineInternal(category);
    }
  };
})();
