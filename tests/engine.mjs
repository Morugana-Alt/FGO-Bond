import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {init,initial,solve,evaluate,unit,migrate} from '../web/engine.js'
import {budget,estimate} from '../web/budget.js'
const db=init(JSON.parse(readFileSync(new URL('../web/catalog.json',import.meta.url))))
const s=initial()
assert.equal(db.servants.length,448)
assert.equal(db.ces.length,21)
const v=evaluate(db,s)
assert.deepEqual(v.details.filter(Boolean).map(t=>t.gain),[10874,9734,9734,9071,9071])
assert.equal(v.total,48484)
const plan=solve(db,s,true)
assert.equal(plan.length,5)
assert.equal(plan[0].total,49335)
for(const r of plan){
  const ev=evaluate(db,{...s,slots:r.slots})
  assert.equal(ev.cost,r.cost)
  assert.equal(ev.total,r.total)
  assert.ok(r.cost<=117)
}
assert.deepEqual([1000000,90000,880000,41000,54000].map((remain,i)=>estimate({base:v.details[i].gain,bonus:0,remain},s.ap).runs),[92,10,91,5,6])
assert.deepEqual(budget(92,s.ap).counts,[26,52,92,368])
const okita={base:5436,bonus:4398,remain:14500}
const savedAP={...s.ap,doubled:false,pots:2}
const withoutTea=estimate(okita,savedAP)
assert.deepEqual(withoutTea,{gain:9834,runs:2,tea:0})
assert.equal(budget(withoutTea.runs,savedAP).total,80)
assert.deepEqual(estimate(okita,{...savedAP,doubled:true}),{gain:9834,runs:2,tea:2})
assert.equal(estimate(okita,{...savedAP,doubled:true,pots:0}).runs,3)
assert.equal(estimate({base:200,bonus:0,remain:600},{doubled:true,pots:2}).runs,4)
assert.equal(budget(5,{...s.ap,now:130,minutes:50}).need,60)
assert.deepEqual(budget(126,{...s.ap,max:150}).counts,[34,68,126,504])
assert.deepEqual(budget(1,{...s.ap,now:39,minutes:5}).counts,[0,0,0,0])
assert.deepEqual(budget(5,{...s.ap,max:149,silver:75,now:50}).counts,[2,2,4,15])
assert.equal(unit(db,{...s,box:{1:{form:2}}},1).cost,16)
const legacy=initial()
for(const a of legacy.slots)delete a.grand
Object.assign(legacy,{grand:215,friendGrand:true})
assert.deepEqual(migrate(legacy).slots.map(a=>a.grand),[false,true,false,false,false,true])
assert.equal(migrate({...legacy,mode:'event'}).mode,'normal')
const multi=initial()
multi.mode='normal'
multi.slots[0].no=8
multi.slots[1].grand=multi.slots[2].grand=true
multi.slots[1].extra=2052;multi.slots[1].el=true
for(const fixed of [true,false]){
 const choices=solve(db,multi,fixed)
 assert.equal(choices.length,5)
 for(const choice of choices){
   const {slots}=choice
   assert.equal(slots[1].extra,2052)
   assert.deepEqual(slots.slice(0,3).map(x=>x.no),[8,215,284])
   assert.equal(slots.filter(a=>a.grand&&a.extra&&!a.sup).length,3)
   assert.ok(slots[5].extra)
   const own=slots.filter(a=>!a.sup)
   const keys=own.flatMap(a=>[a.ce,a.extra]).filter(Boolean)
   assert.equal(new Set(keys).size,keys.length)
   const value=evaluate(db,{...multi,slots})
   assert.equal(choice.cost,own.reduce((v,a)=>v+unit(db,multi,a.no).cost+db.ce[a.ce].cost,0))
   assert.ok(choice.cost<=multi.limit)
   assert.equal(choice.total,value.total)
 }
}
// Exhaustive reference over every legal pair, row assignment, and CE subset.
// One open front slot, one open back slot, two bonus CE slots and one support.
const ns=[169,215,284,67,330,37,120,36]
let seed=7
const rng=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
for(let trial=0;trial<48;trial++){
 const st=initial()
 const stock=[-330,99,2124,2233,2052,-910]
 st.mode='normal';st.adjust=!!(trial%2);st.base=[475,815,4748,1234][trial%4]
 st.limit=44+rng(40)
 st.goal=['team','single','both'][trial%3];st.target=169
 for(const a of db.servants){
   if(!ns.includes(a.no))st.box[a.no]={off:true}
   else st.box[a.no]={bonus:rng(3)*10,rank:a.no!==169&&rng(3)===0?15:0}
 }
 for(const c of db.ces)st.stock[c.no]=[0,0]
 for(const c of stock)st.stock[Math.abs(c)][Number(c<0)]=1
 st.slots.forEach((a,i)=>Object.assign(a,{grand:false,no:i===0?169:0,lock:![1,3].includes(i),cl:![0,1].includes(i),ce:i===5?910:0}))
 const scores=[]
 for(const x of ns.slice(1))for(const y of ns.slice(1))if(x!==y){
    st.slots[1].no=x;st.slots[3].no=y
    for(const a of [0,...stock])for(const b of [0,...stock])if(!a||a!==b){
       st.slots[0].ce=a;st.slots[1].ce=b
       const val=evaluate(db,st)
       if(val.cost<=st.limit)scores.push(val)
    }
 }
 const cmp=(a,b)=>(st.goal==='team'?0:b.focus-a.focus)||(st.goal==='single'?a.cost-b.cost:0)||b.total-a.total||a.cost-b.cost
 scores.sort(cmp)
 const got=solve(db,st,false)[0]
 assert.equal(cmp(got,scores[0]),0,'trial '+trial+' '+got.total+' vs '+scores[0].total)
 assert.equal(got.total,evaluate(db,{...st,slots:got.slots}).total)
}
console.log('PASS: catalog, formation, result, budget and 48 exhaustive comparisons')
