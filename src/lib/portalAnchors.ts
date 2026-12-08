// PORTAL-RECON (t_70306450, Flux ruling 4): portal-recorded anchors are
// canonical until a live MCP read contradicts them. Before this slice the
// rp-signature default (rp_e87d44dbb7b76d91) had drifted from the portal
// record, and the app_id literal was copied across #27 deep-link goldens.
// Single source of truth: EVERY consumer imports from here — no literals.
// NOTE: the World MCP transport was CLOSED for this cycle (2-strike; no
// key-format guessing), so these values are pinned from the portal record,
// not a live read. Contradiction protocol: docs/adr/ADR-0010.
// PORTAL-MIGRATE (owner ruling 2026-11-24 + 2026-12-08 Portal verification
// audit): personal-account app_e691f66620f3537878f639160a0e31f7 was DELETED
// and RETIRED. Canonical live portal anchor in FluxNimbusAi team
// (team_30b103c1037c89eaedee7bd7687550b5 / valorcorp@agentmail.to custody) is:
//   app_id: app_d3f03e8bce15b7c4580069bf4ea882c2 (submitted, awaiting_review)
//   rp_id:  rp_4fbd445435612f67
//   active signer (rotated 2026-11-26): see bridge/PORTAL_VERIFICATION_PACKET.md.
export const PORTAL_RP_ID = 'rp_4fbd445435612f67';
export const PORTAL_APP_ID: `app_${string}` =
  'app_d3f03e8bce15b7c4580069bf4ea882c2';
