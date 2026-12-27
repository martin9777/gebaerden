// Alles bleibt in der Datenbank dieses Geräts.
let db;
const warte = r => new Promise((ok, fehler) => { r.onsuccess = () => ok(r.result); r.onerror = () => fehler(r.error); });

async function oeffne() {
  if (db) return db;
  const r = indexedDB.open('dgs', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('pakete', { keyPath: 'id' });
    r.result.createObjectStore('videos');
    r.result.createObjectStore('werte');
  };
  db = await warte(r);
  db.onclose = () => { db = null; };
  return db;
}
async function tx(namen, modus, tu) {
  const t = (await oeffne()).transaction(namen, modus);
  const fertig = new Promise((ok, fehler) => {
    t.oncomplete = ok;
    t.onerror = t.onabort = () => fehler(t.error ?? new Error('Speichern fehlgeschlagen'));
  });
  const ergebnis = await tu(t);
  await fertig;
  return ergebnis;
}

export const ladeStand = () => tx('werte', 'readonly', t => warte(t.objectStore('werte').get('stand')));
export const speichereStand = stand => tx('werte', 'readwrite', t => { t.objectStore('werte').put(stand, 'stand'); });
const KURSE = ['DGS 1', 'LernSax', 'DGS 2', 'DGS 3']; // Reihenfolge im Lernpfad
const rang = p => (KURSE.indexOf(p.kurs) + 1) || 99;
export const ladePakete = async () => (await tx('pakete', 'readonly', t => warte(t.objectStore('pakete').getAll())))
  .sort((a, b) => rang(a) - rang(b) || a.kurs.localeCompare(b.kurs) || a.nr - b.nr);
export const ladeVideo = schluessel => tx('videos', 'readonly', t => warte(t.objectStore('videos').get(schluessel)));

async function raeumeAuf(id, behalten) {
  await tx('videos', 'readwrite', async t => {
    const s = t.objectStore('videos');
    for (const k of await warte(s.getAllKeys())) {
      if (k.startsWith(id + '@') && !(behalten && k.startsWith(behalten))) s.delete(k);
    }
  });
}
export async function loeschePaket(id) {
  await tx('pakete', 'readwrite', t => { t.objectStore('pakete').delete(id); });
  await raeumeAuf(id);
}

/** Ein Sammelpaket enthält mehrere Pakete hintereinander. Gibt die einzelnen Pakete als Dateiabschnitte zurück. */
export async function teilePaket(datei) {
  const kopf = new DataView(await datei.slice(0, 12).arrayBuffer());
  if (kopf.byteLength < 12 || new TextDecoder().decode(new Uint8Array(kopf.buffer, 0, 8)) !== 'DGSSAM01') return [datei];
  const anfang = 12 + kopf.getUint32(8, true);
  const laengen = JSON.parse(new TextDecoder().decode(await datei.slice(12, anfang).arrayBuffer()));
  if (datei.size !== anfang + laengen.reduce((a, b) => a + b, 0)) {
    throw new Error('Das Paket ist unvollständig. Lade es bitte noch einmal vom Laptop.');
  }
  let von = anfang;
  return laengen.map(n => datei.slice(von, von += n));
}

/** Liest ein Paket Video für Video ein. Erst ganz am Ende wird es sichtbar. */
export async function importierePaket(datei, melde = () => {}) {
  const lies = (von, bis) => datei.slice(von, bis).arrayBuffer();
  const kopf = new DataView(await lies(0, 12));
  if (kopf.byteLength < 12 || new TextDecoder().decode(new Uint8Array(kopf.buffer, 0, 8)) !== 'DGSPAK01') {
    throw new Error('Das ist kein Videopaket für diese App.');
  }
  const anfang = 12 + kopf.getUint32(8, true);
  const paket = JSON.parse(new TextDecoder().decode(await lies(12, anfang)));
  if (datei.size !== anfang + paket.videobytes) {
    throw new Error('Das Paket ist unvollständig. Lade es bitte noch einmal vom Laptop.');
  }
  const stamm = `${paket.id}@${Date.now()}/`;
  const gesamt = paket.woerter.reduce((n, w) => n + w.videos.length, 0);
  let nr = 0;
  try {
    for (const wort of paket.woerter) {
      const schluessel = [];
      for (const v of wort.videos) {
        const daten = await lies(anfang + v.start, anfang + v.start + v.laenge);
        const k = stamm + nr++;
        await tx('videos', 'readwrite', t => { t.objectStore('videos').put(daten, k); });
        schluessel.push(k);
        melde(nr, gesamt);
      }
      wort.videos = schluessel;
    }
    await tx('pakete', 'readwrite', t => { t.objectStore('pakete').put(paket); });
  } catch (e) {
    await raeumeAuf(paket.id, (await ladePakete()).find(p => p.id === paket.id)?.woerter[0]?.videos[0]?.split('/')[0]).catch(() => {});
    if (e?.name === 'QuotaExceededError') throw new Error('Auf dem Gerät ist nicht genug Speicherplatz frei.');
    throw e;
  }
  await raeumeAuf(paket.id, stamm);
  return paket;
}
