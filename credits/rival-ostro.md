# Ostro V12, rival car

The body is adapted from [Fictional supercar - V12 Goblin](https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786) by [ollitei](https://sketchfab.com/ollitei), published under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). It is the artist's own design, not a real car. The artist is not affiliated with Rainline.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/rival-ostro.bin` | ollitei's body, adapted by the Rainline contributors, with a new tail, wing, wheels and brakes made for Rainline | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## What we changed

- Scaled the body to 4.6 m, made it 1.5 % narrower and brought its lower edge nearer to the road.
- Took out the emblems, the number plate, the parking sensors, the tail lamps, the exhaust, the diffuser, the ducktail, the seats and the wheels. The textures are not used; the picture that told gloss from paint only sorts the triangles into finishes.
- Built new tail lamps with three stacked light blades over a honeycomb, a centred pair of exhaust tips in a machined housing with the rain light between them, a diffuser with six fins between two fences, two bumper vents, a carbon wing on swan neck stands, honeycomb nets for every opening, carbon sills, a carbon chin and carbon mirror caps, and new wheels with ten spokes, slotted discs, calipers and tyres.
- Baked contact shade into the `_AO` vertex attribute and left out every triangle that nothing outside the car can see.

## Rebuild

Nothing is downloaded during play. The steps need Python 3, Blender 4.4, Node 22 and `/tmp/sky.hdr` for the review pictures.

1. `python3 cad/rival_ostro_source.py /tmp/donor` fetches the model from [a pinned redistribution](https://github.com/timo-hoen/sls-racing/tree/dd94713a5a5712e9ce87b2e917972f13da0853bc/assets-src/cars/goblin) and checks its SHA-256 hash.
2. `blender -b --factory-startup -P blender/rival_ostro.py -- /tmp/donor out public/models/strada.glb` builds the car, writes `out/ostro.glb` and draws the review pictures. The sizes are at the top of `blender/ostro_rear.py`, `blender/ostro_aero.py`, `blender/ostro_front.py` and `blender/ostro_wheels.py`; `blender/ostro_body.py` sorts the donor's parts.
3. `node tools/rival.ts ostro out/ostro.glb` thins the car and writes `public/models/rival-ostro.bin`.

For redistribution, retain the creator, original model link, licence link and this modification notice. The game code remains MIT.
