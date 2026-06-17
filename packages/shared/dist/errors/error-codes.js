/**
 * Exhaustive enum of all machine-readable error codes returned by the ATS API.
 * Every API error response has the shape: { error_code: ErrorCode, message: string }
 */
export var ErrorCode;
(function (ErrorCode) {
    // Authentication / User identity
    ErrorCode["INVALID_CREDENTIALS"] = "INVALID_CREDENTIALS";
    ErrorCode["DUPLICATE_EMAIL"] = "DUPLICATE_EMAIL";
    ErrorCode["ACCOUNT_LOCKED"] = "ACCOUNT_LOCKED";
    ErrorCode["TOKEN_EXPIRED"] = "TOKEN_EXPIRED";
    ErrorCode["TOKEN_REVOKED"] = "TOKEN_REVOKED";
    ErrorCode["UNAUTHENTICATED"] = "UNAUTHENTICATED";
    ErrorCode["FORBIDDEN"] = "FORBIDDEN";
    // Account management
    ErrorCode["INVALID_REGION"] = "INVALID_REGION";
    ErrorCode["DUPLICATE_ACCOUNT_NAME"] = "DUPLICATE_ACCOUNT_NAME";
    // Invitations
    ErrorCode["INVITATION_EXPIRED"] = "INVITATION_EXPIRED";
    ErrorCode["INVITATION_ALREADY_USED"] = "INVITATION_ALREADY_USED";
    ErrorCode["DUPLICATE_INVITATION"] = "DUPLICATE_INVITATION";
    // Skills catalog
    ErrorCode["DUPLICATE_SKILL_NAME"] = "DUPLICATE_SKILL_NAME";
    ErrorCode["DEACTIVATED_SKILL"] = "DEACTIVATED_SKILL";
    // Candidates
    ErrorCode["DUPLICATE_CANDIDATE_EMAIL"] = "DUPLICATE_CANDIDATE_EMAIL";
    // Pipeline entries & transitions
    ErrorCode["DUPLICATE_PIPELINE_ENTRY"] = "DUPLICATE_PIPELINE_ENTRY";
    ErrorCode["CROSS_ACCOUNT_REFERENCE"] = "CROSS_ACCOUNT_REFERENCE";
    ErrorCode["JOB_CLOSED"] = "JOB_CLOSED";
    ErrorCode["STATUS_NOT_FOUND"] = "STATUS_NOT_FOUND";
    ErrorCode["DUPLICATE_STATUS_NAME"] = "DUPLICATE_STATUS_NAME";
    ErrorCode["LAST_STATUS"] = "LAST_STATUS";
    // Generic / cross-cutting
    ErrorCode["VALIDATION_ERROR"] = "VALIDATION_ERROR";
    ErrorCode["REGION_UNAVAILABLE"] = "REGION_UNAVAILABLE";
    ErrorCode["NOT_FOUND"] = "NOT_FOUND";
})(ErrorCode || (ErrorCode = {}));
//# sourceMappingURL=error-codes.js.map