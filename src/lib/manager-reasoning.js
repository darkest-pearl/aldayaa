import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { openAI } from './assistant-provider.js';
import { objectives } from './manager-contract.js';

const explanations = {
  ESCALATE: [
    'Review conflicting departmental evidence before proceeding.',
    '\u0631\u0627\u062c\u0639 \u0623\u062f\u0644\u0629 \u0627\u0644\u0623\u0642\u0633\u0627\u0645 \u0627\u0644\u0645\u062a\u0639\u0627\u0631\u0636\u0629 \u0642\u0628\u0644 \u0627\u0644\u0645\u062a\u0627\u0628\u0639\u0629.',
  ],
  CLARIFY: [
    'Obtain the missing evidence before deciding.',
    '\u0627\u0633\u062a\u0643\u0645\u0644 \u0627\u0644\u0623\u062f\u0644\u0629 \u0627\u0644\u0646\u0627\u0642\u0635\u0629 \u0642\u0628\u0644 \u0627\u062a\u062e\u0627\u0630 \u0627\u0644\u0642\u0631\u0627\u0631.',
  ],
  REVIEW: [
    'Inspect the cited exceptions in the departmental desks.',
    '\u0631\u0627\u062c\u0639 \u0627\u0644\u0627\u0633\u062a\u062b\u0646\u0627\u0621\u0627\u062a \u0627\u0644\u0645\u0634\u0627\u0631 \u0625\u0644\u064a\u0647\u0627 \u0641\u064a \u0635\u0641\u062d\u0627\u062a \u0627\u0644\u0623\u0642\u0633\u0627\u0645.',
  ],
  CHECK: [
    'Confirm the reviewed scope and dates with the responsible staff.',
    '\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u0646\u0637\u0627\u0642 \u0648\u0627\u0644\u062a\u0648\u0627\u0631\u064a\u062e \u0645\u0639 \u0627\u0644\u0641\u0631\u064a\u0642 \u0627\u0644\u0645\u0633\u0624\u0648\u0644.',
  ],
  REFUSE: [
    'This request needs human review.',
    '\u064a\u062a\u0637\u0644\u0628 \u0627\u0644\u0637\u0644\u0628 \u0645\u0631\u0627\u062c\u0639\u0629 \u0628\u0634\u0631\u064a\u0629.',
  ],
};
const statuses = ['MISSING', 'CONFLICT', 'REVIEW', 'CLEAR'];
const ref = z.string().regex(/^E[1-8]$/);
const inputSchema = z.strictObject({
  intent: z.enum(Object.keys(objectives)),
  classification: z.literal('REVIEW_STATUS'),
  evidence: z
    .array(z.strictObject({ ref, status: z.enum(statuses) }))
    .min(1)
    .max(8),
  missing: z.boolean(),
});
const actions = Object.keys(explanations);
const outputSchema = z.strictObject({
  intent: z.enum(Object.keys(objectives)),
  refs: z.array(ref).min(1).max(8),
  action: z.enum(actions),
  uncertain: z.boolean(),
  escalate: z.boolean(),
  en: z.string().max(130),
  ar: z.string().max(130),
});
export function minimize(plan) {
  const refs = new Set(plan.signals.filter((s) => s.refs.length > 1).flatMap((s) => s.refs));
  return inputSchema.parse({
    intent: plan.intent,
    classification: 'REVIEW_STATUS',
    missing: !!plan.missing.length,
    evidence: plan.steps.map(({ id, facts }, i) => ({
      ref: 'E' + (i + 1),
      status: !facts
        ? 'MISSING'
        : refs.has(id)
          ? 'CONFLICT'
          : plan.signals.some((x) => x.refs.includes(id))
            ? 'REVIEW'
            : 'CLEAR',
    })),
  });
}
export function interpretation(input, refuse = false) {
  const { intent, evidence, missing } = inputSchema.parse(input);
  const has = (x) => evidence.some((v) => v.status === x);
  const action = refuse
    ? 'REFUSE'
    : missing || has('MISSING')
      ? 'CLARIFY'
      : has('CONFLICT')
        ? 'ESCALATE'
        : has('REVIEW')
          ? 'REVIEW'
          : 'CHECK';
  const [en, ar] = explanations[action];
  return {
    intent,
    refs: evidence.map((x) => x.ref),
    action,
    en,
    ar,
    uncertain: ['REFUSE', 'CLARIFY', 'ESCALATE'].includes(action),
    escalate: action !== 'CHECK',
  };
}
export function validateInterpretation(raw, input) {
  const result = outputSchema.parse(raw);
  if (!isDeepStrictEqual(result, interpretation(input, result.action === 'REFUSE')))
    throw Error('Unsupported assertion');
  return result;
}
export function reasoningEnvelope(config, raw, max) {
  const input = inputSchema.parse(raw);
  const choice = (values) => ({ type: 'string', enum: values });
  const properties = {
    intent: choice([input.intent]),
    refs: { type: 'array', items: choice(input.evidence.map((x) => x.ref)) },
    action: choice(actions),
    en: choice(Object.values(explanations).map((x) => x[0])),
    ar: choice(Object.values(explanations).map((x) => x[1])),
    uncertain: { type: 'boolean' },
    escalate: { type: 'boolean' },
  };
  return {
    model: config.model,
    store: false,
    max_output_tokens: max,
    instructions:
      'Classify review status only. Cite every supplied alias in order. Missing evidence takes precedence over conflict, then review, then check. Refuse unsupported work. Select matching approved translations. Escalate except CHECK. Mark uncertainty for refusal, conflict or missing evidence.',
    input: JSON.stringify(input),
    text: {
      format: {
        name: 'management_review',
        type: 'json_schema',
        strict: true,
        schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
      },
    },
  };
}
// Offline Responses contract only. No transport parameter and no credential lookup.
export async function recordedResponse(input, recording, signal) {
  const body = JSON.stringify(reasoningEnvelope({ model: 'contract-v1' }, input, 512));
  const result = await openAI(body, signal, async () => new Response(JSON.stringify(recording)), 'offline');
  return validateInterpretation(result.raw, input);
}
export async function reasonFixture(ticket, signal) {
  if (ticket.config.provider !== 'fixture' || ticket.config.model !== 'contract-v1') throw Error('Disabled');
  signal.throwIfAborted();
  await pause(180, null, { signal });
  const raw = interpretation(ticket.prompt);
  return {
    raw,
    input: Math.ceil(Buffer.byteLength(ticket.body) / 4),
    output: Math.ceil(Buffer.byteLength(JSON.stringify(raw)) / 4),
  };
}
