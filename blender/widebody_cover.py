import bpy,mathutils,os
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath('public/models/strada.glb'))
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=18
s.cycles.use_denoising=True
s.render.resolution_percentage=100
s.render.resolution_x=1280
s.render.resolution_y=720
s.world=bpy.data.worlds.new('Chamber')
s.world.color=(.21,.255,.33)
s.view_settings.look='AgX - Medium High Contrast'
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object
m=bpy.data.materials.new("Slate")
m.diffuse_color=(.028,.036,.05,1);m.roughness=.32
floor.data.materials.append(m)
def aim(target: tuple[float,float,float]) -> None:
 o=bpy.context.object
 o.rotation_euler=(mathutils.Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
for xyz,w,h,p,col in [((-4,-1,4),6,1,850,(.54,.75,1)),((4,0,4),5,1.5,720,(1,.86,.67)),((0,-5,2),6,2,620,(.35,.68,1)),((1,6,2),4,.6,370,(.8,.93,1))]:
 bpy.ops.object.light_add(type='AREA',location=xyz)
 aim((0,0,.5))
 a=bpy.context.object.data;a.energy=p;a.shape='RECTANGLE';a.size=w;a.size_y=h;a.color=col
bpy.ops.object.camera_add(location=(4.7,7.4,2.46))
s.camera=bpy.context.object
s.camera.data.lens=55
aim((0,.25,.59))
s.render.filepath=os.path.abspath('public/og.jpg')
s.render.image_settings.file_format='JPEG'
s.render.image_settings.quality=97
bpy.ops.render.render(write_still=True)
import sys
if '--' in sys.argv:
 for f in sys.argv[sys.argv.index('--')+1:]:
  s.render.image_settings.file_format='WEBP' if f.endswith('.webp') else 'PNG'
  bpy.data.images['Render Result'].save_render(os.path.abspath(f))
