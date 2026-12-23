# The tracking station and the container port

Both are our own design, with no scans and no downloaded parts. `cad/tracking_station.py` and `cad/port.py` build every solid with build123d and check the gaps between them. `blender/tracking_station.py` and `blender/port.py` lay out the surfaces, bake the shading, the wear and the lamps, and write the files below. The shipping lines and the ship's name are made up.

| File | Source | Licence |
| --- | --- | --- |
| `public/mirage/landmarks/tracking-station.glb` | Made by `cad/tracking_station.py` and `blender/tracking_station.py` | MIT, own work |
| `public/mirage/landmarks/tracking-station-base.webp` | Baked by `blender/tracking_station.py` | MIT, own work |
| `public/mirage/landmarks/tracking-station-surface.webp` | Baked by `blender/tracking_station.py` | MIT, own work |
| `public/mirage/landmarks/port.glb` | Made by `cad/port.py` and `blender/port.py` | MIT, own work |
| `public/mirage/landmarks/port-base.webp` | Baked by `blender/port.py` | MIT, own work |
| `public/mirage/landmarks/port-surface.webp` | Baked by `blender/port.py` | MIT, own work |
| `public/mirage/landmarks/port-night.webp` | Baked by `blender/port.py` | MIT, own work |
