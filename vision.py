"""Offline screenshot analysis. Never logs screenshots or trusts OCR as account state."""
from pathlib import Path
import cv2 as cv, numpy as np
from functools import lru_cache
from collections import defaultdict

DATA=Path(__file__).parent/'index'
CURRENT=DATA
def set_index(folder):
    global CURRENT
    if folder==CURRENT:return
    CURRENT=folder
    bank.cache_clear()
    matcher.cache_clear()
cv.setNumThreads(3)

def components(m):
    return sorted([list(map(int,b[:4])) for b in cv.connectedComponentsWithStats(m)[2][1:] if b[4]>12])

def glyph(mask,box):
    x,y,w,h=box
    a=cv.resize(mask[y:y+h,x:x+w],(20,32),interpolation=cv.INTER_AREA)
    return (a.ravel()/255.).astype(np.float32)

def signature(im):
    patch=cv.resize(im,(128,128),interpolation=cv.INTER_AREA)[29:104,14:114]
    return cv.resize(patch,(16,12),interpolation=cv.INTER_AREA).astype(np.float32)

@lru_cache
def bank(key):
    with np.load((DATA if key=='digits' else CURRENT)/(key+'.npz'),allow_pickle=False) as data:return dict(data)

def portrait(im,x,y):
    b=bank('images')
    crop=im[y-380:y-134,max(0,x-123):x+123]
    if not crop.size:return 0,False
    dif=np.abs(b['faces']-signature(crop)).mean(axis=(1,2,3))
    j=dif.argmin()
    return (int(b['ids'][j]) if dif[j]<34 else 0),bool(dif[j]<23)

def read_line(mask,numeric=False):
    b=bank('digits')
    out=[]
    for r in components(mask):
        x,y,w,h=r
        # Thin opening brackets can touch the preceding digit after resampling.
        if numeric and 40<=h<=47 and 21<=w<=36:
            cut=mask[y:y+h,x:x+w-9]
            u,t,w,h=cv.boundingRect(cut)
            r=x+u,y+t,w,h
        # Parentheses are tall and narrow. JPEG blur can shorten them by 3 px.
        if 30<=h<=41 and 10<=w<40:
            ds=np.abs(b['values']-glyph(mask,r)).mean(axis=1)
            if numeric:ds[b['labels']>'9']=2
            j=ds.argmin()
            out.append((x,str(b['labels'][j]),float(ds[j]),w))
        elif 19<h<31 and 13<w<31:out.append((x,'+',0.,w))
        elif w>36 and h>30:out.append((x,'?',1.,w))
    return out

def parse(im):
    # Use the distinctive NEXT labels to split columns, including on short parties.
    scale=1080/im.shape[0]
    im=cv.resize(im,None,fx=scale,fy=scale,interpolation=cv.INTER_CUBIC)
    hsv=cv.cvtColor(im[700:875],cv.COLOR_BGR2HSV)
    options=[]
    for val in (170,185,152,193,165,177,202,135,110):
        mask=cv.inRange(hsv,(11,128,val),(32,255,255))
        rows=np.count_nonzero(mask,axis=1)
        lines=np.flatnonzero(rows>max(5,rows.max()*.1))
        groups=[z for z in np.split(lines,np.where(np.diff(lines)>4)[0]+1) if len(z)>=19]
        if len(groups)<2:continue
        y=int(groups[-1][-1])-41
        if y<53:continue
        bottom=read_line(mask[y:y+52])
        top=read_line(mask[y-60:y-8],True)
        text=''.join(a[1] for a in bottom)
        starts=[j for j in range(len(text)) if text.startswith('NEXT',j)]
        data=[];quality=0
        for j,k in zip(starts,starts[1:]+[len(bottom)]):
            part=bottom[j:k]
            mid=(part[0][0]+part[-1][0]+part[-1][3])//2
            line=[p for p in top if mid-162<=p[0]<mid+155]
            if not line or line[0][1]!='+':continue
            t=''.join(a[1] for a in line)[1:].split('+')
            nextval=text[j+4:k]
            if not nextval.isdigit() or len(nextval)>8:continue
            if not all(x.isdigit() and len(x)<=6 for x in t) or len(t)>2:continue
            err=max(p[2] for p in part+line)
            if err>.23:continue
            quality+=1-err
            data.append((mid,y+700,int(t[0]),int(t[1]) if len(t)>1 else 0,int(nextval),err))
        if data:options.append((quality,data))
    if not options:raise ValueError('未找到完整的羁绊数字和 NEXT 行。请使用结算动画结束后的全屏截图，或手动填写。')
    result=[]
    columns=[]
    for _,items in options:
        for rec in items:
            group=next((g for g in columns if abs(g[0][0]-rec[0])<70),None)
            if group is None:columns.append([rec])
            else:group.append(rec)
    # The common quest reward helps pick among conflicting threshold readings.
    # Never synthesize digits absent from this column.
    for group in sorted(columns,key=lambda g:g[0][0]):
        def penalty(v):
            consensus=sum(any(r[2]==v[2] for r in g) for g in columns)
            return v[-1]-.04*sum(r[2:5]==v[2:5] for r in group)-.1*consensus
        x,y,base,bonus,remain,err=min(group,key=penalty)
        no,ok=portrait(im,x,y-60)
        result.append(dict(no=no,base=base,bonus=bonus,remain=remain,check=not ok or err>.12 or len(group)<2))
    if len({r['base'] for r in result})>1:
        for r in result:r['check']=True
    return result

@lru_cache
def matcher():
    idx=bank('cards')
    engine=cv.FlannBasedMatcher(dict(algorithm=1,trees=4),dict(checks=40))
    engine.add([idx['features'].astype(np.float32)])
    engine.train()
    return engine

def read_party(im):
    # Scale invariant matches vote for an origin and size for each narrow card.
    ratio=900/im.shape[0]
    im=cv.resize(im,None,fx=ratio,fy=ratio)
    gray=cv.cvtColor(im,cv.COLOR_BGR2GRAY)
    kp,desc=cv.SIFT_create(nfeatures=5000,contrastThreshold=.025).detectAndCompute(gray,None)
    if desc is None:raise ValueError('未找到编队卡面。')
    meta=bank('cards')['meta']
    votes=defaultdict(list)
    for matches in matcher().knnMatch(desc,k=5):
        if not matches:continue
        m=matches[0]
        no,idx,x,y,z=meta[m.trainIdx]
        other=next((a.distance for a in matches if meta[a.trainIdx,0]!=no),360)
        if m.distance>min(285,other*.81):continue
        k=kp[m.queryIdx];r=k.size/z
        if .56<r<2.25:
            votes[(int(no),int(idx))].append((k.pt[0]-x*r,k.pt[1]-y*r,r,k.pt[0]))
    groups=[]
    for (no,idx),points in votes.items():
        if len(points)<4:continue
        p=np.asarray(points)
        for _ in range(2):
            if len(p)<4:break
            a=np.abs(p[:,None,:3]-p[None,:,:3])
            agree=(a<[28,40,.23]).all(axis=2)
            keep=agree[agree.sum(axis=1).argmax()]
            if keep.sum()<4:break
            x,y,r,_=np.median(p[keep],axis=0)
            if -65<y<420:groups.append((int(keep.sum()),float(x+74*r),float(y),float(r),no))
            p=p[~keep]
    cards=[]
    for n,x,y,r,no in sorted(groups,reverse=True):
        if any(abs(x-c[1])<104*r for c in cards):continue
        if cards and (abs(y-cards[0][2])>80 or abs(r-cards[0][3])>.33):continue
        cards.append((n,x,y,r,no))
        if len(cards)==6:break
    if not cards:raise ValueError('没找到清晰的编队卡面。请使用游戏内横屏编队截图，或点击空位选人。')
    b=bank('images')
    results=[]
    for n,x,y,r,no in sorted(cards,key=lambda t:t[1]):
        # The CE can overlay the lower part of the card, depending on UI version.
        patch=im[max(0,int(y+210*r)):int(y+486*r),max(0,int(x-98*r)):int(x+98*r)]
        best=(.64,0)
        if patch.size:
            patch=cv.resize(patch,(98,138),interpolation=cv.INTER_AREA)
            for w in [60,72,78,86]:
                reg=cv.resize(patch,None,fx=75/w,fy=75/w)
                for ce,t in zip(b['ceids'],b['ces']):
                    v=cv.minMaxLoc(cv.matchTemplate(reg,t,cv.TM_CCOEFF_NORMED))[1]
                    if v>best[0]:best=(v,int(ce))
        results.append(dict(no=no,ce=best[1],check=n<10,x=round(x/im.shape[1],3)))
    return results

def recognize(raw,mode):
    pic=cv.imdecode(np.frombuffer(raw,np.uint8),cv.IMREAD_COLOR)
    if pic is None or pic.shape[0]<300 or not 1.1<pic.shape[1]/pic.shape[0]<3:
        raise ValueError('请使用清晰的横屏游戏截图。')
    return parse(pic) if mode=='result' else read_party(pic)
