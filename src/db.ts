import pg from "pg";
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const init = () => db.query(`
CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY, email text UNIQUE, password text,
  token text UNIQUE NOT NULL, profile jsonb NOT NULL, cart jsonb NOT NULL DEFAULT '[]', conf jsonb);
CREATE TABLE IF NOT EXISTS orders(id serial PRIMARY KEY, user_id int NOT NULL REFERENCES users(id),
  items jsonb NOT NULL, total int NOT NULL, cancelled boolean DEFAULT false, created timestamptz DEFAULT now())`);
