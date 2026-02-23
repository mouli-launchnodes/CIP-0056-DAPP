#!/usr/bin/env node
// Switch .env.local between sandbox and dev environment profiles.
// Usage: node scripts/switch-env.mjs <sandbox|dev>

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env.local');

const target = process.argv[2];
if (!target || !['sandbox', 'dev'].includes(target)) {
  console.error('Usage: node scripts/switch-env.mjs <sandbox|dev>');
  process.exit(1);
}

if (!fs.existsSync(ENV_FILE)) {
  console.error('.env.local not found. Copy .env.example to .env.local first.');
  process.exit(1);
}

let content = fs.readFileSync(ENV_FILE, 'utf-8');

const profiles = {
  sandbox: {
    CANTON_ENV: 'sandbox',
    CANTON_GRPC_PORT: '6865',
    CANTON_AUTH_MODE: 'unsafe',
  },
  dev: {
    CANTON_ENV: 'dev',
    CANTON_GRPC_PORT: '5001',
    CANTON_AUTH_MODE: 'oidc',
  },
};

const vars = profiles[target];

for (const [key, value] of Object.entries(vars)) {
  // Match KEY=value (with optional surrounding comments/whitespace)
  const regex = new RegExp(`^(${key})=.*$`, 'm');
  if (regex.test(content)) {
    content = content.replace(regex, `$1=${value}`);
  } else {
    // Append if missing
    content += `\n${key}=${value}\n`;
  }
}

fs.writeFileSync(ENV_FILE, content, 'utf-8');

console.log(`Switched to ${target} environment:`);
for (const [key, value] of Object.entries(vars)) {
  console.log(`  ${key}=${value}`);
}

if (target === 'dev') {
  console.log('\nReminders:');
  console.log('  1. Start port-forward: npm run canton:port-forward');
  console.log('  2. If DAML_PACKAGE_ID is a placeholder, run: npm run canton:discover-packages');
  console.log('  3. Restart dev server: npm run dev');
}
if (target === 'sandbox') {
  console.log('\nReminders:');
  console.log('  1. Start sandbox: npm run daml:start');
  console.log('  2. Restart dev server: npm run dev');
}
