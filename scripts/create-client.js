// Dùng: DATABASE_URL=... node scripts/create-client.js "Tên app" "https://app.com/callback" [--public]
import crypto from 'node:crypto';
import argon2 from 'argon2';
import { pool } from '../src/db.js';

const [name, redirect, flag] = process.argv.slice(2);
if (!name || !redirect) { console.log('Cách dùng: node scripts/create-client.js "Tên" "https://redirect" [--public]'); process.exit(1); }
const clientId = 'app_' + crypto.randomBytes(12).toString('hex');
let secret = null, hash = null;
if (flag !== '--public') {
  secret = crypto.randomBytes(32).toString('base64url');
  hash = await argon2.hash(secret, { type: argon2.argon2id });
}
await pool.query('INSERT INTO oauth_clients (client_id, name, redirect_uris, client_secret_hash) VALUES ($1,$2,$3,$4)',
  [clientId, name, [redirect], hash]);
console.log('client_id:', clientId);
if (secret) console.log('client_secret (chỉ hiện một lần, hãy lưu lại):', secret);
await pool.end();
