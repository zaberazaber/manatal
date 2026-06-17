/**
 * Candidate record stored in a Regional Plane.
 * At least one of `email` or `phone` must be non-null (CHECK constraint).
 */
export interface Candidate {
    id: string;
    accountId: string;
    firstName: string;
    lastName: string;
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
    id: string;
    candidateId: string;
    accountId: string;
    skillId: string;
    createdAt: Date;
}
//# sourceMappingURL=candidate.d.ts.map