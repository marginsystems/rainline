import bpy, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
TILE = 256
DRIP_VARIANTS = 4
LANE = (128, 2048)
rng = np.random.default_rng(71)


def periodic_noise(shape: tuple[int, int], cells: tuple[int, int], seed: int) -> np.ndarray:
    local = np.random.default_rng(seed)
    grid = local.random((cells[0], cells[1]))
    ys = np.linspace(0, cells[0], shape[0], endpoint=False)
    xs = np.linspace(0, cells[1], shape[1], endpoint=False)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    y1, x1 = (y0 + 1) % cells[0], (x0 + 1) % cells[1]
    a, b = grid[y0][:, x0], grid[y0][:, x1]
    c, d = grid[y1][:, x0], grid[y1][:, x1]
    top = a + (b - a) * fx[None, :]
    bottom = c + (d - c) * fx[None, :]
    return top + (bottom - top) * fy[:, None]


def fbm(shape: tuple[int, int], cells: tuple[int, int], seed: int, octaves: int = 4) -> np.ndarray:
    total, weight, norm = np.zeros(shape), 1.0, 0.0
    for octave in range(octaves):
        total += weight * periodic_noise(shape, (cells[0] * 2 ** octave, cells[1] * 2 ** octave), seed + octave)
        norm += weight
        weight *= 0.5
    return total / norm


def drip_cluster(seed: int) -> np.ndarray:
    local = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:TILE, 0:TILE] / TILE - 0.5
    stain = np.zeros((TILE, TILE))
    warp_x = fbm((TILE, TILE), (6, 6), seed + 1) - 0.5
    warp_y = fbm((TILE, TILE), (6, 6), seed + 5) - 0.5
    edge = fbm((TILE, TILE), (12, 12), seed + 9)
    axis = local.uniform(0, math.pi)
    for _ in range(local.integers(5, 11)):
        along = local.normal(0, 0.17)
        cx = math.cos(axis) * along + local.normal(0, 0.05)
        cy = math.sin(axis) * along + local.normal(0, 0.05)
        radius = local.uniform(0.025, 0.11)
        d = np.hypot(xx - cx + warp_x * radius * 1.4, yy - cy + warp_y * radius * 1.4) / radius
        d = d + (edge - 0.5) * 0.5
        body = np.clip(1 - d, 0, 1) ** 1.3
        rim = np.exp(-((d - 0.9) / 0.12) ** 2) * 0.12
        halo = np.clip(1 - d / 2.2, 0, 1) ** 2 * 0.3
        stain = np.maximum(stain, body * local.uniform(0.55, 0.95) + rim + halo)
    soak = fbm((TILE, TILE), (20, 20), seed + 13)
    grain = fbm((TILE, TILE), (90, 90), seed + 17, 2)
    stain *= (0.7 + 0.5 * soak) * (0.55 + 0.6 * grain)
    fade = np.clip((0.5 - np.maximum(np.abs(xx), np.abs(yy))) / 0.06, 0, 1)
    return np.clip(stain * fade, 0, 1)


def lane_grime() -> np.ndarray:
    h, w = LANE[1], LANE[0]
    across = (np.arange(w) + 0.5) / w - 0.5
    profile = np.exp(-(across / 0.2) ** 2)
    streak = fbm((h, w), (40, 2), 91, 5)
    blot = fbm((h, w), (160, 6), 97, 3)
    drips = np.clip((fbm((h, w), (300, 10), 101, 2) - 0.6) / 0.2, 0, 1)
    grain = fbm((h, w), (600, 40), 107, 2)
    band = profile[None, :] * (0.25 + 0.75 * np.clip((streak - 0.3) / 0.45, 0, 1)) * (0.7 + 0.3 * blot)
    band = band + drips * profile[None, :] ** 0.5 * 0.4
    return np.clip(band * (0.6 + 0.55 * grain), 0, 1)


def save(name: str, alpha: np.ndarray) -> None:
    h, w = alpha.shape
    rgba = np.ones((h, w, 4), np.float32)
    rgba[:, :, :3] = alpha[:, :, None]
    image = bpy.data.images.new(name, w, h, alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = f'{out}/{name}.png'
    image.file_format = 'PNG'
    image.save()


atlas = np.zeros((TILE * 2, TILE * 2))
for index in range(DRIP_VARIANTS):
    column, row = index % 2, index // 2
    atlas[row * TILE:(row + 1) * TILE, column * TILE:(column + 1) * TILE] = drip_cluster(500 + index * 32)
save('oil-drips', atlas)
lane = lane_grime()
save('lane-grime', lane)
print('OIL', float(atlas.mean()), float(lane.mean()))
