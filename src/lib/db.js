import pg from 'pg';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tariffs (
  id text PRIMARY KEY, name text NOT NULL, sort int NOT NULL,
  base int NOT NULL, per_km int NOT NULL, per_min int NOT NULL, min_price int NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS drivers (
  id serial PRIMARY KEY, name text NOT NULL, phone text NOT NULL UNIQUE, password text NOT NULL,
  car text NOT NULL, plate text NOT NULL, class text NOT NULL REFERENCES tariffs(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','blocked')),
  online boolean NOT NULL DEFAULT false, lat double precision, lon double precision, seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, role text NOT NULL, driver_id int REFERENCES drivers(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id serial PRIMARY KEY, token text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'searching'
    CHECK (status IN ('searching','assigned','arrived','ongoing','completed','cancelled','expired')),
  tariff text NOT NULL REFERENCES tariffs(id),
  from_label text NOT NULL, from_lat double precision NOT NULL, from_lon double precision NOT NULL,
  to_label text NOT NULL, to_lat double precision NOT NULL, to_lon double precision NOT NULL,
  distance_m int NOT NULL, duration_s int NOT NULL, price int NOT NULL,
  customer_name text NOT NULL, customer_phone text NOT NULL,
  driver_id int REFERENCES drivers(id), rating int CHECK (rating BETWEEN 1 AND 5), cancelled_by text,
  created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_order_per_driver ON orders(driver_id)
  WHERE status IN ('assigned','arrived','ongoing');
CREATE UNIQUE INDEX IF NOT EXISTS one_active_order_per_phone ON orders(customer_phone)
  WHERE status IN ('searching','assigned','arrived','ongoing');
-- საწყისი ტარიფები (თანხა თეთრებში). შეცვალე ადმინ პანელიდან.
INSERT INTO tariffs (id,name,sort,base,per_km,per_min,min_price) VALUES
  ('eco','ეკონომი',1,200,60,15,500),
  ('comfort','კომფორტი',2,300,80,20,700),
  ('business','ბიზნესი',3,600,140,35,1500),
  ('van','მინივენი',4,500,120,30,1200)
ON CONFLICT (id) DO NOTHING;
`;

async function init() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(7421)');
    await c.query(SCHEMA);
  } finally {
    await c.query('SELECT pg_advisory_unlock(7421)').catch(() => {});
    c.release();
  }
  return pool;
}

export async function q(text, params) {
  globalThis.__dtPool ??= init().catch((e) => { globalThis.__dtPool = undefined; throw e; });
  const pool = await globalThis.__dtPool;
  return (await pool.query(text, params)).rows;
}

// ძველი ძებნები იხურება, რომ მძღოლებს და მგზავრებს არ ეკიდოთ.
export async function expireOrders() {
  await q(`UPDATE orders SET status='expired', finished_at=now()
           WHERE status='searching' AND created_at < now() - interval '15 minutes'`);
}
