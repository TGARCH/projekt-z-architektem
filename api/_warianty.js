// Warianty i koszty dla dowolnego projektu: ilości liczone z modelu architektury (eksport IFC z Revita)
// + katalog opcji z szablonu (api/_dane/warianty_szablon.json – ten sam co w domu przykładowym).
// Liczone na żądanie przy każdym wczytaniu – nowy eksport IFC od razu zmienia ilości, nic nie trzeba przeliczać ręcznie.
// Obrys: siatka 10 cm z rzutów ścian każdej kondygnacji, zalewanie od zewnątrz → ściany zewnętrzne, pole i obwód obrysu.

const KR = 0.1;                                            // krok siatki [m]
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const tekst = e => `${e.typ || ''} ${e.material || ''} ${(e.warstwy || []).map(w => w[0]).join(' ')} ${e.komentarz || ''}`.toLowerCase();
const wyburzony = e => e.etap === 'wyburzony';
const dlug = e => Math.max(e.bbox[1][0] - e.bbox[0][0], e.bbox[1][1] - e.bbox[0][1]);
const grub = e => Math.min(e.bbox[1][0] - e.bbox[0][0], e.bbox[1][1] - e.bbox[0][1]);
const wys = e => e.bbox[1][2] - e.bbox[0][2];
const cm = v => (v > 20 ? v / 100 : v);                    // parametry Revita bywają w cm albo w m

function obrys(sciany) {
  // rzut ścian jednej kondygnacji na siatkę; zewnątrz = komórki osiągalne od brzegu bez przechodzenia przez ścianę
  const x0 = Math.min(...sciany.map(e => e.bbox[0][0])) - 3 * KR, y0 = Math.min(...sciany.map(e => e.bbox[0][1])) - 3 * KR;
  const x1 = Math.max(...sciany.map(e => e.bbox[1][0])) + 3 * KR, y1 = Math.max(...sciany.map(e => e.bbox[1][1])) + 3 * KR;
  const nx = Math.ceil((x1 - x0) / KR), ny = Math.ceil((y1 - y0) / KR);
  if (nx * ny > 4e6) return null;                          // budynek > ok. 200 × 200 m – poza zakresem
  const S = new Uint8Array(nx * ny), Z = new Uint8Array(nx * ny);
  const kom = e => [Math.floor((e.bbox[0][0] - x0) / KR), Math.ceil((e.bbox[1][0] - x0) / KR), Math.floor((e.bbox[0][1] - y0) / KR), Math.ceil((e.bbox[1][1] - y0) / KR)];
  for (const e of sciany) { const [a, b, c, d] = kom(e); for (let j = c; j < d; j++) for (let i = a; i < b; i++) S[j * nx + i] = 1; }
  const st = [0]; Z[0] = 1;
  while (st.length) {
    const k = st.pop(), i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const q = b * nx + a; if (!Z[q] && !S[q]) { Z[q] = 1; st.push(q); }
    }
  }
  let A = 0, P = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (Z[k]) continue; A++;
    if (i + 1 < nx && Z[k + 1]) P++; if (i > 0 && Z[k - 1]) P++; if (j + 1 < ny && Z[k + nx]) P++; if (j > 0 && Z[k - nx]) P++;
  }
  A *= KR * KR; P *= KR;
  const bboxA = (x1 - x0 - 6 * KR) * (y1 - y0 - 6 * KR);
  if (A < 0.25 * bboxA) return null;                       // obrys się nie zamyka (szczelina między ścianami) – siatka nieprzydatna
  const zew = new Set();
  for (const e of sciany) {
    const [a, b, c, d] = kom(e); let z = false;
    for (let j = Math.max(0, c - 1); j < Math.min(ny, d + 1) && !z; j++) for (let i = Math.max(0, a - 1); i < Math.min(nx, b + 1); i++) if (Z[j * nx + i]) { z = true; break; }
    if (z) zew.add(e.id);
  }
  return { A, P, zew, srodek: [(x0 + x1) / 2, (y0 + y1) / 2], rozp: [x1 - x0 - 6 * KR, y1 - y0 - 6 * KR] };
}
function obrysProst(sciany) {                              // awaryjnie: prostokąt otaczający, ściany przy jego krawędziach = zewnętrzne
  const x0 = Math.min(...sciany.map(e => e.bbox[0][0])), y0 = Math.min(...sciany.map(e => e.bbox[0][1]));
  const x1 = Math.max(...sciany.map(e => e.bbox[1][0])), y1 = Math.max(...sciany.map(e => e.bbox[1][1]));
  const zew = new Set(sciany.filter(e => e.bbox[0][0] - x0 < 0.6 || x1 - e.bbox[1][0] < 0.6 || e.bbox[0][1] - y0 < 0.6 || y1 - e.bbox[1][1] < 0.6).map(e => e.id));
  return { A: (x1 - x0) * (y1 - y0), P: 2 * (x1 - x0 + y1 - y0), zew, srodek: [(x0 + x1) / 2, (y0 + y1) / 2], rozp: [x1 - x0, y1 - y0], prost: true };
}
function polePolaci(e) {                                   // pole połaci z siatki trójkątów (ścianki skierowane w górę)
  if (!e.v || !e.t) return 0; let s = 0;
  for (let i = 0; i < e.t.length; i += 3) {
    const [a, b, c] = [e.t[i], e.t[i + 1], e.t[i + 2]].map(k => [e.v[3 * k], e.v[3 * k + 1], e.v[3 * k + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n);
    if (L > 0 && n[2] / L > 0.15) s += L / 2;
  }
  return s;
}
const nakladaSie = (a, b) => { const ox = Math.min(a[1][0], b[1][0]) - Math.max(a[0][0], b[0][0]), oy = Math.min(a[1][1], b[1][1]) - Math.max(a[0][1], b[0][1]);
  const pa = (a[1][0] - a[0][0]) * (a[1][1] - a[0][1]); return ox > 0 && oy > 0 && ox * oy > 0.5 * Math.min(pa, (b[1][0] - b[0][0]) * (b[1][1] - b[0][1])); };

export function ilosciZModelu(model) {
  const E = (model.elementy || []).filter(e => e.bbox && !wyburzony(e)), uw = [];
  const sciany = E.filter(e => e.kat === 'sciana' && !/fundament/i.test(e.kondygnacja || '') && dlug(e) > 0.3 && wys(e) > 0.5);
  if (sciany.length < 3) throw new Error('W modelu jest za mało ścian, żeby ustalić obrys budynku.');
  // kondygnacje: wg poziomu „Kondygnacja” z Revita, a gdy brak – wg spodu ściany co 1 m
  const grupy = new Map();
  for (const e of sciany) { const k = e.kondygnacja || 'z' + Math.round(e.bbox[0][2]); if (!grupy.has(k)) grupy.set(k, []); grupy.get(k).push(e); }
  const kond = [...grupy.values()].map(L => ({ L, o: obrys(L) || obrysProst(L), z0: Math.min(...L.map(e => e.bbox[0][2])) })).sort((a, b) => a.z0 - b.z0);

  // „Funkcja” typu ściany z Revita (Zewnętrzna / Wewnętrzna …) – gdy jest w modelu, ma pierwszeństwo przed obrysem z siatki
  const zFunkcja = sciany.filter(e => e.funkcja);
  const zew = zFunkcja.length >= 0.6 * sciany.length
    ? new Set(sciany.filter(e => /zewn|exterior/i.test(e.funkcja || '')).map(e => e.id))
    : new Set(kond.flatMap(k => [...k.o.zew]));
  // obrys główny: największy zamknięty obrys kondygnacji z pomieszczeniami (murki, przyziemie, komin się nie liczą)
  const zPom = new Set((model.pomieszczenia || []).map(p => p.kondygnacja).filter(Boolean));
  const kand = [kond.filter(k => !k.o.prost && zPom.has(k.L[0].kondygnacja)), kond.filter(k => !k.o.prost), kond].find(L => L.length);
  const glowna = kand.reduce((a, k) => k.o.A > a.o.A ? k : a);
  if (glowna.o.prost) uw.push(`Obrys kondygnacji ${glowna.L[0].kondygnacja || ''} nie zamyka się (szczelina między ścianami w modelu) – przyjęto prostokąt otaczający.`);
  const { A, P } = glowna.o;
  // prostokąt zastępczy o tym samym polu i obwodzie co obrys (kalkulator liczy na prostokącie)
  const s = P / 2, del = Math.max(0, s * s / 4 - A), X = s / 2 + Math.sqrt(del), Y = s / 2 - Math.sqrt(del);
  const scZ = sciany.filter(e => zew.has(e.id)), scW = sciany.filter(e => !zew.has(e.id));
  // strefa ogrzewana w pionie: od podłogi najniższego pomieszczenia do wierzchu stropu nad najwyższym (ściany szczytowe i kolankowe poddasza nieużytkowego pominięte)
  const NIEOGRZ = /nieużytk|nieuzytk|gara[zż]|taras|balkon|loggi|strych|wiata/i, P0 = model.pomieszczenia || [];
  const poza = new Set(P0.filter(p => NIEOGRZ.test((p.uzytkowanie || '') + ' ' + (p.nazwa || ''))).map(p => p.numer).filter(Boolean));
  const pomEl = E.filter(e => e.kat === 'pomieszczenie' && !NIEOGRZ.test(e.typ + ' ' + (e.komentarz || '')) && ![...poza].some(n => (e.typ + ' ' + (e.komentarz || '')).includes(n)));
  let zlo = Math.min(...sciany.map(e => e.bbox[0][2])), zhi = Math.max(...sciany.map(e => e.bbox[1][2]));
  if (pomEl.length) {
    zlo = Math.min(...pomEl.map(e => e.bbox[0][2])); const top = Math.max(...pomEl.map(e => e.bbox[1][2]));
    const nad = E.filter(e => e.kat === 'strop' && e.bbox[0][2] > top - 0.15 && e.bbox[0][2] < top + 0.8).sort((a, b) => a.bbox[0][2] - b.bbox[0][2])[0];
    zhi = nad ? nad.bbox[1][2] : top + 0.3;
  }
  const wysZ = e => Math.max(0, Math.min(e.bbox[1][2], zhi) - Math.max(e.bbox[0][2], zlo));
  const warstwa = e => /\b(eps|xps|wełn|welna|styropian|ocieplen|izolac|tynk|okładz|okladz)/i.test(e.typ || '') && grub(e) < 0.26;
  const Abrutto = scZ.filter(e => !warstwa(e)).reduce((t, e) => t + dlug(e) * wysZ(e), 0);
  // grubość ściany zewn.: bez osobno modelowanych warstw ocieplenia / okładzin (EPS, wełna, XPS, tynk)
  const tZew = scZ.filter(e => !warstwa(e)).map(grub).sort((a, b) => a - b), t0 = tZew.length ? tZew[Math.floor(tZew.length / 2)] : 0.4;
  const h = Abrutto / P;
  const [cx, cy] = glowna.o.srodek, [RX, RY] = glowna.o.rozp;
  const strona = e => { const px = (e.bbox[0][0] + e.bbox[1][0]) / 2, py = (e.bbox[0][1] + e.bbox[1][1]) / 2, dx = (px - cx) / (RX / 2), dy = (py - cy) / (RY / 2);
    return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '+x' : '-x') : (dy > 0 ? '+y' : '-y'); };
  const wymOtw = e => { const w = e.wymiary || {}, sz = w['Szerokość'] ?? w['Szerokosc'], wy = w['Wysokość'] ?? w['Wysokosc'];
    return sz && wy ? [cm(sz), cm(wy)] : [dlug(e), wys(e)]; };
  const wScianie = (e, L) => { const px = (e.bbox[0][0] + e.bbox[1][0]) / 2, py = (e.bbox[0][1] + e.bbox[1][1]) / 2, pz = (e.bbox[0][2] + e.bbox[1][2]) / 2;
    return L.some(s => px > s.bbox[0][0] - 0.2 && px < s.bbox[1][0] + 0.2 && py > s.bbox[0][1] - 0.2 && py < s.bbox[1][1] + 0.2 && pz > s.bbox[0][2] - 0.2 && pz < s.bbox[1][2] + 0.2); };
  const dachowe = e => /dach|gzl|vkl|roof|połaciow/i.test(e.typ || '');
  const wStrefie = e => (e.bbox[0][2] + e.bbox[1][2]) / 2 > zlo - 0.3 && (e.bbox[0][2] + e.bbox[1][2]) / 2 < zhi;
  const okna = E.filter(e => e.kat === 'okno' && !dachowe(e) && wStrefie(e) && (wScianie(e, scZ) || !wScianie(e, scW))).map(e => { const [a, b] = wymOtw(e); return { typ: String(e.typ || '').split(': ').pop(), szer_m: r2(a), wys_m: r2(b), strona: strona(e) }; });
  const drzwi = E.filter(e => e.kat === 'drzwi' && wStrefie(e) && (wScianie(e, scZ) || /wejś|zewn|tarasow|balkon/i.test(e.typ || ''))).map(e => { const [a, b] = wymOtw(e); return { typ: String(e.typ || '').split(': ').pop(), szer_m: r2(a), wys_m: r2(b), strona: strona(e) }; });
  if (!okna.length) uw.push('W modelu nie ma okien w ścianach zewnętrznych – zyski słoneczne i koszt okien pominięte.');
  if (!drzwi.length) uw.push('Nie rozpoznano drzwi zewnętrznych (drzwi w ścianie zewnętrznej albo „wejściowe” w nazwie typu).');
  // ściany działowe: wewnętrzne do 16 cm; nośne wewnętrzne nie są wariantowane
  const dz = scW.filter(e => grub(e) <= 0.16 && e.nosna !== true && e.etap !== 'istniejący');   // przy przebudowie wariantowane tylko nowe działowe
  const Adz = dz.reduce((t, e) => t + (e.wymiary?.['Powierzchnia'] && e.wymiary['Powierzchnia'] < dlug(e) * wys(e) * 1.2 ? e.wymiary['Powierzchnia'] : dlug(e) * wys(e)), 0);
  // dach: warstwy tej samej połaci liczone raz (największa), inne połacie sumowane
  // pole z siatki: „Powierzchnia” połaci rozbitej w IFC na części jest powierzchnią całego dachu
  const dachy = E.filter(e => e.kat === 'dach').map(e => ({ e, a: polePolaci(e) || e.wymiary?.['Powierzchnia'] || 0 })).filter(x => x.a > 1).sort((a, b) => b.a - a.a);
  const wziete = []; for (const d of dachy) if (!wziete.some(w => nakladaSie(w.e.bbox, d.e.bbox))) wziete.push(d);
  let Adach = wziete.reduce((t, d) => t + d.a, 0);
  if (!Adach) { Adach = A * 1.05; uw.push('W modelu nie ma dachu – przyjęto dach płaski o powierzchni obrysu.'); }
  // pomieszczenia: powierzchnia ogrzewana bez nieużytkowych, garażu, tarasów i balkonów
  const ogrz = P0.filter(p => !NIEOGRZ.test((p.uzytkowanie || '') + ' ' + (p.nazwa || '')));
  let Af = ogrz.reduce((t, p) => t + (p.powierzchnia || 0), 0), V = ogrz.reduce((t, p) => t + (p.objetosc || 0), 0);
  const wysP = ogrz.filter(p => p.wysokosc).map(p => p.wysokosc);
  let hp = wysP.length ? wysP.reduce((a, b) => a + b, 0) / wysP.length : Math.max(2.5, glowna.L.reduce((a, e) => Math.max(a, wys(e)), 0) - 0.3);
  if (hp > 20) hp /= 100;
  if (!Af) { Af = kond.reduce((t, k) => t + k.o.A, 0) * 0.8; uw.push('W modelu nie ma pomieszczeń – powierzchnię ogrzewaną przyjęto jako 80% obrysu kondygnacji. Eksportuj pomieszczenia.'); }
  if (!V) V = Af * hp;
  const PROF = [[/kuchni|aneks/i, 'KUCHNIA', 50], [/łazien|lazien/i, 'LAZIENKA', 50], [/\bwc\b|toalet|ubikac/i, 'WC', 30], [/pralni|suszarn/i, 'PRALNIA', 20], [/spiżar|spizar|garderob/i, 'GARDEROBA', 15]];
  let went = ogrz.flatMap(p => { const f = PROF.find(([re]) => re.test(p.nazwa || '')); return f ? [{ pom: `${p.numer || ''} ${p.nazwa}`.trim(), profil: f[1], m3h: f[2] }] : []; });
  if (!went.length) { went = [{ pom: 'kuchnia (założenie)', profil: 'KUCHNIA', m3h: 50 }, { pom: 'łazienka (założenie)', profil: 'LAZIENKA', m3h: 50 }]; uw.push('Nie rozpoznano kuchni ani łazienki w nazwach pomieszczeń – wywiew przyjęto 2 × 50 m³/h.'); }
  const role = { zew: scZ.map(e => e.id), dz: dz.map(e => e.id), dach: wziete.map(d => d.e.id) };
  return {
    ilosci: { zew_dl_m: r3(X), zew_szer_m: r3(Y), h_obudowy_m: r3(h), grubosc_sciany_projekt_m: r3(t0), A_f_projekt_m2: r2(Af), V_projekt_m3: r2(V), wys_pom_m: r2(hp),
      okna, drzwi_zew: drzwi, A_dzialowe_m2: r2(Adz), A_dach_m2: r2(Adach), wentylacja_wywiew: went,
      obrys_m2: r2(A), obwod_m: r2(P), kondygnacje: kond.length, zrodlo: 'model BIM projektu – liczone automatycznie' },
    role, uwagi: uw, scZ,
  };
}

// wybór „projektu” z materiału ścian zewnętrznych; reszta – rozsądne domyślne, do zmiany w kalkulatorze
function wyborProjektu(scZ, t0) {
  const t = scZ.map(tekst).join(' ');
  const sc = /drewn|szkielet|c24|kvh|osb|wood/.test(t) ? 'WOODCORE' : /komórk|komork|ytong|gazobet|\bbk\b|solbet/.test(t) ? (t0 < 0.43 ? 'SZ_BK18_EPS_T' : 'SZ_BK24_EPS_T')
    : /wełn|welna|mineral/.test(t) ? 'SZ_MAX188_WM_T' : t0 >= 0.45 ? 'SZ_MAX25_EPS_T' : 'SZ_MAX188_EPS_T';
  return { sciany_zew: sc, elewacja: 'TYNK', dzialowe: sc === 'WOODCORE' ? 'SD_GK12' : 'SD_MAX115_T', strop: sc === 'WOODCORE' ? 'ST_DR_W30' : 'ST_POD_PODD',
    podloga: 'PG_EPS15', dach: 'D_BMOD', okna: 'OK_PCV', ogrzewanie: 'PC_PW', wentylacja: 'REKU', pv: 'PV0' };
}

export function wariantyZModelu(model, szablon) {
  const Q = ilosciZModelu(model), K = JSON.parse(JSON.stringify(szablon.kategorie)), Af = Q.ilosci.A_f_projekt_m2;
  const reku = K.wentylacja.opcje.find(o => o.id === 'REKU'); if (reku && Af > 150) reku.koszt = Math.round(reku.koszt * Af / 150 / 100) * 100;
  const projekt = wyborProjektu(Q.scZ, Q.ilosci.grubosc_sciany_projekt_m);
  const nazwaSc = K.sciany_zew.opcje.find(o => o.id === projekt.sciany_zew)?.nazwa || '';
  return {
    ilosci: Q.ilosci, kategorie: K, projekt,
    presety: {
      [`Projekt (${nazwaSc})`]: projekt,
      'Tradycyjny murowany': { ...projekt, sciany_zew: 'SZ_MAX188_EPS_T', dzialowe: 'SD_BK8', strop: 'ST_POD_PODD' },
      'Prefabrykat drewniany': { ...projekt, sciany_zew: 'WOODCORE', dzialowe: 'SD_GK12', strop: 'ST_DR_W30' },
      'Najtaniej w budowie': { ...projekt, sciany_zew: 'SZ_BK18_EPS_T', ogrzewanie: 'EL', wentylacja: 'GRAW' },
      'Gaz + grawitacja': { ...projekt, sciany_zew: 'SZ_MAX188_EPS_T', ogrzewanie: 'GAZ', wentylacja: 'GRAW' },
      'Premium trwałe': { ...projekt, elewacja: 'KLINKIER', dach: 'D_DACHOWKA', okna: 'OK_ALU', ogrzewanie: 'PC_GR', pv: 'PV5', strop: 'ST_DR_W35', podloga: 'PG_EPS20' },
    },
    parametry: szablon.parametry,
    czas_baza_tyg: Math.round(13 * Math.sqrt(Math.max(Af, 30) / 55)),   // 13 tyg. dla ok. 55 m² (dom przykładowy), rośnie wolniej niż powierzchnia
    zrodla: szablon.zrodla, role: Q.role, uwagi: Q.uwagi, automat: true,
  };
}
