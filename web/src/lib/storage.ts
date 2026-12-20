export interface FocusSessionRecord {
  id: string;
  intention: string;
  plannedSeconds: number;
  actualSeconds: number;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  distractions: number;
  note: string;
  subjectId: string | null;
  subjectLabel: string | null;
  /** true while not yet confirmed by the server. */
  pendingSync: boolean;
}

export interface ActiveTimer {
  /** Absent on timers saved before breaks existed: treated as 'focus'. */
  phase?: 'focus' | 'break';
  durationSeconds: number;
  /** Planned focus length, carried through a break into the next setup. */
  focusDurationSeconds?: number;
  /** Snapshot of the configured break length; 0/absent disables the break. */
  breakDurationSeconds?: number;
  intention: string;
  distractions: number;
  /** Epoch ms when the current segment (running) or pause began. */
  segmentStartedAtEpoch: number;
  /** Segundos acumulados antes do segmento atual. */
  elapsedBeforePauseSeconds: number;
  status: 'running' | 'paused';
  /** Last local mutation time (epoch ms); absent on legacy timers. */
  updatedAtEpoch?: number;
  subjectId?: string | null;
  subjectLabel?: string | null;
  /** Epoch ms when the session started (includes pauses). */
  createdAtEpoch: number;
}

import type { AmbienceKind } from './ambience';

export interface Settings {
  sound: boolean;
  cleanScreen: boolean;
  ambience: AmbienceKind;
  ambienceVolume: number;
  breaksEnabled: boolean;
  keepScreenAwake: boolean;
  dailyGoalMinutes: number;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  cleanScreen: false,
  ambience: 'off',
  ambienceVolume: 0.5,
  breaksEnabled: true,
  keepScreenAwake: false,
  dailyGoalMinutes: 60,
};

const SESSIONS_KEY = 'sf.sessions.v1';
const ACTIVE_KEY = 'sf.activeTimer.v1';
const SETTINGS_KEY = 'sf.settings.v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSessions(): FocusSessionRecord[] {
  const parsed = readJson<unknown>(SESSIONS_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (s): s is FocusSessionRecord =>
        typeof s === 'object' && s !== null && typeof s.id === 'string',
    )
    .map((s) => ({
      ...s,
      subjectId: s.subjectId ?? null,
      subjectLabel: s.subjectLabel ?? null,
    }));
}

export function saveSessions(sessions: FocusSessionRecord[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Quota full or private mode: the session lives on in this tab's memory.
  }
}

export function loadActiveTimer(): ActiveTimer | null {
  const parsed = readJson<unknown>(ACTIVE_KEY, null);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    typeof (parsed as ActiveTimer).durationSeconds === 'number'
  ) {
    return parsed as ActiveTimer;
  }
  return null;
}

export function saveActiveTimer(timer: ActiveTimer | null): void {
  if (timer) localStorage.setItem(ACTIVE_KEY, JSON.stringify(timer));
  else localStorage.removeItem(ACTIVE_KEY);
}

export function loadSettings(): Settings {
  const stored = readJson<Partial<Settings>>(SETTINGS_KEY, {});
  // Drop the legacy fixed breakMinutes setting from older stored settings.
  const { breakMinutes: _legacyBreakMinutes, ...rest } = stored as Partial<Settings> & {
    breakMinutes?: number;
  };
  void _legacyBreakMinutes;
  const merged = { ...DEFAULT_SETTINGS, ...rest };
  const goal = merged.dailyGoalMinutes;
  merged.dailyGoalMinutes =
    typeof goal === 'number' && Number.isFinite(goal)
      ? Math.min(1440, Math.max(5, Math.round(goal)))
      : DEFAULT_SETTINGS.dailyGoalMinutes;
  return merged;
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_KEY = 'sf.theme.v1';

export function loadThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_KEY, preference);
  } catch {
    // No persistence available: applies to this tab only.
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(preference: ThemePreference): void {
  const resolved = resolveTheme(preference);
  document.documentElement.dataset.theme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolved === 'dark' ? '#141210' : '#f5f4f0');
}

const DEVICE_ID_KEY = 'sf.deviceId.v1';
const TIMER_SYNC_META_KEY = 'sf.activeTimerMeta.v1';

/** Stable per-browser id used to tell own timer snapshots from other devices'. */
export function loadOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export interface ActiveTimerSyncMeta {
  lastServerUpdatedAt: string | null;
  originDeviceId: string | null;
}

export function loadActiveTimerSyncMeta(): ActiveTimerSyncMeta {
  return {
    lastServerUpdatedAt: null,
    originDeviceId: null,
    ...readJson<Partial<ActiveTimerSyncMeta>>(TIMER_SYNC_META_KEY, {}),
  };
}

export function saveActiveTimerSyncMeta(meta: ActiveTimerSyncMeta): void {
  try {
    localStorage.setItem(TIMER_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // No persistence available: applies to this tab only.
  }
}

const ME_CACHE_KEY = 'sf.meCache.v1';

export interface MeCache {
  scope: 'full' | 'recovery';
  displayName: string;
}

/** Last known identity, so an offline cold start can keep working locally. */
export function loadMeCache(): MeCache | null {
  const parsed = readJson<Partial<MeCache> | null>(ME_CACHE_KEY, null);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed.scope !== 'full' && parsed.scope !== 'recovery') ||
    typeof parsed.displayName !== 'string'
  ) {
    return null;
  }
  return { scope: parsed.scope, displayName: parsed.displayName };
}

export function saveMeCache(cache: MeCache): void {
  try {
    localStorage.setItem(ME_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // No persistence available: local mode just won't survive a reload.
  }
}

export function clearMeCache(): void {
  try {
    localStorage.removeItem(ME_CACHE_KEY);
  } catch {
    // No persistence available: nothing to clear.
  }
}

const SETUP_DRAFT_KEY = 'sf.setupDraft.v1';
const SETUP_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export interface SetupDraft {
  presetMinutes: number;
  customMinutes: string;
  subjectId: string | null;
  intention: string;
  savedAt: number;
}

/** Restores the setup form, discarding drafts older than 24h. */
export function loadSetupDraft(): SetupDraft | null {
  const parsed = readJson<Partial<SetupDraft> | null>(SETUP_DRAFT_KEY, null);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof parsed.savedAt !== 'number' ||
    typeof parsed.presetMinutes !== 'number' ||
    typeof parsed.customMinutes !== 'string' ||
    typeof parsed.intention !== 'string'
  ) {
    return null;
  }
  if (Date.now() - parsed.savedAt > SETUP_DRAFT_TTL_MS) {
    clearSetupDraft();
    return null;
  }
  return {
    presetMinutes: parsed.presetMinutes,
    customMinutes: parsed.customMinutes,
    subjectId: typeof parsed.subjectId === 'string' ? parsed.subjectId : null,
    intention: parsed.intention,
    savedAt: parsed.savedAt,
  };
}

export function saveSetupDraft(draft: Omit<SetupDraft, 'savedAt'>): void {
  try {
    localStorage.setItem(
      SETUP_DRAFT_KEY,
      JSON.stringify({ ...draft, savedAt: Date.now() }),
    );
  } catch {
    // No persistence available: the draft only lives in this tab.
  }
}

export function clearSetupDraft(): void {
  try {
    localStorage.removeItem(SETUP_DRAFT_KEY);
  } catch {
    // No persistence available: nothing to clear.
  }
}

const LAST_SYNC_KEY = 'sf.lastSyncAt.v1';

export function loadLastSyncAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastSyncAt(epochMs: number): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, String(epochMs));
  } catch {
    // No persistence available: applies to this tab only.
  }
}

export function elapsedSeconds(timer: ActiveTimer, nowEpoch: number): number {
  const segment =
    timer.status === 'running'
      ? Math.max(0, (nowEpoch - timer.segmentStartedAtEpoch) / 1000)
      : 0;
  return Math.min(
    timer.durationSeconds,
    timer.elapsedBeforePauseSeconds + segment,
  );
}
