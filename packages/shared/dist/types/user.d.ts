import type { GlobalRole } from "./common.js";
/**
 * Global User identity record (stored in Global Store).
 */
export interface User {
    id: string;
    email: string;
    passwordHash: string;
    displayName: string;
    globalRole: GlobalRole;
    createdAt: Date;
    updatedAt: Date;
}
/**
 * Public-facing User representation (no sensitive fields).
 */
export interface UserPublic {
    id: string;
    email: string;
    displayName: string;
    globalRole: GlobalRole;
    createdAt: Date;
    updatedAt: Date;
}
//# sourceMappingURL=user.d.ts.map