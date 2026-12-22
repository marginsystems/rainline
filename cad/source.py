from hashlib import sha256
from pathlib import Path
import json
import subprocess
import sys

out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
release='zien0709/3d-race/1a496fc9a008821ac09484279a45dd7802b05ce7/Car%20Model/Huracan%20Black-Panther/'
def fetch(host: str, name: str, digest: str) -> bytes:
    source='https://'+host+'/'+release+name
    data=subprocess.check_output(['curl','--fail','--silent','--show-error','--location','--retry','2',source])
    if sha256(data).hexdigest()!=digest:
        raise ValueError('Unexpected donor file '+name)
    return data

model=json.loads(fetch('raw.githubusercontent.com','scene.gltf','0ad78b5f02dacb96c6ac68783ecd10c24c11f409d154054b3b9cefec8dc67aa9'))
binary=fetch('media.githubusercontent.com/media','scene.bin','0b0e04021297f999dae75fa812c653ff534fdb69f12b2a17a2b8d348f6212437')
for field in ('images','textures','samplers'):
    model.pop(field,None)
model['materials']=[{'name':m['name']} for m in model['materials']]
(out/'scene.bin').write_bytes(binary)
(out/'scene.gltf').write_text(json.dumps(model))
