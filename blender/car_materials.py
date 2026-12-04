from dataclasses import dataclass
from pathlib import Path

import bpy


BRUSHED = (0.86, 0.88, 0.92)
PAINT_DEFAULT = (0.48, 0.53, 0.6)
CALIPER_RED = (0.72, 0.03, 0.02)
GUNMETAL_ALLOY = (0.34, 0.36, 0.4)
AMBER = (0.95, 0.32, 0.02)
REVERSE_WHITE = (0.78, 0.82, 0.86)


def material(name: str, color: tuple[float, float, float], metallic: float, roughness: float, emission: float = 0.0, coat: float = 0.0, coat_roughness: float = 0.04) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if emission > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


@dataclass
class Mats:
    paint: bpy.types.Material
    glass: bpy.types.Material
    trim: bpy.types.Material
    tyre: bpy.types.Material
    rim: bpy.types.Material
    disc: bpy.types.Material
    caliper: bpy.types.Material
    headlight: bpy.types.Material
    taillight: bpy.types.Material
    reverse_light: bpy.types.Material
    chrome: bpy.types.Material
    emblem: bpy.types.Material
    decal: bpy.types.Material
    plate_front: bpy.types.Material
    plate_rear: bpy.types.Material
    accent: bpy.types.Material
    marker: bpy.types.Material


def textured(name: str, path: Path, metallic: float, roughness: float, alpha: bool = False) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(path))
    node.image.alpha_mode = "STRAIGHT"
    node.extension = "EXTEND"
    mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        mat.node_tree.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.surface_render_method = "BLENDED"
    return mat


def make_materials(files: dict[str, Path]) -> Mats:
    return Mats(
        paint=material("Paint", PAINT_DEFAULT, 0.45, 0.24, coat=1.0, coat_roughness=0.14),
        glass=material("Glass", (0.012, 0.016, 0.024), 0.16, 0.07, coat=1.0, coat_roughness=0.05),
        trim=material("Trim", (0.018, 0.019, 0.022), 0.08, 0.48),
        tyre=material("Tyre", (0.018, 0.018, 0.02), 0.02, 0.88),
        rim=material("Rim", GUNMETAL_ALLOY, 0.92, 0.24),
        disc=material("Disc", (0.28, 0.27, 0.26), 0.85, 0.44),
        caliper=material("Caliper", CALIPER_RED, 0.25, 0.34),
        headlight=material("Headlight", (1.0, 0.96, 0.88), 0.0, 0.16, emission=7.0),
        taillight=material("Taillight", (0.42, 0.005, 0.002), 0.0, 0.2, emission=3.5),
        reverse_light=material("ReverseLight", REVERSE_WHITE, 0.1, 0.2),
        chrome=material("Chrome", (0.86, 0.88, 0.92), 1.0, 0.22),
        emblem=textured("Emblem", files["emblem"], 0.35, 0.22),
        decal=textured("Decal", files["decals"], 0.0, 0.36, alpha=True),
        plate_front=textured("PlateFront", files["plate_front"], 0.0, 0.42),
        plate_rear=textured("PlateRear", files["plate_rear"], 0.0, 0.42),
        accent=material("Accent", BRUSHED, 0.96, 0.22),
        marker=material("Marker", AMBER, 0.0, 0.24),
    )
