# BALGH | بلّغ — Tatweer Track 1: Environment

A bilingual prototype for Al Dhafra water and nature protection. Node 22.13+; SQLite (built-in node:sqlite). No package installation required. Run `npm start`, open http://localhost:3000. `npm test` runs API tests using an isolated temporary database. No official government integration, no trained image AI, no distance-ranked real facilities. Guidance is explicitly rule-based. Original SVG illustrations are not field photos. Reports and self-reported evidence are scoped to an opaque browser cookie; clearing cookies loses access. Do not use for real sensitive data without authentication, retention/deletion controls, moderation, audit and security review. GPS is optional; wildlife coordinates are never displayed publicly. No payments or official report delivery. The site opens official external channels and map search; verify acceptance/hours with providers. No automatic water supply dispatch.

## Railway
Create a NEW project and repository (do not change ATHAR). Node 22 runtime; start `npm start`; attach a persistent volume mounted at `/data`, set `DATA_DIR=/data`, `NODE_ENV=production`, and generate public HTTPS domain. Test `/health`, browser flow, persistence across a redeploy, backups and restore. SQLite requires a single instance sharing its persistent volume; for production multi-instance use PostgreSQL and proper authentication. This archive is not deployed.

## Track alignment
- Coast/islands/mangroves: pollution reports, safe official channels.
- Farms: irrigation and salinity guidance, before/after water readings (equal periods).
- Marine/desert wildlife: reporting, privacy and specialist referral.
- Camping/beach: litter reporting and community ideas.
- Water disruption: official provider referral and approved backup guidance.
- Actionable data: personal dashboard, repeated report areas, exportable before/after evidence.

Pilot: use consenting adults and safe ordinary litter or supervised water measurements; record time to submit, photo before/after, actual weighed litter or comparable metered litres, limitations, and independent confirmation if available. Do not claim harm reduction without field results. No real pilot completed.

## Official sources (checked 2026-12-10)
- EAD contact and Zayed City office: https://www.ead.gov.ae/en/ContactUs
- TAQA Distribution contact/water emergencies: https://www.addc.ae/en-US/home/Pages/ContactUs.aspx
- ADAFSA agricultural sustainability: https://adafsa.gov.ae/en/work/agricultural-sustainability/pages/default.aspx
- ADAFSA contact: https://adafsa.gov.ae/en/contact/Pages/default.aspx
- Tadweer: https://www.tadweer.ae/ and TAMM https://www.tamm.abudhabi/
- UAE agriculture: https://u.ae/information-and-services/environment-and-energy/agriculture

Future: opt-in actual image classification with confidence and human confirmation; verified facility coordinates and distance ranking, maps, privacy-preserving aggregate reporting, official integrations subject to approvals, salinity and backup water pilot. Keep unverified features marked as such.
