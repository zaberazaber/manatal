import type { InvitationStatus } from "./common.js";
/**
 * Invitation record stored in Global Store.
 * The raw token is never stored; only its hash is persisted.
 */
export interface Invitation {
    id: string;
    accountId: string;
    inviteeEmail: string;
    /** SHA-256 hash of the 256-bit random token. */
    tokenHash: string;
    status: InvitationStatus;
    expiresAt: Date;
    createdAt: Date;
}
//# sourceMappingURL=invitation.d.ts.map