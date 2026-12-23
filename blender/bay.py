from __future__ import annotations
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bay_cut import CLEAR, OLD_ENGINE, fitted, opened
from car_shade import shade

TARGET = Path(__file__).resolve().parents[1] / 'public/models/strada.glb'
RAYS = 96

model = opened(TARGET)
fitted(model)
print('shaded', shade(model, {model.material(name) for name in CLEAR}, ('Body', OLD_ENGINE), RAYS, True), flush=True)
model.save(TARGET)
print('saved', TARGET.stat().st_size, flush=True)
