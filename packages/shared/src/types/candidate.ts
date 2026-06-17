/**
 * Candidate record stored in a Regional Plane.
 * At least one of `email` or `phone` must be non-null (CHECK constraint).
 */
export interface Candidate {
  id: string; // UUID
  accountId: string; // tenant scope
  firstName: string; // 1–100 chars
  lastName: string; // 1–100 chars
  /** RFC 5322 email address. Unique within Account when not null. */
  email: string | null;
  /** E.164 phone number. */
  phone: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** userId of the last updater. */
  updatedBy: string;
}

/**
 * Association between a Candidate and an active Skill from the global catalog.
 */
export interface CandidateSkill {
  id: string; // UUID
  candidateId: string;
  accountId: string;
  skillId: string; // references global skills catalog
  createdAt: Date;
}
