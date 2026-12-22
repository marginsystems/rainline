from pathlib import Path
import json
import sys
import cadquery as cq

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
assembly = cq.Assembly(name='StradaV10')
parts: list[dict] = []
Vec = tuple[float,float,float]
def add(name: str, finish: str, shape: cq.Shape) -> None:
    shape=shape.translate((0,-85,42))
    assembly.add(shape,name=name)
    verts, triangles = shape.tessellate(.25,.28)
    parts.append(dict(name=name,finish=finish,points=[(v.x/1000,v.y/1000,v.z/1000) for v in verts],triangles=triangles))

def casting(size: Vec, radius: float) -> cq.Shape:
    return cq.Workplane().box(*size).edges().fillet(radius).val()

def rod(name: str, finish: str, a: Vec, b: Vec, r: float) -> None:
    d=cq.Vector(*b)-cq.Vector(*a)
    add(name,finish,cq.Solid.makeCylinder(r,d.Length,cq.Vector(*a),d.normalized()))

def bank(shape: cq.Shape, x: float, z: float, side: int) -> cq.Shape:
    return shape.rotate((0,0,0),(0,1,0),side*45).translate((x*side,1230,z))

add('Crankcase','Graphite',casting((325,628,254),27).translate((0,1230,405)))
add('IntakeBridge','Graphite',casting((180,654,115),34).translate((0,1230,758)))
add('Spine','Titanium',casting((63,604,14),6).translate((0,1230,818)))
rib=casting((195,71,88),30)
lug=cq.Workplane().polygon(6,15).extrude(8).val()
for s,label in [(-1,'Port'),(1,'Starboard')]:
    add(label+'Block','Titanium',bank(casting((204,590,249),18),175,563,s))
    add(label+'CamCover','Ceramic',bank(casting((202,584,61),23),278,666,s))
    add(label+'Plenum','Ceramic',casting((136,586,81),36).translate((s*124,1230,813)))
    add(label+'Inlay','Titanium',casting((76,564,10),4).translate((s*126,1230,853)))
    rod(label+'FuelRail','Brass',(s*249,928,774),(s*249,1532,774),11)
    for i in range(5):
        y=1230+(i-2)*109+s*9
        name=label+str(i)
        add(name+'Runner','Titanium',rib.rotate((0,0,0),(0,1,0),s*29).translate((s*226,y,778)))
        rod(name+'Plug','Graphite',(s*303,y,682),(s*345,y,724),25)
        rod(name+'PlugCollar','Brass',(s*332,y,711),(s*339,y,718),26)
        for side in [-1,1]:
            add(name+'Stud'+str(side),'Graphite',lug.translate((s*126+side*27,y,858)))
    for i in range(9):
        add(label+'Fin'+str(i),'Titanium',casting((64,9,6),2).translate((s*126,1420+i*10,861)))
    rod(label+'Duct','Graphite',(s*126,1510,808),(s*126,1658,808),54)
    for i in range(7):
        y=1530+15*i
        rod(label+'Bellows'+str(i),'Titanium' if i in [0,6] else 'Graphite',(s*126,y,808),(s*126,y+7,808),58)
    rod(label+'Brace','Titanium',(s*463,1700,808),(s*23,1590,888),15)
    rod(label+'Tower','Graphite',(s*456,1698,600),(s*456,1698,817),58)
    rod(label+'Flange','Brass',(s*456,1698,813),(s*456,1698,822),53)
    for dx in [-27,27]:
        add(label+'Fastener'+str(dx),'Titanium',lug.translate((s*456+dx,1698,822)))
rod('OilNeck','Graphite',(-385,972,603),(-385,972,761),42)
rod('OilCap','Brass',(-385,972,758),(-385,972,782),47)
add('Grip','Graphite',casting((17,75,12),4).translate((-385,972,785)))
add('Yoke','Ceramic',casting((89,77,27),11).translate((0,1595,888)))
engine=assembly.toCompound()
cover=cq.Workplane('YZ').polyline([(650,1138),(1740,923),(1740,974),(650,1189)]).close().extrude(650,both=True).val()
gap=engine.distance(cover)
assert gap>15 and engine.BoundingBox().xlen<1080
print('cover clearance mm',gap,'solids',len(engine.Solids()),flush=True)
assembly.export(str(out/'strada-v10.step'))
(out/'engine.json').write_text(json.dumps(dict(parts=parts,clearance=gap/1000)))
