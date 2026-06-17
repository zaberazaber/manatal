/**
 * Supported cloud regions for Account data residency.
 */
export type Region =
  | "us-east-1"
  | "eu-west-1"
  | "ap-southeast-1"
  | "ap-northeast-1"
  | "ap-southeast-2";

export const SUPPORTED_REGIONS: Region[] = [
  "us-east-1",
  "eu-west-1",
  "ap-southeast-1",
  "ap-northeast-1",
  "ap-southeast-2",
];

/**
 * Account-level roles controlling authorization within an Account.
 */
export type AccountRole = "owner" | "admin" | "member";

/**
 * Global (platform-level) roles.
 */
export type GlobalRole = "user" | "administrator";

/**
 * Job Opening lifecycle states.
 */
export type JobLifecycleStatus = "draft" | "open" | "paused" | "closed";

/**
 * Invitation status.
 */
export type InvitationStatus = "pending" | "accepted" | "expired";
