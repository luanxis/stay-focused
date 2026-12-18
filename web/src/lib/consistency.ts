import type { FocusSessionRecord } from './storage';

/** Local-timezone day key (`YYYY-MM-DD`): days are attributed by the local
 * calendar date on which a session ended, matching the weekly chart. */
export function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export interface MonthDay {
  key: string;
  date: Date;
  totalSeconds: number;
  completed: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface Streaks {
  current: number;
  longest: number;
  activeDays: number;
}

export interface GoalProgress {
  percent: number;
  met: boolean;
  remainingSeconds: number;
}

interface DayTotals {
  totalSeconds: number;
  completed: number;
}

function dailyTotals(
  sessions: readonly FocusSessionRecord[],
): Map<string, DayTotals> {
  const totals = new Map<string, DayTotals>();
  for (const session of sessions) {
    const ended = new Date(session.endedAt);
    if (Number.isNaN(ended.getTime())) continue;
    const key = localDayKey(ended);
    const entry = totals.get(key) ?? { totalSeconds: 0, completed: 0 };
    entry.totalSeconds += session.actualSeconds;
    if (session.completed) entry.completed += 1;
    totals.set(key, entry);
  }
  return totals;
}

/** Every day of the local calendar month containing `now`. */
export function buildMonthDays(
  sessions: readonly FocusSessionRecord[],
  now: Date = new Date(),
): MonthDay[] {
  const totals = dailyTotals(sessions);
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayKey = localDayKey(now);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return Array.from({ length: daysInMonth }, (_, index) => {
    const date = new Date(year, month, index + 1);
    const key = localDayKey(date);
    const entry = totals.get(key);
    return {
      key,
      date,
      totalSeconds: entry?.totalSeconds ?? 0,
      completed: entry?.completed ?? 0,
      isToday: key === todayKey,
      isFuture: key > todayKey,
    };
  });
}

/**
 * Streaks over the full session history (not just the displayed month, so a
 * streak survives month boundaries). A streak day needs at least one
 * completed session; the current streak is not broken by a today with no
 * completion yet — it counts through yesterday.
 */
export function computeStreaksFromSessions(
  sessions: readonly FocusSessionRecord[],
  now: Date = new Date(),
): Streaks {
  const active = new Set<string>();
  for (const session of sessions) {
    if (!session.completed) continue;
    const ended = new Date(session.endedAt);
    if (Number.isNaN(ended.getTime())) continue;
    active.add(localDayKey(ended));
  }

  const sorted = [...active].sort();
  let longest = 0;
  let run = 0;
  let previous: Date | null = null;
  for (const key of sorted) {
    const date = parseDayKey(key);
    if (previous) {
      const expected = new Date(previous);
      expected.setDate(previous.getDate() + 1);
      run = localDayKey(expected) === key ? run + 1 : 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    previous = date;
  }

  const cursor = new Date(now);
  cursor.setHours(0, 0, 0, 0);
  if (!active.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let current = 0;
  while (active.has(localDayKey(cursor))) {
    current += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { current, longest, activeDays: active.size };
}

/** Heat level 0–4 by fraction of the daily goal reached that day. */
export function heatLevel(totalSeconds: number, dailyGoalMinutes: number): number {
  if (totalSeconds <= 0) return 0;
  const goalSeconds = Math.max(1, dailyGoalMinutes * 60);
  const ratio = totalSeconds / goalSeconds;
  if (ratio < 0.25) return 1;
  if (ratio < 0.5) return 2;
  if (ratio < 1) return 3;
  return 4;
}

export function goalProgress(
  totalSeconds: number,
  dailyGoalMinutes: number,
): GoalProgress {
  const goalSeconds = Math.max(1, dailyGoalMinutes * 60);
  return {
    percent: Math.min(100, Math.round((totalSeconds / goalSeconds) * 100)),
    met: totalSeconds >= goalSeconds,
    remainingSeconds: Math.max(0, goalSeconds - totalSeconds),
  };
}
