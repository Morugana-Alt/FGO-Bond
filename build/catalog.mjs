import {readFileSync,writeFileSync} from 'node:fs';
import {buildServantForms} from './forms.mjs';
import {matchesBondCETrait} from '../web/core/bondBonusRules.js';
import {BOND_CE_TRAIT_MAP} from '../web/core/constants.js';
const get=name=>JSON.parse(readFileSync('tmp/'+name+'.json'));
const basic=new Map(get('basic').map(x=>[x.id,x]));
const traitMap={1973:'FSNServant',1949:'havingAnimalsCharacteristics',2020:'livingHuman',2052:'lawfulAndGood',2124:'casterClass',2142:'riderClass',2209:'hasCostume',2233:'lawfulAndFemale',2437:'starOrEvil',2509:'chaoticAndSevenKnights'};
const servants=[],ces=[],events=[],assets=[],equipIds={};
const file=url=>url.split('/').slice(-2).join('');
for(const s of get('svt')){
 if(!s.collectionNo||s.type==='enemyCollectionDetail'||s.flags.includes('onlyUseForNpc')) continue;
 const {collectionNo:no,name,rarity,id,className:cls}=s;
 const forms=buildServantForms(basic.get(id),s).map(({k,n,c,t})=>({k,n,c,hits:Object.keys(traitMap).filter(x=>matchesBondCETrait(traitMap[x],t,cls,id)).map(Number)}));
 servants.push({no,id,name,rarity,cls,forms});
 for(const key of ['ascension','costume'])for(const [idx,url] of Object.entries(s.extraAssets.faces[key]||{})){
 const narrow=s.extraAssets.narrowFigure[key]?.[idx];
 assets.push({no,kind:'s',face:file(url),narrow:narrow?file(narrow):null,idx});
 }
}
for(const c of get('ce')){
 const {collectionNo:id,name,cost}=c;
 if(!c.skills.some(a=>a.functions.some(f=>/friendship/i.test(f.funcType)))||c.skills.some(a=>a.detail?.includes('活动限定')))continue;
 const no=name.startsWith('英灵逢魔')?1973:name.startsWith('英灵肖像')?99:name.startsWith('英灵极点')?2512:id;
 const url=Object.values(c.extraAssets.equipFace.equip)[0];
 equipIds[c.id]=no;
 assets.push({no,kind:'e',face:file(url),idx:id});
 if(no!==id)continue;
 const trait=traitMap[no],desc=trait?BOND_CE_TRAIT_MAP[trait].name:'全体';
 const rates=c.skills.map(s=>Number(s.detail?.match(/牵绊点数增加([\d.]+)%/)?.[1]||0));
 if(!rates.at(-1)&&no!==99)throw Error(name);
 ces.push({no,name:name.split('：')[0],cost,desc,trait:!!trait,low:rates[0],rate:rates.at(-1),direct:no===99?50:0});
}
for(const e of get('evt')){
 const bonus={};
 for(const c of e.campaigns)if(['questFriendship','friendship'].includes(c.target)&&c.targetIds)for(const s of servants)if(c.targetIds.includes(s.id))
 bonus[s.no]=(bonus[s.no]||0)+(c.calcType==='multiplication'?(c.value-1000)/10:c.value);
 if(Object.keys(bonus).length&&e.startedAt>1704038400)events.push({id:e.id,name:e.name,date:new Date((e.startedAt+28800)*1000).toISOString().slice(0,10),bonus});
}
events.sort((a,b)=>b.date.localeCompare(a.date));
servants.sort((a,b)=>a.no-b.no);
ces.sort((a,b)=>b.rate-a.rate||a.no-b.no);
writeFileSync('web/catalog.json',JSON.stringify({servants,ces,events,equipIds}));
writeFileSync('tmp/assets.json',JSON.stringify(assets));
console.log(servants.length,ces.length,events.length,assets.length,servants[0],ces.map(c=>c.name));
