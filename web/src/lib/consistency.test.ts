import { describe, expect, it } from 'vitest';
import {
  buildMonthDays,
  computeStreaksFromSessions,
  goalProgress,
  heatLevel,
  localDayKey,
} from './consistency';
import type { FocusSessionRecord } from './storage';

// Local noon on the given calendar day: localDayKey must attribute the
// session to that same local day in any runner timezone.
function onDay(year: number, monthIndex: number, day: number): string {
  return new Date(year, monthIndex, day, 12, 0, 0).toISOString();
}

let seq = 0;
function session(
  endedAt: string,
  actualSeconds: number,
  completed: boolean,
): FocusSessionRecord {
  seq += 1;
  return {
    id: `s${seq}`,
    intention: 'test',
    plannedSeconds: actualSeconds,
    actualSeconds,
    startedAt: endedAt,
    endedAt,
    completed,
    distractions: 0,
    note: '',
    subjectId: null,
    subjectLabel: null,
    pendingSync: false,
  };
}

describe('localDayKey', () => {
  it('pads month and day', () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDayKey(new Date(2026, 11, 25))).toBe('2026-12-25');
  });
});

describe('buildMonthDays', () => {
  const now = new Date(2024, 1, 15, 12); // Feb 2024 (leap year)

  it('returns every day of the month, flagging today and future days', () => {
    const days = buildMonthDays([], now);
    expect(days).toHaveLength(29);
    expect(days[14].key).toBe('2024-02-15');
    expect(days[14].isToday).toBe(true);
    expect(days[13].isFuture).toBe(false);
    expect(days[15].isFuture).toBe(true);
    expect(days.every((d) => d.totalSeconds === 0 && d.completed === 0)).toBe(true);
  });

  it('sums actual seconds for the day but counts only completions', () => {
    const sessions = [
      session(onDay(2024, 1, 10), 1500, true),
      session(onDay(2024, 1, 10), 600, false),
      session(onDay(2024, 1, 10), 900, true),
      session('not-a-date', 9999, true),
    ];
    const day = buildMonthDays(sessions, now).find((d) => d.key === '2024-02-10');
    expect(day?.totalSeconds).toBe(3000);
    expect(day?.completed).toBe(2);
  });
});

describe('computeStreaksFromSessions', () => {
  it('is zero with no completed sessions', () => {
    expect(computeStreaksFromSessions([], new Date(2026, 0, 10))).toEqual({
      current: 0,
      longest: 0,
      activeDays: 0,
    });
    const incomplete = [session(onDay(2026, 0, 9), 600, false)];
    expect(computeStreaksFromSessions(incomplete, new Date(2026, 0, 10)).activeDays).toBe(0);
  });

  it('counts a streak across a month boundary', () => {
    const sessions = [
      session(onDay(2026, 0, 30), 1500, true),
      session(onDay(2026, 0, 31), 1500, true),
      session(onDay(2026, 1, 1), 1500, true),
    ];
    const streaks = computeStreaksFromSessions(sessions, new Date(2026, 1, 1, 18));
    expect(streaks).toEqual({ current: 3, longest: 3, activeDays: 3 });
  });

  it('does not break the current streak when today has no completion yet', () => {
    const sessions = [
      session(onDay(2026, 0, 8), 1500, true),
      session(onDay(2026, 0, 9), 1500, true),
    ];
    // "Now" is Jan 10 with nothing completed today: streak counts to Jan 9.
    expect(computeStreaksFromSessions(sessions, new Date(2026, 0, 10, 9)).current).toBe(2);
  });

  it('tracks longest independently from a broken current streak', () => {
    const sessions = [
      session(onDay(2026, 0, 1), 1500, true),
      session(onDay(2026, 0, 2), 1500, true),
      session(onDay(2026, 0, 3), 1500, true),
      session(onDay(2026, 0, 10), 1500, true),
      session(onDay(2026, 0, 11), 1500, true),
    ];
    const streaks = computeStreaksFromSessions(sessions, new Date(2026, 0, 11, 20));
    expect(streaks.current).toBe(2);
    expect(streaks.longest).toBe(3);
    expect(streaks.activeDays).toBe(5);
  });
});

describe('heatLevel / goalProgress', () => {
  const goal = 60; // minutes

  it('maps fractions of the goal to levels 0-4 at the boundaries', () => {
    expect(heatLevel(0, goal)).toBe(0);
    expect(heatLevel(60, goal)).toBe(1); // < 25% of goal
    expect(heatLevel(15 * 60, goal)).toBe(2); // exactly 25%
    expect(heatLevel(30 * 60, goal)).toBe(3); // exactly 50%
    expect(heatLevel(60 * 60, goal)).toBe(4); // goal met
    expect(heatLevel(120 * 60, goal)).toBe(4);
  });

  it('reports percent (capped), met, and remaining seconds', () => {
    expect(goalProgress(30 * 60, goal)).toEqual({
      percent: 50,
      met: false,
      remainingSeconds: 1800,
    });
    expect(goalProgress(90 * 60, goal)).toEqual({
      percent: 100,
      met: true,
      remainingSeconds: 0,
    });
    expect(goalProgress(0, goal).percent).toBe(0);
  });
});
