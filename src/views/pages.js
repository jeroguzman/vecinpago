import { html, raw, money, dateTime, dateLong, STATUS, BANK_STATUS, methodLabel, REMINDER } from './html.js';
import { layout } from './layout.js';
import { config } from '../config.js';

const KIND = { condominio: 'Condominio', privada: 'Privada residencial', edificio: 'Edificio de departamentos' };
const firstName = (n) => (n || '').trim().split(/\s+/)[0] || '—';
const waLink = (unit, text) => `https://wa.me/${unit.phone ? `52${unit.phone}` : ''}?text=${encodeURIComponent(text)}`;
const portalUrl = (token) => `${config.baseUrl}/r/${token}`;

function adminNav(condo, on) {
  if (!condo) return html`<a href="/admin" class="on">Condominios</a><a href="/logout">Salir</a>`;
  const a = (href, key, label) => html`<a href="${href}" class="${on === key ? 'on' : ''}">${label}</a>`;
  return html`${a(`/admin/c/${condo.id}`, 'dash', 'Cobranza')}${a(`/admin/c/${condo.id}/unidades`, 'units', 'Unidades')}${a(`/admin/c/${condo.id}/ajustes`, 'settings', 'Ajustes')}<a href="/admin">Todos</a>`;
}

export function landing() {
  return layout({
    nav: html`<a href="/demo">Demo en vivo</a><a href="/admin">Administradores</a>`,
    body: html`
<section class="hero">
  <div>
    <h1>El mantenimiento, cobrado entre vecinos.</h1>
    <p class="lead">El día 1 a cada departamento le llega su cuota como cobro CoDi en la app de su banco.
    La acepta, el dinero cae en la cuenta del condominio en segundos y en el tablero de la administración su unidad se pone en verde.</p>
    <p class="lead">Nadie manda capturas de pantalla ni hay que cuadrar transferencias en Excel.</p>
    <div class="row" style="margin-top:22px">
      <a class="btn primary big" href="/demo">Ver el demo en vivo</a>
      <a class="btn big" href="/admin">Entrar como administrador</a>
    </div>
  </div>
  <div class="phone" aria-hidden="true">
    <div class="notif">
      <div class="notif-app">Tu banco · ahora</div>
      <b>Solicitud de cobro CoDi</b>
      <span>Torres Jacarandas</span>
      <span class="muted">Mant Dic 2026 A-302</span>
      <div class="notif-amount">$1,850.00</div>
      <div class="notif-actions"><span>Rechazar</span><span class="pay">Pagar</span></div>
    </div>
    <div class="mini-tiles">
      ${['ok', 'ok', 'due', 'ok', 'ok', 'warn', 'ok', 'due', 'ok', 'ok', 'ok', 'ok'].map((c) => html`<i class="${c}"></i>`)}
    </div>
    <div class="mini-caption">Torres Jacarandas · 9 de 12 al corriente</div>
  </div>
</section>

<section class="month">
  <h2>Así se ve un mes</h2>
  <ol class="timeline">
    <li><span class="when">Día 1, 9:00</span><p>La administración genera el cobro de diciembre. Cada unidad recibe su cargo con su propia referencia.</p></li>
    <li><span class="when">Día 1, 9:01</span><p>A Mariana, del A-302, le llega la notificación de cobro en su banco. Paga desde el elevador.</p></li>
    <li><span class="when">Día 1, 9:01</span><p>Su departamento se pone en verde en el tablero y su recibo queda guardado con la clave de rastreo SPEI.</p></li>
    <li><span class="when">Día 7</span><p>A los que todavía no pagan les llega un recordatorio automático con el mismo cobro, listo para aceptar.</p></li>
    <li><span class="when">Día 10</span><p>Vence la cuota. La administración ya sabe cuánto entró, quién debe y desde cuándo.</p></li>
  </ol>
</section>

<section class="split">
  <div>
    <h2>Para la administración</h2>
    <p class="muted">Ve el porcentaje de cobranza en tiempo real y la lista de morosos. El dinero entra directo a la CLABE del condominio:
    VecinPago nunca lo toca.</p>
  </div>
  <div>
    <h2>Para los vecinos</h2>
    <p class="muted">Cada unidad tiene un link privado con su saldo, su QR para pagar y sus recibos. No hay que descargar nada ni crear cuenta.</p>
  </div>
</section>`,
  });
}

export function login({ error }) {
  return layout({
    title: 'Entrar',
    body: html`
<div class="card" style="max-width:400px;margin:40px auto">
  <h1>Administración</h1>
  <p class="muted">Entra para gestionar la cobranza de tus condominios.</p>
  ${error ? html`<div class="alert due">${error}</div>` : ''}
  <form method="post" action="/login">
    <div class="field"><label for="pw">Contraseña</label><input id="pw" name="password" type="password" autofocus required></div>
    <button class="btn primary block">Entrar</button>
  </form>
</div>`,
  });
}

export function condoList({ condos, flash }) {
  const hasSample = condos.some((c) => c.sample);
  return layout({
    title: 'Condominios',
    nav: adminNav(null),
    body: html`
<h1>Tus condominios</h1>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
<div class="stack">
${condos.map((c) => html`
  <div class="card condo-row">
    <a class="condo-main" href="/admin/c/${c.id}">
      <h2>${c.name}</h2>
      <span class="muted small">${KIND[c.kind] || 'Condominio'} · ${c.units} unidades · cuota ${money(c.default_fee_cents)}</span>
    </a>
    <div class="row condo-chips">
      ${c.is_demo ? html`<span class="chip accent">Demo público</span>` : ''}
      ${c.sample ? html`<span class="chip plain">Datos de ejemplo</span>` : ''}
      <span class="chip ${c.pct >= 80 ? 'ok' : c.pct >= 40 ? 'warn' : 'due'}">${c.pct}% cobrado</span>
    </div>
    <div class="row condo-actions">
      <a class="btn sm" href="/admin/c/${c.id}">Abrir</a>
      <a class="btn sm" href="/admin/c/${c.id}/ajustes">Editar</a>
      ${c.is_demo
        ? html`<form method="post" action="/admin/c/${c.id}/quitar-demo"><input type="hidden" name="back" value="/admin"><button class="btn sm">Quitar del demo</button></form>`
        : html`<form method="post" action="/admin/c/${c.id}/demo"><input type="hidden" name="back" value="/admin"><button class="btn sm">Usar como demo</button></form>`}
      <a class="btn sm danger-text" href="/admin/c/${c.id}/ajustes#eliminar">Eliminar</a>
    </div>
  </div>`)}
  ${condos.length ? '' : html`<div class="card"><p class="muted" style="margin:0">Todavía no tienes condominios.</p></div>`}
  <form class="card" method="post" action="/admin/condos">
    <h2>Nuevo condominio, privada o edificio</h2>
    <div class="fields">
      <div class="field"><label>Nombre</label><input name="name" required placeholder="Privada Los Olivos"></div>
      <div class="field"><label>Tipo</label><select name="kind"><option value="condominio">Condominio</option><option value="privada">Privada residencial</option><option value="edificio">Edificio de departamentos</option></select></div>
      <div class="field"><label>Cuota mensual (MXN)</label><input name="fee" type="number" min="0" step="0.01" required placeholder="1850"></div>
      <div class="field"><label>Día de vencimiento</label><input name="due_day" type="number" min="1" max="28" value="10"></div>
    </div>
    <div class="field"><label>Dirección (opcional)</label><input name="address"></div>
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
  if (!condo.bank_account_id) return html`<span class="chip">Cuenta ligada a la API key</span>`;
  const s = BANK_STATUS[condo.bank_status] || { label: condo.bank_status, cls: '' };
  return html`<span class="chip ${s.cls}">CLABE ••${condo.bank_clabe_last4} · ${s.label}</span>`;
}

function tilesView({ tiles, demo, admin, condo }) {
  return html`<div class="tiles">
  ${tiles.map((t) => {
    const s = STATUS[t.status] || { cls: '', label: 'Sin cargo' };
    const href = admin ? `/admin/c/${condo.id}/u/${t.unit_id}` : demo && t.payable ? `/r/${t.token}?demo=1` : null;
    const inner = html`<b>${t.label}</b><span>${demo ? s.label : firstName(t.resident_name)}</span><span class="num">${t.status === 'paid' ? money(t.amount_cents) : money(t.amount_cents - t.paid_cents)}</span>`;
    return href
      ? html`<a class="tile ${s.cls}" data-unit="${t.unit_id}" href="${href}" title="${s.label}">${inner}</a>`
      : html`<div class="tile ${s.cls}" data-unit="${t.unit_id}" title="${s.label}">${inner}</div>`;
  })}
  </div>`;
}

const shortDay = (iso) => new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00Z`));

function reminderCard(condo, r) {
  if (!condo.reminders_on) {
    return html`<div class="card"><h2>Recordatorios</h2><p class="small muted" style="margin:0">Desactivados. <a href="/admin/c/${condo.id}/ajustes#recordatorios">Activarlos</a></p></div>`;
  }
  return html`<div class="card"><h2>Recordatorios</h2>
    <p class="small" style="margin:0 0 6px">${r?.next ? html`Próximo envío: <b>${shortDay(r.next)}</b> a ${r.count} ${r.count === 1 ? 'unidad' : 'unidades'}` : html`<span class="muted">No hay recordatorios pendientes.</span>`}</p>
    ${r?.recent.length ? html`<ul class="feed">${r.recent.map((x) => html`<li><span class="small"><b>${x.unit_label}</b> · ${REMINDER[x.kind]}<br><span class="muted">${shortDay(x.day)}</span></span><span class="chip ${x.ok ? 'ok' : 'due'}">${x.ok ? 'Enviado' : 'Error'}</span></li>`)}</ul>` : ''}
    <a class="small" href="/admin/c/${condo.id}/ajustes#recordatorios">Configurar</a></div>`;
}

export function dashboardLive({ condo, period, stats, tiles, feed, unmatched, delinquents, admin, demo, reminders }) {
  return html`
<div class="kpis">
  <div class="kpi"><div class="v">${stats.pct}%</div><div class="l">Cobranza de ${period.name.toLowerCase()}</div><div class="bar"><i style="width:${stats.pct}%"></i></div></div>
  <div class="kpi"><div class="v">${money(stats.collected)}</div><div class="l">Recaudado</div></div>
  <div class="kpi"><div class="v">${money(stats.pending)}</div><div class="l">Por cobrar</div></div>
  <div class="kpi"><div class="v">${stats.paid_units || 0}<span class="muted" style="font-size:1rem"> / ${stats.units || 0}</span></div><div class="l">Unidades al corriente</div></div>
</div>
<div class="grid2" style="grid-template-columns:minmax(0,2fr) minmax(260px,1fr)">
  <div class="card">
    <div class="row between"><h2 style="margin:0">Unidades · ${period.name}</h2><span class="small muted">Vence ${dateLong(period.due_date)}</span></div>
    <div class="legend"><span class="chip ok">Pagado</span><span class="chip warn">Parcial</span><span class="chip due">Pendiente</span></div>
    ${tilesView({ tiles, demo, admin, condo })}
    ${demo ? html`<p class="small muted" style="margin:12px 0 0">Toca un departamento en rojo para abrir su portal de residente y pagarlo con CoDi.</p>` : ''}
  </div>
  <div class="stack">
    <div class="card">
      <h2><span class="live-dot"></span>Pagos en vivo</h2>
      ${feed.length ? html`<ul class="feed">${feed.map((p) => html`<li><span><b>${p.unit_label || 'Sin identificar'}</b><br><span class="small muted">${dateTime(p.date_paid)} · ${methodLabel(p.method)}</span></span><b class="num">${money(p.amount_cents)}</b></li>`)}</ul>`
        : html`<p class="muted small">Todavía no hay pagos este periodo.</p>`}
    </div>
    ${admin && !condo.sample ? reminderCard(condo, reminders) : ''}
    ${delinquents.length ? html`<div class="card"><h2>Morosos (2+ meses)</h2><ul class="feed">${delinquents.map((d) => html`<li><span><b>${d.label}</b><br><span class="small muted">${d.periods_due} meses</span></span><b class="num">${money(d.owed)}</b></li>`)}</ul></div>` : ''}
    ${admin && unmatched.length ? html`<div class="card"><h2>Pagos sin identificar</h2><p class="small muted">Llegaron a la cuenta pero no corresponden a un cargo de VecinPago.</p><ul class="feed">${unmatched.map((p) => html`<li><span class="small">${p.concept || '—'}<br><span class="muted">${dateTime(p.date_paid)}</span></span><b class="num">${money(p.amount_cents)}</b></li>`)}</ul></div>` : ''}
  </div>
</div>`;
}

export function dashboard(data) {
  const { condo, periods, period, admin, demo, nextKeyName, unitsCount } = data;
  const header = html`
<div class="row between" style="align-items:flex-end">
  <div>
    <span class="muted small">${condo.kind === 'privada' ? 'Privada residencial' : condo.kind === 'edificio' ? 'Edificio de departamentos' : 'Condominio'}${condo.address ? ` · ${condo.address}` : ''}</span>
    <h1 style="margin:2px 0 6px">${condo.name}</h1>
    <div class="row">${bankChip(condo)}<span class="chip plain">Cuota ${money(condo.default_fee_cents)}</span>${admin && condo.is_demo ? html`<a class="chip accent" href="/demo" style="text-decoration:none">Demo público</a>` : ''}</div>
  </div>
  ${periods.length ? html`<form method="get" class="row"><select name="p" onchange="this.form.submit()" aria-label="Periodo">${periods.map((p) => html`<option value="${p.id}" ${p.id === period?.id ? raw('selected') : ''}>${p.name}</option>`)}</select></form>` : ''}
</div>`;

  const anyPayable = (data.tiles || []).some((t) => t.payable);
  const demoBox = demo ? html`
<div class="card" style="margin-top:18px;border-color:var(--accent)">
  <div class="row between">
    <div style="max-width:620px">
      <h2 style="margin:0 0 4px">Paga una unidad y mira el tablero</h2>
      <p class="muted" style="margin:0">${condo.sample
        ? `Este es un condominio de ejemplo conectado a la API de pey en producción. Elige un departamento pendiente, paga ${money(Math.round(config.demoAmount * 100))} desde la app de tu banco y mira cómo este tablero se actualiza solo.`
        : 'Este condominio está conectado a la API de pey en producción. Elige una unidad pendiente, paga su cuota desde la app de tu banco y mira cómo este tablero se actualiza solo.'}</p>
    </div>
    ${anyPayable
      ? html`<a class="btn primary big" href="/demo/probar">Pagar una unidad</a>`
      : html`<span class="chip ok">Todas las unidades están al corriente</span>`}
  </div>
</div>` : '';

  const adminActions = admin ? html`
<div class="card noprint" style="margin-top:18px">
  <div class="row between">
    <div class="row">
      <form method="post" action="/admin/c/${condo.id}/periodo"><button class="btn primary">Generar cobro de ${nextKeyName}</button></form>
      ${period ? html`<button class="btn" data-post="/admin/c/${condo.id}/p/${period.id}/push" data-confirm="¿Enviar la notificación de cobro CoDi a todas las unidades pendientes con celular?">Enviar cobro push a pendientes</button>` : ''}
    </div>
    <span class="small muted">${unitsCount} unidades activas</span>
  </div>
</div>` : '';

  const live = period
    ? html`<div id="live" data-live-src="${data.liveSrc}">${dashboardLive(data)}</div>`
    : html`<div class="card" style="margin-top:18px"><h2>Aún no hay cobros</h2><p class="muted">${unitsCount ? 'Genera el cobro del mes para crear el cargo de cada unidad.' : html`Primero <a href="/admin/c/${condo.id}/unidades">agrega las unidades</a>.`}</p></div>`;

  return layout({
    title: condo.name,
    wide: true,
    nav: admin ? adminNav(condo, 'dash') : html`<a href="/">Inicio</a><a href="/admin">Administradores</a>`,
    bodyAttrs: `data-sse="/events/condo/${condo.id}"`,
    body: html`${header}${demoBox}${adminActions}${live}`,
  });
}

export function unitsPage({ condo, units, flash }) {
  return layout({
    title: `Unidades · ${condo.name}`,
    wide: true,
    nav: adminNav(condo, 'units'),
    body: html`
<h1>Unidades</h1>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
<div class="card">
  <div class="tablewrap"><table>
    <thead><tr><th>Unidad</th><th>Residente</th><th>Celular CoDi</th><th class="r">Cuota</th><th class="r">Saldo</th><th class="r">Acciones</th></tr></thead>
    <tbody>
    ${units.map((u) => html`<tr>
      <td><a href="/admin/c/${condo.id}/u/${u.id}"><b>${u.label}</b></a></td>
      <td>${u.resident_name || html`<span class="muted">—</span>`}</td>
      <td class="num">${u.phone || html`<span class="muted">sin celular</span>`}</td>
      <td class="r num">${money(u.fee_cents ?? condo.default_fee_cents)}</td>
      <td class="r num">${u.balance > 0 ? html`<span style="color:var(--due)">${money(u.balance)}</span>` : u.balance < 0 ? html`<span style="color:var(--ok)">a favor ${money(-u.balance)}</span>` : html`<span class="muted">al corriente</span>`}</td>
      <td class="r"><div class="row" style="justify-content:flex-end">
        <button class="btn sm" data-copy="${portalUrl(u.token)}">Copiar link</button>
        <a class="btn sm" target="_blank" rel="noopener" href="${waLink(u, `Hola ${firstName(u.resident_name)}, este es tu portal de mantenimiento de ${condo.name}. Ahí puedes ver tu saldo y pagar con CoDi: ${portalUrl(u.token)}`)}">WhatsApp</a>
      </div></td>
    </tr>`)}
    </tbody>
  </table></div>
  ${units.length ? '' : html`<p class="muted">Aún no hay unidades.</p>`}
</div>
<div class="grid2" style="margin-top:16px">
  <form class="card" method="post" action="/admin/c/${condo.id}/unidades">
    <h2>Agregar una unidad</h2>
    <div class="field"><label>Unidad</label><input name="label" required placeholder="Torre A · 302 o Casa 14"></div>
    <div class="field"><label>Residente</label><input name="resident_name"></div>
    <div class="fields">
      <div class="field"><label>Celular (10 dígitos)</label><input name="phone" inputmode="numeric" pattern="[0-9 ]{10,14}" placeholder="5512345678"></div>
      <div class="field"><label>Cuota especial (opcional)</label><input name="fee" type="number" min="0" step="0.01" placeholder="${(condo.default_fee_cents / 100).toFixed(2)}"></div>
    </div>
    <button class="btn primary">Agregar</button>
  </form>
  <form class="card" method="post" action="/admin/c/${condo.id}/unidades/importar">
    <h2>Importar lista</h2>
    <p class="small muted">Una unidad por renglón: <code>unidad, residente, celular, cuota</code>. Puedes pegar desde Excel o Google Sheets. Si la unidad ya existe, se actualiza.</p>
    <textarea name="csv" placeholder="A-101, María López, 5512345678&#10;A-102, José Pérez, 5598765432, 2100"></textarea>
    <button class="btn primary" style="margin-top:10px">Importar</button>
  </form>
</div>`,
  });
}

export function unitDetail({ condo, unit, charges, payments, reminders = [], balance }) {
  return layout({
    title: unit.label,
    nav: adminNav(condo, 'units'),
    body: html`
<a href="/admin/c/${condo.id}/unidades" class="small">← Unidades</a>
<div class="row between" style="margin:8px 0 16px">
  <div><h1 style="margin:0">${unit.label}</h1><span class="muted">${unit.resident_name || 'Sin residente'} · ${unit.phone || 'sin celular'}</span></div>
  <div class="row">
    <a class="btn" href="/r/${unit.token}" target="_blank">Ver portal del residente</a>
    <button class="btn" data-copy="${portalUrl(unit.token)}">Copiar link</button>
  </div>
</div>
<div class="kpis"><div class="kpi"><div class="v">${balance > 0 ? money(balance) : 'Al corriente'}</div><div class="l">${balance < 0 ? `Saldo a favor ${money(-balance)}` : 'Saldo pendiente'}</div></div></div>
<div class="card">
  <h2>Cargos</h2>
  <div class="tablewrap"><table>
    <thead><tr><th>Periodo</th><th>Estado</th><th class="r">Monto</th><th class="r">Pagado</th><th class="r">Push</th><th class="r"></th></tr></thead>
    <tbody>${charges.map((c) => html`<tr>
      <td>${c.period_name}${c.is_sample ? html` <span class="chip plain">ejemplo</span>` : ''}</td>
      <td><span class="chip ${STATUS[c.status].cls}">${STATUS[c.status].label}</span></td>
      <td class="r num">${money(c.amount_cents)}</td>
      <td class="r num">${money(c.paid_cents)}</td>
      <td class="r small muted">${c.push_count ? `${c.push_count}× · ${dateTime(c.last_push_at)}` : '—'}</td>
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
  </table></div>` : html`<p class="muted">Sin pagos registrados.</p>`}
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
  return layout({
    title: `Ajustes · ${condo.name}`,
    nav: adminNav(condo, 'settings'),
    body: html`
<h1>Ajustes</h1>
${flash ? html`<div class="alert ok">${flash}</div>` : ''}
${error ? html`<div class="alert due">${error}</div>` : ''}
<form class="card" method="post" action="/admin/c/${condo.id}/ajustes">
  <h2>Datos del condominio</h2>
  <p class="small muted">El cambio de cuota aplica a los cobros que generes de aquí en adelante.</p>
  <div class="fields">
    <div class="field"><label>Nombre</label><input name="name" value="${condo.name}" required></div>
    <div class="field"><label>Tipo</label><select name="kind">${['condominio', 'privada', 'edificio'].map((k) => html`<option value="${k}" ${condo.kind === k ? raw('selected') : ''}>${{ condominio: 'Condominio', privada: 'Privada residencial', edificio: 'Edificio de departamentos' }[k]}</option>`)}</select></div>
    <div class="field"><label>Cuota mensual (MXN)</label><input name="fee" type="number" min="0" step="0.01" value="${(condo.default_fee_cents / 100).toFixed(2)}"></div>
    <div class="field"><label>Día de vencimiento</label><input name="due_day" type="number" min="1" max="28" value="${condo.due_day}"></div>
  </div>
  <div class="field"><label>Dirección</label><input name="address" value="${condo.address || ''}"></div>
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
    <div class="field"><label>Días antes de vencer (0 = no)</label><input name="remind_before_days" type="number" min="0" max="15" value="${condo.remind_before_days}"></div>
    <div class="field"><label>Después de vencer, cada (días, 0 = no)</label><input name="remind_after_days" type="number" min="0" max="15" value="${condo.remind_after_days}"></div>
  </div>
  <label class="check-row"><input type="checkbox" name="remind_on_due" value="1" ${condo.remind_on_due ? raw('checked') : ''}> También el día que vence (día ${condo.due_day})</label>
  <button class="btn primary" style="margin-top:6px">Guardar recordatorios</button>`}
</form>
<div class="card">
  <h2>Cuenta que recibe los pagos</h2>
  <p class="muted">Los pagos CoDi llegan directo a esta CLABE: VecinPago nunca toca el dinero.
  Registrar una cuenta nueva con Banxico tarda hasta 5 días hábiles.</p>
  ${condo.bank_account_id
    ? html`<div class="alert ${s?.cls || ''}">CLABE ••${condo.bank_clabe_last4} (${condo.bank_alias}) · ${s?.label || condo.bank_status}
        <form method="post" action="/admin/c/${condo.id}/banco/refrescar" style="display:inline"><button class="btn sm" style="margin-left:8px">Actualizar estado</button></form></div>`
    : html`<div class="alert">Sin CLABE propia: los pagos llegan a la cuenta CoDi ligada a tu API key de pey.</div>`}
  <div class="grid2">
    <form method="post" action="/admin/c/${condo.id}/banco/prueba" class="card" style="box-shadow:none">
      <h3>Probar hoy mismo</h3>
      <p class="small muted">Usa la CLABE pública de prueba de pey (${testClabe.clabe}). Se activa de inmediato.
      <b>Los pagos que lleguen ahí no se devuelven</b>: usa montos de $0.01.</p>
      <button class="btn">Usar CLABE de prueba de pey</button>
    </form>
    <form method="post" action="/admin/c/${condo.id}/banco" class="card" style="box-shadow:none">
      <h3>CLABE del condominio</h3>
      <div class="field"><label>Alias</label><input name="alias" required placeholder="Cuenta mantenimiento"></div>
      <div class="field"><label>Titular</label><input name="name" required placeholder="Asociación de Condóminos ..."></div>
      <div class="field"><label>CLABE (18 dígitos)</label><input name="clabe" required inputmode="numeric" pattern="[0-9]{18}"></div>
      <div class="fields">
        <div class="field"><label>Tipo</label><select name="entity"><option value="BUSINESS">Persona moral</option><option value="PERSON">Persona física</option></select></div>
        <div class="field"><label>RFC (opcional)</label><input name="taxId" maxlength="13"></div>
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

export function portal({ unit, condo, charges, payments, balance, qrs, demo, justPaid, confirming }) {
  const payable = charges.filter((c) => c.status !== 'paid' && !c.is_sample);
  const legacy = charges.filter((c) => c.status !== 'paid' && c.is_sample);
  return layout({
    title: `${unit.label} · ${condo.name}`,
    nav: demo ? html`<a href="/demo">← Volver al tablero</a>` : null,
    bodyAttrs: `data-sse="/events/unit/${unit.token}" data-portal="1"`,
    body: html`
<div class="portal">
  <p class="muted small" style="margin:0">${condo.name}</p>
  <h1>${unit.label}</h1>
  ${demo ? html`<div class="alert">Modo demo: este es el portal que recibe cada residente. El cobro es real y se procesa con CoDi en producción.</div>` : ''}
  ${confirming ? html`<div class="alert warn">Estamos confirmando tu pago con el banco. Esta página se actualiza sola en cuanto llegue.</div>` : ''}
  ${justPaid ? html`<div class="card success"><div class="check"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h2>¡Pago recibido!</h2><p class="muted">Confirmado por CoDi. Tu recibo ya está disponible abajo.</p>
      ${demo ? html`<a class="btn primary" href="/demo">Ver el tablero actualizado</a>` : ''}</div>` : ''}

  ${payable.length ? payable.map((c) => html`
  <div class="card" data-charge="${c.id}" style="margin-top:16px">
    <div class="row between"><span class="muted">Mantenimiento ${c.period_name.toLowerCase()}</span><span class="chip ${STATUS[c.status].cls}">${STATUS[c.status].label}</span></div>
    <div class="amount">${money(c.amount_cents - c.paid_cents)}</div>
    <span class="small muted">Vence ${dateLong(c.due_date)}${c.paid_cents ? ` · ya pagaste ${money(c.paid_cents)}` : ''}</span>
    <h3 style="margin-top:18px">Recibe el cobro en tu celular</h3>
    <p class="small muted">Te llega una notificación CoDi en la app de tu banco. Solo la aceptas.</p>
    <form class="row" data-push="/r/${unit.token}/push/${c.id}">
      <input name="phone" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" placeholder="Celular a 10 dígitos" value="${demo ? '' : unit.phone || ''}" required style="flex:1;min-width:160px">
      <button class="btn primary">Enviar cobro</button>
    </form>
    <div class="or">o escanea con la app de tu banco</div>
    ${qrs[c.id] ? html`<div class="qr" aria-label="Código QR CoDi">${raw(qrs[c.id])}</div>` : html`<p class="alert due small">No se pudo generar el QR. Intenta de nuevo en un momento.</p>`}
    <p class="small muted" style="text-align:center">Busca “CoDi” o “Cobrar/Pagar con QR” en tu app bancaria.</p>
    <div class="or">o desde una página de pago</div>
    <button class="btn block" data-link="/r/${unit.token}/link/${c.id}">Abrir link de pago</button>
    <p class="small muted" style="text-align:center;margin-top:6px">Para pagar desde otro dispositivo o compartirlo con quien te ayuda a pagar.</p>
    <button class="btn block" style="margin-top:12px" data-post="/r/${unit.token}/verificar/${c.id}">Ya pagué, verificar</button>
    ${config.peyMock ? html`<button class="btn block" data-post="/dev/simulate/${c.id}">Simular pago (modo simulado)</button>` : ''}
  </div>`) : !justPaid ? html`<div class="card success" style="margin-top:16px"><div class="check"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><h2>Estás al corriente</h2><p class="muted">No tienes cuotas pendientes.</p></div>` : ''}

  ${legacy.length ? html`<div class="card"><h3>Adeudos anteriores</h3><p class="small muted">Datos de ejemplo del demo.</p><ul class="feed">${legacy.map((c) => html`<li><span>${c.period_name}</span><b class="num">${money(c.amount_cents - c.paid_cents)}</b></li>`)}</ul></div>` : ''}
  ${balance < 0 ? html`<div class="alert ok">Tienes un saldo a favor de ${money(-balance)}.</div>` : ''}

  <div class="card">
    <h3>Tus pagos</h3>
    ${payments.length ? html`<ul class="feed">${payments.map((p) => html`<li><span>${p.period_name || 'Pago'}<br><span class="small muted">${dateTime(p.date_paid)}</span></span><span class="row"><b class="num">${money(p.amount_cents)}</b><a class="btn sm" href="/r/${unit.token}/recibo/${p.id}">Recibo</a></span></li>`)}</ul>`
      : html`<p class="muted small">Aún no hay pagos.</p>`}
  </div>
  <p class="small muted" style="text-align:center;margin-top:20px">Pagos procesados con CoDi®, el sistema de cobros digitales de Banco de México, a través de la API de pey. Sin comisiones para ti.</p>
</div>`,
  });
}

export function receipt({ unit, condo, payment }) {
  return layout({
    title: 'Recibo',
    nav: html`<a href="/r/${unit.token}">← Mi portal</a>`,
    body: html`
<div class="portal card receipt">
  <div class="row between"><div><p class="muted small" style="margin:0">${condo.name}</p><h1 style="margin:0">Recibo de pago</h1></div>
  <span class="chip ok">Pagado</span></div>
  <div class="amount" style="margin:14px 0">${money(payment.amount_cents)}</div>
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
  <button class="btn block noprint" style="margin-top:18px" onclick="print()">Imprimir o guardar PDF</button>
</div>`,
  });
}

export function mockLinkPage(link) {
  return layout({
    title: 'Link de pago (simulado)',
    body: html`<div class="portal card">
  <p class="muted small" style="margin:0">Página de pago simulada · en producción esta página es de pey</p>
  <h1>Pagar ${money(Math.round(link.amount * 100))}</h1>
  <form method="post" action="/dev/link/${link.id}/pagar" class="stack">
    <button class="btn primary block" name="method" value="CODI">Pagar con CoDi</button>
    <button class="btn block" name="method" value="CARD">Pagar con tarjeta</button>
  </form>
  <a class="small" href="${link.backUrl}">Regresar</a>
</div>`,
  });
}

export function noDemo() {
  return layout({ title: 'Demo', body: html`<div class="card" style="max-width:460px;margin:40px auto"><h1>No hay demo por ahora</h1><p class="muted">Vuelve más tarde o escríbenos para verlo funcionando.</p><a href="/">Ir al inicio</a></div>` });
}

export function notFound() {
  return layout({ title: 'No encontrado', body: html`<div class="card" style="max-width:420px;margin:40px auto"><h1>No encontrado</h1><p class="muted">El link no existe o ya no está disponible.</p><a href="/">Ir al inicio</a></div>` });
}
