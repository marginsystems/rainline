# The kit that turns a car into a plane and a speedboat

Our own machine, designed for Rainline: wings that swing out of the sills and unfold on three hinges, twin fins that rise through the rear deck, canards, a jet nozzle behind a ring, wheel doors, a sectioned keel, a bow and two sponsons on arms. One sheet of dimensions and one timeline (`src/world/craft-pose.ts`) serve the drawing, the pictures and the game. The parts are drawn in CAD (`cad/craft_kit.py`, `cad/craft_shapes.py`, `cad/craft_wing.py`, `cad/craft_sheets.py`), shaded and packed in Blender (`blender/craft_kit.py`).

The lids the parts come out of (two sill doors, four leaves of the rear deck, the visor and two doors at the back) are cut from the bodies of the four cars by `tools/craft-lids.ts`, so each lies in its own car's paint. After a change to a body, to the fits in `src/world/rival-fleet.ts` or to the outlines in `src/world/craft-lids.ts`, bake them again with `node --experimental-strip-types tools/craft-lids.ts public/models/craft-lids.bin`. The same run evens out the reflection of our own rear fenders, so it is also due after a change to those parts of `strada.glb`.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/craft-kit.glb` | Designed and built for Rainline in CAD and Blender by the scripts above, for the player's car | Own work, MIT |
| `public/models/craft-kit-light.glb` | The same parts from the same scripts with fewer faces, for the rivals | Own work, MIT |
| `public/models/craft-lids.bin` | Cut by `tools/craft-lids.ts` from the bodies in `strada.glb`, `rival-ostro.bin`, `rival-libeccio.bin` and `rival-ponente.bin`, with plates, ribs, rims and hinges added. It also holds the rear fenders of `strada.glb` with finer faces and evened normals (`tools/craft-taut.ts`), for the player's car | Each lid keeps the licence of its body: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for STRADA (SDC PERFORMANCE, see [widebody.md](widebody.md)) and OSTRO (ollitei, see [rival-ostro.md](rival-ostro.md)), MIT for LIBECCIO, CC0 1.0 and MIT for PONENTE ([rival-ponente.md](rival-ponente.md)). The added parts are our own work, MIT |
