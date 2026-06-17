/**
 * Globally-shared competency tag. Stored in Global Store; replicated read-only to regions.
 */
export interface Skill {
  id: string; // UUID
  name: string; // 1–100 chars, globally unique (case-insensitive)
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
