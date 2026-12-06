import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import argon2 from 'argon2';
import { authenticator } from 'otplib';
import crypto from 'node:crypto';
import { pool } from './db.js';
import { encrypt, decrypt, sha256, randomToken } from './crypto.js';
import { sendMail } from './mail.js';

const app = express();
const PORT = process.env.PORT || 3000;
const ISSUER = process.env.ISSUER || `http://localhost:${PORT}`;
const JWT_SECRET = process.env.JWT_SECRET;           // >= 32 ký tự ngẫu nhiên
const SESSION_TTL = 60 * 60 * 1000;                  // 1 giờ
const isProd = process.env.NODE_ENV === 'production';

if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('JWT_SECRET quá ngắn');

app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(cors({ origin: (process.env.CORS_ORIGINS || '').split(',').filter(Boolean), credentials: true }));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
app.use(limiter);

// ---------- Helpers ----------
const b64url = b => Buffer.from(b).toString('base64url');
function signToken(payload, ttlSec) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iss: ISSUER, iat: now, exp: now + ttlSec }));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}
function verifyToken(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) return null;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}
const publicUser = u => ({ id: u.id, email: u.email, name: u.name, mfa_enabled: u.totp_enabled });
const cookieOpts = { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: SESSION_TTL, path: '/' };

function requireSession(req, res, next) {
  const p = verifyToken(req.cookies.nid_session);
  if (!p || p.typ !== 'session') return res.status(401).json({ error: 'unauthenticated' });
  req.userId = p.sub;
  next();
}

// ---------- Health ----------
app.get('/healthz', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true }); }
  catch { res.status(503).json({ ok: false }); }
});

// ---------- Đăng ký ----------
app.post('/v1/auth/register', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const name = String(req.body.name || '').trim().slice(0, 100);
  const password = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !name) return res.status(400).json({ error: 'invalid_input' });
  if (password.length < 12 || password.length > 256) return res.status(400).json({ error: 'weak_password' });

  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const secret = authenticator.generateSecret();
  try {
    const { rows } = await pool.query(
      'INSERT INTO users (email, name, password_hash, totp_secret) VALUES ($1,$2,$3,$4) RETURNING *',
      [email, name, hash, encrypt(secret)]
    );
    // Trả khóa thiết lập 2FA một lần duy nhất, sau đó chỉ tồn tại dạng mã hóa
    res.status(201).json({ user: publicUser(rows[0]), totp_setup_key: secret });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'email_taken' });
    throw e;
  }
});

// ---------- Đăng nhập bước 1: mật khẩu ----------
app.post('/v1/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  const u = rows[0];

  // Luôn chạy argon2 để thời gian phản hồi không lộ email có tồn tại hay không
  const dummy = '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$RdescudvJCsgt3ub+b+dWRWJTmaaJObG';
  const ok = await argon2.verify(u ? u.password_hash : dummy, password).catch(() => false);

  if (u && u.locked_until && new Date(u.locked_until) > new Date()) return res.status(423).json({ error: 'locked' });
  if (!u || !ok) {
    if (u) await pool.query(
      `UPDATE users SET failed_logins = failed_logins + 1,
       locked_until = CASE WHEN failed_logins + 1 >= 5 THEN now() + interval '15 minutes' ELSE NULL END
       WHERE id = $1`, [u.id]);
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  await pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [u.id]);

  if (u.totp_enabled) {
    // Trả token tạm, chỉ dùng được cho bước 2FA
    return res.json({ mfa_required: true, mfa_token: signToken({ sub: u.id, typ: 'mfa' }, 300) });
  }
  res.status(403).json({ error: 'mfa_setup_required' });
});

// ---------- Đăng nhập bước 2: mã 2FA ----------
app.post('/v1/auth/2fa/verify', authLimiter, async (req, res) => {
  const p = verifyToken(req.body.mfa_token);
  if (!p || p.typ !== 'mfa') return res.status(401).json({ error: 'invalid_mfa_token' });
  const code = String(req.body.code || '');
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [p.sub]);
  const u = rows[0];
  if (!u) return res.status(401).json({ error: 'invalid_mfa_token' });

  const secret = decrypt(u.totp_secret);
  // Chỉ chấp nhận mã của bước thời gian hiện tại và chưa dùng trước đó (chống replay)
  const step = Math.floor(Date.now() / 30000);
  if (!authenticator.check(code, secret) || step <= Number(u.totp_last_step)) {
    return res.status(401).json({ error: 'invalid_code' });
  }
  await pool.query('UPDATE users SET totp_last_step = $1 WHERE id = $2', [step, u.id]);

  res.cookie('nid_session', signToken({ sub: u.id, typ: 'session' }, SESSION_TTL / 1000), cookieOpts);
  res.json({ user: publicUser(u) });
});

// Xác nhận bật 2FA sau khi đăng ký
app.post('/v1/auth/2fa/enable', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  const u = rows[0];
  if (!u) return res.status(401).json({ error: 'invalid_credentials' });
  const secret = decrypt(u.totp_secret);
  if (!authenticator.check(String(req.body.code || ''), secret)) return res.status(401).json({ error: 'invalid_code' });
  await pool.query('UPDATE users SET totp_enabled = TRUE, totp_last_step = $1 WHERE id = $2',
    [Math.floor(Date.now() / 30000), u.id]);
  res.json({ mfa_enabled: true });
});

app.post('/v1/auth/logout', (_req, res) => { res.clearCookie('nid_session', { path: '/' }); res.json({ ok: true }); });

app.get('/v1/me', requireSession, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (!rows[0]) return res.status(401).json({ error: 'unauthenticated' });
  res.json({ user: publicUser(rows[0]) });
});

// ---------- Quên mật khẩu ----------
// Luôn trả về cùng một kết quả để không lộ email nào đã đăng ký
app.post('/v1/auth/forgot', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    const { rows } = await pool.query('SELECT id, name FROM users WHERE email = $1', [email]);
    if (rows[0]) {
      const token = randomToken(32);
      await pool.query(
        `INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '30 minutes')`,
        [sha256(token), rows[0].id]
      );
      const link = `${process.env.FRONTEND_URL}/login.html?reset=${token}`;
      await sendMail({
        to: email,
        subject: 'Đặt lại mật khẩu Nebula ID',
        html: `<p>Chào ${rows[0].name},</p><p>Nhấn vào liên kết sau để đặt lại mật khẩu (hết hạn sau 30 phút):</p><p><a href="${link}">${link}</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`
      });
    }
  }
  res.json({ ok: true });
});

app.post('/v1/auth/reset', authLimiter, async (req, res) => {
  const token = String(req.body.token || '');
  const password = String(req.body.password || '');
  if (password.length < 12 || password.length > 256) return res.status(400).json({ error: 'weak_password' });
  // Đánh dấu dùng một lần ngay trong một câu lệnh, tránh dùng lại token
  const { rows } = await pool.query(
    `UPDATE password_resets SET used = TRUE
     WHERE token_hash = $1 AND used = FALSE AND expires_at > now() RETURNING user_id`,
    [sha256(token)]
  );
  if (!rows[0]) return res.status(400).json({ error: 'invalid_token' });
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  await pool.query(
    'UPDATE users SET password_hash = $1, failed_logins = 0, locked_until = NULL WHERE id = $2',
    [hash, rows[0].user_id]
  );
  res.json({ ok: true });
});

// ---------- OAuth 2.0 Authorization Code + PKCE ----------
// Bên thứ ba gọi /oauth/authorize?client_id=...&redirect_uri=...&response_type=code
//   &code_challenge=...&code_challenge_method=S256&state=...
app.get('/oauth/authorize', async (req, res) => {
  const q = req.query;
  const { rows } = await pool.query('SELECT * FROM oauth_clients WHERE client_id = $1', [q.client_id]);
  const client = rows[0];
  if (!client || !client.redirect_uris.includes(q.redirect_uri)) return res.status(400).send('Client hoặc redirect_uri không hợp lệ');
  if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !q.code_challenge) {
    return res.status(400).send('Yêu cầu PKCE S256');
  }
  // Chưa đăng nhập thì chuyển sang trang đăng nhập của Nebula ID, rồi quay lại đây
  const p = verifyToken(req.cookies.nid_session);
  if (!p || p.typ !== 'session') {
    const back = `${ISSUER}/oauth/authorize?${new URLSearchParams(q)}`;
    return res.redirect(`${process.env.FRONTEND_URL}/login.html?next=${encodeURIComponent(back)}`);
  }
  // Tạo mã một lần, lưu dạng băm, hạn 60 giây
  const code = randomToken(32);
  await pool.query(
    `INSERT INTO auth_codes (code_hash, client_id, user_id, redirect_uri, scope, code_challenge, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6, now() + interval '60 seconds')`,
    [sha256(code), client.client_id, p.sub, q.redirect_uri, q.scope || 'openid profile email', q.code_challenge]
  );
  const url = new URL(q.redirect_uri);
  url.searchParams.set('code', code);
  if (q.state) url.searchParams.set('state', q.state);
  res.redirect(url.toString());
});

// Đổi mã lấy access token
app.post('/oauth/token', authLimiter, async (req, res) => {
  const b = req.body;
  if (b.grant_type !== 'authorization_code') return res.status(400).json({ error: 'unsupported_grant_type' });
  const { rows: cRows } = await pool.query('SELECT * FROM oauth_clients WHERE client_id = $1', [b.client_id]);
  const client = cRows[0];
  if (!client) return res.status(401).json({ error: 'invalid_client' });
  if (client.client_secret_hash && !(await argon2.verify(client.client_secret_hash, String(b.client_secret || '')).catch(() => false))) {
    return res.status(401).json({ error: 'invalid_client' });
  }
  // Đánh dấu dùng một lần, tránh dùng lại mã
  const { rows } = await pool.query(
    `UPDATE auth_codes SET used = TRUE WHERE code_hash = $1 AND used = FALSE AND expires_at > now()
     AND client_id = $2 AND redirect_uri = $3 RETURNING *`,
    [sha256(String(b.code || '')), client.client_id, String(b.redirect_uri || '')]
  );
  const ac = rows[0];
  if (!ac) return res.status(400).json({ error: 'invalid_grant' });
  if (sha256(String(b.code_verifier || '')) !== ac.code_challenge) return res.status(400).json({ error: 'invalid_grant' });

  const access = signToken({ sub: ac.user_id, typ: 'access', aud: client.client_id, scope: ac.scope }, 900);
  res.json({ token_type: 'Bearer', expires_in: 900, access_token: access, scope: ac.scope });
});

// Thông tin người dùng cho bên thứ ba (OIDC userinfo đơn giản)
app.get('/oauth/userinfo', async (req, res) => {
  const p = verifyToken((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!p || p.typ !== 'access') return res.status(401).json({ error: 'invalid_token' });
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [p.sub]);
  if (!rows[0]) return res.status(401).json({ error: 'invalid_token' });
  const scopes = p.scope.split(' ');
  const out = { sub: rows[0].id };
  if (scopes.includes('profile')) out.name = rows[0].name;
  if (scopes.includes('email')) out.email = rows[0].email;
  res.json(out);
});

// ---------- Khởi động ----------
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

// Khi chạy local (node src/server.js) thì mở cổng; trên Vercel thì export để function gọi
if (process.env.VERCEL !== '1' && process.argv[1] && process.argv[1].endsWith('server.js')) {
  app.listen(PORT, () => console.log(`Nebula ID chạy tại ${ISSUER}`));
}
export default app;
