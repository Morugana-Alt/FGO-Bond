export const fruits=['黄金','白银','青铜','赤铜']
export function estimate(row,ap){
 const gain=row.base+row.bonus
 if(!gain||!row.remain)return {gain,runs:0,tea:0}
 const runsAtShownGain=Math.ceil(row.remain/gain)
 if(!ap.doubled)return {gain,runs:runsAtShownGain,tea:0}
 const tea=Math.min(ap.pots??0,runsAtShownGain)
 const remaining=Math.max(0,row.remain-tea*gain)
 const runs=tea+Math.ceil(remaining/(gain/2))
 return {gain,runs,tea}
}
export function budget(runs,ap){
 const total=runs*ap.cost
 const need=Math.max(0,total-ap.now-Math.floor(ap.minutes/5))
 const rates=[ap.max,ap.silver||Math.floor(ap.max/2),40,10]
 const counts=rates.map(r=>Math.ceil(need/r))
 return {total,need,rates,counts}
}
