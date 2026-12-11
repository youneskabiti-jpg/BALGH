# BALGH private real-intake preparation

Staging-only code, **not imported or deployed**. Public and short-lived admin demos remain unchanged. No government or external routing. Do not put real reports into this branch while developing or testing.

- The first slice supports minimal text/category and separate consent. No photos, exact GPS, addresses, contact details or external recipients. It does not touch existing reports.
- Only a digest of the private tracking code is persisted. Do not log code, payload or include it in a URL. A track result is deliberately status/time only. Requests are to be POST with request body, same-origin protected, no cache, rate-limited independently from owners and reviewers.
- The SQL must be installed using a separate migration role in a new dedicated database. Use a least-privilege runtime login (neither schema owner nor superuser) before wiring. Verify it has no access to demo or admin storage. The 30-day expiry is a proposed staging rule and suppresses reads, not verified deletion; a separately approved and tested retention/purge job is required before accepting real reports.
- Before enablement: private owner enrollment and verified reviewer MFA and scope, scoped replies separated from staff notes, approved notice and retention, encrypted backups and timed restore rehearsal, and mobile full-path proof. No link to any governmental organization; no external transmission. Preserve the existing BALGH visual design and icons.
- Run the native Node tests, verify schema/runtime privilege separation and database boundaries in isolated PostgreSQL, then run browser and mobile proof. Do not use the public production database. No deployment, paid provisioning, public source release, or data import from preview was performed.
