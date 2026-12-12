"use strict";
// Isolated cue player: it never modifies the main queue or starts the next track.
const MS_SOLO={seq:0,el:null,hls:null,timer:null,part:null,pair:null,loading:false,start:0,end:0,shaped:false};
function msStopSolo(){
 MS_SOLO.seq++;clearInterval(MS_SOLO.timer);MS_SOLO.timer=null;
 const el=MS_SOLO.el;MS_SOLO.el=null;
 if(el){el.pause();el.removeAttribute('src');el.load();}
 MS_SOLO.hls?.destroy();MS_SOLO.hls=null;MS_SOLO.part=null;MS_SOLO.loading=false;msSyncSolo();
}
function msSyncSolo(){
 document.querySelectorAll('[data-ms-solo]').forEach(button=>{const active=button.dataset.msSolo===MS_SOLO.part;button.textContent=active?(MS_SOLO.loading?'■ Отменить загрузку':'■ Остановить фрагмент'):`▶ Фрагмент ${button.dataset.msSolo.toUpperCase()}`;button.setAttribute('aria-pressed',String(active));});
 document.querySelectorAll('.ms-solo-playhead').forEach(line=>{const active=line.dataset.msSoloLine===MS_SOLO.part;line.hidden=!active||MS_SOLO.loading;if(active&&MS_SOLO.el)line.style.left=`${Math.max(0,Math.min(100,(MS_SOLO.el.currentTime-MS_SOLO.start)/(MS_SOLO.end-MS_SOLO.start)*100))}%`;});
 const status=document.querySelector('[data-ms-solo-status]');if(status)status.textContent=MS_SOLO.part?(MS_SOLO.loading?'Загрузка выбранного фрагмента…':`${MS_SOLO.part.toUpperCase()} · ${msTime(MS_SOLO.el?.currentTime||MS_SOLO.start)} / ${msTime(MS_SOLO.end)}${MS_SOLO.shaped?' · с кривой громкости':' · исходная громкость'}`):'Послушайте A и B отдельно, затем ▶ между дорожками — весь переход.';
}
async function msPlaySolo(part,track,pair,start,len,shaped,gain){
 if(window.WaveSocial&&!window.WaveSocial.canPlay())return;
 if(MS_SOLO.part===part&&MS_SOLO.pair===pair){msStopSolo();return;}
 msStopSolo();const token=MS_SOLO.seq;
 stopFades();audio.pause();
 Object.assign(MS_SOLO,{part,pair,start,end:start+len,shaped,loading:true});msSyncSolo();
 try{
  const stream=await streamFor(track,true);if(token!==MS_SOLO.seq)return;
  if(!stream?.url)throw Error('Источник не вернул аудио');
  const el=new Audio();el.preload='auto';el.playbackRate=1;el.volume=0;MS_SOLO.el=el;
  const fail=()=>{if(token===MS_SOLO.seq){msStopSolo();toast('Не удалось воспроизвести фрагмент. Попробуйте другой источник.',5000);}};
  el.addEventListener('error',fail);el.addEventListener('ended',()=>{if(token===MS_SOLO.seq)msStopSolo();});
  let lastPosition=-1,stalledAt=performance.now();const waitingAt=performance.now();
  const tick=()=>{
   if(token!==MS_SOLO.seq)return;
   if(!document.querySelector('.me-page')||MS_SOLO.pair!==MST.pair){msStopSolo();return;}
   if(MS_SOLO.loading){if(performance.now()-waitingAt>25000)fail();return;}
   if(el.currentTime>=MS_SOLO.end-.025){msStopSolo();return;}
   if(Math.abs(el.currentTime-lastPosition)>.005){lastPosition=el.currentTime;stalledAt=performance.now();}else if(performance.now()-stalledAt>20000){fail();return;}
   const x=Math.max(0,Math.min(1,(el.currentTime-start)/len));el.volume=Math.max(0,Math.min(1,volNow()*(shaped?gain(x):1)));msSyncSolo();
  };
  MS_SOLO.timer=setInterval(tick,25);
  el.addEventListener('loadedmetadata',()=>{
   if(token!==MS_SOLO.seq)return;
   if(Number.isFinite(el.duration)){if(start>=el.duration){msStopSolo();toast('Выбранный фрагмент отсутствует в доступном аудио',4500);return;}MS_SOLO.end=Math.min(start+len,el.duration);}
   try{el.currentTime=start;el.volume=Math.max(0,Math.min(1,volNow()*(shaped?gain(0):1)));el.play().then(()=>{if(token!==MS_SOLO.seq){el.pause();return;}MS_SOLO.loading=false;stalledAt=performance.now();tick();}).catch(fail);}catch{fail();}
  },{once:true});
  if(stream.type==='hls'&&window.Hls&&Hls.isSupported())MS_SOLO.hls=makeHls(el,stream.url,fail,start);
  else{el.src=stream.url;el.load();}
 }catch(e){if(token===MS_SOLO.seq){msStopSolo();toast('Фрагмент: '+e.message,5000);}}
}
