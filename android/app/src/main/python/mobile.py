"""Android storage and screenshot adapter. Writes run on one worker."""
import json
import os
from pathlib import Path
from zipfile import ZipFile
import update_cn as cn

os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OPENCV_IO_MAX_IMAGE_PIXELS']='20000000'
status=''

def init(directory,apk):
    global home,previews,profile
    home=Path(directory)
    profile=home/'profile.json'
    cn.ROOT=home/'bundled'
    cn.WEB_CATALOG=cn.ROOT/'web'/'catalog.json'
    # NumPy needs seekable files. Only replace a bank if the APK changed it.
    with ZipFile(apk) as bundle:
        for name in ['web/catalog.json','index/manifest.json','index/previews.json',
                     'index/images.npz','index/cards.npz','index/digits.npz']:
            item=bundle.getinfo('assets/'+name)
            path=cn.ROOT/name
            stamp=path.with_suffix('.crc')
            if path.is_file() and stamp.exists() and stamp.read_text()==str(item.CRC):
                continue
            path.parent.mkdir(parents=True,exist_ok=True)
            tmp=path.with_suffix('.part')
            tmp.write_bytes(bundle.read(item))
            tmp.replace(path)
            stamp.write_text(str(item.CRC))
    previews=cn.load(cn.ROOT/'index'/'previews.json')

def resource(name):
    if name=='catalog.json':return cn.snapshot(home).read_bytes()
    if name=='state':return profile.read_bytes() if profile.exists() else b'{}'
    if name=='sync-status':return json.dumps({'message':status}).encode()
    if name.startswith('img/'):
        other=cn.active(home)/'img'/Path(name).name
        if other.is_file():return other.read_bytes()
    return cn.preview(home,previews,name)

def report(message):
    global status
    status=message

def request(action,body):
    if action in ('state','import-state'):
        data=json.loads(body)
        if not isinstance(data,dict) or len(data.get('slots',[]))!=6:
            raise ValueError('存档格式异常')
        if action=='import-state' and profile.exists():
            cn.write(home/'profile.before-import.json',cn.load(profile))
        cn.write(profile,data)
        return '{}'
    if action=='sync':
        try:
            def commit(slot):
                cn.write(home/'cn-active.json',{'slot':slot})
            return json.dumps(cn.update(home,report,commit))
        except OSError:
            return json.dumps({'error':'无法更新国服资料，请检查网络和可用空间。已保留原数据。'})
        except Exception:
            return json.dumps({'error':'新数据校验未通过，已保留原数据。'})
        finally:
            report('')
    raise ValueError('未知请求')

def recognize(mode,fd):
    with open(fd,'rb',closefd=False) as stream:
        raw=stream.read(25*1024*1024+1)
    if len(raw)>25*1024*1024:
        return json.dumps({'error':'请使用 25 MB 以内的截图'})
    import vision
    vision.DATA=cn.ROOT/'index'
    vision.set_index(cn.active(home))
    try:
        rows=vision.recognize(raw,mode)
    except ValueError as e:
        return json.dumps({'error':str(e)})
    return json.dumps({'kind':mode,'rows':rows})
