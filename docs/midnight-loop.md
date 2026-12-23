# Midnight Loop

Midnight Loop, a 1.9 mile city circuit in the rain, was the first course. It is no longer in the game: every link opens [Mirage Coast](../README.md#mirage-coast). Its code and files are still in the repository, and the driving tests still lap it.

## Rebuilding it

Use Node 22, Python 3.12 with ezdxf 1.4.5, CadQuery 2.8.0 and trimesh 5.2.5, and Blender 4.4.3. From the repository root after npm ci, choose an empty work directory outside the source tree.

```sh
work=$(mktemp -d)
node tools/circuit.ts > "$work/plan.json"
python cad/draw.py "$work"
blender -b --factory-startup --python-exit-code 1 -P blender/circuit.py -- "$work"
python cad/axle.py
```

The DXF sheets describe horizontal sections by layer, elevation and extrusion thickness. Each tower tier has its own sheet. Blender reads the CAD solids, adds barriers, the road, moon, fixed arch lights and emissive rooms, then saves circuit.blend. The render geometry uses the same procedural dimensions as the drawings. The bake uses simplified cladding, representative lit windows, and no foliage or breakable fixtures. Streetlights and their bounce are dynamic. Repeat it when the layout or lights change.

Cycles samples four walls per tier, 48 points across each metre of road and 14 directions per cell of a 146 × 3 × 108 volume. Three.js r187 reads the half-float spherical harmonics atlas with LightProbeGridWebGL. The RGB files are linear irradiance. Keep them together in public/circuit. The axle generator also writes axle.step in the current directory for CAD inspection.
