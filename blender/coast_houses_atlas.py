from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
import numpy.typing as npt

Field = npt.NDArray[np.float32]

ATLAS = 4096
WALL_PPM = 128.0
STONE_PPM = 64.0
ROOF_PPM = 128.0
FLOOR_PPM = 57.0
SHUTTER_PPM = 224.0
GLASS_PPM = 192.0
DOOR_PPM = 184.0
SWATCH_PPM = 128.0
STRIP_PPM = 128.0
TILE_PITCH = 16.0 / 72.0
TILE_ROW = 6.5 / 18.0
WEBP_FLOOR = 0.0031308
LUMA = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


@dataclass(frozen=True)
class Region:
    x: int
    y: int
    w: int
    h: int
    ppm: float

    @property
    def width(self) -> float:
        return self.w / self.ppm

    @property
    def height(self) -> float:
        return self.h / self.ppm

    def uv(self, a: float, b: float) -> tuple[float, float]:
        return (self.x + a * self.ppm) / ATLAS, (self.y + b * self.ppm) / ATLAS

    def window(self) -> tuple[slice, slice]:
        return slice(self.y, self.y + self.h), slice(self.x, self.x + self.w)


def stack_strips() -> dict[str, Region]:
    heights: list[tuple[str, int]] = [
        ('iron', 16), ('timber', 32), ('soffit', 64), ('ridge', 48), ('frame-green', 24), ('frame-brown', 24),
        ('frame-white', 24), ('zinc', 24), ('stone', 48), ('pale', 64),
    ]
    strips: dict[str, Region] = {}
    y = 0
    for name, height in heights:
        strips[name] = Region(0, y, ATLAS, height, STRIP_PPM)
        y += height
    return strips


def slots(prefix: str, count: int, x: int, y: int, w: int, h: int, pitch: int, ppm: float) -> dict[str, Region]:
    return {f'{prefix}-{i}': Region(x + i * pitch, y, w, h, ppm) for i in range(count)}


STRIPS: dict[str, Region] = stack_strips()
WALL = Region(0, 2048, 4096, 2048, WALL_PPM)
STONE = Region(0, 1600, 4096, 448, STONE_PPM)
ROOF = Region(0, 768, 2048, 832, ROOF_PPM)
FLOOR = Region(2688, 368, 1408, 400, FLOOR_PPM)
SHUTTERS: dict[str, Region] = slots('shutter', 24, 0, 368, 112, 336, 112, SHUTTER_PPM)
PANES: dict[str, Region] = slots('pane', 11, 2048, 768, 180, 272, 184, GLASS_PPM)
DOORS: dict[str, Region] = slots('door', 4, 2048, 1040, 192, 440, 200, DOOR_PPM)
PORTALS: dict[str, Region] = slots('portal', 3, 2848, 1040, 408, 440, 416, DOOR_PPM)
CLOTHS: dict[str, Region] = slots('cloth', 8, 2048, 1488, 124, 108, 128, SWATCH_PPM)
COPPER = Region(3072, 1488, 380, 108, SWATCH_PPM)
REED = Region(3456, 1488, 380, 108, SWATCH_PPM)
CLAY = Region(3840, 1488, 252, 108, SWATCH_PPM)


@dataclass
class Sheet:
    color: Field
    slope: Field
    rough: Field
    ao: Field
    metal: Field


def blank_sheet(h: int, w: int, tone: float = 0.5, rough: float = 0.9) -> Sheet:
    return Sheet(
        np.full((h, w, 3), tone, np.float32), np.zeros((h, w, 2), np.float32), np.full((h, w), rough, np.float32),
        np.ones((h, w), np.float32), np.zeros((h, w), np.float32),
    )


def paste(target: Sheet, region: Region, part: Sheet, bleed: int = 0) -> None:
    rows = np.arange(max(region.y - bleed, 0), min(region.y + region.h + bleed, ATLAS))
    cols = np.arange(max(region.x - bleed, 0), min(region.x + region.w + bleed, ATLAS))
    source = np.ix_(np.clip(rows - region.y, 0, region.h - 1), np.clip(cols - region.x, 0, region.w - 1))
    place = np.ix_(rows, cols)
    target.color[place] = part.color[source]
    target.slope[place] = part.slope[source]
    target.rough[place] = part.rough[source]
    target.ao[place] = part.ao[source]
    target.metal[place] = part.metal[source]


def cloud(h: int, w: int, seed: int, size: tuple[float, float], steep: float = 1.6) -> Field:
    rng = np.random.default_rng(seed)
    white = np.fft.rfft2(rng.standard_normal((h, w)).astype(np.float32))
    fy = np.fft.fftfreq(h)[:, None] * size[1]
    fx = np.fft.rfftfreq(w)[None, :] * size[0]
    power = (1.0 + fx * fx + fy * fy) ** (-steep)
    power[0, 0] = 0.0
    out = np.fft.irfft2(white * power, s=(h, w)).astype(np.float32)
    return out / (float(out.std()) + 1e-9)


def blur(field: Field, sigma: tuple[float, float]) -> Field:
    h, w = field.shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    gain = np.exp(-2.0 * np.pi ** 2 * ((fx * sigma[0]) ** 2 + (fy * sigma[1]) ** 2))
    return np.fft.irfft2(np.fft.rfft2(field) * gain, s=(h, w)).astype(np.float32)


def smooth(field: Field, low: float, high: float) -> Field:
    t = np.clip((field - low) / (high - low), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def mix(a: Field, b: Field | tuple[float, float, float], t: Field) -> Field:
    weight = t[..., None] if a.ndim == 3 else t
    return (a * (1.0 - weight) + np.asarray(b, np.float32) * weight).astype(np.float32)


def luma(color: Field) -> Field:
    return np.einsum('...c,c->...', color, LUMA).astype(np.float32)


def slopes(height: Field, ppm: float) -> Field:
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5 * ppm
    dy = np.empty_like(height)
    dy[1:-1] = (height[2:] - height[:-2]) * 0.5 * ppm
    dy[0], dy[-1] = dy[1], dy[-2]
    return np.stack([dx, dy], -1).astype(np.float32)


def slope_to_normal(slope: Field) -> Field:
    n = np.concatenate([-slope, np.ones_like(slope[..., :1])], -1)
    return (n / np.linalg.norm(n, axis=-1, keepdims=True)).astype(np.float32)


def normal_to_slope(normal: Field, limit: float = 0.2) -> Field:
    return (-normal[..., :2] / np.maximum(normal[..., 2:3], limit)).astype(np.float32)


def to_linear(c: Field) -> Field:
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0.0) + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(c: Field) -> Field:
    safe = np.clip(c, 0.0, 1.0)
    return np.where(safe <= WEBP_FLOOR, safe * 12.92, 1.055 * np.maximum(safe, WEBP_FLOOR) ** (1 / 2.4) - 0.055).astype(np.float32)


def read_image(path: Path) -> Field:
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = 'Non-Color'
    w, h = image.size
    flat = np.empty(w * h * image.channels, np.float32)
    image.pixels.foreach_get(flat)
    out = flat.reshape(h, w, image.channels)[..., :3].copy()
    bpy.data.images.remove(image)
    return out


def write_image(path: Path, pixels: Field, quality: int = 88, kind: str = 'WEBP') -> None:
    h, w = pixels.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = pixels if pixels.ndim == 3 else pixels[..., None]
    image = bpy.data.images.new(path.stem, w, h, alpha=False, float_buffer=False, is_data=True)
    image.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    image.update()
    image.file_format = kind
    image.filepath_raw = str(path)
    image.save(quality=quality)
    bpy.data.images.remove(image)


def sample_tiled(source: Field, h: int, w: int, tile_px: float, offset: tuple[float, float], flip: bool = False) -> Field:
    sh, sw = source.shape[:2]
    repeats = max(1, round(w / tile_px))
    u = ((np.arange(w) + 0.5) / w * repeats + offset[0]) % 1.0 * sw - 0.5
    v = ((np.arange(h) + 0.5) / tile_px + offset[1]) % 1.0 * sh - 0.5
    if flip:
        u = sw - 1.0 - u
    x0, y0 = np.floor(u).astype(int), np.floor(v).astype(int)
    fx = (u - x0).astype(np.float32)[None, :]
    fy = (v - y0).astype(np.float32)[:, None]
    if source.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    a = source[y0 % sh][:, x0 % sw]
    b = source[y0 % sh][:, (x0 + 1) % sw]
    c = source[(y0 + 1) % sh][:, x0 % sw]
    d = source[(y0 + 1) % sh][:, (x0 + 1) % sw]
    out = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
    return out.astype(np.float32)


def save_sheet(sheet: Sheet, path: Path) -> None:
    half = {name: getattr(sheet, name).astype(np.float16) for name in ('color', 'slope', 'rough', 'ao', 'metal')}
    np.savez(path, **half)


def load_sheet(path: Path) -> Sheet:
    with np.load(path) as data:
        return Sheet(*[data[name].astype(np.float32) for name in ('color', 'slope', 'rough', 'ao', 'metal')])


Profile = tuple[tuple[float, float], ...]

TILE_PROFILE: Profile = ((0.0, 0.012), (0.2, 0.058), (0.5, 0.094), (0.8, 0.058), (1.0, 0.012))
RIDGE_HALF = 0.17
RIDGE_PROFILE: Profile = ((-1.0, 0.0), (-0.62, 0.075), (0.0, 0.112), (0.62, 0.075), (1.0, 0.0))


def profile_normals(points: npt.NDArray[np.float64], wraps: bool) -> npt.NDArray[np.float64]:
    delta = np.diff(points, axis=0)
    face = np.stack([-delta[:, 1], delta[:, 0]], -1)
    face /= np.linalg.norm(face, axis=1, keepdims=True)
    before = np.vstack([face[-1:] if wraps else face[:1], face])
    after = np.vstack([face, face[:1] if wraps else face[-1:]])
    total = before + after
    return total / np.linalg.norm(total, axis=1, keepdims=True)


def tile_points() -> npt.NDArray[np.float64]:
    return np.array([(x * TILE_PITCH, z) for x, z in TILE_PROFILE])


def ridge_points() -> npt.NDArray[np.float64]:
    return np.array([(x * RIDGE_HALF, z) for x, z in RIDGE_PROFILE])
