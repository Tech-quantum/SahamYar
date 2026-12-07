import test from 'node:test';
import assert from 'node:assert/strict';
import { ExternalFeedsService } from '../server/externalFeeds';

type TestableService = {
  fetchBundle: () => Promise<never>;
};

test('concurrent getBundle calls share one in-flight request', async () => {
  const service = new ExternalFeedsService();
  const target = service as unknown as TestableService;

  let calls = 0;
  let resolveRequest!: (value: never) => void;

  const pending = new Promise<never>((resolve) => {
    resolveRequest = resolve;
  });

  target.fetchBundle = () => {
    calls += 1;
    return pending;
  };

  const first = service.getBundle();
  const second = service.getBundle();

  assert.equal(calls, 1);

  resolveRequest({} as never);

  const results = await Promise.all([first, second]);
  assert.deepEqual(results[0], results[1]);
  assert.equal(calls, 1);
});

test('getBundle can retry after an in-flight request fails', async () => {
  const service = new ExternalFeedsService();
  const target = service as unknown as TestableService;

  let calls = 0;

  target.fetchBundle = () => {
    calls += 1;
    return Promise.reject(new Error('simulated failure'));
  };

  await assert.rejects(service.getBundle(), /simulated failure/);
  assert.equal(calls, 1);

  target.fetchBundle = () => {
    calls += 1;
    return Promise.resolve({} as never);
  };

  const result = await service.getBundle();

  assert.deepEqual(result, {});
  assert.equal(calls, 2);
});
