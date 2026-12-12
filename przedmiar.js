// Przedmiar robót i kosztorys szacunkowy – liczone na żądanie z modelu BIM, wybranego wariantu i cennika robót.
// Ilości: model (pomieszczenia, otwory, wyposażenie, teren) + geometria obudowy z kalkulatora wariantów.
import { oblicz } from './warianty.js';

const DZIALY = ['01 Roboty przygotowawcze', '02 Roboty ziemne', '03 Fundamenty i izolacje', '04 Ściany i konstrukcja', '05 Stropy', '06 Dach',
  '07 Stolarka okienna i drzwiowa', '08 Ocieplenie i elewacja', '09 Tynki i sufity', '10 Posadzki i podłogi', '11 Okładziny i wyposażenie łazienki',
  '12 Malowanie', '13 Instalacja elektryczna', '14 Instalacja wod-kan', '15 Instalacja c.o. i źródło ciepła', '16 Wentylacja', '17 OZE', '18 Zagospodarowanie terenu'];

export function przedmiar(D, model, sel, par, C) {
  const W = oblicz(D, sel, par), Q = D.ilosci, o = W.o;
  const cen = n => C.find(c => c.nazwa === n);
  const poz = [], dzial = i => DZIALY[i - 1];
  // pozycja z cennika (nazwa musi istnieć w cenniku) albo własna (założenie)
  const dodaj = (d, nazwa, ilosc, obmiar, wlasna) => {
    if (!(ilosc > 0)) return;
    const c = wlasna || cen(nazwa);
    if (!c) { poz.push({ dzial: dzial(d), nazwa, j: '?', ilosc, obmiar, mat: 0, rob: 0, brak: true }); return; }
    poz.push({ dzial: dzial(d), nazwa, j: c.j, ilosc: Math.round(ilosc * 100) / 100, obmiar, mat: c.mat, rob: c.rob, zal: !!wlasna, uw: c.uw || '' });
  };
  const X = Q.zew_dl_m, Y = Q.zew_szer_m, t = o.sciany_zew.grubosc_m, h = Q.h_obudowy_m, hp = Q.wys_pom_m;
  const Pz = 2 * (X + Y), Lc = Pz - 4 * t, Aw = W.Aw;
  const E = model.elementy, typ = re => E.filter(e => re.test(e.typ || ''));
  const dl = re => typ(re).reduce((s, e) => s + (e.wymiary?.['Długość'] || 0) / 100, 0);
  const pow = re => typ(re).reduce((s, e) => s + (e.wymiary?.['Powierzchnia'] || 0), 0);
  // pomieszczenia ogrzewane wszystkich kondygnacji (bez nieużytkowych, garażu, tarasów); bez pomieszczeń w modelu – powierzchnia z wariantów
  const parter = (model.pomieszczenia || []).filter(p => !/nieużytk|nieuzytk|gara[zż]|taras|balkon|loggi|strych|wiata/i.test((p.uzytkowanie || '') + ' ' + (p.nazwa || '')));
  const Af = parter.reduce((s, p) => s + p.powierzchnia, 0) || Q.A_f_projekt_m2;
  const otw = [...Q.okna, ...Q.drzwi_zew], obwOkien = Q.okna.reduce((s, x) => s + 2 * (x.szer_m + x.wys_m), 0), szerOkien = Q.okna.reduce((s, x) => s + x.szer_m, 0);
  const mur = o.sciany_zew.murowana, f = (v, d = 2) => (+v).toLocaleString('pl-PL', { maximumFractionDigits: d });
  const drzwiWew = Math.max(0, E.filter(e => e.kat === 'drzwi' && !/wyburz|rozbi/i.test(e.etap_nazwa || '')).length - Q.drzwi_zew.length);
  const szt = re => typ(re).length;

  // 01–02
  dodaj(1, 'Zagospodarowanie placu budowy (ogrodzenie, zaplecze, WC)', 1, '1 kpl');
  dodaj(1, 'Rozdzielnica budowlana – tymczasowe zasilanie budowy', 1, '1 kpl');
  dodaj(1, 'Tymczasowe przyłącze wody na budowę', 1, '1 kpl');
  const Ahum = (X + 4) * (Y + 4), Vwyk = Lc * 0.8 * 1.2;
  dodaj(2, 'Zdjęcie humusu mechanicznie', Ahum, `(${f(X)} + 4) × (${f(Y)} + 4)`);
  dodaj(2, 'Wykopy mechaniczne pod fundamenty', Vwyk, `ława w osi ${f(Lc)} m × 0,80 × 1,20`);
  dodaj(2, 'Zasypanie wykopów z zagęszczeniem', Vwyk * 0.5, '50% wykopu');
  dodaj(2, 'Wywóz nadmiaru ziemi', Vwyk * 0.5 + Ahum * 0.2, '50% wykopu + humus 0,20 m');
  dodaj(2, 'Podsypka piaskowa zagęszczana pod posadzkę', Aw * 0.2, `${f(Aw)} m² × 0,20`);
  // 03
  dodaj(3, 'Ławy fundamentowe żelbetowe C20/25 (deskowanie + zbrojenie)', Lc * 0.6 * 0.35, `${f(Lc)} × 0,60 × 0,35`);
  dodaj(3, 'Ściany fundamentowe z bloczków betonowych 24 cm', Lc * 0.8, `${f(Lc)} × 0,80`);
  dodaj(3, 'Izolacja przeciwwilgociowa pozioma', Lc * 0.6 + Aw, `ławy ${f(Lc)} × 0,60 + posadzka ${f(Aw)}`);
  dodaj(3, 'Hydroizolacja pionowa ścian fundamentowych (masa KMB)', Lc * 0.8, `${f(Lc)} × 0,80`);
  dodaj(3, 'Ocieplenie ścian fundamentowych XPS 10 cm', Pz * 0.8, `obwód ${f(Pz)} × 0,80`);
  dodaj(3, 'Beton podkładowy C8/10 gr. 10 cm', Aw, 'pow. wewnątrz ścian');
  const dEPS = { PG_EPS12: 12, PG_EPS15: 15, PG_EPS20: 20 }[o.podloga.id] || 15, cE = cen('Ocieplenie podłogi na gruncie EPS 100 gr. 15 cm');
  if (cE) dodaj(3, `Ocieplenie podłogi na gruncie EPS 100 gr. ${dEPS} cm`, Aw, 'pow. wewnątrz ścian', { ...cE, mat: Math.round(cE.mat * dEPS / 15), uw: 'cena materiału przeliczona z 15 cm' });
  // 04
  if (o.sciany_zew.id === 'WOODCORE') dodaj(4, 'Ściany zewnętrzne – system prefabrykowany drewniany (Wood-core)', W.Asc, `obwód ${f(Pz)} × ${f(h)} − otwory`, { j: 'm2', mat: 380, rob: 170, uw: 'założenie – cena z oferty producenta' });
  else if (/^SZ_BK/.test(o.sciany_zew.id)) dodaj(4, 'Ściany nośne z betonu komórkowego 24 cm', W.Asc, `obwód ${f(Pz)} × ${f(h)} − otwory`);
  else dodaj(4, 'Ściany nośne z pustaków ceramicznych 25 cm', W.Asc, `obwód ${f(Pz)} × ${f(h)} − otwory`);
  if (mur) {
    dodaj(4, 'Wieńce żelbetowe (deskowanie + zbrojenie)', Lc * 0.25 * 0.25, `${f(Lc)} × 0,25 × 0,25`);
    dodaj(4, 'Nadproża prefabrykowane L19', otw.reduce((s, x) => s + (x.szer_m + 0.5) * 2, 0), 'Σ (szer. otworu + 0,50) × 2 belki');
  }
  dodaj(4, o.dzialowe.id === 'SD_GK12' ? 'Ścianki działowe g-k na profilach z wełną' : 'Ścianki działowe murowane 11,5–12 cm', Q.A_dzialowe_m2, 'z modelu');
  // 05–06
  dodaj(5, o.strop.id === 'ST_POD_PODD' ? 'Strop żelbetowy monolityczny gr. 18–20 cm' : 'Strop drewniany (belki + ślepa podłoga)', Aw, 'pow. wewnątrz ścian');
  dodaj(6, 'Więźba dachowa z drewna C24 impregnowanego', Q.A_dach_m2, 'pow. połaci z modelu');
  dodaj(6, 'Membrana dachowa + kontrłaty i łaty', Q.A_dach_m2, 'pow. połaci');
  if (o.dach.id === 'D_RABEK') { dodaj(6, 'Deskowanie pełne połaci dachowej', Q.A_dach_m2, 'pow. połaci'); dodaj(6, 'Pokrycie blachą na rąbek stojący', Q.A_dach_m2, 'pow. połaci'); }
  else dodaj(6, o.dach.id === 'D_DACHOWKA' ? 'Pokrycie dachówką ceramiczną' : 'Pokrycie blachodachówką', Q.A_dach_m2, 'pow. połaci');
  const dW = { ST_DR_W25: 25, ST_DR_W30: 30, ST_DR_W35: 35, ST_POD_PODD: 25 }[o.strop.id] || 30, cW = cen('Ocieplenie stropu ostatniej kondygnacji (wełna / granulat 30 cm)');
  if (cW) dodaj(6, `Ocieplenie stropu ostatniej kondygnacji wełną ${dW} cm`, Aw, 'pow. stropu', { ...cW, mat: Math.round(cW.mat * dW / 30), uw: 'cena materiału przeliczona z 30 cm' });
  dodaj(6, 'Obróbki blacharskie', dl(/Wiatrownica/i) || Pz, dl(/Wiatrownica/i) ? 'wiatrownice z modelu' : 'obwód');
  dodaj(6, 'Rynny i rury spustowe', (dl(/^Rynna:/i) || 2 * X) + szt(/Rynna spustowa/i) * h, `rynny ${f(dl(/^Rynna:/i))} m + ${szt(/Rynna spustowa/i)} rury × ${f(h)} m`);
  dodaj(6, 'Okno dachowe 78x118 z kołnierzem', E.filter(e => e.kat === 'okno' && /GZL/.test(e.typ)).length, 'z modelu');
  // 07
  dodaj(7, o.okna.id === 'OK_ALU' ? 'Okno aluminiowe / drzwi tarasowe HS' : 'Okno PCV 3-szybowe Uw ≤ 0,9', W.Aok, Q.okna.map(x => `${f(x.szer_m)}×${f(x.wys_m)}`).join(' + '));
  dodaj(7, 'Ciepły montaż okien – dopłata', obwOkien, 'Σ obwodów okien');
  dodaj(7, 'Drzwi zewnętrzne ocieplone Ud ≤ 1,3', Q.drzwi_zew.length, 'z modelu');
  dodaj(7, 'Drzwi wewnętrzne z ościeżnicą regulowaną', drzwiWew, 'z modelu');
  dodaj(7, 'Parapety zewnętrzne stalowe / aluminiowe', szerOkien, 'Σ szerokości okien');
  dodaj(7, 'Parapety wewnętrzne z konglomeratu', szerOkien, 'Σ szerokości okien');
  // 08
  if (mur) {
    dodaj(8, /_WM_/.test(o.sciany_zew.id) ? 'Ocieplenie ścian ETICS – wełna mineralna 20 cm + tynk' : 'Ocieplenie ścian ETICS – styropian grafitowy 20 cm + tynk', W.Asc, 'pow. ścian netto');
    dodaj(8, 'Ocieplenie ościeży okiennych', obwOkien, 'Σ obwodów okien');
  } else if (o.elewacja.id === 'TYNK') dodaj(8, 'Renowacja elewacji – tynk silikonowy bez ocieplenia', W.Asc, 'pow. ścian netto (wyprawa na systemie ściany)');
  if (o.elewacja.id === 'KLINKIER') dodaj(8, 'Okładzina z płytek klinkierowych', W.Asc, 'pow. ścian netto');
  if (o.elewacja.id === 'DESKA') dodaj(8, 'Elewacja wentylowana (deska / włóknocement na ruszcie)', W.Asc, 'pow. ścian netto');
  dodaj(8, 'Ocieplenie cokołu XPS + tynk mozaikowy', Pz * 0.5, `obwód ${f(Pz)} × 0,50`);
  dodaj(8, 'Rusztowanie elewacyjne (montaż + demontaż + najem 1 mc)', Pz * (h + 1.5), `obwód × (${f(h)} + 1,50)`);
  // 09 – ściany wewnętrzne pomieszczeń: Σ obwód × wysokość
  const Asw = (parter.length ? parter.reduce((s, p) => s + (p.obwod || 0) * (p.wysokosc || hp), 0) : (W.Asc + W.Aok) * 0.9 + 2 * Q.A_dzialowe_m2) - W.Aok - drzwiWew * 2 * 0.8 * 2.06;
  if (mur) dodaj(9, 'Tynk gipsowy maszynowy', Asw, 'Σ obwód pomieszczeń × wysokość − otwory');
  else dodaj(9, 'Gładź gipsowa 2-krotna ze szlifowaniem', Asw, 'Σ obwód pomieszczeń × wysokość − otwory');
  dodaj(9, 'Sufit podwieszany g-k na ruszcie', Af, 'pow. pomieszczeń');
  // 10
  const pw = re => parter.filter(p => re.test(p.podloga || '')), sumA = l => l.reduce((s, p) => s + p.powierzchnia, 0);
  dodaj(10, 'Wylewka cementowa (miksokret) gr. 5–6 cm', Af, 'pow. pomieszczeń');
  dodaj(10, 'Panele podłogowe laminowane z podkładem', sumA(pw(/panel/i)), pw(/panel/i).map(p => p.numer).join(', '));
  dodaj(10, 'Płytki podłogowe gres 60x60', sumA(pw(/gres|płyt/i)), pw(/gres|płyt/i).map(p => p.numer).join(', '));
  const laz = parter.filter(p => /łazien|wc/i.test(p.nazwa));
  dodaj(10, 'Hydroizolacja podpłytkowa (łazienki, tarasy)', sumA(laz) + laz.reduce((s, p) => s + p.obwod * 0.2, 0), 'łazienki + wywinięcie 0,20');
  dodaj(10, 'Listwy przypodłogowe MDF', pw(/panel/i).reduce((s, p) => s + (p.obwod || 0), 0), 'Σ obwodów pomieszczeń z panelami');
  // 11
  const Apl = laz.reduce((s, p) => s + p.obwod * 2.2, 0);
  dodaj(11, 'Płytki ścienne ceramiczne standard', Apl + 3, `łazienki obwód × 2,20 + kuchnia 3 m²`);
  dodaj(11, 'WC podwieszane ze stelażem i miską', szt(/Bathroom_toilet|toilet|miska ust/i), 'z modelu');
  dodaj(11, 'Umywalka z baterią i syfonem', szt(/basin|umywal/i), 'z modelu');
  dodaj(11, 'Prysznic walk-in z odpływem liniowym', szt(/shower|prysznic/i), 'z modelu');
  // 12
  const Amal = Math.max(0, Asw - Apl) + Af;
  dodaj(12, 'Gruntowanie podłoża', Amal, 'ściany bez płytek + sufity');
  dodaj(12, 'Malowanie 2x farbą lateksową ścian i sufitów', Amal, 'ściany bez płytek + sufity');
  // 13–14
  dodaj(13, 'Instalacja elektryczna nowego domu – kompleksowo', Af, 'm² pow. użytkowej');
  dodaj(13, 'Uziom fundamentowy (bednarka)', Pz, 'obwód budynku');
  dodaj(13, 'Przyłącze energetyczne – WLZ i złącze (część inwestora)', 1, '1 kpl');
  dodaj(13, 'Pomiary elektryczne z protokołem', 1, '1 kpl');
  dodaj(14, 'Instalacja wod-kan – kompleksowo', Af, 'm² pow. użytkowej');
  dodaj(14, 'Kanalizacja podposadzkowa PVC 110/160', 12, 'szacunek 12 mb');
  // 15
  const z = o.ogrzewanie;
  const zrodlo = { PC_PW: 'Pompa ciepła powietrze-woda 8–10 kW', PC_GR: 'Pompa ciepła gruntowa z odwiertami', GAZ: 'Kocioł gazowy kondensacyjny', PELLET: 'Kocioł na pellet (ecodesign)' }[z.id];
  if (zrodlo) dodaj(15, zrodlo, 1, '1 kpl');
  if (z.id === 'GAZ') dodaj(15, 'Instalacja gazowa wewnętrzna + przyłącze', 1, '1 kpl');
  if (z.id === 'PELLET') dodaj(15, 'Komin systemowy ceramiczny jednociągowy', 8, 'wysokość ok. 8 mb');
  if (z.id === 'EL') dodaj(15, 'Grzejniki elektryczne z montażem', parter.filter(p => p.powierzchnia > 3).length, 'pomieszczenia > 3 m²', { j: 'szt', mat: 700, rob: 200, uw: 'założenie' });
  if (z.wodne) {
    dodaj(15, 'Ogrzewanie podłogowe (rury, izolacja brzegowa)', Af, 'pow. pomieszczeń');
    dodaj(15, 'Rozdzielacz ogrzewania podłogowego z szafką', 1, '1 szt');
    dodaj(15, 'Sterowanie / termostaty strefowe', 1, '1 kpl');
    dodaj(14, 'Zasobnik c.w.u. 200 l', 1, '1 szt');
  } else dodaj(14, 'Podgrzewacz elektryczny c.w.u. 200 l', 1, '1 szt', { j: 'szt', mat: 2800, rob: 700, uw: 'założenie' });
  // 16–17
  const w = o.wentylacja;
  if (w.id === 'REKU') dodaj(16, 'Wentylacja mechaniczna z rekuperacją – dom do 150 m2', 1, '1 kpl');
  if (w.id === 'GRAW') {
    dodaj(16, 'Pustaki wentylacyjne systemowe', 3 * 8, '3 kanały × 8 mb');
    dodaj(16, 'Komin ponad dachem – czapa, obróbka, fundament', 1, '1 kpl', { j: 'kpl', mat: 1800, rob: 1500, uw: 'założenie' });
  }
  if (w.id !== 'REKU') dodaj(16, 'Nawiewnik okienny higrosterowany', Q.okna.length - 1, 'okna pokoi i kuchni');
  if (w.id === 'WYW') dodaj(16, 'Wentylator łazienkowy', Q.wentylacja_wywiew.length, 'kuchnia, łazienka, spiżarka');
  if (o.pv.kwp) dodaj(17, 'Instalacja fotowoltaiczna', o.pv.kwp, `${o.pv.kwp} kWp`);
  // 18 – teren z modelu
  dodaj(18, 'Kostka brukowa 6 cm na podbudowie', pow(/PZT_kostka/i), 'z modelu');
  dodaj(18, 'Taras – płyty gresowe na wspornikach', pow(/PZT_taras/i), 'z modelu');
  dodaj(18, 'Obrzeża betonowe na ławie', dl(/krawężnik|krawęznik|opaska tarasu/i), 'z modelu');
  dodaj(18, 'Opaska żwirowa wokół budynku', dl(/Opaska żwirowa/i), 'z modelu');

  poz.sort((a, b) => DZIALY.indexOf(a.dzial) - DZIALY.indexOf(b.dzial));
  for (const p of poz) { p.cena = p.mat + p.rob; p.wartosc = Math.round(p.cena * p.ilosc * 100) / 100; }
  const netto = poz.reduce((s, p) => s + p.wartosc, 0);
  return { poz, netto, vat: netto * 0.08, brutto: netto * 1.08, Af, W, dzialy: DZIALY.filter(d => poz.some(p => p.dzial === d)) };
}
