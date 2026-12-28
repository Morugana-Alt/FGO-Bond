"""Restore local artwork and build OCR banks for the bundled CN snapshot."""
import hashlib, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2 as cv
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from update_cn import STATIC, load, request, write
from vision import signature

dst = root / 'index'
out = root / 'web' / 'img'
icons = root / 'web' / 'classes'
cache = root / 'tmp'
for folder in (out, icons, cache / 'faces', cache / 'narrow'):
    folder.mkdir(parents=True, exist_ok=True)


def fetch(url, target, digest=None):
    if target.is_file() and (not digest or hashlib.sha256(target.read_bytes()).hexdigest() == digest):
        return
    raw, _ = request(url, image=True)
    if not raw.startswith(b'\x89PNG') or (digest and hashlib.sha256(raw).hexdigest() != digest):
        raise ValueError(f'图片校验失败，请检查来源 {url}')
    temp = target.with_suffix('.part')
    temp.write_bytes(raw)
    temp.replace(target)


def cached_path(path):
    if not re.fullmatch(r'(?:Faces|EquipFaces|NarrowFigure)/(?:[0-9]+/)?[0-9a-zA-Z_@-]+\.png', path):
        raise ValueError(path)
    subdir = 'narrow' if path.startswith('NarrowFigure/') else 'faces'
    return cache / subdir / ''.join(path.split('/')[-2:])


def restore(path):
    fetch(STATIC + path, cached_path(path))


previews = {}
for name, info in load(dst / 'classes.json').items():
    if not name.isalpha() or not info['url'].startswith('https://media.fgo.wiki/'):
        raise ValueError(name)
    fetch(info['url'], icons / (name + '.png'), info['sha256'])
    previews[f'classes/{name}.png'] = info


def preview(name, file, path):
    raw = file.read_bytes()
    (out/name).write_bytes(raw)
    previews['img/' + name] = {'url': STATIC + path, 'sha256': hashlib.sha256(raw).hexdigest()}

paths = load(dst / 'manifest.json')['assets']
files = list(dict.fromkeys(paths.values()))
with ThreadPoolExecutor(max_workers=4) as pool:
    for i, _ in enumerate(pool.map(restore, files), 1):
        if i % 200 == 0 or i == len(files):
            print(f'资源 {i}/{len(files)}', flush=True)

faces=[];ces=[];features=[];meta=[]
sift=cv.SIFT_create(nfeatures=75,contrastThreshold=0.025)
cv.setNumThreads(2)
for key, path in paths.items():
    kind, number, stage = key.split(':')
    if kind == 'n':
        continue
    no = int(number)
    face = cached_path(path)
    im=cv.imdecode(np.frombuffer(face.read_bytes(),np.uint8),cv.IMREAD_COLOR)
    if kind=='s':
        if stage=='1' or (no in [169,215,284,67,330] and stage=='4'):
            preview(f's{no}.png', face, path)
        faces.append((no,signature(im)))
        narrow = paths.get(f'n:{no}:{stage}')
        if narrow:
            p = cached_path(narrow)
            b=cv.imdecode(np.frombuffer(p.read_bytes(),np.uint8),cv.IMREAD_COLOR)
            if stage=='1' or (no in [169,215,284,67,330] and stage=='4'):
                preview(f'n{no}.png', p, narrow)
            gray=cv.cvtColor(b,cv.COLOR_BGR2GRAY)
            kp,d=sift.detectAndCompute(gray[:263],None)
            if not kp:continue
            for k,v in zip(kp,d):
                if 5<k.pt[0]<143 and 6<k.pt[1]<248:
                    features.append(v.astype(np.uint8))
                    meta.append([no,int(stage),*k.pt,k.size])
    else:
        if int(stage)==no:preview(f'e{no}.png', face, path)
        ces.append((no,cv.resize(im,(75,34))))
np.savez_compressed(dst/'images.npz',ids=[n for n,x in faces],faces=np.array([x for n,x in faces],np.float32),ceids=[n for n,x in ces],ces=[x for n,x in ces])
if not features: raise ValueError('没有有效的编队识别特征')
np.savez_compressed(dst/'cards.npz',features=features,meta=np.array(meta,np.float32))
write(dst/'previews.json', previews)
print(len(faces),len(ces),len(features))
