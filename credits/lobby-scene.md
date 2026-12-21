# Night Circuit lobby

| File | View | Source and licence |
|---|---|---|
| `public/lobby/silver.webp` | Midnight Silver | [Night Circuit scene](#scene-sources) |
| `public/lobby/blue.webp` | Bayside Blue | [Night Circuit scene](#scene-sources) |
| `public/lobby/white.webp` | Pearl White | [Night Circuit scene](#scene-sources) |
| `public/lobby/red.webp` | Crimson Red | [Night Circuit scene](#scene-sources) |
| `public/lobby/cream.webp` | Heritage Cream | [Night Circuit scene](#scene-sources) |
| `public/lobby/black.webp` | Obsidian Black | [Night Circuit scene](#scene-sources) |
| `public/lobby/credits.txt` | Credits bundled with the stills | [Night Circuit scene](#scene-sources) |

## Scene sources

Rainline contributors rendered the playable coupe in Blender Cycles with the scanned asphalt credited in [ASSETS.md](../ASSETS.md). The panorama is [Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night) from Poly Haven, CC0 1.0. The stills are available under MIT.

Download the 4K HDR as `city.hdr` in the parent of the output folder. Run `blender -b --factory-startup -P blender/night_lobby.py -- /path/to/stills 3840` and encode each PNG with `cwebp -q 95`.
