// Lernregeln ohne Oberfläche, damit sie sich einzeln testen lassen.
import { fsrs, createEmptyCard, Rating, State } from '../lib/fsrs.js';

const planer = fsrs({ request_retention: 0.9, maximum_interval: 90, enable_short_term: false, enable_fuzz: true });
const NOTE = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good };
export const ARTEN = ['v', 'g']; // v = Video erkennen, g = selbst gebärden
export const PUNKTE = 2;
export const TAGESZIEL = 5;

export const neuerStand = () => ({ version: 1, karten: {}, tage: {}, punkte: 0, haupt: {}, neuProTag: 10, gesichert: null,
  letzte: {}, ziel: { datum: '2027-01-17', gesamt: 1027 } });

export function tag(datum) {
  const z = n => String(n).padStart(2, '0');
  return `${datum.getFullYear()}-${z(datum.getMonth() + 1)}-${z(datum.getDate())}`;
}
export function plusTage(datum, n) {
  const d = new Date(datum);
  d.setDate(d.getDate() + n);
  return d;
}
export const karte = (stand, wort, art) => stand.karten[`${wort.id}|${art}`];
export const begonnen = (stand, wort) => ARTEN.some(a => karte(stand, wort, a));

/** Sicher ist eine Richtung, wenn die letzte Bewertung „Sitzt“ war. */
export function sicherIn(stand, wort, art) {
  const stufe = stand.letzte[`${wort.id}|${art}`];
  if (stufe) return stufe === 3;
  // Lernstand aus der ersten Fassung: Dort wurde die Bewertung nicht gemerkt, also vorsichtig aus dem Lernplan ableiten.
  const k = karte(stand, wort, art);
  return !!k && k.stability >= (k.reps === 1 ? 2 : 4);
}
export const sicher = (stand, wort) => begonnen(stand, wort) && ARTEN.every(a => sicherIn(stand, wort, a));
export const merkeBewertung = (stand, wort, art, stufe) => { stand.letzte[`${wort.id}|${art}`] = stufe; };
export function zaehle(stand, woerter) {
  const z = { gesamt: woerter.length, sicher: 0, unsicher: 0, neu: 0 };
  for (const w of woerter) z[!begonnen(stand, w) ? 'neu' : sicher(stand, w) ? 'sicher' : 'unsicher']++;
  return z;
}
/** Freies Üben: nur Gelerntes, auf Wunsch nur, was in der geübten Richtung noch unsicher ist. */
export const freieWoerter = (stand, woerter, typ, nurUnsichere) => woerter.filter(w => begonnen(stand, w)
  && (!nurUnsichere || !(ARTEN.includes(typ) ? sicherIn(stand, w, typ) : sicher(stand, w))));
const istFaellig = (k, jetzt) => tag(new Date(k.due)) <= tag(jetzt);

function heute(stand, jetzt) {
  return stand.tage[tag(jetzt)] ??= { geuebt: [], neu: [], uebungen: 0 };
}
function merke(liste, id) { if (!liste.includes(id)) liste.push(id); }

/** Zählt eine Übung für Punkte und Tagesserie. */
export function zaehleUebung(stand, wort, jetzt) {
  const t = heute(stand, jetzt);
  t.uebungen++;
  merke(t.geuebt, wort.id);
  stand.punkte += PUNKTE;
}

/** Bewertung 1 = noch nicht, 2 = unsicher, 3 = sitzt. Plant den nächsten Termin. */
export function bewerte(stand, wort, art, stufe, jetzt) {
  if (!begonnen(stand, wort)) merke(heute(stand, jetzt).neu, wort.id);
  const alt = karte(stand, wort, art) ?? createEmptyCard(jetzt);
  const neu = planer.next(alt, jetzt, NOTE[stufe]).card;
  stand.karten[`${wort.id}|${art}`] = JSON.parse(JSON.stringify(neu));
  merkeBewertung(stand, wort, art, stufe);
}

/** Im Schnelltest gekonnt: in beiden Richtungen nach einer Woche zur Kontrolle. */
export function alsBekannt(stand, wort, jetzt) {
  if (begonnen(stand, wort)) return false;
  for (const art of ARTEN) {
    stand.karten[`${wort.id}|${art}`] = JSON.parse(JSON.stringify({
      ...createEmptyCard(jetzt), due: plusTage(jetzt, 7), stability: 7, difficulty: 5,
      scheduled_days: 7, reps: 1, state: State.Review, last_review: jetzt,
    }));
    merkeBewertung(stand, wort, art, 3);
  }
  return true;
}

export function mische(liste, zufall = Math.random) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Was heute dran ist: fällige Karten, halb begonnene Gebärden und neue bis zur Tageszahl. */
export function tagesplan(stand, woerter, jetzt) {
  const wdh = [];
  for (const wort of woerter) {
    if (!begonnen(stand, wort)) continue;
    for (const art of ARTEN) {
      const k = karte(stand, wort, art);
      if (!k || istFaellig(k, jetzt)) wdh.push({ typ: art, wort });
    }
  }
  const schonNeu = stand.tage[tag(jetzt)]?.neu.length ?? 0;
  const frei = Math.max(0, stand.neuProTag - schonNeu);
  return { wdh, neu: woerter.filter(w => !begonnen(stand, w)).slice(0, frei) };
}

/** Tempo bis zum Zieldatum, der Zieltag zählt mit. Der Tageswert bleibt über den Tag gleich und passt sich morgen neu an. */
export function zielplan(stand, woerter, jetzt) {
  const { datum, gesamt } = stand.ziel;
  if (!datum) return null;
  const mittag = d => new Date(`${d}T12:00:00`);
  const tage = Math.round((mittag(datum) - mittag(tag(jetzt))) / 864e5) + 1;
  const alle = Math.max(gesamt, woerter.length);
  const gelernt = new Set(Object.keys(stand.karten).map(k => k.slice(0, k.lastIndexOf('|')))).size;
  const heuteNeu = stand.tage[tag(jetzt)]?.neu.length ?? 0;
  const rest = Math.max(0, alle - gelernt);
  const proTag = tage > 0 ? Math.ceil((rest + heuteNeu) / tage) : 0;
  return { datum, tage, alle, gelernt, rest, proTag, heuteNeu, nochHeute: Math.min(rest, Math.max(0, proTag - heuteNeu)) };
}

/** Reihenfolge einer Runde: erst Wiederholungen, dann Neues in kleinen Gruppen. */
export function baueRunde({ wdh = [], neu = [] }, zufall = Math.random) {
  const schritte = mische(wdh, zufall);
  for (let i = 0; i < neu.length; i += 5) {
    const gruppe = neu.slice(i, i + 5);
    schritte.push(...gruppe.map(wort => ({ typ: 'neu', wort })));
    schritte.push(...mische(gruppe, zufall).map(wort => ({ typ: 'quiz', wort })));
    for (const art of ARTEN) schritte.push(...mische(gruppe, zufall).map(wort => ({ typ: art, wort })));
  }
  return schritte;
}

export function quizAntworten(wort, woerter, zufall = Math.random) {
  // Fast Gleichbedeutendes wäre als falsche Antwort unfair. Bei Lektionen wie Zahlen kommen die Antworten aus derselben Gruppe.
  const passt = w => w.deutsch !== wort.deutsch && !wort.aehnlich?.includes(w.deutsch);
  const nah = woerter.filter(w => passt(w) && wort.quiz && w.quiz === wort.quiz).map(w => w.deutsch);
  const rest = woerter.filter(w => passt(w) && !nah.includes(w.deutsch)).map(w => w.deutsch);
  const falsche = [...new Set([...mische(nah, zufall), ...mische(rest, zufall)])].slice(0, 3);
  return mische([wort.deutsch, ...falsche], zufall);
}

export const lerntag = (stand, datum) => (stand.tage[tag(datum)]?.geuebt.length ?? 0) >= TAGESZIEL;

/** Die Serie zählt Lerntage und fällt nie zurück. Ab dem dritten freien Tag pausiert sie nur. */
export function serie(stand, jetzt) {
  const tage = Object.keys(stand.tage).filter(t => stand.tage[t].geuebt.length >= TAGESZIEL).sort();
  let frei = 0;
  for (let i = 1; i <= 7; i++) {
    const d = plusTage(jetzt, -i);
    if (tage.length && tag(d) >= tage[0] && !lerntag(stand, d)) frei++;
  }
  return { tage: tage.length, frei, pausiert: frei > 2 && !lerntag(stand, jetzt), heute: lerntag(stand, jetzt) };
}

export function woche(stand, jetzt) {
  const montag = plusTage(jetzt, -((jetzt.getDay() + 6) % 7));
  return ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((name, i) => {
    const d = plusTage(montag, i);
    return { name, anzahl: stand.tage[tag(d)]?.uebungen ?? 0, heute: tag(d) === tag(jetzt) };
  });
}

export function abzeichen(stand, lektionen) {
  const ids = new Set(Object.keys(stand.karten).map(k => k.slice(0, k.lastIndexOf('|'))));
  const tage = serie(stand, new Date()).tage;
  const liste = [];
  const stufe = (gruppe, wert, ziel, name) => liste.push({ id: `${gruppe}-${ziel}`, name, wert: Math.min(wert, ziel), ziel, da: wert >= ziel });
  for (const z of [10, 50, 100, 250, 500, 1000]) stufe('gebaerden', ids.size, z, `${z} Gebärden kennengelernt`);
  for (const z of [3, 7, 14, 30, 60, 100]) stufe('tage', tage, z, `${z} Lerntage`);
  for (const z of [100, 500, 1000, 5000]) stufe('punkte', stand.punkte, z, `${z} Punkte`);
  for (const l of lektionen) {
    stufe(`lektion-${l.id}`, l.woerter.filter(w => begonnen(stand, w)).length, l.woerter.length, `Lektion „${l.titel}“ ganz geübt`);
  }
  return liste;
}

export function sicherungFaellig(stand, jetzt) {
  const tage = Object.keys(stand.tage).sort();
  if (!tage.length) return false;
  const seit = stand.gesichert ? tag(new Date(stand.gesichert)) : tage[0];
  return tag(plusTage(jetzt, -7)) >= seit;
}

/** Gibt ein gültiges Ziel zurück oder null. Ein leeres Datum heißt: kein Ziel. */
export function pruefeZiel(z) {
  if (!z || typeof z !== 'object') return null;
  const gesamt = Number(z.gesamt);
  if (!Number.isInteger(gesamt) || gesamt < 1 || gesamt > 9999) return null;
  if (z.datum && !(/^\d{4}-\d\d-\d\d$/.test(z.datum) && !isNaN(new Date(`${z.datum}T12:00:00`)))) return null;
  return { datum: z.datum || '', gesamt };
}

export function pruefeSicherung(daten) {
  const s = daten?.stand;
  const objekt = x => x && typeof x === 'object' && !Array.isArray(x);
  if (daten?.format !== 'dgs-sicherung' || s?.version !== 1 || !objekt(s.karten) || !objekt(s.tage)
    || !objekt(s.haupt) || !Number.isFinite(s.punkte)
    || !Object.values(s.tage).every(t => Array.isArray(t?.geuebt) && Array.isArray(t.neu) && Number.isFinite(t.uebungen))
    || !Object.values(s.karten).every(k => Number.isFinite(k?.stability) && !isNaN(new Date(k.due)))) {
    throw new Error('Das ist keine Sicherung aus dieser App.');
  }
  const n = Number(s.neuProTag), leer = neuerStand();
  return { ...leer, ...s, neuProTag: n >= 0 && n <= 50 ? n : 10,
    letzte: objekt(s.letzte) ? s.letzte : leer.letzte, ziel: pruefeZiel(s.ziel) ?? leer.ziel };
}
