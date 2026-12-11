// Private real-intake staging component. This directory is not imported by the current public app.
import {createHash, randomBytes} from "node:crypto";

const CATEGORY = new Set(["water","coast","farm","wildlife","camp","roads","supply","other","unspecified"]);
const PUBLIC_REF = /^BLG-[0-9A-F]{24}$/;
const TRACKING_CODE = /^[0-9a-f]{64}$/;
const VALID_STATUS = new Set(["open","in_review","resolved","rejected"]);
const FIELDS = new Set(["category","description","consent","noticeVersion"]);
const LOOKUP = "SELECT public_ref, status, created_at, updated_at FROM balgh_private.reports WHERE public_ref=$1 AND token_digest=$2 AND expires_at>now()";
const INSERT = "INSERT INTO balgh_private.reports (public_ref, token_digest, category, description, notice_version) VALUES ($1,$2,$3,$4,$5) RETURNING public_ref, status, created_at, updated_at";
const tokenHash = (token) => createHash("sha256").update("balgh-private-track-v1\0").update(token).digest("hex");

export class IntakeError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
function validate(input, noticeVersion) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(k => !FIELDS.has(k))) throw new IntakeError(400,"unsupported_fields");
  if (input.consent !== true || input.noticeVersion !== noticeVersion) throw new IntakeError(400,"explicit_current_consent_required");
  const category = input.category ?? "unspecified";
  if (!CATEGORY.has(category)) throw new IntakeError(400,"invalid_category");
  if (input.description !== undefined && (typeof input.description !== "string" || input.description.length > 800)) throw new IntakeError(400,"invalid_description");
  return {category, description:(input.description ?? "").normalize("NFC").trim()};
}
function publicStatus(row) {
  if (!row || !PUBLIC_REF.test(row.public_ref) || !VALID_STATUS.has(row.status)) throw new Error("Invalid private-store result");
  return {
    reference:row.public_ref, status:row.status,
    createdAt:new Date(row.created_at).toISOString(),
    updatedAt:new Date(row.updated_at).toISOString()
  };
}
export function createPrivateIntake({store, expectedDbName, noticeVersion}) {
  if (typeof store?.query !== "function" || !/^balgh_real_[a-z0-9_]{1,32}$/.test(expectedDbName ?? "") || !/^[a-zA-Z0-9._-]{1,40}$/.test(noticeVersion ?? "")) throw new Error("Private intake needs a separate named store and approved notice version");
  const check = async () => {
    const q = await store.query("SELECT current_database() AS db",[]);
    if (q.rows[0]?.db !== expectedDbName) throw new Error("Private intake refused a mismatched database");
  };
  return Object.freeze({
    async submit(input) {
      const v = validate(input, noticeVersion);
      await check();
      const reference = "BLG-" + randomBytes(12).toString("hex").toUpperCase();
      const trackingCode = randomBytes(32).toString("hex");
      const q = await store.query(INSERT,[reference,tokenHash(trackingCode),v.category,v.description,noticeVersion]);
      return {...publicStatus(q.rows[0]),trackingCode};
    },
    async track(reference, trackingCode) {
      if (typeof reference !== "string" || typeof trackingCode !== "string" || !PUBLIC_REF.test(reference) || !TRACKING_CODE.test(trackingCode)) return null;
      await check();
      const q = await store.query(LOOKUP,[reference,tokenHash(trackingCode)]);
      return q.rows[0] ? publicStatus(q.rows[0]) : null;
    }
  });
}
