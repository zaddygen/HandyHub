SET client_min_messages = warning;
-- HandyHub database schema (PostgreSQL)
-- WARNING: running this drops and recreates every table. Use it for local development only.

DROP TABLE IF EXISTS auth_attempts, password_resets, ledger_entries, vouches, review_appeals, reviews, job_messages, dispute_messages, disputes, jobs, worker_photos, worker_profiles, users CASCADE;

-- Every account: customers (households), workers and admins
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('customer', 'worker', 'admin')),
  name          TEXT NOT NULL,
  barangay      TEXT,
  photo         TEXT,            -- profile picture (public upload URL), optional
  -- customers only: complaints the admin rejected because the work was done correctly
  strikes       INT NOT NULL DEFAULT 0,
  restricted    BOOLEAN NOT NULL DEFAULT FALSE,
  -- FALSE = can't log in (used to turn off admin accounts without losing their history)
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  -- logins from before this time are no longer accepted (set when the password changes)
  password_changed_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- "Forgot password" links: only a hash of the token is stored; each link works once, for 30 minutes
CREATE TABLE password_resets (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Login / reset / password-change attempts, for the limits in config.js (LIMITS)
CREATE TABLE auth_attempts (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL,        -- e.g. login-email, login-ip, reset-email, reset-ip, password-change
  key        TEXT NOT NULL,        -- the email, IP address or user id
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX auth_attempts_idx ON auth_attempts(kind, key, created_at);

-- Extra data for workers, including verification and wallet
CREATE TABLE worker_profiles (
  user_id        INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  trade          TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  cert_name      TEXT,           -- e.g. "TESDA NC II - Plumbing"
  id_doc         TEXT,           -- private file name (admin only)
  cert_doc       TEXT,           -- private file name (admin only); optional
  -- TESDA certificate check: NULL = none uploaded, pending = waiting for an admin,
  -- verified = "TESDA certified" badge shown to customers, rejected = not accepted
  cert_status    TEXT CHECK (cert_status IN ('pending', 'verified', 'rejected')),
  quiz_score     INT,
  quiz_questions INT[],          -- the questions drawn for the current attempt (from quiz.js), until it's answered
  rejected_reason TEXT CHECK (rejected_reason IN ('quiz', 'admin')),   -- why status is 'rejected'
  rejected_at    TIMESTAMPTZ,    -- when; "Apply again" opens reapplyWaitHours later
  reapply_sim_hours NUMERIC NOT NULL DEFAULT 0,   -- demo time travel on the re-apply wait (development only)
  wallet_balance INT NOT NULL DEFAULT 0,   -- pesos
  jobs_done      INT NOT NULL DEFAULT 0
);

-- Photos of past work uploaded during verification
CREATE TABLE worker_photos (
  id         SERIAL PRIMARY KEY,
  worker_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A repair job, from request to payout
CREATE TABLE jobs (
  id           SERIAL PRIMARY KEY,
  customer_id  INT NOT NULL REFERENCES users(id),
  worker_id    INT NOT NULL REFERENCES users(id),
  title        TEXT NOT NULL,
  description  TEXT,
  issue_photo  TEXT NOT NULL,            -- customer's photo of the problem
  price        INT CHECK (price IS NULL OR price >= 200),   -- pesos, set by the worker's quote
  status       TEXT NOT NULL DEFAULT 'requested' CHECK (status IN
               ('requested', 'quoted', 'agreed', 'escrow', 'working', 'review',
                'disputed', 'released', 'refunded', 'split', 'declined')),
  checkout_id  TEXT,                     -- PayMongo checkout session id
  payment_ref  TEXT,
  before_photo TEXT, before_lat NUMERIC(9,6), before_lng NUMERIC(9,6), before_at TIMESTAMPTZ,
  after_photo  TEXT, after_lat  NUMERIC(9,6), after_lng  NUMERIC(9,6), after_at  TIMESTAMPTZ,
  done_at      TIMESTAMPTZ,              -- when the after-photo was taken; starts the approval timer
  closed_at    TIMESTAMPTZ,
  ruling       TEXT CHECK (ruling IN ('worker', 'split', 'refund')),
  no_show      BOOLEAN NOT NULL DEFAULT FALSE,   -- customer cancelled because the worker never arrived (refunded)
  arrive_by    TIMESTAMPTZ,                      -- set at payment; after this with no before photo the customer can cancel
  sim_shift_hours NUMERIC NOT NULL DEFAULT 0,    -- demo time travel: how far this job's clock was moved forward
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX jobs_status_idx   ON jobs(status);
CREATE INDEX jobs_customer_idx ON jobs(customer_id);
CREATE INDEX jobs_worker_idx   ON jobs(worker_id);

-- Chat between the customer and the worker, including price offers while negotiating
CREATE TABLE job_messages (
  id           SERIAL PRIMARY KEY,
  job_id       INT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  sender_id    INT NOT NULL REFERENCES users(id),
  -- offer = price offer; time = worker asks for a later arrival deadline; event = "accepted ₱900", etc.
  kind         TEXT NOT NULL CHECK (kind IN ('text', 'offer', 'time', 'event')),
  body         TEXT,
  price        INT CHECK (price IS NULL OR price > 0),                    -- offers only (pesos)
  proposed_at  TIMESTAMPTZ,                                               -- time requests only
  offer_status TEXT CHECK (offer_status IN ('open', 'accepted', 'declined', 'replaced')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX job_messages_job_idx ON job_messages(job_id);

-- A customer's complaint, the worker's reply and the admin's decision
CREATE TABLE disputes (
  job_id             INT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
  reason             TEXT NOT NULL,
  video_path         TEXT NOT NULL,      -- video proof is required
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  worker_reply       TEXT,
  worker_reply_photo TEXT,
  replied_at         TIMESTAMPTZ,
  worker_share       INT,                -- pesos paid to the worker
  decided_at         TIMESTAMPTZ,
  assigned_admin_id  INT REFERENCES users(id),   -- the admin handling it (NULL = unassigned)
  decided_by         INT REFERENCES users(id)
);

-- Messages from an admin about a dispute, shown on the customer's and/or worker's job
CREATE TABLE dispute_messages (
  id         SERIAL PRIMARY KEY,
  job_id     INT NOT NULL REFERENCES disputes(job_id) ON DELETE CASCADE,
  admin_id   INT NOT NULL REFERENCES users(id),
  audience   TEXT NOT NULL CHECK (audience IN ('both', 'customer', 'worker')),
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX dispute_messages_job_idx ON dispute_messages(job_id);

-- Reviews: one per paid, finished job
CREATE TABLE reviews (
  id          SERIAL PRIMARY KEY,
  job_id      INT NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  worker_id   INT NOT NULL REFERENCES users(id),
  customer_id INT NOT NULL REFERENCES users(id),
  barangay    TEXT NOT NULL,
  stars       INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment     TEXT,
  half_weight BOOLEAN NOT NULL DEFAULT FALSE,   -- admin ruled the work was done correctly
  no_show     BOOLEAN NOT NULL DEFAULT FALSE,   -- review of a worker who never arrived
  excluded    BOOLEAN NOT NULL DEFAULT FALSE,   -- appeal accepted: not counted in the rating
  hidden      BOOLEAN NOT NULL DEFAULT FALSE,   -- appeal accepted and removed: not shown either
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A worker's appeal against a low review, decided by an admin
CREATE TABLE review_appeals (
  id          SERIAL PRIMARY KEY,
  review_id   INT NOT NULL UNIQUE REFERENCES reviews(id) ON DELETE CASCADE,   -- one appeal per review
  worker_id   INT NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'kept', 'not_counted', 'removed')),
  admin_id    INT REFERENCES users(id),
  admin_note  TEXT,                -- shown to the worker
  customer_note TEXT,              -- shown to the customer who wrote the review (on their job card)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at  TIMESTAMPTZ
);

-- "Vouch as a neighbor": each household counts once per worker per barangay
CREATE TABLE vouches (
  id          SERIAL PRIMARY KEY,
  worker_id   INT NOT NULL REFERENCES users(id),
  customer_id INT NOT NULL REFERENCES users(id),
  barangay    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (worker_id, customer_id, barangay)
);

-- Every movement of money (sandbox ledger)
CREATE TABLE ledger_entries (
  id         SERIAL PRIMARY KEY,
  job_id     INT REFERENCES jobs(id) ON DELETE SET NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('payment_in', 'release', 'refund')),
  amount     INT NOT NULL CHECK (amount > 0),   -- pesos
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
