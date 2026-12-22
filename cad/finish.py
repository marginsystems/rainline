from pathlib import Path
from io import BytesIO
import json
import struct
import sys
import numpy as np
from PIL import Image

side = 1024
source = Path(sys.argv[1]).read_bytes()
end = 20 + struct.unpack_from('<I',source,12)[0]
doc = json.loads(source[20:end])
if doc['asset'].get('extras',{}).get('finish'):
    raise ValueError('Start with the freshly exported Blender model')
data = bytearray(source[end+8:end+8+doc['buffers'][0]['byteLength']])
views = doc['bufferViews']
textures = doc.setdefault('textures',[])
images = doc.setdefault('images',[])
doc.setdefault('samplers',[{},{}])
accessors = doc['accessors']

def append(raw: bytes) -> int:
    data.extend(bytes(-len(data)%4))
    views.append(dict(buffer=0,byteOffset=len(data),byteLength=len(raw)))
    data.extend(raw)
    return len(views)-1

def values(index: int, width: int) -> np.ndarray:
    a = accessors[index]
    v = views[a['bufferView']]
    assert a['componentType']==5126 and 'byteStride' not in v
    return np.frombuffer(data,'<f4',a['count']*width,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,width).copy()

def read(index: int) -> Image.Image:
    v = views[images[textures[index]['source']]['bufferView']]
    start = v.get('byteOffset',0)
    return Image.open(BytesIO(data[start:start+v['byteLength']])).resize((side,side),Image.Resampling.LANCZOS)

def store(pixels: np.ndarray, label: str, sampler: int=1, jpeg: bool=False) -> int:
    raw = BytesIO()
    img = Image.fromarray(np.clip(pixels,0,255).astype('uint8'))
    if jpeg and img.mode=='RGB':
        img.save(raw,format='JPEG',quality=96,subsampling=0)
        mime='image/jpeg'
    else:
        img.save(raw,format='PNG')
        mime='image/png'
    images.append(dict(name=label,mimeType=mime,bufferView=append(raw.getvalue())))
    textures.append(dict(sampler=sampler,source=len(images)-1))
    return len(textures)-1

for mesh in doc['meshes']:
    for primitive in mesh['primitives']:
        attr=primitive['attributes']
        if 'TEXCOORD_0' in attr and np.ptp(values(attr['TEXCOORD_0'],2),axis=0).min()>0:
            continue
        xyz=values(attr['POSITION'],3)
        uv=xyz @ np.array([[.89,.34],[-.51,.76],[.38,-.63]])
        uv=uv.astype('<f4')
        attr['TEXCOORD_0']=len(accessors)
        accessors.append(dict(bufferView=append(uv.tobytes()),componentType=5126,count=len(uv),type='VEC2'))

rng=np.random.default_rng(331)
y,x=np.mgrid[:side,:side]
def noise(cells: int) -> np.ndarray:
    tile=rng.normal(size=(cells,cells)).astype('float32')
    margin=side//cells
    return np.asarray(Image.fromarray(np.pad(tile,1,mode='wrap')).resize((side+2*margin,)*2,Image.Resampling.BICUBIC))[margin:-margin,margin:-margin]

fine=noise(512)
mist=noise(32)
grain=noise(128)
finish={}
for name,relief,wear,depth in [('clear',0.34,4,1),('alloy',1.2,8,2),('rubber',2.5,11,4),('enamel',0.8,6,2)]:
    height=grain*.6+fine*.45
    if name=='alloy':
        height=height+.8*np.sin(2*np.pi*y/8+mist)
    if name=='rubber':
        height=height+fine+np.sin(2*np.pi*(y+x)/16)*.4
    if name=='enamel':
        beads=np.maximum(0,noise(128)-1.48)
        height=height+beads*6
    dx=(np.roll(height,1,1)-np.roll(height,-1,1))*relief
    dy=(np.roll(height,-1,0)-np.roll(height,1,0))*relief
    normal=np.stack([dx,dy,np.zeros_like(dx)],axis=2)
    rough=np.clip(np.rint((233+wear*(mist+.55*grain+.25*fine))/4)*4,165,255)
    packed=np.stack([np.full_like(rough,255),rough,np.full_like(rough,255)],axis=2)
    shade=np.clip(np.rint((height+.45*mist)*depth)-depth*2,-30,0)
    finish[name]=(store(255+shade,name+' tint'),store(normal+[128,128,255],name+' relief'),store(packed,name+' finish'),shade,normal)

for m in doc['materials']:
    n=m['name']
    key='clear' if n in ('Optic','Glass','EngineGlass','Headlight','Taillight','BrakeLens','ReverseLight','RearIndicator','Marker') else 'rubber' if n in ('Tyre','Trim','CargoCarpet','PanelGap') else 'alloy' if n in ('Titanium','Graphite','Brass','Chrome','Rim','Disc','BrakeRotor','Accent') else 'enamel'
    color,bump,packed,shade,relief=finish[key]
    p=m['pbrMetallicRoughness']
    if 'baseColorTexture' in p:
        idx=p['baseColorTexture']['index']
        img=read(idx)
        rgba=np.array(img.convert('RGBA'),dtype=float)
        rgba[:,:,:3]*=(1+shade[:,:,None]/255)
        pixels=rgba if rgba[:,:,3].min()<255 else rgba[:,:,:3]
        color=store(pixels,n+' colour',textures[idx].get('sampler',1),True)
    if 'normalTexture' in m:
        idx=m['normalTexture']['index']
        src=np.asarray(read(idx).convert('RGB'),dtype=float)
        vectors=src-127.5+relief
        vectors/=np.maximum(1,np.linalg.norm(vectors,axis=2,keepdims=True))
        bump=store(127.5+vectors*127.5,n+' relief',textures[idx].get('sampler',1),True)
    p['baseColorTexture']=dict(index=color)
    p['metallicRoughnessTexture']=dict(index=packed)
    p['roughnessFactor']=min(1,p.get('roughnessFactor',1)*255/233)
    m.setdefault('normalTexture',{})['index']=bump

doc['asset']['copyright']='Widebody geometry adapted from SDC PERFORMANCE, https://sketchfab.com/models/f61f211f21c442e68fb4a1fc0cc0d6ea under https://creativecommons.org/licenses/by/4.0/ . Rainline conversion, new materials, wheels, engine, badging and lights.'
doc['asset'].setdefault('extras',{})['finish']=1
doc['buffers'][0]['byteLength']=len(data)
data.extend(bytes(-len(data)%4))
encoded=json.dumps(doc,separators=(',',':')).encode()
encoded+=b' '*(-len(encoded)%4)
header=struct.pack('<4sIII4s',b'glTF',2,28+len(encoded)+len(data),len(encoded),b'JSON')
Path(sys.argv[2]).write_bytes(header+encoded+struct.pack('<I4s',len(data),b'BIN\0')+data)
