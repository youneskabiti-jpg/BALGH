# BALGH production: locked database preflight

This branch is not a deployable production portal. The existing synthetic admin app, its schema, and its deployment remain unchanged. Do **not** link this branch to a Railway service or create a database from the staging schema.

The preflight is a read-only, one-shot prerequisite. It checks the expected Railway project, environment and service IDs against the running service's metadata, expects a canonical production HTTPS origin, and requires a separate private PostgreSQL hostname, database and restricted login. It then verifies the encrypted session, DDL restrictions and forced row security with a policy on the four data tables. This is not a review of the policy expressions, table grants, network configuration or operational backup.

A future release needs a dedicated production migration, explicit authorization tests for users, attachments and coordinates, secured owner activation and recovery, restore on a separate target, and a verified intake switch. Keep real intake off until those are complete. No authority or volunteer data, SMTP configuration, or credential can be imported from the synthetic environment. Set any future secret only through the deployment platform's secret controls.

## Reproduce the local proof

Install the repository's existing dependencies. Run `node --test production/preflight.test.mjs` for the configuration suite, or set `BALGH_TEST_PG_HOME` to a PostgreSQL 16 installation with `initdb` and `pg_ctl`, then use `bash production/local-verify.sh` (requires Python 3 and OpenSSL). The latter starts a disposable loopback database, generates a transient test certificate, runs the checks as a restricted role and cleans up. Its four schema tables are fixtures, not a production migration.
