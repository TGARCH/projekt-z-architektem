// wspolpraca.zarchitektem.pl → strona docelowa z katalogu /wspolpraca (reszta projektu bez zmian)
export const config = { matcher: '/' };
export default function middleware(req) {
  const url = new URL(req.url);
  if (url.hostname === 'wspolpraca.zarchitektem.pl') {
    url.pathname = '/wspolpraca/index.html';
    return new Response(null, { headers: { 'x-middleware-rewrite': url.toString() } });
  }
}
