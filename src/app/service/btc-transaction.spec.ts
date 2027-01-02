import { describe, expect, it } from 'vitest';
import { getBitcoinFeeOptions } from './btc-transaction';

describe('getBitcoinFeeOptions', () => {
  it('maps five fee targets to slow, medium, and fast confirmation speeds', () => {
    const options = getBitcoinFeeOptions({
      5: 2,
      1: 10,
      3: 4,
      2: 7,
      4: 3,
    });

    expect(options).toEqual([
      { priority: 'slow', target: 5, feeRate: 2 },
      { priority: 'medium', target: 3, feeRate: 4 },
      { priority: 'fast', target: 1, feeRate: 10 },
    ]);
  });

  it('ignores invalid targets and fee rates', () => {
    const options = getBitcoinFeeOptions({
      6: 1,
      3: 3,
      1: 8,
      0: 12,
      invalid: 5,
      2: 0,
    });

    expect(options.map(({ target }) => target)).toEqual([6, 3, 1]);
  });
});
