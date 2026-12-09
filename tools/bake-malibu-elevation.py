import base64
import math
import struct
import sys
import textwrap
from pathlib import Path

COLUMNS = 176
ROWS = 96
ELEVATION_METRES = 4
SOUTH_ROW = 180


def bake(source: Path, target: Path) -> None:
    image = source.read_bytes()
    if image[:4] != b"II*\x00":
        raise ValueError("Expected the little-endian USGS GeoTIFF export")
    directory, = struct.unpack_from("<I", image, 4)
    entries, = struct.unpack_from("<H", image, directory)
    tags = {}
    for entry in range(entries):
        tag, kind, count, value = struct.unpack_from("<HHII", image, directory + 2 + entry * 12)
        tags[tag] = kind, count, value
    if any(tags[tag][2] != value for tag, value in [(258, 32), (259, 1), (277, 1), (339, 3)]):
        raise ValueError("Expected uncompressed, single-channel float32 elevations")
    width, height = tags[256][2], tags[257][2]
    tile_width, tile_height = tags[322][2], tags[323][2]
    tile_columns = math.ceil(width / tile_width)
    _, count, table = tags[324]
    offsets = struct.unpack_from(f"<{count}I", image, table)
    source_rows = min(height, SOUTH_ROW)

    def height_at(x: int, y: int) -> float:
        tile = offsets[(y // tile_height) * tile_columns + x // tile_width]
        address = tile + 4 * ((y % tile_height) * tile_width + x % tile_width)
        metres, = struct.unpack_from("<f", image, address)
        return max(0.0, metres) if math.isfinite(metres) else 0.0

    pixels = bytearray()
    for row in range(ROWS):
        start_y, end_y = row * source_rows // ROWS, (row + 1) * source_rows // ROWS
        for column in range(COLUMNS):
            start_x, end_x = column * width // COLUMNS, (column + 1) * width // COLUMNS
            heights = [height_at(x, y) for y in range(start_y, end_y) for x in range(start_x, end_x)]
            pixels.append(min(255, round(sum(heights) / (len(heights) * ELEVATION_METRES))))
    data = base64.b64encode(pixels).decode("ascii")
    chunks = "\n".join(f"  '{chunk}'," for chunk in textwrap.wrap(data, 112))
    target.write_text(
        f"export const ELEVATION = {{ columns: {COLUMNS}, rows: {ROWS}, metresPerLevel: {ELEVATION_METRES} }} as const;\n"
        f"export const ELEVATION_DATA = [\n{chunks}\n].join('');\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    bake(Path(sys.argv[1]), Path(sys.argv[2]))
