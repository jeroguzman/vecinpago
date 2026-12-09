# VecinPago: sistema de diseño

Reglas para que cualquier pantalla o componente nuevo se vea y se comporte como el resto de la app. Todo vive en un solo archivo, [`public/app.css`](../public/app.css). No hay preprocesador ni framework: tokens en variables CSS y clases cortas.

**Idea central:** la app trata de que una unidad pase de *pendiente* a *pagada*. El color, el movimiento y la jerarquía sirven para que ese cambio se vea claro y se sienta bien. Si un elemento no ayuda a entender quién pagó, cuánto falta o qué hacer después, probablemente sobra.

---

## 1. Personalidad

| Somos | No somos |
|---|---|
| Cálidos, de barrio, cercanos | Banco frío, azul corporativo |
| Claros con el dinero: montos grandes y legibles | Decorativos con cifras |
| Tranquilos: avisamos sin alarmar | Rojo para todo lo que falta |
| Directos: “Paga una unidad y mira el tablero” | “Experimenta el poder de la cobranza digital” |

Textos en español de México, en segunda persona (tú), frases cortas. Sin signos de exclamación salvo en el momento del pago (“¡Pago recibido!”). Sin emojis en la interfaz.

---

## 2. Color

### Paleta

| Token | Claro | Oscuro | Rol |
|---|---|---|---|
| `--bg` | `#fbf7f2` crema | `#17110d` | Fondo de página |
| `--surface` | `#ffffff` | `#211810` | Tarjetas, campos |
| `--surface-2` | `#f3eadf` arena | `#2c2118` | Fondo secundario, pistas de controles segmentados, bandas suaves |
| `--line` / `--line-strong` | `#e8dccd` / `#d9c6b1` | `#3b2c21` / `#4e3b2d` | Bordes, separadores, contornos punteados |
| `--text` | `#2a1a10` cacao | `#f6ece2` | Texto principal |
| `--muted` | `#6b5646` | `#bfa994` | Texto secundario (cumple 4.5:1 sobre `--bg` y `--surface`) |
| `--accent` | `#c2410c` terracota | `#f08a4b` | **Solo acciones**: botón principal, enlace activo, palabra destacada del título |
| `--accent-ink` | `#9a3412` | `#fdba8c` | Enlaces y texto sobre `--accent-soft` |
| `--accent-soft` | `#fce7d6` durazno | `#3d2312` | Fondos de aviso de marca, número de paso |
| `--cacao` / `--cacao-2` | `#2a1a10` / `#3b2518` | `#0f0a07` / `#1e1510` | Barra lateral, bandas oscuras, encabezado del portal |
| `--on-cacao` | `#f7ede3` | `#f6e6d6` | Texto sobre cacao |
| `--mango` | `#f2b33d` | igual | Cifras sobre fondo oscuro, contorno de “parcial”, relleno de pendiente en ilustraciones |

### Estados de cobro (lo más importante)

| Estado | Clase | Fondo | Texto | Cuándo |
|---|---|---|---|---|
| Pagado | `ok` | `--paid-bg` | `--paid` (pino `#0f6b54`) | Cargo cubierto |
| Pendiente | `pend` | `--pending-bg` | `--pending` (`#8a5a00`) | Sin pagar y antes de vencer |
| Parcial | `partial` | `--surface` + contorno punteado mango | `--pending` | Pagó una parte |
| Vencido | `late` (tiles) / `due` (chips y alertas) | `--late-bg` | `--late` (`#a3261a`) | Sin pagar después de la fecha de vencimiento, errores |

Reglas:

1. **El terracota nunca es un estado.** Es el color de “haz clic aquí”. Si algo es naranja-rojo y no se puede tocar, está mal.
2. **El rojo es solo para vencido y errores.** Pendiente es ámbar: falta, pero no es grave.
3. **Nunca dependas solo del color.** Cada estado lleva su palabra (“Pagado”, “Pendiente”, “Vencido”), y parcial cambia de forma (contorno punteado). Los cuatro también difieren en claridad, no solo en tono.
4. **Verde pino = dinero que ya llegó.** Úsalo en montos recaudados, en “+$1,850” del feed y en el anillo de cobranza. No lo uses para botones genéricos de “guardar”.
5. Los alias `--ok`, `--warn`, `--due`, `--brown` existen por compatibilidad; en código nuevo usa `--paid`, `--pending`, `--late`, `--cacao`.

### Modo oscuro

Se activa solo con `prefers-color-scheme: dark` (o forzando `data-theme="dark"` en `<html>`). Si agregas un token, **defínelo en los dos bloques oscuros** de `app.css`. No pongas colores literales en componentes de la app; la única excepción son las ilustraciones de la landing (teléfono, notificación bancaria), que imitan objetos reales y se ven igual en ambos modos.

---

## 3. Tipografía

| Uso | Fuente | Tamaño | Notas |
|---|---|---|---|
| Títulos `h1`, títulos de sección de la landing, montos grandes | **Young Serif** (`--font-display`, clase `.display`) | `h1` 1.9rem; landing `clamp(2.5rem, 5.4vw, 4.25rem)`; montos `.amount` 2.6rem | Siempre peso 400. Interlineado 1.04–1.2. `letter-spacing` ligeramente negativo |
| Todo lo demás | **Figtree** (`--font-body`) | 15.5px base; 16–19px en la landing | 500 para enlaces de navegación, 600 para botones, 700 para etiquetas y chips |
| Etiqueta sobre título | `.eyebrow` | .82rem, mayúsculas, +.08em | Terracota por defecto; `.eyebrow.paid` y `.eyebrow.mango` para variantes |

- Las cifras usan `.num` (`font-variant-numeric: tabular-nums`) en tablas y feeds para que los montos se alineen.
- Una sola palabra destacada por título, envuelta en `<em>` dentro de `.lp-hero h1` (se pinta en terracota).
- `h2` dentro de tarjetas del panel: Figtree 1.15rem, peso 700. Young Serif queda para lo que se lee “de lejos”.

---

## 4. Forma, espacio y profundidad

| Token | Valor | Uso |
|---|---|---|
| `--r-sm` | 10px | Campos, alertas, enlaces de navegación |
| `--radius` | 14px | Tarjetas del panel |
| `--r-lg` | 22px | Tarjetas del portal, pasos de la landing |
| `--r-xl` | 32px | Bloques grandes de la landing (prueba, CTA, para quién) |
| pastilla | 999px | Chips, “live pill”, botón “Entrar” |

- Espaciado en múltiplos de 2/4 px: 8, 10, 12, 14, 16, 18, 20, 24, 28, 32. Huecos entre tarjetas: 14–18px en el panel, 18–24px en la landing.
- **Sombras solo en lo que flota**: `--shadow-float` para el teléfono del hero, el tablero flotante, toasts y la tarjeta principal del portal (`.card.lift`). Las tarjetas normales van planas con borde `--line`.
- Ancho máximo: `.wrap` 980px (formularios, portal), `.wrap.wide` 1200px (landing, tableros). El panel usa `.main-in` de 1180px.
- Área mínima táctil: 42px de alto en botones y campos (`.btn.sm` baja a 34px solo en tablas densas del panel).

---

## 5. Componentes

### Estructura

| Componente | Marcado | Notas |
|---|---|---|
| Página pública | `layout({ title, nav, body, bare })` | Barra superior clara, translúcida y fija. `bare: true` no envuelve en `<main class="wrap">` (la landing arma sus propias secciones) |
| Panel de administración | `adminLayout({ title, condo, on, body })` | Barra lateral cacao con navegación del condominio y estado de la CLABE. Debajo de 900px se vuelve barra superior con navegación horizontal desplazable |
| Encabezado de página | `.page-head` | Contexto pequeño en `.muted.small` arriba del `h1`; acciones a la derecha |
| Tarjeta | `.card` | Variantes: `.lift` (flota), `.tint-late` (morosos), `.danger-zone` |
| Rejillas | `.grid2`, `.dash-grid`, `.kpis`, `.stack`, `.row`, `.between` | Todas colapsan a una columna en móvil |

### Controles

| Componente | Clases | Cuándo |
|---|---|---|
| Botón | `.btn` + `.primary` / `.paid` / `.dark` / `.on-dark` / `.danger` / `.danger-text`; tamaños `.big`, `.sm`; `.block` | **Un solo `.primary` por zona de la pantalla.** `.paid` solo para acciones sobre algo ya pagado (ver recibo). `.on-dark` sobre cacao o terracota |
| Control segmentado | `.seg` con `<button aria-pressed>` (filtros) o `role="tab"` + `aria-selected` (pestañas); `.seg.full` ocupa el ancho en 3 columnas | Filtros del tablero, formas de pago del portal |
| Campo | `<label for>` + `input` dentro de `.field`; varios en `.fields` | Siempre con `label` visible o `.sr-only` |
| Casilla | `.check-row` | Opciones de sí/no en ajustes |

### Estados e información

| Componente | Clases | Notas |
|---|---|---|
| Chip | `.chip` + `ok` / `pend` / `partial` / `due` / `accent` / `plain` | Lleva un punto de color antes del texto; `plain` lo quita |
| Alerta | `.alert` + `ok` / `warn` / `due` / `accent` | Una oración, sin título |
| KPI | `.kpi` con `.v` (cifra) y `.l` (etiqueta); `.v.paid` y `.v.pending` colorean | El primer KPI del tablero es `.ring-kpi` con el anillo `ring(pct)` |
| Tile de unidad | `.tile` + `ok` / `pend` / `partial` / `late`; `data-filter` = `paid` / `due` / `late` | Muestra unidad, nombre (solo en el panel, nunca en el demo público), estado en palabra y monto |
| Feed | `ul.feed`, monto en `.amt` | “Pagos en vivo”, recordatorios, morosos |
| Días de recordatorio | `.days` con `span.next` | Calendario compacto de envíos |
| Toast | `toast(msg, 'ok' | 'err')` en `app.js` | Confirma una acción o un pago entrante. Desaparece en 5s |

### Portal del residente

`.portal` (480px) > `.portal-head` (banda cacao con condominio, unidad y saludo) > `.portal-body` (sube 46px sobre la banda). La tarjeta del cargo usa `.amount`, el control `.seg.full.pay-tabs` y paneles `.pay-panel[data-panel]`. Sin JavaScript se ven las tres formas de pago una debajo de otra (la clase `no-js` del `<html>` lo controla).

### Landing

Secciones en orden: hero (`.lp-hero` + `.hero-art`) → banda de datos (`.band .stats`) → cómo funciona (`.steps`, cuatro `.step` con su `.demo`) → prueba interactiva (`.try`) → el dinero (`.money .flow`) → para quién (`.duo`) → preguntas (`.faq` con `<details>`) → cierre (`.cta-band`) → pie (`.site-foot`).

---

## 6. Movimiento

El movimiento cuenta la historia del producto: **llega un cobro → se paga → la unidad se pone verde**. Úsalo solo para eso o para confirmar una acción.

| Animación | Duración | Uso |
|---|---|---|
| `slideDown` / `slideUp` | .45–.55s, `--ease` | Algo nuevo aparece: notificación, toast, elemento del feed |
| `pop` | .5s | Confirmación: palomita de pago, celdas que se crean |
| `flash` | 1.4s | Una unidad acaba de pagarse (anillo verde que se expande) |
| `pulse` | 1.8s, infinito | Solo el punto de “en vivo” |
| `float` | 6s, infinito | Solo el tablero flotante del hero |
| Transiciones de color | .5s | Cambio de estado de un tile |
| Barras y anillo | .8s | Avance de cobranza |

Reglas:

- `--ease` = `cubic-bezier(.2, .8, .2, 1)`: entra rápido y frena suave.
- Nada se mueve en bucle salvo el punto “en vivo”, el tablero flotante y las demos de la landing (que avanzan cada 1.5s y se pausan si la pestaña no está visible).
- **Respeta `prefers-reduced-motion`**: `app.css` apaga animaciones y transiciones, y `app.js` deja las demos de la landing en su estado final. Si agregas una animación con JavaScript, revisa esa preferencia.
- El sonido (`chime()`) solo suena cuando llega un pago real o en la prueba de la landing, nunca al cargar la página.

Las demos de la landing se manejan con atributos (`data-step` en `.hero-art`) y clases (`.on`, `.past`). El CSS decide qué se ve en cada paso, así que la animación no tiene lógica de presentación en JavaScript.

---

## 7. Accesibilidad

- Contraste mínimo 4.5:1 en texto normal; los tokens de la tabla ya lo cumplen en claro y oscuro. Si inventas una combinación, mídela.
- Foco visible: `:focus-visible` dibuja un contorno terracota de 3px. No lo quites.
- Todo lo que se toca es `<a href>` o `<button>`; nunca un `div` con `onclick`.
- Filtros con `aria-pressed`, pestañas con `role="tab"` / `aria-selected` / `aria-controls`.
- Ilustraciones decorativas con `aria-hidden="true"`; la animación del hero tiene un `role="img"` con descripción.
- Los cambios en vivo que importan se anuncian en una región `aria-live` (toasts y la prueba de la landing).
- Iconos: SVG de trazo de 24×24 con `stroke="currentColor"` (ver `icon()` en `layout.js`). Sin fuentes de iconos ni emojis.

---

## 8. Checklist para un componente nuevo

1. ¿Usa tokens (`var(--…)`) y no colores literales? ¿Funciona en modo oscuro?
2. ¿El terracota aparece solo en acciones? ¿Hay un solo botón `.primary` en esa zona?
3. Si muestra un estado de cobro, ¿usa las clases `ok` / `pend` / `partial` / `late` y dice el estado con palabras?
4. ¿Se ve bien a 375px de ancho? ¿Los botones miden al menos 42px de alto?
5. ¿Los montos usan `.num` o Young Serif, y `money()` para el formato?
6. ¿Toda animación tiene un motivo de la lista de la sección 6 y respeta `prefers-reduced-motion`?
7. ¿Los campos tienen `label`? ¿Los controles se pueden usar con teclado?
8. ¿El texto suena a una persona y no a un folleto?

---

## 9. Dónde vive cada cosa

| Archivo | Qué contiene |
|---|---|
| [`public/app.css`](../public/app.css) | Tokens (sección 1) y todos los componentes, numerados igual que este documento |
| [`src/views/layout.js`](../src/views/layout.js) | `layout()` (público), `adminLayout()` (panel), `logo`, `icon()` |
| [`src/views/html.js`](../src/views/html.js) | `STATUS` (estado → clase y etiqueta), `money()`, formatos de fecha |
| [`src/views/pages.js`](../src/views/pages.js) | Las pantallas |
| [`public/app.js`](../public/app.js) | Toasts, tiempo real, filtros, pestañas de pago, demos de la landing |
