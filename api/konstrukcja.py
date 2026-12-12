"""Projekt z Architektem – wstępne obliczenia konstrukcji dla projektu (moduł włączany przyciskiem „Start”).

POST /api/konstrukcja?numer=087   nagłówek x-klucz: <IFC_KLUCZ>
Czyta najnowszy model z Vercel Blob (ifc/<numer>/model.json.gz), liczy pozycje (_konstrukcja.py)
i zapisuje wynik w ifc/<numer>/konstrukcja.json. Wywołuje go api/dane.js (przycisk administratora)
oraz api/ifc.py po każdym nowym eksporcie, jeśli moduł jest dla projektu włączony.
"""
import gzip, hmac, json, os, re, sys, traceback
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def przelicz(numer, model=None, zalozenia=None, zmiany=None):
    from vercel.blob import sync as blob
    from _konstrukcja import oblicz
    if model is None:
        model = json.loads(gzip.decompress(blob.get_blob(f'ifc/{numer}/model.json.gz', access='private').body))
    wynik = oblicz(model, zalozenia, zmiany)
    blob.put_blob(f'ifc/{numer}/konstrukcja.json', json.dumps(wynik, ensure_ascii=False).encode(), access='private',
                  content_type='application/json', allow_overwrite=True, cache_control_max_age=60)
    return wynik


class handler(BaseHTTPRequestHandler):
    def _odp(self, kod, dane):
        t = json.dumps(dane, ensure_ascii=False).encode()
        self.send_response(kod)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(t)))
        self.end_headers()
        self.wfile.write(t)

    def do_POST(self):
        klucz = os.environ.get('IFC_KLUCZ', '').strip()
        if not klucz or not hmac.compare_digest(self.headers.get('x-klucz', ''), klucz):
            return self._odp(403, {'blad': 'Zły klucz'})
        numer = (parse_qs(urlparse(self.path).query).get('numer') or [''])[0].upper()
        if not re.fullmatch(r'[0-9A-Z][0-9A-Z-]{0,19}', numer):
            return self._odp(400, {'blad': 'Zły numer projektu'})
        try:
            dl = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(dl) or b'{}') if dl else {}
            w = przelicz(numer, zalozenia=body.get('zalozenia'), zmiany=body.get('zmiany'))
        except Exception as e:
            traceback.print_exc()
            return self._odp(500, {'blad': f'Obliczenia nie powiodły się: {e}'})
        return self._odp(200, {'ok': True, 'pozycje': len(w['pozycje']), 'przeciazone': len(w['przeciazone']), 'uwagi': w['uwagi'], 'wynik': w})
