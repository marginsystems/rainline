import bpy
import bmesh
import math
import random
import sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/sidewalk-wear'

COLUMNS = 4
ROWS = 4
WIDTH = 4.0
LENGTH = 3.2
PIXELS_PER_METRE = 100
EDGE_BAND = 0.8
EDGE_TILE = 24.0
EDGE_PIXELS = (96, 2880)
SAMPLES = 96

random.seed(0x51DE)


def reset() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'NONE'):
        try:
            prefs.compute_device_type = backend
            break
        except TypeError:
            continue
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.cycles.device = 'GPU' if prefs.compute_device_type != 'NONE' else 'CPU'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.cycles.filter_width = 1.2
    scene.cycles.transparent_max_bounces = 128
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_depth = '8'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    world = bpy.data.worlds.new('World')
    world.color = (0, 0, 0)
    scene.world = world
    return scene


def ortho_camera(scene: bpy.types.Scene, cx: float, cy: float, span_x: float, span_y: float, px: int, py: int) -> None:
    data = bpy.data.cameras.new('Camera')
    data.type = 'ORTHO'
    data.ortho_scale = max(span_x, span_y)
    data.sensor_fit = 'HORIZONTAL' if span_x >= span_y else 'VERTICAL'
    camera = bpy.data.objects.new('Camera', data)
    camera.location = (cx, cy, 10)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x = px
    scene.render.resolution_y = py
    scene.render.resolution_percentage = 100


def node_tree(name: str) -> tuple[bpy.types.Material, bpy.types.Nodes, bpy.types.NodeLinks]:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    return material, nodes, material.node_tree.links


def math_node(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, operation: str, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket | None = None) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMath')
    node.operation = operation
    for index, value in enumerate((a, b)):
        if value is None:
            continue
        if isinstance(value, (int, float)):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


def noise(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, vector: bpy.types.NodeSocket, scale: float, detail: float, roughness: float, w: float = 0.0) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeTexNoise')
    node.noise_dimensions = '4D'
    node.inputs['Scale'].default_value = scale
    node.inputs['Detail'].default_value = detail
    node.inputs['Roughness'].default_value = roughness
    node.inputs['W'].default_value = w
    links.new(vector, node.inputs['Vector'])
    return node.outputs['Fac']


def output(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, color: bpy.types.NodeSocket, alpha: bpy.types.NodeSocket | None = None) -> None:
    emission = nodes.new('ShaderNodeEmission')
    links.new(color, emission.inputs['Color'])
    out = nodes.new('ShaderNodeOutputMaterial')
    if alpha is None:
        links.new(emission.outputs[0], out.inputs['Surface'])
        return
    clear = nodes.new('ShaderNodeBsdfTransparent')
    mix = nodes.new('ShaderNodeMixShader')
    links.new(alpha, mix.inputs['Fac'])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs['Surface'])


def slab_material(index: int, tone: float, tint: tuple[float, float, float], mottle: float, speckle: float) -> bpy.types.Material:
    material, nodes, links = node_tree(f'Slab{index}')
    coords = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coords.outputs['Generated'], split.inputs[0])
    world = coords.outputs['Object']
    big = noise(nodes, links, world, 0.9, 4, 0.55, index * 3.1)
    fine = noise(nodes, links, world, 7.0, 6, 0.6, index * 1.7 + 40)
    grit = noise(nodes, links, world, 60.0, 2, 0.5, index * 0.9 + 80)
    blotch = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', big, 0.5), mottle * 2)
    cloud = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', fine, 0.5), mottle)
    pores = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'MAXIMUM', 0, math_node(nodes, links, 'SUBTRACT', 0.34, grit)), speckle * 3)
    end_a = math_node(nodes, links, 'POWER', math_node(nodes, links, 'SUBTRACT', 1, split.outputs['Y']), 30)
    end_b = math_node(nodes, links, 'POWER', split.outputs['Y'], 30)
    joints = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'ADD', end_a, end_b), 0.07)
    shade = math_node(nodes, links, 'SUBTRACT', math_node(nodes, links, 'ADD', math_node(nodes, links, 'ADD', blotch, cloud), 1), math_node(nodes, links, 'ADD', pores, joints))
    scaled = nodes.new('ShaderNodeVectorMath')
    scaled.operation = 'SCALE'
    rgb = nodes.new('ShaderNodeRGB')
    rgb.outputs[0].default_value = (tint[0] * tone, tint[1] * tone, tint[2] * tone, 1)
    links.new(rgb.outputs[0], scaled.inputs[0])
    links.new(shade, scaled.inputs['Scale'])
    output(nodes, links, scaled.outputs[0])
    return material


def blot_material(name: str, edge: float, rim: float, grain: float) -> bpy.types.Material:
    material, nodes, links = node_tree(name)
    coords = nodes.new('ShaderNodeTexCoord')
    info = nodes.new('ShaderNodeObjectInfo')
    centred = nodes.new('ShaderNodeVectorMath')
    centred.operation = 'SUBTRACT'
    centred.inputs[1].default_value = (0.5, 0.5, 0.5)
    links.new(coords.outputs['Generated'], centred.inputs[0])
    flat = nodes.new('ShaderNodeVectorMath')
    flat.operation = 'MULTIPLY'
    flat.inputs[1].default_value = (2, 2, 0)
    links.new(centred.outputs[0], flat.inputs[0])
    length = nodes.new('ShaderNodeVectorMath')
    length.operation = 'LENGTH'
    links.new(flat.outputs[0], length.inputs[0])
    wobble = noise(nodes, links, coords.outputs['Object'], grain, 5, 0.6)
    radius = math_node(nodes, links, 'ADD', length.outputs['Value'], math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', wobble, 0.5), edge))
    body = math_node(nodes, links, 'SUBTRACT', 1, math_node(nodes, links, 'MINIMUM', 1, math_node(nodes, links, 'POWER', math_node(nodes, links, 'MAXIMUM', radius, 0), 3)))
    inside = math_node(nodes, links, 'LESS_THAN', radius, 0.98)
    ring = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'POWER', math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'MAXIMUM', radius, 0), 1), 6), rim)
    shape = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'ADD', body, ring), 1), inside)
    alpha = math_node(nodes, links, 'MULTIPLY', shape, info.outputs['Alpha'])
    output(nodes, links, info.outputs['Color'], alpha)
    return material


def crack_material() -> bpy.types.Material:
    material, nodes, links = node_tree('Crack')
    info = nodes.new('ShaderNodeObjectInfo')
    output(nodes, links, info.outputs['Color'], info.outputs['Alpha'])
    return material


def disc(name: str, material: bpy.types.Material, x: float, y: float, rx: float, ry: float, angle: float, color: tuple[float, float, float], strength: float, z: float) -> bpy.types.Object:
    bpy.ops.mesh.primitive_circle_add(vertices=24, radius=1, fill_type='NGON', location=(x, y, z))
    obj = bpy.context.object
    obj.name = name
    obj.scale = (rx, ry, 1)
    obj.rotation_euler = (0, 0, angle)
    obj.color = (color[0], color[1], color[2], strength)
    obj.data.materials.append(material)
    return obj


def crack(material: bpy.types.Material, x0: float, y0: float, heading: float, length: float, width: float, color: tuple[float, float, float], strength: float, z: float) -> bpy.types.Object:
    mesh = bpy.data.meshes.new('Crack')
    bm = bmesh.new()
    points: list[tuple[float, float]] = []
    x, y = x0, y0
    steps = max(4, int(length / 0.03))
    for _ in range(steps + 1):
        points.append((x, y))
        heading += random.gauss(0, 0.35)
        x += math.cos(heading) * length / steps
        y += math.sin(heading) * length / steps
    left: list[bmesh.types.BMVert] = []
    right: list[bmesh.types.BMVert] = []
    for i, (px, py) in enumerate(points):
        ax, ay = points[max(i - 1, 0)]
        bx, by = points[min(i + 1, len(points) - 1)]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy) or 1
        taper = width * (0.35 + 0.65 * math.sin(math.pi * i / (len(points) - 1)))
        nx, ny = -dy / norm * taper / 2, dx / norm * taper / 2
        left.append(bm.verts.new((px + nx, py + ny, 0)))
        right.append(bm.verts.new((px - nx, py - ny, 0)))
    for i in range(len(points) - 1):
        bm.faces.new((left[i], right[i], right[i + 1], left[i + 1]))
    column, row = int(x0 // WIDTH), int(y0 // LENGTH)
    min_x, max_x = column * WIDTH + 0.02, (column + 1) * WIDTH - 0.02
    min_y, max_y = row * LENGTH + 0.005, (row + 1) * LENGTH - 0.005
    for vertex in bm.verts:
        vertex.co.x = min(max(vertex.co.x, min_x), max_x)
        vertex.co.y = min(max(vertex.co.y, min_y), max_y)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('Crack', mesh)
    obj.location.z = z
    obj.color = (color[0], color[1], color[2], strength)
    obj.data.materials.append(material)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def inside(u: float, v: float, margin: float) -> bool:
    return margin < u < WIDTH - margin and margin < v < LENGTH - margin


def bake_atlas(path: str) -> None:
    scene = reset()
    scene.view_settings.view_transform = 'Standard'
    gum = blot_material('Gum', 0.25, 0.35, 6)
    spill = blot_material('Spill', 1.1, 0.7, 1.6)
    rust = blot_material('Rust', 0.45, 0.0, 4)
    leaf = blot_material('Leaf', 0.12, 0.4, 3)
    soot = blot_material('Soot', 1.0, 0.0, 1.4)
    crack_mat = crack_material()
    for index in range(COLUMNS * ROWS):
        column, row = index % COLUMNS, index // COLUMNS
        ox, oy = column * WIDTH, row * LENGTH
        tone = random.uniform(0.74, 1.0)
        warm = random.uniform(-0.02, 0.03)
        tint = (1.0 + warm, 1.0, 1.0 - warm * 1.4)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(ox + WIDTH / 2, oy + LENGTH / 2, 0))
        slab = bpy.context.object
        slab.scale = (WIDTH, LENGTH, 1)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        slab.data.materials.append(slab_material(index, tone, tint, random.uniform(0.05, 0.12), random.uniform(0.04, 0.1)))
        z = 0.001
        busy = random.random()
        for _ in range(int(random.uniform(0, 1) ** 1.3 * 140 * busy)):
            u = random.triangular(0.1, WIDTH - 0.1, 1.0)
            v = random.uniform(0.05, LENGTH - 0.05)
            r = random.uniform(0.006, 0.016)
            grey = random.uniform(0.2, 0.5)
            disc('Gum', gum, ox + u, oy + v, r, r * random.uniform(0.8, 1.1), random.uniform(0, math.pi), (grey, grey * 0.98, grey * 0.96), random.uniform(0.7, 1.0), z)
            z += 0.0001
        for _ in range(random.choice((0, 0, 0, 1, 1, 2))):
            rx, ry = random.uniform(0.12, 0.5), random.uniform(0.1, 0.35)
            margin = max(rx, ry)
            u, v = random.uniform(margin, WIDTH - margin), random.uniform(margin, LENGTH - margin)
            shade = random.uniform(0.38, 0.6)
            disc('Spill', spill, ox + u, oy + v, rx, ry, random.uniform(0, math.pi), (shade, shade * 0.94, shade * 0.86), random.uniform(0.3, 0.6), z)
            z += 0.0001
        if random.random() < 0.18:
            r = random.uniform(0.05, 0.2)
            rx = r * random.uniform(0.6, 1.4)
            margin = max(rx, r)
            u, v = random.uniform(r + 0.2, WIDTH - r - 0.2), random.uniform(margin, LENGTH - margin)
            disc('Rust', rust, ox + u, oy + v, rx, r, random.uniform(0, math.pi), (0.55, 0.3, 0.16), random.uniform(0.45, 0.75), z)
            z += 0.0001
        if random.random() < 0.3:
            cx, cy = random.uniform(0.8, WIDTH - 0.8), random.uniform(0.6, LENGTH - 0.6)
            for _ in range(random.randint(6, 30)):
                length = random.uniform(0.035, 0.08)
                u, v = cx + random.gauss(0, 0.45), cy + random.gauss(0, 0.4)
                if inside(u, v, length):
                    tannin = random.uniform(0.38, 0.6)
                    disc('Leaf', leaf, ox + u, oy + v, length, length * random.uniform(0.32, 0.5), random.uniform(0, math.pi), (tannin, tannin * 0.84, tannin * 0.64), random.uniform(0.35, 0.7), z)
                    z += 0.0001
        if random.random() < 0.5:
            r = random.uniform(0.4, 1.3)
            u, v = random.uniform(r, WIDTH - r), random.uniform(r, LENGTH - r)
            grime = random.uniform(0.45, 0.65)
            disc('Soot', soot, ox + u, oy + v, r, r * random.uniform(0.5, 0.8), random.uniform(0, math.pi), (grime, grime * 0.96, grime * 0.9), random.uniform(0.35, 0.6), z)
            z += 0.0001
        if random.random() < 0.3:
            for _ in range(random.randint(1, 2)):
                start_v = random.choice((0.03, LENGTH - 0.03))
                heading = math.pi / 2 if start_v < 1 else -math.pi / 2
                heading += random.uniform(-0.7, 0.7)
                u = random.uniform(0.4, WIDTH - 0.4)
                shade = random.uniform(0.15, 0.3)
                crack(crack_mat, ox + u, oy + start_v, heading, random.uniform(0.6, 2.4), random.uniform(0.008, 0.015), (shade, shade, shade), random.uniform(0.7, 0.95), z)
                z += 0.0001
    span_x, span_y = COLUMNS * WIDTH, ROWS * LENGTH
    ortho_camera(scene, span_x / 2, span_y / 2, span_x, span_y, int(span_x * PIXELS_PER_METRE), int(span_y * PIXELS_PER_METRE))
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def bake_edges(path: str) -> None:
    scene = reset()
    scene.view_settings.view_transform = 'Raw'
    material, nodes, links = node_tree('Edges')
    coords = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coords.outputs['Generated'], split.inputs[0])
    angle = math_node(nodes, links, 'MULTIPLY', split.outputs['Y'], 2 * math.pi)
    loop = nodes.new('ShaderNodeCombineXYZ')
    links.new(math_node(nodes, links, 'MULTIPLY', split.outputs['X'], EDGE_BAND), loop.inputs[0])
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'COSINE', angle), EDGE_TILE / (2 * math.pi)), loop.inputs[1])
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SINE', angle), EDGE_TILE / (2 * math.pi)), loop.inputs[2])
    world = loop.outputs[0]
    bands = []
    for channel, (reach, depth, w) in enumerate(((0.55, 0.85, 3.0), (0.22, 0.6, 9.0))):
        wobble = noise(nodes, links, world, 1.3, 5, 0.6, w)
        clump = noise(nodes, links, world, 11.0, 4, 0.65, w + 20)
        grit = noise(nodes, links, world, 55.0, 2, 0.5, w + 40)
        distance = math_node(nodes, links, 'MULTIPLY', split.outputs['X'], EDGE_BAND)
        edge = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'ADD', math_node(nodes, links, 'MULTIPLY', wobble, 1.4), 0.1), reach)
        fade = math_node(nodes, links, 'SUBTRACT', 1, math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'DIVIDE', distance, math_node(nodes, links, 'MAXIMUM', edge, 0.02)), 1))
        body = math_node(nodes, links, 'POWER', math_node(nodes, links, 'MAXIMUM', fade, 0), 1.8)
        lumpy = math_node(nodes, links, 'MULTIPLY', body, math_node(nodes, links, 'ADD', 0.45, math_node(nodes, links, 'MULTIPLY', clump, 1.1)))
        specks = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'GREATER_THAN', grit, 0.66), math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', 1, split.outputs['X']), 0.35))
        bands.append(math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'ADD', lumpy, specks), depth), 1))
    combine = nodes.new('ShaderNodeCombineXYZ')
    links.new(bands[0], combine.inputs[0])
    links.new(bands[1], combine.inputs[1])
    output(nodes, links, combine.outputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(EDGE_BAND / 2, EDGE_TILE / 2, 0))
    plane = bpy.context.object
    plane.scale = (EDGE_BAND, EDGE_TILE, 1)
    plane.data.materials.append(material)
    ortho_camera(scene, EDGE_BAND / 2, EDGE_TILE / 2, EDGE_BAND, EDGE_TILE, *EDGE_PIXELS)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


bake_atlas(f'{OUT}/sidewalk-wear.png')
bake_edges(f'{OUT}/sidewalk-edges.png')
