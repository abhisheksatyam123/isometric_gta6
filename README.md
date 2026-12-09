# LEONIDA ISO — Isometric Open-World Action Sandbox

A browser-based 2.5D isometric open-world action game inspired by Leonida (Grand Theft Auto VI) and Grenzo's retro GTA 6 remake, built in pure HTML5 Canvas, CSS3, and modular JavaScript with zero external dependencies.

## File Structure

```text
leonida-iso/
├── index.html                   # Main entry point & HUD markup
├── README.md                    # Project overview, systems, Story Mode, and controls
├── css/
│   └── styles.css               # Responsive HUD, weapon wheel, wanted stars, subtitles, touch controls
└── js/
    ├── core/
    │   ├── config.js            # World constants, isometric projection math, weapons, vehicles
    │   ├── audio.js             # Procedural Web Audio API SFX (guns, melee, busted sting, drops, sirens)
    │   └── main.js              # Core loop, input manager, HUD sync, bootstrap
    ├── world/
    │   └── world.js             # 4800×3400 Leonida map (Dot's Diner, Gator Keys, Downtown Vice City, Vice Bank, New Wave Customs, Gellhorn Raceway, Leonida Bay)
    ├── entities/
    │   └── entities.js          # Multi-body NPC generator, tactical cover, vehicle suspension/fire/debris, seaplane, player
    ├── systems/
    │   ├── traffic.js           # Road-lane traffic AI with obstacle avoidance
    │   ├── combat.js            # Melee fighting & dodge, tactical cover/reload/aim assist, 1-star arrest & 6-star police AI
    │   └── missions.js          # Replayable 4-Chapter Leonida Story Mode with Brian/Jason/Lucia subtitles & persistent progression
    └── render/
        └── renderer.js          # Isometric 2.5D painter's-algorithm renderer & day-night lighting
```

## Core Gameplay Systems

- **Hand-to-Hand Fighting, Tactical Cover & Aim Assist:** Throw light and heavy melee combos with directional air-whoosh and meaty impact feedback (`playPunch(heavy)`), chain dodges, snap into tactical cover (`C`), reload (`R`), or open the slow-motion Weapon Wheel (`Q` / `Tab`) for pistols, Micro-SMG, shotgun, and carbine rifle.
- **1-Star Arrest & 6-Star Relentless Police:** Minor offenses trigger a **1-star** response where LPD officers close in to arrest you ("BUSTED" with a dramatic low-brass and siren sting via `playBusted()`). Escalating chaos ramps all the way to **6-star relentless pursuits** with aggressive LPD Cruisers, SWAT Enforcers, and tactical foot squads.
- **Realistic Car Suspension, Fire & Debris:** Vehicles respond dynamically to acceleration, braking, handbrake drifts, and ramming impacts with body pitch/roll suspension feel, collision sparks, progressive engine smoke and burning car fire (with subtle procedural crackle audio via `playFireCrackle()`), and explosive debris upon destruction.

## 4-Chapter Leonida Story Mode (`window.Leonida.Missions`)

The campaign features GTA-style dialogue subtitles from **Brian, Jason, and Lucia** (`state.subtitle` / `state.subtitleTimer`), dynamic coordinate lookups from `World.buildings` and `World.racetracks`, safe obstacle-free spawns (`findSafeSpawn`), and persistent completion tracking saved safely to `localStorage` under `leonida_story_v1`.

### Public API

- **Unified Dispatcher:** `startChapter(id, npcs, vehicles, combat)` where `id` is `'rent' | 'seaplane' | 'heist' | 'raceway'`
- **Story Progress:** `getStoryProgress()` returns `{ completed: { rent, seaplane, heist, raceway }, completedCount, total: 4, nextChapter }`
- **Chapter Starters (all backward-compatible):** `startRentCollection`, `startSeaplaneDelivery`, `startBankHeist`, `startRacewayFinale`
- **Core Helpers:** `state`, `resetToFreeRoam`, `dropPackage`, `setSubtitle`, `update`, `getActiveTarget`

### Campaign Chapters

1. **Chapter 1 — Rent Collection (`rent`, Reward `+$3,000` + `+$1,200` rent cash)** (`startRentCollection`):
   - **Stage 0 (Gator Keys Trailer Park):** Confront Brian's deadbeat tenant at his trailer door; he yells and flees in his parked **Ice Cream Truck** (`'icecream'` archetype with `'pickup'` fallback).
   - **Stage 1 (Road Chase & Surrender):** Ram or damage the fleeing truck below **45% HP** (or pin it to a stop) to collect **`+$1,200`**.
   - **Stage 2 (Return to Brian):** Deliver the cash to Brian outside **Dot's Diner** (`(885, 922)`) for **`+$3,000`**.
2. **Chapter 2 — Seaplane Delivery (`seaplane`, Reward `+$5,000`)** (`startSeaplaneDelivery`):
   - **Stage 0 (Pickup):** Grab Brian's rush load of *"powdered sugar"* at Gator Keys Trailer Park.
   - **Stage 1 (Board the Skimmer):** Haul the load down to **Vice Harbor Pier** and press `F` to board the docked **Skimmer Seaplane** (with automatic pier respawn protection).
   - **Stage 2 (Momentum-Based Air Drops):** Fly across Leonida Bay past **55 KTS** and press **`E` or `Space`** (`dropPackage(player, combat)`) to arc momentum-inheriting packages onto 3 offshore drop zones (2nd drop triggers 2★ LPD heat; low-altitude skim backup radius catches close passes).
   - **Stage 3 (Return to Pier):** Land back at Vice Harbor Pier for **`+$5,000`**.
3. **Chapter 3 — Vice Bank Heist (`heist`, Reward `+$12,000`)** (`startBankHeist`):
   - **Stage 0 (Approach Vice City Bank):** Lucia and Brian brief you to drive east to **Vice City Bank** in Downtown Vice City (located dynamically from `World.buildings` where `label === 'BANK'`, placing the entry marker just outside its front curb).
   - **Stage 1 (Vault Breach & Siege):** Hold near the bank entrance for a live **8-second vault-cracking countdown** in `state.objective` while fighting off **3 spawned armed LPD/security guards** and a **3★ LPD response** — built to showcase Cover (`C`), Reload (`R`), and Aim Assist.
   - **Stage 2 (Getaway Escape):** Burn west back to **Dot's Diner** (`(885, 922)`) or duck into **New Wave Customs** (dynamically resolved from `World.buildings`) to wipe your wanted heat and repair your getaway car before delivering the loot to Brian for **`+$12,000`**.
4. **Chapter 4 — Gellhorn Getaway (`raceway`, Reward `+$25,000`)** (`startRacewayFinale`):
   - **Stage 0 (Eastbound to Gellhorn Raceway):** Spawns a fresh two-tone red/black **Leonida Veyron Supercar** right outside Dot's Diner if you aren't already in a fast car. Blast east along Leonida Expressway to **Gellhorn International Raceway** (located dynamically from `World.racetracks[0]`).
   - **Stage 1 (Raceway Oval Run):** Trigger a **4★ LPD pursuit** and tear through **4 glowing racing checkpoints** around the oval centerline (**North Straight → East Banking → South Straight → West Banking**) while dodging pursuing cruisers.
   - **Stage 2 (Checkered Start/Finish Line):** Floor it across the checkered start/finish line on the front straightaway to trigger **STORY COMPLETE!** and claim **`+$25,000`**.

## Procedural Web Audio (`window.Leonida.Audio`)

All sound effects are synthesized in real time via the Web Audio API with zero external audio assets, respecting mute state (`M`) and safely no-oping if `AudioContext` is suspended or unavailable:

- **Combat & Melee SFX:** `playGunshot(weaponId)`, `playPunch(heavy)`, `playExplosion()`, `playBusted()`.
- **Vehicle & World SFX:** `playCollision(intensity)`, `playDrift()`, `playFireCrackle()`, `playSirenPulse(nowSec)`, `updateEngineSound(speed, isSeaplane)`.
- **UI & Mission SFX:** `playPackageDrop()`, `playClick()`, `playDoor()`, `playCash()`, `playMissionComplete()`.
- **Lifecycle & Controls:** `unlock()`, `toggleMute()`, `isMuted()`.

## Controls

- **Move / Drive:** `W A S D` or Arrow Keys
- **Aim, Shoot & Melee:** Mouse + Left Click
- **Tactical Cover / Reload:** `C` (Cover) / `R` (Reload)
- **Weapon Wheel (Slow-Mo):** `Q` or `Tab` (or keys `1`–`5`)
- **Enter / Exit Vehicle or Seaplane:** `F`
- **Handbrake Drift / Seaplane Boost:** `Space`
- **Drop Seaplane Package (Chapter 2):** `E` or `Space`
- **Skip Time of Day:** `T`
- **Mute Audio:** `M`
- **Controls Overlay:** `H`

## Running Locally

Open `index.html` directly in any modern browser (no build step or local server required).
