# Obliczenia konstrukcji wstępne – zasady pracy

Moduł jest w każdym projekcie **wyłączony**. Włączasz go przyciskiem **Start – licz konstrukcję** na karcie projektu
(Projekt PAB i PT → numer projektu). Od tej chwili liczy się sam przy każdym nowym eksporcie IFC do `000_IFC_EXP`.
Przy prostych tematach (np. dach nad garażem) po prostu go nie włączasz.

## Eksport z Revita
- IFC2x3 Coordination View 2.0; zaznaczone: zestawy właściwości Revit, wspólne zestawy IFC, podstawowe liczby (ilości bazowe),
  pomieszczenia w widokach 3D. Nazwa pliku: `NNN_Nazwa-01.ifc` (numer projektu na początku).

## Co rozpoznaję sam z modelu
- Kategorie Revita: Stropy → płyty, Rama konstrukcyjna → belki, Słupy konstrukcyjne → słupy, ściany z „Konstrukcyjna” → ściany nośne.
- Wymiary, rozpiętości i poziomy z geometrii; poziomy stropów od najwyższego.
- Materiał z parametru „Materiał konstrukcyjny” albo z warstw typu (beton C30/37, mur ceramiczny, drewno C24).

## Co oznaczasz ręcznie – tylko gdy model nie wystarcza (pole Komentarze)
| Kod | Znaczenie |
|---|---|
| `KONSTR: W` | wieniec |
| `KONSTR: N` | nadproże (albo nazwa typu zawiera „Nadproże”) |
| `KONSTR: B` | belka |
| `KONSTR: P` | podciąg |
| `KONSTR: S` | słup |
| `KONSTR: –` | element nie pracuje w konstrukcji – pomiń |

Numeracji pozycji nie nadajesz – robi się sama.

## Układ obliczeń (wzór: Statyk, proj. 250207)
- Pozycje od góry do dołu: POZ.1 stropodach, potem kolejne stropy. W każdej: płyta, wieniec, nadproża i belki pod tym stropem.
- Każda pozycja: zestawienie obciążeń (char. · γf = obl.) → schemat statyczny → wyniki → wymiarowanie → **Przyjęto**.
- Reakcje schodzą w dół: obciążenie ze stropu × szerokość zbierania trafia na nadproża i belki pod nim.
- Elementy tej samej grupy (np. nadproża 25/35) liczone dla najdłuższego (miarodajnego); kolor każdego wg jego własnej rozpiętości.

## Kolory wykorzystania (jak w grze z kratownicami)
- zielony < 70 %, żółty 70–100 %, czerwony > 100 % – przeciążony. Widać je w raporcie i w modelu 3D (Konstrukcja → Model 3D).

## Założenia domyślne
Katowice: śnieg strefa 2, sk = 0,9 kN/m², μ = 0,8; wykończenie stropu 1,5; ścianki działowe 0,8; użytkowe 2,0 kN/m² (kat. A);
warstwy stropodachu 1,2 kN/m²; szerokość zbierania na belki 2,5 m; stal B500SP; wymiarowanie uproszczone wg PN-EN 1992-1-1.

**Obliczenia wstępne, koncepcyjne – do weryfikacji przez konstruktora. Nie zastępują projektu konstrukcji.**

## Następne etapy
Słupy i ściany (sumowanie obciążeń z kondygnacji), fundamenty, więźba dachowa, porównanie systemów stropów (gęstożebrowy,
kanałowy, monolityczny) z kosztem, koszt budowy i EP po każdym eksporcie.
