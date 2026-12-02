import { describe, expect, test } from 'bun:test';
import {
  HOUR_MS,
  DAY_MS,
  blockedNotices,
  burnRate,
  chartEvents,
  historyPoint,
  project,
  routeShares,
  usualProfile,
  windowDefs,
  windowStats,
  withoutSnapBacks,
  type PoolAccount,
  type WindowReading,
} from '@/features/quota/pool/model';

const NOW = Date.UTC(2026, 10, 17, 12, 0);

const fiveHour = (used: number, resetsAt: number | null = NOW + 2 * HOUR_MS): WindowReading => ({
  id: 'five-hour',
  label: '5-hour',
  usedPercent: used,
  resetsAt,
  windowMs: 5 * HOUR_MS,
  scope: 'all',
});

const sevenDay = (used: number, resetsAt: number | null = NOW + 3 * DAY_MS): WindowReading => ({
  id: 'seven-day',
  label: '7-day',
  usedPercent: used,
  resetsAt,
  windowMs: 7 * DAY_MS,
  scope: 'all',
});

const fable = (used: number): WindowReading => ({
  id: 'seven-day-fable',
  label: '7-day Fable',
  usedPercent: used,
  resetsAt: NOW + 4 * DAY_MS,
  windowMs: 7 * DAY_MS,
  scope: 'model',
});

const account = (key: string, samples: PoolAccount['samples']): PoolAccount => ({
  key,
  label: key,
  priority: 0,
  routing: { routed: true, weight: 1 },
  samples,
});

const routedRate = (rate: number) => ({ routed: () => rate, own: () => 0 });

describe('quota pool model', () => {
  test('orders account-wide windows before model windows, shortest first', () => {
    const defs = windowDefs([
      account('A', [{ at: NOW, windows: [fable(10), sevenDay(5), fiveHour(1)] }]),
    ]);
    expect(defs.map((def) => def.id)).toEqual(['five-hour', 'seven-day', 'seven-day-fable']);
  });

  test('orders grouped windows by group order, then shortest window first', () => {
    const grouped = (
      id: string,
      group: string,
      order: number,
      windowMs: number
    ): WindowReading => ({
      id,
      label: id,
      usedPercent: 0,
      resetsAt: null,
      windowMs,
      scope: { group, order },
    });
    const defs = windowDefs([
      account('AG', [
        {
          at: NOW,
          windows: [
            grouped('3p-weekly', '3p-', 2, 7 * DAY_MS),
            grouped('3p-5h', '3p-', 2, 5 * HOUR_MS),
            grouped('gemini-argon-wtu-weekly', 'gemini-argon-', 1, 7 * DAY_MS),
            grouped('gemini-weekly', 'gemini-', 0, 7 * DAY_MS),
            grouped('gemini-5h', 'gemini-', 0, 5 * HOUR_MS),
          ],
        },
      ]),
    ]);
    expect(defs.map((def) => def.id)).toEqual([
      'gemini-5h',
      'gemini-weekly',
      'gemini-argon-wtu-weekly',
      '3p-5h',
      '3p-weekly',
    ]);
  });

  test('drops a window no account reports in its latest sample', () => {
    const defs = windowDefs([
      account('A', [
        { at: NOW - DAY_MS, windows: [fiveHour(10), fable(20)] },
        { at: NOW, windows: [fiveHour(12)] },
      ]),
      account('B', [{ at: NOW, windows: [sevenDay(5)] }]),
    ]);
    expect(defs.map((def) => def.id)).toEqual(['five-hour', 'seven-day']);
  });

  test('an exhausted 7-day window blocks the shorter and model windows, not itself', () => {
    const a = account('A', [{ at: NOW, windows: [fiveHour(20), sevenDay(100), fable(30)] }]);
    const defs = windowDefs([a]);
    const [five, seven, fab] = defs.map((def) => historyPoint(a, def, defs, NOW, 3));
    expect(five?.blockedBy).toBe('seven-day');
    expect(fab?.blockedBy).toBe('seven-day');
    expect(seven?.blockedBy).toBeNull();
  });

  test('the pool is a plain sum of the accounts that are not blocked', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(20), sevenDay(100)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(40), sevenDay(10)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0));
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.current).toBe(60);
    expect(stats.total).toBe(100);
  });

  test('an account without a window stays out of that window pool', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(0), sevenDay(0), fable(30)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(0), sevenDay(0)] }]),
    ];
    const defs = windowDefs(accounts);
    const fableDef = defs.find((def) => def.id === 'seven-day-fable');
    if (!fableDef) throw new Error('no Fable window');
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: HOUR_MS });
    const stats = windowStats(accounts, fableDef, projection, 0);
    expect(stats.current).toBe(70);
    expect(stats.total).toBe(100);
  });

  test('a blocked account comes back when its long window resets', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(20), sevenDay(100, NOW + 6 * HOUR_MS)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0));
    const [notice] = blockedNotices(accounts, defs, projection);
    expect(notice).toEqual({ key: 'A', blockedBy: 'seven-day', until: NOW + 6 * HOUR_MS });
  });

  test('burn rate counts only rises, not resets', () => {
    const a = account('A', [
      { at: NOW - 3 * HOUR_MS, windows: [fiveHour(10)] },
      { at: NOW - 2 * HOUR_MS, windows: [fiveHour(40)] },
      { at: NOW - HOUR_MS, windows: [fiveHour(0)] },
      { at: NOW, windows: [fiveHour(30)] },
    ]);
    expect(burnRate(a, 'five-hour', NOW, 3)).toBe(20);
  });

  test('a one-poll dip that snaps back to the same reset reads as the reading before it', () => {
    const samples = withoutSnapBacks([
      { at: NOW - 15 * 60_000, windows: [fiveHour(22), sevenDay(40)] },
      { at: NOW - 10 * 60_000, windows: [fiveHour(0, NOW + 7 * DAY_MS), sevenDay(40)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(22.3), sevenDay(0, NOW + 7 * DAY_MS)] },
      { at: NOW, windows: [fiveHour(22.3), sevenDay(40)] },
    ]);
    expect(samples.map((sample) => sample.windows.map((window) => window.usedPercent))).toEqual([
      [22, 40],
      [22, 40],
      [22.3, 40],
      [22.3, 40],
    ]);
    expect(samples[1].windows[0].resetsAt).toBe(NOW + 2 * HOUR_MS);
    expect(burnRate(account('A', samples), 'five-hour', NOW, 1)).toBeCloseTo(0.3);
  });

  test('back-to-back dips that return to the same reset read as the reading before them', () => {
    const samples = withoutSnapBacks([
      { at: NOW - 15 * 60_000, windows: [fiveHour(22)] },
      { at: NOW - 10 * 60_000, windows: [fiveHour(0, NOW - 10 * 60_000 + 7 * DAY_MS)] },
      { at: NOW - 9.5 * 60_000, windows: [fiveHour(0, NOW - 9.5 * 60_000 + 7 * DAY_MS)] },
      { at: NOW, windows: [fiveHour(22.3)] },
    ]);
    expect(samples.map((sample) => sample.windows[0].usedPercent)).toEqual([22, 22, 22, 22.3]);
  });

  test('a snap-back right after a real reset from a higher peak is still caught', () => {
    const newReset = NOW + 5 * HOUR_MS;
    const samples = withoutSnapBacks([
      { at: NOW - 20 * 60_000, windows: [fiveHour(40)] },
      { at: NOW - 15 * 60_000, windows: [fiveHour(22, newReset)] },
      { at: NOW - 10 * 60_000, windows: [fiveHour(0, NOW + 7 * DAY_MS)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(22.3, newReset)] },
      { at: NOW, windows: [fiveHour(25, newReset)] },
    ]);
    expect(samples.map((sample) => sample.windows[0].usedPercent)).toEqual([40, 22, 22, 22.3, 25]);
  });

  test('a dip that comes back within half a point still counts as a snap-back', () => {
    const samples = withoutSnapBacks([
      { at: NOW - 10 * 60_000, windows: [fiveHour(22)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(0, NOW + 7 * DAY_MS)] },
      { at: NOW, windows: [fiveHour(21.8)] },
    ]);
    expect(samples.map((sample) => sample.windows[0].usedPercent)).toEqual([22, 22, 21.8]);
  });

  test('a dip inside a dip reads as the outer steady reading', () => {
    const middle = NOW + DAY_MS;
    const samples = withoutSnapBacks([
      { at: NOW - 20 * 60_000, windows: [fiveHour(30)] },
      { at: NOW - 15 * 60_000, windows: [fiveHour(10, middle)] },
      { at: NOW - 10 * 60_000, windows: [fiveHour(0, NOW + 7 * DAY_MS)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(10, middle)] },
      { at: NOW, windows: [fiveHour(30)] },
    ]);
    expect(samples.map((sample) => sample.windows[0].usedPercent)).toEqual([30, 30, 30, 30, 30]);
  });

  test('a dip within half a point, or on the latest reading, stays', () => {
    const withinSlack = [
      { at: NOW - 10 * 60_000, windows: [fiveHour(22)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(21.8, NOW + 7 * DAY_MS)] },
      { at: NOW, windows: [fiveHour(22)] },
    ];
    const latest = [
      { at: NOW - 5 * 60_000, windows: [fiveHour(22)] },
      { at: NOW, windows: [fiveHour(0, NOW + 7 * DAY_MS)] },
    ];
    expect(withoutSnapBacks(withinSlack)).toEqual(withinSlack);
    expect(withoutSnapBacks(latest)).toEqual(latest);
  });

  test('a real reset stays, even when usage climbs back in the new cycle', () => {
    const newReset = NOW + 5 * HOUR_MS;
    const samples = [
      { at: NOW - 15 * 60_000, windows: [fiveHour(40), sevenDay(5)] },
      { at: NOW - 10 * 60_000, windows: [fiveHour(0, newReset), sevenDay(0, NOW + 7 * DAY_MS)] },
      { at: NOW - 5 * 60_000, windows: [fiveHour(1, newReset), sevenDay(6, NOW + 7 * DAY_MS)] },
    ];
    expect(withoutSnapBacks(samples)).toEqual(samples);
  });

  test('a dip stays when a reset time is unknown', () => {
    const samples = [
      { at: NOW - 6 * HOUR_MS, windows: [fiveHour(5, null)] },
      { at: NOW - 5 * HOUR_MS, windows: [fiveHour(0, null)] },
      { at: NOW, windows: [fiveHour(20, null)] },
    ];
    expect(withoutSnapBacks(samples)).toEqual(samples);
  });

  test('projection drains the open accounts equally and finds the empty times', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(50, null)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(80, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(20), { horizon: 12 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 20);
    expect(stats.firstEmpty?.key).toBe('B');
    expect(stats.firstEmpty?.at).toBe(NOW + 2 * HOUR_MS);
    expect(stats.poolEmptyAt).toBe(NOW + 3.5 * HOUR_MS);
  });

  test('an account that is already empty is the first empty, now', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(100, null)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(40, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.firstEmpty).toEqual({ key: 'A', at: NOW });
    expect(stats.poolEmptyAt).toBeNull();
  });

  test('routing skips a blocked account, so the others take its share', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(0, null), sevenDay(100, null)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(0, null), sevenDay(0, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(10), { horizon: 2 * HOUR_MS });
    const remainingAt2h = (key: string) =>
      projection.accounts.get(key)?.get('five-hour')?.at(-1)?.remaining;
    expect(remainingAt2h('A')).toBe(100);
    expect(remainingAt2h('B')).toBeCloseTo(80, 5);
  });

  test('projection splits traffic by the routing strategy', () => {
    const routed = (key: string, weight: number, priority = 0): PoolAccount => ({
      ...account(key, [{ at: NOW, windows: [fiveHour(0, null)] }]),
      routing: { routed: true, weight },
      priority,
    });
    const accounts = [routed('B', 3), routed('A', 1)];
    const defs = windowDefs(accounts);
    const spentAt1h = (strategy: 'round-robin' | 'weighted-round-robin' | 'fill-first') => {
      const projection = project(accounts, defs, NOW, routedRate(8), {
        strategy,
        horizon: HOUR_MS,
      });
      return accounts.map(
        (entry) =>
          100 - (projection.accounts.get(entry.key)?.get('five-hour')?.at(-1)?.remaining ?? 0)
      );
    };
    expect(spentAt1h('round-robin')).toEqual([4, 4]);
    expect(spentAt1h('weighted-round-robin')).toEqual([6, 2]);
    expect(spentAt1h('fill-first')).toEqual([0, 8]);
  });

  test('projection never sends traffic to a quota-only account', () => {
    const accounts = [
      account('ROUTED', [{ at: NOW, windows: [fiveHour(0, null)] }]),
      {
        ...account('QUOTA_ONLY', [{ at: NOW, windows: [fiveHour(0, null)] }]),
        routing: { routed: false },
      },
    ];
    const projection = project(accounts, windowDefs(accounts), NOW, routedRate(8), {
      horizon: HOUR_MS,
    });
    const remainingAt1h = (key: string) =>
      projection.accounts.get(key)?.get('five-hour')?.at(-1)?.remaining;
    expect(remainingAt1h('ROUTED')).toBeCloseTo(92, 5);
    expect(remainingAt1h('QUOTA_ONLY')).toBe(100);
  });

  test('an exhausted antigravity weekly bucket only blocks its own group', () => {
    const bucket = (id: string, group: string, windowMs: number, used: number): WindowReading => ({
      id,
      label: id,
      usedPercent: used,
      resetsAt: NOW + windowMs,
      windowMs,
      scope: { group, order: 0 },
    });
    const accounts = [
      account('AG', [
        {
          at: NOW,
          windows: [
            bucket('gemini-weekly', 'gemini-', 7 * DAY_MS, 100),
            bucket('gemini-5h', 'gemini-', 5 * HOUR_MS, 10),
            bucket('3p-5h', '3p-', 5 * HOUR_MS, 10),
          ],
        },
      ]),
      account('AG2', [
        {
          at: NOW,
          windows: [
            bucket('gemini-weekly', 'gemini-', 7 * DAY_MS, 10),
            bucket('gemini-5h', 'gemini-', 5 * HOUR_MS, 10),
            bucket('3p-5h', '3p-', 5 * HOUR_MS, 10),
          ],
        },
      ]),
    ];
    const projection = project(accounts, windowDefs(accounts), NOW, routedRate(10), {
      horizon: HOUR_MS,
    });
    const blockedBy = (key: string, id: string) =>
      projection.accounts.get(key)?.get(id)?.[0]?.blockedBy;
    const remainingAt1h = (key: string, id: string) =>
      projection.accounts.get(key)?.get(id)?.at(-1)?.remaining;
    expect(blockedBy('AG', 'gemini-5h')).toBe('gemini-weekly');
    expect(blockedBy('AG', '3p-5h')).toBeNull();
    expect(remainingAt1h('AG', 'gemini-5h')).toBe(90);
    expect(remainingAt1h('AG2', 'gemini-5h')).toBeCloseTo(80, 5);
    expect(remainingAt1h('AG', '3p-5h')).toBeCloseTo(85, 5);
    expect(remainingAt1h('AG2', '3p-5h')).toBeCloseTo(85, 5);
  });

  test('weighted routing gives nothing to an account weighted zero', () => {
    const shares = routeShares('weighted-round-robin', [
      { key: 'A', priority: 0, weight: 0 },
      { key: 'B', priority: 0, weight: 2 },
    ]);
    expect([...shares]).toEqual([['B', 1]]);
  });

  test('weighted routing skips a priority tier where every account is weighted zero', () => {
    const shares = routeShares('weighted-round-robin', [
      { key: 'A', priority: 1, weight: 0 },
      { key: 'B', priority: 0, weight: 1 },
    ]);
    expect([...shares]).toEqual([['B', 1]]);
  });

  test('only the highest ready priority tier serves, and the next takes over when it empties', () => {
    const accounts = [
      {
        ...account('HIGH', [{ at: NOW, windows: [fiveHour(90, null)] }]),
        priority: 1,
      },
      account('LOW', [{ at: NOW, windows: [fiveHour(0, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(10), {
      strategy: 'round-robin',
      horizon: 2 * HOUR_MS,
    });
    const remainingAt = (key: string, hours: number) =>
      projection.accounts.get(key)?.get('five-hour')?.[hours * 6]?.remaining;
    expect(remainingAt('LOW', 1)).toBeCloseTo(100, 5);
    expect(remainingAt('HIGH', 1)).toBeCloseTo(0, 5);
    expect(remainingAt('LOW', 2)).toBeCloseTo(90, 5);
  });

  test('traffic past an emptying account spills to the next ready account in the same step', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(95, null)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(0, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(60), {
      strategy: 'fill-first',
      horizon: 10 * 60 * 1000,
    });
    const remaining = (key: string) =>
      projection.accounts.get(key)?.get('five-hour')?.at(-1)?.remaining;
    expect(remaining('A')).toBeCloseTo(0, 5);
    expect(remaining('B')).toBeCloseTo(95, 5);
  });

  test('a scheduled reset shows as the next reset with its gain', () => {
    const accounts = [account('A', [{ at: NOW, windows: [fiveHour(60, NOW + HOUR_MS)] }])];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toEqual({ at: NOW + HOUR_MS, gain: 60 });
  });

  test('a small reset on a barely used account still shows as the next reset', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(2, NOW + 65 * 60_000)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(0, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toEqual({ at: NOW + 65 * 60_000, gain: 2 });
  });

  test('a reset past the projection gains what the projection ends on', () => {
    const accounts = [account('A', [{ at: NOW, windows: [fiveHour(80, NOW + 20 * DAY_MS)] }])];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toEqual({ at: NOW + 20 * DAY_MS, gain: 80 });
  });

  test('a reset past the projection gains nothing while a longer window blocks the account', () => {
    const accounts = [
      account('A', [
        { at: NOW, windows: [fiveHour(80, NOW + 20 * DAY_MS), sevenDay(90, NOW + 3 * DAY_MS)] },
      ]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(20), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toEqual({ at: NOW + 20 * DAY_MS, gain: 0 });
  });

  test('the next reset gain counts only the accounts that reset then', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(50, NOW + 61 * 60_000)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(70, NOW + 66 * 60_000)] }]),
      account('C', [
        { at: NOW, windows: [fiveHour(40, NOW + 61 * 60_000), sevenDay(100, NOW + HOUR_MS)] },
      ]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toEqual({ at: NOW + 61 * 60_000, gain: 50 });
  });

  test('the next reset ignores blocked accounts and needs a reset time', () => {
    const accounts = [
      account('A', [{ at: NOW, windows: [fiveHour(50, NOW + HOUR_MS), sevenDay(100, null)] }]),
      account('B', [{ at: NOW, windows: [fiveHour(0, null), sevenDay(0, null)] }]),
    ];
    const defs = windowDefs(accounts);
    const projection = project(accounts, defs, NOW, routedRate(0), { horizon: 4 * HOUR_MS });
    const stats = windowStats(accounts, defs[0], projection, 0);
    expect(stats.nextReset).toBeNull();
  });

  test('the usual pattern needs a day of history', () => {
    const young = [
      account('A', [
        { at: NOW - HOUR_MS, windows: [fiveHour(0)] },
        { at: NOW, windows: [fiveHour(10)] },
      ]),
    ];
    expect(usualProfile(young, 'five-hour', NOW)).toBeNull();
    const learned = [
      account('A', [
        { at: NOW - 2 * DAY_MS, windows: [fiveHour(0)] },
        { at: NOW - 2 * DAY_MS + HOUR_MS, windows: [fiveHour(20)] },
        { at: NOW, windows: [fiveHour(20)] },
      ]),
    ];
    const profile = usualProfile(learned, 'five-hour', NOW);
    expect(profile?.reduce((sum, value) => sum + value, 0)).toBeCloseTo(10, 5);
  });

  test('chart events name accounts that become blocked and come back', () => {
    const times = [NOW, NOW + HOUR_MS, NOW + 2 * HOUR_MS];
    const events = chartEvents(times, [
      {
        key: 'A',
        label: 'TA',
        points: [
          { remaining: 50, blockedBy: null, drain: 0 },
          { remaining: 50, blockedBy: 'seven-day', drain: 0 },
          { remaining: 90, blockedBy: null, drain: 0 },
        ],
      },
    ]);
    expect(events).toEqual([
      { at: NOW + HOUR_MS, gain: 0, blocked: ['TA'], back: [] },
      { at: NOW + 2 * HOUR_MS, gain: 90, blocked: [], back: ['TA'] },
    ]);
  });
});
