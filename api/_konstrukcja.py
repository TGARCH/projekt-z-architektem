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
    lokalizacja='Katowice', strefa_sniegu=2, wysokosc_npm=300, sk=0.9, mi=0.8,   # PN-EN 1991-1-3, strefa 2
    uzytkowe_z_pomieszczen=True,  # obciążenie użytkowe wg nazw pomieszczeń nad stropem
    wykonczenie_stropu=1.5,     # posadzka + wylewka + tynk [kN/m²]
    sciany_dzialowe=0.8,        # zastępczo za ścianki działowe [kN/m²]
    uzytkowe=2.0,               # kat. A – mieszkalne [kN/m²]
    warstwy_stropodachu=1.2,    # ocieplenie + pokrycie + tynk [kN/m²]
    warstwy_dachu=0.6,          # pokrycie dachu na belkach/krokwiach [kN/m²]
    wiatr_qp=0.45,              # szczytowe ciśnienie prędkości wiatru qp [kN/m²] – strefa 1, teren kat. III, do ok. 10 m (założenie)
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


SKALA_WYM = [None]          # jednostka parametrów „Wymiary” z Revita (cm albo mm) → m, ustalana w oblicz()

def przekroj(e):
    """(L, b, h) belki z parametrów typu Revita, gdy są – geometria w IFC bywa przycięta połączeniem ze ścianą."""
    w, sk = e.get('wymiary') or {}, SKALA_WYM[0]
    L = w.get('Długość') or w.get('Dlugosc'); b = w.get('b'); h = w.get('h') or w.get('d')
    if sk and L and b and h: return L * sk, b * sk, h * sk
    Lg, Bg, Hg, _, _ = wymiary(e)
    return Lg, Bg, Hg

def ustal_skale(belki):
    dl = lambda b: math.hypot(wymiary(b)[0], max(0.0, wymiary(b)[2] - 0.5))     # belki skośne (krokwie) – długość po skosie
    ilorazy = sorted((b['wymiary'].get('Długość') or 0) / dl(b) for b in belki
                     if (b.get('wymiary') or {}).get('Długość') and wymiary(b)[0] > 0.3)
    if not ilorazy: return None
    m = ilorazy[len(ilorazy) // 2]
    return next((1 / k for k in (1, 100, 1000) if 0.8 * k < m < 1.25 * k), None)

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


CIEZAR = {'beton': 25.0, 'drewno': 5.0, 'stal': 78.5}
WARSTWY = [('beton', 25), ('żelbet', 25), ('zelbet', 25), ('jastrych', 21), ('wylewk', 21), ('posadzk', 21), ('cement', 21), ('płytk', 22),
           ('tynk', 19), ('gips', 12), ('pustak', 11), ('cerami', 11), ('cegł', 18), ('silika', 18), ('drewn', 5), ('osb', 6), ('sklejk', 6),
           ('wełn', 1.0), ('welna', 1.0), ('styro', 0.45), ('eps', 0.45), ('xps', 0.45), ('pir', 0.4), ('folia', 0), ('membran', 0), ('powietrz', 0)]

def ciezar_warstwy(m):
    m = (m or '').lower()
    return next((c for k, c in WARSTWY if k in m), 10.0)

def material_belki(e):
    m, t = str(e.get('material') or '').lower(), (e.get('typ') or '').lower()
    if any(k in m + ' ' + t for k in ('drewn', 'c24', 'kvh', 'gl24', 'glulam', 'sklejk', 'tarcic')): return 'drewno'
    if any(k in m + ' ' + t for k in ('stal', 's235', 's355', 'ipe', 'heb', 'hea', 'upn')): return 'stal'
    return 'beton'


# profile stalowe: h [mm] → (W [cm³], I [cm⁴], masa [kg/m]) – oś mocna
UPN_T = {80: (26.5, 106, 8.64), 100: (41.2, 206, 10.6), 120: (60.7, 364, 13.4), 140: (86.4, 605, 16.0), 160: (116, 925, 18.8), 180: (150, 1350, 22.0),
         200: (191, 1910, 25.3), 220: (245, 2690, 29.4), 240: (300, 3600, 33.2), 260: (371, 4820, 37.9), 280: (448, 6280, 41.8), 300: (535, 8030, 46.2)}
IPE_T = {80: (20.0, 80.1, 6.0), 100: (34.2, 171, 8.1), 120: (53.0, 318, 10.4), 140: (77.3, 541, 12.9), 160: (109, 869, 15.8), 180: (146, 1317, 18.8),
         200: (194, 1943, 22.4), 220: (252, 2772, 26.2), 240: (324, 3892, 30.7), 270: (429, 5790, 36.1), 300: (557, 8356, 42.2), 330: (713, 11770, 49.1),
         360: (904, 16270, 57.1), 400: (1160, 23130, 66.3)}
HEB_T = {100: (89.9, 450, 20.4), 120: (144, 864, 26.7), 140: (216, 1509, 33.7), 160: (311, 2492, 42.6), 180: (426, 3831, 51.2), 200: (570, 5696, 61.3),
         220: (736, 8091, 71.5), 240: (938, 11260, 83.2), 260: (1148, 14920, 93.0), 280: (1376, 19270, 103), 300: (1678, 25170, 117)}

def profil_stalowy(e):
    """(nazwa, W [m³], I [m⁴], ciężar [kN/m], h [m]) belki stalowej: z nazwy typu (IPE/HEB/UPN/C, „2×”, nadproże skręcane = 2 ceowniki)
    albo z właściwości przekroju Revita; None, gdy nie da się ustalić."""
    t = (e.get('typ') or '') + ' ' + (e.get('komentarz') or ''); tl = t.lower(); P = e.get('profil') or {}
    n = 2 if re.search(r'\b2\s*[x×]|podw|skręcan|skrecan', tl) else 1
    m = re.search(r'\b(IPE|HEB|HEA|UPN|UPE|C)\s*(\d{2,3})\b', t, re.I)
    if m:
        rodz, hh = m.group(1).upper(), int(m.group(2))
        tab = IPE_T if rodz == 'IPE' else HEB_T if rodz in ('HEB', 'HEA') else UPN_T
        if hh in tab:
            W, I, kg = tab[hh]; et = rodz if rodz != 'C' else 'UPN'
            sysm = {'IPE': 'ipe' if n > 1 else 'ipe1', 'HEB': 'heb', 'HEA': 'hea'}.get(et, 'upn')
            return (f'{n}×{et} {hh}' if n > 1 else f'{et} {hh}'), n * W * 1e-6, n * I * 1e-8, n * kg * 0.00981, hh / 1000, sysm, False
    if 'skręcan' in tl or 'skrecan' in tl:                      # nadproże z dwóch ceowników skręcanych przez mur: wysokość z przekroju / nazwy typu
        hh = (P.get('h') or 0) * 1000
        mm = re.search(r'(\d{3})\s*[x×]\s*(\d{2,3})', t)
        if not hh and mm: hh = int(mm.group(2))
        if hh:
            k = min(UPN_T, key=lambda x: abs(x - hh)); W, I, kg = UPN_T[k]
            return f'2×UPN {k}', 2 * W * 1e-6, 2 * I * 1e-8, 2 * kg * 0.00981, k / 1000, 'upn', True   # zgadnięte – do wyboru z listy
    if P.get('W') and P.get('h'):
        W = P['W']; A = P.get('A') or 0
        return (P.get('nazwa') or 'profil z modelu'), W, W * P['h'] / 2, (A * 78.5 if A else 0.4), P['h'], None, True
    return None

def belka_stalowa(prof, leff, qd, qk, fy=235):
    """Belka swobodnie podparta, stal S235 (γM0 = 1,0), zwichrzenie pominięte (pas ściskany stężony murem/stropem), ugięcie L/250."""
    nazwa, W, I, g, h = prof[:5]
    M = qd * leff ** 2 / 8; V = qd * leff / 2
    sig = M / W / 1000; f = 5 * qk * leff ** 4 / (384 * 210e6 * I) * 1000; flim = leff * 1000 / 250
    return dict(M=r(M), V=r(V), sig=r(sig, 0), fy=fy, a=r(f, 1), alim=r(flim, 1), wyk_M=r(sig / fy * 100, 1), wyk_a=r(f / flim * 100, 1), ok=sig <= fy and f <= flim)

def belka_drewniana(b, h, leff, qd, qk, Z=ZALOZENIA, ugiecie=250):
    """C24, klasa użytkowania 1, kmod = 0,8, γM = 1,3; ugięcie z kdef = 0,6, alim = l/250."""
    fmd = 24 * 0.8 / 1.3; fvd = 4.0 * 0.8 / 1.3
    M = qd * leff ** 2 / 8; V = qd * leff / 2
    W = b * h ** 2 / 6; I = b * h ** 3 / 12
    sig = M / W / 1000; tau = 1.5 * V / (b * h) / 1000
    a = 5 * qk * 1000 * leff ** 4 / (384 * 11e9 * I) * 1000 * 1.6
    alim = leff * 1000 / ugiecie
    return dict(M=r(M), V=r(V), sig=r(sig), fmd=r(fmd), tau=r(tau), fvd=r(fvd), a=r(a, 1), alim=r(alim, 1),
                wyk_M=r(sig / fmd * 100, 1), wyk_V=r(tau / fvd * 100, 1), wyk_a=r(a / alim * 100, 1), ok=sig <= fmd and tau <= fvd and a <= alim)


def szer_zbierania(b, belki, Z):
    """Połowa odległości do sąsiednich równoległych belek (rozstaw z modelu); bez sąsiadów – założenie domyślne."""
    (x0, y0, _), (x1, y1, _) = b['bbox']; wzdl_x = (x1 - x0) >= (y1 - y0)
    c = (y0 + y1) / 2 if wzdl_x else (x0 + x1) / 2
    zb = b['bbox'][1][2]; odl = {-1: None, 1: None}
    for o in belki:
        if o is b: continue
        (a0, b0, _), (a1, b1, _) = o['bbox']
        if ((a1 - a0) >= (b1 - b0)) != wzdl_x or abs(o['bbox'][1][2] - zb) > 0.4: continue
        if wzdl_x and min(x1, a1) - max(x0, a0) < 0.5 * (x1 - x0): continue
        if not wzdl_x and min(y1, b1) - max(y0, b0) < 0.5 * (y1 - y0): continue
        co = (b0 + b1) / 2 if wzdl_x else (a0 + a1) / 2
        d = co - c; s = 1 if d > 0 else -1
        if abs(d) > 0.05 and abs(d) < 6 and (odl[s] is None or abs(d) < odl[s]): odl[s] = abs(d)
    zn = [v for v in odl.values() if v]
    if not zn: return Z['szer_zbierania'], False
    return min(Z['szer_zbierania'] * 2, sum(v / 2 for v in zn) + (zn[0] / 2 if len(zn) == 1 else 0)), True


ZM = {}          # zamienniki zastosowane na stronie: klucz 'strop:<id>' / 'mur:<id>' / 'belka:<id>' / 'krokiew:<id>' → wybór (reset przy nowym eksporcie)
UKLAD_F = dict(kr=1.0, je=0.6, pk=0.55, wi=0.5)


def zamiennik_belki(zm, B, leff, qd0, qk0, rodz, Z):
    """Zamiennik nadproża / belki wybrany w porównaniu: (wyk, linie, przyjęto, nazwa)."""
    s_ = zm.get('sys'); co = 'Nadproże' if rodz == 'N' else 'Belka'
    if s_ == 'zel':
        b = B if rodz == 'N' else max(B, 0.2); h = zm['h']
        w = belka_zelbetowa(b, h, leff, qd0 + 1.35 * 25 * b * h, qk0 + 25 * b * h, 'C25/30', Z)
        if 'uwaga' in w: return 999.0, [w['uwaga']], f'{co} żelbetowe {b*100:.0f}/{h*100:.0f} cm – za małe.', f'{co} żelbetowe {b*100:.0f}/{h*100:.0f} cm'
        wyk = max(w['wyk_M'], w['wyk_a'])
        return wyk, [f'Zamiennik: żelbet C25/30 {b*100:.0f}/{h*100:.0f} cm – MEd = {w["M"]} kNm, MRd = {w["MRd"]} kNm ({w["wyk_M"]}%), ugięcie {w["a"]} mm / {w["alim"]} mm ({w["wyk_a"]}%)'], \
            f'{co} żelbetowe {b*100:.0f}/{h*100:.0f} cm. Beton C25/30. Zbrojenie dolne {w["n"]}ø{w["fi"]} {Z["stal"]}. Strzemiona ø8 co {w["s"]:.0f} cm.', f'{co} żelbetowe {b*100:.0f}/{h*100:.0f} cm'
    if s_ in ('ipe', 'upn', 'ipe1', 'hea', 'heb'):
        n = zm.get('n') or (1 if s_ in ('ipe1', 'hea', 'heb') else 2)
        m, W, I = zm['m'], zm['W'], zm['I']; g = n * m * 0.00981
        M = (qd0 + 1.35 * g) * leff ** 2 / 8; sig = M / (n * W * 1e-6) / 1e3; f = 5 * (qk0 + g) * leff ** 4 / (384 * 210e6 * n * I * 1e-8) * 1000
        wyk = max(sig / 235, f / (leff * 1000 / 250)) * 100
        opis = zm.get('et', f'{n}×' + s_.upper())
        return wyk, [f'Zamiennik: {opis}, stal S235 – MEd = {M:.2f} kNm, σ = {sig:.0f} MPa / 235 MPa, ugięcie {f:.1f} mm / L/250 = {leff*1000/250:.1f} mm ({wyk:.0f}%)'] + \
            (['Ceowniki z obu stron muru skręcane śrubami M12–M16 co ok. 60 cm, oparcie min. 20–25 cm na poduszkach betonowych + podlewka.'] if s_ == 'upn' else []), \
            f'{co} stalowe {opis}, stal S235' + (', skręcane śrubami przez mur.' if s_ == 'upn' else ', oparcie na podkładkach betonowych.'), f'{co} stalowe {opis}'
    if s_ == 'l19':
        wyk = 60 if leff <= 1.8 and qd0 <= 25 else 90 if leff <= 3.0 and qd0 <= 40 else 999.0
        return wyk, ['Zamiennik: nadproże prefabrykowane L19 – nośność orientacyjna, do sprawdzenia w tablicy producenta.'], 'Nadproże prefabrykowane L19 (liczba belek wg szerokości muru, dobór z tablicy producenta).', 'Nadproże L19'
    return None


def policz_belki(pb, nr, podp, uwagi, Z, obciazenie, z_spod, wszystkie, start=None, szer_fn=None):
    grupy = defaultdict(list)
    for b in pb:
        L, B, H = przekroj(b)
        rz = rodzaj_belki(b)
        grupy[(rz, material_belki(b), round(B, 2), round(H, 2)) + ((b['id'],) if rz == 'N' else ())].append(b)   # nadproża – każde osobno
    k = start if start is not None else len(podp)
    for klucz, gr in sorted(grupy.items(), key=lambda x: ('NPB'.index(x[0][0]), -x[0][3], -przekroj(x[1][0])[0])):
        rodz, mat, B, H = klucz[:4]
        prof = profil_stalowy(gr[0]) if mat == 'stal' else None
        if mat == 'stal' and not prof: continue                         # stal bez rozpoznanego przekroju – patrz uwaga niżej
        k += 1
        nz = {'N': 'Nadproże', 'P': 'Podciąg', 'B': 'Belka'}[rodz] + (' drewniane' if mat == 'drewno' and rodz == 'N' else ' drewniany' if mat == 'drewno' and rodz == 'P' else ' drewniana' if mat == 'drewno' else '')
        def licz(b):
            L = przekroj(b)[0]; leff = max(0.5, L - 0.25 if L > 1.2 else L)
            if szer_fn: szer, z_mod = szer_fn(b)                     # połowa rozpiętości stropu po obu stronach belki
            else: szer, z_mod = (Z['szer_zbierania'], False) if rodz == 'N' else szer_zbierania(b, wszystkie, Z)
            nad = max(0.0, z_spod - b['bbox'][1][2]) if z_spod is not None else 0
            T = obciazenie(B, H, mat, szer, nad)
            if mat == 'stal':                                            # ciężar własny z profilu, nie z obrysu
                T = tabela([(w['opis'], w['char'], w['gf']) for w in T['wiersze'] if not w['opis'].startswith('Ciężar własny')] +
                           [(f'Ciężar własny {prof[0]} [{prof[3]:.2f} kN/m]', prof[3], 1.35)])
                wyn = belka_stalowa(prof, leff, T['suma_obl'], T['suma_char'])
                return L, leff, szer, z_mod, T, wyn, max(wyn['wyk_M'], wyn['wyk_a'])
            wyn = belka_drewniana(B, H, leff, T['suma_obl'], T['suma_char'], Z) if mat == 'drewno' else belka_zelbetowa(B, H, leff, T['suma_obl'], T['suma_char'], klasa_betonu(b.get('material')), Z)
            u = 999.0 if 'uwaga' in wyn else max(wyn['wyk_M'], wyn['wyk_a'], wyn['wyk_V'] if mat == 'drewno' else 0)
            return L, leff, szer, z_mod, T, wyn, u
        wyniki = {b['id']: licz(b) for b in gr}
        mid = max(gr, key=lambda b: wyniki[b['id']][6])                        # miarodajna = najbardziej wytężona
        L, leff, szer, z_mod, Tb, wyn, wyk = wyniki[mid['id']]
        stan = 'czerwony' if wyk > 100 else 'zolty' if wyk >= 70 else 'zielony'     # jak w grze z kratownicami
        stany_el = {i: ('czerwony' if v[6] > 100 else 'zolty' if v[6] >= 70 else 'zielony') for i, v in wyniki.items()}
        tytul = f'{nz} {B*100:.0f}/{H*100:.0f} cm, l = {L:.2f} m' + (f' ({len(gr)} szt., miarodajna)' if len(gr) > 1 else '')
        linie = [f'Rozpiętość obliczeniowa leff = {leff:.2f} m (belka swobodnie podparta)',
                 f'Szerokość zbierania {szer:.2f} m – ' + (z_mod if isinstance(z_mod, str) else 'z rozstawu belek w modelu' if z_mod else 'założona' + ('' if rodz == 'N' else ' (brak sąsiednich belek)')),
                 f'Moment przęsłowy MEd = {wyn["M"]} kNm, siła poprzeczna VEd = {wyn["V"]} kN']
        if mat == 'stal':
            linie += [f'Przekrój: {prof[0]}, stal S235 – Wel = {prof[1]*1e6:.0f} cm³, I = {prof[2]*1e8:.0f} cm⁴',
                      f'Zginanie: σ = MEd/Wel = {wyn["sig"]:.0f} MPa {"<" if wyn["sig"] <= wyn["fy"] else ">"} fy = {wyn["fy"]} MPa ({wyn["wyk_M"]}%) – zwichrzenie pominięte (pas ściskany stężony murem/stropem)',
                      f'Ugięcie a = {wyn["a"]} mm {"<" if wyn["a"] <= wyn["alim"] else ">"} alim = leff/250 = {wyn["alim"]} mm ({wyn["wyk_a"]}%)']
            if prof[6]: linie.append(f'Profil nie jest określony w modelu – przyjęto {prof[0]}; wybierz profil z listy w modelu 3D i „Zastosuj w projekcie”.')
            if prof[5] == 'upn': linie.append('Ceowniki z obu stron muru skręcane śrubami M12–M16 co ok. 60 cm, oparcie min. 20–25 cm na poduszkach betonowych + podlewka.')
            przyj = f'{nz} stalowe {prof[0]}, stal S235' + (' – do powiększenia.' if not wyn['ok'] else '.')
            nz = nz + ' stalowe' if rodz == 'N' else nz + ' stalowa' if rodz == 'B' else nz + ' stalowy'
            tytul = f'{nz} {prof[0]}, l = {L:.2f} m' + (f' ({len(gr)} szt., miarodajna)' if len(gr) > 1 else '')
        elif mat == 'drewno':
            linie += [f'Zginanie: σm,d = {wyn["sig"]} MPa {"<" if wyn["sig"] <= wyn["fmd"] else ">"} fm,d = {wyn["fmd"]} MPa ({wyn["wyk_M"]}%) – drewno C24',
                      f'Ścinanie: τd = {wyn["tau"]} MPa {"<" if wyn["tau"] <= wyn["fvd"] else ">"} fv,d = {wyn["fvd"]} MPa ({wyn["wyk_V"]}%)',
                      f'Ugięcie końcowe a = {wyn["a"]} mm {"<" if wyn["a"] <= wyn["alim"] else ">"} alim = leff/250 = {wyn["alim"]} mm ({wyn["wyk_a"]}%)']
            if 'dwute' in (mid.get('typ') or '').lower() or 'sklejk' in (mid.get('typ') or '').lower():
                linie.append('Belka dwuteowa liczona jako pełny przekrój z obrysu – sprawdzić w tablicach producenta (rozpiętość dopuszczalna dla rozstawu).')
            przyj = f'{nz} {B*100:.0f}/{H*100:.0f} cm, drewno C24' + (' – do powiększenia lub zagęszczenia rozstawu.' if not wyn['ok'] else '.')
        elif 'uwaga' in wyn:
            linie.append(wyn['uwaga']); przyj = f'{nz} do powiększenia – przekrój {B*100:.0f}/{H*100:.0f} cm niewystarczający.'
        else:
            bet_b = klasa_betonu(mid.get('material'))
            linie += [f'Zbrojenie potrzebne dolne As = {wyn["As_pot"]} cm². Przyjęto {wyn["n"]}ø{wyn["fi"]} o As = {wyn["As"]} cm²',
                      f'Nośność na zginanie: MEd = {wyn["M"]} kNm {"<" if wyn["M"] <= wyn["MRd"] else ">"} MRd = {wyn["MRd"]} kNm ({wyn["wyk_M"]}%)',
                      f'Ścinanie: VEd = {wyn["V"]} kN {"<" if wyn["V"] <= wyn["VRdc"] else ">"} VRd,c = {wyn["VRdc"]} kN ({wyn["wyk_V"]}%)' + ('' if wyn['V'] <= wyn['VRdc'] else ' – potrzebne strzemiona obliczeniowe'),
                      f'Ugięcie długotrwałe a = {wyn["a"]} mm {"<" if wyn["a"] <= wyn["alim"] else ">"} alim = leff/200 = {wyn["alim"]} mm ({wyn["wyk_a"]}%)']
            zw = 'Nadproże żelbetowe' if rodz == 'N' else 'Podciąg żelbetowy' if rodz == 'P' else 'Belkę żelbetową'
            przyj = f'{zw} {B*100:.0f}/{H*100:.0f} cm. Beton {bet_b}. Zbrojenie dolne {wyn["n"]}ø{wyn["fi"]} {Z["stal"]}. Strzemiona ø8 co {wyn["s"]:.0f} cm.' + (' Zamiennie nadproża systemowe/prefabrykowane.' if rodz == 'N' else '')
        if rodz == 'N' and mat == 'beton' and 'uwaga' not in wyn:
            q = Tb['suma_obl']
            if leff <= 1.8 and q <= 25:
                sug = 'prefabrykowane nadproże systemowe (np. ceramiczno-betonowe L19 w zestawie z nadmurowaniem albo z betonu komórkowego) – rozpiętość i obciążenie typowe dla tablic producentów; zwykle taniej i szybciej niż monolit'
            elif leff <= 3.0 and q <= 40:
                sug = 'prefabrykat możliwy przy większej liczbie belek w zestawie lub wyższym nadmurowaniu – sprawdzić tablicę nośności producenta; alternatywa: żelbet monolityczny razem z wieńcem'
            else:
                sug = 'żelbet monolityczny (rozpiętość lub obciążenie poza typowym zakresem prefabrykatów)'
            linie.append('Sugestia: ' + sug + ('.' if sug.startswith('żelbet') else '. Dobór prefabrykatu: z tablicy producenta dla qd = ' + f'{q:.2f} kN/m i światła ok. {max(0.5, L - 0.5):.2f} m.'))
        if stan == 'czerwony': uwagi.append(f'POZ.{nr}.{k}: {nz} {B*100:.0f}/{H*100:.0f} cm – element przeciążony, wykorzystanie {"ponad 100" if wyk >= 999 else round(wyk)}%.')
        bez_wl = [w for w in Tb['wiersze'] if not w['opis'].startswith('Ciężar własny')]
        klucz_z = 'belka:' + gr[0]['id']; zm = ZM.get(klucz_z); zam = None
        if zm:
            zr = zamiennik_belki(zm, B, leff, sum(w['obl'] for w in bez_wl), sum(w['char'] for w in bez_wl), rodz, Z)
            if zr:
                wyk, lz, przyj, nz_z = zr; wyk = r(wyk, 1); linie = linie[:2] + lz; tytul = f'{nz_z}, l = {L:.2f} m – zamiennik' + (f' ({len(gr)} szt.)' if len(gr) > 1 else '')
                stan = 'czerwony' if wyk > 100 else 'zolty' if wyk >= 70 else 'zielony'
                stany_el = {i: stan for i in wyniki}; wyniki = {i: v[:6] + (wyk,) for i, v in wyniki.items()}
                zam = dict(klucz=klucz_z, opis=nz_z); wyn = dict(ok=wyk <= 100)
        belka = dict(L=r(L), leff=r(leff), b=r(B, 3), h=r(zm.get('h', H) if zm else H, 3), mat=mat, rodz=rodz, szer=r(szer), klucz=klucz_z, sys=(zm or {}).get('sys'),
                     qd=r(sum(w['obl'] for w in bez_wl)), qk=r(sum(w['char'] for w in bez_wl)), g=r(prof[3], 3) if prof else None,
                     prof=prof[0] if prof else None, sys_m=prof[5] if prof else None, zgad=bool(prof and prof[6])) if mat in ('beton', 'drewno', 'stal') else None
        podp.append(dict(nr=f'POZ.{nr}.{k}', nazwa=tytul, elementy=[b['id'] for b in gr], obciazenia=Tb, ok=bool(wyn.get('ok')), wyk=wyk, stan=stan, stany=stany_el, wyki={i: r(v[6], 0) for i, v in wyniki.items()}, belka=belka, zamiennik=zam,
                         schemat=dict(typ='belka swobodnie podparta', leff=r(leff), qd=Tb['suma_obl']), wymiarowanie=wyn, wyniki=linie, przyjeto=przyj))


def rozpietosc(plyta, podpory):
    """Największy rozstaw podpór (ścian, belek, słupów) pod płytą w każdym kierunku; zwraca (leff, kierunek, ile kierunków z podporami)."""
    (x0, y0, _), (x1, y1, _) = plyta['bbox']
    wyn = {}
    for kier, (a0, a1, b0, b1) in (('X', (x0, x1, y0, y1)), ('Y', (y0, y1, x0, x1))):
        os_ = []
        for e in podpory:
            (ex0, ey0, _), (ex1, ey1, _) = e['bbox']
            ea0, ea1, eb0, eb1 = (ex0, ex1, ey0, ey1) if kier == 'X' else (ey0, ey1, ex0, ex1)
            if e['kat'] != 'slup' and (ea1 - ea0) > 0.6 * (eb1 - eb0): continue      # ściana/belka biegnie wzdłuż tego kierunku – nie podpiera go
            if min(b1, eb1) - max(b0, eb0) < 0.1: continue                            # poza płytą w drugim kierunku
            c = (ea0 + ea1) / 2
            if a0 - 0.4 <= c <= a1 + 0.4: os_.append(min(max(c, a0), a1))
        os_ = sorted(set(round(c, 1) for c in os_))
        if len(os_) >= 2: wyn[kier] = (max(b - a for a, b in zip(os_, os_[1:])), len(os_) >= 3)
    if not wyn:
        return max(0.5, min(x1 - x0, y1 - y0)), '', 0, False
    kier = min(wyn, key=lambda k: wyn[k][0])
    return max(0.5, wyn[kier][0]), kier, len(wyn), wyn[kier][1]


def plyta_zelbetowa(t, leff, qd, qk, beton, Z=ZALOZENIA, ciagla=False):
    fck, fcd, fctm, Ecm = BETON[beton]
    d = t - 0.02 - 0.005; b = 1.0
    M = qd * leff ** 2 / (10 if ciagla else 8)
    mu = min(M / (b * d ** 2 * fcd * 1000), 0.49)
    xi = 1 - math.sqrt(1 - 2 * mu)
    As = max(xi * d * fcd / Z['fyd'] * 1e4, max(0.26 * fctm / Z['fyk'], 0.0013) * d * 1e4)
    fi, s_ = next(((f, sp) for f in (8, 10, 12, 14) for sp in (20, 15, 12.5, 10) if math.pi * (f / 10) ** 2 / 4 * 100 / sp >= As), (16, 10))
    As_p = math.pi * (fi / 10) ** 2 / 4 * 100 / s_
    x = As_p * Z['fyd'] / (100 * fcd)
    MRd = As_p / 1e4 * Z['fyd'] * 1000 * (d - 0.4 * x / 100)
    rho, rho0 = As / 1e4 / d, math.sqrt(fck) * 1e-3
    ld_lim = 11 + 1.5 * math.sqrt(fck) * rho0 / rho + (3.2 * math.sqrt(fck) * (rho0 / rho - 1) ** 1.5 if rho < rho0 else 0) if rho <= rho0 else 11 + 1.5 * math.sqrt(fck) * rho0 / rho
    ld_lim = min(ld_lim * (1.3 if ciagla else 1.0), 40.0)          # K = 1,3 przęsło skrajne płyty ciągłej
    ld = leff / d
    t_min = leff / ld_lim + 0.025
    return dict(M=r(M), As=r(As), fi=fi, s=s_, As_prov=r(As_p), MRd=r(MRd), ld=r(ld, 1), ld_lim=r(ld_lim, 1), t_min=r(math.ceil(t_min * 100) / 100),
                wyk_M=r(M / MRd * 100, 1), wyk_ld=r(ld / ld_lim * 100, 1))


def zelbet_sciana(w):
    m = ' '.join([str(w.get('material') or ''), w.get('typ') or ''] + [str(x[0]) for x in (w.get('warstwy') or [])]).lower()
    return ('beton' in m and 'komórk' not in m and 'komork' not in m) or 'żelbet' in m or 'zelbet' in m


def mur_nosnosc(w, t, h, N1, N2, zm=None):
    """Uproszczone sprawdzenie muru wg PN-EN 1996-1-1 (pasmo 1 m): fk = K·fb^0,7·fm^0,3, γM = 2,2. zm – zamiennik z porównania."""
    nazwy = ' '.join([str(w.get('material') or ''), w.get('typ') or ''] + [str(x[0]) for x in (w.get('warstwy') or [])]).lower()
    ws = w.get('warstwy') or []
    tm = max([g for m, g in ws if any(k in m.lower() for k in ('pustak', 'cerami', 'cegł', 'silika', 'komórk', 'komork', 'ytong', 'bloczek', 'mur'))] or [t])
    m = re.search(r'(\d{1,2})\s*mpa', nazwy); fb_model = float(m.group(1)) if m else None
    if zm:
        tm, fb_model = zm['t'], zm.get('fb')
        nazwy = {'cer': 'cerami', 'sil': 'silika', 'bk': 'komórk', 'zel': 'żelbet'}[zm['sys']]
    if 'żelbet' in nazwy:
        rodzaj, zapr, klasy, K = 'żelbetowy', 'beton C25/30', [25], 1
        fk_f = lambda fb: 0.85 * 16.7 * 2.2
    elif 'komórk' in nazwy or 'komork' in nazwy or 'ytong' in nazwy or 'gazobet' in nazwy or 'aac' in nazwy:
        rodzaj, zapr, klasy, K = 'z betonu komórkowego', 'do cienkich spoin', [2, 3, 4, 5, 6, 7], 0.8
        fk_f = lambda fb: K * fb ** 0.85
    elif 'silika' in nazwy:
        rodzaj, zapr, klasy, K = 'silikatowy', 'do cienkich spoin', [10, 15, 20, 25], 0.8
        fk_f = lambda fb: K * fb ** 0.85
    else:
        rodzaj, zapr, klasy, K = 'ceramiczny', 'M10', [5, 10, 15, 20, 25, 30], 0.45
        fk_f = lambda fb: K * fb ** 0.7 * 10 ** 0.3
    NRd = lambda fb, phi: phi * tm * fk_f(fb) / 2.2 * 1000
    Nm = (N1 + N2) / 2
    fb_min = next((fb for fb in klasy if NRd(fb, 0.70) >= N1 and NRd(fb, 0.60) >= Nm), klasy[-1])
    fb = fb_model or max(fb_min, 15 if rodzaj == 'ceramiczny' else fb_min)
    wyk = max(N1 / NRd(fb, 0.70), Nm / NRd(fb, 0.60)) * 100
    return dict(t=tm, rodzaj=rodzaj, zaprawa=zapr, fb=fb_model, fb_przyj=fb if fb_model else fb_min, fb_min=fb_min,
                fk=r(fk_f(fb)), fd=r(fk_f(fb) / 2.2), NR1=r(NRd(fb, 0.70)), NRm=r(NRd(fb, 0.60)), wyk=r(wyk, 1),
                opis=f'{rodzaj}, fb = {fb:g} MPa' + (' (z modelu)' if fb_model else ' (przyjęto do sprawdzenia)'))


# obciążenia użytkowe wg przeznaczenia pomieszczenia (PN-EN 1991-1-1, górne wartości z zakresów – do potwierdzenia z konstruktorem)
UZYTKOWE = [(r'gara[zż]|post[oó]j|parking|wiata', 2.5, 'garaż, kat. F'), (r'balkon|loggi|taras', 4.0, 'balkon / taras, kat. A'),
            (r'schod|klatk', 3.0, 'schody, kat. A'), (r'sklep|handl|usług|uslug|lokal', 4.0, 'handel i usługi, kat. D1'),
            (r'biur|gabinet|pracowni|kancelari', 3.0, 'biuro, kat. B'), (r'strych|nieużytk|nieuzytk', 1.0, 'strych / poddasze nieużytkowe'),
            (r'sala|jadalnia zbior|świetlic|swietlic', 4.0, 'sala zgromadzeń, kat. C')]

def uzytkowe_pomieszczenia(E, z_wierzch, plyta, Z):
    """Najbardziej obciążone pomieszczenie stojące na stropie (podłoga przy wierzchu płyty, w obrysie płyty)."""
    (x0, y0, _), (x1, y1, _) = plyta['bbox']; wyn = []
    for e in E:
        if e['kat'] != 'pomieszczenie' or not e.get('bbox'): continue
        (a0, b0, c0), (a1, b1, _) = e['bbox']
        if not (z_wierzch - 0.2 <= c0 <= z_wierzch + 0.4): continue
        if min(x1, a1) - max(x0, a0) < 0.3 or min(y1, b1) - max(y0, b0) < 0.3: continue
        nazwa = (e.get('komentarz') or '').split(' – ')[0]
        q, op = next(((q, op) for wz, q, op in UZYTKOWE if re.search(wz, nazwa.lower())), (Z['uzytkowe'], 'mieszkalne, kat. A'))
        wyn.append((q, op, nazwa))
    return max(wyn, key=lambda x: x[0]) if wyn else None


# ślad węglowy A1–A3 [kg CO2e/m³] – te same wartości orientacyjne co co2.js (ICE v4 / ÖKOBAUDAT), drewno bez węgla biogenicznego
CO2_M3 = dict(zelbet=415, ceramika=190, silikat=235, bk=155, drewno=145)
CO2_MAT = [(r'żelbet|zelbet|beton(?! kom)|c\d{2}/\d{2}', 'zelbet'), (r'silika|wapienno', 'silikat'), (r'komórk|komork|gazobet|ytong|\bbk\b', 'bk'),
           (r'pustak|cerami|cegł|cegl|porotherm|max', 'ceramika'), (r'drewn|c24|kvh|klejon|sklejk', 'drewno')]

def co2_konstrukcji(E):
    """Ślad węglowy elementów nośnych z modelu (A1–A3): objętość × wskaźnik materiału. Ściany – tylko warstwa nośna."""
    suma = defaultdict(float)
    def rodzaj(txt):
        return next((k for wz, k in CO2_MAT if re.search(wz, (txt or '').lower())), None)
    for e in E:
        if not e.get('bbox') or e['kat'] not in ('strop', 'sciana', 'belka', 'slup', 'fundament', 'dach'): continue
        L, B, H, _, _ = wymiary(e)
        if e['kat'] == 'sciana':
            if e.get('nosna') is False: continue
            w = [x for x in (e.get('warstwy') or []) if rodzaj(x[0])]
            t, k = (max(w, key=lambda x: x[1])[1], rodzaj(max(w, key=lambda x: x[1])[0])) if w else (B, rodzaj(e.get('material')) or 'ceramika')
            V = L * H * t * 0.85                                                    # ok. 15 % na otwory
        elif e['kat'] in ('strop', 'dach'):
            w = [x for x in (e.get('warstwy') or []) if rodzaj(x[0]) in ('zelbet', 'drewno')]
            if w: t, k = w[0][1], rodzaj(w[0][0])
            elif e['kat'] == 'strop': t, k = H, 'zelbet'
            else: continue
            V = L * B * t
        else:
            Lp, Bp, Hp = przekroj(e) if e['kat'] in ('belka', 'slup') else (L, B, H)
            V = (e.get('wymiary') or {}).get('Objętość') or Lp * Bp * Hp
            k = 'drewno' if material_belki(e) == 'drewno' else rodzaj(e.get('material')) or 'zelbet'
            if material_belki(e) == 'stal': continue
        if k: suma[k] += V
    kg = {k: v * CO2_M3[k] for k, v in suma.items()}
    return dict(objetosc={k: r(v, 1) for k, v in suma.items()}, kg={k: r(v, 0) for k, v in kg.items()}, razem=r(sum(kg.values()), 0))


NAZWY_MAT = dict(zelbet='żelbet', ceramika='mur ceramiczny', silikat='mur silikatowy', bk='beton komórkowy', drewno='drewno')

def slad_txt(model):
    c = model.get('_co2') or {}
    if not c.get('razem'): return 'Brak elementów nośnych do policzenia.'
    czesci = '; '.join(f'{NAZWY_MAT[k]} ok. {c["objetosc"][k]} m³ – {c["kg"][k] / 1000:.1f} t' for k in sorted(c['kg'], key=lambda k: -c['kg'][k]))
    return (f'Ślad węglowy wbudowany elementów nośnych z modelu (etap A1–A3): ok. {c["razem"] / 1000:.1f} t CO2e ({czesci}). '
            'Wskaźniki orientacyjne z baz ICE v4 i ÖKOBAUDAT, drewno bez węgla biogenicznego; ściany – tylko warstwa nośna, otwory ok. 15 %. '
            'Do obliczenia GWP w cyklu życia (EPBD) – zastąpić deklaracjami EPD wyrobów i uzupełnić o etapy A4–C4.')


def opis_konstrukcji(model, Z, pozycje, uwagi):
    """Opis techniczny konstrukcji (wstępny) złożony z wyników obliczeń – układ jak w opisie PT konstrukcji."""
    pod = [q for P in pozycje for q in P['pod']]
    grupa = lambda f: [q for q in pod if f(q)]
    def zd(qs):
        g = {}
        for q in qs: g.setdefault(q['przyjeto'], []).append(q['nr'])
        return ' '.join(f'{", ".join(n) if len(n) <= 3 else f"{n[0]} … {n[-1]} ({len(n)} poz.)"}: {t}' for t, n in g.items())
    uz = sorted({w['opis'] for q in pod for w in (q.get('obciazenia') or {}).get('wiersze', []) if w['opis'].startswith('Obciążenie użytkowe')})
    uz_txt = '; '.join(u.replace('Obciążenie użytkowe – ', '') for u in uz) or f"kat. A {Z['uzytkowe']} kN/m²"
    sek = [
        ('1. Przedmiot opracowania', f'Wstępne rozwiązania konstrukcyjne budynku opracowane na podstawie modelu BIM ({model.get("zrodlo") or "model z Revita"}). Opracowanie służy do koordynacji projektu architektonicznego i jako materiał wyjściowy dla projektanta konstrukcji.'),
        ('2. Podstawa opracowania', 'Model BIM projektu; PN-EN 1990 (podstawy projektowania), PN-EN 1991-1-1 (ciężar własny i obciążenia użytkowe), PN-EN 1991-1-3 (śnieg), PN-EN 1992-1-1 (konstrukcje z betonu), PN-EN 1995-1-1 (konstrukcje drewniane), PN-EN 1996-1-1 (konstrukcje murowe).'),
        ('3. Założenia i obciążenia', f'Lokalizacja: {Z.get("lokalizacja", "")}, strefa obciążenia śniegiem {Z["strefa_sniegu"]}, sk = {Z["sk"]} kN/m², współczynnik kształtu dachu μ = {Z["mi"]}. '
            f'Ciężary własne przegród wg warstw typów z modelu; wykończenie stropów {Z["wykonczenie_stropu"]} kN/m², obciążenie zastępcze od ścianek działowych {Z["sciany_dzialowe"]} kN/m². '
            f'Obciążenia użytkowe: {uz_txt}. '
            f'Współczynniki częściowe: γG = {Z["gamma_G"]}, γQ = {Z["gamma_Q"]}. Stal zbrojeniowa {Z["stal"]}.'),
        ('4. Stropy', zd(grupa(lambda q: 'Płyta' in q['nazwa'])) or 'Brak stropów w modelu.'),
        ('5. Wieńce', zd(grupa(lambda q: q['nazwa'] == 'Wieniec')) or 'Brak.'),
        ('6. Ściany nośne', zd(grupa(lambda q: q.get('mur'))) or 'Brak ścian murowanych pod stropami w modelu.'),
        ('7. Nadproża, belki i podciągi', zd(grupa(lambda q: q.get('belka'))) or 'Brak.'),
        ('8. Uwagi', ' '.join(uwagi) or 'Brak uwag.'),
        ('9. Ślad węglowy konstrukcji (orientacyjnie)', slad_txt(model)),
        ('10. Zastrzeżenie', 'Opracowanie ma charakter koncepcyjny i nie zastępuje projektu konstrukcji wykonanego i podpisanego przez projektanta z uprawnieniami. Wszystkie rozwiązania do weryfikacji przez konstruktora.'),
    ]
    return [dict(tytul=t, tekst=x) for t, x in sek]


def mi_sniegu(alfa):
    """Współczynnik kształtu dachu μ1 wg PN-EN 1991-1-3 tabl. 5.2."""
    return 0.8 if alfa <= 30 else 0.8 * (60 - alfa) / 30 if alfa < 60 else 0.0


def cpe_polaci(alfa):
    """Uproszczony współczynnik ciśnienia zewnętrznego na połaci nawietrznej (parcie) – założenie."""
    return 0.2 if alfa < 15 else 0.5 if alfa < 30 else 0.7


def nazwa_wiezby(e):
    """Element więźby opisany w modelu (nazwa typu albo Komentarze): murłata / płatew / kalenica / jętka / kleszcze / słupek."""
    t = ((e.get('typ') or '') + ' ' + (e.get('komentarz') or '')).lower()
    if re.search(r'mur\w?[łl]at', t): return 'murłata'                        # też literówki typu „murułata”
    for k, n in (('murł', 'murłata'), ('murl', 'murłata'), ('kalenic', 'płatew kalenicowa'), ('płatw', 'płatew'), ('platw', 'płatew'), ('płatew', 'płatew'), ('platew', 'płatew'),
                 ('jętk', 'jętka'), ('jetk', 'jętka'), ('klesz', 'kleszcze'), ('miecz', 'miecz'), ('słupek', 'słupek'), ('slupek', 'słupek')):
        if k in t: return n
    return None


def jest_krokwia(e):
    if e['kat'] != 'belka' or rodzaj_belki(e) in ('W', 'N'): return False
    t = (e.get('typ') or '').lower()
    if 'krokw' in t or 'krokiew' in t: return True
    if nazwa_wiezby(e): return False
    _, a = geom_krokwi(e)
    return material_belki(e) == 'drewno' and 8 <= a <= 70


def geom_krokwi(e):
    """(oś pozioma 0/1, rzędna osi niskiego końca s_lo, wysokiego s_hi), kąt α [°] – z bbox i wierzchołków."""
    (x0, y0, z0), (x1, y1, z1) = e['bbox']
    ax = 0 if (x1 - x0) >= (y1 - y0) else 1
    lo, hi = (x0, x1) if ax == 0 else (y0, y1)
    lx, dz = hi - lo, z1 - z0
    h = przekroj(e)[2]
    if lx < 0.5 or dz < 0.25: return (ax, lo, hi), 0.0
    v = e.get('v') or []
    pts = [(v[i + ax], v[i + 2]) for i in range(0, len(v) - 2, 3)]
    if pts:
        zl = [z for s_, z in pts if s_ < lo + 0.3 * lx] or [z0]; zh = [z for s_, z in pts if s_ > hi - 0.3 * lx] or [z1]
        if sum(zl) / len(zl) > sum(zh) / len(zh): lo, hi = hi, lo          # niski koniec po stronie większej współrzędnej
    a = math.atan2(max(0.0, dz - h), lx)
    for _ in range(4): a = math.atan2(max(0.0, dz - h / max(0.2, math.cos(a))), lx)
    return (ax, lo, hi), math.degrees(a)


ZBIOR = defaultdict(list)          # podpora krokwi → szerokości zbierania z kolejnych krokwi


def policz_krokwie(krokwie, inne, Z, uwagi):
    """Krokwie wstawione pojedynczo w modelu: kąt, rozstaw, podpory (ściany, belki poziome) z geometrii; śnieg + wiatr + pokrycie."""
    dane = {}; ZBIOR.clear()
    for k in krokwie:
        (ax, lo, hi), alfa = geom_krokwi(k)
        L, B, H = przekroj(k)
        (x0, y0, z0), (x1, y1, z1) = k['bbox']
        c = (y0 + y1) / 2 if ax == 0 else (x0 + x1) / 2
        ca = math.cos(math.radians(alfa)); lx = abs(hi - lo)
        z_u = lambda s_, lo=lo, lx=lx, z0=z0, alfa=alfa: z0 + abs(s_ - lo) * math.tan(math.radians(alfa))   # spód krokwi nad punktem
        podp = []
        for e in inne:
            (a0, b0, c0), (a1, b1, c1) = e['bbox']
            p0, p1, q0, q1 = (a0, a1, b0, b1) if ax == 0 else (b0, b1, a0, a1)
            if not (q0 - 0.05 <= c <= q1 + 0.05) or (p1 - p0) > 0.8: continue          # musi przecinać krokiew poprzecznie
            sm = (p0 + p1) / 2
            if not (min(lo, hi) - 0.05 <= sm <= max(lo, hi) + 0.05): continue
            tol = 0.6 if nazwa_wiezby(e) else 0.35
            if -tol - 0.15 <= z_u(sm) - c1 <= tol: podp.append((round(abs(sm - lo), 2), e['id']))
        ids_p = {}
        for p_, i_ in podp: ids_p.setdefault(p_, i_)
        podp = sorted(ids_p)
        uwaga_p = None
        if not podp or podp[0] > 0.45 * lx:
            podp = [0.0] + podp; uwaga_p = 'brak murłaty/ściany pod dolnym końcem w modelu – przyjęto podparcie na końcu'
        if lx - podp[-1] > 0.3: podp.append(round(lx, 2))      # kalenica – podparcie (krokiew przeciwległa / płatew kalenicowa)
        przesla = [b_ - a_ for a_, b_ in zip(podp, podp[1:])]
        for j_, p_ in enumerate(podp):                          # szerokość zbierania (w rzucie) na płatwie/belki podpierające – po pół przęsła
            if p_ in ids_p:
                szer = (przesla[j_ - 1] / 2 if j_ > 0 else p_) + (przesla[j_] / 2 if j_ < len(przesla) else 0)
                ZBIOR[ids_p[p_]].append(szer)
        wsp = podp[0]                                          # okap – wspornik w rzucie
        # rozstaw: najbliższe równoległe krokwie
        sas = []
        for o in krokwie:
            if o is k: continue
            (oa, ol, oh), _ = geom_krokwi(o)
            if oa != ax: continue
            (u0, v0, _), (u1, v1, _) = o['bbox']
            if min(max(lo, hi), max(ol, oh)) - max(min(lo, hi), min(ol, oh)) < 0.5 * lx: continue
            co = (v0 + v1) / 2 if ax == 0 else (u0 + u1) / 2
            if 0.2 < abs(co - c) < 2.0: sas.append(abs(co - c))
        a_r = min(sas) if sas else 0.9
        dane[k['id']] = dict(alfa=alfa, ca=ca, L=L, B=B, H=H, lpoz=max(przesla) if przesla else lx, lcal=lx - wsp, wsp=wsp, a=a_r, podp=podp, uwaga=uwaga_p, z_mod=bool(sas))

    def licz(d):
        if d.get('zm'):
            z_ = d['zm']; d = {**d, 'a': z_['a'], 'B': z_['b'], 'H': z_['h'], 'lpoz': UKLAD_F.get(z_['uklad'], 1) * d['lcal']}
        ca = d['ca']; sk = Z['sk']; mu = mi_sniegu(d['alfa']); w = Z['wiatr_qp'] * cpe_polaci(d['alfa'])
        g_p = Z['warstwy_dachu'] * d['a'] / ca                       # pokrycie [kN/m w rzucie]
        g_w = CIEZAR['drewno'] * d['B'] * d['H'] / ca
        s_h = mu * sk * d['a']
        T = tabela([(f'Pokrycie dachu [{Z["warstwy_dachu"]}·{d["a"]:.2f}/cos{d["alfa"]:.0f}°]', g_p, 1.35),
                    (f'Ciężar własny krokwi [{d["B"]:.2f}·{d["H"]:.2f}·{CIEZAR["drewno"]:.0f}/cos{d["alfa"]:.0f}°]', g_w, 1.35),
                    (f'Śnieg [μ1 = {mu:.2f} · sk = {sk} · {d["a"]:.2f}] – w rzucie', s_h, 1.5),
                    (f'Wiatr – parcie na połać [qp = {Z["wiatr_qp"]} · cpe = {cpe_polaci(d["alfa"])} · {d["a"]:.2f}] · ψ0 = 0,6, prostopadle do połaci', w * d['a'] * 0.6, 1.5)])
        Ls = d['lpoz'] / ca
        qd = ((1.35 * (g_p + g_w) + 1.5 * s_h) * ca ** 2 + 1.5 * 0.6 * w * d['a'])        # prostopadle do połaci, na m krokwi
        qk = ((g_p + g_w + s_h) * ca ** 2 + 0.6 * w * d['a'])
        wyn = belka_drewniana(d['B'], d['H'], Ls, qd, qk, Z, ugiecie=200)
        u = max(wyn['wyk_M'], wyn['wyk_V'], wyn['wyk_a'])
        if d['wsp'] > 0.3:                                             # okap – wspornik
            c_s = d['wsp'] / ca; Mw = qd * c_s ** 2 / 2; Ww = d['B'] * d['H'] ** 2 / 6
            wyn['wyk_wsp'] = r(Mw / Ww / 1000 / wyn['fmd'] * 100, 1); wyn['Mw'] = r(Mw); u = max(u, wyn['wyk_wsp'])
        return T, Ls, qd, qk, wyn, u, mu, w

    grupy = defaultdict(list)
    for k in krokwie: grupy[(round(dane[k['id']]['B'], 3), round(dane[k['id']]['H'], 3))].append(k)
    pod = []
    for (B, H), gr in sorted(grupy.items(), key=lambda x: -x[0][1]):
        klucz_k = 'krokiew:' + gr[0]['id']; zm_k = ZM.get(klucz_k)
        if zm_k:
            for k in gr: dane[k['id']]['zm'] = zm_k
            B, H = zm_k['b'], zm_k['h']
        wyniki = {k['id']: licz(dane[k['id']]) for k in gr}
        mid = max(gr, key=lambda k: wyniki[k['id']][5]); d = dane[mid['id']]
        T, Ls, qd, qk, wyn, u, mu, w = wyniki[mid['id']]
        NAZWY_UK = dict(kr='krokwiowa', je='jętkowa', pk='płatwiowo-kleszczowa', wi='wiązary prefabrykowane')
        if zm_k:
            lcal0 = d['lcal']; d = {**d, 'a': zm_k['a'], 'lpoz': UKLAD_F.get(zm_k['uklad'], 1) * lcal0}
            if zm_k['uklad'] == 'wi': u = 60.0; wyniki = {i: v[:5] + (60.0,) + v[6:] for i, v in wyniki.items()}
        stan = 'czerwony' if u > 100 else 'zolty' if u >= 70 else 'zielony'
        linie = [f'Krokwie wstawione w modelu pojedynczo: {len(gr)} szt. {B*100:.0f}×{H*100:.0f} cm, drewno C24 (klasa użytkowania 1–2)',
                 f'Kąt nachylenia α = {d["alfa"]:.0f}° (z geometrii), rozstaw {d["a"]:.2f} m ' + ('(z modelu – najbliższa krokiew)' if d['z_mod'] else '(brak sąsiedniej krokwi – założenie 0,90 m)'),
                 f'Podpory w rzucie (od okapu): ' + ', '.join(f'{p_:.2f} m' for p_ in d['podp']) + ' – ściany i belki poziome pod krokwią z modelu; górny koniec – kalenica' + (f'; {d["uwaga"]}' if d['uwaga'] else ''),
                 f'Miarodajne przęsło w rzucie {d["lpoz"]:.2f} m, po skosie Ls = {Ls:.2f} m' + (f'; okap (wspornik) {d["wsp"]:.2f} m w rzucie' if d['wsp'] > 0.3 else ''),
                 f'Obciążenie prostopadłe do połaci: qd = {qd:.2f} kN/m, qk = {qk:.2f} kN/m (śnieg wiodący, wiatr towarzyszący)',
                 f'Zginanie: σm,d = {wyn["sig"]} MPa ' + ('<' if wyn['sig'] <= wyn['fmd'] else '>') + f' fm,d = {wyn["fmd"]} MPa ({wyn["wyk_M"]}%)',
                 f'Ścinanie: τd = {wyn["tau"]} MPa ' + ('<' if wyn['tau'] <= wyn['fvd'] else '>') + f' fv,d = {wyn["fvd"]} MPa ({wyn["wyk_V"]}%)',
                 f'Ugięcie końcowe u = {wyn["a"]} mm ' + ('<' if wyn['a'] <= wyn['alim'] else '>') + f' L/200 = {wyn["alim"]} mm ({wyn["wyk_a"]}%)']
        if 'wyk_wsp' in wyn: linie.append(f'Okap – wspornik: M = {wyn["Mw"]} kNm ({wyn["wyk_wsp"]}%)')
        if zm_k: linie.insert(0, f'Zamiennik wybrany w porównaniu: więźba {NAZWY_UK.get(zm_k["uklad"])}, krokwie {B*100:.0f}×{H*100:.0f} cm co {zm_k["a"]:.2f} m (przęsło ok. {UKLAD_F.get(zm_k["uklad"], 1):.2f}·{lcal0:.2f} m w rzucie)')
        if not zm_k: linie.append('Siła osiowa w krokwi i stężenia pominięte – układ więźby (krokwiowa, jętkowa, płatwiowo-kleszczowa) nieokreślony w modelu, porównanie systemów poniżej.')
        if zm_k and zm_k['uklad'] == 'wi': linie = linie[:1] + ['Wiązary prefabrykowane – przekroje i połączenia wg obliczeń producenta.']
        przyj = (f'Więźba z wiązarów prefabrykowanych (dobór producenta), rozstaw ok. {d["a"]:.2f} m.' if zm_k and zm_k['uklad'] == 'wi' else
                 f'Więźba {NAZWY_UK.get(zm_k["uklad"])}: krokwie {B*100:.0f}×{H*100:.0f} cm, drewno C24, rozstaw {d["a"]:.2f} m.' if zm_k and u <= 100 else
                 f'Krokwie {B*100:.0f}×{H*100:.0f} cm, drewno C24, rozstaw {d["a"]:.2f} m.') if u <= 100 else \
                f'Krokwie {B*100:.0f}×{H*100:.0f} cm niewystarczające przy przęśle {d["lpoz"]:.2f} m – większy przekrój, mniejszy rozstaw albo podparcie pośrednie (płatew, jętka).'
        if u > 100: uwagi.append(f'Krokwie {B*100:.0f}×{H*100:.0f} cm – element przeciążony (wykorzystanie {u:.0f}%).')
        pod.append(dict(nazwa=(f'Wiązary prefabrykowane, α = {d["alfa"]:.0f}° – zamiennik' if zm_k and zm_k['uklad'] == 'wi' else f'Krokwie {B*100:.0f}×{H*100:.0f} cm, α = {d["alfa"]:.0f}°, l = {Ls:.2f} m' + (f' ({len(gr)} szt., miarodajna)' if len(gr) > 1 else '') + (' – zamiennik' if zm_k else '')),
                        zamiennik=dict(klucz=klucz_k, opis=f'więźba {NAZWY_UK.get(zm_k["uklad"])}, {B*100:.0f}×{H*100:.0f} co {zm_k["a"]:.2f} m') if zm_k else None,
                        elementy=[k['id'] for k in gr], obciazenia=T, ok=u <= 100, wyk=r(u, 0), stan=stan,
                        stany={i: ('czerwony' if v[5] > 100 else 'zolty' if v[5] >= 70 else 'zielony') for i, v in wyniki.items()},
                        wyki={i: r(v[5], 0) for i, v in wyniki.items()},
                        schemat=dict(typ='belka swobodnie podparta', leff=r(Ls), qd=r(qd)), wymiarowanie=wyn, wyniki=linie, przyjeto=przyj,
                        krokiew=dict(klucz=klucz_k, uklad=(zm_k or {}).get('uklad'), alfa=r(d['alfa'], 1), a=r(d['a']), lcal=r(dane[mid['id']]['lcal']), lpoz=r(d['lpoz']), wsp=r(d['wsp']), b=B, h=H,
                                     pokr=Z['warstwy_dachu'], sk=Z['sk'], mu=r(mu), w=r(w, 3), n=len(gr))))
    return pod


def tabela(wiersze):
    """wiersze: [(opis, char, γ)] → wiersze z wartością obliczeniową + suma."""
    out = [dict(opis=o, char=r(c), gf=g, obl=r(c * g)) for o, c, g in wiersze]
    sc, so = sum(w['char'] for w in out), sum(w['obl'] for w in out)
    return dict(wiersze=out, suma_char=r(sc), suma_obl=r(so), gf_sr=r(so / sc if sc else 1))


def sk_strefa(strefa, A):
    """Wartość charakterystyczna obciążenia śniegiem gruntu wg PN-EN 1991-1-3 (załącznik krajowy)."""
    s = int(strefa)
    if s == 1: return round(max(0.7, 0.007 * A - 1.4), 2)
    if s == 2: return 0.9
    if s == 3: return round(max(1.2, 0.006 * A - 0.6), 2)
    if s == 4: return 1.6
    return round(max(2.0, 0.93 * math.exp(0.00134 * A)), 2)


def oblicz(model, zalozenia=None, zmiany=None):
    ZM.clear(); ZM.update(zmiany or {})
    zalozenia = dict(zalozenia or {})
    if 'sk' not in zalozenia and ('strefa_sniegu' in zalozenia or 'wysokosc_npm' in zalozenia):
        zalozenia['sk'] = sk_strefa(zalozenia.get('strefa_sniegu', ZALOZENIA['strefa_sniegu']), zalozenia.get('wysokosc_npm', ZALOZENIA['wysokosc_npm']))
    Z = {**ZALOZENIA, **zalozenia}
    wszystkie_el = [e for e in model.get('elementy', []) if e.get('konstr') != '-']
    wyburzone = [e for e in wszystkie_el if e.get('etap') == 'wyburzony']
    E = [e for e in wszystkie_el if e.get('etap') != 'wyburzony']             # wyburzane nie niosą obciążeń
    istn = {e['id'] for e in E if e.get('etap') == 'istniejący'}
    stropy = [e for e in E if e['kat'] == 'strop' and e.get('bbox')]
    jest_wieniec = lambda e: e.get('konstr') == 'W' or 'wieni' in (e.get('typ') or '').lower()
    wience_str = [e for e in stropy if jest_wieniec(e)]                     # wieniec zamodelowany jako strop (pas)
    stropy = [e for e in stropy if not jest_wieniec(e)]
    dachy = [e for e in E if e['kat'] == 'dach' and e.get('bbox')]
    belki = [e for e in E if e['kat'] == 'belka' and e.get('bbox')]
    uwagi, uzyte, uzyte_w = [], set(), set()
    POM = {}                                                         # element → dlaczego nie jest liczony (pokazywane po kliknięciu w 3D)
    for e in wyburzone: POM[e['id']] = 'Element wyburzany – nie przenosi obciążeń, pominięty w obliczeniach.'
    # ściany z samej izolacji (ocieplenie modelowane osobną ścianą przy murze istniejącym) – nie niosą niczego
    def izolacja(w):
        ws = w.get('warstwy') or []
        if ws: return all(ciezar_warstwy(m) <= 1.5 for m, _ in ws)
        return bool(re.search(r'\b(eps|xps|wełn|welna|styropian|izolac|ocieplen)', (w.get('typ') or '').lower()))
    sciany_wszystkie = [e for e in E if e['kat'] == 'sciana' and e.get('bbox')]
    sciany = [w for w in sciany_wszystkie if not izolacja(w)]
    for w in sciany_wszystkie:
        if izolacja(w): POM[w['id']] = 'Warstwa izolacji (ocieplenie modelowane osobną ścianą) – nie przenosi obciążeń.'
    if len(sciany) < len(sciany_wszystkie):
        uwagi.append(f'{len(sciany_wszystkie) - len(sciany)} ścian z samej izolacji (ocieplenie modelowane osobno) pominięto w obliczeniach – nie przenoszą obciążeń.')
    # warstwy stropu modelowane osobno (np. nowa posadzka z ociepleniem na stropie istniejącym): bez warstwy nośnej,
    # leżą na innym stropie albo są do niego podwieszone → ich ciężar dochodzi do tamtego stropu, same nie są liczone jako płyty
    nosny = lambda s: not s.get('warstwy') or any(ciezar_warstwy(m) >= 20 and g >= 0.04 for m, g in s['warstwy'])
    def ciezar_el(s):
        return sum(g * ciezar_warstwy(m) for m, g in (s.get('warstwy') or [])) or wymiary(s)[2] * 10
    DOD = defaultdict(list); bez_nosnej = []
    for s_ in [s for s in stropy if not nosny(s)]:
        def pole_wsp(a, b):
            ox = min(a['bbox'][1][0], b['bbox'][1][0]) - max(a['bbox'][0][0], b['bbox'][0][0])
            oy = min(a['bbox'][1][1], b['bbox'][1][1]) - max(a['bbox'][0][1], b['bbox'][0][1])
            return max(0, ox) * max(0, oy)
        bazy = [b for b in stropy if b is not s_ and nosny(b) and pole_wsp(s_, b) > 0.2 and
                (abs(s_['bbox'][0][2] - b['bbox'][1][2]) < 0.06 or abs(s_['bbox'][1][2] - b['bbox'][0][2]) < 0.06)]
        pa = (s_['bbox'][1][0] - s_['bbox'][0][0]) * (s_['bbox'][1][1] - s_['bbox'][0][1])
        if bazy and sum(pole_wsp(s_, b) for b in bazy) > 0.5 * pa:      # warstwa może leżeć na kilku płytach naraz
            for b in bazy: DOD[b['id']].append(s_)
        else: bez_nosnej.append(s_); POM[s_['id']] = 'Strop bez warstwy nośnej w modelu (np. drewniany bez zamodelowanych belek, suchy jastrych) – nie liczony jako płyta. Belki stropu drewnianego zamodeluj jako ramy konstrukcyjne.'
    warstwy_ids = {s['id'] for L in DOD.values() for s in L}
    if warstwy_ids:
        uwagi.append(f'{len(warstwy_ids)} warstw stropu modelowanych osobno (np. nowa posadzka z ociepleniem, sufit) doliczono jako obciążenie stropów, na których leżą.')
    if bez_nosnej:
        nz = sorted({(s.get('typ') or '').split(':')[-1].strip() for s in bez_nosnej})
        uwagi.append(f'Stropy bez warstwy nośnej w modelu (np. drewniane – belki nie są zamodelowane, suche jastrychy na legarach) nie są liczone jako płyty: ' + ', '.join(nz[:6]) + '. Belki stropu drewnianego zamodeluj jako ramy konstrukcyjne, żeby je policzyć.')
    stropy = [s for s in stropy if nosny(s)]
    SKALA_WYM[0] = ustal_skale(belki)
    # pręty, które nie są belkami zginanymi od stropu/dachu: policzki i podesty schodów, szprosy/słupki fasad, kleszcze, jętki, miecze, słupki więźby
    nie_belki = [b for b in belki if re.search(r'policzek|stringer|carriage|mullion|szpros|fasad|kurtyn', (b.get('typ') or '').lower())
                 or nazwa_wiezby(b) in ('kleszcze', 'jętka', 'miecz', 'słupek')]
    if nie_belki:
        uwagi.append(f'{len(nie_belki)} prętów pominięto jako belki (kleszcze, jętki, miecze, słupki więźby, elementy schodów i fasad) – pracują osiowo, nie na zginanie od stropu.')
        belki = [b for b in belki if b not in nie_belki]
        for b in nie_belki:
            POM[b['id']] = (f'{nazwa_wiezby(b).capitalize()} – pręt więźby pracujący osiowo, nie liczony jako belka zginana.' if nazwa_wiezby(b)
                            else 'Element schodów lub fasady – nie liczony jako belka stropu.')
    krokwie = [b for b in belki if jest_krokwia(b)]
    belki = [b for b in belki if b not in krokwie]
    podk = policz_krokwie(krokwie, [e for e in sciany + belki], Z, uwagi) if krokwie else []   # przed belkami dachu – płatwie zbierają z krokwi
    przyciete = [b for b in belki if SKALA_WYM[0] and (b.get('wymiary') or {}).get('Długość') and wymiary(b)[0] < 0.9 * b['wymiary']['Długość'] * SKALA_WYM[0]]
    if przyciete: uwagi.append(f'{len(przyciete)} belek ma w modelu geometrię przyciętą przez połączenie ze ścianą (np. nadproże w murze) – wymiary wzięto z parametrów typu (b, h, Długość).')
    bez_nosnych = sciany and not any(w.get('nosna') for w in sciany)
    def nosna(w):                                                  # Revit domyślnie nie zaznacza „Konstrukcyjna”
        return (w.get('nosna') or bez_nosnych or w.get('nosna') is None) and wymiary(w)[1] >= 0.18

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
        z1 = max(s['bbox'][1][2] for s in p['el'])
        return any(z - 1.0 < e['bbox'][1][2] <= z1 + 0.35 and e['bbox'][0][2] < z - 0.5 for e in pionowe)
    poziomy = [p for p in poziomy if jest_pod(p) and not any('fundament' in (s.get('typ') or '').lower() for s in p['el'])]
    dach_skosny = any(wymiary(d)[2] > 0.6 for d in dachy)
    poziom_belki = {}                                              # belka → najbliższy strop nad nią (do 3 m wyżej)
    for b in belki:
        zb = b['bbox'][1][2]; najl = None
        for i, P in enumerate(poziomy):
            d = min(s['bbox'][0][2] for s in P['el']) - zb
            if -0.25 <= d <= 3.0 and (najl is None or d < najl[1]): najl = (i, d)
        if najl: poziom_belki[b['id']] = najl[0]

    pozycje, nr = [], 0
    N_powyzej = 0.0                                    # obciążenie [kN/m] ściany schodzące z kondygnacji wyżej
    for i, P in enumerate(poziomy):
        nr += 1
        wience_pl = [w for w in wience_str if min(x['bbox'][0][2] for x in P['el']) - 0.6 <= w['bbox'][1][2] <= P['z1'] + 0.1 and w['id'] not in uzyte_w]
        uzyte_w.update(w['id'] for w in wience_pl)
        plyty = [s for s in P['el'] if s.get('konstr') != 'W'] or P['el']
        grube = [s_ for s_ in plyty if wymiary(s_)[2] >= 0.12] or plyty
        glowna = max(grube, key=lambda s: wymiary(s)[0] * wymiary(s)[1])
        t = wymiary(glowna)[2]
        z_spod = min(s['bbox'][0][2] for s in P['el'])
        kond = P['el'][0].get('kondygnacja') or f'+{P["z1"]:.2f}'
        pow_ = sum(wymiary(s)[0] * wymiary(s)[1] for s in P['el'])
        nad_nim = any(b['bbox'][0][2] >= P['z1'] - 0.1 for b in belki) or any(d['bbox'][0][2] >= P['z1'] - 0.1 for d in dachy)
        najwyzszy = i == 0 and not dach_skosny and not nad_nim
        nazwa = 'Stropodach' if najwyzszy else (f'Strop pod dachem – {kond}' if i == 0 and nad_nim else f'Strop – {kond}')
        bet = klasa_betonu(P['el'][0].get('material'))
        ws = glowna.get('warstwy') or []
        tk = sum(g for m, g in ws if ciezar_warstwy(m) >= 20)          # warstwa nośna (beton) z typu stropu
        g_wl = t * Z['ciezar_betonu']; opis_wl = f'Płyta żelbetowa gr. {t*100:.0f} cm [{t:.2f}·{Z["ciezar_betonu"]:.0f}]'
        z_warstw = False
        if ws and abs(sum(g for _, g in ws) - t) < 0.03:              # ciężar z warstw typu stropu
            z_warstw = True
            g_wl = sum(g * ciezar_warstwy(m) for m, g in ws)
            opis_wl = 'Strop wg warstw typu: ' + ', '.join(f'{m} {g*100:.1f} cm' for m, g in ws if g > 0)
            if tk: t = tk
        klucz_s = 'strop:' + glowna['id']; zm_s = ZM.get(klucz_s)
        if zm_s:                                                         # zamiennik stropu z porównania: ciężar i grubość systemu
            t = zm_s['t']; g_wl = zm_s['g']; z_warstw = False
            opis_wl = f'{zm_s.get("nazwa", "Strop")} gr. {t*100:.0f} cm – zamiennik [{g_wl:.2f}]'
        dod = [x for s_ in P['el'] for x in DOD.get(s_['id'], [])]
        if dod:                                                          # warstwy z modelu zastępują założone wykończenie
            z_warstw = True; g_dod = max(ciezar_el(x) for x in dod)
            nazwy_dod = ', '.join(sorted({(x.get('typ') or '').split(':')[-1].strip() for x in dod}))
        uz = uzytkowe_pomieszczenia(E, P['z1'], glowna, Z) if Z.get('uzytkowe_z_pomieszczen', True) else None
        if najwyzszy:
            sn = Z['mi'] * Z['sk']
            T = tabela(([] if z_warstw else [('Warstwy stropodachu (ocieplenie, pokrycie, tynk)', Z['warstwy_stropodachu'], 1.35)]) + [
                        (opis_wl, g_wl, 1.35)] + ([(f'Warstwy z modelu na stropie: {nazwy_dod}', g_dod, 1.35)] if dod else []) + [
                        (f'Śnieg – strefa {Z["strefa_sniegu"]}, μ = {Z["mi"]}, sk = {Z["sk"]} kN/m²', sn, 1.5)])
        else:
            T = tabela(([] if z_warstw else [('Warstwy wykończeniowe (posadzka, wylewka, tynk)', Z['wykonczenie_stropu'], 1.35)]) + [
                        (opis_wl, g_wl, 1.35)] + ([(f'Warstwy z modelu na stropie: {nazwy_dod}', g_dod, 1.35)] if dod else []) + [
                        ('Ścianki działowe (obciążenie zastępcze)', Z['sciany_dzialowe'], 1.5),
                        ((f'Obciążenie użytkowe – {uz[1]} (pom. {uz[2]})' if uz else 'Obciążenie użytkowe – kat. A' + (' (brak pomieszczeń nad stropem w modelu)' if Z.get('uzytkowe_z_pomieszczen', True) else '')), uz[0] if uz else Z['uzytkowe'], 1.5)])
        podp = []
        poz = dict(nr=f'POZ.{nr}', nazwa=nazwa, kondygnacja=kond, poziom=r(P['z1']), elementy=[s['id'] for s in P['el']], pod=podp)
        podpory = [w for w in sciany if wymiary(w)[1] >= 0.18 and w['bbox'][1][2] > z_spod - 0.4 and w['bbox'][0][2] < z_spod - 0.5] + \
                  [b for b in belki if abs(b['bbox'][1][2] - z_spod) < 0.3] + [c for c in E if c['kat'] == 'slup' and abs(c['bbox'][1][2] - z_spod) < 0.4]
        leff, kier, ile_kier, ciagla = rozpietosc(glowna, podpory)
        wp = plyta_zelbetowa(t, leff, T['suma_obl'], T['suma_char'], bet, Z, ciagla)
        wyk_p = max(wp['wyk_M'], wp['wyk_ld'])
        prefab = zm_s and zm_s['sys'] not in ('mono', 'filigran')
        if prefab: wyk_p = zm_s['wyk']                                  # systemy z tablic producenta – wynik z porównania
        stan_p = 'czerwony' if wyk_p > 100 else 'zolty' if wyk_p >= 70 else 'zielony'
        linie_p = [f'Grubość płyty nośnej z modelu: {t*100:.0f} cm, powierzchnia ok. {pow_:.1f} m²',
                   f'Rozpiętość obliczeniowa leff = {leff:.2f} m – ' + (f'największy rozstaw podpór ({kier}) z modelu' if ile_kier else 'brak podpór pod płytą w modelu – przyjęto krótszy wymiar płyty') + ('; płyta krzyżowo zbrojona – liczona bezpiecznie jako jednokierunkowa' if ile_kier == 2 else ''),
                   f'Moment przęsłowy MEd = {wp["M"]} kNm/m (pasmo 1 m, ' + ('płyta ciągła – qd·l²/10' if ciagla else 'swobodnie podparta – qd·l²/8') + ')',
                   f'Zbrojenie dolne potrzebne As = {wp["As"]} cm²/m – przyjęto ø{wp["fi"]} co {wp["s"]:.0f} cm (As = {wp["As_prov"]} cm²/m)',
                   f'Nośność na zginanie: MEd = {wp["M"]} kNm < MRd = {wp["MRd"]} kNm ({wp["wyk_M"]}%)' if wp['M'] <= wp['MRd'] else f'Nośność na zginanie: MEd = {wp["M"]} kNm > MRd = {wp["MRd"]} kNm ({wp["wyk_M"]}%) – płyta za cienka',
                   f'Ugięcie (smukłość wg EC2 7.4.2): l/d = {wp["ld"]} {"<" if wp["ld"] <= wp["ld_lim"] else ">"} {wp["ld_lim"]} ({wp["wyk_ld"]}%)']
        if prefab:
            linie_p = [linie_p[1], f'Zamiennik: {zm_s.get("nazwa")} gr. {t*100:.0f} cm, ciężar własny {g_wl:.2f} kN/m² – nośność orientacyjna z tablic producenta ({wyk_p:.0f}%); dobór belek/płyt i zbrojenia wg producenta']
        elif zm_s: linie_p.insert(0, f'Zamiennik wybrany w porównaniu: {zm_s.get("nazwa")} gr. {t*100:.0f} cm')
        przyj_p = f'Strop {zm_s.get("nazwa")} gr. {t*100:.0f} cm – dobór wg tablic producenta dla leff = {leff:.2f} m i obciążeń jak w zestawieniu.' if prefab else \
                  f'Płytę żelbetową gr. {t*100:.0f} cm, beton {bet}, zbrojenie dolne ø{wp["fi"]} co {wp["s"]:.0f} cm {Z["stal"]}.' if stan_p != 'czerwony' else \
                  f'Płyta gr. {t*100:.0f} cm niewystarczająca przy leff = {leff:.2f} m – pogrubić do ok. {wp["t_min"]*100:.0f} cm, dodać podciąg albo zmienić system stropu (np. gęstożebrowy, kanałowy).'
        if stan_p == 'czerwony': uwagi.append(f'POZ.{nr}.1: płyta stropowa – element przeciążony (wykorzystanie {round(wyk_p)}%).')
        podp.append(dict(nr=f'POZ.{nr}.1', nazwa=(f'Strop {zm_s.get("nazwa")} gr. {t*100:.0f} cm, leff = {leff:.2f} m – zamiennik' if zm_s else f'Płyta stropowa gr. {t*100:.0f} cm, leff = {leff:.2f} m'),
                         zamiennik=dict(klucz=klucz_s, opis=f'{zm_s.get("nazwa")} {t*100:.0f} cm') if zm_s else None, elementy=[s['id'] for s in P['el']], obciazenia=T,
                         ok=stan_p != 'czerwony', wyk=wyk_p, stan=stan_p, stany={**{s_['id']: stan_p for s_ in plyty}, **{x['id']: stan_p for x in dod}},
                         schemat=dict(typ='płyta jednokierunkowa, pasmo 1 m', leff=r(leff), qd=T['suma_obl']), wymiarowanie=wp,
                         plyta=dict(leff=r(leff), pow=r(pow_, 1), ciagla=ciagla, beton=bet, t=r(t, 3), najwyzszy=najwyzszy, klucz=klucz_s, sys=(zm_s or {}).get('sys'), g0=r(g_wl, 3),
                                    obc=[w for w in T['wiersze'] if w['opis'] != opis_wl and not w['opis'].startswith('Strop wg warstw')],
                                    warstwy_bez_nosnej=r(sum(g * ciezar_warstwy(m) for m, g in ws if ciezar_warstwy(m) < 20), 2) if z_warstw else None),
                         wyniki=linie_p, przyjeto=przyj_p))
        # wieniec na ścianach nośnych pod stropem
        pod = [w for w in sciany if z_spod - 0.35 < w['bbox'][1][2] <= P['z1'] + 0.35 and w['bbox'][0][2] < z_spod - 0.5 and nosna(w)]
        dl = sum(wymiary(w)[0] for w in pod)
        wien = [b for b in belki if rodzaj_belki(b) == 'W' and abs(b['bbox'][1][2] - P['z1']) < 0.35] + wience_pl
        bw = max([wymiary(w)[1] for w in pod] or [0.25]); hw = max(t, 0.18)
        if wien:
            w0 = wien[0]; mt = re.search(r'(\d{2})\s*[x×]\s*(\d{2})', w0.get('typ') or '')
            if w0['kat'] == 'belka': bw, hw = przekroj(w0)[1], przekroj(w0)[2]
            elif mt: bw, hw = int(mt.group(1)) / 100, int(mt.group(2)) / 100
            else: hw = wymiary(w0)[2]
        if pod or wien:
            podp.append(dict(nr=f'POZ.{nr}.2', nazwa='Wieniec', elementy=[w['id'] for w in wien] or [w['id'] for w in pod],
                             stan='zielony' if wien else None, wyk=None, stany={w['id']: 'zielony' for w in wien},
                             wyniki=([f'Ściany nośne pod stropem: łączna długość ok. {dl:.1f} m'] if pod else []) + (['Wieniec z modelu – element konstrukcyjny (ściąg obwodowy), zbrojenie minimalne; nie wymaga obliczeń statycznych'] if wien else ['Wieniec nie jest zamodelowany – przyjęty na ścianach nośnych']),
                             przyjeto=f'Wieniec żelbetowy {bw*100:.0f}/{hw*100:.0f} cm. Beton {bet}. Zbrojenie podłużne 4ø12 {Z["stal"]}, strzemiona ø8 co 25 cm.'))
        # ściany murowane pod stropem: reakcja stropu + wieniec + ciężar ściany + to, co z góry → wymagana klasa pustaka
        mur = [w for w in podpory if w['kat'] == 'sciana' and not zelbet_sciana(w)]
        if mur:
            (px0, py0, _), (px1, py1, _) = glowna['bbox']
            def wew(w):                                    # ściana wewnętrzna – strop z obu stron
                (a0, b0, _), (a1, b1, _) = w['bbox']; cx, cy = (a0 + a1) / 2, (b0 + b1) / 2
                return min(cx - px0, px1 - cx, cy - py0, py1 - cy) > 0.5
            wewn = any(wew(w) for w in mur)
            R = T['suma_obl'] * leff / 2 * (2 if wewn else 1)
            hw_ = max(wymiary(w)[2] for w in mur); tw = max(wymiary(w)[1] for w in mur)
            w0 = max(mur, key=lambda w: wymiary(w)[0])
            g_sc = (sum(g * ciezar_warstwy(m) for m, g in (w0.get('warstwy') or [])) or tw * Z['ciezar_muru']) * hw_
            g_wien = bw * hw * 25
            Nsl = R + g_wien * 1.35
            N1 = N_powyzej + Nsl; N2 = N1 + g_sc * 1.35
            N_powyzej = N2
            klucz_m = 'mur:' + w0['id']; zm_m = ZM.get(klucz_m)
            if zm_m:                                                       # zamiennik ściany – inny ciężar i nośność
                g_sc = {'cer': 9.5, 'sil': 18, 'bk': 6, 'zel': 25}[zm_m['sys']] * zm_m['t'] * hw_
                N2 = N1 + g_sc * 1.35; N_powyzej = N2
            wm = mur_nosnosc(w0, tw, hw_, N1, N2, zm_m)
            wyk_m = wm['wyk']; stan_m = 'czerwony' if wyk_m > 100 else 'zolty' if wyk_m >= 70 else 'zielony'
            linie_m = [f'Ściana {"wewnętrzna – strop z obu stron" if wewn else "zewnętrzna – strop z jednej strony"}, pasmo 1 m, grubość muru {wm["t"]*100:.0f} cm, wysokość {hw_:.2f} m',
                       f'Obciążenie z wyższych kondygnacji N0d = {N1 - Nsl:.2f} kN/m; ze stropu i wieńca Nsl,d = {Nsl:.2f} kN/m (reakcja stropu {R:.2f} + wieniec {g_wien*1.35:.2f})',
                       f'Ciężar własny ściany {g_sc*1.35:.2f} kN/m (obl.) → u podstawy ściany NEd = {N2:.2f} kN/m',
                       f'Mur: {wm["opis"]}; fk = {wm["fk"]} MPa, fd = fk/γM = {wm["fd"]} MPa (γM = 2,2)',
                       f'Nośność pod stropem Φ = 0,70: N1d = {N1:.2f} < NRd = {wm["NR1"]} kN/m; w środku Φm = 0,60: NEd = {(N1+N2)/2:.2f} < NRd = {wm["NRm"]} kN/m ({wyk_m}%)',
                       f'Wymagana wytrzymałość elementu murowego fb ≥ {wm["fb_min"]} MPa' + (f' – przyjęty w modelu: {wm["fb"]} MPa' if wm.get('fb') else '')]
            uz = wm.get('fb_przyj')
            if wm['t'] < 0.18:
                linie_m.append(f'Grubość {wm["t"]*100:.0f} cm za mała pod wieniec i oparcie stropu – przyjąć min. 18 cm (wieniec 4ø12 + strzemiona ø8, otulina 2,5 cm, oparcie stropu ok. 8–10 cm' + (' z każdej strony)' if wewn else ')'))
                uwagi.append(f'POZ.{nr}.{len(podp)+1}: ściana nośna {wm["t"]*100:.0f} cm – za wąska pod wieniec i oparcie stropu (min. 18 cm).')
            przyj_m = f'Mur {wm["rodzaj"]} gr. {wm["t"]*100:.0f} cm z elementów klasy min. {uz} MPa na zaprawie {wm["zaprawa"]}.' if wm['rodzaj'] != 'żelbetowy' else \
                      f'Ściana żelbetowa gr. {wm["t"]*100:.0f} cm, beton C25/30, zbrojenie konstrukcyjne siatkami ø10 co 20 cm przy obu powierzchniach.'
            if zm_m: linie_m.insert(0, f'Zamiennik wybrany w porównaniu: {wm["rodzaj"]} {wm["t"]*100:.0f} cm' + (f', fb {wm["fb_przyj"]} MPa' if wm['rodzaj'] != 'żelbetowy' else ''))
            if stan_m == 'czerwony': uwagi.append(f'POZ.{nr}.{len(podp)+1}: ściany murowane – za słaby element murowy, potrzebne fb ≥ {wm["fb_min"]} MPa.')
            podp.append(dict(nr=f'POZ.{nr}.{len(podp)+1}', nazwa=f'Ściany {"żelbetowe" if wm["rodzaj"] == "żelbetowy" else "murowane"} pod stropem – {wm["rodzaj"]} {wm["t"]*100:.0f} cm' + (' – zamiennik' if zm_m else ''), elementy=[w['id'] for w in mur],
                             ok=stan_m != 'czerwony', wyk=wyk_m, stan=stan_m, stany={w['id']: stan_m for w in mur},
                             mur=dict(N0=r(N1 - Nsl), Nsl=r(Nsl), h=r(hw_), pow=r(sum(wymiary(w)[0] for w in mur) * hw_, 1), wewn=wewn,
                                      t=r(wm['t'], 3), rodzaj=wm['rodzaj'], fb=wm['fb_przyj'], klucz=klucz_m, sys=(zm_m or {}).get('sys')),
                             zamiennik=dict(klucz=klucz_m, opis=f'{wm["rodzaj"]} {wm["t"]*100:.0f} cm') if zm_m else None,
                             obciazenia=tabela([(f'Reakcja stropu [{T["suma_obl"]:.2f}·{leff:.2f}/2' + ('·2]' if wewn else ']'), R, 1.0), (f'Wieniec {bw*100:.0f}/{hw*100:.0f}', g_wien, 1.35),
                                                (f'Ściana h = {hw_:.2f} m', g_sc, 1.35)] + ([('Z wyższych kondygnacji', N1 - Nsl, 1.0)] if N1 - Nsl > 0.01 else [])),
                             wyniki=linie_m, przyjeto=przyj_m))
        # nadproża i belki pod stropem: wierzch belki przy spodzie stropu (do 0,6 m niżej)
        pb = [b for b in belki if rodzaj_belki(b) != 'W' and poziom_belki.get(b['id']) == i and b['id'] not in uzyte]
        uzyte.update(b['id'] for b in pb)
        def obc_strop(B, H, mat, szer, nad, T=T, nazwa=nazwa):
            w = [('Ze stropu – ' + nazwa.lower() + f' [{T["suma_char"]}·{szer:.2f}]', T['suma_char'] * szer, T['gf_sr']),
                 (f'Ciężar własny belki [{B:.2f}·{H:.2f}·{CIEZAR[mat]:.0f}]', B * H * CIEZAR[mat], 1.35)]
            if nad > 0.1: w.insert(1, (f'Mur nad belką h = {nad:.2f} m [{B:.2f}·{nad:.2f}·{Z["ciezar_muru"]:.0f}]', B * nad * Z['ciezar_muru'], 1.35))
            return tabela(w)
        plyty_poz = plyty
        def szer_strop(b, podpory=podpory, plyty_poz=plyty_poz):
            """Pół rozpiętości stropu z każdej strony belki: do najbliższej równoległej podpory (ściana, belka) albo do krawędzi płyty."""
            (x0, y0, _), (x1, y1, _) = b['bbox']; wzdl_x = (x1 - x0) >= (y1 - y0)
            c = (y0 + y1) / 2 if wzdl_x else (x0 + x1) / 2
            a0, a1 = (x0, x1) if wzdl_x else (y0, y1)
            def zakres(e):
                (ex0, ey0, _), (ex1, ey1, _) = e['bbox']
                return ((ex0, ex1), (ey0, ey1)) if wzdl_x else ((ey0, ey1), (ex0, ex1))
            krawedzie, osie = [], []
            for s_ in plyty_poz:
                (e0, e1), (p0, p1) = zakres(s_)
                if min(a1, e1) - max(a0, e0) > 0.3 * (a1 - a0): krawedzie += [p0, p1]
            for e in podpory:
                if e is b: continue
                (e0, e1), (p0, p1) = zakres(e)
                if e['kat'] == 'slup':                         # rząd słupów – podpora liniowa dla płyty
                    if a0 - 3.0 <= (e0 + e1) / 2 <= a1 + 3.0 and abs((p0 + p1) / 2 - c) > 0.3: osie.append((p0 + p1) / 2)
                    continue
                if (e1 - e0) < (p1 - p0) or min(a1, e1) - max(a0, e0) < 0.3 * (a1 - a0): continue   # nie równoległa albo obok
                pc = (p0 + p1) / 2
                if abs(pc - c) > 0.3: osie.append(pc)
            if not krawedzie: return 0.0, 'brak stropu nad belką w modelu – tylko mur nad nią i ciężar własny'
            k0, k1 = min(krawedzie), max(krawedzie)
            lewa = max([o for o in osie if o < c] or [None], key=lambda v: -1e9 if v is None else v)
            prawa = min([o for o in osie if o > c] or [None], key=lambda v: 1e9 if v is None else v)
            dl = (c - lewa) / 2 if lewa is not None else max(0.0, c - k0)        # bez podpory – płyta wspornikowo do krawędzi
            dp = (prawa - c) / 2 if prawa is not None else max(0.0, k1 - c)
            opis = 'z modelu: ' + ' + '.join(f'{x:.2f} m' for x in (dl, dp)) + ' (po połowie rozpiętości stropu z obu stron belki' + ('' if lewa is not None and prawa is not None else '; od strony bez podpory – do krawędzi płyty') + ')'
            return dl + dp, opis
        policz_belki(pb, nr, podp, uwagi, Z, obc_strop, z_spod, belki, szer_fn=szer_strop)
        pozycje.append(poz)

    # belki nad najwyższym stropem / bez stropu nad sobą – obciążone dachem (pokrycie + śnieg)
    murlaty = [b for b in belki if nazwa_wiezby(b) == 'murłata' and b['id'] not in uzyte]
    for b in murlaty: POM[b['id']] = 'Murłata – oparta na ścianie na całej długości, nie liczona na zginanie; kotwić do wieńca co 1,0–1,5 m.'
    if murlaty: uwagi.append(f'{len(murlaty)} murłat – oparte na ścianie na całej długości, nie liczone na zginanie; kotwić do wieńca (np. co 1,0–1,5 m).')
    reszta = [b for b in belki if rodzaj_belki(b) != 'W' and b['id'] not in uzyte and b not in murlaty]
    if reszta:
        nr += 1
        sn = Z['mi'] * Z['sk']
        Td = tabela([('Pokrycie i warstwy dachu', Z['warstwy_dachu'], 1.35), (f'Śnieg – strefa {Z["strefa_sniegu"]}, μ = {Z["mi"]}, sk = {Z["sk"]} kN/m²', sn, 1.5)])
        podp = [dict(nr=f'POZ.{nr}.1', nazwa='Obciążenie dachu', obciazenia=Td,
                     wyniki=[f'Obciążenie obliczeniowe qd = {Td["suma_obl"]} kN/m² – zbierane na belki wg ich rozstawu z modelu'],
                     przyjeto='Belki dachu/stropodachu liczone poniżej. Przy innym przeznaczeniu (np. taras, strych użytkowy) zmienić założenia.')]
        def obc_dach(B, H, mat, szer, nad, Td=Td):
            return tabela([(f'Z dachu [{Td["suma_char"]}·{szer:.2f}]', Td['suma_char'] * szer, Td['gf_sr']),
                           (f'Ciężar własny belki [{B:.2f}·{H:.2f}·{CIEZAR[mat]:.0f}]', B * H * CIEZAR[mat], 1.35)])
        def szer_dach(b):
            if ZBIOR.get(b['id']):                         # płatew / belka pod krokwiami – pół przęseł krokwi z obu stron
                v = sorted(ZBIOR[b['id']])[len(ZBIOR[b['id']]) // 2]
                return v, f'z krokwi w modelu: {v:.2f} m w rzucie (po połowie przęseł krokwi opartych na {nazwa_wiezby(b) or "belce"})'
            return szer_zbierania(b, belki, Z)
        policz_belki(reszta, nr, podp, uwagi, Z, obc_dach, None, belki, start=1, szer_fn=szer_dach)
        pozycje.insert(0, dict(nr=f'POZ.{nr}', nazwa='Belki dachu / ponad stropami', kondygnacja=reszta[0].get('kondygnacja'),
                               poziom=r(max(b['bbox'][1][2] for b in reszta)), elementy=[b['id'] for b in reszta], pod=podp))
    if krokwie:
        nr += 1
        for q_i, q in enumerate(podk): q['nr'] = f'POZ.{nr}.{q_i + 1}'
        pozycje.insert(0, dict(nr=f'POZ.{nr}', nazwa='Dach – krokwie', kondygnacja=krokwie[0].get('kondygnacja'),
                               poziom=r(max(k['bbox'][1][2] for k in krokwie)), elementy=[k['id'] for k in krokwie], pod=podk))
    mapa = {}
    for i, P in enumerate(pozycje):                          # numeracja od góry
        stary, nowy = P['nr'], f'POZ.{i+1}'
        mapa[stary] = nowy; P['nr'] = nowy
        for q in P['pod']: q['nr'] = nowy + q['nr'][len(stary):]
    import re as _re
    uwagi[:] = [_re.sub(r'POZ\.(\d+)(?=\.)', lambda m: mapa.get('POZ.' + m.group(1), m.group(0)), u) for u in uwagi]
    if not poziomy and not belki and not krokwie: uwagi.append('W modelu nie znaleziono stropów (kategoria Stropy) ani belek – nie ma czego liczyć.')
    elif not poziomy: uwagi.append('W modelu nie znaleziono stropu opartego na ścianach – policzono tylko belki.')
    if bez_nosnych: uwagi.append('Ściany w modelu nie mają zaznaczonego „Konstrukcyjna” – przyjęto jako nośne ściany grubości ≥ 18 cm. Zaznacz to w typie ścian nośnych, wtedy wybór będzie dokładny.')
    st_bez = [b for b in belki if material_belki(b) == 'stal' and not profil_stalowy(b)]
    for b in st_bez: POM[b['id']] = 'Belka stalowa bez rozpoznanego przekroju – wpisz profil w nazwie typu (np. „IPE 200”, „2×UPN 160”), wtedy zostanie policzona.'
    zg = sorted({profil_stalowy(b)[0] for b in belki if material_belki(b) == 'stal' and profil_stalowy(b) and profil_stalowy(b)[6]})
    if zg: uwagi.append(f'Belki stalowe bez profilu w modelu – przyjęto roboczo: {", ".join(zg)}. Kliknij belkę w modelu 3D, wybierz profil z listy i „Zastosuj w projekcie”, albo wpisz profil w nazwie typu (np. „2×UPN 200”).')
    if st_bez: uwagi.append(f'{len(st_bez)} belek stalowych bez rozpoznanego przekroju pominięto – wpisz profil w nazwie typu (np. „IPE 200”, „2×UPN 160”).')
    if dach_skosny and not krokwie: uwagi.append('Dach skośny bez krokwi w modelu – wstaw krokwie jako ramę konstrukcyjną (drewno), wtedy policzę więźbę.')
    nieozn = [b for b in belki if rodzaj_belki(b) == 'B' and not b.get('konstr')]
    if nieozn: uwagi.append(f'{len(nieozn)} belek bez oznaczenia – policzono jako belki; nadproża oznacz „KONSTR: N” albo nazwą typu „Nadproże…”.')
    if wyburzone: uwagi.append(f'{len(wyburzone)} elementów z etapem wyburzenia pominięto – nie przenoszą obciążeń.')
    if istn:
        for P in pozycje:
            for q in P['pod']:
                ile = sum(1 for i in q.get('elementy') or [] if i in istn)
                if not ile: continue
                q['istniejacy'] = True
                q['nazwa'] += ' – istniejący' if ile == len(q['elementy']) else f' – w tym {ile} istniejących'
                (q.setdefault('wyniki', [])).insert(0, 'Element istniejący (etap z modelu): materiał, zbrojenie i stan nieznane – wynik orientacyjny, do potwierdzenia odkrywką lub ekspertyzą.')
        uwagi.append(f'{len(istn)} elementów istniejących liczono razem z projektowanymi – ich ciężar i obciążenia (np. stara więźba, strop, mur nad otworem) przechodzą na nowe nadproża i belki.')
    co2 = co2_konstrukcji(E)
    opis = opis_konstrukcji({**model, '_co2': co2}, Z, pozycje, uwagi)
    stany = {i: st for P in pozycje for q in P['pod'] for i, st in (q.get('stany') or {}).items()}
    przec = [i for i, st in stany.items() if st == 'czerwony']
    wyki = {i: w for P in pozycje for q in P['pod'] for i in (q.get('stany') or {})
            for w in [(q.get('wyki') or {}).get(i, q.get('wyk'))] if w is not None}
    zast = [q['zamiennik']['opis'] for P in pozycje for q in P['pod'] if q.get('zamiennik')]
    if zast: uwagi.insert(0, f'Zastosowane zamienniki z porównań ({len(zast)}): ' + '; '.join(zast) + ' – obowiązują do następnego eksportu modelu (wtedy liczy się nowy model).')
    return dict(zmiany=zmiany or {}, data=datetime.now(timezone.utc).isoformat(timespec='seconds'), zrodlo=model.get('zrodlo'),
                zalozenia=Z, pozycje=pozycje, uwagi=uwagi, opis=opis, przeciazone=przec, stany=stany, wyki=wyki, co2=co2,
                pominiete={i: t for i, t in POM.items() if i not in stany}, progi=dict(zielony='< 70%', zolty='70–100%', czerwony='> 100% – przeciążony'),
                zastrzezenie='Obliczenia wstępne, koncepcyjne – do weryfikacji przez konstruktora. Nie zastępują projektu konstrukcji.')
