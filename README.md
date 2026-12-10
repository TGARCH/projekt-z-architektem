# Projekt z Architektem

Przeglądarka 3D wstępnych koncepcji branżowych (architektura, konstrukcja, instalacje sanitarne i elektryczne) – z modelu Revit (IFC) do propozycji przekrojów do rozmowy z konstruktorem.

## Jak to działa

1. **Revit** – w polu *Komentarze* elementów potrzebnych do analizy wpisz `KONSTR: <opis>` (np. `KONSTR: krokiew`, `KONSTR: podparcie kalenicy`, `KONSTR: ściana zewnętrzna garażu_nadbudowa`).
2. **Eksport IFC** (IFC2x3 CV 2.0) z zaznaczonym *Eksportuj zestawy właściwości Revit*. Może być cały widok – filtr wybiera tylko elementy z `KONSTR`.
3. **Konwersja**: `python3 tools/ifc_to_json.py plik.ifc data/NNN/konstrukcja/model.json --kat <obrót osi>` (wymaga `pip install ifcopenshell numpy`).
4. **Propozycja**: `data/NNN/konstrukcja/propozycja.json` – podpory, obciążenia, rozwiązanie, uwagi.
5. Dopisz projekt do `data/projekty.json` (branże: architektura, konstrukcja, sanitarne, elektryczne).

Struktura: `data/NNN/{architektura,konstrukcja,sanitarne,elektryczne}/`. Adresy: `#NNN` – projekt, `#NNN/konstrukcja` – dział.

Kategorie rozpoznawane z komentarza: dach, krokiew, kosz, murłata, kalenica, słup/podparcie, wieniec, strop, ściana, spa.

## Obliczenia (wstępne)

Belka kalenicowa jako swobodnie podparta: q = 1,5·s<sub>k</sub>·μ·b + 1,35·g·b (+ ciężar własny), dobór profilu z warunku W ≥ M/f<sub>y</sub> (S235) i ugięcia ≤ L/250. Alternatywa żelbetowa h ≈ L/12.

**To narzędzie koncepcyjne – nie zastępuje obliczeń statycznych konstruktora.**

Statyczna strona (HTML + three.js z CDN), bez budowania – Vercel serwuje katalog główny.

Strona: https://projekt-z-architektem.vercel.app

## Opisy

Każda branża ma podfolder `opis/` (`data/NNN/<branża>/opis/opis.json`). Układ sekcji wg szablonów w `szablony/` (na wzór opisów PAB, A_PT, K_PT, IS_PT, E_PT TGARCHITEKT). Każda sekcja ma źródło: `model` (dane z IFC / rozwiązań 3D), `przepisy`, `ręcznie`. Adres: `#NNN/<branża>/opis`.
- Instalacje sanitarne: `szablony/dane_IFC_sanitarne.md` – lista danych do naniesienia w Revicie.

## Współpraca z Architektem (wspolpraca.zarchitektem.pl)
Strona docelowa w `wspolpraca/` (domena kierowana regułą `rewrites` w vercel.json). Formularz → `api/zgloszenie.js` → webhook Make (zmienna `WSPOLPRACA_HOOK`) → mail na tgarchitekt@gmail.com (scenariusz „WSPÓŁPRACA – zgłoszenie z formularza → Gmail”).

Osadzenie na tgarchitekt.pl (bez nagłówka strony, wysokość dopasowuje się sama):
```html
<iframe id="zarchitektem" src="https://wspolpraca.zarchitektem.pl/?osadz" style="width:100%;border:0;height:2400px" loading="lazy" title="Współpraca z Architektem"></iframe>
<script>addEventListener('message',e=>{if(e.origin==='https://wspolpraca.zarchitektem.pl'&&e.data&&e.data.wspolpraca)document.getElementById('zarchitektem').style.height=e.data.wspolpraca+'px'});</script>
```
