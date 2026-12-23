from hashlib import sha256
from pathlib import Path
import subprocess
import sys

HOST = 'https://raw.githubusercontent.com/darkyboys/Drunk-Driving-Simulator/f342aca7a3d0c381929efdc6cad6d09c42437cef'
FOLDER = 'assets/models/otherCC0/models/cars/free_ai_based_conceptcar_049_public_domain_cc0'
FILES = {
    'scene.gltf': '6a87d4ca09fe7000222022651bfcd08c0a8b114fbb7ed4c4eed0438b077fbec1',
    'scene.bin': '67b58984ffa3965cd9d5ff03e51371b926edd3f6b5d8838be89648131ab91b27',
    'license.txt': '08d138b727f4e2c17565dc8a94732d0349548295c36f9f8abe6cf393d12c631a',
    'textures/rubber_tires_normal.png': '4884ea747a70bc3aec2ef6f0b4f9e3340a5199c89cb23be7c36d01e56d65889c',
    'textures/rubber_tires_specularf0.png': 'd959272bf5f1f3d79d195a799898c98dbdf8e65bd5bea6c80dcfad1acd9a49f8',
    'textures/tire_protector_235_baseColor.jpeg': '0497087758d572bcf632485ffd952832c27b35969bbfb3d907f3add32ad44bb9',
    'textures/tire_protector_235_normal.png': '714f94edf3978fe4f018e92a6dffbe1ed4abf3b0b5b958b20ca394a7b0b15801',
}

out = Path(sys.argv[1])
for name, digest in FILES.items():
    data = subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--location', '--retry', '3', f'{HOST}/{FOLDER}/{name}'])
    if sha256(data).hexdigest() != digest:
        raise ValueError('Unexpected donor file ' + name)
    target = out / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
