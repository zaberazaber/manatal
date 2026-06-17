/**
 * Candidates module — re-exports all handlers and validation helpers.
 */

export {
  createCandidateHandler,
  validateName,
  validateEmail,
  validatePhone,
  validateCandidateContact,
} from "./create-candidate.js";

export { listCandidatesHandler } from "./list-candidates.js";
export { getCandidateHandler } from "./get-candidate.js";
export { updateCandidateHandler } from "./update-candidate.js";
export {
  attachSkillHandler,
  setSkillValidator,
  resetSkillValidator,
  type SkillValidator,
} from "./attach-skill.js";
export { removeSkillHandler } from "./remove-skill.js";
