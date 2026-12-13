# BALGH first-owner enrollment in a private console

This is a one-time operator tool, **not an HTTP endpoint**. Keep the public
intake locked. Require the exact production branch with verified migrations
001 and 002, locked report policies, the separate database owner login and
verified TLS. Do not copy any staging or demonstration accounts.

Place `enroll-owner.mjs` alongside `owner-auth.mjs` in the checked-out
`production/` directory, and use an unrecorded, access-controlled private
interactive console on the approved project/environment/service. Do not use
CI, a recorded terminal, logs, a browser query, an ordinary chat message, or
an externally reachable setup command or URL. Disable tracing, Node debug
and TLS key logging. Configuration (not credentials):

- `BALGH_PRODUCTION_MODE=locked`, `BALGH_PRODUCTION_INTAKE=closed`.
- Independently verify the published BALGH production identifiers in the
  Railway dashboard and set `BALGH_EXPECTED_PROJECT_ID`,
  `BALGH_EXPECTED_ENVIRONMENT_ID` and `BALGH_EXPECTED_SERVICE_ID`. These
  must match the runtime-injected `RAILWAY_*_ID` values. Do not simulate IDs
  or run on an arbitrary computer.
- `BALGH_OWNER_CA_FILE`: local public CA certificate (no private key).
  `BALGH_OWNER_EXPECTED_CA_SHA256`: exactly 64 lowercase hex characters from
  an independently verified certificate fingerprint. The tool pins the CA and
  verifies the private database hostname via TLS. Do not derive the expected
  fingerprint from the same unverified network retrieval.
- `BALGH_OWNER_OPERATOR_SECRETS_FD`: inherited OS pipe descriptor, at least
  3, from an approved secret manager or equivalent protected launcher. The
  writer sends a JSON object with exactly `postgresPassword` and
  `ownerTotpKey`, then closes the pipe. Supply the actual production
  schema-owner credential and independent 32-byte strong Base64url TOTP
  sealing key through that descriptor only. Use the same sealing key for the
  Auth service, via that service's private secret configuration. No temporary
  credential files, shell literals, environment values containing the secrets,
  screen output, command arguments, or logging. Confirm tooling that acquires
  these values itself uses a private, approved secret source.

The actual owner, not the assistant or operator, uses an approved password
manager to create and store their own distinct password and 160-bit TOTP seed
(32 base32 characters, authenticator defaults 6 digits/30 seconds/SHA-1).
They enroll that seed in their authenticator and take over the private
console to enter the username, password twice, seed and current code. All
prompt responses are hidden. The command displays only a generic failure or
activation success. Wait for the next displayed authenticator code before
first HTTPS sign-in. Verify that sign-in against the exact closed production
service, revoke unnecessary setup access, and keep the intake closed.
Do not reset or replace an existing activated owner with this tool.

The packet is buffered only within the trusted local process and the byte
buffer is cleared; JavaScript strings cannot be guaranteed to be erased from
managed memory. Do not enable process dumps. Do not assume Railway already
provides a suitable host console or inherited protected pipe: confirm both
before owner handoff. This tool is not account recovery. It does not configure
Railway, provide the certificate or credentials, or open any report function.

## Evidence

`verify-enroll-local.sh` requires `BALGH_TEST_PG_HOME` and
`BALGH_TEST_SOURCE_DIR` as in the owner integration test; it creates a
disposable PostgreSQL 16 loopback TLS cluster. It exercises target/pin
validation, owner entry validation, enrollment with exact production
migrations on the fixture, duplicate rejection, MFA, concurrent TOTP replay
prevention, session revocation and preservation of report permissions.
A separate pseudo-terminal check verifies that hidden fixture typing produces
no echoed characters and Ctrl-C cancels. Tests do not provision a live
private database, provide actual credentials, or exercise the Railway
secret-manager launcher. Parent/owner verification remains required.
