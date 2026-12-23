import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { __testing__ as bootstrapTesting } from '../src/services/bootstrap.ts';
import { consumeServerAnomalies, hasTemporalBaselineSnapshot } from '../src/services/temporal-baseline.ts';

describe('temporal baseline snapshot', () => {
  afterEach(() => {
    bootstrapTesting.resetBootstrapForTests();
  });

  it('treats a computed snapshot with an omitted empty anomaly list as available', () => {
    bootstrapTesting.seedHydrationCacheForTests({
      temporalAnomalies: {
        trackedTypes: ['news', 'satellite_fires'],
        computedAt: '2026-12-22T20:40:46.681Z',
      },
    });
    const result = consumeServerAnomalies();
    assert.deepEqual(result.anomalies, []);
    assert.deepEqual(result.trackedTypes, ['news', 'satellite_fires']);
    assert.equal(hasTemporalBaselineSnapshot(), true);
  });

  it('keeps the baseline unavailable when computedAt is missing', () => {
    bootstrapTesting.seedHydrationCacheForTests({
      temporalAnomalies: { trackedTypes: ['news'] },
    });
    consumeServerAnomalies();
    assert.equal(hasTemporalBaselineSnapshot(), false);
  });
});
