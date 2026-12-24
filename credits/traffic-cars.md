# The ordinary cars on the road

Two cars of today with two bodies each: LIDO, a hatchback and its raised crossover, and CORTE, a saloon and its estate. Our own design and our own work. No donor model, no real maker's shape, name or badge. The number plates are invented and drawn by `src/world/traffic-plates.ts`.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/traffic/lido.glb` | Hatchback, modelled for Rainline by `blender/street_lido.py` | Own work, MIT |
| `public/models/traffic/lido-cross.glb` | Crossover with cladding and roof rails, modelled for Rainline by `blender/street_lido_cross.py` | Own work, MIT |
| `public/models/traffic/corte.glb` | Saloon, modelled for Rainline by `blender/street_corte.py` | Own work, MIT |
| `public/models/traffic/corte-estate.glb` | Estate with a tailgate, a third side window and roof rails, modelled for Rainline by `blender/street_corte_estate.py` | Own work, MIT |

Each file holds four meshes: `Body` (the paint), `Trim` (everything else that is solid), `Glass`, and `Far` (the whole car in about 4,600 triangles for far away). The attribute `_LOOK` carries roughness, metalness, baked ambient shade and the kind of part (lamp, plate, tyre and so on) that `src/world/street-car.ts` lights up, turns or prints.

Rebuild with Python 3.12 and numpy, no Blender needed:

```sh
python blender/street_cars.py /tmp/raw
node tools/street-cars.ts /tmp/raw public/models/traffic lido lido-cross corte corte-estate
node tools/street-loose.ts public/models/traffic/lido.glb public/models/traffic/lido-cross.glb public/models/traffic/corte.glb public/models/traffic/corte-estate.glb
```

The last command lists every part that hangs free of the car. `blender/street_look.py` renders review pictures in Cycles.

## The bus front

The bus is [Generic Town Bus](https://sketchfab.com/3d-models/14fe03d792914d51b6c6250b393c44fd) by own.guest, CC BY 4.0. Its front was a white slab, so `tools/bus-front.ts` fits our own parts to it: a slatted grille with twin round lamps, a destination board, a number plate and a rubber windscreen seal with a middle post. These parts are our own work, MIT. They are one mesh named by the material `Lamps`, the sixth and last draw call of the bus.

## Lettering and wear on van, truck and bus

`src/world/rig-skin.ts` paints the three big vehicles from two sheets of our own. The models stay as they are.

| File | Source | Licence |
| --- | --- | --- |
| `public/mirage/traffic/letters.webp` | Lettering for eight haulage and shop names and three bus lines, all invented, with the bus adverts, the route number and the speed disc, drawn by `tools/traffic_paint.py` | Own work, MIT |
| `public/mirage/traffic/shade.webp` | Door gaps, panel seams, rivets, flaps, drip marks and shade in the corners, one view per side of each vehicle, drawn by `tools/traffic_paint.py` from the shape of the models | Own work, MIT |

The letters are set in Barlow Condensed (`src/styles/fonts`, SIL Open Font License), STIX (SIL Open Font License) and DejaVu Sans (free licence), the last two from the matplotlib package. The companies, towns, telephone numbers and goods do not exist.

```sh
uv run --no-project --with numpy --with Pillow --with fonttools --with brotli --with matplotlib python tools/traffic_paint.py
```

The roof loads in `src/world/street-loads.ts` and the drivers and passengers in `src/world/sitters.ts` are built in code. Own work, MIT.
