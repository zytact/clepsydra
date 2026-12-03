import { afterEach, describe, expect, test } from 'bun:test';
import { antigravityCliUsageApi } from '@/services/api/antigravityCliUsage';
import { apiClient } from '@/services/api/client';

const originalGet = apiClient.get;
const groups = [{ displayName: 'Gemini Models', buckets: [] }];

function respondWith(body: unknown) {
  const urls: string[] = [];
  apiClient.get = (async (url: string) => {
    urls.push(url);
    return body;
  }) as typeof originalGet;
  return urls;
}

afterEach(() => {
  apiClient.get = originalGet;
});

describe('antigravityCliUsageApi', () => {
  test('reads the agy usage endpoint', async () => {
    const urls = respondWith({ groups, fetched_at: '2026-12-03T06:00:00Z' });
    expect(await antigravityCliUsageApi.get()).toEqual({
      groups,
      fetched_at: '2026-12-03T06:00:00Z',
    });
    expect(urls).toEqual(['/antigravity-cli/usage']);
  });

  test('turns an unusable body into an empty payload', async () => {
    for (const body of [null, '', 'not json', [groups]]) {
      respondWith(body);
      expect(await antigravityCliUsageApi.get()).toEqual({});
    }
  });
});
