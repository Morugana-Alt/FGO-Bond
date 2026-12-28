// Fields read by Chaldea's SniffGachaHistory. Do not copy login data or opaque strings.
function number(v){
 if(typeof v==='string'&&/^-?\d+$/.test(v))v=Number(v)
 return Number.isSafeInteger(v)?v:null
}
function pick(row,keys){
 const out={}
 for(const key of keys){
   const n=number(row[key])
   if(n!=null)out[key]=n
 }
 return out
}
export function gachaData(payload,db){
 const cache=payload.cache,rows=cache?.replaced
 const records=rows?.userGacha
 if(!Array.isArray(records)||!records.length)return null
 const pools=new Map()
 for(const list of [records,cache.updated?.userGacha]){
   if(!Array.isArray(list))continue
   for(const row of list){
     if(!row)return null
     const g=pick(row,['gachaId','num','createdAt','status','freeDrawAt'])
     if(!g.gachaId||!(g.num>=0))return null
     pools.set(g.gachaId,g)
   }
 }
 const out={userGame:[{name:'国服抽卡统计',appuid:''}],userGacha:[...pools.values()]}
 let id=0
 const servants=new Set(db.servants.map(u=>u.id))
 const list=key=>Array.isArray(rows[key])?rows[key].filter(Boolean):[]
 for(const key of ['userSvt','userSvtStorage']){
    out[key]=list(key).filter(r=>servants.has(+r.svtId)||number(r.treasureDeviceLv1)>0).map(r=>({id:++id,...pick(r,['svtId','treasureDeviceLv1'])}))
 }
 out.userSvtCollection=list('userSvtCollection').filter(r=>servants.has(+r.svtId)||number(r.totalGetNum)>0)
   .map(r=>pick(r,['svtId','status','getNum','totalGetNum']))
 out.userShop=list('userShop').map(r=>pick(r,['shopId','num','createdAt','updatedAt'])).filter(r=>r.shopId&&r.num>0)
 out.userItem=list('userItem').filter(r=>+r.itemId===17).map(r=>pick(r,['itemId','num']))
 const time=number(cache.serverTime)
 return {response:[{nid:'login',resCode:'00',success:{}}],cache:{
   ...(time>0?{serverTime:time>1e12?Math.floor(time/1000):time}:{}),replaced:out}}
}
