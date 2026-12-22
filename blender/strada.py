from __future__ import annotations
from collections.abc import Sequence
from math import sin, cos, pi
from pathlib import Path
import json
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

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

def ramp(a: float, b: float, u: float) -> float:
    t=min(1.,max(0.,(u-a)/(b-a)))
    return t*t*(3-2*t)

def sculpt(x: float, y: float, z: float) -> Point:
    width=abs(x)
    waist=1-ramp(.04,.94,abs(y+.04))
    flank=ramp(.46,.99,width)
    belt=ramp(.14,.52,z)*(1-ramp(.52,.92,z))
    quarter=ramp(.37,1.21,y)*(1-ramp(1.48,2.06,y))
    shoulder=ramp(.49,.89,width)*ramp(.65,.87,z)
    tail=ramp(1.75,2.01,y)
    upper=ramp(.45,.79,z)
    corner=ramp(.32,1.13,width)
    inset=waist*flank*(.039+.061*belt)+.042*tail*upper*corner
    crown=quarter*shoulder*(.049-.095*ramp(.88,1.14,width))
    sweep=tail*upper*(.021+.076*corner)
    tuck=tail*(.057*ramp(.54,.77,z)+.012*ramp(.89,1.02,z))
    return (x-inset*(1 if x>0 else -1),y-sweep,z+crown-tuck-.041*waist*flank*upper)

def mount_shell(source: Path) -> None:
    bpy.ops.import_scene.gltf(filepath=str(source))
    bpy.context.view_layer.update()
    donor=list(bpy.context.selected_objects)
    assert len(donor)==57
    lens=material('Optic',(.10,.13,.16),.26,.078,.92)
    mats[lens].node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.18
    mats[lens].surface_render_method='BLENDED'
    darkMetal=material('Mesh',(.018,.021,.023),.55,.34)
    finishes={
        'Carrosserie':paint,'Black_fond':trim,'Black_metal':graphite,'Chrome':darkMetal,
        'material':brake,'FrontColor':graphite,'window':window,'Vitres':glass,
        'Color_B04':head,'f_light3':head,'f_light1':darkMetal,'f_light2':chrome,
        'black':trim,'black5':black,'Miroir':chrome,'r_light0':lens,'r_light3':brake,
        'r_light2':reverseLens,'r_light4':tail,'Material.013':glass,'Color_B04_2':graphite,
        'Cabonne':carbon,'Head':lens,'Toit':paint,
    }
    scale=2.65/(69.091+61.8385)
    for obj in donor:
        if obj.type!='MESH' or obj.name.startswith('Roues'): continue
        key=obj.data.materials[0].name
        if key not in finishes: continue
        mesh=obj.data.copy()
        mesh.transform(obj.matrix_world)
        coords=[v.co.copy() for v in mesh.vertices]
        faces=[]
        for polygon in mesh.polygons:
            x,y,z=polygon.center
            if key=='Carrosserie' and abs(x)<15.1 and 70<y<81 and 10<z<15.2: continue
            if key in ('Black_fond','Black_metal','Chrome','FrontColor') and abs(x)<20 and 32<y<75 and z>8.8: continue
            if abs(x)<2 and -108<y<-106 and -5.3<z<-4.45 and key!='Carrosserie': continue
            faces.append(tuple(polygon.vertices))
        coords=[((x-.335)*.0218,(y-3.62625)*scale,(z+28.9)*.0214) for x,y,z in coords]
        target=bpy.data.meshes.new('Shell')
        target.from_pydata(coords,[],faces)
        target.validate()
        target.update()
        finish=paint if obj.name.startswith('Elargissement') or obj.name.startswith('Capot_Cabonne') else finishes[key]
        target.materials.append(mats[finish])
        target.set_sharp_from_angle(angle=.51)
        for poly in target.polygons: poly.use_smooth=True
        part=bpy.data.objects.new('HoodSkin' if obj.name.startswith('Capot_Cabonne') else 'Coachwork',target)
        bpy.context.collection.objects.link(part)
        part.parent=body
    for obj in donor:
        if obj.type!='MESH' or not obj.name.startswith('Roues arri'): continue
        key=obj.data.materials[0].name
        if key not in ('RIMS_BLACK','RIMS_WHITE'): continue
        mesh=obj.data.copy()
        mesh.transform(obj.matrix_world)
        for sign in [-1,1]:
            side='R' if sign>0 else 'L'
            spin=bpy.data.objects['WheelR'+side+'_Spin']
            width,radius=.18,.299
            vertices=[]
            faces=[]
            ids={}
            for poly in mesh.polygons:
                if poly.center.x*sign<=0: continue
                row=[]
                for idx in poly.vertices:
                    if idx not in ids:
                        x,y,z=mesh.vertices[idx].co
                        ids[idx]=len(vertices)
                        vertices.append((sign*(width+(abs(x)-50.18)*width/17.6),(y-69.09)*radius/14.76,(z+9.74)*radius/14.76))
                    row.append(ids[idx])
                faces.append(row)
            target=bpy.data.meshes.new('Forging')
            target.from_pydata(vertices,[],faces)
            target.validate()
            target.update()
            target.materials.append(mats[rim if key=='RIMS_BLACK' else satin])
            target.set_sharp_from_angle(angle=.53)
            for poly in target.polygons: poly.use_smooth=True
            part=bpy.data.objects.new('Forging',target)
            bpy.context.collection.objects.link(part)
            part.parent=spin
            front=part.copy()
            front.parent=bpy.data.objects['WheelF'+side+'_Spin']
            front.scale=(.137/width,.277/radius,.277/radius)
            bpy.context.collection.objects.link(front)
    for obj in donor: bpy.data.objects.remove(obj,do_unlink=True)
    for side in [-1,1]:
        for x,y,r in [(.706,2.047,.067),(.841,1.997,.059)]:
            turn(graphite,[(-.164,r),(-.006,r),(0,r-.004),(0,r-.009),(-.006,r-.012)],(0,1,0),(side*x,y,.36))
            turn(black,[(-.005,r-.011),(-.045,r-.013),(-.045,0)],(0,1,0),(side*x,y,.36))
        empty('ExhaustL' if side<0 else 'ExhaustR',(side*.706,2.062,.36))


def lettering(label: str, loc: Point, size: float, finish: str, lean: float) -> None:
    font=bpy.data.curves.new('Lettering','FONT')
    font.body=label
    font.size=size
    font.space_character=1.3
    font.align_x='CENTER'
    font.align_y='CENTER'
    font.extrude=.001
    font.bevel_depth=.00045
    font.materials.append(mats[finish])
    obj=bpy.data.objects.new(label,font)
    bpy.context.collection.objects.link(obj)
    obj.parent=body
    obj.location=loc
    obj.rotation_euler=(pi/2+lean,0,pi)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)

lettering('S T R A D A',(0,2.03,.851),.034,graphite,.42)
lettering('RL  610',(0,2.058,.409),.062,satin,.28)
for row in range(4):
    for i in range(-25,26):
        x=(i+.5*(row%2))*.031
        z=.739+row*.024-.054*max(0,abs(x)-.45)
        if abs(x)>.75 or (row==3 and abs(x)>.435): continue
        y=2.008-.194*x*x
        for k in range(3):
            a,b=pi*(k+.5)/3,pi*(k+1.5)/3
            def edge(t: float) -> Point:
                return (x+.018*cos(t),y,z+.016*sin(t))
            beam(graphite,edge(a),edge(b),.003,.005)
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
        lathe(rim,[(-w,lip-.016),(-w,lip),(w-.023,lip),(w-.023,lip-.018),(-w,lip-.018)])

        lathe(disc,[(.018,0),(.018,.212),(.045,.212),(.045,0)])
        beam(caliper,(s*.058,.164,-.098),(s*.058,.164,.098),.068,.072,pivot)
        for i in range(32):
            a=i*pi/16
            lathe(trim,[(.046,.005),(.046,0)],(0,.185*cos(a),.185*sin(a)),10)
mount_shell(Path(sys.argv[-2]).resolve())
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
for panel in body.children:
    if panel.type!='MESH': continue
    if panel.data.materials[0].name==paint:
        lip=[p for p in panel.data.polygons if p.center.y>2.055 and p.center.z>.99]
        if lip:
            panel.data.materials.append(mats[carbon])
            for p in lip: p.material_index=1
    for vertex in panel.data.vertices:
        vertex.co=sculpt(*vertex.co)
    panel.data.update()
glazing=[o for o in body.children if o.type=='MESH' and o.data.materials[0].name==window]
trees=[BVHTree.FromPolygons([v.co for v in o.data.vertices],[p.vertices[:] for p in o.data.polygons]) for o in glazing]
gap=min(tree.find_nearest(v.co)[3] for obj in bay.children for v in obj.data.vertices for tree in trees)
print('Clearance to donor glass',gap,flush=True)
assert gap>.015
features=dict(wheelSpokeCluster=.016,wheelSpokeDepth=.023,accentRimBarrel=.016,accentBlade=.026,accentLamp=.025,accentSill=.024,brakeDisc=.027,brakeCaliper=.068,mirror=.071,vent=.025,diffuser=.018,tailLens=.012,exhaustBore=.092)
(root/'car.features.json').write_text(json.dumps([dict(name=k,minWidthMetres=v) for k,v in features.items()],indent=2)+'\n')
bpy.ops.export_scene.gltf(filepath=str(root/'strada.glb'),export_apply=True,export_yup=True)
