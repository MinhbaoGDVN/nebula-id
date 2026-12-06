import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: true }, // Neon/Render yêu cầu SSL
  max: 10
});

// Tạo bảng khi khởi động (idempotent)
export async function migrate() {
  const sql = fs.readFileSync(path.join(here, '..', 'schema.sql'), 'utf8');
  await pool.query(sql);
}
