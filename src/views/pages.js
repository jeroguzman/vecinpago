import { html, raw, money, dateTime, dateLong, STATUS, BANK_STATUS, methodLabel, REMINDER } from './html.js';
import { layout, adminLayout } from './layout.js';
import { config } from '../config.js';

const KIND = { condominio: 'Condominio', privada: 'Privada residencial', edificio: 'Edificio de departamentos' };
const firstName = (n) => (n || '').trim().split(/\s+/)[0] || '—';
const waLink = (unit, text) => `https://wa.me/${unit.phone ? `52${unit.phone}` : ''}?text=${encodeURIComponent(text)}`;
const portalUrl = (token) => `${config.baseUrl}/r/${token}`;
const todayMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const checkIcon = (size = 20, width = 3) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`);
const arrowIcon = raw('<svg width="40" height="24" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 12h32m-8-8l8 8-8 8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>');

// QR decorativo para la landing (no es escaneable como CoDi).
function decoQr(n = 13, cell = 7) {
  let seed = 7; let rects = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const fx = x >= n - 4 ? x - (n - 4) : x; const fy = y >= n - 4 ? y - (n - 4) : y;
      const finder = (x < 4 || x >= n - 4) && (y < 4 || y >= n - 4) && !(x >= n - 4 && y >= n - 4);
      let on;
      if (finder) on = fx === 0 || fy === 0 || fx === 3 || fy === 3 || (fx > 0 && fx < 3 && fy > 0 && fy < 3 && fx === fy);
      else { seed = (seed * 37 + 11) % 101; on = seed % 3 !== 0; }
      if (on) rects += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}"/>`;
    }
  }
  return raw(`<svg width="${n * cell + 10}" height="${n * cell + 10}" viewBox="-5 -5 ${n * cell + 10} ${n * cell + 10}" fill="#2a1a10" aria-hidden="true">${rects}</svg>`);
}

const PUBLIC_NAV = html`<a class="hide-sm" href="/#como">Cómo funciona</a><a href="/demo">Demo en vivo</a><a class="hide-sm" href="/#preguntas">Preguntas</a><a class="cta" href="/admin">Entrar</a>`;

export function landing() {
  const heroUnits = [['A-101', 'ok'], ['A-102', 'ok'], ['A-201', 'pend'], ['A-202', 'ok'], ['A-301', 'ok'], ['A-302', 'pend target'],
    ['B-101', 'ok'], ['B-102', 'late'], ['B-201', 'ok'], ['B-202', 'pend'], ['B-301', 'ok'], ['B-302', 'ok']];
  const tryUnits = [['A-101', 'ok'], ['A-102', 'pend'], ['A-103', 'ok'], ['A-104', 'late'], ['B-101', 'ok'], ['B-102', 'ok'], ['B-103', 'pend'], ['B-104', 'ok'],
    ['C-101', 'pend'], ['C-102', 'ok'], ['C-103', 'ok'], ['C-104', 'late'], ['D-101', 'ok'], ['D-102', 'pend'], ['D-103', 'ok'], ['D-104', 'ok']];
  const tryLabel = { ok: 'Pagado', pend: 'Pendiente', late: 'Vencido' };
  const tryOwe = { ok: '$1,850', pend: 'Debe $1,850', late: 'Debe $3,700' };
  const faqs = [
    ['¿Los vecinos necesitan descargar algo?', 'No. Pagan desde la app de su banco con CoDi, o con el QR y el link de pago de su portal. No crean cuenta.'],
    ['¿Quién guarda el dinero?', 'Nadie más que el condominio. Cada pago llega directo a la CLABE registrada a su nombre; VecinPago nunca lo toca.'],
    ['¿Qué pasa si alguien paga solo una parte?', 'El cargo queda como parcial y su QR se vuelve a generar por lo que falta. Si paga de más, queda saldo a favor.'],
    ['¿Y si ya tengo la lista de departamentos en Excel?', 'Pégala tal cual: unidad, residente, celular y cuota. Si la unidad ya existe, se actualiza.'],
    ['¿Cómo sé quién pagó?', 'Cada pago marca su unidad en verde en el tablero al momento y guarda el recibo con la clave de rastreo SPEI.'],
  ];
  return layout({
    nav: PUBLIC_NAV,
    bare: true,
    body: html`
<main class="lp">
<section class="wrap wide lp-hero" id="inicio">
  <div>
    <span class="live-pill">Cobranza con CoDi, en tiempo real</span>
    <h1 class="display">Cobra el mantenimiento sin perseguir a <em>nadie</em>.</h1>
    <p class="lead">Cada mes, a cada departamento le llega su cuota como cobro CoDi en la app de su banco. La acepta, el dinero cae en la cuenta del condominio y su unidad se pone en verde en tu tablero.</p>
    <ul class="pills"><li>Sin capturas de pantalla</li><li>Sin cuadrar en Excel</li><li>Sin apps que descargar</li></ul>
    <div class="row">
      <a class="btn primary big" href="/demo">Ver el demo en vivo</a>
      <a class="btn big" href="#como">Cómo funciona</a>
    </div>
  </div>
  <div class="hero-art" data-hero data-step="1" role="img" aria-label="Animación: a un vecino le llega el cobro CoDi, lo paga y su departamento se pone en verde en el tablero.">
    <div class="blob"></div>
    <div class="phone" aria-hidden="true">
      <div class="phone-screen">
        <div class="phone-clock"><b>9:01</b><span>lunes 1 de diciembre</span></div>
        <div class="notif">
          <div class="notif-app"><span>Tu banco</span><span>ahora</span></div>
          <b>Solicitud de cobro CoDi</b>
          <span>Torres Jacarandas</span>
          <span style="color:#6b5646;font-size:.78rem">Mant. Dic 2026, A-302</span>
          <div class="notif-amount">$1,850.00</div>
          <div class="notif-actions"><span>Rechazar</span><span class="pay">Pagar</span></div>
        </div>
        <div class="done-card">
          <div class="check">${checkIcon(30)}</div>
          <b>Pago enviado</b>
          <small>$1,850.00 a Torres Jacarandas</small>
          <small>Rastreo SPEI 2026120190014417</small>
        </div>
      </div>
    </div>
    <div class="hero-board" aria-hidden="true">
      <div class="row between"><b class="small">Torres Jacarandas</b><span class="small muted">Diciembre</span></div>
      <div class="row" style="gap:8px;margin:6px 0 2px"><span class="pct"><span class="p-before">67%</span><span class="p-after">75%</span></span><span class="small muted">cobrado</span></div>
      <div class="bar"><i style="width:67%"></i></div>
      <div class="mini">${heroUnits.map(([u, c]) => html`<span class="${c}">${u}</span>`)}</div>
      <div class="hero-toast">A-302 pagó $1,850</div>
    </div>
  </div>
</section>

<section class="band">
  <div class="wrap wide stats">
    <div><b>Segundos</b><span>Lo que tarda un pago CoDi en llegar a la cuenta y marcarse solo.</span></div>
    <div><b>0 apps</b><span>Los vecinos pagan desde la app de su banco. No crean cuenta.</span></div>
    <div><b>Hasta 6</b><span>Recordatorios automáticos por cuota, entre 9:00 y 20:00.</span></div>
  </div>
</section>

<section class="wrap wide lp-sec" id="como">
  <span class="eyebrow">Cómo funciona</span>
  <h2>Un mes de cobranza, en cuatro pasos que se hacen solos.</h2>
  <p class="lead">Tú generas el cobro una vez. Lo demás pasa mientras haces otra cosa.</p>
  <ol class="steps" data-steps>
    <li class="step">
      <div class="step-title"><span class="step-n">1</span>Generas el cobro del mes</div>
      <div class="demo" aria-hidden="true">
        <span class="demo-btn" data-gen-btn>Generar cobro de diciembre</span>
        <div class="cells" data-gen-cells>${Array.from({ length: 10 }, () => html`<i></i>`)}</div>
      </div>
      <p>Cada unidad recibe su cargo con su propia referencia. Un clic, todo el edificio.</p>
    </li>
    <li class="step">
      <div class="step-title"><span class="step-n">2</span>Cada vecino paga como prefiera</div>
      <div class="demo" aria-hidden="true" data-methods>
        <div class="seg"><span class="on">Push</span><span>QR</span><span>Link</span></div>
        <div class="mpanel on"><div class="mcard"><b>Solicitud de cobro CoDi</b><br><span class="muted">Mant. Dic, B-104</span><div class="rowx"><span class="big">$1,850</span><span class="tag-pay">Pagar</span></div></div></div>
        <div class="mpanel"><div class="mqr">${decoQr()}<span class="muted">Escanea con la app de tu banco, en “Pagar con QR”.</span></div></div>
        <div class="mpanel"><div class="mcard"><span class="muted">Link de pago de B-104</span><div class="mlink"><span>Pagar con CoDi</span><span>Pagar con tarjeta</span></div></div></div>
      </div>
      <p>Notificación en su banco, QR en su portal o link de pago para quien le ayuda a pagar.</p>
    </li>
    <li class="step">
      <div class="step-title"><span class="step-n">3</span>El pago se concilia solo</div>
      <div class="demo" aria-hidden="true">
        <div class="row" style="gap:6px;font-weight:600;margin-bottom:8px"><span class="live-dot"></span>Pagos en vivo</div>
        <ul class="mfeed" data-feed>
          <li><span><b>A-302</b> <span class="muted">Push CoDi</span></span><b class="amt">+$1,850</b></li>
          <li><span><b>B-104</b> <span class="muted">QR CoDi</span></span><b class="amt">+$1,850</b></li>
          <li><span><b>C-201</b> <span class="muted">Link</span></span><b class="amt">+$2,100</b></li>
        </ul>
      </div>
      <p>El banco avisa, la unidad se pone en verde y el recibo queda con su clave de rastreo SPEI.</p>
    </li>
    <li class="step">
      <div class="step-title"><span class="step-n">4</span>Recuerda a quien falta</div>
      <div class="demo" aria-hidden="true" data-remind>
        <div class="mdays"><span class="on">Día 7</span><span>Día 9</span><span>Día 10</span><span>Día 13</span></div>
        <div class="mmsg on">Hola Luis, tu cuota de diciembre vence el día 10. Te mandamos el cobro a tu banco.</div>
        <div class="mmsg">Faltan pocos días: tu cobro CoDi de $1,850 sigue esperando en tu banco.</div>
        <div class="mmsg">Hoy vence tu cuota de mantenimiento. Acepta el cobro en tu banco y listo.</div>
        <div class="mmsg">Tu cuota de diciembre está vencida. Puedes pagarla desde tu portal o tu banco.</div>
      </div>
      <p>Antes de vencer, el día que vence y después. Solo a quien no ha pagado.</p>
    </li>
  </ol>
</section>

<section class="wrap wide" id="prueba">
  <div class="try" data-try>
    <div>
      <span class="eyebrow paid">Pruébalo aquí</span>
      <h2>Toca un departamento pendiente y págalo.</h2>
      <p class="lead" style="font-size:1.05rem;margin-bottom:24px">Así ve la administración su tablero cuando llegan los pagos. En el demo en vivo el cobro es real y lo pagas desde tu banco.</p>
      <div class="try-kpis">
        <div><b data-try-pct>63%</b><span>Cobranza de diciembre</span><div class="bar"><i data-try-bar style="width:63%"></i></div></div>
        <div><b data-try-collected>$18,500</b><span>Recaudado</span></div>
      </div>
      <div class="row">
        <a class="btn primary" href="/demo">Abrir el demo con cobro real</a>
        <button class="btn" type="button" data-try-reset>Reiniciar</button>
      </div>
    </div>
    <div>
      <div class="legend" style="margin-bottom:14px"><span class="chip ok">Pagado</span><span class="chip pend">Pendiente</span><span class="chip due">Vencido</span></div>
      <div class="try-tiles">${tryUnits.map(([u, c]) => html`<button type="button" class="${c}" data-unit="${u}" data-orig="${c}" aria-label="${u}, ${tryLabel[c]}"><b>${u}</b><span data-st>${tryLabel[c]}</span><span data-owe>${tryOwe[c]}</span></button>`)}</div>
      <div class="sr-only" aria-live="polite" data-try-live></div>
    </div>
  </div>
</section>

<section class="money" id="dinero">
  <div class="wrap wide">
    <span class="eyebrow">Tu dinero</span>
    <h2>El dinero va directo a la cuenta del condominio. Nosotros nunca lo tocamos.</h2>
    <p class="lead">Los pagos viajan por CoDi y SPEI, la infraestructura de Banco de México. VecinPago solo escucha el aviso del pago para marcar la unidad.</p>
    <div class="flow">
      <div><b>El vecino</b><span>Acepta el cobro en la app de su banco.</span></div>
      ${arrowIcon}
      <div class="dark"><b>CoDi y SPEI</b><span>Banxico mueve el dinero en segundos.</span></div>
      ${arrowIcon}
      <div class="green"><b>La CLABE del condominio</b><span>El dinero llega a su cuenta, a su nombre.</span></div>
    </div>
    <div class="listener"><b>VecinPago</b><span>Recibe el aviso del pago, marca la unidad en verde y guarda el recibo con su clave de rastreo.</span></div>
  </div>
</section>

<section class="wrap wide duo">
  <div class="dark">
    <span class="eyebrow mango">Para la administración</span>
    <h3>Sabes quién pagó sin preguntar.</h3>
    <ul class="checks">
      <li>${checkIcon()}Porcentaje de cobranza en tiempo real.</li>
      <li>${checkIcon()}Lista de morosos y desde cuándo deben.</li>
      <li>${checkIcon()}Importa las unidades pegando desde Excel.</li>
      <li>${checkIcon()}Pagos sin identificar, separados para revisarlos.</li>
    </ul>
  </div>
  <div>
    <span class="eyebrow paid">Para los vecinos</span>
    <h3>Pagar toma lo que tarda el elevador.</h3>
    <ul class="checks">
      <li>${checkIcon()}Un link privado con su saldo y su QR.</li>
      <li>${checkIcon()}Sin descargar nada ni crear cuenta.</li>
      <li>${checkIcon()}Recibo con clave de rastreo, listo para imprimir.</li>
      <li>${checkIcon()}Si paga una parte, el QR se ajusta a lo que falta.</li>
    </ul>
  </div>
</section>

<section class="wrap faq" id="preguntas">
  <h2>Preguntas frecuentes</h2>
  ${faqs.map(([q, a], i) => html`<details ${i === 0 ? raw('open') : ''}><summary>${q}</summary><p>${a}</p></details>`)}
</section>

<section class="wrap wide">
  <div class="cta-band">
    <div style="flex:1 1 420px">
      <h2>Este mes, que el tablero se ponga verde solo.</h2>
      <p>Crea tu condominio, importa las unidades y genera el primer cobro hoy.</p>
    </div>
    <div class="row">
      <a class="btn big light" href="/demo">Ver el demo en vivo</a>
      <a class="btn big on-dark" href="/admin">Entrar como administrador</a>
    </div>
  </div>
</section>
</main>
<footer class="site-foot">
  <div class="wrap wide">
    <span><b style="color:var(--text)">VecinPago</b>, cobranza de mantenimiento para condominios, privadas y edificios.</span>
    <span>CoDi® es una marca de Banco de México.</span>
  </div>
</footer>`,
  });
}

export function login({ error }) {
  return layout({
    title: 'Entrar',
    nav: html`<a href="/">Inicio</a><a href="/demo">Demo en vivo</a>`,
    body: html`
<div class="card" style="max-width:420px;margin:48px auto;padding:28px;border-radius:var(--r-lg)">
  <span class="eyebrow">Administración</span>
  <h1 style="margin-top:6px">Entra a tu tablero</h1>
  <p class="muted">Gestiona la cobranza de tus condominios.</p>
  ${error ? html`<div class="alert due">${error}</div>` : ''}
  <form method="post" action="/login">
    <div class="field"><label for="pw">Contraseña</label><input id="pw" name="password" type="password" autofocus required></div>
    <button class="btn primary block big">Entrar</button>
  </form>
</div>`,
  });
}

export function condoList({ condos, flash }) {
  const hasSample = condos.some((c) => c.sample);
  return adminLayout({
    title: 'Condominios',
    on: 'all',
    body: html`
<div class="page-head"><div><span class="muted small">Administración</span><h1>Tus condominios</h1></div></div>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
<div class="stack" style="margin-top:16px">
${condos.map((c) => html`
  <div class="card condo-row">
    <a class="condo-main" href="/admin/c/${c.id}">
      <h2>${c.name}</h2>
      <span class="muted small">${KIND[c.kind] || 'Condominio'}, ${c.units} unidades, cuota de ${money(c.default_fee_cents)}</span>
    </a>
    <div class="row condo-chips">
      ${c.is_demo ? html`<span class="chip accent">Demo público</span>` : ''}
      ${c.sample ? html`<span class="chip plain">Datos de ejemplo</span>` : ''}
      <span class="chip ${c.pct >= 80 ? 'ok' : c.pct >= 40 ? 'pend' : 'due'}">${c.pct}% cobrado</span>
    </div>
    <div class="row condo-actions">
      <a class="btn sm primary" href="/admin/c/${c.id}">Abrir</a>
      <a class="btn sm" href="/admin/c/${c.id}/ajustes">Editar</a>
      ${c.is_demo
        ? html`<form method="post" action="/admin/c/${c.id}/quitar-demo"><input type="hidden" name="back" value="/admin"><button class="btn sm">Quitar del demo</button></form>`
        : html`<form method="post" action="/admin/c/${c.id}/demo"><input type="hidden" name="back" value="/admin"><button class="btn sm">Usar como demo</button></form>`}
      <a class="btn sm danger-text" href="/admin/c/${c.id}/ajustes#eliminar">Eliminar</a>
    </div>
  </div>`)}
  ${condos.length ? '' : html`<div class="card"><p class="muted" style="margin:0">Todavía no tienes condominios. Crea el primero abajo.</p></div>`}
  <form class="card" method="post" action="/admin/condos">
    <h2>Nuevo condominio, privada o edificio</h2>
    <div class="fields">
      <div class="field"><label for="n-name">Nombre</label><input id="n-name" name="name" required placeholder="Privada Los Olivos"></div>
      <div class="field"><label for="n-kind">Tipo</label><select id="n-kind" name="kind"><option value="condominio">Condominio</option><option value="privada">Privada residencial</option><option value="edificio">Edificio de departamentos</option></select></div>
      <div class="field"><label for="n-fee">Cuota mensual (MXN)</label><input id="n-fee" name="fee" type="number" min="0" step="0.01" required placeholder="1850"></div>
      <div class="field"><label for="n-due">Día de vencimiento</label><input id="n-due" name="due_day" type="number" min="1" max="28" value="10"></div>
    </div>
    <div class="field"><label for="n-addr">Dirección (opcional)</label><input id="n-addr" name="address"></div>
    <button class="btn primary">Crear</button>
  </form>
  ${hasSample ? '' : html`<form class="card row between" method="post" action="/admin/condos/ejemplo">
    <div><h2 style="margin:0 0 2px">Condominio de ejemplo</h2><p class="small muted" style="margin:0">Crea "Torres Jacarandas", con 24 departamentos, historial ficticio y cobros de prueba de ${money(Math.round(config.demoAmount * 100))}.</p></div>
    <button class="btn">Crear ejemplo</button>
  </form>`}
</div>`,
  });
}

function bankChip(condo) {
  if (!condo.bank_account_id) return '';
  const s = BANK_STATUS[condo.bank_status] || { label: condo.bank_status, cls: '' };
  return html`<span class="chip ${s.cls}">CLABE terminación ${condo.bank_clabe_last4}${condo.bank_status === 'ACTIVE' ? '' : `, ${s.label}`}</span>`;
}

// Estado que se muestra en el tablero: un cargo sin pagar después de su vencimiento es "vencido".
function tileStatus(t, period) {
  if (!t.status) return null;
  if (t.status !== 'paid' && period?.due_date && period.due_date < todayMx()) return 'late';
  return t.status;
}
const FILTER = { paid: 'paid', pending: 'due', partial: 'due', late: 'late' };

function tilesView({ tiles, demo, admin, condo, period }) {
  return html`<div class="tiles">
  ${tiles.map((t) => {
    const st = tileStatus(t, period);
    const s = STATUS[st] || { cls: '', label: 'Sin cargo' };
    const href = admin ? `/admin/c/${condo.id}/u/${t.unit_id}` : demo && t.payable ? `/r/${t.token}?demo=1` : null;
    const owe = st === 'paid' ? money(t.amount_cents) : `Debe ${money(t.amount_cents - t.paid_cents)}`;
    const inner = html`<b>${t.label}</b>${demo ? '' : html`<span>${firstName(t.resident_name)}</span>`}<span class="st">${s.label}</span>${st ? html`<span class="num">${owe}</span>` : ''}`;
    return href
      ? html`<a class="tile ${s.cls}" data-unit="${t.unit_id}" data-filter="${FILTER[st] || 'none'}" href="${href}" title="${t.label}: ${s.label}">${inner}</a>`
      : html`<div class="tile ${s.cls}" data-unit="${t.unit_id}" data-filter="${FILTER[st] || 'none'}" title="${t.label}: ${s.label}">${inner}</div>`;
  })}
  </div>`;
}

const shortDay = (iso) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00Z`));

function reminderCard(condo, r) {
  if (!condo.reminders_on) {
    return html`<div class="card"><h2>Recordatorios</h2><p class="small muted" style="margin:0">Desactivados. <a href="/admin/c/${condo.id}/ajustes#recordatorios">Activarlos</a></p></div>`;
  }
  const d = condo.due_day;
  const days = [];
  if (condo.remind_before_days > 0) days.push(['Antes', `Día ${Math.max(1, d - condo.remind_before_days)}`]);
  if (condo.remind_on_due) days.push(['Vence', `Día ${d}`]);
  if (condo.remind_after_days > 0) days.push(['Después', `Cada ${condo.remind_after_days} d`]);
  return html`<div class="card"><h2>Recordatorios</h2>
    <p class="small" style="margin:0">${r?.next ? html`Próximo envío: <b>${shortDay(r.next)}</b> a ${r.count} ${r.count === 1 ? 'unidad' : 'unidades'}` : html`<span class="muted">No hay recordatorios pendientes.</span>`}</p>
    ${days.length ? html`<div class="days">${days.map(([k, v], i) => html`<span class="${i === 0 ? 'next' : ''}" title="${k}">${v}</span>`)}</div>` : ''}
    ${r?.recent.length ? html`<ul class="feed">${r.recent.map((x) => html`<li><span class="small"><b>${x.unit_label}</b>, ${REMINDER[x.kind].toLowerCase()}<br><span class="muted">${shortDay(x.day)}</span></span><span class="chip ${x.ok ? 'ok' : 'due'}">${x.ok ? 'Enviado' : 'Error'}</span></li>`)}</ul>` : ''}
    <a class="small" href="/admin/c/${condo.id}/ajustes#recordatorios">Configurar</a></div>`;
}

function ring(pct) {
  const c = 2 * Math.PI * 26;
  return raw(`<svg class="ring" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle class="track" cx="32" cy="32" r="26"/><circle class="val" cx="32" cy="32" r="26" stroke-dasharray="${((c * (pct || 0)) / 100).toFixed(1)} ${c.toFixed(1)}"/></svg>`);
}

export function dashboardLive({ condo, period, stats, tiles, feed, unmatched, delinquents, admin, demo, reminders }) {
  return html`
<div class="kpis">
  <div class="kpi ring-kpi">${ring(stats.pct)}<div><div class="v">${stats.pct || 0}%</div><div class="l">Cobranza de ${period.name.toLowerCase()}</div></div></div>
  <div class="kpi"><div class="v paid">${money(stats.collected)}</div><div class="l">Recaudado</div></div>
  <div class="kpi"><div class="v pending">${money(stats.pending)}</div><div class="l">Por cobrar, vence el ${dateLong(period.due_date)}</div></div>
  <div class="kpi"><div class="v">${stats.paid_units || 0}<span class="muted" style="font-size:1.1rem"> / ${stats.units || 0}</span></div><div class="l">Unidades al corriente</div></div>
</div>
<div class="dash-grid">
  <div class="card">
    <div class="board-head">
      <h2>${period.name}</h2>
      <div class="seg" role="group" aria-label="Filtrar unidades" data-filters>
        <button type="button" data-f="all" aria-pressed="true">Todas</button>
        <button type="button" data-f="due" aria-pressed="false">Pendientes</button>
        <button type="button" data-f="late" aria-pressed="false">Vencidas</button>
        <button type="button" data-f="paid" aria-pressed="false">Pagadas</button>
      </div>
    </div>
    ${tilesView({ tiles, demo, admin, condo, period })}
    <p class="small muted" style="margin:14px 0 0">${demo
      ? 'Toca un departamento pendiente para abrir su portal de residente y pagarlo con CoDi.'
      : 'Toca una unidad para ver sus cargos, mandarle el cobro o copiar su link.'}</p>
  </div>
  <div class="stack">
    <div class="card">
      <h2><span class="live-dot"></span>Pagos en vivo</h2>
      ${feed.length ? html`<ul class="feed">${feed.map((p) => html`<li><span><b>${p.unit_label || 'Sin identificar'}</b><br><span class="small muted">${methodLabel(p.method)}, ${dateTime(p.date_paid)}</span></span><span class="amt">+${money(p.amount_cents)}</span></li>`)}</ul>`
        : html`<p class="muted small" style="margin:0">Todavía no hay pagos este periodo. Aparecen aquí en cuanto llegan.</p>`}
    </div>
    ${admin && !condo.sample ? reminderCard(condo, reminders) : ''}
    ${delinquents.length ? html`<div class="card tint-late"><h2>Morosos, 2 meses o más</h2><ul class="feed">${delinquents.map((d) => html`<li><span>${admin ? html`<a href="/admin/c/${condo.id}/u/${d.id}"><b>${d.label}</b></a>` : html`<b>${d.label}</b>`}<br><span class="small muted">${d.periods_due} meses</span></span><b class="num">${money(d.owed)}</b></li>`)}</ul></div>` : ''}
    ${admin && unmatched.length ? html`<div class="card"><h2>Pagos sin identificar</h2><p class="small muted">Llegaron a la cuenta pero no corresponden a un cargo de VecinPago.</p><ul class="feed">${unmatched.map((p) => html`<li><span class="small">${p.concept || '—'}<br><span class="muted">${dateTime(p.date_paid)}</span></span><b class="num">${money(p.amount_cents)}</b></li>`)}</ul></div>` : ''}
  </div>
</div>`;
}

export function dashboard(data) {
  const { condo, periods, period, admin, demo, nextKeyName, unitsCount } = data;
  const header = html`
<div class="page-head">
  <div>
    <span class="muted small">${KIND[condo.kind] || 'Condominio'}${condo.address ? `, ${condo.address}` : ''}</span>
    <h1>${condo.name}</h1>
    <div class="row">${admin ? '' : bankChip(condo)}<span class="chip plain">Cuota ${money(condo.default_fee_cents)}</span>${admin && condo.is_demo ? html`<a class="chip accent" href="/demo" style="text-decoration:none">Demo público</a>` : ''}</div>
  </div>
  <div class="row">
    ${periods.length ? html`<form method="get" class="row"><select name="p" onchange="this.form.submit()" aria-label="Periodo" style="width:auto">${periods.map((p) => html`<option value="${p.id}" ${p.id === period?.id ? raw('selected') : ''}>${p.name}</option>`)}</select></form>` : ''}
    ${admin && period ? html`<button class="btn noprint" data-post="/admin/c/${condo.id}/p/${period.id}/push" data-confirm="¿Enviar la notificación de cobro CoDi a todas las unidades pendientes con celular?">Enviar cobro a pendientes</button>` : ''}
    ${admin ? html`<form method="post" action="/admin/c/${condo.id}/periodo" class="noprint"><button class="btn primary">Generar cobro de ${nextKeyName}</button></form>` : ''}
  </div>
</div>`;

  const anyPayable = (data.tiles || []).some((t) => t.payable);
  const demoBox = demo ? html`
<div class="card" style="margin-top:18px;border-color:var(--accent);background:var(--accent-soft)">
  <div class="row between">
    <div style="max-width:620px">
      <h2 style="margin:0 0 4px">Paga una unidad y mira el tablero</h2>
      <p style="margin:0;color:var(--accent-ink)">${condo.sample
        ? `El edificio es de ejemplo, pero los cobros son reales. Elige un departamento pendiente, págalo con ${money(Math.round(config.demoAmount * 100))} desde la app de tu banco y mira cómo cambia el tablero.`
        : 'Los cobros de este condominio son reales. Elige una unidad pendiente, paga su cuota desde la app de tu banco y mira cómo cambia el tablero.'}</p>
    </div>
    ${anyPayable
      ? html`<a class="btn primary big" href="/demo/probar">Pagar una unidad</a>`
      : html`<span class="chip ok">Todas las unidades están al corriente</span>`}
  </div>
</div>` : '';

  const live = period
    ? html`<div id="live" data-live-src="${data.liveSrc}">${dashboardLive(data)}</div>`
    : html`<div class="card" style="margin-top:18px"><h2>Aún no hay cobros</h2><p class="muted" style="margin:0">${unitsCount ? 'Genera el cobro del mes para crear el cargo de cada unidad.' : html`Primero <a href="/admin/c/${condo.id}/unidades">agrega las unidades</a>.`}</p></div>`;

  const body = html`${header}${demoBox}${live}`;
  const bodyAttrs = `data-sse="/events/condo/${condo.id}"`;
  return admin
    ? adminLayout({ title: condo.name, condo, on: 'dash', bodyAttrs, body })
    : layout({ title: condo.name, wide: true, nav: html`<a href="/">Inicio</a><a class="cta" href="/admin">Administradores</a>`, bodyAttrs, body });
}

export function unitsPage({ condo, units, flash }) {
  return adminLayout({
    title: `Unidades de ${condo.name}`,
    condo,
    on: 'units',
    body: html`
<div class="page-head"><div><span class="muted small">${condo.name}</span><h1>Unidades</h1></div><span class="chip plain">${units.length} activas</span></div>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
<div class="card" style="margin-top:16px">
  <div class="tablewrap"><table>
    <thead><tr><th>Unidad</th><th>Residente</th><th>Celular CoDi</th><th class="r">Cuota</th><th class="r">Saldo</th><th class="r">Acciones</th></tr></thead>
    <tbody>
    ${units.map((u) => html`<tr>
      <td><a href="/admin/c/${condo.id}/u/${u.id}"><b>${u.label}</b></a></td>
      <td>${u.resident_name || html`<span class="muted">—</span>`}</td>
      <td class="num">${u.phone || html`<span class="muted">sin celular</span>`}</td>
      <td class="r num">${money(u.fee_cents ?? condo.default_fee_cents)}</td>
      <td class="r">${u.balance > 0 ? html`<span class="chip pend num">Debe ${money(u.balance)}</span>` : u.balance < 0 ? html`<span class="chip ok num">A favor ${money(-u.balance)}</span>` : html`<span class="chip ok">Al corriente</span>`}</td>
      <td class="r"><div class="row" style="justify-content:flex-end">
        <button class="btn sm" data-copy="${portalUrl(u.token)}">Copiar link</button>
        <a class="btn sm" target="_blank" rel="noopener" href="${waLink(u, `Hola ${firstName(u.resident_name)}, este es tu portal de mantenimiento de ${condo.name}. Ahí puedes ver tu saldo y pagar con CoDi: ${portalUrl(u.token)}`)}">WhatsApp</a>
      </div></td>
    </tr>`)}
    </tbody>
  </table></div>
  ${units.length ? '' : html`<p class="muted" style="margin:0">Aún no hay unidades. Agrégalas una por una o importa tu lista.</p>`}
</div>
<div class="grid2" style="margin-top:16px">
  <form class="card" method="post" action="/admin/c/${condo.id}/unidades">
    <h2>Agregar una unidad</h2>
    <div class="field"><label for="u-label">Unidad</label><input id="u-label" name="label" required placeholder="Torre A 302 o Casa 14"></div>
    <div class="field"><label for="u-name">Residente</label><input id="u-name" name="resident_name"></div>
    <div class="fields">
      <div class="field"><label for="u-phone">Celular (10 dígitos)</label><input id="u-phone" name="phone" inputmode="numeric" pattern="[0-9 ]{10,14}" placeholder="5512345678"></div>
      <div class="field"><label for="u-fee">Cuota especial (opcional)</label><input id="u-fee" name="fee" type="number" min="0" step="0.01" placeholder="${(condo.default_fee_cents / 100).toFixed(2)}"></div>
    </div>
    <button class="btn primary">Agregar</button>
  </form>
  <form class="card" method="post" action="/admin/c/${condo.id}/unidades/importar">
    <h2>Importar lista</h2>
    <p class="small muted">Una unidad por renglón: <code>unidad, residente, celular, cuota</code>. Puedes pegar desde Excel o Google Sheets. Si la unidad ya existe, se actualiza.</p>
    <label for="u-csv" class="sr-only">Lista de unidades</label>
    <textarea id="u-csv" name="csv" placeholder="A-101, María López, 5512345678&#10;A-102, José Pérez, 5598765432, 2100"></textarea>
    <button class="btn primary" style="margin-top:10px">Importar</button>
  </form>
</div>`,
  });
}

export function unitDetail({ condo, unit, charges, payments, reminders = [], balance }) {
  return adminLayout({
    title: unit.label,
    condo,
    on: 'units',
    body: html`
<a href="/admin/c/${condo.id}/unidades" class="small">← Unidades</a>
<div class="page-head" style="margin-top:8px">
  <div><h1 style="margin:0">${unit.label}</h1><span class="muted">${unit.resident_name || 'Sin residente'}, ${unit.phone ? `cel. ${unit.phone}` : 'sin celular'}</span></div>
  <div class="row">
    <a class="btn" href="/r/${unit.token}" target="_blank">Ver portal del residente</a>
    <button class="btn" data-copy="${portalUrl(unit.token)}">Copiar link</button>
  </div>
</div>
<div class="kpis"><div class="kpi"><div class="v ${balance > 0 ? 'pending' : 'paid'}">${balance > 0 ? money(balance) : 'Al corriente'}</div><div class="l">${balance < 0 ? `Saldo a favor ${money(-balance)}` : 'Saldo pendiente'}</div></div></div>
<div class="card">
  <h2>Cargos</h2>
  <div class="tablewrap"><table>
    <thead><tr><th>Periodo</th><th>Estado</th><th class="r">Monto</th><th class="r">Pagado</th><th class="r">Push</th><th class="r"></th></tr></thead>
    <tbody>${charges.map((c) => html`<tr>
      <td>${c.period_name}${c.is_sample ? html` <span class="chip plain">ejemplo</span>` : ''}</td>
      <td><span class="chip ${STATUS[c.status].cls}">${STATUS[c.status].label}</span></td>
      <td class="r num">${money(c.amount_cents)}</td>
      <td class="r num">${money(c.paid_cents)}</td>
      <td class="r small muted">${c.push_count ? `${c.push_count}, el último el ${dateTime(c.last_push_at)}` : '—'}</td>
      <td class="r">${c.status !== 'paid' && !c.is_sample && unit.phone ? html`<button class="btn sm" data-post="/admin/charges/${c.id}/push">Enviar push</button>` : ''}
        ${c.status !== 'paid' && config.peyMock && !c.is_sample ? html`<button class="btn sm" data-post="/dev/simulate/${c.id}">Simular pago</button>` : ''}</td>
    </tr>`)}</tbody>
  </table></div>
</div>
<div class="card">
  <h2>Pagos</h2>
  ${payments.length ? html`<div class="tablewrap"><table>
    <thead><tr><th>Fecha</th><th>Método</th><th>Clave de rastreo</th><th class="r">Monto</th><th></th></tr></thead>
    <tbody>${payments.map((p) => html`<tr><td>${dateTime(p.date_paid)}</td><td>${methodLabel(p.method)}</td><td class="num small">${p.tracking_key || '—'}</td><td class="r num">${money(p.amount_cents)}</td><td class="r"><a class="btn sm" href="/r/${unit.token}/recibo/${p.id}">Recibo</a></td></tr>`)}</tbody>
  </table></div>` : html`<p class="muted" style="margin:0">Sin pagos registrados.</p>`}
</div>
${reminders.length ? html`<div class="card">
  <h2>Recordatorios automáticos</h2>
  <div class="tablewrap"><table>
    <thead><tr><th>Día</th><th>Cuota</th><th>Tipo</th><th>Resultado</th></tr></thead>
    <tbody>${reminders.map((r) => html`<tr><td>${dateLong(r.day)}</td><td>${r.period_name}</td><td>${REMINDER[r.kind]}</td><td>${r.ok ? html`<span class="chip ok">Enviado</span>` : html`<span class="chip due" title="${r.error || ''}">Error</span>`}</td></tr>`)}</tbody>
  </table></div>
</div>` : ''}`,
  });
}

export function settingsPage({ condo, flash, error, testClabe, counts }) {
  const s = BANK_STATUS[condo.bank_status];
  return adminLayout({
    title: `Ajustes de ${condo.name}`,
    condo,
    on: 'settings',
    body: html`
<div class="page-head"><div><span class="muted small">${condo.name}</span><h1>Ajustes</h1></div></div>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
${error ? html`<div class="alert due">${error}</div>` : ''}
<form class="card" method="post" action="/admin/c/${condo.id}/ajustes" style="margin-top:16px">
  <h2>Datos del condominio</h2>
  <p class="small muted">El cambio de cuota aplica a los cobros que generes de aquí en adelante.</p>
  <div class="fields">
    <div class="field"><label for="s-name">Nombre</label><input id="s-name" name="name" value="${condo.name}" required></div>
    <div class="field"><label for="s-kind">Tipo</label><select id="s-kind" name="kind">${['condominio', 'privada', 'edificio'].map((k) => html`<option value="${k}" ${condo.kind === k ? raw('selected') : ''}>${KIND[k]}</option>`)}</select></div>
    <div class="field"><label for="s-fee">Cuota mensual (MXN)</label><input id="s-fee" name="fee" type="number" min="0" step="0.01" value="${(condo.default_fee_cents / 100).toFixed(2)}"></div>
    <div class="field"><label for="s-due">Día de vencimiento</label><input id="s-due" name="due_day" type="number" min="1" max="28" value="${condo.due_day}"></div>
  </div>
  <div class="field"><label for="s-addr">Dirección</label><input id="s-addr" name="address" value="${condo.address || ''}"></div>
  <button class="btn primary">Guardar</button>
</form>
<form class="card" id="recordatorios" method="post" action="/admin/c/${condo.id}/recordatorios">
  <h2>Recordatorios automáticos</h2>
  ${condo.sample
    ? html`<p class="muted" style="margin:0">El condominio de ejemplo no manda recordatorios.</p>`
    : html`<p class="small muted">A las unidades que no han pagado se les vuelve a mandar el cobro CoDi a su celular. Se envían entre 9:00 y 20:00 (hora del centro),
      como máximo 6 veces por cuota y hasta un mes después del vencimiento.</p>
  <label class="check-row"><input type="checkbox" name="reminders_on" value="1" ${condo.reminders_on ? raw('checked') : ''}> Mandar recordatorios automáticos</label>
  <div class="fields">
    <div class="field"><label for="s-before">Días antes de vencer (0 = no)</label><input id="s-before" name="remind_before_days" type="number" min="0" max="15" value="${condo.remind_before_days}"></div>
    <div class="field"><label for="s-after">Después de vencer, cada (días, 0 = no)</label><input id="s-after" name="remind_after_days" type="number" min="0" max="15" value="${condo.remind_after_days}"></div>
  </div>
  <label class="check-row"><input type="checkbox" name="remind_on_due" value="1" ${condo.remind_on_due ? raw('checked') : ''}> También el día que vence (día ${condo.due_day})</label>
  <button class="btn primary" style="margin-top:6px">Guardar recordatorios</button>`}
</form>
<div class="card">
  <h2>Cuenta que recibe los pagos</h2>
  <p class="muted">Los pagos CoDi llegan directo a esta CLABE: VecinPago nunca toca el dinero.
  Registrar una cuenta nueva con Banxico tarda hasta 5 días hábiles.</p>
  ${condo.bank_account_id
    ? html`<div class="alert ${s?.cls || ''}">CLABE terminación ${condo.bank_clabe_last4} (${condo.bank_alias}): ${s?.label || condo.bank_status}
        <form method="post" action="/admin/c/${condo.id}/banco/refrescar" style="display:inline"><button class="btn sm" style="margin-left:8px">Actualizar estado</button></form></div>`
    : html`<div class="alert">Este condominio todavía no tiene CLABE propia. Mientras tanto, los pagos llegan a la cuenta que diste de alta en pey.</div>`}
  <div class="grid2">
    <form method="post" action="/admin/c/${condo.id}/banco/prueba" class="card" style="background:var(--bg)">
      <h3>Probar hoy mismo</h3>
      <p class="small muted">Usa la CLABE pública de prueba de pey (${testClabe.clabe}). Se activa de inmediato.
      <b>Los pagos que lleguen ahí no se devuelven</b>: usa montos de $0.01.</p>
      <button class="btn">Usar CLABE de prueba de pey</button>
    </form>
    <form method="post" action="/admin/c/${condo.id}/banco" class="card" style="background:var(--bg)">
      <h3>CLABE del condominio</h3>
      <div class="field"><label for="b-alias">Alias</label><input id="b-alias" name="alias" required placeholder="Cuenta mantenimiento"></div>
      <div class="field"><label for="b-name">Titular</label><input id="b-name" name="name" required placeholder="Asociación de Condóminos ..."></div>
      <div class="field"><label for="b-clabe">CLABE (18 dígitos)</label><input id="b-clabe" name="clabe" required inputmode="numeric" pattern="[0-9]{18}"></div>
      <div class="fields">
        <div class="field"><label for="b-entity">Tipo</label><select id="b-entity" name="entity"><option value="BUSINESS">Persona moral</option><option value="PERSON">Persona física</option></select></div>
        <div class="field"><label for="b-rfc">RFC (opcional)</label><input id="b-rfc" name="taxId" maxlength="13"></div>
      </div>
      <button class="btn primary">Registrar CLABE</button>
    </form>
  </div>
</div>
<div class="card" id="demo">
  <h2>Demo público</h2>
  ${condo.is_demo
    ? html`<div class="alert accent">Este condominio es el que se muestra en <a href="/demo">/demo</a>.</div>
      <form method="post" action="/admin/c/${condo.id}/quitar-demo"><input type="hidden" name="back" value="/admin/c/${condo.id}/ajustes"><button class="btn">Quitar del demo</button></form>`
    : html`<p class="muted">La página <a href="/demo">/demo</a> muestra el tablero de un condominio para que cualquiera pruebe un cobro real. Solo puede haber uno a la vez.</p>
      ${condo.sample ? '' : html`<div class="alert warn">Si lo usas como demo, cualquiera con el link verá el tablero y podrá abrir el portal de las unidades con cobros pendientes para pagarlas por el monto real de la cuota. Los nombres de los residentes no se muestran en el tablero.</div>`}
      <form method="post" action="/admin/c/${condo.id}/demo"><input type="hidden" name="back" value="/admin/c/${condo.id}/ajustes"><button class="btn primary">Usar como demo</button></form>`}
</div>
<form class="card danger-zone" id="eliminar" method="post" action="/admin/c/${condo.id}/eliminar">
  <h2>Eliminar condominio</h2>
  <p class="muted">Se borran sus ${counts.units} unidades, ${counts.charges} cobros y ${counts.payments} pagos registrados, junto con los links de los residentes y sus recibos. No se puede deshacer.
  El dinero que ya se cobró sigue en la cuenta bancaria.</p>
  <div class="field"><label for="confirm">Para confirmar, escribe <b>${condo.name}</b></label><input id="confirm" name="confirm" autocomplete="off" required></div>
  <button class="btn danger">Eliminar definitivamente</button>
</form>`,
  });
}

function dueHint(iso) {
  const days = Math.round((new Date(`${iso}T12:00:00Z`) - new Date(`${todayMx()}T12:00:00Z`)) / 86400000);
  if (days > 1) return `Vence el ${dateLong(iso)}, en ${days} días.`;
  if (days === 1) return `Vence mañana, ${dateLong(iso)}.`;
  if (days === 0) return 'Vence hoy.';
  return `Venció el ${dateLong(iso)}.`;
}

export function portal({ unit, condo, charges, payments, balance, qrs, demo, justPaid, confirming }) {
  const payable = charges.filter((c) => c.status !== 'paid' && !c.is_sample);
  const legacy = charges.filter((c) => c.status !== 'paid' && c.is_sample);
  const greeting = !demo && unit.resident_name ? `Hola, ${firstName(unit.resident_name)}` : 'Tu mantenimiento';
  const tabs = (id) => html`<div class="seg full pay-tabs" role="tablist" aria-label="Forma de pago" data-tabs>
      <button type="button" role="tab" aria-selected="true" aria-controls="p-push-${id}" data-tab="push">A mi banco</button>
      <button type="button" role="tab" aria-selected="false" aria-controls="p-qr-${id}" data-tab="qr">Código QR</button>
      <button type="button" role="tab" aria-selected="false" aria-controls="p-link-${id}" data-tab="link">Link</button>
    </div>`;
  return layout({
    title: `${unit.label}, ${condo.name}`,
    nav: demo ? html`<a href="/demo">← Volver al tablero</a>` : null,
    bodyAttrs: `data-sse="/events/unit/${unit.token}" data-portal="1"`,
    body: html`
<div class="portal">
  <div class="portal-head">
    <div class="who"><span>${condo.name}</span><span class="unit">${unit.label}</span></div>
    <h1 class="display">${greeting}</h1>
  </div>
  <div class="portal-body">
  ${demo ? html`<div class="alert accent" style="margin:0">Así ve su portal cada residente. El cobro es real y lo pagas con CoDi desde tu banco.</div>` : ''}
  ${confirming ? html`<div class="alert warn" style="margin:0">Estamos confirmando tu pago con el banco. Esta página se actualiza sola en cuanto llegue.</div>` : ''}
  ${justPaid ? html`<div class="card lift success"><div class="check">${checkIcon(40)}</div>
      <h2>¡Pago recibido!</h2><p class="muted">Confirmado por CoDi. Tu recibo ya está disponible abajo.</p>
      ${demo ? html`<a class="btn primary" href="/demo">Ver el tablero actualizado</a>` : ''}</div>` : ''}

  ${payable.length ? payable.map((c) => html`
  <div class="card ${justPaid ? '' : 'lift'}" data-charge="${c.id}">
    <div class="row between"><span class="muted">Mantenimiento ${c.period_name.toLowerCase()}</span><span class="chip ${STATUS[c.status].cls}">${STATUS[c.status].label}</span></div>
    <div class="amount">${money(c.amount_cents - c.paid_cents)}</div>
    <span class="small muted">${dueHint(c.due_date)}${c.paid_cents ? ` Ya pagaste ${money(c.paid_cents)}.` : ''}</span>
    ${tabs(c.id)}
    <div class="pay-panel" role="tabpanel" id="p-push-${c.id}" data-panel="push">
      <h3 style="margin:0">Recibe el cobro en tu celular</h3>
      <p class="small muted" style="margin:0">Te llega una notificación CoDi en la app de tu banco. Solo la aceptas.</p>
      <form class="pay-panel" data-push="/r/${unit.token}/push/${c.id}">
        <label for="ph-${c.id}" class="sr-only">Celular a 10 dígitos</label>
        <input id="ph-${c.id}" name="phone" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" placeholder="Celular a 10 dígitos" value="${demo ? '' : unit.phone || ''}" required>
        <button class="btn primary big block">Enviarme el cobro</button>
        <div class="waiting" data-waiting hidden><svg class="spin" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 019 9"/></svg>Abre la app de tu banco y acepta el cobro. Esta página se actualiza sola.</div>
      </form>
    </div>
    <div class="pay-panel" role="tabpanel" id="p-qr-${c.id}" data-panel="qr" data-hidden>
      <div class="or no-js-only">o escanea con la app de tu banco</div>
      ${qrs[c.id] ? html`<div class="qr" aria-label="Código QR CoDi">${raw(qrs[c.id])}</div>` : html`<p class="alert due small">No se pudo generar el QR. Intenta de nuevo en un momento.</p>`}
      <p class="small muted" style="text-align:center;margin:0">Abre tu app bancaria, busca “CoDi” o “Pagar con QR” y escanéalo.</p>
      <button class="btn block" data-post="/r/${unit.token}/verificar/${c.id}">Ya pagué, verificar</button>
    </div>
    <div class="pay-panel" role="tabpanel" id="p-link-${c.id}" data-panel="link" data-hidden>
      <div class="or no-js-only">o desde una página de pago</div>
      <p class="small muted" style="margin:0">Para pagar desde otro dispositivo, con tarjeta, o mandárselo a quien te ayuda a pagar.</p>
      <button class="btn primary big block" data-link="/r/${unit.token}/link/${c.id}">Abrir link de pago</button>
      ${demo ? '' : html`<a class="btn block" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Mantenimiento de ${unit.label} en ${condo.name}. Aquí puedes ver el saldo y pagarlo: ${portalUrl(unit.token)}`)}">Compartir por WhatsApp</a>`}
      <button class="btn block" data-post="/r/${unit.token}/verificar/${c.id}">Ya pagué, verificar</button>
    </div>
    ${config.peyMock ? html`<button class="btn block" style="margin-top:10px" data-post="/dev/simulate/${c.id}">Simular pago (modo simulado)</button>` : ''}
  </div>`) : !justPaid ? html`<div class="card lift success"><div class="check">${checkIcon(40)}</div><h2>Estás al corriente</h2><p class="muted" style="margin:0">No tienes cuotas pendientes.</p></div>` : ''}

  ${legacy.length ? html`<div class="card"><h3>Adeudos anteriores</h3><p class="small muted">Datos de ejemplo del demo.</p><ul class="feed">${legacy.map((c) => html`<li><span>${c.period_name}</span><b class="num">${money(c.amount_cents - c.paid_cents)}</b></li>`)}</ul></div>` : ''}
  ${balance < 0 ? html`<div class="alert ok" style="margin:0">Tienes un saldo a favor de ${money(-balance)}.</div>` : ''}

  <div class="card">
    <h2>Tus pagos</h2>
    ${payments.length ? html`<ul class="feed">${payments.map((p) => html`<li><span><b>${p.period_name || 'Pago'}</b><br><span class="small muted">${methodLabel(p.method)}, ${dateTime(p.date_paid)}</span></span><span class="row"><b class="num">${money(p.amount_cents)}</b><a class="btn sm" href="/r/${unit.token}/recibo/${p.id}">Recibo</a></span></li>`)}</ul>`
      : html`<p class="muted small" style="margin:0">Aún no hay pagos.</p>`}
  </div>
  <p class="portal-note">Pagas con CoDi® desde la app de tu banco, sin comisiones. El dinero llega directo a la cuenta del condominio.</p>
  </div>
</div>`,
  });
}

export function receipt({ unit, condo, payment }) {
  return layout({
    title: 'Recibo',
    nav: html`<a href="/r/${unit.token}">← Mi portal</a>`,
    body: html`
<div class="portal card receipt" style="border-radius:var(--r-lg);padding:28px">
  <div class="row between"><div><p class="muted small" style="margin:0">${condo.name}</p><h1 style="margin:0">Recibo de pago</h1></div>
  <span class="chip ok">Pagado</span></div>
  <div class="amount" style="margin:16px 0">${money(payment.amount_cents)}</div>
  <dl>
    <dt>Unidad</dt><dd>${unit.label}</dd>
    ${unit.resident_name ? html`<dt>Residente</dt><dd>${unit.resident_name}</dd>` : ''}
    <dt>Concepto</dt><dd>${payment.concept || `Mantenimiento ${payment.period_name || ''}`}</dd>
    <dt>Fecha</dt><dd>${dateTime(payment.date_paid)}</dd>
    <dt>Método</dt><dd>${methodLabel(payment.method)}</dd>
    ${payment.tracking_key ? html`<dt>Clave de rastreo</dt><dd>${payment.tracking_key}</dd>` : ''}
    ${payment.num_ref ? html`<dt>Referencia</dt><dd>${payment.num_ref}</dd>` : ''}
    <dt>Folio</dt><dd>${payment.transaction_id}</dd>
  </dl>
  <button class="btn block noprint" style="margin-top:20px" onclick="print()">Imprimir o guardar PDF</button>
</div>`,
  });
}

export function mockLinkPage(link) {
  return layout({
    title: 'Link de pago (simulado)',
    body: html`<div class="portal card" style="border-radius:var(--r-lg)">
  <p class="muted small" style="margin:0">Página de pago simulada. En producción esta página es de pey.</p>
  <h1>Pagar ${money(Math.round(link.amount * 100))}</h1>
  <form method="post" action="/dev/link/${link.id}/pagar" class="stack">
    <button class="btn primary block big" name="method" value="CODI">Pagar con CoDi</button>
    <button class="btn block big" name="method" value="CARD">Pagar con tarjeta</button>
  </form>
  <a class="small" href="${link.backUrl}">Regresar</a>
</div>`,
  });
}

export function noDemo() {
  return layout({ title: 'Demo', nav: PUBLIC_NAV, body: html`<div class="card" style="max-width:460px;margin:48px auto;border-radius:var(--r-lg)"><h1>No hay demo por ahora</h1><p class="muted">Vuelve más tarde o escríbenos para verlo funcionando.</p><a class="btn" href="/">Ir al inicio</a></div>` });
}

export function notFound() {
  return layout({ title: 'No encontrado', body: html`<div class="card" style="max-width:420px;margin:48px auto;border-radius:var(--r-lg)"><h1>No encontrado</h1><p class="muted">El link no existe o ya no está disponible.</p><a class="btn" href="/">Ir al inicio</a></div>` });
}
