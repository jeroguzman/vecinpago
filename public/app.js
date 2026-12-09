(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

  function toast(msg, kind = '') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 5000);
  }

  // Sonido de "pago recibido" (sin archivos de audio).
  let audio;
  function chime() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const now = audio.currentTime;
      [880, 1318.5].forEach((f, i) => {
        const o = audio.createOscillator(); const g = audio.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, now + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.12 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.5);
        o.connect(g).connect(audio.destination); o.start(now + i * 0.12); o.stop(now + i * 0.12 + 0.55);
      });
    } catch { /* sin audio */ }
  }
  document.addEventListener('click', () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch {} }, { once: true });

  async function refreshLive(flashUnit) {
    const live = $('#live');
    if (!live) return;
    const res = await fetch(live.dataset.liveSrc, { headers: { 'X-Partial': '1' } });
    if (!res.ok) return;
    live.innerHTML = await res.text();
    applyFilter();
    if (flashUnit) {
      const tile = live.querySelector(`[data-unit="${flashUnit}"]`);
      if (tile) { tile.classList.add('flash'); tile.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
  }

  // Actualizaciones en vivo por Server-Sent Events.
  const sse = document.body.dataset.sse;
  if (sse && 'EventSource' in window) {
    const es = new EventSource(sse);
    es.addEventListener('change', (e) => {
      const d = JSON.parse(e.data);
      if (document.body.dataset.portal) {
        if (d.kind === 'payment') {
          chime();
          const u = new URL(location.href); u.searchParams.set('pagado', '1');
          setTimeout(() => location.replace(u), 400);
        }
        return;
      }
      if (d.kind === 'payment') {
        chime();
        toast(d.unitLabel ? `${d.unitLabel} pagó ${fmt.format(d.amountCents / 100)}` : `Llegó un pago de ${fmt.format(d.amountCents / 100)} sin identificar`, 'ok');
        refreshLive(d.unitId);
      } else if (d.kind === 'push') {
        toast(`Cobro push enviado a ${d.unitLabel}`);
      } else {
        refreshLive();
      }
    });
  }

  async function post(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body || {}),
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-post]');
    if (btn) {
      e.preventDefault();
      if (btn.dataset.confirm && !confirm(btn.dataset.confirm)) return;
      btn.disabled = true;
      try {
        const d = await post(btn.dataset.post);
        if (d.message) toast(d.message, 'ok');
        if (d.reload) setTimeout(() => location.reload(), 600);
      } catch (err) { toast(err.message, 'err'); }
      finally { btn.disabled = false; }
      return;
    }
    const link = e.target.closest('[data-link]');
    if (link) {
      e.preventDefault();
      link.disabled = true;
      const label = link.textContent;
      link.textContent = 'Abriendo…';
      try {
        const d = await post(link.dataset.link);
        location.href = d.url;
      } catch (err) {
        toast(err.message, 'err');
        link.disabled = false;
        link.textContent = label;
      }
      return;
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(copy.dataset.copy); toast('Link copiado'); }
      catch { prompt('Copia el link:', copy.dataset.copy); }
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-push]');
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const d = await post(form.dataset.push, { phone: form.phone.value.replace(/\D/g, '') });
      toast(d.message || 'Cobro enviado. Revisa la app de tu banco.', 'ok');
      btn.textContent = 'Reenviar';
      const w = form.querySelector('[data-waiting]');
      if (w) w.hidden = false;
    } catch (err) { toast(err.message, 'err'); }
    finally { btn.disabled = false; }
  });
  // Filtros del tablero (Todas / Pendientes / Vencidas / Pagadas). Se reaplican tras cada actualización en vivo.
  let boardFilter = 'all';
  function applyFilter() {
    document.querySelectorAll('[data-filters] button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === boardFilter)));
    document.querySelectorAll('.tiles .tile').forEach((t) => { t.hidden = boardFilter !== 'all' && t.dataset.filter !== boardFilter; });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filters] button');
    if (b) { boardFilter = b.dataset.f; applyFilter(); }
  });

  // Pestañas de forma de pago en el portal.
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tabs] [data-tab]');
    if (!tab) return;
    const card = tab.closest('[data-charge]');
    card.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    card.querySelectorAll('[data-panel]').forEach((p) => { p.toggleAttribute('data-hidden', p.dataset.panel !== tab.dataset.tab); });
  });

  // Landing: animaciones de demostración.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = $('[data-hero]');
  const steps = $('[data-steps]');
  if ((hero || steps) && !reduce) {
    let k = 0;
    const genBtn = $('[data-gen-btn]');
    const cells = steps ? [...steps.querySelectorAll('[data-gen-cells] i')] : [];
    const methods = $('[data-methods]');
    const feed = steps ? [...steps.querySelectorAll('[data-feed] li')] : [];
    const remind = $('[data-remind]');
    const tick = () => {
      if (document.hidden) return;
      k++;
      if (hero) hero.dataset.step = String(k % 7);
      if (genBtn) {
        const n = k % 12;
        cells.forEach((c, i) => c.classList.toggle('on', i < n));
        genBtn.textContent = n === 0 ? 'Generar cobro de diciembre' : n < 11 ? 'Generando cargos…' : '10 cargos creados';
        genBtn.classList.toggle('done', n === 11);
      }
      if (methods) {
        const m = Math.floor(k / 3) % 3;
        methods.querySelectorAll('.seg span').forEach((s, i) => s.classList.toggle('on', i === m));
        methods.querySelectorAll('.mpanel').forEach((p, i) => p.classList.toggle('on', i === m));
      }
      if (feed.length) { const n = k % 5; feed.forEach((li, i) => li.classList.toggle('on', i < n)); }
      if (remind) {
        const d = k % 4;
        remind.querySelectorAll('.mdays span').forEach((s, i) => { s.classList.toggle('on', i === d); s.classList.toggle('past', i < d); });
        remind.querySelectorAll('.mmsg').forEach((m, i) => m.classList.toggle('on', i === d));
      }
    };
    setInterval(tick, 1500);
  } else if (reduce) {
    if (hero) hero.dataset.step = '4';
    if (steps) {
      steps.querySelectorAll('[data-gen-cells] i').forEach((c) => c.classList.add('on'));
      steps.querySelectorAll('[data-feed] li').forEach((li) => li.classList.add('on'));
    }
  }

  // Landing: tablero de prueba.
  const tryBox = $('[data-try]');
  if (tryBox) {
    const FEE = 1850;
    const label = { ok: 'Pagado', pend: 'Pendiente', late: 'Vencido' };
    const owe = { ok: '$1,850', pend: 'Debe $1,850', late: 'Debe $3,700' };
    const money0 = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
    const tiles = [...tryBox.querySelectorAll('[data-unit]')];
    const update = () => {
      const paid = tiles.filter((t) => t.className === 'ok').length;
      const pct = `${Math.round((paid / tiles.length) * 100)}%`;
      $('[data-try-pct]', tryBox).textContent = pct;
      $('[data-try-bar]', tryBox).style.width = pct;
      $('[data-try-collected]', tryBox).textContent = money0.format(paid * FEE);
    };
    const set = (t, c) => {
      t.className = c;
      $('[data-st]', t).textContent = label[c];
      $('[data-owe]', t).textContent = owe[c];
      t.setAttribute('aria-label', `${t.dataset.unit}, ${label[c]}`);
    };
    tryBox.addEventListener('click', (e) => {
      const t = e.target.closest('[data-unit]');
      if (t && t.className !== 'ok') {
        set(t, 'ok');
        t.animate?.([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 500, easing: 'ease-out' });
        chime();
        update();
        toast(`${t.dataset.unit} pagó ${money0.format(FEE)}. Recibo guardado.`, 'ok');
        $('[data-try-live]', tryBox).textContent = `${t.dataset.unit} quedó pagado`;
      }
      if (e.target.closest('[data-try-reset]')) { tiles.forEach((x) => set(x, x.dataset.orig)); update(); }
    });
    update();
  }
})();
