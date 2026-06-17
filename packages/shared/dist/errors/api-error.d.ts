import { ErrorCode } from "./error-codes.js";
/**
 * Structured API error response body.
 * Every error returned by the ATS API has this exact shape.
 *
 * HTTP: 400 → validation / bad request
 *       401 → UNAUTHENTICATED
 *       403 → FORBIDDEN (or insufficient role)
 *       409 → duplicate resource
 *       410 → INVITATION_EXPIRED
 *       422 → business-rule validation failure
 *       503 → REGION_UNAVAILABLE
 */
export interface ApiError {
    error_code: ErrorCode;
    message: string;
}
/**
 * Type-safe helper to create an ApiError object.
 */
export declare function makeApiError(error_code: ErrorCode, message: string): ApiError;
/**
 * Application-level error class that carries an ApiError payload.
 * Services throw this; the API Gateway catches and serialises it.
 */
export declare class AtsError extends Error {
    readonly apiError: ApiError;
    readonly httpStatus: number;
    constructor(error_code: ErrorCode, message: string, httpStatus: number);
    toJSON(): ApiError;
}
export declare const Errors: {
    unauthenticated: (msg?: string) => AtsError;
    invalidCredentials: () => AtsError;
    forbidden: (msg?: string) => AtsError;
    duplicateEmail: () => AtsError;
    accountLocked: () => AtsError;
    tokenExpired: () => AtsError;
    tokenRevoked: () => AtsError;
    invalidRegion: (region: string) => AtsError;
    duplicateAccountName: (name: string, region: string) => AtsError;
    invitationExpired: () => AtsError;
    invitationAlreadyUsed: () => AtsError;
    duplicateSkillName: (name: string) => AtsError;
    deactivatedSkill: (skillId: string) => AtsError;
    duplicateCandidateEmail: (email: string) => AtsError;
    duplicatePipelineEntry: () => AtsError;
    crossAccountReference: () => AtsError;
    jobClosed: (jobId: string) => AtsError;
    statusNotFound: (statusId: string) => AtsError;
    duplicateStatusName: (name: string) => AtsError;
    lastStatus: () => AtsError;
    validationError: (message: string) => AtsError;
    regionUnavailable: (region: string) => AtsError;
};
//# sourceMappingURL=api-error.d.ts.map