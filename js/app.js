import * as L from './lernen.js';
import * as S from './speicher.js';

const $ = id => document.getElementById(id);
const app = $('app'), nav = $('nav'), dialog = $('dialog');
const esc = t => String(t).replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

let stand, lektionen = [], woerter = [], runde = null, ansicht = 'start', videoUrl = null, abzeichenVorher = new Set(), nurUnsichere = true;
const wortMit = id => woerter.find(w => w.id === id);
const lektionMit = id => lektionen.find(l => l.id === id);
const datumText = d => new Date(`${d}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });

// ---------- Grundlagen ----------
async function speichere() {
  try { await S.speichereStand(stand); }
  catch { melde('Der Lernstand konnte nicht gespeichert werden. Bitte schließe die App und öffne sie neu.'); }
}
let meldeZeit;
function melde(text) {
  $('meldung').textContent = text;
  $('meldung').classList.add('da');
  clearTimeout(meldeZeit);
  meldeZeit = setTimeout(() => $('meldung').classList.remove('da'), 5000);
}
function frage(titel, text, ja, nein = 'Abbrechen') {
  dialog.innerHTML = `<form method="dialog"><h2>${esc(titel)}</h2><p>${esc(text)}</p>
    <button class="haupt" value="ja">${esc(ja)}</button>${nein ? `<button class="still" value="nein">${esc(nein)}</button>` : ''}</form>`;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(ok => dialog.addEventListener('close', () => ok(dialog.returnValue === 'ja'), { once: true }));
}
function zeige(html, { mitNav = true, reiter = null } = {}) {
  document.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
  if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = null; }
  app.innerHTML = html;
  app.className = mitNav ? '' : 'voll';
  nav.hidden = !mitNav;
  nav.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', b.dataset.a === reiter));
  scrollTo(0, 0);
  const v = app.querySelector('.vid');
  if (v) ladeVideo(v);
}

// ---------- Video ----------
const hauptIndex = wort => Math.min(stand.haupt[wort.id] ?? 0, wort.videos.length - 1);
// Ohne Angabe im Paket (erste Fassung von Lektion 2) gilt der feste schwarze Rand der DGS-1-Videos.
function ausschnitt(wort, i) {
  const a = wort.ausschnitte?.[i] ?? (wort.id.startsWith('dgs1:') ? [.298, .2315, .404, .5387] : null);
  if (!a) return '';
  const [x, y, b, h] = a, p = z => `${(z * 100).toFixed(3)}%`;
  return ` style="left:${p(-x / b)};top:${p(-y / h)};width:${p(1 / b)};height:${p(1 / h)}"`;
}
const videoFeld = (wort, i = hauptIndex(wort)) => `<div class="vid" data-wort="${esc(wort.id)}" data-i="${i}"><div class="bild">
  <video muted loop playsinline autoplay data-a="tempo" aria-label="Gebärdenvideo, antippen für Zeitlupe" tabindex="0"${ausschnitt(wort, i)}></video></div>
  <div class="leiste"><button class="pause" data-a="pause">Pause</button><button class="tempo" data-a="tempo">Normal</button></div></div>`;

async function ladeVideo(feld) {
  const v = feld.querySelector('video');
  v.muted = true;
  v.onplay = v.onpause = () => { feld.querySelector('.pause').textContent = v.paused ? 'Abspielen' : 'Pause'; };
  v.onerror = () => { if (v.getAttribute('src')) melde('Dieses Video lässt sich nicht abspielen.'); };
  try {
    const daten = await S.ladeVideo(wortMit(feld.dataset.wort).videos[feld.dataset.i]);
    if (!feld.isConnected) return;
    if (!daten) return melde('Das Video fehlt. Füge das Videopaket bitte noch einmal hinzu.');
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = URL.createObjectURL(new Blob([daten], { type: 'video/mp4' }));
    v.src = videoUrl;
    await v.play();
  } catch (e) {
    if (feld.isConnected && e?.name === 'NotAllowedError') feld.querySelector('.pause').textContent = 'Abspielen';
  }
}
function tempo() {
  const feld = app.querySelector('.vid'), v = feld.querySelector('video');
  if (v.paused) return v.play();
  const langsam = v.playbackRate === 1;
  v.playbackRate = v.defaultPlaybackRate = langsam ? 0.5 : 1;
  feld.querySelector('.tempo').textContent = langsam ? 'Zeitlupe' : 'Normal';
}
function pause() {
  const v = app.querySelector('.vid video');
  v.paused ? v.play() : v.pause();
}

// ---------- Startseite ----------
function start() {
  ansicht = 'start';
  if (!lektionen.length) return ersteSchritte();
  const jetzt = new Date();
  const plan = L.tagesplan(stand, woerter, jetzt);
  const offen = plan.wdh.length + plan.neu.length;
  const nochNeu = woerter.some(w => !L.begonnen(stand, w));
  const s = L.serie(stand, jetzt);
  const aktuell = lektionen.find(l => l.woerter.some(w => !L.begonnen(stand, w)));
  zeige(`<h1>Schön, dass du da bist</h1>
    <section class="karte">
      ${offen ? `<b>Deine Mischung für heute</b>
        <p class="leise">${[plan.neu.length && zahl(plan.neu.length, 'neue Gebärde', 'neue Gebärden'), plan.wdh.length && zahl(plan.wdh.length, 'Wiederholung', 'Wiederholungen')].filter(Boolean).join(', ')}</p>
        <button class="haupt" data-a="mischung">Loslegen</button>`
      : `<b>Deine Mischung für heute ist geschafft</b>
        <p class="leise">${nochNeu ? 'Wenn du magst, kannst du gleich weiterlernen.' : 'Du kennst schon alle Gebärden. Frei üben geht immer.'}</p>
        ${nochNeu ? '<button class="haupt" data-a="mehr">Weitere neue Gebärden</button>' : ''}`}
    </section>
    ${zielKarte(jetzt, plan)}
    <p class="serie"><span>${zahl(s.tage, 'Lerntag', 'Lerntage')}${s.pausiert ? ', Serie macht Pause' : ''}</span><span>${zahl(stand.punkte, 'Punkt', 'Punkte')}</span></p>
    ${L.sicherungFaellig(stand, jetzt) ? `<section class="karte hinweis"><b>Zeit für eine Sicherung</b><p class="leise">Ein kurzer Tipp, dann ist dein Lernstand als Datei gespeichert.</p><button class="zweit" data-a="sichern">Jetzt sichern</button></section>` : ''}
    ${aktuell ? `<h2>Weiter im Lernpfad</h2><ol class="pfad">${lektionZeile(aktuell, true)}</ol>` : ''}
    <button class="zweit" data-a="uebersicht">Alle Lektionen ansehen</button>
    ${freiFeld()}`, { reiter: 'start' });
}
function zielKarte(jetzt, plan) {
  const z = L.zielplan(stand, woerter, jetzt);
  if (!z) return '';
  const kopf = `<b>Dein Ziel: alle bis ${datumText(z.datum).replace(' ', '&nbsp;')}</b>
    ${balken({ gesamt: z.alle, sicher: z.gelernt, unsicher: 0 })}<p class="leise">${z.gelernt} von ${z.alle} einmal gelernt</p>`;
  if (!z.rest) return `<section class="karte">${kopf}<p>Geschafft! Du hast alle einmal gelernt.</p></section>`;
  if (z.tage < 1) return `<section class="karte">${kopf}<p>Der Tag ist vorbei, und du hast viel geschafft. In den Einstellungen kannst du ein neues Datum wählen.</p></section>`;
  const da = woerter.filter(w => !L.begonnen(stand, w)).length, jetztNeu = Math.min(z.nochHeute, da);
  const minuten = Math.max(5, Math.round((z.nochHeute * 4 + plan.wdh.length) * 9 / 60 / 5) * 5);
  return `<section class="karte">${kopf}
    <p class="ziel-tag"><strong>${zahl(z.proTag, 'neue Gebärde', 'neue Gebärden')} am Tag</strong>, noch ${zahl(z.tage, 'Tag', 'Tage')}</p>
    <p class="leise">${z.nochHeute ? `Heute ${z.heuteNeu ? `schon ${z.heuteNeu} geschafft, ` : ''}noch ${z.nochHeute}. Mit Wiederholungen grob ${minuten} Minuten, gern auf mehrere Runden verteilt.` : 'Für heute hast du dein Ziel erreicht.'}</p>
    ${jetztNeu ? `<button class="zweit" data-a="zielRunde">Für das Ziel lernen</button>` : ''}
    ${da < z.rest ? `<p class="leise klein">Auf dem Gerät sind noch ${da} neue Gebärden. Für das Ziel brauchst du weitere Videopakete.</p>` : ''}</section>`;
}

// ---------- Lektionen ----------
const balken = z => `<span class="anteile" aria-hidden="true"><i class="s" style="width:${z.sicher / z.gesamt * 100}%"></i><i class="u" style="width:${z.unsicher / z.gesamt * 100}%"></i></span>`;
const legende = z => `<span class="legende"><span class="s">${z.sicher} sicher</span><span class="u">${z.unsicher} unsicher</span><span class="n">${z.neu} neu</span></span>`;
function lektionZeile(l, jetzt) {
  const z = L.zaehle(stand, l.woerter);
  const status = z.sicher === z.gesamt ? 'Alles sicher' : !z.neu ? 'Ganz gelernt' : z.neu === z.gesamt ? 'Noch nicht begonnen' : 'Angefangen';
  return `<li class="${jetzt ? 'jetzt' : ''} ${z.neu ? '' : 'fertig'}"><button data-a="lektion" data-id="${esc(l.id)}"><span class="punkt">${z.neu ? esc(l.nr) : '✓'}</span>
    <span class="breit"><b>${esc(l.titel)}</b><small>${esc(l.kurs)}, Lektion ${esc(l.nr)}: ${status}</small>${balken(z)}${legende(z)}</span></button></li>`;
}
function uebersicht() {
  ansicht = 'uebersicht';
  const z = L.zaehle(stand, woerter), aktuell = lektionen.find(l => l.woerter.some(w => !L.begonnen(stand, w)));
  const kurse = [...new Set(lektionen.map(l => l.kurs))], ganz = lektionen.filter(l => !L.zaehle(stand, l.woerter).neu).length;
  zeige(`<h1>Lektionen</h1>
    <section class="karte"><b class="gross">${z.sicher} von ${z.gesamt} Gebärden sicher</b>${balken(z)}${legende(z)}
      <p class="leise klein">${ganz} von ${zahl(lektionen.length, 'Lektion', 'Lektionen')} ganz gelernt</p></section>
    ${kurse.map(k => `<h2>${esc(k)}</h2><ol class="pfad">${lektionen.filter(l => l.kurs === k).map(l => lektionZeile(l, l === aktuell)).join('')}</ol>`).join('')}`, { reiter: 'uebersicht' });
}
function freiFeld(id = '') {
  const liste = id ? lektionMit(id).woerter : woerter;
  const alle = L.freieWoerter(stand, liste, 'quiz', false).length, unsicher = L.freieWoerter(stand, liste, 'quiz', true).length;
  const innen = !alle ? '<p class="leise">Sobald du die ersten Gebärden gelernt hast, kannst du sie hier frei üben.</p>'
    : `<div class="wahl"><button data-a="freiWahl" data-id="${esc(id)}" data-n="1" aria-pressed="${nurUnsichere}">Nur unsichere (${unsicher})</button>
      <button data-a="freiWahl" data-id="${esc(id)}" data-n="0" aria-pressed="${!nurUnsichere}">Alle gelernten (${alle})</button></div>
      ${nurUnsichere && !unsicher ? '<p class="leise">Hier ist gerade nichts unsicher. Schön!</p>' : `<div class="drei">${[['v', 'Video erkennen'], ['g', 'Selbst gebärden'], ['quiz', 'Quiz']].map(([typ, name]) => {
        const n = L.freieWoerter(stand, liste, typ, nurUnsichere).length;
        return `<button data-a="frei" data-id="${esc(id)}" data-typ="${typ}"${n ? '' : ' disabled'}>${name}<small>${n}</small></button>`;
      }).join('')}</div>`}
      <p class="leise klein">Gibt Punkte und merkt sich „sicher“ oder „unsicher“. Deine Wiederholungstermine bleiben gleich.</p>`;
  return `<section id="frei"><h2>Frei üben${id ? '' : ', alle Lektionen'}</h2>${innen}</section>`;
}
function freiWahl({ id, n }) { nurUnsichere = n === '1'; $('frei').outerHTML = freiFeld(id); }
function ersteSchritte() {
  const nochSafari = navigator.standalone === false;
  zeige(`<h1>Willkommen</h1>${nochSafari ? `<section class="karte"><b>Lege die App zuerst auf den Home-Bildschirm</b>
      <ol class="schritte"><li>Tippe in Safari auf „Teilen“.</li><li>Wähle „Zum Home-Bildschirm“.</li><li>Öffne die App über das neue Symbol und füge erst dort die Videos hinzu.</li></ol>
      <p class="leise">Safari und die App auf dem Home-Bildschirm speichern getrennt voneinander.</p></section>`
    : `<section class="karte"><b>Zuerst brauchst du Videos</b>
      <ol class="schritte"><li>Starte am Laptop „Videos aufs iPhone“.</li><li>Öffne die angezeigte Adresse in Safari und lade das Paket.</li><li>Komm hierher zurück und wähle es aus.</li></ol>
      <button class="haupt" data-a="paketWahl">Videopaket auswählen</button></section>
      <button class="still" data-a="sicherungWahl">Lernstand aus einer Sicherung laden</button>`}`, { mitNav: false });
}

// ---------- Lektion und Gebärde ----------
function lektion({ id }) {
  ansicht = 'uebersicht';
  const l = lektionMit(id), z = L.zaehle(stand, l.woerter), neu = z.neu;
  zeige(`<button class="zurueck" data-a="uebersicht">Alle Lektionen</button>
    <h1>${esc(l.titel)}</h1><p class="leise">${esc(l.kurs)}, Lektion ${esc(l.nr)}</p>${balken(z)}${legende(z)}
    <div class="stapel">
      ${neu ? `<button class="haupt" data-a="lektionNeu" data-id="${esc(id)}">${zahl(Math.min(10, neu), 'neue Gebärde', 'neue Gebärden')} lernen</button>
      <button class="zweit" data-a="schnelltest" data-id="${esc(id)}">Schnelltest: Was kannst du schon?</button>` : ''}
    </div>
    ${freiFeld(id)}
    <h2>Alle Gebärden</h2>
    <ul class="liste">${l.woerter.map(w => `<li><button data-a="wort" data-id="${esc(w.id)}" data-l="${esc(id)}"><span><b>${esc(w.deutsch)}</b><small>${esc(w.glosse)}</small></span>
      <span class="leise">${L.sicher(stand, w) ? 'sicher' : L.begonnen(stand, w) ? 'unsicher' : 'neu'}${w.videos.length > 1 ? ` ${w.videos.length} Varianten` : ''}</span></button></li>`).join('')}</ul>`, { reiter: 'uebersicht' });
}
const variantenName = (w, n) => { const t = w.varianten?.[n]; return !t ? `Variante ${n + 1}` : t.startsWith('Mundbild') ? `Variante ${n + 1}, ${t}` : t; };
const hinweis = w => w.hinweis ? `<p class="leise klein">${esc(w.hinweis)}</p>` : '';
function varianten(w, i) {
  if (w.videos.length < 2) return '';
  return `<div class="varianten">${w.videos.map((_, n) => `<button data-a="variante" data-id="${esc(w.id)}" data-n="${n}" aria-pressed="${n === i}">${esc(variantenName(w, n))}${n === hauptIndex(w) ? ' (Hauptgebärde)' : ''}</button>`).join('')}</div>`;
}
/** Beim Kennenlernen: anderes Video zeigen, ohne die Runde zu verlassen. */
function zeigeVariante(id, n) {
  app.querySelector('.vid video').removeAttribute('src');
  app.querySelector('.vid').outerHTML = videoFeld(wortMit(id), n);
  app.querySelectorAll('.varianten button').forEach((b, i) => b.setAttribute('aria-pressed', i === n));
  ladeVideo(app.querySelector('.vid'));
}
let wortLektion;
function wort({ id, l, n }) {
  const w = wortMit(id);
  if (l) wortLektion = l;
  const i = n === undefined ? hauptIndex(w) : Number(n);
  zeige(`<button class="zurueck" data-a="lektion" data-id="${esc(wortLektion)}">Zurück</button>${videoFeld(w, i)}
    <div class="antwort"><b>${esc(w.deutsch)}</b><span>${esc(w.glosse)}</span></div>${hinweis(w)}
    ${varianten(w, i)}
    ${i !== hauptIndex(w) ? `<button class="zweit" data-a="hauptgebaerde" data-id="${esc(id)}" data-n="${i}">Als Hauptgebärde nehmen</button>` : ''}`, { reiter: 'uebersicht' });
}

// ---------- Übungsrunde ----------
function beginne(schritte, art = 'plan') {
  if (!schritte.length) return start();
  $('meldung').classList.remove('da');
  abzeichenVorher = new Set(L.abzeichen(stand, lektionen).filter(a => a.da).map(a => a.id));
  runde = { schritte, i: 0, art, punkte: stand.punkte, geuebt: new Set(), neu: new Set(), sitzt: new Set(), gekonnt: 0, gesperrt: false };
  schritt();
}
function schritt() {
  if (runde.i >= runde.schritte.length) return ende();
  runde.gesperrt = false;
  runde.fehlversuch = false;
  const { typ, wort: w } = runde.schritte[runde.i];
  const kopf = `<div class="kopf"><button data-a="beenden">Beenden</button><div class="balken" role="progressbar" aria-valuenow="${runde.i}" aria-valuemax="${runde.schritte.length}" aria-label="Fortschritt"><i style="width:${runde.i / runde.schritte.length * 100}%"></i></div></div>`;
  const antwort = `<div class="antwort"><b>${esc(w.deutsch)}</b><span>${esc(w.glosse)}</span></div>`;
  const voll = { mitNav: false };
  if (typ === 'neu') {
    zeige(`${kopf}${videoFeld(w)}<div class="mitte"><p class="leise">Neue Gebärde</p>${antwort}${hinweis(w) || '<p class="leise">Schau sie dir an und gebärde mit.</p>'}</div>${varianten(w, hauptIndex(w)).replace('"varianten"', '"varianten chips"')}
      <button class="haupt" data-a="weiter">Weiter</button>`, voll);
  } else if (typ === 'quiz') {
    runde.antworten = L.quizAntworten(w, woerter);
    zeige(`${kopf}${videoFeld(w)}<div class="mitte"><p class="leise" id="frage" role="status">Was bedeutet diese Gebärde?</p></div>
      <div class="auswahl">${runde.antworten.map((a, n) => `<button data-a="quiz" data-n="${n}">${esc(a)}</button>`).join('')}</div>
      <button class="haupt" data-a="weiter" id="weiter" hidden>Weiter</button>`, voll);
  } else if (typ === 'v') {
    zeige(`${kopf}${videoFeld(w)}<div class="mitte" id="mitte"><p class="leise">Was bedeutet diese Gebärde?</p></div>
      <div id="unten"><button class="haupt" data-a="aufdecken">Bedeutung zeigen</button></div>`, voll);
  } else {
    zeige(`${kopf}<div class="mitte" id="mitte"><p class="leise">Gebärde dieses Wort</p>${antwort}${hinweis(w)}</div>
      <div id="unten"><button class="haupt" data-a="aufdecken">Video zeigen</button></div>`, voll);
  }
}
const stufen = `<div class="stufen"><button data-a="note" data-n="1">Noch nicht <small>gleich nochmal</small></button>
  <button data-a="note" data-n="2">Unsicher <small>bald wieder</small></button><button data-a="note" data-n="3">Sitzt <small>später wieder</small></button></div>`;
function aufdecken() {
  const { typ, wort: w } = runde.schritte[runde.i];
  if (typ === 'v') $('mitte').innerHTML = `<div class="antwort"><b>${esc(w.deutsch)}</b><span>${esc(w.glosse)}</span></div>`;
  else {
    $('mitte').insertAdjacentHTML('beforebegin', videoFeld(w));
    ladeVideo(app.querySelector('.vid'));
  }
  $('unten').innerHTML = stufen;
}
function geuebt(w) {
  if (runde.art === 'plan' && runde.schritte[runde.i].typ !== 'quiz' && !L.begonnen(stand, w)) runde.neu.add(w.id);
  runde.geuebt.add(w.id);
  L.zaehleUebung(stand, w, new Date());
}
async function note({ n }) {
  if (runde.gesperrt) return;
  runde.gesperrt = true;
  const s = runde.schritte[runde.i], stufe = Number(n);
  geuebt(s.wort);
  // Nur die erste Antwort einer Runde zählt für den Lernplan, Wiederholungen danach sind reine Übung.
  if (runde.art === 'plan' && !s.nochmal) L.bewerte(stand, s.wort, s.typ, stufe, new Date());
  else L.merkeBewertung(stand, s.wort, s.typ, stufe);
  if (stufe === 3) runde.sitzt.add(s.wort.id); else runde.sitzt.delete(s.wort.id);
  if (stufe === 1) runde.schritte.splice(Math.min(runde.i + 5, runde.schritte.length), 0, { ...s, nochmal: true });
  await speichere();
  runde.i++;
  schritt();
}
async function quiz({ n }) {
  if (runde.gesperrt) return;
  const w = runde.schritte[runde.i].wort, knopf = app.querySelectorAll('.auswahl button')[n];
  if (runde.antworten[n] !== w.deutsch) {
    runde.fehlversuch = true;
    knopf.disabled = true;
    knopf.classList.add('falsch');
    knopf.setAttribute('aria-label', `${runde.antworten[n]}, passt nicht`);
    $('frage').textContent = 'Noch nicht. Überleg in Ruhe weiter.';
    return;
  }
  runde.gesperrt = true;
  app.querySelectorAll('.auswahl button').forEach(b => { b.disabled = true; });
  knopf.classList.add('richtig');
  $('frage').textContent = runde.fehlversuch ? 'Genau, das ist es!' : 'Genau!';
  $('weiter').hidden = false;
  geuebt(w);
  // Im Schnelltest gilt nur als bekannt, was beim ersten Tippen stimmt.
  if (!runde.fehlversuch && runde.art === 'test') {
    runde.gekonnt++;
    L.alsBekannt(stand, w, new Date());
  }
  await speichere();
}
function weiter() { runde.i++; schritt(); }
async function beenden() {
  if (!runde.geuebt.size) { runde = null; return start(); }
  const diese = runde;
  if (await frage('Runde beenden?', 'Alles, was du geübt hast, ist schon gespeichert.', 'Beenden', 'Weiter üben') && runde === diese) ende();
}
function ende() {
  const r = runde;
  runde = null;
  const jetzt = new Date(), s = L.serie(stand, jetzt), tage = L.woche(stand, jetzt), max = Math.max(1, ...tage.map(t => t.anzahl));
  const neueAbz = L.abzeichen(stand, lektionen).filter(a => a.da && !abzeichenVorher.has(a.id));
  zeige(`<h1>Gut gemacht!</h1><p class="leise">Du hast ${zahl(r.geuebt.size, 'Gebärde', 'Gebärden')} geübt.</p>
    ${neueAbz.map(a => `<section class="karte hinweis"><b>Neues Abzeichen</b><p>${esc(a.name)}</p></section>`).join('')}
    <ul class="werte">
      ${r.art === 'test' ? `<li><span>Schon gekonnt</span><b>${r.gekonnt}</b></li>` : ''}
      ${r.neu.size ? `<li><span>Neu kennengelernt</span><b>${r.neu.size}</b></li>` : ''}
      ${r.sitzt.size ? `<li><span>Sitzt</span><b>${r.sitzt.size}</b></li>` : ''}
      <li><span>Punkte</span><b>+${stand.punkte - r.punkte}</b></li><li><span>Lerntage</span><b>${s.tage}</b></li></ul>
    <h2>Deine Woche</h2>
    <div class="woche">${tage.map(t => `<div><i class="${t.anzahl ? '' : 'frei'}" style="height:${t.anzahl ? 12 + 78 * t.anzahl / max : 5}px"></i><span${t.heute ? ' class="heute"' : ''}>${t.name}</span></div>`).join('')}</div>
    <p class="leise">${!s.heute ? `Ab ${L.TAGESZIEL} Gebärden zählt der Tag für deine Serie.` : s.frei ? 'Freie Tage gehören dazu. Deine Serie läuft weiter.' : 'Der heutige Tag zählt für deine Serie.'}</p>
    <div class="stapel unten"><button class="haupt" data-a="start">Fertig</button>
    ${woerter.some(w => !L.begonnen(stand, w)) ? '<button class="still" data-a="mehr">Weitere neue Gebärden</button>' : ''}</div>`, { mitNav: false });
}
function mehr() {
  const neu = woerter.filter(w => !L.begonnen(stand, w)).slice(0, 10);
  beginne(L.baueRunde({ neu }));
}

// ---------- Fortschritt ----------
function fortschritt() {
  ansicht = 'fortschritt';
  const alle = L.abzeichen(stand, lektionen).filter(a => !a.id.startsWith('lektion-') || a.wert), da = alle.filter(a => a.da);
  const naechste = [...new Map(alle.filter(a => !a.da).reverse().map(a => [a.id.replace(/-\d+$/, ''), a])).values()].reverse();
  const z = L.zaehle(stand, woerter);
  zeige(`<h1>Fortschritt</h1>
    <ul class="werte"><li><span>Sicher</span><b>${z.sicher} von ${z.gesamt}</b></li><li><span>Unsicher</span><b>${z.unsicher}</b></li><li><span>Noch neu</span><b>${z.neu}</b></li>
    <li><span>Lerntage</span><b>${L.serie(stand, new Date()).tage}</b></li><li><span>Punkte</span><b>${stand.punkte}</b></li></ul>
    <p class="leise klein">„Sicher“ heißt: Du hast die Gebärde beim Erkennen und beim Selbstgebärden zuletzt mit „Sitzt“ bewertet.</p>
    <h2>Deine Abzeichen</h2>${da.length ? `<ul class="abz">${da.map(a => `<li>${esc(a.name)}</li>`).join('')}</ul>` : '<p class="leise">Dein erstes Abzeichen gibt es nach 10 Gebärden.</p>'}
    ${naechste.length ? `<h2>Als Nächstes</h2>${naechste.map(a => `<div class="ziel"><span>${esc(a.name)}</span><span class="leise">${a.wert}/${a.ziel}</span><div class="balken"><i style="width:${a.wert / a.ziel * 100}%"></i></div></div>`).join('')}` : ''}`, { reiter: 'fortschritt' });
}

// ---------- Einstellungen ----------
async function einstellungen() {
  ansicht = 'einstellungen';
  zeige(`<h1>Einstellungen</h1>
    <section class="karte"><b>Neue Gebärden pro Tag</b><p class="leise">Nur der Vorschlag für die Tagesmischung. Mehr geht immer.</p>
      <div class="zaehler"><button data-a="wenigerNeu" aria-label="Weniger">−</button><b>${stand.neuProTag}</b><button data-a="mehrNeu" aria-label="Mehr">+</button></div></section>
    <section class="karte"><b>Dein Ziel</b><p class="leise">Bis wann möchtest du alle Gebärden einmal gelernt haben? Ohne Datum gibt es keine Zielanzeige.</p>
      <label class="feld">Datum<input type="date" id="zielDatum" value="${esc(stand.ziel.datum)}"></label>
      <label class="feld">Gebärden insgesamt<input type="number" id="zielGesamt" inputmode="numeric" min="1" max="9999" value="${esc(stand.ziel.gesamt)}"></label></section>
    <section class="karte"><b>Lernstand sichern</b><p class="leise">${stand.gesichert ? `Letzte Sicherung: ${new Date(stand.gesichert).toLocaleDateString('de-DE')}` : 'Noch keine Sicherung.'} Wähle „In Dateien sichern“ und dann „Auf meinem iPhone“.</p>
      <button class="zweit" data-a="sichern">Jetzt sichern</button><button class="still" data-a="sicherungWahl">Sicherung laden</button></section>
    <section class="karte"><b>Videopakete</b>${[...new Set(lektionen.map(l => l.kurs))].map(k => { const ls = lektionen.filter(l => l.kurs === k); return `<details><summary>${esc(k)}: ${zahl(ls.length, 'Lektion', 'Lektionen')}, ${Math.round(ls.reduce((n, l) => n + l.videobytes, 0) / 1e6)} MB</summary>${ls.map(l => `<div class="paket"><span>${esc(l.titel)}<small>${Math.round(l.videobytes / 1e6)} MB</small></span><button data-a="paketWeg" data-id="${esc(l.id)}">Entfernen</button></div>`).join('')}</details>`; }).join('')}
      <button class="zweit" data-a="paketWahl">Videopaket hinzufügen</button></section>
    <p class="leise klein" id="speicher"></p>`, { reiter: 'einstellungen' });
  const e = await navigator.storage?.estimate?.().catch(() => null);
  if (e && $('speicher')) $('speicher').textContent = `Belegter Speicher: etwa ${Math.round(e.usage / 1e6)} MB. Alles liegt nur auf diesem Gerät.`;
}
async function neuProTag(d) {
  stand.neuProTag = Math.min(50, Math.max(0, stand.neuProTag + d));
  await speichere();
  einstellungen();
}

async function zielAendern() {
  const neu = L.pruefeZiel({ datum: $('zielDatum').value, gesamt: $('zielGesamt').value });
  if (!neu) { $('zielGesamt').value = stand.ziel.gesamt; return melde('Bitte gib eine Zahl zwischen 1 und 9999 ein.'); }
  stand.ziel = neu;
  await speichere();
  melde('Dein Ziel ist gespeichert.');
}

// ---------- Dateien ----------
let dateiZweck;
function waehle(zweck) { dateiZweck = zweck; $('datei').value = ''; $('datei').click(); }
$('datei').onchange = async e => {
  const datei = e.target.files[0];
  if (!datei) return;
  try { await (dateiZweck === 'paket' ? paketLaden(datei) : sicherungLaden(datei)); }
  catch (f) { zurueck(); await frage('Das hat nicht geklappt', f.message, 'In Ordnung', null); }
};
const zurueck = () => ({ start, uebersicht, fortschritt, einstellungen })[ansicht]();
async function ladeLektionen() {
  lektionen = await S.ladePakete();
  woerter = lektionen.flatMap(l => l.woerter);
}
export async function paketLaden(datei) {
  zeige('<div class="mitte"><h2>Videos werden gespeichert</h2><p class="leise" id="lade" role="status">Einen Moment bitte</p><p class="leise klein">Lass die App geöffnet und den Bildschirm an.</p></div>', { mitNav: false });
  navigator.storage?.persist?.().catch(() => {});
  const wach = await navigator.wakeLock?.request('screen').catch(() => null);
  const da = [];
  try {
    const teile = await S.teilePaket(datei);
    for (const teil of teile) {
      const lektion = teile.length > 1 ? `Lektion ${da.length + 1} von ${teile.length}, Video ` : '';
      da.push(await S.importierePaket(teil, (n, g) => { $('lade').textContent = `${lektion}${n} von ${g}`; }));
    }
  } finally {
    wach?.release().catch(() => {});
    await ladeLektionen();
  }
  ansicht = 'start';
  start();
  const anzahl = zahl(da.reduce((n, p) => n + p.woerter.length, 0), 'Gebärde', 'Gebärden');
  melde(`${da.length > 1 ? `${da.length} Lektionen sind` : `„${da[0].titel}“ ist`} da: ${anzahl}. Die Datei in „Downloads“ kannst du jetzt löschen.`);
}
async function paketWeg({ id }) {
  if (!await frage('Paket entfernen?', 'Die Videos werden von diesem Gerät gelöscht. Dein Lernstand bleibt erhalten.', 'Entfernen')) return;
  await S.loeschePaket(id);
  await ladeLektionen();
  einstellungen();
}
async function sichern() {
  const jetzt = new Date();
  const inhalt = JSON.stringify({ format: 'dgs-sicherung', erstellt: jetzt.toISOString(), stand });
  const datei = new File([inhalt], `DGS-Sicherung-${L.tag(jetzt)}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [datei] }) && navigator.maxTouchPoints > 0) {
    try { await navigator.share({ files: [datei] }); }
    catch (e) { if (e.name !== 'AbortError') melde('Sichern hat nicht geklappt. Versuche es bitte noch einmal.'); return; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(datei);
    a.download = datei.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  stand.gesichert = jetzt.toISOString();
  await speichere();
  zurueck();
  melde('Gesichert. Kopiere die Datei ab und zu auf deine Festplatte.');
}
export async function sicherungLaden(datei) {
  let daten;
  try { daten = JSON.parse(await datei.text()); } catch { throw new Error('Das ist keine Sicherung aus dieser App.'); }
  const neu = L.pruefeSicherung(daten);
  if (!await frage('Sicherung laden?', `Dein jetziger Lernstand wird durch die Sicherung vom ${new Date(daten.erstellt).toLocaleDateString('de-DE')} ersetzt.`, 'Laden')) return;
  stand = neu;
  await speichere();
  zurueck();
  melde('Dein Lernstand ist wieder da.');
}

// ---------- Tippen ----------
const aktionen = {
  start, uebersicht, fortschritt, einstellungen, lektion, freiWahl, wort, tempo, pause, aufdecken, note, quiz, weiter, beenden, mehr, sichern, paketWeg,
  mischung: () => beginne(L.baueRunde(L.tagesplan(stand, woerter, new Date()))),
  zielRunde: () => {
    const jetzt = new Date();
    beginne(L.baueRunde({ wdh: L.tagesplan(stand, woerter, jetzt).wdh, neu: woerter.filter(w => !L.begonnen(stand, w)).slice(0, L.zielplan(stand, woerter, jetzt).nochHeute) }));
  },
  lektionNeu: ({ id }) => beginne(L.baueRunde({ neu: lektionMit(id).woerter.filter(w => !L.begonnen(stand, w)).slice(0, 10) })),
  schnelltest: ({ id }) => beginne(L.mische(lektionMit(id).woerter.filter(w => !L.begonnen(stand, w))).map(w => ({ typ: 'quiz', wort: w })), 'test'),
  frei: ({ id, typ }) => beginne(L.mische(L.freieWoerter(stand, id ? lektionMit(id).woerter : woerter, typ, nurUnsichere)).map(w => ({ typ, wort: w })), 'frei'),
  variante: ({ id, n }) => (runde ? zeigeVariante(id, Number(n)) : wort({ id, n })),
  hauptgebaerde: async ({ id, n }) => { stand.haupt[id] = Number(n); await speichere(); wort({ id }); },
  paketWahl: () => waehle('paket'), sicherungWahl: () => waehle('sicherung'),
  wenigerNeu: () => neuProTag(-1), mehrNeu: () => neuProTag(1),
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) aktionen[b.dataset.a](b.dataset);
});
document.addEventListener('change', e => { if (e.target.id === 'zielDatum' || e.target.id === 'zielGesamt') zielAendern(); });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'VIDEO' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tempo(); }
});
// Nach Mitternacht oder langer Pause frisch rechnen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!runde && nav.querySelector('[aria-current][data-a=start]')) start();
  else app.querySelector('.vid video')?.play().catch(() => {});
});

try {
  stand = { ...L.neuerStand(), ...await S.ladeStand() };
  await ladeLektionen();
  start();
} catch {
  zeige('<h1>Die App kann nicht speichern</h1><p>Bitte öffne sie über das Symbol auf dem Home-Bildschirm und nicht im privaten Modus.</p>', { mitNav: false });
}
navigator.serviceWorker?.register('sw.js').catch(() => {});
