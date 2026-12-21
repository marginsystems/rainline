import cadquery as cq
import trimesh as tm
from pathlib import Path

scene = tm.Scene()
assembly = cq.Assembly()
def part(name: str, solid: cq.Workplane, colour: tuple[int,int,int]) -> None:
    assembly.add(solid,name=name)
    vertices,faces = solid.val().tessellate(.18,.16)
    geo = tm.Trimesh([(p.x/1000,p.z/1000,-p.y/1000) for p in vertices],faces)
    geo.visual = tm.visual.TextureVisuals(material=tm.visual.material.PBRMaterial(
        baseColorFactor=[*colour,255], metallicFactor=.67,roughnessFactor=.28))
    scene.add_geometry(geo,node_name=name)

steel = (139,145,154)
dark = (54,61,70)
red = (196,58,29)
def ring(x: float, z: float, r: float, hole: float, height: float) -> cq.Workplane:
    return cq.Workplane('XY',origin=(x,0,z)).circle(r).circle(hole).extrude(height).edges().fillet(1)

arm = cq.Workplane('XY',origin=(0,0,-92)).polyline([(135,-24),(380,-166),(414,-123),(211,0),(414,123),(380,166),(135,24)]).close().extrude(29).edges().fillet(5)
for y in (-143,143):
    arm = arm.union(cq.Workplane('XY',origin=(396,y,-98)).circle(31).circle(14).extrude(41))
part('Wishbone',arm,steel)
part('Upright',cq.Workplane('YZ',origin=(95,0,0)).circle(68).circle(27).extrude(66).edges().fillet(4),dark)
part('Damper',ring(205,-70,29,16,210),dark)
part('Piston',ring(205,32,15,5,249),steel)
part('Seats',ring(205,44,63,30,10).union(ring(205,259,63,16,12)),steel)
helix = cq.Wire.makeHelix(32,192,51)
spring = cq.Workplane('XZ').center(51,0).circle(7).sweep(helix,isFrenet=True)
part('Spring',spring.translate((205,0,61)),red)
scene.export(str(Path(__file__).resolve().parents[1]/'public/circuit/axle.glb'))
assembly.export('axle.step')
