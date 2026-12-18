/* Admin pilot (U3-1, #37): clickable prototype, vanilla JS, data in localStorage only.
   Not deployed and not part of the Vue app. All names and texts are placeholders. */
"use strict";

const LANES = {
  work: { de: "Beruf", color: "var(--c-work)" },
  education: { de: "Ausbildung", color: "var(--c-school)" },
  hobby: { de: "Hobby", color: "var(--c-life)" },
  milestone: { de: "Meilenstein", color: "var(--c-mile)" },
  project: { de: "Projekt", color: "var(--c-proj)" },
};
// Palettes as in backend/apps/exports/palettes.toml (source design/poc/shared/themes.js).
const PALETTES = {"Salbei": {"accent": "#6b8f71", "work": "#5d7f98", "school": "#6b8f71", "life": "#c79563", "bg": "#f4f6f1", "surface": "#fdfefb", "ink": "#1f2a22", "muted": "#627066"}, "Mint": {"accent": "#3f9d88", "work": "#4a7c9b", "school": "#5aa38a", "life": "#d99a6c", "bg": "#f1f7f4", "surface": "#ffffff", "ink": "#16211e", "muted": "#5f7168"}, "Sand Marine": {"accent": "#2f4a6b", "work": "#2f4a6b", "school": "#7f9c8a", "life": "#c98b5b", "bg": "#f7f3ec", "surface": "#fffdf9", "ink": "#25211b", "muted": "#766d60"}, "Lavendel": {"accent": "#7c6fd0", "work": "#6d78c9", "school": "#6bb3b0", "life": "#e0a07e", "bg": "#f4f3fa", "surface": "#ffffff", "ink": "#1c1b2a", "muted": "#66647d"}, "Pfirsich": {"accent": "#d9775a", "work": "#5a7ea6", "school": "#7fae96", "life": "#c9a14a", "bg": "#faf4f0", "surface": "#fffefd", "ink": "#2a2220", "muted": "#7b6a64"}, "Himmel": {"accent": "#4a90c2", "work": "#4a90c2", "school": "#6fb7a8", "life": "#e2a56e", "bg": "#f1f5f9", "surface": "#ffffff", "ink": "#0f1b2b", "muted": "#5b6b7e"}, "Rose Pflaume": {"accent": "#b5677d", "work": "#7a6a9c", "school": "#6fa29a", "life": "#d3956f", "bg": "#f8f2f4", "surface": "#fffdfd", "ink": "#2a1f25", "muted": "#7a6670"}, "Oliv Butter": {"accent": "#9a8a3a", "work": "#5f7f8f", "school": "#7f9a5f", "life": "#d08a5a", "bg": "#f7f5ea", "surface": "#fffffc", "ink": "#25241a", "muted": "#707060"}, "Schiefer Teal": {"accent": "#2f7f86", "work": "#3f6f8f", "school": "#4f9a8a", "life": "#d49a62", "bg": "#eff4f5", "surface": "#ffffff", "ink": "#14272b", "muted": "#587076"}, "Koralle Navy": {"accent": "#e0705a", "work": "#34506e", "school": "#5aa396", "life": "#e0a24f", "bg": "#f8f3f0", "surface": "#fffefd", "ink": "#1d2430", "muted": "#6c6a72"}, "Graphit Zitrone": {"accent": "#3d4a57", "work": "#3d4a57", "school": "#7a9b8e", "life": "#d6b04a", "bg": "#f3f4f5", "surface": "#ffffff", "ink": "#171b1f", "muted": "#66707a"}, "Aqua Rosa": {"accent": "#3fa7a3", "work": "#8a6fa8", "school": "#3fa7a3", "life": "#e39a8f", "bg": "#f0f6f6", "surface": "#ffffff", "ink": "#162426", "muted": "#5a7274"}};
// Level names as in the radio (frontend/src/radio/locales/player.de.json, level).
const LEVELS = { 1: "Kenntnisse", 2: "Grundlagen", 3: "Erste Praxis", 4: "Solide Praxis", 5: "Experte" };
const VIS = { public: "Oeffentlich", key: "Mit Link", private: "Privat" };
const STORE = "admin-pilot-v6";
const APP_STATUS = { draft: "Entwurf", sent: "Gesendet", interview: "Gespraech", closed: "Erledigt" };
// PDF formats as the backend allows them (backend/apps/exports/cv_design.py: designs a, b;
// variants onepager, full; full only with design a). Key = design-variant.
const PDF_VARIANTS = { "a-full": "Lebenslauf", "a-onepager": "Einseiter klassisch", "b-onepager": "Einseiter zweispaltig" };

const seed = () => ({
  person: {
    first_name: "Vorname", last_name: "Nachname", email: "info@example.ch", phone: "", address: "", location: "Ort", birth: "", civil_de: "", civil_en: "",
    title_de: "Data Engineer", title_en: "Data Engineer", tagline_de: "Daten, die erzaehlen.", tagline_en: "",
    summary_de: "Kurzer Text ueber mich.", summary_en: "", radio_de: "Kurztext fuer das Radio.", radio_en: "",
    imprint_de: "Verantwortlich: Vorname Nachname, Ort.", imprint_en: "", privacy_de: "Diese Website speichert keine Cookies ...", privacy_en: "",
    pdf_format: "a-full", pdf_palette: "Salbei",
  },
  links: [
    { id: 1, platform: "LinkedIn", url: "https://www.linkedin.com/in/beispiel", published: true },
    { id: 2, platform: "GitHub", url: "https://github.com/beispiel", published: true },
    { id: 3, platform: "Xing", url: "", published: false },
  ],
  chapters: [
    ch(1, "work", "Data Engineer", "Daten-Ingenieur", "Firma Alpha", "2022-03", "", "public", true, "Builds data pipelines.", "Baut Datenpipelines."),
    ch(2, "work", "Analyst", "Analyst", "Firma Beta", "2018-01", "2022-02", "public", true, "Reporting and models.", "Reporting und Modelle."),
    ch(3, "education", "MSc Data Science", "MSc Data Science", "Hochschule Gamma", "2016-09", "2018-06", "public", true, "", "Studium mit Schwerpunkt Statistik."),
    ch(4, "education", "", "Lehre Informatik", "Schule Delta", "2010-08", "2014-07", "key", false, "", "Grundausbildung."),
    ch(5, "project", "CV Radio", "CV Radio", "", "2026-11", "", "public", false, "This site.", "Diese Website."),
    ch(6, "hobby", "Climbing", "Klettern", "", "", "", "public", false, "", "Halle und Fels."),
    ch(7, "milestone", "Moved to Bern", "Umzug nach Bern", "", "2019-05", "", "private", false, "", ""),
  ],
  tech: [
    "Python", "PySpark", "T-SQL", "Spark", "S3", "Git", "C#/.NET", "PHP", "JavaScript", "HTML/CSS", "Docker", "Kubernetes", "R",
  ].map((name, i) => ({ id: i + 1, name, level: [5, 4, 4, 4, 3, 4, 3, 2, 3, 3, 4, 2, 3][i], radio: i < 12 })),
  langs: [
    { id: 1, de: "Deutsch", en: "German", cefr: "C2" },
    { id: 2, de: "Englisch", en: "English", cefr: "C1" },
    { id: 3, de: "Franzoesisch", en: "French", cefr: "B1" },
  ],
  keys: [
    { id: 1, label: "Bewerbung Firma Epsilon", token: "k7f2x9", days: 30, created: "2026-12-02", active: true },
    { id: 2, label: "Recruiter Zeta", token: "q1w8m3", days: 7, created: "2026-11-20", active: false },
  ],
  apps: [
    { id: 1, company: "Firma Epsilon", reference: "Data Engineer 80-100 %", status: "sent", keyId: 1, version: "v1.0.0",
      letter_de: "Sehr geehrte Damen und Herren\n\nMit grossem Interesse ...", letter_en: "", readme_de: "Warum ich zu Epsilon passe ...", readme_en: "Why I fit Epsilon ...",
      pdf: { variant: "b-onepager", lang: "de", chapters: [1, 2, 3, 5] } },
    { id: 2, company: "Firma Eta", reference: "", status: "draft", keyId: null, version: "v1.0.0",
      letter_de: "", letter_en: "", readme_de: "", readme_en: "", pdf: { variant: "a-onepager", lang: "de", chapters: [1, 2, 3] } },
  ],
  certs: [
    { id: 1, name: "Databricks Data Engineer Associate", name_de: "", issuer: "Databricks", date: "2024-05-14", chapter: 1, tech: [2, 4], desc: "", desc_de: "", file: "Zertifikat.pdf" },
    { id: 2, name: "Azure Fundamentals", name_de: "Azure Grundlagen", issuer: "Microsoft", date: "2021-11-02", chapter: 2, tech: [], desc: "", desc_de: "", file: "" },
    { id: 3, name: "", name_de: "Diplom MSc", issuer: "Hochschule Gamma", date: "2018-06-30", chapter: 3, tech: [1, 13], desc: "", desc_de: "", file: "Diplom.pdf" },
    { id: 4, name: "SQL Online Course", name_de: "SQL Online-Kurs", issuer: "Lernplattform", date: "2020-03-10", chapter: null, tech: [3], desc: "", desc_de: "", file: "Kurs.pdf" },
  ],
});
function ch(id, kind, title, title_de, org, start, end, visibility, pdf, summary, summary_de) {
  return { id, kind, title, title_de, org, start, end, visibility, pdf, summary, summary_de, details: "", details_de: "", short_title: "", short_title_de: "", location: "", url: "", repo_url: "", tech: [] };
}

let db = load();
function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || seed(); } catch { return seed(); }
}
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------- Save status and undo ---------- */
let saveTimer = null;
let undoSnap = null;
let saveText = "Gespeichert";
let saveState = "saved";
function setSave(state, text) {
  saveState = state;
  saveText = text;
  document.querySelectorAll(".save").forEach((el) => {
    el.dataset.state = state;
    el.querySelector(".txt").textContent = text;
  });
}
// State as of the last change: changed("label") is called after the mutation, so undo must
// restore this earlier state, not the current one.
let lastState = JSON.stringify(db);
function changed(undoLabel) {
  if (undoLabel) snapshotForUndo(undoLabel, lastState);
  lastState = JSON.stringify(db);
  setSave("saving", "Speichert ...");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    localStorage.setItem(STORE, JSON.stringify(db));
    const t = new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
    setSave("saved", "Gespeichert " + t);
  }, 700);
}
function notify(label) {
  undoSnap = null;
  $("#toast-undo").hidden = true;
  $("#toast-text").textContent = label;
  $("#toast").hidden = false;
  clearTimeout(snapshotForUndo.t);
  snapshotForUndo.t = setTimeout(() => ($("#toast").hidden = true), 3000);
}
function snapshotForUndo(label, state = JSON.stringify(db)) {
  undoSnap = state;
  $("#toast-undo").hidden = false;
  $("#toast-text").textContent = label;
  $("#toast").hidden = false;
  clearTimeout(snapshotForUndo.t);
  snapshotForUndo.t = setTimeout(() => ($("#toast").hidden = true), 6000);
}
$("#toast-undo").addEventListener("click", () => {
  if (!undoSnap) return;
  db = JSON.parse(undoSnap);
  undoSnap = null;
  $("#toast").hidden = true;
  changed();
  render();
});

/* ---------- Helpers ---------- */
const missingEn = (c) => (c.title_de && !c.title) || (c.summary_de && !c.summary);
const missingDe = (c) => (c.title && !c.title_de) || (c.summary && !c.summary_de);
const fmtMonth = (v) => (v ? v.split("-").reverse().join(".") : "");
const period = (c) => (c.start ? fmtMonth(c.start) + " - " + (c.end ? fmtMonth(c.end) : "heute") : "ohne Datum");
const radioCount = () => db.tech.filter((t) => t.radio).length;
const icon = {
  grip: '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  copy: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  dup: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/></svg>',
  back: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  search: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  plus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
};

/* ---------- Navigation ---------- */
function renderNav(route) {
  const miss = db.chapters.filter((c) => missingEn(c) || missingDe(c)).length;
  const items = [
    ["#/", "Uebersicht", ""],
    ["#/kapitel", "Kapitel", miss ? `<span class="count warn" title="Kapitel mit fehlender Uebersetzung">${miss} offen</span>` : ""],
    ["#/stack", "Stack", `<span class="count">${radioCount()} im Radio</span>`],
    ["#/person", "Person", ""],
    ["#/design", "Design", `<span class="count">${esc(db.person.radio_palette || "Salbei")}</span>`],
    ["#/bewerbungen", "Bewerbungen", `<span class="count">${db.apps.filter((a) => a.status !== "closed").length} offen</span>`],
    ["#/rechtliches", "Rechtliches", ""],
    ["#/schluessel", "Zugangslinks", `<span class="count">${db.keys.filter((k) => k.active).length} aktiv</span>`],
  ];
  $("#nav").innerHTML = items
    .map(([href, label, extra]) => {
      const cur = route === href || (href !== "#/" && route.startsWith(href));
      return `<a href="${href}"${cur ? ' aria-current="page"' : ""}>${label}${extra}</a>`;
    })
    .join("");
}
function openMenu(open) {
  $("#side").classList.toggle("open", open);
  $("#scrim").hidden = !open;
  $("#menu").setAttribute("aria-expanded", String(open));
}
$("#menu").addEventListener("click", () => openMenu(true));
$("#scrim").addEventListener("click", () => openMenu(false));
document.addEventListener("keydown", (e) => e.key === "Escape" && openMenu(false));

const themeBtn = $("#theme");
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  themeBtn.setAttribute("aria-pressed", String(dark));
  localStorage.setItem(STORE + "-theme", dark ? "dark" : "light");
}
themeBtn.addEventListener("click", () => applyTheme(document.documentElement.dataset.theme !== "dark"));
applyTheme(localStorage.getItem(STORE + "-theme") === "dark" || (!localStorage.getItem(STORE + "-theme") && matchMedia("(prefers-color-scheme: dark)").matches));

/* ---------- Router ---------- */
function render() {
  const route = location.hash || "#/";
  renderNav(route);
  openMenu(false);
  const view = $("#view");
  let title = "Uebersicht";
  const m = route.match(/^#\/kapitel\/(\d+|neu)$/);
  let m2;
  if (m) title = viewChapter(view, m[1]);
  else if (route.startsWith("#/kapitel")) title = viewChapters(view);
  else if (route.startsWith("#/stack")) title = viewStack(view);
  else if (route.startsWith("#/person")) title = viewPerson(view);
  else if (route.startsWith("#/design")) title = viewDesign(view);
  else if (route.startsWith("#/schluessel")) title = viewKeys(view);
  else if (route.startsWith("#/rechtliches")) title = viewLegal(view);
  else if ((m2 = route.match(/^#\/bewerbungen\/(\d+|neu)$/))) title = viewApp(view, m2[1]);
  else if (route.startsWith("#/bewerbungen")) title = viewApps(view);
  else if (route.startsWith("#/zertifikate")) { location.replace("#/kapitel"); return; }
  else viewHome(view);
  $("#top-title").textContent = title;
  document.title = title + " - Admin-Pilot";
}
window.addEventListener("hashchange", () => {
  render();
  $("#view").focus({ preventScroll: true });
  scrollTo(0, 0);
});

const pageHead = (kick, title, actions = "") =>
  `<div class="page-h"><div style="flex:1;min-width:0"><div class="kick">${kick}</div><h1>${title}</h1></div>${actions}<span class="save desk-only" data-state="${saveState}"><span class="dot" aria-hidden="true"></span><span class="txt">${saveText}</span></span></div>`;

/* ---------- Uebersicht ---------- */
function viewHome(v) {
  const missE = db.chapters.filter(missingEn);
  const missD = db.chapters.filter(missingDe);
  const notes = [];
  if (missE.length) notes.push(`<a class="notice" href="#/kapitel/${missE[0].id}"><b>EN fehlt</b><span>${missE.length} Kapitel ohne englischen Text</span><span class="go">Ergaenzen</span></a>`);
  if (missD.length) notes.push(`<a class="notice" href="#/kapitel/${missD[0].id}"><b>DE fehlt</b><span>${missD.length} Kapitel ohne deutschen Text</span><span class="go">Ergaenzen</span></a>`);
  if (!radioCount()) notes.push(`<a class="notice" href="#/stack"><b>Stack leer</b><span>Nichts ist "im Radio" markiert, die Station bleibt leer.</span><span class="go">Waehlen</span></a>`);
  const noLetter = db.apps.filter((a) => a.status !== "closed" && !a.letter_de && !a.letter_en);
  if (noLetter.length) notes.push(`<a class="notice" href="#/bewerbungen/${noLetter[0].id}"><b>Schreiben fehlt</b><span>${noLetter.length} ${noLetter.length === 1 ? "offene Bewerbung" : "offene Bewerbungen"} ohne Motivationsschreiben</span><span class="go">Schreiben</span></a>`);
  const noFile = db.certs.filter((c) => !c.file && db.chapters.some((x) => x.id === c.chapter));
  if (noFile.length) notes.push(`<a class="notice" href="#/kapitel/${noFile[0].chapter}"><b>Datei fehlt</b><span>${noFile.length} ${noFile.length === 1 ? "Zertifikat" : "Zertifikate"} ohne Datei</span><span class="go">Hochladen</span></a>`);
  const expiring = db.keys.filter((k) => k.active);
  if (!notes.length) notes.push(`<div class="notice ok"><b>Alles vollstaendig</b><span>Keine offenen Punkte.</span></div>`);
  v.innerHTML =
    pageHead("Admin", "Uebersicht") +
    `<div class="grid two">
      <section class="card"><h2>Offene Punkte</h2>${notes.join("")}</section>
      <section class="card"><h2>Inhalt</h2>
        <div class="grid two" style="gap:10px">
          <a class="btn" href="#/kapitel" style="justify-content:space-between"><span>Kapitel</span><b>${db.chapters.length}</b></a>
          <a class="btn" href="#/stack" style="justify-content:space-between"><span>Im Radio</span><b>${radioCount()}</b></a>
          <a class="btn" href="#/schluessel" style="justify-content:space-between"><span>Aktive Links</span><b>${expiring.length}</b></a>
          <a class="btn pri" href="#/kapitel/neu">${icon.plus}Neues Kapitel</a>
        </div>
      </section>
      <section class="card"><h2>Export</h2>
        <p style="margin:0 0 12px;color:var(--muted)">Mit den PDF-Standards aus "Design". Fuer eine Bewerbung im Bewerbungs-Detail exportieren.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" type="button" data-exp="cv">Lebenslauf DE</button><button class="btn" type="button" data-exp="cv">CV EN</button>
          <button class="btn" type="button" data-exp="certs">Zertifikate (ein PDF)</button><button class="btn ghost" type="button" data-exp="prev">Vorschau</button>
        </div>
      </section>
    </div>
    ${orphanCard()}
    <p class="pilot-note">Pilot: Daten sind Platzhalter und bleiben nur in diesem Browser (localStorage). <button class="btn ghost" type="button" id="reset">Pilot zuruecksetzen</button></p>`;
  v.querySelectorAll("[data-orphan]").forEach((sel) => sel.addEventListener("change", () => {
    if (!sel.value) return;
    db.certs.find((x) => x.id === +sel.dataset.orphan).chapter = +sel.value;
    changed("Zertifikat zugeordnet");
    render();
  }));
  v.querySelectorAll("[data-exp]").forEach((b) => b.addEventListener("click", () => snapshotForUndo("Pilot: Export ist nur angedeutet")));
  $("#reset").addEventListener("click", () => { localStorage.removeItem(STORE); db = seed(); render(); });
  return "Uebersicht";
}

/* ---------- Kapitel: Liste ---------- */
let filter = { q: "", lane: "", cert: false };
function viewChapters(v) {
  v.innerHTML =
    pageHead("Inhalt", "Kapitel", `<a class="btn pri" href="#/kapitel/neu">${icon.plus}<span>Neu</span></a>`) +
    `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
       <label class="search">${icon.search}<span class="sr">Suchen</span><input id="q" type="search" placeholder="Titel, Firma ..." value="${esc(filter.q)}" /></label>
     </div>
     <div class="chips" role="group" aria-label="Nach Bahn filtern" style="margin-bottom:16px">
       <button class="chip" type="button" data-lane="" aria-pressed="${!filter.lane}">Alle</button>
       ${Object.entries(LANES).map(([k, l]) => `<button class="chip" type="button" data-lane="${k}" aria-pressed="${filter.lane === k}"><span class="sw" style="background:${l.color}"></span>${l.de}</button>`).join("")}
       <button class="chip" type="button" id="f-cert" aria-pressed="${filter.cert}">Mit Zertifikat</button>
     </div>
     <div class="list" id="list"></div>
     <p class="pilot-note">Reihenfolge: am Griff ziehen (Maus oder Finger). Alt+Pfeil hoch/runter am Griff verschiebt per Tastatur.</p>`;
  $("#q").addEventListener("input", (e) => { filter.q = e.target.value; drawList(); });
  v.querySelectorAll("[data-lane]").forEach((b) =>
    b.addEventListener("click", () => { filter.lane = b.dataset.lane; render(); }),
  );
  $("#f-cert").addEventListener("click", () => { filter.cert = !filter.cert; render(); });
  drawList();
  return "Kapitel";
}
function drawList() {
  const q = filter.q.toLowerCase();
  const rows = db.chapters.filter(
    (c) => (!filter.lane || c.kind === filter.lane) && (!filter.cert || certsOf(c.id).length) && (!q || [c.title, c.title_de, c.org].join(" ").toLowerCase().includes(q)),
  );
  const list = $("#list");
  if (!rows.length) { list.innerHTML = `<div class="empty">Keine Kapitel gefunden.</div>`; return; }
  list.innerHTML = rows
    .map((c) => {
      const badges = [
        `<span class="badge muted">${LANES[c.kind].de}</span>`,
        c.visibility !== "public" ? `<span class="badge muted">${VIS[c.visibility]}</span>` : "",
        missingEn(c) ? `<span class="badge warn">EN fehlt</span>` : "",
        missingDe(c) ? `<span class="badge warn">DE fehlt</span>` : "",
        c.pdf ? `<span class="badge">PDF</span>` : "",
        certsOf(c.id).length ? `<span class="badge">${certsOf(c.id).length} Zertifikat${certsOf(c.id).length > 1 ? "e" : ""}</span>` : "",
        certsOf(c.id).some((x) => !x.file) ? `<span class="badge warn">Datei fehlt</span>` : "",
      ].join("");
      return `<div class="row" data-id="${c.id}" style="--lane:${LANES[c.kind].color}">
        <button class="handle" type="button" aria-label="${esc(c.title_de || c.title)} verschieben">${icon.grip}</button>
        <a class="main" href="#/kapitel/${c.id}"><b>${esc(c.title_de || c.title || "(ohne Titel)")}</b>
          <span class="meta">${esc(c.org)}${c.org ? " · " : ""}${period(c)} ${badges}</span></a>
        <div class="acts"><button class="btn ghost" type="button" data-dup="${c.id}" aria-label="Duplizieren">${icon.dup}</button></div>
      </div>`;
    })
    .join("");
  list.querySelectorAll("[data-dup]").forEach((b) =>
    b.addEventListener("click", () => {
      const src = db.chapters.find((c) => c.id === +b.dataset.dup);
      const copy = { ...src, id: Math.max(...db.chapters.map((c) => c.id)) + 1, title: src.title && src.title + " (copy)", title_de: src.title_de && src.title_de + " (Kopie)", visibility: "private" };
      db.chapters.splice(db.chapters.indexOf(src) + 1, 0, copy);
      changed("Kapitel dupliziert (privat)");
      location.hash = "#/kapitel/" + copy.id;
    }),
  );
  enableDrag(list, db.chapters, drawList);
}

/* Pointer-based reorder (mouse and touch) plus keyboard (Alt+Arrow). */
function enableDrag(list, arr, redraw) {
  list.querySelectorAll(".handle").forEach((h) => {
    const row = h.closest(".row");
    h.addEventListener("keydown", (e) => {
      if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const i = arr.findIndex((x) => x.id === +row.dataset.id);
      const j = e.key === "ArrowUp" ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      changed("Reihenfolge geaendert");
      redraw();
      list.querySelector(`.row[data-id="${row.dataset.id}"] .handle`).focus();
    });
    h.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      row.classList.add("dragging");
      let target = null;
      const move = (ev) => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".row");
        list.querySelectorAll(".over").forEach((x) => x.classList.remove("over"));
        if (el && el !== row) { el.classList.add("over"); target = el; } else target = null;
      };
      const up = () => {
        h.removeEventListener("pointermove", move);
        row.classList.remove("dragging");
        list.querySelectorAll(".over").forEach((x) => x.classList.remove("over"));
        if (target) {
          const from = arr.findIndex((x) => x.id === +row.dataset.id);
          const [it] = arr.splice(from, 1);
          arr.splice(arr.findIndex((x) => x.id === +target.dataset.id), 0, it);
          changed("Reihenfolge geaendert");
          redraw();
        }
      };
      h.addEventListener("pointermove", move);
      h.addEventListener("pointerup", up, { once: true });
    });
  });
}

/* ---------- Datum mit Genauigkeit (E4: Monat als Standard, Jahr/Tag per Umschalter) ---------- */
const PREC = { year: "Jahr", month: "Monat", day: "Tag" };
function dateField(c, k, label) {
  const p = c[k + "_p"] || "month";
  const v = c[k] || "";
  const input =
    p === "year"
      ? `<input id="f-${k}" data-date="${k}" type="number" min="1950" max="2100" inputmode="numeric" placeholder="JJJJ" value="${esc(v.slice(0, 4))}" />`
      : `<input id="f-${k}" data-date="${k}" type="${p === "day" ? "date" : "month"}" value="${esc(p === "day" ? (v.length === 7 ? v + "-01" : v) : v.slice(0, 7))}" />`;
  return `<div class="field"><label for="f-${k}">${label}</label>${input}
    <div class="seg mini" role="group" aria-label="Genauigkeit ${label}">${Object.entries(PREC).map(([x, l]) => `<button type="button" data-prec="${k}" data-p="${x}" aria-pressed="${p === x}">${l}</button>`).join("")}</div></div>`;
}

/* ---------- Kapitel: Detail ---------- */
let showLang = "de";
function viewChapter(v, id) {
  let c;
  if (id === "neu") {
    c = ch(Math.max(0, ...db.chapters.map((x) => x.id)) + 1, "work", "", "", "", "", "", "private", false, "", "");
    db.chapters.unshift(c);
    changed();
    history.replaceState(null, "", "#/kapitel/" + c.id);
  } else c = db.chapters.find((x) => x.id === +id);
  if (!c) { v.innerHTML = `<div class="empty">Kapitel nicht gefunden. <a href="#/kapitel">Zur Liste</a></div>`; return "Kapitel"; }

  const textField = (key, lang, label, area) => {
    const k = lang === "de" ? key + "_de" : key;
    const other = lang === "de" ? c[key] : c[key + "_de"];
    const miss = !c[k] && other;
    const input = area
      ? `<textarea id="f-${k}" data-k="${k}">${esc(c[k])}</textarea>`
      : `<input id="f-${k}" data-k="${k}" value="${esc(c[k])}" />`;
    return `<div class="field${miss ? " missing" : ""}"><label for="f-${k}">${label}</label>${input}<span class="hint">${miss ? `Fehlt, Vorlage: "${esc(other.slice(0, 60))}"` : ""}</span></div>`;
  };
  const col = (lang) =>
    `<div class="col" data-lang="${lang}"><h3>${lang === "de" ? "Deutsch" : "English"}${(lang === "en" ? missingEn(c) : missingDe(c)) ? ' <span class="badge warn">unvollstaendig</span>' : ""}</h3>
      ${textField("title", lang, "Titel", false)}${textField("short_title", lang, "Kurztitel (Zeitleiste)", false)}${textField("summary", lang, "Kurztext", true)}${textField("details", lang, "Details", true)}</div>`;

  v.innerHTML =
    pageHead(`<a href="#/kapitel" style="color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:4px">${icon.back}Kapitel</a>`, esc(c.title_de || c.title || "Neues Kapitel")) +
    `<div class="detail">
      <section class="card"><h2>Grunddaten</h2>
        <div class="field"><span class="lbl" id="lbl-kind">Bahn</span>
          <div class="chips" role="group" aria-labelledby="lbl-kind">${Object.entries(LANES).map(([k, l]) => `<button class="chip" type="button" data-kind="${k}" aria-pressed="${c.kind === k}"><span class="sw" style="background:${l.color}"></span>${l.de}</button>`).join("")}</div></div>
        <div class="row3">
          <div class="field"><label for="f-org">Organisation</label><input id="f-org" data-k="org" value="${esc(c.org)}" /></div>
          ${dateField(c, "start", "Von")}
          ${dateField(c, "end", "Bis (leer = heute)")}
        </div>
      </section>

      <section class="card"><h2>Texte</h2>
        <div class="seg langbar" role="group" aria-label="Sprache anzeigen">
          <button type="button" data-show="de" aria-pressed="${showLang === "de"}">Deutsch${missingDe(c) ? " !" : ""}</button>
          <button type="button" data-show="en" aria-pressed="${showLang === "en"}">English${missingEn(c) ? " !" : ""}</button>
        </div>
        <div class="bilingual" data-show="${showLang}">${col("de")}${col("en")}</div>
      </section>

      <section class="card"><h2>Weitere Angaben</h2>
        <div class="row3">
          <div class="field"><label for="f-location">Ort</label><input id="f-location" data-k="location" value="${esc(c.location || "")}" /></div>
          <div class="field"><label for="f-url">Website</label><input id="f-url" data-k="url" type="url" placeholder="https://" value="${esc(c.url || "")}" /></div>
          <div class="field"><label for="f-repo">Repository</label><input id="f-repo" data-k="repo_url" type="url" placeholder="https://" value="${esc(c.repo_url || "")}" /></div>
        </div>
        <div class="field"><span class="lbl">Technologien</span>
          <div class="chips">${db.tech.map((t) => `<button class="chip" type="button" data-cht="${t.id}" aria-pressed="${(c.tech || []).includes(t.id)}">${esc(t.name)}</button>`).join("")}</div></div>
      </section>

      ${certSection(c)}

      <section class="card"><h2>Sichtbarkeit</h2>
        <div class="seg" role="group" aria-label="Sichtbarkeit">${Object.entries(VIS).map(([k, l]) => `<button type="button" data-vis="${k}" aria-pressed="${c.visibility === k}">${l}</button>`).join("")}</div>
        <p class="hint" style="color:var(--muted);font-size:.85rem">${c.visibility === "key" ? "Nur sichtbar mit einem Zugangslink (Bewerbung)." : c.visibility === "private" ? "Nur hier im Admin sichtbar." : "Fuer alle sichtbar."}</p>
        <label class="switch"><input type="checkbox" id="f-pdf" ${c.pdf ? "checked" : ""} /><span class="track" aria-hidden="true"></span>Im PDF zeigen</label>
      </section>

      <section class="card"><h2>Medien</h2>
        ${thumbs(c, "media", ["Foto.jpg", "Zeugnis.pdf"], "Medium hinzufuegen")}
        <p class="pilot-note">Medienbibliothek folgt in U3-4 (#40).</p>
      </section>

      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn" href="#/kapitel">Fertig</a>
        <button class="btn danger" type="button" id="del">Loeschen</button>
      </div>
    </div>`;

  v.querySelectorAll("[data-k]").forEach((el) =>
    el.addEventListener("input", () => {
      c[el.dataset.k] = el.value;
      el.closest(".field")?.classList.remove("missing");
      changed();
      renderNav(location.hash);
    }),
  );
  v.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => { c.kind = b.dataset.kind; changed(); render(); }));
  v.querySelectorAll("[data-vis]").forEach((b) => b.addEventListener("click", () => { c.visibility = b.dataset.vis; changed(); render(); }));
  v.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { showLang = b.dataset.show; render(); }));
  v.querySelectorAll("[data-date]").forEach((el) => el.addEventListener("input", () => { c[el.dataset.date] = el.value; changed(); }));
  v.querySelectorAll("[data-prec]").forEach((b) => b.addEventListener("click", () => { c[b.dataset.prec + "_p"] = b.dataset.p; changed(); render(); }));
  v.querySelectorAll("[data-cht]").forEach((b) => b.addEventListener("click", () => {
    const t = +b.dataset.cht;
    c.tech = (c.tech || []).includes(t) ? c.tech.filter((x) => x !== t) : [...(c.tech || []), t];
    changed();
    b.setAttribute("aria-pressed", String(c.tech.includes(t)));
  }));
  openCert = null;
  bindCertSection(c);
  bindThumbs(v, c, "media", "Bild.jpg");
  $("#f-pdf").addEventListener("change", (e) => { c.pdf = e.target.checked; changed(); });
  $("#del").addEventListener("click", () => {
    const n = certsOf(c.id).length;
    snapshotForUndo(`Kapitel geloescht${n ? `, ${n} Zertifikat${n > 1 ? "e" : ""} jetzt ohne Kapitel` : ""}`);
    db.chapters = db.chapters.filter((x) => x !== c);
    db.apps.forEach((a) => (a.pdf.chapters = a.pdf.chapters.filter((x) => x !== c.id)));
    changed();
    location.hash = "#/kapitel";
  });
  return c.title_de || c.title || "Neues Kapitel";
}

/* ---------- Stack ---------- */
let stackQ = "";
function viewStack(v) {
  v.innerHTML =
    pageHead("Radio-Station", "Stack") +
    `<div class="stack-layout">
      <div>
        ${!radioCount() ? `<div class="notice"><b>Nichts im Radio</b><span>Die Station "Stack" bleibt leer, bis mindestens eine Technologie markiert ist.</span></div>` : ""}
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <label class="search">${icon.search}<span class="sr">Technologie suchen</span><input id="sq" type="search" placeholder="Suchen oder neu eingeben" value="${esc(stackQ)}" /></label>
          <button class="btn pri" type="button" id="add">${icon.plus}Hinzufuegen</button>
        </div>
        <div class="list" id="tlist"></div>
        <section class="card" style="margin-top:18px"><h2>Sprachen</h2>
          <div class="list">${db.langs.map((l) => `<div class="row lang-row" data-id="${l.id}">
            <div class="lang-names"><input aria-label="Sprache Deutsch" placeholder="Deutsch" data-lname="${l.id}" data-f="de" value="${esc(l.de)}" /><input aria-label="Sprache Englisch" placeholder="English" data-lname="${l.id}" data-f="en" value="${esc(l.en)}" /></div>
            <div class="seg" role="group" aria-label="Niveau ${esc(l.de)}">${["A1", "A2", "B1", "B2", "C1", "C2"].map((x) => `<button type="button" data-lang="${l.id}" data-cefr="${x}" aria-pressed="${l.cefr === x}">${x}</button>`).join("")}</div>
            <button class="btn ghost del" type="button" data-ldel="${l.id}" aria-label="${esc(l.de)} loeschen">&times;</button></div>`).join("")}</div>
          <p><button class="btn" type="button" id="l-new">${icon.plus}Sprache hinzufuegen</button></p>
        </section>
      </div>
      <aside class="preview" aria-label="Vorschau Radio-Station">
        <div class="kick">Vorschau</div>
        <div class="radio-prev" id="prev"></div>
      </aside>
    </div>`;
  $("#sq").addEventListener("input", (e) => { stackQ = e.target.value; drawTech(); });
  $("#add").addEventListener("click", () => {
    const name = stackQ.trim() || "Neue Technologie";
    db.tech.push({ id: Math.max(0, ...db.tech.map((t) => t.id)) + 1, name, level: 3, radio: true });
    stackQ = "";
    changed("Technologie hinzugefuegt");
    render();
  });
  v.querySelectorAll("[data-lname]").forEach((el) => el.addEventListener("input", () => { db.langs.find((l) => l.id === +el.dataset.lname)[el.dataset.f] = el.value; changed(); }));
  v.querySelectorAll("[data-ldel]").forEach((b) => b.addEventListener("click", () => {
    const l = db.langs.find((x) => x.id === +b.dataset.ldel);
    snapshotForUndo(`"${l.de || l.en || "Sprache"}" geloescht`);
    db.langs = db.langs.filter((x) => x !== l);
    changed();
    render();
  }));
  $("#l-new").addEventListener("click", () => { db.langs.push({ id: nextId(db.langs), de: "", en: "", cefr: "B1" }); changed(); render(); });
  v.querySelectorAll("[data-cefr]").forEach((b) =>
    b.addEventListener("click", () => { db.langs.find((l) => l.id === +b.dataset.lang).cefr = b.dataset.cefr; changed(); render(); }),
  );
  drawTech();
  return "Stack";
}
function drawTech() {
  const q = stackQ.toLowerCase();
  const rows = db.tech.filter((t) => !q || t.name.toLowerCase().includes(q));
  $("#tlist").innerHTML = rows.length
    ? rows
        .map(
          (t) => `<div class="row stack-row" data-id="${t.id}">
        <button class="handle" type="button" aria-label="${esc(t.name)} verschieben">${icon.grip}</button>
        <div class="main"><input class="inline-name" aria-label="Name" data-tname="${t.id}" value="${esc(t.name)}" /></div>
        <div class="level" role="group" aria-label="Stufe ${esc(t.name)}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-t="${t.id}" data-n="${n}" data-on="${n <= t.level}" aria-label="Stufe ${n}: ${LEVELS[n]}" aria-pressed="${n === t.level}"><span></span></button>`).join("")}<span class="lvl-tip" aria-hidden="true"></span></div>
        <label class="switch"><input type="checkbox" data-radio="${t.id}" ${t.radio ? "checked" : ""} /><span class="track" aria-hidden="true"></span><span class="sr">${esc(t.name)} </span>Radio</label>
        <button class="btn ghost del" type="button" data-tdel="${t.id}" aria-label="${esc(t.name)} loeschen">&times;</button>
      </div>`,
        )
        .join("")
    : `<div class="empty">Keine Treffer. "Hinzufuegen" legt "${esc(stackQ)}" neu an.</div>`;
  document.querySelectorAll(".stack-row .level").forEach((lv) => {
    const tip = lv.querySelector(".lvl-tip");
    const show = (n) => {
      lv.classList.add("tipping");
      tip.textContent = `${n} ${LEVELS[n]}`;
      lv.querySelectorAll("button").forEach((x) => (x.dataset.pre = String(+x.dataset.n <= n)));
    };
    lv.querySelectorAll("button").forEach((x) => {
      x.addEventListener("mouseenter", () => show(+x.dataset.n));
      x.addEventListener("focus", () => show(+x.dataset.n));
      x.addEventListener("blur", () => lv.classList.remove("tipping"));
    });
    lv.addEventListener("mouseleave", () => lv.classList.remove("tipping"));
  });
  document.querySelectorAll("[data-n]").forEach((b) =>
    b.addEventListener("click", () => {
      db.tech.find((t) => t.id === +b.dataset.t).level = +b.dataset.n;
      changed();
      drawTech();
      // Confirm the chosen level briefly (touch has no hover).
      const lv = document.querySelector(`.stack-row[data-id="${b.dataset.t}"] .level`);
      const tip = lv?.querySelector(".lvl-tip");
      if (!tip) return;
      tip.textContent = `${b.dataset.n} ${LEVELS[b.dataset.n]}`;
      lv.classList.add("tipping", "flash");
      lv.querySelectorAll("button").forEach((x) => (x.dataset.pre = String(+x.dataset.n <= +b.dataset.n)));
      setTimeout(() => lv.classList.remove("tipping", "flash"), 1500);
    }),
  );
  document.querySelectorAll("[data-tname]").forEach((el) =>
    el.addEventListener("input", () => { db.tech.find((t) => t.id === +el.dataset.tname).name = el.value; changed(); drawPreview(); }),
  );
  document.querySelectorAll("[data-tdel]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = +b.dataset.tdel;
      const t = db.tech.find((x) => x.id === id);
      const used = db.chapters.filter((c) => (c.tech || []).includes(id)).length + db.certs.filter((c) => c.tech.includes(id)).length;
      snapshotForUndo(`"${t.name}" geloescht${used ? `, war ${used}x zugeordnet` : ""}`);
      db.tech = db.tech.filter((x) => x.id !== id);
      db.chapters.forEach((c) => (c.tech = (c.tech || []).filter((x) => x !== id)));
      db.certs.forEach((c) => (c.tech = c.tech.filter((x) => x !== id)));
      changed();
      renderNav(location.hash);
      drawTech();
    }),
  );
  document.querySelectorAll("[data-radio]").forEach((b) =>
    b.addEventListener("change", () => { db.tech.find((t) => t.id === +b.dataset.radio).radio = b.checked; changed(); renderNav(location.hash); drawTech(); }),
  );
  enableDrag($("#tlist"), db.tech, drawTech);
  drawPreview();
}

function drawPreview() {
  const on = db.tech.filter((t) => t.radio);
  $("#prev").innerHTML = on.length
    ? `<div class="kick">Station Stack</div>` +
      on.map((t) => `<div class="lvl"><span>${esc(t.name)}</span><span class="pips">${"●".repeat(t.level)}<s>${"●".repeat(5 - t.level)}</s></span></div>`).join("")
    : `<div class="empty">Leer</div>`;
}

/* ---------- Person ---------- */
let personLang = "de";
function viewPerson(v) {
  const p = db.person;
  const f = (k, label, type = "text") =>
    `<div class="field"><label for="p-${k}">${label}</label><input id="p-${k}" data-p="${k}" type="${type}" value="${esc(p[k])}" /></div>`;
  const bi = (base, label, area) => ["de", "en"].map((l) => {
    const k = `${base}_${l}`, other = p[`${base}_${l === "de" ? "en" : "de"}`], miss = !p[k] && other;
    const ctl = area ? `<textarea id="p-${k}" data-p="${k}">${esc(p[k])}</textarea>` : `<input id="p-${k}" data-p="${k}" value="${esc(p[k])}" />`;
    return [l, `<div class="field${miss ? " missing" : ""}"><label for="p-${k}">${label}</label>${ctl}<span class="hint">${miss ? "Fehlt" : ""}</span></div>`];
  });
  const col = (l, html) => `<div class="col" data-lang="${l}"><h3>${l === "de" ? "Deutsch" : "English"}</h3>${html}</div>`;
  const texts = [bi("title", "Berufsbezeichnung"), bi("tagline", "Tagline"), bi("summary", "Zusammenfassung", true), bi("radio", "Radio-Kurztext", true)];
  v.innerHTML =
    pageHead("Profil", "Person") +
    `<div class="detail">
      <section class="card"><h2>Name und Kontakt</h2>
        <div class="row3">${f("first_name", "Vorname")}${f("last_name", "Nachname")}${f("location", "Ort (oeffentlich)")}</div>
        <div class="row3">${f("email", "E-Mail (oeffentlich)", "email")}${f("phone", "Telefon (nur PDF)", "tel")}${f("address", "Adresse (nur PDF)")}</div>
      </section>
      <section class="card"><h2>Texte</h2>
        <div class="seg langbar" role="group" aria-label="Sprache anzeigen">${["de", "en"].map((l) => `<button type="button" data-show="${l}" aria-pressed="${personLang === l}">${l === "de" ? "Deutsch" : "English"}</button>`).join("")}</div>
        <div class="bilingual" data-show="${personLang}">${col("de", texts.map((t) => t[0][1]).join(""))}${col("en", texts.map((t) => t[1][1]).join(""))}</div>
      </section>
      <section class="card"><h2>Fotos</h2>
        ${thumbs(p, "photos", ["Portrait", "KI-Avatar"], "Foto hinzufuegen")}
        <p class="pilot-note">Portrait erscheint im Radio und im PDF. Der KI-Avatar wird nur gepflegt, das Radio zeigt ihn nicht.</p>
      </section>
      <section class="card"><h2>Links</h2>
        <div class="list" id="llist"></div>
        <p><button class="btn" type="button" id="l-add">${icon.plus}Link hinzufuegen</button></p>
      </section>
      <section class="card"><h2>Persoenliches (nur PDF)</h2>
        <div class="row3">${f("birth", "Geburtsdatum", "date")}${f("civil_de", "Zivilstand DE")}${f("civil_en", "Zivilstand EN")}</div>
      </section>
    </div>`;
  v.querySelectorAll("[data-p]").forEach((el) =>
    el.addEventListener("input", () => { p[el.dataset.p] = el.value; el.closest(".field").classList.remove("missing"); changed(); }),
  );
  v.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { personLang = b.dataset.show; render(); }));
  $("#l-add").addEventListener("click", () => { db.links.push({ id: nextId(db.links), platform: "", url: "", published: false }); changed(); drawLinks(); });
  drawLinks();
  bindThumbs(v, p, "photos", "Foto.jpg");
  return "Person";
}
function drawLinks() {
  $("#llist").innerHTML = db.links.map((l) => `<div class="row link-row" data-id="${l.id}">
      <button class="handle" type="button" aria-label="${esc(l.platform || "Link")} verschieben">${icon.grip}</button>
      <div class="link-fields"><input aria-label="Plattform" placeholder="Plattform" data-l="${l.id}" data-f="platform" value="${esc(l.platform)}" /><input aria-label="Adresse" placeholder="https://" type="url" data-l="${l.id}" data-f="url" value="${esc(l.url)}" /></div>
      <label class="switch"><input type="checkbox" data-lp="${l.id}" ${l.published ? "checked" : ""} /><span class="track" aria-hidden="true"></span><span class="sr">${esc(l.platform)} </span>Sichtbar</label>
      <button class="btn ghost del" type="button" data-ldx="${l.id}" aria-label="${esc(l.platform || "Link")} loeschen">&times;</button>
    </div>`).join("");
  document.querySelectorAll("[data-l]").forEach((el) => el.addEventListener("input", () => { db.links.find((x) => x.id === +el.dataset.l)[el.dataset.f] = el.value; changed(); }));
  document.querySelectorAll("[data-lp]").forEach((el) => el.addEventListener("change", () => { db.links.find((x) => x.id === +el.dataset.lp).published = el.checked; changed(); }));
  document.querySelectorAll("[data-ldx]").forEach((b) => b.addEventListener("click", () => {
    const l = db.links.find((x) => x.id === +b.dataset.ldx);
    snapshotForUndo(`"${l.platform || "Link"}" geloescht`);
    db.links = db.links.filter((x) => x !== l);
    changed();
    drawLinks();
  }));
  enableDrag($("#llist"), db.links, drawLinks);
}

/* ---------- Design: palette for radio and web (#48), PDF defaults (#48, #50) ---------- */
const swatch = (pal) => ["accent", "work", "school", "life"].map((k) => `<i style="background:${pal[k]}"></i>`).join("");
function viewDesign(v) {
  const p = db.person;
  const radio = p.radio_palette || "Salbei";
  const pdfSame = p.pdf_palette_same !== false;
  const t = PALETTES[radio];
  v.innerHTML =
    pageHead("Erscheinungsbild", "Design") +
    `<div class="grid two">
      <section class="card"><h2>Farbpalette Radio und Web</h2>
        <div class="pal-grid" role="radiogroup" aria-label="Farbpalette">${Object.entries(PALETTES).map(([name, pal]) =>
          `<button type="button" class="pal" role="radio" data-pal="${esc(name)}" aria-checked="${name === radio}" style="--pbg:${pal.bg};--pink:${pal.ink}"><span class="sw4">${swatch(pal)}</span><b>${esc(name)}</b></button>`).join("")}</div>
        <p class="pilot-note">Dunkelmodus: Das Radio leitet die dunklen Toene aus der Palette ab (offen in #48).</p>
      </section>
      <section class="card"><h2>Vorschau</h2>
        <div class="pal-prev" style="--a:${t.accent};--bg:${t.bg};--sf:${t.surface};--ink:${t.ink};--mu:${t.muted}">
          <div class="pp-top"><span class="pp-dot"></span><b>CV Radio</b><span class="pp-live">LIVE</span></div>
          <div class="pp-card"><b>${esc(p.first_name || "Vorname")} ${esc(p.last_name || "")}</b><span>${esc(p.title_de || "Titel")}</span>
            <div class="pp-lanes">${[["work", "Beruf", 70], ["school", "Ausbildung", 45], ["life", "Hobby", 30]].map(([k, l, w]) => `<div><span>${l}</span><i style="background:${t[k]};width:${w}%"></i></div>`).join("")}</div>
            <span class="pp-btn">Abspielen</span></div>
        </div>
      </section>
    </div>
    <section class="card"><h2>PDF-Standards</h2>
      <div class="row2">
        <div class="field"><span class="lbl" id="pd-l">Format</span><div class="seg" role="group" aria-labelledby="pd-l">${Object.entries(PDF_VARIANTS).map(([x, l]) => `<button type="button" data-pd="${x}" aria-pressed="${p.pdf_format === x}">${l}</button>`).join("")}</div></div>
        <div class="field"><span class="lbl" id="pq-l">Farbpalette</span><div class="seg" role="group" aria-labelledby="pq-l"><button type="button" data-same="1" aria-pressed="${pdfSame}">Wie Radio</button><button type="button" data-same="0" aria-pressed="${!pdfSame}">Eigene</button></div>
          ${pdfSame ? "" : `<select id="pp" aria-label="PDF-Farbpalette">${Object.keys(PALETTES).map((x) => `<option ${p.pdf_palette === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`}</div>
      </div>
      <p class="pilot-note">Gilt, wenn eine Bewerbung nichts anderes waehlt (#50).</p>
    </section>`;
  v.querySelectorAll("[data-pal]").forEach((b) => b.addEventListener("click", () => { p.radio_palette = b.dataset.pal; changed(`Palette "${b.dataset.pal}"`); render(); }));
  v.querySelectorAll("[data-pd]").forEach((b) => b.addEventListener("click", () => { p.pdf_format = b.dataset.pd; changed(); render(); }));
  v.querySelectorAll("[data-same]").forEach((b) => b.addEventListener("click", () => { p.pdf_palette_same = b.dataset.same === "1"; if (!p.pdf_palette_same && !PALETTES[p.pdf_palette]) p.pdf_palette = radio; changed(); render(); }));
  $("#pp")?.addEventListener("change", (e) => { p.pdf_palette = e.target.value; changed(); });
  return "Design";
}

/* ---------- Rechtliches (Impressum, Datenschutz, #176) ---------- */
let legalLang = "de";
function viewLegal(v) {
  const p = db.person;
  const area = (k, label) => {
    const other = p[k.replace(/_(de|en)$/, (m, l) => (l === "de" ? "_en" : "_de"))], miss = !p[k] && other;
    return `<div class="field${miss ? " missing" : ""}"><label for="g-${k}">${label}</label><textarea id="g-${k}" data-g="${k}" style="min-height:200px">${esc(p[k])}</textarea><span class="hint">${miss ? "Fehlt" : ""}</span></div>`;
  };
  const col = (l) => `<div class="col" data-lang="${l}"><h3>${l === "de" ? "Deutsch" : "English"}</h3>${area("imprint_" + l, "Impressum")}${area("privacy_" + l, "Datenschutz")}</div>`;
  v.innerHTML =
    pageHead("Website", "Rechtliches") +
    `<section class="card">
      <div class="seg langbar" role="group" aria-label="Sprache anzeigen">${["de", "en"].map((l) => `<button type="button" data-show="${l}" aria-pressed="${legalLang === l}">${l === "de" ? "Deutsch" : "English"}</button>`).join("")}</div>
      <div class="bilingual" data-show="${legalLang}">${col("de")}${col("en")}</div>
      <p class="pilot-note">Alle Texte der Datenschutzseite im Admin pflegbar: U3-9 (#176). Markdown erlaubt.</p>
    </section>`;
  v.querySelectorAll("[data-g]").forEach((el) => el.addEventListener("input", () => { p[el.dataset.g] = el.value; el.closest(".field").classList.remove("missing"); changed(); }));
  v.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { legalLang = b.dataset.show; render(); }));
  return "Rechtliches";
}

/* ---------- Zugangslinks ---------- */
function viewKeys(v) {
  v.innerHTML =
    pageHead("Zugang", "Zugangslinks") +
    `<section class="card" style="margin-bottom:16px"><h2>Neuen Link erstellen</h2>
      <div class="field" id="k-field"><label for="k-label">Fuer wen? <span class="req" aria-hidden="true">*</span></label><input id="k-label" required aria-required="true" aria-describedby="k-err" placeholder="z. B. Bewerbung Firma X" /><span class="error" id="k-err" aria-live="polite"></span></div>
      <div class="field"><span class="lbl" id="k-days-l">Gueltig</span>
        <div class="seg" role="group" aria-labelledby="k-days-l">${[7, 30, 90].map((d) => `<button type="button" data-days="${d}" aria-pressed="${d === 30}">${d} Tage</button>`).join("")}</div></div>
      <button class="btn pri" type="button" id="k-new" disabled>${icon.plus}Link erstellen und kopieren</button>
    </section>
    <div class="list" id="klist"></div>`;
  let days = 30;
  v.querySelectorAll("[data-days]").forEach((b) =>
    b.addEventListener("click", () => {
      days = +b.dataset.days;
      v.querySelectorAll("[data-days]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }),
  );
  const kLabel = $("#k-label");
  kLabel.addEventListener("input", () => {
    $("#k-new").disabled = !kLabel.value.trim();
    $("#k-field").classList.remove("invalid");
    $("#k-err").textContent = "";
  });
  kLabel.addEventListener("blur", () => {
    if (!kLabel.value.trim()) { $("#k-field").classList.add("invalid"); $("#k-err").textContent = "Bitte angeben, fuer wen der Link ist."; }
  });
  $("#k-new").addEventListener("click", () => {
    const label = kLabel.value.trim();
    if (!label) return;
    const token = Math.random().toString(36).slice(2, 8);
    db.keys.unshift({ id: Math.max(0, ...db.keys.map((k) => k.id)) + 1, label, token, days, created: new Date().toISOString().slice(0, 10), active: true });
    copy(link(token));
    changed("Link erstellt und kopiert");
    render();
  });
  drawKeys();
  return "Zugangslinks";
}
const link = (t) => `https://cv.bynico.ch/?key=${t}`;
function copy(text) { navigator.clipboard?.writeText(text).catch(() => {}); }
function drawKeys() {
  $("#klist").innerHTML = db.keys
    .map((k) => {
      const exp = new Date(k.created);
      exp.setDate(exp.getDate() + k.days);
      const expired = exp < new Date();
      return `<div class="row key-row${k.active && !expired ? "" : " off"}">
        <div class="main"><b>${esc(k.label)}</b><span class="meta">bis ${exp.toLocaleDateString("de-CH")} ${expired ? '<span class="badge muted">abgelaufen</span>' : k.active ? '<span class="badge">aktiv</span>' : '<span class="badge muted">gesperrt</span>'}</span></div>
        <div class="acts">
          <button class="btn ghost" type="button" data-copy="${k.token}" aria-label="Link ${esc(k.label)} kopieren">${icon.copy}</button>
          <label class="switch"><input type="checkbox" data-key="${k.id}" ${k.active ? "checked" : ""} /><span class="track" aria-hidden="true"></span><span class="sr">${esc(k.label)} aktiv</span></label>
          ${k.active && !expired ? "" : `<button class="btn ghost del" type="button" data-kdel="${k.id}" aria-label="${esc(k.label)} loeschen">&times;</button>`}
        </div></div>`;
    })
    .join("");
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => { copy(link(b.dataset.copy)); notify("Link kopiert"); }));
  document.querySelectorAll("[data-kdel]").forEach((b) => b.addEventListener("click", () => {
    const k = db.keys.find((x) => x.id === +b.dataset.kdel);
    snapshotForUndo(`Link "${k.label}" geloescht`);
    db.keys = db.keys.filter((x) => x !== k);
    db.apps.forEach((a) => { if (a.keyId === k.id) a.keyId = null; });
    changed();
    drawKeys();
    renderNav(location.hash);
  }));
  document.querySelectorAll("[data-key]").forEach((b) =>
    b.addEventListener("change", () => { db.keys.find((k) => k.id === +b.dataset.key).active = b.checked; changed(b.checked ? "Link aktiviert" : "Link gesperrt"); drawKeys(); renderNav(location.hash); }),
  );
}


/* ---------- Shared: removable media thumbs (pilot placeholders until the media library, #40) ---------- */
function thumbs(owner, key, defaults, addLabel) {
  if (!Array.isArray(owner[key])) owner[key] = [...defaults];
  return `<div class="media" data-thumbs="${key}">${owner[key].map((n, i) => `<div class="thumb">${esc(n)}<button class="x" type="button" data-tx="${i}" aria-label="${esc(n)} entfernen">&times;</button></div>`).join("")}<button class="thumb add" type="button" data-tadd>${icon.plus}<span class="sr">${addLabel}</span></button></div>`;
}
function bindThumbs(root, owner, key, newName) {
  const box = root.querySelector(`[data-thumbs="${key}"]`);
  box.querySelectorAll("[data-tx]").forEach((b) => b.addEventListener("click", () => {
    const name = owner[key][+b.dataset.tx];
    snapshotForUndo(`"${name}" entfernt`);
    owner[key].splice(+b.dataset.tx, 1);
    changed();
    render();
  }));
  box.querySelector("[data-tadd]").addEventListener("click", () => { owner[key].push(newName); changed("Hinzugefuegt (Pilot)"); render(); });
}

/* ---------- Shared: bilingual text block with character counter ---------- */
function biText(obj, base, label, rows, lang) {
  const field = (l) => {
    const k = `${base}_${l}`;
    const other = obj[`${base}_${l === "de" ? "en" : "de"}`];
    const miss = !obj[k] && other;
    return `<div class="col" data-lang="${l}"><h3>${l === "de" ? "Deutsch" : "English"}${miss ? ' <span class="badge warn">fehlt</span>' : ""}</h3>
      <div class="field${miss ? " missing" : ""}"><label for="t-${k}">${label}</label>
        <textarea id="t-${k}" data-t="${k}" style="min-height:${rows * 24}px">${esc(obj[k])}</textarea>
        <span class="hint"><span data-count="${k}">${(obj[k] || "").length}</span> Zeichen${miss ? ", Vorlage aus der anderen Sprache vorhanden" : ""}</span></div></div>`;
  };
  return `<div class="seg langbar" role="group" aria-label="Sprache anzeigen">
      <button type="button" data-show="de" aria-pressed="${lang === "de"}">Deutsch</button>
      <button type="button" data-show="en" aria-pressed="${lang === "en"}">English</button></div>
    <div class="bilingual" data-show="${lang}">${field("de")}${field("en")}</div>`;
}
function bindBiText(root, obj) {
  root.querySelectorAll("[data-t]").forEach((el) =>
    el.addEventListener("input", () => {
      obj[el.dataset.t] = el.value;
      root.querySelector(`[data-count="${el.dataset.t}"]`).textContent = el.value.length;
      el.closest(".field").classList.remove("missing");
      changed();
    }),
  );
}
const nextId = (arr) => Math.max(0, ...arr.map((x) => x.id)) + 1;
const keyOf = (a) => db.keys.find((k) => k.id === a.keyId);
const keyExpiry = (k) => { const d = new Date(k.created); d.setDate(d.getDate() + k.days); return d; };

/* ---------- Bewerbungen: Liste ---------- */
function viewApps(v) {
  v.innerHTML =
    pageHead("Bewerben", "Bewerbungen", `<a class="btn pri" href="#/bewerbungen/neu">${icon.plus}<span>Neu</span></a>`) +
    `<div class="list">${db.apps
      .map((a) => {
        const k = keyOf(a);
        const badges = [
          `<span class="badge${a.status === "draft" ? " muted" : ""}">${APP_STATUS[a.status]}</span>`,
          k ? (k.active && keyExpiry(k) > new Date() ? `<span class="badge">Link aktiv</span>` : `<span class="badge muted">Link inaktiv</span>`) : `<span class="badge warn">kein Link</span>`,
          !a.letter_de && !a.letter_en ? `<span class="badge warn">Schreiben fehlt</span>` : "",
        ].join("");
        return `<div class="row key-row"><a class="main" href="#/bewerbungen/${a.id}"><b>${esc(a.company)}</b>
          <span class="meta">${esc(a.reference || "ohne Stelle")} ${badges}</span></a>
          <div class="acts"><a class="btn ghost" href="#/bewerbungen/${a.id}" aria-label="${esc(a.company)} oeffnen">${icon.back.replace("M15 18l-6-6 6-6", "M9 18l6-6-6-6")}</a></div></div>`;
      })
      .join("")}</div>
    <p class="pilot-note">Eine Bewerbung buendelt, was heute auf drei Seiten liegt: README, Motivationsschreiben und Zugangslink, dazu den PDF-Export.</p>`;
  return "Bewerbungen";
}

/* ---------- Bewerbungen: Detail ---------- */
let appLang = "de";
function viewApp(v, id) {
  let a;
  if (id === "neu") {
    a = { id: nextId(db.apps), company: "", reference: "", status: "draft", keyId: null, version: "v1.0.0", letter_de: "", letter_en: "", readme_de: "", readme_en: "", pdf: { variant: "a-onepager", lang: "de", chapters: db.chapters.filter((c) => c.pdf).map((c) => c.id) } };
    db.apps.unshift(a);
    changed();
    history.replaceState(null, "", "#/bewerbungen/" + a.id);
  } else a = db.apps.find((x) => x.id === +id);
  if (!a) { v.innerHTML = `<div class="empty">Bewerbung nicht gefunden. <a href="#/bewerbungen">Zur Liste</a></div>`; return "Bewerbungen"; }
  const k = keyOf(a);
  const keyBlock = k
    ? `<div class="row key-row${k.active ? "" : " off"}"><div class="main"><b>${esc(k.label)}</b>
         <span class="meta">bis ${keyExpiry(k).toLocaleDateString("de-CH")} <span class="badge${k.active ? "" : " muted"}">${k.active ? "aktiv" : "gesperrt"}</span></span></div>
         <div class="acts"><button class="btn ghost" type="button" id="a-copy" aria-label="Link kopieren">${icon.copy}</button>
         <label class="switch"><input type="checkbox" id="a-key-on" ${k.active ? "checked" : ""} /><span class="track" aria-hidden="true"></span><span class="sr">Link aktiv</span></label></div></div>`
    : `<p style="margin:0 0 12px;color:var(--muted)">Noch kein Link. Er wird mit dem Firmennamen beschriftet.</p>
       <div class="seg" role="group" aria-label="Gueltigkeit">${[7, 30, 90].map((d) => `<button type="button" data-adays="${d}" aria-pressed="${d === 30}">${d} Tage</button>`).join("")}</div>
       <p><button class="btn pri" type="button" id="a-key-new" ${a.company.trim() ? "" : "disabled"}>${icon.plus}Link erstellen und kopieren</button></p>`;

  v.innerHTML =
    pageHead(`<a href="#/bewerbungen" style="color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:4px">${icon.back}Bewerbungen</a>`, esc(a.company || "Neue Bewerbung")) +
    `<div class="detail">
      <section class="card"><h2>Grunddaten</h2>
        <div class="row3">
          <div class="field${a.company.trim() ? "" : " invalid"}" id="a-co-f"><label for="a-company">Firma <span class="req" aria-hidden="true">*</span></label><input id="a-company" required aria-required="true" aria-describedby="a-co-err" value="${esc(a.company)}" /><span class="error" id="a-co-err">${a.company.trim() ? "" : "Pflichtfeld"}</span></div>
          <div class="field"><label for="a-ref">Stelle / Referenz</label><input id="a-ref" value="${esc(a.reference)}" /></div>
          <div class="field"><label for="a-ver">Version</label><input id="a-ver" value="${esc(a.version)}" /></div>
        </div>
        <div class="field"><span class="lbl" id="a-st-l">Status</span>
          <div class="seg" role="group" aria-labelledby="a-st-l">${Object.entries(APP_STATUS).map(([s, l]) => `<button type="button" data-st="${s}" aria-pressed="${a.status === s}">${l}</button>`).join("")}</div></div>
      </section>

      <section class="card"><h2>Zugangslink</h2>${keyBlock}</section>

      <section class="card"><h2>Motivationsschreiben</h2>${biText(a, "letter", "Text", 10, appLang)}</section>

      <section class="card"><h2>README</h2>${biText(a, "readme", "Text", 6, appLang)}</section>

      <section class="card"><h2>PDF-Export</h2>
        <div class="row2">
          <div class="field"><span class="lbl" id="p-var-l">Format</span>
            <div class="seg" role="group" aria-labelledby="p-var-l">${Object.entries(PDF_VARIANTS).map(([x, l]) => `<button type="button" data-var="${x}" aria-pressed="${a.pdf.variant === x}">${l}</button>`).join("")}</div></div>
          <div class="field"><span class="lbl" id="p-lang-l">Sprache</span>
            <div class="seg" role="group" aria-labelledby="p-lang-l">${["de", "en"].map((x) => `<button type="button" data-plang="${x}" aria-pressed="${a.pdf.lang === x}">${x.toUpperCase()}</button>`).join("")}</div></div>
        </div>
        <div class="field"><span class="lbl">Kapitel im PDF (${a.pdf.chapters.length} von ${db.chapters.length})</span>
          <div class="chips">${db.chapters.map((c) => `<button class="chip" type="button" data-pch="${c.id}" aria-pressed="${a.pdf.chapters.includes(c.id)}"><span class="sw" style="background:${LANES[c.kind].color}"></span>${esc(c.title_de || c.title || "(ohne Titel)")}</button>`).join("")}</div></div>
        <button class="btn" type="button" id="a-pdf">PDF erzeugen</button>
        <span class="pilot-note" style="display:inline-block;margin:0 0 0 8px">Pilot: erzeugt nichts.</span>
      </section>

      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn" href="#/bewerbungen">Fertig</a>
        <button class="btn danger" type="button" id="a-del">Loeschen</button>
      </div>
    </div>`;

  const co = $("#a-company");
  co.addEventListener("input", () => {
    a.company = co.value;
    const ok = !!co.value.trim();
    $("#a-co-f").classList.toggle("invalid", !ok);
    $("#a-co-err").textContent = ok ? "" : "Pflichtfeld";
    const nb = $("#a-key-new");
    if (nb) nb.disabled = !ok;
    changed();
  });
  $("#a-ref").addEventListener("input", (e) => { a.reference = e.target.value; changed(); });
  $("#a-ver").addEventListener("input", (e) => { a.version = e.target.value; changed(); });
  v.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { a.status = b.dataset.st; changed(); render(); }));
  v.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { appLang = b.dataset.show; render(); }));
  v.querySelectorAll("[data-var]").forEach((b) => b.addEventListener("click", () => { a.pdf.variant = b.dataset.var; changed(); render(); }));
  v.querySelectorAll("[data-plang]").forEach((b) => b.addEventListener("click", () => { a.pdf.lang = b.dataset.plang; changed(); render(); }));
  v.querySelectorAll("[data-pch]").forEach((b) =>
    b.addEventListener("click", () => {
      const cid = +b.dataset.pch;
      a.pdf.chapters = a.pdf.chapters.includes(cid) ? a.pdf.chapters.filter((x) => x !== cid) : [...a.pdf.chapters, cid];
      changed();
      render();
    }),
  );
  bindBiText(v, a);
  let days = 30;
  v.querySelectorAll("[data-adays]").forEach((b) =>
    b.addEventListener("click", () => { days = +b.dataset.adays; v.querySelectorAll("[data-adays]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }),
  );
  $("#a-key-new")?.addEventListener("click", () => {
    if (!a.company.trim()) return;
    const key = { id: nextId(db.keys), label: "Bewerbung " + a.company.trim(), token: Math.random().toString(36).slice(2, 8), days, created: new Date().toISOString().slice(0, 10), active: true };
    db.keys.unshift(key);
    a.keyId = key.id;
    copy(link(key.token));
    changed("Link erstellt und kopiert");
    render();
  });
  $("#a-copy")?.addEventListener("click", () => { copy(link(k.token)); notify("Link kopiert"); });
  $("#a-key-on")?.addEventListener("change", (e) => { k.active = e.target.checked; changed(k.active ? "Link aktiviert" : "Link gesperrt"); render(); });
  $("#a-pdf").addEventListener("click", () => snapshotForUndo("Pilot: PDF-Export ist nur angedeutet"));
  $("#a-del").addEventListener("click", () => { snapshotForUndo(keyOf(a) ? "Bewerbung geloescht, Zugangslink bleibt (unter Zugangslinks sperren)" : "Bewerbung geloescht"); db.apps = db.apps.filter((x) => x !== a); changed(); location.hash = "#/bewerbungen"; });
  return a.company || "Neue Bewerbung";
}

/* ---------- Zertifikate im Kapitel (Entscheid 2026-12-18: keine eigene Seite) ---------- */
const certsOf = (chapId) => db.certs.filter((x) => x.chapter === chapId);
const radioCert = (chapId) => certsOf(chapId).find((x) => x.file) || null;
let openCert = null;

/* Mirrors frontend/src/radio/time/tiles.ts pickTiles: the first certificate with a file appears as tile 2
   of the chapter's time-travel episode, unless the chapter has its own document attachment; locked without key. */
function certRadioHint(c, chap) {
  if (!c.file) return `<div class="radio-hint warn"><b>Noch nicht im Radio:</b> erst mit einer Datei sichtbar.</div>`;
  const first = radioCert(chap.id);
  if (first && first.id !== c.id) return `<div class="radio-hint"><b>Nicht in der Kachel:</b> dort steht "${esc(first.name_de || first.name)}". Nach oben ziehen, um es zu tauschen.</div>`;
  const label = chap.kind === "work" ? "Arbeitszeugnis" : chap.kind === "education" ? "Zeugnis / Diplom" : "Foto 2";
  return `<div class="radio-hint"><b>Im Radio: Zeitreise, Kachel 2 "${label}".</b> Ohne Zugangslink gesperrt (Rauschen mit Schloss), mit Link oeffnet es die Datei. Ein eigenes Dokument des Kapitels steht davor.</div>`;
}

function certSection(chap) {
  return `<section class="card"><h2>Zertifikate</h2>
    <div class="list" id="clist"></div>
    <p><button class="btn" type="button" id="c-add">${icon.plus}Zertifikat hinzufuegen</button></p>
  </section>`;
}

function drawCerts(chap) {
  const arr = certsOf(chap.id);
  const list = $("#clist");
  if (!list) return;
  const radio = radioCert(chap.id);
  list.innerHTML = arr.length
    ? arr
        .map((c) => {
          const open = openCert === c.id;
          const badges = [
            radio && radio.id === c.id ? `<span class="badge">im Radio</span>` : "",
            !c.file ? `<span class="badge warn">Datei fehlt</span>` : "",
            !c.name || !c.name_de ? `<span class="badge warn">${!c.name ? "EN" : "DE"} fehlt</span>` : "",
          ].join("");
          const head = `<button class="handle" type="button" aria-label="${esc(c.name_de || c.name || "Zertifikat")} verschieben">${icon.grip}</button>
            <button class="main cert-toggle" type="button" data-open="${c.id}" aria-expanded="${open}">
              <b>${esc(c.name_de || c.name || "(ohne Name)")}</b>
              <span class="meta">${esc(c.issuer || "ohne Aussteller")} · ${c.date ? new Date(c.date + "T12:00").toLocaleDateString("de-CH") : "ohne Datum"} ${badges}</span></button>
            <div class="acts"><button class="btn ghost" type="button" data-cdel="${c.id}" aria-label="Zertifikat loeschen">&times;</button></div>`;
          if (!open) return `<div class="row cert-row" data-id="${c.id}">${head}</div>`;
          const miss = (k, o) => (!c[k] && c[o] ? " missing" : "");
          return `<div class="row cert-row open" data-id="${c.id}">${head}
            <div class="cert-edit">
              <div class="row2 eq">
                <div class="field${miss("name_de", "name")}"><label for="c${c.id}-name_de">Name DE</label><input id="c${c.id}-name_de" data-cf="name_de" value="${esc(c.name_de)}" /><span class="hint">${miss("name_de", "name") ? "Fehlt" : ""}</span></div>
                <div class="field${miss("name", "name_de")}"><label for="c${c.id}-name">Name EN</label><input id="c${c.id}-name" data-cf="name" value="${esc(c.name)}" /><span class="hint">${miss("name", "name_de") ? "Fehlt" : ""}</span></div>
              </div>
              <div class="row2 eq">
                <div class="field"><label for="c${c.id}-issuer">Aussteller</label><input id="c${c.id}-issuer" data-cf="issuer" value="${esc(c.issuer)}" /></div>
                <div class="field"><label for="c${c.id}-date">Datum</label><input id="c${c.id}-date" data-cf="date" type="date" value="${esc(c.date)}" /></div>
              </div>
              <div class="field"><span class="lbl">Datei</span>
                <div class="media">${c.file ? `<div class="thumb">${esc(c.file)}<button class="x" type="button" data-cfx="${c.id}" aria-label="Datei entfernen">&times;</button></div>` : ""}<button class="thumb add" type="button" data-cfile="${c.id}">${icon.plus}<span class="sr">Datei waehlen</span></button></div></div>
              <div class="field"><span class="lbl">Technologien</span>
                <div class="chips">${db.tech.map((t) => `<button class="chip" type="button" data-ctech="${t.id}" aria-pressed="${c.tech.includes(t.id)}">${esc(t.name)}</button>`).join("")}</div></div>
              ${certRadioHint(c, chap)}
            </div></div>`;
        })
        .join("")
    : `<div class="empty">Keine Zertifikate. Das Radio zeigt dann in Kachel 2 ein Dokument oder Foto des Kapitels.</div>`;

  const cur = () => db.certs.find((x) => x.id === openCert);
  list.querySelectorAll("[data-open]").forEach((b) =>
    b.addEventListener("click", () => { openCert = openCert === +b.dataset.open ? null : +b.dataset.open; drawCerts(chap); }),
  );
  list.querySelectorAll("[data-cf]").forEach((el) =>
    el.addEventListener("input", () => {
      cur()[el.dataset.cf] = el.value;
      el.closest(".field").classList.remove("missing");
      changed();
      const c = cur();
      el.closest(".cert-row").querySelector(".main b").textContent = c.name_de || c.name || "(ohne Name)";
    }),
  );
  list.querySelectorAll("[data-ctech]").forEach((b) =>
    b.addEventListener("click", () => {
      const c = cur(), t = +b.dataset.ctech;
      c.tech = c.tech.includes(t) ? c.tech.filter((x) => x !== t) : [...c.tech, t];
      b.setAttribute("aria-pressed", String(c.tech.includes(t)));
      changed();
    }),
  );
  list.querySelectorAll("[data-cfile]").forEach((b) =>
    b.addEventListener("click", () => { cur().file = "Zertifikat.pdf"; changed("Datei zugeordnet (Pilot)"); drawCerts(chap); renderNav(location.hash); }),
  );
  list.querySelectorAll("[data-cdel]").forEach((b) =>
    b.addEventListener("click", () => { db.certs = db.certs.filter((x) => x.id !== +b.dataset.cdel); changed("Zertifikat geloescht"); drawCerts(chap); renderNav(location.hash); }),
  );
  list.querySelectorAll("[data-cfx]").forEach((b) =>
    b.addEventListener("click", () => { cur().file = ""; changed("Datei entfernt"); drawCerts(chap); renderNav(location.hash); }),
  );
  // Reorder within the chapter; the first certificate with a file is the one in the radio.
  enableDrag(list, arr, () => {
    db.certs = [...db.certs.filter((x) => x.chapter !== chap.id), ...arr];
    drawCerts(chap);
  });
}

function bindCertSection(chap) {
  $("#c-add").addEventListener("click", () => {
    const c = { id: nextId(db.certs), name: "", name_de: "", issuer: "", date: "", chapter: chap.id, tech: [], desc: "", desc_de: "", file: "" };
    db.certs.push(c);
    openCert = c.id;
    changed();
    drawCerts(chap);
    $(`#c${c.id}-name_de`)?.focus();
  });
  drawCerts(chap);
}

/* Zertifikate ohne Kapitel (Altbestand nach der Umstellung): einmalig zuordnen. */
function orphanCard() {
  const orphans = db.certs.filter((x) => !db.chapters.some((c) => c.id === x.chapter));
  if (!orphans.length) return "";
  return `<section class="card"><h2>Zertifikate ohne Kapitel</h2>
    <p style="margin:0 0 12px;color:var(--muted)">Zertifikate gehoeren jetzt zu einem Kapitel. Bitte zuordnen, sonst erscheinen sie nur im Zertifikate-PDF.</p>
    ${orphans.map((x) => `<div class="field"><label for="o-${x.id}">${esc(x.name_de || x.name)} (${esc(x.issuer)})</label>
      <select id="o-${x.id}" data-orphan="${x.id}"><option value="">Kapitel waehlen ...</option>${db.chapters.map((c) => `<option value="${c.id}">${esc(c.title_de || c.title || "(ohne Titel)")}</option>`).join("")}</select></div>`).join("")}
  </section>`;
}

render();
