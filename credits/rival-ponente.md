# Ponente, a rival supercar

The nose, the doors, the front glass and the front roof frame start from [FREE Ai based ConceptCar 049 public domain (CC0)](https://sketchfab.com/3d-models/free-ai-based-conceptcar-049-public-domain-cc0-72547082a35946878d3f59101ab583fa) by [Unity Fan](https://sketchfab.com/unityfan777). The author gives it away in the model's own text: "This is public domain (CC0), I'm as the author give it away to the World. This model and design can be used by anybody for anything. No attribution required." The site's licence field says "Free Standard", its licence for free downloads; the author's dedication is what this project relies on. The author is named here all the same and is not affiliated with Rainline.

Everything behind the doors is new and made for this project, and so are the wheels, tyres, brakes, lamps, cameras and cabin. None of the donor's textures are used. The car carries a name made up for this game and no badge, lettering or number plate.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/rival-ponente.bin` | Front half adapted from Unity Fan's concept car, rear half and wheels made for this project | [CC0 1.0](../licenses/CC0-1.0.txt) for the donor's part, MIT for the rest |

## What changed

- The donor is stretched to a wheelbase of 2.72 m and cut along the rear edge of its doors. Its rear body, rear glass, lamps, floor tail, wheels and textures are dropped.
- `blender/ponente_shape.py` and `blender/ponente_rear.py` hold the new rear body as one smooth surface with wheel arches, a carbon sill and a side intake. `blender/ponente_side.py` builds that intake.
- `blender/ponente_tail.py` builds the black engine cover with its louvres, the open air tunnels under the shoulders, the thin light line, the exhausts, the grille, the diffuser and the active flap.
- `blender/ponente_front.py` recolours the donor's panels, splits them into paint and carbon at the waist line, and adds the headlamp units, the cameras and the cabin.
- `blender/ponente_wheels.py` builds the wheels, tyres, discs and calipers.

## Rebuild

Needs Python 3 and Blender 4.4. Nothing is downloaded during play.

1. `python cad/ponente_source.py <donor folder>` fetches the donor from [a pinned redistribution](https://github.com/darkyboys/Drunk-Driving-Simulator/tree/f342aca7a3d0c381929efdc6cad6d09c42437cef/assets/models/otherCC0/models/cars/free_ai_based_conceptcar_049_public_domain_cc0) and checks a SHA-256 for every file.
2. `blender -b -P blender/rival_ponente.py -- <donor folder> out` builds the car, bakes contact shade into the `_AO` vertex attribute, drops the triangles nobody can see, splits bevels and creases from their panels so that thinning keeps both crisp, and writes `out/ponente.glb`.
3. `node tools/rival.ts ponente out/ponente.glb` thins the model and writes `public/models/rival-ponente.bin`.
4. `blender -b -P blender/rival_ponente_look.py -- '{"out":"out/look","sky":"<sky.hdr>","models":[{"file":"out/ponente.glb","dress":true}],"views":["behind","side"]}'` makes review pictures.
