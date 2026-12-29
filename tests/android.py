"""Offline APK assets, Android profile and optional OCR checks in a temporary home."""
import json
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

root=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(root),str(root/'android/app/src/main/python')]
import mobile

apk=Path(sys.argv[1])
with ZipFile(apk) as bundle:
    names=bundle.namelist()
    assert not any(n.startswith(('assets/data/','assets/web/img/','assets/web/classes/')) for n in names)
    for abi in ('arm64-v8a','x86_64'):
        assert f'lib/{abi}/libchaquopy_java.so' in names
        assert f'assets/chaquopy/requirements-{abi}.imy' in names
    assert 'assets/web/android.css' in names
    worker=bundle.read('assets/web/worker.js')
    assert b'postMessage' in worker and b"from './engine.js'" not in worker

with tempfile.TemporaryDirectory() as temp:
    mobile.init(temp,apk)
    assert json.loads(mobile.resource('state'))=={}
    assert json.loads(mobile.resource('catalog.json'))['servants']
    assert mobile.resource('../profile.json') is None
    before={'slots':[{} for _ in range(6)],'limit':117}
    mobile.request('state',json.dumps(before))
    try:
        mobile.request('import-state','{"slots":[]}')
    except ValueError:
        pass
    else:
        raise AssertionError('Invalid profile accepted')
    after={**before,'limit':116}
    mobile.request('import-state',json.dumps(after))
    mobile.init(temp,apk)
    assert json.loads(mobile.resource('state'))==after
    assert json.loads((Path(temp)/'profile.before-import.json').read_bytes())==before
    if len(sys.argv)>2:
        with Path(sys.argv[2]).open('rb') as image:
            result=json.loads(mobile.recognize('result',image.fileno()))
        assert result['kind']=='result' and result['rows']
        assert all(row['base']>0 for row in result['rows'])

print('PASS: packaged assets, saved progress, import validation and backup')
