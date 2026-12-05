/* v9 show: radio home + podcast player. CV show (6 stations) and "Zeitreise Podcast" (chapters, lanes timeline, flip clock). */
(function(){
"use strict";
const {$,$$,esc,t,IC,audio:A,clamp,CH,PUB}=RM;
const LOGO='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 9.5a10 10 0 0 1 0 5M19.5 9.5a10 10 0 0 0 0 5M8 7.5a6 6 0 0 0 0 9M16 7.5a6 6 0 0 1 0 9"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>';
const ICF='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
const ICP='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 16-5-5-8 8"/></svg>';
const KINDS=["work","school","life"];
const posOf=c=>RM.pos(c,"zeit");
const NOWY=new Date().getFullYear();
const pct=v=>(v*100).toFixed(3)+"%";
const mmss=ms=>{const s=Math.max(0,Math.round(ms/1000));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")};
const durOf=s=>RM.locked(s)?3000:clamp(RM.line(s).length*55+3500,6000,10500);

window.Show={init(o){
 o=Object.assign({display:"lcd"},o||{});
 RM.boot();
 document.title=(document.title||"")+" - Radio bynico.ch";
 const de=()=>RM.lang==="de";
 $("#root").innerHTML=`
 <main class="app" id="app">
  <header class="top"><div class="brand"><span class="logo">${LOGO}</span><span><b>Radio bynico.ch</b><small data-i18n="sub"></small></span></div><div id="tools"></div></header>
  <section class="radio" id="radio" data-display="${o.display}" aria-label="Radio">
   <div class="tags"><span class="tag on">FM</span><span class="tag">RDS</span><span class="onair" id="onair" hidden><i></i>ON AIR</span><span class="sig" id="sig" role="img" aria-label="Signal"><i></i><i></i><i></i><i></i><i></i></span></div>
   <div class="rrow"><div class="freq"><span class="g" aria-hidden="true">88,8</span><span id="fr">87,5</span><small>MHz</small></div><div class="sname" id="sn"></div></div>
   <div class="dial8" id="dial8" aria-hidden="true"></div>
   <div class="rds" aria-hidden="true"><span id="rds"></span></div>
  </section>
  <div class="heroes"><button class="hero a" type="button" id="goShow"><span id="aIc"></span><span><b id="aT"></b><small id="aS"></small></span></button>
   <button class="hero b" type="button" id="goTime"><span id="bIc"></span><span><b id="bT"></b><small id="bS"></small></span></button></div>
  <div class="lbl" id="presetLbl"></div>
  <div class="presets" id="presets" role="group" aria-label="Presets"></div>
 </main>
 <section class="pl" id="pl" role="dialog" aria-modal="true" aria-hidden="true" data-mode="cv">
  <div class="plw" id="plw">
   <div class="segs" id="segs" aria-hidden="true"></div>
   <div class="phead"><button class="iconb" type="button" id="close" data-i18n-aria="back"></button>
    <div class="pmini"><span class="mfr" id="mfr"></span><span class="msn" id="msn"></span></div>
    <div class="fl" id="fl"><div class="dgs" id="dgs" aria-hidden="true"></div><span class="cap" id="flcap"></span></div>
    <div class="hright"><span class="sig" id="sig2" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><button class="iconb" type="button" id="pSnd"></button></div></div>
   <div class="tlbox" id="tlbox" tabindex="0" role="slider" aria-valuemin="${RM.Y0}" aria-valuemax="${NOWY}"></div>
   <div class="pbody" id="pbody"></div>
   <div class="pcap" id="pcap"></div>
   <div class="prog" id="prog"><span id="tEl">0:00</span><div class="pbar"><u id="pfill"></u></div><span id="tTot">0:00</span><span class="rest" id="rest"></span></div>
   <div class="pctl"><button class="iconb" type="button" id="pPrev"></button><button class="iconb big" type="button" id="pPlay"></button><button class="iconb" type="button" id="pNext"></button><span class="tag2" id="ptag"></span></div>
   <div class="grain" id="grain" aria-hidden="true"></div>
  </div>
 </section>
 <div class="sr" id="live" aria-live="polite"></div>`;
 RM.tools($("#tools"));
 $("#close").innerHTML=IC.down;$("#pPrev").innerHTML=IC.prev;$("#pNext").innerHTML=IC.next;
 const pl=$("#pl"),pbody=$("#pbody"),tlbox=$("#tlbox"),grain=$("#grain");
 let mode="cv",seq=[],i=0,auto=false,isOpen=false,held=false,elapsed=0,dur=8000,audioDone=true,tok=0,raf=0,lastT=0,tlr=null,spoken=false,warping=0,warpT=0,wy=0,shownYear=RM.Y0,rollT=[],sigT=0,sigLvl=0;
 const filt=new Set(KINDS);
 const cur=()=>seq[i];
 const timeSeq=()=>CH.filter(c=>filt.has(c.k));

 /* ---------- signal ---------- */
 function setSig(n){sigLvl=n;[$("#sig"),$("#sig2")].forEach(e=>$$("i",e).forEach((b,k)=>b.classList.toggle("on",k<n)));$("#sig").setAttribute("aria-label",(de()?"Signal ":"Signal ")+n+"/5")}
 function sigLoop(){clearInterval(sigT);sigT=setInterval(()=>{if(isOpen&&(auto||mode))setSig(Math.random()<.18?4:5)},1300)}
 const sigDip=()=>{setSig(2);setTimeout(()=>setSig(5),360)};

 /* ---------- home ---------- */
 const setRds=txt=>{const r=$("#rds");r.textContent=txt;r.style.animation="none";void r.offsetWidth;r.style.animation="";r.style.setProperty("--dur",Math.max(9,txt.length*.17)+"s")};
 const mins=(n,sec)=>{const m=Math.max(1,Math.round(n*sec/60));return de()?`ca. ${m} Min.`:`approx. ${m} min`};
 function paintHome(){
  $("#aIc").innerHTML=IC.play;$("#bIc").innerHTML=IC.clock;
  $("#aT").textContent=de()?"Sendung starten":"Start the show";$("#aS").textContent=`${mins(PUB.length,9)} · ${PUB.length} ${de()?"Stationen":"stations"}`;
  $("#bT").textContent="Zeitreise Podcast";$("#bS").textContent=`${CH.length} ${de()?"Folgen":"episodes"} · ${RM.Y0} → ${NOWY}`;
  $("#presetLbl").textContent=de()?"Oder direkt zu einer Station":"Or jump straight to a station";
  $("#presets").innerHTML=PUB.map(s=>`<button class="pc" type="button" data-id="${s.id}"><span class="n">P${s.num}</span><span class="l"><b>${esc(RM.name(s))}</b><small>${esc(RM.teaser(s))}</small></span><span class="f">${RM.dec(s.f)}</span></button>`).join("");
  $$("#presets .pc").forEach(b=>b.onclick=()=>tuneHome(PUB.find(s=>s.id===b.dataset.id),()=>begin("cv",PUB.findIndex(s=>s.id===b.dataset.id),false),false));
  $("#dial8").innerHTML=PUB.map(s=>`<i style="left:${RM.pos(s,"cv")*100}%"></i>`).join("")+`<b id="dneedle" style="left:${RM.pos(PUB[0],"cv")*0}%"></b>`;
  $("#pSnd").innerHTML=A.on?IC.spk:IC.spkoff;
 }
 /* the needle sweeps, the signal rises, then the player opens */
 let hp=0;
 function tuneHome(s,done,auto0=true){
  A.stop();if(auto0)A.burst(420,.4);const from=hp,to=RM.pos(s,"cv"),ms=RM.reduce?0:520,t0=performance.now();
  (function step(now){
   const p=ms?clamp((now-t0)/ms,0,1):1,e=p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2,x=from+(to-from)*e;hp=x;
   $("#dneedle").style.left=(x*100)+"%";$("#fr").textContent=RM.readout(x,"cv").big;$("#sn").textContent="";setSig(Math.round(p*5));
   if(p<1){requestAnimationFrame(step);return}
   $("#sn").textContent=RM.name(s);setRds(RM.line(s));done();
  })(t0);
 }
 $("#goShow").onclick=()=>tuneHome(PUB[0],()=>begin("cv",0,true));
 $("#goTime").onclick=()=>begin("zeit",0,true);
 $("#pSnd").onclick=()=>{A.set(!A.on);$("#pSnd").innerHTML=A.on?IC.spk:IC.spkoff};
 RM.on("sound",()=>{$("#pSnd").innerHTML=A.on?IC.spk:IC.spkoff});

 /* ---------- flip clock (rolls through the years) ---------- */
 function flipSet(y){
  const el=$("#dgs"),s=String(y).padStart(4," ").split("");
  if(el.children.length!==4)el.innerHTML="<span class=dg></span>".repeat(4);
  s.forEach((c,k)=>{const d=el.children[k];if(d.textContent!==c){d.textContent=c;d.classList.remove("flip");void d.offsetWidth;d.classList.add("flip")}});
  tlbox.setAttribute("aria-valuenow",y);
 }
 function rollTo(y,ms){
  rollT.forEach(clearTimeout);rollT=[];
  const from=shownYear;shownYear=y;
  if(RM.reduce||from===y||ms<=0){flipSet(y);return}
  const n=clamp(Math.abs(y-from),1,7);
  for(let k=1;k<=n;k++){const v=Math.round(from+(y-from)*k/n);rollT.push(setTimeout(()=>flipSet(v),ms*k/n))}
 }

 /* ---------- lanes timeline ---------- */
 const axisHtml=()=>[1990,2000,2010,2020].map(y=>`<span class="ax" style="left:${pct((y-RM.Y0)/(RM.Y1-RM.Y0))}">${y}</span>`).join("");
 function lanes(box){
  const row={work:0,school:1,life:2},span=RM.Y1-RM.Y0;
  const yf=(s,end)=>{const[y,m]=(s==="present"?`${NOWY}-12`:s).split("-").map(Number);return (y+(end?m:m-1)/12-RM.Y0)/span};
  const geo=c=>c.ph?{a:posOf(c)-.01,b:posOf(c)+.01}:{a:yf(c.from,0),b:yf(c.to,1)};
  const cls=c=>(filt.has(c.k)?"":" off")+(RM.locked(c)?" lock":"");
  box.innerHTML=`<div class="tl lanes" id="tl"><div class="lnl">${KINDS.map(k=>`<button class="ln" type="button" data-k="${k}" aria-pressed="${filt.has(k)}" style="--kc:var(--c-${k})"><i></i>${t(k)}</button>`).join("")}</div><div class="bars" id="bars">${KINDS.map((k,r)=>`<span class="band" data-band="${k}" style="top:calc(${r} * var(--rowh));--kc:var(--c-${k})"></span>`).join("")}${CH.map(c=>{const g=geo(c);
   return c.ph?`<span class="d${cls(c)}" data-id="${c.id}" style="left:${pct(posOf(c))};top:calc(${row[c.k]} * var(--rowh) + var(--rowh) / 2);--kc:var(--c-${c.k})"></span>`
   :`<span class="bar${cls(c)}" data-id="${c.id}" style="left:${pct(g.a)};width:${pct(Math.max(.012,g.b-g.a))};top:calc(${row[c.k]} * var(--rowh) + (var(--rowh) - var(--bh)) / 2);--kc:var(--c-${c.k})"></span>`}).join("")}${axisHtml()}</div></div>`;
  const tl=$("#tl",box),bars=$("#bars",box);
  $$(".ln",tl).forEach(b=>b.onclick=e=>{e.stopPropagation();setFilter(b.dataset.k)});
  return{
   pick(e){const r=bars.getBoundingClientRect(),rh=r.height?parseFloat(getComputedStyle(tl).getPropertyValue("--rowh"))||32:32,p=clamp((e.clientX-r.left)/r.width,0,1),k=KINDS[clamp(Math.floor((e.clientY-r.top)/rh),0,2)];
    const same=seq.filter(c=>c.k===k),list=same.length?same:seq;let b=null,d=9;
    list.forEach(c=>{const g=geo(c),x=p<g.a?g.a-p:p>g.b?p-g.b:0;if(x<d||(x===d&&b&&(g.b-g.a)<(geo(b).b-geo(b).a))){d=x;b=c}});return b},
   set(c,p,glide){
    $$("[data-id]",bars).forEach(d=>d.classList.toggle("cur",!!c&&d.dataset.id===c.id));
    $$("[data-band]",bars).forEach(d=>d.classList.toggle("cur",!!c&&d.dataset.band===c.k));
    $$(".ln",tl).forEach(d=>d.classList.toggle("cur",!!c&&d.dataset.k===c.k))},
   refresh(){$$(".ln",tl).forEach(b=>b.setAttribute("aria-pressed",filt.has(b.dataset.k)));$$("[data-id]",bars).forEach(d=>{const c=CH.find(x=>x.id===d.dataset.id);d.classList.toggle("off",!filt.has(c.k));d.classList.toggle("lock",RM.locked(c))})}};
 }
 function setFilter(k){
  if(filt.size===KINDS.length){filt.clear();filt.add(k)}
  else if(filt.has(k)){if(filt.size>1)filt.delete(k);else KINDS.forEach(x=>filt.add(x))}
  else filt.add(k);
  const c0=cur();seq=timeSeq();let n=seq.indexOf(c0);
  if(n<0){const p=c0?c0.ord:RM.Y0;n=0;let d=1e9;seq.forEach((c,x)=>{const dd=Math.abs(c.ord-p);if(dd<d){d=dd;n=x}})}
  tlr.refresh();show(n,0,{});
 }
 function mountTl(){
  tlbox.innerHTML="";tlr=lanes(tlbox);
  let on=false;
  const pick=e=>{const c=tlr.pick(e);if(c&&c!==cur()&&seq.includes(c))go(c,{instant:true,quiet:true,glide:true})};
  tlbox.onpointerdown=e=>{if(e.target.closest(".ln"))return;on=true;try{tlbox.setPointerCapture(e.pointerId)}catch(_){}A.stop();pick(e)};
  tlbox.onpointermove=e=>{if(on)pick(e)};
  const end=()=>{if(!on)return;on=false;if(auto&&cur())speak(cur(),true)};
  tlbox.onpointerup=end;tlbox.onpointercancel=end;
  tlbox.onkeydown=e=>{if(e.key==="ArrowRight"||e.key==="ArrowUp"){e.preventDefault();next()}else if(e.key==="ArrowLeft"||e.key==="ArrowDown"){e.preventDefault();prev()}};
  tlr.refresh();
 }
 const go=(c,opt)=>{const n=seq.indexOf(c);if(n>=0)show(n,n>i?1:-1,opt)};

 /* ---------- media placeholders (photos, documents) ---------- */
 function mediaHtml(c){
  if(RM.locked(c))return "";
  const photo=n=>`<button class="md photo" type="button" data-md="photo" aria-label="${de()?"Foto hinzufügen":"Add photo"}">${ICP}<span>${de()?"Foto "+n:"Photo "+n}</span></button>`;
  const lbl=c.k==="work"?(de()?"Arbeitszeugnis":"Reference letter"):c.k==="school"?(de()?"Zeugnis / Diplom":"Certificate"):null;
  const doc=lbl?`<button class="md doc" type="button" data-md="doc" aria-label="${esc(lbl)}">${ICF}<span>${esc(lbl)}</span><em>PDF</em></button>`:photo(2);
  return `<aside class="media" aria-label="${de()?"Fotos und Dokumente":"Photos and documents"}">${photo(1)}${doc}</aside>`;
 }
 const stageHtml=s=>`<div class="stage"><div class="txt">${RM.ctxHtml(s)}</div>${mediaHtml(s)}</div>`;
 document.addEventListener("click",e=>{
  const m=e.target.closest(".md[data-md]");if(!m)return;
  const inp=document.createElement("input");inp.type="file";inp.accept=m.dataset.md==="doc"?"application/pdf,image/*":"image/*";
  inp.onchange=()=>{const f=inp.files[0];if(!f)return;if(f.type.startsWith("image/")){let im=m.querySelector("img");if(!im){im=document.createElement("img");im.alt="";m.appendChild(im)}im.src=URL.createObjectURL(f)}else{m.querySelector("span").textContent=f.name}};
  inp.click();
 });

 /* ---------- player ---------- */
 function begin(m,idx,autoplay){
  mode=m;auto=autoplay;i=idx;filt.clear();KINDS.forEach(x=>filt.add(x));
  seq=m==="cv"?PUB.slice():timeSeq();
  pl.dataset.mode=m==="cv"?"cv":"time";A.stop();isOpen=true;pl.setAttribute("aria-hidden","false");pl.classList.add("open");
  if(m==="zeit"){shownYear=RM.Y0;mountTl()}else buildSegs();
  $("#onair").hidden=!autoplay;setSig(5);sigLoop();show(i,0,{instant:true});
  cancelAnimationFrame(raf);lastT=performance.now();raf=requestAnimationFrame(loop);
  setTimeout(()=>$("#close").focus({preventScroll:true}),400);
 }
 function leave(){isOpen=false;auto=false;stopWarp(true);cancelAnimationFrame(raf);clearInterval(sigT);A.stop();A.level(0);pl.classList.remove("open","drag");pl.style.transform="";pl.setAttribute("aria-hidden","true");$("#onair").hidden=true;setSig(0)}
 const buildSegs=()=>{$("#segs").innerHTML=seq.map(()=>"<i><u></u></i>").join("")};
 function setProg(p){
  p=clamp(p,0,1);
  if(mode==="cv"){$$("#segs i").forEach((e,n)=>{e.classList.toggle("done",n<i||i>=seq.length);const u=$("u",e);u.style.width=n===i&&i<seq.length?(p*100)+"%":""})}
  $("#pfill").style.width=(p*100)+"%";$("#tEl").textContent=mmss(elapsed);$("#tTot").textContent=mmss(dur);
  let rest=Math.max(0,dur-elapsed);for(let k=i+1;k<seq.length;k++)rest+=durOf(seq[k]);
  $("#rest").textContent=(de()?"Noch ":"Left ")+mmss(rest)+(de()?" bis zum Ende":" until the end");

 }
 function paintCtl(){
  $("#pPlay").innerHTML=auto?IC.pause:IC.play;
  $("#pPlay").setAttribute("aria-label",de()?(auto?"Pause":"Abspielen"):(auto?"Pause":"Play"));
  $("#ptag").textContent=auto?"AUTO":(de()?"MANUELL":"MANUAL");
  $("#pPrev").setAttribute("aria-label",t("earlier"));$("#pNext").setAttribute("aria-label",t("later"));
 }
 /* voice: only in auto mode. Every episode opens with "Podcast Nummer N" (N = position in the filtered list), no other intros. */
 function speak(s,quiet){
  const tk=tok,n=seq.indexOf(s)+1;spoken=true;audioDone=false;
  if(!quiet)A.burst(420,.3);
  A.say(s,mode==="zeit"?{id:"pod"+n,text:(de()?"Podcast Nummer ":"Podcast number ")+n}:null).then(()=>{if(tk===tok)audioDone=true});
 }
 function show(n,dir,opt={}){
  i=n;const tk=++tok;
  if(i>=seq.length){showEnd();return}
  if(i<0)i=0;
  const s=seq[i];
  const render=()=>{pbody.innerHTML=mode==="zeit"?stageHtml(s):RM.ctxHtml(s);pbody.scrollTop=0;pbody.classList.remove("scrolls");if(RM.overflows(pbody))pbody.classList.add("scrolls");sw.refresh()};
  if(opt.instant||RM.reduce)render();
  else{
   /* smooth hand-over: content blurs out, a little static, then the next one resolves in */
   pbody.classList.add("out");if(auto){grain.style.setProperty("--gd",".55s");grain.classList.remove("on");void grain.offsetWidth;grain.classList.add("on");sigDip()}
   setTimeout(()=>{if(tk!==tok)return;render();requestAnimationFrame(()=>pbody.classList.remove("out"))},230);
  }
  const line=RM.line(s);
  pl.style.setProperty("--hc",s.pub?`hsl(${s.hue} 45% 55%)`:`var(--c-${s.k})`);
  if(mode==="cv"){const r=RM.readout(RM.pos(s,"cv"),"cv");$("#mfr").textContent=r.big;$("#msn").textContent=RM.disp(s);$("#fr").textContent=r.big;$("#sn").textContent=RM.name(s);hp=RM.pos(s,"cv");$("#dneedle").style.left=(hp*100)+"%";setRds(line)}
  else{rollTo(s.ph?Math.floor(s.ord):+s.year,opt.instant?0:380);$("#flcap").textContent=`Zeitreise Podcast · ${de()?"Folge":"Episode"} ${i+1}/${seq.length}`;if(tlr)tlr.set(s,undefined,!!opt.glide||!opt.instant)}
  $("#pcap").textContent=line;$("#live").textContent=line;
  elapsed=0;dur=durOf(s);audioDone=false;paintCtl();setProg(0);
  A.stop();spoken=false;audioDone=true;if(auto&&!opt.quiet)speak(s,false);
 }
 function showEnd(){
  A.stop();elapsed=0;
  pbody.innerHTML=`<div class="cx end"><h1>${mode==="cv"?(de()?"Ende der Sendung":"End of the show"):(de()?"Ende des Podcasts":"End of the podcast")}</h1><p class="lead">${de()?"Danke fürs Zuhören.":"Thanks for listening."}</p><div class="row"><button class="pri" type="button" id="again">${de()?"Nochmal":"Again"}</button><button class="sec" type="button" id="toRadio">${t("back")}</button></div></div>`;
  $("#again").onclick=()=>begin(mode,0,true);$("#toRadio").onclick=leave;
  $("#pcap").textContent="";auto=false;paintCtl();$("#pfill").style.width="100%";
 }
 function loop(now){
  raf=requestAnimationFrame(loop);const dt=Math.min(100,now-lastT);lastT=now;
  if(!isOpen||held||warping||!auto||i>=seq.length)return;
  elapsed+=dt;setProg(elapsed/dur);
  if(elapsed>=dur&&audioDone)show(i+1,1,{});
 }
 const next=()=>{if(i<seq.length)show(i+1,1,{})};
 const prev=()=>{show(Math.max(0,i-1),-1,{})};
 /* hold next/previous = warp through the years */
 function startWarp(dir){
  warping=dir;wy=cur()?Math.floor(cur().ord):RM.Y0;A.level(.35,.6,0,500);
  warpT=setInterval(()=>{wy=clamp(wy+dir,RM.Y0,NOWY);shownYear=wy;flipSet(wy);if(tlr)tlr.set(null);if(wy<=RM.Y0||wy>=NOWY)stopWarp(false)},60);
 }
 function stopWarp(silent){
  if(!warping)return;const dir=warping;warping=0;clearInterval(warpT);A.level(0);if(silent)return;
  let n=dir>0?seq.findIndex(c=>Math.floor(c.ord)>=wy):seq.map(c=>Math.floor(c.ord)).reduce((a,v,k)=>v<=wy?k:a,0);
  if(n<0)n=seq.length-1;show(n,dir,{});
 }
 function holdBtn(btn,dir){
  let tmr=0,heldW=false,tapped=false;
  btn.addEventListener("pointerdown",()=>{heldW=false;clearTimeout(tmr);if(mode==="zeit")tmr=setTimeout(()=>{heldW=true;A.stop();startWarp(dir)},420)});
  const up=()=>{clearTimeout(tmr);if(heldW){heldW=false;stopWarp(false)}};
  btn.addEventListener("pointerup",()=>{if(!heldW){clearTimeout(tmr);dir>0?next():prev();tapped=true}else up()});
  btn.addEventListener("pointercancel",up);btn.addEventListener("pointerleave",up);
  btn.addEventListener("click",e=>{if(tapped){tapped=false;return}if(e.detail===0)dir>0?next():prev()});
  btn.addEventListener("contextmenu",e=>e.preventDefault());
 }
 holdBtn($("#pNext"),1);holdBtn($("#pPrev"),-1);
 $("#close").onclick=leave;
 $("#pPlay").onclick=()=>{
  auto=!auto;$("#onair").hidden=!auto;paintCtl();
  if(!auto){A.pause();A.level(0)}                          /* pause: the voice stops at once */
  else if(spoken&&!audioDone&&A.cur)A.resume();           /* resume where it was */
  else if(cur()&&!spoken)speak(cur(),true);               /* nothing was spoken in manual mode yet */
 };

 /* tap right = next, tap left = previous, hold = pause, swipe down = close */
 let holdT=0,wasHold=false;
 pbody.addEventListener("pointerdown",e=>{if(e.target.closest("button"))return;wasHold=false;clearTimeout(holdT);holdT=setTimeout(()=>{held=true;wasHold=true;if(A.cur)try{A.cur.pause()}catch(_){}},260)});
 const rel=()=>{clearTimeout(holdT);if(held){held=false;if(A.cur)try{A.cur.play().catch(()=>{})}catch(_){}}};
 pbody.addEventListener("pointerup",rel);pbody.addEventListener("pointercancel",rel);pbody.addEventListener("pointerleave",rel);
 pbody.addEventListener("click",e=>{if(e.target.closest("button")||wasHold){wasHold=false;return}const r=pbody.getBoundingClientRect();(e.clientX-r.left)/r.width>.35?next():prev()});
 const sw=RM.swipe(pl,{
  axes:()=>pbody.classList.contains("scrolls")?"x":"xy",
  ignore:e=>!!e.target.closest("button,a,input,.tlbox"),
  start(){clearTimeout(holdT);rel()},
  drag(ax,dx,dy){if(ax==="y"&&dy>0){pl.classList.add("drag");pl.style.transform=`translateY(${dy}px)`}},
  end(ax,dx,dy,v){pl.classList.remove("drag");
   if(ax==="y"){if(dy>120||v>.6)leave();else pl.style.transform=""}
   else if(Math.abs(dx)>60||Math.abs(v)>.5)dx<0?next():prev()},
  cancel(){pl.classList.remove("drag");pl.style.transform=""}
 });
 document.addEventListener("keydown",e=>{if(!isOpen||$("#rm-dlg")?.open||(e.target.closest&&e.target.closest("#tlbox")))return;
  if(e.key==="Escape")leave();else if(e.key==="ArrowRight")next();else if(e.key==="ArrowLeft")prev();else if(e.key===" "&&!e.target.closest("button")){e.preventDefault();$("#pPlay").click()}});
 RM.on("unlock",()=>{if(isOpen&&cur()){pbody.innerHTML=mode==="zeit"?stageHtml(cur()):RM.ctxHtml(cur());if(tlr)tlr.refresh()}});
 RM.on("lang",()=>{paintHome();setRds(t("rdsIdle"));if(isOpen&&cur()){$("#msn").textContent=RM.disp(cur());$("#pcap").textContent=RM.line(cur());pbody.innerHTML=mode==="zeit"?stageHtml(cur()):RM.ctxHtml(cur());paintCtl();if(mode==="zeit"){mountTl();tlr.set(cur());$("#flcap").textContent=`Zeitreise Podcast · ${de()?"Folge":"Episode"} ${i+1}/${seq.length}`}}});
 addEventListener("resize",()=>{if(isOpen&&pbody){pbody.classList.remove("scrolls");if(RM.overflows(pbody))pbody.classList.add("scrolls")}});
 paintHome();setRds(t("rdsIdle"));setSig(0);
}};
})();
