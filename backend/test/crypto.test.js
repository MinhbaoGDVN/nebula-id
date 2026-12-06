import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, decrypt, sha256 } from '../src/crypto.js';

process.env.ENC_KEY = 'a'.repeat(64);

test('mã hóa và giải mã khóa TOTP', () => {
  const c = encrypt('JBSWY3DPEHPK3PXP');
  assert.notEqual(c, 'JBSWY3DPEHPK3PXP');
  assert.equal(decrypt(c), 'JBSWY3DPEHPK3PXP');
});

test('sha256 PKCE đúng định dạng base64url', () => {
  assert.match(sha256('abc'), /^[A-Za-z0-9_-]+$/);
});
