import crypto from 'node:crypto';

// Mã hóa AES-256-GCM cho khóa TOTP. ENC_KEY là chuỗi 64 ký tự hex (32 byte).
function key() {
  const hex = process.env.ENC_KEY;
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) throw new Error('ENC_KEY phải là 64 ký tự hex');
  return Buffer.from(hex, 'hex');
}

export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}

export function decrypt(payload) {
  const [iv, tag, data] = payload.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

export const sha256 = s => crypto.createHash('sha256').update(s).digest('base64url');
export const randomToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
