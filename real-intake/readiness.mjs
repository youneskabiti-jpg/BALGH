// balgh-real-readiness.mjs — pure launch policy; not wired into production.
export function readBalghReportMode(env, readiness = {}) {
  const mode = env.BALGH_REPORT_MODE ?? "demo";
  if (mode === "demo") return Object.freeze({mode, enabled:false, blockers:[]});
  if (mode !== "real") return Object.freeze({mode:"blocked", enabled:false, blockers:["invalid_mode"]});
  const blockers = [];
  if (env.BALGH_ADMIN_STAGING === "1" || env.BALGH_ADMIN_STAGING === "true" || env.BALGH_ADMIN_EXPIRES_AT) blockers.push("temporary_admin_environment");
  if (readiness.privateRealStore !== true || readiness.separateFromDemo !== true) blockers.push("isolated_real_storage");
  if (readiness.ownerEnrollment !== true || readiness.mfaVerified !== true || readiness.reviewerScopesVerified !== true) blockers.push("reviewer_access");
  if (readiness.trackingSecretVerified !== true || readiness.mediaPolicyVerified !== true) blockers.push("reporter_privacy");
  if (readiness.retentionAndDeletionVerified !== true || readiness.noticeApproved !== true) blockers.push("data_lifecycle");
  if (readiness.isolatedRestoreVerified !== true) blockers.push("recovery_proof");
  if (readiness.mobileEndToEndVerified !== true) blockers.push("mobile_release_proof");
  if (readiness.externalRoutingDisabled !== true) blockers.push("no_unapproved_routing");
  if (blockers.length) return Object.freeze({mode:"blocked", enabled:false, blockers:Object.freeze(blockers)});
  return Object.freeze({mode:"real", enabled:true, blockers:[]});
}
