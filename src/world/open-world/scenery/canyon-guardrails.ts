import { buildCanyonGuardrails } from '../canyon-guardrails.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => ({ group: buildCanyonGuardrails(world) });
