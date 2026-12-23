# Libeccio

The red rival with the long bonnet is Rainline's own model. Every surface, wheel, lamp and pipe is built from the numbers in `blender/libeccio_*.py`. The name is fictional. The car carries no badge, lettering or number plate, and it copies no real car.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/rival-libeccio.bin` | Built by `blender/rival_libeccio.py` and thinned by `tools/rival.ts` | MIT, the same as the game code |

## Rebuild

1. `blender -b --factory-startup --python-exit-code 1 -P blender/rival_libeccio.py -- out` writes `out/libeccio.glb`. It downloads nothing.
2. `node tools/rival.ts libeccio out/libeccio.glb` writes `public/models/rival-libeccio.bin`. The finishes and the thinning limits are in `tools/rivals/libeccio.ts`.

`blender/libeccio_review.py` draws the car in Cycles, alone and beside the Strada.

## Tried, not used

An early draft borrowed the tyres and mirrors of [FREE Concept Car 004 - public domain (CC0)](https://sketchfab.com/3d-models/free-concept-car-004-public-domain-cc0-4cba124633eb494eadc3bb0c4660ad7e) by Unity Fan. Its author writes: "This is public domain (CC0)". The licence field on the same page says "Free Standard", so the finished car has its own tyres and mirrors, and no geometry or texture of that model is in this repository. The dark blade along the flank is an idea taken from it.
