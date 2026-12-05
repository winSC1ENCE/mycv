/* Radio Mischler v7 - shared core: data, content, sound, swipe, tools. No framework. */
(function(){
"use strict";
const RM=window.RM={};
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
RM.$=$;RM.$$=$$;RM.esc=esc;RM.clamp=clamp;
RM.reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const store={get(k){try{return localStorage.getItem(k)}catch(_){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(_){}}};
const ev={};RM.on=(e,f)=>{(ev[e]=ev[e]||[]).push(f)};RM.emit=(e,...a)=>(ev[e]||[]).forEach(f=>f(...a));

/* ---------- state ---------- */
let lang=store.get("rm-lang");if(lang!=="de"&&lang!=="en")lang=(navigator.language||"en").toLowerCase().startsWith("de")?"de":"en";
let theme=store.get("rm-theme");if(theme!=="dark"&&theme!=="light")theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
RM.unlocked=false;
Object.defineProperty(RM,"lang",{get:()=>lang});Object.defineProperty(RM,"theme",{get:()=>theme});
const de=()=>lang==="de";

/* ---------- icons ---------- */
const S='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const IC=RM.IC={
 lock:S+'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 sun:S+'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 moon:S+'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
 spk:S+'<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
 spkoff:S+'<path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/></svg>',
 x:S+'<path d="M6 6l12 12M18 6 6 18"/></svg>',
 back:S+'<path d="m15 18-6-6 6-6"/></svg>',
 down:S+'<path d="m6 9 6 6 6-6"/></svg>',
 up:S+'<path d="m6 15 6-6 6 6"/></svg>',
 next:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l9-7zM15 5h3v14h-3z"/></svg>',
 prev:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 5v14l-9-7zM6 5h3v14H6z"/></svg>',
 play:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
 pause:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
 clock:S+'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
 radio:S+'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8 17 3M8 14h.01M12 14h5"/></svg>'
};

/* ---------- i18n ---------- */
const T={
 de:{sub:"Nicolas Mischler, Data Engineer",sndAria:"Ton: an. Zum Ausschalten aktivieren",sndAriaOff:"Ton: aus. Zum Einschalten aktivieren",toLight:"Zum hellen Design wechseln",toDark:"Zum dunklen Design wechseln",
  cv:"CV",zeit:"ZEIT",seek:"SEEK",radio:"Radio",back:"Zurück zum Radio",earlier:"Früher",later:"Später",open:"Öffnen",
  noSig:"Kein Signal",rdsIdle:"RADIO MISCHLER  *  Taste drücken oder Skala ziehen",
  work:"Beruf",school:"Ausbildung",life:"Hobby",pubk:"CV",
  dlgT:"Privates Archiv",dlgP:"Zugangsschlüssel eingeben, um private Kapitel zu öffnen.",dlgL:"Zugangsschlüssel",cancel:"Abbrechen",unlockGo:"Entsperren",dlgM:"Mockup-Hinweis: Demo-Schlüssel ist demo-key-2026 (nur im Browser geprüft).",wrong:"Falscher Schlüssel. Nochmal versuchen.",
  privT:"Privates Kapitel",privP:"Dieses Kapitel ist nur mit Zugangsschlüssel sichtbar.",privGo:"Mit Schlüssel öffnen",
  hRole:"Rolle",hStack:"Stack",hExp:"Erfahrung",hEdu:"Bildung",hLang:"Sprachen",hContact:"Kontakt",now:"Jetzt",since:"seit",to:"bis",present:"heute",
  years:"Jahre Berufserfahrung seit",stations:"Stationen",masF:"Data Science",
  lv5:"Experte",lv4:"Solide Praxis",lv3:"Erste Praxis",scale:"Selbsteinschätzung: 5 = Experte, 4 = solide Praxis, 3 = erste Praxis",
  contactP:"Offen für Gespräche zu Data Platform, Data Engineering und klinischen Datenrollen.",cLi:"LinkedIn (Platzhalter)",cForm:"Kontaktformular (Platzhalter)",
  yr:n=>n===1?"Jahr":"Jahre",mo:n=>n===1?"Monat":"Monate",placeholder:"Platzhalter",photoHere:"Foto hier",
  summary:"Senior Data-Platform Engineer mit Hintergrund in Medizintechnik, Softwareentwicklung und MAS in Data Science. Baut und betreibt klinische und öffentliche Datenplattformen mit Python, .NET C# und Open-Source-Tools auf Kubernetes.",
  hint:"Platzhalter: hier kommt die Geschichte hin.",
  months:["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"],
  decs:["80er","90er","00er","10er","20er","Jetzt"],ctxFoot:"Wischen: zurück zum Radio"},
 en:{sub:"Nicolas Mischler, Data Engineer",sndAria:"Sound: on. Activate to mute",sndAriaOff:"Sound: off. Activate to turn on",toLight:"Switch to light mode",toDark:"Switch to dark mode",
  cv:"CV",zeit:"TIME",seek:"SEEK",radio:"Radio",back:"Back to radio",earlier:"Earlier",later:"Later",open:"Open",
  noSig:"No signal",rdsIdle:"RADIO MISCHLER  *  press a key or drag the dial",
  work:"Work",school:"Education",life:"Hobby",pubk:"CV",
  dlgT:"Private archive",dlgP:"Enter your access key to open private chapters.",dlgL:"Access key",cancel:"Cancel",unlockGo:"Unlock",dlgM:"Mockup hint: demo key is demo-key-2026 (checked in the browser only).",wrong:"Wrong key. Try again.",
  privT:"Private chapter",privP:"This chapter needs an access key.",privGo:"Open with key",
  hRole:"Role",hStack:"Stack",hExp:"Experience",hEdu:"Education",hLang:"Languages",hContact:"Contact",now:"Now",since:"since",to:"to",present:"present",
  years:"years of work experience since",stations:"stations",masF:"Data Science",
  lv5:"Expert",lv4:"Solid practice",lv3:"First practice",scale:"Self-rated: 5 = expert, 4 = solid practice, 3 = first practice",
  contactP:"Happy to talk about data platform, data engineering and clinical data roles.",cLi:"LinkedIn (placeholder)",cForm:"Contact form (placeholder)",
  yr:n=>n===1?"yr":"yrs",mo:n=>n===1?"month":"months",placeholder:"placeholder",photoHere:"Photo here",
  summary:"Senior data platform engineer with a background in medical technology, software development and an MAS in Data Science. Builds and operates clinical and public-sector data platforms with Python, .NET C# and open-source tooling on Kubernetes.",
  hint:"Placeholder: the story goes here.",
  months:["January","February","March","April","May","June","July","August","September","October","November","December"],
  decs:["80s","90s","00s","10s","20s","Now"],ctxFoot:"Swipe: back to radio"}
};
const t=RM.t=(k,...a)=>{const v=T[lang][k];return typeof v==="function"?v(...a):v};
const L=RM.L=x=>typeof x==="string"?x:x[lang];
RM.applyI18n=(root=document)=>{$$("[data-i18n]",root).forEach(e=>e.textContent=t(e.dataset.i18n));$$("[data-i18n-aria]",root).forEach(e=>e.setAttribute("aria-label",t(e.dataset.i18nAria)))};

/* ---------- CV data (from cv-data.json, same as ff-fm-dock) ---------- */
const CV=RM.CV={
 headline:"Driven Data Engineer / Passionate Data Scientist",
 skills:[["Python",5],["PySpark",5],["T-SQL",5],["Airflow",5],["NiFi",5],["Spark",5],[".NET / C#",4],["Docker",4],["Kubernetes",3]],
 langs:[["Deutsch","German",5,"C2"],["Englisch","English",4,"B2"],["Französisch","French",3,"B1"]],
 exp:[
  {role:"Sr. Data-Platform Engineer",co:"Universitätsspital Zürich (USZ)",from:"2023-11",to:"present"},
  {role:"Senior Data Engineer",co:"Bundesamt für Zoll (BAZG)",from:"2021-09",to:"2023-11"},
  {role:"Applikationsentwickler",co:"Spital Thun STS AG",from:"2017-01",to:"2021-08"},
  {role:"Solution Developer",co:"Compugroup Medical",from:"2014-05",to:"2016-12"},
  {role:"Projektleiter",co:"ABB Schweiz AG",from:"2012-11",to:"2014-04"}],
 edu:[["2018-2021","MAS Data Science, Berner Fachhochschule"],["2009-2012","B.Sc. Mikrotechnik / Medizintechnik, Berner Fachhochschule"],["2001-2008","Humanmedizin (studies), Universität Bern"],["2023","Python Institute PCAP Associate"]]
};
const NOWD=new Date(),NOW_Y=NOWD.getFullYear(),NOW_YM=NOW_Y+"-"+String(NOWD.getMonth()+1).padStart(2,"0");
const ym=s=>{const [y,m]=(s==="present"?NOW_YM:s).split("-").map(Number);return y*12+(m-1)};
const monthsOf=(a,b)=>ym(b)-ym(a)+1;
const fmtYM=s=>{if(s==="present")return t("present");const [y,m]=s.split("-").map(Number);return `${T[lang].months[m-1]} ${y}`};
const durText=m=>{const y=Math.floor(m/12),r=m%12;if(y===0)return `${r} ${t("mo",r)}`;return r?`${y} ${t("yr",y)} ${r} ${t("mo",r)}`:`${y} ${t("yr",y)}`};
RM.fmtYM=fmtYM;RM.durText=durText;

/* public stations (fixed presets) */
const PUB=RM.PUB=[
 {id:"role",f:90.1,name:{de:"Rolle",en:"Role"},hue:215},
 {id:"stack",f:93.7,name:{de:"Stack",en:"Stack"},hue:160},
 {id:"exp",f:97.3,name:{de:"Erfahrung",en:"Experience"},hue:30},
 {id:"edu",f:100.9,name:{de:"Bildung",en:"Education"},hue:280},
 {id:"lang",f:103.5,name:{de:"Sprachen",en:"Languages"},hue:340},
 {id:"contact",f:106.3,name:{de:"Kontakt",en:"Contact"},hue:90}
].map((s,i)=>({...s,pub:true,k:"pub",num:i+1}));

/* time chapters */
const CHraw=[
 {id:"gs",k:"school",ord:1984.6,from:"1984-08",to:"1993-07",title:"Grundschule",short:"Grundschule"},
 {id:"kind",k:"life",ph:1,ord:1985,title:{de:"Kindheit",en:"Childhood"}},
 {id:"lehre",k:"school",ord:1993.6,from:"1993-08",to:"1997-08",title:"Berufslehre",short:"Berufslehre"},
 {id:"sport",k:"life",ph:1,ord:1994,title:{de:"Sport",en:"Sport"}},
 {id:"teil",k:"work",ord:1997.6,from:"1997-08",to:"2012-09",role:"Diverse Teilzeit Jobs",co:"Various",short:{de:"Teilzeitjobs",en:"Part-time jobs"}},
 {id:"bm",k:"school",ord:1997.7,from:"1997-09",to:"1998-07",title:"Berufsmaturität",short:"Berufsmatura"},
 {id:"matura",k:"school",ord:1998.7,from:"1998-09",to:"2001-07",title:"Matura",short:"Matura"},
 {id:"med",k:"school",ord:2001.7,from:"2001-09",to:"2008-07",title:"Humanmedizin (studies)",inst:"Universität Bern",short:"Humanmedizin",notes:"First and second Propädeutikum completed. Co-author of a study on urinary calcium and phosphorus excretion in preterm infants."},
 {id:"stud",k:"life",ph:1,ord:2002,title:{de:"Studentenleben",en:"Student life"}},
 {id:"bsc",k:"school",ord:2009.7,from:"2009-09",to:"2012-09",title:"B.Sc. Mikrotechnik / Medizintechnik",inst:"Berner Fachhochschule",short:"B.Sc. BFH",notes:"Focus: medical technology, mechatronics, robotics. Bachelor thesis: development of a tribometer to study friction coefficients between organic and inorganic materials in endoprosthetics."},
 {id:"wood",k:"life",ph:1,ord:2012.1,title:{de:"Handwerk (Holz)",en:"Crafts (woodwork)"}},
 {id:"abb",k:"work",ord:2012.8,from:"2012-11",to:"2014-04",role:"Projektleiter",co:"ABB Schweiz AG",short:"ABB",bul:["Project lead in automation, motors and drives"]},
 {id:"cgm",k:"work",ord:2014.4,from:"2014-05",to:"2016-12",role:"Solution Developer",co:"Compugroup Medical",short:"Compugroup",bul:["Further development of the clinical information system CGM Clinical","Sub-project lead for the rollout at Spital Siloah in Gümligen (Hermes, Scrum, Jira, Confluence)"]},
 {id:"thun",k:"work",ord:2017,from:"2017-01",to:"2021-08",role:"Applikationsentwickler",co:"Spital Thun STS AG",short:"Spital Thun",bul:["Maintenance of the clinical information system CGM Clinical (Delphi scripting, MS SQL, Crystal Reports)","Application development in PHP, JS, CSS, HTML","Two engagements: 01/2017-01/2021 and 05/2021-08/2021"]},
 {id:"guit",k:"life",ph:1,ord:2018.05,title:{de:"Gitarre",en:"Guitar"}},
 {id:"mas",k:"school",ord:2018.8,from:"2018-10",to:"2021-04",title:"MAS Data Science",inst:"Berner Fachhochschule",short:"MAS BFH",notes:"CAS Software Development (Java), Data Analysis (R), Big Data, Practical Machine Learning (Python). Master thesis: clinical decision support system for sepsis patients using machine learning (Spark-ML, Python)."},
 {id:"kpt",k:"work",ord:2021.1,from:"2021-02",to:"2021-04",role:"Software Entwickler",co:"KPT Krankenkasse",short:"KPT",bul:["Fullstack software development in C# (ASP.NET, .NET Core, JS, CSS, HTML)"]},
 {id:"grav",k:"life",ph:1,ord:2021.4,title:{de:"Gravel Biking",en:"Gravel biking"}},
 {id:"bazg",k:"work",ord:2021.7,from:"2021-09",to:"2023-11",role:"Senior Data Engineer",co:"Bundesamt für Zoll (BAZG)",short:"BAZG",bul:["Operation and development of the Data Analytics platform and the data lake","Python/PySpark with Apache NiFi, Airflow, Spark, Iceberg, Dremio, S3, Postgres, Kafka, Docker, Linux","Working method: Scrum / SAFe, DevOps"]},
 {id:"pcap",k:"school",ord:2023.2,from:"2023-03",to:"2023-06",title:"Python Institute PCAP Associate",inst:"Python Institute",short:"PCAP"},
 {id:"usz",k:"work",ord:2023.85,from:"2023-11",to:"present",role:"Sr. Data-Platform Engineer",co:"Universitätsspital Zürich (USZ)",short:"USZ",bul:["Development and maintenance of the existing Clinical Data Platform (.NET C#) including monitoring (Prometheus/Grafana)","Building a modern data platform on Kubernetes with open-source tools"]},
 {id:"mount",k:"life",ph:1,ord:2024.5,title:{de:"Bergsport und Skitouren",en:"Mountains and ski tours"}}
];
const CH=RM.CH=CHraw.sort((a,b)=>a.ord-b.ord).map((c,i)=>{
 c.hue=(i*47)%360;c.num=i+1;
 c.m=c.ph?null:monthsOf(c.from,c.to);
 c.year=c.ph?"~"+Math.floor(c.ord):c.from.slice(0,4);
 return c});
const Y0=RM.Y0=1984,Y1=RM.Y1=NOW_Y+1;

/* ---------- station helpers ---------- */
RM.stations=band=>band==="cv"?PUB:CH;
RM.pos=(s,band)=>band==="cv"?(s.f-87.5)/20.5:(s.ord-Y0)/(Y1-Y0);
RM.nearest=(p,band)=>{let b=null,d=9;RM.stations(band).forEach(s=>{const x=Math.abs(RM.pos(s,band)-p);if(x<d){d=x;b=s}});return{s:b,d}};
RM.readout=(p,band)=>{
 if(band==="cv"){const f=87.5+clamp(p,0,1)*20.5;const s=f.toFixed(1);return{big:de()?s.replace(".",","):s,unit:"MHz"}}
 return{big:String(Math.floor(Y0+clamp(p,0,.9999)*(Y1-Y0))),unit:""}};
RM.locked=s=>!!(s&&s.k==="life"&&!RM.unlocked);
RM.name=s=>s.pub?L(s.name):(s.ph?L(s.title):(typeof s.short==="string"?s.short:L(s.short)));
RM.title=s=>s.pub?L(s.name):(s.ph?L(s.title):(s.k==="work"?s.role:s.title));
RM.disp=s=>s.pub?L(s.name):(s.k==="work"?`${s.role}, ${typeof s.short==="string"?s.short:s.co}`:RM.title(s));
RM.color=s=>s.k==="work"?"var(--c-work)":s.k==="school"?"var(--c-school)":s.k==="life"?"var(--c-life)":"var(--c-pub)";
RM.kindName=s=>t(s.k==="pub"?"pubk":s.k);
RM.presets=band=>{
 if(band==="cv")return PUB.map(s=>({label:L(s.name),sub:"P"+s.num,s}));
 const dec=[1980,1990,2000,2010,2020];
 const out=dec.map((d,i)=>({label:t("decs")[i],sub:String(d),s:CH.find(c=>Math.floor(c.ord)>=d&&Math.floor(c.ord)<d+10)}));
 out.push({label:t("decs")[5],sub:String(NOW_Y),s:CH.find(c=>c.id==="usz")});
 return out;
};
RM.teaser=s=>{
 if(s.pub)switch(s.id){
  case "role":return CV.exp[0].role;
  case "stack":return CV.skills.filter(x=>x[1]===5).slice(0,3).map(x=>x[0]).join(" · ");
  case "exp":return ["usz","bazg","thun"].map(i=>CH.find(c=>c.id===i).short).join(" · ");
  case "edu":return "MAS Data Science · B.Sc. BFH";
  case "lang":return CV.langs.map(l=>l[0].slice(0,2).toUpperCase()+" "+l[3]).join(" · ");
  default:return t("placeholder");
 }
 const org=s.k==="work"?s.co:(s.inst||"");
 return s.ph?t("placeholder"):(s.year+(org&&org!=="Various"?" · "+org:""));
};
RM.neighbor=(s,band,dir)=>{const a=RM.stations(band),i=a.indexOf(s);return a[(i+dir+a.length)%a.length]};

/* ---------- content (fullscreen body) ---------- */
const pips=n=>"&#9679;".repeat(n)+`<s>${"&#9679;".repeat(5-n)}</s>`;
const PUBH={
 role(){const e=CV.exp[0],first=CV.exp[CV.exp.length-1].from,yrs=Math.floor(monthsOf(first,"present")/12);
  return `<div class="cx cx-role"><p class="kick">${esc(t("sub"))}</p><h1>${esc(CV.headline)}</h1><p class="lead">${esc(t("summary"))}</p>
  <div class="facts"><div class="fact"><b>${yrs}</b><span>${esc(t("years"))} ${first.slice(0,4)}</span></div><div class="fact"><b>${CV.exp.length}</b><span>${esc(t("stations"))}</span></div><div class="fact"><b>MAS</b><span>${esc(t("masF"))}</span></div></div>
  <div class="now"><div><small>${t("now")}</small><b>${esc(e.role)}</b><span>${esc(e.co)} &middot; ${t("since")} ${fmtYM(e.from)}</span></div></div></div>`},
 stack(){return `<div class="cx"><h2>${t("hStack")}</h2>`+[5,4,3].map(l=>{const a=CV.skills.filter(x=>x[1]===l);return a.length?`<div class="lvl l${l}"><div class="lvl-h">${t("lv"+l)}</div><div class="sk">${a.map(x=>`<div class="sk-r"><b>${esc(x[0])}</b><span class="sk-l" role="img" aria-label="${l}/5">${[1,2,3,4,5].map(n=>`<i${n<=l?' class="on"':""}></i>`).join("")}</span></div>`).join("")}</div></div>`:""}).join("")+`<p class="note">${esc(t("scale"))}</p></div>`},
 exp(){const mx=Math.max(...CV.exp.map(e=>monthsOf(e.from,e.to)));
  return `<div class="cx"><h2>${t("hExp")}</h2><ol class="xl">`+CV.exp.map((e,i)=>{const m=monthsOf(e.from,e.to);
   return `<li class="xrow${i===0?" now":""}"><div class="xr-y"><b>${e.from.slice(0,4)}</b><small>${e.to==="present"?t("present"):e.to.slice(0,4)}</small></div><div class="xr-b"><b>${esc(e.role)}</b><span>${esc(e.co)} &middot; ${durText(m)}</span><i><u style="width:${Math.round(m/mx*100)}%"></u></i></div></li>`}).join("")+`</ol></div>`},
 edu(){return `<div class="cx"><h2>${t("hEdu")}</h2><ul class="el">`+CV.edu.map(e=>`<li><b>${e[0]}</b><span>${esc(e[1])}</span></li>`).join("")+`</ul></div>`},
 lang(){return `<div class="cx"><h2>${t("hLang")}</h2>`+CV.langs.map(l=>`<div class="lg"><span class="cefr">${l[3]}</span><b>${lang==="de"?l[0]:l[1]}</b><span class="dots">${pips(l[2])}</span></div>`).join("")+`</div>`},
 contact(){return `<div class="cx"><h2>${t("hContact")}</h2><p class="lead">${esc(t("contactP"))}</p><button class="ghost" type="button" disabled>${t("cLi")}</button><button class="ghost" type="button" disabled>${t("cForm")}</button></div>`}
};
function chapterHtml(c){
 if(RM.locked(c))return `<div class="cx locked k-life">${IC.lock}<p class="kick" style="color:var(--c-life)">${t("life")} &middot; ${t("privT")}</p><h1>${esc(RM.title(c))}</h1><p>${esc(t("privP"))}</p><button class="pri" type="button" data-act="unlock">${t("privGo")}</button></div>`;
 const when=c.ph?`<span>${t("placeholder")}</span>`:`${fmtYM(c.from)} ${t("to")} ${fmtYM(c.to)} &middot; ${durText(c.m)}`;
 const org=c.k==="work"?c.co:(c.inst||"");
 return `<div class="cx cx-ch k-${c.k}"><div class="byear${c.ph?" ap":""}" aria-hidden="true">${c.year}</div><span class="chip">${RM.kindName(c)}${c.ph?" - "+t("placeholder"):""}</span>
 <h1>${esc(RM.title(c))}</h1>${org?`<p class="org">${esc(org)}</p>`:""}<p class="when">${when}</p>
 ${c.notes?`<p>${esc(c.notes)}</p>`:""}${c.bul?`<ul class="bl">${c.bul.map(b=>`<li>${esc(b)}</li>`).join("")}</ul>`:""}
 ${c.ph?`<p class="ph2">${esc(t("hint"))}</p><div class="polaroid">${esc(t("photoHere"))}</div>`:""}</div>`;
}
RM.ctxHtml=s=>s.pub?PUBH[s.id]():chapterHtml(s);

/* ---------- announcer text ---------- */
const dec=f=>de()?f.toFixed(1).replace(".",","):f.toFixed(1);RM.dec=dec;
const spCo=x=>x.replace(/\s*\([^)]*\)/g,"");
const sp=x=>x.replace(/\s*\(studies\)/,"").replace(/B\.Sc\./,"Bachelor of Science").replace(/^MAS /,"Master of Advanced Studies ").replace(/Sr\./,"Senior").replace(/\s\/\s/g,de()?" und ":" and ").replace(/\s*\(([^)]*)\)/,", $1").replace(/T-SQL/,"T SQL");
const spList=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+(de()?" und ":" and ")+a[a.length-1];
function spWhen(c){
 if(c.to==="present")return (de()?"seit ":"since ")+fmtYM(c.from);
 const y1=c.from.slice(0,4),y2=c.to.slice(0,4);
 if(y1===y2){const m1=T[lang].months[+c.from.slice(5)-1],m2=T[lang].months[+c.to.slice(5)-1];return de()?`von ${m1} bis ${m2} ${y1}`:`from ${m1} to ${m2} ${y1}`}
 return de()?`von ${y1} bis ${y2}`:`from ${y1} to ${y2}`;
}
RM.line=s=>{
 if(s.pub){const e=CV.exp[0];
  switch(s.id){
   case "role":return de()?`Die Rolle: ${sp(e.role)}, ${spCo(e.co)}.`:`The role: ${sp(e.role)}, ${spCo(e.co)}.`;
   case "stack":{const k=spList(CV.skills.filter(x=>x[1]===5).slice(0,4).map(x=>sp(x[0])));return de()?`Der Werkzeugkasten: ${k}.`:`The toolbox: ${k}.`}
   case "exp":return de()?`Die Erfahrung: aktuell ${sp(e.role)}, ${spCo(e.co)}, seit ${fmtYM(e.from)}.`:`The experience: currently ${sp(e.role)}, ${spCo(e.co)}, since ${fmtYM(e.from)}.`;
   case "edu":{const m=CH.find(x=>x.id==="mas");return de()?`Die Bildung: unter anderem ${sp(m.title)}, ${m.inst}, ${spWhen(m)}.`:`The education: among others ${sp(m.title)}, ${m.inst}, ${spWhen(m)}.`}
   case "lang":return de()?`Die Sprachen: ${spList(CV.langs.map(x=>x[0]))}.`:`The languages: ${spList(CV.langs.map(x=>x[1]))}.`;
   default:return de()?"Der Kontakt: Platzhalter, die Links folgen noch.":"The contact: placeholder, links to follow.";
  }}
 if(s.ph)return de()?`${sp(L(s.title))}. Platzhalter: hier kommt die Geschichte hin.`:`${sp(L(s.title))}. Placeholder: the story goes here.`;
 if(s.k==="work"){const who=s.co==="Various"?sp(s.role):(de()?`${sp(s.role)} bei ${spCo(s.co)}`:`${sp(s.role)} at ${spCo(s.co)}`);return `${who}, ${spWhen(s)}.`}
 const inst=s.inst&&!s.title.includes(s.inst)?`, ${s.inst}`:"";
 return `${sp(s.title)}${inst}, ${spWhen(s)}.`;
};

/* ---------- sound: tuning noise, ping, pre-generated announcer clips ---------- */
const A=RM.audio={on:true,ctx:null,gesture:false,greeted:false,lastTr:-1,seq:0,cur:null,base:"audio/",langs:["de"]};
A.init=()=>{
 if(A.ctx||!A.on)return;
 try{
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  const c=new C();A.ctx=c;
  A.master=c.createGain();A.master.gain.value=.9;A.master.connect(c.destination);
  const len=c.sampleRate*3,buf=c.createBuffer(1,len,c.sampleRate),ch=buf.getChannelData(0);let b0=0,b1=0,b2=0;
  for(let i=0;i<len;i++){const w=Math.random()*2-1;b0=.99765*b0+w*.099;b1=.963*b1+w*.2965;b2=.57*b2+w*1.05;ch[i]=(b0+b1+b2+w*.18)*.3}
  const src=c.createBufferSource();src.buffer=buf;src.loop=true;
  A.hp=c.createBiquadFilter();A.hp.type="highpass";A.hp.frequency.value=240;
  A.lp=c.createBiquadFilter();A.lp.type="lowpass";A.lp.frequency.value=3000;
  A.nG=c.createGain();A.nG.gain.value=0;
  src.connect(A.hp);A.hp.connect(A.lp);A.lp.connect(A.nG);A.nG.connect(A.master);src.start();
  A.osc=c.createOscillator();A.osc.type="sine";A.osc.frequency.value=600;A.wG=c.createGain();A.wG.gain.value=0;A.osc.connect(A.wG);A.wG.connect(A.master);A.osc.start();
 }catch(_){A.ctx=null}
};
A.level=(v,bright=.5,whistle=0,wf=600)=>{
 if(!A.ctx||!A.on)return;const tc=A.ctx.currentTime;
 A.nG.gain.setTargetAtTime(v*.2,tc,.03);A.lp.frequency.setTargetAtTime(1200+5000*bright,tc,.04);
 A.wG.gain.setTargetAtTime(whistle*.03,tc,.04);A.osc.frequency.setTargetAtTime(wf,tc,.05);
};
/* short static burst, optional heterodyne whistle sweeping down */
A.burst=(ms=380,v=.7)=>{
 if(!A.ctx||!A.on)return;clearTimeout(A._bt);
 A.level(v,.8,1,1500);setTimeout(()=>A.level(v*.7,.6,1,300),ms*.5);A._bt=setTimeout(()=>A.level(0),ms);
};
A.ping=()=>{
 const c=A.ctx;if(!c||!A.on||c.state!=="running")return;
 const o=c.createOscillator(),g=c.createGain(),tc=c.currentTime;o.type="sine";o.frequency.value=1250;
 g.gain.setValueAtTime(0,tc);g.gain.linearRampToValueAtTime(.05,tc+.01);g.gain.exponentialRampToValueAtTime(.0005,tc+.16);
 o.connect(g);g.connect(A.master);o.start(tc);o.stop(tc+.2);
};
A.stop=()=>{A.seq++;if(A.cur){try{A.cur.pause()}catch(_){}A.cur=null}try{speechSynthesis.cancel()}catch(_){}};
A.pause=()=>{if(A.cur)try{A.cur.pause()}catch(_){}};
A.resume=()=>{if(A.cur)try{const p=A.cur.play();if(p&&p.catch)p.catch(()=>{})}catch(_){}};
/* speaks the intro text with the browser voice while the pre-generated clip (audio/<lang>/pod<N>.mp3) is missing */
const speakFallback=(text,done)=>{
 try{
  const u=new SpeechSynthesisUtterance(text);u.lang="de-CH";u.rate=.95;u.onend=done;u.onerror=done;
  A.cur={pause(){speechSynthesis.pause()},play(){speechSynthesis.resume();return Promise.resolve()}};
  speechSynthesis.cancel();speechSynthesis.speak(u);
 }catch(_){done()}
};
/* plays [optional intro] + chapter clip; resolves {ok} when done (ok=false if no clip or aborted) */
A.say=(s,intro)=>new Promise(res=>{
 A.stop();
 if(!A.on||!A.gesture||!A.langs.includes(lang)){res({ok:false});return}
 const my=A.seq;
 const ids=[];if(intro)ids.push(intro);ids.push({id:s.id});let played=false;
 const next=()=>{
  if(my!==A.seq){res({ok:false});return}
  if(!ids.length){res({ok:played});return}
  const it=ids.shift(),a=new Audio(A.base+lang+"/"+it.id+".mp3");A.cur=a;
  const fail=()=>{if(my!==A.seq)return;if(it.text){speakFallback(it.text,()=>{played=true;next()})}else next()};
  a.onended=()=>{played=true;next()};a.onerror=fail;
  const p=a.play();if(p&&p.catch)p.catch(fail);
 };
 next();
});
A.set=on=>{A.on=on;if(on){A.init();if(A.ctx){A.ctx.resume();A.master.gain.setTargetAtTime(.9,A.ctx.currentTime,.05)}}else{A.stop();if(A.ctx){A.level(0);A.master.gain.setTargetAtTime(0,A.ctx.currentTime,.03)}}RM.emit("sound",on)};
const onGesture=()=>{A.gesture=true;if(A.on){A.init();if(A.ctx&&A.ctx.state==="suspended")A.ctx.resume()}};
addEventListener("pointerdown",onGesture,{capture:true});addEventListener("keydown",onGesture,{capture:true});

/* ---------- tools (language, theme, sound) ---------- */
function paintTools(el){
 el.innerHTML=`<div class="seg" role="group" aria-label="Language / Sprache"><button class="hb" type="button" data-l="de" aria-pressed="${lang==="de"}" lang="de">DE</button><button class="hb" type="button" data-l="en" aria-pressed="${lang==="en"}" lang="en">EN</button></div>`+
 `<button class="hb" type="button" data-a="theme" aria-label="${t(theme==="dark"?"toLight":"toDark")}">${theme==="dark"?IC.sun:IC.moon}</button>`+
 `<button class="hb" type="button" data-a="snd" aria-pressed="${A.on}" aria-label="${t(A.on?"sndAria":"sndAriaOff")}">${A.on?IC.spk:IC.spkoff}</button>`;
}
RM.tools=el=>{el.classList.add("tools","rm-tools");paintTools(el)};
const repaint=()=>$$(".rm-tools").forEach(paintTools);
RM.setLang=l=>{lang=l;store.set("rm-lang",l);document.documentElement.lang=l;RM.applyI18n();repaint();RM.emit("lang",l)};
RM.setTheme=th=>{theme=th;store.set("rm-theme",th);document.documentElement.dataset.theme=th;const m=$('meta[name="theme-color"]');if(m)m.content=th==="dark"?"#0b0c0f":"#dfe3e9";repaint();RM.emit("theme",th)};
document.addEventListener("click",e=>{
 const b=e.target.closest(".rm-tools [data-l],.rm-tools [data-a]");
 if(b){
  if(b.dataset.l)RM.setLang(b.dataset.l);
  else if(b.dataset.a==="theme")RM.setTheme(theme==="dark"?"light":"dark");
  else if(b.dataset.a==="snd"){A.set(!A.on);repaint()}
  return;
 }
 if(e.target.closest("[data-act=unlock]"))RM.askKey();
});
RM.boot=()=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=lang;RM.applyI18n();RM.setTheme(theme)};

/* ---------- access key dialog ---------- */
RM.askKey=()=>new Promise(res=>{
 let d=$("#rm-dlg");if(!d){d=document.createElement("dialog");d.id="rm-dlg";document.body.appendChild(d)}
 d.innerHTML=`<form method="dialog"><h3 style="margin:0 0 6px">${t("dlgT")}</h3><p style="margin:0 0 12px;color:var(--muted)">${t("dlgP")}</p><label class="ph" for="rm-key">${t("dlgL")}</label><input id="rm-key" type="password" autocomplete="off"><div class="err" role="alert"></div><div class="row"><button type="button" class="sec" data-c>${t("cancel")}</button><button type="submit" class="pri">${t("unlockGo")}</button></div><div class="ph" style="margin-top:10px">${t("dlgM")}</div></form>`;
 const f=$("form",d),inp=$("input",d),err=$(".err",d);
 f.onsubmit=e=>{e.preventDefault();if(inp.value==="demo-key-2026"){RM.unlocked=true;d.close();RM.emit("unlock");res(true)}else err.textContent=t("wrong")};
 $("[data-c]",d).onclick=()=>{d.close();res(false)};
 d.showModal();inp.focus();
});

/* ---------- swipe ---------- */
/* o.axes: "x" | "y" | "xy" or function; o.drag(axis,dx,dy); o.end(axis,dx,dy,v); o.cancel(); o.start(axis). */
RM.swipe=(el,o)=>{
 let st=null;
 const axes=()=>typeof o.axes==="function"?o.axes():o.axes;
 const setTA=()=>{const a=axes();el.style.touchAction=a==="xy"?"none":(a==="x"?"pan-y":"pan-x")};
 setTA();
 el.addEventListener("pointerdown",e=>{
  if(e.button>0||(o.ignore&&o.ignore(e)))return;
  setTA();st={x:e.clientX,y:e.clientY,t:performance.now(),axis:null,id:e.pointerId,a:axes()};
 });
 el.addEventListener("pointermove",e=>{
  if(!st||e.pointerId!==st.id)return;
  const dx=e.clientX-st.x,dy=e.clientY-st.y;
  if(!st.axis){
   if(Math.abs(dx)<9&&Math.abs(dy)<9)return;
   const ax=Math.abs(dx)>Math.abs(dy)*1.2?"x":(Math.abs(dy)>Math.abs(dx)*1.2?"y":null);
   if(!ax)return;
   if(!st.a.includes(ax)){st=null;return}
   st.axis=ax;try{el.setPointerCapture(e.pointerId)}catch(_){}
   if(o.start)o.start(ax);
  }
  if(o.drag)o.drag(st.axis,dx,dy);
 });
 const fin=(e,cancel)=>{
  if(!st||e.pointerId!==st.id)return;
  const s=st;st=null;
  if(!s.axis)return;
  const dx=e.clientX-s.x,dy=e.clientY-s.y,dt=Math.max(1,performance.now()-s.t),v=(s.axis==="x"?dx:dy)/dt;
  const kill=ev=>{ev.stopPropagation();ev.preventDefault()};
  el.addEventListener("click",kill,{capture:true,once:true});setTimeout(()=>el.removeEventListener("click",kill,{capture:true}),60);
  if(cancel){if(o.cancel)o.cancel()}else if(o.end)o.end(s.axis,dx,dy,v);
 };
 el.addEventListener("pointerup",e=>fin(e,false));
 el.addEventListener("pointercancel",e=>fin(e,true));
 return {refresh:setTA};
};
/* true when the element's own content is taller than the box (single scroll fallback) */
RM.overflows=el=>el.scrollHeight>el.clientHeight+2;

/* static flash overlay */
RM.flash=(el,ms=420)=>{if(RM.reduce||!el)return;el.style.setProperty("--fxd",ms+"ms");el.classList.remove("on");void el.offsetWidth;el.classList.add("on")};
RM.fx=()=>{const d=document.createElement("div");d.className="fx";d.setAttribute("aria-hidden","true");return d};
})();
