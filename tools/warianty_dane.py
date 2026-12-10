"""Dane do kalkulatora wariantów: ilości z model.json (IFC) + katalog opcji (baza STA_baza danych, cennik KNR Firma 3.0).
Uruchom: python3 tools/warianty_dane.py data/META-M1/architektura/model.json data/META-M1/warianty.json
Ceny netto z cennika KNR (Firma 3.0 → KNR → Cennik KNR, szacunki 2026). „założenie” = brak w bazie/cenniku, do potwierdzenia."""
import json, sys

src, dst = sys.argv[1], sys.argv[2]
m = json.load(open(src))
E = m['elementy']

# --- geometria z modelu ---
sz = [e for e in E if 'SZ2' in e['typ']]
mn = [min(e['bbox'][0][i] for e in sz) for i in range(3)]
mx = [max(e['bbox'][1][i] for e in sz) for i in range(3)]
X, Y = mx[0] - mn[0], mx[1] - mn[1]
pg = next(e for e in E if 'WCH_PG' in e['typ'])
st = next(e for e in E if 'ST_02' in e['typ'])
h_env = st['bbox'][1][2] - pg['bbox'][1][2]          # od wierzchu płyty do wierzchu stropu (wymiary zewnętrzne)
cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2

def strona(e):
    b = e['bbox']; px, py = (b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2
    dx, dy = (px - cx) / (X / 2), (py - cy) / (Y / 2)
    return ('+x' if dx > 0 else '-x') if abs(dx) >= abs(dy) else ('+y' if dy > 0 else '-y')

okna = []
for e in E:
    if e['kat'] == 'okno' and e['bbox'][0][2] < st['bbox'][0][2]:       # tylko okna strefy ogrzewanej (bez okna dachowego poddasza)
        w = e['wymiary']; okna.append({'typ': e['typ'].split(': ')[-1], 'szer_m': w['Szerokość'] / 100, 'wys_m': w['Wysokość'] / 100, 'strona': strona(e)})
drzwi = [{'typ': e['typ'].split(': ')[-1], 'szer_m': e['wymiary']['Szerokość'] / 100, 'wys_m': e['wymiary']['Wysokość'] / 100, 'strona': strona(e)}
         for e in E if e['kat'] == 'drzwi' and 'wejściowe' in e['typ']]

ogrz = [p for p in m['pomieszczenia'] if p['kondygnacja'] == 'Parter']
PROFIL = {'Kuchnia': ('KUCHNIA_E_1_3', 30), 'Łazienka': ('LAZIENKA', 50), 'Spiżarka': ('GARDEROBA', 15)}   # STA_baza danych → Katalog_profili
went = [{'pom': f"{p['numer']} {p['nazwa']}", 'profil': PROFIL[p['nazwa']][0], 'm3h': PROFIL[p['nazwa']][1]} for p in ogrz if p['nazwa'] in PROFIL]

ilosci = {
    'zew_dl_m': round(X, 3), 'zew_szer_m': round(Y, 3), 'h_obudowy_m': round(h_env, 3),
    'grubosc_sciany_projekt_m': 0.41,
    'A_f_projekt_m2': round(sum(p['powierzchnia'] for p in ogrz), 2),
    'V_projekt_m3': round(sum(p['objetosc'] for p in ogrz), 2),
    'wys_pom_m': 2.44,
    'okna': okna, 'drzwi_zew': drzwi,
    'A_dzialowe_m2': round(sum(e['wymiary']['Powierzchnia'] for e in E if 'SW2' in e['typ']), 2),
    'A_dach_m2': round(next(e for e in E if 'D1_poszycie' in e['typ'])['wymiary']['Powierzchnia'], 2),
    'wentylacja_wywiew': went,
    'zrodlo': f"{m.get('zrodlo', 'model.json')} – ściany SZ2, płyta PG, strop ST_02, okna, pomieszczenia parteru"
}

# --- przegrody: U z warstw ---
def U(R_warstw, Rsi=0.13, Rse=0.04): return round(1 / (Rsi + Rse + R_warstw), 3)

kat = {
 'sciany_zew': {'nazwa': 'Ściany zewnętrzne', 'j': 'm² ściany netto', 'opcje': [
   {'id': 'WOODCORE', 'tyg': 3, 'nazwa': 'Wood-core (projekt)', 'U': 0.15, 'grubosc_m': 0.41, 'koszt': 550, 'cm': 70, 'Rw': 'wg producenta', 'murowana': False, 'kolor': 0xd9b382,
    'zr': 'założenie', 'uwagi': 'U i cena systemu Wood-core przyjęte roboczo – podmień z karty i oferty producenta.'},
   {'id': 'SZ_MAX188_EPS_T', 'tyg': 10, 'nazwa': 'Ceramika MAX 18,8 + EPS 20', 'U': 0.149, 'grubosc_m': 0.41, 'koszt': 165 + 170 + 48, 'cm': 120, 'Rw': '54–56 dB', 'murowana': True, 'kolor': 0xc8826a,
    'zr': 'baza STA + KNR', 'uwagi': 'Pustak 18,8 cm wyceniony jak 25 cm minus 15 zł/m² (założenie); ETICS bez wyprawy; tynk gipsowy wewn.'},
   {'id': 'SZ_MAX188_WM_T', 'tyg': 10.5, 'nazwa': 'Ceramika MAX 18,8 + wełna 20', 'U': 0.157, 'grubosc_m': 0.41, 'koszt': 165 + 240 + 48, 'cm': 120, 'Rw': '55–57 dB', 'murowana': True, 'kolor': 0xc8826a,
    'zr': 'baza STA + KNR', 'uwagi': 'ETICS z wełny – klasa A1, lepsza akustyka, drożej.'},
   {'id': 'SZ_MAX25_EPS_T', 'tyg': 10, 'nazwa': 'Ceramika MAX 25 + EPS 20', 'U': 0.155, 'grubosc_m': 0.472, 'koszt': 180 + 170 + 48, 'cm': 125, 'Rw': '52–55 dB', 'murowana': True, 'kolor': 0xc8826a,
    'zr': 'baza STA + KNR', 'uwagi': 'Grubsza ściana – przy stałym obrysie mniej powierzchni użytkowej.'},
   {'id': 'SZ_BK24_EPS_T', 'tyg': 9, 'nazwa': 'Beton komórkowy 24 + EPS 20', 'U': 0.138, 'grubosc_m': 0.462, 'koszt': 165 + 170 + 48, 'cm': 110, 'Rw': '48–50 dB', 'murowana': True, 'kolor': 0xe8e4da,
    'zr': 'baza STA + KNR', 'uwagi': ''},
   {'id': 'SZ_BK24_WM_T', 'tyg': 9.5, 'nazwa': 'Beton komórkowy 24 + wełna 20', 'U': 0.135, 'grubosc_m': 0.462, 'koszt': 165 + 240 + 48, 'cm': 110, 'Rw': '49–51 dB', 'murowana': True, 'kolor': 0xe8e4da,
    'zr': 'baza STA + KNR', 'uwagi': ''},
   {'id': 'SZ_BK18_EPS_T', 'tyg': 9, 'nazwa': 'Beton komórkowy 18 + EPS 20', 'U': 0.145, 'grubosc_m': 0.402, 'koszt': 150 + 170 + 48, 'cm': 100, 'Rw': '46–48 dB', 'murowana': True, 'kolor': 0xe8e4da,
    'zr': 'baza STA + KNR', 'uwagi': 'BK 18 wyceniony jak BK 24 minus 15 zł/m² (założenie). Sprawdzić nośność przy wiązarach.'},
 ]},
 'elewacja': {'nazwa': 'Wykończenie elewacji', 'j': 'm² ściany netto', 'opcje': [
   {'id': 'TYNK', 'tyg': 2, 'nazwa': 'Tynk silikonowy', 'koszt': 80, 'konserwacja': {'co_lat': 10, 'zl_m2': 32 + 26, 'opis': 'malowanie elewacji + rusztowanie'}, 'kolor': None, 'zr': 'KNR'},
   {'id': 'KLINKIER', 'tyg': 3, 'nazwa': 'Płytki klinkierowe', 'koszt': 310, 'konserwacja': None, 'zr': 'KNR', 'uwagi': 'Bez malowania; system ETICS dopuszczony do okładzin ciężkich.'},
   {'id': 'DESKA', 'tyg': 2, 'nazwa': 'Elewacja wentylowana – deska', 'koszt': 500, 'konserwacja': {'co_lat': 6, 'zl_m2': 32 + 26, 'opis': 'olejowanie / malowanie deski + rusztowanie'}, 'zr': 'KNR'},
 ]},
 'dzialowe': {'nazwa': 'Ściany działowe', 'j': 'm² ścian działowych', 'opcje': [
   {'id': 'SD_GK12', 'tyg': 1, 'nazwa': 'G-K na profilach (projekt SW2)', 'koszt': 135, 'grubosc_m': 0.125, 'Rw': '35–40 dB', 'cm_dod': 10, 'kolor': 0xf1efe9, 'zr': 'baza STA + KNR'},
   {'id': 'SD_MAX115_T', 'tyg': 2.5, 'nazwa': 'Ceramika 11,5 + tynk obustronny', 'koszt': 115 + 2 * 48, 'grubosc_m': 0.145, 'Rw': '40–42 dB', 'cm_dod': 45, 'kolor': 0xd7a08a, 'zr': 'baza STA + KNR'},
   {'id': 'SD_BK8', 'tyg': 2, 'nazwa': 'Beton komórkowy 8 cm odm. 500 + tynk', 'koszt': 100 + 2 * 48, 'grubosc_m': 0.11, 'Rw': 'ok. 34–36 dB', 'cm_dod': 30, 'kolor': 0xeeeae2, 'zr': 'założenie',
    'uwagi': 'Brak w bazie STA – Rw i cena przyjęte roboczo (KNR murowane 11,5–12 cm = 115 zł/m²).'},
 ]},
 'strop': {'nazwa': 'Strop pod nieogrzewanym poddaszem', 'j': 'm² stropu', 'opcje': [
   {'id': 'ST_DR_W25', 'tyg': 1, 'nazwa': 'Drewniany + wełna 25 cm (projekt ST_02)', 'U': U(0.25 / 0.035 + 0.25, 0.10, 0.10), 'koszt': 290 + 67, 'zr': 'KNR + obliczenie U', 'uwagi': 'U bez udziału belek (wynik roboczy).'},
   {'id': 'ST_DR_W30', 'tyg': 1, 'nazwa': 'Drewniany + wełna 30 cm', 'U': U(0.30 / 0.035 + 0.25, 0.10, 0.10), 'koszt': 290 + 80, 'zr': 'KNR + obliczenie U'},
   {'id': 'ST_DR_W35', 'tyg': 1, 'nazwa': 'Drewniany + wełna 35 cm', 'U': U(0.35 / 0.035 + 0.25, 0.10, 0.10), 'koszt': 290 + 93, 'zr': 'KNR + obliczenie U'},
   {'id': 'ST_POD_PODD', 'tyg': 3, 'nazwa': 'Żelbetowy + wełna 25 cm', 'U': 0.135, 'koszt': 360 + 67, 'zr': 'baza STA + KNR', 'uwagi': 'Wymaga murowanych ścian nośnych i wieńca.'},
 ]},
 'podloga': {'nazwa': 'Podłoga na gruncie', 'j': 'm² podłogi', 'opcje': [
   {'id': 'PG_EPS12', 'tyg': 0, 'nazwa': 'Płyta + EPS 12 cm (baza PG_PLYTA_EPS12)', 'R': 3.458, 'koszt': 95 + 60 + 33 + 44 + 15 + 60, 'zr': 'baza STA + KNR'},
   {'id': 'PG_EPS15', 'tyg': 0, 'nazwa': 'Płyta + EPS 15 cm', 'R': 3.458 + 0.03 / 0.036, 'koszt': 95 + 60 + 33 + 55 + 15 + 60, 'zr': 'baza STA + KNR'},
   {'id': 'PG_EPS20', 'tyg': 0, 'nazwa': 'Płyta + EPS 20 cm', 'R': 3.458 + 0.08 / 0.036, 'koszt': 95 + 60 + 33 + 73 + 15 + 60, 'zr': 'baza STA + KNR'},
 ]},
 'dach': {'nazwa': 'Pokrycie dachu', 'j': 'm² połaci', 'opcje': [
   {'id': 'D_BMOD', 'tyg': 1, 'nazwa': 'Blachodachówka (projekt D1)', 'koszt': 165, 'trwalosc': 35, 'kolor': 0x3f3f46, 'zr': 'KNR'},
   {'id': 'D_RABEK', 'tyg': 1.5, 'nazwa': 'Blacha na rąbek stojący', 'koszt': 240 + 75, 'trwalosc': 50, 'kolor': 0x52525b, 'zr': 'KNR', 'uwagi': 'Z pełnym deskowaniem (75 zł/m²).'},
   {'id': 'D_DACHOWKA', 'tyg': 2, 'nazwa': 'Dachówka ceramiczna', 'koszt': 270, 'trwalosc': 80, 'kolor': 0xa4442a, 'zr': 'KNR', 'uwagi': 'Cięższe pokrycie – sprawdzić wiązary.'},
 ]},
 'okna': {'nazwa': 'Okna', 'j': 'm² okien', 'opcje': [
   {'id': 'OK_PCV', 'tyg': 0, 'nazwa': 'PCV 3-szybowe Uw 0,9', 'U': 0.9, 'g': 0.5, 'koszt': 1250, 'trwalosc': 30, 'zr': 'KNR'},
   {'id': 'OK_ALU', 'tyg': 0, 'nazwa': 'Aluminiowe, ciepły profil Uw 0,9', 'U': 0.9, 'g': 0.5, 'koszt': 2750, 'trwalosc': 50, 'zr': 'KNR', 'uwagi': 'Uw 0,9 przyjęte – profil z przekładką termiczną, do potwierdzenia ofertą.'},
 ]},
 'ogrzewanie': {'nazwa': 'Źródło ciepła i c.w.u.', 'j': 'kpl', 'opcje': [
   {'id': 'PC_PW', 'tyg': 0, 'nazwa': 'Pompa ciepła powietrze-woda (projekt: Fondital 4–6 kW)', 'nosnik': 'prad', 'eta_H': 3.0, 'eta_W': 2.6, 'wodne': True, 'urzadzenie': 38000, 'inne': 5300, 'serwis': 400, 'trwalosc': 20, 'pom_kwh': 0,
    'zr': 'KNR', 'uwagi': 'Cena KNR dla 8–10 kW; urządzenie 4–6 kW z projektu będzie tańsze. SCOP 3,0 wg metodologii (35/28 °C).'},
   {'id': 'PC_GR', 'tyg': 2, 'nazwa': 'Pompa ciepła gruntowa', 'nosnik': 'prad', 'eta_H': 3.6, 'eta_W': 3.0, 'wodne': True, 'urzadzenie': 70000, 'inne': 5300, 'serwis': 300, 'trwalosc': 25, 'pom_kwh': 0, 'zr': 'KNR'},
   {'id': 'GAZ', 'tyg': 2, 'nazwa': 'Kocioł gazowy kondensacyjny', 'nosnik': 'gaz', 'eta_H': 0.98, 'eta_W': 0.9, 'wodne': True, 'urzadzenie': 12500, 'inne': 8000 + 5300, 'serwis': 350, 'trwalosc': 18, 'pom_kwh': 60,
    'zr': 'KNR', 'uwagi': 'Wymaga sieci gazowej; z przyłączem i instalacją gazową. Opłaty stałe za gaz liczone osobno.'},
   {'id': 'PELLET', 'tyg': 1, 'nazwa': 'Kocioł na pellet', 'nosnik': 'pellet', 'eta_H': 0.85, 'eta_W': 0.75, 'wodne': True, 'urzadzenie': 21500, 'inne': 400 * 8 + 2500 + 800 + 5300, 'serwis': 750, 'trwalosc': 18, 'pom_kwh': 150,
    'zr': 'KNR', 'uwagi': 'Z kominem spalinowym (8 mb, czapa, fundament) – w projekcie go nie ma. Potrzebna kotłownia i miejsce na opał; serwis z kominiarzem.'},
   {'id': 'EL', 'tyg': 0, 'nazwa': 'Grzejniki elektryczne + bojler', 'nosnik': 'prad', 'eta_H': 1.0, 'eta_W': 0.98, 'wodne': False, 'urzadzenie': 8 * 900, 'inne': 3500, 'serwis': 0, 'trwalosc': 20, 'pom_kwh': 0,
    'zr': 'założenie', 'uwagi': 'Najtańsze w budowie, najdroższe w użytkowaniu; zwykle nie spełnia EP.'},
 ]},
 'wentylacja': {'nazwa': 'Wentylacja', 'j': 'kpl', 'opcje': [
   {'id': 'GRAW', 'tyg': 1, 'nazwa': 'Grawitacyjna + komin wentylacyjny', 'eta_rec': 0, 'n50': 3.0, 'sfp': 0, 'koszt': 6 * 330 + 3 * 8 * 370 + 2500 + 800, 'serwis': 150, 'trwalosc': 50, 'zr': 'KNR + założenie',
    'uwagi': 'W projekcie nie ma komina – wymaga zmiany projektu (rzut, dach). Komin 3-kanałowy 8 mb z pustaków wentylacyjnych (KNR) + część ponad dachem z czapą i obróbką 2500 zł + fundament 800 zł (założenie); przegląd kominiarski 150 zł/rok.'},
   {'id': 'WYW', 'tyg': 0.5, 'nazwa': 'Mechaniczna wywiewna higro', 'eta_rec': 0, 'n50': 2.0, 'sfp': 0.25, 'koszt': 6 * 330 + 3 * 400 + 2500, 'serwis': 60, 'trwalosc': 15, 'zr': 'KNR + założenie', 'uwagi': 'Kanały wywiewne 2500 zł – założenie.'},
   {'id': 'REKU', 'tyg': 1, 'nazwa': 'Rekuperacja (projekt: czerpnia i wyrzutnia)', 'eta_rec': 0.80, 'n50': 1.0, 'sfp': 0.45, 'koszt': 30000, 'serwis': 350, 'trwalosc': 20, 'zr': 'KNR',
    'uwagi': 'KNR dla domu do 150 m²; dla 54 m² realnie taniej. Wymaga szczelności n50 ≤ 1,0 (test).'},
 ]},
 'pv': {'nazwa': 'Fotowoltaika', 'j': 'kpl', 'opcje': [
   {'id': 'PV0', 'tyg': 0, 'nazwa': 'Brak', 'kwp': 0, 'koszt': 0, 'zr': '—'},
   {'id': 'PV3', 'tyg': 0, 'nazwa': 'PV 3 kWp', 'kwp': 3, 'koszt': 3 * 3800, 'trwalosc': 25, 'zr': 'KNR'},
   {'id': 'PV5', 'tyg': 0, 'nazwa': 'PV 5 kWp', 'kwp': 5, 'koszt': 5 * 3800, 'trwalosc': 25, 'zr': 'KNR'},
 ]},
}
projekt = {'sciany_zew': 'WOODCORE', 'elewacja': 'TYNK', 'dzialowe': 'SD_GK12', 'strop': 'ST_DR_W25', 'podloga': 'PG_EPS12', 'dach': 'D_BMOD',
           'okna': 'OK_PCV', 'ogrzewanie': 'PC_PW', 'wentylacja': 'REKU', 'pv': 'PV0'}
presety = {
  'Projekt (Wood-core)': projekt,
  'Tradycyjny murowany': {**projekt, 'sciany_zew': 'SZ_MAX188_EPS_T', 'dzialowe': 'SD_BK8', 'strop': 'ST_POD_PODD'},
  'Najtaniej w budowie': {**projekt, 'sciany_zew': 'SZ_BK18_EPS_T', 'ogrzewanie': 'EL', 'wentylacja': 'GRAW'},
  'Gaz + grawitacja': {**projekt, 'sciany_zew': 'SZ_MAX188_EPS_T', 'ogrzewanie': 'GAZ', 'wentylacja': 'GRAW'},
  'Premium trwałe': {**projekt, 'elewacja': 'KLINKIER', 'dach': 'D_DACHOWKA', 'okna': 'OK_ALU', 'ogrzewanie': 'PC_GR', 'pv': 'PV5', 'strop': 'ST_DR_W35', 'podloga': 'PG_EPS20'},
}
czas_baza_tyg = 13   # fundamenty 3 + instalacje 4 + wykończenie do stanu deweloperskiego 6 (dom ok. 55 m²) – założenie
parametry = {
  'cena_prad': 0.97, 'cena_gaz': 0.34, 'gaz_stale_rok': 1060, 'cena_pellet_t': 2100, 'pellet_kwh_kg': 4.8, 'cena_sprzedaz_pv': 0.30, 'autokonsumpcja_pv': 0.35,
  'lata': 30, 'q_int': 6.8, 'dU_mostki': 0.05,
}
zrodla = [
  'Czas budowy: harmonogram sekwencyjny do stanu deweloperskiego, szacunek orientacyjny (założenie) – równoległe ekipy go skracają, schnięcie tynków i wylewek doliczone przy murze',
  'Przegrody, U, Rw: STA_baza danych (Google Sheets) – arkusze Przegrody, Warstwy_przegród, Katalog_profili',
  'Ceny robót: Firma 3.0 → KNR → Cennik KNR (netto, szacunki rynkowe 2026 do weryfikacji)',
  'Ceny energii (brutto, XII 2026): prąd G11 ok. 0,97 zł/kWh z dystrybucją (Interia); gaz W-3.6 ok. 3,71 zł/m³ ≈ 0,34 zł/kWh + opłaty stałe ok. 1060 zł/rok (kb.pl); pellet A1 ok. 2000–2200 zł/t (kb.pl)',
  'Współczynniki wi: prąd z sieci 2,5 (od 2023), gaz 1,1, biomasa 0,2; EP max WT 2021 dla domu jednorodzinnego 70 kWh/(m²·rok)',
  'Klimat: Katowice, średnie miesięczne temperatury i nasłonecznienie przybliżone – do podmiany na typowy rok meteorologiczny MRiT',
  'Metodologia (Dz.U. 2015 poz. 376 z późn. zm.): q_int 6,8 W/m², c.w.u. 1,4 dm³/(m²·d), k_R 0,9, η_W,d 0,60, η_W,s 0,85, η_H,e 0,89, η_H,d 0,96, PC powietrze-woda 3,0',
  'Metoda: miesięczny bilans PN-EN ISO 13790 (uproszczony), podłoga wg PN-EN ISO 13370 (uproszczona), mostki +0,05 W/(m²K)',
]
json.dump({'ilosci': ilosci, 'kategorie': kat, 'projekt': projekt, 'presety': presety, 'parametry': parametry, 'czas_baza_tyg': czas_baza_tyg, 'zrodla': zrodla},
          open(dst, 'w'), ensure_ascii=False, indent=1)
print(json.dumps(ilosci, ensure_ascii=False, indent=1))
