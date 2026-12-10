import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// ---------- ustawienia ----------
const KAT = {
  dach:     { nazwa: 'Dach',            kolor: 0xb9b2a6, przezr: 0.25, wid: true },
  krokiew:  { nazwa: 'Krokwie',         kolor: 0xc8975a, wid: true },
  kosz:     { nazwa: 'Kosze',           kolor: 0x9a6a33, wid: true },
  murlata:  { nazwa: 'Murłaty',         kolor: 0xa77b45, wid: true },
  kalenica: { nazwa: 'Kalenica (obrys)',kolor: 0x888888, przezr: 0.25, wid: true },
  slup:     { nazwa: 'Słupy / podpory', kolor: 0x2563eb, wid: true },
  wieniec:  { nazwa: 'Wieniec',         kolor: 0x60a5fa, wid: true },
  strop:    { nazwa: 'Stropy',          kolor: 0xd6d3cd, przezr: 0.55, wid: true },
  sciana:   { nazwa: 'Ściany',          kolor: 0xe9e5dd, przezr: 0.7, wid: true },
  spa:      { nazwa: 'Spa',             kolor: 0x38bdf8, wid: true },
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

// ---------- wczytanie ----------
const lista = await (await fetch('data/projekty.json')).json();
const sel = document.getElementById('wybor');
lista.forEach((p, i) => sel.add(new Option(p.nazwa, i)));
sel.onchange = () => wczytaj(lista[sel.value]);
await wczytaj(lista[0]);
resize(); petla();

async function wczytaj(p) {
  [model, prop] = await Promise.all([fetch('data/' + p.model).then(r => r.json()), fetch('data/' + p.propozycja).then(r => r.json())]);
  document.getElementById('projekt').textContent = `${prop.projekt} · ${prop.status}`;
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
  rysujWarstwy(); rysujUwagi(); rysujPropozycje();

  const bb = new THREE.Box3(); siatki.forEach(m => bb.expandByObject(m));
  const c = bb.getCenter(new THREE.Vector3());
  // kadr na część projektowaną (kalenica + nadbudowa)
  const k = prop.kalenica; const cel = new THREE.Vector3((k.podpory[0].x + k.podpory.at(-1).x) / 2, k.os_y, k.gora_z - 1.5);
  controls.target.copy(cel);
  camera.position.set(cel.x + 13, cel.y - 15, cel.z + 10);
  controls.update();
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
    <tr><td>Rzędne (lokalnie)</td><td>${zl(mn[2], 2)} – ${zl(mx[2], 2)} m</td></tr>${wiersze}</table>`;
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

// ---------- propozycja + obliczenia ----------
function rysujPropozycje() {
  const o = prop.obciazenia, p = prop.kalenica.podpory;
  const box = document.getElementById('propozycja');
  box.innerHTML = `
  <div class="pola">
    <label>Śnieg s<sub>k</sub> [kN/m²]</label><input id="sk" type="number" step="0.05" value="${o.sk}">
    <label>Współczynnik kształtu μ</label><input id="mi" type="number" step="0.05" value="${o.mi}">
    <label>Ciężar dachu [kN/m² połaci]</label><input id="g" type="number" step="0.05" value="${o.ciezar_dachu}">
    <label>Szer. zbierania na kalenicę [m]</label><input id="b" type="number" step="0.05" value="${o.szer_zbierania}">
    <label>Rozpiętość przęsła P2–P3 [m]</label><input id="L" type="number" step="0.05" value="${(p[2].x - p[1].x).toFixed(2)}">
    <label>Ugięcie dopuszczalne L/</label><input id="ug" type="number" step="10" value="250">
    <label>Rodzina profili</label><select id="rodz"><option>IPE</option><option>HEB</option><option>HEA</option></select>
  </div>
  <div class="wyniki" id="wyniki"></div>`;
  box.querySelectorAll('input,select').forEach(i => i.oninput = licz);
  licz();
}

function licz() {
  const v = id => parseFloat(document.getElementById(id).value);
  const sk = v('sk'), mi = v('mi'), g = v('g') / Math.cos(30 * Math.PI / 180), b = v('b'), L = v('L'), ug = v('ug');
  const rodz = document.getElementById('rodz').value;
  const p = prop.kalenica.podpory, Lb = p[1].x - p[0].x;
  let wynik = null;
  for (const [n, I, W, h, bf, kg] of PROFILE[rodz]) {
    const gw = kg * 9.81 / 1000;
    const qk = (sk * mi + g) * b + gw, qd = 1.5 * sk * mi * b + 1.35 * (g * b + gw);
    const M = qd * L * L / 8, Wreq = M / 235e3 * 1e6;
    const f = 5 * qk * L ** 4 / (384 * 210e6 * I * 1e-8) * 1000, fdop = L * 1000 / ug;
    wynik = { n, I, W, h, bf, kg, qk, qd, M, Wreq, f, fdop, ok: W >= Wreq && f <= fdop };
    if (wynik.ok) break;
  }
  const qdBez = 1.5 * sk * mi * b + 1.35 * g * b;
  const R23 = wynik.qd * L / 2, R1 = qdBez * Lb / 2;
  const hz = Math.ceil(L / 12 / 0.05) * 0.05;
  document.getElementById('wyniki').innerHTML = `
    <table>
      <tr><td>Obciążenie obliczeniowe q<sub>d</sub></td><td>${zl(wynik.qd, 2)} kN/m</td></tr>
      <tr><td>Moment M<sub>Ed</sub> (swobodnie podparta)</td><td>${zl(wynik.M, 1)} kNm</td></tr>
      <tr><td>Wymagany W / dobrany W</td><td>${zl(wynik.Wreq, 0)} / ${zl(wynik.W, 0)} cm³</td></tr>
      <tr><td>Ugięcie / dopuszczalne</td><td>${zl(wynik.f, 1)} / ${zl(wynik.fdop, 1)} mm</td></tr>
      <tr><td>Reakcja P2 i P3 (obl.)</td><td>${zl(R23, 1)} kN</td></tr>
      <tr><td>Reakcja P1 (wspornik ${zl(Lb, 2)} m, bez kosza)</td><td>≈ ${zl(R1, 1)} kN</td></tr>
      <tr><td>Masa belki P1–P3</td><td>≈ ${zl(wynik.kg * (p[2].x - p[0].x), 0)} kg</td></tr>
    </table>
    <div class="werdykt">${wynik.ok ? 'Propozycja' : 'Za mało – żaden profil z listy nie spełnia warunków. Najbliższy'}: <b>${wynik.n}</b>, stal S235, ocynk ogniowy + malowanie.<br>
    Alternatywa żelbetowa: belka ok. <b>25×${Math.round(hz * 100)} cm</b> (h ≈ L/12).</div>`;
  rysujBelke(wynik);
}

function rysujBelke(w) {
  const g = grupy.prop; g.clear();
  const k = prop.kalenica, p = k.podpory, x0 = p[0].x - 0.12, x1 = p.at(-1).x + 0.1;
  const h = w.h / 1000, bf = w.bf / 1000, tf = Math.max(0.008, h * 0.05), tw = Math.max(0.006, h * 0.03);
  const mat = new THREE.MeshStandardMaterial({ color: KAT.prop.kolor, roughness: .5, metalness: .2 });
  const dl = x1 - x0, z0 = k.gora_z;
  const czesc = (sx, sy, sz, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set((x0 + x1) / 2, k.os_y, z); g.add(m); };
  czesc(dl, bf, tf, z0 + tf / 2); czesc(dl, bf, tf, z0 + h - tf / 2); czesc(dl, tw, h - 2 * tf, z0 + h / 2);
  const etyk = (txt, x, y, z, cls = '') => { const d = document.createElement('div'); d.className = 'etykieta ' + cls; d.textContent = txt; const o = new CSS2DObject(d); o.position.set(x, y, z); g.add(o); };
  etyk(`${w.n} – belka kalenicowa`, (p[1].x + p[2].x) / 2, k.os_y, z0 + h + 0.35);
  p.forEach(s => etyk(s.nazwa.split(' – ')[0], s.x, k.os_y - 0.4, z0 - 0.25));
  etyk(`L = ${zl(p[2].x - p[1].x, 2)} m`, (p[1].x + p[2].x) / 2, k.os_y - 1.2, z0 - 0.1, 'wym');
  etyk(`${zl(p[1].x - p[0].x, 2)} m`, (p[0].x + p[1].x) / 2, k.os_y - 1.2, z0 - 0.1, 'wym');
}

function petla() { requestAnimationFrame(petla); controls.update(); renderer.render(scene, camera); labels.render(scene, camera); }
