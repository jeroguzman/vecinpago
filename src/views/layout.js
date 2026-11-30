import { html, raw } from './html.js';
import { config } from '../config.js';

// Logo: techo de casa con una palomita (pagado) adentro.
const logo = raw(`<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
  <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--accent)"/>
  <path d="M6.5 15L16 7.5l9.5 7.5" fill="none" stroke="var(--on-accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M11.5 18.5l3.2 3.2 6-6.2" fill="none" stroke="var(--on-accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`);

export function layout({ title, body, nav = null, wide = false, bodyAttrs = '' }) {
  return html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? `${title} · VecinPago` : 'VecinPago · El mantenimiento, cobrado entre vecinos'}</title>
<meta name="description" content="Cobro de cuotas de mantenimiento para condominios, privadas y edificios con CoDi: sin comisiones, instantáneo y conciliado solo.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Young+Serif&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css">
</head>
<body ${raw(bodyAttrs)}>
${config.peyMock ? html`<div class="mockbar">Modo simulado · no se llama a la API real de pey. Configura <code>PEY_API_KEY</code> para cobrar de verdad.</div>` : ''}
<header class="topbar">
  <div class="wrap ${wide ? 'wide' : ''} topbar-in">
    <a class="brand" href="/">${logo}<span>VecinPago</span></a>
    <nav>${nav || ''}</nav>
  </div>
</header>
<main class="wrap ${wide ? 'wide' : ''}">
${body}
</main>
<div id="toasts" aria-live="polite"></div>
<script src="/app.js" defer></script>
</body>
</html>`;
}
