from argparse import ArgumentParser, Namespace
from math import atan2, cos, radians, sin
from pathlib import Path
from sys import argv

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
PAINTS = {
    'silver': 0x7D8896,
    'blue': 0x1E5CC4,
    'white': 0xE1E6EB,
    'red': 0xA92327,
    'cream': 0xD6C9AE,
    'black': 0x21262D,
}
LOOK = {
    'camera': (7.65, -9.0, 2.1),
    'target': (0.0, 0.0, 0.91),
    'lens': 47.0,
    'shift': (-0.177, 0.023),
    'environment_yaw': -57.0,
    'environment_strength': 0.64,
    'exposure': 0.2,
    'tire_lift': 0.001,
    'tire_clearance_limit': 0.006,
    'paint_mask': (0.035, 0.16),
    'paint_roughness': 0.27,
    'paint_coat': 0.52,
    'paint_metalness': 0.62,
    'paint_coat_roughness': 0.22,
    'pavement_size': (72.0, 28.0, 0.26),
    'pavement_tile': 4.0,
    'pavement_center': (0.0, -10.0),
    'wall_line': 3.78,
    'wall_width': 0.64,
    'wall_height': 0.59,
    'wall_length': 37.0,
    'wall_stone_tile': 1.36,
    'rail_break': (-3.3, 4.85, 9.7),
    'bevel_segments': 3,
    'walkway_offset': -0.88,
    'walkway_profile': (0.035, 2.05, 0.16, 0.035),
    'curb_offset': -1.84,
    'curb_profile': (0.068, 0.19, 0.19, 0.027),
    'wall_bevel': 0.029,
    'coping_profile': (0.045, 0.2, 0.21, 0.13, 0.024),
    'pier_profile': (0.52, 0.61, 0.86, 0.12, 0.035),
    'pier_cap_profile': (0.11, 0.74, 0.98, 0.14, 0.027),
}
TRIM = {
    'slab': (0.47, 0.49, 0.49, 1.0),
    'cap': (0.7, 0.68, 0.62, 1.0),
    'wall': (0.53, 0.49, 0.42, 1.0),
    'tarmac': (0.41, 0.46, 0.50, 1.0),
    'glass': (0.65, 0.72, 0.74, 1.0),
    'tinted_glass': (0.36, 0.43, 0.46, 1.0),
    'glass_reflection': (0.78, 0.83, 0.88, 1.0),
    'glass_roughness': 0.14,
    'glass_ior': 1.43,
    'coping_tile': 1.85,
    'walkway_tile': 2.6,
    'asphalt_relief': 0.24,
    'stone_relief': 0.33,
    'coping_relief': 0.17,
    'walkway_relief': 0.2,
    'surface_projection_blend': 0.15,
    'surface_bump_distance': 0.028,
    'wet_patch_scale': 0.43,
    'wet_patch_detail': 2.1,
    'wet_patch_range': (0.31, 0.69),
    'wet_roughness': (0.72, 0.23),
    'wet_gloss_weight': 0.74,
}
FILL = {'position': (1.95, -4.9, 5.2), 'target': (0.0, 0.0, 0.7), 'power': 380.0, 'colour': (0.91, 0.96, 1.0), 'size': 5.9}
RENDER = {'width': 2560, 'aspect': 16 / 9, 'samples': 96, 'adaptive_threshold': 0.012, 'indirect_clamp': 4.0}


def options() -> Namespace:
    parser = ArgumentParser()
    parser.add_argument('--car', type=Path, required=True)
    parser.add_argument('--environment', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--width', type=int, default=RENDER['width'])
    parser.add_argument('--samples', type=int, default=RENDER['samples'])
    parser.add_argument('--paint', choices=PAINTS)
    parser.add_argument('--device', choices=('CPU', 'METAL'), default='CPU')
    return parser.parse_args(argv[argv.index('--') + 1:])


def world_points(obj: bpy.types.Object) -> list[Vector]:
    return [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]


def import_car(path: Path) -> None:
    bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    imported = list(bpy.context.scene.objects)
    tires = [obj for obj in imported if obj.type == 'MESH' and obj.name.startswith('tire-low')]
    if len(tires) != 4:
        raise ValueError('Expected four dedicated tire meshes in the original coupe.')
    bpy.context.view_layer.update()
    tire_floor = min(point.z for tire in tires for point in world_points(tire))
    car_root = bpy.data.objects.new('Overlook coupe', None)
    bpy.context.collection.objects.link(car_root)
    for obj in imported:
        if obj.parent is None:
            obj.parent = car_root
    car_root.location.z = LOOK['tire_lift'] - tire_floor
    bpy.context.view_layer.update()
    contact = [min(point.z for point in world_points(tire)) for tire in tires]
    if max(contact) > LOOK['tire_clearance_limit']:
        raise ValueError(f'Coupe tire contact heights differ: {contact}')
    print(f'Coupe tread position above pavement: {contact}')


def srgb(hex_code: int) -> tuple[float, float, float, float]:
    def linear(value: int) -> float:
        channel = value / 255.0
        return channel / 12.92 if channel < 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
    return linear((hex_code >> 16) & 255), linear((hex_code >> 8) & 255), linear(hex_code & 255), 1.0


def paint_shader() -> bpy.types.NodeSocket:
    material = bpy.data.materials['car-body']
    graph = material.node_tree
    nodes, link = graph.nodes, graph.links.new
    bsdf = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    original = bsdf.inputs['Base Color'].links[0].from_socket
    rgb = nodes.new('ShaderNodeSeparateColor')
    link(original, rgb.inputs['Color'])
    other = nodes.new('ShaderNodeMath')
    other.operation = 'MAXIMUM'
    link(rgb.outputs['Green'], other.inputs[0])
    link(rgb.outputs['Blue'], other.inputs[1])
    red = nodes.new('ShaderNodeMath')
    red.operation = 'SUBTRACT'
    link(rgb.outputs['Red'], red.inputs[0])
    link(other.outputs[0], red.inputs[1])
    mask = nodes.new('ShaderNodeMapRange')
    mask.clamp = True
    mask.interpolation_type = 'SMOOTHSTEP'
    mask.inputs['From Min'].default_value, mask.inputs['From Max'].default_value = LOOK['paint_mask']
    link(red.outputs[0], mask.inputs['Value'])
    new_paint = nodes.new('ShaderNodeMixRGB')
    link(mask.outputs['Result'], new_paint.inputs[0])
    link(original, new_paint.inputs[1])
    link(new_paint.outputs[0], bsdf.inputs['Base Color'])
    for socket, value in [('Metallic', LOOK['paint_metalness']), ('Roughness', LOOK['paint_roughness']), ('Coat Weight', LOOK['paint_coat'])]:
        inp = bsdf.inputs[socket]
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'FLOAT'
        link(mask.outputs['Result'], mix.inputs['Factor'])
        if inp.is_linked:
            link(inp.links[0].from_socket, mix.inputs[2])
        else:
            mix.inputs[2].default_value = inp.default_value
        mix.inputs[3].default_value = value
        link(mix.outputs[0], inp)
    bsdf.inputs['Coat Roughness'].default_value = LOOK['paint_coat_roughness']
    return new_paint.inputs[2]


def glazing() -> None:
    for name in ['Glass_ext', 'Glass_ext-tinted']:
        material = bpy.data.materials.get(name)
        if not material:
            continue
        graph = material.node_tree
        output = next(node for node in graph.nodes if node.type == 'OUTPUT_MATERIAL')
        pass_through = graph.nodes.new('ShaderNodeBsdfTransparent')
        pass_through.inputs['Color'].default_value = TRIM['glass'] if name == 'Glass_ext' else TRIM['tinted_glass']
        reflection = graph.nodes.new('ShaderNodeBsdfGlossy')
        reflection.inputs['Color'].default_value = TRIM['glass_reflection']
        reflection.inputs['Roughness'].default_value = TRIM['glass_roughness']
        fresnel = graph.nodes.new('ShaderNodeFresnel')
        fresnel.inputs['IOR'].default_value = TRIM['glass_ior']
        mix = graph.nodes.new('ShaderNodeMixShader')
        graph.links.new(fresnel.outputs['Fac'], mix.inputs[0])
        graph.links.new(pass_through.outputs[0], mix.inputs[1])
        graph.links.new(reflection.outputs[0], mix.inputs[2])
        graph.links.new(mix.outputs[0], output.inputs['Surface'])


def surface_image(graph: bpy.types.NodeTree, asset: str, suffix: str, coord: bpy.types.NodeSocket) -> bpy.types.ShaderNodeTexImage:
    tex = graph.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(ROOT / 'public' / 'textures' / f'{asset}_{suffix}.jpg'), check_existing=True)
    if suffix != 'diff':
        tex.image.colorspace_settings.name = 'Non-Color'
    tex.projection = 'BOX'
    tex.projection_blend = TRIM['surface_projection_blend']
    graph.links.new(coord, tex.inputs['Vector'])
    return tex


def scanned_surface(name: str, asset: str, tile: float, tint: tuple[float, float, float, float], relief: float, wet: bool = False) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    graph = material.node_tree
    nodes, link = graph.nodes, graph.links.new
    bsdf = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    coords = nodes.new('ShaderNodeNewGeometry')
    mapping = nodes.new('ShaderNodeVectorMath')
    mapping.operation = 'SCALE'
    mapping.inputs['Scale'].default_value = 1.0 / tile
    link(coords.outputs['Position'], mapping.inputs[0])
    uv = mapping.outputs['Vector']
    diffuse = surface_image(graph, asset, 'diff', uv)
    colour = nodes.new('ShaderNodeMixRGB')
    colour.blend_type = 'MULTIPLY'
    colour.inputs[0].default_value = 1.0
    colour.inputs[2].default_value = tint
    link(diffuse.outputs['Color'], colour.inputs[1])
    link(colour.outputs[0], bsdf.inputs['Base Color'])
    normal = surface_image(graph, asset, 'nor_gl', uv)
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = relief
    bump.inputs['Distance'].default_value = TRIM['surface_bump_distance']
    link(normal.outputs['Color'], bump.inputs['Height'])
    link(bump.outputs['Normal'], bsdf.inputs['Normal'])
    rough = surface_image(graph, asset, 'rough', uv)
    if wet:
        patch = nodes.new('ShaderNodeTexNoise')
        patch.inputs['Scale'].default_value = TRIM['wet_patch_scale']
        patch.inputs['Detail'].default_value = TRIM['wet_patch_detail']
        link(coords.outputs['Position'], patch.inputs['Vector'])
        gloss = nodes.new('ShaderNodeMapRange')
        gloss.inputs['From Min'].default_value, gloss.inputs['From Max'].default_value = TRIM['wet_patch_range']
        gloss.inputs['To Min'].default_value, gloss.inputs['To Max'].default_value = TRIM['wet_roughness']
        link(patch.outputs['Fac'], gloss.inputs['Value'])
        blend = nodes.new('ShaderNodeMix')
        blend.data_type = 'FLOAT'
        blend.inputs['Factor'].default_value = TRIM['wet_gloss_weight']
        link(rough.outputs['Color'], blend.inputs[2])
        link(gloss.outputs['Result'], blend.inputs[3])
        link(blend.outputs[0], bsdf.inputs['Roughness'])
    else:
        link(rough.outputs['Color'], bsdf.inputs['Roughness'])
    return material


def box(name: str, centre: Vector, size: tuple[float, float, float], yaw: float, edge: float, material: bpy.types.Material) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=centre)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = yaw
    obj.data.materials.append(material)
    if edge:
        bevel = obj.modifiers.new('Rounded edges', 'BEVEL')
        bevel.width = edge
        bevel.segments = LOOK['bevel_segments']
        obj.modifiers.new('Weighted surface normals', 'WEIGHTED_NORMAL')
    return obj


def environment(scene: bpy.types.Scene, image: Path) -> None:
    scene.world = bpy.data.worlds.new('Photographed Pacific overlook')
    scene.world.use_nodes = True
    graph = scene.world.node_tree
    coords = graph.nodes.new('ShaderNodeTexCoord')
    spin = graph.nodes.new('ShaderNodeMapping')
    spin.inputs['Rotation'].default_value.z = radians(LOOK['environment_yaw'])
    texture = graph.nodes.new('ShaderNodeTexEnvironment')
    texture.image = bpy.data.images.load(str(image.resolve()), check_existing=True)
    background = next(node for node in graph.nodes if node.type == 'BACKGROUND')
    background.inputs['Strength'].default_value = LOOK['environment_strength']
    graph.links.new(coords.outputs['Generated'], spin.inputs['Vector'])
    graph.links.new(spin.outputs['Vector'], texture.inputs['Vector'])
    graph.links.new(texture.outputs['Color'], background.inputs['Color'])


def aim(obj: bpy.types.Object, point: Vector) -> None:
    obj.rotation_euler = (point - obj.location).to_track_quat('-Z', 'Y').to_euler()


def location(scene: bpy.types.Scene) -> None:
    camera_xy = Vector(LOOK['camera'][:2])
    depth = -camera_xy.normalized()
    right = Vector((depth.y, -depth.x))
    yaw = atan2(right.y, right.x)

    def place(along: float, into: float, z: float) -> Vector:
        xy = right * along + depth * into
        return Vector((xy.x, xy.y, z))

    asphalt = scanned_surface('Worn asphalt after rain', 'asphalt', LOOK['pavement_tile'], TRIM['tarmac'], TRIM['asphalt_relief'], wet=True)
    limestone = scanned_surface('Sandstone wall', 'rock', LOOK['wall_stone_tile'], TRIM['wall'], TRIM['stone_relief'])
    cap = scanned_surface('Rendered concrete coping', 'concrete', TRIM['coping_tile'], TRIM['cap'], TRIM['coping_relief'])
    paving = scanned_surface('Overlook apron', 'sidewalk', TRIM['walkway_tile'], TRIM['slab'], TRIM['walkway_relief'])

    slab_width, slab_depth, slab_height = LOOK['pavement_size']
    box('Forecourt asphalt', place(*LOOK['pavement_center'], -slab_height / 2), (slab_width, slab_depth, slab_height), yaw, 0.0, asphalt)
    wall_line = LOOK['wall_line']
    wall_width, wall_height, length = LOOK['wall_width'], LOOK['wall_height'], LOOK['wall_length']
    centre, width, height, edge = LOOK['walkway_profile']
    box('Walkway', place(0.0, wall_line + LOOK['walkway_offset'], centre), (length, width, height), yaw, edge, paving)
    centre, width, height, edge = LOOK['curb_profile']
    box('Curb', place(0.0, wall_line + LOOK['curb_offset'], centre), (length, width, height), yaw, edge, cap)
    box('Overlook rough masonry', place(0.0, wall_line, wall_height / 2), (length, wall_width, wall_height), yaw, LOOK['wall_bevel'], limestone)
    centre, overhang, width_added, height, edge = LOOK['coping_profile']
    box('Coping', place(0.0, wall_line, wall_height + centre), (length + overhang, wall_width + width_added, height), yaw, edge, cap)
    pier_centre, pier_length, pier_width, pier_rise, pier_edge = LOOK['pier_profile']
    cap_centre, cap_length, cap_width, cap_height, cap_edge = LOOK['pier_cap_profile']
    for station in LOOK['rail_break']:
        box('Stone pier', place(station, wall_line, wall_height * pier_centre), (pier_length, pier_width, wall_height + pier_rise), yaw, pier_edge, limestone)
        box('Pier cap', place(station, wall_line, wall_height + cap_centre), (cap_length, cap_width, cap_height), yaw, cap_edge, cap)

    bpy.ops.object.camera_add(location=LOOK['camera'])
    camera = bpy.context.object
    camera.name = 'Lobby still camera'
    camera.data.lens = LOOK['lens']
    camera.data.shift_x, camera.data.shift_y = LOOK['shift']
    aim(camera, Vector(LOOK['target']))
    scene.camera = camera

    bpy.ops.object.light_add(type='AREA', location=FILL['position'])
    light = bpy.context.object
    light.name = 'Soft sky bounce on the coupe'
    light.data.energy = FILL['power']
    light.data.color = FILL['colour']
    light.data.shape = 'DISK'
    light.data.size = FILL['size']
    aim(light, Vector(FILL['target']))


def render() -> None:
    args = options()
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    scene.cycles.adaptive_threshold = RENDER['adaptive_threshold']
    scene.cycles.sample_clamp_indirect = RENDER['indirect_clamp']
    if args.device == 'METAL':
        preferences = bpy.context.preferences.addons['cycles'].preferences
        preferences.compute_device_type = 'METAL'
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == 'METAL'
        scene.cycles.device = 'GPU'
    else:
        scene.cycles.device = 'CPU'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = LOOK['exposure']
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = args.width
    scene.render.resolution_y = round(args.width / RENDER['aspect'])
    scene.render.film_transparent = False
    environment(scene, args.environment)
    import_car(args.car)
    paint = paint_shader()
    glazing()
    location(scene)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    for key, value in PAINTS.items():
        if args.paint and key != args.paint:
            continue
        paint.default_value = srgb(value)
        scene.render.filepath = str(output / f'{key}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    render()
