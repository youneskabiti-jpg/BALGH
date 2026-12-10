# BALGH | بلّغ
**Report. Solve. Prevent. Develop.** · **أبلغ، عالج، احمِ، وطوّر.**

An independent Arabic/English environmental reporting and evidence demo for the Tatweer Hackathon, Track 1: Protecting Al Dhafra’s Water and Nature. It builds on the founder’s submitted BALGH prototype. The pilot focuses on ordinary litter at one approved Liwa campsite.

## Working flows
- Submit a report with a before photo, human-selected type and optional consented geolocation. Add an after photo, view status/history, and decide whether reviewers may access the record. Owner closure is explicitly self-reported; verified closure requires a separate reviewer and audit entry.
- Consult rules-based guidance, suggested priority and official contacts. Find help by issue type; where sourced coordinates exist, optional device location shows straight-line distance, not travel time. The public recycling record is for **empty plastic bottles only** and its current operation should be confirmed before visiting.
- Use the field card to record comparable counts and net collection weight, print a draft or transfer it into a report without publishing it. The water calculator compares equivalent meter periods and labels projections. Public demo aggregates omit exact GPS, identities and pictures.
- Propose and opt in to publish ideas, cast one vote per browser, and register demo volunteer interest. Verified actions can create green points; no payments, government integrations, rewards of monetary value, or official messages.
- Responsive bilingual installable PWA; private/API responses are never cached by the service worker. Includes licensed Al Dhafra photos with attribution at `/photo-credits.html`.

## Run and test
```sh
npm ci
npm test
node tests/ui-integration.mjs
npm start
```
Node 22.13+; local loopback SQLite. Production requires an independent PostgreSQL database and configured HTTPS origin. See [deployment, private networking and recovery](docs/DEPLOYMENT.md). Configure reviewer/admin only through private service variables. No default credentials are shipped.

## Important limits
The public build stores **synthetic demo records only**. Saving here does not notify an authority. Automatic AI image classification is not connected; image validation is not classification and severity/solutions are drawing on explicit rules. Live routing/notifications, full provider-management CRM, challenge administration, certificates and complete multi-browser/real-device acceptance are not implied. No real harm reduction has been measured. See [pilot protocol](docs/PILOT.md), [submission plan](SUBMISSION-PLAN.txt), and [test scope](TEST-RESULTS.txt).
