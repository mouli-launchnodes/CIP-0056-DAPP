// Canonical template ID registry for all DAML contracts.
// Single source of truth — both JSON API and gRPC clients import from here.
//
// DAML_PACKAGE_ID: the package hash from `daml build`. Changes on every
// contract recompilation. Set via env var so deploys don't require a rebuild.
//
// DAML_LEGACY_PACKAGE_ID: previous package hash for backward-compatible
// queries (e.g. after a contract upgrade). Optional — omit to skip legacy.
//
// When upgrading to Canton v2 / Ledger API v2, the template ID format stays
// the same ("<packageId>:<moduleName>:<entityName>"). Only the proto files
// and gRPC service paths change — no edits needed here.

const PACKAGE_ID =
  process.env.DAML_PACKAGE_ID ||
  'f6d47f278fd0607b820da0c45858fac1ffd54ca8db0d5e93ae98d39c4fbc66d2';

const LEGACY_PACKAGE_ID =
  process.env.DAML_LEGACY_PACKAGE_ID ||
  '57a1a4e4e80c9b17935e018f09c875201226ed474d3e9abe76c27d0184db4356';

const MODULE = 'CIP0056Token';

// Current template IDs — used for creates and primary queries
export const TEMPLATE_IDS = {
  TokenMetadata:     `${PACKAGE_ID}:${MODULE}:TokenMetadata`,
  TokenHolding:      `${PACKAGE_ID}:${MODULE}:TokenHolding`,
  TransferProposal:  `${PACKAGE_ID}:${MODULE}:TransferProposal`,
  MintRequest:       `${PACKAGE_ID}:${MODULE}:MintRequest`,
  PartyRegistration: `${PACKAGE_ID}:${MODULE}:PartyRegistration`,
} as const;

// Legacy template IDs — used for backward-compatible queries only
export const LEGACY_TEMPLATE_IDS = {
  TokenMetadata:     `${LEGACY_PACKAGE_ID}:${MODULE}:TokenMetadata`,
  TokenHolding:      `${LEGACY_PACKAGE_ID}:${MODULE}:TokenHolding`,
  TransferProposal:  `${LEGACY_PACKAGE_ID}:${MODULE}:TransferProposal`,
  MintRequest:       `${LEGACY_PACKAGE_ID}:${MODULE}:MintRequest`,
  PartyRegistration: `${LEGACY_PACKAGE_ID}:${MODULE}:PartyRegistration`,
} as const;

// Convenience: all template names
export type TemplateName = keyof typeof TEMPLATE_IDS;

// Helper: get both current + legacy IDs for a template (useful for queries)
export function getAllTemplateIds(name: TemplateName): [string, string] {
  return [TEMPLATE_IDS[name], LEGACY_TEMPLATE_IDS[name]];
}

// Helper: get the package ID (useful for gRPC Identifier construction)
export function getPackageId(): string {
  return PACKAGE_ID;
}

export function getLegacyPackageId(): string {
  return LEGACY_PACKAGE_ID;
}
