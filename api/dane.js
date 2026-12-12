// Dane projektów z ograniczonym dostępem (jak w Działce z Architektem):
//  • administrator – kod ADMIN, widzi wszystko i generuje linki dla klientów,
//  • klient – kod liczony z numeru projektu (HMAC), widzi tylko swój projekt,
//  • bez kodu – tylko dom przykładowy (demo): model architektury i kalkulator wariantów.
// Pliki leżą w api/_dane (Vercel ich nie wystawia publicznie); ścieżki w projekty.json zaczynają się od „data/”.
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { get, put } from '@vercel/blob';
import zlib from 'zlib';
import { wariantyZModelu } from './_warianty.js';

const KORZEN = path.join(process.cwd(), 'api', '_dane');
const DEMO = { 'META-M1': { nazwa: 'Dom przykładowy M1', temat: 'Dom parterowy ok. 54 m² – przykład porównania technologii, ogrzewania i wentylacji',
  pliki: ['data/META-M1/warianty.json', 'data/META-M1/architektura/model.json'] } };
const klucz = () => String(process.env.PZA_KLUCZ || '').trim();
export const kod = (sek, id) => crypto.createHmac('sha256', sek).update('pza1:' + String(id)).digest('base64url').slice(0, 22);
const rowne = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Administrator loguje się tym samym hasłem co w Działce z Architektem: kod ADMIN wydaje i sprawdza Działka.
const DZIALKA = 'https://dzialka.zarchitektem.pl/api/dostep';
const ADM = new Map();                                // kod → { ok, t } – pamięć na 10 minut
async function adminDzialki(k) {
  const c = ADM.get(k); if (c && Date.now() - c.t < 10 * 60 * 1000) return c.ok;
  let ok = false;
  try { const r = await fetch(`${DZIALKA}?id=ADMIN&k=${encodeURIComponent(k)}`); ok = r.ok && (await r.json()).ok === true; } catch { ok = c?.ok || false; }
  ADM.set(k, { ok, t: Date.now() }); return ok;
}
async function prawa(req) {
  const sek = klucz(), wynik = { admin: false, numery: new Set() };
  for (const para of String(req.headers['x-dostep'] || req.query?.d || '').split(',')) {
    const i = para.lastIndexOf(':'); if (i < 1) continue;
    const id = decodeURIComponent(para.slice(0, i)), k = para.slice(i + 1);
    if (!k || k.length > 64) continue;
    if (id === 'ADMIN') { if ((sek && rowne(k, kod(sek, 'ADMIN'))) || await adminDzialki(k)) wynik.admin = true; continue; }
    if (sek && rowne(k, kod(sek, id))) wynik.numery.add(id);
  }
  return wynik;
}
// Modele z automatycznego eksportu (Dysk → Make → api/ifc.py) leżą w prywatnym Vercel Blob:
// ifc/indeks.json – spis eksportów, ifc/<numer>/model.json.gz – najnowszy model architektury.
async function blobBuf(p) {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) return null;
  try {
    const r = await get(p, { access: 'private' });
    if (!r || r.statusCode !== 200) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  } catch { return null; }
}
let IDX = { t: 0, v: {} };
let CEN = { t: 0 };                                  // cennik z edycji administratora (Blob), odświeżany co minutę
async function indeksIfc(swiezy = false) {
  if (!swiezy && Date.now() - IDX.t < 5000) return IDX.v;
  const b = await blobBuf('ifc/indeks.json');
  IDX = { t: Date.now(), v: b ? JSON.parse(b.toString('utf8')) : {} };
  return IDX.v;
}
const dataPL = iso => { try { return new Date(iso).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } };
const statusIfc = m => `Model z Revita: ${m.plik}, ${dataPL(m.data)} – ${m.elementy} elementów, ${m.pomieszczenia} pomieszczeń${m.powierzchnia ? `, ${String(m.powierzchnia).replace('.', ',')} m²` : ''}`;
function zIfc(p, idx) {
  const m = idx[p.numer]; if (!m) return p;
  const arch = `data/${p.numer}/architektura/model.json`, kon = p.branze?.konstrukcja || {};
  const branze = { ...(p.branze || {}), architektura: { ...(p.branze?.architektura || {}), model: arch, status: statusIfc(m) } };
  if (m.konstrukcja) branze.konstrukcja = { ...kon, model: kon.model || arch, obliczenia: `data/${p.numer}/konstrukcja/obliczenia.json`,
    status: m.konstrukcja_wynik?.blad ? 'Obliczenia wstępne – błąd: ' + m.konstrukcja_wynik.blad : `Obliczenia wstępne włączone${m.konstrukcja_wynik ? ` – ${m.konstrukcja_wynik.pozycje} poz., przeciążone elementy: ${m.konstrukcja_wynik.przeciazone}` : ''}` };
  const war = m.warianty ? { warianty: `data/${p.numer}/warianty.json` } : {};
  return { ...p, ...war, ifc: { plik: m.plik, data: m.data, konstrukcja: !!m.konstrukcja, warianty: !!m.warianty }, branze };
}
// warianty i koszty z najnowszego modelu IFC – liczone na żądanie, w pamięci do zmiany modelu
const WAR = new Map();
async function wariantyProjektu(numer, m) {
  const c = WAR.get(numer); if (c && c.data === m.data) return c.D;
  const gz = await blobBuf(`ifc/${numer}/model.json.gz`); if (!gz) throw new Error('brak modelu');
  const D = wariantyZModelu(JSON.parse(zlib.gunzipSync(gz).toString('utf8')), await czytaj('data/warianty_szablon.json'));
  D.model_data = m.data; WAR.set(numer, { data: m.data, D }); return D;
}
const czytaj = async rel => JSON.parse(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')), 'utf8'));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const q = req.query || {};
  if (req.method === 'POST' && req.body?.akcja === 'cennik') {   // administrator: własny cennik robót (zapis w Blob, bazowy zostaje w repo)
    const P = await prawa(req);
    if (!P.admin) return res.status(403).json({ blad: 'Tylko administrator' });
    if (req.body.reset) { await put('cennik/cennik.json', '[]', { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 }); CEN = { t: 0 }; return res.json({ ok: true }); }
    const C = req.body.cennik;
    if (!Array.isArray(C) || !C.length || C.length > 2000) return res.status(400).json({ blad: 'Zły cennik' });
    const ok = C.map(c => ({ kat: String(c.kat || '').slice(0, 80), nazwa: String(c.nazwa || '').slice(0, 200), j: String(c.j || '').slice(0, 10),
      mat: Math.max(0, +c.mat || 0), rob: Math.max(0, +c.rob || 0), uw: String(c.uw || '').slice(0, 300) })).filter(c => c.nazwa);
    const zmieniono = new Date().toISOString();
    await put('cennik/cennik.json', JSON.stringify({ zmieniono, pozycje: ok }), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
    CEN = { t: Date.now(), v: ok, zmieniono };
    return res.json({ ok: true, pozycje: ok.length, zmieniono });
  }
  if (req.method === 'POST' && req.body?.akcja === 'warianty') {   // administrator: włącz / wyłącz warianty i koszty (+ przedmiar) dla projektu z modelem IFC
    const P = await prawa(req);
    if (!P.admin) return res.status(403).json({ blad: 'Tylko administrator' });
    const numer = String(req.body.numer || ''), idx = { ...(await indeksIfc(true)) };
    if (!idx[numer]) return res.status(404).json({ blad: 'Ten projekt nie ma jeszcze modelu z eksportu IFC.' });
    const wlacz = req.body.wlacz !== false;
    if (wlacz) {                                      // od razu sprawdź, czy z modelu da się policzyć ilości
      try { const D = await wariantyProjektu(numer, idx[numer]); idx[numer] = { ...idx[numer], warianty: new Date().toISOString() };
        await put('ifc/indeks.json', JSON.stringify(idx, null, 1), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
        IDX = { t: Date.now(), v: idx }; return res.json({ ok: true, wlaczone: true, ilosci: D.ilosci, uwagi: D.uwagi }); }
      catch (e) { return res.status(422).json({ blad: 'Nie da się policzyć wariantów z modelu: ' + e.message }); }
    }
    idx[numer] = { ...idx[numer], warianty: null };
    await put('ifc/indeks.json', JSON.stringify(idx, null, 1), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
    IDX = { t: Date.now(), v: idx }; return res.json({ ok: true, wlaczone: false });
  }
  if (req.method === 'POST' && ['konstrukcja', 'zalozenia', 'zmiana'].includes(req.body?.akcja)) {   // administrator: włącz / wyłącz / przelicz obliczenia konstrukcji, zmień założenia
    const P = await prawa(req);
    if (!P.admin) return res.status(403).json({ blad: 'Tylko administrator' });
    const numer = String(req.body.numer || ''), wlacz = req.body.wlacz !== false;
    const idx = { ...(await indeksIfc(true)) };
    if (!idx[numer]) return res.status(404).json({ blad: 'Ten projekt nie ma jeszcze modelu z eksportu IFC.' });
    idx[numer] = { ...idx[numer], konstrukcja: wlacz ? new Date().toISOString() : null };
    if (req.body.akcja === 'zmiana') {                // zamiennik z porównania (strop, ściana, nadproże, więźba) – do następnego eksportu
      const k = String(req.body.klucz || ''), w = req.body.wartosc;
      if (!/^(strop|mur|belka|krokiew):[\w$-]{10,40}$/.test(k)) return res.status(400).json({ blad: 'Zły klucz zamiennika' });
      const zm = { ...(idx[numer].zmiany || {}) };
      if (w && typeof w === 'object' && JSON.stringify(w).length < 600) zm[k] = w; else delete zm[k];
      idx[numer].zmiany = Object.keys(zm).length ? zm : null;
    }
    if (req.body.akcja === 'zalozenia') {             // tylko znane pola liczbowe (+ lokalizacja), reszta zostaje domyślna
      const z = req.body.zalozenia || {}, ok = {};
      for (const k of ['strefa_sniegu', 'wysokosc_npm', 'sk', 'mi', 'wykonczenie_stropu', 'sciany_dzialowe', 'uzytkowe', 'warstwy_stropodachu', 'warstwy_dachu', 'szer_zbierania'])
        if (z[k] !== '' && z[k] != null && isFinite(+z[k])) ok[k] = +z[k];
      if (typeof z.lokalizacja === 'string') ok.lokalizacja = z.lokalizacja.slice(0, 60);
      if (typeof z.uzytkowe_z_pomieszczen === 'boolean') ok.uzytkowe_z_pomieszczen = z.uzytkowe_z_pomieszczen;
      idx[numer].zalozenia = Object.keys(ok).length ? ok : null;
    }
    await put('ifc/indeks.json', JSON.stringify(idx, null, 1), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
    IDX = { t: Date.now(), v: idx };
    if (!wlacz) return res.json({ ok: true, wlaczona: false });
    try {
      const r = await fetch(`https://${req.headers.host}/api/konstrukcja?numer=${encodeURIComponent(numer)}`, { method: 'POST', headers: { 'x-klucz': process.env.IFC_KLUCZ || '', 'content-type': 'application/json' }, body: JSON.stringify({ zalozenia: idx[numer].zalozenia || null, zmiany: idx[numer].zmiany || null }) });
      const j = await r.json().catch(() => ({}));
      idx[numer].konstrukcja_wynik = r.ok ? { pozycje: j.pozycje, przeciazone: j.przeciazone, data: new Date().toISOString() } : { blad: j.blad || 'błąd obliczeń' };
      await put('ifc/indeks.json', JSON.stringify(idx, null, 1), { access: 'private', allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
      IDX = { t: Date.now(), v: idx };
      return res.status(r.ok ? 200 : 502).json({ ok: r.ok, wlaczona: true, ...j });
    } catch { return res.status(502).json({ blad: 'Nie udało się uruchomić obliczeń.' }); }
  }
  if (req.method === 'POST') {                        // logowanie administratora hasłem z Działki
    try {
      const r = await fetch(DZIALKA, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ haslo: String(req.body?.haslo || '') }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.k) return res.status(403).json({ blad: j.blad || 'Złe hasło administratora.' });
      ADM.set(j.k, { ok: true, t: Date.now() });
      return res.json({ k: j.k });
    } catch { return res.status(502).json({ blad: 'Brak połączenia z Działką z Architektem.' }); }
  }
  const P = await prawa(req);
  try {
    if (q.ja) return res.json({ admin: P.admin, numery: [...P.numery] });
    if (q.lista) {
      const idx = await indeksIfc();
      const zRepo = await czytaj('data/projekty.json');
      const nowe = Object.values(idx).filter(m => !zRepo.some(p => p.numer === m.numer))   // projekt jeszcze nieopisany – tylko model
        .map(m => ({ numer: m.numer, nazwa: String(m.nazwa || m.numer).toUpperCase(), temat: 'Model z eksportu z Revita', miejsce: '', data: dataPL(m.data), branze: {} }));
      const wszystkie = [...zRepo, ...nowe].map(p => zIfc(p, idx));
      const lista = wszystkie.flatMap(p => {
        if (P.admin || P.numery.has(p.numer)) return [{ ...p, dostep: P.admin ? 'admin' : 'klient' }];
        const d = DEMO[p.numer];
        return d ? [{ numer: p.numer, nazwa: d.nazwa, temat: d.temat, technologia: p.technologia, miejsce: 'dom przykładowy', data: '', dostep: 'demo',
          warianty: p.warianty, branze: { architektura: { model: p.branze?.architektura?.model, status: 'Model z projektu (IFC)' } } }] : [];
      });
      return res.json({ lista, admin: P.admin });
    }
    if (q.link) {                                   // administrator: kod klienta dla numeru projektu
      if (!P.admin || !klucz()) return res.status(403).json({ blad: 'Tylko administrator' });
      return res.json({ numer: q.link, k: kod(klucz(), q.link) });
    }
    const rel = path.posix.normalize(String(q.p || ''));
    if (!rel.startsWith('data/') || rel.includes('..') || !/\.(json|pdf)$/.test(rel) || rel === 'data/projekty.json') return res.status(400).json({ blad: 'Zła ścieżka' });
    const numer = rel.split('/')[1];
    const wolno = P.admin || P.numery.has(numer) || (DEMO[numer]?.pliki.includes(rel));
    if (!wolno) return res.status(403).json({ blad: 'Brak dostępu do tego projektu' });
    const mObl = rel.match(/^data\/([^/]+)\/konstrukcja\/obliczenia\.json$/);
    if (mObl) {
      const b = await blobBuf(`ifc/${mObl[1]}/konstrukcja.json`);
      if (!b) return res.status(404).json({ blad: 'Obliczenia jeszcze nie gotowe' });
      res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.end(b);
    }
    const mIfc = rel.match(/^data\/([^/]+)\/architektura\/model\.json$/);
    if (mIfc && (await indeksIfc())[mIfc[1]]) {
      const gz = await blobBuf(`ifc/${mIfc[1]}/model.json.gz`);
      if (gz) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Content-Encoding', 'gzip'); return res.end(gz); }
    }
    const mWar = rel.match(/^data\/([^/]+)\/warianty\.json$/);
    if (mWar) { const m = (await indeksIfc())[mWar[1]]; if (m?.warianty) return res.json(await wariantyProjektu(mWar[1], m)); }
    if (rel === 'data/cennik.json') {             // cennik z edycji administratora, a gdy brak – bazowy z repo
      if (Date.now() - (CEN.t || 0) > 60000) {
        const b = await blobBuf('cennik/cennik.json'); let v = null, z = null;
        try { const j = b && JSON.parse(b.toString()); if (j?.pozycje?.length) { v = j.pozycje; z = j.zmieniono; } } catch { }
        CEN = { t: Date.now(), v, zmieniono: z };
      }
      if (CEN.v) return res.json(CEN.v);
    }
    if (rel.endsWith('.pdf')) { res.setHeader('Content-Type', 'application/pdf'); return res.send(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')))); }
    return res.json(await czytaj(rel));
  } catch (e) {
    return res.status(e.code === 'ENOENT' ? 404 : 500).json({ blad: e.code === 'ENOENT' ? 'Nie ma takiego pliku' : 'Błąd serwera' });
  }
}
