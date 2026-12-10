import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { panel as panelPowiazania, zapisane as powZapisane, obrysModelu } from './powiazanie.js';
import { panelWarianty, oblicz, najtaniej } from './warianty.js';

// ---------- ustawienia ----------
const KAT = {
  dach:     { nazwa: 'Dach',            kolor: 0xb9b2a6, przezr: 0.25, wid: true },
  krokiew:  { nazwa: 'Krokwie',         kolor: 0xc8975a, wid: true },
  kosz:     { nazwa: 'Kosze',           kolor: 0x9a6a33, wid: true },
  murlata:  { nazwa: 'Murłaty',         kolor: 0xa77b45, wid: true },
  kalenica: { nazwa: 'Belka kalenicowa żelbetowa', kolor: 0xc2410c, wid: true },
  slup:     { nazwa: 'Słupy / podpory', kolor: 0x2563eb, wid: true },
  wieniec:  { nazwa: 'Wieniec',         kolor: 0x60a5fa, wid: true },
  strop:    { nazwa: 'Stropy',          kolor: 0xd6d3cd, przezr: 0.55, wid: true },
  sciana:   { nazwa: 'Ściany',          kolor: 0xe9e5dd, przezr: 0.7, wid: true },
  spa:      { nazwa: 'Spa',             kolor: 0x38bdf8, wid: true },
  panel:    { nazwa: 'Panele Wood-core', kolor: 0xd9b382, wid: true },
  wiazar:   { nazwa: 'Wiązary',         kolor: 0xb07a3c, wid: true },
  okno:     { nazwa: 'Okna',            kolor: 0x7dd3fc, przezr: 0.6, wid: true },
  drzwi:    { nazwa: 'Drzwi',           kolor: 0x8b6b4a, wid: true },
  instalacje:{ nazwa: 'Instalacje',     kolor: 0x0ea5e9, wid: true },
  elektryka:{ nazwa: 'Elektryka',       kolor: 0xeab308, wid: true },
  wyposazenie:{ nazwa: 'Wyposażenie',   kolor: 0xa3a3a3, wid: true },
  teren:    { nazwa: 'Teren / PZT',     kolor: 0xcfd8c4, wid: true },
  inne:     { nazwa: 'Inne',            kolor: 0x9ca3af, wid: true },
  pomieszczenie:{ nazwa: 'Pomieszczenia', kolor: 0x22c55e, przezr: 0.25, wid: false },
  prop:     { nazwa: 'Propozycja',      kolor: 0xc2410c, wid: true },
};
const PROFILE = {
  IPE: [['IPE 160',869,109,160,82,15.8],['IPE 180',1317,146,180,91,18.8],['IPE 200',1943,194,200,100,22.4],
        ['IPE 220',2772,252,220,110,26.2],['IPE 240',3892,324,240,120,30.7],['IPE 270',5790,429,270,135,36.1],
        ['IPE 300',8356,557,300,150,42.2],['IPE 330',11770,713,330,160,49.1]],
  HEB: [['HEB 140',1509,216,140,140,33.7],['HEB 160',2492,311,160,160,42.6],['HEB 180',3831,426,180,180,51.2],
        ['HEB 200',5696,570,200,200,61.3],['HEB 220',8091,736,220,220,71.5]],
  HEA: [['HEA 160',1673,220,152,160,30.4],['HEA 180',2510,294,171,180,35.5],['HEA 200',3692,389,190,200,42.3],
        ['HEA 220',5410,515,210,220,50.5]],
};
const zl = (n, d = 1) => n.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---------- scena ----------
const box = document.getElementById('scena');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0xf4f2ee);
box.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.domElement.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none';
box.appendChild(labels.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b0a0, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-20, -30, 40); scene.add(sun);

const grupy = {}; let model, prop, wybrany = null, siatki = [];
function resize() {
  const w = box.clientWidth, h = box.clientHeight;
  renderer.setSize(w, h); labels.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- dostęp: kod administratora, kody klientów (link ?p=numer&k=kod), bez kodu – dom przykładowy ----------
const DOST = 'pza-dostep';
let dostep = {}; try { dostep = JSON.parse(localStorage.getItem(DOST) || '{}') || {}; } catch { }
const zapiszDostep = () => { try { localStorage.setItem(DOST, JSON.stringify(dostep)); } catch { } };
{ const q = new URLSearchParams(location.search), pn = q.get('p'), k = q.get('k');
  if (pn && k) { dostep[pn] = k; zapiszDostep(); q.delete('p'); q.delete('k');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + `#${encodeURIComponent(pn)}/warianty`); } }
const xDostep = () => Object.entries(dostep).map(([i, k]) => encodeURIComponent(i) + ':' + k).join(',');
const dane = async p => { const r = await fetch('/api/dane?p=' + encodeURIComponent(p), { headers: { 'x-dostep': xDostep() } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).blad || 'Brak dostępu'); return r.json(); };
const plikUrl = p => '/api/dane?p=' + encodeURIComponent(p) + '&d=' + encodeURIComponent(xDostep());
let lista = [], jestAdmin = false;
async function wczytajListe() {
  try { const r = await (await fetch('/api/dane?lista=1', { headers: { 'x-dostep': xDostep() } })).json(); lista = r.lista || []; jestAdmin = !!r.admin; }
  catch { lista = []; jestAdmin = false; }
}
await wczytajListe();

// ---------- routing: #/ start · #/dom · #/projekty · #numer · #numer/branza · #numer/warianty ----------
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BR = { architektura: 'Architektura', konstrukcja: 'Konstrukcja', sanitarne: 'Instalacje sanitarne', elektryczne: 'Instalacje elektryczne' };
const BR_OPIS = { architektura: 'Rzuty, przekroje, pomieszczenia, zestawienia powierzchni – baza dla pozostałych branż.', konstrukcja: 'Belki, słupy, podpory, wieńce – wstępny dobór przekrojów.', sanitarne: 'Woda, kanalizacja, c.o., wentylacja – trasy i dobór urządzeń.', elektryczne: 'Gniazda, oświetlenie, obwody, moc przyłączeniowa.' };
const KONTAKT = { tel: '513 310 557', mail: 'tgarchitekt@gmail.com' };
let petlaStart = false;
const sekcje = ['start', 'dom', 'lista', 'projektWidok', 'wPrzyg', 'opisWidok', 'widok'];
function pokaz(id) { sekcje.forEach(s => document.getElementById(s).hidden = s !== id); }
function zakladka(z) { document.querySelectorAll('#zakladki a').forEach(a => a.classList.toggle('on', a.dataset.z === z)); }
const zakladkaProjektu = p => p.dostep === 'demo' ? 'start' : p.dostep === 'klient' ? 'dom' : 'projekty';
function okruchy(p, br, pod) {
  const el = document.getElementById('okruchy');
  if (!p) { el.innerHTML = ''; return; }
  const z = zakladkaProjektu(p), o = [z === 'start' ? '<a href="#/">Start</a>' : z === 'dom' ? '<a href="#/dom">Twój dom</a>' : '<a href="#/projekty">Projekty</a>'];
  if (p.dostep !== 'demo') o.push(br ? `<a href="#${esc(p.numer)}">${esc(p.nazwa)}</a>` : esc(p.nazwa));
  if (br) o.push(pod ? `<a href="#${esc(p.numer)}/${br}">${esc(BR[br] || br)}</a>` : esc(BR[br] || (br === 'warianty' ? (p.dostep === 'demo' ? 'Dom przykładowy – warianty i koszty' : 'Warianty i koszty') : br)));
  if (pod) o.push('Opis');
  el.innerHTML = o.join('<span>›</span>');
}
const tysZl = v => Math.round(v / 1000).toLocaleString('pl-PL') + ' tys. zł';

async function rysujStart() {
  const demo = lista.find(p => p.dostep === 'demo' && p.warianty) || lista.find(p => p.warianty);
  const el = document.getElementById('stLiczby');
  if (!demo) { el.innerHTML = ''; return; }
  document.querySelectorAll('[data-demo]').forEach(a => a.href = `#${encodeURIComponent(demo.numer)}/warianty`);
  if (el.dataset.gotowe === demo.numer) return;
  try {
    const D = await dane(demo.warianty), par = { gaz_dostepny: 1, ...D.parametry };
    const P = oblicz(D, D.projekt, par, 0), B = najtaniej(D, par, 0, 'kN'), M = oblicz(D, D.presety['Tradycyjny murowany'] || D.projekt, par, 0);
    el.innerHTML = `<div><b>−${tysZl(P.kN - B.W.kN)}</b><span>tyle mniej kosztuje dom przykładowy przez ${par.lata} lat w najlepszym wariancie niż w pierwszej wersji projektu</span></div>
      <div><b>EP ${Math.round(P.EP)} → ${Math.round(B.W.EP)}</b><span>pierwsza wersja nie spełniała wymagań energetycznych WT 2021 (max 70) – najlepszy wariant spełnia</span></div>
      <div><b>${Math.round(P.tyg)} czy ${Math.round(M.tyg)} tyg.</b><span>tyle trwa budowa w prefabrykacji drewnianej i w technologii murowanej</span></div>`;
    el.dataset.gotowe = demo.numer;
  } catch { el.innerHTML = ''; }
}
function rysujDom() {
  const moje = lista.filter(p => p.dostep === 'klient' || (jestAdmin && p.warianty));
  const el = document.getElementById('domTresc');
  if (moje.length) {
    el.innerHTML = `<h1>Twój dom</h1><p class="lead">${jestAdmin ? 'Widok administratora – projekty z kalkulatorem wariantów.' : 'Twój projekt: model 3D, kalkulator wariantów i porównania, które zapisujesz.'}</p>
      <div class="karty">${moje.map(p => `<div class="karta blok"><div class="nz">${esc(p.nazwa)}</div><div class="op">${esc(p.temat || '')}</div>
        <div class="podlinki">${p.warianty ? `<a href="#${esc(p.numer)}/warianty">Warianty i koszty</a>` : ''}<a href="#${esc(p.numer)}">Projekt i branże</a></div></div>`).join('')}</div>`;
    return;
  }
  el.innerHTML = document.getElementById('domZamkniety').innerHTML;
  const demo = lista.find(p => p.dostep === 'demo' && p.warianty);
  el.querySelectorAll('[data-demo]').forEach(a => { if (demo) a.href = `#${encodeURIComponent(demo.numer)}/warianty`; else a.closest('p').hidden = true; });
  const f = el.querySelector('form');
  f.onsubmit = async e => { e.preventDefault();
    const t = f.querySelector('input').value.trim(); let pn = '', k = '';
    try { const u = new URL(t); pn = u.searchParams.get('p'); k = u.searchParams.get('k'); } catch { [pn, k] = t.split(/[\s:]+/); }
    if (!pn || !k) { f.querySelector('.blad').textContent = 'Wklej link od architekta albo numer i kod.'; return; }
    dostep[pn] = k; await wczytajListe();
    if (!lista.some(p => p.numer === pn && p.dostep === 'klient')) { delete dostep[pn]; f.querySelector('.blad').textContent = 'Ten kod nie pasuje do projektu.'; return; }
    zapiszDostep(); location.hash = `#${encodeURIComponent(pn)}/warianty`; };
}
function rysujListe() {
  const wlasne = lista.filter(p => p.dostep !== 'demo');
  document.getElementById('karty').innerHTML = wlasne.map(p => `<div class="karta blok"><a class="nr" href="#${esc(p.numer)}">${esc(p.numer)}</a><div class="nz">${esc(p.nazwa)}</div>
    <div class="op">${esc(p.temat)}</div><div class="st">${esc(p.miejsce)}${p.data ? ' · ' + esc(p.data) : ''}</div>
    <div class="podlinki"><a href="#${esc(p.numer)}">Otwórz</a>${jestAdmin ? `<a href="#" data-link="${esc(p.numer)}">Link dla klienta</a>` : ''}</div><div class="st link-wynik"></div></div>`).join('')
    || '<p class="lead">Nie masz jeszcze dostępu do żadnego projektu.</p>';
  document.querySelectorAll('[data-link]').forEach(a => a.onclick = async e => { e.preventDefault();
    const out = a.closest('.karta').querySelector('.link-wynik');
    try { const r = await (await fetch('/api/dane?link=' + encodeURIComponent(a.dataset.link), { headers: { 'x-dostep': xDostep() } })).json();
      const u = `${location.origin}/?p=${encodeURIComponent(r.numer)}&k=${encodeURIComponent(r.k)}`;
      out.innerHTML = `<input readonly value="${esc(u)}" onclick="this.select()"> – klient zobaczy tylko ten projekt.`; }
    catch { out.textContent = 'Nie udało się utworzyć linku.'; } });
  const adm = document.getElementById('admin');
  adm.innerHTML = jestAdmin ? '<p class="st">Zalogowano jako administrator. <a href="#" id="wyloguj">Wyloguj</a></p>'
    : `<form class="logowanie"><label>Wejście dla pracowni – kod administratora<input type="password" autocomplete="current-password"></label><button>Wejdź</button><span class="blad"></span></form>
       <p class="st">Jesteś klientem pracowni? Twój projekt jest w zakładce <a href="#/dom">Twój dom</a>.</p>`;
  const f = adm.querySelector('form');
  if (f) f.onsubmit = async e => { e.preventDefault(); dostep.ADMIN = f.querySelector('input').value.trim(); await wczytajListe();
    if (!jestAdmin) { delete dostep.ADMIN; f.querySelector('.blad').textContent = 'Zły kod.'; return; } zapiszDostep(); rysujListe(); };
  const w = document.getElementById('wyloguj');
  if (w) w.onclick = async e => { e.preventDefault(); delete dostep.ADMIN; zapiszDostep(); await wczytajListe(); rysujListe(); };
}
function brakDostepu(nr) {
  pokaz('dom'); zakladka('dom'); okruchy(null);
  const el = document.getElementById('domTresc');
  el.innerHTML = `<h1>Ten projekt jest zamknięty</h1><p class="lead">Projekt ${esc(nr)} widzi tylko jego właściciel. Jeśli to Twój dom, otwórz link od architekta albo wpisz kod w zakładce <a href="#/dom">Twój dom</a>.</p>`;
}

async function trasa() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  document.body.classList.toggle('tryb-war', /\/warianty$/.test(h));
  document.getElementById('projekt').textContent = '';
  if (h === '' || h === '/') { zakladka('start'); okruchy(null); pokaz('start'); zabarw(null); rysujStart(); return; }
  if (h === '/dom') { zakladka('dom'); okruchy(null); pokaz('dom'); zabarw(null); rysujDom(); return; }
  if (h === '/projekty') { zakladka('projekty'); okruchy(null); pokaz('lista'); zabarw(null); rysujListe(); return; }
  const [nr, br, pod] = h.split('/');
  const p = lista.find(x => x.numer === nr);
  if (!p) { brakDostepu(nr); return; }
  zakladka(zakladkaProjektu(p));
  if (p.dostep === 'demo' && br !== 'warianty') { location.replace(`#${encodeURIComponent(nr)}/warianty`); return; }
  if (br === 'warianty' && p.warianty && p.branze?.architektura?.model) {
    okruchy(p, br); pokaz('widok');
    await wczytaj({ ...p.branze.architektura, numer: p.numer, nazwa: p.nazwa, technologia: p.technologia, klucz: p.numer + '/architektura' }); resize();
    if (!petlaStart) { petlaStart = true; petla(); }
    const D = await dane(p.warianty);
    panelWarianty(document.getElementById('wkPanel'), D, { nr: p.numer, phi: powZapisane(p.numer)?.phi ?? 0, demo: p.dostep === 'demo', onZmiana: (W, sel) => zabarw(W, sel) });
    return;
  }
  zabarw(null);
  if (!br || !BR[br]) {
    okruchy(p); pokaz('projektWidok');
    document.getElementById('pTytul').textContent = p.dostep === 'admin' ? `${p.numer} ${p.nazwa}` : p.nazwa;
    document.getElementById('pOpis').textContent = [p.temat, p.miejsce, p.data].filter(Boolean).join(' · ');
    document.getElementById('branze').innerHTML = Object.keys(BR).map(k => { const b = p.branze?.[k] || {}; const gotowe = !!b.model;
      return `<div class="karta blok${gotowe ? '' : ' off'}"><div class="nz">${BR[k]}</div>
        <div class="op">${BR_OPIS[k]}</div><div class="st">${esc(b.status || 'W przygotowaniu')}</div>
        <div class="podlinki"><a href="#${esc(p.numer)}/${k}">${gotowe ? 'Model 3D i rozwiązanie' : 'Model – w przygotowaniu'}</a><a href="#${esc(p.numer)}/${k}/opis">Opis</a></div></div>`; }).join('');
    if (p.warianty) document.getElementById('branze').insertAdjacentHTML('afterbegin', `<div class="karta blok"><div class="nz">Warianty i koszty</div>
      <div class="op">Technologia ścian, ogrzewanie, wentylacja, okna, dach i fotowoltaika – koszt i czas budowy, rachunki, zwrot i charakterystyka energetyczna dla każdej kombinacji.</div>
      <div class="st">Ilości z modelu IFC · przegrody z bazy · ceny z cennika robót</div><div class="podlinki"><a href="#${esc(p.numer)}/warianty">Otwórz kalkulator</a></div></div>`);
    const pp = document.getElementById('powiazanie'), arch = p.branze?.architektura?.model;
    pp.innerHTML = '';
    if (arch && p.dostep === 'admin') panelPowiazania(pp, p, () => dane(arch));
    return;
  }
  okruchy(p, br, pod);
  const b = p.branze?.[br] || {};
  if (pod === 'opis') { await pokazOpis(p, br, b); return; }
  if (!b.model) {
    pokaz('wPrzyg'); document.getElementById('wTytul').textContent = `${p.nazwa} – ${BR[br]}`;
    const k = document.getElementById('wKroki'); k.dataset.inst ??= k.innerHTML;
    k.innerHTML = br === 'architektura'
      ? '<li>W Revicie umieść pomieszczenia (Room) z nazwą i numerem we wszystkich kondygnacjach.</li><li>Przy eksporcie IFC zaznacz „Eksportuj pomieszczenia” i „Eksportuj zestawy właściwości Revit”.</li><li>Prześlij plik w rozmowie z Claude – powstaną rzuty, zestawienie powierzchni i baza pomieszczeń dla instalacji.</li>'
      : br === 'konstrukcja'
      ? '<li>W polu Komentarze elementów wpisz <code>KONSTR: …</code>.</li><li>Eksportuj IFC z zestawami właściwości Revit i prześlij plik w rozmowie z Claude.</li>'
      : k.dataset.inst;
    return;
  }
  pokaz('widok');
  await wczytaj({ ...b, numer: p.numer, nazwa: p.nazwa, technologia: p.technologia, klucz: p.numer + '/' + br }); resize();
  if (!petlaStart) { petlaStart = true; petla(); }
}
async function pokazOpis(p, br, b) {
  pokaz('opisWidok');
  document.getElementById('oTytul').textContent = `${p.nazwa} – ${BR[br]}: opis`;
  const t = document.getElementById('oTresc');
  if (!b.opis) { t.textContent = 'Brak szablonu opisu.'; return; }
  const d = await dane(b.opis);
  document.getElementById('oLead').textContent = `Układ wg: ${d.wzor || 'szablon'}. Sekcje uzupełniają się z modelu i rozwiązań 3D, z przepisów oraz ręcznie.`;
  const pola = Object.fromEntries((d.pola || []).map(f => [f.id, f]));
  const formatuj = tx => esc(tx)
    .replace(/\{\{gdy:([\w]+)\}\}/g, (_, w) => d.warunki?.[w] === false ? '' : d.warunki?.[w] ? '' : `<span class="war">jeśli ${w}</span>`)
    .replace(/\{\{([\w]+)\}\}/g, (_, id) => d.wartosci?.[id] != null ? `<span class="wart" title="${esc(pola[id]?.nazwa || id)}">${esc(d.wartosci[id])}</span>` : `<span class="pole ${esc(pola[id]?.zrodlo || '')}" title="${esc(pola[id]?.skad || '')}">${esc(pola[id]?.nazwa || id)}</span>`)
    .replace(/⟨tekst stały – ([^⟩]*)⟩/g, '<span class="stały">tekst stały: $1</span>');
  t.innerHTML = d.etapy.map(e => `<h2>${esc(e.etap)}</h2>` + e.sekcje.filter(x => !x.warunek || d.warunki?.[x.warunek] !== false).map(x => {
    const pusty = !x.tekst || x.tekst.includes('⟨do uzupełnienia⟩');
    return `<div class="sek"><div class="nr">${esc(x.nr)}</div><div class="t">${esc(x.tytul)}${x.warunek ? ` <span class="war">jeśli ${esc(x.warunek)}</span>` : ''}</div>
      <div class="tx${pusty ? ' pusty' : ''}">${pusty ? 'do uzupełnienia' : formatuj(x.tekst)}</div>
      <div class="meta">${(x.zrodlo || []).map(z => `<span class="zr ${esc(z)}">${esc(z)}</span>`).join('')}${(x.podstawa || []).length ? ' · ' + esc(x.podstawa.join('; ')) : ''}</div></div>`;
  }).join('')).join('') + (d.pola ? `<h2>Dane do naniesienia</h2>
    <p class="lead">Pola w opisie wypełniają się z tych danych. <b>IFC</b> – nanosisz w modelu Revit (Komentarze <code>INST: …</code> i parametry <code>INST_…</code>), <b>obliczenia</b> – liczone, <b>projekt</b> – z karty projektu i warunków przyłączenia.</p>
    <div class="scroll"><table class="pola"><thead><tr><th>Pole</th><th>Źródło</th><th>Skąd w modelu / dokumentach</th><th>Wartość / przykład</th></tr></thead><tbody>
    ${['IFC', 'obliczenia', 'projekt'].flatMap(z => d.pola.filter(f => f.zrodlo === z)).map(f => `<tr><td>${esc(f.nazwa)}</td><td><span class="pole ${esc(f.zrodlo)}">${esc(f.zrodlo)}</span></td><td>${esc(f.skad)}</td><td>${d.wartosci?.[f.id] != null ? `<span class="wart">${esc(d.wartosci[f.id])}</span>` : esc(f.przyklad)}</td></tr>`).join('')}
    </tbody></table></div>` : '');
}
addEventListener('hashchange', trasa);
await trasa();

async function wczytaj(p) {
  if (model && wczytaj.nr === p.klucz) return; wczytaj.nr = p.klucz;
  [model, prop] = await Promise.all([dane(p.model), p.propozycja ? dane(p.propozycja) : null]);
  ['propozycja', 'uwagi'].forEach(id => document.getElementById(id).closest('details').hidden = !prop);
  document.getElementById('projekt').textContent = [p.nazwa, prop?.status || p.status].filter(Boolean).join(' · ');
  document.getElementById('rozw').closest('details').querySelector('summary').textContent = prop ? 'Rozwiązanie' : 'Zestawienie';
  document.getElementById('rozw').innerHTML = prop
    ? `<ul class="rozw" style="padding-left:18px;margin:4px 0">${(prop.rozwiazanie || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`
      + (p.pdf ? `<a class="pdf" href="${esc(plikUrl(p.pdf))}" target="_blank" rel="noopener">Podsumowanie PDF</a>` : '')
    : zestawienie(model, p);
  for (const g of Object.values(grupy)) scene.remove(g);
  siatki = [];
  for (const k of Object.keys(KAT)) { grupy[k] = new THREE.Group(); grupy[k].visible = KAT[k].wid; scene.add(grupy[k]); }

  for (const el of model.elementy) {
    const k = KAT[el.kat] ? el.kat : 'sciana';
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(el.v, 3));
    geo.setIndex(el.t); geo.computeVertexNormals();
    const c = KAT[k];
    const mat = new THREE.MeshStandardMaterial({ color: c.kolor, transparent: !!c.przezr, opacity: c.przezr ?? 1,
      depthWrite: !c.przezr, roughness: .85, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat); m.userData = el;
    const kr = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x1d1d1b, transparent: true, opacity: c.przezr ? .18 : .35 }));
    m.add(kr); grupy[k].add(m); siatki.push(m);
  }
  rysujWarstwy();
  if (prop) { rysujUwagi(); rysujPropozycje(); } else { grupy.prop.clear(); etykietyStron(p.numer); }

  const bb = new THREE.Box3(); siatki.filter(m => m.userData.kat !== 'teren').forEach(m => bb.expandByObject(m));
  const c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length();
  if (prop?.kalenica) {
    const k = prop.kalenica; const cel = new THREE.Vector3((k.podpory[0].x + k.podpory.at(-1).x) / 2, k.os_y, k.gora_z - 1.5);
    controls.target.copy(cel); camera.position.set(cel.x + 13, cel.y - 15, cel.z + 10);
  } else { controls.target.copy(c); camera.position.set(c.x + r * .8, c.y - r * .9, c.z + r * .6); }
  controls.update();
}

function etykietyStron(nr) {
  const w = powZapisane(nr); if (!w || !w.elewacje) return;
  const o = obrysModelu(model), z = Math.max(...model.elementy.filter(e => e.kat === 'sciana' || e.kat === 'panel').map(e => e.bbox[1][2])) + 0.6;
  const pkt = { '+x': [o.mx[0] + 1.2, o.c[1]], '-x': [o.mn[0] - 1.2, o.c[1]], '+y': [o.c[0], o.mx[1] + 1.2], '-y': [o.c[0], o.mn[1] - 1.2] };
  for (const [s, [x, y]] of Object.entries(pkt)) { const d = document.createElement('div'); d.className = 'etykieta'; d.textContent = 'Elewacja ' + w.elewacje[s].nazwa; const ob = new CSS2DObject(d); ob.position.set(x, y, z * 0.5); grupy.prop.add(ob); }
  const a = (w.phi || 0) * Math.PI / 180, nx = -Math.sin(a), ny = Math.cos(a); // północ w układzie modelu: obrót wektora (0,1) o −φ
  const d = document.createElement('div'); d.className = 'etykieta wym'; d.textContent = '▲ N'; const ob = new CSS2DObject(d);
  ob.position.set(o.c[0] + (Math.sin(-a) * 0 + nx) * (Math.max(o.Lx, o.Ly) / 2 + 3), o.c[1] + ny * (Math.max(o.Lx, o.Ly) / 2 + 3), 0); grupy.prop.add(ob);
}

// kolory wariantów w 3D: ściany zewnętrzne, elewacja, działowe, dach
function zabarw(W) {
  for (const m of siatki) {
    const e = m.userData, t = e.typ || '';
    const rola = t.includes('SZ2') || e.kat === 'panel' ? 'zew' : t.includes('SW2') ? 'dz' : t.includes('D1_poszycie') ? 'dach' : null;
    if (!rola) continue;
    m.userData._kol ??= m.material.color.getHex();
    let k = m.userData._kol;
    if (W) {
      const el = W.o.elewacja.id;
      k = rola === 'dach' ? W.o.dach.kolor : rola === 'dz' ? W.o.dzialowe.kolor
        : el === 'KLINKIER' ? 0xa4553b : el === 'DESKA' ? 0x8a6a48 : W.o.sciany_zew.kolor;
    }
    m.material.color.setHex(k);
  }
}

function zestawienie(m, p) {
  const P = m.pomieszczenia || [];
  const kond = [...new Set(P.map(x => x.kondygnacja))];
  const suma = (L, f) => L.filter(f).reduce((a, x) => a + x.powierzchnia, 0);
  const ogrz = P.filter(x => !/nieużytk/i.test(x.uzytkowanie || ''));
  const tab = kond.map(k => `<tr><td colspan="3"><b>${esc(k)}</b></td></tr>` + P.filter(x => x.kondygnacja === k).map(x =>
    `<tr><td>${esc(x.numer)} ${esc(x.nazwa)}</td><td>${esc(x.podloga || '')}</td><td>${zl(x.powierzchnia, 2)} m²</td></tr>`).join('')).join('');
  return `${p.technologia ? `<p style="margin:4px 0 8px;font-size:13px">Technologia: <b>${esc(p.technologia)}</b></p>` : ''}
    <table>${tab}
    <tr><td colspan="2"><b>Pow. użytkowa (bez nieużytkowej)</b></td><td><b>${zl(suma(ogrz, () => true), 2)} m²</b></td></tr>
    <tr><td colspan="2">w tym podstawowa / pomocnicza / ruchu</td><td>${zl(suma(ogrz, x => /użytkowa$/.test(x.uzytkowanie || '')), 2)} / ${zl(suma(ogrz, x => /pomocnicza/.test(x.uzytkowanie || '')), 2)} / ${zl(suma(ogrz, x => /ruchu/.test(x.uzytkowanie || '')), 2)}</td></tr>
    </table>
    <details style="border:0;padding:6px 0 0"><summary style="text-transform:none;letter-spacing:0;font-weight:600;font-size:12.5px">Typy elementów z modelu (${(m.zestawienie_typow || []).length})</summary>
    <table>${(m.zestawienie_typow || []).map(t => `<tr><td>${esc(t.typ)}</td><td>${t.ile} szt.</td></tr>`).join('')}</table></details>`;
}

// ---------- warstwy ----------
function rysujWarstwy() {
  const w = document.getElementById('warstwy'); w.innerHTML = '';
  for (const [k, c] of Object.entries(KAT)) {
    if (k !== 'prop' && !model.elementy.some(e => e.kat === k)) continue;
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" ${grupy[k].visible ? 'checked' : ''}><i style="background:#${c.kolor.toString(16).padStart(6, '0')}"></i>${c.nazwa}`;
    l.querySelector('input').onchange = e => { grupy[k].visible = KAT[k].wid = e.target.checked; };
    w.appendChild(l);
  }
}

// ---------- wybór elementu ----------
const ray = new THREE.Raycaster(), mysz = new THREE.Vector2(), tip = document.getElementById('tip');
function trafienie(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  mysz.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(mysz, camera);
  const wid = siatki.filter(m => m.parent.visible);
  return ray.intersectObjects(wid, false)[0]?.object;
}
renderer.domElement.addEventListener('pointermove', ev => {
  const o = trafienie(ev);
  if (o) { tip.hidden = false; tip.textContent = o.userData.komentarz; const r = box.getBoundingClientRect(); tip.style.left = ev.clientX - r.left + 14 + 'px'; tip.style.top = ev.clientY - r.top + 10 + 'px'; }
  else tip.hidden = true;
});
let dol; renderer.domElement.addEventListener('pointerdown', e => dol = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', ev => {
  if (!dol || Math.hypot(ev.clientX - dol[0], ev.clientY - dol[1]) > 4) return;
  zaznacz(trafienie(ev));
});
function zaznacz(o) {
  if (wybrany) wybrany.material.emissive?.setHex(0);
  wybrany = o || null;
  const d = document.getElementById('element');
  if (!o) { d.className = 'element pusty'; d.textContent = 'Kliknij element w modelu.'; return; }
  o.material.emissive?.setHex(0x7c2d12);
  const e = o.userData, [mn, mx] = e.bbox;
  const wiersze = Object.entries(e.wymiary || {}).filter(([, v]) => typeof v === 'number')
    .map(([k, v]) => `<tr><td>${k}</td><td>${zl(v, 2)}</td></tr>`).join('');
  d.className = 'element';
  d.innerHTML = `<h4>${e.komentarz}</h4><div>${e.typ ?? ''}${e.material ? ' · ' + e.material : ''}</div>
    <table><tr><td>Klasa IFC</td><td>${e.ifc}</td></tr>
    <tr><td>Rzędne (lokalnie)</td><td>${zl(mn[2], 2)} – ${zl(mx[2], 2)} m</td></tr>${e.pomieszczenie ? `<tr><td>Pomieszczenie</td><td>${esc(e.pomieszczenie)}</td></tr>` : ''}${e.kat === 'elektryka' ? `<tr><td>Wysokość montażu</td><td>${e.wys_montazu != null ? zl(e.wys_montazu, 2) + ' m' : '–'}</td></tr><tr><td>Obwód / Panel</td><td>${esc(e.obwod || '–')} / ${esc(e.panel || '–')}</td></tr>` : ''}${wiersze}</table>`;
}

// ---------- uwagi ----------
function rysujUwagi() {
  const u = document.getElementById('uwagi');
  u.innerHTML = `<p style="font-size:13px;line-height:1.45;margin:6px 0">${prop.opis}</p>`;
  for (const x of prop.uwagi) {
    const d = document.createElement('div'); d.className = 'uwaga';
    d.innerHTML = `<b>${x.tytul}</b>${x.tekst}`;
    d.onclick = () => podswietl(x.kat);
    u.appendChild(d);
  }
}
function podswietl(kat) {
  const ms = siatki.filter(m => m.userData.kat === kat);
  if (!ms.length) return;
  siatki.forEach(m => m.material.emissive?.setHex(0));
  ms.forEach(m => m.material.emissive?.setHex(0x7c2d12));
  grupy[kat].visible = true; rysujWarstwy();
  const bb = new THREE.Box3(); ms.forEach(m => bb.expandByObject(m));
  controls.target.copy(bb.getCenter(new THREE.Vector3()));
  setTimeout(() => siatki.forEach(m => m.material.emissive?.setHex(0)), 2500);
}

// ---------- analiza belki kalenicowej ----------
function rysujPropozycje() {
  const o = prop.obciazenia, p = prop.kalenica.podpory, b0 = prop.kalenica.belka;
  const box = document.getElementById('propozycja');
  box.innerHTML = `
  <p style="font-size:13px;line-height:1.45;margin:6px 0">Twoja belka z modelu (ściana „podparcie kalenicy”): poziomo od P1 do końca kalenicy, potem załamana w dół po połaci do wieńca. Liczona jako belka P2–P3 o rozpiętości w rzucie.</p>
  <div class="pola">
    <label>Szerokość b [cm]</label><input id="bb" type="number" step="5" value="${b0.b}">
    <label>Wysokość h [cm]</label><input id="hh" type="number" step="5" value="${b0.h}">
    <label>Rozpiętość P2–P3 w rzucie [m]</label><input id="L" type="number" step="0.05" value="${(p[2].x - p[1].x).toFixed(2)}">
    <label>Śnieg s<sub>k</sub> [kN/m²]</label><input id="sk" type="number" step="0.05" value="${o.sk}">
    <label>Współczynnik kształtu μ</label><input id="mi" type="number" step="0.05" value="${o.mi}">
    <label>Ciężar dachu [kN/m² połaci]</label><input id="g" type="number" step="0.05" value="${o.ciezar_dachu}">
    <label>Szer. zbierania [m]</label><input id="b" type="number" step="0.05" value="${o.szer_zbierania}">
    <label>Beton / stal</label><select id="mat"><option value="25">C25/30, B500</option><option value="30">C30/37, B500</option></select>
    <label>Pokaż belkę stalową (rozwiązanie)</label><select id="alt"><option value="1">Tak</option><option value="0">Nie</option></select>
  </div>
  <div class="wyniki" id="wyniki"></div>`;
  box.querySelectorAll('input,select').forEach(i => i.oninput = licz);
  licz();
}

function licz() {
  const v = id => parseFloat(document.getElementById(id).value);
  const b = v('bb') / 100, h = v('hh') / 100, L = v('L'), sk = v('sk'), mi = v('mi'), bz = v('b');
  const g = v('g') / Math.cos(30 * Math.PI / 180), fck = v('mat'), fcd = fck / 1.4 * 1000, fyd = 435e3;
  const gw = b * h * 25, d = h - 0.045;
  const qk = (sk * mi + g) * bz + gw, qd = 1.5 * sk * mi * bz + 1.35 * (g * bz + gw);
  const M = qd * L * L / 8, V = qd * L / 2;
  const mu = M / (b * d * d * fcd), muLim = 0.295;
  const As = mu < muLim ? M / (fyd * d * (1 - 0.5 * (1 - Math.sqrt(1 - 2 * mu)))) * 1e4 : NaN;
  const AsMin = Math.max(0.26 * 2.6 / 500, 0.0013) * b * d * 1e4;
  const AsP = Math.max(As || 0, AsMin);
  const prety = [12, 14, 16, 20].map(f => ({ f, n: Math.max(2, Math.ceil(AsP / (Math.PI * f * f / 400))) })).find(x => x.n <= Math.floor((b * 1000 - 70) / 40) + 1) || { f: 20, n: Math.ceil(AsP / 3.14) };
  const Ld = L / d, Ldlim = 20;
  const hPotrz = Math.ceil((L / Ldlim + 0.045) / 0.05) * 0.05;
  const p = prop.kalenica.podpory, Lb = p[1].x - p[0].x;
  const nosnosc = mu < muLim, ugiecie = Ld <= Ldlim;
  const kl = nosnosc && ugiecie ? 'ok' : nosnosc ? 'uwaga' : 'zle';
  document.getElementById('wyniki').innerHTML = `
    <table>
      <tr><td>Obciążenie obliczeniowe q<sub>d</sub> (z ciężarem belki)</td><td>${zl(qd, 2)} kN/m</td></tr>
      <tr><td>Moment M<sub>Ed</sub> (swobodnie podparta)</td><td>${zl(M, 1)} kNm</td></tr>
      <tr><td>Siła poprzeczna / reakcja P2 i P3</td><td>${zl(V, 1)} kN</td></tr>
      <tr><td>Reakcja P1 (odcinek ${zl(Lb, 2)} m, bez kosza)</td><td>≈ ${zl((1.5 * sk * mi * bz + 1.35 * (g * bz + gw)) * Lb / 2, 1)} kN</td></tr>
      <tr><td>Zbrojenie dołem potrzebne</td><td>${nosnosc ? zl(AsP, 1) + ' cm² → ' + prety.n + '×Ø' + prety.f : 'przekrój za mały'}</td></tr>
      <tr><td>Smukłość L/d (ugięcie, orient. ≤ ${Ldlim})</td><td>${zl(Ld, 1)}</td></tr>
    </table>
    <div class="werdykt">${kl === 'ok'
      ? `Belka <b>${Math.round(b * 100)}×${Math.round(h * 100)} cm</b> wygląda wystarczająco: dołem ok. <b>${prety.n}×Ø${prety.f}</b>, górą konstrukcyjnie 2×Ø12, strzemiona Ø6–8.`
      : kl === 'uwaga'
      ? `Belka <b>${Math.round(b * 100)}×${Math.round(h * 100)} cm</b> przeniesie moment (dołem ok. <b>${prety.n}×Ø${prety.f}</b>), ale jest smukła – za duże ugięcie. Wysokość ok. <b>${Math.round(hPotrz * 100)} cm</b> albo ciągłość przez P2 / załamanie liczone jako rama u konstruktora.`
      : `Przekrój <b>${Math.round(b * 100)}×${Math.round(h * 100)} cm</b> za mały na zginanie. Potrzeba ok. <b>${Math.round(b * 100)}×${Math.round(hPotrz * 100)} cm</b>.`}
      <br>Załamanie belki przy końcu kalenicy: węzeł zbrojony jak naroże ramy (pręty dolne przeprowadzone i zakotwione) – do potwierdzenia przez konstruktora.</div>`;
  rysujAlternatywe(document.getElementById('alt').value === '1', qd, qk, L);
}

function rysujAlternatywe(pokaz, qd, qk, L) {
  const g = grupy.prop; g.clear();
  const k = prop.kalenica, p = k.podpory, z0 = k.gora_z;
  const etyk = (txt, x, y, z, cls = '') => { const d = document.createElement('div'); d.className = 'etykieta ' + cls; d.textContent = txt; const o = new CSS2DObject(d); o.position.set(x, y, z); g.add(o); };
  p.forEach(s => etyk(s.nazwa.split(' – ')[0], s.x, k.os_y - 0.4, z0 - 0.25));
  etyk(`L = ${zl(p[2].x - p[1].x, 2)} m`, (p[1].x + p[2].x) / 2, k.os_y - 1.2, z0 - 0.1, 'wym');
  etyk(`${zl(p[1].x - p[0].x, 2)} m`, (p[0].x + p[1].x) / 2, k.os_y - 1.2, z0 - 0.1, 'wym');
  etyk('Belka żelbetowa / belka stalowa', (p[1].x + p[2].x) / 2 - 1, k.os_y, z0 + 0.75);
  if (!pokaz) return;
  let w;
  for (const r of PROFILE.IPE) { const [n, I, W, h, bf] = r; const f = 5 * qk * L ** 4 / (384 * 210e6 * I * 1e-8) * 1000;
    w = { n, h: h / 1000, bf: bf / 1000 }; if (W >= qd * L * L / 8 / 235e3 * 1e6 && f <= L * 4) break; }
  const mat = new THREE.MeshStandardMaterial({ color: 0x2563eb, transparent: true, opacity: .55 });
  const x0 = p[0].x - 0.12, x1 = p.at(-1).x + 0.1, dl = x1 - x0, tf = w.h * .06, y = k.os_y + 0.45;
  for (const [sy, sz, z] of [[w.bf, tf, z0 + tf / 2], [w.bf, tf, z0 + w.h - tf / 2], [w.h * .04, w.h, z0 + w.h / 2]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(dl, sy, sz), mat); m.position.set((x0 + x1) / 2, y, z); g.add(m); }
  etyk(`Rozwiązanie: ${w.n}, P3 przesuwna`, (p[1].x + p[2].x) / 2, y, z0 + w.h + 0.3, 'wym');
}

function petla() { requestAnimationFrame(petla); controls.update(); renderer.render(scene, camera); labels.render(scene, camera); }
