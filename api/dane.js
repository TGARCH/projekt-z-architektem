// Dane projektów z ograniczonym dostępem (jak w Działce z Architektem):
//  • administrator – kod ADMIN, widzi wszystko i generuje linki dla klientów,
//  • klient – kod liczony z numeru projektu (HMAC), widzi tylko swój projekt,
//  • bez kodu – tylko dom przykładowy (demo): model architektury i kalkulator wariantów.
// Pliki leżą w api/_dane (Vercel ich nie wystawia publicznie); ścieżki w projekty.json zaczynają się od „data/”.
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { get } from '@vercel/blob';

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
async function indeksIfc() {
  if (Date.now() - IDX.t < 5000) return IDX.v;
  const b = await blobBuf('ifc/indeks.json');
  IDX = { t: Date.now(), v: b ? JSON.parse(b.toString('utf8')) : {} };
  return IDX.v;
}
const dataPL = iso => { try { return new Date(iso).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } };
const statusIfc = m => `Model z Revita: ${m.plik}, ${dataPL(m.data)} – ${m.elementy} elementów, ${m.pomieszczenia} pomieszczeń${m.powierzchnia ? `, ${String(m.powierzchnia).replace('.', ',')} m²` : ''}`;
function zIfc(p, idx) {
  const m = idx[p.numer]; if (!m) return p;
  return { ...p, ifc: m, branze: { ...(p.branze || {}), architektura: { ...(p.branze?.architektura || {}), model: `data/${p.numer}/architektura/model.json`, status: statusIfc(m) } } };
}
const czytaj = async rel => JSON.parse(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')), 'utf8'));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const q = req.query || {};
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
    const mIfc = rel.match(/^data\/([^/]+)\/architektura\/model\.json$/);
    if (mIfc && (await indeksIfc())[mIfc[1]]) {
      const gz = await blobBuf(`ifc/${mIfc[1]}/model.json.gz`);
      if (gz) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Content-Encoding', 'gzip'); return res.end(gz); }
    }
    if (rel.endsWith('.pdf')) { res.setHeader('Content-Type', 'application/pdf'); return res.send(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')))); }
    return res.json(await czytaj(rel));
  } catch (e) {
    return res.status(e.code === 'ENOENT' ? 404 : 500).json({ blad: e.code === 'ENOENT' ? 'Nie ma takiego pliku' : 'Błąd serwera' });
  }
}
