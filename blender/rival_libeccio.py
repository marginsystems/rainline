from __future__ import annotations
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from libeccio_car import assemble, hub_of, seated
from libeccio_kernel import write_glb
from libeccio_shade import shade_body, shade_wheel

CELL = .060


def main(out: Path, cell: float) -> None:
    began = time.time()
    body, turning = assemble(cell)
    print('modelled', len(body), 'parts', sum(len(part.faces) for part in body), 'triangles', round(time.time() - began), 's', flush=True)
    parts, shades = list(body), shade_body(body, seated(turning))
    print('body shaded', round(time.time() - began), 's', flush=True)
    for name, wheel in turning.items():
        parts += wheel
        shades += shade_wheel(wheel, hub_of(name), body)
    print('wheels shaded', round(time.time() - began), 's', flush=True)
    out.mkdir(parents=True, exist_ok=True)
    write_glb(out / 'libeccio.glb', parts, shades)


if __name__ == '__main__':
    given = sys.argv[sys.argv.index('--') + 1:]
    main(Path(given[0]), float(given[1]) if len(given) > 1 else CELL)
