-- Kasi Tickets schema for Neon (PostgreSQL). Safe to run more than once.
-- All money is stored in cents (R80.00 = 8000).

CREATE TABLE IF NOT EXISTS categories (
  id   serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS areas (
  id   serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  featuring   text,
  description text NOT NULL DEFAULT '',
  category_id int  NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  area_id     int  NOT NULL REFERENCES areas(id)      ON DELETE RESTRICT,
  venue       text NOT NULL,
  starts_at   timestamptz NOT NULL,
  age_limit   int,
  status      text NOT NULL DEFAULT 'published'
              CHECK (status IN ('draft','published','cancelled')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_status_start_idx ON events (status, starts_at);

CREATE TABLE IF NOT EXISTS ticket_types (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        text NOT NULL,
  price_cents int  NOT NULL CHECK (price_cents >= 0),
  capacity    int  NOT NULL CHECK (capacity > 0),
  sold        int  NOT NULL DEFAULT 0 CHECK (sold >= 0),
  -- hard guard: the database itself refuses to oversell
  CONSTRAINT sold_within_capacity CHECK (sold <= capacity)
);
CREATE INDEX IF NOT EXISTS ticket_types_event_idx ON ticket_types (event_id);

CREATE TABLE IF NOT EXISTS orders (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_name     text NOT NULL,
  buyer_phone    text NOT NULL,
  payment_method text NOT NULL,
  subtotal_cents int  NOT NULL,
  fee_cents      int  NOT NULL,
  total_cents    int  NOT NULL,
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','paid','failed','refunded')),
  payment_ref    text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_pending_idx ON orders (status, created_at);

CREATE TABLE IF NOT EXISTS tickets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code           text NOT NULL UNIQUE,
  order_id       uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types(id) ON DELETE RESTRICT,
  status         text NOT NULL DEFAULT 'reserved'
                 CHECK (status IN ('reserved','valid','used','void')),
  used_at        timestamptz
);
CREATE INDEX IF NOT EXISTS tickets_order_idx ON tickets (order_id);

-- Poster image stored as a small data URL (added after first release)
ALTER TABLE events ADD COLUMN IF NOT EXISTS poster text;

-- Bank transfer (EFT) reference the buyer must use
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_reference_idx ON orders (reference) WHERE reference IS NOT NULL;

-- Yoco card payments
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_url text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_checkout_idx ON orders (checkout_id) WHERE checkout_id IS NOT NULL;

-- Organiser accounts (created by the main admin) and who owns each event
CREATE TABLE IF NOT EXISTS organisers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         text NOT NULL,
  phone         text,
  password_hash text NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS organisers_email_idx ON organisers (lower(email));
ALTER TABLE events ADD COLUMN IF NOT EXISTS organiser_id uuid REFERENCES organisers(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS events_organiser_idx ON events (organiser_id);

-- Fees and payouts: each organiser has fee terms, each event keeps a snapshot of the terms it was created under
ALTER TABLE organisers ADD COLUMN IF NOT EXISTS fee_percent numeric(5,2) NOT NULL DEFAULT 5;
ALTER TABLE organisers ADD COLUMN IF NOT EXISTS fee_min_cents int NOT NULL DEFAULT 200;
ALTER TABLE organisers ADD COLUMN IF NOT EXISTS free_events_left int NOT NULL DEFAULT 1;
ALTER TABLE organisers ADD COLUMN IF NOT EXISTS payout_details text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS fee_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN IF NOT EXISTS fee_min_cents int NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN IF NOT EXISTS fee_waived boolean NOT NULL DEFAULT false;

-- Manual corrections to what a venue is owed (refunds, chargebacks, goodwill). Negative = deduct.
CREATE TABLE IF NOT EXISTS event_adjustments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  amount_cents int  NOT NULL CHECK (amount_cents <> 0),
  note         text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_adjustments_event_idx ON event_adjustments (event_id);

-- Money actually paid out to venues
CREATE TABLE IF NOT EXISTS payouts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  amount_cents int  NOT NULL CHECK (amount_cents > 0),
  note         text,
  paid_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payouts_event_idx ON payouts (event_id);
