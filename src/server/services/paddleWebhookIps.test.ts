import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkPaddleWebhookIp,
  clearPaddleIpCacheForTest,
  ipInCidrs,
  parsePaddleIpsResponse,
} from './paddleWebhookIps.ts';

const BODY = { data: { ipv4_cidrs: ['34.237.3.244/32', '10.0.0.0/8', 'bad', '1.2.3.4/40'] } };

function fakeFetch(body: unknown, ok = true) {
  const calls: string[] = [];
  const impl = (async (url: string) => {
    calls.push(String(url));
    return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

test('parsePaddleIpsResponse keeps only valid IPv4 CIDRs from data.ipv4_cidrs', () => {
  assert.deepEqual(parsePaddleIpsResponse(BODY), ['34.237.3.244/32', '10.0.0.0/8']);
  assert.deepEqual(parsePaddleIpsResponse({}), []);
});

test('ipInCidrs matches /32 exactly and wider ranges, including IPv4-mapped IPv6', () => {
  const cidrs = ['34.237.3.244/32', '10.0.0.0/8'];
  assert.equal(ipInCidrs('34.237.3.244', cidrs), true);
  assert.equal(ipInCidrs('::ffff:34.237.3.244', cidrs), true);
  assert.equal(ipInCidrs('34.237.3.245', cidrs), false);
  assert.equal(ipInCidrs('10.200.1.1', cidrs), true);
  assert.equal(ipInCidrs('2001:db8::1', cidrs), false);
  assert.equal(ipInCidrs('unknown', cidrs), false);
});

test('checkPaddleWebhookIp reads the live list from api.paddle.com/ips and caches it', async () => {
  clearPaddleIpCacheForTest();
  const { impl, calls } = fakeFetch(BODY);
  assert.equal(await checkPaddleWebhookIp('production', '34.237.3.244', impl), 'allowed');
  assert.equal(await checkPaddleWebhookIp('production', '8.8.8.8', impl), 'denied');
  assert.deepEqual(calls, ['https://api.paddle.com/ips']);
});

test('checkPaddleWebhookIp uses the sandbox endpoint for sandbox', async () => {
  clearPaddleIpCacheForTest();
  const { impl, calls } = fakeFetch(BODY);
  await checkPaddleWebhookIp('sandbox', '34.237.3.244', impl);
  assert.deepEqual(calls, ['https://sandbox-api.paddle.com/ips']);
});

test('checkPaddleWebhookIp refuses (unavailable) when the list was never read', async () => {
  clearPaddleIpCacheForTest();
  const { impl } = fakeFetch({}, false);
  const origError = console.error;
  console.error = () => {};
  try {
    assert.equal(await checkPaddleWebhookIp('production', '34.237.3.244', impl), 'unavailable');
  } finally {
    console.error = origError;
  }
});
