import { randomBytes } from 'node:crypto';

// Demo tracking and cancellation treat references as bearer credentials.
export function generateReference() {
  return 'AD-' + randomBytes(16).toString('hex').toUpperCase();
}

export function generateReservationReference() {
  return 'AD-R-' + randomBytes(16).toString('hex').toUpperCase();
}

export function generatePurchaseRequestReference() {
  return 'AD-PR-' + randomBytes(16).toString('hex').toUpperCase();
}
