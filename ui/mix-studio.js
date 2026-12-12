"use strict";
const MST = { lane: 'Vol', undo: [], pair: '', dragging: false, pendingRender: false, soloShaped:false };
const msClone = value => JSON.parse(JSON.stringify(value));
const msClamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
function msDefault(h) {
  if(h.envelopes) return msClone(h.envelopes);
  const sh=mixCustomShape(h), sample=fn=>Array.from({length:5},(_,i)=>[i/4,msClamp(fn(i/4),0,1)]);
  return {aVol:sample(sh.a),bVol:sample(sh.b),aEq:sample(x=>1+(sh.aLo?.(x)||0)/24),bEq:sample(x=>1+(sh.bLo?.(x)||0)/24),aFx:sample(x=>sh.aLp?Math.log(20000/sh.aLp(x))/Math.log(20000/350):0),bFx:sample(x=>sh.bHp?Math.log(sh.bHp(x)/20)/Math.log(1800/20):0)};
}
function msVolume(env,part,x){const pts=env[part+'Vol']||[[0,1],[1,1]];if(x<=pts[0][0])return pts[0][1];for(let i=1;i<pts.length;i++)if(x<=pts[i][0]){const a=pts[i-1],b=pts[i];return a[1]+(b[1]-a[1])*(x-a[0])/Math.max(.0001,b[0]-a[0]);}return pts.at(-1)[1];}
function msWave(info,start,span,gain=()=>1) {
  if(!info?.peaks) return '<div class="ms-no-wave">Волна пока недоступна. Точки и кривые можно настроить вручную.</div>';
  const d=info.duration||1,peaks=info.detail?.peak||info.peaks;
  const sample=(values,t)=>{if(t<0||t>=d)return 0;const at=t/d*(values.length-1),j=Math.floor(at),f=at-j;return (values[j]||0)*(1-f)+(values[Math.min(j+1,values.length-1)]||0)*f;};
  const contour=(values,scale)=>{const heights=Array.from({length:640},(_,j)=>msClamp(sample(values,start+j/639*span)*scale*msClamp(gain(j/639),0,1),0,80));return 'M0 90 '+heights.map((v,j)=>`L${(j*1000/639).toFixed(2)} ${(90-v).toFixed(2)}`).join(' ')+' '+heights.map((_,j)=>{const at=639-j;return `L${(at*1000/639).toFixed(2)} ${(90+heights[at]).toFixed(2)}`;}).join(' ')+' Z';};
  return `<svg class="ms-amplitude" viewBox="0 0 1000 180" preserveAspectRatio="none" aria-label="Амплитуда звука с учётом кривой громкости"><path class="ms-sound-outer" d="${contour(peaks,120)}"/><path class="ms-sound-mid" d="${contour(info.detail?.mid||info.detail?.rms||peaks,info.detail?.mid?180:info.detail?.rms?150:76)}"/><path class="ms-sound-core" d="${contour(info.detail?.high||info.detail?.mean||peaks,info.detail?.high?140:info.detail?.mean?95:26)}"/></svg>`;
}
function msCurveSvg(env,part) {
 return `<svg class="ms-envelope" data-deck="${part}" viewBox="0 0 1000 180" preserveAspectRatio="none" aria-label="Кривая ${part==='a'?'первого':'второго'} трека">${['Vol','Eq','Fx'].map(lane=>{
 const pts=env[part+lane]||[[0,0],[1,0]];return `<g class="ms-${lane} ${MST.lane===lane?'selected':''}"><polyline points="${pts.map(([x,y])=>`${x*1000},${166-y*152}`).join(' ')}"/>${MST.lane===lane?pts.map(([x,y],i)=>`<circle tabindex="0" role="slider" aria-label="Точка ${i+1}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(y*100)}" data-point="${i}" data-lane="${lane}" cx="${x*1000}" cy="${166-y*152}" r="7"/>`).join(''):''}</g>`;}).join('')}</svg>`;
}
function msTime(value){const n=Math.max(0,value||0),m=Math.floor(n/60);return `${m}:${(n%60).toFixed(1).padStart(4,'0')}`;}
function msRuler(start,len){return Array.from({length:5},(_,j)=>`<span>${msTime(start+len*j/4)}</span>`).join('');}
function msPairMatches(tracks,query){const q=query.trim().toLocaleLowerCase();return tracks.slice(0,-1).map((t,i)=>({i,label:`${i+1}. ${t.title} → ${tracks[i+1].title}`,search:`${i+1} ${t.title} ${t.artist||''} ${tracks[i+1].title} ${tracks[i+1].artist||''}`.toLocaleLowerCase()})).filter(item=>!q||item.search.includes(q));}
function msPairPicker(page,p){
 const old=page.querySelector('[data-me-select="pair"]');if(!old)return;
 const wrapper=document.createElement('div');wrapper.className='ms-pair-picker';
 wrapper.innerHTML='<input class="ms-pair-search" type="search" role="combobox" aria-label="Найти трек или переход в миксе" aria-autocomplete="list" aria-expanded="false" aria-controls="ms-pair-results" placeholder="Найти трек или переход…" autocomplete="off"><div class="ms-pair-results" id="ms-pair-results" role="listbox" hidden></div>';
 old.replaceWith(wrapper);const input=wrapper.querySelector('input'),results=wrapper.querySelector('[role=listbox]');let items=[],at=0;
 input.value=msPairMatches(p.tracks,'')[MXUI.index]?.label||'';
 function render(){items=msPairMatches(p.tracks,input.value);at=msClamp(at,0,Math.max(0,items.length-1));results.innerHTML=items.length?items.map((item,k)=>`<button type="button" role="option" id="ms-pair-option-${k}" aria-selected="${k===at}" data-pick="${k}"><b>${esc(item.label)}</b><small>${esc(p.tracks[item.i].artist||'')} → ${esc(p.tracks[item.i+1].artist||'')}</small></button>`).join(''):'<p>В этом миксе ничего не найдено</p>';results.hidden=false;input.setAttribute('aria-expanded','true');if(items.length)input.setAttribute('aria-activedescendant',`ms-pair-option-${at}`);else input.removeAttribute('aria-activedescendant');results.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});}
 function close(){results.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
 function pick(index){const chosen=items[index];if(!chosen)return;MXUI.index=chosen.i;globalMixEditor();}
 input.onfocus=()=>{input.value='';at=0;render();};input.oninput=()=>{at=0;render();};
 input.onkeydown=e=>{if(e.key==='Escape'){close();input.value=msPairMatches(p.tracks,'')[MXUI.index]?.label||'';}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();at=msClamp(at+(e.key==='ArrowDown'?1:-1),0,Math.max(0,items.length-1));render();}else if(e.key==='Enter'){e.preventDefault();pick(at);}};
 results.onmousedown=e=>e.preventDefault();results.onclick=e=>{e.stopPropagation();const option=e.target.closest('[data-pick]');if(option)pick(+option.dataset.pick);};
 wrapper.onfocusout=e=>{if(!wrapper.contains(e.relatedTarget)){close();input.value=msPairMatches(p.tracks,'')[MXUI.index]?.label||'';}};
}
function globalMixEditor() {
 if(MST.dragging){MST.pendingRender=true;return;}
 legacyGlobalMixEditor();
 const editor=document.querySelector(".me-editor");
 if(!editor)return;
 const toggle=document.createElement("button");toggle.className="btn";toggle.textContent=MST.advanced?"Обычный редактор":"Точно настроить";
 editor.before(toggle);toggle.onclick=()=>{msStopSolo();MST.advanced=!MST.advanced;globalMixEditor();};
 if(!MST.advanced)return;
 document.querySelector('.me-page [data-me="play"]')?.remove();
 const p=globalMix(),i=MXUI.index,a=p.tracks[i],b=p.tracks[i+1];if(!a||!b)return;
 const page=document.querySelector('.me-page'),key=mixKey(a,b),h=mxPairSettings(p,i);
 msPairPicker(page,p);
 if(MST.pair!==key){if(typeof msStopSolo==='function')msStopSolo();MST.pair=key;MST.undo=[];}
 const infos=[a,b].map(t=>MXUI.cache.get(t.id)||mxCacheLoad(t.id));
 const durations=[a,b].map((t,k)=>Number(infos[k]?.duration||t.duration)||0);
 const len=msClamp(mixPair(a,b,mixOf(p)).len||8,0.3,120);
 const env=msDefault(h);
 const snapshot=()=>msClone(mixOf(p).tr[key]||{});
 function save(changes){MST.undo.push(snapshot());if(MST.undo.length>30)MST.undo.shift();mxSave(p,i,msClone(changes));const undo=page.querySelector("[data-ms-undo]");if(undo)undo.disabled=false;}
 const stage=page.querySelector('.me-stage');
 stage.classList.add('ms-stage');
 stage.innerHTML=`<div class="ms-region"><span>Переход · ${len.toFixed(1)} с</span><span>↔ Тяните волну для выбора участка</span></div>${['a','b'].map((part,k)=>{const start=k?h.in:Math.max(0,durations[0]-h.out-len);return `<div class="ms-deck" data-part="${part}"><div class="ms-wave-pan">${msWave(infos[k],start,len)}</div>${msCurveSvg(env,part)}<span class="ms-deck-name">${part.toUpperCase()}</span><div class="ms-ruler" data-ms-ruler="${part}">${msRuler(start,len)}</div><output class="ms-position" data-ms-position="${part}">${msTime(start)} → ${msTime(start+len)}</output><span class="ms-move-hint">↔ Перетащите звук</span></div>`;}).join('')}<i class="me-playhead" hidden></i><button class="me-play" data-me="hear" title="Прослушать переход">${icon('play')}</button>`;
 const timing=document.createElement('div');timing.className='me-timing';stage.after(timing);
 timing.insertAdjacentHTML('beforebegin',`<div class="ms-audition"><div class="ms-audition-buttons"><button class="btn" data-ms-solo="a">▶ Фрагмент A</button><button class="btn" data-ms-solo="b">▶ Фрагмент B</button><label><input type="checkbox" data-ms-solo-shape ${MST.soloShaped?'checked':''}> С кривой громкости</label></div><p data-ms-solo-status role="status"></p></div>`);
 for(const part of ['a','b'])stage.querySelector(`[data-part="${part}"]`).insertAdjacentHTML('beforeend',`<i class="ms-solo-playhead" data-ms-solo-line="${part}" hidden></i>`);
 page.querySelectorAll('[data-ms-solo]').forEach(button=>button.onclick=e=>{e.stopPropagation();const part=button.dataset.msSolo,k=part==='a'?0:1;msPlaySolo(part,k?b:a,key,k?h.in:Math.max(0,durations[0]-h.out-len),len,MST.soloShaped,x=>msVolume(env,part,x));});
 page.querySelector('[data-ms-solo-shape]').onchange=e=>{MST.soloShaped=e.target.checked;msStopSolo();};
 function refreshWave(part){const k=part==='a'?0:1;page.querySelector(`[data-part="${part}"] .ms-wave-pan`).innerHTML=msWave(infos[k],k?h.in:Math.max(0,durations[0]-h.out-len),len,x=>msVolume(env,part,x));}
 for(const part of ['a','b'])refreshWave(part);
 timing.innerHTML=`<div class="ms-tools">${[['Vol','Громкость'],['Eq','Бас'],['Fx','Фильтр']].map(([k,label])=>`<button class="ms-tool ms-${k} ${MST.lane===k?'active':''}" data-ms-lane="${k}">${label}</button>`).join('')}<button class="btn" data-ms-undo ${MST.undo.length?'':'disabled'}>Отменить</button><button class="btn" data-ms-delete aria-pressed="false">Удалить точку</button><button class="btn" data-ms-reset>Сброс кривых</button></div><p class="ms-help">Тяните точки по горизонтали и вертикали. Коснитесь свободного места на графике, чтобы добавить точку. Для удаления нажмите «Удалить точку», затем коснитесь внутренней точки.</p>${['a','b'].map((part,k)=>`<div class="ms-overview"><label>${k?'Второй трек · начало перехода':'Первый трек · конец перехода'}<output data-ms-label="${part}">${(k?h.in:Math.max(0,durations[0]-h.out)).toFixed(1)} с</output></label><div class="ms-full">${msWave(infos[k],0,durations[k]||1)}</div><input type="range" data-ms-cue="${part}" min="${k?0:Math.min(len,durations[k])}" max="${Math.max(0,durations[k]-(k?len:0))}" step="0.1" value="${k?h.in:durations[0]-h.out}" ${durations[k]?'':'disabled'} aria-label="${k?'Начало второго':'Конец первого'} трека"><input type="number" data-ms-number="${part}" min="${k?0:Math.min(len,durations[k])}" max="${Math.max(0,durations[k]-(k?len:0))}" step="0.1" value="${(k?h.in:Math.max(0,durations[0]-h.out)).toFixed(1)}" ${durations[k]?'':'disabled'} aria-label="Точная позиция в секундах"></div>`).join('')}<label class="ms-length">Наложение, секунды <input data-ms-length type="number" step="0.1" min="0.3" max="${Math.max(.3,Math.min(120,durations[0]-h.out||120,durations[1]-h.in||120))}" value="${len.toFixed(1)}"></label>`;
 page.querySelector('.me-curve-controls')?.remove();
 page.querySelector('.me-note').textContent='Громкость, бас и фильтр редактируются отдельно для каждого трека. Жёлтая линия — громкость, голубая — бас, розовая — фильтр. Настройки сохраняются автоматически.';
 page.querySelectorAll('[data-ms-lane]').forEach(el=>el.onclick=e=>{e.stopPropagation();MST.lane=el.dataset.msLane;globalMixEditor();});
 page.querySelector('[data-ms-undo]').onclick=e=>{e.stopPropagation();const old=MST.undo.pop();if(old){const tr={...mixOf(p).tr};tr[key]=old;p.mix={...mixOf(p),tr};saveGlobalMix();globalMixEditor();}};
 let deleting=false;
 const removeBtn=page.querySelector('[data-ms-delete]');
 removeBtn.onclick=e=>{e.stopPropagation();deleting=!deleting;removeBtn.setAttribute('aria-pressed',String(deleting));};
 page.querySelector('[data-ms-reset]').onclick=e=>{e.stopPropagation();save({envelopes:null});globalMixEditor();};
 function cueRaw(part,value){const k=part==='a'?0:1;const min=k?0:Math.min(len,durations[0]);const max=Math.max(min,durations[k]-(k?len:0));const v=msClamp(value,min,max);h[k?'in':'out']=k?v:durations[0]-v;const el=page.querySelector(`[data-ms-cue="${part}"]`);el.value=v;page.querySelector(`[data-ms-number="${part}"]`).value=v.toFixed(1);page.querySelector(`[data-ms-label="${part}"]`).textContent=msTime(v);const start=k?h.in:durations[0]-h.out-len;page.querySelector(`[data-ms-ruler="${part}"]`).innerHTML=msRuler(start,len);const pos=page.querySelector(`[data-ms-position="${part}"]`);pos.textContent=`${msTime(start)} → ${msTime(start+len)}`;if(value<min||value>max)pos.textContent+=' · Граница трека';}
 function cue(part,value){msStopSolo();cueRaw(part,value);refreshWave(part);}
 for(const type of ['cue','number'])page.querySelectorAll(`[data-ms-${type}]`).forEach(el=>{const part=el.dataset[type==='cue'?'msCue':'msNumber'];el.oninput=()=>{if(el.value!=='')cue(part,+el.value);};el.onchange=e=>{e.stopPropagation();save({out:h.out,in:h.in,seconds:len});globalMixEditor();};});
 page.querySelector('[data-ms-length]').onchange=e=>{e.stopPropagation();const input=e.target;save({seconds:msClamp(+input.value||.3,.3,+input.max),bars:4});globalMixEditor();};
 function commitCurves(){save({envelopes:env,style:'custom',seconds:len,bars:4});for(const part of ['a','b'])refreshWave(part);}
 function redraw(part){const old=stage.querySelector(`[data-deck="${part}"]`);const temp=document.createElement('div');temp.innerHTML=msCurveSvg(env,part);old.replaceWith(temp.firstElementChild);bindCurves(part);refreshWave(part);}
 function bindCurves(part){const svg=stage.querySelector(`[data-deck="${part}"]`);const laneKey=part+MST.lane;
  svg.addEventListener('pointerdown',e=>{if(e.target.closest('[data-point]')&&e.button===0){msStopSolo();MST.dragging=true;}});
  svg.addEventListener('pointermove',()=>queueMicrotask(()=>{if(svg.isConnected)refreshWave(part);}));
  for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(type,()=>{MST.dragging=false;});
  const coords=e=>{const r=svg.getBoundingClientRect();return [msClamp((e.clientX-r.left)/r.width,0,1),msClamp((166-(e.clientY-r.top)/r.height*180)/152,0,1)];};
  svg.onpointerdown=e=>{const circle=e.target.closest('[data-point]');
  if(deleting){e.stopPropagation();e.preventDefault();MST.dragging=false;return;}if(!circle||e.button!==0)return; e.preventDefault();e.stopPropagation();const index=+circle.dataset.point,pts=env[laneKey],before=msClone(pts);svg.setPointerCapture(e.pointerId);svg.onpointermove=move=>{const [x,y]=coords(move);pts[index]=[index===0?0:index===pts.length-1?1:msClamp(x,pts[index-1][0]+.002,pts[index+1][0]-.002),y];circle.setAttribute('cx',pts[index][0]*1000);circle.setAttribute('cy',166-y*152);circle.setAttribute('aria-valuenow',Math.round(y*100));svg.querySelector('.selected polyline').setAttribute('points',pts.map(([px,py])=>`${px*1000},${166-py*152}`).join(' '));};svg.onpointerup=()=>{svg.onpointermove=null;commitCurves();};svg.onpointercancel=()=>{svg.onpointermove=null;env[laneKey]=before;redraw(part);};};
  svg.onclick=e=>{if(deleting){
    const point=e.target.closest('[data-point]');if(!point)return;const j=Number(point.dataset.point),pts=env[laneKey];
    if(j===0||j===pts.length-1){toast('Крайние точки остаются на границах перехода');return;}
    pts.splice(j,1);commitCurves();deleting=false;removeBtn.setAttribute('aria-pressed','false');redraw(part);return;
  }if(e.target.closest('circle'))return;const pts=env[laneKey];if(pts.length>=32)return;const point=coords(e);if(pts.some(p=>Math.abs(p[0]-point[0])<.005))return;pts.push(point);pts.sort((a,b)=>a[0]-b[0]);commitCurves();redraw(part);};
  svg.oncontextmenu=e=>{e.preventDefault();const c=e.target.closest('[data-point]');if(!c)return;const j=+c.dataset.point,pts=env[laneKey];if(j===0||j===pts.length-1)return;pts.splice(j,1);commitCurves();redraw(part);};
  svg.onkeydown=e=>{const c=e.target.closest('[data-point]');if(!c||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const pts=env[laneKey],j=+c.dataset.point,pt=pts[j];if(e.key==='ArrowUp'||e.key==='ArrowDown')pt[1]=msClamp(pt[1]+(e.key==='ArrowUp'?.01:-.01),0,1);else if(j>0&&j<pts.length-1)pt[0]=msClamp(pt[0]+(e.key==='ArrowRight'?.01:-.01),pts[j-1][0]+.002,pts[j+1][0]-.002);commitCurves();redraw(part);stage.querySelector(`[data-deck="${part}"] [data-point="${j}"]`)?.focus();};
 }
 for(const part of ['a','b']){bindCurves(part);const pan=stage.querySelector(`[data-part="${part}"]`);pan.onpointerdown=e=>{
  if(e.target.closest('.ms-envelope')||e.button!==0)return;
  const k=part==='a'?0:1;if(!durations[k]){toast('Позиция станет доступна после загрузки длительности трека');return;}
  e.preventDefault();MST.dragging=true;MST.pendingRender=false;pan.classList.add('ms-dragging');
  msStopSolo();
  const start=e.clientX,initial=part==='a'?durations[0]-h.out:h.in,old={out:h.out,in:h.in};let changed=false;
  pan.setPointerCapture(e.pointerId);
  pan.onpointermove=move=>{changed ||= Math.abs(move.clientX-start)>1;cue(part,initial-(move.clientX-start)/pan.clientWidth*len);};
  const finish=cancel=>{pan.onpointermove=null;pan.onpointerup=null;pan.onpointercancel=null;pan.onlostpointercapture=null;pan.classList.remove('ms-dragging');MST.dragging=false;if(cancel){h.out=old.out;h.in=old.in;}else if(changed)save({out:h.out,in:h.in,seconds:len});globalMixEditor();};
  pan.onpointerup=()=>finish(false);pan.onpointercancel=()=>finish(true);pan.onlostpointercapture=()=>{if(MST.dragging)finish(true);};
 };}
 mxSyncPlayhead();
 msSyncSolo();
}
