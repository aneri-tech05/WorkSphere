BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '6 months');

UPDATE users
SET trial_started_at = COALESCE(trial_started_at, now()),
    trial_ends_at = COALESCE(trial_ends_at, COALESCE(trial_started_at, now()) + INTERVAL '6 months');

ALTER TABLE users
    ALTER COLUMN trial_started_at SET DEFAULT now(),
    ALTER COLUMN trial_started_at SET NOT NULL,
    ALTER COLUMN trial_ends_at SET DEFAULT (now() + INTERVAL '6 months'),
    ALTER COLUMN trial_ends_at SET NOT NULL;

CREATE TABLE IF NOT EXISTS plans (
    id SERIAL PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    price_monthly INTEGER NOT NULL CHECK (price_monthly >= 0),
    price_yearly INTEGER NOT NULL CHECK (price_yearly >= 0),
    limits JSONB NOT NULL
);

INSERT INTO plans (code, name, price_monthly, price_yearly, limits) VALUES
    ('free', 'Free', 0, 0, '{"projects":20,"tasksPerProject":30,"members":1,"storageGB":0,"aiPerMonth":0}'),
    ('spark', 'Spark', 19900, 199000, '{"projects":5,"tasksPerProject":50,"members":1,"storageGB":0,"aiPerMonth":0}'),
    ('momentum', 'Momentum', 49900, 499000, '{"projects":25,"tasksPerProject":500,"members":5,"storageGB":1,"aiPerMonth":20}'),
    ('summit', 'Summit', 99900, 999000, '{"projects":-1,"tasksPerProject":-1,"members":25,"storageGB":20,"aiPerMonth":-1}')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id INTEGER NOT NULL REFERENCES plans(id),
    status TEXT NOT NULL CHECK (status IN ('active', 'past_due', 'canceled', 'expired')),
    billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
    gateway_subscription_id TEXT,
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_active_per_user_idx
    ON subscriptions (user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS subscriptions_user_period_idx
    ON subscriptions (user_id, current_period_end DESC);

CREATE TABLE IF NOT EXISTS payment_requests (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id INTEGER NOT NULL REFERENCES plans(id),
    billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    reference TEXT NOT NULL UNIQUE,
    utr VARCHAR(12) UNIQUE CHECK (utr IS NULL OR utr ~ '^[0-9]{12}$'),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'submitted', 'approved', 'rejected', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_one_open_per_user_idx
    ON payment_requests (user_id) WHERE status IN ('pending', 'submitted');
CREATE INDEX IF NOT EXISTS payment_requests_status_created_idx
    ON payment_requests (status, created_at DESC);

CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
    payment_request_id INTEGER NOT NULL UNIQUE REFERENCES payment_requests(id),
    gateway_payment_id TEXT UNIQUE,
    amount INTEGER NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'refunded')),
    invoice_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
