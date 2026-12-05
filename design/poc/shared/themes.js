/* TEST ONLY: colour palette switcher for the proof of concept. Remove before the real implementation. */
(function(){
"use strict";
const P=[
 ["Salbei","#6b8f71","#5d7f98","#6b8f71","#c79563","#f4f6f1","#fdfefb","#1f2a22","#627066"],
 ["Mint","#3f9d88","#4a7c9b","#5aa38a","#d99a6c","#f1f7f4","#ffffff","#16211e","#5f7168"],
 ["Sand Marine","#2f4a6b","#2f4a6b","#7f9c8a","#c98b5b","#f7f3ec","#fffdf9","#25211b","#766d60"],
 ["Lavendel","#7c6fd0","#6d78c9","#6bb3b0","#e0a07e","#f4f3fa","#ffffff","#1c1b2a","#66647d"],
 ["Pfirsich","#d9775a","#5a7ea6","#7fae96","#c9a14a","#faf4f0","#fffefd","#2a2220","#7b6a64"],
 ["Himmel","#4a90c2","#4a90c2","#6fb7a8","#e2a56e","#f1f5f9","#ffffff","#0f1b2b","#5b6b7e"],
 ["Rose Pflaume","#b5677d","#7a6a9c","#6fa29a","#d3956f","#f8f2f4","#fffdfd","#2a1f25","#7a6670"],
 ["Oliv Butter","#9a8a3a","#5f7f8f","#7f9a5f","#d08a5a","#f7f5ea","#fffffc","#25241a","#707060"],
 ["Schiefer Teal","#2f7f86","#3f6f8f","#4f9a8a","#d49a62","#eff4f5","#ffffff","#14272b","#587076"],
 ["Koralle Navy","#e0705a","#34506e","#5aa396","#e0a24f","#f8f3f0","#fffefd","#1d2430","#6c6a72"],
 ["Graphit Zitrone","#3d4a57","#3d4a57","#7a9b8e","#d6b04a","#f3f4f5","#ffffff","#171b1f","#66707a"],
 ["Aqua Rosa","#3fa7a3","#8a6fa8","#3fa7a3","#e39a8f","#f0f6f6","#ffffff","#162426","#5a7274"]
];
const KEY="poc-palette";
let cur=0;try{cur=+localStorage.getItem(KEY)||0}catch(_){}
const q=+new URLSearchParams(location.search).get("pal");if(q>=1&&q<=P.length)cur=q-1;
const st=document.createElement("style");st.id="pal";document.head.appendChild(st);
const meta=document.querySelector('meta[name="theme-color"]');
function apply(n){
 cur=n;const[,a,w,s,l,bg,sf,ink,mu]=P[n];
 st.textContent=`:root{--accent:${a};--k-work:${w};--k-school:${s};--k-life:${l};--bg:${bg};--surface:${sf};--ink:${ink};--muted:${mu}}`;
 if(meta)meta.content=bg;
 try{localStorage.setItem(KEY,n)}catch(_){}
 document.querySelectorAll("#palpop button").forEach((b,k)=>b.setAttribute("aria-pressed",k===n));
 const lb=document.getElementById("palname");if(lb)lb.textContent=P[n][0];
}
apply(cur);
addEventListener("DOMContentLoaded",()=>{
 const w=document.createElement("div");w.id="palsw";
 w.innerHTML=`<button type="button" id="palbtn" aria-expanded="false" aria-label="Farbvariante (nur Test)"><span class="sw"></span></button><div id="palpop" hidden><div class="hd">Test: Farbvariante <b id="palname"></b></div>${P.map((p,k)=>`<button type="button" aria-pressed="false" title="${p[0]}"><i style="background:linear-gradient(135deg,${p[1]} 0 50%,${p[4]} 50%)"></i><span>${p[0]}</span></button>`).join("")}</div>`;
 document.body.appendChild(w);
 const pop=w.querySelector("#palpop"),btn=w.querySelector("#palbtn");
 btn.onclick=e=>{e.stopPropagation();pop.hidden=!pop.hidden;btn.setAttribute("aria-expanded",!pop.hidden)};
 pop.onclick=e=>{const b=e.target.closest("button");if(!b)return;e.stopPropagation();apply([...pop.querySelectorAll("button")].indexOf(b))};
 addEventListener("pointerdown",e=>{if(!w.contains(e.target)){pop.hidden=true;btn.setAttribute("aria-expanded","false")}},true);
 /* keep taps on the switcher away from the player gestures */
 ["pointerdown","click","touchstart"].forEach(t=>w.addEventListener(t,e=>e.stopPropagation()));
 apply(cur);
});
})();
