"""Projekt z Architektem – zamiana całego budynku z IFC (Revit) na JSON dla przeglądarki 3D.
Wspólny moduł: używa go narzędzie tools/ifc_budynek.py i funkcja api/ifc.py (eksport z Dysku przez Make).
"""
import collections, re, numpy as np
import ifcopenshell, ifcopenshell.util.element as ue, ifcopenshell.util.unit, ifcopenshell.geom as geom
POMIN = {'IfcOpeningElement', 'IfcDistributionPort', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace', 'IfcAnnotation', 'IfcGrid'}

def typ(e, ps):
    al = ps.get('AllplanAttributes', {})                    # modele konstruktorów z Allplana (np. Statyk)
    alt = ' '.join(str(x) for x in (al.get('002. Kategoria'), al.get('003. Podkategoria'), al.get('Nazwa obiektu')) if x)
    return ps.get('Inne', {}).get('Rodzina i typ') or ps.get('Inne', {}).get('Typ') or (e.Name or '').strip() or alt or e.is_a()

def kategoria(e, t, ps=None):
    c, tl = e.is_a(), t.lower()
    if (ps or {}).get('Inne', {}).get('Kategoria') in ('Osprzęt elektryczny', 'Urządzenia elektryczne', 'Oprawy oświetleniowe'): return 'elektryka'
    if 'wood_core' in tl: return 'panel'
    if 'wiązar' in tl or 'wiazar' in tl: return 'wiazar'
    if c in ('IfcWall', 'IfcWallStandardCase'): return 'sciana'
    if c == 'IfcSlab':
        # połać dachu z Revita: IfcRoof rozbity na płyty typu ROOF (albo „Dach …” w nazwie typu) – to dach, nie strop
        if getattr(e, 'PredefinedType', None) == 'ROOF' or tl.startswith('dach ') or any(r.RelatingObject.is_a('IfcRoof') for r in (e.Decomposes or [])): return 'dach'
        return 'teren' if 'pzt' in tl else 'strop'
    if c == 'IfcRoof': return 'dach'
    if c in ('IfcBeam', 'IfcMember'): return 'belka'
    if c == 'IfcColumn': return 'slup'
    if c in ('IfcFooting', 'IfcPile'): return 'fundament'
    if c in ('IfcStair', 'IfcStairFlight'): return 'schody'
    if c == 'IfcWindow': return 'okno'
    if c == 'IfcDoor': return 'drzwi'
    if c in ('IfcFlowTerminal', 'IfcFlowSegment') or any(k in tl for k in ('hvac', 'heat pump', 'wywiewka', 'czerpnia')): return 'instalacje'
    if c == 'IfcFurnishingElement': return 'wyposazenie'
    if any(k in tl for k in ('punkty elektryczne', 'gniazd', 'włącznik', 'oprawa', 'rozdzielnica', 'skrzynka rg')): return 'elektryka'
    if c in ('IfcRailing', 'IfcRamp', 'IfcRampFlight'): return 'teren'
    return 'inne'

def konstr(komentarz):
    """Kod z pola Komentarze: „KONSTR: W” → 'W' (wieniec), N – nadproże, B – belka, P – podciąg, S – słup, '–' – nie liczyć."""
    k = (komentarz or '').strip()
    if not k.upper().startswith('KONSTR'): return None
    r = k.split(':', 1)[1].strip() if ':' in k else ''
    if r[:1] in ('-', '–', '—'): return '-'
    return r.split()[0].upper().rstrip('.,;') if r else None

def nosna(ps):
    for n in ('Pset_WallCommon', 'Pset_SlabCommon', 'Pset_BeamCommon', 'Pset_ColumnCommon'):
        if 'LoadBearing' in ps.get(n, {}): return bool(ps[n]['LoadBearing'])
    if 'Konstrukcyjne' in ps.get('Konstrukcyjne', {}): return bool(ps['Konstrukcyjne']['Konstrukcyjne'])
    return None

def material(e, ps):
    m = ps.get('Materiały i wykończenia', {}).get('Materiał konstrukcyjny') or ps.get('AllplanAttributes', {}).get('Materiał')
    if m: return str(m)
    try:
        mm = ue.get_material(e)
        if mm is None: return None
        if mm.is_a('IfcMaterial'): return mm.Name
        ls = getattr(mm, 'ForLayerSet', None) or (mm if mm.is_a('IfcMaterialLayerSet') else None)
        if ls: return max(ls.MaterialLayers, key=lambda l: l.LayerThickness or 0).Material.Name
    except Exception:
        return None

def warstwy(e, sk=1.0):
    """Warstwy typu przegrody: [(materiał, grubość w m)] – do ciężaru własnego."""
    try:
        mm = ue.get_material(e)
        ls = getattr(mm, 'ForLayerSet', None) or (mm if mm is not None and mm.is_a('IfcMaterialLayerSet') else None)
        if not ls: return None
        return [[l.Material.Name if l.Material else '', round((l.LayerThickness or 0) * sk, 4)] for l in ls.MaterialLayers]
    except Exception:
        return None

def etap(ps):
    """Etap z Revita (zestaw „Etapy” / „Phasing”): projektowany / istniejący / wyburzony + nazwa etapu utworzenia."""
    p = ps.get('Etapy') or ps.get('Phasing') or {}
    utw = p.get('Etap utworzenia') or p.get('Phase Created')
    wyb = p.get('Etap wyburzenia') or p.get('Phase Demolished')
    if wyb and str(wyb).strip().lower() not in ('brak', 'none', ''): return 'wyburzony', utw
    if utw and re.search(r'istniej|exist|inwentar|stan obecny', str(utw).lower()): return 'istniejący', utw
    return ('projektowany' if utw else None), utw


def profil_rvt(ps):
    """Przekrój ramy konstrukcyjnej z Revita (Analiza konstrukcyjna + Geometria sekcji): W [m³], A [m²], h, b [m], nazwa."""
    a, g, d = ps.get('Analiza konstrukcyjna') or {}, ps.get('Geometria sekcji konstrukcyjnej') or {}, ps.get('Dane identyfikacyjne') or {}
    W = a.get('Oś główna modułu sprężystości podłużnej') or a.get('Strong Axis Elastic Modulus')
    if not (W or g.get('Wysokość')): return None
    h, b = g.get('Wysokość') or g.get('Height'), g.get('Szerokość') or g.get('Width')
    sk = 0.01 if (h or 0) > 2 else 1.0                          # parametry sekcji w cm (jednostki projektu) albo w m
    return {k: v for k, v in dict(W=W, A=a.get('Powierzchnia przekroju') or a.get('Section Area'), h=h and h * sk, b=b and b * sk,
            tw=(g.get('Grubość środnika') or 0) * sk or None, nazwa=d.get('Klucz nazwy przekroju') or d.get('Section Name Key')).items() if v}

def kom(ps):
    for p in ps.values():
        if p.get('Komentarze'): return str(p['Komentarze'])
    return ''

s = geom.settings(); s.set(s.USE_WORLD_COORDS, True)

def siatka(e):
    try:
        g = geom.create_shape(s, e).geometry
        return np.array(g.verts, float).reshape(-1, 3), np.array(g.faces, int).reshape(-1, 3)
    except Exception:
        return None, None


def konwertuj(src, nazwa=None):
    """src – ścieżka do pliku .ifc; zwraca słownik gotowy do zapisu jako model.json."""
    f = ifcopenshell.open(str(src))
    sk = ifcopenshell.util.unit.calculate_unit_scale(f)
    items, rooms = [], []
    for e in f.by_type('IfcProduct'):
        if e.is_a() in POMIN: continue
        v, t = siatka(e)
        if v is None or not len(v): continue
        ps = ue.get_psets(e); ty = typ(e, ps)
        rodzic = next((r.RelatingObject for r in (getattr(e, 'Decomposes', None) or []) if r.RelatingObject.is_a('IfcRoof')), None)
        if rodzic is not None and not etap(ps)[1]: ps = {**ue.get_psets(rodzic), **ps}   # połać dachu: etap i właściwości z elementu „Dach”
        st = ue.get_container(e)
        items.append(dict(id=e.GlobalId, ifc=e.is_a(), typ=ty, kat=kategoria(e, ty, ps), obwod=ps.get('Elektryczność- obciążenia', {}).get('Numer obwodu') or None, panel=ps.get('Elektryczność- obciążenia', {}).get('Panel') or None, wys_montazu=round((ps.get('Wiązania', {}).get('Rzędna względem poziomu') or 0) / 100, 2) if 'Wiązania' in ps else None, pomieszczenie=getattr(st, 'Name', None) if getattr(st, 'is_a', lambda: '')() == 'IfcSpace' else None, komentarz=kom(ps) or ty,
                          kondygnacja=getattr((st.Decomposes[0].RelatingObject if st is not None and st.is_a() == 'IfcSpace' and st.Decomposes else st), 'Name', None),
                          material=material(e, ps), konstr=konstr(kom(ps)), nosna=nosna(ps), etap=etap(ps)[0], etap_nazwa=etap(ps)[1],
                          funkcja=ps.get('Budowa', {}).get('Funkcja') or ps.get('Construction', {}).get('Function') or None,
                          profil=profil_rvt(ps) if e.is_a() in ('IfcBeam', 'IfcColumn', 'IfcMember') else None,
                          warstwy=warstwy(e, sk) if e.is_a() in ('IfcWall', 'IfcWallStandardCase', 'IfcSlab', 'IfcRoof') else None,
                          wymiary={k: (round(x, 3) if isinstance(x, float) else x) for k, x in ps.get('Wymiary', {}).items() if k != 'id' and isinstance(x, (int, float))},
                          _v=v, _t=t))
    for sp in f.by_type('IfcSpace'):
        ps = ue.get_psets(sp); w = {k: x for p in ps.values() for k, x in p.items()}
        v, t = siatka(sp)
        st = ue.get_container(sp) or (sp.Decomposes[0].RelatingObject if sp.Decomposes else None)
        rooms.append(dict(numer=w.get('Numer') or sp.Name, nazwa=sp.LongName, kondygnacja=getattr(st, 'Name', None), uzytkowanie=w.get('Użytkowanie'),
                          powierzchnia=round(w.get('Powierzchnia', 0) or 0, 2), objetosc=round(w.get('Objętość', 0) or 0, 2),
                          obwod=round((w.get('Obwód', 0) or 0) / 100, 2),
                          podloga=w.get('Wykończenie posadzki') or w.get('FloorCovering'), sciany=w.get('Wykończenie ściany') or w.get('WallCovering'), sufit=w.get('Wykończenie sufitu'),
                          wysokosc=round((w.get('Wysokość nieograniczona') or 0) / 100, 2)))
        if v is not None and len(v):
            items.append(dict(id=sp.GlobalId, ifc='IfcSpace', typ='Pomieszczenie', kat='pomieszczenie',
                              komentarz=f"{rooms[-1]['numer']} {rooms[-1]['nazwa']} – {rooms[-1]['powierzchnia']} m²", kondygnacja=rooms[-1]['kondygnacja'],
                              material=None, wymiary={'Powierzchnia': rooms[-1]['powierzchnia'], 'Objętość': rooms[-1]['objetosc']}, _v=v, _t=t))

    # bez zestawu „Etapy” w IFC (zdarza się przy części elementów): typ oznaczony „IST” / „istniejący” = istniejący
    for it in items:
        if not it.get('etap') and it.get('kat') != 'pomieszczenie' and re.search(r'(^|[_\s:-])IST([_\s:-]|$)|istniej', it.get('typ') or ''):
            it['etap'], it['etap_nazwa'] = 'istniejący', 'z nazwy typu'

    # obrót wg najdłuższej ściany
    ws = [i for i in items if i['kat'] == 'sciana'] or items
    w = max(ws, key=lambda i: np.ptp(i['_v'][:, :2], axis=0).sum())
    xy = w['_v'][:, :2] - w['_v'][:, :2].mean(0); d = np.linalg.svd(xy)[2][0]
    kat = np.degrees(np.arctan2(d[1], d[0])); r = np.radians(-kat)
    R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
    allv = np.vstack([i['_v'] for i in items]); xy = allv[:, :2] @ R.T
    o = np.array([xy[:, 0].min(), xy[:, 1].min(), allv[:, 2].min()])
    for i in items:
        v = i.pop('_v'); t = i.pop('_t')
        v2 = np.column_stack([v[:, :2] @ R.T, v[:, 2]]) - o
        i['v'] = np.round(v2, 3).ravel().tolist(); i['t'] = t.ravel().tolist()
        i['bbox'] = [np.round(v2.min(0), 3).tolist(), np.round(v2.max(0), 3).tolist()]

    typy = collections.Counter((i['kat'], i['typ']) for i in items if i['kat'] != 'pomieszczenie')
    return dict(zrodlo=nazwa or str(src).split('/')[-1], obrot_deg=round(float(kat), 2), elementy=items,
                pomieszczenia=sorted(rooms, key=lambda x: str(x['numer'])),
                zestawienie_typow=[dict(kat=k, typ=t, ile=n) for (k, t), n in sorted(typy.items())])
