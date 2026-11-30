import crypto from 'node:crypto';

const env = process.env;

function bool(v, def = false) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

export const config = {
  port: Number(env.PORT || 3000),
  // URL pública del despliegue (se usa en links de WhatsApp y en el portal).
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dbPath: env.DATABASE_PATH || './data/vecinpago.db',

  peyApiKey: env.PEY_API_KEY || '',
  peyBaseUrl: (env.PEY_BASE_URL || 'https://api.pey.mx').replace(/\/$/, ''),
  peyWebhookSecret: env.PEY_WEBHOOK_SECRET || '',
  // Modo simulado: no llama a la API real y permite "simular pago". Solo para desarrollo local.
  peyMock: bool(env.PEY_MOCK, !env.PEY_API_KEY),

  // Segundos de vigencia de la notificación push. Mínimo 360 (6 min) según la API.
  pushExpiration: Math.max(360, Number(env.PUSH_EXPIRATION_SECONDS || 86400)),

  adminPassword: env.ADMIN_PASSWORD || 'admin',
  sessionSecret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),

  // Monto (en pesos) de los cobros del demo. Con la CLABE de prueba de pey el dinero no se devuelve: $0.01.
  demoAmount: Number(env.DEMO_AMOUNT || 0.01),
  // Límite de notificaciones push del modo demo por IP por hora (cuida el rate limit de la API).
  demoPushPerHour: Number(env.DEMO_PUSH_PER_HOUR || 5),
};

export const isProd = env.NODE_ENV === 'production';
