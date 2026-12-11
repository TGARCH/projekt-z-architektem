"""Projekt z Architektem – wstępne obliczenia konstrukcji z modelu (model.json z _ifc_budynek.py).

Układ jak w obliczeniach statycznych konstruktora (wzór: Statyk, proj. 250207):
pozycje od góry do dołu, w każdej zestawienie obciążeń → schemat → wyniki → wymiarowanie → „Przyjęto”.
Reakcje schodzą niżej: obciążenie ze stropu trafia na nadproża, belki i wieńce pod nim.

Zakres (etap 1): stropy (płyty), wieńce, nadproża i belki żelbetowe.
Wymiarowanie uproszczone wg PN-EN 1992-1-1 (prostokątny blok naprężeń), wartości materiałowe jak w PN-B-03264.
TO NARZĘDZIE KONCEPCYJNE – NIE ZASTĘPUJE OBLICZEŃ STATYCZNYCH KONSTRUKTORA.
"""
import math, re
from collections import defaultdict
from datetime import datetime, timezone

# ── założenia domyślne (Katowice, 200–300 m n.p.m.) – można nadpisać per projekt ──────────────
ZALOZENIA = dict(
    lokalizacja='Katowice', strefa_sniegu=2, sk=0.9, mi=0.8,           # PN-EN 1991-1-3, strefa 2
    wykonczenie_stropu=1.5,     # posadzka + wylewka + tynk [kN/m²]
    sciany_dzialowe=0.8,        # zastępczo za ścianki działowe [kN/m²]
    uzytkowe=2.0,               # kat. A – mieszkalne [kN/m²]
    warstwy_stropodachu=1.2,    # ocieplenie + pokrycie + tynk [kN/m²]
    szer_zbierania=2.5,         # szerokość zbierania obciążenia ze stropu na belkę/nadproże [m]
    gamma_G=1.35, gamma_Q=1.5,
    stal='B500SP', fyk=500, fyd=420, cnom=0.025,
    ciezar_betonu=25.0, ciezar_muru=18.0,
)
BETON = {  # klasa: (fck, fcd, fctm, Ecm) [MPa, MPa, MPa, GPa]
    'C16/20': (16, 11.4, 1.9, 29), 'C20/25': (20, 13.3, 2.2, 30), 'C25/30': (25, 16.7, 2.6, 31),
    'C30/37': (30, 20.0, 2.9, 32), 'C35/45': (35, 23.3, 3.2, 34),
}
PRETY = [12, 14, 16, 20]


def klasa_betonu(m):
    k = re.search(r'C\s?(\d{2})\s?/\s?(\d{2})', str(m or ''))
    kl = f'C{k.group(1)}/{k.group(2)}' if k else 'C25/30'
    return kl if kl in BETON else 'C25/30'


def r(x, n=2):
    return round(float(x), n)


def wymiary(e):
    (x0, y0, z0), (x1, y1, z1) = e['bbox']
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    return max(dx, dy), min(dx, dy), dz, z0, z1


def zelbet(e):
    m = str(e.get('material') or '').lower()
    return bool(re.search(r'c\s?\d{2}\s?/\s?\d{2}', m)) or 'beton' in m or 'żelbet' in m or 'zelbet' in m or not m


def rodzaj_belki(e):
    k, t = e.get('konstr'), (e.get('typ') or '').lower()
    if k in ('W',) or 'wieni' in t: return 'W'
    if k in ('N',) or 'nadpro' in t: return 'N'
    if k in ('P',) or 'podci' in t: return 'P'
    return 'B'


# ── wymiarowanie belki żelbetowej (zginanie, ścinanie, ugięcie) ───────────────────────────────
def belka_zelbetowa(b, h, leff, qd, qk, beton, Z=ZALOZENIA):
    fck, fcd, fctm, Ecm = BETON[beton]
    d = h - Z['cnom'] - 0.008 - 0.006
    M = qd * leff ** 2 / 8                    # kNm
    V = qd * leff / 2                         # kN
    mu = M / (b * d ** 2 * fcd * 1000)
    wyn = dict(M=r(M), V=r(V), d=r(d * 100, 1))
    if mu >= 0.37:                            # ξ > ξlim – przekrój za mały
        wyn.update(ok=False, uwaga=f'Przekrój {b*100:.0f}/{h*100:.0f} za mały (μ = {mu:.2f}) – zwiększyć wysokość.')
        return wyn
    xi = 1 - math.sqrt(1 - 2 * mu)
    As = xi * b * d * fcd / Z['fyd'] * 1e4                       # cm²
    As_min = max(0.26 * fctm / Z['fyk'], 0.0013) * b * d * 1e4
    As_pot = max(As, As_min)
    for fi in PRETY:                                              # najmniej prętów, które się zmieszczą
        a1 = math.pi * (fi / 10) ** 2 / 4
        n = max(2, math.ceil(As_pot / a1))
        if (b * 100 - 2 * (Z['cnom'] * 100 + 0.8)) >= n * fi / 10 + (n - 1) * max(2.0, fi / 10): break
    As_prov = n * a1
    x = As_prov * Z['fyd'] / (b * 100 * fcd) / 100 * 100          # cm → wysokość strefy ściskanej
    MRd = As_prov / 1e4 * Z['fyd'] * 1000 * (d - 0.4 * x / 100)
    # ścinanie – nośność betonu bez zbrojenia na ścinanie (EC2 6.2.2)
    k = min(2.0, 1 + math.sqrt(0.2 / d)); rho = min(0.02, As_prov / 1e4 / (b * d))
    VRdc = max(0.12 * k * (100 * rho * fck) ** (1 / 3), 0.035 * k ** 1.5 * fck ** 0.5) * b * d * 1000
    # ugięcie długotrwałe – sztywność zastępcza 0,5·EI, pełzanie φ = 2,5
    Eeff = Ecm * 1e9 / (1 + 2.5); I = 0.5 * b * h ** 3 / 12
    a = 5 * qk * 1000 * leff ** 4 / (384 * Eeff * I) * 1000         # mm
    alim = leff * 1000 / 200
    s = min(0.75 * d, 0.30)
    wyn.update(ok=M <= MRd and a <= alim, As_pot=r(As_pot), n=n, fi=fi, As=r(As_prov), MRd=r(MRd), VRdc=r(VRdc),
               a=r(a, 1), alim=r(alim, 1), s=r(s * 100, 0),
               wyk_M=r(M / MRd * 100, 1), wyk_V=r(V / VRdc * 100, 1), wyk_a=r(a / alim * 100, 1))
    return wyn


def tabela(wiersze):
    """wiersze: [(opis, char, γ)] → wiersze z wartością obliczeniową + suma."""
    out = [dict(opis=o, char=r(c), gf=g, obl=r(c * g)) for o, c, g in wiersze]
    sc, so = sum(w['char'] for w in out), sum(w['obl'] for w in out)
    return dict(wiersze=out, suma_char=r(sc), suma_obl=r(so), gf_sr=r(so / sc if sc else 1))


def oblicz(model, zalozenia=None):
    Z = {**ZALOZENIA, **(zalozenia or {})}
    E = [e for e in model.get('elementy', []) if e.get('konstr') != '-']
    stropy = [e for e in E if e['kat'] == 'strop' and e.get('bbox')]
    dachy = [e for e in E if e['kat'] == 'dach' and e.get('bbox')]
    belki = [e for e in E if e['kat'] == 'belka' and e.get('bbox')]
    sciany = [e for e in E if e['kat'] == 'sciana' and e.get('bbox')]
    uwagi = []

    # poziomy stropów – grupowane po rzędnej wierzchu (±15 cm), od najwyższego
    poziomy = []
    for s in sorted(stropy, key=lambda e: -e['bbox'][1][2]):
        L, B, t, z0, z1 = wymiary(s)
        if t > 0.6 or L < 1.0: continue                          # bryła/ fundament – pomijam
        for p in poziomy:
            if abs(p['z1'] - z1) < 0.15: p['el'].append(s); break
        else: poziomy.append(dict(z1=z1, el=[s]))
    # płyta fundamentowa / posadzka na gruncie: nic konstrukcyjnego pod spodem → to nie strop
    pionowe = [e for e in E if e['kat'] in ('sciana', 'slup') and e.get('bbox')]
    def jest_pod(p):
        z = min(s['bbox'][0][2] for s in p['el'])
        return any(e['bbox'][1][2] <= z + 0.3 and e['bbox'][1][2] > z - 1.0 for e in pionowe)
    poziomy = [p for p in poziomy if jest_pod(p) and not any('fundament' in (s.get('typ') or '').lower() for s in p['el'])]
    dach_skosny = any(wymiary(d)[2] > 0.6 for d in dachy)

    pozycje, nr = [], 0
    for i, P in enumerate(poziomy):
        nr += 1
        t = max(wymiary(s)[2] for s in P['el'])
        z_spod = min(s['bbox'][0][2] for s in P['el'])
        kond = P['el'][0].get('kondygnacja') or f'+{P["z1"]:.2f}'
        pow_ = sum(wymiary(s)[0] * wymiary(s)[1] for s in P['el'])
        najwyzszy = i == 0 and not dach_skosny
        nazwa = 'Stropodach' if najwyzszy else f'Strop – {kond}'
        bet = klasa_betonu(P['el'][0].get('material'))
        g_wl = t * Z['ciezar_betonu']
        if najwyzszy:
            sn = Z['mi'] * Z['sk']
            T = tabela([('Warstwy stropodachu (ocieplenie, pokrycie, tynk)', Z['warstwy_stropodachu'], 1.35),
                        (f'Płyta żelbetowa gr. {t*100:.0f} cm [{t:.2f}·{Z["ciezar_betonu"]:.0f}]', g_wl, 1.35),
                        (f'Śnieg – strefa {Z["strefa_sniegu"]}, μ = {Z["mi"]}, sk = {Z["sk"]} kN/m²', sn, 1.5)])
        else:
            T = tabela([('Warstwy wykończeniowe (posadzka, wylewka, tynk)', Z['wykonczenie_stropu'], 1.35),
                        (f'Płyta żelbetowa gr. {t*100:.0f} cm [{t:.2f}·{Z["ciezar_betonu"]:.0f}]', g_wl, 1.35),
                        ('Ścianki działowe (obciążenie zastępcze)', Z['sciany_dzialowe'], 1.5),
                        ('Obciążenie użytkowe – kat. A', Z['uzytkowe'], 1.5)])
        podp = []
        poz = dict(nr=f'POZ.{nr}', nazwa=nazwa, kondygnacja=kond, poziom=r(P['z1']), elementy=[s['id'] for s in P['el']], pod=podp)
        podp.append(dict(nr=f'POZ.{nr}.1', nazwa='Płyta stropowa', elementy=[s['id'] for s in P['el']], obciazenia=T,
                         wyniki=[f'Grubość płyty z modelu: {t*100:.0f} cm, powierzchnia ok. {pow_:.1f} m²',
                                 f'Obciążenie obliczeniowe płyty qd = {T["suma_obl"]} kN/m², charakterystyczne qk = {T["suma_char"]} kN/m²'],
                         przyjeto=f'Płytę żelbetową gr. {t*100:.0f} cm, beton {bet}, stal {Z["stal"]}. Zbrojenie wg obliczeń MES konstruktora.'))
        # wieniec na ścianach nośnych pod stropem
        pod = [w for w in sciany if abs(w['bbox'][1][2] - z_spod) < 0.35 and (w.get('nosna') is not False) and wymiary(w)[1] >= 0.18]
        dl = sum(wymiary(w)[0] for w in pod)
        wien = [b for b in belki if rodzaj_belki(b) == 'W' and abs(b['bbox'][1][2] - P['z1']) < 0.35]
        bw = max([wymiary(w)[1] for w in pod] or [0.25]); hw = max(t, 0.18)
        if wien: bw, hw = wymiary(wien[0])[1], wymiary(wien[0])[2]
        if pod or wien:
            podp.append(dict(nr=f'POZ.{nr}.2', nazwa='Wieniec', elementy=[w['id'] for w in wien] or [w['id'] for w in pod],
                             wyniki=[f'Ściany nośne pod stropem: łączna długość ok. {dl:.1f} m' if pod else 'Wieniec z modelu'],
                             przyjeto=f'Wieniec żelbetowy {bw*100:.0f}/{hw*100:.0f} cm. Beton {bet}. Zbrojenie podłużne 4ø12 {Z["stal"]}, strzemiona ø8 co 25 cm.'))
        # nadproża i belki pod stropem: wierzch belki przy spodzie stropu (do 0,6 m niżej)
        pb = [b for b in belki if rodzaj_belki(b) != 'W' and -0.6 < (b['bbox'][1][2] - z_spod) < 0.25 and zelbet(b)]
        grupy = defaultdict(list)
        for b in pb:
            L, B, H, z0, z1 = wymiary(b)
            grupy[(rodzaj_belki(b), round(B, 2), round(H, 2))].append(b)
        k = 2
        for (rodz, B, H), gr in sorted(grupy.items(), key=lambda x: ('NPB'.index(x[0][0]), -x[0][2])):
            k += 1
            mx = max(gr, key=lambda b: wymiary(b)[0]); L = wymiary(mx)[0]
            leff = max(0.5, L - 0.25 if L > 1.2 else L)            # długość w modelu z oparciami → rozpiętość obliczeniowa
            bet_b = klasa_betonu(mx.get('material'))
            nad = max(0.0, z_spod - mx['bbox'][1][2])               # ściana między belką a stropem
            w = [('Ze stropu – ' + nazwa.lower() + f' [{T["suma_char"]}·{Z["szer_zbierania"]}]', T['suma_char'] * Z['szer_zbierania'], T['gf_sr']),
                 (f'Ciężar własny belki [{B:.2f}·{H:.2f}·{Z["ciezar_betonu"]:.0f}]', B * H * Z['ciezar_betonu'], 1.35)]
            if nad > 0.1: w.insert(1, (f'Mur nad belką h = {nad:.2f} m [{B:.2f}·{nad:.2f}·{Z["ciezar_muru"]:.0f}]', B * nad * Z['ciezar_muru'], 1.35))
            Tb = tabela(w)
            wyn = belka_zelbetowa(B, H, leff, Tb['suma_obl'], Tb['suma_char'], bet_b, Z)
            wyk = 999.0 if 'uwaga' in wyn else max(wyn['wyk_M'], wyn['wyk_a'])
            stan = 'czerwony' if wyk > 100 else 'zolty' if wyk >= 70 else 'zielony'     # jak w grze z kratownicami
            stany_el = {}                                         # kolor każdej belki z grupy wg jej własnej rozpiętości
            for b in gr:
                Lb = wymiary(b)[0]; wb = belka_zelbetowa(B, H, max(0.5, Lb - 0.25 if Lb > 1.2 else Lb), Tb['suma_obl'], Tb['suma_char'], bet_b, Z)
                u = 999.0 if 'uwaga' in wb else max(wb['wyk_M'], wb['wyk_a'])
                stany_el[b['id']] = 'czerwony' if u > 100 else 'zolty' if u >= 70 else 'zielony'
            nz = {'N': 'Nadproża', 'P': 'Podciąg', 'B': 'Belka'}[rodz]
            tytul = f'{nz} {B*100:.0f}/{H*100:.0f} cm, lmax = {L:.2f} m' + (f' ({len(gr)} szt.)' if len(gr) > 1 else '')
            linie = [f'Rozpiętość obliczeniowa leff = {leff:.2f} m (belka swobodnie podparta)',
                     f'Moment przęsłowy MEd = {wyn["M"]} kNm, siła poprzeczna VEd = {wyn["V"]} kN']
            if 'uwaga' in wyn:
                linie.append(wyn['uwaga']); przyj = f'{nz} do powiększenia – przekrój {B*100:.0f}/{H*100:.0f} cm niewystarczający.'
                uwagi.append(f'POZ.{nr}.{k}: {wyn["uwaga"]}')
            else:
                linie += [f'Zbrojenie potrzebne dolne As = {wyn["As_pot"]} cm². Przyjęto {wyn["n"]}ø{wyn["fi"]} o As = {wyn["As"]} cm²',
                          f'Nośność na zginanie: MEd = {wyn["M"]} kNm < MRd = {wyn["MRd"]} kNm ({wyn["wyk_M"]}%)',
                          f'Ścinanie: VEd = {wyn["V"]} kN {"<" if wyn["V"] <= wyn["VRdc"] else ">"} VRd,c = {wyn["VRdc"]} kN ({wyn["wyk_V"]}%)' + ('' if wyn['V'] <= wyn['VRdc'] else ' – potrzebne strzemiona obliczeniowe'),
                          f'Ugięcie długotrwałe a = {wyn["a"]} mm {"<" if wyn["a"] <= wyn["alim"] else ">"} alim = leff/200 = {wyn["alim"]} mm ({wyn["wyk_a"]}%)']
                przyj = f'{nz[:-1] if nz.endswith("a") else nz} żelbetowe {B*100:.0f}/{H*100:.0f} cm. Beton {bet_b}. Zbrojenie dolne {wyn["n"]}ø{wyn["fi"]} {Z["stal"]}. Strzemiona ø8 co {wyn["s"]:.0f} cm.'
                if rodz == 'N': przyj = f'Nadproże żelbetowe {B*100:.0f}/{H*100:.0f} cm. Beton {bet_b}. Zbrojenie dolne {wyn["n"]}ø{wyn["fi"]} {Z["stal"]}. Strzemiona ø8 co {wyn["s"]:.0f} cm. Zamiennie nadproża systemowe/prefabrykowane.'
                if not wyn['ok']: uwagi.append(f'POZ.{nr}.{k}: warunek nośności lub ugięcia nie spełniony – zwiększyć przekrój.')
            podp.append(dict(nr=f'POZ.{nr}.{k}', nazwa=tytul, elementy=[b['id'] for b in gr], obciazenia=Tb, ok=bool(wyn.get('ok')), wyk=wyk, stan=stan, stany=stany_el,
                             schemat=dict(typ='belka swobodnie podparta', leff=r(leff), qd=Tb['suma_obl']), wymiarowanie=wyn,
                             wyniki=linie, przyjeto=przyj))
        pozycje.append(poz)

    if not poziomy: uwagi.append('W modelu nie znaleziono stropów (kategoria Stropy) – obliczenia stropów i belek pominięte.')
    if dach_skosny: uwagi.append('Dach skośny – więźba dachowa liczona osobno (następny etap).')
    nieozn = [b for b in belki if rodzaj_belki(b) == 'B' and not b.get('konstr')]
    if nieozn: uwagi.append(f'{len(nieozn)} belek bez oznaczenia – policzono jako belki; nadproża oznacz „KONSTR: N” albo nazwą typu „Nadproże…”.')
    stany = {i: st for P in pozycje for q in P['pod'] for i, st in (q.get('stany') or {}).items()}
    przec = [i for i, st in stany.items() if st == 'czerwony']
    return dict(data=datetime.now(timezone.utc).isoformat(timespec='seconds'), zrodlo=model.get('zrodlo'),
                zalozenia=Z, pozycje=pozycje, uwagi=uwagi, przeciazone=przec, stany=stany, progi=dict(zielony='< 70%', zolty='70–100%', czerwony='> 100% – przeciążony'),
                zastrzezenie='Obliczenia wstępne, koncepcyjne – do weryfikacji przez konstruktora. Nie zastępują projektu konstrukcji.')
