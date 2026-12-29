"""Incremental Atlas Academy CN snapshots. No credentials or account data are sent."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import urlopen, Request
from http.client import HTTPException
import json, re, time, gzip, hashlib, threading

ROOT=Path(__file__).resolve().parent
BASE='https://api.atlasacademy.io/export/CN/'
STATIC='https://static.atlasacademy.io/CN/'
FILES=('basic_servant','nice_servant','nice_equip','nice_event')
FAMILIES={'英灵逢魔':1973,'英灵肖像':99,'英灵极点':2512}

def load(path):
    return json.loads(path.read_bytes())

def write(path,obj):
    temp=path.with_suffix('.part')
    temp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    temp.replace(path)

downloads=threading.BoundedSemaphore(4)

def preview(home,previews,name):
    info=previews.get(name)
    if not info or not info['url'].startswith((STATIC,'https://media.fgo.wiki/')):
        return None
    target=home/'art'/(info['sha256']+'.png')
    try:
        with downloads:
            if target.is_file():return target.read_bytes()
            req=Request(info['url'],headers={'User-Agent':'FGO-Bond-CN/1.1'})
            with urlopen(req,timeout=6) as response:
                raw=response.read(4_000_001)
            if len(raw)>4_000_000 or hashlib.sha256(raw).hexdigest()!=info['sha256']:
                return None
            target.parent.mkdir(exist_ok=True)
            part=target.with_suffix(f'.{threading.get_ident()}.part')
            part.write_bytes(raw)
            part.replace(target)
            return raw
    except (OSError,HTTPException):
        return None

def request(url,method='GET',image=False):
    # Only fixed CN export names and narrowly validated Atlas image paths are used.
    headers={'User-Agent':'FGO-Bond-CN/1.1','Accept-Encoding':'identity' if method=='HEAD' else 'gzip'}
    limit=4_000_000 if image else 160_000_000
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers=headers,method=method),timeout=30) as response:
                tag=(response.headers.get('ETag') or '').replace('-gzip"','"')
                if method=='HEAD':return tag
                raw=response.read(limit+1)
                if response.headers.get('Content-Encoding')=='gzip':raw=gzip.decompress(raw)
                if not 0<len(raw)<=limit:raise ValueError('资料文件大小异常')
                return raw,tag
        except OSError:
            if attempt==2:raise
            time.sleep(1+attempt)

def names(items):
    return [v['name'] for v in items if v.get('name')]

# Same battle-form grouping as fgo-tools' buildServantForms, without a Node dependency.
def forms(basic,s,targets):
    extra=s.get('ascensionAdd',{})
    def additions(key):
        return tuple(extra.get(field,{}).get(key,{}) for field in ('individuality','attribute','overwriteCost'))
    permanent=set(names(basic['traits']))
    for item in s.get('traitAdd',[]):
        if item.get('eventId')==0 and (not item.get('endedAt') or item['endedAt']>=time.time()):
            permanent.update(names(item['trait']))
    seen=set()
    result=[]
    def add(k,n,traits,attr,price):
        ts=permanent.union(names(traits))
        if attr in ('human','sky','star','earth','beast'):
            ts.difference_update({'attributeHuman','attributeSky','attributeStar','attributeEarth','attributeBeast'})
            ts.add('attribute'+attr.title())
        signature=(price,frozenset(ts))
        if signature in seen:return
        seen.add(signature)
        def matches(t):
            if t['name']=='unknown':return t['id']==s['id']
            if t['name'].startswith('class') and t['name'][5:].lower()==s['className'].lower():return True
            return t['name'] in ts
        hits=sorted(no for no,groups in targets.items() if any(all(map(matches,g)) for g in groups))
        result.append(dict(k=k,n=n,c=price,hits=hits))
    traits,attrs,cost=additions('ascension')
    for stages,title in [(('0',),'第一阶段'),(('1','2'),'第二阶段'),(('3','4'),'第三阶段')]:
        i=next((i for i in stages if i in traits or i in attrs or i in cost),stages[0])
        add('asc'+i,title,traits.get(i,[]),attrs.get(i),cost.get(i,s['cost']))
    traits,attrs,cost=additions('costume')
    for key in sorted(traits,key=int):
        info=basic.get('costume',{}).get(key,{})
        add('cos:'+key,info.get('shortName','').strip() or '灵衣',traits[key],attrs.get(key),cost.get(str(info.get('id')),s['cost']))
    return result

def catalog(data,old):
    basic={s['id']:s for s in data['basic_servant']}
    targets={};ces=[];servants=[];assets={};events=[];equipIds={}
    known={c['no']:c for c in old['ces']}
    def image(key,url):
        if not url.startswith(STATIC):raise ValueError('图片来源异常')
        path=url[len(STATIC):]
        if not re.fullmatch(r'(?:Faces|EquipFaces|NarrowFigure)/(?:[0-9]+/)?[0-9a-zA-Z_@-]+\.png',path):
            raise ValueError('图鉴地址格式有变')
        assets[key]=path
    for c in data['nice_equip']:
        name=c['name'].split('：')[0]
        idx=c['collectionNo'];no=FAMILIES.get(name,idx)
        skills=[f for a in c['skills'] if '活动限定' not in a.get('detail','') for f in a['functions']
                if f['funcType']=='servantFriendshipUp' and (f['funcTargetType']=='ptFull' or name in FAMILIES)
                and f['svals'] and not f['svals'][0].get('EventId')]
        if not skills:continue
        equipIds[str(c['id'])]=no
        image(f'e:{no}:{idx}',next(iter(c['extraAssets']['equipFace']['equip'].values())))
        if no!=idx:continue
        def rate(f):return f['svals'][0].get('RateCount',0)/10
        def support(f):return (f.get('followerVals') or [{}])[0].get('RateCount',rate(f)*10)/10
        low,maxed=min(skills,key=rate),max(skills,key=rate)
        groups=maxed.get('script',{}).get('overwriteTvals') or [[v] for v in maxed.get('functvals',[])]
        direct=maxed['svals'][0].get('AddCount',0)
        if not rate(maxed) and not direct:raise ValueError(f'未识别礼装效果 {name}')
        if groups:
            if not all(groups):raise ValueError('缺少礼装条件')
            targets[no]=groups
        cond=re.findall('〔([^〕]+)〕',c['skills'][0].get('detail',''))
        desc=known.get(no,{}).get('desc') or ('或'.join(cond) or '特性限定' if groups else '全体')
        ce=dict(no=no,name=name,cost=c['cost'],desc=desc,trait=bool(groups),low=rate(low),rate=rate(maxed),direct=direct)
        if support(maxed)!=rate(maxed) or support(low)!=rate(low):
            ce.update(support=support(maxed),supportLow=support(low))
        ces.append(ce)
    for s in data['nice_servant']:
        no=s['collectionNo']
        if not no or s['type']=='enemyCollectionDetail' or 'onlyUseForNpc' in s['flags']:continue
        servants.append(dict(no=no,id=s['id'],name=s['name'],cls=s['className'],rarity=s['rarity'],forms=forms(basic[s['id']],s,targets)))
        for kind in ('ascension','costume'):
            for idx,url in s['extraAssets']['faces'].get(kind,{}).items():
                image(f's:{no}:{idx}',url)
                narrow=s['extraAssets']['narrowFigure'].get(kind,{}).get(idx)
                if narrow:image(f'n:{no}:{idx}',narrow)
    ids={s['id']:s['no'] for s in servants}
    for e in data['nice_event']:
        if e['startedAt']<=1704038400:continue
        bonus={}
        for campaign in e['campaigns']:
            if campaign['target'] not in ('friendship','questFriendship'):continue
            for uid in campaign.get('targetIds',[]):
                if uid in ids:
                    no=ids[uid];v=campaign['value']
                    bonus[no]=bonus.get(no,0)+((v-1000)/10 if campaign['calcType']=='multiplication' else v)
        if bonus:events.append(dict(id=e['id'],name=e['name'],date=str(datetime.fromtimestamp(e['startedAt'],timezone(timedelta(hours=8))).date()),bonus=bonus))
    servants.sort(key=lambda s:s['no'])
    ces.sort(key=lambda c:(-c['rate'],c['no']))
    events.sort(key=lambda e:e['date'],reverse=True)
    db=dict(servants=servants,ces=ces,events=events,equipIds=equipIds)
    if set(equipIds.values())!={c['no'] for c in ces} or any(equipIds.get(k)!=v for k,v in old.get('equipIds',{}).items()):
        raise ValueError('礼装账号编号缺失或冲突')
    for name in ['servants','ces']:
        entries={r['no']:r for r in db[name]}
        if len(entries)!=len(db[name]) or any(r['no'] not in entries or entries[r['no']].get('id')!=r.get('id') for r in old[name]):
            raise ValueError('国服图鉴有缺失或编号冲突')
        for item in entries.values():
            if not re.fullmatch(r'[^<>]{1,160}',item['name']) or not 0<item['no']<10000:raise ValueError('名称或编号异常')
            no=item['no']
            if name=='servants' and not (f's:{no}:1' in assets and f'n:{no}:1' in assets and item['forms']):
                raise ValueError('从者形态或图片不完整')
    return db,assets

def active(home):
    flag=home/'cn-active.json'
    return home/load(flag)['slot'] if flag.exists() else ROOT/'index'

def snapshot(home):
    folder=active(home)
    return WEB_CATALOG if folder==ROOT/'index' else folder/'catalog.json'

WEB_CATALOG=ROOT/'web'/'catalog.json'

def changes(folder,dest,manifest,assets,report):
    """Keep bundled images immutable. Reuse the previous OCR bank plus new samples."""
    from vision import signature
    import cv2 as cv, numpy as np
    src=folder/'img'
    destimg=dest/'img'
    destimg.mkdir(exist_ok=True)
    if src.is_dir():
        for old in src.glob('*.png'):
            (destimg/old.name).write_bytes(old.read_bytes())
    changed=[(k,v) for k,v in assets.items() if manifest['assets'].get(k)!=v]
    faces=[];ces=[];meta=[];features=[]
    sift=cv.SIFT_create(nfeatures=75,contrastThreshold=.025)
    def download(item):
        key,path=item
        raw,_=request(STATIC+path,image=True)
        if not raw.startswith(b'\x89PNG'):raise ValueError('图片下载不完整')
        im=cv.imdecode(np.frombuffer(raw,np.uint8),cv.IMREAD_COLOR)
        if im is None or not (32<=min(im.shape[:2])<=max(im.shape[:2])<=2048):raise ValueError('图像规格异常')
        return key,raw,im
    with ThreadPoolExecutor(5) as pool:
        for i,(key,raw,im) in enumerate(pool.map(download,changed)):
            report(f'更新识别图库 {i+1} / {len(changed)}')
            kind,no,idx=key.split(':');no=int(no);idx=int(idx)
            if idx==(no if kind=='e' else 4 if no in (169,215,284,67,330) else 1):
                (destimg/f'{kind}{no}.png').write_bytes(raw)
            if kind=='s':faces.append((no,signature(im)))
            if kind=='e':ces.append((no,cv.resize(im,(75,34))))
            if kind=='n':
                kp,ds=sift.detectAndCompute(cv.cvtColor(im,cv.COLOR_BGR2GRAY)[:263],None)
                if not kp:raise ValueError('编队图缺少可用特征')
                for k,v in zip(kp,ds):
                    if 5<k.pt[0]<143 and 6<k.pt[1]<248:
                        features.append(v.astype(np.uint8))
                        meta.append([no,idx,*k.pt,k.size])
    report('校验离线图鉴和识别索引')
    for name,attrs in [('images',dict(ids=[n for n,x in faces],faces=[x for n,x in faces],ceids=[n for n,x in ces],ces=[x for n,x in ces])),
                       ('cards',dict(features=features,meta=meta))]:
        with np.load(folder/(name+'.npz'),allow_pickle=False) as base:
            if any(len(v) for v in attrs.values()):
                merged={}
                for k,extra in attrs.items():
                    v=base[k]
                    merged[k]=np.concatenate([v,np.asarray(extra,dtype=v.dtype)]) if len(extra) else v
                np.savez_compressed(dest/(name+'.npz'),**merged)
            else:
                (dest/(name+'.npz')).write_bytes((folder/(name+'.npz')).read_bytes())
        with np.load(dest/(name+'.npz'),allow_pickle=False) as check:
            if name=='cards':
                if len(check['features'])!=len(check['meta']):raise ValueError('编队索引损坏')
            elif len(check['ids'])!=len(check['faces']) or len(check['ceids'])!=len(check['ces']):
                raise ValueError('头像索引损坏')

def fetch(tags,report):
    def url(f):return BASE+f+'.json'
    report('正在检查 Atlas Academy 国服版本')
    with ThreadPoolExecutor(4) as pool:
        remote=dict(zip(FILES,pool.map(lambda f:request(url(f),'HEAD'),FILES)))
        if all(remote.values()) and remote==tags:return None
        report('正在下载国服从者、礼装与加成数据')
        records={};newtags={}
        for f,(raw,tag) in zip(FILES,pool.map(lambda f:request(url(f)),FILES)):
            if tag and remote[f] and tag!=remote[f]:raise ValueError('资料源正在切换版本，请稍后重试')
            records[f]=json.loads(raw)
            if not isinstance(records[f],list) or not records[f]:raise ValueError('国服资料格式异常')
            newtags[f]=tag
        return records,newtags

def update(home,report,commit):
    folder=active(home)
    manifest=load(folder/'manifest.json')
    latest=fetch(manifest['tags'],report)
    if latest is None:return dict(changed=False)
    report('核对从者、战斗形态和礼装条件')
    records,tags=latest
    old=load(snapshot(home))
    db,assets=catalog(records,old)
    del records,latest
    # Stage in the other slot. Only the small pointer is changed on commit.
    dest=home/('cn-b' if folder.name=='cn-a' else 'cn-a')
    dest.mkdir(parents=True,exist_ok=True)
    changes(folder,dest,manifest,assets,report)
    db['date']=datetime.now(timezone(timedelta(hours=8))).strftime('%Y.%m.%d')
    write(dest/'manifest.json',dict(assets=assets,tags=tags))
    write(dest/'catalog.json',db)
    commit(dest.name)
    return dict(changed=True,servants=len(db['servants']),ces=len(db['ces']))
