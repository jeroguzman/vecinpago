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
    } catch (err) { toast(err.message, 'err'); }
    finally { btn.disabled = false; }
  });
})();
