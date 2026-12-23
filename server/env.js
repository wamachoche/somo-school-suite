// Environment checks at start-up.
//
// A missing or unsafe setting must stop the API instead of failing later in a
// request. Keys that this service does not use are removed from process.env,
// so a token for another service cannot leak through an error page or a log.
const APP_KEYS = new Set([
  'DATABASE_URL',
  'DATABASE_SSL',
  'PORT',
  'NODE_ENV',
  'ALLOWED_ORIGIN',
  'SESSION_IDLE_MINUTES',
  'LOGIN_RATE_MAX',
  'RATE_LIMIT_MAX',
  'LOG_LEVEL',
  'RESEND_API_KEY',
  'CF_API_TOKEN',
  'CLOUDFLARE_API_TOKEN',
  'OCI_S3_ACCESS_KEY_ID',
  'OCI_S3_SECRET_ACCESS_KEY',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  // M-Pesa and SMS. Their names look like credentials, so they must be listed
  // here or start-up would remove them and the features would stay off.
  'MPESA_CONSUMER_SECRET',
  'MPESA_CALLBACK_SECRET',
  'AT_API_KEY',
]);

// A name that looks like a credential. None of the keys above match.
const SECRET_LIKE = /(SECRET|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|PASSWORD|CREDENTIAL)/i;

function fail(message) {
  const error = new Error(message);
  error.code = 'bad_env';
  throw error;
}

export function checkEnv(env = process.env) {
  if (!env.DATABASE_URL) {
    fail('DATABASE_URL is not set. Copy .env.example and fill it in.');
  }

  const warnings = [];
  const production = env.NODE_ENV === 'production';

  if (production) {
    const origins = String(env.ALLOWED_ORIGIN || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!origins.length) {
      fail('ALLOWED_ORIGIN must list the site origin in production.');
    }
    for (const origin of origins) {
      let url;
      try {
        url = new URL(origin);
      } catch {
        fail(`ALLOWED_ORIGIN has a value that is not a URL: ${origin}`);
      }
      if (url.protocol !== 'https:') {
        fail(`ALLOWED_ORIGIN must use https: ${origin}`);
      }
      if (url.origin !== origin) {
        fail(`ALLOWED_ORIGIN must be an origin only, with no path: ${origin}`);
      }
    }
    if (env.DATABASE_SSL !== 'true') {
      warnings.push('DATABASE_SSL is not true. A hosted database should use TLS.');
    }
  } else {
    warnings.push(`NODE_ENV is "${env.NODE_ENV || 'not set'}". Use production on a live host.`);
  }

  if (env.PORT && !Number.isInteger(Number(env.PORT))) {
    warnings.push('PORT is not a number. The server will use 8080.');
  }

  // Drop keys that belong to another tool, such as GitHub or a database host.
  const dropped = [];
  for (const key of Object.keys(env)) {
    if (!SECRET_LIKE.test(key)) continue;
    if (APP_KEYS.has(key)) continue;
    delete env[key];
    dropped.push(key);
  }

  return { warnings, dropped };
}
