# BALGH private owner email candidate

This candidate defaults to the existing authenticator flow. It does not open public intake, add report access, or convert existing owner accounts.

## Local verification
Use an isolated checkout with Node 26. Install the repository dependencies and the test-only @electric-sql/pglite@0.6.3 package without saving it. Run node --test production/owner-email.test.mjs. The test uses a disposable in-memory Postgres engine with a test database name and role switching. It does not prove hosted TLS, external email delivery, a live session or a successful Railway deployment.

## Operator steps
1. Verify the approved mailbox with the owner. Configure a Resend send-only API key through Railway private variables, and an approved sender. Do not commit secrets, mailbox addresses or activation links.
2. Verify a recoverable backup, empty owner identity, expired unredeemed vouchers, locked report policies and migrations 001–003. Do not migrate a claimed installation. As the dedicated schema owner, set the session parameter balgh.owner_email_sha256 to the lowercase SHA-256 hex digest of the trimmed, lowercased owner email (UTF-8). Apply production/004-email-owner.sql in the same session. The app never runs migrations.
3. Keep mode locked, intake closed, the existing private database and the app gate. Use BALGH_PRODUCTION_OWNER_ROUTES=app-gate, BALGH_PRODUCTION_BROWSER_ENROLLMENT=off, BALGH_OWNER_FACTOR=email, BALGH_OWNER_EMAIL, BALGH_MAIL_FROM, RESEND_API_KEY. Keep the existing owner sealing key stable. Never put the API key into source, URLs or chat.
4. Use Dockerfile.production-owner. Verify health, the gate and receipt of the first code. First enrollment binds the chosen password only after a successful email challenge. Use the private admin gate, then /owner/login. A new code replaces the last one. It expires in five minutes, with five guesses and a one-minute resend delay. No username or authenticator app is needed in this mode.
5. Verify sign-out, session replacement, negative cases, and locked intake. If a failure occurs before enrollment, revert to the previous pinned image and settings. After a first email identity exists do not revert to a TOTP-only login, remove identity data or regenerate secrets. Keep the service locked and use a reviewed recovery procedure.
