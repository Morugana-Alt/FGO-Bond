import {classes,init,initial,migrate,evaluate,crown,unit,inventory,effect} from './engine.js'
import {readAccount,applyAccount} from './account.js'
import {estimate,budget,fruits} from './budget.js'
import {btn,icon,fmt,short,num,field,select,avatar,pic,esc} from './ui.js'
const $=q=>document.querySelector(q),app=$('#app'),modal=$('#modal'),file=$('#file')
document.addEventListener('error',({target})=>{
 if(target.matches?.('.classFilters img'))target.replaceWith(target.parentNode.title)
},true)
if(window.chrome?.webview)document.documentElement.classList.add('desktop')
const android=window.BondAndroid
const phoneView=android&&matchMedia('(max-width: 700px), (orientation: portrait) and (max-width: 960px)')
const phone=()=>phoneView?.matches&&page<2
let settingsOpen=false
let androidPost
if(android){
 const style=document.createElement('link')
 style.rel='stylesheet';style.href='android.css';document.head.append(style)
 const pending=new Map()
 let seq=0
 window.bondReply=(id,raw)=>{
   const handler=pending.get(id)
   pending.delete(id)
   handler?.(JSON.parse(raw))
 }
 window.bondBack=()=>{
   if(syncing)return true
   if(modal.open)modal.close()
   else if(results.length||job){clear();render()}
   else if(phone()&&page===0&&settingsOpen){settingsOpen=false;render()}
   else if(page!==0){page=0;render();window.scrollTo(0,0)}
   else return false
   return true
 }
 androidPost=(path,body)=>new Promise((resolve,reject)=>{
   pending.set(++seq,data=>data.error?reject(Error(data.error)):resolve(data))
   android.send(seq,path,body)
 })
}
const read=async path=>(await fetch(path)).json()
const [raw,saved,workerUrl]=await Promise.all([read('/catalog.json'),read('/state'),
 android?fetch('worker.js').then(r=>r.blob()).then(b=>URL.createObjectURL(b)):'worker.js'])
const db=init(raw),S=saved.slots?migrate(saved,db):initial()
let page=0,auto=false,results=[],preview=0,worker=null,job='',timer,drag,dialogState=null,importType,selected=0
const names=['配队优化','羁绊计算','我的从者','我的礼装']
const portrait=n=>db.ss[n]
const grandOptions=Object.entries(classes).slice(0,9).map(([k,v])=>[k,v.length===1?v+'阶':v])
const goalOptions=[['team','全队优先'],['single','单人优先'],['both','兼顾收益']]

function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('show'),3700)}
async function post(path,body){
 if(android)return androidPost(path,body)
 const res=await fetch('/'+path,{method:'POST',headers:{'X-Bond':'1'},body})
 const x=await res.json();if(!res.ok)throw Error(x.error||'保存失败');return x
}
let saving=Promise.resolve()
let syncing=false
async function updateCatalog(){
 if(syncing)return
 syncing=true
 show('更新国服数据','<p class="loading" id="syncStep">正在检查国服版本…</p>')
 modal.querySelector('[data-act="close"]').hidden=true
 const poll=setInterval(async()=>{
    const label=$('#syncStep')
    try{
      const {message}=await read('/sync-status')
      if(label&&message)label.textContent=message
    }catch{}
 },800)
 try{
   await saving
   const result=await post('sync','{}')
   if(result.error)throw Error(result.error)
   if(result.changed){
      sessionStorage.setItem('updated','国服图鉴已更新，现有 '+result.servants+' 名从者、'+result.ces+' 类羁绊礼装')
      location.reload()
   }else toast('已是最新国服数据')
 }catch(e){toast(e.message==='Failed to fetch'?'更新中断，请稍后重试':e.message)}
 finally{clearInterval(poll);syncing=false;modal.close()}
}
modal.addEventListener('cancel',e=>{if(syncing)e.preventDefault()})
function save(){const v=JSON.stringify(S);saving=saving.then(()=>post('state',v)).catch(e=>toast(e.message))}
function stop(){worker?.terminate();worker=null;job=''}
function clear(){stop();results=[];preview=0}
function change(demo=false){if(demo)S.demo=false;clear();save();render()}
function current(){return results.length?{...S,slots:results[preview].slots}:S}
function title(actions=''){
 return `<div class="line title"><h1>${names[page]}</h1><div class="actions">${actions}${phone()?btn('more',icon('more'),'smallbtn','更多操作'):''}</div></div>`
}
function render(){
 const entering=app.dataset.page!==String(page)
 const scroll=entering?0:$('main')?.scrollTop||0
 if(entering)settingsOpen=false
 app.dataset.page=page
 app.classList.toggle('phone',!!phone())
 app.innerHTML=`<header class="rail">
   <div class="brand"><img src="sigil.svg" alt="">羁绊助手</div>
   <nav aria-label="主导航">${names.map((n,i)=>`<button data-act="page:${i}" ${i===page?'aria-current="page"':''}>${android?icon(['team','calc','person','cards'][i]):''}${n}</button>`).join('')}</nav>
   <div class="utilities">
     ${btn('rules',icon('info')+'计算规则','link','规则与计算范围')}
     ${btn('update',icon('reset')+'更新数据','link','一键更新国服数据')}
   </div>
   <div class="edition"><b>FGO 国服</b>${db.date?'<small>资料日期　'+esc(db.date)+'</small>':''}</div>
 </header>
 <main class="${entering?'entering':''}">${[team,calculator,roster,equipment][page]()}</main>`
 if(phone()){
   // Keep the primary action outside the scroll area and above the navigation.
   if(page===0)app.append(app.querySelector('.totals'))
   $('main').scrollTop=scroll
 }
 if(page===2)drawRoster()
}
function lock(i,k,on,label){
 return btn('toggle:'+i+':'+k,icon(on?'lock':'open'),'locker '+(on?'locked':''),(on?'解锁':'锁定')+label)
}
function ceSlot(a,i,k='ce'){
 const extra=k==='extra',id=a[k],c=effect(db,id,a.sup),l=extra?'el':'cl',nm=extra?'奖励礼装':'概念礼装'
 const missing=!a.sup&&c.no>0&&c.no<10000&&!inventory(S,c).some(Boolean)
 return `<div class="ceSlot ${extra?'extra':''} ${missing?'missing':''}" data-drag="${k}:${i}" draggable="${!!id}">
 ${btn('pickce:'+i+':'+k,pic(c)+'<span>'+(id?esc(c.name):extra?'奖励礼装':'选择礼装')+'</span>','cePick',nm+' · '+c.name+(id?'　'+(c.direct?'+'+c.direct:'+'+c.rate+'%'):'') )}
 ${lock(i,l,a[l],nm)}</div>`
}
function card(s,a,i,d,base){
 const was=base.details.find(x=>x&&x.u.no===a.no)
 const delta=results.length&&was&&d?d.gain-was.gain:0
 const diff=delta?'<small class="'+(delta>0?'delta':'loss')+'">'+(delta>0?'+':'')+fmt(delta)+'</small>':''
 const u=portrait(a.no),grand=crown(s,a),focus=s.goal!=='team'&&!a.sup&&s.target===a.no&&!!u
 const art=u?`<img class="art" src="img/n${a.no}.png" alt="">`:`<span class="ghost">${icon('add')}</span>`
 const name=u?short(u):a.sup?'选择助战':'添加从者'
 return `<section class="card ${grand?'grand':''} ${a.sup?'support':''}" aria-label="第 ${i+1} 位">
 <div class="portrait" data-drag="slot:${i}" draggable="true">
 ${btn('pick:'+i,art+`<span class="shade"></span><span class="who"><b>${esc(name)}</b><small>${u?(classes[u.cls]||'其他')+(classes[u.cls]?.length===1?'阶':'')+'　'+(a.sup?'好友':'COST '+d?.u.cost):a.sup?'不计 COST':'第 '+(i+1)+' 位'}</small></span>`,'pick',u?u.name+' · 点击更换，拖动换位':name)}
 ${a.sup||focus?`<span class="tag">${a.sup?'助战':'主刷'}</span>`:''}
 <div class="cardTools">
 ${btn('crown:'+i,icon('crown'),'crownbtn '+(grand?'on':''),'第 '+(i+1)+' 位 · '+(grand?'取消冠位':'设为冠位')).replace('<button','<button aria-pressed="'+!!grand+'"')}
 ${lock(i,'lock',a.lock,'站位')}
 </div>
 </div>
 ${btn('detail:'+i,(d?'<b>+'+fmt(d.gain)+'</b>'+diff:a.sup?'助战位':'—')+icon('down'),'gain',d?'查看 '+name+' 的加成明细':'查看礼装说明')}
 ${ceSlot(a,i)}${grand?ceSlot(a,i,'extra'):''}
 </section>`
}
function planTabs(s,v){
 return `<div class="line title"><h1>推荐方案</h1><small>队伍 COST　${v.cost} / ${s.limit}</small></div>
 <div class="options" role="group" aria-label="推荐方案">${results.map((a,i)=>
   `<button data-act="preview:${i}" aria-pressed="${i===preview}" class="${i===preview?'chosen':''}"><span>方案 ${i+1}</span><b>${fmt(a.total)}</b></button>`).join('')}</div>`
}
function formationAction(s,start){
 if(!phone())return android&&!start?btn('swap',icon('swap')+'换位','link'):''
 if(start)return btn('matrix','加成明细 '+icon('external'),'link')
 const mode=s.mode==='grand'?grandOptions.find(([id])=>id===s.cls)?.[1]+'戴冠战':'普通副本'
 const summary=`<span>${mode} · ${fmt(s.base)} · ${s.goal==='team'?'全队优先':esc(short(portrait(s.target)))}</span>`
 return results.length?`<span class="teamBrief">${summary}</span>`:btn('settings',summary+icon('down'),'link teamBrief','配队设置')
}
function team(){
 const s=current(),v=evaluate(db,s),base=evaluate(db,S),r=results[preview]
 const target=portrait(s.target)
 const inc=v.total-base.total
 const stockWarn=Object.entries(s.slots.filter(a=>!a.sup&&a.no).flatMap(a=>[a.ce,crown(s,a)?a.extra:0]).reduce((o,k)=>{if(k&&Math.abs(k)<10000)o[k]=(o[k]||0)+1;return o},{})).some(([k,n])=>n>inventory(s,db.ce[k])[Number(k<0)])
 const warning=[stockWarn?'当前礼装超出库存':'',v.cost>s.limit?'COST 超出上限':'',s.slots.some(a=>a.no&&(!unit(db,s,a.no).legal||!a.sup&&unit(db,s,a.no).off))?'有队员被排除或不符合职阶要求':''].filter(Boolean)
 const controls=r&&phone()?planTabs(s,v):title(`${S.demo?'<small class="demo">推算示例</small>':''}${btn('empty',icon('reset')+'清空','link')}${btn('upload:party',icon('scan')+'识别编队')}`)+`
 <div class="settings${phone()&&!settingsOpen?' folded':''}">
 <div class="segment" role="group" aria-label="配队模式">
 <button data-act="kind:0" aria-pressed="${!auto}" title="保留从者和站位，优化未锁定的礼装">固定队伍</button>
 <button data-act="kind:1" aria-pressed="${auto}" title="保留已锁定的从者与礼装，冠位从者固定在原位">自动组队</button>
 </div>
 ${phone()?`<div class="teamTools">${btn('swap',icon('swap')+'换位','link')}<button data-act="settings" class="link" aria-expanded="${settingsOpen}">${icon('adjust')}${settingsOpen?'收起':'设置'}</button></div>`:''}
 ${field('副本类型',select('mode',s.mode,[['normal','普通副本'],['grand','冠位戴冠战']],'副本类型'))}
 ${s.mode==='grand'?field('职阶',select('cls',s.cls,grandOptions,'职阶')):''}
 ${field('基础羁绊',num('base',s.base,99999,1,'基础羁绊'))}
 ${field('COST 上限',num('limit',s.limit,300,1,'COST 上限'))}
 ${field('优化目标',select('goal',s.goal,goalOptions,'优化目标'))}
 ${s.goal!=='team'?field('主刷从者',btn('target',esc(short(target))+icon('down'),'dropdown')):''}
 ${btn('adjust',icon('adjust')+'加成',s.adjust?'chosen':'','额外加成')}
 </div>
 ${s.adjust?`<div class="events">${field('活动',select('ev',s.ev,[[0,'自定义'],...db.events.map(e=>[e.id,e.date+'　'+e.name])],'活动加成'))}${field('全队额外加成 %',num('party',s.party,1000,0,'全队加成'))}${btn('page:2','逐人加成 '+icon('arrow'))}</div>`:''}`
 return controls+`
 <div class="deck">
 ${[0,3].map(start=>`<section class="formation">
 <h2>${start?'替补成员':'首发成员'}${formationAction(s,start)}</h2>
 <div class="trio">${s.slots.slice(start,start+3).map((a,i)=>card(s,a,start+i,v.details[start+i],base)).join('')}</div>
 </section>`).join('')}
 </div>
 ${warning.length?'<div class="warn">'+warning.join('　·　')+'</div>':''}
 <div class="totals line">
 <div class="stat"><small>单场全队羁绊</small><strong>${fmt(v.total)}</strong></div>
 ${r?'<span class="delta">'+(inc>=0?'+':'')+fmt(inc)+'</span>':''}
 ${s.goal!=='team'?'<div class="stat"><small>主刷收益</small><b>'+fmt(v.focus)+'</b></div>':''}
 <div class="stat cost ${v.cost>s.limit?'over':''}"><small>队伍 COST</small><b>${v.cost}<em> / ${s.limit}</em></b></div>
 <div class="actions">${phone()?'':btn('matrix','加成明细 '+icon('external'),'link')}
 ${job?btn('stop','中止搜索')+'<span class="loading" id="work">正在计算…</span>':r?btn('back',phone()?'返回':'返回原队伍')+btn('apply',icon('check')+(phone()?'采用':'采用此方案'),'primary'):btn('solve',(auto?'推荐队伍':'优化礼装')+icon('arrow'),'primary')}</div>
 </div>
 ${r&&!phone()?`<div class="line resultTitle"><h2>推荐方案</h2><small>点击方案预览，采用后保存</small></div><div class="options">${results.map((a,i)=>btn('preview:'+i,`<span>方案 0${i+1}</span><b>${fmt(a.total)}</b><small>COST ${a.cost}${s.goal!=='team'?' · 主刷 '+fmt(a.focus):''}</small>`,i===preview?'chosen':'')).join('')}</div>`:''}
 `
}
function detail(i){
 const s=current(),v=evaluate(db,s),d=v.details[i]
 if(!d)return show('助战与空位','<p>助战不占用 COST，不获得羁绊。选择助战礼装后可点击「加成明细」查看每位队员的收益。</p>')
 show(d.u.name,`<div class="profile">${avatar(d.u.no)}<div><small>${esc(d.u.form.n)} · ${i<3?'首发':'替补'} · ${d.u.cap?'已达上限':'单场实得'}</small><h2>+${fmt(d.gain)}</h2></div>${btn('settarget:'+i,'设为主刷')}</div>
 ${phone()?'<div class="detailrow"><span>'+esc(classes[d.u.cls]||'其他')+'</span><b>COST '+d.u.cost+'</b></div>':''}
 ${[['基础羁绊',fmt(s.base)],['站位倍率','×'+((i<3?1.2:1)+(v.fs?.04:0)).toFixed(2)],...d.parts.map(c=>[c.name+'　'+(s.slots[c.i].sup?'助战':'位置 '+(c.i+1)),c.direct?'+'+c.direct:'+'+c.rate+'%']),['满绊队友与活动','+'+(v.p*25+d.u.bonus+(s.adjust?s.party:0))+'%']].map(([a,b])=>'<div class="detailrow"><span>'+esc(a)+'</span><b>'+b+'</b></div>').join('')}
 <div class="line end">${btn('edit:'+d.u.no,'形态与羁绊 '+icon('pen'))}</div>`)
}
function matrix(){
 const s=current(),v=evaluate(db,s),ds=v.details.filter(Boolean)
 const cs=s.slots.flatMap((a,i)=>[a.ce,crown(s,a)?a.extra:0].filter(Boolean).map(k=>({...effect(db,k,a.sup),i})))
 show('礼装加成明细',`<div class="scroll"><table><thead><tr><th>概念礼装</th>${ds.map(d=>'<th title="'+esc(d.u.name)+'">'+avatar(d.u.no)+'</th>').join('')}</tr></thead><tbody>
 ${cs.map(c=>`<tr><td>${esc(c.name)} <small>${s.slots[c.i].sup?'助战':'#'+(c.i+1)}</small></td>${ds.map(d=>'<td>'+(!d.u.cap&&d.parts.some(k=>k.i===c.i&&k.key===c.key)?c.direct?'+'+c.direct:'+'+c.rate+'%':'—')+'</td>').join('')}</tr>`).join('')}
 <tr><td>单场实得</td>${ds.map(d=>'<td>'+fmt(d.gain)+'</td>').join('')}</tr></tbody></table></div>`,true)
}
function rules(){
 show('计算规则',`<article><h3>推算示例</h3><p>示例队的五人和基础数值来自结算图，礼装、助战和 COST 上限为推算设置。请按账号情况调整。</p><h3>编队</h3><p>固定队伍仅调整礼装。自动组队优先填满可用位置。锁住作战所需从者、礼装和助战，不评估能否通关。每个栏位可单独点亮皇冠，普通副本也能选择多位冠位。每个奖励位免 COST，专属羁绊礼装不占普通位。</p>
 <h3>收益</h3><p>首发 +20%，助战在前排时己方额外 +4%。先将基础点数乘站位倍率取整，再加算礼装、活动与 15 绊队员的加成并向下取整，最后加固定点数。满绊队员自身记 0。以实际结算为准。</p>
 <h3>推荐范围</h3><p>默认图鉴全选，每种常驻礼装按满破一张估算。请按持有情况调整。助战默认可选满破礼装，可手动指定并锁定。等效礼装合并搜索，最多展示五种方案。</p>
 <p>全队优先按总点数排序。单人优先在主刷同分时选低 COST，兼顾收益在主刷同分时选全队点数最高。</p><p>点击「加成」可选择已收录的国服加成或自定义，再点一次关闭。特殊活动礼装、临时被动可用额外百分比模拟。截图单独按实际结算计算，不叠加编队估值。</p></article>`)
}

const accountButton=()=>btn('account',icon('upload')+'导入账号','primary','导入账号数据')
const simulatorCall=(action,data={})=>post('emulator/'+action,JSON.stringify(data))
let simToken=''
async function simulatorPanel(note='',selectedDevice=''){
 show('模拟器自动获取','<p class="loading" id="devices">正在检测本机模拟器…</p>')
 const loading=$('#devices')
 try{
   const {devices,restore,prepared}=await simulatorCall('devices')
   if(!modal.open||!loading.isConnected)return
   const controls=restore?
     '<p class="accountError">上次连接的 '+esc(restore)+' 需要恢复网络。请启动同一模拟器。</p><div class="end">'+btn('restoreProxy','恢复网络','primary')+'</div>':
     devices.length?`<div class="line device">${select('device',selectedDevice||devices[0],devices.map(d=>[d,d]),'本机模拟器')}${btn('simulator',icon('reset')+'刷新')}</div>
      <details id="setup" ${!prepared||note.startsWith('首次使用')?'open':''}><summary>首次使用 · 调试证书</summary>
      <p>发送后，在模拟器的安全设置中手动确认下载目录下的 FGO-Bond.cer。信任此证书允许调试 HTTPS，仅限自用游戏模拟器。用完请移除信任。</p>
      ${btn('prepare','发送证书到模拟器')}</details>
      <p class="note">只在所选模拟器临时设置代理。收到国服登录数据、取消或超时后自动恢复。请关闭其他应用。</p>
      <div class="line end">${btn('account','其他导入方式')}${note.includes('安全连接失败')?btn('reqable','等待 Reqable 登录','primary'):btn('capture',icon('scan')+'开始抓包','primary')}</div>`:
     '<p>未检测到本机模拟器。请启动雷电，在模拟器设置里开启本地 ADB 调试并授权连接。</p><div class="end">'+btn('simulator',icon('reset')+'重新检测')+'</div>'
   show('模拟器自动获取',`${note?'<p class="simNote" role="status">'+esc(note)+'</p>':''}${controls}`)
 }catch(e){if(modal.open&&loading.isConnected)openAccount(e.message)}
}
async function startSim(action){
 if(syncing)return
 const reqable=action==='reqable'||action==='recent'
 const device=modal.querySelector('[data-field="device"]')?.value
 const token=simToken=crypto.randomUUID()
 syncing=true
 if(reqable){
   const wait=action==='reqable'
   show('Reqable 自动获取',
     '<p id="simStep" role="status" class="loading">'+(wait?'正在准备接收…':'正在读取最近一次登录…')+'</p>'+
     (wait?'<p class="note">在电脑端 Reqable 开始抓包，然后从 FGO 国服标题页登录。</p><div class="end">'+btn('stopSim','停止等待')+'</div>':''))
 }else{
   show(action==='capture'?'获取国服数据':action==='prepare'?'发送调试证书':'恢复网络',
     '<p id="simStep" role="status" class="loading">正在连接模拟器…</p>'+
     (action==='capture'?'<div class="end">'+btn('stopSim','停止并恢复网络')+'</div>':''))
 }
 modal.querySelector('[data-act="close"]').hidden=true
 const poll=setInterval(async()=>{
   try{
     const {message}=await simulatorCall('status',{token})
     if(message&&token===simToken&&$('#simStep'))$('#simStep').textContent=message
   }catch{}
 },1000)
 let response,error
 try{response=await simulatorCall(action,{token,device})}
 catch(e){
   error=e.message
   if(error==='Failed to fetch')error=reqable?'助手连接中断，请重新打开助手。':'连接中断。请重新检测模拟器，检查网络是否已恢复。'
 }
 finally{clearInterval(poll);syncing=false;simToken=''}
 if(response?.snapshot)return loadAccount(new Blob([JSON.stringify(response.snapshot)]),reqable)
 if(reqable)return openAccount(error==='已停止获取。'?'':error)
 return simulatorPanel(error||(response?.prepared?'已发送到模拟器的下载目录，请手动确认信任。':'模拟器网络已恢复。'),device)
}
window.addEventListener('pagehide',()=>{
 if(simToken)fetch('/emulator/stop',{method:'POST',headers:{'X-Bond':'1'},body:JSON.stringify({token:simToken}),keepalive:true}).catch(()=>{})
})
function gachaPanel(gacha,exportPath){
 if(!gacha)return '<p class="note">没有可用的卡池记录，无法导出抽卡统计。</p>'
 const count=gacha.cache.replaced.userGacha.length
 let status='Chaldea「导入 → Https抓包」读取后，点「统计 → 抽卡 → 国服」。请勿覆盖完整账号。'
 if(exportPath)status='<span title="'+esc(exportPath)+'">已保存至 data\\Chaldea</span>，可在「导入 → Https抓包」读取。'
 if(exportPath==='')status='自动保存失败，可重试或复制抽卡数据。'
 return `<section class="gachaPanel">
  <div class="line"><h3>Chaldea 抽卡统计</h3><small>${fmt(count)} 条卡池记录</small></div>
  <div class="actions">${btn('copyGacha','复制抽卡数据')}${exportPath?btn('copyPath','复制文件路径'):btn('saveGacha','保存 JSON')}</div>
  <p role="status" id="gachaStatus">${status}</p></section>`
}
async function exportGacha(button,action){
 if(!pendingAccount?.gacha)return
 const copy=action!=='saveGacha'
 const status=$('#gachaStatus'),raw=JSON.stringify(pendingAccount.gacha)
 button.disabled=true
 try{
   if(action==='copyPath'){
     await navigator.clipboard.writeText(pendingAccount.exportPath)
     status.textContent='已复制路径。在 Chaldea「Https抓包 → 从文件」的文件名栏粘贴。'
   }else if(copy){
     await navigator.clipboard.writeText(raw)
     status.textContent='已复制。Chaldea「导入 → Https抓包」从剪切板读取，再点「统计 → 抽卡 → 国服」。'
   }else{
     const result=await post('chaldea',raw)
     status.textContent=android?(result.cancelled?'已取消保存':'抽卡数据已保存'):'已保存到 '+result.path
   }
 }catch{status.textContent=copy?'无法写入剪贴板。'+(pendingAccount.exportPath||'请改用「保存 JSON」。'):android?'保存失败，请重新选择文件位置。':'保存失败，请检查 data 目录写入权限。'}
 finally{button.disabled=false}
}

let pendingAccount=null
function openAccount(error=''){
 pendingAccount=null
 if(android)return show('导入账号',`<button class="drop accountDrop" data-act="accountFile">${icon('upload')}<b>选择 topLogin 文件</b><small>JSON / Base64</small></button>
 <input type="file" id="accountFile" hidden>
 ${error?'<p class="accountError" role="alert">'+esc(error)+'</p>':''}`)
 show('导入账号',`<section class="reqableEntry">
   <h3>${icon('scan')}Reqable 自动获取</h3>
   <small>读取电脑端响应，生成 Chaldea 抽卡文件</small>
   <div class="actions">${btn('reqable','等待新登录','primary')}${btn('recent','读取最近一次','','读取 Reqable 或 data/Chaldea 中最近写入的完整登录记录')}</div>
 </section>
 <button class="drop accountDrop" data-act="accountFile">${icon('upload')}<b>选择或拖入 topLogin 文件</b><small>JSON / Base64 · 也可按 Ctrl + V 粘贴文本</small></button>
 <input type="file" id="accountFile" hidden>
 <div class="line importFooter"><small>仅在本机解析</small>${btn('simulator','模拟器自动获取'+icon('arrow'),'link')}</div>
 ${error?'<p class="accountError" role="alert">'+esc(error)+'</p>':''}`)
}
async function loadAccount(file,autoExport=false){
 if(!file||syncing)return
 show('导入账号','<p class="loading" id="accountReading">正在解析账号数据…</p>')
 const loading=$('#accountReading')
 try{
   const info=await readAccount(file,db)
   if(!modal.open||!loading.isConnected)return
   if(autoExport&&info.gacha){
      loading.textContent='正在生成 Chaldea 抽卡文件…'
      try{info.exportPath=(await post('chaldea',JSON.stringify(info.gacha))).path}
      catch{info.exportPath=''}
      if(!modal.open||!loading.isConnected)return
   }
   pendingAccount=info
   if(info.accountError)return show('抽卡数据',gachaPanel(info.gacha,info.exportPath)+'<p class="note">已跳过账号导入。'+esc(info.accountError)+'</p>')
   const owned=[...info.owned.values()]
   const box=Object.keys(S.box),before=db.servants.filter(u=>!S.box[u.no]?.missing).length
   const excluded=box.filter(n=>S.box[n].off&&!S.box[n].missing&&info.owned.has(+n)).length
   const row=(key,name,value,desc='')=>`<label class="accountRow"><input type="checkbox" value="${key}" checked><b>${name}</b><span>${value}</span>${desc?'<small>'+desc+'</small>':''}</label>`
   const count=info.stock&&Object.values(info.stock).filter(([m,l])=>m+l)
   const grand=info.grandData?' · '+owned.filter(x=>x.crowned).length+' 位冠位':''
   const stock=count?row('stock','羁绊礼装',count.length+' 类 · '+count.reduce((n,[m,l])=>n+m+l,0)+' 张',(info.storage?'含灵基保管室':'仅识别到背包')+'，未列出的礼装将清零'):'<p class="note">未识别到完整的羁绊礼装记录，保留现有库存。</p>'
   show('确认导入',`<div id="accountPreview">
    ${info.time?'<small>数据时间　'+new Date(info.time).toLocaleString('zh-CN',{hour12:false})+'</small>':''}
    ${row('box','从者与羁绊',before+' → '+owned.length+' 名',owned.filter(x=>x.cap).length+' 名达上限'+grand+(excluded?' · 保留 '+excluded+' 名手动排除':'')+'。未列出的从者设为未持有')}
    ${stock}
    ${info.limit?row('limit','COST 上限',S.limit+' → '+info.limit):''}
    ${info.max?row('max','体力上限',S.ap.max+' → '+info.max):''}
    ${gachaPanel(info.gacha,info.exportPath)}
    <p class="note">只覆盖勾选项，保留编队、皇冠和结算记录。</p>
    <div class="line end">${btn('close','取消')}${btn('applyAccount','确认导入','primary')}</div></div>`)
 }catch(e){if(modal.open&&loading.isConnected)openAccount(e.message)}
}
async function commitAccount(){
 if(!pendingAccount||syncing)return
 const keys=[...modal.querySelectorAll('#accountPreview input:checked')].map(el=>el.value)
 if(!keys.length)return
 const next=applyAccount(S,db,pendingAccount,keys)
 syncing=true
 show('导入账号','<p class="loading">正在保存…</p>')
 modal.querySelector('[data-act="close"]').hidden=true
 try{
   await saving
   await post('import-state',JSON.stringify(next))
   Object.assign(S,next)
   modal.close();clear();render();toast('已导入账号数据')
 }catch{openAccount('保存失败，请检查目录写入权限后重试。')}
 finally{syncing=false}
}
modal.addEventListener('close',()=>{pendingAccount=null})

const newFilters=()=>({q:'',classes:new Set(),rarities:new Set(),status:''})
const filters=newFilters()
const filterClasses=['',...Object.keys(classes).filter(k=>!['extra1','extra2','beastEresh','unBeastOlgaMarie'].includes(k))]
const filterRarities=[...new Set(db.servants.map(u=>u.rarity))].sort((a,b)=>b-a)
function filterPressed(f,action,key){
 if(key==='')return !f.classes.size&&!f.rarities.size&&!f.q&&!f.status
 return action==='filterClass'?f.classes.has(key):f.rarities.has(Number(key))
}
function toolbar(f,roster=false){
 const option=(action,key,name,content)=>`<button type="button" data-act="${action}:${key}" title="${name}" aria-label="${name}" aria-pressed="${filterPressed(f,action,key)}">${content}</button>`
 return `<div class="tools"><label class="search">${icon('find')}<input type="search" placeholder="搜索名称或编号" aria-label="搜索从者" id="q" value="${esc(f.q)}"></label>
 <div class="rarityFilters" role="group" aria-label="星级筛选">${filterRarities.map(n=>option('filterRarity',n,n+' 星',`<span aria-hidden="true">★</span>${n}`)).join('')}</div>
 ${select('filter.status',f.status,[['','全部状态'],['on','持有'],['off','未持有'],['skip','已排除'],['cap','满绊'],['crowned','账号冠位']],'持有状态')}
 ${roster?'<div class="actions">'+btn('batch:on','全部持有')+btn('batch:off','全部未持有')+btn('batch:skip','排除筛选结果')+'</div>':btn('remove','清除选择')}
 <div class="classFilters" role="group" aria-label="职阶筛选">${filterClasses.map(k=>{
   const name=k?classes[k]+(classes[k].length===1?'阶':''):'全部 · 重置所有筛选'
   return option('filterClass',k,name,k?`<img src="classes/${k}.png" alt="">`:'全部')
 }).join('')}</div>
 </div>`
}
function filtered(f){
 const q=f.q.trim().normalize('NFKC').toLowerCase()
 return db.servants.filter(u=>{
   const a=S.box[u.no]||{}
   return (!q||[u.no,u.name,short(u)].join(' ').normalize('NFKC').toLowerCase().includes(q))&&
     (!f.classes.size||f.classes.has(/beast/i.test(u.cls)?'beast':u.cls))&&
     (!f.rarities.size||f.rarities.has(u.rarity))&&
     (!f.status||({on:!a.missing,off:a.missing,skip:a.off&&!a.missing,cap:a.cap||a.rank>=15,crowned:a.crowned&&!a.missing})[f.status])
 })
}
function roster(){return title(accountButton())+toolbar(filters,true)+'<div id="roster"></div>'}
function accountAvatar(n){
 const cfg=S.box[n]
 if(cfg?.missing)return avatar(n,true)
 return cfg?.crowned?'<span class="accountCrown" title="账号冠位">'+avatar(n)+icon('crown')+'</span>':avatar(n)
}
function drawRoster(){
 const arr=filtered(filters)
 const participating=arr.filter(u=>!S.box[u.no]?.off).length
 $('#roster').innerHTML=`<div class="line rosterCount"><span>${arr.length} 名从者</span><small>${participating} 名参与计算</small></div><div class="grid">${arr.map(a=>{
    const u=unit(db,S,a.no),cfg=S.box[a.no]||{}
    return `<section class="unit ${u.off?'disabled':''}">${btn('edit:'+a.no,accountAvatar(a.no)+'<b>'+esc(short(a))+'</b><small>'+(classes[a.cls]||'其他')+' · '+u.cost+' COST '+(u.cap?' · 满绊':cfg.rank?' · 绊 '+cfg.rank:'')+'</small>','unitInfo',a.name)}${btn('status:'+a.no,cfg.missing?'未持有':cfg.off?'已排除':icon('check')+' 参与','state')}</section>`
 }).join('')||'<p class="emptyResult">没有符合条件的从者</p>'}</div>`
}
function edit(n){
 const u=portrait(n),cfg=S.box[n]||{}
 dialogState={kind:'edit',n}
 show(u.name,`<div class="profile">${accountAvatar(n)}<div><small>NO. ${n}${cfg.crowned&&!cfg.missing?' · 账号冠位':''}${cfg.points!=null?' · 导入时羁绊 '+fmt(cfg.points):''}</small><h2>${classes[u.cls]||'其他'} · ★${u.rarity}</h2></div></div>
 <div class="form">
 ${field('持有状态',select('boxStatus',cfg.missing?'off':cfg.off?'skip':'on',[['on','持有 · 参与'],['skip','持有 · 排除'],['off','未持有']],'持有状态'))}
 ${field('战斗形态（相同特性合并）',select('form',cfg.form||0,u.forms.map((a,i)=>[i,a.n+' · '+a.c+' COST']),'形态'))}
 ${field('羁绊等级',num('rank',cfg.rank||0,15,0,'等级'))}
 ${field('额外活动加成 %',num('bonus',cfg.bonus||0,1000,0,'个人加成'))}
 </div><label class="check"><input type="checkbox" id="cap" ${cfg.cap?'checked':''}> 已达当前上限，暂停获取羁绊</label>
 <div class="line end">${btn('commit','保存设置','primary')}</div>`)
}
function equipment(){
 return title(btn('stock:all','全部满破一张')+btn('stock:none','全部清零')+accountButton())+`<div class="line note inventoryNote"><span>数量为 0 的礼装不参与配队，助战礼装独立选择。</span><span>同效果的英灵肖像、逢魔和极点各合并为一项</span></div>
 <div class="equipment">${db.ces.map(c=>{
 const [m,l]=inventory(S,c)
 return `<section class="item ${!m&&!l?'disabled':''}"><div class="line">${pic(c)}<div><h3>${esc(c.name)}</h3><small>${esc(c.desc)} ${c.direct?'+'+c.direct:'+'+c.rate+'%'} · ${c.cost} COST</small></div></div><div class="line">
 ${field(c.low===c.rate?'持有':c.no===910?'满破 · 助战 15%':'满破',num('stock.'+c.no+'.0',m,9999,0,c.name+' 满破数量'))}
 ${c.low===c.rate?'':field('未破 +'+c.low+'%',num('stock.'+c.no+'.1',l,9999,0,c.name+' 未破数量'))}</div></section>`
 }).join('')}</div>`
}
function show(label,html,wide=false){
 modal.className=wide?'wide':''
 modal.innerHTML='<div class="line modalTitle"><h2>'+esc(label)+'</h2>'+btn('close',icon('close'),'smallbtn','关闭')+'</div>'+html
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function pick(kind,i){
 dialogState={kind,i,f:newFilters()}
 show(({pick:'选择从者',target:'主刷从者',row:'校对从者',review:'校对编队'})[kind],toolbar(dialogState.f)+'<div class="picker" id="picker"></div>',true)
 drawPicker();if(!android)$('#q').focus()
}
function drawPicker(){
 const {f,kind}=dialogState
 let arr=filtered(f)
 if(kind==='pick'||kind==='target')arr=arr.filter(a=>unit(db,S,a.no).legal)
 const picker=$('#picker')
 picker.scrollTop=0
 picker.innerHTML=arr.map(a=>{
    const u=unit(db,S,a.no)
    return btn('choose:'+a.no,accountAvatar(a.no)+'<b>'+esc(short(a))+'</b><small>'+(classes[a.cls]||'其他')+' · '+u.cost+' COST'+(S.box[a.no]?.missing?' · 未持有':u.off?' · 已排除':'')+'</small>','pickUnit '+(u.off?'disabled':''),a.name+' #'+a.no)
 }).join('')||'<p class="emptyResult">没有符合条件的从者</p>'
}
function pickce(i,k){
 const a=S.slots[i]
 dialogState={kind:'ce',i,k}
 show(a.sup?'选择助战礼装':k==='ce'?'选择概念礼装':'选择冠位奖励礼装',`
 <div class="line tools">${btn('equip:0','移除礼装')}${k==='ce'?field('作战礼装 COST',num('other',12,12,0,'其他 COST'))+btn('other','占位并锁定'):''}</div>
 <div class="cegrid">${db.ces.map(c=>{
    const [m,l]=inventory(S,c)
    const opt=(key,n)=>{const v=effect(db,key,a.sup);return btn('equip:'+key,(key<0?'未破 ':'')+(v.direct?'+'+v.direct:'+'+v.rate+'%')+(a.sup?'':' ×'+n),!a.sup&&!n?'muted':'')}
    return `<div class="${!a.sup&&!m&&!l?'missing':''}">${pic(c)}<b>${esc(c.name)}</b><small>${esc(c.desc)} · ${c.cost} COST</small><div class="actions">${opt(c.no,m)}${c.low!==c.rate?opt(-c.no,l):''}</div></div>`
 }).join('')}</div>`,true)
}
function phoneResults(rows,res,next){
 const name=i=>esc(short(portrait(rows[i].no)))
 return title(btn('addrow',icon('add')+'手动添加','link')+btn('upload:result',icon('scan')+'识别结算图','primary'))+`
 <div class="line calcMeta">
   <span>单场全队 <b>+${fmt(res.reduce((n,x)=>n+x.gain,0))}</b></span>
   <label class="check"><input type="checkbox" data-field="ap.doubled" ${S.ap.doubled?'checked':''}> 截图已用茶壶</label>
 </div>
 <div class="bondList">
 ${rows.length?`<div class="bondLine caption"><span>从者</span><span>单场实得</span><span>NEXT 剩余</span><span>还需场次</span></div>
 ${rows.map((r,i)=>`<div class="bondLine ${i===selected?'selected':''}">
   ${btn('row:'+i,avatar(r.no)+'<span>'+name(i)+'</span>','rowPick','更换从者 · '+short(portrait(r.no)))}
   ${btn('editBond:'+i,`<span>+${fmt(res[i].gain)}<small>${fmt(r.base)} + ${fmt(r.bonus)}</small></span><span>${fmt(r.remain)}${icon('pen')}</span>`,'editBond'+(r.check?' loss':''),`校对羁绊，单场 ${res[i].gain}，剩余 ${r.remain}`)}
   ${btn('plan:'+i,fmt(res[i].runs)+' 场','runbtn')}
 </div>`).join('')}
 <div class="line bondSummary">
   ${next!==undefined?`<span class="nextUpgrade">最先升级<strong>${name(next)}</strong><b>${fmt(res[next].runs)} 场</b></span>`:'<span></span>'}
   ${btn('toTeam','带入配队 '+icon('arrow'),'link')}
 </div>`:btn('upload:result',icon('upload')+'选择战斗结算截图','emptyUpload')}
 </div>`
}
function editBond(i,r=S.rows[i]){
 const adding=i===S.rows.length
 show(adding?'手动添加':'校对羁绊',`${adding?'':`<div class="profile">${avatar(r.no)}<b>${esc(short(portrait(r.no)))}</b></div>`}
 <div class="bondFields">${[['base','基础'],['bonus','额外加成'],['remain','NEXT 剩余']].map(([k,label])=>
   field(label,num(k,r[k],k==='remain'?99999999:999999,0,label))).join('')}</div>
 <div class="line end">${adding?'':btn('removeRow:'+i,'移除此行','link')}${btn('close','取消')}${btn('saveBond:'+i,'确认','primary')}</div>`)
}
function calculator(){
 const a=S.ap,rows=S.rows,res=rows.map(r=>estimate(r,a))
 const populated=rows.map((r,i)=>i).filter(i=>res[i].runs)
 const all=selected===-1
 if(selected>=rows.length)selected=0
 const runs=all?Math.max(0,...res.map(t=>t.runs)):res[selected]?.runs||0
 const next=populated.sort((i,j)=>res[i].runs-res[j].runs)[0]
 const cost=budget(runs,a)
 const apples=`<div class="fruitlist">${fruits.map((f,i)=>`<div class="fruit f${i}"><div>${icon('apple')}<b>${f}苹果</b><span>+${cost.rates[i]} AP</span></div><strong>${fmt(cost.counts[i])} <small>个</small></strong></div>`).join('')}</div>`
 const summary=`<div class="subTotal" aria-live="polite"><b>${runs?fmt(runs)+' 场 · 共 '+fmt(cost.total)+' AP':'等待计算'}</b><strong>需补充 ${fmt(cost.need)} AP</strong></div>`
 const plan=rows.length?select('plan',selected,[...rows.map((r,i)=>[i,(i+1)+' · '+short(portrait(r.no))]),[-1,'全员各升一级']],'预算对象'):''
 const csv=(k,name,max,min=0,disabled=false)=>field(name,num('ap.'+k,disabled?0:a[k],max,min,name,disabled))
 const fields=csv('cost','每场 AP',200,1)+csv('max','体力上限',300,2)+csv('now','当前 AP',9999)+csv('minutes','可自回分钟',999999)+csv('pots','后续茶壶数',99999,0,!a.doubled)
 const silver=num('ap.silver',a.silver||0,300,0,'银苹果实际恢复')
 const heading=`<div class="line resultTitle"><h2>苹果预算${phone()?btn('helpBudget',icon('info'),'smallbtn','计算说明'):''}</h2>${summary}${plan}</div>`
 if(phone())return phoneResults(rows,res,next)+heading+apples+`<div class="apfields">${fields}${field('银苹果恢复',silver)}</div>`
 const controls=`<div class="apfields">${fields}</div>
 <div class="line note">${field('银苹果实际恢复（0 为上限一半向下取整）',silver)}</div>
 <details class="budgetHelp" ${$('.budgetHelp')?.open?'open':''}>
 <summary>计算说明 ${icon('down')}</summary>
 <p>每种苹果按单独使用计算。每 5 分钟自回 1 AP，全员升级取所需场次的最大值。</p>
 </details>`
 const rowInput=(r,i,key,label,max=999999)=>`<td data-label="${label}">${num('rows.'+i+'.'+key,r[key],max,0,label)}</td>`
 return title(btn('addrow',icon('add')+'手动添加','link')+`<div class="resultUpload">${btn('upload:result',icon('scan')+'识别结算图','primary')}
 <label class="check"><input type="checkbox" data-field="ap.doubled" ${a.doubled?'checked':''}> 截图已用茶壶</label></div>`)+
 `<button class="drop ${rows.length?'mini':''}" data-act="upload:result">${icon('upload')}<b>拖入战斗结果截图，或按 Ctrl + V 粘贴</b></button>
 ${rows.length?`<div class="scroll panel"><table class="rows"><thead><tr><th>从者</th><th>基础</th><th>额外加成</th><th>单场实得</th><th>NEXT 剩余</th><th>还需场次</th><th></th></tr></thead><tbody>
 ${rows.map((r,i)=>`<tr class="${selected===i?'selected':''}">
   <td>${btn('row:'+i,avatar(r.no)+'<span>'+esc(short(portrait(r.no)))+(r.check?' · 核对':'')+'</span>','rowPick')}</td>
   ${rowInput(r,i,'base','基础')}${rowInput(r,i,'bonus','额外加成')}
   <td>+${fmt(res[i].gain)}</td>${rowInput(r,i,'remain','NEXT 剩余',99999999)}
   <td>${btn('plan:'+i,fmt(res[i].runs)+' 场','runbtn')}</td>
   <td>${btn('removeRow:'+i,icon('close'),'smallbtn','移除这一行')}</td>
 </tr>`).join('')}
 </tbody></table></div>
 <div class="line note bondSummary"><span>单场全队 <b>+${fmt(res.reduce((n,x)=>n+x.gain,0))}</b></span>
 ${next!==undefined?`<span class="nextUpgrade">最先升级<strong>${esc(short(portrait(rows[next].no)))}</strong><b>${fmt(res[next].runs)} 场</b></span>`:''}
 ${btn('toTeam','带入配队 '+icon('arrow'),'link')}</div>`:''}
 ${heading}${apples}${controls}`
}

let review=[],busy=false
function confirmParty(){
 show('核对编队',`<p>按从左到右排列，检查漏识别的空位并指定助战。未识别的礼装留空，满破与冠位需手动核对。</p><div class="review">${review.map((r,i)=>`<div>
 ${btn('review:'+i,avatar(r.no)+'<span>'+esc(short(portrait(r.no)))+'</span>','pickUnit')}
 <small>${r.ce?db.ce[r.ce].name:r.no?'礼装待确认':'空位'}</small>
 ${btn('support:'+i,r.sup?'✓ 助战':'设为助战',r.sup?'chosen':'')}
 ${i<5?btn('shift:'+i,icon('swap'),'smallbtn','与右侧换位'):''}</div>`).join('')}</div>
 <div class="line end">${btn('commitParty','替换当前编队','primary')}</div>`,true)
}
function importRows(list,party){
 const fresh=initial(),sup=S.slots.find(a=>a.sup)
 S.slots=fresh.slots.map((a,i)=>({...a,grand:false,no:list[i]?.no||0,ce:list[i]?.ce||0,extra:0,sup:party?!!list[i].sup:i===5,lock:party?!!list[i].sup:i===5}))
 if(!party){
    S.slots[5]={...sup}
    if(list[0]?.base)S.base=list[0].base
 }

 if(S.mode==='grand'&&S.slots.some(a=>a.no&&!unit(db,S,a.no).legal))S.mode='normal'
 S.target=S.slots.find(a=>!a.sup&&a.no)?.no||0
 page=0;auto=false;modal.close();change(true)
}
async function analyze(blob,type){
 if(busy||(!blob&&!android))return
 busy=true
 show('本地识别中','<p class="loading">正在匹配'+(type==='party'?'编队卡面与礼装':'头像与羁绊数字')+'…</p>')
 const loading=modal.querySelector('.loading')
 try{
   const {rows,kind,cancelled}=await post(type,android?'':blob)
   if(!modal.open||!loading.isConnected)return
   if(cancelled){modal.close();return}
   if(kind==='result'){
      clear();S.rows=rows;selected=0;page=1;modal.close();save();render()
      if(!phone()||rows.length!==5||rows.some(r=>r.check||!r.no))toast('已识别 '+rows.length+' 名从者，请核对数字和人数')
   }else{
      review=Array.from({length:6},(_,i)=>({...rows[i],sup:i===5}))
      confirmParty()
   }
 }catch(e){if(loading.isConnected){modal.close();toast(e.message)}}
 finally{busy=false}
}
function optimize(){
 clear();worker=new Worker(workerUrl,{type:'module'})
 job='计算中'
 worker.onmessage=({data})=>{
   if(data.count){$('#work').textContent='已筛选 '+fmt(data.count)+' 组';return}
   stop()
   if(data.error)toast(data.error)
   else results=data.list
   render()
   if(results.length&&phone())$('main').scrollTop=0
   else if(results.length){
     const options=document.querySelector('.options')
     options.classList.add('entering')
     options.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
   }
 }
 worker.onerror=e=>{stop();render();toast('计算失败，请检查设置');console.error(e.message)}
 worker.postMessage({db:raw,s:S,fixed:!auto})
 render()
}
function slotPick(kind,i,n){
 if(kind==='row'){S.rows[i].no=n;S.rows[i].check=false}
 if(kind==='target'){S.target=n}
 if(kind==='pick'){
   const a=S.slots[i]
   if(n&&!a.sup&&S.slots.some((o,j)=>j!==i&&!o.sup&&o.no===n))return toast(android?'该从者已在队中，可点「换位」调整':'该从者已在队中，可拖动换位')

   if(a.no===S.target&&!a.sup)S.target=n
   a.no=n
   if(!n&&!a.sup){a.ce=a.extra=0;a.lock=a.cl=a.el=a.grand=false}
 }
 if(kind==='review'){review[i].no=n;return confirmParty()}
 modal.close();change(kind==='pick')
}
function cfgStatus(n,type){
 const c=S.box[n]??={}
 c.off=type!=='on';c.missing=type==='off'
}
function requireEdit(){
 if(results.length||job){toast(job?'请先中止搜索':'请先采用方案或返回原队伍');return false}
 return true
}
const val=key=>document.querySelector('#modal [data-field="'+key+'"]').value
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-act]')
 if(!button)return
 const [a,v,k]=button.dataset.act.split(':'),i=Number(v),slot=S.slots[i]
 if(['toggle','pick','pickce','crown','target','empty','settarget'].includes(a)&&!requireEdit())return
 if(a==='page'){page=i;clear();render();window.scrollTo(0,0)}
 if(a==='filterClass'||a==='filterRarity'){
   const f=modal.open?dialogState.f:filters
   if(v===''){
     Object.assign(f,newFilters())
     const tools=button.closest('.tools')
     tools.querySelector('#q').value=''
     tools.querySelector('[data-field="filter.status"]').value=''
   }else{
     const [group,key]=a==='filterClass'?[f.classes,v]:[f.rarities,i]
     if(group.has(key))group.delete(key)
     else group.add(key)
   }
   filterServantCards()
 }
 if(a==='close')modal.close()
 if(a==='more')show('羁绊助手',`<div class="line">${$('.utilities').innerHTML}</div><p class="note">FGO 国服　${esc($('.edition small')?.textContent||'')}</p>`)
 if(a==='settings'){settingsOpen=!settingsOpen;render();$('main').scrollTop=0}
 if(a==='rules')rules()
 if(a==='adjust'){S.adjust=!S.adjust;change()}
 if(a==='account')return openAccount()
 if(a==='simulator')return simulatorPanel()
 if(['prepare','capture','reqable','recent'].includes(a))return startSim(a)
 if(a==='restoreProxy')return startSim('restore')
 if(a==='stopSim'){
   button.disabled=true
   button.textContent='正在停止…'
   return simulatorCall('stop',{token:simToken}).catch(()=>{button.disabled=false})
 }
 if(['copyGacha','saveGacha','copyPath'].includes(a))return exportGacha(button,a)
 if(a==='accountFile')return $('#accountFile').click()
 if(a==='applyAccount')return commitAccount()
 if(a==='update'&&requireEdit())return updateCatalog()
 if(a==='matrix')matrix()
 if(a==='swap'&&requireEdit()){
   show('选择两位成员换位','<div class="swapGrid">'+S.slots.map((s,j)=>
     btn('swapSlot:'+j,avatar(s.no)+'<b>'+(j+1)+' · '+(s.sup?'助战':s.no?esc(short(portrait(s.no))):'空位')+'</b>','pickUnit')
   ).join('')+'</div>')
 }
 if(a==='swapSlot'){
   const first=modal.querySelector('.swapGrid [aria-pressed=true]')
   if(!first||first===button)return button.setAttribute('aria-pressed',String(!first))
   const j=Number(first.dataset.act.split(':')[1])
   ;[S.slots[i],S.slots[j]]=[S.slots[j],slot]
   modal.close();change(true)
 }
 if(a==='detail')detail(i)
 if(a==='kind'){auto=!!i;clear();render()}
 if(a==='empty'){
   show('清空编队','<p>将移除当前队员、礼装与锁定。保留持有名单和计算设置。</p><div class="line end">'+btn('close','取消')+btn('emptyyes','清空编队','primary')+'</div>')
 }
 if(a==='emptyyes'){
    for(const x of S.slots)Object.assign(x,{no:0,ce:0,cl:false,extra:0,el:false,lock:x.sup,grand:false})
    S.target=0;modal.close();change(true)
 }
 if(a==='toggle'){slot[k]=!slot[k];change()}
 if(a==='crown'){
   slot.grand=!slot.grand
   if(!slot.grand){slot.extra=0;slot.el=false}
   change(true)
 }
 if(a==='settarget'){S.target=slot.no;S.goal='both';auto=true;modal.close();change()}
 if(['target','pick','row','review'].includes(a))pick(a,i)
 if(a==='choose'||a==='remove')slotPick(dialogState.kind,dialogState.i,a==='remove'?0:i)
 if(a==='pickce')pickce(i,k)
 if(a==='equip'||a==='other'){
   const {i:n,k:key}=dialogState,o=S.slots[n]
   const id=a==='other'?10000+Math.max(0,Math.min(12,Math.trunc(+val('other')))):i
   o[key]=id;o[key==='ce'?'cl':'el']=!!id
   modal.close();change(true)
 }
 if(a==='solve'){settingsOpen=false;optimize()}
 if(a==='helpBudget')show('计算说明','<p>每种苹果按单独使用计算。银苹果恢复填 0 时按体力上限的一半向下取整。每 5 分钟自回 1 AP，全员升级取所需场次的最大值。</p>')
 if(a==='editBond')editBond(i)
 if(a==='saveBond'){
   if(i===S.rows.length){S.rows.push({no:0});selected=i}
   const r=S.rows[i]
   for(const el of modal.querySelectorAll('.bondFields input'))r[el.dataset.field]=Math.min(+el.max,Math.max(0,Math.trunc(+el.value)))
   r.check=false;modal.close();change()
 }
 if(a==='stop'||a==='back'){clear();render()}
 if(a==='preview'){preview=i;render()}
 if(a==='apply'){S.slots=results[preview].slots;change(true);toast('已保存编队')}
 if(a==='upload'){
   if(android)return analyze(null,v)
   importType=v;file.value='';file.click()
 }
 if(a==='support'){review.forEach((r,j)=>r.sup=i===j);confirmParty()}
 if(a==='shift'){[review[i],review[i+1]]=[review[i+1],review[i]];confirmParty()}
 if(a==='commitParty')importRows(review,true)
 if(a==='toTeam'){
    if(S.rows.some(r=>!r.no))return toast('请先核对未识别的从者')
    show('带入配队','<p>将按结算顺序更新自有队员与基础羁绊，助战放到第六位。结算图里没有礼装信息，原自有礼装与锁定会清空。</p><div class="line end">'+btn('close','取消')+btn('toTeamYes','替换队伍','primary')+'</div>')
 }
 if(a==='toTeamYes')importRows(S.rows,false)
 if(a==='addrow'){
    if(S.rows.length>=5)return toast('最多填写五名己方从者')
    const row={no:0,base:S.base,bonus:0,remain:0}
    if(phone())return editBond(S.rows.length,row)
    S.rows.push(row);selected=S.rows.length-1;save();render()
 }
 if(a==='removeRow'){modal.close();S.rows.splice(i,1);selected=0;save();render()}
 if(a==='plan'){selected=i;render()}
 if(a==='edit')edit(i)
 if(a==='commit'){
    const n=dialogState.n;cfgStatus(n,val('boxStatus'))
    const limit=(k,max)=>Math.max(0,Math.min(max,Math.trunc(+val(k))))
    Object.assign(S.box[n],{rank:limit('rank',15),form:+val('form'),bonus:limit('bonus',1000),cap:$('#cap').checked})
    modal.close();change()
 }
 if(a==='status'){cfgStatus(i,S.box[i]?.off?'on':'skip');save();drawRoster()}
 if(a==='batch'||a==='stock'){
    const n=a==='batch'?filtered(filters).length:db.ces.length
    show('批量修改','<p>将覆盖 '+n+(a==='batch'?' 名筛选结果的持有或参与状态':' 类礼装的满破和未破数量')+'。确定要'+button.textContent+'吗？</p><div class="line end">'+btn('close','取消')+btn('batchYes:'+v+':'+a,'确认修改','primary')+'</div>')
 }
 if(a==='batchYes'){
    if(k==='batch')filtered(filters).forEach(u=>cfgStatus(u.no,v))
    else for(const c of db.ces)S.stock[c.no]=[Number(v==='all'),0]
    modal.close();change()
 }
})
function filterServantCards(){
 const selector=modal.open?'#picker':'#roster .grid'
 const previous=$(selector).querySelectorAll('.pickUnit,.unitInfo')
 refilter()
 if(!modal.open)window.scrollTo(0,0)
 const grid=$(selector)
 if(grid.querySelector('.emptyResult')||matchMedia('(prefers-reduced-motion: reduce)').matches)return

 // Measure the visible rows before starting any animation. Keep unchanged slots still.
 const cards=grid.children,columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length
 const bottom=Math.min(innerHeight,grid.getBoundingClientRect().bottom)
 let end=0
 while(end<cards.length&&cards[end].getBoundingClientRect().top<bottom)end+=columns
 for(let i=0;i<Math.min(end,cards.length);i++){
   const card=cards[i],button=modal.open?card:card.firstElementChild
   if(previous[i]?.dataset.act===button.dataset.act)continue
   const delay=Math.min(260,Math.floor(i/columns)*66+(i%columns)*22)
   card.style.animation=`servantIn 260ms var(--ease) ${delay}ms backwards`
 }
}
function refilter(){
 const f=modal.open?dialogState.f:filters
 const buttons=(modal.open?modal:app).querySelectorAll('.classFilters button,.rarityFilters button')
 for(const button of buttons)button.setAttribute('aria-pressed',filterPressed(f,...button.dataset.act.split(':')))
 if(modal.open)drawPicker();else drawRoster()
}
document.addEventListener('input',e=>{
 if(e.target.id==='q'){(modal.open?dialogState.f:filters).q=e.target.value;refilter()}
})
document.addEventListener('change',e=>{
 const el=e.target
 if(el.id==='accountFile')return loadAccount(el.files[0])
 if(el.closest('#accountPreview')){
   modal.querySelector('[data-act="applyAccount"]').disabled=!modal.querySelector('#accountPreview input:checked')
   return
 }
 if(el===file)return analyze(file.files[0],importType)
 if(!el.dataset.field)return
 const [a,b,c]=el.dataset.field.split('.')
 let x=el.type==='number'?Math.min(+el.max,Math.max(+el.min,Math.trunc(+el.value))):el.type==='checkbox'?el.checked:el.value
 if(a==='filter'){(modal.open?dialogState.f:filters)[b]=x;refilter();return}
 if(modal.open)return
 if(a==='stock'){
   S.stock[b]??=[...inventory(S,db.ce[b])];S.stock[b][c]=x
 }else if(a==='plan')selected=+x
 else if(c!==undefined)S[a][b][c]=x
 else if(b!==undefined)S[a][b]=x
 else S[a]=a==='ev'?+x:x
 if(a==='mode'){
    S.base=x==='grand'?4748:815

 }

 if(a==='goal'&&x!=='team'&&!S.target)S.target=S.slots.find(o=>o.no&&!o.sup)?.no||0
 clear();save()
 // Avoid losing the next click or keyboard Tab when a number field blurs.
 if(el.type==='number'){
   el.value=x
   if(page===3){el.closest('.item').classList.toggle('disabled',!S.stock[b].some(Boolean));return}
   if(page===0&&!$('.options')&&!$('#work')&&!$('.warn')&&evaluate(db,S).cost<=S.limit){
     const tmp=document.createElement('div');tmp.innerHTML=team()
     document.querySelectorAll('.gain,.stat,.teamBrief').forEach((o,i)=>{o.innerHTML=tmp.querySelectorAll('.gain,.stat,.teamBrief')[i].innerHTML})
     return
   }
   if(page===1){
      const tmp=document.createElement('div');tmp.innerHTML=calculator()
      for(const sel of ['.rows tr td:nth-child(4)','.runbtn','.bondSummary','.subTotal','.fruitlist']){
         const next=tmp.querySelectorAll(sel)
         document.querySelectorAll(sel).forEach((o,i)=>{if(next[i]&&!o.contains(el))o.innerHTML=next[i].innerHTML})
      }
      return
   }
 }
 change()
})

document.addEventListener('dragstart',e=>{
 const t=e.target.closest('[data-drag]')
 if(!t||!requireEdit()){e.preventDefault();return}
 drag=t.dataset.drag.split(':');e.dataTransfer.setData('text/plain',t.dataset.drag)
})
document.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))document.body.classList.add('dragging')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')})
document.addEventListener('drop',e=>{
 e.preventDefault();document.body.classList.remove('dragging')
 const dropped=e.dataTransfer.files[0]
 if(modal.open){
    if($('#accountFile'))return loadAccount(dropped)
    return
 }
 if(dropped){
    if(page>=2&&!dropped.type.startsWith('image/'))return loadAccount(dropped)
    return analyze(dropped,page===0?'auto':'result')
 }
 const el=e.target.closest('[data-drag]')
 if(!drag||!el)return
 const [k,i]=drag,[l,j]=el.dataset.drag.split(':'),a=S.slots[i],b=S.slots[j]
 if(k==='slot'&&l==='slot'){[S.slots[i],S.slots[j]]=[b,a]}
 else if(k!=='slot'&&l!=='slot'){
   if(k==='extra'&&b[l]>=10000||l==='extra'&&a[k]>=10000)return toast('奖励位只能装备报酬礼装')
   const x=k==='ce'?'cl':'el',y=l==='ce'?'cl':'el'
   ;[a[k],b[l]]=[b[l],a[k]];[a[x],b[y]]=[b[y],a[x]]
 }else return
 change(true)
})
document.addEventListener('dragend',()=>drag=null)
document.addEventListener('paste',e=>{
 if(modal.open&&$('#accountFile')){
    e.preventDefault()
    return loadAccount(e.clipboardData.files[0]||new Blob([e.clipboardData.getData('text/plain')]))
 }
 const img=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'))
 if(img&&!modal.open)analyze(img,page===0?'auto':'result')
})
modal.addEventListener('click',e=>{if(!syncing&&e.target===modal&&e.offsetX<0)modal.close()})
if(!android)setInterval(()=>fetch('/ping').catch(()=>{}),30000)
phoneView?.addEventListener('change',()=>{if(page<2)render()})
render()
if(sessionStorage.updated){toast(sessionStorage.updated);sessionStorage.removeItem('updated')}
