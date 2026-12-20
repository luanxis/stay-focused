import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  elapsedSeconds,
  loadLastSyncAt,
  loadSessions,
  loadSettings,
} from './storage';
import type { ActiveTimer } from './storage';

const SESSIONS_KEY = 'sf.sessions.v1';
const SETTINGS_KEY = 'sf.settings.v1';
const LAST_SYNC_KEY = 'sf.lastSyncAt.v1';

class FakeStorage {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  get length(): number {
    return this.map.size;
  }
}

let store: FakeStorage;

beforeEach(() => {
  store = new FakeStorage();
  vi.stubGlobal('localStorage', store);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function timer(overrides: Partial<ActiveTimer> = {}): ActiveTimer {
  return {
    durationSeconds: 1500,
    intention: 'smoke',
    distractions: 0,
    segmentStartedAtEpoch: 1_000_000,
    elapsedBeforePauseSeconds: 0,
    status: 'running',
    createdAtEpoch: 1_000_000,
    ...overrides,
  };
}

describe('elapsedSeconds', () => {
  it('adds the running segment to the accumulated time', () => {
    const t = timer({
      segmentStartedAtEpoch: 1_000_000,
      elapsedBeforePauseSeconds: 5,
    });
    expect(elapsedSeconds(t, 1_010_000)).toBe(15);
  });

  it('ignores the segment while paused', () => {
    const t = timer({
      status: 'paused',
      segmentStartedAtEpoch: 1_000_000,
      elapsedBeforePauseSeconds: 42,
    });
    expect(elapsedSeconds(t, 9_999_999)).toBe(42);
  });

  it('clamps to durationSeconds', () => {
    const t = timer({
      durationSeconds: 100,
      segmentStartedAtEpoch: 1_000_000,
      elapsedBeforePauseSeconds: 95,
    });
    expect(elapsedSeconds(t, 1_010_000)).toBe(100);
  });

  it('treats a negative segment as zero (clock moved backwards)', () => {
    const t = timer({
      segmentStartedAtEpoch: 2_000_000,
      elapsedBeforePauseSeconds: 7,
    });
    expect(elapsedSeconds(t, 1_000_000)).toBe(7);
  });
});

describe('loadSettings', () => {
  it('returns the defaults when nothing is stored', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('returns the defaults for invalid JSON', () => {
    store.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps dailyGoalMinutes to 5–1440 and rounds it', () => {
    store.setItem(SETTINGS_KEY, JSON.stringify({ dailyGoalMinutes: 1 }));
    expect(loadSettings().dailyGoalMinutes).toBe(5);

    store.setItem(SETTINGS_KEY, JSON.stringify({ dailyGoalMinutes: 99999 }));
    expect(loadSettings().dailyGoalMinutes).toBe(1440);

    store.setItem(SETTINGS_KEY, JSON.stringify({ dailyGoalMinutes: 30.6 }));
    expect(loadSettings().dailyGoalMinutes).toBe(31);
  });

  it('falls back to 60 when dailyGoalMinutes is not a finite number', () => {
    store.setItem(SETTINGS_KEY, JSON.stringify({ dailyGoalMinutes: 'abc' }));
    expect(loadSettings().dailyGoalMinutes).toBe(60);

    store.setItem(SETTINGS_KEY, JSON.stringify({ dailyGoalMinutes: null }));
    expect(loadSettings().dailyGoalMinutes).toBe(60);
  });

  it('merges stored values over the defaults', () => {
    store.setItem(
      SETTINGS_KEY,
      JSON.stringify({ sound: false, dailyGoalMinutes: 45 }),
    );
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false, dailyGoalMinutes: 45 });
  });

  it('drops the legacy breakMinutes key', () => {
    store.setItem(
      SETTINGS_KEY,
      JSON.stringify({ breakMinutes: 5, dailyGoalMinutes: 45 }),
    );
    const settings = loadSettings();
    expect(settings).not.toHaveProperty('breakMinutes');
    expect(settings.dailyGoalMinutes).toBe(45);
  });
});

describe('loadSessions', () => {
  it('returns [] when nothing is stored or the JSON is not an array', () => {
    expect(loadSessions()).toEqual([]);
    store.setItem(SESSIONS_KEY, '{"id":"x"}');
    expect(loadSessions()).toEqual([]);
    store.setItem(SESSIONS_KEY, 'broken');
    expect(loadSessions()).toEqual([]);
  });

  it('filters out entries without a string id', () => {
    store.setItem(
      SESSIONS_KEY,
      JSON.stringify([
        { id: 'a', intention: 'first' },
        { intention: 'missing id' },
        { id: 42 },
        null,
        'string',
        { id: 'b', intention: 'second' },
      ]),
    );
    const sessions = loadSessions();
    expect(sessions.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('defaults subjectId/subjectLabel to null and preserves stored ones', () => {
    store.setItem(
      SESSIONS_KEY,
      JSON.stringify([
        { id: 'a', intention: 'no subject' },
        { id: 'b', subjectId: 'sub-1', subjectLabel: 'Math' },
      ]),
    );
    const [a, b] = loadSessions();
    expect(a.subjectId).toBeNull();
    expect(a.subjectLabel).toBeNull();
    expect(a.intention).toBe('no subject');
    expect(b.subjectId).toBe('sub-1');
    expect(b.subjectLabel).toBe('Math');
  });
});

describe('loadLastSyncAt', () => {
  it('returns null when unset or invalid', () => {
    expect(loadLastSyncAt()).toBeNull();
    store.setItem(LAST_SYNC_KEY, 'abc');
    expect(loadLastSyncAt()).toBeNull();
    store.setItem(LAST_SYNC_KEY, '0');
    expect(loadLastSyncAt()).toBeNull();
    store.setItem(LAST_SYNC_KEY, '-10');
    expect(loadLastSyncAt()).toBeNull();
  });

  it('parses a stored epoch in milliseconds', () => {
    store.setItem(LAST_SYNC_KEY, '1700000000000');
    expect(loadLastSyncAt()).toBe(1_700_000_000_000);
  });
});
