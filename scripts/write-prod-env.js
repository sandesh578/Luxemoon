const fs = require('fs');
const path = require('path');

const KEYS = [
  'DATABASE_URL',
  'DIRECT_URL',
  'JWT_SECRET',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD',
  'NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'CLOUDINARY_URL',
  'RESEND_API_KEY',
  'RESEND_FROM_EMAIL',
  'SPARROW_SMS_TOKEN',
  'SPARROW_SMS_FROM',
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_APP_ENV',
];

/**
 * Format an env value safely for dotenv / @next/env so characters like `#`, `$`,
 * and spaces are preserved verbatim rather than parsed as inline comments or expansions.
 */
function formatDotEnvValue(raw) {
  const val = String(raw).replace(/\$/g, '\\$');
  if (!val.includes("'") && !val.includes('\n') && !val.includes('\r')) {
    return `'${val}'`;
  }
  return JSON.stringify(String(raw)).replace(/\$/g, '\\$');
}

function buildProductionEnvLines(env = process.env) {
  return KEYS.filter((k) => typeof env[k] === 'string').map(
    (k) => `${k}=${formatDotEnvValue(env[k])}`
  );
}

if (require.main === module) {
  const target = path.join(process.cwd(), '.env.production');
  const lines = buildProductionEnvLines(process.env);
  fs.writeFileSync(target, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8');
  console.log(`write-prod-env: wrote ${lines.length} env keys to .env.production`);
}

module.exports = { buildProductionEnvLines, formatDotEnvValue };
