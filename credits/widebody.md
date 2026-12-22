# Strada V10 widebody

The body and forged wheel geometry are adapted from [this original model by SDC PERFORMANCE™️](https://sketchfab.com/models/f61f211f21c442e68fb4a1fc0cc0d6ea), published under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The artist is not affiliated with Rainline. The game uses a fictional name, its own paint and markings, and no donor livery.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/strada.glb` | SDC PERFORMANCE geometry, adapted by the Rainline contributors | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/models/car.features.json` | Screen-size references for the converted car | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/og.jpg` | Cycles studio render of the adapted model | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Rebuild

Run `npm run car` from the repository root with curl, Python 3, uv and Blender 4.4 installed at the macOS application path. No remote files are required during play.

1. `cad/source.py` verifies SHA-256 hashes for the artist's glTF and binary geometry from [a pinned redistribution](https://github.com/zien0709/3d-race/tree/1a496fc9a008821ac09484279a45dd7802b05ce7/Car%20Model/Huracan%20Black-Panther). It discards the original texture bindings.
2. `cad/v10.py` builds the engine. `blender/strada.py` converts the body to metres, narrows the waist, rounds the rear shoulders, sweeps the tail and trim forward, replaces the finishes and badges, opens the engine bay, checks glass clearance, rebuilds the exhaust outlets and grille and fits the rims to the independently animated tyres. Front and rear wheels share the forging geometry at different scales.
3. `cad/finish.py` adds the Rainline surface maps and embedded credit. `npm run car:cover` renders the studio cover from the exported car.

For redistribution, retain the creator, original model link, licence link and this modification notice. The game code remains MIT.
