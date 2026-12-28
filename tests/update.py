"""Offline integration test. Reuses the public CN exports in tmp, never the user's profile."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import json,copy,tempfile
import update_cn as cn
import vision

root=cn.ROOT
source=root/'tmp'
data={f:cn.load(source/(key+'.json')) for f,key in zip(cn.FILES,['basic','svt','ce','evt'])}
db=cn.load(cn.WEB_CATALOG)
rebuilt,assets=cn.catalog(data,db)
assert rebuilt['servants']==db['servants']
assert rebuilt['ces']==db['ces']
assert rebuilt['equipIds']==db['equipIds']
assert assets==cn.load(root/'index'/'manifest.json')['assets']

# Give a copy of a servant and CE fresh numbers to exercise an incremental release.
unit=copy.deepcopy(next(x for x in data['nice_servant'] if x['collectionNo']==169))
unit['collectionNo']=777
unit['name']='Sample'
unit['extraAssets']['faces']['ascension']={k:v for k,v in unit['extraAssets']['faces']['ascension'].items() if k=='1'}
data['nice_servant'].append(unit)
ce=copy.deepcopy(next(x for x in data['nice_equip'] if x['collectionNo']==2124))
ce['collectionNo']=7999
ce['id']=99999990
ce['name']='Test CE'
for skill in ce['skills']:skill['functions'][0]['functvals']=[{'id':100,'name':'classSaber'}]
data['nice_equip'].append(ce)
cn.fetch=lambda tags,report:(data,{'test':'1'})
def fixture(url,image=False):
    assert image
    name=''.join(url.split('/')[-2:])
    return (source/('narrow' if 'NarrowFigure' in url else 'faces')/name).read_bytes(),None
cn.request=fixture
with tempfile.TemporaryDirectory(dir=source) as home:
    home=Path(home)
    def commit(slot):cn.write(home/'cn-active.json',dict(slot=slot))
    (home/'profile.json').write_bytes(b'{}')
    result=cn.update(home,lambda msg:None,commit)
    assert result==dict(changed=True,servants=449,ces=22)
    folder=cn.active(home)
    for img in ['s777.png','n777.png','e7999.png']:assert (folder/'img'/img).is_file()
    vision.set_index(folder)
    assert 777 in vision.bank('images')['ids'] and 7999 in vision.bank('images')['ceids']
    assert 777 in vision.bank('cards')['meta'][:,0]
    new=cn.load(cn.snapshot(home))
    assert new['equipIds']['99999990']==7999
    assert 7999 in next(s for s in new['servants'] if s['no']==2)['forms'][0]['hits']
    assert 7999 not in new['servants'][-1]['forms'][0]['hits']
    # Broken release and network errors never change the active slot.
    data['nice_servant'].pop()
    try:cn.update(home,lambda msg:None,commit)
    except ValueError:pass
    else:raise AssertionError('truncated update accepted')
    def fail(*args):raise OSError('offline')
    cn.fetch=fail
    try:cn.update(home,lambda msg:None,commit)
    except OSError:pass
    else:raise AssertionError('network failure ignored')
    assert cn.active(home)==folder and (home/'profile.json').read_bytes()==b'{}'
print('PASS: CN rebuild, incremental gallery, matching, version switching, rollback and profile preservation')
