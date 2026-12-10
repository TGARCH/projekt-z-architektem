// Powiązanie projektu z budynkiem z Działki z Architektem: obrót modelu względem północy, wejście, elewacje.
// Model (IFC → JSON) leży na siatce ortogonalnej; kąt ustalamy przy łączeniu: wymiary budynku wybierają 0/180 albo 90/270,
// a wejście (drzwi „wejściowe” w modelu ↔ „+ wejście” w Działce) rozstrzyga między przeciwnymi kierunkami.
export const API = 'https://dzialka-z-architektem.vercel.app/api/powiazania';
const STRONY = ['północna', 'północno-wschodnia', 'wschodnia', 'południowo-wschodnia', 'południowa', 'południowo-zachodnia', 'zachodnia', 'północno-zachodnia'];
export const strona = az => STRONY[Math.round(((az % 360) + 360) % 360 / 45) % 8];
const norm = a => ((a % 360) + 360) % 360;
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const kod = () => { try { return localStorage.getItem('pza-kod-dzialki') || ''; } catch { return ''; } };
const zapiszKod = k => { try { localStorage.setItem('pza-kod-dzialki', k); } catch { } };
export const zapisane = nr => { try { return JSON.parse(localStorage.getItem('pza-pow-' + nr) || 'null'); } catch { return null; } };
const zapamietaj = (nr, w) => { try { localStorage.setItem('pza-pow-' + nr, JSON.stringify(w)); } catch { } };
async function api(q = '', o = {}) {
  const r = await fetch(API + q, { ...o, headers: { 'x-kod': kod(), 'content-type': 'application/json', ...(o.headers || {}) } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.blad || 'błąd ' + r.status); return j;
}

// obrys i wejście modelu w układzie przeglądarki (x, y)
export function obrysModelu(m) {
  const E = m.elementy.filter(e => e.kat === 'sciana' || e.kat === 'panel');
  const mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
  for (const e of E) for (let i = 0; i < 2; i++) { mn[i] = Math.min(mn[i], e.bbox[0][i]); mx[i] = Math.max(mx[i], e.bbox[1][i]); }
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2];
  const d = m.elementy.find(e => e.kat === 'drzwi' && /wejści|WEJŚCIE/i.test(`${e.typ} ${e.komentarz}`));
  const w = d ? [(d.bbox[0][0] + d.bbox[1][0]) / 2, (d.bbox[0][1] + d.bbox[1][1]) / 2] : null;
  return { mn, mx, c, Lx: mx[0] - mn[0], Ly: mx[1] - mn[1], wejscie: w, drzwi: d?.typ || null };
}
// strona modelu, na której leży punkt: +x, -x, +y, -y
const stronaModelu = (o, p) => { const dx = (p[0] - o.c[0]) / (o.Lx / 2), dy = (p[1] - o.c[1]) / (o.Ly / 2); return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '+x' : '-x') : (dy > 0 ? '+y' : '-y'); };
const KAT_STRONY = { '+x': 0, '+y': 90, '-x': 180, '-y': 270 }; // kierunek normalnej w układzie modelu (od osi x, przeciwnie do zegara)
// φ — kąt osi x modelu od wschodu (przeciwnie do zegara); azymut = 90 − kąt
export const elewacje = phi => Object.fromEntries(Object.entries(KAT_STRONY).map(([s, a]) => [s, { az: norm(90 - (phi + a)), nazwa: strona(90 - (phi + a)) }]));

export function dopasuj(m, bud) {
  const o = obrysModelu(m), a = bud.obrot_osi_dl_st, w = bud.wymiary_m || {};
  let kand = [a, a + 90, a + 180, a + 270].map(norm), powod = 'brak wymiarów budynku w Działce – wszystkie 4 obroty możliwe';
  if (w.dl && w.tr) {
    const rown = Math.abs(o.Lx - w.dl) + Math.abs(o.Ly - w.tr), prost = Math.abs(o.Lx - w.tr) + Math.abs(o.Ly - w.dl);
    kand = (rown <= prost ? [a, a + 180] : [a + 90, a + 270]).map(norm);
    powod = `model ${o.Lx.toFixed(2)} × ${o.Ly.toFixed(2)} m, Działka ${w.dl} × ${w.tr} m → ${rown <= prost ? 'osie zgodne' : 'osie zamienione'}`;
  }
  const wej = (bud.elementy || []).find(e => e.rodzaj === 'wej' && e.punkt_m);
  let wybor = kand[0], pewne = false, opisWej = '';
  if (o.wejscie && wej) {
    const sm = stronaModelu(o, o.wejscie), docel = wej.azymut_st;
    const ocena = kand.map(phi => ({ phi, roz: Math.abs(((elewacje(phi)[sm].az - docel + 540) % 360) - 180) })).sort((x, y) => x.roz - y.roz);
    wybor = ocena[0].phi; pewne = ocena[0].roz < 30 && (ocena.length < 2 || ocena[1].roz - ocena[0].roz > 60);
    opisWej = `wejście w modelu (${o.drzwi}) ↔ wejście w Działce na elewacji ${wej.elewacja}`;
  } else opisWej = !o.wejscie ? 'w modelu brak drzwi z „wejściowe” / „WEJŚCIE” w nazwie' : 'w Działce budynek nie ma „+ wejście”';
  return { o, kand, wybor, pewne, powod, opisWej };
}

// podgląd: rzut budynku w świecie (północ u góry), wejście, nazwy elewacji
export function podglad(o, phi) {
  const S = 220, R = Math.hypot(o.Lx, o.Ly) / 2, k = (S / 2 - 46) / R, a = phi * Math.PI / 180;
  const T = ([x, y]) => { const dx = x - o.c[0], dy = y - o.c[1], wx = Math.cos(a) * dx - Math.sin(a) * dy, wy = Math.sin(a) * dx + Math.cos(a) * dy; return [S / 2 + wx * k, S / 2 - wy * k]; };
  const P = [[o.mn[0], o.mn[1]], [o.mx[0], o.mn[1]], [o.mx[0], o.mx[1]], [o.mn[0], o.mx[1]]].map(T);
  const E = elewacje(phi), sr = { '+x': [o.mx[0], o.c[1]], '-x': [o.mn[0], o.c[1]], '+y': [o.c[0], o.mx[1]], '-y': [o.c[0], o.mn[1]] };
  const lab = Object.entries(sr).map(([s, p]) => { const [x, y] = T(p), dx = x - S / 2, dy = y - S / 2, l = Math.hypot(dx, dy) || 1; return `<text x="${(x + dx / l * 22).toFixed(1)}" y="${(y + dy / l * 22 + 4).toFixed(1)}" text-anchor="middle" font-size="11">${esc(E[s].nazwa)}</text>`; }).join('');
  const w = o.wejscie ? T(o.wejscie) : null;
  return `<svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" style="background:#fafafa;border:1px solid #dedede;border-radius:10px;max-width:100%">
    <polygon points="${P.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="#e9e5dd" stroke="#111" stroke-width="1.5"/>
    ${w ? `<circle cx="${w[0].toFixed(1)}" cy="${w[1].toFixed(1)}" r="5" fill="#111"/><text x="${w[0].toFixed(1)}" y="${(w[1] - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700">wejście</text>` : ''}
    ${lab}<g transform="translate(${S - 18},22)"><path d="M0,-14 L6,6 L0,2 L-6,6 Z" fill="#111"/><text y="18" text-anchor="middle" font-size="10" font-weight="700">N</text></g></svg>`;
}

// panel na stronie projektu
export async function panel(el, p, wczytajModel) {
  const nr = p.numer;
  const naglowek = `<h2 style="margin:28px 0 6px">Powiązanie z Działką z Architektem</h2><p class="lead">Lokalizacja, rzędne i strony świata budynku z zagospodarowania. Kąt ustalany przy łączeniu – model w Revicie zostaje na siatce ortogonalnej.</p>`;
  const zKodem = async () => {
    el.innerHTML = naglowek + '<p class="lead">Wczytuję…</p>';
    let w = null; try { w = await api('?numer=' + encodeURIComponent(nr)); } catch (e) { if (!/Brak powiązania/.test(e.message)) { el.innerHTML = naglowek + `<p class="werdykt">${esc(e.message)}</p>`; return bezKodu(true); } }
    if (w && w.projekt_dane) {
      const d = w.projekt_dane, b = d.budynki[0], m = await wczytajModel(), o = obrysModelu(m), E = elewacje(w.obrot_modelu_st);
      zapamietaj(nr, { phi: w.obrot_modelu_st, elewacje: E, dzialka: d.dzialka, budynek: b?.oznaczenie });
      el.innerHTML = naglowek + `<div class="karta blok" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;max-width:900px">
        <div><div class="nz">Budynek ${esc(b?.oznaczenie || '?')} · ${esc(d.nazwa)}</div>
        <div class="op">Działka ${esc(d.dzialka.numer)}, obręb ${esc(d.dzialka.obreb)}, ${esc(d.dzialka.gmina)}${b?.poziom_zero_m_npm != null ? ` · ±0,00 = ${b.poziom_zero_m_npm} m n.p.m.` : ''}</div>
        <table class="pola" style="min-width:0;margin-top:8px"><tr><th>Strona modelu</th><th>Elewacja</th><th>Azymut</th></tr>
        ${Object.entries(E).map(([s, x]) => `<tr><td>${s}</td><td>${esc(x.nazwa)}</td><td>${x.az.toFixed(0)}°</td></tr>`).join('')}</table>
        <div class="st">Wejście: ${esc(w.wejscie || '–')} · potwierdzono ${new Date(w.potwierdzono).toLocaleString('pl-PL')}</div>
        <div class="podlinki"><a href="#" data-zmien>Zmień powiązanie</a></div></div>${podglad(o, w.obrot_modelu_st)}</div>`;
      el.querySelector('[data-zmien]').onclick = e => { e.preventDefault(); wybor(); };
      return;
    }
    wybor();
  };
  const bezKodu = (blad) => {
    el.innerHTML = naglowek + `<div class="karta blok" style="max-width:520px">${blad ? '<p class="werdykt">Kod nie pasuje albo brak połączenia z Działką.</p>' : ''}
      <label class="op">Kod administratora Działki z Architektem<br><input id="pzaKod" type="password" style="min-height:40px;width:100%;margin-top:6px;border:1px solid #dedede;border-radius:10px;padding:0 10px;font:inherit"></label>
      <div class="podlinki"><a href="#" data-ok>Połącz</a></div><p class="st">Kod zostaje tylko w tej przeglądarce.</p></div>`;
    el.querySelector('[data-ok]').onclick = e => { e.preventDefault(); zapiszKod(el.querySelector('#pzaKod').value.trim()); zKodem(); };
  };
  const wybor = async () => {
    el.innerHTML = naglowek + '<p class="lead">Wczytuję projekty z Działki…</p>';
    let L; try { L = (await api('?lista=1')).lista; } catch (e) { return bezKodu(true); }
    el.innerHTML = naglowek + `<div class="karta blok" style="max-width:900px">
      <label class="op">Projekt w Działce z Architektem<br><select id="pzaProj" style="min-height:40px;width:100%;margin-top:6px"><option value="">— wybierz —</option>${L.map(x => `<option value="${esc(x.id)}">${esc(x.nazwa)} · ${esc(x.dzialka)}</option>`).join('')}</select></label>
      <label class="op" style="display:block;margin-top:10px">Budynek<br><select id="pzaBud" style="min-height:40px;width:100%;margin-top:6px" disabled></select></label>
      <div id="pzaWynik" style="margin-top:12px"></div></div>`;
    let D = null;
    const sp = el.querySelector('#pzaProj'), sb = el.querySelector('#pzaBud'), wy = el.querySelector('#pzaWynik');
    sp.onchange = async () => {
      sb.disabled = true; sb.innerHTML = ''; wy.innerHTML = ''; if (!sp.value) return;
      D = await api('?id=' + encodeURIComponent(sp.value));
      sb.innerHTML = '<option value="">— wybierz —</option>' + D.budynki.map(b => `<option value="${esc(b.id)}">Budynek ${esc(b.oznaczenie)} · ${esc(b.stan)}${b.wymiary_m?.dl ? ` · ${b.wymiary_m.dl} × ${b.wymiary_m.tr} m` : ''}</option>`).join('');
      sb.disabled = false; if (D.budynki.length === 1) { sb.value = D.budynki[0].id; sb.onchange(); }
    };
    sb.onchange = async () => {
      wy.innerHTML = ''; const b = D?.budynki.find(x => String(x.id) === sb.value); if (!b) return;
      const m = await wczytajModel(), R = dopasuj(m, b); let phi = R.wybor;
      const rysuj = () => {
        const E = elewacje(phi), sw = R.o.wejscie ? E[stronaModelu(R.o, R.o.wejscie)].nazwa : null;
        wy.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px">
          <div><p class="op" style="margin:0 0 6px"><b>${sw ? `Wejście: elewacja ${esc(sw)}` : 'Wejście nieustalone'}</b></p>
          <p class="st" style="margin:0">${esc(R.powod)}<br>${esc(R.opisWej)}</p>
          ${R.pewne ? '<p class="op" style="color:#1f8a4c;margin:8px 0 0">Wejścia się pokrywają – obrót jednoznaczny.</p>' : `<p class="werdykt">Obrót niejednoznaczny – sprawdź podgląd i w razie potrzeby obróć.</p>`}
          <div class="podlinki">${R.kand.length > 1 ? '<a href="#" data-obroc>Obróć do następnej możliwości</a>' : ''}<a href="#" data-zapisz>Potwierdź powiązanie</a></div></div>${podglad(R.o, phi)}</div>`;
        wy.querySelector('[data-obroc]')?.addEventListener('click', e => { e.preventDefault(); phi = R.kand[(R.kand.indexOf(phi) + 1) % R.kand.length]; rysuj(); });
        wy.querySelector('[data-zapisz]').onclick = async e => { e.preventDefault(); e.target.textContent = 'Zapisuję…';
          try { await api('', { method: 'POST', body: JSON.stringify({ numer: nr, projekt: sp.value, budynek: b.id, obrot_modelu_st: phi, wejscie: sw ? 'elewacja ' + sw : '' }) }); zKodem(); }
          catch (er) { e.target.textContent = 'Błąd: ' + er.message; } };
      };
      rysuj();
    };
  };
  if (!kod()) bezKodu(false); else zKodem();
}
