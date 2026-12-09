# VecinPago: documentación técnica

Guía para desarrolladores que se incorporan al proyecto. Describe el código tal como está en la rama `main` (commit `4a92712`, diciembre 2026). Las referencias a archivos llevan número de línea para ubicar cada punto.

## Índice

0. [Contexto del proyecto](#0-contexto-del-proyecto)
1. [Resumen general y arquitectura](#1-resumen-general-y-arquitectura)
2. [Mapa de directorios y componentes](#2-mapa-de-directorios-y-componentes)
3. [Flujo de datos y lógica principal](#3-flujo-de-datos-y-lógica-principal)
4. [Instalación y configuración](#4-instalación-y-configuración)
5. [Endpoints y funciones principales](#5-endpoints-y-funciones-principales)
6. [Puntos críticos y deuda técnica](#6-puntos-críticos-y-deuda-técnica)
7. [Información faltante](#7-información-faltante)

---

## 0. Contexto del proyecto

### Objetivo

VecinPago cobra las cuotas de mantenimiento de condominios, privadas y edificios de departamentos en México usando **CoDi** (Cobro Digital de Banxico) a través de la API del proveedor **pey** (`api.pey.mx`).

El problema que resuelve: la administración de un condominio hoy cobra por transferencia y concilia a mano. Con VecinPago:

- La administración genera el cobro del mes y cada unidad recibe una **solicitud de cobro CoDi** (notificación push) en la app de su banco.
- El residente también puede pagar desde su **portal privado** con un **QR CoDi** o un **link de pago** de pey (CoDi o tarjeta).
- El dinero entra directo a la **CLABE del condominio** (no pasa por VecinPago).
- Un **webhook** de pey marca la unidad como pagada; el tablero se actualiza **en vivo** y el residente obtiene su recibo con la clave de rastreo SPEI.

### Stack tecnológico

| Capa | Tecnología | Notas |
|---|---|---|
| Runtime | **Node.js ≥ 22.13** | Requerido por `node:sqlite` (módulo nativo, todavía experimental). |
| Lenguaje | JavaScript, **ES Modules** (`"type": "module"`) | Sin TypeScript, sin transpilación ni build. |
| Framework HTTP | **Express 4** (`^4.21.2`) | Rutas, body parsing, archivos estáticos. |
| Base de datos | **SQLite** vía `node:sqlite` (`DatabaseSync`) | Un archivo, modo WAL, acceso síncrono. Sin ORM. |
| Vistas | HTML renderizado en el servidor con un *tagged template* propio (`html\`...\``) | Sin motor de plantillas ni framework de front-end. |
| Front-end | JavaScript vanilla (`public/app.js`) + CSS propio | Sin bundler. Fuentes de Google Fonts. |
| Tiempo real | **Server-Sent Events (SSE)** + `EventEmitter` en memoria | |
| QR | `qrcode` (`^1.5.4`) | Genera el SVG del QR CoDi en el servidor. |
| Pagos | API REST de **pey** (CoDi QR, CoDi push, links de pago, cuentas bancarias) | Versión de la spec referida en código: `2026-10-20` ([src/pey.js:1](../src/pey.js#L1)). |
| Webhooks | **Standard Webhooks** (HMAC-SHA256) | Implementación propia, sin librería. |
| Pruebas | `node:test` + `node:assert` | Sin dependencias de testing. |
| Despliegue | Docker (`node:22-alpine`) con volumen persistente en `/data` | README sugiere Railway, Fly.io, Render o VPS. |

Dependencias de producción: solo `express` y `qrcode`. No hay dependencias de desarrollo.

### Estado del proyecto

Código joven (6 commits, primera versión en diciembre 2026), con rastros de origen en un hackatón (`.gitignore` excluye `NOTAS-HACKATON.md` y `ENTREGA.md`; [src/demo.js:1](../src/demo.js#L1) habla del "jurado"). Funciona como MVP de una sola instancia con un solo administrador. Ver la [sección 6](#6-puntos-críticos-y-deuda-técnica) antes de usarlo con dinero y residentes reales.

---

## 1. Resumen general y arquitectura

Es un **monolito** Node/Express de un solo proceso. El mismo proceso:

1. Sirve las páginas HTML (landing, panel de administración, portal del residente, demo).
2. Expone endpoints JSON que usa `public/app.js` (enviar push, crear link de pago, verificar pago).
3. Recibe los webhooks de pey.
4. Mantiene conexiones SSE para refrescar tableros y portales en vivo.
5. Corre dos procesos en segundo plano con `setInterval`: **conciliación de respaldo** (cada 90 s) y **recordatorios automáticos** (cada 15 min).

```mermaid
flowchart LR
  subgraph Navegador
    A[Administración<br>/admin]
    R[Residente<br>/r/:token]
    D[Visitante<br>/demo]
  end

  subgraph "Proceso Node (src/server.js)"
    RT[Rutas Express]
    V[views/*<br>HTML en servidor]
    B[billing.js<br>cobranza y conciliación]
    BUS((bus<br>EventEmitter))
    SSE[SSE<br>/events/*]
    REC[reconcile.js<br>cada 90 s]
    REM[reminders.js<br>cada 15 min]
    P[pey.js<br>cliente HTTP / mock]
    DB[(SQLite<br>data/vecinpago.db)]
  end

  PEY[API de pey<br>api.pey.mx]
  BANCO[App del banco<br>del residente]

  A & R & D -->|HTTP| RT
  RT --> V
  RT --> B
  B --> DB
  B --> P
  REC --> P
  REC --> B
  REM --> B
  P -->|REST + Bearer| PEY
  PEY -->|push CoDi| BANCO
  BANCO -->|paga| PEY
  PEY -->|webhook firmado<br>POST /webhooks/pey| RT
  B -->|emit change| BUS
  BUS --> SSE
  SSE -->|event: change| A & R & D
```

### Conceptos del dominio

| Concepto | Tabla | Descripción |
|---|---|---|
| Condominio | `condos` | Cliente de VecinPago. Tiene cuota por defecto, día de vencimiento (1–28), CLABE registrada en pey y configuración de recordatorios. |
| Unidad | `units` | Departamento/casa. Tiene residente, celular CoDi (10 dígitos), cuota propia opcional y un **token** que es el link privado de su portal. |
| Periodo | `periods` | Un mes de cobro (`key` = `"2026-12"`), con su fecha de vencimiento. |
| Cargo | `charges` | Lo que debe una unidad en un periodo. Estado `pending` → `partial` → `paid`. |
| Pago | `payments` | Una transacción liquidada en pey. Puede no estar ligada a un cargo ("sin identificar"). |
| Modo simulado | — | Sin `PEY_API_KEY`, `pey.js` responde con datos falsos y aparecen botones para simular pagos. |
| Demo | `condos.is_demo` / `condos.sample` | Un condominio público en `/demo`. `sample=1` es el condominio de ejemplo con datos ficticios. |

---

## 2. Mapa de directorios y componentes

```
vecinpago/
├── src/
│   ├── server.js          Punto de entrada: Express, rutas, sesión admin, webhook, SSE, arranque
│   ├── config.js          Lee variables de entorno y define defaults
│   ├── db.js              Abre SQLite, crea el esquema, migraciones, helpers q/tx
│   ├── billing.js         Núcleo de negocio: periodos, cargos, QR, push, links, conciliación, saldos
│   ├── pey.js             Cliente de la API de pey + implementación simulada (mock)
│   ├── webhooks.js        Firma y verificación Standard Webhooks
│   ├── reconcile.js       Conciliación de respaldo consultando a pey (polling)
│   ├── reminders.js       Recordatorios automáticos por push CoDi
│   ├── demo.js            Siembra y mantiene el condominio de ejemplo de /demo
│   └── views/
│       ├── html.js        Tagged template con escape automático, formateo de dinero/fechas, etiquetas
│       ├── layout.js      Esqueleto HTML común (head, barra superior, toasts)
│       └── pages.js       Todas las páginas: landing, login, panel, unidades, ajustes, portal, recibo…
├── public/
│   ├── app.js             JS del navegador: SSE, botones data-post / data-link / data-push, toasts, sonido
│   ├── app.css            Estilos
│   └── favicon.svg
├── test/
│   ├── webhook.test.js            Firmas, idempotencia, pagos parciales, conciliación por push/QR
│   └── reminders-links.test.js    Reglas de recordatorios y links de pago
├── Dockerfile             Imagen node:22-alpine, DB en /data
├── .env.example           Variables de entorno de referencia (incompleto, ver §4)
└── package.json           Scripts start / dev / test
```

### Responsabilidad de cada módulo

| Módulo | Depende de | Responsabilidad | Exporta (principal) |
|---|---|---|---|
| [server.js](../src/server.js) | todos | Capa HTTP. Valida entrada, autentica admin, delega en `billing`, renderiza vistas. Al arrancar siembra el demo si la DB está vacía y lanza los procesos periódicos. | `app` |
| [config.js](../src/config.js) | — | Única lectura de `process.env`. | `config`, `isProd` |
| [db.js](../src/db.js) | config | Esquema (`CREATE TABLE IF NOT EXISTS`) y migraciones con `addColumn`. Helpers `q.one/all/run` y `tx(fn)` (transacción `BEGIN IMMEDIATE`). | `db`, `q`, `tx`, `newToken` |
| [billing.js](../src/billing.js) | db, config, pey | Lógica de cobranza. Es el único módulo que modifica `charges` y `payments` (además de `demo.js`). Emite eventos en `bus`. | ver [§5.3](#53-funciones-principales-de-srcbillingjs) |
| [pey.js](../src/pey.js) | config | Envuelve `fetch` hacia pey (timeout 20 s, errores como `PeyError`). Si `config.peyMock`, responde desde mapas en memoria. | `createQr`, `createPush`, `createPaymentLink`, … |
| [webhooks.js](../src/webhooks.js) | — | `sign()` y `verify()` de Standard Webhooks, tolerancia de 5 min. | `sign`, `verify` |
| [reconcile.js](../src/reconcile.js) | db, config, pey, billing | Consulta a pey el estado de push, QR y links de un cargo y aplica los pagos que falten. | `reconcileCharge`, `startReconciler` |
| [reminders.js](../src/reminders.js) | db, billing | Decide qué recordatorio toca cada día y reenvía la push. | `runReminders`, `reminderKind`, `reminderOutlook`, `startReminders` |
| [demo.js](../src/demo.js) | db, config, billing | Crea "Torres Jacarandas" (24 unidades, 2 meses de historial ficticio y el mes en curso con 8 cargos reales por `DEMO_AMOUNT`). Rellena cargos cuando se agotan. | `seedDemo`, `ensureDemoPool`, `setDemo`, `clearDemo`, `demoCondo` |
| [views/](../src/views) | config | HTML con escape automático. `raw()` solo para HTML confiable (atributos `selected`/`checked` y el SVG del QR). | funciones por página |

### Modelo de datos

```mermaid
erDiagram
  condos ||--o{ units : tiene
  condos ||--o{ periods : tiene
  units ||--o{ charges : debe
  periods ||--o{ charges : agrupa
  charges ||--o{ push_requests : "push enviadas"
  charges ||--o{ charge_qrs : "QR emitidos"
  charges ||--o{ charge_links : "links de pago"
  charges ||--o{ reminder_log : recordatorios
  charges |o--o{ payments : "liquida (opcional)"
  condos |o--o{ payments : ""
  units |o--o{ payments : ""
```

| Tabla | Clave / únicos | Campos relevantes |
|---|---|---|
| `condos` | `id` | `default_fee_cents`, `due_day`, `bank_account_id` (ULID pey), `bank_status` (`PENDING`/`PROCESSING`/`ACTIVE`/`ERROR`), `is_demo`, `sample`, `reminders_on`, `remind_before_days`, `remind_on_due`, `remind_after_days` |
| `units` | `id`; único `(condo_id, label)`; único `token` | `phone` (10 dígitos), `fee_cents` (NULL = cuota del condominio), `active` |
| `periods` | `id`; único `(condo_id, key)` | `key` `YYYY-MM`, `due_date` `YYYY-MM-DD` |
| `charges` | `id`; único `(unit_id, period_id)` | `amount_cents`, `paid_cents`, `status`, `concept` (≤ 40 car.), `num_ref` (`id % 10^7`), `qr_id`/`qr_string` (QR vigente), `last_push_at`, `last_push_tx`, `qr_seen_at`, `is_sample`, `last_reminder_day`, `reminder_count` |
| `payments` | `id`; único `transaction_id` (idempotencia) | `charge_id` (NULL = sin identificar), `method` (`CODI_PN`, `CODI_QR`, `LINK_CODI`, `LINK_CARD`, `SAMPLE`), `tracking_key`, `raw` (JSON del evento) |
| `push_requests` | `transaction_id` | Mapa push → cargo |
| `charge_qrs` | `qr_id` (IDC Banxico) | Historial de QR por cargo |
| `charge_links` | `link_id` | `url`, `amount_cents` del link vigente |
| `webhook_events` | `id` (header `webhook-id`) | Deduplicación y bitácora (`type`, `body`, `result`) |
| `reminder_log` | `id` | `kind` (`before`/`due`/`after`), `day`, `ok`, `error` |

Todos los montos se guardan en **centavos (INTEGER)**. pey recibe pesos (`cents / 100`, [src/pey.js:36](../src/pey.js#L36)). Las fechas de registro son *unix epoch* en segundos.

---

## 3. Flujo de datos y lógica principal

### 3.1 Ciclo mensual de cobro

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant S as server.js
  participant B as billing.js
  participant P as pey
  actor Res as Residente

  Admin->>S: POST /admin/c/:cid/periodo
  S->>B: generatePeriod(condoId, key)
  B->>B: INSERT period + 1 charge por unidad activa (idempotente)
  Admin->>S: POST /admin/c/:cid/p/:pid/push
  S->>B: sendPushToPending(periodId)
  loop cada cargo no pagado con celular (secuencial)
    B->>P: POST /codi/pn {amount, phoneNumber, numRef, bankAccountId, metadata.chargeId}
    P-->>B: {transactionId, codiId}
    B->>B: guarda push_requests, last_push_*
  end
  P-->>Res: solicitud CoDi en la app del banco
  Res->>P: acepta y paga
  P->>S: POST /webhooks/pey (codi.pn.payment_received)
  S->>B: applyPaymentEvent(evt)
  B->>B: INSERT payment, actualiza charge
  B-->>S: emitPayment → bus "change"
  S-->>Admin: SSE: tablero se refresca + sonido
  S-->>Res: SSE: portal muestra "pagado"
```

Detalles:

- **`generatePeriod`** ([billing.js:50](../src/billing.js#L50)) usa `INSERT OR IGNORE`: llamarlo dos veces no duplica cargos. Omite unidades con cuota 0. El periodo que se genera es el mes en curso, o el siguiente al último existente ([server.js:104](../src/server.js#L104)).
- **`numRef`** es `chargeId % 10_000_000` (referencia numérica de 7 dígitos de CoDi). **`concept`** es `"Mant <Mes> <unidad>"` recortado a 40 caracteres.
- **`bankAccountId`** solo se manda si la CLABE del condominio está `ACTIVE` ([billing.js:88](../src/billing.js#L88)); si no, el cobro va a la cuenta por defecto de la API key.
- `sendPushToPending` se detiene si pey responde `CALL_LIMIT_REACHED`.

### 3.2 Pagos desde el portal del residente

El portal `/r/:token` ofrece tres vías:

| Vía | Qué hace | Código |
|---|---|---|
| **QR CoDi** | Al cargar la página se crea (una vez) un QR en pey por el saldo pendiente, sin expiración, y se renderiza como SVG. Se marca `qr_seen_at` para que la conciliación de respaldo lo vigile. | [server.js:157](../src/server.js#L157), [billing.js:94](../src/billing.js#L94) |
| **Push CoDi** | El residente escribe su celular y se le manda la solicitud. En condominios reales solo se acepta el celular registrado (si la unidad tiene uno). | [server.js:203](../src/server.js#L203) |
| **Link de pago** | Se crea/reutiliza un link de pey (CoDi o tarjeta). Al volver (`?link=1`) se concilia de inmediato. Requiere `BASE_URL` con `https://` fuera de modo simulado. | [server.js:222](../src/server.js#L222), [billing.js:239](../src/billing.js#L239) |

El link se **reutiliza** si el monto coincide, se **actualiza** (`/payment-link/update`) si cambió el saldo y sigue `PENDING`, o se **crea uno nuevo** si pey rechaza la actualización.

### 3.3 Conciliación de pagos (`applyPaymentEvent`)

Toda entrada de dinero (webhook, conciliación de respaldo, simulador) termina en [`applyPaymentEvent`](../src/billing.js#L163), dentro de una transacción:

1. **Idempotencia:** si ya existe un `payment` con ese `transactionId`, devuelve `null` y no hace nada.
2. **Buscar el cargo**, en este orden (el código manda; el README lista un orden distinto):
   1. `metadata.externalMetadata.chargeId` con `app === 'vecinpago'`
   2. `paymentLinkId` → `charge_links`
   3. `clientReferenceId` con forma `charge-<id>`
   4. `transactionId` en `push_requests` (solo eventos `codi.pn.*`)
   5. `codiQrId` → `charge_qrs`
3. **Registrar** el pago en `payments` (con `charge_id = NULL` si no hubo coincidencia → aparece en "Pagos sin identificar").
4. **Actualizar el cargo:** `paid_cents += monto`; `status = paid` si cubre el total, si no `partial`. En `partial` se borra el QR vigente para que el portal genere uno nuevo por el saldo.

```mermaid
stateDiagram-v2
  [*] --> pending: generatePeriod
  pending --> partial: pago < saldo
  partial --> partial: otro pago < saldo
  pending --> paid: pago >= saldo
  partial --> paid: pago >= saldo
  paid --> [*]
  note right of paid
    Si paid_cents > amount_cents
    el excedente queda como
    saldo a favor (unitBalance < 0)
  end note
```

Para links de pago ([billing.js:216](../src/billing.js#L216)) se registra solo `amountBreakdown.base` (sin propina ni comisión) por cada transacción, y solo si el estado es `PAID` o `PARTIAL`.

### 3.4 Webhook de pey

[`POST /webhooks/pey`](../src/server.js#L29) lee el cuerpo **crudo** (antes de `express.json`) para verificar la firma:

```mermaid
flowchart TD
  A[POST /webhooks/pey] --> B{PEY_WEBHOOK_SECRET?}
  B -- sí --> C{verify firma y timestamp ±5 min}
  C -- falla --> R401[401]
  C -- ok --> E
  B -- no --> M{modo simulado?}
  M -- no --> R500[500: secret no configurado]
  M -- sí --> E{webhook-id ya en webhook_events?}
  E -- sí --> DUP[200 duplicate]
  E -- no --> F{evt.type}
  F -- codi.qr / codi.pn .payment_received --> G[applyPaymentEvent + emitPayment]
  F -- payment_link.status_updated --> H[applyPaymentLinkEvent + emitPayment]
  F -- contiene 'bank' y trae status --> I[setBankStatusById]
  F -- otro --> J[ignored]
  G & H & I & J --> K[INSERT webhook_events] --> OK[200]
  G & H & I -. excepción .-> R5[500 → pey reintenta]
```

Hay doble idempotencia: por `webhook-id` (tabla `webhook_events`) y por `transactionId` (único en `payments`).

### 3.5 Conciliación de respaldo

Si un webhook se pierde, [`startReconciler`](../src/reconcile.js#L62) revisa cada 90 s hasta 10 cargos no pagados con actividad en los últimos 30 min (push enviada, QR visto o link creado). Por cada uno, [`reconcileCharge`](../src/reconcile.js#L20) consulta:

| Fuente | Endpoint pey | Límite |
|---|---|---|
| Push de las últimas 24 h | `GET /transaction/{id}` | 3 más recientes |
| QR emitidos | `GET /transaction/codi/qr/{idc}` | 3 más recientes |
| Links de pago | `GET /payment-link/{id}` | 3 más recientes |

También se ejecuta a demanda: botón "Verificar pago" del portal (`POST /r/:token/verificar/:chargeId`) y al volver de un link de pago. En modo simulado no hace nada.

### 3.6 Recordatorios automáticos

[`runReminders`](../src/reminders.js#L44) corre 30 s después del arranque y luego cada 15 min. Reglas:

| Regla | Valor | Dónde |
|---|---|---|
| Ventana de envío | 9:00–20:00, hora del centro (UTC−6 fijo) | `SEND_FROM_HOUR`, `SEND_TO_HOUR` |
| Máximo por cargo | 6 recordatorios | `MAX_PER_CHARGE` |
| Límite después del vencimiento | 30 días | `AFTER_LIMIT_DAYS` |
| Uno por día por cargo | `charges.last_reminder_day` | |
| No repetir si admin envió push en las últimas 12 h | `charges.last_push_at` | |
| Tipos | `before` (N días antes), `due` (el día), `after` (cada N días después) | Configurable por condominio en Ajustes (0–15 días) |
| Exclusiones | Cargos pagados o de ejemplo, condominio de ejemplo, recordatorios apagados, unidades inactivas o sin celular de 10 dígitos | `PENDING_SQL` |

Cada intento se registra en `reminder_log`. Si pey responde con límite de llamadas, se corta la vuelta.

### 3.7 Actualización en vivo (SSE)

- `billing.bus` es un `EventEmitter` en memoria. `sendPush` emite `{kind: 'push', …}` y `emitPayment` emite `{kind: 'payment', condoId, chargeId, unitId, unitLabel, unitToken, amountCents, status, paymentId}`.
- `GET /events/condo/:id` (admin o condominio demo) y `GET /events/unit/:token` (portal) filtran esos eventos y los envían como `event: change`. Ping cada 25 s.
- En el navegador ([public/app.js:43](../public/app.js#L43)): el tablero pide el HTML parcial con el header `X-Partial: 1` y reemplaza `#live`; el portal recarga con `?pagado=1`.

### 3.8 Interacción del front-end

`public/app.js` funciona con atributos `data-*` en el HTML, sin framework:

| Atributo | Comportamiento |
|---|---|
| `data-post="/url"` | `POST` JSON; muestra `message` en un toast; recarga si `reload: true`. Soporta `data-confirm`. |
| `data-link="/url"` | `POST` y redirige a `url` de la respuesta (link de pago). |
| `data-push="/url"` (form) | `POST {phone}` para mandar la push desde el portal. |
| `data-copy="texto"` | Copia al portapapeles. |
| `body[data-sse]` | URL del stream SSE. `body[data-portal]` cambia el comportamiento a "portal". |

---

## 4. Instalación y configuración

### 4.1 Requisitos previos

| Requisito | Versión | Motivo |
|---|---|---|
| Node.js | **≥ 22.13** | `node:sqlite`. Las pruebas pasan con Node 26. |
| npm | el que trae Node | |
| Cuenta en [portal.pey.mx](https://portal.pey.mx) | — | Solo para cobrar de verdad. Sin ella corre en modo simulado. |
| URL pública con HTTPS | — | Necesaria para recibir webhooks y crear links de pago reales. |

### 4.2 Variables de entorno

Todas se leen en [src/config.js](../src/config.js). Ninguna es obligatoria para correr en local.

| Variable | Default | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP. |
| `BASE_URL` | `http://localhost:$PORT` | URL pública sin `/` final. Se usa en links del portal, WhatsApp y `successUrl` de links de pago. Debe ser `https://` en producción. |
| `DATABASE_PATH` | `./data/vecinpago.db` | Archivo SQLite. El directorio se crea solo. En Docker: `/data/vecinpago.db`. |
| `PEY_API_KEY` | vacío | API key de pey. **Si está vacía, se activa el modo simulado.** |
| `PEY_BASE_URL` | `https://api.pey.mx` | Base de la API de pey. |
| `PEY_WEBHOOK_SECRET` | vacío | Secreto `whsec_…` del webhook. Fuera de modo simulado, sin él los webhooks se rechazan con 500. |
| `PEY_MOCK` | `true` si no hay `PEY_API_KEY` | Fuerza o desactiva el modo simulado (`1/true/yes/on`). |
| `PUSH_EXPIRATION_SECONDS` | `86400` | Vigencia de la push CoDi. Mínimo 360. |
| `ADMIN_PASSWORD` | `admin` | Contraseña única del panel. |
| `SESSION_SECRET` | aleatorio en cada arranque | Firma la cookie de sesión. Sin fijarlo, las sesiones se pierden al reiniciar. |
| `DEMO_AMOUNT` | `0.01` | Monto (pesos) de los cargos reales del demo. |
| `DEMO_PUSH_PER_HOUR` | `5` | Límite de push del demo por IP por hora. |
| `NODE_ENV` | — | `production` activa la cookie `Secure` y caché de 1 h para estáticos. |

> **Importante:** la app **no carga `.env` automáticamente** (no usa `dotenv` ni `--env-file`). `npm start` solo ve las variables del entorno del proceso. Para usar un archivo `.env` en local, usa `node --env-file=.env` (ver abajo) o exporta las variables en tu shell. `.env.example` no incluye `PORT`, `PEY_BASE_URL`, `PEY_MOCK`, `DEMO_PUSH_PER_HOUR` ni `NODE_ENV`.

Ejemplo de `.env` para producción:

```dotenv
PEY_API_KEY=pk_live_xxx
PEY_WEBHOOK_SECRET=whsec_xxx
BASE_URL=https://vecinpago.ejemplo.mx
ADMIN_PASSWORD=una-contraseña-fuerte
SESSION_SECRET=cadena-aleatoria-de-64-caracteres
DATABASE_PATH=/data/vecinpago.db
NODE_ENV=production
```

### 4.3 Levantar el entorno local

```bash
git clone https://github.com/jeroguzman/vecinpago.git
cd vecinpago
npm install
npm start          # o: npm run dev  (reinicia al guardar, node --watch)
```

Con un archivo `.env`:

```bash
cp .env.example .env
node --env-file=.env --disable-warning=ExperimentalWarning src/server.js
```

En PowerShell:

```powershell
Copy-Item .env.example .env
node --env-file=.env --disable-warning=ExperimentalWarning src/server.js
```

Después de arrancar:

| URL | Qué hay |
|---|---|
| http://localhost:3000/ | Landing |
| http://localhost:3000/demo | Tablero público del condominio de ejemplo (se crea solo si la DB está vacía) |
| http://localhost:3000/login | Panel de administración (contraseña `admin` si no configuraste `ADMIN_PASSWORD`) |
| http://localhost:3000/health | `{"ok":true,"mock":true}` |

En modo simulado aparece una barra amarilla, el portal muestra el botón "Simular pago" y los links de pago abren una página falsa en `/dev/link/:id`.

Para reiniciar los datos, borra la carpeta `data/`.

### 4.4 Pruebas

```bash
npm test
```

Usan una base temporal en el directorio temporal del sistema y `PEY_MOCK=1`, así que no tocan `data/` ni llaman a pey. Cubren: firmas de webhook, idempotencia, pagos parciales, conciliación por push/QR/link, pagos sin identificar y reglas de recordatorios (18 pruebas). No hay pruebas de rutas HTTP ni de vistas.

### 4.5 Conectar con pey

1. En portal.pey.mx → Finanzas, crea una cuenta de pago CoDi. Para pruebas el mismo día existe la CLABE de prueba de la documentación de pey (está en `TEST_CLABE`, [billing.js:17](../src/billing.js#L17)); el dinero que se le paga no se devuelve, así que usa `$0.01`.
2. En Desarrollador, crea una API key ligada a esa cuenta → `PEY_API_KEY`.
3. Configura el webhook de esa API key a `https://<BASE_URL>/webhooks/pey` → `PEY_WEBHOOK_SECRET`.
4. Cada condominio registra su propia CLABE en **Ajustes**. Banxico tarda hasta 5 días hábiles en activarla (`bank_status = ACTIVE`). Mientras no esté activa, los cobros van a la cuenta por defecto de la API key.

### 4.6 Despliegue

```bash
docker build -t vecinpago .
docker run -p 3000:3000 -v vecinpago-data:/data --env-file .env vecinpago
```

- La base vive en `/data`: **monta un volumen persistente** o perderás todo en cada despliegue.
- Corre **una sola instancia** (ver §6: SQLite, SSE y tareas periódicas en memoria).
- Pon un proxy con HTTPS delante (Railway/Fly/Render lo hacen). El proxy no debe almacenar en búfer las respuestas SSE (se envía `X-Accel-Buffering: no`).

---

## 5. Endpoints y funciones principales

Convenciones: las rutas que responden HTML redirigen o renderizan una página; las que responden JSON devuelven `{ ok: boolean, message?, error?, reload?, url? }`. Los formularios del panel se envían como `application/x-www-form-urlencoded`; los botones de `app.js` envían JSON.

### 5.1 Rutas HTTP

#### Públicas

| Método | Ruta | Entrada | Salida |
|---|---|---|---|
| GET | `/` | — | HTML landing |
| GET | `/health` | — | `{ ok: true, mock: boolean }` |
| GET | `/demo` | `?p=<periodId>`; header `X-Partial` | Tablero del demo (o parcial `#live`; 204 sin periodo; 404 si no hay demo) |
| GET | `/demo/probar` | — | Redirige al portal de una unidad pendiente al azar |
| GET | `/login` | — | Formulario |
| POST | `/login` | `password` | Cookie `vecinpago_admin` (14 días) y redirige a `/admin`; 401 si falla |
| GET | `/logout` | — | Borra la cookie, redirige a `/` |

#### Portal del residente (autenticado por el token de la URL)

| Método | Ruta | Entrada | Salida |
|---|---|---|---|
| GET | `/r/:token` | `?link=1` (concilia al volver de un link), `?pagado=1`, `?demo=1` | HTML con cargos, QR SVG, historial y saldo. **Crea QR en pey si no existe.** |
| POST | `/r/:token/push/:chargeId` | JSON `{ phone }` (10 dígitos, acepta prefijo 52) | `{ ok, message }`; 400 celular inválido o distinto al registrado; 404 cargo; 429 límite del demo |
| POST | `/r/:token/link/:chargeId` | — | `{ ok, url }` del link de pago de pey |
| POST | `/r/:token/verificar/:chargeId` | — | `{ ok, message, reload }` (`reload: true` si encontró pagos nuevos) |
| GET | `/r/:token/recibo/:paymentId` | — | HTML del recibo |

#### Tiempo real

| Método | Ruta | Acceso | Eventos |
|---|---|---|---|
| GET | `/events/condo/:id` | Admin, o cualquiera si el condominio es demo (403 si no) | `push` y `payment` del condominio |
| GET | `/events/unit/:token` | Token válido | `payment` de esa unidad |

#### Administración (cookie de sesión; sin ella redirige a `/login` o responde 401 JSON)

| Método | Ruta | Entrada | Efecto |
|---|---|---|---|
| GET | `/admin` | `?ok=` mensaje | Lista de condominios con % de cobranza |
| POST | `/admin/condos` | `name, address, kind (condominio\|privada\|edificio), fee, due_day (1–28)` | Crea condominio → `/admin/c/:id/unidades` |
| POST | `/admin/condos/ejemplo` | — | Crea otro condominio de ejemplo |
| GET | `/admin/c/:cid` | `?p=<periodId>`; `X-Partial` | Tablero del condominio |
| POST | `/admin/c/:cid/periodo` | — | `generatePeriod` del siguiente mes |
| POST | `/admin/c/:cid/p/:pid/push` | — | JSON. Push a todos los pendientes con celular |
| POST | `/admin/charges/:id/push` | — | JSON. Push a un cargo |
| GET | `/admin/c/:cid/unidades` | — | Lista de unidades con saldo |
| POST | `/admin/c/:cid/unidades` | `label, resident_name, phone, fee` | Alta o actualización por `label` |
| POST | `/admin/c/:cid/unidades/importar` | `csv`: líneas `unidad,nombre,celular,cuota` (separador `,` `;` o tab) | Alta/actualización masiva |
| GET | `/admin/c/:cid/u/:uid` | — | Detalle: cargos, pagos, recordatorios |
| GET | `/admin/c/:cid/ajustes` | `?ok=`, `?err=` | Ajustes; refresca el estado de la CLABE en pey |
| POST | `/admin/c/:cid/ajustes` | `name, kind, fee, due_day, address` | Guarda datos generales |
| POST | `/admin/c/:cid/recordatorios` | `reminders_on, remind_before_days (0–15), remind_on_due, remind_after_days (0–15)` | Guarda recordatorios |
| POST | `/admin/c/:cid/banco` | `alias, name, clabe (18 díg.), entity (PERSON\|BUSINESS), taxId?` | `POST /bank-account` en pey |
| POST | `/admin/c/:cid/banco/prueba` | — | Registra la CLABE de prueba de pey |
| POST | `/admin/c/:cid/banco/refrescar` | — | `GET /bank-account/{id}` |
| POST | `/admin/c/:cid/demo` | `back?` | Marca este condominio como demo público |
| POST | `/admin/c/:cid/quitar-demo` | `back?` | Quita el demo |
| POST | `/admin/c/:cid/eliminar` | `confirm` = nombre exacto | Borra el condominio **y todo en cascada** |

#### Webhook

| Método | Ruta | Entrada | Salida |
|---|---|---|---|
| POST | `/webhooks/pey` | Headers `webhook-id`, `webhook-timestamp`, `webhook-signature`; cuerpo JSON de pey | `200 {ok}`, `200 {ok, duplicate}`, `400` JSON inválido, `401` firma, `500` error (pey reintenta) |

Eventos manejados: `codi.qr.payment_received`, `codi.pn.payment_received`, `payment_link.status_updated` y cualquier tipo que contenga `bank` con `codiStatus`/`status`.

#### Solo modo simulado (404 si `PEY_MOCK` está apagado)

| Método | Ruta | Efecto |
|---|---|---|
| POST | `/dev/simulate/:chargeId` | Simula el pago del saldo pendiente (push o QR) |
| GET | `/dev/link/:id` | Página de pago simulada |
| POST | `/dev/link/:id/pagar` | `method=CODI\|CARD`; simula el pago del link y redirige a `successUrl` |

### 5.2 Cliente de pey (`src/pey.js`)

Todas devuelven la respuesta JSON de pey o lanzan `PeyError { status, type, requestId, message }`. Montos de entrada en centavos.

| Función | Endpoint pey | Entrada | Salida usada |
|---|---|---|---|
| `createQr` | `POST /codi/qr` | `amountCents, concept, numRef, expiration, bankAccountId?, metadata` | `{ id (IDC), qrString }` |
| `createPush` | `POST /codi/pn` | `amountCents, phone, concept, numRef, expiration, bankAccountId?, metadata` | `{ transactionId, codiId }`. Si pey rechaza la expiración, reintenta con 360 s. |
| `createPaymentLink` | `POST /payment-link/create` | `amountCents, successUrl, backUrl, clientReferenceId, metadata` | `{ id, url }` |
| `updatePaymentLink` | `POST /payment-link/update` | `paymentLinkId, amountCents` | 409 si el link ya no está `PENDING` |
| `getPaymentLink` | `GET /payment-link/{id}` | `id` | `{ id, status, transactions[] }` |
| `registerBankAccount` | `POST /bank-account` | `alias, name, clabe, entity, taxId?` | `{ id, codiStatus }` |
| `getBankAccount` | `GET /bank-account/{id}` | `id` | `{ codiStatus }` |
| `getTransaction` | `GET /transaction/{id}` | `id` | `{ status, amount, metadata, … }` |
| `getQrTransactions` | `GET /transaction/codi/qr/{idc}` | `idc` | `{ items[] }` |

El `metadata` que se manda siempre es `{ app: 'vecinpago', chargeId, unitId, period }`; pey lo regresa en `metadata.externalMetadata`.

### 5.3 Funciones principales de `src/billing.js`

| Función | Entrada | Salida | Efectos |
|---|---|---|---|
| `generatePeriod(condoId, key)` | id, `"YYYY-MM"` | `{ period, created }` | Inserta periodo y cargos (idempotente) |
| `ensureQr(chargeId)` | id | contexto del cargo con `qr_string` | Llama a pey la primera vez |
| `sendPush(chargeId, { phone? })` | id, celular opcional | respuesta de pey | Inserta `push_requests`, emite `push` |
| `sendPushToPending(periodId)` | id | `{ sent, failed[] }` | Push secuencial |
| `ensurePaymentLink(chargeId)` | id | `url` | Crea/actualiza/reutiliza link |
| `applyPaymentEvent(evt)` | evento normalizado `{ type, transactionId, amount (pesos), metadata, codiQrId?, paymentLinkId?, clientReferenceId?, datePaid?, … }` | `null` si duplicado; `{ paymentId, ctx, amountCents, method }` | Inserta pago, actualiza cargo |
| `applyPaymentLinkEvent(evt)` | evento `payment_link.status_updated` o respuesta de `GET /payment-link` | arreglo de resultados nuevos | Llama a `applyPaymentEvent` por transacción |
| `emitPayment(result)` | resultado anterior | — | Emite `payment` en `bus` |
| `periodStats(periodId)` | id | `{ units, billed, collected, pending, paid_units, partial_units, pct }` | — |
| `unitBalance(unitId)` | id | centavos (positivo = debe; negativo = saldo a favor) | — |
| `delinquents(condoId)` | id | unidades con ≥ 2 cargos no pagados | — |
| `registerCondoBank`, `useTestClabe`, `refreshBank`, `setBankStatusById` | — | condominio actualizado | Registran o refrescan la CLABE |
| `currentPeriodKey`, `nextPeriodKey`, `periodInfo`, `mxNow` | fechas | claves y fechas en hora del centro | — |

---

## 6. Puntos críticos y deuda técnica

Ordenados por severidad. "Alta" = riesgo de seguridad o pérdida de dinero/datos con el código actual.

### Severidad alta

| # | Problema | Dónde | Riesgo | Recomendación |
|---|---|---|---|---|
| 1 | **Un condominio real marcado como demo expone a sus residentes.** El tablero `/demo` enlaza a `/r/<token>` de las unidades pendientes, `/demo/probar` redirige a una al azar, el SSE del demo es público e incluye `unitToken` en cada evento de pago, y en condominios demo la push acepta **cualquier celular**. | [server.js:139-149](../src/server.js#L139), [server.js:209-217](../src/server.js#L209), [server.js:258](../src/server.js#L258), [billing.js:275](../src/billing.js#L275), [pages.js:147](../src/views/pages.js#L147), [demo.js:97](../src/demo.js#L97) | Cualquier visitante obtiene nombres, historial de pagos y puede enviar cobros CoDi a teléfonos arbitrarios a cargo de un condominio real. | Permitir `setDemo` solo en condominios `sample = 1`, o no exponer tokens ni relajar validaciones en el demo. Quitar `unitToken` del evento SSE. |
| 2 | **El modo simulado se activa solo si falta `PEY_API_KEY`.** En ese modo, sin `PEY_WEBHOOK_SECRET`, `/webhooks/pey` acepta eventos **sin firma**, y `/dev/simulate/:chargeId` está abierto sin autenticación. | [config.js:20](../src/config.js#L20), [server.js:32-40](../src/server.js#L32), [server.js:435](../src/server.js#L435) | Un despliegue mal configurado permite a cualquiera marcar cargos como pagados. | Exigir `PEY_MOCK=1` explícito y negarlo cuando `NODE_ENV=production`. |
| 3 | **Autenticación de administración mínima.** Una sola contraseña global para todos los condominios (no hay usuarios, roles ni multi-tenant). Default `admin`. Sin límite de intentos en `/login`. La cookie es `HMAC(SESSION_SECRET, password)`: es la misma para todas las sesiones, no caduca del lado del servidor y no se puede revocar sin cambiar la contraseña o el secreto. | [server.js:75-99](../src/server.js#L75), [config.js:25-26](../src/config.js#L25) | Fuerza bruta; un administrador de un condominio ve y borra todos los demás. | Tabla de usuarios con hash (scrypt/argon2), sesiones con id aleatorio y expiración, relación usuario↔condominio, rate limit en login. |
| 4 | **Eliminar un condominio borra pagos reales.** `payments.condo_id` tiene `ON DELETE CASCADE`; la única protección es escribir el nombre. | [db.js:92](../src/db.js#L92), [server.js:382-389](../src/server.js#L382) | Pérdida irreversible de registros financieros y claves de rastreo. | Borrado lógico (`archived_at`) o bloquear la eliminación si hay pagos reales. Respaldos de la DB. |

### Severidad media

| # | Problema | Dónde | Recomendación |
|---|---|---|---|
| 5 | Sin protección CSRF explícita en formularios del panel (depende de `SameSite=Lax`); `logout` es `GET`. Sin cabeceras de seguridad (CSP, HSTS, `X-Frame-Options`); hay un `onchange` en línea que impide una CSP estricta. | [server.js:93](../src/server.js#L93), [pages.js:205](../src/views/pages.js#L205) | Token CSRF o verificación de `Origin`; `helmet` o cabeceras manuales. |
| 6 | Portal de condominios reales: si la unidad no tiene celular, se acepta cualquiera y no se guarda (el comentario dice lo contrario). Sin rate limit en push ni en `/verificar` fuera del demo. Quien tenga el link puede enviar cobros a cualquier número y agotar la cuota de la API de pey. | [server.js:212-217](../src/server.js#L212), [server.js:230](../src/server.js#L230) | Rate limit por token/IP en todas las rutas `/r/*` que llaman a pey. Definir si se registra el celular. |
| 7 | `app.set('trust proxy', true)` confía en cualquier `X-Forwarded-For`: el límite por IP del demo se evade falsificando el header. El `Map` `demoHits` nunca se purga. | [server.js:16](../src/server.js#L16), [server.js:194](../src/server.js#L194) | `trust proxy` con el número de saltos real; limpiar entradas viejas. |
| 8 | **Solo escala a una instancia.** SQLite en archivo, `bus` en memoria (SSE), mapas del mock, rate limit y tareas `setInterval` viven en el proceso. Dos réplicas duplicarían recordatorios y romperían el tiempo real. | `billing.js`, `reconcile.js`, `reminders.js` | Documentarlo en el despliegue; a futuro Postgres + cola/cron externo + pub/sub. |
| 9 | "Pagos sin identificar" no se filtra por condominio: todos los tableros de admin ven los mismos 5. No hay forma de asignarlos manualmente a un cargo. | [server.js:124](../src/server.js#L124) | Filtrar por `bank_account_id`/condominio y agregar flujo de asignación. |
| 10 | El **saldo a favor** se calcula pero no se aplica a cargos futuros; `delinquents` tampoco lo considera. | [billing.js:50-75](../src/billing.js#L50), [billing.js:291-305](../src/billing.js#L291) | Definir regla de negocio y aplicarla en `generatePeriod`. |
| 11 | Tras un pago parcial, el QR anterior sigue vigente en pey (expiración 0) y sigue mapeado en `charge_qrs`. Pagarlo de nuevo cobra el monto original y genera sobrepago. | [billing.js:94-112](../src/billing.js#L94), [billing.js:206](../src/billing.js#L206) | Asumido como "saldo a favor" en el README; confirmar si pey permite invalidar QR. |
| 12 | `GET /r/:token` tiene efectos secundarios: crea QR en pey, escribe en la DB y, con `?link=1`, concilia de forma síncrona. Latencia y consumo de API en cada visita o precarga de enlaces. | [server.js:157-191](../src/server.js#L157) | Generar el QR bajo demanda (POST) o en segundo plano. |
| 13 | `sendPushToPending` envía todas las push dentro de la misma petición HTTP. En condominios grandes puede exceder el timeout del proxy. | [server.js:304](../src/server.js#L304), [billing.js:141](../src/billing.js#L141) | Encolar y reportar el progreso por SSE. |
| 14 | Recordatorios fallidos cuentan para el tope de 6. | [reminders.js:63](../src/reminders.js#L63) | Incrementar `reminder_count` solo si `ok`. |
| 15 | La conciliación de respaldo procesa como máximo 10 cargos cada 90 s. | [reconcile.js:68](../src/reconcile.js#L68) | Ajustar al volumen esperado. |
| 16 | El webhook de cuenta bancaria se detecta con `/bank/i.test(evt.type)`: no se basa en un nombre de evento documentado. | [server.js:57](../src/server.js#L57) | Confirmar el evento real en la doc de pey. |
| 17 | El manejador de errores devuelve `err.message` al cliente (incluye mensajes de pey). | [server.js:476-483](../src/server.js#L476) | Mensaje genérico al cliente y detalle solo en logs. |

### Severidad baja / mantenibilidad

| # | Problema | Dónde |
|---|---|---|
| 18 | Migraciones ad hoc con `addColumn`, sin tabla de versión; un `UPDATE` de datos corre en cada arranque. | [db.js:133-148](../src/db.js#L133) |
| 19 | `.env` no se carga solo y `.env.example` está incompleto (ver §4.2). | [package.json](../package.json), [.env.example](../.env.example) |
| 20 | `cents()` elimina el signo y malinterpreta formatos como `1.850,00` (→ $1.85). | [server.js:22](../src/server.js#L22) |
| 21 | El parser CSV usa una regex frágil para comas dentro de comillas. | [server.js:347](../src/server.js#L347) |
| 22 | No hay forma de dar de baja una unidad: `units.active` nunca se pone en 0. | [server.js:323-337](../src/server.js#L323) |
| 23 | La hora del centro es UTC−6 fijo en la lógica (`mxNow`, `currentPeriodKey`), mientras que las vistas usan `America/Mexico_City`. Correcto hoy, pero no cubre zonas como Quintana Roo ni cambios futuros. | [billing.js:12](../src/billing.js#L12), [billing.js:34](../src/billing.js#L34) |
| 24 | `views/pages.js` concentra todas las páginas en 520 líneas con estilos en línea. | [pages.js](../src/views/pages.js) |
| 25 | Sin linter, formateador, CI ni pruebas de rutas HTTP. | — |
| 26 | `webhook_events.body` y `payments.raw` guardan los payloads completos sin política de retención. | [db.js:101](../src/db.js#L101), [db.js:108](../src/db.js#L108) |
| 27 | `node:sqlite` sigue siendo experimental; los scripts ocultan el aviso con `--disable-warning=ExperimentalWarning`. | [package.json](../package.json) |
| 28 | Dependencia de Google Fonts en cada página (privacidad y disponibilidad). | [layout.js:20-22](../src/views/layout.js#L20) |
| 29 | `num_ref = id % 10^7` se repite a partir del cargo 10,000,000. La conciliación no depende de él, pero puede confundir en estados de cuenta. | [billing.js:69](../src/billing.js#L69) |

### Lo que está bien resuelto

- Idempotencia doble en webhooks (`webhook-id` y `transactionId` único) y transacciones `BEGIN IMMEDIATE` en la conciliación.
- Verificación de firma con `timingSafeEqual`, tolerancia de tiempo y soporte de rotación de secreto.
- Escape HTML automático por defecto en las vistas.
- Montos en centavos enteros.
- Conciliación de respaldo y botón de verificación para webhooks perdidos.
- Modo simulado completo para desarrollar sin credenciales.

---

## 7. Información faltante

Lo siguiente no se puede determinar desde el repositorio; no se documentó para no inventar:

- **Contrato exacto de la API de pey.** Las formas de los payloads (webhooks, `GET /transaction`, eventos de cuenta bancaria) se infirieron del código. No hay copia de la spec `2026-10-20` ni URL de sandbox.
- **Evento de cambio de estado de la CLABE.** El código adivina el nombre (`/bank/i`); no se sabe si pey lo envía.
- **Límites de uso de la API de pey** (solo se maneja `CALL_LIMIT_REACHED`).
- **Entornos y despliegue real:** no hay URL de producción ni de staging, pipeline de CI/CD, monitoreo, alertas ni estrategia de respaldos de SQLite.
- **Licencia y propiedad del código:** no hay archivo `LICENSE`.
- **Requisitos fiscales y legales:** no se indica si los recibos deben ser CFDI ni cómo se manejan datos personales (aviso de privacidad).
- **Volumen esperado** (condominios, unidades, pagos por minuto) para dimensionar la conciliación y los recordatorios.
- **Reglas de negocio pendientes:** qué hacer con el saldo a favor, cómo asignar pagos sin identificar, si debe haber administradores por condominio.
