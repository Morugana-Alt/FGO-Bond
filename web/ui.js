const paths={
 more:'M4 12h1m6.5 0h1m6.5 0h1',
 team:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 calc:'M5 2h14v20H5zM8 6h8M9 11h.3m5.4 0h.3M9 15h.3m5.4 0h.3M9 19h.3m5.4 0h.3',
 person:'M16.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0M4 21a8 7 0 0 1 16 0z',
 cards:'M8 5h12v16H8zM5 17l-3-14L15 1M14 9l3 4-3 4-3-4z',
 adjust:'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
 external:'M5 19 19 5M6 5h13v13',
 scan:'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M3 12h18',
 reset:'M4 11a8 8 0 1 1 2 7M4 5v6h6',close:'M6 6l12 12M6 18L18 6',
 lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 open:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0M12 14v3',
 add:'M12 5v14M5 12h14',crown:'M3 6l5 5 4-7 4 7 5-5-2 12H5zM6 21h12',
 arrow:'M2 12h20m-7-7 7 7-7 7',down:'M6 9l6 6 6-6',check:'M4 12l5 5L20 6',
 upload:'M4 16v5h16v-5M12 16V3M6 9l6-6 6 6',find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.5',
 swap:'M3 7h17l-4-4m5 14H4l4 4',pen:'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
 apple:'M12 7C0 1 1 19 8 21l4-1 4 1c7-2 8-20-4-14Zm0 0Q11 2 17 2q-1 4-5 5',
}
export const icon=k=>'<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'
export const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;')
export const fmt=n=>Number(n||0).toLocaleString('en-US')
export const short=s=>({169:'山鲁佐德',215:'斯卡蒂',284:'术呆',67:'美狄亚 Lily',330:'圣诞玛尔达',424:'岸波白野 ♂',425:'岸波白野 ♀'})[s?.no]||s?.name||'未选择'
export const btn=(key,content,style='',title='')=>`<button type="button" class="${style}" data-act="${key}" ${title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':''}>${content}</button>`
export const num=(key,val,max=999999,min=0,title='数值',disabled=false)=>`<input type="number" inputmode="numeric" aria-label="${esc(title)}" data-field="${key}" min="${min}" max="${max}" value="${val}"${disabled?' disabled':''}>`
export const select=(key,val,pairs,title)=>`<select data-field="${key}" aria-label="${title}">${pairs.map(([k,v])=>`<option value="${k}" ${String(k)===String(val)?'selected':''}>${esc(v)}</option>`).join('')}</select>`
export const field=(label,value)=>`<label class="field"><small>${label}</small>${value}</label>`
export const avatar=(no,missing=false)=>no?`<img class="avatar${missing?' missing':''}" loading="lazy" src="img/s${no}.png" alt="">`:`<span class="avatar empty">${icon('add')}</span>`
export const pic=c=>c?.no>0&&c.no<10000?`<img src="img/e${c.no}.png" alt="">`:`<i class="blank">${icon(c?.no?'cards':'add')}</i>`
