"""Read-only mitmdump addon for a single, user-initiated CN data import."""
import asyncio, base64, json, os, re, time
from pathlib import Path
from urllib.parse import unquote_to_bytes, urlsplit, parse_qs

HOST=r'(?:le\d+|line\d+-s\d+)-(?:bili|ios|uo)-fate\.bilibiligame\.net'
MAX=64*1024*1024
FIELDS={
    'userGame':'costMax actMax',
    'userSvtCollection':'svtId status friendship friendshipRank friendshipExceedCount totalGetNum getNum',
    'userSvtGrand':'svtId grandSvt',
    'userSvt':'svtId limitCount treasureDeviceLv1',
    'userSvtStorage':'svtId limitCount treasureDeviceLv1',
    'userItem':'itemId num',
    'userShop':'shopId num createdAt updatedAt',
    'userGacha':'gachaId num createdAt freeDrawAt status',
}

def project(data):
    """No response headers, sign, login session, user IDs, names or free text."""
    if not any(r.get('nid')=='login' and str(r.get('resCode')) in ('00','0') for r in data.get('response',[])):
        raise ValueError('login')
    cache=data['cache']
    rows=cache['replaced']
    out={}
    card_id=0
    for key,names in FIELDS.items():
        if not isinstance(rows.get(key),list):continue
        keys=names.split()
        result=out[key]=[]
        source=rows[key]
        if key=='userGacha' and isinstance((cache.get('updated') or {}).get(key),list):
            source=source+cache['updated'][key]
        for row in source:
            if key=='userItem' and str(row.get('itemId'))!='17':continue
            entry={k:int(row[k]) for k in keys if k in row and re.fullmatch(r'-?\d{1,16}',str(row[k]))}
            if key in ('userSvt','userSvtStorage'):
                card_id+=1
                entry['id']=card_id
            result.append(entry)
    if not out.get('userSvtCollection'):raise ValueError('collection')
    clean={'replaced':out}
    if re.fullmatch(r'\d{9,14}',str(cache.get('serverTime'))):clean['serverTime']=int(cache['serverTime'])
    return {'response':[{'nid':'login','resCode':'00','success':{}}],'cache':clean}

def matches(req):
    if req.scheme!='https' or req.port!=443 or not re.fullmatch(HOST,req.host.lower()):return False
    path=urlsplit(req.path)
    return path.path.endswith('/ac.php') and parse_qs(path.query).get('_key')==['toplogin']

def decode(body):
    if not body or len(body)>MAX:raise ValueError('size')
    body=body.strip()
    if not body.startswith(b'{'):
        body=base64.b64decode(b''.join(unquote_to_bytes(body).split()),validate=True)
    return project(json.loads(body))

def response(flow):
    if not matches(flow.request) or flow.response.status_code!=200:return
    dest=folder/'snapshot.json'
    if dest.exists() or (folder/'stop').exists():return
    try:
        clean=decode(flow.response.content)
        part=folder/'snapshot.part'
        part.write_text(json.dumps(clean,separators=(',',':')),encoding='utf8')
        part.replace(dest)
    except Exception:
        (folder/'invalid').touch()

def game_connection(data):
    # Some clients close during TLS setup before a usable SNI is available.
    # Use only the destination of the explicit proxy tunnel as a fallback.
    server=data.context.server
    names=(data.conn.sni,server.sni,server.address[0] if server.address else None)
    return any(re.fullmatch(HOST,(name or '').lower()) for name in names)

def tls_failed_client(data):
    if game_connection(data):(folder/'client-tls').touch()

def tls_failed_server(data):
    if game_connection(data):(folder/'server-tls').touch()

async def expire():
    from mitmproxy import ctx
    end=time.monotonic()+240
    while time.monotonic()<end and folder.exists() and not (folder/'stop').exists():
        await asyncio.sleep(.25)
    ctx.master.shutdown()

def running():
    global folder,watcher
    folder=Path(os.environ['BOND_SESSION'])
    watcher=asyncio.create_task(expire())
    (folder/'ready').touch()
