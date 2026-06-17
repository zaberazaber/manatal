/**
 * Globally-shared competency tag. Stored in Global Store; replicated read-only to regions.
 */
export interface Skill {
    id: string;
    name: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}
//# sourceMappingURL=skill.d.ts.map