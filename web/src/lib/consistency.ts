import type { FocusSessionRecord } from './storage';

/** Local-timezone day key (`YYYY-MM-DD`): days are attributed by the local
 * calendar date on which a session ended, matching the weekly chart. */
export function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface DayFocus {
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
    const key = localDayKey(new Date(session.endedAt));
    const entry = totals.get(key) ?? { totalSeconds: 0, completed: 0 };
    entry.totalSeconds += session.actualSeconds;
    if (session.completed) entry.completed += 1;
    totals.set(key, entry);
  }
  return totals;
}

/**
 * Trailing `weeks` calendar weeks (Sunday-aligned columns, like a GitHub
 * contribution graph), ending with the current week. Days after `now` are
 * included as future placeholders so the grid stays rectangular.
 */
export function buildHeatmapDays(
  sessions: readonly FocusSessionRecord[],
  now: Date = new Date(),
  weeks = 26,
): DayFocus[] {
  const totals = dailyTotals(sessions);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayKey = localDayKey(today);

  const start = new Date(today);
  start.setDate(today.getDate() - today.getDay() - (weeks - 1) * 7);

  const days: DayFocus[] = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = localDayKey(date);
    const entry = totals.get(key);
    days.push({
      key,
      date,
      totalSeconds: entry?.totalSeconds ?? 0,
      completed: entry?.completed ?? 0,
      isToday: key === todayKey,
      isFuture: key > todayKey,
    });
  }
  return days;
}

/**
 * A streak day needs at least one completed session. The current streak is
 * not broken by a today with no completion yet: it counts through yesterday.
 */
export function computeStreaks(days: readonly DayFocus[]): Streaks {
  let longest = 0;
  let run = 0;
  let activeDays = 0;
  for (const day of days) {
    if (day.completed > 0) {
      activeDays += 1;
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }

  let index = days.length - 1;
  while (index >= 0 && days[index].isFuture) index -= 1;
  if (index >= 0 && days[index].isToday && days[index].completed === 0) {
    index -= 1;
  }
  let current = 0;
  while (index >= 0 && days[index].completed > 0) {
    current += 1;
    index -= 1;
  }
  return { current, longest, activeDays };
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
