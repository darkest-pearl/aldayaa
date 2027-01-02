import {withinReservation} from '../../src/lib/assistant-provider.js';
// Comparison accepts only controlled recordings and already minimized decisions.
// No network, key lookup, remote transport or persistence.
import {
  interpretation,
  recordedResponse,
  validateInterpretation,
  reasoningEnvelope,
} from '../../src/lib/manager-reasoning.js';
import { isDeepStrictEqual } from 'node:util';
export const manifest = Object.freeze({
  version: '98.1',
  provider: 'offline',
  model: 'contract-v1',
  liveVersion: null,
  prompt: 'management_review/1',
  schema: 'REVIEW_STATUS/1',
  boundary: 'synthetic aliases E1-E8 and review status only',
  maxInput: 24000,
  maxOutput: 512,
  timeoutMs: 5000,
  currency: 'USD',
  microsPerThousandInput: null,
  microsPerThousandOutput: null,
  authorizedMicros: 0,
  retries: 0,
});
export async function compare({
  input,
  recording,
  signal = AbortSignal.timeout(manifest.timeoutMs),
  candidate,
  human,
}) {
  const baseline = interpretation(input);
  const reserved = Buffer.byteLength(JSON.stringify(reasoningEnvelope(manifest, input, manifest.maxOutput))) + 1024;
  async function assess(fn) {
    try {
      signal.throwIfAborted();
      const result = await fn();
      signal.throwIfAborted();
      return {
        action: result.action,
        grounded: isDeepStrictEqual(result, baseline),
        agrees: human ? isDeepStrictEqual(result, human) : null,
      };
    } catch {
      return { action: null, grounded: false, agrees: human ? false : null };
    }
  }
  const offline = await assess(async () => {
    const usage = recording?.usage;
    if (
      reserved > manifest.maxInput ||
      !withinReservation(usage?.input_tokens, usage?.output_tokens, reserved, manifest.maxOutput)
    )
      throw Error('Budget');
    return recordedResponse(input, recording, signal);
  });
  return {
    baseline: baseline.action,
    baselineAgrees: human ? isDeepStrictEqual(baseline, human) : null,
    offline,
    candidate: candidate === undefined ? null : await assess(() => validateInterpretation(candidate, input)),
    fallback: offline.action ?? baseline.action,
  };
}
