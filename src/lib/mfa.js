import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';

export const fingerprint = (value) => createHash('sha256').update(value).digest('hex');
export const newSeed = () => new Secret({ size: 20 }).base32;
function key() {
  const value = process.env.MFA_ENCRYPTION_KEY;
  if (
    !/^[a-f0-9]{64}$/.test(value || '') ||
    new Set(value).size < 10 ||
    [process.env.ADMIN_JWT_SECRET, process.env.RESTAURANT_STAFF_JWT_SECRET, process.env.RATE_LIMIT_SECRET].includes(
      value
    )
  ) {
    throw Error('MFA key unavailable');
  }
  return Buffer.from(value, 'hex');
}
export function seal(seed, id) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(id));
  const body = Buffer.concat([cipher.update(seed), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function unseal(value, id) {
  const data = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString();
}
export function step(seed, token, now) {
  if (!/^\d{6}$/.test(token)) return null;
  const timestamp = now.getTime();
  const delta = new TOTP({ secret: Secret.fromBase32(seed) }).validate({ token, timestamp, window: 1 });
  return delta === null ? null : BigInt(Math.floor(timestamp / 30000) + delta);
}

// Caller locks the account before reading its current replay counter.
export async function challenge(tx, user, token, now) {
  if (!user.mfaCipher) return user.groups.length ? null : user;
  const hash = fingerprint(token || '');
  const backup = user.backupHashes.includes(hash);
  const counter = backup ? null : step(unseal(user.mfaCipher, user.id), token, now);
  if (!backup && (counter === null || (user.mfaStep !== null && counter <= user.mfaStep))) return null;
  if (backup)
    await tx.commercialAudit.create({
      data: { actorId: user.id, subject: user.id, action: 'MFA_RECOVERY', detail: {} },
    });
  return tx.adminUser.update({
    where: { id: user.id },
    data: backup
      ? { backupHashes: user.backupHashes.filter((v) => v !== hash), sessionVersion: { increment: 1 } }
      : { mfaStep: counter },
  });
}
