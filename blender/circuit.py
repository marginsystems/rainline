from pathlib import Path
import sys
import bpy
import json
import numpy as np
from itertools import product
from mathutils import Vector
from math import sin, cos

root = Path(__file__).resolve().parents[1] / 'public/circuit'
tmp = Path(sys.argv[-1])
plan = json.loads((tmp/'plan.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.use_denoising = False
scene.world = bpy.data.worlds.new('Night')
scene.world.color = (.028,.042,.076)

def mesh(name: str, v: list, f: list) -> bpy.types.Object:
    data = bpy.data.meshes.new(name)
    data.from_pydata(v,[],f)
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj

def surface(name: str, col: list, power: float = 0) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes.new('ShaderNodeEmission' if power else 'ShaderNodeBsdfDiffuse')
    bs.inputs[0].default_value = (*col,1)
    if power:
        bs.inputs[1].default_value = power
    nt.links.new(bs.outputs[0],nt.nodes.get('Material Output').inputs[0])
    return m

materials = {'lamp':surface('Lamp',[1,.75,.4],9),'litRoom':surface('Interior',[1,.72,.44],.75),
             'tower':surface('Cladding',[.16,.18,.22]),'brick':surface('Brick',[.32,.17,.12]),
             'road':surface('Tarmac',[.08,.09,.11]),'metal':surface('Steel',[.1,.1,.1])}
stone = surface('Concrete',[.38,.36,.32])
verts, faces, ids, slots = [], [], [], []
def extrude(points: list, base: float, height: float, mat: bpy.types.Material) -> None:
    n = len(verts)
    verts.extend((x,y,z) for y in (base,base+height) for x,z in points)
    if mat not in slots:
        slots.append(mat)
    for face in [(0,1,2,3),(7,6,5,4),(1,0,4,5),(2,1,5,6),(3,2,6,7),(0,3,7,4)]:
        faces.append(tuple(n+j for j in face))
        ids.append(slots.index(mat))

for kind,base,height,points in json.loads((tmp/'solids.json').read_text()):
    if kind != 'glass':
        extrude(points,base,height,materials.get(kind,stone))
extrude([(-1200,-1200),(1200,-1200),(1200,1200),(-1200,1200)],-.4,.4,materials['road'])
for part in plan['street']:
    w,h,d = part['size']
    c,s = cos(part['yaw']),sin(part['yaw'])
    corners = [(part['x']+a*w*c+b*d*s,part['z']-a*w*s+b*d*c) for a,b in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]]
    mat = surface('Tube',part['colour'],48 if w<2 else 6) if 'colour' in part else materials['metal']
    extrude(corners,part['y']-h/2,h,mat)
track = plan['track']
route = track['samples']
turf = surface('Grass',[.096,.18,.049])
for side in (-1,1):
    for i,a in enumerate(route):
        b = route[(i+1)%len(route)]
        barrier = [(pt['x']+side*r*pt['nx'], pt['z']+side*r*pt['nz'])
                   for pt,offset in [(a,0),(a,.45),(b,.45),(b,0)] for r in [track['wallOffset']+offset]]
        extrude(barrier if side==1 else barrier[::-1],0,1.05,stone)
        grass = [(pt['x']+side*r*pt['nx'], pt['z']+side*r*pt['nz'])
                 for pt,r in [(a,track['halfWidth']+track['kerbWidth']),(a,track['wallOffset']),(b,track['wallOffset']),(b,track['halfWidth']+track['kerbWidth'])]]
        extrude(grass if side==1 else grass[::-1],0,.035,turf)
window = surface('Window',[1,.81,.57],2.1)
for t in plan['towers']:
    c,s = cos(t['yaw']),sin(t['yaw'])
    rng = np.random.default_rng(int(t['seed']*100000))
    for side in (-1,1):
        for h in np.arange(1.2,min(t['height']-1.2,32),3.3):
            for x in np.arange(-t['width']/2+1.8,t['width']/2-1.1,3.55):
                if rng.random() < .72:
                    continue
                corners = [(t['x']+u*c+v*s,t['z']-u*s+v*c) for u,v in
                           [(x+dx,side*t['depth']/2+dz) for dx,dz in [(-1,-.01),(1,-.01),(1,.01),(-1,.01)]]]
                extrude(corners,t['base']+h,1.55,window)
city = mesh('Night Circuit',verts,faces)
for mat in slots:
    city.data.materials.append(mat)
city.data.polygons.foreach_set('material_index',np.array(ids,dtype=np.int32))
sun = bpy.data.lights.new('Moon','SUN')
sun.energy = .38
sun.color = (.62,.73,1)
moon = bpy.data.objects.new('Moon',sun)
scene.collection.objects.link(moon)
moon.rotation_euler = Vector((-.35,-.5,.8)).to_track_quat('-Z','Y').to_euler()
bpy.ops.wm.save_as_mainfile(filepath=str(tmp.resolve()/'circuit.blend'))

def bake(pts: np.ndarray) -> np.ndarray:
    verts = pts.reshape(-1,3)
    receiver = mesh('Samples',verts.tolist(),np.arange(len(verts)).reshape(-1,3).tolist())
    receiver.data.uv_layers.new()
    receiver.visible_shadow = receiver.visible_diffuse = receiver.visible_glossy = False
    receiver.data.materials.append(surface('Receiver',[1,1,1]))
    attr = receiver.data.color_attributes.new(name='Bake',type='FLOAT_COLOR',domain='POINT')
    bpy.context.view_layer.objects.active = receiver
    receiver.select_set(True)
    scene.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='VERTEX_COLORS',use_clear=True)
    out = np.zeros((len(verts),4),dtype=np.float32)
    attr.data.foreach_get('color',out.ravel())
    rgb = out[:,:3].reshape(-1,3,3).mean(axis=1)
    print('BAKE',rgb.shape,np.percentile(rgb,[0,25,50,75,95,100]),flush=True)
    assert np.isfinite(rgb).all() and rgb.max()>0
    bpy.data.objects.remove(receiver,do_unlink=True)
    return rgb

road = []
for pt in route:
    for offset in np.linspace(-track['halfWidth'],track['halfWidth'],48):
        p = np.array([pt['x']+offset*pt['nx'],.025,pt['z']+offset*pt['nz']])
        road.append(p+np.array([[-.018,0,-.018],[0,0,.036],[.018,0,-.018]]))
road_rgb = bake(np.array(road)).reshape(len(route),48,3)
road_rgb = (np.roll(road_rgb,-1,0)+2*road_rgb+np.roll(road_rgb,1,0))/4
edges = np.pad(road_rgb, ((0,0),(1,1),(0,0)), mode='edge')
road_rgb = (edges[:,:-2]+2*road_rgb+edges[:,2:])/4

def write_rgb(name, values):
    (root/name).write_bytes(b'RGB\x00'+np.clip(values*255,0,255).astype('uint8').tobytes())

write_rgb('road.bin',road_rgb)
samples = []
for t in plan['towers']:
    c,s = cos(t['yaw']),sin(t['yaw'])
    right,front,up = np.array([c,0,-s]),np.array([s,0,c]),np.array([0,1,0])
    for normal,span,depth in [(right,t['depth'],t['width']),(-right,t['depth'],t['width']),(front,t['width'],t['depth']),(-front,t['width'],t['depth'])]:
        axis = np.cross(up,normal)
        origin = np.array([t['x'],t['base'],t['z']])+normal*(depth/2+.035)
        for row,col in product(range(12),range(8)):
            p = origin+axis*span*((col+.5)/8-.5)+up*t['height']*(row+.5)/12
            samples.append([p-axis*.01-up*.01,p+axis*.01-up*.01,p+up*.02])
facade = bake(np.array(samples))
write_rgb('facades.bin',facade)
dirs=np.array([d for d in product([-1,0,1],repeat=3) if sum(map(abs,d)) in (1,3)],dtype=float)
dirs/=np.linalg.norm(dirs,axis=1)[:,None]
x,y,z=dirs.T
B=np.stack([0*x+.886227,1.023328*y,1.023328*z,1.023328*x,.858086*x*y,.858086*y*z,.743125*z*z-.247708,.858086*x*z,.429043*(x*x-y*y)],axis=1)
facets=[]
for d in dirs:
    a=Vector(d).orthogonal().normalized()
    b=Vector(d).cross(a)
    facets.append(np.array([-a-b,a-b,2*b])*.006)
volume = plan['volume']
w,h,l = volume['cells']
centers = np.array([(x,y,z) for z in range(l) for y in range(h) for x in range(w)])
centers = np.array(volume['centre'])+((centers+.5)/[w,h,l]-.5)*np.array(volume['extent'])
pts = centers[:,None,None,:]+np.array(facets)[None,:,:,:]
rgb = np.concatenate([bake(batch) for batch in np.array_split(pts,4)]).reshape(-1,14,3)
coeff = np.einsum('ij,njk->nik',np.linalg.pinv(B),np.minimum(rgb,1.5))
atlas = np.zeros((l,h,w,28))
atlas[:,:,:,:27] = coeff.reshape(l,h,w,27)
packed = atlas.reshape(l,h,w,7,4).transpose(3,0,1,2,4)
np.pad(packed,((0,0),(1,1),(0,0),(0,0),(0,0)),mode='edge').astype('<f2').tofile(root/'night.sh.bin')
