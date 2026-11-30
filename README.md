# VecinPago

Cobro de cuotas de mantenimiento para condominios, privadas y edificios de departamentos, con CoDi a través de la API de pey.

Cada mes la administración genera el cobro y a cada unidad le llega una solicitud de cobro CoDi en la app de su banco. También puede pagar con el QR de su portal. El dinero entra a la CLABE del condominio y el webhook de pey marca la unidad como pagada; el tablero se actualiza en vivo y el residente se queda con su recibo y la clave de rastreo.

CoDi® es una marca de Banco de México. VecinPago no es un producto de pey ni de Banxico.

## Cómo usa la API de pey

| Qué | Endpoint o evento |
|---|---|
| Registrar la CLABE del condominio y consultar su estado | `POST /bank-account`, `GET /bank-account/{id}` |
| Mandar el cobro al celular del residente | `POST /codi/pn` |
| QR del portal del residente | `POST /codi/qr` |
| Conciliar pagos | webhooks `codi.pn.payment_received` y `codi.qr.payment_received` |
| Respaldo si un webhook no llega | `GET /transaction/{id}`, `GET /transaction/codi/qr/{id}` |

Cada cobro lleva `bankAccountId` (el dinero va a la cuenta del condominio, no a la nuestra), un `numRef` por cargo y `metadata.chargeId`. Para saber a qué cargo corresponde un pago se busca por `metadata.chargeId`, después por el `transactionId` de la push y al final por el IDC del QR. Lo que no coincide con nada aparece en "Pagos sin identificar".

Los webhooks se verifican con la firma de Standard Webhooks y se procesan una sola vez por `webhook-id` y por `transactionId`. Si alguno se pierde, un proceso revisa cada 90 segundos los cargos con actividad reciente, y el residente tiene un botón para verificar su pago.

Si un residente paga una parte, el cargo queda como parcial y su QR se vuelve a generar por lo que falta. Si paga de más, queda saldo a favor.

## Correr en local

Necesita Node 22.13 o más nuevo (usa `node:sqlite`).

```bash
npm install
```

```bash
npm start
```

Sin `PEY_API_KEY` la app corre en modo simulado: no llama a pey y agrega un botón para simular pagos. Abre http://localhost:3000/demo. La contraseña de administración por defecto es `admin`.

```bash
npm test
```

## Configurar pey

1. En [portal.pey.mx](https://portal.pey.mx) crea una cuenta de pago CoDi en Finanzas. Para probar el mismo día puedes usar la CLABE de prueba de la documentación de pey (`012180015826225713`): se activa al momento, pero lo que se le paga no se devuelve, así que usa $0.01.
2. En Desarrollador crea una API key ligada a esa cuenta.
3. Configura el webhook de la API key apuntando a `https://TU-DOMINIO/webhooks/pey` y guarda el secreto.
4. Variables de entorno (ver `.env.example`): `PEY_API_KEY`, `PEY_WEBHOOK_SECRET`, `BASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET` y `DEMO_AMOUNT`.

Cada condominio puede registrar su propia CLABE desde Ajustes. Banxico tarda hasta 5 días hábiles en activarla.

## Despliegue

El `Dockerfile` guarda la base SQLite en `/data`, así que hace falta un volumen persistente montado ahí. En Railway: Deploy from GitHub repo, agregar un Volume en `/data`, las variables de entorno y un dominio público. Funciona igual en Fly.io, Render con disco o un VPS.

## Código

```
src/server.js      rutas, webhook, eventos en vivo, administración
src/billing.js     periodos, cargos, QR y push, conciliación, saldos
src/pey.js         cliente de la API de pey y modo simulado
src/webhooks.js    verificación de firmas
src/reconcile.js   conciliación de respaldo
src/demo.js        condominio de ejemplo para /demo
src/db.js          esquema SQLite
src/views/         HTML generado en el servidor
public/            CSS y JS del navegador
test/              pruebas con node:test
```
