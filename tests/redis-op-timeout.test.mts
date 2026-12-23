import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { REDIS_OP_TIMEOUT_MS, redisOpTimeoutMs } from '../server/_shared/redis.ts';

const originalTimeout = process.env.REDIS_OP_TIMEOUT_MS;

afterEach(() => {
  if (originalTimeout === undefined) delete process.env.REDIS_OP_TIMEOUT_MS;
  else process.env.REDIS_OP_TIMEOUT_MS = originalTimeout;
});

test('Upstash keeps the same-datacenter Redis GET budget', () => {
  delete process.env.REDIS_OP_TIMEOUT_MS;
  assert.equal(redisOpTimeoutMs('https://example.upstash.io'), REDIS_OP_TIMEOUT_MS);
  assert.equal(redisOpTimeoutMs('https://current-frog-258614.upstash.io'), REDIS_OP_TIMEOUT_MS);
});

test('a remote Redis REST proxy gets a longer GET budget', () => {
  delete process.env.REDIS_OP_TIMEOUT_MS;
  assert.equal(redisOpTimeoutMs('https://penoptes-redis-rest-production.up.railway.app'), 5_000);
  assert.ok(redisOpTimeoutMs('https://penoptes-redis-rest-production.up.railway.app') > REDIS_OP_TIMEOUT_MS);
});

test('REDIS_OP_TIMEOUT_MS overrides the host default', () => {
  process.env.REDIS_OP_TIMEOUT_MS = '8000';
  assert.equal(redisOpTimeoutMs('https://penoptes-redis-rest-production.up.railway.app'), 8_000);
  assert.equal(redisOpTimeoutMs('https://example.upstash.io'), 8_000);
});
