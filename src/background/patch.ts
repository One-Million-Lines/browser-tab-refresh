import type { JobPatch } from '../shared/messages';

/** Whitelists the fields an UPDATE_JOB patch may change. */
export function sanitizeJobPatch(patch: JobPatch): JobPatch {
  const out: JobPatch = {};
  if (patch.name !== undefined) out.name = patch.name;
  if (patch.schedule !== undefined) out.schedule = patch.schedule;
  if (patch.refresh !== undefined) out.refresh = patch.refresh;
  if (patch.interaction !== undefined) out.interaction = patch.interaction;
  if (patch.monitor !== undefined) out.monitor = patch.monitor;
  if (patch.actions !== undefined) out.actions = patch.actions;
  if (patch.targetPolicy !== undefined) out.targetPolicy = patch.targetPolicy;
  return out;
}
