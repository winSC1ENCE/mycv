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
const VIS = { public: "Oeffentlich", key: "Mit Link", private: "Privat" };
const STORE = "admin-pilot-v1";

const seed = () => ({
  person: {
    name: "Vorname Nachname",
    headline_de: "Data Engineer", headline_en: "Data Engineer",
    about_de: "Kurzer Text ueber mich.", about_en: "",
    email: "info@example.ch", location: "Ort",
  },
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
});
function ch(id, kind, title, title_de, org, start, end, visibility, pdf, summary, summary_de) {
  return { id, kind, title, title_de, org, start, end, visibility, pdf, summary, summary_de, details: "", details_de: "", tech: [] };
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
function changed(undoLabel) {
  if (undoLabel) snapshotForUndo(undoLabel);
  setSave("saving", "Speichert ...");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    localStorage.setItem(STORE, JSON.stringify(db));
    const t = new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
    setSave("saved", "Gespeichert " + t);
  }, 700);
}
function snapshotForUndo(label) {
  undoSnap = JSON.stringify(db);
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
  if (m) title = viewChapter(view, m[1]);
  else if (route.startsWith("#/kapitel")) title = viewChapters(view);
  else if (route.startsWith("#/stack")) title = viewStack(view);
  else if (route.startsWith("#/person")) title = viewPerson(view);
  else if (route.startsWith("#/schluessel")) title = viewKeys(view);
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
    </div>
    <p class="pilot-note">Pilot: Daten sind Platzhalter und bleiben nur in diesem Browser (localStorage). <button class="btn ghost" type="button" id="reset">Pilot zuruecksetzen</button></p>`;
  $("#reset").addEventListener("click", () => { localStorage.removeItem(STORE); db = seed(); render(); });
  return "Uebersicht";
}

/* ---------- Kapitel: Liste ---------- */
let filter = { q: "", lane: "" };
function viewChapters(v) {
  v.innerHTML =
    pageHead("Inhalt", "Kapitel", `<a class="btn pri" href="#/kapitel/neu">${icon.plus}<span>Neu</span></a>`) +
    `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
       <label class="search">${icon.search}<span class="sr">Suchen</span><input id="q" type="search" placeholder="Titel, Firma ..." value="${esc(filter.q)}" /></label>
     </div>
     <div class="chips" role="group" aria-label="Nach Bahn filtern" style="margin-bottom:16px">
       <button class="chip" type="button" data-lane="" aria-pressed="${!filter.lane}">Alle</button>
       ${Object.entries(LANES).map(([k, l]) => `<button class="chip" type="button" data-lane="${k}" aria-pressed="${filter.lane === k}"><span class="sw" style="background:${l.color}"></span>${l.de}</button>`).join("")}
     </div>
     <div class="list" id="list"></div>
     <p class="pilot-note">Reihenfolge: am Griff ziehen (Maus oder Finger). Alt+Pfeil hoch/runter am Griff verschiebt per Tastatur.</p>`;
  $("#q").addEventListener("input", (e) => { filter.q = e.target.value; drawList(); });
  v.querySelectorAll("[data-lane]").forEach((b) =>
    b.addEventListener("click", () => { filter.lane = b.dataset.lane; render(); }),
  );
  drawList();
  return "Kapitel";
}
function drawList() {
  const q = filter.q.toLowerCase();
  const rows = db.chapters.filter(
    (c) => (!filter.lane || c.kind === filter.lane) && (!q || [c.title, c.title_de, c.org].join(" ").toLowerCase().includes(q)),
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
    return `<div class="field${miss ? " missing" : ""}"><label for="f-${k}">${label}</label>${input}${miss ? `<span class="hint">Fehlt, Vorlage: "${esc(other.slice(0, 60))}"</span>` : ""}</div>`;
  };
  const col = (lang) =>
    `<div class="col" data-lang="${lang}"><h3>${lang === "de" ? "Deutsch" : "English"}${(lang === "en" ? missingEn(c) : missingDe(c)) ? ' <span class="badge warn">unvollstaendig</span>' : ""}</h3>
      ${textField("title", lang, "Titel", false)}${textField("summary", lang, "Kurztext", true)}${textField("details", lang, "Details", true)}</div>`;

  v.innerHTML =
    pageHead(`<a href="#/kapitel" style="color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:4px">${icon.back}Kapitel</a>`, esc(c.title_de || c.title || "Neues Kapitel")) +
    `<div class="detail">
      <section class="card"><h2>Grunddaten</h2>
        <div class="field"><span class="lbl" id="lbl-kind">Bahn</span>
          <div class="chips" role="group" aria-labelledby="lbl-kind">${Object.entries(LANES).map(([k, l]) => `<button class="chip" type="button" data-kind="${k}" aria-pressed="${c.kind === k}"><span class="sw" style="background:${l.color}"></span>${l.de}</button>`).join("")}</div></div>
        <div class="row3">
          <div class="field"><label for="f-org">Organisation</label><input id="f-org" data-k="org" value="${esc(c.org)}" /></div>
          <div class="field"><label for="f-start">Von</label><input id="f-start" data-k="start" type="month" value="${esc(c.start)}" /></div>
          <div class="field"><label for="f-end">Bis (leer = heute)</label><input id="f-end" data-k="end" type="month" value="${esc(c.end)}" /></div>
        </div>
      </section>

      <section class="card"><h2>Texte</h2>
        <div class="seg langbar" role="group" aria-label="Sprache anzeigen">
          <button type="button" data-show="de" aria-pressed="${showLang === "de"}">Deutsch${missingDe(c) ? " !" : ""}</button>
          <button type="button" data-show="en" aria-pressed="${showLang === "en"}">English${missingEn(c) ? " !" : ""}</button>
        </div>
        <div class="bilingual" data-show="${showLang}">${col("de")}${col("en")}</div>
      </section>

      <section class="card"><h2>Sichtbarkeit</h2>
        <div class="seg" role="group" aria-label="Sichtbarkeit">${Object.entries(VIS).map(([k, l]) => `<button type="button" data-vis="${k}" aria-pressed="${c.visibility === k}">${l}</button>`).join("")}</div>
        <p class="hint" style="color:var(--muted);font-size:.85rem">${c.visibility === "key" ? "Nur sichtbar mit einem Zugangslink (Bewerbung)." : c.visibility === "private" ? "Nur hier im Admin sichtbar." : "Fuer alle sichtbar."}</p>
        <label class="switch"><input type="checkbox" id="f-pdf" ${c.pdf ? "checked" : ""} /><span class="track" aria-hidden="true"></span>Im PDF zeigen</label>
      </section>

      <section class="card"><h2>Medien</h2>
        <div class="media"><div class="thumb">Foto.jpg</div><div class="thumb">Zeugnis.pdf</div><button class="thumb add" type="button">${icon.plus}<span class="sr">Medium hinzufuegen</span></button></div>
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
  $("#f-pdf").addEventListener("change", (e) => { c.pdf = e.target.checked; changed(); });
  $("#del").addEventListener("click", () => {
    db.chapters = db.chapters.filter((x) => x !== c);
    changed("Kapitel geloescht");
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
          <div class="list">${db.langs.map((l) => `<div class="row key-row lang-row"><div class="main"><b>${esc(l.de)} / ${esc(l.en)}</b></div>
            <div class="seg" role="group" aria-label="Niveau ${esc(l.de)}">${["A2", "B1", "B2", "C1", "C2"].map((x) => `<button type="button" data-lang="${l.id}" data-cefr="${x}" aria-pressed="${l.cefr === x}">${x}</button>`).join("")}</div></div>`).join("")}</div>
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
        <div class="main"><b>${esc(t.name)}</b></div>
        <div class="level" role="group" aria-label="Stufe ${esc(t.name)}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-t="${t.id}" data-n="${n}" data-on="${n <= t.level}" aria-label="Stufe ${n}" aria-pressed="${n === t.level}"><span></span></button>`).join("")}</div>
        <label class="switch"><input type="checkbox" data-radio="${t.id}" ${t.radio ? "checked" : ""} /><span class="track" aria-hidden="true"></span><span class="sr">${esc(t.name)} </span>Radio</label>
      </div>`,
        )
        .join("")
    : `<div class="empty">Keine Treffer. "Hinzufuegen" legt "${esc(stackQ)}" neu an.</div>`;
  document.querySelectorAll("[data-n]").forEach((b) =>
    b.addEventListener("click", () => { db.tech.find((t) => t.id === +b.dataset.t).level = +b.dataset.n; changed(); drawTech(); }),
  );
  document.querySelectorAll("[data-radio]").forEach((b) =>
    b.addEventListener("change", () => { db.tech.find((t) => t.id === +b.dataset.radio).radio = b.checked; changed(); renderNav(location.hash); drawTech(); }),
  );
  enableDrag($("#tlist"), db.tech, drawTech);
  const on = db.tech.filter((t) => t.radio);
  $("#prev").innerHTML = on.length
    ? `<div class="kick">Station Stack</div>` +
      on.map((t) => `<div class="lvl"><span>${esc(t.name)}</span><span class="pips">${"●".repeat(t.level)}<s>${"●".repeat(5 - t.level)}</s></span></div>`).join("")
    : `<div class="empty">Leer</div>`;
}

/* ---------- Person ---------- */
function viewPerson(v) {
  const p = db.person;
  const f = (k, label, area) =>
    `<div class="field${!p[k] && p[k.replace(/_en$/, "_de")] && k.endsWith("_en") ? " missing" : ""}"><label for="p-${k}">${label}</label>${area ? `<textarea id="p-${k}" data-p="${k}">${esc(p[k])}</textarea>` : `<input id="p-${k}" data-p="${k}" value="${esc(p[k])}" />`}</div>`;
  v.innerHTML =
    pageHead("Profil", "Person") +
    `<div class="grid">
      <section class="card"><h2>Allgemein</h2><div class="grid two" style="gap:0 16px">${f("name", "Name")}${f("email", "E-Mail (oeffentlich)")}${f("location", "Ort")}</div></section>
      <section class="card"><h2>Texte</h2>
        <div class="bilingual" data-show="de">
          <div class="col" data-lang="de"><h3>Deutsch</h3>${f("headline_de", "Untertitel")}${f("about_de", "Ueber mich", true)}</div>
          <div class="col" data-lang="en"><h3>English</h3>${f("headline_en", "Headline")}${f("about_en", "About", true)}</div>
        </div>
        <p class="pilot-note">Auf dem Handy erscheinen beide Sprachen untereinander, wenn kein Umschalter gesetzt ist (Pilot: hier fest DE, Umschalter wie bei Kapitel).</p>
      </section>
      <section class="card"><h2>Fotos</h2><div class="media"><div class="thumb">Portrait</div><div class="thumb">Avatar</div><button class="thumb add" type="button">${icon.plus}<span class="sr">Foto hinzufuegen</span></button></div></section>
    </div>`;
  v.querySelectorAll("[data-p]").forEach((el) =>
    el.addEventListener("input", () => { p[el.dataset.p] = el.value; el.closest(".field").classList.remove("missing"); changed(); }),
  );
  return "Person";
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
        </div></div>`;
    })
    .join("");
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => { copy(link(b.dataset.copy)); snapshotForUndo("Link kopiert"); }));
  document.querySelectorAll("[data-key]").forEach((b) =>
    b.addEventListener("change", () => { db.keys.find((k) => k.id === +b.dataset.key).active = b.checked; changed(b.checked ? "Link aktiviert" : "Link gesperrt"); drawKeys(); renderNav(location.hash); }),
  );
}

render();
