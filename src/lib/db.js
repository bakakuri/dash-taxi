import pg from 'pg';
import { reclassify } from './classes.js';
import { classRules } from './classrules.js';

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
-- საწყისი ტარიფები (თანხა თეთრებში). შეცვალე ადმინ პანელიდან.
INSERT INTO tariffs (id,name,sort,base,per_km,per_min,min_price) VALUES
  ('eco','ეკონომი',1,200,60,15,500),
  ('comfort','კომფორტი',2,300,80,20,700),
  ('business','ბიზნესი',3,600,140,35,1500),
  ('van','მინივენი',4,500,120,30,1200)
ON CONFLICT (id) DO NOTHING;

-- შემდგომი დამატებები. ყველა ბრძანება განმეორებით გაშვებას უძლებს.
ALTER TABLE tariffs ADD COLUMN IF NOT EXISTS hourly int;
UPDATE tariffs SET hourly = CASE id WHEN 'eco' THEN 2000 WHEN 'comfort' THEN 2500 WHEN 'business' THEN 4500 ELSE 3500 END
  WHERE hourly IS NULL;
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'taxi',
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz,
  ADD COLUMN IF NOT EXISTS stops jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS comment text,
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS promo text,
  ADD COLUMN IF NOT EXISTS discount int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS company_id int,
  ADD COLUMN IF NOT EXISTS passenger_rating int,
  ADD COLUMN IF NOT EXISTS share_token text UNIQUE;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('scheduled','searching','assigned','arrived','ongoing','completed','cancelled','expired'));
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS places (
  id serial PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('village','landmark','city','airport')),
  name text NOT NULL, lat double precision NOT NULL, lon double precision NOT NULL, prices jsonb NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX IF NOT EXISTS places_name ON places(kind, name);
CREATE TABLE IF NOT EXISTS blocked_phones (phone text PRIMARY KEY, reason text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS promos (
  code text PRIMARY KEY, percent int NOT NULL DEFAULT 0, amount int NOT NULL DEFAULT 0,
  max_uses int NOT NULL DEFAULT 0, used int NOT NULL DEFAULT 0, expires_on date, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS companies (
  id serial PRIMARY KEY, name text NOT NULL, code text NOT NULL UNIQUE,
  monthly_limit int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY, order_id int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('passenger','driver')), body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_order ON messages(order_id);
CREATE TABLE IF NOT EXISTS driver_docs (
  driver_id int NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('selfie','license','car','registration')),
  data bytea NOT NULL, uploaded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (driver_id, kind)
);
CREATE TABLE IF NOT EXISTS ledger (
  id serial PRIMARY KEY, driver_id int NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  order_id int, amount int NOT NULL, note text, created_at timestamptz NOT NULL DEFAULT now()
);
-- აეროპორტები და ქალაქები ერთხელ ემატება (კოორდინატები მიახლოებითია, ადმინიდან იცვლება).
INSERT INTO places (kind,name,lat,lon) SELECT * FROM (VALUES
  ('airport','თბილისის აეროპორტი',41.6692,44.9547),('airport','ქუთაისის აეროპორტი',42.1767,42.4826),
  ('airport','ბათუმის აეროპორტი',41.6103,41.5997),('city','თბილისი',41.6934,44.8015),('city','რუსთავი',41.5495,44.9932),
  ('city','მარნეული',41.4759,44.8089),('city','ახალქალაქი',41.4054,43.4862),('city','ნინოწმინდა',41.2647,43.5909),
  ('city','ბორჯომი',41.8392,43.3797),('city','ახალციხე',41.6390,42.9826),('city','გორი',41.9842,44.1158),
  ('city','ქუთაისი',42.2679,42.6946),('city','ბათუმი',41.6461,41.6405)) AS v
  WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key='seeded_places') ON CONFLICT DO NOTHING;
INSERT INTO settings VALUES ('seeded_places','1') ON CONFLICT DO NOTHING;

-- ბევრი შეკვეთისა და მძღოლისთვის: ძებნა ინდექსებით და არა მთელი ცხრილის გადათვლით.
CREATE INDEX IF NOT EXISTS orders_open ON orders(status) WHERE status IN ('scheduled','searching','assigned','arrived','ongoing');
CREATE INDEX IF NOT EXISTS orders_driver_done ON orders(driver_id, finished_at DESC) WHERE status='completed';
CREATE INDEX IF NOT EXISTS orders_driver_rated ON orders(driver_id) INCLUDE (rating) WHERE rating IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_done ON orders(finished_at) WHERE status='completed';
CREATE INDEX IF NOT EXISTS orders_phone ON orders(customer_phone) INCLUDE (passenger_rating);
CREATE INDEX IF NOT EXISTS orders_company ON orders(company_id, created_at) WHERE company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ledger_driver ON ledger(driver_id) INCLUDE (amount);
CREATE INDEX IF NOT EXISTS ledger_order ON ledger(order_id);

-- გაუქმებული ან ვადაგასული შეკვეთა პრომო კოდს აბრუნებს.
CREATE OR REPLACE FUNCTION release_promo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE promos SET used = greatest(used - 1, 0) WHERE code = NEW.promo;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER orders_release_promo AFTER UPDATE OF status ON orders FOR EACH ROW
  WHEN (NEW.status IN ('cancelled','expired') AND OLD.status NOT IN ('cancelled','expired') AND NEW.promo IS NOT NULL)
  EXECUTE FUNCTION release_promo();

-- ლოდინი, გაუქმების საფასური, პიკი, შემდეგი შეკვეთა და ერთ მძღოლზე შეთავაზება.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS queued boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS wait_fee int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS debt int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS surge real NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS offered_to int,
  ADD COLUMN IF NOT EXISTS offered_at timestamptz,
  ADD COLUMN IF NOT EXISTS declined int[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS declined_at timestamptz,
  ADD COLUMN IF NOT EXISTS arrived_far boolean NOT NULL DEFAULT false;
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'payment';
UPDATE ledger SET kind='commission' WHERE order_id IS NOT NULL AND kind='payment';
-- გაუქმების საფასური: ემატება მგზავრის შემდეგ შეკვეთას და ერიცხება მძღოლს, ვისაც გაუუქმეს.
CREATE TABLE IF NOT EXISTS fees (
  id serial PRIMARY KEY, phone text NOT NULL, amount int NOT NULL,
  from_order int NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  driver_id int NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  paid_order int, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fees_unpaid ON fees(phone) WHERE paid_at IS NULL;
DROP INDEX IF EXISTS one_active_order_per_phone;
DROP INDEX IF EXISTS one_active_order_per_driver;
CREATE UNIQUE INDEX IF NOT EXISTS one_current_order_per_driver ON orders(driver_id)
  WHERE status IN ('assigned','arrived','ongoing') AND NOT queued;
CREATE UNIQUE INDEX IF NOT EXISTS one_next_order_per_driver ON orders(driver_id) WHERE status='assigned' AND queued;
CREATE INDEX IF NOT EXISTS orders_offer ON orders(offered_to) WHERE status='searching';

CREATE OR REPLACE FUNCTION order_moved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- გაუქმებულ შეკვეთაზე მიბმული საფასური შემდეგზე გადადის.
  IF NEW.status IN ('cancelled','expired') THEN
    UPDATE fees SET paid_order = NULL WHERE paid_order = NEW.id AND paid_at IS NULL;
  END IF;
  -- მიმდინარე შეკვეთა დასრულდა ან მოიხსნა: მძღოლის შემდეგი შეკვეთა ხდება მიმდინარე.
  IF OLD.driver_id IS NOT NULL AND NOT OLD.queued AND OLD.status IN ('assigned','arrived','ongoing')
     AND (NEW.status NOT IN ('assigned','arrived','ongoing') OR NEW.driver_id IS DISTINCT FROM OLD.driver_id) THEN
    UPDATE orders SET queued = false, accepted_at = now() WHERE driver_id = OLD.driver_id AND queued AND status = 'assigned';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER orders_moved AFTER UPDATE OF status ON orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION order_moved();

-- ბალანსი ინახება მძღოლთან და ახლდება ყოველ ოპერაციაზე, რომ ყოველ ჯერზე მთელი ისტორია არ გადაითვალოს.
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS balance int;
UPDATE drivers d SET balance = COALESCE((SELECT sum(amount) FROM ledger WHERE driver_id = d.id), 0) WHERE balance IS NULL;
ALTER TABLE drivers ALTER COLUMN balance SET DEFAULT 0, ALTER COLUMN balance SET NOT NULL;
-- settled_at: ბოლოს როდის გაასწორა მძღოლმა მთელი ვალი (მოსაკრებლის გვერდზე აქედან ითვლება ნამუშევარი).
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS settled_at timestamptz;
UPDATE drivers d SET settled_at = (SELECT max(created_at) FROM ledger WHERE driver_id = d.id AND kind = 'payment' AND amount > 0)
  WHERE settled_at IS NULL AND balance >= 0;
CREATE OR REPLACE FUNCTION add_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE drivers SET balance = balance + NEW.amount,
    settled_at = CASE WHEN NEW.kind = 'payment' AND NEW.amount > 0 AND balance + NEW.amount >= 0 THEN NEW.created_at ELSE settled_at END
    WHERE id = NEW.driver_id;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER ledger_balance AFTER INSERT ON ledger FOR EACH ROW EXECUTE FUNCTION add_balance();
CREATE INDEX IF NOT EXISTS ledger_recent ON ledger(driver_id, created_at) INCLUDE (amount) WHERE amount < 0;

-- საქართველოს მისამართები, ქუჩები, სოფლები და ობიექტები (OpenStreetMap). ავსებს scripts/import-addresses.sh.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE IF NOT EXISTS addresses (
  kind text NOT NULL, name text NOT NULL, alt text NOT NULL, city text NOT NULL DEFAULT '',
  lat double precision NOT NULL, lon double precision NOT NULL, rank int NOT NULL
);
CREATE INDEX IF NOT EXISTS addresses_text ON addresses USING gin (alt gin_trgm_ops);
CREATE INDEX IF NOT EXISTS addresses_place ON addresses(lat, lon);
-- source: 'osm' იმპორტიდან, 'driver' ადგილზე ჩაწერილი (იმპორტი მას არ შლის).
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS id bigserial;
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'osm';
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS driver_id int;
CREATE INDEX IF NOT EXISTS addresses_own ON addresses(id) WHERE source <> 'osm';

-- საცობები: მძღოლების სიჩქარეები შეკვეთისას (ინახება ერთი საათი).
CREATE TABLE IF NOT EXISTS probes (cell bigint NOT NULL, dir smallint NOT NULL, speed real NOT NULL, driver_id int NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS probes_cell ON probes(cell, at);
CREATE INDEX IF NOT EXISTS probes_at ON probes(at);

-- განაწილება: VIP, გამოტოვებული შეთავაზებები ზედიზედ, ხაზზე გამოსვლის დრო (თანაბარ პირობებში რიგისთვის).
ALTER TABLE drivers
  ADD COLUMN IF NOT EXISTS vip boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS missed int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS online_since timestamptz;

-- დისპეტჩერები: ადმინს პარამეტრებსა და ფულზე წვდომა აქვს, დისპეტჩერს — არა.
CREATE TABLE IF NOT EXISTS staff (
  id serial PRIMARY KEY, name text NOT NULL, password text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_name ON staff (lower(name));
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS staff_id int REFERENCES staff(id) ON DELETE CASCADE;

-- ადმინის შენიშვნები მძღოლზე და მგზავრზე.
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS passengers (phone text PRIMARY KEY, note text NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS ledger_time ON ledger(created_at);

-- ფასების დეტალური მართვა: შემავალი და შორი კილომეტრები, ღამის და გაჩერების ნამატი.
ALTER TABLE tariffs
  ADD COLUMN IF NOT EXISTS free_m int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS far_from_m int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS far_per_km int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS night_fee int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stop_fee int NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS night int NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS fare jsonb;

-- საჩივარი ან მანქანაში დარჩენილი ნივთი.
CREATE TABLE IF NOT EXISTS reports (
  id serial PRIMARY KEY, order_id int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('lost','complaint','other')), body text NOT NULL,
  resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_order ON reports(order_id);
CREATE INDEX IF NOT EXISTS reports_open ON reports(id) WHERE resolved_at IS NULL;
-- ვინ დაწერა და რომელ მძღოლს ეხება.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS author text NOT NULL DEFAULT 'passenger' CHECK (author IN ('passenger','driver'));
ALTER TABLE reports ADD COLUMN IF NOT EXISTS driver_id int REFERENCES drivers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS reports_driver ON reports(driver_id) WHERE driver_id IS NOT NULL;
-- საჩივრის ჩათი. მგზავრსა და მძღოლს ადმინთან ცალ-ცალკე საუბარი აქვთ (side) და ერთმანეთისას ვერ ხედავენ.
CREATE TABLE IF NOT EXISTS report_messages (
  id serial PRIMARY KEY, report_id int NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('passenger','driver')), from_staff boolean NOT NULL,
  body text NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS report_messages_report ON report_messages(report_id, side, id);
CREATE INDEX IF NOT EXISTS report_messages_unread ON report_messages(report_id) WHERE read_at IS NULL;

-- ქალაქთაშორისი რეისი ადგილებით: მძღოლი აცხადებს, მგზავრი ადგილს ჯავშნის.
CREATE TABLE IF NOT EXISTS rides (
  id serial PRIMARY KEY, driver_id int NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  from_label text NOT NULL, to_label text NOT NULL, departs_at timestamptz NOT NULL,
  seats int NOT NULL CHECK (seats BETWEEN 1 AND 8), price int NOT NULL CHECK (price > 0), comment text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rides_open ON rides(departs_at) WHERE status='open';
CREATE INDEX IF NOT EXISTS rides_driver ON rides(driver_id, departs_at DESC);
CREATE TABLE IF NOT EXISTS ride_bookings (
  id serial PRIMARY KEY, ride_id int NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE, name text NOT NULL, phone text NOT NULL,
  seats int NOT NULL CHECK (seats BETWEEN 1 AND 8), pickup text,
  cancelled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bookings_ride ON ride_bookings(ride_id);
CREATE INDEX IF NOT EXISTS bookings_phone ON ride_bookings(phone) WHERE cancelled_at IS NULL;
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS ride_id int;
CREATE INDEX IF NOT EXISTS orders_recent ON orders(created_at);

-- ბრაუზერის შეტყობინებები (Web Push). გასაღები ერთხელ იქმნება და ბაზაში ინახება.
CREATE TABLE IF NOT EXISTS secrets (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS push_subs (
  id serial PRIMARY KEY, endpoint text NOT NULL, p256dh text NOT NULL, auth text NOT NULL,
  driver_id int REFERENCES drivers(id) ON DELETE CASCADE,
  order_id int REFERENCES orders(id) ON DELETE CASCADE,
  booking_id int REFERENCES ride_bookings(id) ON DELETE CASCADE,
  lang text NOT NULL DEFAULT 'ka', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS push_subs_one ON push_subs
  (endpoint, COALESCE(driver_id,0), COALESCE(order_id,0), COALESCE(booking_id,0));
CREATE INDEX IF NOT EXISTS push_subs_driver ON push_subs(driver_id) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS push_subs_order ON push_subs(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS push_subs_booking ON push_subs(booking_id) WHERE booking_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS push_queue (
  id bigserial PRIMARY KEY, event text NOT NULL, order_id int, driver_id int, booking_id int,
  at timestamptz NOT NULL DEFAULT now()
);

-- რიგში ვწერთ მხოლოდ იმას, რასაც მიმღები ჰყავს; გაგზავნა lib/worker.js-ის საქმეა.
CREATE OR REPLACE FUNCTION queue_driver(ev text, drv int, ord int, booking int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO push_queue (event, driver_id, order_id, booking_id)
  SELECT ev, drv, ord, booking WHERE EXISTS (SELECT 1 FROM push_subs WHERE driver_id = drv)
$$;
CREATE OR REPLACE FUNCTION queue_order(ev text, ord int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO push_queue (event, order_id)
  SELECT ev, ord WHERE EXISTS (SELECT 1 FROM push_subs WHERE order_id = ord)
$$;
CREATE OR REPLACE FUNCTION push_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was_status text := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END;
  was_offer int := CASE WHEN TG_OP = 'UPDATE' THEN OLD.offered_to END;
BEGIN
  IF NEW.status = 'searching' AND NEW.offered_to IS NOT NULL AND NEW.offered_to IS DISTINCT FROM was_offer THEN
    PERFORM queue_driver('offer', NEW.offered_to, NEW.id, NULL);
  END IF;
  IF NEW.status IS NOT DISTINCT FROM was_status THEN RETURN NEW; END IF;
  IF NEW.status = 'assigned' THEN
    PERFORM queue_order('assigned', NEW.id);
    -- თავად აღებულს აღარ ვატყობინებთ; ადმინის ან ავტომატურად მიბმულს კი.
    IF was_offer IS DISTINCT FROM NEW.driver_id THEN PERFORM queue_driver('job', NEW.driver_id, NEW.id, NULL); END IF;
  ELSIF NEW.status = 'arrived' THEN PERFORM queue_order('arrived', NEW.id);
  ELSIF NEW.status = 'searching' AND was_status IN ('assigned','arrived') THEN PERFORM queue_order('released', NEW.id);
  ELSIF NEW.status = 'expired' THEN PERFORM queue_order('expired', NEW.id);
  ELSIF NEW.status = 'cancelled' THEN
    IF NEW.cancelled_by IS DISTINCT FROM 'passenger' THEN PERFORM queue_order('cancelled', NEW.id); END IF;
    IF NEW.cancelled_by IS DISTINCT FROM 'noshow' AND was_status IN ('assigned','arrived','ongoing') THEN
      PERFORM queue_driver('dropped', NEW.driver_id, NEW.id, NULL);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER orders_push AFTER INSERT OR UPDATE OF status, offered_to ON orders
  FOR EACH ROW EXECUTE FUNCTION push_order();
CREATE OR REPLACE FUNCTION push_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sender = 'passenger' THEN
    PERFORM queue_driver('chat_driver', (SELECT driver_id FROM orders WHERE id = NEW.order_id), NEW.order_id, NULL);
  ELSE
    PERFORM queue_order('chat_passenger', NEW.order_id);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER messages_push AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION push_message();
CREATE OR REPLACE FUNCTION push_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (NEW.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NULL) THEN
    PERFORM queue_driver(CASE WHEN TG_OP = 'INSERT' THEN 'booked' ELSE 'unbooked' END,
      (SELECT driver_id FROM rides WHERE id = NEW.ride_id), NULL, NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER bookings_push AFTER INSERT OR UPDATE OF cancelled_at ON ride_bookings
  FOR EACH ROW EXECUTE FUNCTION push_booking();
CREATE OR REPLACE FUNCTION push_support() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r reports%ROWTYPE;
BEGIN
  IF NOT NEW.from_staff THEN RETURN NEW; END IF;
  SELECT * INTO r FROM reports WHERE id = NEW.report_id;
  IF NEW.side = 'passenger' THEN PERFORM queue_order('support_passenger', r.order_id);
  ELSE PERFORM queue_driver('support_driver', r.driver_id, r.order_id, NULL);
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER report_messages_push AFTER INSERT ON report_messages FOR EACH ROW EXECUTE FUNCTION push_support();
CREATE OR REPLACE FUNCTION push_ride() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO push_queue (event, booking_id)
  SELECT 'ride_cancelled', b.id FROM ride_bookings b WHERE b.ride_id = NEW.id AND b.cancelled_at IS NULL
    AND EXISTS (SELECT 1 FROM push_subs s WHERE s.booking_id = b.id);
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER rides_push AFTER UPDATE OF status ON rides FOR EACH ROW
  WHEN (NEW.status = 'cancelled' AND OLD.status = 'open') EXECUTE FUNCTION push_ride();

-- მგზავრის ანგარიში: ყველა ნომერს თავისი ID აქვს; კოდი (pin) ჩნდება რეგისტრაციისას.
CREATE SEQUENCE IF NOT EXISTS passenger_uid START 10001;
ALTER TABLE passengers
  ADD COLUMN IF NOT EXISTS uid int NOT NULL DEFAULT nextval('passenger_uid'),
  ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pin text,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS passengers_uid ON passengers(uid);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS passenger_uid int REFERENCES passengers(uid) ON DELETE CASCADE;
-- რომელი ანგარიშიდან გაკეთდა შეკვეთა (მგზავრის „ჩემი შეკვეთები“).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS account_uid int;
CREATE INDEX IF NOT EXISTS orders_account ON orders(account_uid, id DESC) WHERE account_uid IS NOT NULL;
-- შენახული მისამართები (სახლი, სამსახური) და შეკვეთის ნიშნები (ბარგი, ცხოველი, ბავშვი).
ALTER TABLE passengers ADD COLUMN IF NOT EXISTS places jsonb NOT NULL DEFAULT '{}';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS extras text[] NOT NULL DEFAULT '{}';
-- ადმინში და დისპეტჩერში შესვლების ჟურნალი.
CREATE TABLE IF NOT EXISTS admin_logins (
  id serial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), ok boolean NOT NULL,
  name text NOT NULL, note text NOT NULL, ip text NOT NULL, device text NOT NULL, session text
);
-- ვინც შეუკვეთავს ან დაჯავშნის (საიტიდან, აპიდან, დისპეტჩერით), ID ავტომატურად ეძლევა.
CREATE OR REPLACE FUNCTION passenger_seen(tel text, who text, seen timestamptz) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM passengers WHERE phone = tel) THEN
    UPDATE passengers SET name = who WHERE phone = tel AND pin IS NULL AND name <> who;
  ELSE
    INSERT INTO passengers (phone, name, created_at) VALUES (tel, who, seen) ON CONFLICT (phone) DO NOTHING;
  END IF;
END $$;
CREATE OR REPLACE FUNCTION order_passenger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM passenger_seen(NEW.customer_phone, NEW.customer_name, NEW.created_at);
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER orders_passenger AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION order_passenger();
CREATE OR REPLACE FUNCTION booking_passenger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM passenger_seen(NEW.phone, NEW.name, NEW.created_at);
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER bookings_passenger AFTER INSERT ON ride_bookings FOR EACH ROW EXECUTE FUNCTION booking_passenger();
-- ძველი მომხმარებლები: პირველი შეკვეთის რიგით.
INSERT INTO passengers (phone, name, created_at)
  SELECT tel, (array_agg(who ORDER BY seen DESC))[1], min(seen) FROM (
    SELECT customer_phone AS tel, customer_name AS who, created_at AS seen FROM orders
    UNION ALL SELECT phone, name, created_at FROM ride_bookings) x
  WHERE NOT EXISTS (SELECT 1 FROM passengers p WHERE p.phone = x.tel)
  GROUP BY tel ORDER BY min(seen), tel
  ON CONFLICT (phone) DO NOTHING;
UPDATE passengers p SET name = (SELECT customer_name FROM orders WHERE customer_phone = p.phone ORDER BY id DESC LIMIT 1)
  WHERE p.name = '' AND EXISTS (SELECT 1 FROM orders WHERE customer_phone = p.phone);

-- მანქანის მონაცემები და კლასის მოთხოვნა (რეგისტრაცია ან შეცვლა), რომელსაც ადმინი განიხილავს.
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS color text, ADD COLUMN IF NOT EXISTS car_year int,
  ADD COLUMN IF NOT EXISTS seats int, ADD COLUMN IF NOT EXISTS ac boolean;
CREATE TABLE IF NOT EXISTS class_requests (
  id serial PRIMARY KEY, driver_id int NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  class text NOT NULL REFERENCES tariffs(id), car text NOT NULL, plate text NOT NULL, color text NOT NULL,
  car_year int NOT NULL, seats int NOT NULL, ac boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason text NOT NULL DEFAULT '', granted text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS class_requests_open ON class_requests(driver_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS class_requests_driver ON class_requests(driver_id);
-- კატეგორია ავტომატურია; class_manual: ადმინმა ხელით მიანიჭა და აღარ იცვლება.
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS class_manual boolean NOT NULL DEFAULT false;
-- კატეგორიები, რომლებიც მძღოლმა თვითონ გამორთო.
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS tariffs_off text[] NOT NULL DEFAULT '{}';
ALTER TABLE driver_docs DROP CONSTRAINT IF EXISTS driver_docs_kind_check;
ALTER TABLE driver_docs ADD CONSTRAINT driver_docs_kind_check
  CHECK (kind IN ('selfie','license','car','registration','salon','salon_back','seats'));
`;

// ერთხელ, სრულ კატალოგზე გადასვლისას: უკვე რეგისტრირებული მძღოლები თავის კატეგორიაში გადადიან.
async function autoClasses(c) {
  const run = async (text, params) => (await c.query(text, params)).rows;
  if ((await run("SELECT 1 FROM settings WHERE key='class_catalog'")).length) return;
  const saved = Object.fromEntries((await run('SELECT key,value FROM settings')).map((r) => [r.key, r.value]));
  await reclassify(run, classRules(saved));
  await run("INSERT INTO settings (key,value) VALUES ('class_catalog','1')");
}

async function init() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  // ბაზის გადატვირთვისას უმოქმედო კავშირი წყდება; შემდეგი მოთხოვნა ახალს გახსნის.
  pool.on('error', (e) => console.error('db:', e.message));
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(7421)');
    await c.query(SCHEMA);
    await autoClasses(c);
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

// წინასწარი შეკვეთა დანიშნულ დრომდე 30 წუთით ადრე გადადის ძებნაში; ძველი ძებნები იხურება.
export async function expireOrders() {
  // ათასობით გახსნილი ეკრანი ერთდროულად ითხოვს; საკმარისია 2 წამში ერთხელ.
  if (Date.now() - (globalThis.__dtExpired ?? 0) < 2000) return;
  globalThis.__dtExpired = Date.now();
  await q(`UPDATE orders SET status='searching', created_at=now()
           WHERE status='scheduled' AND scheduled_at <= now() + interval '30 minutes'`);
  await q(`UPDATE orders SET status='expired', finished_at=now()
           WHERE (status='searching' AND created_at < now() - interval '15 minutes'
                  AND (scheduled_at IS NULL OR scheduled_at < now() - interval '15 minutes'))
              OR (status='scheduled' AND scheduled_at < now() - interval '15 minutes')`);
}
