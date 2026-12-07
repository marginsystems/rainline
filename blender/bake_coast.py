import json
import struct
import sys
import zlib
from pathlib import Path

import bpy
import numpy as np
from numpy.typing import NDArray


SIZE = 1024
PADDING = 3
SAMPLES = 32
LAMP_SAMPLES = 256
LAMP_RANGE = 4.0
UV_SCALE = 65535


def png_chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def save_texture(path: Path, values: NDArray[np.float32], colour_type: int) -> None:
    pixels = np.rint(np.clip(values, 0, 1) * 255).astype(np.uint8)
    scanlines = b"".join(b"\0" + row.tobytes() for row in pixels[::-1])
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, colour_type, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(scanlines, 9)) + png_chunk(b"IEND", b""))


def diffuse_pass(target: bpy.types.Image, passes: set[str]) -> NDArray[np.float32]:
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, margin=PADDING, uv_layer="Lighting")
    result = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    target.pixels.foreach_get(result)
    return result.reshape(SIZE, SIZE, 4)


def write_coordinates(receivers: list[bpy.types.Object], output: Path) -> None:
    data = bytearray()
    manifest: dict[str, tuple[int, int]] = {}
    for receiver in receivers:
        geometry = receiver.data
        coordinates = geometry.uv_layers["Lighting"]
        corners = geometry.attributes["coast_corner"]
        manifest[receiver.name] = (len(data), len(geometry.polygons))
        for polygon in geometry.polygons:
            index = polygon.index
            data.extend(struct.pack("<I", receiver["coast_triangle_ids"][index]))
            loops = sorted(polygon.loop_indices, key=lambda loop: corners.data[loop].value)
            for loop in loops:
                uv = coordinates.data[loop].uv
                data.extend(struct.pack("<HH", *(round(min(1, max(0, value)) * UV_SCALE) for value in uv)))
    (output / "coast-portal.bin").write_bytes(data)
    (output / "coast-portal.json").write_text(json.dumps(manifest, separators=(",", ":")))


def bake(output: Path) -> None:
    scene = bpy.context.scene
    receivers = [obj for obj in scene.objects if "coast_triangle_ids" in obj]
    if not receivers:
        raise ValueError("Open the coast lighting source scene before baking")
    sun = scene.objects["Fixed sun"]
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.render.bake.margin_type = "EXTEND"
    atlas = bpy.data.images.new("Coast irradiance", width=SIZE, height=SIZE, float_buffer=True, alpha=True)
    atlas.colorspace_settings.name = "Non-Color"
    bpy.ops.object.select_all(action="DESELECT")
    for receiver in receivers:
        receiver.select_set(True)
        for material in receiver.data.materials:
            node = material.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = atlas
            material.node_tree.nodes.active = node
    bpy.context.view_layer.objects.active = receivers[0]
    output.mkdir(parents=True, exist_ok=True)
    sun.hide_render = True
    background = scene.world.node_tree.nodes["Background"].inputs["Strength"]
    daylight = background.default_value
    background.default_value = 0
    scene.cycles.samples = LAMP_SAMPLES
    lamps = diffuse_pass(atlas, {"DIRECT", "INDIRECT"})[:, :, :3]
    save_texture(output / "coast-lamps.png", np.sqrt(np.maximum(lamps, 0) / LAMP_RANGE), 2)
    scene.cycles.samples = SAMPLES
    background.default_value = daylight
    for material in bpy.data.materials:
        if material.use_nodes:
            bsdf = material.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Emission Strength"].default_value = 0
    sky = diffuse_pass(atlas, {"DIRECT", "INDIRECT"})
    save_texture(output / "coast-portal.png", sky[:, :, :3], 2)
    sun.hide_render = False
    sun.data.energy = 1
    sun.data.color = (1, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    shaded = diffuse_pass(atlas, {"DIRECT"})[:, :, 0]
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.visible_shadow = False
    open_sun = diffuse_pass(atlas, {"DIRECT"})[:, :, 0]
    visibility = np.divide(shaded, open_sun, out=np.ones_like(open_sun), where=open_sun > 0.0001)
    save_texture(output / "coast-sun.png", visibility, 0)
    write_coordinates(receivers, output)


if __name__ == "__main__":
    bake(Path(sys.argv[sys.argv.index("--") + 1]))
