/**
 * Pure domain calculation helpers for FreshMart V2 POS & Loyalty.
 */

const POINTS_PER_RWF = 1000; // 1 loyalty point per 1,000 RWF spent
const RWF_PER_POINT = 10; // 1 point = 10 RWF discount on redemption

/**
 * Calculates loyalty points earned from the final cash/card/momo amount paid.
 * @param {number} amountPaid
 * @returns {number}
 */
function calculatePointsEarned(amountPaid) {
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    return 0;
  }
  return Math.floor(amountPaid / POINTS_PER_RWF);
}

/**
 * Calculates discount in RWF and effective points redeemed, capped by subtotal and balance.
 * @param {number} requestedPoints
 * @param {number} availablePoints
 * @param {number} subtotal
 * @returns {{ pointsUsed: number, discountAmount: number }}
 */
function calculateRedemption(requestedPoints, availablePoints, subtotal) {
  const safeRequested = Math.max(0, Math.floor(Number(requestedPoints) || 0));
  const safeAvailable = Math.max(0, Math.floor(Number(availablePoints) || 0));
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);

  const maxPointsForSubtotal = Math.floor(safeSubtotal / RWF_PER_POINT);
  const pointsUsed = Math.min(safeRequested, safeAvailable, maxPointsForSubtotal);
  const discountAmount = Number((pointsUsed * RWF_PER_POINT).toFixed(2));

  return { pointsUsed, discountAmount };
}

/**
 * Determines customer loyalty tier based on cumulative spend in RWF.
 * @param {number} totalSpent
 * @returns {'Bronze' | 'Silver' | 'Gold'}
 */
function determineLoyaltyTier(totalSpent) {
  if (totalSpent >= 350000) return 'Gold';
  if (totalSpent >= 120000) return 'Silver';
  return 'Bronze';
}

/**
 * Generates a unique V2-prefixed reference code (e.g., V2-RCP-..., V2-PO-...).
 * @param {string} kind
 * @returns {string}
 */
function generateV2Code(kind) {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `V2-${kind.toUpperCase()}-${stamp}-${rand}`;
}

module.exports = {
  POINTS_PER_RWF,
  RWF_PER_POINT,
  calculatePointsEarned,
  calculateRedemption,
  determineLoyaltyTier,
  generateV2Code,
};
