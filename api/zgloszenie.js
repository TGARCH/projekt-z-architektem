// Formularz „Współpraca z Architektem” → webhook Make (WSPOLPRACA_HOOK) → mail do pracowni.
const MAX = { imie: 80, email: 120, telefon: 40, temat: 80, wiadomosc: 3000, zrodlo: 200 };
const czysc = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ blad: 'Tylko POST' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  // pułapki na boty: ukryte pole i zbyt szybkie wysłanie – udajemy sukces
  if (b.www || Number(b.ms) < 2500) return res.status(200).json({ ok: true });
  const d = Object.fromEntries(Object.entries(MAX).map(([k, n]) => [k, czysc(b[k], n)]));
  if (!d.imie || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return res.status(400).json({ blad: 'Brak imienia lub e-maila' });
  const hook = String(process.env.WSPOLPRACA_HOOK || '').trim();
  if (!hook) return res.status(500).json({ blad: 'Formularz nie jest skonfigurowany' });
  const dane = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, esc(v)]));
  dane.wiadomosc = dane.wiadomosc.replace(/\n/g, '<br>');
  dane.etap = ''; dane.czas = new Date().toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' });
  try {
    const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dane) });
    if (!r.ok) throw new Error('hook ' + r.status);
    res.status(200).json({ ok: true });
  } catch (e) { res.status(502).json({ blad: 'Serwer poczty nie odpowiada' }); }
}
