import json
import sys
from pathlib import Path
from math import sin, cos
import ezdxf

root = Path(sys.argv[1])
data = json.loads((root / 'plan.json').read_text())
sheets = root / 'blueprints'
sheets.mkdir(exist_ok=True)
blocks = data['towers']
start = len(blocks) - len(data['plans'])
for i, block in enumerate(blocks):
    doc = ezdxf.new('R2010')
    doc.units = 6
    model = doc.modelspace()
    def footprint(layer: str, x: float, y: float, z: float, yaw: float, size: list[float]) -> None:
        w, h, d = size
        points = [(x+a*w*cos(yaw)+b*d*sin(yaw), z-a*w*sin(yaw)+b*d*cos(yaw))
                  for a,b in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]]
        if layer not in doc.layers:
            doc.layers.add(layer, color=1+len(doc.layers)%6)
        model.add_lwpolyline(points,close=True,dxfattribs={'layer':layer,'elevation':y-h/2,'thickness':h})
    footprint('tower',block['x'],block['base']+block['height']/2,block['z'],block['yaw'],
              [block['width'],block['height'],block['depth']])
    if i >= start:
        for kind, parts in data['plans'][i-start]['pieces'].items():
            for part in parts:
                footprint(kind,**part)
    doc.saveas(sheets / f'{i:04}.dxf')
solids = []
for i in range(len(blocks)):
    for entity in ezdxf.readfile(sheets / f'{i:04}.dxf').modelspace():
        solids.append([entity.dxf.layer,entity.dxf.elevation,entity.dxf.thickness, list(entity.get_points('xy'))])
(root / 'solids.json').write_text(json.dumps(solids))
