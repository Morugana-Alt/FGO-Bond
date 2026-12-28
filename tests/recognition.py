"""Pass a local 1920x1080 result screenshot as the only argument."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import vision as v
import numpy as np
c=v.cv
im=c.imdecode(np.frombuffer(Path(sys.argv[1]).read_bytes(),np.uint8),c.IMREAD_COLOR)
# Use the caller's local result as a baseline without committing any player data.
baseline=v.recognize(Path(sys.argv[1]).read_bytes(),'result')
expected=[(d['no'],d['base'],d['bonus'],d['remain']) for d in baseline]
assert expected and all(x[1] > 0 for x in expected)
errors=[]
for w in [960,1080,1280,1366,1600,1920,2560]:
    pic=c.resize(im,(w,round(w*9/16)),interpolation=c.INTER_AREA)
    for ext in ['.png','.jpg']:
        r=v.recognize(c.imencode(ext,pic,[c.IMWRITE_JPEG_QUALITY,85] if ext=='.jpg' else [])[1],'result')
        read=[(d['no'],d['base'],d['bonus'],d['remain']) for d in r]
        print(w,ext,'OK' if read==expected else 'mismatch')
        if read!=expected:errors.append((w,ext))
# A layout fixture made of the six catalog thumbnails at a different scale.
panel=np.zeros((900,1600,3),np.uint8)
cards=list(zip([169,215,284,67,330,37],[2124,910,330,99,2052,2233]))
for j,(n,ce) in enumerate(cards):
    x=36+j*250
    panel[160:610,x:x+178]=c.resize(c.imread('web/img/n%d.png'%n),(178,450))
    panel[525:606,x:x+178]=c.resize(c.imread('web/img/e%d.png'%ce),(178,81))
r=v.read_party(panel)
assert [(d['no'],d['ce']) for d in r]==cards,r
print('Party fixture OK')
assert not errors,errors
