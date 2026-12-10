# Instalacje sanitarne – dane do naniesienia w modelu (Revit LT → IFC)

Oznaczenie elementów: pole **Komentarze** = `INST: <rodzaj>` (np. `INST: kocioł`). Parametry projektu (współdzielone) z prefiksem `INST_`. Eksport IFC z „Eksportuj pomieszczenia” i „Eksportuj zestawy właściwości Revit”.

## Pomieszczenia (Room)

| Parametr | Wartości | Do czego |
|---|---|---|
| Numer, Nazwa | – | tabela powietrza, lokalizacja urządzeń |
| Wykończenie podłogi | np. płytki | ogrzewanie podłogowe |
| INST_Ogrzewanie | podłogowe / grzejnik / brak | pętle OP, grzejniki |
| INST_TempProjekt | °C | obciążenie cieplne |
| INST_Wentylacja | mechaniczna / wyciąg indywidualny / brak | system wentylacji |
| INST_Nawiew, INST_NawiewPosredni, INST_Wywiew, INST_WywiewPosredni | m³/h | tabela VI.7 |
| INST_Kotlownia | tak / nie | kubatura kotłowni |

## Urządzenia (Model ogólny punktowy lub Urządzenia hydrauliczne)

| Komentarze | Parametry |
|---|---|
| `INST: kocioł` | INST_Typ, INST_Moc_kW, INST_Gaz_m3h, INST_Regulator |
| `INST: komin` | INST_Typ (np. Ø80 w szachcie Ø200) |
| `INST: gazomierz` | INST_Typ (G-2,5), INST_Reduktor_m3h, położenie |
| `INST: rozdzielacz` | INST_LiczbaObwodow, INST_Rury |
| `INST: grzejnik` | INST_Typ, INST_Moc_W |
| `INST: naczynie co / naczynie cwu` | INST_Pojemnosc_l |
| `INST: zasobnik cwu` | INST_Typ, INST_Pojemnosc_l |
| `INST: pompa cyrkulacyjna` | INST_Typ |
| `INST: zawór bezpieczeństwa` | INST_Typ |
| `INST: wodomierz` | INST_DN, INST_Q3 |
| `INST: centrala` | INST_Typ, INST_Wydajnosc_m3h, INST_MocEl_kW, INST_System, INST_Sterownik |
| `INST: nagrzewnica wstępna / wtórna` | INST_Moc_kW |
| `INST: wentylator` | INST_Wydajnosc_m3h |
| `Przybory (umywalka, miska, natrysk, zlew…)` | kategoria Urządzenia hydrauliczne – liczba i pomieszczenie |

## Przewody (Model ogólny liniowy / linie modelu)

| Komentarze | Parametry |
|---|---|
| `INST: pion kan` | INST_Srednica, INST_Zakonczenie (wywiewka / zawór napowietrzający) |
| `INST: poziom kan` | INST_Srednica, INST_Spadek |
| `INST: gaz przewód` | INST_Srednica, w ziemi / w budynku |
| `INST: kanał went` | INST_Srednica, nawiew / wywiew |

## Spoza modelu

- **Dane projektu:** adres, działka, inwestor, projektanci – z karty projektu.
- **Warunki przyłączenia:** dostawca gazu, ciśnienie, odbiornik ścieków, źródło wody – wpisywane ręcznie.
- **Obliczenia:** obciążenie cieplne (PN-EN 12831), temperatury OP, otwór nawiewny kotłowni.
