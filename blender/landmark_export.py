from __future__ import annotations

import json
import struct
import subprocess
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from landmark_mesh import Lattice, Solid

MAGIC, JSON_CHUNK, BIN_CHUNK = 0x46546C67, 0x4E4F534A, 0x004E4942
FLOAT, UBYTE, USHORT, UINT = 5126, 5121, 5123, 5125
ROUND = {"normal": 3, "uv": 6}
STEPS = {"POSITION": 1024, "NORMAL": 1024, "TEXCOORD_0": 32768, "_AXIS": 4096}


@dataclass(frozen=True)
class Hung:
    solid: Solid
    shift: tuple[float, float, float] = (0.0, 0.0, 0.0)
    weight: float | None = None


@dataclass
class Node:
    name: str
    parent: str | None = None
    at: tuple[float, float, float] = (0.0, 0.0, 0.0)
    solids: list[Hung] = field(default_factory=list)
    lattices: list[tuple[Lattice, np.ndarray]] = field(default_factory=list)
    extras: dict[str, Any] = field(default_factory=dict)


def save_png(path: Path, picture: np.ndarray) -> None:
    high, wide = picture.shape[:2]
    rows = np.zeros((high, wide * 3 + 1), np.uint8)
    rows[:, 1:] = picture.reshape(high, -1)

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows.tobytes(), 6)) + chunk(b"IEND", b""))


def encoded(linear: np.ndarray) -> np.ndarray:
    value = np.clip(linear, 0.0, 1.0)
    curved = np.where(value <= 0.0031308, value * 12.92, 1.055 * np.power(np.maximum(value, 1e-8), 1 / 2.4) - 0.055)
    return np.round(curved * 255).astype(np.uint8)


def webp(folder: Path, name: str, picture: np.ndarray, quality: int) -> None:
    source, target = folder / f"{name}.png", folder / f"{name}.webp"
    save_png(source, picture[::-1])
    subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-m", "6", "-sharp_yuv", str(source), "-o", str(target)], check=True)
    source.unlink()
    print(f"{name}: {target.stat().st_size / 1024:.0f} KiB", flush=True)


def distinct(solid: Solid) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    flat = solid.faces.reshape(-1)
    keys = np.concatenate([flat[:, None].astype(np.float64), np.round(solid.normals, ROUND["normal"]), np.round(solid.uv, ROUND["uv"])], axis=1)
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    place = np.empty_like(order)
    place[order] = np.arange(len(order))
    kept = first[order]
    return solid.corners[flat[kept]], solid.normals[kept], solid.uv[kept], place[back.reshape(-1)]


class Glb:
    def __init__(self, name: str) -> None:
        self.payload = bytearray()
        self.document: dict[str, Any] = {
            "asset": {"version": "2.0", "generator": "rainline landmark_export.py"}, "scene": 0, "scenes": [{"name": name, "nodes": []}], "nodes": [], "meshes": [], "materials": [],
            "accessors": [], "bufferViews": [],
        }

    def view(self, data: bytes, target: int | None = None) -> int:
        self.payload += b"\0" * (-len(self.payload) % 4)
        entry: dict[str, Any] = {"buffer": 0, "byteOffset": len(self.payload), "byteLength": len(data)}
        if target is not None:
            entry["target"] = target
        self.payload += data
        self.document["bufferViews"].append(entry)
        return len(self.document["bufferViews"]) - 1

    def accessor(self, array: np.ndarray, component: int, shape: str, target: int = 34962, normalized: bool = False, bounds: bool = False) -> int:
        entry: dict[str, Any] = {"bufferView": self.view(array.tobytes(), target), "componentType": component, "count": len(array), "type": shape}
        if normalized:
            entry["normalized"] = True
        if bounds:
            entry["min"], entry["max"] = [float(v) for v in array.min(0)], [float(v) for v in array.max(0)]
        self.document["accessors"].append(entry)
        return len(self.document["accessors"]) - 1

    def material(self, name: str) -> int:
        self.document["materials"].append({"name": name})
        return len(self.document["materials"]) - 1

    def floats(self, name: str, array: np.ndarray) -> int:
        short = (np.round(array.astype(np.float64) * STEPS[name]) / STEPS[name] + 0.0).astype(np.float32)
        return self.accessor(short, FLOAT, f"VEC{array.shape[1]}", bounds=name == "POSITION")

    def indices(self, index: np.ndarray, count: int) -> int:
        small = count < 65535
        return self.accessor(index.astype(np.uint16 if small else np.uint32).reshape(-1), USHORT if small else UINT, "SCALAR", 34963)

    def solid(self, parts: list[Hung], material: int) -> dict[str, Any]:
        rows: list[tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]] = []
        indices: list[np.ndarray] = []
        count = 0
        for part in parts:
            position, normal, uv, index = distinct(part.solid)
            hang = np.zeros((len(position), 4), np.float32)
            hang[:, 3] = part.weight or 0.0
            rows.append((position + np.array(part.shift, np.float32), normal, np.stack([uv[:, 0], 1.0 - uv[:, 1]], -1), hang))
            indices.append(index + count)
            count += len(position)
        position, normal, uv, hang = (np.concatenate([row[i] for row in rows]).astype(np.float32) for i in range(4))
        attributes = {"POSITION": self.floats("POSITION", position), "NORMAL": self.floats("NORMAL", normal), "TEXCOORD_0": self.floats("TEXCOORD_0", uv)}
        if any(part.weight is not None for part in parts):
            attributes["_AXIS"] = self.floats("_AXIS", hang)
        return {"attributes": attributes, "indices": self.indices(np.concatenate(indices), count), "material": material}

    def lattice(self, parts: list[tuple[Lattice, np.ndarray]], material: int) -> dict[str, Any]:
        starts = np.cumsum([0, *[len(lattice.position) for lattice, _ in parts]])
        position, normal, uv, axis = (np.concatenate([np.array(getattr(lattice, name), np.float32) for lattice, _ in parts]) for name in ("position", "normal", "uv", "axis"))
        uv[:, 1] = 1.0 - uv[:, 1]
        light = np.round(np.clip(np.concatenate([light for _, light in parts]), 0, 1) * 255).astype(np.uint8)
        index = np.concatenate([np.array(lattice.face, np.uint32) + start for (lattice, _), start in zip(parts, starts)])
        attributes = {
            "POSITION": self.floats("POSITION", position), "NORMAL": self.floats("NORMAL", normal), "TEXCOORD_0": self.floats("TEXCOORD_0", uv),
            "_AXIS": self.floats("_AXIS", axis), "_LIGHT": self.accessor(light, UBYTE, "VEC4", normalized=True),
        }
        return {"attributes": attributes, "indices": self.indices(index, len(uv)), "material": material}

    def add(self, name: str, primitive: dict[str, Any], parent: int) -> None:
        self.document["meshes"].append({"name": name, "primitives": [primitive]})
        self.document["nodes"].append({"name": name, "mesh": len(self.document["meshes"]) - 1})
        self.document["nodes"][parent].setdefault("children", []).append(len(self.document["nodes"]) - 1)

    def save(self, path: Path, nodes: list[Node], solid: int, lattice: int) -> None:
        places: dict[str, int] = {}
        for node in nodes:
            entry: dict[str, Any] = {"name": node.name, "translation": list(node.at)}
            if node.extras:
                entry["extras"] = node.extras
            self.document["nodes"].append(entry)
            places[node.name] = at = len(self.document["nodes"]) - 1
            if node.parent is None:
                self.document["scenes"][0]["nodes"].append(at)
            else:
                self.document["nodes"][places[node.parent]].setdefault("children", []).append(at)
            if node.solids:
                self.add(f"{node.name}-solid", self.solid(node.solids, solid), at)
            if node.lattices:
                self.add(f"{node.name}-lattice", self.lattice(node.lattices, lattice), at)
        self.payload += b"\0" * (-len(self.payload) % 4)
        self.document["buffers"] = [{"byteLength": len(self.payload)}]
        text = json.dumps(self.document, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack("<III", MAGIC, 2, 28 + len(text) + len(self.payload)) + struct.pack("<II", len(text), JSON_CHUNK) + text + struct.pack("<II", len(self.payload), BIN_CHUNK) + bytes(self.payload))
        print(f"{path.name}: {path.stat().st_size / 1048576:.2f} MiB", flush=True)
