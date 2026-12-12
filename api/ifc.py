"""Projekt z Architektem – automatyczny eksport modelu z Dysku Google.

Make pilnuje folderu 11_TGARCHITEKT_PROJEKTY/000_IFC_EXP. Każdy nowy lub zmieniony plik IFC
(np. „087_Bieszczad-02.ifc”) wysyła tutaj:
  POST /api/ifc?nazwa=087_Bieszczad-02.ifc
  nagłówek  x-klucz: <IFC_KLUCZ>
  treść     plik IFC – surowy albo spakowany gzipem (moduł Archive → Gzip w Make)

Numer projektu = część nazwy przed pierwszym „_” (tu „087”). Model architektury liczony jest
tak samo jak w tools/ifc_budynek.py i zapisywany w magazynie Vercel Blob jako
ifc/<numer>/model.json.gz – każda nowa wersja nadpisuje poprzednią. api/dane.js podaje go
stronie zamiast pliku z repozytorium. Spis wszystkich eksportów: ifc/indeks.json.
"""
import gzip, hmac, json, os, re, sys, tempfile, time, traceback
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

INDEKS = 'ifc/indeks.json'
MAKS = 4_400_000                                   # limit treści żądania funkcji Vercel (~4,5 MB)


def numer_z_nazwy(nazwa):
    """„087_Bieszczad-02.ifc” → („087”, „Bieszczad”, „02”)."""
    baza = os.path.basename(nazwa)
    baza = re.sub(r'\.(ifc|ifczip|gz)$', '', baza, flags=re.I)
    baza = re.sub(r'\.ifc$', '', baza, flags=re.I)
    if '_' not in baza:
        return None, None, None
    numer, reszta = baza.split('_', 1)
    m = re.match(r'^(.*?)[-_ ]?(\d{1,3})$', reszta)
    nazwa_pr, wersja = (m.group(1), m.group(2)) if m and m.group(1) else (reszta, None)
    return numer.strip().upper(), nazwa_pr.strip(' -_'), wersja


def podsumowanie(model):
    el = model['elementy']
    pom = model['pomieszczenia']
    ile = {}
    for e in el:
        ile[e['kat']] = ile.get(e['kat'], 0) + 1
    return dict(elementy=len(el), pomieszczenia=len(pom),
                powierzchnia=round(sum(p.get('powierzchnia') or 0 for p in pom), 2),
                kubatura=round(sum(p.get('objetosc') or 0 for p in pom), 2), kategorie=ile)


class handler(BaseHTTPRequestHandler):
    def _odpowiedz(self, kod, dane):
        tresc = json.dumps(dane, ensure_ascii=False).encode()
        self.send_response(kod)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(tresc)))
        self.end_headers()
        self.wfile.write(tresc)

    def do_GET(self):
        self._odpowiedz(200, {'ok': True, 'opis': 'POST plik IFC (surowy lub gzip) z nagłówkiem x-klucz i ?nazwa=NNN_Nazwa-01.ifc'})

    def do_POST(self):
        t0 = time.time()
        klucz = os.environ.get('IFC_KLUCZ', '').strip()
        if not klucz or not hmac.compare_digest(self.headers.get('x-klucz', ''), klucz):
            return self._odpowiedz(403, {'blad': 'Zły klucz'})
        q = parse_qs(urlparse(self.path).query)
        nazwa = (q.get('nazwa') or [''])[0] or self.headers.get('x-nazwa', '')
        numer, nazwa_pr, wersja = numer_z_nazwy(nazwa)
        if not numer or not re.fullmatch(r'[0-9A-Z][0-9A-Z-]{0,19}', numer):
            return self._odpowiedz(400, {'blad': f'Nazwa pliku „{nazwa}” nie zaczyna się od numeru projektu (np. 087_Bieszczad-01.ifc)'})
        dl = int(self.headers.get('Content-Length') or 0)
        if dl <= 0:
            return self._odpowiedz(400, {'blad': 'Pusty plik'})
        if dl > MAKS:
            return self._odpowiedz(413, {'blad': f'Plik za duży ({dl/1e6:.1f} MB po spakowaniu) – limit ok. 4,4 MB'})
        dane = self.rfile.read(dl)
        if dane[:2] == b'\x1f\x8b':
            dane = gzip.decompress(dane)
        if b'ISO-10303-21' not in dane[:200]:
            return self._odpowiedz(400, {'blad': 'To nie jest plik IFC (brak nagłówka ISO-10303-21)'})
        try:
            from _ifc_budynek import konwertuj
            with tempfile.NamedTemporaryFile(suffix='.ifc', delete=False) as tf:
                tf.write(dane)
                sciezka = tf.name
            model = konwertuj(sciezka, nazwa=os.path.basename(nazwa))
            os.unlink(sciezka)
        except Exception as e:
            traceback.print_exc()
            return self._odpowiedz(422, {'blad': f'Nie udało się odczytać modelu: {e}'})

        meta = dict(numer=numer, nazwa=nazwa_pr, wersja=wersja, plik=os.path.basename(nazwa),
                    data=datetime.now(timezone.utc).isoformat(timespec='seconds'),
                    rozmiar_ifc=len(dane), **podsumowanie(model))
        try:
            from vercel.blob import sync as blob
            json_gz = gzip.compress(json.dumps(model, ensure_ascii=False, separators=(',', ':')).encode(), 6)
            blob.put_blob(f'ifc/{numer}/model.json.gz', json_gz, access='private', content_type='application/gzip',
                          allow_overwrite=True, cache_control_max_age=60)
            try:
                indeks = json.loads(blob.get_blob(INDEKS, access='private').body)
            except blob.BlobNotFoundError:
                indeks = {}
            stary = indeks.get(numer) or {}
            if stary.get('konstrukcja'):                 # moduł obliczeń włączony dla projektu → przelicz od razu
                meta['konstrukcja'] = stary['konstrukcja']
                try:
                    from konstrukcja import przelicz
                    w = przelicz(numer, model=model, zalozenia=stary.get('zalozenia'))
                    meta['konstrukcja_wynik'] = dict(pozycje=len(w['pozycje']), przeciazone=len(w['przeciazone']), data=w['data'])
                except Exception as e:
                    traceback.print_exc()
                    meta['konstrukcja_wynik'] = dict(blad=str(e))
            if stary.get('zalozenia'): meta['zalozenia'] = stary['zalozenia']
            if stary.get('warianty'): meta['warianty'] = stary['warianty']   # warianty i koszty liczą się same z nowego modelu
            indeks[numer] = meta
            blob.put_blob(INDEKS, json.dumps(indeks, ensure_ascii=False, indent=1).encode(), access='private',
                          content_type='application/json', allow_overwrite=True, cache_control_max_age=60)
        except Exception as e:
            traceback.print_exc()
            return self._odpowiedz(500, {'blad': f'Model policzony, ale zapis się nie udał: {e}'})
        meta['czas_s'] = round(time.time() - t0, 1)
        return self._odpowiedz(200, {'ok': True, **meta})
