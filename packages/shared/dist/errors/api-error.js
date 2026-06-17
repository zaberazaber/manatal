import { ErrorCode } from "./error-codes.js";
/**
 * Type-safe helper to create an ApiError object.
 */
export function makeApiError(error_code, message) {
    return { error_code, message };
}
/**
 * Application-level error class that carries an ApiError payload.
 * Services throw this; the API Gateway catches and serialises it.
 */
export class AtsError extends Error {
    apiError;
    httpStatus;
    constructor(error_code, message, httpStatus) {
        super(message);
        this.name = "AtsError";
        this.apiError = { error_code, message };
        this.httpStatus = httpStatus;
    }
    toJSON() {
        return this.apiError;
    }
}
// Convenience factories for common error scenarios
export const Errors = {
    unauthenticated: (msg = "Authentication required.") => new AtsError(ErrorCode.UNAUTHENTICATED, msg, 401),
    invalidCredentials: () => new AtsError(ErrorCode.INVALID_CREDENTIALS, "Invalid email or password.", 401),
    forbidden: (msg = "Access denied.") => new AtsError(ErrorCode.FORBIDDEN, msg, 403),
    duplicateEmail: () => new AtsError(ErrorCode.DUPLICATE_EMAIL, "An account with this email address already exists.", 409),
    accountLocked: () => new AtsError(ErrorCode.ACCOUNT_LOCKED, "This account has been temporarily locked due to too many failed login attempts.", 403),
    tokenExpired: () => new AtsError(ErrorCode.TOKEN_EXPIRED, "The token has expired. Please re-authenticate.", 401),
    tokenRevoked: () => new AtsError(ErrorCode.TOKEN_REVOKED, "The token has been revoked. Please re-authenticate.", 401),
    invalidRegion: (region) => new AtsError(ErrorCode.INVALID_REGION, `'${region}' is not a supported region.`, 422),
    duplicateAccountName: (name, region) => new AtsError(ErrorCode.DUPLICATE_ACCOUNT_NAME, `An account named '${name}' already exists in region '${region}'.`, 409),
    invitationExpired: () => new AtsError(ErrorCode.INVITATION_EXPIRED, "This invitation has expired.", 410),
    invitationAlreadyUsed: () => new AtsError(ErrorCode.INVITATION_ALREADY_USED, "This invitation has already been used.", 409),
    duplicateSkillName: (name) => new AtsError(ErrorCode.DUPLICATE_SKILL_NAME, `A skill named '${name}' already exists in the global catalog.`, 409),
    deactivatedSkill: (skillId) => new AtsError(ErrorCode.DEACTIVATED_SKILL, `Skill '${skillId}' is deactivated and cannot be attached to candidates.`, 422),
    duplicateCandidateEmail: (email) => new AtsError(ErrorCode.DUPLICATE_CANDIDATE_EMAIL, `A candidate with email '${email}' already exists in this account.`, 409),
    duplicatePipelineEntry: () => new AtsError(ErrorCode.DUPLICATE_PIPELINE_ENTRY, "This candidate is already in the pipeline for this job opening.", 409),
    crossAccountReference: () => new AtsError(ErrorCode.CROSS_ACCOUNT_REFERENCE, "The candidate and job opening must belong to the same account.", 422),
    jobClosed: (jobId) => new AtsError(ErrorCode.JOB_CLOSED, `Job opening '${jobId}' is closed and not accepting new candidates.`, 422),
    statusNotFound: (statusId) => new AtsError(ErrorCode.STATUS_NOT_FOUND, `Pipeline status '${statusId}' does not exist in this job's pipeline.`, 422),
    duplicateStatusName: (name) => new AtsError(ErrorCode.DUPLICATE_STATUS_NAME, `A status named '${name}' already exists in this pipeline.`, 409),
    lastStatus: () => new AtsError(ErrorCode.LAST_STATUS, "Cannot remove the last remaining status from a pipeline.", 422),
    validationError: (message) => new AtsError(ErrorCode.VALIDATION_ERROR, message, 422),
    regionUnavailable: (region) => new AtsError(ErrorCode.REGION_UNAVAILABLE, `The regional plane for '${region}' is currently unavailable.`, 503),
};
//# sourceMappingURL=api-error.js.map