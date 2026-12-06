import pg from 'pg';

// Serverless: mỗi instance chỉ giữ một kết nối. Neon yêu cầu SSL.
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: true },
  max: 1,
  idleTimeoutMillis: 10000
});
