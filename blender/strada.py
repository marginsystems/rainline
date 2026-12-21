from __future__ import annotations
from collections.abc import Sequence
from math import sin, cos, pi, sqrt, exp
from pathlib import Path
import json
import sys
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

paint=material('Paint',(.83,.896,.94),.31,.19,.94)
trim=material('Trim',(.009,.011,.015),.25,.36)
carbon=material('Accent',(.028,.033,.045),.6,.24,.4)
glass=material('Glass',(.018,.038,.054),.46,.085,1)
chrome=material('Chrome',(.52,.47,.41),.96,.19)
rim=material('Rim',(.30,.33,.36),.92,.26)
tire=material('Tyre',(.019,.021,.024),.02,.62)
disc=material('BrakeRotor',(.22,.22,.21),.88,.42)
caliper=material('Caliper',(.96,.48,.025),.42,.24)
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
window=material('EngineGlass',(.21,.32,.39),.22,.08,.85)
mats[window].node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.22
mats[window].surface_render_method='BLENDED'
satin=material('Titanium',(.63,.66,.68),.74,.27,.3)
gold=material('Brass',(.72,.4,.08),.74,.28)
graphite=material('Graphite',(.052,.068,.078),.57,.34)
ceramic=material('Ceramic',(.025,.15,.18),.42,.22,.5)
reverseLens=material('ReverseLight',(.6,.71,.78),.24,.16,.4)
bay=empty('Powertrain',parent=body)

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
    z=smooth(y,[(-2.29,.435),(-1.78,.587),(-.99,.713),(-.3,.76),(.6,.81),(1.38,.889),(1.93,.84),(2.19,.899)])
    f=z+(.15 if y<0 else .052)*exp(-(arch/.49)**2)
    low=.158 if arch>.433 else .362+sqrt(max(0,.433**2-arch**2))
    f=max(f,low+.022)
    return [(s*x*w,y,h) for x,h in [(0,z),(.54,z-.012),(.68,z-.038),(.793,f-.018),(.876,f+.009),(.932,f),(.987,f-.048), (1,max(low,f-.1)),(.976,max(low,.67*f)),(.965,max(low,.42*f)),(.996,low),(.86,low)]]

for s in [-1,1]:
    prev=None
    for i in range(481):
        y=-2.29+i*4.48/480
        row=section(y,s)
        if prev:
            opening=315<i<=446
            edge=1 if opening else 0
            strip(paint,prev[edge:],row[edge:],flip=s<0)
            if opening:
                wallA,wallB=prev[1],row[1]
                strip(graphite,[wallA,(wallA[0],wallA[1],.2),(0,wallA[1],.2)],
                      [wallB,(wallB[0],wallB[1],.2),(0,wallB[1],.2)],flip=s>0)
            if i in (315,446):
                face(graphite,[row[0],row[1],(row[1][0],y,.2),(0,y,.2)],reverse=(i==315)==(s>0))
        prev=row
    for y,rev in [(-2.29,s>0)]:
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

    def skin(y: float, z: float, proud: float=.002) -> Point:
        r=section(y,s)
        for a,b in zip(r[6:],r[7:]):
            if a[2]>=z>=b[2] and a[2]>b[2]:
                return (a[0]+(b[0]-a[0])*(a[2]-z)/(a[2]-b[2])+s*proud,y,z)
        return (r[7][0]+s*proud,y,z)
    def seam(points: Profile, thickness: float=.005, finish: str=black) -> None:
        for (a,b),(c,d) in zip(points,points[1:]):
            count=1+int(42*max(abs(c-a),abs(d-b)))
            path(finish,[skin(a+(c-a)*i/count,b+(d-b)*i/count) for i in range(count+1)],thickness)
    seam([(-.712,.674),(-.751,.385),(-.691,.241),(-.61,.227),(.19,.227),(.469,.535),(.512,.717)])
    seam([(-.71,.674),(-.1,.677),(.512,.717)])
    seam([(.181,.624),(.327,.633)],.025,graphite)
    seam([(.187,.629),(.317,.637)],.009,satin)
    for layer in range(3):
        z=.122+layer*.021
        path([carbon,paint,paint][layer],[(skin(y,.19)[0]+s*.032,y,z) for y in [-.907,-.59,-.04,.38,.66,.915]],.106,.024)
    for j in range(6):
        h=.312+j*.046
        a=.319+j*.045
        path(graphite,[skin(a+(.826-a)*k/12,h+.055*k/12,.003) for k in range(13)],.046,.047)
        path(carbon,[skin(a+(.826-a)*k/12,h+.055*k/12,.024) for k in range(13)],.009,.01)
    if s>0:
        for radius,finish,width in [(.074,black,.006),(.068,satin,.003)]:
            seam([(.784+radius*cos(i*pi/24),.705+radius*sin(i*pi/24)) for i in range(49)],width,finish)
    beam(carbon,(s*.812,-.55,.777),(s*1.043,-.625,.858),.041)
    for j in range(19):
        a=pi*j/18
        mirror=[(s*(1.07+.11*cos(a)),-.62+.082*sin(a)*cos(t*pi/16),.885+.049*sin(a)*sin(t*pi/16)) for t in range(33)]
        if j: strip(paint,oldMirror,mirror,flip=s>0)
        oldMirror=mirror
    beam(glass,(s*1.005,-.548,.881),(s*1.154,-.548,.889),.016,.042)

canopy=[(-1.073,.711,.703,.705,.708),(-.83,.768,.835,.742,.77),(-.45,.79,1.042,.745,.672),(-.15,.8,1.164,.766,.617),(.08,.795,1.201,.771,.594),(.49,.785,1.196,.796,.59),(.70,.787,1.18,.804,.61),(1.22,.782,1.077,.854,.641),(1.66,.771,.982,.871,.677),(1.89,.72,.936,.859,.674)]
def cabin(y: float, s: int) -> list[Point]:
    w,h,base,top=[smooth(y,[(row[0],row[k]) for row in canopy]) for k in range(1,5)]
    return [(s*x,y,z) for x,z in [(0,h),(.54*top,h-.008),(.91*top,h-.029),(top,h-.046),(top+.036,h-.073),(w,base), (w+.071,base-.073)]]
for s in [-1,1]:
    prev=None
    for i in range(121):
        y=-1.073+2.963*i/120
        row=cabin(y,s)
        if prev:
            finish=glass if y<-.12 else window if .722<y<1.875 else paint
            strip(finish,prev[:4],row[:4],flip=s<0)
            if finish==window:
                beam(trim,prev[3],row[3],.025,.02)
                beam(satin,prev[4],row[4],.006,.006)
            strip(paint,prev[3:5],row[3:5],flip=s<0)
            strip(glass if -.82<y<.505 else paint,prev[4:6],row[4:6],flip=s<0)
            strip(trim if y<.51 else paint,prev[5:],row[5:],flip=s<0)
            if y>.51:
                strip(paint,[prev[-1],section(prev[-1][1],s)[3]],[row[-1],section(y,s)[3]],flip=s<0)
        prev=row
    edge=cabin(1.89,s)
    lip=section(1.935,s)
    strip(paint,edge[:6],[(0,1.935,lip[0][2]),(.366*s,1.935,lip[0][2]-.006),lip[1],lip[2],lip[3],lip[4]],flip=s<0)
    for y in (.732,1.864):
        path(trim,cabin(y,s)[:4],.026,.021)
    for y,h,sign in [(-2.302,.275,-1)]:
        points=[(s*x,y,h+z) for x,z in [(.045,.095),(.928,.095),(.81,-.107),(.232,-.107)]]
        face(trim,points,reverse=s!=sign)
        path(carbon,points+[points[0]],.033)
        for j in range(3):
            beam(black,(s*.24,y+sign*.012,h-.06+.05*j),(s*.809,y+sign*.012,h-.06+.05*j),.026,.025)
    end=section(2.19,s)
    def rail(w: float, y: float, z: float, bow: float, sweep: float) -> list[Point]:
        return [(s*w*u,y-bow*u**4,z+sweep*u**3) for u in [i/48 for i in range(49)]]
    lastEdge=rail(.98,2.211,.896,.017,-.058)
    for i in range(7):
        start=round(abs(end[i][0])/.98*48)
        stop=round(abs(end[i+1][0])/.98*48)
        face(paint,[end[i],end[i+1]]+lastEdge[start:stop+1][::-1],reverse=s<0)
    for finish,w,y,z,bow,rise in [
        (paint,.987,2.25,.891,.05,-.058),(paint,.997,2.272,.876,.063,-.054),
        (paint,1.0,2.271,.85,.062,-.043),(paint,.98,2.247,.818,.04,-.018),
        (paint,.953,2.224,.807,.02,-.016),(trim,.947,2.204,.798,.008,-.014),
        (trim,.926,2.204,.701,.005,.041),(paint,.932,2.238,.683,.027,.044),
        (paint,.964,2.252,.651,.035,.068),(paint,.956,2.245,.624,.033,.069),
        (graphite,.891,2.202,.597,.006,.067),(black,.79,2.201,.414,.005,-.018),
        (paint,.812,2.257,.379,.052,-.02),(paint,.89,2.265,.325,.064,-.012),
        (paint,.953,2.229,.277,.033,-.05),(carbon,.94,2.209,.261,.012,-.06),
        (carbon,.919,2.23,.229,.03,-.059),(graphite,.886,2.288,.213,.084,-.065),
        (graphite,.83,2.25,.178,.049,-.046)]:
        band=rail(w,y,z,bow,rise)
        strip(finish,lastEdge,band,flip=s<0)
        if lastEdge[-1][1]>2.19:
            face(paint,[lastEdge[-1],band[-1],(s*.98,2.19,band[-1][2]),(s*.98,2.19,lastEdge[-1][2])],reverse=s>0)
        lastEdge=band
    strip(carbon,lastEdge,rail(.82,2.136,.143,0,0),flip=s<0)
    for j in range(3):
        lens=[(s*x,2.228-.015*x**4,.774+.017*x**3-j*.018) for x in [.23+j*.08,.53,.756,.874-j*.025]]
        path(tail if j!=1 else brake,lens,.017,.012)
    path(reverseLens,[(s*.73,2.215,.733),(s*.858,2.215,.748)],.009,.009)
    for j in range(8):
        for k in range(17):
            x=.273+k*.033+(j%2)*.0165
            z=.427+j*.024
            if x>.765+(z-.427)*.39: continue
            for a,b in [((x-.016,z),(x,z+.012)),((x,z+.012),(x+.016,z))]:
                beam(graphite,(s*a[0],2.211,a[1]),(s*b[0],2.211,b[1]),.004,.004)
    for u in [.268,.606,.814]:
        x=s*u
        for sign in [-1,1]:
            face(carbon,[(x+sign*.009,y,z) for y,z in [(1.75,.122),(2.245,.103),(2.306,.129),(2.268,.209-.055*u**3),(2.06,.149)]],reverse=sign<0)
        path(graphite,[(x,1.75,.122),(x,2.245,.103),(x,2.306,.129),(x,2.268,.209-.055*u**3)],.018,.008)
    x=s*.126
    for k,(y,r,finish) in enumerate([(2.207,1.14,graphite),(2.258,1.04,graphite),(2.282,1,satin),(2.286,.93,satin),(2.274,.88,graphite),(2.21,.84,black)]):
        ring=[(x+.106*r*(1 if cos(t)>=0 else -1)*abs(cos(t))**.62,y+.014*sin(t),.504+.072*r*(1 if sin(t)>=0 else -1)*abs(sin(t))**.62) for t in [i*pi/24 for i in range(49)]]
        if k: strip(finish,prior,ring,flip=True)
        prior=ring
    face(black,prior)
    empty('ExhaustL' if s<0 else 'ExhaustR',(x,2.305,.504))
    beam(carbon,(0,-2.327,.127),(s*.916,-2.217,.127),.178,.067)
    lamp=[(s*x,y,z) for x,y,z in [(.41,-2.296,.435),(.789,-2.296,.438),(.955,-1.873,.641),(.797,-1.89,.667)]]
    face(trim,lamp,reverse=s<0)
    path(head,[lamp[0],lamp[1],lamp[2]],.027)
    path(head,[(s*.643,-2.282,.453),(s*.796,-2.091,.559),(s*.828,-1.941,.637)],.023)
    beam(carbon,(s*.788,-2.319,.156),(s*.891,-2.231,.422),.06)

beam(carbon,(-.855,0,.143),(.855,0,.143),4.31,.067)
beam(brake,(-.14,2.214,.766),(.14,2.214,.766),.012,.013)
for i in range(5):
    beam(satin,(-.057+i*.022,2.216,.718),(-.045+i*.022,2.216,.744),.007,.007)
engine=json.loads(Path(sys.argv[-1]).read_text())
for component in engine['parts']:
    vertices=component['points']
    for triangle in component['triangles']:
        face(component['finish'],[vertices[k] for k in triangle],bay)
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
    mesh.validate()
    mesh.update()
    obj=bpy.data.objects.new(m,mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=parent
    mesh.materials.append(mats[m])
    mesh.set_sharp_from_angle(angle=.57)
    for poly in mesh.polygons:
        poly.use_smooth=True
    if parent!=bay and m not in (tire,glass,window,graphite,black):
        mod=obj.modifiers.new('Edge radius','BEVEL')
        mod.width=.0035
        mod.segments=3
        mod.harden_normals=True
features=dict(wheelSpoke=.032,wheelSpokeDepth=.036,accentRimLip=.012,accentBlade=.021,accentLamp=.027,accentSill=.024,brakeDisc=.027,wheelLug=.02,mirror=.071,vent=.025,diffuser=.018,tailLens=.012,splitter=.067)
(root/'car.features.json').write_text(json.dumps([dict(name=k,minWidthMetres=v) for k,v in features.items()],indent=2)+'\n')
bpy.ops.export_scene.gltf(filepath=str(root/'strada.glb'),export_apply=True,export_yup=True)
