"use strict";
(()=>{
 const fp=document.querySelector("#fullplayer"), c=fp?.querySelector(".fpa-center");
 if(!c?.querySelector(".m-fpctl"))return;
 const find=s=>c.querySelector(s), cmd=name=>find('.m-fpctl [data-cmd="'+name+'"]');
 const row=(name,...nodes)=>{const div=document.createElement("div");div.className=name;div.append(...nodes);return div};
 function button(name,path){
   const b=document.createElement("button");b.type="button";b.title=name;b.setAttribute("aria-label",name);
   b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="'+path+'"/></svg>';
   return b;
 }
 const list=button("Добавить в плейлист","M2 5h14M2 10h14M2 15h8M17 12v10m-5-5h10");
 const reviews=button("Комментарии","M3 4h18v14H8l-5 4Z");
 const save=button("Скачать","M12 2v13m-5-5 5 5 5-5M3 16v5h18v-5");
 const count=document.createElement("span");reviews.append(count);
 const tune=find(".m-fpctl [data-tune-wave]");
 tune.innerHTML='<svg viewBox="0 0 24 24"><path fill="currentColor" d="M10 1Q11 10 20 11Q11 12 10 21Q9 12 0 11Q9 10 10 1M21 14l3-1v3h-2v5a2.3 2.3 0 1 1-1-2Z"/></svg>';
 const like=cmd("like"), dislike=cmd("dislike"), likes=document.createElement("span");
 const actions=row("deck-actions",list,like,reviews,dislike);
 const head=row("deck-head",find(".fpa-title"),tune,cmd("cur-menu"));
 const artist=find(".fpa-artist"), face=document.createElement("i");
 const by=row("deck-by",face,artist);
 const main=find(".m-main"), sub=find(".m-sub");
 main.replaceChildren(cmd("shuffle"),cmd("prev"),cmd("play"),cmd("next"),cmd("repeat"));
 sub.replaceChildren(save,cmd("lyrics"),cmd("queue"));
 const progress=find(".fpa-progress");
 progress.before(head,by,actions);
 fp.classList.add("deck");
 save.onclick=()=>S.current&&window.deckDownload(S.current);
 list.onclick=()=>{
   const t=S.current;if(!t)return;
   dialog('<h3>Добавить в плейлист</h3><button class="btn" data-new>＋ Новый плейлист</button>'+S.playlists.map((p,i)=>'<button class="btn deck-pl" data-index="'+i+'">'+esc(p.title)+'</button>').join('')+'<button class="btn" data-close>Отмена</button>',m=>{
     m.classList.add("deck-playlists");
     m.querySelector("[data-new]").onclick=()=>{m.querySelector("[data-close]").click();newPlaylistDialog([t])};
     m.querySelectorAll("[data-index]").forEach(b=>b.onclick=async()=>{
       b.disabled=true;
       try{await api("playlist-add",{id:S.playlists[b.dataset.index].id,tracks:[t]});m.querySelector("[data-close]").click();await reloadLib();toast("Добавлено")}
       catch(e){toast(e.message);b.disabled=false}
     });
   });
 };
 const account=()=>window.WaveSocial?.accountId?.();
 const request=(track,user,action="read",payload={})=>api("social",{op:"track-reviews",account:user,track,action,payload});
 let key="",seq=0;
 function refresh(){
   const t=S.current,user=account();
   if(fp.hidden||!t){key="";seq++;return}
   const next=JSON.stringify([t.id,user]);
   const cover=find(".fpa-cover").style.backgroundImage;
   const a=artistList(t)[0], photo=a?.avatar||a?.image||a?.cover||t.artistImage;
   function paint(src){
     const fallback=cover && cover!=="none"?cover:"none";
     face.style.backgroundImage=src ? cssUrl(thumb(src,"s"))+", "+fallback : fallback;
     face.textContent=src||fallback!=="none"?"":(t.artist||"?").slice(0,1);
   }
   paint(photo || (a && AV.get(avK(a))));
   const total=Number(t.likes_count??t.likesCount??t.favoritings_count);
   if(Number.isFinite(total)&&total>0){likes.textContent=String(total);if(!like.contains(likes))like.append(likes)}else likes.remove();
   if(key===next)return;
   key=next;const n=++seq;count.textContent="";
   if(a && !photo && !AV.has(avK(a)))loadAvatars([a]).then(()=>{
     if(n===seq && AV.get(avK(a)))paint(AV.get(avK(a)));
   }).catch(()=>{});
   if(user)request(t.id,user).then(r=>{if(n===seq)count.textContent=String(r.total)}).catch(()=>{});
 }
 const watch=new MutationObserver(refresh);
 watch.observe(fp,{attributes:true,attributeFilter:["hidden"]});
 watch.observe(find(".fpa-cover"),{attributes:true,attributeFilter:["style"]});
 watch.observe(like,{childList:true});
 watch.observe(head.querySelector(".fpa-title"),{childList:true,subtree:true,characterData:true});
 window.deckRefresh=refresh;
 reviews.onclick=()=>{
   const t=S.current,user=account();if(!t)return;
   const d=document.createElement("dialog");d.className="deck-sheet";
   d.innerHTML='<header><b>Комментарии</b><button aria-label="Закрыть">×</button></header><small></small><section></section><p role="status"></p><form hidden><label>Оценка <select></select></label><textarea rows="2" maxlength="800" placeholder="Написать комментарий" required></textarea><footer><button type="button" hidden>Удалить</button><button type="submit">Отправить</button></footer></form>';
   d.querySelector("small").textContent=t.artist+" — "+t.title;
   document.body.append(d);d.showModal();d.onclose=()=>d.remove();
   d.querySelector("header button").onclick=()=>d.close();
   const area=d.querySelector("section"),status=d.querySelector("p"),form=d.querySelector("form"),input=d.querySelector("textarea"),rating=d.querySelector("select"),del=d.querySelector("footer button"),send=d.querySelector('[type="submit"]');
   if(!user){status.textContent="Войдите в Wave во вкладке «Друзья», чтобы видеть и оставлять комментарии.";return}
   rating.add(new Option("Выбрать",""));rating.required=true;
   for(let i=100;i>=10;i--)rating.add(new Option((i/10).toFixed(1),String(i)));
   let busy=false,mine=null;
   async function load(action="read",payload={}){
     if(busy||!d.open)return;
     if(account()!==user){d.close();return}
     busy=true;form.inert=true;send.disabled=del.disabled=true;status.textContent="Загрузка…";
     try{
       const r=await request(t.id,user,action,payload);
       if(!d.open||account()!==user)return;
       if(t.id===S.current?.id){seq++;count.textContent=String(r.total)}
       d.querySelector("header b").textContent="Комментарии · "+r.total;
       if(!payload.before){area.replaceChildren();mine=null}
       area.querySelector(".older")?.remove();
       for(const item of r.items){
         const article=document.createElement("article");
         const b=document.createElement("b");b.textContent=(item.nick||"Wave")+" · "+item.score/10+"/10";
         article.append(b,document.createElement("br"),document.createTextNode(item.body||""));
         if(item.moment!=null){
           const jump=document.createElement("button");jump.textContent=fmt(item.moment);
           jump.onclick=()=>{if(S.current?.id===t.id){seekToTime(item.moment);d.close()}else status.textContent="Сейчас играет другой трек"};
           article.append(jump);
         }
         area.append(article);
         if(item.own){mine=item;input.value=item.body||"";rating.value=String(item.score)}
       }
       if(r.items.length===25&&area.children.length<r.total){
         const more=document.createElement("button");more.className="older";more.textContent="Показать ещё";
         more.onclick=()=>load("read",{before:r.items.at(-1).id});area.append(more)
       }
       if(!r.mine&&!payload.before){input.value="";rating.value=""}
       form.hidden=!!r.mine&&!mine;del.hidden=!mine;send.textContent=mine?"Сохранить":"Отправить";
       status.textContent=form.hidden?"Загрузите предыдущие комментарии для редактирования своего.":r.total?"":"Пока нет комментариев";
     }catch(e){status.textContent=e.message||"Не удалось загрузить комментарии"}
     finally{busy=false;form.inert=false;send.disabled=del.disabled=false}
   }
   form.onsubmit=e=>{e.preventDefault();if(!input.value.trim()){status.textContent="Введите текст";return}
     load("save",{body:input.value.trim(),score:+rating.value,moment:mine?.moment??null,lyric:mine?.lyric??null})};
   del.onclick=()=>{if(del.textContent==="Подтвердить")load("remove");else{del.textContent="Подтвердить";setTimeout(()=>del.textContent="Удалить",3500)}};
   load();
 };
})();
