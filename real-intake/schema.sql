-- Run only in a fresh dedicated database named balgh_real_*.
BEGIN;
DO $$
BEGIN
  IF current_database() !~ '^balgh_real_[a-z0-9_]{1,32}$' THEN
    RAISE EXCEPTION 'Refusing to install private intake in a shared, demo or unknown database';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS balgh_private;
REVOKE ALL ON SCHEMA balgh_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS balgh_private.reports (
  public_ref text PRIMARY KEY CHECK (public_ref ~ '^BLG-[0-9A-F]{24}$'),
  token_digest text NOT NULL UNIQUE CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  category text NOT NULL CHECK (category IN ('water','coast','farm','wildlife','camp','roads','supply','other','unspecified')),
  description text NOT NULL CHECK (char_length(description) <= 800),
  notice_version text NOT NULL CHECK (char_length(notice_version) BETWEEN 1 AND 40),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_review','resolved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
REVOKE ALL ON ALL TABLES IN SCHEMA balgh_private FROM PUBLIC;
CREATE INDEX IF NOT EXISTS balgh_reports_expiration ON balgh_private.reports (expires_at);
COMMIT;
