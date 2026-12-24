# Smoke of the tyres and the outer launch clouds

Computed for this game, without photographs or footage. `blender/soft_smoke.py` carries a few soft blobs of smoke through a turbulent flow that neither gathers nor thins it, then measures how much of the light from each side gets through to every point. Run it with `python3 blender/soft_smoke.py public/mirage/launch 256` (numpy and Pillow, about ten minutes on four cores).

| File | Source | Licence |
|------|--------|---------|
| `public/mirage/launch/soft-light.webp` | Sixteen puffs of soft smoke lit from the right, from above and from the front, computed by `blender/soft_smoke.py` | MIT, own work |
| `public/mirage/launch/soft-shade.webp` | The same puffs lit from the left and from below, computed by `blender/soft_smoke.py` | MIT, own work |
