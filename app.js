import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { panel as panelPowiazania, zapisane as powZapisane, obrysModelu } from './powiazanie.js';
import { panelWarianty, oblicz, najtaniej } from './warianty.js';
import { przedmiar } from './przedmiar.js';
import { co2Strop, co2Mur, co2Nadproze, M3 as CO2_M3, STAL_KG, ZRODLA_CO2 } from './co2.js';
const tCo2 = kg => (kg / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' t';

// ---------- ustawienia ----------
const KAT = {
  dach:     { nazwa: 'Dach',            kolor: 0xb9b2a6, przezr: 0.25, wid: true },
  krokiew:  { nazwa: 'Krokwie',         kolor: 0xc8975a, wid: true },
  kosz:     { nazwa: 'Kosze',           kolor: 0x9a6a33, wid: true },
  murlata:  { nazwa: 'Murłaty',         kolor: 0xa77b45, wid: true },
  kalenica: { nazwa: 'Belka kalenicowa żelbetowa', kolor: 0xc2410c, wid: true },
  slup:     { nazwa: 'Słupy / podpory', kolor: 0x2563eb, wid: true },
  wieniec:  { nazwa: 'Wieniec',         kolor: 0x60a5fa, wid: true },
  belka:    { nazwa: 'Belki / nadproża', kolor: 0x7c5cbf, wid: true },
  fundament:{ nazwa: 'Fundamenty',      kolor: 0x8d8a84, wid: true },
  schody:   { nazwa: 'Schody',          kolor: 0xbdb7ad, wid: true },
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

// ---------- dostęp: administrator (hasło z Działki z Architektem), klient (link ?p=numer&k=kod), bez kodu – dom przykładowy ----------
const DOST = 'pza-dostep', AKT = 'pza-projekt';
let dostep = {}; try { dostep = JSON.parse(localStorage.getItem(DOST) || '{}') || {}; } catch { }
let aktNr = ''; try { aktNr = localStorage.getItem(AKT) || ''; } catch { }
const zapiszDostep = () => { try { localStorage.setItem(DOST, JSON.stringify(dostep)); } catch { } };
const ustawAkt = nr => { aktNr = nr; try { localStorage.setItem(AKT, nr); } catch { } };
{ const q = new URLSearchParams(location.search), pn = q.get('p'), k = q.get('k');
  if (q.has('admin')) { try { localStorage.setItem('pza-admin', '1'); } catch { } }
  if (pn && k) { dostep[pn] = k; zapiszDostep(); ustawAkt(pn); q.delete('p'); q.delete('k');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + '#/warianty'); } }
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
const adminWidoczny = () => { try { return jestAdmin || /[?&]admin\b/.test(location.search + location.hash) || localStorage.getItem('pza-admin') === '1'; } catch { return jestAdmin; } };

// ---------- zakładki: #/start · #/warianty · #/architektura · #/konstrukcja · #/sanitarne · #/elektryczne (+ /opis) ----------
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BR = { architektura: 'Architektura', konstrukcja: 'Konstrukcja', sanitarne: 'Instalacje sanitarne', elektryczne: 'Instalacje elektryczne' };
const ETAPY = { pab: 'PAB', pt: 'PT' };
const ZAKLADKI = [['start', 'Start'], ['warianty', 'Warianty i koszty'], ['projekt', 'Projekt PAB i PT'], ['kosztorys', 'Przedmiar i kosztorys']];
const ZAMKNIETE = ['projekt', 'kosztorys'];
let petlaStart = false;
const sekcje = ['start', 'zamkn', 'opisWidok', 'wPrzyg', 'widokSek'];
function pokaz(id) { sekcje.forEach(s => document.getElementById(s).hidden = s !== id); }
function projekt() {
  return lista.find(p => p.numer === aktNr) || lista.find(p => p.dostep === 'klient') || lista.find(p => p.dostep === 'demo') || lista[0];
}
function rysujZakladki(akt) {
  document.getElementById('parts').innerHTML = ZAKLADKI.map(([id, t], i) => `<a href="#/${id}" aria-current="${id === akt ? 'page' : 'false'}"><span class="k">${i + 1}</span>${t}${ZAMKNIETE.includes(id) && !jestAdmin ? ' <span class="zamek" title="Zakładka dla administratora">🔒</span>' : ''}</a>`).join('');
  const p = projekt(), el = document.getElementById('projWybor');
  if (akt !== 'warianty') { el.innerHTML = ''; return; }
  const opcje = lista;
  if (opcje.length > 1) {
    el.innerHTML = `<label class="sm">Projekt <select id="projSel">${opcje.map(x => `<option value="${esc(x.numer)}"${x.numer === p?.numer ? ' selected' : ''}>${esc(x.dostep === 'demo' ? x.nazwa : (jestAdmin ? x.numer + ' · ' : '') + x.nazwa)}</option>`).join('')}</select></label>`;
    document.getElementById('projSel').onchange = e => { ustawAkt(e.target.value); wczytaj.nr = null; trasa(); };
  } else el.textContent = p ? p.nazwa : '';
}
// nawigacja wewnątrz etapu: projekt › branża (model 3D / opis) albo warianty i koszty
const ANALIZY = { obliczenia: 'Konstrukcja – obliczenia', warianty: 'Warianty i koszty', kosztorys: 'Przedmiar i kosztorys' };
function chipyProjektu(id, p, br, tryb) {
  const baza = `#/projekt/${encodeURIComponent(p.numer)}`, an = ANALIZY[br] ? br : br === 'konstrukcja' && tryb === 'obliczenia' ? 'obliczenia' : null;
  const gotowe = { obliczenia: !!p.branze?.konstrukcja?.obliczenia, warianty: !!p.warianty, kosztorys: !!p.warianty };
  const adres = k => k === 'obliczenia' && gotowe.obliczenia ? `${baza}/konstrukcja/obliczenia` : `${baza}/${k}`;
  document.getElementById(id).innerHTML = `<div class="okr"><a href="#/projekt">Projekt PAB i PT</a> › <a href="${baza}">${esc(p.numer)} ${esc(p.nazwa)}</a>${br ? ' › ' + esc(an ? ANALIZY[an] : BR[br]) : ''}</div>
    <div class="row"><span class="sm mut grLab">Branże</span>${Object.entries(BR).map(([k, n]) => `<a class="chip${k === br && !an ? ' on' : ''}" href="${baza}/${k}">${n}</a>`).join('')}</div>
    <div class="row" style="margin-top:6px"><span class="sm mut grLab">Analizy i obliczenia</span>${Object.entries(ANALIZY).map(([k, n]) => `<a class="chip an${k === an ? ' on' : ''}${gotowe[k] ? '' : ' wyl'}" href="${adres(k)}" title="${gotowe[k] ? '' : 'jeszcze nie liczone – kliknij, żeby uruchomić'}">${n}</a>`).join('')}</div>
    ${br && BR[br] && !an ? `<div class="row" style="margin-top:8px"><a class="chip${tryb === 'model' ? ' on' : ''}" href="${baza}/${br}">Model 3D</a>${Object.entries(ETAPY).map(([e, n]) => `<a class="chip${tryb === e ? ' on' : ''}" href="${baza}/${br}/${e}">Opis ${n}</a>`).join('')}</div>` : ''}`;
}
// karty analiz projektu (strona projektu i ekran „uruchom”): obliczenia konstrukcji, warianty i koszty, przedmiar i kosztorys
function kartaAnalizy(p, k) {
  const baza = `#/projekt/${encodeURIComponent(p.numer)}`, kon = p.branze?.konstrukcja || {};
  if (k === 'obliczenia') return `<div class="karta blok"><div class="nz">Konstrukcja – obliczenia wstępne</div><div class="op">Wstępne obliczenia statyczne z modelu: stropy, wieńce, nadproża, belki i krokwie – od góry do dołu, z zestawieniem obciążeń, porównaniami rozwiązań i kolorami wykorzystania w 3D.</div>
    <div class="st">${!p.ifc ? 'Potrzebny model z eksportu IFC (000_IFC_EXP).' : p.ifc.konstrukcja ? esc(kon.status || 'Włączone') : 'Wyłączone – w tym projekcie nic się nie liczy.'}</div>
    ${p.ifc ? `<div class="row" style="margin-top:10px">${p.ifc.konstrukcja ? `<a class="btn" href="${baza}/konstrukcja/obliczenia">Pokaż obliczenia</a><button class="btn ghost" data-kon="przelicz">Przelicz</button><button class="btn ghost" data-kon="wylacz">Wyłącz</button>` : `<button class="btn" data-kon="start">Oblicz – start konstrukcji</button>`}</div>` : ''}<div class="sm mut anMsg" data-msg="obliczenia"></div></div>`;
  const auto = p.ifc?.warianty, reczne = p.warianty && !auto;
  if (k === 'warianty') return `<div class="karta blok"><div class="nz">Warianty i koszty</div><div class="op">Technologia ścian, ogrzewanie, wentylacja, okna, dach, fotowoltaika – koszt i czas budowy, koszty użytkowania, EP i ślad węglowy. Ilości liczone z modelu IFC.</div>
    <div class="st">${auto ? 'Włączone – ilości liczą się same z każdego nowego eksportu IFC.' : reczne ? 'Przygotowane ręcznie (dane projektu w repozytorium).' : p.ifc ? 'Wyłączone.' : 'Potrzebny model z eksportu IFC (000_IFC_EXP).'}</div>
    <div class="row" style="margin-top:10px">${p.warianty ? `<a class="btn" href="${baza}/warianty">Pokaż warianty</a>` : ''}${auto ? '<button class="btn ghost" data-war="wylacz">Wyłącz</button>' : !p.warianty && p.ifc ? '<button class="btn" data-war="start" data-cel="warianty">Oblicz warianty i koszty</button>' : ''}</div><div class="sm mut anMsg" data-msg="warianty"></div></div>`;
  return `<div class="karta blok"><div class="nz">Przedmiar i kosztorys</div><div class="op">Przedmiar robót z modelu i kosztorys szacunkowy wg cennika robót dla wybranego wariantu – 18 działów, PDF i CSV.</div>
    <div class="st">${p.warianty ? 'Gotowy – liczony na żądanie dla wybranego wariantu.' : 'Liczy się z wariantów i kosztów projektu.'}</div>
    <div class="row" style="margin-top:10px">${p.warianty ? `<a class="btn" href="${baza}/kosztorys">Otwórz przedmiar i kosztorys</a>` : p.ifc ? '<button class="btn" data-war="start" data-cel="kosztorys">Oblicz warianty, potem przedmiar</button>' : ''}</div><div class="sm mut anMsg" data-msg="kosztorys"></div></div>`;
}
function podepnijAnalizy(p) {
  const baza = `#/projekt/${encodeURIComponent(p.numer)}`, wszystkie = () => document.querySelectorAll('[data-kon],[data-war]');
  const idz = h => { if (location.hash === h) trasa(); else location.hash = h; };
  const msg = (b, t) => { const m = b.closest('.karta').querySelector('.anMsg'); if (m) m.textContent = t; };
  const wyslij = async (b, body, ok) => {
    wszystkie().forEach(x => x.disabled = true);
    try { const r = await fetch('/api/dane', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dostep': xDostep() }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw new Error(j.blad || 'Błąd'); await wczytajListe(); wczytaj.nr = null; ok(j); }
    catch (e) { msg(b, e.message); wszystkie().forEach(x => x.disabled = false); }
  };
  document.querySelectorAll('[data-kon]').forEach(b => b.onclick = () => { msg(b, b.dataset.kon === 'wylacz' ? 'Wyłączam…' : 'Liczę… (do kilkunastu sekund)');
    wyslij(b, { akcja: 'konstrukcja', numer: p.numer, wlacz: b.dataset.kon !== 'wylacz' }, j => { if (j.wlaczona) idz(`${baza}/konstrukcja/obliczenia`); else trasa(); }); });
  document.querySelectorAll('[data-war]').forEach(b => b.onclick = () => { msg(b, b.dataset.war === 'wylacz' ? 'Wyłączam…' : 'Liczę ilości z modelu…');
    wyslij(b, { akcja: 'warianty', numer: p.numer, wlacz: b.dataset.war !== 'wylacz' }, j => { if (j.wlaczone) idz(`${baza}/${b.dataset.cel || 'warianty'}`); else trasa(); }); });
}
function startAnalizy(p, k) {
  zamknieta(`<div id="pChipy"></div><h2>${esc(p.numer)} ${esc(p.nazwa)} – ${esc(ANALIZY[k])}</h2><p class="lead">Ta analiza nie jest jeszcze liczona dla projektu. Uruchom ją przyciskiem – potem liczy się sama z każdego nowego eksportu IFC.</p><div class="karty">${kartaAnalizy(p, k)}</div>`);
  chipyProjektu('pChipy', p, k); podepnijAnalizy(p);
}
const tysZl = v => Math.round(v / 1000).toLocaleString('pl-PL') + ' tys. zł';

async function rysujStart() {
  const demo = lista.find(p => p.dostep === 'demo' && p.warianty) || lista.find(p => p.warianty);
  const el = document.getElementById('stLiczby');
  if (demo && el.dataset.gotowe !== demo.numer) try {
    const D = await dane(demo.warianty), par = { gaz_dostepny: 1, ...D.parametry };
    const P = oblicz(D, D.projekt, par, 0), B = najtaniej(D, par, 0, 'kN'), M = oblicz(D, D.presety['Tradycyjny murowany'] || D.projekt, par, 0);
    el.innerHTML = `<div><b>−${tysZl(P.kN - B.W.kN)}</b><span>różnica kosztu budowy i użytkowania przez ${par.lata} lat między pierwszą wersją domu przykładowego a najtańszym wariantem spełniającym WT 2021</span></div>
      <div><b>EP ${Math.round(P.EP)} → ${Math.round(B.W.EP)}</b><span>energia pierwotna w kWh/(m²·rok): pierwsza wersja nie spełnia WT 2021 (max 70), wariant spełnia</span></div>
      <div><b>${Math.round(P.tyg)} / ${Math.round(M.tyg)} tygodni</b><span>czas budowy do stanu deweloperskiego: prefabrykacja drewniana / technologia murowana</span></div>
      <small>Dom przykładowy: parterowy, ${Math.round(P.Af)} m² powierzchni ogrzewanej. Wartości z kalkulatora.</small>`;
    el.dataset.gotowe = demo.numer;
    animacja(D, par, B.sel);
  } catch { el.innerHTML = ''; }
  const adm = document.getElementById('stAdm');
  if (!adminWidoczny()) { adm.innerHTML = ''; return; }
  const wlasne = lista.filter(p => p.dostep === 'admin');
  adm.innerHTML = `<details class="card adm"${jestAdmin ? '' : ' open'}><summary><b>Dostęp</b> <span class="sm" style="font-weight:400">· widzi tylko administrator</span> <span class="sm mut">${jestAdmin ? 'zalogowany – pełny dostęp' : 'niezalogowany'}</span></summary>
    ${jestAdmin ? `<div class="f"><label>Projekt<select id="admProj">${wlasne.map(p => `<option value="${esc(p.numer)}">${esc(p.numer)} · ${esc(p.nazwa)}</option>`).join('')}</select></label>
      <button class="btn" id="admLink">Utwórz link dla klienta</button><button class="btn ghost" id="admWyl">Wyloguj</button></div>`
    : `<div class="f"><label>Hasło administratora (to samo co w Działce z Architektem)<input type="password" id="admH" autocomplete="current-password"></label><button class="btn" id="admLog">Zaloguj</button></div>`}
    <div class="wynik" id="admInfo"></div></details>`;
  const info = document.getElementById('admInfo');
  document.getElementById('admLog')?.addEventListener('click', async () => {
    try { const r = await fetch('/api/dane', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ haslo: document.getElementById('admH').value }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.blad || 'Błąd logowania');
      dostep.ADMIN = j.k; zapiszDostep(); try { localStorage.setItem('pza-admin', '1'); } catch { } await wczytajListe(); trasa(); }
    catch (e) { info.textContent = e.message; } });
  document.getElementById('admWyl')?.addEventListener('click', async () => { delete dostep.ADMIN; zapiszDostep(); await wczytajListe(); trasa(); });
  document.getElementById('admLink')?.addEventListener('click', async () => {
    const nr = document.getElementById('admProj').value;
    try { const r = await fetch('/api/dane?link=' + encodeURIComponent(nr), { headers: { 'x-dostep': xDostep() } }); const j = await r.json(); if (!r.ok) throw new Error(j.blad);
      const u = `${location.origin}/?p=${encodeURIComponent(j.numer)}&k=${encodeURIComponent(j.k)}`;
      info.innerHTML = `Link dla klienta (tylko projekt ${esc(nr)}): <a href="${esc(u)}">${esc(u)}</a> <button type="button" class="btn ghost sm" id="admKop">Kopiuj</button>`;
      document.getElementById('admKop').onclick = () => navigator.clipboard?.writeText(u).then(() => { document.getElementById('admKop').textContent = 'Skopiowano'; }); }
    catch (e) { info.textContent = 'Nie utworzono linku: ' + e.message; } });
}
// ---------- przedmiar i kosztorys: liczone dopiero po kliknięciu ----------
// ---------- cennik robót: edycja przez administratora (zapis na serwerze, bez zmiany kodu) ----------
async function edytujCennik(el) {
  el.innerHTML = '<p class="mut sm">Wczytuję cennik…</p>';
  let C = await dane('data/cennik.json'); C = C.map(c => ({ ...c }));
  const kat = [...new Set(C.map(c => c.kat))].sort();
  let filtr = '', zmienione = false; const otwarte = new Set();
  const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
  const rysuj = () => {
    const f = filtr.toLowerCase(), wiersze = C.map((c, i) => [c, i]).filter(([c]) => (!f ? otwarte.has(c.kat) : (c.nazwa + ' ' + c.kat + ' ' + (c.uw || '')).toLowerCase().includes(f)) || !f)
      .sort((a, b) => a[0].kat.localeCompare(b[0].kat) || a[1] - b[1]);
    el.innerHTML = `<div class="row cnPas"><input class="cnSzuk" placeholder="Szukaj pozycji…" value="${esc(filtr)}">
      <label class="sm">Dodaj w <select class="cnKat">${kat.map(k => `<option>${esc(k)}</option>`).join('')}</select></label><button class="btn ghost" data-cn="dodaj">+ Pozycja</button>
      <button class="btn" data-cn="zapisz"${zmienione ? '' : ' disabled'}>Zapisz cennik</button><button class="btn ghost" data-cn="baza">Przywróć cennik bazowy</button><span class="sm mut cnMsg">${C._zmieniono ? 'Zapisany ' + esc(new Date(C._zmieniono).toLocaleString('pl-PL')) : ''}</span></div>
      <div class="scroll"><table class="obc cnT"><thead><tr><th>Pozycja</th><th>j.</th><th>Materiał</th><th>Robocizna</th><th>Razem</th><th>Uwagi</th><th></th></tr></thead><tbody>
      ${(() => { let ost = ''; return wiersze.map(([c, i]) => (c.kat !== ost ? `<tr class="cnKatW" data-kat="${esc(c.kat)}"><td colspan="7">${f ? '' : otwarte.has(c.kat) ? '▾ ' : '▸ '}${esc(ost = c.kat)} <span class="mut">(${C.filter(x => x.kat === c.kat).length})</span></td></tr>` : '') +
        (!f && !otwarte.has(c.kat) ? '' : `<tr data-i="${i}"><td><input data-f="nazwa" value="${esc(c.nazwa)}"></td><td><input data-f="j" value="${esc(c.j)}" class="cnJ"></td>
        <td><input data-f="mat" type="number" step="1" value="${c.mat}"></td><td><input data-f="rob" type="number" step="1" value="${c.rob}"></td>
        <td class="cnRaz">${zl((+c.mat || 0) + (+c.rob || 0))}</td><td><input data-f="uw" value="${esc(c.uw || '')}"></td><td><button class="cnUs" title="Usuń pozycję">×</button></td></tr>`)).join(''); })()}
      </tbody></table></div><p class="sm mut">Zmiana nazwy pozycji może odłączyć ją od porównań konstrukcji (szukają m.in. „monolityczny gr”, „gęstożebrowy”, „Filigran”, „Strop Smart”, „Strop kanałowy”, „Strop Rector”, „pustaków ceramicznych”, „silikatowe”, „betonu komórkowego”, „Wieńce żelbetowe”, „Konstrukcje stalowe”, „L19”, „Więźba dachowa”) – ceny zmieniaj śmiało.</p>`;
    el.querySelector('.cnSzuk').oninput = e => { filtr = e.target.value; const p = e.target.selectionStart; rysuj(); const s = el.querySelector('.cnSzuk'); s.focus(); s.setSelectionRange(p, p); };
    el.querySelectorAll('tr[data-i] input').forEach(inp => inp.oninput = () => {
      const tr = inp.closest('tr'), c = C[+tr.dataset.i]; c[inp.dataset.f] = inp.type === 'number' ? +inp.value : inp.value;
      tr.querySelector('.cnRaz').textContent = zl((+c.mat || 0) + (+c.rob || 0));
      if (!zmienione) { zmienione = true; el.querySelector('[data-cn=zapisz]').disabled = false; }
    });
    el.querySelectorAll('.cnKatW').forEach(t => t.onclick = () => { const k = t.dataset.kat; otwarte.has(k) ? otwarte.delete(k) : otwarte.add(k); rysuj(); });
    el.querySelectorAll('.cnUs').forEach(b => b.onclick = () => { C.splice(+b.closest('tr').dataset.i, 1); zmienione = true; rysuj(); });
    el.querySelector('[data-cn=dodaj]').onclick = () => { const k = el.querySelector('.cnKat').value, i = C.map(c => c.kat).lastIndexOf(k) + 1;
      C.splice(i, 0, { kat: k, nazwa: 'Nowa pozycja', j: 'm2', mat: 0, rob: 0, uw: '' }); zmienione = true; filtr = ''; otwarte.add(k); rysuj(); };
    const wyslij = async body => {
      const m = el.querySelector('.cnMsg'); m.textContent = 'Zapisuję…';
      try { const r = await fetch('/api/dane', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dostep': xDostep() }, body: JSON.stringify({ akcja: 'cennik', ...body }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.blad || 'Błąd'); return j; } catch (e) { m.textContent = e.message; return null; }
    };
    el.querySelector('[data-cn=zapisz]').onclick = async () => { const j = await wyslij({ cennik: C }); if (j) { zmienione = false; C._zmieniono = j.zmieniono; rysuj(); } };
    el.querySelector('[data-cn=baza]').onclick = async () => { if (await wyslij({ reset: true })) edytujCennik(el); };
  };
  rysuj();
}
function rysujKosztorys(proj, jeden = false) {
  if (!proj.length) { zamknieta('<h2>Przedmiar i kosztorys</h2><p class="mut">Brak projektu z przygotowanym modelem i wariantami.</p>'); return; }
  const p0 = proj.find(p => p.numer === aktNr) || proj[0];
  zamknieta(`${jeden ? '<div id="pChipy"></div>' : ''}<h2>${jeden ? `${esc(p0.numer)} ${esc(p0.nazwa)} – przedmiar i kosztorys` : 'Przedmiar i kosztorys szacunkowy'}</h2>
    <p class="lead">Przedmiar robót z modelu BIM i kosztorys wg cennika robót dla wybranego wariantu. Liczony na żądanie.</p>
    <div class="card"><div class="row" style="align-items:flex-end;gap:12px">
      <label class="ks-pole"${jeden ? ' style="display:none"' : ''}>Projekt<select id="ksProj">${proj.map(p => `<option value="${esc(p.numer)}"${p === p0 ? ' selected' : ''}>${esc(p.numer)} · ${esc(p.nazwa)}</option>`).join('')}</select></label>
      <label class="ks-pole">Wariant<select id="ksWar"></select></label>
      <button class="btn" id="ksLicz">Policz przedmiar i kosztorys</button></div></div>
    <div id="ksWynik"></div>
    <div class="card cn"><div class="row" style="align-items:center;gap:12px"><b>Cennik robót</b><span class="sm mut">ceny netto (materiał + robocizna), z nich liczą się kosztorys i porównania konstrukcji</span><button class="btn ghost" id="cnOtworz">Edytuj ceny</button></div><div id="cnTab"></div></div>`);
  document.getElementById('cnOtworz').onclick = () => edytujCennik(document.getElementById('cnTab'));
  if (jeden) chipyProjektu('pChipy', p0, 'kosztorys');
  const sp = document.getElementById('ksProj'), sw = document.getElementById('ksWar');
  let D = null;
  const warianty = async () => {
    const p = proj.find(x => x.numer === sp.value); ustawAkt(p.numer);
    D = await dane(p.warianty);
    let st = null; try { st = JSON.parse(localStorage.getItem('pza-war-' + p.numer) || 'null'); } catch { }
    const par = { gaz_dostepny: 1, ...D.parametry, ...(st?.par || {}) };
    const op = [['Projekt', D.projekt]];
    if (st?.sel) op.push(['Bieżący w kalkulatorze', { ...D.projekt, ...st.sel }]);
    const nb = najtaniej(D, par, 0, 'INW'), nk = najtaniej(D, par, 0, 'kN');
    if (nb) op.push(['Najtańszy w budowie', nb.sel]); if (nk) op.push([`Najtańszy po ${par.lata} latach`, nk.sel]);
    for (const z of st?.zapisane || []) op.push([z.nazwa, z.sel]);
    for (const [n, s] of Object.entries(D.presety)) if (!op.some(o => o[0] === n)) op.push([n, s]);
    sw.innerHTML = op.map(([n], i) => `<option value="${i}">${esc(n)}</option>`).join('');
    sw._op = op; sw._par = par; document.getElementById('ksWynik').innerHTML = '';
  };
  sp.onchange = warianty; sw.onchange = () => { document.getElementById('ksWynik').innerHTML = ''; };
  warianty();
  document.getElementById('ksLicz').onclick = async () => {
    const out = document.getElementById('ksWynik'); out.innerHTML = '<p class="mut">Liczę…</p>';
    try {
      const p = proj.find(x => x.numer === sp.value), [nazwaW, sel] = sw._op[+sw.value];
      const [M, C] = await Promise.all([dane(p.branze.architektura.model), dane('data/cennik.json')]);
      const K = przedmiar(D, M, sel, sw._par, C);
      const zl2 = v => (+v).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' zł';
      const il = v => (+v).toLocaleString('pl-PL', { maximumFractionDigits: 2 });
      let lp = 0;
      out.innerHTML = `<div class="ks-sum">
          <div><span>Wartość netto</span><b>${zl2(K.netto)}</b></div><div><span>VAT 8%</span><b>${zl2(K.vat)}</b></div>
          <div><span>Wartość brutto</span><b>${zl2(K.brutto)}</b></div><div><span>Netto na m² pow. użytkowej</span><b>${zl2(K.netto / K.Af)}</b><em>${il(K.Af)} m²</em></div></div>
        <p class="sm mut">${esc(p.nazwa)} · wariant: ${esc(nazwaW)} · ${K.poz.length} pozycji · ceny netto wg cennika robót 2026 (materiał + robocizna). VAT 8% – budownictwo mieszkaniowe do 300 m² pow. użytkowej. Bez przyłączy do sieci, formalności i projektu. Pozycje oznaczone „założenie” do potwierdzenia ofertą.</p>
        <div class="row" style="margin:6px 0 10px"><button class="btn sm" id="ksPdf">Zapisz PDF</button><button class="btn ghost sm" id="ksCsv">Pobierz CSV</button><button class="btn ghost sm" onclick="print()">Drukuj</button></div>
        <div class="ks-tab-w"><table class="ks-tab"><thead><tr><th>Lp.</th><th>Opis robót</th><th>Obmiar</th><th>j.m.</th><th>Ilość</th><th>Cena jedn.</th><th>Wartość</th></tr></thead><tbody>
        ${K.dzialy.map(d => { const pz = K.poz.filter(x => x.dzial === d), suma = pz.reduce((s, x) => s + x.wartosc, 0);
          return `<tr class="ks-dz"><td colspan="6">${esc(d)}</td><td>${zl2(suma)}</td></tr>` + pz.map(x => `<tr><td>${++lp}</td><td>${esc(x.nazwa)}${x.zal ? ' <span class="zal">założenie</span>' : ''}${x.uw ? `<div class="ks-uw">${esc(x.uw)}</div>` : ''}</td><td class="ks-ob">${esc(x.obmiar)}</td><td>${esc(x.j)}</td><td>${il(x.ilosc)}</td><td>${zl2(x.cena)}</td><td>${zl2(x.wartosc)}</td></tr>`).join(''); }).join('')}
        <tr class="ks-raz"><td colspan="6">Razem netto</td><td>${zl2(K.netto)}</td></tr></tbody></table></div>`;
      document.getElementById('ksPdf').onclick = async e => {
        const b = e.currentTarget, t0 = b.textContent; b.disabled = true; b.textContent = 'Przygotowuję PDF…';
        try { await kosztorysPdf({ p, nazwaW, sel, D, K, zl2, il }); } catch (er) { alert('Nie udało się zapisać PDF: ' + er.message); }
        b.disabled = false; b.textContent = t0; };
      document.getElementById('ksCsv').onclick = () => {
        const w = [['Lp', 'Dział', 'Opis robót', 'Obmiar', 'j.m.', 'Ilość', 'Materiał', 'Robocizna', 'Cena jedn.', 'Wartość netto']];
        K.poz.forEach((x, i) => w.push([i + 1, x.dzial, x.nazwa + (x.zal ? ' (założenie)' : ''), x.obmiar, x.j, String(x.ilosc).replace('.', ','), x.mat, x.rob, x.cena, String(x.wartosc.toFixed(2)).replace('.', ',')]));
        w.push(['', '', 'Razem netto', '', '', '', '', '', '', K.netto.toFixed(2).replace('.', ',')]);
        const csv = '﻿' + w.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `przedmiar_${p.numer}_${nazwaW.replace(/[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]+/g, '_')}.csv`; a.click(); };
    } catch (e) { out.innerHTML = `<p class="note">Nie udało się policzyć: ${esc(e.message)}</p>`; }
  };
}
// PDF kosztorysu (pdfmake ładowany dopiero przy pierwszym zapisie; krój Roboto z polskimi znakami)
const skrypt = src => new Promise((ok, zle) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => zle(new Error('nie wczytano biblioteki PDF')); document.head.appendChild(s); });
async function kosztorysPdf({ p, nazwaW, sel, D, K, zl2, il }) {
  if (!window.pdfMake?.vfs) { await skrypt('https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js'); await skrypt('https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.js'); }
  const data = new Date().toLocaleDateString('pl-PL'), SZ = '#0b5d63';
  const sklad = Object.entries(D.kategorie).map(([k, c]) => [{ text: c.nazwa || k, color: '#5c5c5c' }, (c.opcje.find(o => o.id === sel[k])?.nazwa || '—')]);
  const wiersze = [[{ text: 'Lp.', style: 'th' }, { text: 'Opis robót', style: 'th' }, { text: 'Obmiar', style: 'th' }, { text: 'j.m.', style: 'th' }, { text: 'Ilość', style: 'th', alignment: 'right' }, { text: 'Cena jedn.', style: 'th', alignment: 'right' }, { text: 'Wartość', style: 'th', alignment: 'right' }]];
  let lp = 0;
  for (const d of K.dzialy) {
    const pz = K.poz.filter(x => x.dzial === d), suma = pz.reduce((s, x) => s + x.wartosc, 0);
    wiersze.push([{ text: d.toUpperCase(), colSpan: 6, bold: true, fillColor: '#f1f3f3' }, {}, {}, {}, {}, {}, { text: zl2(suma), bold: true, alignment: 'right', fillColor: '#f1f3f3' }]);
    for (const x of pz) wiersze.push([String(++lp), { stack: [{ text: [x.nazwa, x.zal ? { text: '  założenie', color: '#b26b00', fontSize: 6.5 } : ''] }, ...(x.uw ? [{ text: x.uw, fontSize: 6.5, color: '#5c5c5c' }] : [])] },
      { text: x.obmiar || '', fontSize: 6.5, color: '#5c5c5c' }, x.j, { text: il(x.ilosc), alignment: 'right' }, { text: zl2(x.cena), alignment: 'right', noWrap: true }, { text: zl2(x.wartosc), alignment: 'right', noWrap: true }]);
  }
  wiersze.push([{ text: 'Razem netto', colSpan: 6, bold: true }, {}, {}, {}, {}, {}, { text: zl2(K.netto), bold: true, alignment: 'right', noWrap: true }]);
  const kafel = (t, v, ciemny) => ({ stack: [{ text: t, fontSize: 7.5, color: ciemny ? '#cfdedf' : '#5c5c5c' }, { text: v, fontSize: 13, bold: true, color: ciemny ? '#fff' : '#111', margin: [0, 2, 0, 0] }], fillColor: ciemny ? SZ : '#f5f5f5', margin: [8, 6, 8, 6] });
  const dd = {
    pageSize: 'A4', pageMargins: [36, 42, 36, 46], defaultStyle: { font: 'Roboto', fontSize: 8, lineHeight: 1.15 },
    styles: { th: { bold: true, color: '#5c5c5c', fontSize: 7.5 }, h: { fontSize: 18, bold: true, margin: [0, 0, 0, 2] } },
    footer: (n, N) => ({ columns: [{ text: `${p.numer} ${p.nazwa} · wariant: ${nazwaW} · ${data}`, fontSize: 7, color: '#888' }, { text: `TGARCHITEKT · strona ${n} z ${N}`, fontSize: 7, color: '#888', alignment: 'right' }], margin: [36, 14, 36, 0] }),
    content: [
      { text: 'PRZEDMIAR I KOSZTORYS SZACUNKOWY', style: 'h' },
      { text: [{ text: `${p.numer} ${p.nazwa}`, bold: true }, p.temat ? ` · ${p.temat}` : '', ` · wariant: ${nazwaW} · ${data}`], margin: [0, 0, 0, 10] },
      { table: { widths: ['*', '*', '*', '*'], body: [[kafel('Wartość netto', zl2(K.netto)), kafel('VAT 8%', zl2(K.vat)), kafel('Wartość brutto', zl2(K.brutto), true), kafel(`Netto na m² (${il(K.Af)} m² pow. użytk.)`, zl2(K.netto / K.Af))]] }, layout: { hLineWidth: () => 0, vLineWidth: () => 4, vLineColor: () => '#fff' }, margin: [0, 0, 0, 10] },
      { text: 'Skład wariantu', bold: true, margin: [0, 0, 0, 4] },
      { table: { widths: [150, '*'], body: sklad }, layout: 'noBorders', fontSize: 7.5, margin: [0, 0, 0, 10] },
      { table: { headerRows: 1, dontBreakRows: true, widths: [16, '*', 120, 24, 38, 58, 64], body: wiersze },
        layout: { hLineWidth: (i, n) => i === 1 || i === n.table.body.length - 1 ? 0.8 : 0.3, vLineWidth: () => 0, hLineColor: (i, n) => i === 1 || i === n.table.body.length - 1 ? '#111' : '#dedede', paddingTop: () => 3, paddingBottom: () => 3 } },
      { text: 'Kosztorys szacunkowy: przedmiar z modelu BIM projektu, ceny netto wg cennika robót 2026 (materiał + robocizna). VAT 8% – budownictwo mieszkaniowe do 300 m² pow. użytkowej. Bez przyłączy do sieci, formalności i projektu. Pozycje oznaczone „założenie” do potwierdzenia ofertą wykonawcy.', fontSize: 7, color: '#5c5c5c', margin: [0, 10, 0, 0] },
    ],
  };
  const plik = `kosztorys_${p.numer}_${nazwaW}`.replace(/[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]+/g, '_') + '.pdf';
  await new Promise(ok => pdfMake.createPdf(dd).download(plik, ok));
}
// „film” na Starcie: kalkulator domu przykładowego przełącza kolejne decyzje, kwoty i EP przeliczają się na żywo
let animTimer = null;
function animacja(D, par, najlepszy) {
  const ek = document.getElementById('stEkran'), cap = document.getElementById('stFilmT');
  if (!ek) return;
  const K = D.kategorie, P = D.projekt;
  const kroki = [
    [P, 'Pierwsza wersja: prefabrykacja drewniana, pompa ciepła, rekuperacja'],
    [{ ...P, pv: 'PV3' }, 'Dodana fotowoltaika 3 kWp – rachunki i EP w dół, dopłata zwraca się w kilka lat'],
    [{ ...P, sciany_zew: 'SZ_MAX188_EPS_T', pv: 'PV3' }, 'Ściany murowane zamiast prefabrykacji – podobny koszt, budowa o kilka tygodni dłuższa'],
    [{ ...P, sciany_zew: 'SZ_MAX188_EPS_T', ogrzewanie: 'GAZ', wentylacja: 'GRAW' }, 'Kocioł gazowy i wentylacja grawitacyjna z kominem – taniej w budowie, EP ponad limit'],
    [najlepszy, 'Najtańszy wariant po 30 latach spełniający WT 2021'],
  ];
  const WIERSZE = [['sciany_zew', 'Ściany'], ['ogrzewanie', 'Ogrzewanie'], ['wentylacja', 'Wentylacja'], ['pv', 'Fotowoltaika']];
  const nazwa = (k, id) => (K[k].opcje.find(x => x.id === id)?.nazwa || '').replace(/ \(projekt.*\)/, '');
  ek.innerHTML = `<div class="film-wyb">${WIERSZE.map(([k, n]) => `<div data-k="${k}"><span>${n}</span><b></b></div>`).join('')}</div>
    <div class="film-kafle"><div><span>Budowa</span><b data-v="INW"></b></div><div><span>Użytkowanie / rok</span><b data-v="rocznie"></b></div>
    <div><span>Razem po ${par.lata} latach</span><b data-v="kN"></b></div><div data-ep><span>Energia pierwotna EP</span><b data-v="EP"></b></div></div>
    <div class="film-krok"></div>`;
  const fmt = { INW: v => Math.round(v).toLocaleString('pl-PL') + ' zł', rocznie: v => Math.round(v).toLocaleString('pl-PL') + ' zł', kN: v => Math.round(v).toLocaleString('pl-PL') + ' zł', EP: v => Math.round(v) + ' / 70' };
  let stare = null, i = 0;
  const pokazKrok = () => {
    if (!document.body.contains(ek)) { clearInterval(animTimer); return; }
    const [sel, opis] = kroki[i], W = oblicz(D, sel, par, 0);
    for (const [k] of WIERSZE) { const r = ek.querySelector(`[data-k="${k}"]`), b = r.querySelector('b'), t = nazwa(k, sel[k]);
      if (b.textContent !== t) { b.textContent = t; if (stare) { r.classList.remove('zm'); void r.offsetWidth; r.classList.add('zm'); } } }
    for (const k of Object.keys(fmt)) {
      const b = ek.querySelector(`[data-v="${k}"]`), od = stare ? stare[k] : W[k], do_ = W[k], t0 = performance.now();
      const krok = t => { const f = Math.min(1, (t - t0) / 900), v = od + (do_ - od) * (1 - (1 - f) ** 3); b.textContent = fmt[k](v); if (f < 1) requestAnimationFrame(krok); };
      requestAnimationFrame(krok);
    }
    ek.querySelector('[data-ep]').className = W.EP <= 70 ? 'ok' : 'zle';
    ek.querySelector('.film-krok').innerHTML = kroki.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
    cap.textContent = opis; stare = W; i = (i + 1) % kroki.length;
  };
  clearInterval(animTimer); pokazKrok();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) animTimer = setInterval(pokazKrok, 3800);
  else ek.onclick = pokazKrok;
}
function zamknieta(html) { pokaz('zamkn'); document.getElementById('zamkn').innerHTML = html; }

// strona startowa: gość = brak administratora i brak projektu z linku (lista ma wtedy tylko dom przykładowy)
// Zakładki u góry widzą wszyscy (decyzja TG 11.12.2026) — na stronie startowej tylko przycisk do kalkulatora.
// Wariant „gość widzi samą stronę startową z wbudowanym domem przykładowym” zostaje w kodzie, wyłączony.
const publiczny = () => false;
const przewin = (id, gladko = true) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: gladko ? 'smooth' : 'auto', block: 'start' }); };
let menuGotowe = false;
function menuSekcji() { // menu sekcji przewija stronę bez zmiany adresu (adres #/… to zakładki)
  if (menuGotowe) return; menuGotowe = true;
  const st = document.getElementById('start');
  st.querySelectorAll('[data-do]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.do === 'lpGora') window.scrollTo({ top: 0, behavior: 'smooth' }); else { if (a.dataset.do === 'prywatnosc') document.getElementById('prywatnosc').open = true; przewin(a.dataset.do); } });
  formularzKontaktu();
  const linki = [...st.querySelectorAll('.lpNav a')], sek = linki.map(a => document.getElementById(a.dataset.do)).filter(Boolean);
  addEventListener('scroll', () => { if (st.hidden) return; const y = innerHeight * .35; let akt = ''; for (const s of sek) if (s.getBoundingClientRect().top < y) akt = s.id; linki.forEach(a => a.classList.toggle('on', a.dataset.do === akt)); }, { passive: true });
}
// formularz kontaktowy na dole strony startowej — to samo zgłoszenie co na wspolpraca.zarchitektem.pl (/api/zgloszenie)
function formularzKontaktu() {
  const $ = id => document.getElementById(id), f = $('wsForm'), info = $('fInfo'), btn = $('fWyslij'); if (!f) return;
  const t0 = Date.now();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const imie = $('fImie').value.trim(), email = $('fEmail').value.trim();
    const bledy = [[!imie, 'fImie'], [!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'fEmail']];
    bledy.forEach(([b, id]) => $(id).classList.toggle('zle', b));
    if (bledy.some(([b]) => b)) { info.className = 'sm zle'; info.textContent = 'Uzupełnij imię i poprawny e-mail.'; return; }
    if (!$('fZgoda').checked) { info.className = 'sm zle'; info.textContent = 'Zaznacz zgodę na kontakt.'; return; }
    btn.disabled = true; info.className = 'sm'; info.textContent = 'Wysyłam…';
    try {
      const r = await fetch('/api/zgloszenie', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        imie, email, telefon: $('fTel').value.trim(), temat: $('fTemat').value, wiadomosc: $('fWiad').value.trim(), www: $('fWww').value,
        ms: Date.now() - t0, zrodlo: location.hostname + location.search }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).blad || 'Błąd ' + r.status);
      f.innerHTML = `<div class="ws-dzieki"><b>Dziękuję, ${esc(imie)}</b>Wiadomość dotarła. Odpowiem na adres ${esc(email)} w ciągu dwóch dni roboczych.</div>`;
      try { window.gtag?.('event', 'generate_lead'); (window.dataLayer ||= []).push({ event: 'zgloszenie_wspolpraca' }); } catch {}
    } catch (err) {
      btn.disabled = false; info.className = 'sm zle';
      info.textContent = 'Nie udało się wysłać (' + err.message + '). Napisz bezpośrednio: tgarchitekt@gmail.com';
    }
  });
}
async function trasa() {
  let h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const czesci = h.split('/');
  // dawne adresy: #/pab|pt/…, #numer[/branza[/opis]], #/branza[/opis] → #/projekt/numer/branza[/pab|pt]
  if (czesci[0] === 'pab' || czesci[0] === 'pt') { const [et, n2, b2, p2] = czesci; location.replace(['#/projekt', n2, b2, p2 === 'opis' ? et : p2].filter(Boolean).map((x, i) => i ? encodeURIComponent(x) : x).join('/')); return; }
  if (h && !ZAKLADKI.some(([id]) => czesci[0] === id)) {
    if (BR[czesci[0]]) { location.replace(`#/projekt/${encodeURIComponent(projekt()?.numer || '')}/${czesci[0]}${czesci[1] === 'opis' ? '/pt' : ''}`); return; }
    const [nr, br, pod] = czesci;
    if (lista.some(p => p.numer === nr)) ustawAkt(nr);
    location.replace(br && BR[br] ? `#/projekt/${encodeURIComponent(nr)}/${br}${pod === 'opis' ? '/pt' : ''}` : '#/warianty'); return;
  }
  const pub = publiczny(), [zak0 = 'start', nr, br, pod] = h ? czesci : ['start'];
  // gość bez dostępu: tylko strona startowa z wbudowanym domem przykładowym; zakładki — administrator i klienci z linkiem
  const zak = pub ? 'start' : zak0;
  document.body.classList.toggle('pub', pub); document.body.classList.toggle('naStarcie', zak === 'start');
  rysujZakladki(zak); zabarw(null);
  const ws = document.getElementById('widokSek'), slot = document.getElementById('stKalk');
  if (!pub && ws.parentNode === slot) document.getElementById('part').appendChild(ws); // kalkulator wraca na swoje miejsce w zakładce
  controls.enableZoom = !pub; // na stronie startowej kółko myszy przewija stronę
  const widok = document.getElementById('widok'), pp = document.getElementById('powiazanie');
  pp.innerHTML = '';
  const pokazWarianty = async (p, naglowek, naStarcie = false) => {
    if (!naStarcie) pokaz('widokSek'); widok.className = 'sym war';
    document.getElementById('wkNaglowek').innerHTML = naglowek;
    resize();
    await wczytaj({ ...p.branze.architektura, numer: p.numer, nazwa: p.nazwa, technologia: p.technologia, klucz: p.numer + '/architektura' }); resize();
    if (!petlaStart) { petlaStart = true; petla(); }
    const D = await dane(p.warianty);
    ROLE = D.role ? { zew: new Set(D.role.zew), dz: new Set(D.role.dz), dach: new Set(D.role.dach) } : null;
    if (D.automat && p.dostep === 'admin') document.getElementById('wkNaglowek').insertAdjacentHTML('beforeend', `<div class="wk-auto sm">Ilości policzone z modelu ${esc(p.ifc?.plik || '')}: obrys ${pl(D.ilosci.obrys_m2, 1)} m², obwód ${pl(D.ilosci.obwod_m, 1)} m, ${D.ilosci.kondygnacje} kond., pow. ogrzewana ${pl(D.ilosci.A_f_projekt_m2, 1)} m², okna ${D.ilosci.okna.length}, dach ${pl(D.ilosci.A_dach_m2, 1)} m². Kalkulator liczy na prostokącie o tym samym polu i obwodzie.${(D.uwagi || []).map(u => `<div class="zal">⚠ ${esc(u)}</div>`).join('')}</div>`);
    panelWarianty(document.getElementById('wkPanel'), D, { nr: p.numer, phi: powZapisane(p.numer)?.phi ?? 0, demo: p.dostep === 'demo', onZmiana: (W, sel) => zabarw(W, sel) });
  };
  if (zak === 'start') {
    pokaz('start'); rysujStart(); menuSekcji();
    if (pub) {
      const demo = lista.find(x => x.dostep === 'demo' && x.warianty && x.branze?.architektura?.model);
      if (!demo) { slot.innerHTML = '<p class="mut">Dom przykładowy jest chwilowo niedostępny.</p>'; }
      else { if (ws.parentNode !== slot) slot.appendChild(ws); ws.hidden = false; document.getElementById('mChipy').innerHTML = ''; await pokazWarianty(demo, '', true); }
    } else slot.innerHTML = `<div class="lpCta"><a class="btn" href="#/warianty">Otwórz kalkulator →</a></div>`;
    if (zak0 === 'warianty' && pub) setTimeout(() => przewin('kalkulator', false), 60);
    return;
  }
  if (zak === 'warianty') {
    const p = projekt();
    if (!p || !p.warianty || !p.branze?.architektura?.model) { zamknieta(`<h2>Warianty i koszty</h2><p class="mut">Dla tego projektu warianty nie są jeszcze przygotowane.</p>`); return; }
    document.getElementById('mChipy').innerHTML = '';
    await pokazWarianty(p, `<div class="wk-naglowek"><b>${esc(p.nazwa)}</b><span class="mut sm">${esc(p.temat || '')}</span></div>`);
    return;
  }
  // Projekt PAB / Projekt PT / kosztorys – tylko administrator
  if (!jestAdmin) { zamknieta(`<h2>${zak === 'projekt' ? 'Projekt PAB i PT' : 'Przedmiar i kosztorys'}</h2><p class="mut">Zakładka dla administratora – zaloguj się na stronie Start (?admin).</p>`); return; }
  const wlasne = lista.filter(p => p.dostep === 'admin');
  if (zak === 'kosztorys') { rysujKosztorys(wlasne.filter(p => p.warianty)); return; }
  if (!nr) {
    zamknieta(`<h2>Projekt PAB i PT</h2><p class="lead">Projekt architektoniczno-budowlany i projekt techniczny: branże, opisy oraz warianty i koszty.</p><div class="karty">${wlasne.map(p => `<a class="karta" href="#/${zak}/${encodeURIComponent(p.numer)}">
      <div class="nz">${esc(p.numer)} ${esc(p.nazwa)}</div><div class="op">${esc(p.temat || '')}</div><div class="st">${esc([p.miejsce, p.data].filter(Boolean).join(' · '))}</div></a>`).join('') || '<p class="mut">Brak projektów.</p>'}</div>`);
    return;
  }
  const p = wlasne.find(x => x.numer === nr);
  if (!p) { zamknieta(`<h2>Projekt PAB i PT</h2><p class="mut">Nie ma projektu ${esc(nr)}.</p>`); return; }
  ustawAkt(p.numer);
  if (!br) {
    zamknieta(`<div id="pChipy"></div><h2>${esc(p.numer)} ${esc(p.nazwa)}</h2><p class="lead">${esc([p.temat, p.miejsce, p.data].filter(Boolean).join(' · '))}</p>
      <h3 class="anH">Branże</h3><div class="karty">${Object.entries(BR).map(([k, n]) => { const b = p.branze?.[k] || {};
        return `<a class="karta${b.model || b.opis ? '' : ' off'}" href="#/${zak}/${encodeURIComponent(p.numer)}/${k}${b.model ? '' : '/pab'}"><div class="nz">${n}</div><div class="op">${esc(b.status || 'W przygotowaniu')}</div><div class="st">${b.model ? 'model 3D · ' : ''}opis PAB · opis PT</div></a>`; }).join('')}
      </div><h3 class="anH">Analizy i obliczenia</h3><div class="karty">${Object.keys(ANALIZY).map(k => kartaAnalizy(p, k)).join('')}</div>`);
    chipyProjektu('pChipy', p, null); podepnijAnalizy(p);
    return;
  }
  if (br === 'obliczenia') { if (p.branze?.konstrukcja?.obliczenia) location.replace(`#/projekt/${encodeURIComponent(p.numer)}/konstrukcja/obliczenia`); else startAnalizy(p, 'obliczenia'); return; }
  if (br === 'warianty') { if (!p.warianty || !p.branze?.architektura?.model) { startAnalizy(p, 'warianty'); return; } chipyProjektu('mChipy', p, 'warianty'); await pokazWarianty(p, ''); return; }
  if (br === 'kosztorys') { if (!p.warianty) { startAnalizy(p, 'kosztorys'); return; } rysujKosztorys([p], true); return; }
  const b = p.branze?.[br] || {};
  if (pod === 'obliczenia' && b.obliczenia) { await pokazObliczenia(p, b); return; }
  if (ETAPY[pod] || pod === 'opis') { const et = ETAPY[pod] ? pod : 'pt'; chipyProjektu('oChipy', p, br, et); await pokazOpis(p, br, b, et); return; }
  if (!b.model) {
    pokaz('wPrzyg'); chipyProjektu('wChipy', p, br, 'model'); document.getElementById('wTytul').textContent = `${p.nazwa} – ${BR[br]}`;
    return;
  }
  pokaz('widokSek'); widok.className = 'sym'; chipyProjektu('mChipy', p, br, 'model'); document.getElementById('wkNaglowek').innerHTML = '';
  resize();
  await wczytaj({ ...b, numer: p.numer, nazwa: p.nazwa, technologia: p.technologia, klucz: p.numer + '/' + br }); resize();
  if (!petlaStart) { petlaStart = true; petla(); }
  if (br === 'architektura') panelPowiazania(pp, p, () => dane(b.model));
  OBL.W = null;
  if (br === 'konstrukcja' && b.obliczenia) {
    const [W, C] = await Promise.all([dane(b.obliczenia).catch(() => null), dane('data/cennik.json').catch(() => [])]);
    Object.assign(OBL, { W, C, nr: p.numer, sciezka: b.obliczenia }); kolorujWykorzystanie(W);
  }
}
// ---------- obliczenia wstępne konstrukcji: kolory wykorzystania jak w grze z kratownicami ----------
const OBL = { W: null, C: [], nr: '' };          // obliczenia wstępne bieżącego projektu – do klikania w 3D
const STAN = { zielony: [0x16a34a, '< 70%'], zolty: [0xeab308, '70–100%'], czerwony: [0xdc2626, '> 100% – przeciążony'] };
const WIDOK = (() => { try { return JSON.parse(localStorage.getItem('pza-widok-kon')) || {}; } catch { return {}; } })();   // tryb kolorów i przezroczystość – zapamiętane w przeglądarce
function kolorZapasu(w) {                     // gradient: zielony (duży zapas) → żółty (70%) → czerwony (≥ 100%)
  const h = w >= 100 ? 0 : w >= 70 ? 50 - (w - 70) / 30 * 40 : 140 - w / 70 * 90;
  return new THREE.Color().setHSL(h / 360, 0.75, w >= 100 ? 0.45 : 0.42).getHex();
}
function kolorujWykorzystanie(W) {
  if (!W) return;
  const zapas = WIDOK.tryb === 'zapas', przezr = !!WIDOK.przezr;
  const bez = WIDOK.tryb === 'brak';
  for (const m of siatki) {
    const st = W.stany?.[m.userData.id], w = W.wyki?.[m.userData.id], M = m.material;
    m.userData._kol ??= M.color.getHex(); m.userData._mat ??= { transparent: M.transparent, opacity: M.opacity, depthWrite: M.depthWrite };
    if (bez) { M.color.setHex(st && m === wybrany ? STAN[st][0] : m.userData._kol); Object.assign(M, m.userData._mat); }   // kolory wyłączone: model jak w architekturze, kolor tylko klikniętego
    else if (st) {
      m.material.color.setHex(zapas && w != null ? kolorZapasu(w) : STAN[st][0]);
      Object.assign(m.material, przezr ? { transparent: true, opacity: 0.45, depthWrite: false } : { transparent: false, opacity: 1, depthWrite: true });
    } else if (['sciana', 'strop', 'dach', 'okno', 'drzwi', 'wyposazenie', 'pomieszczenie', 'teren', 'inne'].includes(m.userData.kat)) { m.material.transparent = true; m.material.opacity = .18; m.material.depthWrite = false; }
    m.material.needsUpdate = true;
  }
  const leg = bez ? '<span class="mut sm">kolory wyłączone – kolor pokazuje się na klikniętym elemencie</span>' : zapas ? `<span class="grad"><i></i>0% · zapas nośności · 70% · 100%+</span>` : Object.entries(STAN).map(([k, [c, t]]) => `<span><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${t}</span>`).join('');
  const h = document.getElementById('wkNaglowek');
  h.innerHTML = `<div class="legKon">${leg}
    <button class="chip${zapas || bez ? '' : ' on'}" data-tryb="sygnal">sygnalizacja</button><button class="chip${zapas ? ' on' : ''}" data-tryb="zapas">zapasy nośności</button>
    <button class="chip${bez ? ' on' : ''}" data-tryb="brak">bez kolorów</button>
    <button class="chip${przezr ? ' on' : ''}" data-przezr${bez ? ' disabled' : ''}>przezroczyste</button>
    ${jestAdmin ? '<button class="chip" data-prez>tryb prezentacji</button>' : ''}
    <span class="mut sm">kliknij element, żeby zobaczyć jego obliczenia</span></div>`;
  const zapisz = () => { try { localStorage.setItem('pza-widok-kon', JSON.stringify(WIDOK)); } catch { } kolorujWykorzystanie(W); };
  h.querySelectorAll('[data-tryb]').forEach(b => b.onclick = () => { WIDOK.tryb = b.dataset.tryb; zapisz(); });
  h.querySelector('[data-przezr]').onclick = () => { WIDOK.przezr = !WIDOK.przezr; zapisz(); };
  const bp = h.querySelector('[data-prez]'); if (bp) bp.onclick = () => prezentacja(true);
}
// ---------- tryb prezentacji: sam efekt dla klienta (bez liczb, norm, nazw typów i zasad modelowania) + nagrywanie filmu ----------
const PREZ = { on: false, rec: null, c2: null, podpis: 'Konstrukcja sprawdzona już na etapie koncepcji', t0: 0 };
const STAN_SLOWO = { zielony: 'z zapasem', zolty: 'blisko granicy', czerwony: 'do zmiany' };
function rodzajEl(e) {
  const t = (e.typ || '').toLowerCase();
  if (/krokw|krokiew/.test(t)) return 'Krokiew'; if (/nadpro/.test(t)) return 'Nadproże'; if (/wieni/.test(t)) return 'Wieniec';
  return { strop: 'Strop', belka: 'Belka', sciana: 'Ściana', slup: 'Słup', dach: 'Dach', fundament: 'Fundament', schody: 'Schody' }[e.kat] || 'Element';
}
function prezentacja(wl) {
  PREZ.on = wl; document.body.classList.toggle('prez', wl);
  let pas = document.getElementById('prezPas');
  if (wl && !pas) {
    pas = document.createElement('div'); pas.id = 'prezPas';
    pas.innerHTML = `<div class="prezPodpis"><input id="prezTxt" value="${esc(PREZ.podpis)}" aria-label="Podpis filmu"></div>
      <div class="prezLeg">${Object.entries(STAN).map(([k, [c]]) => `<span><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${STAN_SLOWO[k]}</span>`).join('')}</div>
      <div class="prezBtn"><button class="chip" data-p="obrot">obrót</button><button class="chip" data-p="nagraj">nagraj 20 s</button><button class="chip" data-p="koniec">zamknij</button><span class="prezSt sm"></span></div>
      <div id="prezEl" hidden></div>`;
    document.getElementById('scena').appendChild(pas);
    pas.querySelector('#prezTxt').oninput = ev => PREZ.podpis = ev.target.value;
    pas.querySelector('[data-p=obrot]').onclick = ev => { controls.autoRotate = !controls.autoRotate; controls.autoRotateSpeed = 1.2; ev.target.classList.toggle('on', controls.autoRotate); };
    pas.querySelector('[data-p=nagraj]').onclick = () => nagrajFilm(20);
    pas.querySelector('[data-p=koniec]').onclick = () => prezentacja(false);
  }
  if (pas) pas.hidden = !wl;
  if (!wl) { controls.autoRotate = false; pas?.querySelector('[data-p=obrot]')?.classList.remove('on'); }
  tip.hidden = true; resize();
}
function nagrajFilm(sek) {
  const st = document.querySelector('#prezPas .prezSt');
  if (PREZ.rec || !window.MediaRecorder) { if (!window.MediaRecorder) st.textContent = 'Ta przeglądarka nie nagrywa – użyj Chrome.'; return; }
  const src = renderer.domElement, c2 = document.createElement('canvas'); c2.width = src.width; c2.height = src.height; PREZ.c2 = c2;
  const typ = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';
  const rec = new MediaRecorder(c2.captureStream(30), { mimeType: typ, videoBitsPerSecond: 8e6 }), czesci = [];
  rec.ondataavailable = e => e.data.size && czesci.push(e.data);
  rec.onstop = () => { PREZ.rec = null; PREZ.c2 = null; st.textContent = '';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(czesci, { type: typ })); a.download = `prezentacja-konstrukcja.${typ.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); };
  if (!controls.autoRotate) document.querySelector('#prezPas [data-p=obrot]').click();
  PREZ.rec = rec; PREZ.t0 = performance.now(); rec.start(); st.textContent = '● nagrywam…';
  setTimeout(() => rec.state === 'recording' && rec.stop(), sek * 1000);
}
function klatkaFilmu() {                      // kopia klatki 3D + podpis i legenda – bez nazw typów i liczb
  const c2 = PREZ.c2, g = c2.getContext('2d'), W = c2.width, H = c2.height, k = W / 1280;
  g.drawImage(renderer.domElement, 0, 0, W, H);
  const a = Math.min(1, (performance.now() - PREZ.t0) / 800);
  g.globalAlpha = a; g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(0, H - 86 * k, W, 86 * k);
  g.fillStyle = '#111'; g.font = `600 ${30 * k}px Inter, sans-serif`; g.fillText(PREZ.podpis, 36 * k, H - 48 * k);
  g.font = `400 ${18 * k}px Inter, sans-serif`; let x = 36 * k;
  for (const [kl, [c]] of Object.entries(STAN)) { g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect(x, H - 32 * k, 14 * k, 14 * k); g.fillStyle = '#333'; g.fillText(STAN_SLOWO[kl], x + 22 * k, H - 19 * k); x += g.measureText(STAN_SLOWO[kl]).width + 56 * k; }
  g.textAlign = 'right'; g.fillStyle = '#555'; g.fillText('TGARCHITEKT', W - 36 * k, H - 19 * k); g.textAlign = 'left'; g.globalAlpha = 1;
}
const pl = (x, d = 2) => x == null ? '' : Number(x).toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
const plTxt = t => String(t).replace(/(\d)\.(\d)/g, (m, a, b, i, s) => /POZ\.[\d.]*$/.test(s.slice(0, i + 1)) ? m : a + ',' + b);   // przecinek dziesiętny, bez numerów pozycji
async function pokazObliczenia(p, b) {
  pokaz('opisWidok'); chipyProjektu('oChipy', p, 'konstrukcja', 'obliczenia');
  document.getElementById('oTytul').textContent = `${p.nazwa} – obliczenia statyczne wstępne`;
  const t = document.getElementById('oTresc'), lead = document.getElementById('oLead');
  let W; try { W = await dane(b.obliczenia); } catch (e) { lead.textContent = ''; t.innerHTML = `<p class="mut">${esc(e.message)}</p>`; return; }
  const Z = W.zalozenia || {};
  lead.innerHTML = `Model: ${esc(W.zrodlo || '')} · policzono ${esc(new Date(W.data).toLocaleString('pl-PL'))} · śnieg strefa ${esc(Z.strefa_sniegu)}, sk = ${pl(Z.sk)} kN/m² · szerokość zbierania na belki ${pl(Z.szer_zbierania)} m · stal ${esc(Z.stal)}`;
  const leg = `<div class="legKon">${Object.entries(STAN).map(([k, [c, tx]]) => `<span><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${tx}</span>`).join('')} <a class="chip" href="#/projekt/${encodeURIComponent(p.numer)}/konstrukcja">Pokaż kolory w modelu 3D</a></div>`;
  const tab = T => `<div class="lab">Zestawienie obciążeń</div><div class="scroll"><table class="obc"><thead><tr><th>Lp.</th><th>Opis obciążenia</th><th>Obc. char.</th><th>γf</th><th>Obc. obl.</th></tr></thead><tbody>
    ${T.wiersze.map((w, i) => `<tr><td>${i + 1}.</td><td>${esc(plTxt(w.opis))}</td><td>${pl(w.char)}</td><td>${pl(w.gf)}</td><td>${pl(w.obl)}</td></tr>`).join('')}
    <tr class="suma"><td></td><td>Σ</td><td>${pl(T.suma_char)}</td><td>${pl(T.gf_sr)}</td><td>${pl(T.suma_obl)}</td></tr></tbody></table></div>`;
  const sch = S => `<div class="lab">Schemat statyczny</div><svg viewBox="0 0 400 90" class="sch"><g stroke="currentColor" fill="none" stroke-width="1.4">${Array.from({ length: 17 }, (_, i) => 40 + i * 20).map(x => `<line x1="${x}" y1="14" x2="${x}" y2="38"/><polygon points="${x - 4},32 ${x + 4},32 ${x},40" fill="currentColor"/>`).join('')}<line x1="40" y1="14" x2="360" y2="14"/><line x1="40" y1="50" x2="360" y2="50" stroke-width="3"/><polygon points="40,50 32,64 48,64"/><polygon points="360,50 352,64 368,64"/><circle cx="360" cy="68" r="3"/></g><text x="200" y="10" text-anchor="middle" fill="currentColor">qd = ${pl(S.qd)} kN/m</text><text x="200" y="84" text-anchor="middle" fill="currentColor">leff = ${pl(S.leff)} m</text></svg>`;
  const zf = (k, et, jedn, krok = 0.1) => `<label class="sm">${et}<input name="${k}" type="number" step="${krok}" value="${esc(Z[k] ?? '')}"> ${jedn}</label>`;
  const zal = jestAdmin ? `<details class="zalForm"><summary>Założenia projektu – zmień i przelicz</summary><form class="zf">
    <label class="sm">Lokalizacja<input name="lokalizacja" value="${esc(Z.lokalizacja || '')}"></label>
    <label class="sm">Strefa śniegowa<select name="strefa_sniegu">${[1, 2, 3, 4, 5].map(n => `<option${+Z.strefa_sniegu === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    ${zf('wysokosc_npm', 'Wysokość n.p.m.', 'm', 10)}${zf('mi', 'μ dachu', '', 0.1)}${zf('uzytkowe', 'Użytkowe domyślne', 'kN/m²')}
    <label class="sm"><input name="uzytkowe_z_pomieszczen" type="checkbox"${Z.uzytkowe_z_pomieszczen !== false ? ' checked' : ''}> użytkowe wg nazw pomieszczeń nad stropem (garaż, taras, biuro, strych…)</label>
    ${zf('sciany_dzialowe', 'Ścianki działowe', 'kN/m²')}${zf('wykonczenie_stropu', 'Wykończenie stropu', 'kN/m²')}${zf('warstwy_stropodachu', 'Warstwy stropodachu', 'kN/m²')}${zf('warstwy_dachu', 'Pokrycie dachu', 'kN/m²')}${zf('szer_zbierania', 'Szer. zbierania (gdy brak geometrii)', 'm')}
    <div class="row"><button class="btn" type="submit">Zapisz i przelicz</button><span class="st zMsg"></span></div>
    <p class="mut sm">sk liczone ze strefy i wysokości wg PN-EN 1991-1-3 (zał. krajowy). Wartości użytkowe wg PN-EN 1991-1-1: mieszkalne 2,0 · schody 3,0 · biuro 3,0 · balkon/taras 4,0 · garaż 2,5 · strych 1,0 kN/m² – do potwierdzenia z konstruktorem.</p></form></details>` : '';
  const opisK = W.opis?.length ? `<details class="opisK" open><summary>Opis konstrukcji – wstępny (z obliczeń)</summary>${W.opis.map(o => `<h4>${esc(o.tytul)}</h4><p>${esc(plTxt(o.tekst))}</p>`).join('')}</details>` : '';
  t.innerHTML = `<div class="row oblPas"><button class="btn ghost" id="oblPdf">Pobierz PDF</button></div><p class="zastr">${esc(W.zastrzezenie)}</p>${leg}${zal}${opisK}
    ${W.uwagi?.length ? `<div class="poz"><h3>Uwagi</h3><ul>${W.uwagi.map(u => `<li>${esc(plTxt(u))}</li>`).join('')}</ul></div>` : ''}
    ${W.pozycje.map(P => `<h2>${esc(P.nr)} ${esc(P.nazwa)} <span class="mut sm">+${pl(P.poziom)} m</span></h2>` + P.pod.map(q => `
      <div class="poz ${q.stan ? 'st-' + q.stan : ''}"><h3>${esc(q.nr)} ${esc(plTxt(q.nazwa))}${q.wyk != null ? ` <span class="wyk">${q.wyk >= 999 ? 'przekrój za mały' : pl(q.wyk, 0) + '%'}</span>` : ''}</h3>
      ${q.obciazenia ? tab(q.obciazenia) : ''}${q.schemat ? sch(q.schemat) : ''}
      ${q.wyniki?.length ? `<div class="lab">Wyniki i wymiarowanie</div><ul>${q.wyniki.map(x => `<li class="${/ > |za mały|nie spełniony/.test(x) ? 'zle' : ''}">${esc(plTxt(x))}</li>`).join('')}</ul>` : ''}
      <p class="przyj"><b>Przyjęto:</b> ${esc(plTxt(q.przyjeto))}</p>${q.plyta ? `<div class="sysStr" data-nr="${esc(q.nr)}"></div>` : ''}${q.mur ? `<div class="sysStr sysMur" data-nr="${esc(q.nr)}"></div>` : ''}${q.belka ? `<div class="sysStr sysNad" data-nr="${esc(q.nr)}"></div>` : ''}${q.krokiew ? `<div class="sysStr sysKr" data-nr="${esc(q.nr)}"></div>` : ''}</div>`).join('')).join('')}`;
  document.getElementById('oblPdf').onclick = () => { document.body.classList.add('drukObl'); document.querySelectorAll('#oTresc details').forEach(d => d.open = !d.classList.contains('zalForm') && !d.closest('.sysStr')); print(); };
  addEventListener('afterprint', () => document.body.classList.remove('drukObl'), { once: true });
  const fz = t.querySelector('.zf');
  if (fz) fz.onsubmit = async ev => {
    ev.preventDefault(); const f = new FormData(fz), z = Object.fromEntries([...f].filter(([k]) => k !== 'uzytkowe_z_pomieszczen'));
    z.uzytkowe_z_pomieszczen = fz.uzytkowe_z_pomieszczen.checked; const m = fz.querySelector('.zMsg'); m.textContent = 'Liczę…';
    try {
      const r = await fetch('/api/dane', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dostep': xDostep() }, body: JSON.stringify({ akcja: 'zalozenia', numer: p.numer, wlacz: true, zalozenia: z }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.blad || 'Błąd'); await pokazObliczenia(p, b);
    } catch (e) { m.textContent = e.message; }
  };
  const C = await dane('data/cennik.json').catch(() => []);
  const ctxR = nr => ({ W, nr, numer: p.numer, poZmianie: () => pokazObliczenia(p, b) });
  const nadp = Object.fromEntries(W.pozycje.flatMap(P => P.pod).filter(q => q.belka).map(q => [q.nr, q.belka]));
  document.querySelectorAll('.sysNad').forEach(el => porownajNadproza(el, nadp[el.dataset.nr], C, ctxR(el.dataset.nr)));
  const krok = Object.fromEntries(W.pozycje.flatMap(P => P.pod).filter(q => q.krokiew).map(q => [q.nr, q.krokiew]));
  document.querySelectorAll('.sysKr').forEach(el => porownajWiezbe(el, krok[el.dataset.nr], C, ctxR(el.dataset.nr)));
  const plyty = Object.fromEntries(W.pozycje.flatMap(P => P.pod).filter(q => q.plyta).map(q => [q.nr, q.plyta]));
  document.querySelectorAll('.sysStr:not(.sysMur)').forEach(el => porownajStropy(el, plyty[el.dataset.nr], C, ctxR(el.dataset.nr)));
  const mury = Object.fromEntries(W.pozycje.flatMap(P => P.pod).filter(q => q.mur).map(q => [q.nr, q.mur]));
  document.querySelectorAll('.sysMur').forEach(el => porownajSciany(el, mury[el.dataset.nr], C, ctxR(el.dataset.nr)));
}

// ---------- porównanie systemów stropu na żywo (wstępne, do weryfikacji z katalogiem producenta) ----------
const BET = { 'C16/20': [16, 11.4, 1.9], 'C20/25': [20, 13.3, 2.2], 'C25/30': [25, 16.7, 2.6], 'C30/37': [30, 20.0, 2.9], 'C35/45': [35, 23.3, 3.2] };
function plytaZel(t, leff, qd, beton, ciagla, { zebrowa = false } = {}) {
  const [fck, fcd, fctm] = BET[beton] || BET['C25/30'], fyd = 420, d = t - 0.025;
  const M = qd * leff ** 2 / (ciagla ? 10 : 8);
  const mu = Math.min(M / (d * d * fcd * 1000), 0.49), xi = 1 - Math.sqrt(1 - 2 * mu);
  const As = Math.max(xi * d * fcd / fyd * 1e4, Math.max(0.26 * fctm / 500, 0.0013) * d * 1e4);
  const MRd = (() => { const x = As * fyd / (100 * fcd); return As / 1e4 * fyd * 1000 * (d - 0.4 * x / 100); })();
  const rho = As / 1e4 / d, r0 = Math.sqrt(fck) * 1e-3;
  let lim = rho <= r0 ? 11 + 1.5 * Math.sqrt(fck) * r0 / rho + 3.2 * Math.sqrt(fck) * Math.max(0, r0 / rho - 1) ** 1.5 : 11 + 1.5 * Math.sqrt(fck) * r0 / rho;
  lim = Math.min(lim * (ciagla ? 1.3 : 1) * (zebrowa ? 0.8 : 1), 40);
  const ld = leff / d;
  return { M, As, MRd, ld, lim, wyk: Math.max(mu >= 0.49 ? 999 : M / MRd * 100, ld / lim * 100) };
}
const cena = (C, wz) => { const x = C.find(c => wz.test(c.nazwa)); return x ? x.mat + x.rob : null; };
// grubość nośna [m] i ciężar własny [kN/m²]; ceny z cennika robót (netto, materiał + robocizna), kanałowy – założenie
const SYSTEMY = C => [
  { id: 'mono', nazwa: 'Żelbetowy monolityczny', grub: [0.14, 0.16, 0.18, 0.20, 0.22, 0.24, 0.26, 0.28, 0.30], ciez: t => t * 25, zebrowa: false,
    cena: t => (cena(C, /monolityczny gr/i) ?? 360) * (0.65 + 0.35 * t / 0.19), uw: 'cena wg cennika dla 18–20 cm, przeliczona na grubość' },
  { id: 'filigran', nazwa: 'Filigran (płyty + nadbeton)', grub: [0.16, 0.18, 0.20, 0.22, 0.24, 0.26, 0.28], ciez: t => t * 25, zebrowa: false,
    cena: t => (cena(C, /filigran/i) ?? 350) * (0.7 + 0.3 * t / 0.2), uw: 'liczony jak płyta pełna' },
  { id: 'teriva', nazwa: 'Gęstożebrowy (np. Teriva)', grub: [0.24, 0.30, 0.34], ciez: t => ({ 0.24: 2.85, 0.30: 3.45, 0.34: 3.9 })[t] ?? t * 12, zebrowa: true,
    cena: t => (cena(C, /gęstożebrowy/i) ?? 280) * (t > 0.3 ? 1.15 : t > 0.24 ? 1.08 : 1), uw: 'ciężar i nośność orientacyjne – sprawdzić w tablicy producenta' },
  { id: 'hc', nazwa: 'Kanałowy (HC / SP)', grub: [0.15, 0.20, 0.265, 0.32], ciez: t => ({ 0.15: 2.4, 0.2: 2.75, 0.265: 3.7, 0.32: 4.2 })[t] ?? t * 13, hc: true,
    cena: t => (cena(C, /Strop kanałowy/i) ?? 380) * (t > 0.25 ? 1.2 : 1), uw: 'cena wg cennika (z dźwigiem); dobór z tablic producenta, montaż dźwigiem' },
  { id: 'smart', nazwa: 'Smart (panele strunobetonowe 60 cm)', grub: [0.15, 0.20], ciez: t => ({ 0.15: 2.5, 0.2: 3.0 })[t] ?? t * 15,
    lmax: t => ({ 0.15: 8.1, 0.2: 9.3 })[t] ?? t * 46,
    cena: t => (cena(C, /Strop Smart/i) ?? 360) * (t > 0.16 ? 1.1 : 1), uw: 'rozpiętość maks. i ciężar wg danych producenta (np. Konbet 15/60 – 8,1 m, 20/60 – 9,3 m) przy lekkim obciążeniu; bez stemplowania i nadbetonu, montaż HDS ok. 2 h/100 m²; cena wg cennika (15 cm), do potwierdzenia ofertą' },
  { id: 'rector', nazwa: 'Rector (Rectolight – belki sprężone + lekkie pustaki)', grub: [0.16, 0.20, 0.24, 0.28, 0.32], ciez: t => 1.9 + (t - 0.16) * 7.5,
    lmax: t => ({ 0.16: 5.0, 0.2: 6.3, 0.24: 7.4, 0.28: 8.4, 0.32: 9.5 })[t] ?? t * 30,
    cena: t => (cena(C, /Strop Rector/i) ?? 310) * (0.85 + 0.15 * t / 0.2), uw: 'gęstożebrowy z belkami sprężonymi, nadbeton ok. 4 cm, zwykle 0–1 podpora montażowa; rozpiętości i ciężar orientacyjne (system do ok. 10 m) – dobór z tablic Rector; cena wg cennika (20 cm), do potwierdzenia ofertą' },
];
function prefWyk(S, t, leff, qk) {                // systemy prefabrykowane: rozpiętość graniczna z tablic producenta, maleje z obciążeniem
  const lmax = S.lmax(t) * Math.min(1, 3 / Math.max(qk, 1)) ** 0.25;   // tablice podają maks. rozpiętość przy lekkim obciążeniu (~3 kN/m²)
  return leff / lmax * 100;
}
// ---------- porównanie systemów ścian nośnych (warstwa konstrukcyjna) – pasmo 1 m, PN-EN 1996 uproszczone ----------
const MURY = C => [
  { id: 'cer', nazwa: 'Ceramika (pustak, zaprawa M10)', grub: [0.18, 0.25, 0.30, 0.38, 0.44], klasy: [10, 15, 20], ro: 9.5, fk: fb => 0.45 * fb ** 0.7 * 10 ** 0.3,
    cena: (t, fb) => (cena(C, /pustaków ceramicznych/i) ?? 180) * (0.45 + 0.55 * t / 0.25) * (1 + (fb - 15) / 100), rbh: t => 1.2 * (t / 0.25) ** 0.5, uw: 'cena wg cennika dla 25 cm, przeliczona' },
  { id: 'sil', nazwa: 'Silikat (bloki, cienka spoina)', grub: [0.15, 0.18, 0.24], klasy: [15, 20, 25], ro: 18, fk: fb => 0.8 * fb ** 0.85,
    cena: (t, fb) => (cena(C, /silikatowe/i) ?? 165) * (0.45 + 0.55 * t / 0.24) * (1 + (fb - 15) / 100), rbh: t => 0.75 * (t / 0.24) ** 0.5, uw: 'cena wg cennika dla 24 cm, przeliczona' },
  { id: 'bk', nazwa: 'Beton komórkowy (klej)', grub: [0.18, 0.24, 0.30, 0.365], klasy: [3, 4, 5], ro: 6, fk: fb => 0.8 * fb ** 0.85,
    cena: (t, fb) => (cena(C, /betonu komórkowego/i) ?? 165) * (0.45 + 0.55 * t / 0.24) * (1 + (fb - 4) / 20), rbh: t => 0.9 * (t / 0.24) ** 0.5, uw: 'cena wg cennika dla 24 cm, przeliczona' },
  { id: 'zel', nazwa: 'Żelbet monolityczny C25/30', grub: [0.15, 0.18, 0.20, 0.25], klasy: [25], ro: 25, fk: () => 0.85 * 16.7 * 2.2 / 1.0, zel: true,
    cena: t => (cena(C, /Słupy i podciągi/i) ?? 2300) * t * 1.15, rbh: t => 2.6, uw: 'cena wg cennika słupów i podciągów (m³) + deskowanie' },
];
// „Zastosuj”: zamiennik z porównania zapisuje się przy projekcie i wchodzi do obliczeń (do następnego eksportu modelu)
function przyciskZastosuj(el, ctx, klucz, wartosc, zastosowany) {
  if (!jestAdmin || !ctx?.numer || !klucz) return;
  const box = el.querySelector('.sWyn'), bx = document.createElement('div'); bx.className = 'zast';
  bx.innerHTML = `<button class="btn" data-z>Zastosuj w projekcie</button>${zastosowany ? '<button class="btn ghost" data-zc>Cofnij zamiennik</button>' : ''}<span class="sm mut zMsg">${zastosowany ? 'Zamiennik jest zastosowany – ' : ''}zostaje do następnego eksportu modelu</span>`;
  box.appendChild(bx);
  const wyslij = async w => {
    const m = bx.querySelector('.zMsg'); m.textContent = 'Przeliczam projekt…'; bx.querySelectorAll('button').forEach(x => x.disabled = true);
    try {
      const r = await fetch('/api/dane', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dostep': xDostep() }, body: JSON.stringify({ akcja: 'zmiana', numer: ctx.numer, wlacz: true, klucz, wartosc: w }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.blad || 'Błąd');
      await ctx.poZmianie?.(j.wynik);
    } catch (e) { m.textContent = e.message; bx.querySelectorAll('button').forEach(x => x.disabled = false); }
  };
  bx.querySelector('[data-z]').onclick = () => wyslij(wartosc());
  bx.querySelector('[data-zc]')?.addEventListener('click', () => wyslij(null));
}
// podgląd w 3D: kliknięty element dostaje kolor wybranego zamiennika (tylko na ekranie, model się nie zmienia)
function podgladKoloru(ctx, wyk) {
  if (!ctx?.kolory3d || !ctx.zmiana || !ctx.W || OBL.W !== ctx.W || wyk == null) return;   // dopiero po wyborze innego rozwiązania
  const st = wyk > 100 ? 'czerwony' : wyk >= 70 ? 'zolty' : 'zielony', stany = { ...ctx.W.stany }, wyki = { ...ctx.W.wyki };
  for (const i of ctx.ids || []) { stany[i] = st; wyki[i] = Math.min(wyk, 300); }
  kolorujWykorzystanie({ ...ctx.W, stany, wyki });
}
function ctx3d(el, q) {                          // kontekst porównania w panelu elementu 3D: kolor zmienia się po pierwszym wyborze
  const c = { W: OBL.W, kolory3d: true, ids: q.elementy, numer: OBL.nr, poZmianie: async W => {
    OBL.W = W || await dane(OBL.sciezka); const o = wybrany; kolorujWykorzystanie(OBL.W); zaznacz(o); } };
  el?.addEventListener('change', () => c.zmiana = true, true);
  el?.addEventListener('click', e => { if (e.target.closest('[data-cel]')) c.zmiana = true; }, true);
  return c;
}
function porownajSciany(el, M, C, ctx = {}) {
  if (!M) return;
  const sys = MURY(C), kol = w => w > 100 ? 'czerwony' : w >= 70 ? 'zolty' : 'zielony';
  const policz = (S, t, fb) => {
    const N1 = M.N0 + M.Nsl, N2 = N1 + S.ro * t * M.h * 1.35, Nm = (N1 + N2) / 2;
    const fd = S.fk(fb) / 2.2, NR1 = 0.70 * t * fd * 1000, NRm = 0.60 * t * fd * 1000;
    const smukl = 0.75 * M.h / t, waska = t < 0.18, wyk = (smukl > 27 || waska) ? 999 : Math.max(N1 / NR1, Nm / NRm) * 100, koszt = S.cena(t, fb) * M.pow, dni = S.rbh(t) * M.pow / 16;
    return { t, fb, N2, wyk, koszt, dni, waska, co2: co2Mur(S.id, t) * M.pow, nosnosc: Math.max(N1 / NR1, Nm / NRm) * 100 };
  };
  const najlepszy = (S, pole = 't') => S.grub.flatMap(t => S.klasy.map(fb => policz(S, t, fb))).filter(r => r.wyk <= 100).sort((a, b) => (a[pole] - b[pole]) || a.koszt - b.koszt)[0];
  const rysuj = () => {
    const S = sys.find(x => x.id === el.querySelector('.mSys').value), R = policz(S, +el.querySelector('.mGr').value, +el.querySelector('.mKl').value);
    podgladKoloru(ctx, R.wyk);
    el.querySelector('.sWyn').innerHTML = (R.waska ? `<div class="zle sm">Za wąska pod wieniec i oparcie stropu: wieniec 4ø12 + strzemiona ø8 z otuliną 2,5 cm i oparcie stropu (min. ok. 8–10 cm${M.wewn ? ' z każdej strony' : ''}) wymagają ściany min. 18 cm. Sama nośność muru: ${pl(R.nosnosc, 0)}%.</div>` : '') + `<span class="wyk st-${kol(R.wyk)}">${R.wyk > 300 ? '> 300' : pl(R.wyk, 0)}%</span> NEd u podstawy ${pl(R.N2)} kN/m · koszt ok. <b>${Math.round(R.koszt).toLocaleString('pl-PL')} zł</b> netto (${pl(M.pow, 1)} m²) · czas ok. <b>${pl(R.dni, 1)} dnia</b> pracy ekipy 2-osobowej · ślad ok. <b>${tCo2(R.co2)} CO₂e</b><br><span class="mut sm">${esc(S.uw)}; wydajność robót – założenie</span>`;
    przyciskZastosuj(el, ctx, M.klucz, () => ({ sys: S.id, t: R.t, fb: R.fb }), !!M.sys);
    el.querySelector('.sTab').innerHTML = `<table class="obc"><thead><tr><th>System</th><th>Najcieńszy, który przenosi</th><th>Wykorzystanie</th><th>Czas</th><th>Koszt</th><th>CO₂e</th></tr></thead><tbody>${sys.map(X => {
      const ok = najlepszy(X);
      return `<tr class="${X.id === S.id ? 'akt' : ''}"><td>${esc(X.nazwa)}</td><td>${ok ? `${pl(ok.t * 100, 1).replace(',0', '')} cm, ${X.zel ? 'C25/30' : 'fb ' + ok.fb + ' MPa'}` : '<span class="zle">poza zakresem</span>'}</td><td>${ok ? `<span class="wyk st-${kol(ok.wyk)}">${pl(ok.wyk, 0)}%</span>` : '–'}</td><td>${ok ? pl(ok.dni, 1) + ' dnia' : '–'}</td><td>${ok ? Math.round(ok.koszt).toLocaleString('pl-PL') + ' zł' : '–'}</td><td>${ok ? tCo2(ok.co2) : '–'}</td></tr>`; }).join('')}</tbody></table>`;
  };
  el.innerHTML = `<details open><summary>Porównaj system ściany nośnej – na żywo</summary>
    <div class="row sRow"><label class="sm">System <select class="mSys">${sys.map(S => `<option value="${S.id}">${esc(S.nazwa)}</option>`).join('')}</select></label>
    <label class="sm">Grubość <select class="mGr"></select></label><label class="sm">Klasa <select class="mKl"></select></label></div>
    <div class="row sCel"><span class="sm mut">Wybierz za mnie:</span><button class="chip" data-cel="koszt">najtańsza</button><button class="chip" data-cel="dni">najszybsza</button><button class="chip" data-cel="t">najcieńsza</button><button class="chip" data-cel="co2">najniższy CO₂</button></div>
    <div class="sWyn"></div><div class="lab">Wszystkie systemy – warstwa konstrukcyjna, pasmo 1 m</div><div class="scroll sTab"></div>
    <p class="mut sm">Tylko warstwa nośna (bez ocieplenia). Warunki: smukłość hef/t ≤ 27 (hef = 0,75·h) i grubość min. 18 cm pod wieniec z oparciem stropu. Obciążenie z góry i ze stropu jak w obliczeniach powyżej, zmienia się ciężar ściany. Ceny netto (materiał + robocizna) dla ok. ${pl(M.pow, 1)} m² ścian tej kondygnacji.</p></details>`;
  const mSys = el.querySelector('.mSys'), mGr = el.querySelector('.mGr'), mKl = el.querySelector('.mKl');
  const opcje = (t, fb) => { const S = sys.find(x => x.id === mSys.value);
    mGr.innerHTML = S.grub.map(g => `<option value="${g}">${pl(g * 100, 1).replace(',0', '')} cm</option>`).join('');
    mKl.innerHTML = S.klasy.map(k => `<option value="${k}">${S.zel ? 'C25/30' : k + ' MPa'}</option>`).join('');
    mGr.value = String(S.grub.reduce((a, g) => Math.abs(g - t) < Math.abs(a - t) ? g : a));
    mKl.value = String(S.klasy.reduce((a, k) => Math.abs(k - fb) < Math.abs(a - fb) ? k : a)); };
  const bezWyboru = () => el.querySelectorAll('[data-cel]').forEach(x => x.classList.remove('on'));
  mSys.onchange = () => { opcje(+mGr.value || M.t, +mKl.value || M.fb); bezWyboru(); rysuj(); };
  mGr.onchange = mKl.onchange = () => { bezWyboru(); rysuj(); };
  el.querySelectorAll('[data-cel]').forEach(b => b.onclick = () => {
    const pole = b.dataset.cel, kand = sys.map(X => ({ X, r: najlepszy(X, pole) })).filter(o => o.r);
    if (!kand.length) { el.querySelector('.sWyn').innerHTML = '<span class="zle">Żaden system nie przenosi tego obciążenia – potrzebna grubsza ściana, słup albo zmiana układu.</span>'; return; }
    const best = kand.reduce((a, o) => o.r[pole] < a.r[pole] - 1e-9 || (Math.abs(o.r[pole] - a.r[pole]) < 1e-9 && o.r.koszt < a.r.koszt) ? o : a);
    mSys.value = best.X.id; opcje(best.r.t, best.r.fb); rysuj();
    el.querySelectorAll('[data-cel]').forEach(x => x.classList.toggle('on', x === b));
    el.querySelector('.sWyn').insertAdjacentHTML('afterbegin', `<div class="sm"><b>${b.textContent[0].toUpperCase() + b.textContent.slice(1)}:</b> ${esc(best.X.nazwa)} ${pl(best.r.t * 100, 1).replace(',0', '')} cm${best.X.zel ? '' : ', fb ' + best.r.fb + ' MPa'}</div>`);
  });
  const start = M.sys || { 'ceramiczny': 'cer', 'silikatowy': 'sil', 'z betonu komórkowego': 'bk', 'żelbetowy': 'zel' }[M.rodzaj] || 'cer';
  mSys.value = start; opcje(M.t, M.fb); rysuj();
}
// ---------- porównanie nadproży: żelbet monolityczny / 2×IPE / prefabrykowane L19 (wstępne) ----------
// profile stalowe [h mm, Wel cm³, I cm⁴, masa kg/m] – oś mocna
const IPE = [[80, 20.0, 80.1, 6.0], [100, 34.2, 171, 8.1], [120, 53.0, 318, 10.4], [140, 77.3, 541, 12.9], [160, 109, 869, 15.8], [180, 146, 1317, 18.8], [200, 194, 1943, 22.4], [220, 252, 2772, 26.2],
  [240, 324, 3892, 30.7], [270, 429, 5790, 36.1], [300, 557, 8356, 42.2], [330, 713, 11770, 49.1], [360, 904, 16270, 57.1], [400, 1160, 23130, 66.3]];
const UPN = [[80, 26.5, 106, 8.64], [100, 41.2, 206, 10.6], [120, 60.7, 364, 13.4], [140, 86.4, 605, 16.0], [160, 116, 925, 18.8], [180, 150, 1350, 22.0], [200, 191, 1910, 25.3], [220, 245, 2690, 29.4], [240, 300, 3600, 33.2], [260, 371, 4820, 37.9], [280, 448, 6280, 41.8], [300, 535, 8030, 46.2]];
const HEA = [[100, 72.8, 349, 16.7], [120, 106, 606, 19.9], [140, 155, 1033, 24.7], [160, 220, 1673, 30.4], [180, 294, 2510, 35.5], [200, 389, 3692, 42.3], [220, 515, 5410, 50.5], [240, 675, 7763, 60.3], [260, 836, 10450, 68.2], [280, 1013, 13670, 76.4], [300, 1260, 18260, 88.3]];
const HEB = [[100, 89.9, 450, 20.4], [120, 144, 864, 26.7], [140, 216, 1509, 33.7], [160, 311, 2492, 42.6], [180, 426, 3831, 51.2], [200, 570, 5696, 61.3], [220, 736, 8091, 71.5], [240, 938, 11260, 83.2], [260, 1148, 14920, 93.0], [280, 1376, 19270, 103], [300, 1678, 25170, 117]];
// belka stalowa S235 z n profili: zginanie σ = M/(n·W) ≤ 235 MPa, ugięcie ≤ L/250 (zwichrzenie pominięte – pas ściskany stężony murem/stropem)
const stalWyk = (B, o) => { const g = o.n * o.m * 0.00981, M = (B.qd + 1.35 * g) * B.leff ** 2 / 8;
  const sig = M / (o.n * o.W * 1e-6) / 1e3, f = 5 * (B.qk + g) * B.leff ** 4 / (384 * 210e6 * o.n * o.I * 1e-8);
  return Math.max(sig / 235, f / (B.leff / 250)) * 100; };
const stalSys = (C, id, nazwa, tab, rodz, n, uw, extra = () => ({})) => ({ id, nazwa, uw,
  opcje: tab.map(([h, W, I, m]) => ({ h: h / 1000, W, I, m, n, et: `${n > 1 ? n + '×' : ''}${rodz} ${h}` })),
  policz: (B, o) => { const e = extra(B, o);
    return { wyk: stalWyk(B, o), koszt: (cena(C, /Konstrukcje stalowe/i) ?? 12000) / 1000 * o.n * o.m * (B.L + 0.5) + (e.koszt || 0), dni: e.dni ?? 1, ns: e.ns, co2: co2Nadproze.stal(o.n * o.m, B.L + 0.5) + (e.co2 || 0) }; } });
const NADPROZA = C => [
  { id: 'zel', nazwa: 'Żelbetowe monolityczne C25/30', opcje: [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map(h => ({ h, et: `h = ${pl(h * 100, 0)} cm` })),
    policz: (B, o) => { const b = B.rodz === 'N' ? B.b : Math.max(B.b, 0.2);          // belka żelbetowa min. 20 cm szerokości
      const g = 25 * b * o.h, qd = B.qd + 1.35 * g, M = qd * B.leff ** 2 / 8, d = o.h - 0.039, mi = M / (b * d * d * 16.7e3);
      const a = 5 * (B.qk + g) * B.leff ** 4 / (384 * 31e6 / 3.5 * 0.5 * b * o.h ** 3 / 12), wz = mi >= 0.37 ? 999 : (1 - Math.sqrt(1 - 2 * mi)) / (1 - Math.sqrt(1 - 2 * 0.3)) * 100;   // ugięcie jak w obliczeniach: 0,5·EI, φ = 2,5, L/200
      return { wyk: Math.max(wz, a / (B.leff / 200) * 100), koszt: (cena(C, /Wieńce żelbetowe/i) ?? 2000) * b * o.h * (B.L + 0.5), dni: 14, co2: co2Nadproze.zel(b, o.h, B.L + 0.5) }; },
    uw: 'cena wg cennika wieńców (m³, deskowanie + zbrojenie); obciążać po ok. 14 dniach (stemple)' },
  stalSys(C, 'ipe1', 'Stalowe IPE (pojedynczy dwuteownik)', IPE, 'IPE', 1, 'cena wg cennika konstrukcji stalowych (t); oparcie min. 20 cm na podkładkach betonowych, ugięcie ≤ L/250; jako belka w stropie lub nadproże w murze ≥ szerokości stopki'),
  stalSys(C, 'ipe', 'Stalowe 2×IPE S235 + obmurowanie', IPE, 'IPE', 2, 'cena wg cennika konstrukcji stalowych (t); oparcie min. 20 cm na podkładkach betonowych, ugięcie ≤ L/250'),
  stalSys(C, 'upn', 'Stalowe 2×UPN – ceowniki skręcane (np. z obu stron muru)', UPN, 'UPN', 2,
    'przebudowa bez rozbiórki muru nad otworem: bruzdy i ceowniki kolejno z obu stron, skręcane śrubami M12–M16 co ok. 60 cm przez mur, oparcie min. 20–25 cm na poduszkach betonowych + podlewka; zwichrzenie pominięte (ceowniki trzymane przez mur i śruby); cena – stal z cennika + śruby, bruzdy i podlewka (założenie)',
    B => { const ns = Math.max(3, Math.ceil((B.L + 0.5) / 0.6) + 1); return { ns, koszt: ns * 35 + 150 * (B.L + 0.5) + 300, dni: 1.5, co2: ns * 1.5 }; }),
  stalSys(C, 'hea', 'Stalowe HEA (szeroka stopka, niska belka)', HEA, 'HEA', 1, 'gdy liczy się wysokość belki – niższa niż IPE przy tej samej nośności, cięższa; oparcie na podkładkach betonowych'),
  stalSys(C, 'heb', 'Stalowe HEB (szeroka stopka, ciężka)', HEB, 'HEB', 1, 'duże obciążenia przy małej wysokości – np. podciąg pod ścianą; oparcie na podkładkach / słupach'),
  { id: 'l19', nazwa: 'Prefabrykowane L19 (belki 9×19 cm)', opcje: [{ h: 0.19, et: 'L19' }],
    policz: (B, o) => { const n = Math.max(2, Math.round(B.b / 0.09)), lp = Math.ceil((B.L + 0.25) * 4) / 4, dop = B.leff <= 1.8 && B.qd <= 25 ? 0 : B.leff <= 3.0 && B.qd <= 40 ? 1 : 2;
      return { wyk: [60, 90, 999][dop], koszt: (cena(C, /Nadproża prefabrykowane L19/i) ?? 70) * n * lp, dni: 0.5, n, lp, co2: co2Nadproze.l19(n, lp) }; },
    uw: 'orientacyjnie – nośność sprawdzić w tablicy producenta (długość belek do 3,0 m); liczba belek ≈ szerokość muru / 9 cm, ze współpracującym murem' },
];
function porownajNadproza(el, B, C, ctx = {}) {
  if (!B) return;
  const sys = NADPROZA(C).filter(S => S.id !== 'l19' || B.rodz === 'N'), kol = w => w > 100 ? 'czerwony' : w >= 70 ? 'zolty' : 'zielony', co = B.rodz === 'N' ? 'nadproża' : 'belki';
  const wszystkie = sys.flatMap(S => S.opcje.map(o => ({ S, o, r: S.policz(B, o) })));
  const naj = S => wszystkie.find(x => x.S === S && x.r.wyk <= 100);
  const rysuj = () => {
    const S = sys.find(x => x.id === el.querySelector('.nSys').value), o = S.opcje[+el.querySelector('.nOp').value], R = S.policz(B, o);
    podgladKoloru(ctx, R.wyk);
    el.querySelector('.sWyn').innerHTML = `<span class="wyk st-${kol(R.wyk)}">${R.wyk >= 999 ? 'poza zakresem' : pl(R.wyk, 0) + '%'}</span> ${esc(o.et)}${R.n ? ` · ${R.n} belki ${pl(R.lp)} m` : ''}${R.ns ? ` · ${R.ns} śrub` : ''} · koszt ok. <b>${Math.round(R.koszt).toLocaleString('pl-PL')} zł</b> netto · gotowe do obciążenia po ok. <b>${pl(R.dni, R.dni < 1 ? 1 : 0)} dn.</b> · ślad ok. <b>${Math.round(R.co2)} kg CO₂e</b><br><span class="mut sm">${esc(S.uw)}</span>`;
    przyciskZastosuj(el, ctx, B.klucz, () => ({ sys: S.id, h: o.h, m: o.m, W: o.W, I: o.I, n: o.n, et: o.et }), !!B.sys);
    el.querySelector('.sTab').innerHTML = `<table class="obc"><thead><tr><th>Rozwiązanie</th><th>Najniższe, które przenosi</th><th>Wykorzystanie</th><th>Czas</th><th>Koszt</th><th>CO₂e</th></tr></thead><tbody>${sys.map(X => { const k = naj(X);
      return `<tr class="${X.id === S.id ? 'akt' : ''}"><td>${esc(X.nazwa)}</td><td>${k ? esc(k.o.et) : '<span class="zle">poza zakresem</span>'}</td><td>${k ? `<span class="wyk st-${kol(k.r.wyk)}">${pl(k.r.wyk, 0)}%</span>` : '–'}</td><td>${k ? pl(k.r.dni, k.r.dni < 1 ? 1 : 0) + ' dn.' : '–'}</td><td>${k ? Math.round(k.r.koszt).toLocaleString('pl-PL') + ' zł' : '–'}</td><td>${k ? Math.round(k.r.co2) + ' kg' : '–'}</td></tr>`; }).join('')}</tbody></table>`;
  };
  el.innerHTML = `<details open><summary>Porównaj rozwiązanie ${co} – na żywo</summary>
    <div class="row sRow"><label class="sm">Rozwiązanie <select class="nSys">${sys.map(S => `<option value="${S.id}">${esc(S.nazwa)}</option>`).join('')}</select></label><label class="sm">Przekrój <select class="nOp"></select></label></div>
    <div class="row sCel"><span class="sm mut">Wybierz za mnie:</span><button class="chip" data-cel="koszt">najtańsze</button><button class="chip" data-cel="h">najniższe</button><button class="chip" data-cel="dni">najszybsze</button><button class="chip" data-cel="co2">najniższy CO₂</button></div>
    <div class="sWyn"></div><div class="lab">Wszystkie rozwiązania – leff ${pl(B.leff)} m, ${B.rodz === 'N' ? 'mur' : 'szerokość'} ${pl(B.b * 100, 0)} cm, qd bez ciężaru własnego ${pl(B.qd)} kN/m</div><div class="scroll sTab"></div>
    <p class="mut sm">Obciążenie z zestawienia powyżej, zmienia się tylko ciężar własny ${co}. Ceny netto (materiał + robocizna) za jedną sztukę. Wstępnie – do weryfikacji przez konstruktora.</p></details>`;
  const nSys = el.querySelector('.nSys'), nOp = el.querySelector('.nOp');
  const opcje = h => { const S = sys.find(x => x.id === nSys.value); nOp.innerHTML = S.opcje.map((o, i) => `<option value="${i}">${esc(o.et)}</option>`).join('');
    nOp.value = String(S.opcje.reduce((a, o, i) => Math.abs(o.h - h) < Math.abs(S.opcje[a].h - h) ? i : a, 0)); };
  const bez = () => el.querySelectorAll('[data-cel]').forEach(x => x.classList.remove('on'));
  nSys.onchange = () => { opcje(naj(sys.find(x => x.id === nSys.value))?.o.h ?? B.h); bez(); rysuj(); }; nOp.onchange = () => { bez(); rysuj(); };
  el.querySelectorAll('[data-cel]').forEach(b => b.onclick = () => {
    const pole = b.dataset.cel, kand = sys.map(naj).filter(Boolean), v = k => pole === 'h' ? k.o.h : k.r[pole];
    if (!kand.length) { el.querySelector('.sWyn').innerHTML = '<span class="zle">Żadne z rozwiązań nie przenosi – potrzebny podciąg, słup albo mniejszy otwór.</span>'; return; }
    const best = kand.reduce((a, k) => v(k) < v(a) - 1e-9 || (Math.abs(v(k) - v(a)) < 1e-9 && k.r.koszt < a.r.koszt) ? k : a);
    nSys.value = best.S.id; opcje(best.o.h); rysuj(); el.querySelectorAll('[data-cel]').forEach(x => x.classList.toggle('on', x === b));
    el.querySelector('.sWyn').insertAdjacentHTML('afterbegin', `<div class="sm"><b>${b.textContent[0].toUpperCase() + b.textContent.slice(1)}:</b> ${esc(best.S.nazwa)}, ${esc(best.o.et)}</div>`);
  });
  nSys.value = B.sys || B.sys_m || (B.mat === 'beton' ? 'zel' : B.mat === 'stal' ? 'ipe1' : 'ipe'); opcje(B.h); rysuj();
  if (B.mat === 'stal' && !B.sys) el.querySelector('.sRow').insertAdjacentHTML('beforebegin', `<p class="sm ${B.zgad ? 'zle' : 'mut'}">${B.zgad
    ? `Profil tej belki nie jest określony w modelu – do obliczeń przyjęto ${esc(B.prof || '')}. Wybierz profil z listy (rozwiązanie + przekrój) i kliknij „Zastosuj w projekcie” – zostanie w obliczeniach do następnego eksportu.`
    : `Profil z modelu: ${esc(B.prof || '')}. Możesz porównać inne profile z listy i zastosować wybrany.`}</p>`);
}
// ---------- porównanie więźby dachowej (krokwie z modelu, układ nieokreślony) – wstępne ----------
const KROKWIE_PRZ = [[6, 14], [6, 16], [8, 14], [8, 16], [8, 18], [8, 20], [10, 20], [10, 22], [12, 22], [12, 24], [14, 24]];
const WIEZBY = C => { const c = cena(C, /Więźba dachowa/i) ?? 190, mat = (C.find(x => /Więźba dachowa/i.test(x.nazwa))?.mat ?? 110) / c;
  return [
    { id: 'kr', nazwa: 'Krokwiowa (bez podpór pośrednich)', l: K => K.lcal, dop: [1, 1], uw: 'krokwie oparte tylko na murłacie i w kalenicy – duży rozpór, wieniec/ściągi' },
    { id: 'je', nazwa: 'Jętkowa', l: K => 0.6 * K.lcal, dop: [1.15, 1.1], uw: 'jętka w ok. 2/3 wysokości – przęsło krokwi ok. 0,6 długości (uproszczenie)' },
    { id: 'pk', nazwa: 'Płatwiowo-kleszczowa', l: K => 0.55 * K.lcal, dop: [1.3, 1.25], uw: 'płatwie ze słupkami i mieczami, kleszcze – przęsło krokwi ok. połowy; płatwie liczone osobno' },
    { id: 'wi', nazwa: 'Wiązary prefabrykowane', wiazar: true, l: K => 0.5 * K.lcal, dop: [1, 1], uw: 'dobór i obliczenia producenta; montaż dźwigiem, poddasze praktycznie nieużytkowe – cena założenie' },
  ].map(S => ({ ...S, cena: (b, h, a) => S.wiazar ? 170 : c * (mat * S.dop[0] * (b * h / a) / (0.08 * 0.18 / 0.9) + (1 - mat) * S.dop[1]) })); };
function krokiewWyk(K, l, b, h, a) {
  const ca = Math.cos(K.alfa * Math.PI / 180), gp = K.pokr * a / ca, gw = 5 * b * h / ca, sh = K.mu * K.sk * a;
  const qd = (1.35 * (gp + gw) + 1.5 * sh) * ca * ca + 0.9 * K.w * a, qk = (gp + gw + sh) * ca * ca + 0.6 * K.w * a, Ls = l / ca;
  const W = b * h * h / 6, I = b * h ** 3 / 12, M = qd * Ls * Ls / 8, V = qd * Ls / 2;
  const sig = M / W / 1000, tau = 1.5 * V / (b * h) / 1000, u = 5 * qk * Ls ** 4 / (384 * 11e6 * I) * 1.6 * 1000;
  return Math.max(sig / (24 * 0.8 / 1.3), tau / (4 * 0.8 / 1.3), u / (Ls * 1000 / 200)) * 100;
}
function porownajWiezbe(el, K, C, ctx = {}) {
  if (!K) return;
  const sys = WIEZBY(C), kol = w => w > 100 ? 'czerwony' : w >= 70 ? 'zolty' : 'zielony', ROZ = [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2];
  const pow = K.n * K.a * (K.lcal + K.wsp) / Math.cos(K.alfa * Math.PI / 180);     // połać objęta krokwiami z modelu
  const policz = (S, a, p) => { const [b, h] = p.map(x => x / 100), wyk = S.wiazar ? 60 : krokiewWyk(K, S.l(K), b, h, a);
    return { S, a, p, b, h, wyk, koszt: S.cena(b, h, a) * pow, kg: S.wiazar ? 18 : 500 * b * h / a * S.dop[0] / Math.cos(K.alfa * Math.PI / 180) }; };
  const policzC = (S, a, p) => { const r = policz(S, a, p); r.co2 = (r.kg * 0.31 + (S.wiazar ? 1.5 : 0)) * pow; return r; };   // drewno 0,31 kg CO₂e/kg (bez węgla biogenicznego) + płytki kolczaste
  const najm = (S, a) => policzC(S, a, S.wiazar ? [5, 15] : KROKWIE_PRZ.find(p => policz(S, a, p).wyk <= 100) || KROKWIE_PRZ.at(-1));
  const rysuj = () => {
    const S = sys.find(x => x.id === el.querySelector('.kSys').value), a = +el.querySelector('.kRoz').value, R = policzC(S, a, el.querySelector('.kPrz').value.split('x').map(Number));
    podgladKoloru(ctx, R.wyk);
    el.querySelector('.sWyn').innerHTML = `<span class="wyk st-${kol(R.wyk)}">${S.wiazar ? 'producent' : pl(R.wyk, 0) + '%'}</span> ${S.wiazar ? 'wiązary – przekroje wg producenta' : `krokwie ${R.p[0]}×${R.p[1]} cm co ${pl(a)} m, przęsło w rzucie ${pl(S.l(K))} m`} · drewno ok. ${pl(R.kg, 0)} kg/m² · koszt ok. <b>${Math.round(R.koszt).toLocaleString('pl-PL')} zł</b> netto (${Math.round(R.koszt / pow)} zł/m² × ${pl(pow, 0)} m² połaci) · ślad ok. <b>${tCo2(R.co2)} CO₂e</b><br><span class="mut sm">${esc(S.uw)}</span>`;
    przyciskZastosuj(el, ctx, K.klucz, () => ({ uklad: S.id, a, b: R.b, h: R.h }), !!K.uklad);
    el.querySelector('.sTab').innerHTML = `<table class="obc"><thead><tr><th>Układ więźby</th><th>Najmniejsza krokiew co ${pl(a)} m</th><th>Wykorzystanie</th><th>Drewno</th><th>Koszt</th><th>CO₂e</th></tr></thead><tbody>${sys.map(X => { const k = najm(X, a);
      return `<tr class="${X.id === S.id ? 'akt' : ''}"><td>${esc(X.nazwa)}</td><td>${X.wiazar ? 'wg producenta' : k.wyk <= 100 ? `${k.p[0]}×${k.p[1]} cm` : '<span class="zle">poza zakresem</span>'}</td><td>${X.wiazar ? '–' : `<span class="wyk st-${kol(k.wyk)}">${pl(k.wyk, 0)}%</span>`}</td><td>${pl(k.kg, 0)} kg/m²</td><td>${Math.round(k.koszt).toLocaleString('pl-PL')} zł</td><td>${tCo2(k.co2)}</td></tr>`; }).join('')}</tbody></table>`;
  };
  el.innerHTML = `<details open><summary>Porównaj więźbę dachową – na żywo</summary>
    <div class="row sRow"><label class="sm">Układ <select class="kSys">${sys.map(S => `<option value="${S.id}">${esc(S.nazwa)}</option>`).join('')}</select></label>
    <label class="sm">Rozstaw <select class="kRoz">${ROZ.map(a => `<option value="${a}">${pl(a)} m</option>`).join('')}</select></label>
    <label class="sm">Krokiew <select class="kPrz">${KROKWIE_PRZ.map(p => `<option value="${p.join('x')}">${p[0]}×${p[1]} cm</option>`).join('')}</select></label></div>
    <div class="row sCel"><span class="sm mut">Wybierz za mnie:</span><button class="chip" data-cel="koszt">najtańsza</button><button class="chip" data-cel="kg">najlżejsza</button><button class="chip" data-cel="h">najniższa krokiew</button><button class="chip" data-cel="co2">najniższy CO₂</button></div>
    <div class="sWyn"></div><div class="lab">Wszystkie układy – α = ${pl(K.alfa, 0)}°, krokiew od podpory do kalenicy ${pl(K.lcal)} m w rzucie</div><div class="scroll sTab"></div>
    <p class="mut sm">Model nie mówi, jaki to układ więźby – porównanie pokazuje, jakie krokwie wyjdą w każdym z nich. Pokrycie, śnieg i wiatr jak w zestawieniu powyżej. Ceny netto wg cennika więźby (m² połaci), przeliczone na ilość drewna; dopłaty za płatwie, słupki i jętki – założenie. Wstępnie – do weryfikacji przez konstruktora.</p></details>`;
  const kSys = el.querySelector('.kSys'), kRoz = el.querySelector('.kRoz'), kPrz = el.querySelector('.kPrz');
  const bez = () => el.querySelectorAll('[data-cel]').forEach(x => x.classList.remove('on'));
  const ustaw = R => { kSys.value = R.S.id; kRoz.value = String(R.a); kPrz.value = R.p.join('x'); kPrz.disabled = !!R.S.wiazar; rysuj(); };
  kSys.onchange = kRoz.onchange = () => { bez(); ustaw(najm(sys.find(x => x.id === kSys.value), +kRoz.value)); };
  kPrz.onchange = () => { bez(); rysuj(); };
  el.querySelectorAll('[data-cel]').forEach(b => b.onclick = () => {
    const pole = b.dataset.cel, kand = sys.filter(X => !(pole === 'h' && X.wiazar)).flatMap(X => ROZ.map(a => najm(X, a))).filter(k => k.wyk <= 100);
    const best = kand.reduce((x, k) => k[pole] < x[pole] - 1e-9 || (Math.abs(k[pole] - x[pole]) < 1e-9 && k.koszt < x.koszt) ? k : x);
    ustaw(best); el.querySelectorAll('[data-cel]').forEach(x => x.classList.toggle('on', x === b));
    el.querySelector('.sWyn').insertAdjacentHTML('afterbegin', `<div class="sm"><b>${b.textContent[0].toUpperCase() + b.textContent.slice(1)}:</b> ${esc(best.S.nazwa)}${best.S.wiazar ? '' : `, krokwie ${best.p[0]}×${best.p[1]} cm`} co ${pl(best.a)} m</div>`);
  });
  ustaw({ S: sys.find(x => x.id === K.uklad) || sys[0], a: ROZ.reduce((x, r) => Math.abs(r - K.a) < Math.abs(x - K.a) ? r : x), p: KROKWIE_PRZ.reduce((x, p) => Math.abs(p[0] - K.b * 100) + Math.abs(p[1] - K.h * 100) < Math.abs(x[0] - K.b * 100) + Math.abs(x[1] - K.h * 100) ? p : x) });
}
function hcWyk(t, leff, qk) {                      // kanałowe: rozpiętość graniczna ok. 40·h przy lekkim stropie, maleje z obciążeniem
  const lmax = t * 40 * Math.min(1, 5 / Math.max(qk, 1)) ** 0.25;
  return leff / lmax * 100;
}
// zmiana ciężaru stropu na żywo → ściany pod nim (i niżej) oraz belki/nadproża pod nim, kolory w 3D
function wplywStropu(W, nr, dq, C) {
  const iP = W?.pozycje.findIndex(P => P.pod.some(q => q.nr === nr)); if (iP == null || iP < 0) return [];
  const pl_ = W.pozycje[iP].pod.find(q => q.nr === nr).plyta, wyn = [];
  const murN = (M, dN0, dNsl) => { const S = MURY(C).find(x => x.id === ({ 'silikatowy': 'sil', 'z betonu komórkowego': 'bk', 'żelbetowy': 'zel' }[M.rodzaj] || 'cer'));
    const N1 = M.N0 + dN0 + M.Nsl + dNsl; return N1 + S.ro * M.t * M.h * 1.35 / 2; };
  let dN = 0;
  W.pozycje.slice(iP).forEach((P, k) => P.pod.forEach(q => {
    if (q.mur && q.wyk != null) {
      const dNsl = k === 0 ? dq * pl_.leff / 2 * (q.mur.wewn ? 2 : 1) : 0; if (k === 0) dN = dNsl;
      const r = murN(q.mur, k ? dN : 0, dNsl) / murN(q.mur, 0, 0); wyn.push({ q, r });
    } else if (k === 0 && q.belka && q.wyk != null && q.wyk < 999) {
      const B = q.belka, gw = 1.35 * (B.mat === 'stal' ? (B.g || 0.5) : (B.mat === 'drewno' ? 5 : 25) * B.b * B.h), base = B.qd + gw;
      wyn.push({ q, r: base > 0 ? (base + dq * (B.szer || 0)) / base : 1 });
    }
  }));
  return wyn.filter(x => Math.abs(x.r - 1) > 0.005).map(({ q, r }) => ({ q, r, przed: q.wyk, po: q.wyk * r }));
}
function porownajStropy(el, P, C, ctx = {}) {
  if (!P) return;
  const sys = SYSTEMY(C), kol = w => w > 100 ? 'czerwony' : w >= 70 ? 'zolty' : 'zielony';
  const policz = (S, t, leff) => {
    const dod = P.obc.reduce((a, w) => [a[0] + w.char, a[1] + w.obl], [P.warstwy_bez_nosnej || 0, (P.warstwy_bez_nosnej || 0) * 1.35]);
    const g = S.ciez(t), qk = dod[0] + g, qd = dod[1] + g * 1.35;
    const wyk = S.lmax ? prefWyk(S, t, leff, dod[0]) : S.hc ? hcWyk(t, leff, dod[0]) : plytaZel(t, leff, qd, P.beton, P.ciagla, { zebrowa: S.zebrowa }).wyk;
    return { t, g, qk, qd, wyk, koszt: S.cena(t) * P.pow, co2: co2Strop(S.id, t) * P.pow };
  };
  const rysuj = () => {
    const leff = +el.querySelector('.sLeff').value, sel = el.querySelector('.sSys').value, S = sys.find(x => x.id === sel), t = +el.querySelector('.sGr').value;
    const R = policz(S, t, leff);
    el.querySelector('.sWyn').innerHTML = `<span class="wyk st-${kol(R.wyk)}">${R.wyk > 300 ? '> 300' : pl(R.wyk, 0)}%</span> ciężar własny ${pl(R.g)} kN/m² · qd = ${pl(R.qd)} kN/m² · koszt ok. <b>${Math.round(R.koszt).toLocaleString('pl-PL')} zł</b> netto (${Math.round(S.cena(t)).toLocaleString('pl-PL')} zł/m² × ${pl(P.pow, 1)} m²) · ślad ok. <b>${tCo2(R.co2)} CO₂e</b><br><span class="mut sm">${esc(S.uw)}</span>`;
    if (ctx.W) {                                     // wpływ na ściany i belki – w tekście i w kolorach modelu 3D
      const dq = 1.35 * (R.g - (P.sys ? P.g0 : 25 * P.t)), lista = wplywStropu(ctx.W, ctx.nr, dq, C), kolS = w => w > 100 ? 'czerwony' : w >= 70 ? 'zolty' : 'zielony';
      if (lista.length) el.querySelector('.sWyn').insertAdjacentHTML('beforeend', `<div class="lab">Wpływ na elementy pod stropem (ciężar ${dq >= 0 ? '+' : ''}${pl(dq / 1.35)} kN/m²)</div><ul class="sm wplyw">${lista.map(x => `<li>${esc(x.q.nr)} ${esc(plTxt(x.q.nazwa))}: ${pl(x.przed, 0)}% → <span class="wyk st-${kolS(x.po)}">${pl(x.po, 0)}%</span></li>`).join('')}</ul>`);
      if (ctx.kolory3d && ctx.zmiana && OBL.W === ctx.W) {
        const stany = { ...ctx.W.stany }, wyki = { ...ctx.W.wyki };
        for (const i of ctx.ids || []) { stany[i] = kolS(R.wyk); wyki[i] = R.wyk; }
        for (const x of lista) for (const i of x.q.elementy || []) { const w = (ctx.W.wyki?.[i] ?? x.przed) * x.r; wyki[i] = w; stany[i] = kolS(w); }
        kolorujWykorzystanie({ ...ctx.W, stany, wyki });
      }
    }
    przyciskZastosuj(el, ctx, P.klucz, () => ({ sys: S.id, t, g: +R.g.toFixed(3), wyk: Math.round(R.wyk), nazwa: S.nazwa }), !!P.sys);
    el.querySelector('.sTab').innerHTML = `<table class="obc"><thead><tr><th>System</th><th>Najcieńszy, który przenosi</th><th>Wykorzystanie</th><th>Ciężar</th><th>Koszt</th><th>CO₂e</th></tr></thead><tbody>${sys.map(X => {
      const ok = X.grub.map(g => policz(X, g, leff)).find(r => r.wyk <= 100);
      return `<tr class="${X.id === sel ? 'akt' : ''}"><td>${esc(X.nazwa)}</td><td>${ok ? pl(ok.t * 100, 1).replace(',0', '') + ' cm' : '<span class="zle">poza zakresem</span>'}</td><td>${ok ? `<span class="wyk st-${kol(ok.wyk)}">${pl(ok.wyk, 0)}%</span>` : '–'}</td><td>${ok ? pl(ok.g) + ' kN/m²' : '–'}</td><td>${ok ? Math.round(ok.koszt).toLocaleString('pl-PL') + ' zł' : '–'}</td><td>${ok ? tCo2(ok.co2) : '–'}</td></tr>`; }).join('')}</tbody></table>`;
  };
  el.innerHTML = `<details open><summary>Porównaj system stropu – na żywo</summary>
    <div class="row sRow"><label class="sm">System <select class="sSys">${sys.map(S => `<option value="${S.id}">${esc(S.nazwa)}</option>`).join('')}</select></label>
    <label class="sm">Grubość <select class="sGr"></select></label>
    <label class="sm">Rozpiętość <input class="sLeff" type="range" min="2" max="10" step="0.05" value="${P.leff}"> <b class="sLv"></b></label></div>
    <div class="row sCel"><span class="sm mut">Wybierz za mnie:</span><button class="chip" data-cel="t">najcieńszy</button><button class="chip" data-cel="g">najlżejszy</button><button class="chip" data-cel="k">najtańszy</button><button class="chip" data-cel="c">najniższy CO₂</button></div>
    <div class="sWyn"></div><div class="lab">Wszystkie systemy przy tej rozpiętości</div><div class="scroll sTab"></div>
    <p class="mut sm">Wstępne porównanie: obciążenia z zestawienia powyżej, zmienia się tylko ciężar własny stropu. Ceny netto (materiał + robocizna). Zmiana ciężaru stropu przelicza na żywo ściany pod nim (i niżej) oraz belki i nadproża pod nim – w modelu 3D zmieniają się ich kolory. Żeby zapisać wybór, zmień strop w modelu i wyeksportuj go ponownie.</p></details>`;
  const sSys = el.querySelector('.sSys'), sGr = el.querySelector('.sGr'), sL = el.querySelector('.sLeff');
  const grubosci = () => { const S = sys.find(x => x.id === sSys.value), akt = +sGr.value || P.t;
    sGr.innerHTML = S.grub.map(g => `<option value="${g}">${pl(g * 100, 1).replace(',0', '')} cm</option>`).join('');
    sGr.value = String(S.grub.reduce((a, g) => Math.abs(g - akt) < Math.abs(a - akt) ? g : a)); };
  sSys.onchange = () => { grubosci(); rysuj(); }; sGr.onchange = () => { el.querySelectorAll('[data-cel]').forEach(x => x.classList.remove('on')); rysuj(); };
  el.querySelectorAll('[data-cel]').forEach(b => b.onclick = () => {        // najcieńszy / najlżejszy / najtańszy spośród rozwiązań, które przenoszą
    const leff = +sL.value, pole = { t: 't', g: 'g', k: 'koszt', c: 'co2' }[b.dataset.cel];
    const kand = sys.flatMap(X => X.grub.map(g => ({ X, r: policz(X, g, leff) })).filter(o => o.r.wyk <= 100).slice(0, 1));
    if (!kand.length) { el.querySelector('.sWyn').innerHTML = '<span class="zle">Żaden system nie przenosi obciążenia przy tej rozpiętości – potrzebna podpora pośrednia (podciąg, ściana).</span>'; return; }
    const best = kand.reduce((a, o) => o.r[pole] < a.r[pole] - 1e-9 || (Math.abs(o.r[pole] - a.r[pole]) < 1e-9 && o.r.koszt < a.r.koszt) ? o : a);
    sSys.value = best.X.id; grubosci(); sGr.value = String(best.r.t); rysuj();
    el.querySelectorAll('[data-cel]').forEach(x => x.classList.toggle('on', x === b));
    el.querySelector('.sWyn').insertAdjacentHTML('afterbegin', `<div class="sm"><b>${b.textContent[0].toUpperCase() + b.textContent.slice(1)}:</b> ${esc(best.X.nazwa)} ${pl(best.r.t * 100, 1).replace(',0', '')} cm</div>`);
  });
  sL.oninput = () => { el.querySelector('.sLv').textContent = pl(+sL.value) + ' m'; rysuj(); };
  sGr.innerHTML = ''; if (P.sys) sSys.value = P.sys; grubosci(); sL.oninput();
}
async function pokazOpis(p, br, b, et) {
  pokaz('opisWidok');
  document.getElementById('oTytul').textContent = `${p.nazwa} – ${BR[br]}: opis ${et ? ETAPY[et] : ''}`;
  const t = document.getElementById('oTresc');
  if (!b.opis) { t.textContent = 'Brak szablonu opisu.'; return; }
  const d = await dane(b.opis);
  if (et) { const E = et.toUpperCase(); d.etapy = d.etapy.filter(e => e.etap.toUpperCase().startsWith(E + ' ')); }
  if (!d.etapy.length) { document.getElementById('oLead').textContent = ''; t.innerHTML = `<p class="mut">W tej branży opis ${et ? ETAPY[et] : ''} nie jest przewidziany – opis jest w drugim etapie.</p>`; return; }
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
    <p class="lead">Pola w opisie wypełniają się z tych danych. <b>BIM</b> – nanosisz w modelu BIM (Komentarze <code>INST: …</code> i parametry <code>INST_…</code>), <b>obliczenia</b> – liczone, <b>projekt</b> – z karty projektu i warunków przyłączenia.</p>
    <div class="scroll"><table class="pola"><thead><tr><th>Pole</th><th>Źródło</th><th>Skąd w modelu / dokumentach</th><th>Wartość / przykład</th></tr></thead><tbody>
    ${['IFC', 'obliczenia', 'projekt'].flatMap(z => d.pola.filter(f => f.zrodlo === z)).map(f => `<tr><td>${esc(f.nazwa)}</td><td><span class="pole ${esc(f.zrodlo)}">${f.zrodlo === 'IFC' ? 'BIM' : esc(f.zrodlo)}</span></td><td>${esc(f.skad)}</td><td>${d.wartosci?.[f.id] != null ? `<span class="wart">${esc(d.wartosci[f.id])}</span>` : esc(f.przyklad)}</td></tr>`).join('')}
    </tbody></table></div>` : '');
}
addEventListener('hashchange', trasa);
await trasa();

async function wczytaj(p) {
  if (model && wczytaj.nr === p.klucz) return; wczytaj.nr = p.klucz;
  [model, prop] = await Promise.all([dane(p.model), p.propozycja ? dane(p.propozycja) : null]);
  ['propozycja', 'uwagi'].forEach(id => document.getElementById(id).closest('details').hidden = !prop);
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
let ROLE = null;                            // elementy modelu przypisane do ścian zewn. / działowych / dachu (warianty liczone automatycznie)
function zabarw(W) {
  for (const m of siatki) {
    const e = m.userData, t = e.typ || '';
    const rola = ROLE ? (ROLE.zew.has(e.id) ? 'zew' : ROLE.dz.has(e.id) ? 'dz' : ROLE.dach.has(e.id) ? 'dach' : null)
      : t.includes('SZ2') || e.kat === 'panel' ? 'zew' : t.includes('SW2') ? 'dz' : t.includes('D1_poszycie') ? 'dach' : null;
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
  const traf = ray.intersectObjects(wid, false);
  // półprzezroczyste ściany i stropy nie zasłaniają elementów w środku (np. nadproża w murze)
  const h0 = traf.find(h => !(h.object.material.transparent && h.object.material.opacity < 0.5)) || traf[0];
  if (!h0) return undefined;
  // klik w ścianę tam, gdzie w murze siedzi nadproże / belka / słup → wybierz element w środku muru
  const wMurze = h0.object.userData.kat === 'sciana' && traf.find(h => ['belka', 'slup', 'wieniec'].includes(h.object.userData.kat) && h.distance - h0.distance < 0.6);
  return (wMurze || h0).object;
}
renderer.domElement.addEventListener('pointermove', ev => {
  const o = trafienie(ev);
  if (o && !PREZ.on) { tip.hidden = false; tip.textContent = o.userData.komentarz; const r = box.getBoundingClientRect(); tip.style.left = ev.clientX - r.left + 14 + 'px'; tip.style.top = ev.clientY - r.top + 10 + 'px'; }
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
  if (!o) { if (OBL.W && WIDOK.tryb === 'brak') kolorujWykorzystanie(OBL.W); d.className = 'element pusty'; d.textContent = 'Kliknij element w modelu.'; return; }
  o.material.emissive?.setHex(0x7c2d12);
  const e = o.userData, [mn, mx] = e.bbox;
  const wiersze = Object.entries(e.wymiary || {}).filter(([, v]) => typeof v === 'number')
    .map(([k, v]) => `<tr><td>${k}</td><td>${zl(v, 2)}</td></tr>`).join('');
  d.className = 'element';
  d.innerHTML = `<h4>${e.komentarz}</h4><div>${e.typ ?? ''}${e.material ? ' · ' + e.material : ''}</div>
    <table><tr><td>Klasa</td><td>${esc(String(e.ifc || "").replace(/^Ifc/, ""))}</td></tr>
    <tr><td>Rzędne (lokalnie)</td><td>${zl(mn[2], 2)} – ${zl(mx[2], 2)} m</td></tr>${e.pomieszczenie ? `<tr><td>Pomieszczenie</td><td>${esc(e.pomieszczenie)}</td></tr>` : ''}${e.kat === 'elektryka' ? `<tr><td>Wysokość montażu</td><td>${e.wys_montazu != null ? zl(e.wys_montazu, 2) + ' m' : '–'}</td></tr><tr><td>Obwód / Panel</td><td>${esc(e.obwod || '–')} / ${esc(e.panel || '–')}</td></tr>` : ''}${wiersze}</table>`;
  if (OBL.W) kolorujWykorzystanie(OBL.W);        // zdejmuje kolory „co by było gdyby” z poprzedniego porównania
  if (PREZ.on) {                                 // klient widzi tylko rodzaj elementu i słowny stan
    const pe = document.getElementById('prezEl'), st = OBL.W?.stany?.[e.id];
    pe.hidden = false; pe.innerHTML = `<b>${rodzajEl(e)}</b>${st ? ` <span class="wyk st-${st}">${STAN_SLOWO[st]}</span>` : ''}`;
    return;
  }
  // obliczenia wstępne konstrukcji: pozycja klikniętego elementu
  const q = OBL.W?.pozycje.flatMap(P => P.pod).find(x => (x.elementy || []).includes(e.id));
  if (q) {
    const stEl = OBL.W.stany?.[e.id] || q.stan;
    d.insertAdjacentHTML('afterbegin', `<div class="poz elPoz ${stEl ? 'st-' + stEl : ''}"><h3>${esc(q.nr)} ${esc(plTxt(q.nazwa))}${q.wyk != null ? ` <span class="wyk">${q.wyk >= 999 ? 'przekrój za mały' : pl(q.wyk, 0) + '%'}</span>` : ''}</h3>
      ${q.wyniki?.length ? `<ul>${q.wyniki.map(x => `<li class="${/ > |za mały|nie spełniony/.test(x) ? 'zle' : ''}">${esc(plTxt(x))}</li>`).join('')}</ul>` : ''}
      <p class="przyj"><b>Przyjęto:</b> ${esc(plTxt(q.przyjeto))}</p>${q.plyta ? '<div class="sysStr"></div>' : ''}${q.mur ? '<div class="sysStr sysMur"></div>' : ''}${q.belka ? '<div class="sysStr sysNad"></div>' : ''}${q.krokiew ? '<div class="sysStr sysKr"></div>' : ''}
      <a class="chip" href="#/projekt/${encodeURIComponent(OBL.nr)}/konstrukcja/obliczenia">Pełne obliczenia →</a></div>`);
    if (q.plyta) porownajStropy(d.querySelector('.sysStr'), q.plyta, OBL.C || [], Object.assign(ctx3d(d.querySelector('.sysStr'), q), { nr: q.nr }));
    if (q.mur) porownajSciany(d.querySelector('.sysMur'), q.mur, OBL.C || [], ctx3d(d.querySelector('.sysMur'), q));
    if (q.belka) porownajNadproza(d.querySelector('.sysNad'), q.belka, OBL.C || [], ctx3d(d.querySelector('.sysNad'), q));
    if (q.krokiew) porownajWiezbe(d.querySelector('.sysKr'), q.krokiew, OBL.C || [], ctx3d(d.querySelector('.sysKr'), q));
  } else if (OBL.W?.pominiete?.[e.id]) {
    d.insertAdjacentHTML('afterbegin', `<div class="poz elPoz"><h3>Nie liczony w obliczeniach</h3><p class="sm">${esc(OBL.W.pominiete[e.id])}</p></div>`);
  }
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

function petla() { requestAnimationFrame(petla); controls.update(); renderer.render(scene, camera); labels.render(scene, camera); if (PREZ.c2) klatkaFilmu(); }
