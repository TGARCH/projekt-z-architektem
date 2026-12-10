"""Konstrukcja z Architektem – eksport elementów oznaczonych w Revicie (Komentarze: 'KONSTR: ...')
z pliku IFC do lekkiego JSON-a dla przeglądarki 3D.
Użycie: python3 tools/ifc_to_json.py plik.ifc data/nazwa.json [--kat 52]
"""
import sys, json, argparse, numpy as np
import ifcopenshell, ifcopenshell.util.element as ue, ifcopenshell.geom as geom

ap = argparse.ArgumentParser()
ap.add_argument("ifc"); ap.add_argument("out")
ap.add_argument("--kat", type=float, default=None, help="obrót osi budynku w stopniach (auto, jeśli brak)")
a = ap.parse_args()

f = ifcopenshell.open(a.ifc)
s = geom.settings(); s.set(s.USE_WORLD_COORDS, True)

def komentarz(e):
    for p in ue.get_psets(e).values():
        c = p.get("Komentarze")
        if c and "KONSTR" in str(c).upper():
            return str(c)
    return None

def kategoria(k, cls):
    t = k.lower()
    reguly = [("spa", "spa"), ("kosz", "kosz"), ("krok", "krokiew"), ("murłat", "murlata"), ("murułat", "murlata"),
              ("kalenic", "kalenica"), ("słup", "slup"), ("podparcie", "slup"), ("wieniec", "wieniec"),
              ("strop", "strop"), ("ścian", "sciana"), ("dach", "dach")]
    for klucz, kat in reguly:
        if klucz in t: return kat
    return cls.lower()

items = []
for e in f.by_type("IfcProduct"):
    k = komentarz(e)
    if not k: continue
    try:
        sh = geom.create_shape(s, e)
    except Exception:
        continue
    v = np.array(sh.geometry.verts, dtype=float).reshape(-1, 3)
    tri = np.array(sh.geometry.faces, dtype=int).reshape(-1, 3)
    ps = ue.get_psets(e)
    wym = ps.get("Wymiary", {})
    items.append(dict(
        id=e.GlobalId, ifc=e.is_a(), komentarz=k.replace("KONSTR:", "").strip(),
        kat=kategoria(k, e.is_a()),
        typ=ps.get("Inne", {}).get("Typ") or e.Name,
        material=ps.get("Materiały i wykończenia", {}).get("Materiał konstrukcyjny"),
        wymiary={kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in wym.items() if kk != "id"},
        _v=v, _t=tri))

# obrót: kierunek najdłuższej ściany
if a.kat is None:
    walls = [i for i in items if i["kat"] == "sciana"] or items
    w = max(walls, key=lambda i: np.ptp(i["_v"][:, :2], axis=0).sum())
    xy = w["_v"][:, :2] - w["_v"][:, :2].mean(0)
    d = np.linalg.svd(xy)[2][0]
    kat = np.degrees(np.arctan2(d[1], d[0]))
else:
    kat = a.kat
r = np.radians(-kat); R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
allv = np.vstack([i["_v"] for i in items])
xy = allv[:, :2] @ R.T
o = np.array([xy[:, 0].min(), xy[:, 1].min(), allv[:, 2].min()])
for i in items:
    v = i.pop("_v"); t = i.pop("_t")
    v2 = np.column_stack([v[:, :2] @ R.T, v[:, 2]]) - o
    i["v"] = np.round(v2, 3).ravel().tolist()
    i["t"] = t.ravel().tolist()
    mn, mx = v2.min(0), v2.max(0)
    i["bbox"] = [np.round(mn, 3).tolist(), np.round(mx, 3).tolist()]

json.dump(dict(zrodlo=a.ifc.split("/")[-1], obrot_deg=round(kat, 2), poczatek=o.round(3).tolist(), elementy=items),
          open(a.out, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(items), "elementów, obrót", round(kat, 1), "°")
