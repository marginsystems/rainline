# Coastal overlook lobby

| File | View | Source and licence |
|---|---|---|
| `public/lobby/silver.webp` | Midnight Silver | [Coastal overlook scene](#scene-sources) |
| `public/lobby/blue.webp` | Bayside Blue | [Coastal overlook scene](#scene-sources) |
| `public/lobby/white.webp` | Pearl White | [Coastal overlook scene](#scene-sources) |
| `public/lobby/red.webp` | Crimson Red | [Coastal overlook scene](#scene-sources) |
| `public/lobby/cream.webp` | Heritage Cream | [Coastal overlook scene](#scene-sources) |
| `public/lobby/black.webp` | Obsidian Black | [Coastal overlook scene](#scene-sources) |
| `public/lobby/credits.txt` | Credits bundled with the stills | [Coastal overlook scene](#scene-sources) |

## Scene sources

The six stills depict MMC Works' [Generic Sport Coupé Car](https://sketchfab.com/3d-models/generic-sport-coupe-car-820a13c4831c41959ce75e6c2014e882), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Rainline placed the coupe on a custom forecourt, recolored its paint, and adjusted the glazing for these Cycles renders. The background and environment light use Dario Barresi's [Sundowner Overlook](https://polyhaven.com/a/sundowner_overlook) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The asphalt, stone and paving use the scanned materials credited in [ASSETS.md](../ASSETS.md).

To regenerate the stills, download the source GLB and the 4K HDR, then run Blender from the repository. The six PNGs are the inputs for WebP encoding at quality 90.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python blender/render_lobby.py -- --car /path/to/coupe.glb \
  --environment /path/to/sundowner.hdr --output /path/to/renders \
  --width 2304 --samples 80
```
