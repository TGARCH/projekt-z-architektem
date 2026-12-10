// Dane projektów z ograniczonym dostępem (jak w Działce z Architektem):
//  • administrator – kod ADMIN, widzi wszystko i generuje linki dla klientów,
//  • klient – kod liczony z numeru projektu (HMAC), widzi tylko swój projekt,
//  • bez kodu – tylko dom przykładowy (demo): model architektury i kalkulator wariantów.
// Pliki leżą w api/_dane (Vercel ich nie wystawia publicznie); ścieżki w projekty.json zaczynają się od „data/”.
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const KORZEN = path.join(process.cwd(), 'api', '_dane');
const DEMO = { 'META-M1': { nazwa: 'Dom przykładowy M1', temat: 'Dom parterowy ok. 54 m² – przykład porównania technologii, ogrzewania i wentylacji',
  pliki: ['data/META-M1/warianty.json', 'data/META-M1/architektura/model.json'] } };
const klucz = () => String(process.env.PZA_KLUCZ || '').trim();
export const kod = (sek, id) => crypto.createHmac('sha256', sek).update('pza1:' + String(id)).digest('base64url').slice(0, 22);
const rowne = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function prawa(req) {
  const sek = klucz(), wynik = { admin: false, numery: new Set() };
  if (!sek) return wynik;
  for (const para of String(req.headers['x-dostep'] || req.query?.d || '').split(',')) {
    const i = para.lastIndexOf(':'); if (i < 1) continue;
    const id = decodeURIComponent(para.slice(0, i)), k = para.slice(i + 1);
    if (!rowne(k, kod(sek, id))) continue;
    if (id === 'ADMIN') wynik.admin = true; else wynik.numery.add(id);
  }
  return wynik;
}
const czytaj = async rel => JSON.parse(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')), 'utf8'));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const q = req.query || {}, P = prawa(req);
  try {
    if (q.ja) return res.json({ admin: P.admin, numery: [...P.numery] });
    if (q.lista) {
      const wszystkie = await czytaj('data/projekty.json');
      const lista = wszystkie.flatMap(p => {
        if (P.admin || P.numery.has(p.numer)) return [{ ...p, dostep: P.admin ? 'admin' : 'klient' }];
        const d = DEMO[p.numer];
        return d ? [{ numer: p.numer, nazwa: d.nazwa, temat: d.temat, technologia: p.technologia, miejsce: 'dom przykładowy', data: '', dostep: 'demo',
          warianty: p.warianty, branze: { architektura: { model: p.branze?.architektura?.model, status: 'Model z projektu (IFC)' } } }] : [];
      });
      return res.json({ lista, admin: P.admin });
    }
    if (q.link) {                                   // administrator: kod klienta dla numeru projektu
      if (!P.admin) return res.status(403).json({ blad: 'Tylko administrator' });
      return res.json({ numer: q.link, k: kod(klucz(), q.link) });
    }
    const rel = path.posix.normalize(String(q.p || ''));
    if (!rel.startsWith('data/') || rel.includes('..') || !/\.(json|pdf)$/.test(rel) || rel === 'data/projekty.json') return res.status(400).json({ blad: 'Zła ścieżka' });
    const numer = rel.split('/')[1];
    const wolno = P.admin || P.numery.has(numer) || (DEMO[numer]?.pliki.includes(rel));
    if (!wolno) return res.status(403).json({ blad: 'Brak dostępu do tego projektu' });
    if (rel.endsWith('.pdf')) { res.setHeader('Content-Type', 'application/pdf'); return res.send(await fs.readFile(path.join(KORZEN, rel.replace(/^data\//, '')))); }
    return res.json(await czytaj(rel));
  } catch (e) {
    return res.status(e.code === 'ENOENT' ? 404 : 500).json({ blad: e.code === 'ENOENT' ? 'Nie ma takiego pliku' : 'Błąd serwera' });
  }
}
