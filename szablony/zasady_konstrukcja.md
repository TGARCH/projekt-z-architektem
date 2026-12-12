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

## Jak modelować, żeby liczyło się poprawnie
- **Wieniec** – najprościej jako strop o grubości wieńca (np. 25 cm), z „wieniec” w nazwie typu (np. `00_wieniec 25x25`) albo
  `KONSTR: W`. Taki strop nie jest liczony jako płyta i nie tworzy osobnego poziomu.
- **Nadproże** – rama konstrukcyjna z „Nadproże” w nazwie typu (albo `KONSTR: N`). Wymiary b/h/długość biorę z parametrów typu,
  więc przycięcie belki przez połączenie ze ścianą nie psuje obliczeń. Nie zmieniaj h we wspólnym typie dla jednego nadproża –
  zrób nowy typ.
- **Ściany nośne** – zaznaczona „Konstrukcyjna” (albo warstwa nośna w typie). Grubość nośna = warstwa konstrukcyjna typu.
- **Belki pod stropem** – szerokość zbierania liczę z geometrii: po połowie rozpiętości stropu z obu stron (do najbliższej
  równoległej ściany/belki/rzędu słupów, a od strony bez podpory – do krawędzi płyty). Belka bez stropu nad sobą = dach/ponad stropami.
- **Pomieszczenia** – nazwy pomieszczeń decydują o obciążeniu użytkowym stropu pod nimi: garaż 2,5 · taras/balkon 4,0 ·
  schody/klatka 3,0 · biuro/gabinet/pracownia 3,0 · sklep/usługi 4,0 · sala 4,0 · strych/nieużytkowe 1,0 · pozostałe – mieszkalne 2,0 kN/m²
  (PN-EN 1991-1-1, do potwierdzenia z konstruktorem). Na stropie liczy się najbardziej obciążone pomieszczenie. Eksportuj pomieszczenia.
- **Krokwie** – wstawiane pojedynczo jako rama konstrukcyjna z drewna (skopiowane, obrócone – nie trzeba rusztu). Rozpoznaję je
  po „krokiew” w nazwie typu albo po pochyleniu drewnianej belki. Kąt, rozstaw, przekrój i podpory (ściany, belki poziome pod krokwią)
  biorę z geometrii. Układu więźby nie trzeba opisywać – raport porównuje krokwiową, jętkową, płatwiowo-kleszczową i wiązary.
- **Murłata, płatew, płatew kalenicowa, jętka, kleszcze, słupek** – wystarczy to słowo w nazwie typu albo w Komentarzach
  (bez „KONSTR:”). Murłata – oparta na ścianie, nie liczę jej na zginanie; płatew – zbiera obciążenie po połowie przęseł krokwi.
- **Etapy (przebudowa)** – czytam „Etap utworzenia” i „Etap wyburzenia” z Revita. Elementy wyburzane pomijam (nie niosą
  obciążeń), istniejące liczę razem z projektowanymi – ich ciężar i obciążenia (stara więźba, strop, mur nad otworem) idą na nowe
  nadproża i belki, a ich własny wynik jest orientacyjny (materiał nieznany – odkrywka / ekspertyza). Eksportuj widok z filtrem
  etapów, który pokazuje istniejące i nowe (wyburzone mogą być widoczne – i tak je pominę). Etap istniejący rozpoznaję po nazwie
  zawierającej „istniej”.
- **Słupy** – dociągnij podstawę i wierzch do elementów, na których stoją (przyda się przy obciążeniach punktowych).

## Układ obliczeń (wzór: Statyk, proj. 250207)
- Pozycje od góry do dołu: POZ.1 stropodach, potem kolejne stropy. W każdej: płyta, wieniec, nadproża i belki pod tym stropem.
- Każda pozycja: zestawienie obciążeń (char. · γf = obl.) → schemat statyczny → wyniki → wymiarowanie → **Przyjęto**.
- Reakcje schodzą w dół: obciążenie ze stropu × szerokość zbierania trafia na nadproża i belki pod nim.
- Elementy tej samej grupy (np. nadproża 25/35) liczone dla najdłuższego (miarodajnego); kolor każdego wg jego własnej rozpiętości.

## Kolory wykorzystania (jak w grze z kratownicami)
- zielony < 70 %, żółty 70–100 %, czerwony > 100 % – przeciążony. Widać je w raporcie i w modelu 3D (Konstrukcja → Model 3D).

## Na stronie obliczeń
- **Założenia projektu – zmień i przelicz** (administrator): strefa śniegowa i wysokość n.p.m. (sk liczy się sam), μ dachu, użytkowe,
  ścianki działowe, wykończenie stropu, warstwy dachu. Zapisują się przy projekcie i obowiązują też przy kolejnych eksportach.
- **Opis konstrukcji – wstępny**: podstawa, założenia, stropy, wieńce, ściany, nadproża i belki – składa się z obliczeń.
- **Pobierz PDF**: raport z opisem do druku/PDF (w oknie drukowania wybierz „Zapisz jako PDF”).
- Porównania na żywo: strop (monolit / Filigran / gęstożebrowy / kanałowy), ściana (ceramika / silikat / beton komórkowy / żelbet),
  nadproże (żelbet monolityczny / 2×IPE / prefabrykowane L19) – przyciski najtańsze, najniższe/najcieńsze, najszybsze.
- Kliknięcie elementu w modelu 3D pokazuje jego pozycję obliczeń i porównanie.
- **Zastosuj w projekcie** (administrator): wybrany zamiennik stropu, ściany, nadproża/belki albo więźby zapisuje się przy
  projekcie i wchodzi do obliczeń – zmienia też obciążenia elementów pod nim. „Cofnij zamiennik” wraca do modelu.
  Nowy eksport modelu kasuje zamienniki (liczy się już poprawiony model).

## Przebudowy – elementy warstwowe (istniejące + nowe)
- **Ściana istniejąca + ocieplenie osobną ścianą**: ściana z samej izolacji (EPS, XPS, wełna) nie niesie obciążeń – pomijana w obliczeniach;
  w wariantach nie liczy się do grubości muru ani do powierzchni ścian zewnętrznych.
- **Strop istniejący + nowa posadzka / ocieplenie osobnym stropem**: warstwa bez warstwy nośnej (beton/żelbet ≥ 4 cm), która leży na stropie
  albo jest do niego podwieszona, jest doliczana jako obciążenie tego stropu („Warstwy z modelu na stropie”) i zastępuje założone wykończenie.
- **Dach w kilku warstwach** (poszycie na całej połaci, ocieplenie tylko w obrysie): pole dachu w wariantach z największej warstwy połaci.
- Stropy bez warstwy nośnej, które na niczym nie leżą (np. drewniane – belki nie są w modelu, suche jastrychy na legarach), nie są liczone jako płyty –
  belki stropu drewnianego modeluj jako ramy konstrukcyjne.
- **Belki i nadproża stalowe**: profil wpisz w nazwie typu (np. „IPE 200”, „2×UPN 160”, „HEB 140”). Gdy go nie ma, strona przyjmuje roboczo
  profil z wysokości typu i prosi o wybór: kliknij belkę w 3D → lista (IPE, 2×IPE, 2×UPN skręcane, HEA, HEB, żelbet, L19) → „Zastosuj w projekcie”.
- Kleszcze, jętki, miecze, słupki więźby, policzki schodów i szprosy fasad nie są liczone jako belki zginane.

## Analizy projektu: konstrukcja, warianty i koszty, przedmiar i kosztorys
Na karcie projektu pod branżami są trzy analizy, każda włączana przyciskiem **Oblicz** i liczona potem sama z każdego nowego eksportu IFC:
- **Konstrukcja – obliczenia** (jak wyżej).
- **Warianty i koszty** – ilości z modelu: obrys i ściany zewnętrzne (rzut ścian każdej kondygnacji), okna i drzwi w ścianach
  zewnętrznych, ściany działowe do 16 cm, połacie dachu, pomieszczenia ogrzewane (bez nieużytkowych, garażu, tarasów),
  wywiew z nazw pomieszczeń (kuchnia, łazienka, WC, pralnia, spiżarnia/garderoba). Kalkulator liczy na prostokącie o tym samym
  polu i obwodzie co obrys. Ściany zewnętrzne w projekcie dobierane z materiału (drewno → prefabrykat, beton komórkowy, ceramika).
- **Przedmiar i kosztorys** – z wariantów i cennika robót, dla wybranego wariantu (PDF, CSV).
Żeby liczyło się dobrze: zamknięty obrys ścian (ściany połączone), eksport pomieszczeń z nazwami, okna i drzwi wstawione w ściany.

## Założenia domyślne
Katowice: śnieg strefa 2, sk = 0,9 kN/m², μ = 0,8; wykończenie stropu 1,5; ścianki działowe 0,8; użytkowe 2,0 kN/m² (kat. A);
warstwy stropodachu 1,2 kN/m²; szerokość zbierania na belki 2,5 m; stal B500SP; wymiarowanie uproszczone wg PN-EN 1992-1-1.

**Obliczenia wstępne, koncepcyjne – do weryfikacji przez konstruktora. Nie zastępują projektu konstrukcji.**

## Następne etapy
Wsporniki, obciążenia punktowe (słup na belce), słupy i ławy fundamentowe, wiatr i sztywność budynku, tablice producentów
(Teriva, kanałowe, L19), więźba dachowa; potem instalacje sanitarne i elektryczne.
