// Ślad węglowy (GWP, kg CO2e) – wskaźniki orientacyjne do porównań wariantów na etapie koncepcji.
// Materiały: etap A1–A3 (wydobycie, transport do zakładu, produkcja), wartości typowe z ICE v4 (Circular Ecology)
// i ÖKOBAUDAT; drewno – tylko emisje kopalne, bez węgla zmagazynowanego (biogenicznego).
// Energia: KOBiZE – energia elektryczna u odbiorców końcowych (dane za 2024), gaz ziemny 55,7 kg CO2/GJ.
// Do projektu wykonawczego / obliczeń GWP wg EPBD – zastąpić deklaracjami EPD konkretnych wyrobów.

export const ZRODLA_CO2 = [
  'Materiały (A1–A3): wartości typowe z bazy ICE v4 (Circular Ecology) i ÖKOBAUDAT – orientacyjne, do zastąpienia EPD producentów',
  'Energia elektryczna: KOBiZE, wskaźnik dla odbiorców końcowych 553 kg CO2/MWh (dane za 2024)',
  'Gaz ziemny: 55,7 kg CO2/GJ (KOBiZE) = 0,20 kg/kWh; pellet: spalanie biomasy liczone jako 0, łańcuch dostaw ok. 0,03 kg/kWh (założenie)',
  'Drewno: tylko emisje kopalne z produkcji, bez węgla zmagazynowanego w drewnie',
];
// kg CO2e na m³ materiału (A1–A3)
export const M3 = {
  zelbet: 415,          // beton C25/30 ok. 0,12 kg/kg × 2400 + stal zbrojeniowa ok. 90 kg/m³ × 1,4
  beton: 300,           // beton bez zbrojenia (ok. 0,125 kg/kg)
  ceramika: 190,        // pustak ceramiczny ok. 0,23 kg/kg × ok. 800 kg/m³ muru (z zaprawą)
  silikat: 235,         // bloki wapienno-piaskowe ok. 0,13 kg/kg × 1800 kg/m³ (ÖKOBAUDAT)
  bk: 155,              // beton komórkowy ok. 0,28 kg/kg × ok. 550 kg/m³
  drewno: 145,          // tarcica iglasta C24 ok. 0,31 kg/kg × 470 kg/m³ (bez węgla biogenicznego)
  klejone: 245,         // drewno klejone ok. 0,51 kg/kg × 480 kg/m³
  eps: 66,              // EPS ok. 3,29 kg/kg × 20 kg/m³
  xps: 128,             // XPS ok. 4 kg/kg × 32 kg/m³
  welna: 38,            // wełna mineralna (lekka, między krokwiami / w stropie) ok. 1,3 kg/kg × 30 kg/m³
  welna_fasada: 128,    // wełna fasadowa ok. 1,28 kg/kg × 100 kg/m³
};
export const STAL_KG = 1.55;            // profile stalowe – średnia UE/świat (ICE)
export const ENERGIA = { prad: 0.553, gaz: 0.20, pellet: 0.03 };   // kg CO2/kWh energii końcowej

// --- kalkulator wariantów: kg CO2e na jednostkę opcji (m² przegrody, szt., kWp) ---
const TYNK = 6;                          // tynk wewn. + klej/zaprawa, kg/m²
export function co2Opcji(kat, o) {
  const id = String(o.id || ''), n = String(o.nazwa || '').toLowerCase();
  const izol = (gr) => /WM|wełn/i.test(id + n) ? gr * M3.welna_fasada : gr * M3.eps;
  if (kat === 'sciany_zew') {
    const gr = +(id.match(/(?:EPS|WM)(\d+)/)?.[1] || (n.match(/(?:eps|wełna)\s*(\d+)/)?.[1]) || 20) / 100;
    let m = id.match(/MAX(\d+)/); if (m) return (+m[1] / (m[1].length > 2 ? 1000 : 100)) * M3.ceramika + izol(gr) + TYNK;
    m = id.match(/BK(\d+)/); if (m) return (+m[1] / 100) * M3.bk + izol(gr) + TYNK;
    m = id.match(/SIL(\d+)/); if (m) return (+m[1] / 100) * M3.silikat + izol(gr) + TYNK;
    if (/WOOD|SZKIEL|DREW/i.test(id + n)) return 0.035 * M3.drewno + 0.25 * M3.welna + 18;   // szkielet + wełna + płyty OSB/GK
    return 0.25 * M3.ceramika + izol(gr) + TYNK;
  }
  if (kat === 'elewacja') return /KLINK/i.test(id) ? 25 : /DESK|DREW/i.test(id + n) ? 8 : 6;
  if (kat === 'dzialowe') { if (/GK/i.test(id)) return 15; const m = id.match(/(?:MAX|CER)(\d+)/); if (m) return (+m[1] / (m[1].length > 2 ? 1000 : 100)) * M3.ceramika + 2 * TYNK;
    const b = id.match(/BK(\d+)/); if (b) return (+b[1] / 100) * M3.bk + 2 * TYNK; return 25; }
  if (kat === 'strop') { const w = +(id.match(/W(\d+)/)?.[1] || n.match(/wełn\D*(\d+)/)?.[1] || 25) / 100;
    return (/POD|ŻELB|ZELB/i.test(id + n) ? 0.18 * M3.zelbet : 0.02 * M3.drewno + 5) + w * M3.welna; }
  if (kat === 'podloga') { const e = +(id.match(/EPS(\d+)/)?.[1] || 15) / 100; return 0.12 * M3.beton + 3 + e * M3.eps; }
  if (kat === 'dach') return /DACHOW/i.test(id + n) ? 12 : /RABEK|RĄBEK/i.test(id + n) ? 16 : 12;
  if (kat === 'okna') return /ALU/i.test(id + n) ? 200 : /DREW/i.test(id + n) ? 70 : 110;        // kg/m² okna
  if (kat === 'ogrzewanie') return ({ PC_PW: 1200, PC_GR: 2500, GAZ: 300, PELLET: 500, EL: 150 })[id] ?? 600;   // urządzenie, szt.
  if (kat === 'wentylacja') return ({ GRAW: 800, WYW: 150, REKU: 600 })[id] ?? 300;
  if (kat === 'pv') return 600;                                                                  // kg/kWp
  return 0;
}

// --- konstrukcja: kg CO2e na m² stropu / ściany i na sztukę nadproża ---
export function co2Strop(id, t) {
  const g = { teriva: 0.55, filigran: 1, mono: 1, hc: 0.55, smart: 0.55, rector: 0.5 }[id] ?? 1;   // udział betonu w przekroju
  return t * M3.zelbet * g;
}
export function co2Mur(id, t) { return t * ({ cer: M3.ceramika, sil: M3.silikat, bk: M3.bk, zel: M3.zelbet })[id] + TYNK; }
export const co2Nadproze = {
  zel: (b, h, L) => b * h * L * M3.zelbet,
  stal: (kgNaM, L) => kgNaM * L * STAL_KG,
  l19: (n, L) => n * L * 0.09 * 0.19 * M3.zelbet * 0.6,                                         // belki z ceramiczną otuliną
};
export const co2Drewno = (b, h, L, a = 1) => b * h * L * M3.drewno * a;
export const tCO2 = kg => (kg / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' t CO₂e';
export const kgCO2 = kg => Math.round(kg).toLocaleString('pl-PL') + ' kg CO₂e';
