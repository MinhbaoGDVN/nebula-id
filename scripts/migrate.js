// Chạy một lần: DATABASE_URL=... npm run migrate
import fs from 'node:fs';
import { pool } from '../src/db.js';

const sql = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
await pool.query(sql);
console.log('Đã tạo/cập nhật bảng thành công.');
await pool.end();
