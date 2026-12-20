/* Desktop Wave 4.19.111 membrane shaders and particle renderer, adapted to the mobile playback lifecycle. */
(() => {
"use strict";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let bins, analyser;
// Bass onset against a rolling floor. Native decks provide a DSP envelope.
function onsetMeter() {
  let prev=0, floor=0, last=-Infinity, hit=0, id, stamp=0;
  return (time,level,key,enabled)=>{
    if(!enabled || !Number.isFinite(level) || id!==key || time-stamp>500){
      id=key; stamp=time; floor=prev=Number.isFinite(level)?level:0;
      last=-Infinity; return hit=0;
    }
    const dt=Math.max(0,time-stamp); stamp=time;
    hit*=Math.exp(-dt/145);
    const rise=level-prev;
    if(time-last>185 && rise>.038 && level>floor+.055 && level>.115){
      hit=Math.min(1,.32+rise*2.7+(level-floor)*.75);last=time;
    }
    floor+=(level-floor)*(1-Math.exp(-dt/370));
    prev=level;
    return hit;
  };
}
let renewMeter=0;
function musicEnergy() {
  if (audio.__na) {
    if (audio.paused || audio.ended) return 0;
    const now=performance.now();
    if(now>=renewMeter && effectsMove()){
      renewMeter=now+800;
      window.__waveNA?.meter?.();
    }
    const {visualLevel, visualAt} = audio.__na;
    return performance.now() - visualAt < 700 ? visualLevel : 0;
  }
  const tap = AX.ok && AX.fx;
  if (!tap || audio.paused || audio.ended) return 0;
  if (analyser !== tap) {
    analyser = tap;
    bins = new Uint8Array(tap.frequencyBinCount);
  }
  tap.getByteFrequencyData(bins);
  const hz = tap.context.sampleRate / tap.fftSize;
  const from = Math.max(1, Math.round(45 / hz));
  const to = Math.min(bins.length - 1, Math.max(from, Math.round(210 / hz)));
  let sum = 0;
  for (let bin = from; bin <= to; bin++) sum += bins[bin];
  return sum / ((to - from + 1) * 255);
}
window.waveLyricsEnergy=musicEnergy;
function effectsMove() {
  return !document.hidden && !S.bg &&
    root.dataset.fx !== "off" && root.dataset.waveEconomy !== "1" &&
    S.settings?.animation !== false && !reducedMotion.matches &&
    !document.body.matches(".fp-open,.ly-open,.has-custom-wallpaper");
}

function wavePearlAudioMeter(){
 let buffer=null,last=-Infinity,target=0,value=0;
 return {
  level:()=>value,
  update(now,dt,analyser){
   if(!analyser)target=0;
   else if(now-last>=50){
    last=now;
    if(!buffer||buffer.length!==analyser.fftSize)buffer=new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buffer);
    let sum=0;for(let i=0;i<buffer.length;i++)sum+=buffer[i]*buffer[i];
    const rms=Math.sqrt(sum/buffer.length);
    target=Math.min(1,Math.max(0,(rms-.003)*4.5));
   }
   value+=(target-value)*(1-Math.exp(-dt/(target>value?.075:.26)));
   if(value<.0001)value=0;
  }
 }
}
function startPearl(canvas){
 const meter=wavePearlAudioMeter(),beat=onsetMeter();let rippleClock=0,impact=0;
 const gl=canvas.getContext("webgl",{alpha:true,antialias:false,premultipliedAlpha:true,depth:false});
 if(!gl){canvas.remove();return;}
 const vertex=`
 precision mediump float;
 attribute vec2 position;
 uniform float time,shape,morph,station;
 uniform vec2 center,size; uniform vec3 pointer; uniform vec2 ripple;
 varying vec2 uv;
 varying vec3 normal;
 void main(){
  uv=position;
  float x=position.x,y=position.y;

  if(station>.5){
   // Travelling folds over a slowly twisting, area-preserving stretch.
   float a=3.9*x+2.35*y+time+.65*sin(3.1*y+shape);
   float b=5.8*y-1.6*x-time*.68+.82*sin(3.4*x+shape*.4);
   float c=7.6*x-4.1*y+time*.49+1.12*sin(2.4*y+time*.3);
   float r2=dot(uv,uv);
   float z=.19*sin(a)+.11*sin(b)+.044*sin(c)-.27*r2;
   vec2 slope=.19*cos(a)*vec2(3.9,2.35+2.015*cos(3.1*y+shape))+
     .11*cos(b)*vec2(-1.6+2.788*cos(3.4*x+shape*.4),5.8)+
     .044*cos(c)*vec2(7.6,-4.1+2.688*cos(2.4*y+time*.3))-.54*uv;
   vec2 delta=uv-pointer.xy;
   float d=dot(delta,delta);
   float lift=pointer.z*exp(-6.*d);
   float wave=13.*d-time*4.;
   z+=lift*(.16+.038*sin(wave));
   slope+=delta*lift*(.988*cos(wave)-12.*(.16+.038*sin(wave)));
   float radius=length(uv);
   float ring=radius*19.-ripple.y*5.2;
   float envelope=exp(-2.2*radius*radius);
   float strength=.028*ripple.x*envelope;
   z+=strength*sin(ring);
   slope+=uv/max(radius,.001)*strength*(19.*cos(ring)-4.4*radius*sin(ring));
   normal=normalize(vec3(-slope*(.92+.08*morph),1.));
   // Move the silhouette as well as the reflections. Keep the centre under the cover.
   float twist=.31*sin(1.13*time+2.6*r2)+.18*cos(1.9*time-3.*y);
   float ct=cos(twist),st=sin(twist);
   vec2 sheet=mat2(ct,st,-st,ct)*uv;
   float stretch=1.+.096*sin(1.73*time+.4*sin(time));
   vec2 q=sheet*vec2(stretch,.97/stretch);
   q+=vec2(.115*z+.057*r2*sin(3.2*y+time*1.6),.20*z+.065*r2*cos(3.6*x-time*1.42));
   gl_Position=vec4((center+q*size)*2.-1.,-.3*z,1.);
   return;
  }
  float a=3.4*x+2.6*y+time*.22+shape;
  float b=-2.2*x+4.8*y-time*.16-shape*.4;
  float c=7.1*x-1.6*y+time*.14;
  float fold=6.4*x+5.2*y+shape*.6+time*.12;
  float swell=2.3*x-2.7*y+shape*.4;
  float z=.30*sin(a)+.19*sin(b)+.09*sin(c)+.07*sin(fold)+morph*.12*sin(swell);
  float dx=1.02*cos(a)-.418*cos(b)+.639*cos(c)+.448*cos(fold)+morph*.276*cos(swell);
  float dy=.78*cos(a)+.912*cos(b)-.144*cos(c)+.364*cos(fold)-morph*.324*cos(swell);
  normal=normalize(vec3(-dx,-dy,1.));
  float tilt=.30+.10*sin(shape);
  vec2 projected=vec2(x+z*.20,y*cos(tilt)-z*sin(tilt));
  projected/=1.+y*.15;
  gl_Position=vec4((center+projected*size)*2.-1.,0.,1.);

 }`;
 const fragment=`
 precision mediump float;
 varying vec2 uv;
 varying vec3 normal;
 uniform float shape,visibility,station;
 uniform vec3 tint1,tint2; uniform float playing,visit; uniform sampler2D girl;
 void main(){
  float angle=atan(uv.y,uv.x);

  if(station>.5){
    float edge=.817+.091*sin(3.*angle+shape)+.046*cos(2.*angle-shape*1.43)
      +.027*sin(5.*angle+shape*.69)+.012*cos(7.*angle-shape);
    float r=length(uv)/edge;
    if(r>1.26)discard;
    vec3 n=normalize(normal);
    float lip=smoothstep(.82,1.,r);
    n=normalize(n+vec3(uv*lip*1.35,-.32*lip));
    vec3 v=reflect(vec3(0.,0.,-1.),n);
    float diffuse=.5+.5*dot(n,normalize(vec3(-.44,.72,1.)));
    float horizon=v.y+.23*v.x+.16*sin(4.*v.x+shape);
    float band=abs(horizon-.42-.12*sin(shape+uv.y*3.));
    float caustic=abs(.52*v.x+.7*v.y+.26*sin(3.5*uv.y-shape)-.24);
    float strip=exp(-band*band*33.);
    float rim=exp(-abs(r-.977)*86.);
    float fres=pow(max(0.,1.-n.z),1.65);
    vec3 film=.58+.42*cos(vec3(.1,2.18,4.27)+n.z*14.+horizon*3.+uv.x*2.);
    vec3 pearl=mix(vec3(.27,.39,.61),vec3(.93,.975,1.),diffuse*diffuse);
    if(visit>=0.){
      vec2 p=uv-vec2(1.9*visit-.95,.12*sin(visit*6.28));
      vec2 tc=.5+(p+.092*n.xy+.021*v.xy)*vec2(3.2,-1.47);
      float silhouette=texture2D(girl,tc).a*(1.-smoothstep(.72,.93,r));
      pearl=mix(pearl,vec3(.16,.19,.39),.6*silhouette);
    }
    pearl+=vec3(.11,.15,.19)*exp(-caustic*19.)+.16*strip+.15*v.z-.075*exp(-abs(horizon-.16)*9.);
    pearl+=film*(.33*fres+.34*rim+.37*exp(-band*56.));
    pearl+=.21*exp(-abs(band-.044)*62.)+.28*rim;
    pearl+=vec3(.18,.24,.31)*pow(max(0.,dot(v,normalize(vec3(-.5,.55,.88)))),22.);
    float opacity=visibility*(1.-smoothstep(.96,1.023,r));
    pearl=clamp(pearl*.90,0.,1.);
    vec3 dye=mix(tint1,tint2,smoothstep(-.68,.68,uv.x+.14*v.y));
    pearl=mix(pearl,dye+.065*film,playing*.76*smoothstep(.57,.98,r));
    float glow=playing*.78*exp(-abs(r-.94)*9.)*(1.-smoothstep(.79,.995,max(abs(uv.x),abs(uv.y))))*(1.-opacity);
    gl_FragColor=vec4(pearl*opacity+dye*glow,opacity+glow);
    return;
  }
  float edge=1.+.055*sin(angle*5.+shape)+.025*cos(angle*8.-shape);
  float radius=length(uv/vec2(1.,.88))/edge;
  float alpha=1.-smoothstep(.64,.94,radius);
  if(alpha<.005)discard;
  vec3 n=normalize(normal);
  vec3 light=normalize(vec3(-.5,.65,1.2));
  float diffuse=max(0.,dot(n,light));
  float spec=pow(max(0.,dot(reflect(-light,n),vec3(0.,0.,1.))),30.);
  float fresnel=pow(1.-max(0.,n.z),1.6);
  vec3 color=vec3(.87,.94,1.)*(.46+.52*diffuse)+vec3(.65*spec+.25*fresnel);
  float crease=1.-smoothstep(.0,.08,abs(n.x-.28*n.y));
  color+=vec3(.22*crease);

  gl_FragColor=vec4(clamp(color,0.,1.)*alpha*visibility,alpha*visibility);
 }`;
 function shader(type,source){
  const value=gl.createShader(type);gl.shaderSource(value,source);gl.compileShader(value);
  if(!gl.getShaderParameter(value,gl.COMPILE_STATUS)){gl.deleteShader(value);throw Error("Membrane shader unavailable");}
  return value;
 }
 let program;
 try{
  program=gl.createProgram();const v=shader(gl.VERTEX_SHADER,vertex),f=shader(gl.FRAGMENT_SHADER,fragment);
  gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error("Membrane program unavailable");
 }catch{canvas.remove();return;}
 gl.useProgram(program);
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 const vertices=[],segments=40;
 for(let y=0;y<segments;y++)for(let x=0;x<segments;x++){
  const l=x/segments*2-1,r=(x+1)/segments*2-1,b=y/segments*2-1,t=(y+1)/segments*2-1;
  vertices.push(l,b,r,b,l,t,l,t,r,b,r,t);
 }
 function upload(data){
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return buffer;
 }
 const surfaceBuffer=upload(vertices);
 const attribute=gl.getAttribLocation(program,"position");gl.enableVertexAttribArray(attribute);
 const uniforms=Object.fromEntries(["time","shape","morph","center","size","visibility","station","tint1","tint2","playing","pointer","visit","girl","ripple"].map(name=>[name,gl.getUniformLocation(program,name)]));
 canvas.width=560;canvas.height=340;
 gl.viewport(0,0,560,340);
 gl.uniform2f(uniforms.size,.58,.64);
 gl.uniform1f(uniforms.visibility,.86);
 gl.vertexAttribPointer(attribute,2,gl.FLOAT,false,0,0);

 const mini=document.createElement("canvas");
 mini.className="glass-mini-pearl";mini.width=520;mini.height=76;mini.setAttribute('aria-hidden','true');
 document.querySelector('#player .pl-surface')?.after(mini);
 const paint=mini.getContext('2d');let miniTime=-1;
 const logo=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,logo);
 for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
 const image=new Image();
 image.onload=()=>{
   const c=document.createElement('canvas');c.width=c.height=256;
   const ctx=c.getContext('2d');ctx.drawImage(image,0,0,256,256);
   const mask=ctx.getImageData(80,22,96,216),d=mask.data;
   for(let i=0;i<d.length;i+=4)d[i+3]=d[i]>200&&d[i+1]>170&&d[i+2]<180&&d[i+3]>128?255:0;
   c.width=108;c.height=228;ctx.putImageData(mask,6,6);
   const soft=c.cloneNode();const out=soft.getContext('2d');out.filter='blur(2px)';out.drawImage(c,0,0);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,soft);
 };
 image.src='assets/icon.png';
 let rect,px=0,py=0,mx=0,my=0,force=0,hover=0,visit=-1,delay=12,palette;
 // Keep independent, retargetable colour envelopes, including black covers.
 const shown=new Float32Array(6),from=new Float32Array(6),goal=new Float32Array(6);
 let fade=1,artMix=0,hold=0;
 function blendArt(dt){
   fade=Math.min(1,fade+dt/.95);
   const k=fade*fade*(3-2*fade);
   for(let i=0;i<6;i++)shown[i]=from[i]+(goal[i]-from[i])*k;
   if(palette)hold=.32;else hold=Math.max(0,hold-dt);
   artMix+=((hold>0?1:0)-artMix)*(1-Math.exp(-dt*4));
 }
 let energy=0,aspect=1,clock=0,frame=0,last=0,t=0,live=0,pulse=0,bend=0,track='',phase=0,mode=false;
 function place(){
  const stage=document.querySelector('#wv-stage');
  mode=!!stage&&document.body.classList.contains('on-wave');
  if(mode){
   if(canvas.parentElement!==stage)stage.prepend(canvas);
   canvas.classList.add('on-station');
   const b=rect=canvas.getBoundingClientRect();
   aspect=b.width/Math.max(1,b.height);
  }else if(canvas.parentElement!==document.body)document.body.prepend(canvas);
  canvas.classList.toggle('on-station',mode);
  const side=root.dataset.fx==='lite'?256:448;
  const w=mode?side:520,h=mode?side:76;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}
  blendArt(0);draw();sync();
 }
 const active=()=>effectsMove()&&(mode||!!S.current);
 function draw(){
  if(gl.isContextLost())return;
  gl.uniform1f(uniforms.station,1);
  gl.uniform2f(uniforms.ripple,mode?Math.min(1,energy*.6+impact):0,rippleClock);
  if(palette!==S.palette){
    palette=S.palette;
    if(palette){
     const ramp=rampFrom(palette);
     const greys=palette.grey&&(palette.greyShare>.28||!palette.colors?.length);
     ramp[1]=palette.ym?.average||(greys?palette.grey:palette.colors?.[0])||ramp[1];
     ramp[2]=palette.ym?.accent||palette.colors?.[greys?0:1]||ramp[1];
     from.set(shown);
     goal.set([...hx(ramp[1]),...hx(ramp[2])].map(v=>v/255));
     fade=artMix<.01?1:0;
     if(fade===1)shown.set(goal);
    }
  }
  gl.uniform3f(uniforms.tint1,shown[0],shown[1],shown[2]);
  gl.uniform3f(uniforms.tint2,shown[3],shown[4],shown[5]);
  gl.uniform1f(uniforms.playing,artMix*live);
  gl.uniform1f(uniforms.visit,mode?visit:-1);
  gl.uniform3f(uniforms.pointer,mx,my,mode?force:0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  if(mode){
   gl.uniform1f(uniforms.time,clock);
   gl.uniform1f(uniforms.shape,phase+clock*1.24+.56*Math.sin(clock*.9));
   gl.uniform1f(uniforms.morph,Math.sin(clock*.93)+pulse*.62+energy*.98+impact*.86);
   gl.uniform2f(uniforms.size,(.446+.023*impact)*Math.min(1,1.1/aspect),(.444+.026*impact)*Math.min(1,aspect/.9));
   gl.uniform2f(uniforms.center,.5+.026*Math.sin(clock*1.31),.52+.027*Math.cos(clock*1.18)+impact*.016);
   gl.uniform1f(uniforms.visibility,(root.dataset.glassTone==="dark" ? .48 : .82)+.12*pulse+.12*impact);
  }else{
    // Share the shader and the WebGL context, then copy only the small viewport.
    if(paint&&t-miniTime>.06&&S.current){
      miniTime=t;
      gl.viewport(0,0,520,76);
      gl.uniform2f(uniforms.center,.5,.5);
      gl.uniform2f(uniforms.size,.52,.79);
      gl.uniform1f(uniforms.visibility,.83);
      gl.uniform1f(uniforms.time,t*.47);
      gl.uniform1f(uniforms.shape,.45*Math.sin(t*.23));
      gl.uniform1f(uniforms.morph,Math.sin(t*.51));
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/2);
      paint.globalCompositeOperation="copy";
      paint.drawImage(canvas,0,canvas.height-76,520,76,0,0,520,76);
      gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);
    }else if(!S.current&&miniTime>=0){paint.clearRect(0,0,520,76);miniTime=-1}
    return;
  }
  gl.drawArrays(gl.TRIANGLES,0,vertices.length/2);
 }
 function tick(now){
  frame=0;if(!active())return;
  if(now-last>=(root.dataset.fx==="lite"?32:mode?14:32)){

   const dt=Math.min(70,now-last)/1000;
   blendArt(dt);
   live+=((audio.paused?0:1)-live)*(1-Math.exp(-dt*3));
   meter.update(now,dt,!audio.paused && AX.ok && AX.fx || null);
   const bass=musicEnergy();
   energy=audio.__na ? bass : meter.level();
   impact=beat(now,bass,S.current?.id,mode && !audio.paused && effectsMove());
   rippleClock+=dt*(.7+energy*.65);
   if(mode){
     const k=1-Math.exp(-dt*10);
     mx+=(px-mx)*k;my+=(py-my)*k;force+=(hover-force)*k;
     if(visit>=0){visit+=dt/9;if(visit>1)visit=-1}
     else if((delay-=dt)<=0){delay=26;if(Math.random()<.08)visit=0}
     const id=S.current?.id||'';
     if(track!==id){track=id;bend+=.34;pulse=.45}
     const step=bend*(1-Math.exp(-dt*1.55));phase+=step;bend-=step;
     pulse=Math.max(0,pulse-dt*1.05);
   }
   if(mode)clock+=dt*(.82+live*.44+energy*.39+pulse*.18);else t+=dt;last=now;draw();
  }
  frame=requestAnimationFrame(tick);
 }
 function sync(){
  if(gl.isContextLost()||!active()){cancelAnimationFrame(frame);frame=0;}
  else if(!frame){last=performance.now();frame=requestAnimationFrame(tick)}
 }
 const events=new AbortController(),opts={signal:events.signal};
 window.addEventListener('pointermove',e=>{
   if(!mode||!rect?.width||!rect.height){hover=0;return}
   px=((e.clientX-rect.left)/rect.width-.5)/(.468*Math.min(1,1.1/aspect));
   py=(.525-(e.clientY-rect.top)/rect.height)/(.437*Math.min(1,aspect/.9));
   hover=px*px+py*py<1.17?1:0;
 },opts);
 window.addEventListener('pointerout',e=>{if(!e.relatedTarget)hover=0},opts);
 let positionFrame=0;
 const schedule=()=>{if(!positionFrame)positionFrame=requestAnimationFrame(()=>{positionFrame=0;place()})};
 const observer=new MutationObserver(records=>{if(records.some(r=>r.target===root)||mode!==document.body.classList.contains('on-wave'))schedule();sync()});
 const geometry=new ResizeObserver(schedule);
 geometry.observe(document.querySelector('#content'));geometry.observe(canvas);
 window.addEventListener('resize',schedule,opts);

 let feedbackTimer;
 window.addEventListener('wave-pearl-pulse',e=>{
   pulse=1;bend+=e.detail==='like' ? .18 : -.18;
   const title=document.getElementById('wv-title');if(!title)return;
   clearTimeout(feedbackTimer);
   title.dataset.key='feedback';
   title.textContent=({like:'Мне нравится',unlike:'Убрано из любимых',dislike:'Больше не рекомендовать'})[e.detail]||'Моя волна';
   title.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:210,easing:'ease-out'});
   feedbackTimer=setTimeout(()=>{if(title.isConnected&&title.dataset.key==='feedback')waveTitle()},1100);
 },opts);
 window.addEventListener('wave-pearl-layout',schedule,opts);
 observer.observe(document.body,{attributes:true,attributeFilter:["class"]});
 observer.observe(root,{attributes:true,attributeFilter:["data-fx","data-glass-tone"]});
 reducedMotion.addEventListener("change",sync,opts);
 window.addEventListener("focus",sync,opts);window.addEventListener("blur",sync,opts);
 document.addEventListener("visibilitychange",sync,opts);
 schedule();
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();cancelAnimationFrame(frame);frame=0;},{...opts,once:true});
 return ()=>{clearTimeout(feedbackTimer);geometry.disconnect();cancelAnimationFrame(positionFrame);events.abort();observer.disconnect();cancelAnimationFrame(frame);mini.remove();image.onload=null;gl.deleteTexture(logo);gl.deleteBuffer(surfaceBuffer);gl.deleteProgram(program);gl.getExtension("WEBGL_lose_context")?.loseContext();canvas.remove()};
}
function waveCreateParticleScene(canvas) {
  const context=canvas.getContext("2d"),signal=new AbortController(),COUNT=root.dataset.fx==="lite"?440:940;
  if(!context)return;
  const dots=Array.from({length:COUNT},(_,i)=>({sx:(i*.618033989)%1,sy:(i*.754877666)%1,u:i/(COUNT-1),a:i*2.39996323,r:.45+((i*37)%101)/180,x:0,y:0}));
  const beat=onsetMeter();
  let energy=0, momentum=0, plume=0, launch=0, lastKick=0;
  // A staggered group leaves the orbit on each attack. An independent eddy keeps
  // a smaller stream in motion in quiet passages and without an analyser.
  const wake=new Float32Array(COUNT), speed=new Float32Array(COUNT);
  const pointer={x:0,y:0,active:false};
  let frame=0,last=0,previous=0,clock=0,blend=0,disposed=false,suspended=false,burstUntil=0,draws=0;

  let trackKey=null,trackSequence=0,flowPhase=0,twistPhase=0;
  let form={length:.42,amplitude:.20,turns:5.2,direction:1,tilt:0};
  const formKeys=Object.keys(form);
  let targetForm={...form};
  function trackForm(){
    const key=S.current?.id||null;
    if(!key||key===trackKey)return;
    trackKey=key;trackSequence++;
    let hash=2166136261;
    for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
    const direction=trackSequence%2?-1:1;
    let length=.34+(hash%1000)/1000*.12;
    if(Math.abs(length-targetForm.length)<.035)length=targetForm.length>.40?.34:.46;
    targetForm={length,amplitude:.14+((hash>>>10)%1000)/1000*.10,turns:3.8+((hash>>>20)%1000)/1000*3.2,direction,tilt:direction*(.07+(hash%100)/100*.07)};
  }
  const playing=()=>!!S.current&&!audio.paused&&!audio.ended;
  const canMove=()=>!disposed&&!suspended&&canvas.isConnected&&effectsMove();
  function draw(time){
    if(disposed||!canvas.isConnected)return dispose();
    const width=canvas.clientWidth,height=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,1.8),moving=canMove();
    if(!width||!height)return;
    if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
    const dt=moving&&previous?Math.min(64,Math.max(0,time-previous)):0;previous=time;clock+=dt;
    trackForm();
    const morph=moving?1-Math.exp(-dt/950):1;
    for(const key of formKeys)form[key]+=(targetForm[key]-form[key])*morph;
    flowPhase+=dt*.00055*form.direction;twistPhase+=dt*.00065*form.direction;
    const isPlaying=playing();blend=moving?blend+((isPlaying?1:0)-blend)*(1-Math.exp(-dt/240)):(isPlaying?1:0);
    const bass=musicEnergy();
    const kick=beat(time,bass,S.current?.id,moving && isPlaying);
    const strike=kick>lastKick+.15;
    lastKick=kick;
    if(strike)launch=(launch+1)%4;
    momentum+=dt*(kick*.0019+energy*.00028);
    plume+=dt*(.00036+energy*.00014);
    energy += (bass-energy)*(1-Math.exp(-dt/110));
    context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,height);
    const t=clock*.00055,spin=clock*.00022+momentum,pulse=Math.max(0,(burstUntil-time)/1000);
    const noir=root.dataset.mobileLook==="noir";
    const cover=noir&&blend>0?document.getElementById("wv-cover")?.getBoundingClientRect():null;
    const rect=cover?.width?canvas.getBoundingClientRect():null;
    const cx=rect?cover.left+cover.width/2-rect.left-width/2:0;
    const cy=rect?cover.top+cover.height/2-rect.top-height/2:0;
    const size=noir?Math.min(width*.86,height*.32,350):Math.min(width,height);
    // The mobile orbit shares the desktop particle clock, track seed and analyser.
    for(let i=0;i<COUNT;i++){
      const dot=dots[i],lane=i%5,dir=lane===4?-1:1;
      if(strike && (i%4)===launch)speed[i]+=kick*(2.2+dot.sy*3.6);
      // Damped radial motion, integrated in short steps after slow frames.
      if(moving && (speed[i] || wake[i])){
        for(let left=dt;left>0;left-=16){
          const h=Math.min(left,16)*.001;
          speed[i]-=(12*wake[i]+5.1*speed[i])*h;
          wake[i]+=speed[i]*h;
        }
        if(Math.abs(speed[i])+Math.abs(wake[i])<.001)wake[i]=speed[i]=0;
      }
      const cycle=(plume*(.65+.65*dot.sx)+dot.sy)%1;
      const arc=Math.max(0,Math.sin(Math.PI*Math.min(1,cycle*1.52)));
      // Noir keeps a calm orbital field while playing. Beat energy changes the glow and
      // angular motion, but particles stay around the centre instead of bursting outward.
      const spray=noir && moving ? blend * (i%3===0 ? arc * .018 : .006 * arc) : 0;
      const a=dot.a+dir*(spin*(1.15+dot.r+blend*.62)+spray*1.38)+flowPhase*.12;

      const drift=Math.sin(a*3+flowPhase+lane*.13)*.028+Math.sin(a*5-twistPhase)*.017;
      const radius=size*(.226+dot.r*.158+drift+(.012+energy*.045+form.amplitude*.02)*Math.sin(7*a+t+dot.u*form.turns)+energy*.032+pulse*.035+kick*(.038+dot.r*.044));
      const travel=size*spray;
      let tx=Math.cos(a)*(radius+travel*.70),ty=Math.sin(a)*(radius+travel*1.12)*(.94+.045*Math.cos(t+lane));
      dot.scale=1-Math.min(.43,spray*.50);
      dot.tail=spray>.12;
      if(noir){
        // A continuous field folds into the orbit, then expands again on pause.
        // On pause the field keeps drifting around the station instead of dissolving into
        // a flat spread. Playback only tightens the orbit slightly.
        const k=.86 + .14 * blend, g=k*k*(3-2*k);
        const x=(dot.sx-.5)*width+Math.sin(t*.7+dot.a)*23;
        const y=(dot.sy-.5)*height+Math.cos(t*.52+dot.a*2)*36;
        tx=x*(1-g)+(cx+tx)*g;
        ty=y*(1-g)+(cy+ty)*g;
      }
      const dx=tx-pointer.x,dy=ty-pointer.y,distance=Math.hypot(dx,dy),force=pointer.active?Math.max(0,1-distance/90)*22:0;
      tx+=dx/Math.max(1,distance)*force;ty+=dy/Math.max(1,distance)*force;
      const ease=moving&&draws?1-Math.exp(-dt/45):1;
      dot.ox=dot.x;dot.oy=dot.y;dot.x+=(tx-dot.x)*ease;dot.y+=(ty-dot.y)*ease;
    }
    context.globalAlpha=noir?.56+.44*blend:1;
    for(let bucket=0;bucket<8;bucket++){
      context.fillStyle=`rgba(235,240,255,${.37+bucket*.074+pulse*.08+kick*.17})`;context.beginPath();
      const radius=(noir ? .72 : .55)+(bucket%4)*.185;
      for(let i=bucket;i<COUNT;i+=8){
        const dot=dots[i],x=width/2+dot.x,y=height/2+dot.y,r=radius*dot.scale;
        context.moveTo(x+r,y);context.arc(x,y,r,0,Math.PI*2);
      }
      context.fill();
    }
    if(noir && moving && blend>.8 && root.dataset.fx!=="lite"){
      context.strokeStyle="rgba(225,234,255,.32)";context.lineWidth=.85;context.beginPath();
      for(let i=0;i<COUNT;i+=3){
        const p=dots[i];if(!p.tail)continue;
        const x=width/2+p.x,y=height/2+p.y;
        const len=Math.min(2,9/Math.max(.01,Math.hypot(p.ox-p.x,p.oy-p.y)));
        context.moveTo(x,y);context.lineTo(x+(p.ox-p.x)*len,y+(p.oy-p.y)*len);
      }
      context.stroke();
    }
    canvas.dataset.frames=String(++draws);
  }
  function tick(time){frame=0;if(!canMove())return;if(time-last>=(root.dataset.fx==="lite"?29:14)){last=time;draw(time);}frame=requestAnimationFrame(tick);}
  function resume(){if(!frame&&canMove()){previous=0;frame=requestAnimationFrame(tick);}}
  function pause(){cancelAnimationFrame(frame);frame=0;previous=0;}
  function refresh(){if(suspended||document.hidden||S.bg)return;draw(performance.now());resume();}
  function dispose(){if(disposed)return;disposed=true;pause();signal.abort();observer.disconnect();resize.disconnect();}
  const observer=new MutationObserver(()=>{if(!canvas.isConnected)dispose();else if(canMove())resume();else pause();});
  observer.observe(document.querySelector("#content"),{childList:true});observer.observe(document.body,{attributes:true,attributeFilter:["class"]});observer.observe(root,{attributes:true,attributeFilter:["data-fx"]});
  const resize=new ResizeObserver(refresh);resize.observe(canvas);
  canvas.closest('.wv-stage').addEventListener("pointermove",event=>{const r=canvas.getBoundingClientRect();pointer.x=(event.clientX-r.left)/r.width*canvas.clientWidth-canvas.clientWidth/2;pointer.y=(event.clientY-r.top)/r.height*canvas.clientHeight-canvas.clientHeight/2;pointer.active=true;canvas.dataset.interactive="true";resume();},{signal:signal.signal});
  canvas.closest('.wv-stage').addEventListener("pointerleave",()=>{pointer.active=false;},{signal:signal.signal});
  window.addEventListener("focus",refresh,{signal:signal.signal});
  document.addEventListener("visibilitychange",()=>document.hidden?pause():resume(),{signal:signal.signal});
  for(const name of ["play","pause","ended","emptied"])audio.addEventListener(name,refresh,{signal:signal.signal});
  reducedMotion.addEventListener("change",refresh,{signal:signal.signal});
  draw(performance.now());resume();
  return {dispose,refreshTrack:refresh,setPaused(paused){suspended=paused;if(paused)pause();else refresh();},pulse(){burstUntil=performance.now()+1000;refresh();}};
}


const content = document.querySelector("#content");
let particleScene, particleStage, releasePearl, pearlUnavailable = false;
// Vinyl grooves and reflections. Rasterise once per size, animate on the compositor.
function mountPulse(stage) {
  const plate = document.createElement('canvas');
  plate.className = 'pulse-orbit';
  plate.setAttribute('aria-hidden','true');
  stage.prepend(plate);
  function paint() {
    const size = Math.min(1152, Math.ceil(plate.clientWidth * Math.min(devicePixelRatio + .6, 3)));
    if (!size || plate.width === size && plate.height === size) return;
    plate.width = plate.height = size;
    const ctx = plate.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(size/600,0,0,size/600,size/2,size/2);
    const tau = 2*Math.PI;
    const {sin,cos} = Math;
    const disc=(r,fill)=>{
      ctx.beginPath();
      ctx.arc(0,0,r,0,tau);
      ctx.fillStyle=fill;
      ctx.fill();
    };
    disc(298,'#77777a');disc(296,'#141416');disc(293,'#080809');
    const light=ctx.createConicGradient ? ctx.createConicGradient(-.64,0,0) : ctx.createLinearGradient(-230,-200,230,200);
    for(const [x,c] of [[0,'#38383a'],[.065,'#121213'],[.23,'#080809'],[.31,'#161617'],[.41,'#49494b'],[.45,'#222225'],[.55,'#09090a'],[.79,'#151518'],[.925,'#49494d'],[1,'#38383a']])light.addColorStop(x,c);
    disc(288,light);
    for(let i=112;i<288;i+=1.67){
      ctx.beginPath();
      ctx.arc(0,0,i,0,tau);
      ctx.strokeStyle=i%41<3?'#08080af0':'rgba(0,0,0,'+(.24+.14*sin(i*1.6))+')';
      ctx.lineWidth=i%41<3?1.4:.82;
      ctx.stroke();
    }
    for(const radius of [114,132,161,188,216,248,275,287]){
      ctx.beginPath();ctx.arc(0,0,radius,0,tau);ctx.strokeStyle='#0009';ctx.lineWidth=2.1;ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,radius+1.6,0,tau);ctx.strokeStyle='#ffffff38';ctx.lineWidth=.85;ctx.stroke();
    }
    disc(110,'#101010');
    disc(104,'#0e0e10');
    disc(101,'#bbbcbf');
    disc(100,'#deddd9');
    ctx.fillStyle='#1b1010';
    ctx.font='bold 13px sans-serif';
    ctx.textAlign='center';
    ctx.fillText('W A V E',0,-73);
    ctx.fillText('33 ⅓',0,80);
  }
  const resize = new ResizeObserver(paint);
  const rotor = document.createElement('span');
  rotor.className = 'vinyl-rotor';
  rotor.setAttribute('aria-hidden','true');
  const label = document.createElement('span');
  label.className = 'vinyl-label';
  rotor.append(label);
  // Fine marks move with the record. The reflected light stays fixed.
  const marks=document.createElement('span');
  marks.className='vinyl-marks';rotor.prepend(marks);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const spin = rotor.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],
    {duration:5400,iterations:Infinity});
  spin.pause();
  spin.playbackRate = 0;
  let ramp = 0, target = 0, lastTrack, waiting = false, boundAudio, host;
  const events = ['playing','pause','waiting','seeking','seeked','ended','error','emptied','loadstart','timeupdate'];
  function media(e) {
    if (e.target !== audio || (e.type === 'timeupdate' && !audio.__na)) return;
    // A native seek completion can arrive while the stream is still buffering.
    // Only playing confirms recovery. For ordinary seeks audio.seeking gates motion.
    if (e.type === 'playing') waiting = false;
    else if (e.type === 'waiting' || e.type === 'loadstart') waiting = true;
    syncMotor();
  }
  function bind(next) {
    for (const name of events) {
      boundAudio?.removeEventListener(name,media);
      next?.addEventListener(name,media);
    }
    boundAudio = next;
    waiting = false;
  }
  function still() {
    return reduce.matches || root.dataset.fx === 'off' || document.hidden ||
      document.body.matches('.no-anim,.fp-open,.fp-still');
  }
  function syncMotor() {
    if (boundAudio !== audio) bind(audio);
    const hidden = still();
    const ready = audio.__na ? audio.__na.playing && !(typeof audioBuffering === 'function' && audioBuffering())
      : audio.readyState >= 3 && !waiting;
    const next = !hidden && !!S.current && ready && !audio.paused && !audio.ended &&
      !audio.seeking && !audio.error && !S.androidMediaResolving ? 1 : 0;
    if (next === target && !(hidden && ramp)) return;
    target = next;
    cancelAnimationFrame(ramp);
    const from = spin.playbackRate, start = performance.now();
    const duration = hidden ? 0 : next ? 620 : 390;
    if (next) spin.play();
    function step(now) {
      const t = duration ? Math.min(1,Math.max(0,(now-start)/duration)) : 1;
      spin.playbackRate = from + (next-from)*t*t*(3-2*t);
      ramp = t<1 ? requestAnimationFrame(step) : 0;
      if (!ramp && !next) spin.pause();
    }
    step(start);
  }
  const backdrop = document.createElement('div');
  backdrop.className = 'vinyl-room';
  stage.parentElement.prepend(backdrop);
  function tint() {
    const color = S.current?.cover && S.palette ? rampFrom(S.palette)[1] : '#282625';
    backdrop.style.backgroundColor = color;
  }
  function align() {
    const cover = stage.querySelector('#wv-cover');
    const active = cover && S.current && document.body.classList.contains('m-started');
    const next = active ? cover : stage;
    if (next !== host) {
      host?.classList.remove('vinyl-mounted');
      host = next;
      if (active) {
        cover.classList.add('vinyl-mounted');
        cover.append(plate,rotor);
      } else {
        rotor.remove();
        stage.prepend(plate);
      }
    }
    const art = active && stationCover(S.current);
    const key = active ? JSON.stringify([S.current.id,art,S.current.coverLocal,S.current.cover]) : '';
    if (key !== lastTrack) {
      lastTrack = key;
      tint();
      label.replaceChildren();
      if (active) {
        if (art) {
          const image = new Image();
          image.alt = '';
          image.decoding = 'async';
          const sources = [...new Set([thumb(art,'m'),art,S.current.coverLocal,S.current.cover].filter(Boolean))];
          const valid = () => lastTrack === key && host?.isConnected && host.contains(rotor);
          image.onload = () => { if (valid()) label.replaceChildren(image); };
          image.onerror = () => {
            if (!valid()) return;
            if (sources.length) image.src=sources.shift();
            else label.textContent='♪';
          };
          image.src = sources.shift();
        }
        if (!still()) cover.animate([
          {opacity:0,transform:'translateX(18px) scale(.96)'},
          {opacity:1,transform:'translateX(0) scale(1)'}
        ],{duration:330,easing:'cubic-bezier(.2,.8,.2,1)'});
      }
    }
    syncMotor();
  }
  const changes = new MutationObserver(align);
  changes.observe(stage.querySelector('#wv-now') || stage,{childList:true});
  changes.observe(document.body,{attributes:true,attributeFilter:['class']});
  changes.observe(root,{attributes:true,attributeFilter:['data-fx']});
  document.addEventListener('visibilitychange',syncMotor);
  reduce.addEventListener('change',syncMotor);
  window.addEventListener('wave-vinyl-media',syncMotor);
  window.addEventListener('wave-vinyl-palette',tint);
    window.addEventListener('wave-artwork',align);
  align();
  resize.observe(plate);
  paint();
  return () => {
    changes.disconnect(); resize.disconnect(); cancelAnimationFrame(ramp);
    document.removeEventListener('visibilitychange',syncMotor);
    reduce.removeEventListener('change',syncMotor);
    window.removeEventListener('wave-vinyl-media',syncMotor);
    window.removeEventListener('wave-vinyl-palette',tint);
    window.removeEventListener('wave-artwork',align);
    lastTrack = null;
    bind(null); spin.cancel(); rotor.remove(); plate.remove(); backdrop.remove();
    host?.classList.remove('vinyl-mounted');
  };
}
let releasePulse, pulseStage;

function syncEffects() {
  if (!root.hasAttribute("data-mobile")) return;
  const stage = document.querySelector("#wv-stage");
  const mode = (root.dataset.scene || root.dataset.mobileLook);
  const enabled = root.dataset.fx !== "off";
  if (pulseStage !== stage || mode !== "noir423") {
    releasePulse?.();
    releasePulse = pulseStage = null;
  }
  if (stage && mode === "noir423" && !releasePulse) {
    releasePulse = mountPulse(stage);
    pulseStage = stage;
    WaveFx.halt();
  }
  if (mode === "liquid" && enabled && !releasePearl && !pearlUnavailable) {
    const canvas = document.createElement("canvas");
    canvas.id = "glass-pearl";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);
    try { releasePearl = startPearl(canvas); } catch (error) {
      console.warn("Wave Glass", error);
    }
    if (releasePearl && stage) WaveFx.halt();
    if (!releasePearl) {
      canvas.remove();
      pearlUnavailable = true;
      if (stage && !document.querySelector("#splash:not(.out)")) WaveFx.start($("#wv-fx"), stage);
    }
  } else if ((mode !== "liquid" || !enabled) && releasePearl) {
    releasePearl();
    releasePearl = null;
  }
  if (particleStage !== stage || mode !== "noir" || !enabled) {
    particleScene?.dispose();
    particleStage?.querySelector(".wave-mobile-particles")?.remove();
    particleStage = null;
    particleScene = null;
  }
  if (stage && mode === "noir" && enabled && !particleScene) {
    const container = document.createElement("div");
    container.className = "wave-mobile-particles";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    container.append(canvas);
    stage.prepend(container);
    particleStage = stage;
    particleScene = waveCreateParticleScene(canvas);
    if(particleScene)WaveFx.halt();
  }
  if (releasePearl) window.dispatchEvent(new Event("wave-pearl-layout"));
}
window.WaveMobileEffects = {
  replacesWave() {
    if ((root.dataset.scene || root.dataset.mobileLook) === "noir423") return true;
    return root.hasAttribute("data-mobile") && root.dataset.fx !== "off" &&
      ((root.dataset.scene || root.dataset.mobileLook) === "noir" || (root.dataset.scene || root.dataset.mobileLook) === "liquid" && !pearlUnavailable);
  },
  pulse(kind="like") {
    particleScene?.pulse();
    if (releasePearl) window.dispatchEvent(new CustomEvent("wave-pearl-pulse", {detail:kind}));
  },
};
const observer = new MutationObserver(syncEffects);
observer.observe(content, {childList:true});
observer.observe(root, {attributes:true,attributeFilter:["data-mobile","data-mobile-look","data-scene","data-fx"]});
syncEffects();
})();
