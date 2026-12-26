import glob
from PIL import Image
import numpy as np
for a in sorted(glob.glob('*-a.jpg')):
    x=np.asarray(Image.open(a).convert('RGB')).astype(float); y=np.asarray(Image.open(a.replace('-a','-b')).convert('RGB')).astype(float)
    h=x.shape[0]
    m=lambda i,p: i[p].reshape(-1,3).mean(0)
    sky=(slice(0,int(h*.12)),slice(int(x.shape[1]*.4),int(x.shape[1]*.75))); road=(slice(int(h*.55),int(h*.7)),slice(int(x.shape[1]*.7),int(x.shape[1]*.95)))
    print(a[:-6], 'whole', x.mean().round(1), '->', y.mean().round(1), ' sky', m(x,sky).round().astype(int).tolist(), m(y,sky).round().astype(int).tolist(), ' road', m(x,road).round().astype(int).tolist(), m(y,road).round().astype(int).tolist())
