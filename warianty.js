// Kalkulator wariantów: koszt budowy, koszty użytkowania, zwrot i charakterystyka energetyczna (EP) dla każdej kombinacji.
import { co2Opcji, ENERGIA, ZRODLA_CO2 } from './co2.js';
// Ilości z modelu BIM (data/<nr>/warianty.json), przegrody z bazy pracowni, ceny z cennika robót. Model 3D się nie zmienia – zmieniają się parametry.
const DNI = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const TE = [-1.6, -0.6, 3.2, 8.7, 13.9, 17.0, 18.8, 18.2, 13.6, 8.6, 3.6, -0.4];          // Katowice, °C (przybliżone)
const SOL = { N: [12, 18, 28, 38, 52, 58, 58, 45, 30, 22, 12, 9], E: [18, 30, 52, 72, 90, 92, 95, 85, 60, 38, 18, 12],
  S: [45, 58, 78, 82, 85, 80, 85, 90, 85, 72, 45, 35], W: [18, 30, 52, 72, 90, 92, 95, 85, 60, 38, 18, 12] };   // kWh/m² na pionie
const PV1 = [30, 45, 80, 110, 130, 130, 135, 120, 90, 60, 30, 20];                       // kWh z 1 kWp
const WI = { prad: 2.5, gaz: 1.1, pellet: 0.2 }, EP_MAX = 70, TE_PROJ = -20;
const UMAX = { sciany: 0.20, strop: 0.15, podloga: 0.30, okna: 0.9 };
const KAT_STR = { '+x': 0, '+y': 90, '-x': 180, '-y': 270 };
const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
const lic = (v, d = 0) => (+v).toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function solar(az, m) {                       // nasłonecznienie dla azymutu (0 = N, 90 = E…) – interpolacja liniowa
  const k = ['N', 'E', 'S', 'W', 'N'], a = ((az % 360) + 360) % 360, i = Math.floor(a / 90), f = a / 90 - i;
  return SOL[k[i]][m] * (1 - f) + SOL[k[i + 1]][m] * f;
}
function Upodlogi(R, Ag, P, w) {              // PN-EN ISO 13370, uproszczenie bez izolacji krawędziowej
  const lam = 2.0, B = Ag / (0.5 * P), dt = w + lam * (0.17 + R + 0.04);
  return dt < B ? 2 * lam / (Math.PI * B + dt) * Math.log(Math.PI * B / dt + 1) : lam / (0.457 * B + dt);
}

export function oblicz(D, sel, par, phi = 0) {
  const Q = D.ilosci, K = D.kategorie, o = Object.fromEntries(Object.keys(K).map(k => [k, K[k].opcje.find(x => x.id === sel[k]) || K[k].opcje[0]]));
  const X = Q.zew_dl_m, Y = Q.zew_szer_m, h = Q.h_obudowy_m, t = o.sciany_zew.grubosc_m, t0 = Q.grubosc_sciany_projekt_m;
  const Pz = 2 * (X + Y), Aw = (X - 2 * t) * (Y - 2 * t), Aw0 = (X - 2 * t0) * (Y - 2 * t0);
  const dlDz = Q.A_dzialowe_m2 / 2.6, tp0 = K.dzialowe.opcje[0].grubosc_m;
  const Af = Q.A_f_projekt_m2 + (Aw - Aw0) - (o.dzialowe.grubosc_m - tp0) * dlDz, V = Af * Q.wys_pom_m;
  const Aok = Q.okna.reduce((s, x) => s + x.szer_m * x.wys_m, 0), Adr = Q.drzwi_zew.reduce((s, x) => s + x.szer_m * x.wys_m, 0);
  const Asc = Pz * h - Aok - Adr, dU = par.dU_mostki;
  const Uf = Upodlogi(o.podloga.R, Aw, Pz, t);
  const U = { sciany: o.sciany_zew.U, strop: o.strop.U, podloga: Uf, okna: o.okna.U };
  const Htr = Asc * (U.sciany + dU) + 0.9 * Aw * (U.strop + dU) + Aw * Uf + Aok * U.okna + Adr * 1.3;
  const w = o.wentylacja, Vreq = Q.wentylacja_wywiew.reduce((s, x) => s + x.m3h, 0), Vinf = 0.05 * w.n50 * V;
  const Hve = 0.34 * (Vreq * (1 - w.eta_rec) + Vinf), H = Htr + Hve;
  const Cm = (o.sciany_zew.cm + o.dzialowe.cm_dod) * 1000 * Af / 3600, tau = Cm / H, a = 1 + tau / 15;
  let QH = 0; const QHm = [];
  for (let m = 0; m < 12; m++) {
    const th = DNI[m] * 24, Qht = H * (20 - TE[m]) * th / 1000;
    const Qint = par.q_int * Af * th / 1000;
    const Qsol = Q.okna.reduce((s, x) => s + x.szer_m * x.wys_m * o.okna.g * 0.7 * 0.9 * solar(90 - (phi + KAT_STR[x.strona]), m), 0);
    const g = (Qint + Qsol) / Qht, eta = Math.abs(g - 1) < 1e-6 ? a / (a + 1) : (1 - g ** a) / (1 - g ** (a + 1));
    const q = Math.max(0, Qht - eta * (Qint + Qsol)); QHm.push(q); QH += q;
  }
  const z = o.ogrzewanie, etaHs = z.wodne ? 0.89 * 0.96 : 0.98;             // η_H,e podłogówka z reg. miejscową 0,89; η_H,d 0,96
  const QW = 1.4 * Af * 4.19 * 45 * 0.9 * 365 / 3600;                        // V_Wi 1,4 dm³/(m²·d), k_R 0,9 (dom jednorodzinny)
  const etaWds = z.wodne ? 0.6 * 0.85 : 0.85;                              // η_W,d bez cyrkulacji 0,60 · η_W,s 0,85
  const QKH = QH / (z.eta_H * etaHs), QKW = QW / (z.eta_W * etaWds);
  const Epom = (z.wodne ? 0.8 * Af : 0) + z.pom_kwh + w.sfp * Vreq * 8760 / 1000;
  // energia elektryczna miesięcznie (do bilansu PV)
  const elM = QHm.map((q, m) => (z.nosnik === 'prad' ? q / (z.eta_H * etaHs) + QKW / 12 : 0) + Epom / 12);
  const pvM = PV1.map(v => v * o.pv.kwp), pvUzyte = elM.reduce((s, e, m) => s + Math.min(e, pvM[m]), 0), pvProd = pvM.reduce((s, v) => s + v, 0);
  const wi = WI[z.nosnik];
  const EP = (wi * (QKH + QKW) + WI.prad * Epom - WI.prad * pvUzyte) / Af, EK = (QKH + QKW + Epom) / Af, EU = (QH + QW) / Af;
  // koszty energii (brutto)
  const cena = { prad: par.cena_prad, gaz: par.cena_gaz, pellet: par.cena_pellet_t / 1000 / par.pellet_kwh_kg };
  const elRaz = elM.reduce((s, v) => s + v, 0), pvWlasne = Math.min(pvProd * par.autokonsumpcja_pv, elRaz);
  const kEn = (z.nosnik === 'prad' ? 0 : (QKH + QKW) * cena[z.nosnik] + (z.nosnik === 'gaz' ? par.gaz_stale_rok : 0))
    + (elRaz - pvWlasne) * cena.prad - (pvProd - pvWlasne) * par.cena_sprzedaz_pv;
  // inwestycja w wariantowane pozycje
  const mur = o.sciany_zew.murowana ? Pz * 0.25 * 0.25 * 2000 + Q.okna.concat(Q.drzwi_zew).reduce((s, x) => s + (x.szer_m + 0.5) * 70, 0) : 0;
  const inw = {
    sciany_zew: Asc * o.sciany_zew.koszt + mur, elewacja: Asc * o.elewacja.koszt, dzialowe: Q.A_dzialowe_m2 * o.dzialowe.koszt,
    strop: Aw * o.strop.koszt, podloga: Aw * o.podloga.koszt, dach: Q.A_dach_m2 * o.dach.koszt, okna: Aok * o.okna.koszt,
    ogrzewanie: z.urzadzenie + z.inne + (z.wodne ? Af * 200 + 2000 + 1900 : 0), wentylacja: w.koszt, pv: o.pv.koszt };
  const INW = Object.values(inw).reduce((s, v) => s + v, 0);
  const kons = o.elewacja.konserwacja ? Asc * o.elewacja.konserwacja.zl_m2 : 0, konsCo = o.elewacja.konserwacja?.co_lat || 0;
  const serwis = z.serwis + w.serwis;
  const rocznie = kEn + serwis + (konsCo ? kons / konsCo : 0);
  const poLatach = N => {
    const wym = (T, k) => T && T < N ? Math.floor((N - 0.01) / T) * k : 0;
    return INW + N * (kEn + serwis) + (konsCo ? Math.floor((N - 0.01) / konsCo) * kons : 0)
      + wym(o.dach.trwalosc, Q.A_dach_m2 * (o.dach.koszt + 28)) + wym(o.okna.trwalosc, inw.okna) + wym(z.trwalosc, z.urzadzenie) + wym(w.trwalosc, w.koszt * 0.6);
  };
  const tyg = (D.czas_baza_tyg || 0) + Object.values(o).reduce((s, x) => s + (x.tyg || 0), 0);
  // ślad węglowy: wbudowany (A1–A3, pozycje wariantowane) + eksploatacja (energia) przez N lat
  const ilosc = { sciany_zew: Asc, elewacja: Asc, dzialowe: Q.A_dzialowe_m2, strop: Aw, podloga: Aw, dach: Q.A_dach_m2, okna: Aok, ogrzewanie: 1, wentylacja: 1, pv: o.pv.kwp || 0 };
  const co2poz = Object.fromEntries(Object.keys(ilosc).filter(k => o[k]).map(k => [k, ilosc[k] * co2Opcji(k, o[k])]));
  const co2bud = Object.values(co2poz).reduce((s, v) => s + v, 0);
  const co2rok = (z.nosnik === 'prad' ? 0 : (QKH + QKW) * (ENERGIA[z.nosnik] ?? 0.2)) + Math.max(0, elRaz - pvWlasne) * ENERGIA.prad;
  const co2Po = N => co2bud + N * co2rok + (z.trwalosc && z.trwalosc < N ? Math.floor((N - 0.01) / z.trwalosc) * co2poz.ogrzewanie : 0) + (w.trwalosc && w.trwalosc < N ? Math.floor((N - 0.01) / w.trwalosc) * co2poz.wentylacja : 0);
  return { co2poz, co2bud, co2rok, CO2N: co2Po(par.lata), tyg, o, Af, V, Asc, Aok, Aw, U, Htr, Hve, QH, QW, QKH, QKW, Epom, pvProd, pvUzyte, EP, EK, EU, inw, INW, mur, kEn, serwis, kons, konsCo, rocznie,
    k10: poLatach(10), kN: poLatach(par.lata), Phi: H * (20 - TE_PROJ) / 1000, Vreq };
}

// Najtańsza (albo o najniższym śladzie CO₂ – kryterium 'CO2N') kombinacja spełniająca WT 2021 (EP ≤ 70 i Umax): pełne przeszukanie opcji wpływających na energię,
// potem dobór elewacji, działówek i dachu po kolei. kryterium: 'INW' (budowa) albo 'kN' (razem po N latach).
export function spelniaWT(W) { return W.EP <= EP_MAX && Object.keys(UMAX).every(k => W.U[k] <= UMAX[k] + 1e-9); }
export function najtaniej(D, par, phi, kryterium) {
  const K = D.kategorie, ENERG = ['sciany_zew', 'strop', 'podloga', 'okna', 'ogrzewanie', 'wentylacja', 'pv'];
  const ok = s => !(s.strop === 'ST_POD_PODD' && !K.sciany_zew.opcje.find(x => x.id === s.sciany_zew).murowana) && !(s.ogrzewanie === 'GAZ' && !par.gaz_dostepny);
  let best = null, bestW = null;
  const baza = { ...D.projekt };
  const rek = (i, s) => {
    if (i === ENERG.length) { if (!ok(s)) return; const W = oblicz(D, s, par, phi); if (spelniaWT(W) && (!bestW || W[kryterium] < bestW[kryterium])) { best = { ...s }; bestW = W; } return; }
    for (const o of K[ENERG[i]].opcje) { s[ENERG[i]] = o.id; rek(i + 1, s); }
  };
  rek(0, baza);
  if (!best) return null;
  for (const k of Object.keys(K).filter(k => !ENERG.includes(k)))
    for (const o of K[k].opcje) { const s = { ...best, [k]: o.id }, W = oblicz(D, s, par, phi); if (spelniaWT(W) && W[kryterium] < bestW[kryterium]) { best = s; bestW = W; } }
  return { sel: best, W: bestW };
}

export function panelWarianty(el, D, { nr, phi, onZmiana, demo = false }) {
  const OTWARTE_DEMO = ['sciany_zew', 'ogrzewanie', 'wentylacja'];
  const KLUCZ = 'pza-war-' + (demo ? 'demo-' : '') + nr;
  let st; try { st = JSON.parse(localStorage.getItem(KLUCZ) || 'null'); } catch { }
  let sel = { ...D.projekt, ...(st?.sel || {}) }, par = { gaz_dostepny: 1, ...D.parametry, ...(st?.par || {}) }, zapisane = st?.zapisane || [];
  const zapisz = () => { try { localStorage.setItem(KLUCZ, JSON.stringify({ sel, par, zapisane })); } catch { } };
  const cacheOpt = {};
  const K = D.kategorie;
  const GLOWNE = ['sciany_zew', 'ogrzewanie', 'wentylacja', 'okna', 'dach', 'pv'];
  const zamk = k => demo && !OTWARTE_DEMO.includes(k);
  const wybor = k => `<label class="wk-kat${zamk(k) ? ' zamk' : ''}"><span>${esc(K[k].nazwa)}${zamk(k) ? ' <i title="W projekcie z dostępem od architekta">🔒</i>' : ''}</span>
    <select data-k="${k}"${zamk(k) ? ' disabled' : ''}>${K[k].opcje.map(x => `<option value="${esc(x.id)}">${esc(x.nazwa)}</option>`).join('')}</select></label>`;
  el.innerHTML = `<div class="wk">
    ${demo ? `<div class="wk-demo"><b>Dom przykładowy.</b> Dostępne wybory: ściany zewnętrzne, ogrzewanie i wentylacja. Pozostałe kategorie, skład najtańszych wariantów i zapisywanie porównań są dostępne w projekcie z dostępem od architekta.</div>` : ''}
    <div id="wkGlowne"></div>
    <div class="wk-sel">${GLOWNE.map(wybor).join('')}</div>
    <details class="wk-roz"><summary>Więcej opcji – elewacja, działowe, strop, podłoga</summary>
      <div class="wk-sel">${Object.keys(K).filter(k => !GLOWNE.includes(k)).map(wybor).join('')}</div></details>
    <details class="wk-roz"><summary>Gotowe zestawy</summary>
      <div class="wk-presety">${Object.keys(D.presety).map(n => `<button data-preset="${esc(n)}">${esc(n)}</button>`).join('')}</div></details>
    <div id="wkSzczegoly"></div>
    <details class="wk-roz"${demo ? ' hidden' : ''}><summary>Ceny energii i założenia</summary><div class="pola">
      ${[['cena_prad', 'Prąd, zł/kWh'], ['cena_gaz', 'Gaz, zł/kWh'], ['gaz_stale_rok', 'Gaz – opłaty stałe, zł/rok'], ['cena_pellet_t', 'Pellet, zł/t'],
         ['cena_sprzedaz_pv', 'Sprzedaż nadwyżki PV, zł/kWh'], ['autokonsumpcja_pv', 'Autokonsumpcja PV (0–1)'], ['lata', 'Horyzont, lata'], ['q_int', 'Zyski wewn., W/m²'], ['gaz_dostepny', 'Sieć gazowa dostępna (1/0)']]
        .map(([id, n]) => `<span>${n}</span><input data-p="${id}" type="number" step="any" value="${par[id]}">`).join('')}
    </div><button data-reset class="wk-reset">Przywróć projekt i ceny domyślne</button></details>
    <div id="wkPorownanie"></div>
  </div>`;
  const otwarte = new Set();                 // zapamiętuje rozwinięte sekcje wyników przy przeliczeniu
  const rysuj = () => {
    el.querySelectorAll('#wkSzczegoly details[open]').forEach(d => otwarte.add(d.dataset.id));
    el.querySelectorAll('#wkSzczegoly details:not([open])').forEach(d => otwarte.delete(d.dataset.id));
    el.querySelectorAll('select[data-k]').forEach(s => { s.value = sel[s.dataset.k]; });
    const P = oblicz(D, D.projekt, par, phi), W = oblicz(D, sel, par, phi);
    const roz = (a, b) => { const d = b - a; if (Math.abs(d) < 0.5) return '<em>jak w projekcie</em>';
      return `<em class="${d < 0 ? 'rp' : 'rm'}">${d > 0 ? '+' : '−'}${zl(Math.abs(d))} vs projekt</em>`; };
    const dInw = W.INW - P.INW, dRok = P.rocznie - W.rocznie;
    const t1 = kg => lic(kg / 1000, 1), rozT = (a, b) => { const d = (b - a) / 1000; return Math.abs(d) < 0.05 ? '<em>jak w projekcie</em>' : `<em class="${d < 0 ? 'rp' : 'rm'}">${d > 0 ? '+' : '−'}${lic(Math.abs(d), 1)} t vs projekt</em>`; };
    const zwrot = Math.abs(dInw) < 1 && Math.abs(dRok) < 1 ? '' : dInw > 0 && dRok > 0 ? `Dopłata ${zl(dInw)} zwraca się po ${lic(dInw / dRok, 1)} latach.`
      : dInw <= 0 && dRok >= 0 ? 'Taniej w budowie i w użytkowaniu niż projekt.' : dInw > 0 ? `Dopłata ${zl(dInw)} się nie zwraca – użytkowanie nie jest tańsze.`
      : `Taniej w budowie o ${zl(-dInw)}, ale drożej w użytkowaniu o ${zl(-dRok)} rocznie.`;
    const epOk = W.EP <= EP_MAX, N = par.lata;
    const uw = [];
    for (const [k, n] of [['sciany', 'ściany'], ['strop', 'strop'], ['podloga', 'podłoga'], ['okna', 'okna']]) if (W.U[k] > UMAX[k] + 1e-9) uw.push(`${n} U ${lic(W.U[k], 2)}`);
    document.getElementById('wkGlowne').innerHTML = `<div class="wk-kafle">
        <div><span>Budowa</span><b>${zl(W.INW)}</b>${roz(P.INW, W.INW)}<em>ok. ${lic(W.tyg)} tyg. budowy${Math.abs(W.tyg - P.tyg) >= 0.5 ? ` (${W.tyg > P.tyg ? '+' : '−'}${lic(Math.abs(W.tyg - P.tyg))} vs projekt)` : ''}</em></div>
        <div><span>Użytkowanie / rok</span><b>${zl(W.rocznie)}</b>${roz(P.rocznie, W.rocznie)}</div>
        <div class="wk-razem"><span>Razem po ${N} latach</span><b>${zl(W.kN)}</b>${roz(P.kN, W.kN)}</div>
        <div class="wk-co2"><span>Ślad węglowy (CO₂e)</span><b>${t1(W.CO2N)} <small>t po ${N} latach</small></b>${rozT(P.CO2N, W.CO2N)}<em>budowa ${t1(W.co2bud)} t · eksploatacja ${t1(W.co2rok)} t/rok</em></div>
        <div class="${epOk && !uw.length ? 'ok' : 'zle'}"><span>Energia pierwotna EP</span><b>${lic(W.EP)} <small>/ ${EP_MAX}</small></b>
          <em>${epOk ? 'spełnia WT 2021' : 'nie spełnia WT 2021'}${uw.length ? ` · za słabe: ${esc(uw.join(', '))}` : ''}</em></div>
      </div>${zwrot ? `<p class="wk-zwrot">${zwrot}</p>` : ''}`;
    const wiersz = (nazwa, id, r, on) => `<tr${on ? ' class="ten"' : ''}><td>${esc(nazwa.replace(/ \(projekt.*\)/, ''))}</td><td class="${r.EP <= EP_MAX ? 'ok' : 'zle'}">${lic(r.EP)}</td><td>${zl(r.rocznie)}</td><td>${zl(r.kN)}</td></tr>`;
    const tabOgrz = K.ogrzewanie.opcje.map(z => wiersz(z.nazwa, z.id, oblicz(D, { ...sel, ogrzewanie: z.id }, par, phi), z.id === sel.ogrzewanie)).join('');
    const tabWent = K.wentylacja.opcje.map(v => wiersz(v.nazwa, v.id, oblicz(D, { ...sel, wentylacja: v.id }, par, phi), v.id === sel.wentylacja)).join('');
    const info = Object.entries(K).map(([k, c]) => { const x = W.o[k];
      const bity = [x.U != null ? `U ${lic(x.U, 3)}` : k === 'podloga' ? `U ${lic(W.U.podloga, 3)}` : '', x.Rw ? `Rw ${x.Rw}` : '',
        x.koszt != null ? `${lic(x.koszt)} zł/${c.j.split(' ')[0]}` : x.urzadzenie ? `${zl(x.urzadzenie + x.inne)} + emisja` : '',
        x.trwalosc ? `trwałość ${x.trwalosc} lat` : '', x.tyg ? `+${lic(x.tyg, 1)} tyg. budowy` : '', x.konserwacja ? `${x.konserwacja.opis} co ${x.konserwacja.co_lat} lat` : '',
        x.zr === 'założenie' ? '<b class="zal">założenie</b>' : ''].filter(Boolean);
      return `<tr><td><b>${esc(c.nazwa)}</b><br>${esc(x.nazwa)}</td><td>${bity.join('<br>')}${x.uwagi ? `<div class="uw">${esc(x.uwagi)}</div>` : ''}</td></tr>`; }).join('');
    const sek = (id, tytul, html) => `<details class="wk-roz" data-id="${id}"${otwarte.has(id) ? ' open' : ''}><summary>${tytul}</summary>${html}</details>`;
    document.getElementById('wkSzczegoly').innerHTML =
      sek('por', 'Projekt a wariant – energia i koszty', `<table class="wk-tab"><thead><tr><th></th><th>Projekt</th><th>Wariant</th></tr></thead><tbody>
        ${[['Pow. ogrzewana', P.Af, W.Af, v => lic(v, 1) + ' m²'], ['Zapotrzebowanie na ciepło EU', P.EU, W.EU, v => lic(v) + ' kWh/m²'], ['Energia końcowa EK', P.EK, W.EK, v => lic(v) + ' kWh/m²'],
           ['Energia pierwotna EP', P.EP, W.EP, v => lic(v) + ' kWh/m²'], ['Obciążenie cieplne', P.Phi, W.Phi, v => lic(v, 1) + ' kW'],
           ['Energia / rok', P.kEn, W.kEn, zl], ['Serwis i konserwacja / rok', P.rocznie - P.kEn, W.rocznie - W.kEn, zl], ['Po 10 latach', P.k10, W.k10, zl], ['Budowa', P.INW, W.INW, zl], ['Czas budowy', P.tyg, W.tyg, v => `ok. ${lic(v)} tyg.`],
           ['CO₂e – budowa (A1–A3)', P.co2bud, W.co2bud, v => lic(v / 1000, 1) + ' t'], ['CO₂e – eksploatacja / rok', P.co2rok, W.co2rok, v => lic(v / 1000, 2) + ' t'], [`CO₂e – razem po ${N} latach`, P.CO2N, W.CO2N, v => lic(v / 1000, 1) + ' t']]
          .map(([n, a, b, f]) => `<tr><td>${n}</td><td>${f(a)}</td><td>${f(b)}</td></tr>`).join('')}</tbody></table>`)
      + sek('zr', 'Każde źródło ciepła i każda wentylacja – EP i koszty', `<table class="wk-tab"><thead><tr><th>Źródło ciepła</th><th>EP</th><th>Rok</th><th>${N} lat</th></tr></thead><tbody>${tabOgrz}</tbody></table>
        <table class="wk-tab"><thead><tr><th>Wentylacja</th><th>EP</th><th>Rok</th><th>${N} lat</th></tr></thead><tbody>${tabWent}</tbody></table>`)
      + sek('co2', 'Ślad węglowy – skąd się bierze', `<table class="wk-tab"><thead><tr><th>Pozycja</th><th>Wybór</th><th>CO₂e budowa</th></tr></thead><tbody>
        ${Object.entries(W.co2poz).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(K[k]?.nazwa || k)}</td><td>${esc((W.o[k]?.nazwa || '').replace(/ \(projekt.*\)/, ''))}</td><td>${lic(v / 1000, 2)} t</td></tr>`).join('')}
        <tr><td><b>Eksploatacja</b></td><td>energia ${esc(W.o.ogrzewanie.nosnik)}${W.o.pv.kwp ? ' + PV' : ''}</td><td>${lic(W.co2rok / 1000, 2)} t/rok</td></tr></tbody></table>
        <p class="wk-przyp">Tylko pozycje wariantowane (bez fundamentów, konstrukcji wewnętrznej, instalacji i wykończenia). Wskaźniki orientacyjne – do porównań wariantów, nie obliczenie GWP do pozwolenia.</p><ul class="wk-przyp">${ZRODLA_CO2.map(z => `<li>${esc(z)}</li>`).join('')}</ul>`)
      + (demo ? '' : sek('opc', 'Parametry wybranych opcji', `<table class="wk-tab wk-info"><tbody>${info}</tbody></table>`))
      + (demo ? '<p class="wk-przyp">Wyniki poglądowe – do porównania wariantów; nie zastępują kosztorysu ani świadectwa charakterystyki energetycznej.</p>' : sek('skad', 'Skąd te liczby', `<div class="wk-skad"><p>Ilości z modelu BIM: ściany zewn. netto ${lic(W.Asc, 1)} m², okna ${lic(W.Aok, 1)} m², strop i podłoga ${lic(W.Aw, 1)} m², działowe ${lic(D.ilosci.A_dzialowe_m2, 1)} m², dach ${lic(D.ilosci.A_dach_m2, 1)} m²; wywiew ${W.Vreq} m³/h (${D.ilosci.wentylacja_wywiew.map(x => esc(x.pom)).join(', ')}).
        ${W.mur ? `Ściany murowane: doliczony wieniec i nadproża ${zl(W.mur)}. ` : ''}Budowa obejmuje tylko pozycje, które się zmieniają (bez fundamentów, instalacji wod-kan, elektrycznej i wykończenia wnętrz) – ceny netto. Użytkowanie brutto. Szacunek roboczy do porównań, nie świadectwo charakterystyki energetycznej.</p>
        <ul>${D.zrodla.map(z => `<li>${esc(z)}</li>`).join('')}</ul></div>`));
    // porównanie: projekt, najtańsze (liczone automatycznie), zapisane, bieżący
    const klucz = JSON.stringify(par) + phi;
    if (!cacheOpt[klucz]) cacheOpt[klucz] = { INW: najtaniej(D, par, phi, 'INW'), kN: najtaniej(D, par, phi, 'kN'), CO2N: najtaniej(D, par, phi, 'CO2N') };
    const opt = cacheOpt[klucz];
    const kol = [{ n: 'Projekt', s: D.projekt, typ: 'proj' },
      ...(opt.INW ? [{ n: 'Najtaniej w budowie', s: opt.INW.sel, typ: 'opt' }] : []),
      ...(opt.kN ? [{ n: `Najtaniej po ${N} latach`, s: opt.kN.sel, typ: 'opt' }] : []),
      ...(opt.CO2N ? [{ n: `Najniższy ślad CO₂ (${N} lat)`, s: opt.CO2N.sel, typ: 'opt' }] : []),
      ...zapisane.map((z, i) => ({ n: z.nazwa, s: z.sel, typ: 'zap', i })),
      { n: 'Bieżący', s: sel, typ: 'biez' }].map(c => ({ ...c, W: oblicz(D, c.s, par, phi) }));
    const min = f => Math.min(...kol.map(c => f(c.W)));
    const krotko = (k, id) => (K[k].opcje.find(x => x.id === id)?.nazwa || '').replace(/ \(projekt.*\)/, '').replace(/^Pompa ciepła /, 'PC ');
    const wierszP = (n, f, fmt, naj) => `<tr><td>${n}</td>${kol.map(c => { const v = f(c.W); return `<td${naj && Math.abs(v - min(f)) < 0.5 ? ' class="naj"' : ''}>${fmt(v, c.W)}</td>`; }).join('')}</tr>`;
    const takSame = k => kol.every(c => c.s[k] === kol[0].s[k]);
    document.getElementById('wkPorownanie').innerHTML = `<div class="wk-por">
      <div class="wk-por-g"><b>Porównanie wariantów</b><span>
        ${demo ? '<button disabled title="W projekcie z dostępem od architekta">🔒 Zapisz bieżący</button>' : `<button data-zap>+ Zapisz bieżący</button>${opt.INW ? '<button data-opt="INW">Najtańszy w budowie</button>' : ''}${opt.kN ? `<button data-opt="kN">Najtańszy po ${N} latach</button>` : ''}${opt.CO2N ? '<button data-opt="CO2N">Najniższy ślad CO₂</button>' : ''}`}</span></div>
      <table class="wk-tab wk-por-t"><thead><tr><th></th>${kol.map((c, j) => `<th class="${c.typ}">${esc(c.n)}${c.typ === 'zap' ? ` <a href="#" data-wcz="${j}" title="Wczytaj">↺</a> <a href="#" data-usun="${c.i}" title="Usuń">×</a>` : c.typ !== 'biez' && !(demo && c.typ === 'opt') ? ` <a href="#" data-wcz="${j}" title="Wczytaj">↺</a>` : ''}</th>`).join('')}</tr></thead><tbody>
        ${wierszP('Budowa', w => w.INW, zl, true)}
        ${wierszP('Czas budowy', w => w.tyg, v => `ok. ${lic(v)} tyg.`, true)}
        ${wierszP('Użytkowanie / rok', w => w.rocznie, zl, true)}
        ${wierszP(`Razem po ${N} latach`, w => w.kN, zl, true)}
        ${wierszP(`CO₂e po ${N} latach`, w => w.CO2N, v => lic(v / 1000, 1) + ' t', true)}
        ${wierszP('EP', w => w.EP, (v, w) => `<span class="${spelniaWT(w) ? 'ok' : 'zle'}">${lic(v)}</span>`, false)}
        <tr class="sep"><td colspan="${kol.length + 1}">Różnice w wyborach</td></tr>
        ${Object.keys(K).filter(k => !takSame(k)).map(k => `<tr class="wyb"><td>${esc(K[k].nazwa)}</td>${kol.map(c => demo && c.typ === 'opt' ? '<td class="zakryte">■■■■■ ■■■</td>' : `<td>${esc(krotko(k, c.s[k]))}</td>`).join('')}</tr>`).join('') || `<tr class="wyb"><td colspan="${kol.length + 1}">wszystkie warianty mają te same wybory</td></tr>`}
      </tbody></table>
      ${demo ? '<p class="wk-demo-p">🔒 Skład najtańszych wariantów – w projekcie z dostępem od architekta.</p>' : ''}
      ${!opt.INW ? '<p class="wk-zwrot">Żadna kombinacja nie spełnia WT 2021 przy obecnych założeniach.</p>' : ''}</div>`;
    const P_ = document.getElementById('wkPorownanie');
    P_.querySelector('[data-zap]')?.addEventListener('click', () => { zapisane.push({ nazwa: 'Wariant ' + String.fromCharCode(65 + zapisane.length % 26), sel: { ...sel } }); zapisz(); rysuj(); });
    P_.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => { sel = { ...opt[b.dataset.opt].sel }; zapisz(); rysuj(); });
    P_.querySelectorAll('[data-wcz]').forEach(a => a.onclick = e => { e.preventDefault(); sel = { ...kol[+a.dataset.wcz].s }; zapisz(); rysuj(); });
    P_.querySelectorAll('[data-usun]').forEach(a => a.onclick = e => { e.preventDefault(); zapisane.splice(+a.dataset.usun, 1); zapisz(); rysuj(); });
    onZmiana?.(W, sel);
  };
  el.querySelectorAll('select[data-k]').forEach(s => s.onchange = () => { sel[s.dataset.k] = s.value; zapisz(); rysuj(); });
  el.querySelectorAll('input[data-p]').forEach(i => i.oninput = () => { const v = parseFloat(i.value); if (isFinite(v)) { par[i.dataset.p] = v; zapisz(); rysuj(); } });
  el.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { sel = { ...D.presety[b.dataset.preset] }; zapisz(); rysuj(); });
  el.querySelector('[data-reset]').onclick = () => { sel = { ...D.projekt }; par = { ...D.parametry }; el.querySelectorAll('input[data-p]').forEach(i => i.value = par[i.dataset.p]); zapisz(); rysuj(); };
  rysuj();
}
