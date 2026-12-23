from hashlib import sha256
from pathlib import Path
import subprocess
import sys

SOURCE = 'https://raw.githubusercontent.com/timo-hoen/sls-racing/dd94713a5a5712e9ce87b2e917972f13da0853bc/assets-src/cars/goblin/fictional_supercar_-_v12_goblin.glb'
DIGEST = '9e9c3e082c502bffc45b9313e9cfc1998a6a50339fda5763d9d04f6aedf129eb'

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
data = subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--location', '--retry', '3', SOURCE])
if sha256(data).hexdigest() != DIGEST:
    raise ValueError('Unexpected donor file')
(out / 'goblin.glb').write_bytes(data)
