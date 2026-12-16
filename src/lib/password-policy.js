export const MIN_PASSWORD_CHARACTERS = 12;
export const PASSWORD_GUIDANCE = 'Use at least 12 characters and at most 72 UTF-8 bytes. Some characters use multiple bytes.';

// Only for setting credentials. Preserve the exact input, including spaces.
export function validNewPassword(value) {
  return typeof value === 'string' && value.length <= 72 &&
    !/[\uD800-\uDFFF]/u.test(value) &&
    Array.from(value).length >= MIN_PASSWORD_CHARACTERS &&
    new TextEncoder().encode(value).byteLength <= 72;
}
