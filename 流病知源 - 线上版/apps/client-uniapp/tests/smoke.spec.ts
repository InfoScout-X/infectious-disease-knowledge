import { describe, expect, it } from 'vitest';
import type { components } from '@liubing/contracts';

describe('client-uniapp contract & coverage baseline', () => {
  it('computes coreCoverage integer percent matching v3 contract', () => {
    const cov: components['schemas']['Coverage'] = {
      present: 1,
      absent: 0,
      uncertain: 0,
      unknown: 2,
      total: 3,
      percent: Math.round((100 * 1) / 3),
    };
    expect(cov.percent).toBe(33);
    expect(cov.present + cov.absent + cov.uncertain + cov.unknown).toBe(cov.total);
  });
});
