CREATE TABLE IF NOT EXISTS records (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS owner_idx ON records(owner,kind);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS case_meta (
 id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 version INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open',
 verified INTEGER NOT NULL DEFAULT 0, review_consent INTEGER NOT NULL DEFAULT 0,
 publish_consent INTEGER NOT NULL DEFAULT 0,
 updated TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS case_meta_reviews ON case_meta(review_consent, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS case_audit (
 id TEXT PRIMARY KEY, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL,
 status TEXT NOT NULL, verified INTEGER NOT NULL, created TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS audit_case ON case_audit(record_id,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reviewer_sessions (
 token_hash TEXT PRIMARY KEY, role TEXT NOT NULL, actor TEXT NOT NULL, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS community_activity (
 record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL,
 PRIMARY KEY(record_id,actor,kind)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS throttle (
 token_hash TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
 PRIMARY KEY(token_hash,bucket)
);
