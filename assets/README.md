# Leonida ISO — External Assets Guide

`window.Leonida.Assets` (`js/core/assets.js`) provides seamless `128×128` procedural surface textures and `64×64` pre-baked glow sprites out of the box, with zero-config fallback when external files are absent or still loading. Drop custom textures or pre-rendered isometric sprite sheets into this folder to override or extend the procedural visuals.

## Recommended Folder Structure

```text
assets/
├── README.md
├── textures/
│   ├── asphalt.webp         # Overrides procedural 'asphalt' tarmac
│   ├── grass.webp           # Overrides procedural 'grass' tropical lawn
│   ├── sidewalk.webp        # Overrides procedural 'sidewalk' concrete pavers
│   ├── sand.webp            # Overrides procedural 'sand' beach ripples
│   ├── roof_gravel.webp     # Overrides procedural 'roof_gravel' commercial roof
│   ├── roof_terracotta.webp # Overrides procedural 'roof_terracotta' clay barrel tiles
│   └── marsh.webp           # Overrides procedural 'marsh' Grassrivers wetlands
└── sprites/
    ├── vehicles.png         # Pre-rendered 16-angle isometric vehicle sprite sheet
    ├── vehicles.json        # Matching JSON atlas (optional if passed inline)
    ├── props.png            # Palm trees, streetlights, boats, road barriers
    └── props.json
```

Supported image formats: `.webp` (recommended for tile textures) and `.png` (recommended for transparent sprite sheets).

## Overriding Procedural Surface Tiles

Call `registerTexture` or `loadManifest` during startup. Until the image finishes loading (or if the file is missing), `getTileCanvas()` and `getWorldPattern()` automatically serve the built-in seamless `128×128` procedural tile, then upgrade to the external image on the next frame once loaded.

```js
window.Leonida.Assets.loadManifest({
  textures: {
    asphalt: 'assets/textures/asphalt.webp',
    grass: 'assets/textures/grass.webp',
    sidewalk: 'assets/textures/sidewalk.webp',
    sand: 'assets/textures/sand.webp',
    roof_gravel: 'assets/textures/roof_gravel.webp',
    roof_terracotta: 'assets/textures/roof_terracotta.webp',
    marsh: 'assets/textures/marsh.webp'
  }
});
```

**Texture Tips (ambientCG / Poly Haven):**
- Download seamless **Color / Albedo** maps (1K or 2K) from [ambientCG](https://ambientcg.com/) or [Poly Haven](https://polyhaven.com/textures).
- Resize to `128×128` or `256×256` and export as `.webp` (quality ~82) for fast load times and crisp world-locked tiling.

## Adding 16-Angle Isometric Sprite Sheets

Register a sprite sheet PNG alongside a JSON atlas object (or URL to a `.json` file). Each sprite entry specifies its source rectangle (`x, y, w, h`) and anchor point (`anchorX, anchorY` in normalized `0..1` coordinates, defaulting to `0.5, 0.5`; values `> 1` are treated as pixel offsets).

```js
window.Leonida.Assets.registerSpriteSheet('vehicles', 'assets/sprites/vehicles.png', {
  sedan_00: { x: 0,   y: 0, w: 96, h: 64, anchorX: 0.5, anchorY: 0.65 },
  sedan_01: { x: 96,  y: 0, w: 96, h: 64, anchorX: 0.5, anchorY: 0.65 },
  sedan_02: { x: 192, y: 0, w: 96, h: 64, anchorX: 0.5, anchorY: 0.65 }
  // ... up to sedan_15 for 16-angle (22.5° step) isometric rotation
});
```

Then draw with automatic fallback in the renderer:

```js
const drawn = window.Leonida.Assets.drawSprite(ctx, 'sedan_00', screenX, screenY, zoom);
if (!drawn) {
  // Seamlessly falls back to procedural isometric rendering
}
```

**Sprite Sources (Kenney / Blender):**
- Use isometric packs from [Kenney](https://kenney.nl/assets) (e.g., *Isometric Vehicles*, *Isometric City*) or batch-render 16-angle (`22.5°` increments) orthographic sprites with an isometric camera (`~30°` pitch, `45°` yaw) and pack them into `assets/sprites/*.png` + JSON atlas.
