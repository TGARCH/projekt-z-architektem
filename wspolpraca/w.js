// Współpraca z Architektem – strona docelowa. Animacja na liczbach policzonych wcześniej
// (bez danych i bez kalkulatora), formularz → /api/zgloszenie.
const KROKI = [
  { sc: 'Prefabrykacja drewniana', og: 'Pompa ciepła powietrze-woda', we: 'Rekuperacja', pv: 'Brak', INW: 221067, r: 3605, kN: 380641, EP: 115, t: 'Pierwsza wersja domu' },
  { sc: 'Prefabrykacja drewniana', og: 'Pompa ciepła powietrze-woda', we: 'Rekuperacja', pv: '3 kWp', INW: 232467, r: 2034, kN: 344898, EP: 43, t: 'Fotowoltaika: budowa drożej, rachunki i EP w dół' },
  { sc: 'Ceramika + EPS', og: 'Pompa ciepła powietrze-woda', we: 'Rekuperacja', pv: '3 kWp', INW: 224437, r: 1948, kN: 334287, EP: 41, t: 'Ściany murowane: podobny koszt, budowa dłuższa' },
  { sc: 'Ceramika + EPS', og: 'Kocioł gazowy', we: 'Grawitacyjna z kominem', pv: 'Brak', INW: 179697, r: 5149, kN: 342091, EP: 188, t: 'Gaz i komin: taniej w budowie, EP ponad limit' },
  { sc: 'Beton komórkowy + EPS', og: 'Pompa ciepła powietrze-woda', we: 'Wywiewna higrosterowana', pv: '5 kWp', INW: 209360, r: 1114, kN: 279616, EP: 50, t: 'Najkorzystniejszy wariant po 30 latach' },
];
const WIERSZE = [['sc', 'Ściany'], ['og', 'Ogrzewanie'], ['we', 'Wentylacja'], ['pv', 'Fotowoltaika']];
const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
const FMT = { INW: zl, r: zl, kN: zl, EP: v => Math.round(v) + ' / 70' };
const ruch = !matchMedia('(prefers-reduced-motion: reduce)').matches;

if (new URLSearchParams(location.search).has('osadz')) {
  document.body.classList.add('osadz');
  const wyslij = () => parent.postMessage({ wspolpraca: document.documentElement.scrollHeight }, '*');
  new ResizeObserver(wyslij).observe(document.body); addEventListener('load', wyslij);
  document.querySelectorAll('a[href^="http"]').forEach(a => a.target = '_blank');
}

{ // animacja wariantów
  const ek = document.getElementById('wsEkran'), cap = document.getElementById('wsFilmT');
  ek.innerHTML = `<div class="film-wyb">${WIERSZE.map(([k, n]) => `<div data-k="${k}"><span>${n}</span><b></b></div>`).join('')}</div>
    <div class="film-kafle"><div><span>Budowa</span><b data-v="INW"></b></div><div><span>Użytkowanie / rok</span><b data-v="r"></b></div>
    <div><span>Razem po 30 latach</span><b data-v="kN"></b></div><div data-ep><span>Energia pierwotna EP</span><b data-v="EP"></b></div></div>
    <div class="film-krok"></div>`;
  let stare = null, i = 0, timer = null;
  const pokaz = () => {
    const W = KROKI[i];
    for (const [k] of WIERSZE) { const r = ek.querySelector(`[data-k="${k}"]`), b = r.querySelector('b');
      if (b.textContent !== W[k]) { b.textContent = W[k]; if (stare) { r.classList.remove('zm'); void r.offsetWidth; r.classList.add('zm'); } } }
    for (const k of Object.keys(FMT)) {
      const b = ek.querySelector(`[data-v="${k}"]`), od = stare ? stare[k] : W[k], t0 = performance.now();
      const krok = t => { const f = ruch ? Math.min(1, (t - t0) / 900) : 1; b.textContent = FMT[k](od + (W[k] - od) * (1 - (1 - f) ** 3)); if (f < 1) requestAnimationFrame(krok); };
      requestAnimationFrame(krok);
    }
    ek.querySelector('[data-ep]').className = W.EP <= 70 ? 'ok' : 'zle';
    ek.querySelector('.film-krok').innerHTML = KROKI.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
    cap.textContent = W.t; stare = W; i = (i + 1) % KROKI.length;
  };
  pokaz();
  if (ruch) {
    const io = new IntersectionObserver(e => { if (e[0].isIntersecting) { if (!timer) timer = setInterval(pokaz, 3800); } else { clearInterval(timer); timer = null; } });
    io.observe(ek);
  } else ek.onclick = pokaz;
}

{ // film z Działki: gra, gdy widoczny
  const v = document.getElementById('wsVid');
  if (v && ruch) new IntersectionObserver(e => { e[0].isIntersecting ? v.play().catch(() => {}) : v.pause(); }, { threshold: .3 }).observe(v);
  else if (v) v.controls = true;
}

{ // formularz
  const f = document.getElementById('wsForm'), info = document.getElementById('fInfo'), btn = document.getElementById('fWyslij');
  const t0 = Date.now(), $ = id => document.getElementById(id);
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
      f.innerHTML = `<div class="ws-dzieki"><b>Dziękuję, ${imie.replace(/[<>&"]/g, '')}</b>Wiadomość dotarła. Odpowiem na adres ${email.replace(/[<>&"]/g, '')} w ciągu dwóch dni roboczych.</div>`;
      try { window.gtag?.('event', 'generate_lead'); (window.dataLayer ||= []).push({ event: 'zgloszenie_wspolpraca' }); } catch {}
    } catch (err) {
      btn.disabled = false; info.className = 'sm zle';
      info.textContent = 'Nie udało się wysłać (' + err.message + '). Napisz bezpośrednio: tgarchitekt@gmail.com';
    }
  });
}
