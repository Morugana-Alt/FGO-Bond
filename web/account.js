// topLogin field mapping and decoding adapted from zaweze/fgo-tools
// server/routes/api.js and public/modules/utils.js (AGPL-3.0-or-later).
import {BOND_INITIAL_CAP_OVERRIDES,DEFAULT_BOND_INITIAL_CAP,MIN_COST_LIMIT} from './core/constants.js'
import {gachaData} from './chaldea.js'

const limit=64*1024*1024
const invalid='无法读取账号数据，请选择完整的 topLogin JSON 或 Base64 文件。'
const tooLarge='账号数据超过 64 MB，请检查文件。'
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>{
 if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+$/.test(v)))return null
 return Number.isSafeInteger(+v)&&+v>=min&&+v<=max?+v:null
}
async function unpack(bytes){
 const format=bytes[0]===31&&bytes[1]===139?'gzip':bytes[0]===120?'deflate':null
 if(!format)return new TextDecoder().decode(bytes).trim()
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))
 const chunks=[]
 let size=0
 for await(const part of stream){
   size+=part.length
   if(size>limit)throw Error(tooLarge)
   chunks.push(part)
 }
 return (await new Blob(chunks).text()).trim()
}
export async function readAccount(file,db){
 if(!file?.size)throw Error('账号文件为空。')
 if(file.size>limit)throw Error(tooLarge)
 let payload
 try{
   let text=await unpack(new Uint8Array(await file.arrayBuffer()))
   if(!text.startsWith('{')){
      if(text.includes('%'))text=decodeURIComponent(text).trim()
      const decoded=atob(text.replaceAll('-','+').replaceAll('_','/'))
      const bytes=new Uint8Array(decoded.length)
      for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i)
      text=await unpack(bytes)
   }
   payload=JSON.parse(text)
 }catch(e){throw Error(e.message===tooLarge?tooLarge:invalid)}
 const gacha=gachaData(payload,db)
 try{return {...summarize(payload,db),gacha}}
 catch(e){
   if(gacha)return {gacha,accountError:e.message}
   throw e
 }
}

// Return a whitelist of game values. No account identifiers, cookies or names.
function summarize(payload,db){
 const rows=payload?.cache?.replaced
 if(!Array.isArray(rows?.userSvtCollection))throw Error(invalid)
 const owned=new Map(),crowns=new Set(),byId=new Map(db.servants.map(u=>[u.id,u.no]))
 const grandData=Array.isArray(rows.userSvtGrand)
 if(grandData)for(const g of rows.userSvtGrand){
   if(integer(g?.grandSvt)===1)crowns.add(integer(g.svtId))
 }
 for(const r of rows.userSvtCollection){
   const id=integer(r?.svtId),no=byId.get(id)
   if(!no)continue
   const status=integer(r.status)
   if(status===null)throw Error('从者持有状态缺失，请检查文件。')
   if(status!==2)continue
   const rank=integer(r.friendshipRank,0,15),exceed=integer(r.friendshipExceedCount,0,15)
   if(rank===null||owned.has(no))throw Error('从者羁绊等级缺失、超出范围或记录重复。')
   const base=BOND_INITIAL_CAP_OVERRIDES[id]??DEFAULT_BOND_INITIAL_CAP
   const cap=rank>=15||rank>=base+(exceed??0)
   const item={rank,cap,points:integer(r.friendship)}
   if(grandData)item.crowned=crowns.has(id)
   owned.set(no,item)
 }
 if(!owned.size)throw Error('没有匹配到已持有的国服从者，未修改存档。')
 const info={owned,grandData}
 const time=integer(payload.cache.serverTime??payload.serverTime,1e9,1e14)
 if(time)info.time=time<1e12?time*1000:time
 const game=rows.userGame?.[0]
 info.limit=integer(game?.costMax,MIN_COST_LIMIT,300)
 info.max=integer(game?.actMax,2,300)
 // Count physical cards, never infer current inventory from unlocked portraits.
 if(Array.isArray(rows.userSvt)&&db.equipIds){
   info.storage=Array.isArray(rows.userSvtStorage)
   const cards=[...rows.userSvt,...(info.storage?rows.userSvtStorage:[])]
   const seen=new Set(),stock=Object.fromEntries(db.ces.map(c=>[c.no,[0,0]]))
   let count=0,valid=true
   for(const card of cards){
     const no=db.equipIds[integer(card?.svtId)]
     if(!no)continue
     if(card.id!=null){
       const key=String(card.id)
       if(seen.has(key))continue
       seen.add(key)
     }
     const c=db.ce[no],level=integer(card.limitCount,0,4)
     if(level===null&&c.low!==c.rate){valid=false;break}
     stock[no][Number(c.low!==c.rate&&level!==4)]++
     count++
   }
   if(count&&valid)info.stock=stock
 }
 return info
}

export function applyAccount(s,db,info,keys){
 const next={...s,ap:{...s.ap},imported:{...s.imported}}
 if(keys.includes('box')){
    next.imported.box=true
    next.box={}
    for(const {no} of db.servants){
       const prev=s.box[no]||{},entry=info.owned.get(no)
       const off=!entry||!!(prev.off&&!prev.missing)
       const cfg={...prev,off,missing:!entry}
       if(entry)Object.assign(cfg,entry)
       else Object.assign(cfg,{rank:0,cap:false,points:null,crowned:false})
       next.box[no]=cfg
    }
 }
 if(keys.includes('stock')&&info.stock){
   next.stock=info.stock
   next.imported.stock=true
 }
 if(keys.includes('limit')&&info.limit)next.limit=info.limit
 if(keys.includes('max')&&info.max)next.ap.max=info.max
 return next
}
