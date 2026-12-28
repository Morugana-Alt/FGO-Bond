import { computeServantPoints } from './core/teamBondScore.js'
import { matchGrandClassFor } from './core/classConstraint.js'
import { getExclusiveGroup } from './core/servantExclusion.js'

export const classes={saber:'剑',archer:'弓',lancer:'枪',rider:'骑',caster:'术',assassin:'杀',berserker:'狂',extra1:'EX Ⅰ',extra2:'EX Ⅱ',shielder:'盾',ruler:'裁定者',avenger:'复仇者',alterEgo:'他人格',moonCancer:'月之癌',foreigner:'降临者',pretender:'身披角色者',beast:'兽',beastEresh:'兽',unBeastOlgaMarie:'兽'}
export const crown=(_,a)=>!!a.grand
export function migrate(s,db){
 if(s.imported?.box)for(const a of db.servants)s.box[a.no]??={off:true,missing:true}
 for(const a of s.slots){
   a.grand??=s.mode==='grand'&&!!(a.sup?s.friendGrand:a.no&&a.no===s.grand)
 }
 delete s.grand
 delete s.friendGrand
 if(s.ap)delete s.ap.stock
 if(s.mode==='event'){s.mode='normal';s.adjust=true}
 return s
}
export function init(db){
 const ss={},ce={0:{name:'空位',rate:0,cost:0,direct:0,no:0}}
 for(const a of db.servants)ss[a.no]={...a,group:getExclusiveGroup(a.id)?.name||a.no}
 for(const c of db.ces){
   ce[c.no]=c
   if(c.low!==c.rate)ce[-c.no]={...c,rate:c.low,name:c.name+' · 未破'}
 }
 for(let n=0;n<=12;n++)ce[10000+n]={name:'其他礼装 · '+n,cost:n,no:10000+n,direct:0,rate:0}
 return {ss,ce,...db}
}
export function initial(){
 const slots=[169,215,284,67,330,0].map((no,i)=>({no,lock:i===5,sup:i===5,ce:[2233,330,910,99,0,910][i],cl:false,extra:[2124,0,0,0,0,2124][i],el:false}))
 slots.forEach((a,i)=>a.grand=i===0||a.sup)
 return {mode:'grand',cls:'caster',slots,limit:117,base:4748,goal:'team',target:169,party:0,ev:0,stock:{},box:{},demo:true,
  rows:[],ap:{cost:40,max:144,now:0,minutes:0,pots:0,doubled:false}}
}
export function inventory(st,c){return st.stock[c.no]??[st.imported?.stock?0:1,0]}
export function unit(db,st,no){
 const s=db.ss[no]; if(!s)return null
 const box=st.box[no]||{}
 const form=s.forms[box.form||0]||s.forms[0]
 const rank=box.rank||0,provider=rank>=15
 const evt=st.adjust?(db.events.find(e=>e.id===st.ev)?.bonus[no]||0):0
 return {...s,cost:form.c,form,off:!!box.off,provider,cap:provider||!!box.cap,
 bonus:(st.adjust?(box.bonus||0):0)+evt,legal:st.mode!=='grand'||matchGrandClassFor(s.cls,st.cls)}
}
export const effect=(db,key,sup=false)=>{
 const c=db.ce[key||0]
 const support=key<0?c.supportLow:c.support
 return {...c,key,rate:sup?(support??(c.no===910?c.rate*3:c.rate)):c.rate}
}
const hit=(c,u)=>!c.trait||u.form.hits.includes(c.no)
function points(s,u,front,fs,percent,direct,p){
 if(!u||u.cap)return 0
 return computeServantPoints({baseBond:s.base,rowMultiplier:(front?1.2:1)+(fs?.04:0),
    percent:percent+u.bonus+(s.adjust?s.party:0),direct,radiationCount:p})
}
export function evaluate(db,s){
 const slots=s.slots,fs=slots.slice(0,3).some(a=>a.sup)
 const us=slots.map(a=>!a.sup&&unit(db,s,a.no))
 const p=us.filter(u=>u?.provider).length
 let cost=0,total=0,focus=0
 const equipped=[]
 slots.forEach((a,i)=>{
   if(!a.sup&&!us[i])return
   if(!a.sup)cost+=us[i].cost+(db.ce[a.ce]?.cost||0)
   for(const key of [a.ce,crown(s,a)?a.extra:0])if(key)equipped.push({...effect(db,key,a.sup),i})
 })
 const details=us.map((u,i)=>{
   if(!u)return null
   const parts=equipped.filter(c=>hit(c,u)&&(c.rate||c.direct))
   const rate=parts.reduce((n,c)=>n+c.rate,0),direct=parts.reduce((n,c)=>n+c.direct,0)
   const gain=points(s,u,i<3,fs,rate,direct,p)
   total+=gain;if(u.no===s.target)focus=gain
   return {u,rate,direct,gain,parts}
 })
 return {total,focus,details,cost,p,fs}
}

// Enumerate unordered equipment sets. Equivalent universal cards share a bucket.
// A free crown slot always takes the most expensive eligible unlocked card.
function packs(db,s,layout,pool){
 let budget=s.limit,free=0,own=0,friend=0
 const locked=[],stock=new Map()
 for(const c of db.ces){
    const [n,m]=inventory(s,c); stock.set(c.no,n)
    if(c.low!==c.rate)stock.set(-c.no,m)
 }
 for(const a of layout){
   if(!a.sup&&a.empty)continue
   for(const [slot,l] of crown(s,a)?[['ce','cl'],['extra','el']]:[['ce','cl']]){
     const key=a[slot]
     if(a[l]){
        if(!key)continue
        const c=effect(db,key,a.sup)
        locked.push(c)
        if(!a.sup){
          if(slot==='ce')budget-=c.cost
          if(stock.has(key)){
            let n=stock.get(key)-1
            if(n<0)throw Error(c.name+' 的锁定数量超过库存')
            stock.set(key,n)
          }
        }
     }else if(a.sup)friend++
     else if(slot==='extra')free++
     else own++
   }
 }
 const usable=c=>!c.trait||pool.some(u=>!u.cap&&hit(c,u))
 const sides=[[]]
 if(friend){
    const ally=layout.find(a=>a.sup)
    const unavailable=new Set([ally.cl?Math.abs(ally.ce):0,crown(s,ally)&&ally.el?Math.abs(ally.extra):0])
    const choices=db.ces.map(c=>effect(db,c.no,true)).filter(c=>!unavailable.has(c.no)&&usable(c))
    const universal=choices.filter(c=>!c.trait&&!c.direct).sort((a,b)=>b.rate-a.rate).slice(0,friend)
    const opts=choices.filter(c=>universal.includes(c)||c.direct||c.trait&&c.rate>(universal[friend-1]?.rate||0))
    sides.length=0
    for(let i=0;i<opts.length;i++){
       if(friend===1)sides.push([opts[i]])
       else for(let j=i+1;j<opts.length;j++)sides.push([opts[i],opts[j]])
    }
 }
 const buckets=new Map()
 for(const [k,n] of stock){
   if(!n)continue
   const c=effect(db,k)
   if(!usable(c))continue
   const id=c.trait?k:[c.rate,c.cost,c.direct].join('/')
   if(!buckets.has(id))buckets.set(id,[])
   const arr=buckets.get(id)
   for(let i=0;i<n&&arr.length<own+free;i++)arr.push(c)
 }
 // Visit expensive cards first. The first "free" entries are assigned to
 // the unlocked reward slots, so all remaining cards count toward COST.
 const groups=[...buckets.values()].sort((a,b)=>b[0].cost-a[0].cost||b[0].rate-a[0].rate)
 const result=[],chosen=[]
 // Retain the five best universal rates per exact trait vector, spend and flat bonus.
 const best=new Map()
 function emit(spend){
   if(spend>budget)return
   const fixed=chosen.filter(c=>c.trait).map(c=>c.key).join('.')
   const direct=chosen.reduce((n,c)=>n+c.direct,0)
   const key=fixed+'|'+spend+'|'+direct+'|'+chosen.length
   const rate=chosen.reduce((n,c)=>n+c.rate,0)
   if(!best.has(key))best.set(key,[])
   const arr=best.get(key)
   if(arr.length>=5&&arr.at(-1).rate>=rate)return
   arr.push({own:chosen.map(c=>c.key),rate,spend})
   arr.sort((a,b)=>b.rate-a.rate);if(arr.length>5)arr.pop()
 }
 function walk(start,sum){
   emit(sum)
   if(chosen.length===own+free)return
   for(let j=start;j<groups.length;j++){
     const group=groups[j],len=chosen.length
     for(let k=0;k<group.length&&chosen.length<own+free;k++){
       const c=group[k],cost=sum+Math.max(0,k+1-Math.max(0,free-len))*c.cost
       if(cost>budget)break
       chosen.push(c);walk(j+1,cost)
     }
     chosen.length=len
   }
 }
 walk(0,0)
 for(const list of best.values())for(const pack of list)result.push(pack)
 result.sort((a,b)=>b.rate-a.rate||a.spend-b.spend)
 return {budget,free,locked,sides,result}
}

export function solve(db,s,fixed,progress=()=>{}){
 const list=search(db,s,fixed,progress)
 const sup=s.slots.findIndex(a=>a.sup)
 if(fixed||s.slots[sup].lock)return list
 const j=s.slots.findIndex((a,i)=>!a.lock&&!crown(s,a)&&!a.sup&&(i<3)!==(sup<3))
 if(j<0)return list
 const slots=s.slots.slice()
 ;[slots[sup],slots[j]]=[slots[j],slots[sup]]
 const other=search(db,{...s,slots},false,progress)
 return list.concat(other).sort((a,b)=>(s.goal!=='team'?b.focus-a.focus:0)||(s.goal==='single'?a.cost-b.cost:0)||b.total-a.total||a.cost-b.cost).slice(0,5)
}
function search(db,s,fixed,progress){
 const layout=s.slots.map(a=>({...a}))
 const pool=db.servants.map(a=>unit(db,s,a.no)).filter(x=>!x.off&&x.legal)
 const target=s.goal==='team'?0:s.target
 if(s.goal!=='team'&&!target)throw Error('请选择主刷从者')
 const taken=new Set(),pinned=[],open=[]
 let startCost=0,fs=layout.slice(0,3).some(a=>a.sup)
 for(const [i,a] of layout.entries()){
    if(a.sup){
      if(a.no&&!unit(db,s,a.no).legal)throw Error('助战不符合当前职阶限制')
      continue
    }
    if(fixed||a.lock||(a.no&&crown(s,a))){
       if(!a.no){a.empty=true;continue}
       const u=pool.find(x=>x.no===a.no)
       if(!u)throw Error(db.ss[a.no].name+' 已排除或不符合职阶限制')
       if(taken.has(u.group))throw Error('锁定从者重复或不能同时入队')
       taken.add(u.group);pinned.push({i,u});startCost+=u.cost
    }else open.push(i)
 }
 if(target&&!pinned.some(x=>x.u.no===target)){
    const u=pool.find(x=>x.no===target)
    if(!u||!open.length||taken.has(u.group))throw Error('主刷从者不可用，请检查持有状态、职阶与锁定位置')
    // A target may compete for the front row when maximizing total. In both
    // single-target objectives the earliest open slot strictly dominates.
    const i=open.shift();layout[i].no=target
    taken.add(u.group);pinned.push({i,u});startCost+=u.cost
 }
 if(target&&pinned.find(x=>x.u.no===target)?.u.cap)throw Error('主刷从者已标记满绊')
 if(!pinned.length&&!open.length)throw Error('先选择队员，或使用自动组队')
 const available=pool.filter(u=>!taken.has(u.group)&&(!u.cap||u.provider))
 const roster=[...pinned.map(x=>x.u),...(open.length?available:[])]
 if(!roster.length)throw Error('没有可用的从者')
 const pack=packs(db,{...s,limit:s.limit-startCost},layout,roster)
 const front=open.filter(i=>i<3).length
 const has15=pinned.filter(x=>x.u.provider).length
 const max15=Math.min(open.length,available.filter(u=>u.provider).length)
 const top=[]
 function compare(a,b){
    return (target?b.focus-a.focus:0)||(s.goal==='single'?a.cost-b.cost:0)||b.total-a.total||a.cost-b.cost
 }
 const bands=[],bandMap=new Map()
 for(const u of roster){
   const key=[u.cap,u.bonus,...u.form.hits].join('/')
   if(!bandMap.has(key)){bandMap.set(key,bands.length);bands.push(u)}
   u.b=bandMap.get(key)
 }
 const nb=bands.length
 const traits=new Map()
 for(const c of db.ces)if(c.trait)traits.set(c.no,bands.map((u,i)=>hit(c,u)?i:-1).filter(i=>i>=0))
 const neutral={bonus:0}
 const prior=Float64Array.from(bands,u=>u.cap?-Infinity:u.bonus)
 const rates=new Float64Array(nb),f=new Float64Array(nb),b=new Float64Array(nb)
 const costMin=available.map(u=>u.cost).sort((a,b)=>a-b)
 const need=Math.min(available.length,open.length)
 const minCost=costMin.slice(0,need).reduce((a,b)=>a+b,0)
 const providers=available.filter(u=>u.provider).sort((a,b)=>a.cost-b.cost)
 const candidates=available.filter(u=>!u.provider)
 const earnCosts=candidates.map(u=>u.cost).sort((a,b)=>a-b)
 const minSpend=(n,q)=>providers.slice(0,q).reduce((a,u)=>a+u.cost,0)+earnCosts.slice(0,n-q).reduce((a,b)=>a+b,0)
 const lows=Array.from({length:6},(_,n)=>Array.from({length:6},(_,q)=>minSpend(n,q)))
 // Keep a full team when possible. A separate reduced roster pass is used
 // only when the owned pool or budget cannot support that many members.
 const freeForCE=layout.filter(a=>!a.sup&&!a.empty&&!a.cl).length
 const required=i=>layout[i].grand||layout[i].cl&&layout[i].ce
 const lockedRequired=open.filter(required).length
 const alloc=(p,side,units)=>{
    const slots=layout.map(a=>({...a})),keys=p.own.slice(),sup=side.map(c=>c.key)
    const missing=open.length-units.length
    if(missing){
       let n=missing
       for(const i of open.slice().reverse())if(n&&!required(i)){slots[i].empty=true;n--}
    }
    let j=0
    for(const i of open)slots[i].no=slots[i].empty?0:units[j++].no
    for(const a of slots)if(!a.sup&&!a.empty&&a.grand&&!a.el)a.extra=keys.shift()||0
    for(const a of slots){
       if(a.empty){a.no=0;a.ce=0}
       else if(!a.cl)a.ce=(a.sup?sup:keys).shift()||0
       if(!crown(s,a)||a.empty)a.extra=0
       else if(a.sup&&!a.el)a.extra=sup.shift()||0
       delete a.empty
    }
    return slots
 }
 let tested=0
 for(let size=need;size>=lockedRequired;size--){
   if(!pinned.length&&!size)break
   const min=size===need?minCost:costMin.slice(0,size).reduce((a,b)=>a+b,0)
   const nfront=Math.min(front,size-open.filter(i=>i>=3&&required(i)).length)
   const full=freeForCE-(open.length-size)+pack.free
   for(const p of pack.result){
     const cash=pack.budget-p.spend
     if(cash<min||p.own.length>full)continue
     const ownCards=pack.locked.concat(p.own.map(k=>effect(db,k)))
     for(const side of pack.sides){
       if(++tested%4000===0)progress(tested)
       rates.set(prior)
       let general=0,direct=0
       for(const c of ownCards.concat(side)){
         if(!c.trait)general+=c.rate
         else for(const i of traits.get(c.no))rates[i]+=c.rate
         direct+=c.direct
       }
       let peak=0
       for(let t=0;t<nb;t++)peak=Math.max(peak,rates[t])
       for(let q=0;q<=Math.min(size,max15);q++){
         if(size-q>candidates.length||lows[size][q]>cash)continue
         const fm=points(s,neutral,true,fs,peak+general,direct,has15+q)
         const bm=points(s,neutral,false,fs,peak+general,direct,has15+q)
         let base=0,focus=0
         for(const {i,u} of pinned){
            const v=u.cap?0:points(s,neutral,i<3,fs,rates[u.b]+general,direct,has15+q);base+=v
            if(u.no===target)focus=v
         }
         const cost=s.limit-cash
         const bound=(total,spent)=>top.length<5||compare({focus,total,cost:cost+spent},top[4])<0
         const boundScore=base+Math.min(nfront,size-q)*fm+Math.max(0,size-q-nfront)*bm
         if(!bound(boundScore,lows[size][q]))continue
         const selected=[],seen=new Set()
         function accept(total,spent){
            if(!bound(total,spent))return
            const slots=alloc(p,side,selected)
            const entry={total,focus,cost:cost+spent,slots}
            top.push(entry);top.sort(compare);if(top.length>5)top.pop()
         }
         if(!size){accept(base,0);continue}
         for(let t=0;t<nb;t++){
           f[t]=bands[t].cap?0:points(s,neutral,true,fs,rates[t]+general,direct,has15+q)
           b[t]=bands[t].cap?0:points(s,neutral,false,fs,rates[t]+general,direct,has15+q)
         }
         // Same-row permutations are equivalent. Sort by score then enumerate
         // monotone indices inside each row; admissible bounds cut whole tails.
         const list=candidates.filter(u=>u.cost<=cash-lows[size-1][q])
         const rows=[list.slice().sort((x,y)=>f[y.b]-f[x.b]||x.cost-y.cost),list.sort((x,y)=>b[y.b]-b[x.b]||x.cost-y.cost)]
         function dfs(k,start,total,spent,left){
            if(k===size){if(!left)accept(total,spent);return}
            // Providers earn zero. Placing them after all earners weakly
            // dominates every other row assignment for the same members.
            const needProvider=left===size-k
            const lower=lows[size-k][left]
            if(spent+lower>cash)return
            const frontRow=k<nfront,r=frontRow?f:b,arr=needProvider?providers:rows[frontRow?0:1]
            const remaining=frontRow?Math.min(nfront-k,size-k-left):size-k-left
            const back=frontRow?Math.max(0,size-nfront-left):0
            for(let i=start;i<arr.length;i++){
               const u=arr[i],v=r[u.b]
               if(!bound(total+v*remaining+bm*back,spent+lower))break
               const nextLeft=left-Number(u.provider)
               const least=spent+u.cost+lows[size-k-1][nextLeft]
               if(least>cash||!bound(total+v*remaining+bm*back,least)||seen.has(u.group))continue
               seen.add(u.group);selected.push(u)
               dfs(k+1,!needProvider&&(k+1===nfront||k+1===size-q)?0:i+1,total+v,spent+u.cost,nextLeft)
               selected.pop();seen.delete(u.group)
            }
         }
         dfs(0,0,base,0,q)
       }
     }
   }
   if(top.length)break
 }
 if(!top.length)throw Error('没有可行编成，请检查 COST 上限、锁定和库存')
 return top
}
