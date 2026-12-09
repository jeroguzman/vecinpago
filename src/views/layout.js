import { html, raw, BANK_STATUS } from './html.js';
import { config } from '../config.js';

// Logo: techo de casa con una palomita (pagado) adentro.
export const logo = raw(`<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
  <rect x="1" y="1" width="30" height="30" rx="9" fill="#c2410c"/>
  <path d="M6.5 15L16 7.5l9.5 7.5" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M11.5 18.5l3.2 3.2 6-6.2" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`);

// Iconos de trazo (24x24, heredan el color del texto).
const ICONS = {
  board: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  home: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10l2.1 2.1M4.9 19.1l2.1-2.1m10-10l2.1-2.1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  out: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 17l5-5-5-5M15 12H3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export const icon = (name, size = 18) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);

function head(title) {
  return html`<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? `${title} | VecinPago` : 'VecinPago | Cobra el mantenimiento sin perseguir a nadie'}</title>
<meta name="description" content="Cobra el mantenimiento de tu condominio, privada o edificio con CoDi y deja que los pagos se concilien solos.">
<meta name="theme-color" content="#fbf7f2">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Young+Serif&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css">
<script>document.documentElement.className='js'</script>`;
}

const mockbar = () => (config.peyMock ? html`<div class="mockbar">Modo simulado. Configura <code>PEY_API_KEY</code> para cobrar de verdad.</div>` : '');

// Páginas públicas y del residente: barra superior clara.
export function layout({ title, body, nav = null, wide = false, bodyAttrs = '', bare = false }) {
  return html`<!doctype html>
<html lang="es" class="no-js">
<head>
${head(title)}
</head>
<body ${raw(bodyAttrs)}>
${mockbar()}
<header class="topbar">
  <div class="wrap ${wide ? 'wide' : ''} topbar-in">
    <a class="brand" href="/">${logo}<span>VecinPago</span></a>
    <nav aria-label="Principal">${nav || ''}</nav>
  </div>
</header>
${bare ? body : html`<main class="wrap ${wide ? 'wide' : ''}">${body}</main>`}
<div id="toasts" aria-live="polite"></div>
<script src="/app.js" defer></script>
</body>
</html>`;
}

// Panel de administración: barra lateral oscura con la navegación del condominio.
export function adminLayout({ title, body, condo = null, on = '', bodyAttrs = '' }) {
  const a = (href, key, ic, label) => html`<a href="${href}" class="${on === key ? 'on' : ''}" ${on === key ? raw('aria-current="page"') : ''}>${icon(ic)}${label}</a>`;
  const bank = condo && condo.bank_account_id ? (BANK_STATUS[condo.bank_status] || { label: condo.bank_status, cls: '' }) : null;
  return html`<!doctype html>
<html lang="es" class="no-js">
<head>
${head(title)}
</head>
<body ${raw(bodyAttrs)}>
<div class="shell">
  <aside class="side">
    <a class="brand" href="/admin">${logo}<span>VecinPago</span></a>
    ${condo ? html`<div class="side-condo"><span>Condominio</span><b>${condo.name}</b></div>` : ''}
    <nav aria-label="Administración">
      ${condo ? html`
        ${a(`/admin/c/${condo.id}`, 'dash', 'board', 'Cobranza')}
        ${a(`/admin/c/${condo.id}/unidades`, 'units', 'home', 'Unidades')}
        ${a(`/admin/c/${condo.id}/ajustes`, 'settings', 'gear', 'Ajustes')}
        ${a('/admin', 'all', 'list', 'Todos los condominios')}`
        : a('/admin', 'all', 'list', 'Condominios')}
      ${a('/demo', 'demo', 'eye', 'Demo público')}
      ${a('/logout', 'out', 'out', 'Salir')}
    </nav>
    ${condo ? html`<div class="side-foot">
      <div class="side-bank">
        ${bank
          ? html`<b>CLABE terminación ${condo.bank_clabe_last4}</b><span class="st ${bank.cls}">${condo.bank_status === 'ACTIVE' ? 'Activa con Banxico' : bank.label}</span>`
          : html`<b>Sin CLABE propia</b><a href="/admin/c/${condo.id}/ajustes">Registrar cuenta</a>`}
      </div>
    </div>` : ''}
  </aside>
  <main class="main">
    ${mockbar()}
    <div class="main-in">${body}</div>
  </main>
</div>
<div id="toasts" aria-live="polite"></div>
<script src="/app.js" defer></script>
</body>
</html>`;
}
