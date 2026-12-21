from __future__ import annotations
from collections.abc import Sequence
from math import sin, cos, pi, sqrt, exp
from pathlib import Path
import json
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]/'public/models'
bpy.ops.wm.read_factory_settings(use_empty=True)
Point = tuple[float, float, float]
Position = Point | Vector
Profile = Sequence[tuple[float, float]]
Object = bpy.types.Object
mats: dict[str, bpy.types.Material] = {}

def material(name: str, rgb: Point, metal: float, rough: float, coat: float=0, glow: float=0) -> str:
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF').inputs
    bs['Base Color'].default_value=(*rgb,1)
    bs['Roughness'].default_value=rough
    bs['Metallic'].default_value=metal
    bs['Coat Weight'].default_value=coat
    bs['Coat Roughness'].default_value=.085
    if glow:
        bs['Emission Color'].default_value=(*rgb,1)
        bs['Emission Strength'].default_value=glow
    mats[name]=m
    return name

paint=material('Paint',(.94,.174,.014),.49,.22,.94)
trim=material('Trim',(.009,.011,.015),.25,.36)
carbon=material('Accent',(.028,.033,.045),.6,.24,.4)
glass=material('Glass',(.018,.038,.054),.46,.085,1)
chrome=material('Chrome',(.52,.47,.41),.96,.19)
rim=material('Rim',(.21,.17,.13),.92,.26)
tire=material('Tyre',(.019,.021,.024),.02,.62)
disc=material('BrakeRotor',(.22,.22,.21),.88,.42)
caliper=material('Caliper',(.96,.19,.01),.42,.24)
head=material('Headlight',(.8,.94,1),.1,.15,1,5)
tail=material('Taillight',(1,.006,.002),.1,.19,.9,5)
brake=material('BrakeLens',(.75,.005,.002),.1,.17,.8,.5)
black=material('PanelGap',(.002,.003,.004),.03,.45)

def empty(name: str, loc: Point=(0,0,0), parent: Object | None=None) -> Object:
    obj=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    obj.location=loc
    obj.parent=parent
    return obj

body=empty('Body')
groups: dict[tuple[Object, str], tuple[list[Point], list[list[int]], dict[Point, int]]] = {}
def face(m: str, points: Sequence[Position], parent: Object=body, reverse: bool=False) -> None:
    verts,faces,lookup=groups.setdefault((parent,m),([],[],{}))
    ids=[]
    for p in points:
        key=tuple(round(v,6) for v in p)
        if key not in lookup:
            lookup[key]=len(verts)
            verts.append(key)
        ids.append(lookup[key])
    ids=list(dict.fromkeys(ids))
    if len(ids)>=3:
        faces.append(ids[::-1] if reverse else ids)

def strip(m: str, a: Sequence[Position], b: Sequence[Position], parent: Object=body, flip: bool=False) -> None:
    for i in range(1,len(a)):
        face(m,[a[i-1],a[i],b[i],b[i-1]],parent,flip)

def beam(m: str, a: Position, b: Position, w: float, h: float | None=None, parent: Object=body) -> None:
    a,b=Vector(a),Vector(b)
    axis=(b-a).normalized()
    u=axis.cross(Vector((0,0,1)) if abs(axis.z)<.95 else Vector((0,1,0))).normalized()
    v=axis.cross(u)
    ring=[u*(i*w*.5)+v*(j*(h or w)*.5) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    p=[a+t for t in ring]
    q=[b+t for t in ring]
    face(m,p,parent,True)
    face(m,q,parent)
    strip(m,p+p[:1],q+q[:1],parent)

def path(m: str, pts: Sequence[Position], w: float, h: float | None=None, parent: Object=body) -> None:
    for a,b in zip(pts,pts[1:]):
        beam(m,a,b,w,h,parent)

def turn(m: str, profile: Profile, axis: Point, origin: Point, parent: Object=body, n: int=80) -> None:
    a=Vector(axis).normalized()
    u=Vector((0,0,1))
    v=a.cross(u)
    last=None
    for d,r in profile:
        row=[Vector(origin)+a*d+(u*cos(2*pi*i/n)+v*sin(2*pi*i/n))*r for i in range(n+1)]
        if last:
            strip(m,last,row,parent)
        last=row

def smooth(y: float, keys: Profile) -> float:
    for i,((a,p),(b,q)) in enumerate(zip(keys,keys[1:])):
        if y<=b:
            l,r=keys[max(0,i-1)],keys[min(len(keys)-1,i+2)]
            t=max(0,(y-a)/(b-a))
            return p+(q-p)*t*t*(3-2*t)+t*(1-t)*(b-a)*((1-t)*(q-l[1])/(b-l[0])-t*(r[1]-p)/(r[0]-a))
    return keys[-1][1]

def section(y: float, s: int) -> list[Point]:
    arch=min(abs(y-1.325),abs(y+1.325))
    w=smooth(y,[(-2.29,.87),(-2,.98),(-1.325,1.04),(-.5,.97),(.26,.965),(1.25,1.112),(1.9,1.064),(2.19,.98)])
    z=smooth(y,[(-2.29,.435),(-1.78,.587),(-.99,.713),(-.3,.76),(.6,.81),(1.38,.889),(1.93,.84),(2.19,.864)])
    f=z+(.15 if y<0 else .052)*exp(-(arch/.49)**2)
    low=.158 if arch>.433 else .362+sqrt(max(0,.433**2-arch**2))
    f=max(f,low+.022)
    return [(s*x*w,y,h) for x,h in [(0,z),(.42,z-.012),(.68,z-.038),(.793,f-.018),(.876,f+.009),(.932,f),(.987,f-.048), (1,max(low,f-.1)),(.976,max(low,.67*f)),(.965,max(low,.42*f)),(.996,low),(.86,low)]]

for s in [-1,1]:
    prev=None
    for i in range(481):
        y=-2.29+i*4.48/480
        row=section(y,s)
        if prev:
            strip(paint,prev,row,flip=s<0)
        prev=row
    for y,rev in [(-2.29,s>0),(2.19,s<0)]:
        row=section(y,s)
        strip(paint,row[:7],[(x,y,.154) for x,_,z in row[:7]],flip=rev)
        face(paint,row[6:11]+[(row[6][0],y,.154)],reverse=rev)
    for axle in (-1.325,1.325):
        last=None
        for j in range(81):
            a=pi*j/80
            y=axle+.438*cos(a)
            x=abs(section(y,s)[7][0])
            row=[(s*(x+xx),axle+r*cos(a),.36+r*sin(a)) for xx,r in [(-.035,.408),(.008,.408),(.016,.422),(.008,.446),(-.045,.464)]]
            if last:
                strip(paint,last,row,flip=s<0)
            last=row
    beam(carbon,(s*.973,-.925,.134),(s*1.024,.93,.134),.155,.067)
    beam(paint,(s*1.05,-.91,.161),(s*1.091,.895,.161),.022,.024)
    side=[(s*x,y,z) for x,y,z in [(.989,.04,.246),(1.084,.843,.71),(1.079,.77,.268)]]
    face(trim,side,reverse=s>0)
    path(carbon,side+[side[0]],.038)
    for j in range(4):
        beam(carbon,(s*1.061,.48+j*.078,.28),(s*1.073,.56+j*.078,.4+j*.074),.024)
    path(black,[(s*x,y,z) for x,y,z in [(.978,-.72,.72),(.971,-.776,.388),(.983,-.67,.207),(.99,.093,.208),(1.031,.56,.69)]],.013)
    beam(carbon,(s*.995,.188,.698),(s*1.009,.339,.707),.038,.023)
    beam(carbon,(s*.812,-.55,.777),(s*1.059,-.663,.86),.054)
    beam(paint,(s*.99,-.65,.879),(s*1.178,-.621,.892),.148,.071)
    beam(glass,(s*1.005,-.57,.878),(s*1.157,-.547,.889),.016,.054)

canopy=[(-1.073,.711,.703,.705,.708),(-.83,.768,.835,.742,.77),(-.45,.79,1.042,.745,.672),(-.15,.8,1.164,.766,.617),(.08,.795,1.201,.771,.594),(.49,.785,1.196,.796,.59),(.7,.787,1.146,.804,.61),(1.22,.782,.973,.854,.641),(1.56,.771,.907,.871,.677)]
def cabin(y: float, s: int) -> list[Point]:
    w,h,base,top=[smooth(y,[(row[0],row[k]) for row in canopy]) for k in range(1,5)]
    return [(s*x,y,z) for x,z in [(0,h),(.54*top,h-.008),(.91*top,h-.029),(top,h-.046),(top+.036,h-.073),(w,base), (w+.071,base-.073)]]
for s in [-1,1]:
    prev=None
    for i in range(121):
        y=-1.073+2.633*i/120
        row=cabin(y,s)
        if prev:
            strip(glass if y<-.12 or y>.58 else paint,prev[:4],row[:4],flip=s<0)
            strip(paint,prev[3:5],row[3:5],flip=s<0)
            strip(glass if -.82<y<.505 else paint,prev[4:6],row[4:6],flip=s<0)
            strip(carbon,prev[5:],row[5:],flip=s<0)
        prev=row
    for j in range(8):
        y=.71+j*.126
        h=cabin(y,1)[0][2]
        beam(carbon,(0,y,h+.015),(s*.618,y,h-.019),.085,.037)
    for y,h,sign in [(2.204,.58,1),(-2.302,.275,-1)]:
        points=[(s*x,y,h+z) for x,z in [(.045,.095),(.928,.095),(.81,-.107),(.232,-.107)]]
        face(trim,points,reverse=s!=sign)
        path(carbon,points+[points[0]],.033)
        for j in range(3):
            beam(black,(s*.24,y+sign*.012,h-.06+.05*j),(s*.809,y+sign*.012,h-.06+.05*j),.026,.025)
    beam(trim,(s*.04,2.209,.749),(s*.941,2.209,.749),.033,.145)
    for j in range(3):
        x=.255+j*.194
        path(tail,[(s*(x+.174),2.237,.786),(s*x,2.237,.755),(s*(x+.104),2.237,.711)],.022,.021)
    beam(brake,(s*.17,2.238,.8),(s*.91,2.238,.8),.021,.017)
    path(carbon,[(0,2.171,.881),(s*.62,2.177,.877),(s*1.018,2.113,.882)],.164,.042)
    beam(carbon,(s*.065,2.206,.257),(s*.913,2.206,.257),.072,.196)
    for j in range(5):
        x=s*(.066+j*.168)
        beam(carbon,(x,1.714,.097),(x,2.285,.206),.033,.168)
    x=s*.535
    turn(chrome,[(0,.092),(.101,.088),(.11,.081),(.109,.069),(.04,.065)],(0,1,0),(x,2.19,.401))
    turn(black,[(.096,.069),(.017,.066),(.014,0)],(0,1,0),(x,2.19,.401))
    empty('ExhaustL' if s<0 else 'ExhaustR',(x,2.302,.401))
    beam(carbon,(0,-2.327,.127),(s*1.004,-2.257,.127),.208,.067)
    lamp=[(s*x,y,z) for x,y,z in [(.41,-2.296,.435),(.789,-2.296,.438),(.955,-1.873,.641),(.797,-1.89,.667)]]
    face(trim,lamp,reverse=s<0)
    path(head,[lamp[0],lamp[1],lamp[2]],.027)
    path(head,[(s*.643,-2.282,.453),(s*.796,-2.091,.559),(s*.828,-1.941,.637)],.023)
    beam(carbon,(s*.788,-2.319,.156),(s*.97,-2.231,.422),.081)

beam(carbon,(-.855,0,.143),(.855,0,.143),4.31,.067)
beam(brake,(-.201,2.229,.734),(.201,2.229,.734),.016,.021)
for s in [-1,1]:
    for rear in [False,True]:
        name='Wheel'+('R' if rear else 'F')+('R' if s>0 else 'L')
        r,w=(.362,.18) if rear else (.34,.137)
        pivot=empty(name,(s*(.929 if rear else .896),1.325 if rear else -1.325,r))
        spin=empty(name+'_Spin',parent=pivot)
        def lathe(m: str, p: Profile, origin: Point=(0,0,0), n: int=96) -> None:
            turn(m,p,(s,0,0),origin,spin,n)
        lip=r-.063
        prof=[(-w,lip),(-w,r-.038),(-w+.014,r-.012),(-w+.038,r)]
        for k in [-.58,-.19,.19,.58]:
            prof.extend([(k*w+off,r-dr) for off,dr in [(-.008,0),(-.005,.006),(.005,.006),(.008,0)]])
        lathe(tire,prof+[(w-.038,r),(w-.014,r-.012),(w,r-.038),(w,lip),(-w,lip)])
        lathe(rim,[(-w,lip-.016),(-w,lip),(w,lip),(w+.004,lip-.018),(-w,lip-.018)])
        lathe(chrome,[(w+.005,lip),(w+.005,lip-.012)])
        lathe(disc,[(.018,0),(.018,.212),(.045,.212),(.045,0)])
        lathe(rim,[(.047,0),(.047,.072),(.102,.072),(.114,.058),(.114,0)])
        lathe(carbon,[(.114,.036),(.12,.033),(.12,0)])
        beam(caliper,(s*.064,.164,-.098),(s*.064,.164,.098),.084,.072,pivot)
        for j in range(5):
            a=2*pi*j/5
            def pos(d: float, t: float, b: float=a) -> Point:
                return (s*d,t*cos(b),t*sin(b))
            lathe(chrome,[(0,.01),(.014,.01),(.014,0)],pos(.107,.049),16)
            for k in [-1,1]:
                path(rim,[pos(.091,.051),pos(w-.036,.152,a+.09),pos(w-.013,lip-.006,a+.117+k*.196)],.032,.036,spin)
            for i in range(6):
                lathe(trim,[(0,.006),(0,0)],pos(.046,.182,a+i*.206),10)
for (parent,m),(verts,faces,_) in groups.items():
    mesh=bpy.data.meshes.new(m)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(m,mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=parent
    mesh.materials.append(mats[m])
    mesh.set_sharp_from_angle(angle=.57)
    for poly in mesh.polygons:
        poly.use_smooth=True
    if m not in (tire,glass):
        mod=obj.modifiers.new('Edge radius','BEVEL')
        mod.width=.0035
        mod.segments=3
        mod.harden_normals=True
features=dict(wheelSpoke=.032,wheelSpokeDepth=.036,accentRimLip=.012,accentBlade=.021,accentLamp=.027,accentSill=.024,brakeDisc=.027,wheelLug=.02,mirror=.071,vent=.025,diffuser=.033,tailLens=.021,splitter=.067)
(root/'car.features.json').write_text(json.dumps([dict(name=k,minWidthMetres=v) for k,v in features.items()],indent=2)+'\n')
bpy.ops.export_scene.gltf(filepath=str(root/'strada.glb'),export_apply=True,export_yup=True)
