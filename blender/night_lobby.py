import bpy
from mathutils import Vector
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1] / 'public'
out = Path(sys.argv[-2]).resolve()
width = int(sys.argv[-1])
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 10 if width<1500 else 32
scene.cycles.use_denoising = True
scene.view_settings.exposure = -.66
scene.cycles.max_bounces = 6
scene.cycles.sample_clamp_indirect = 5
scene.render.resolution_x = width
scene.render.resolution_y = width*9//16
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == 'METAL'
if any(device.use for device in prefs.devices):
    scene.cycles.device = 'GPU'
bpy.ops.import_scene.gltf(filepath=str(root/'models/car.glb'))
world = scene.world = bpy.data.worlds.new('City')
world.use_nodes = True
nodes = world.node_tree
env = nodes.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(out.parent/'city.hdr'))
back = nodes.nodes.get('Background')
nodes.links.new(env.outputs[0],back.inputs[0])
back.inputs[1].default_value = .065
bpy.ops.mesh.primitive_plane_add(size=55,location=(0,0,-.002))
floor = bpy.context.object
mat = bpy.data.materials.new('Wet street')
mat.use_nodes = True
floor.data.materials.append(mat)
tree = mat.node_tree
bs = tree.nodes.get('Principled BSDF')
coord = tree.nodes.new('ShaderNodeTexCoord')
tile = tree.nodes.new('ShaderNodeVectorMath')
tile.operation = 'SCALE'
tile.inputs['Scale'].default_value = .22
tree.links.new(coord.outputs['Object'],tile.inputs[0])
for suffix in ['diff','nor_gl','rough']:
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(root/f'textures/asphalt_{suffix}.jpg'))
    tree.links.new(tile.outputs[0],tex.inputs[0])
    if suffix=='diff':
        tree.links.new(tex.outputs[0],bs.inputs[0])
    else:
        tex.image.colorspace_settings.name = 'Non-Color'
        if suffix=='nor_gl':
            normal = tree.nodes.new('ShaderNodeNormalMap')
            normal.inputs[0].default_value = .75
            tree.links.new(tex.outputs[0],normal.inputs[1])
            tree.links.new(normal.outputs[0],bs.inputs['Normal'])
        else:
            scale = tree.nodes.new('ShaderNodeMath')
            scale.operation = 'MULTIPLY'
            scale.inputs[1].default_value = .44
            tree.links.new(tex.outputs[0],scale.inputs[0])
            tree.links.new(scale.outputs[0],bs.inputs['Roughness'])
bs.inputs['Coat Weight'].default_value = .68
bs.inputs['Coat Roughness'].default_value = .12
def aim(obj: bpy.types.Object, height: float) -> None:
    obj.rotation_euler = (Vector((0,0,height))-obj.location).to_track_quat('-Z','Y').to_euler()
def panel(x: float,y: float,z: float,w: float,h: float,energy: float,colour: tuple[float,float,float]) -> None:
    bpy.ops.object.light_add(type='AREA',location=(x,y,z))
    light = bpy.context.object
    aim(light,.56)
    light.data.energy = energy
    light.data.color = colour
    light.data.shape = 'RECTANGLE'
    light.data.size = w
    light.data.size_y = h
panel(-4,2,4,5,.6,260,(1,.56,.28))
panel(1,-1,5,6,1,310,(.64,.79,1))
panel(3,3,2.5,4,.48,450,(.55,.73,1))
panel(2,-5,1.8,3,2,90,(.82,.91,1))
bpy.ops.object.camera_add(location=(7.4,-8.4,1.35))
camera = scene.camera = bpy.context.object
aim(camera,.68)
camera.data.lens = 46
camera.data.shift_x = -.202
camera.data.shift_y = .01
camera.data.dof.use_dof = True
camera.data.dof.focus_distance = camera.location.length-.45
camera.data.dof.aperture_fstop = 1.2
for name,colour in dict(silver='88929f',blue='145ab6',red='aa1823',cream='ebdec3',white='eceeed',black='22262e').items():
    shader = bpy.data.materials['Paint'].node_tree.nodes.get('Principled BSDF')
    socket = shader.inputs['Base Color']
    for link in list(socket.links):
        shader.id_data.links.remove(link)
    socket.default_value = [pow(max(0,int(colour[k:k+2],16)/255),2.2) for k in (0,2,4)]+[1]
    shader.inputs['Metallic'].default_value = .52
    shader.inputs['Roughness'].default_value = .23
    scene.render.filepath = str(out/f'{name}.png')
    bpy.ops.render.render(write_still=True)
    if width<1500:
        break
