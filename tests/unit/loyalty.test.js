const {
  calculatePointsEarned,
  calculateRedemption,
  determineLoyaltyTier,
  generateV2Code,
} = require('../../src/utils/loyalty');

describe('FreshMart V2 Loyalty & Code Helpers', () => {
  test('calculatePointsEarned awards 1 point per 1,000 RWF spent', () => {
    expect(calculatePointsEarned(0)).toBe(0);
    expect(calculatePointsEarned(999)).toBe(0);
    expect(calculatePointsEarned(1000)).toBe(1);
    expect(calculatePointsEarned(14500)).toBe(14);
  });

  test('calculateRedemption caps discount by customer balance and subtotal', () => {
    expect(calculateRedemption(50, 100, 2000)).toEqual({
      pointsUsed: 50,
      discountAmount: 500,
    });
    expect(calculateRedemption(500, 120, 5000)).toEqual({
      pointsUsed: 120,
      discountAmount: 1200,
    });
    expect(calculateRedemption(500, 500, 1000)).toEqual({
      pointsUsed: 100,
      discountAmount: 1000,
    });
  });

  test('determineLoyaltyTier classifies Bronze, Silver, and Gold correctly', () => {
    expect(determineLoyaltyTier(50000)).toBe('Bronze');
    expect(determineLoyaltyTier(120000)).toBe('Silver');
    expect(determineLoyaltyTier(350000)).toBe('Gold');
  });

  test('generateV2Code produces V2-prefixed reference identifiers', () => {
    const code = generateV2Code('rcp');
    expect(code.startsWith('V2-RCP-')).toBe(true);
  });
});
