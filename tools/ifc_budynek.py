"""Projekt z Architektem – eksport całego budynku z IFC (Revit) do JSON dla przeglądarki 3D.
Użycie: python3 tools/ifc_budynek.py plik.ifc data/NNN/architektura/model.json
Zapisuje elementy (kategorie wg klasy IFC i typu Revit) oraz zestawienie pomieszczeń.
Logika jest w api/_ifc_budynek.py (ta sama, której używa automatyczny eksport z Dysku).
"""
import sys, json, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'api'))
from _ifc_budynek import konwertuj

src, out = sys.argv[1], sys.argv[2]
m = konwertuj(src)
json.dump(m, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(m['elementy']), 'elementów,', len(m['pomieszczenia']), 'pomieszczeń')
