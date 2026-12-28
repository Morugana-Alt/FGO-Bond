import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gzipSync,deflateSync} from 'node:zlib'
import {init,initial,migrate,inventory,unit,solve} from '../web/engine.js'
import {readAccount,applyAccount} from '../web/account.js'
const db=init(JSON.parse(readFileSync(new URL('../web/catalog.json',import.meta.url))))
const rows={
 userGame:[{userId:'private',name:'private',costMax:'116',actMax:142}],
 userSvtCollection:[
   {svtId:800100,status:'2',friendshipRank:'5',friendshipExceedCount:0},
   {svtId:'503000',status:2,friendshipRank:10,friendship:1680500,friendshipExceedCount:'1'},
   {svtId:503900,status:2,friendshipRank:15,friendshipExceedCount:'5'},
   {svtId:504500,status:2,friendshipRank:10},
   {svtId:501700,status:1,friendshipRank:0},
   {svtId:10000000,status:2}
 ],
 userSvtGrand:[{svtId:503000,grandSvt:'1'},{svtId:'503900',grandSvt:0}],
 userSvt:[{id:1,svtId:'9403520',limitCount:'4'},{id:2,svtId:9400970},{id:3,svtId:9400980}],
 userSvtStorage:[{id:'1',svtId:9403520,limitCount:4},{id:5,svtId:9403520,limitCount:2}],
 userItem:[{itemId:100,num:0},{itemId:'102',num:'48'},{itemId:104,num:3}]
}
const data=r=>JSON.stringify({cache:{replaced:r,serverTime:1798000000},secret:'private'})
const raw=Buffer.from(data(rows)),read=x=>readAccount(new Blob([x]),db)
const info=await read(raw)
for(const x of [raw.toString('base64'),raw.toString('base64url'),gzipSync(raw),gzipSync(raw).toString('base64'),encodeURIComponent(deflateSync(raw).toString('base64'))]){
 assert.deepEqual(await read(x),info)
}
for(const x of ['', '%%%','{}',data({}),data({userSvtCollection:[]}),data({userSvtCollection:[{svtId:800100,status:2,friendshipRank:-1}]})]){
 await assert.rejects(read(x))
}
const s=initial()
s.box[1]={off:true,form:2,bonus:30}
s.box[169]={off:true,missing:true}
assert.equal('apples' in info,false)
s.rows=[{no:169,remain:123}]
const original=structuredClone(s)
const after=applyAccount(s,db,info,['limit','max','box','stock'])
assert.deepEqual(s,original)
assert.deepEqual(after.slots,s.slots)
assert.deepEqual(after.rows,s.rows)
assert.equal(after.limit,116)
assert.equal(after.ap.max,142)
assert.equal('stock' in after.ap,false)
assert.deepEqual(after.stock[910],[1,1])
assert.deepEqual(after.stock[99],[2,0])
assert.deepEqual(after.stock[330],[0,0])
assert.equal(unit(db,after,1).cap,true)
assert.equal(after.box[1].off,true)
assert.equal(after.box[1].form,2)
assert.equal(after.box[1].bonus,30)
assert.equal(after.box[169].crowned,true)
assert.equal(after.box[169].points,1680500)
assert.equal(after.box[169].off,false)
assert.equal(unit(db,after,169).cap,false)
assert.equal(unit(db,after,215).provider,true)
assert.equal(unit(db,after,284).cap,true)
assert.equal(after.box[67].missing,true)
assert.ok(!JSON.stringify(after).includes('private'))
assert.ok(solve(db,after,false)[0].slots.every(a=>a.sup||!a.no||[169,215,284].includes(a.no)))
assert.deepEqual(applyAccount(s,db,info,['max']).stock,s.stock)
const partial=await read(data({userSvtCollection:rows.userSvtCollection}))
const again=applyAccount(after,db,partial,['box','stock','max'])
assert.deepEqual(again.stock,after.stock)
assert.equal(again.box[169].crowned,true)
assert.equal(again.ap.max,142)
again.ap.stock=[6,8,3,5]
assert.equal(migrate(again,{servants:[{no:999}]}).box[999].missing,true)
assert.equal('stock' in again.ap,false)
assert.deepEqual(again.stock,after.stock)
assert.deepEqual(inventory(again,{no:888}),[0,0])
const exportRows={...rows,
 userSvtCollection:[{...rows.userSvtCollection[1],totalGetNum:3,userId:12345}],
 userGacha:[{userId:12345,gachaId:'50101',num:'22',createdAt:1722222222,usk:'private'}],
 userItem:[{itemId:17,num:2},{itemId:100,num:100}],
 userShop:[{shopId:4000111,num:1,userId:12345}],
 userSvt:[{id:12345,svtId:503000,treasureDeviceLv1:2}],
 userSvtStorage:[{id:23456,svtId:503000,treasureDeviceLv1:1}]}
const source=JSON.parse(data(exportRows))
source.cache.updated={userGacha:[{gachaId:50101,num:33,createdAt:1722222222}]}
const snapshot=await read(JSON.stringify(source))
const out=snapshot.gacha.cache.replaced
assert.equal(snapshot.gacha.response[0].nid,'login')
assert.equal(snapshot.gacha.response[0].resCode,'00')
assert.deepEqual(out.userGacha,[{gachaId:50101,num:33,createdAt:1722222222}])
assert.deepEqual(out.userItem,[{itemId:17,num:2}])
assert.equal(out.userSvt[0].treasureDeviceLv1+out.userSvtStorage[0].treasureDeviceLv1,3)
assert.equal(out.userSvtCollection[0].totalGetNum,3)
assert(!/12345|23456|private|usk|friendship|userId/.test(JSON.stringify(out)))
assert(!(JSON.stringify(applyAccount(s,db,snapshot,['box'])).includes('userGacha')))
assert.ok((await read(data({...exportRows,userSvtCollection:[{svtId:503000,status:2}]}))).accountError)
assert.equal((await read(data({...exportRows,userGacha:[{gachaId:2,num:-1}]}))).gacha,null)
console.log('PASS: topLogin input formats, validation, privacy, inventory, rank caps, locks, solver and partial updates')
