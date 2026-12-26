import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import {
  BookOpen,
  Check,
  ChevronDown,
  CalendarCheck,
  CalendarPlus,
  Coffee,
  Copy,
  Eye,
  Fingerprint,
  Flame,
  History,
  KeyRound,
  LogOut,
  Maximize,
  Monitor,
  MonitorSmartphone,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Sun,
  Target,
  Timer,
  Trash2,
  Volume2,
  Waves,
  WifiOff,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { AppIcon } from './components/AppIcon';
import {
  ApiError,
  api,
  setApiLocale,
  type ActiveSession,
  type CredentialItem,
  type ReviewGrade,
  type ReviewItem,
  type SubjectItem,
} from './lib/api';
import {
  pauseAmbience,
  startAmbience,
  stopAmbience,
  type AmbienceKind,
} from './lib/ambience';
import {
  buildMonthDays,
  computeStreaksFromSessions,
  goalProgress,
  heatLevel,
  localDayKey,
} from './lib/consistency';
import { acquireWakeLock, releaseWakeLock } from './lib/wakeLock';
import {
  applyLocale,
  loadLocalePreference,
  resolveLocale,
  saveLocalePreference,
  translations,
  type LocalePreference,
  type Translations,
} from './lib/i18n';
import {
  applyTheme,
  clearMeCache,
  clearSetupDraft,
  elapsedSeconds,
  loadActiveTimer,
  loadActiveTimerSyncMeta,
  loadMeCache,
  loadOrCreateDeviceId,
  loadLastSyncAt,
  loadSessions,
  loadSettings,
  loadSetupDraft,
  loadThemePreference,
  saveActiveTimer,
  saveActiveTimerSyncMeta,
  saveLastSyncAt,
  saveMeCache,
  saveSessions,
  saveSettings,
  saveSetupDraft,
  saveThemePreference,
  type ActiveTimer,
  type FocusSessionRecord,
  type Settings,
  type ThemePreference,
} from './lib/storage';

type MeState =
  | { status: 'loading' }
  | { status: 'anonymous'; registrationOpen: boolean }
  | { status: 'local'; scope: 'full'; displayName: string }
  | { status: 'authenticated'; scope: 'full' | 'recovery'; displayName: string };

type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error' | 'offline';

type View = 'focus' | 'history' | 'settings' | 'account';

const PUSH_BATCH_SIZE = 100;
const MAX_PULL_PAGES = 50;

function isNetworkError(err: unknown): boolean {
  return err instanceof TypeError && /fetch|network/i.test(err.message);
}

function friendlyError(err: unknown, t: Translations): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError && /fetch/i.test(err.message)) {
    return t.offlineError;
  }
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
        return t.cancelledError;
      case 'InvalidStateError':
        return t.passkeyExistsError;
      case 'SecurityError':
        return t.secureContextError;
      case 'AbortError':
        return t.abortedError;
      default:
        return err.message;
    }
  }
  return err instanceof Error ? err.message : t.genericError;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatDateTime(iso: string, locale: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

function formatRelativeTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const divisions: Array<{ amount: number; unit: Intl.RelativeTimeFormatUnit }> = [
    { amount: 60, unit: 'second' },
    { amount: 60, unit: 'minute' },
    { amount: 24, unit: 'hour' },
    { amount: 7, unit: 'day' },
    { amount: 4.34524, unit: 'week' },
    { amount: 12, unit: 'month' },
    { amount: Number.POSITIVE_INFINITY, unit: 'year' },
  ];
  let value = diffSeconds;
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const division of divisions) {
    if (Math.abs(value) < division.amount) {
      return formatter.format(Math.round(value), division.unit);
    }
    value /= division.amount;
  }
  return formatter.format(Math.round(value), 'year');
}

function deviceIconForLabel(label: string | null | undefined): LucideIcon {
  if (!label) return MonitorSmartphone;
  if (/Android|iOS/.test(label)) return Smartphone;
  if (/Windows|macOS|Linux/.test(label)) return Monitor;
  return MonitorSmartphone;
}

function sortSessionsDesc(sessions: FocusSessionRecord[]): FocusSessionRecord[] {
  return [...sessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt));
}

interface WeekDay {
  date: Date;
  totalSeconds: number;
  completed: number;
  isToday: boolean;
}

function getWeekDays(sessions: FocusSessionRecord[]): WeekDay[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = localDayKey(date);
    let totalSeconds = 0;
    let completed = 0;
    for (const session of sessions) {
      if (localDayKey(new Date(session.endedAt)) === key) {
        totalSeconds += session.actualSeconds;
        if (session.completed) completed += 1;
      }
    }
    return { date, totalSeconds, completed, isToday: index === 6 };
  });
}

function mergeRemote(
  local: FocusSessionRecord[],
  remote: Array<Omit<FocusSessionRecord, 'pendingSync'>>,
): FocusSessionRecord[] {
  const byId = new Map(local.map((s) => [s.id, s]));
  for (const record of remote) byId.set(record.id, { ...record, pendingSync: false });
  return sortSessionsDesc([...byId.values()]);
}

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  labelKey: 'themeLight' | 'themeDark' | 'themeSystem';
  icon: LucideIcon;
}> = [
  { value: 'light', labelKey: 'themeLight', icon: Sun },
  { value: 'dark', labelKey: 'themeDark', icon: Moon },
  { value: 'system', labelKey: 'themeSystem', icon: Monitor },
];

function ThemeToggle({
  value,
  onChange,
  labels,
}: {
  value: ThemePreference;
  onChange: (preference: ThemePreference) => void;
  labels: Record<ThemePreference, string>;
}) {
  return (
    <div className="theme-toggle theme-toggle--theme" role="group" aria-label={labels.system}>
      {THEME_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          title={labels[option.value]}
          aria-label={labels[option.value]}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          <AppIcon icon={option.icon} size={16} />
        </button>
      ))}
    </div>
  );
}

const LANGUAGE_OPTIONS: Array<{
  value: LocalePreference;
  label: string;
  icon?: LucideIcon;
}> = [
  { value: 'pt-BR', label: 'PT' },
  { value: 'en', label: 'EN' },
  { value: 'system', label: '', icon: Monitor },
];

function LanguageToggle({
  value,
  onChange,
  labels,
}: {
  value: LocalePreference;
  onChange: (preference: LocalePreference) => void;
  labels: Record<LocalePreference, string>;
}) {
  return (
    <div className="theme-toggle theme-toggle--language" role="group" aria-label={labels.system}>
      {LANGUAGE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          title={labels[option.value]}
          aria-label={labels[option.value]}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <AppIcon icon={option.icon} size={16} /> : option.label}
        </button>
      ))}
    </div>
  );
}

/** Landing header language switch: explicit PT/EN only (the app toggle also offers system). */
function LandingLanguageToggle({
  current,
  onChange,
  labels,
}: {
  current: 'pt-BR' | 'en';
  onChange: (preference: LocalePreference) => void;
  labels: { group: string; pt: string; en: string };
}) {
  const options = [
    { value: 'pt-BR' as const, label: 'PT', full: labels.pt },
    { value: 'en' as const, label: 'EN', full: labels.en },
  ];
  return (
    <div className="theme-toggle landing-locale-toggle" role="group" aria-label={labels.group}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.full}
          aria-label={option.full}
          aria-pressed={current === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function App() {
  const supportsWebAuthn =
    typeof window !== 'undefined' && browserSupportsWebAuthn();

  const [me, setMe] = useState<MeState>({ status: 'loading' });
  const [authBusy, setAuthBusy] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [supportsAutofill, setSupportsAutofill] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [deviceCodeInput, setDeviceCodeInput] = useState('');
  const [enrollmentCode, setEnrollmentCode] = useState<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [view, setView] = useState<View>('focus');
  const [sessions, setSessions] = useState<FocusSessionRecord[]>(() => loadSessions());
  const sessionsRef = useRef(sessions);
  const [active, setActive] = useState<ActiveTimer | null>(() => loadActiveTimer());
  const activeRef = useRef(active);
  activeRef.current = active;
  const [deviceId] = useState(() => loadOrCreateDeviceId());
  const syncMetaRef = useRef(loadActiveTimerSyncMeta());
  const [nowEpoch, setNowEpoch] = useState(() => Date.now());
  const [setupDraft] = useState(() => loadSetupDraft());
  const [presetMinutes, setPresetMinutes] = useState(
    () => setupDraft?.presetMinutes ?? 25,
  );
  const [customMinutes, setCustomMinutes] = useState(
    () => setupDraft?.customMinutes ?? '',
  );
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    () => setupDraft?.subjectId ?? null,
  );
  const [newSubjectOpen, setNewSubjectOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [historySubjectFilter, setHistorySubjectFilter] = useState<string>('all');
  const [historyPage, setHistoryPage] = useState(1);
  const [intention, setIntention] = useState(() => setupDraft?.intention ?? '');
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [themePref, setThemePref] = useState<ThemePreference>(() =>
    loadThemePreference(),
  );
  const [localePref, setLocalePref] = useState<LocalePreference>(() =>
    loadLocalePreference(),
  );
  const [, setLocaleTick] = useState(0);
  const locale = resolveLocale(localePref);
  const t = translations[locale];
  setApiLocale(locale);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastAttemptAt, setLastAttemptAt] = useState<number | null>(() =>
    loadLastSyncAt(),
  );
  const [online, setOnline] = useState(() => navigator.onLine);
  const syncing = syncStatus === 'syncing';
  const [notice, setNotice] = useState<string | null>(null);

  const [credentials, setCredentials] = useState<CredentialItem[]>([]);
  const [credentialsLoading, setCredentialsLoading] = useState(false);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [schedulingSessionId, setSchedulingSessionId] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const finishingRef = useRef(false);
  const conditionalStartedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const persistSessions = useCallback((next: FocusSessionRecord[]) => {
    sessionsRef.current = next;
    setSessions(next);
    saveSessions(next);
  }, []);

  function rememberSync(updatedAt: string | null, originDeviceId: string | null): void {
    syncMetaRef.current = { lastServerUpdatedAt: updatedAt, originDeviceId };
    saveActiveTimerSyncMeta(syncMetaRef.current);
  }

  async function syncActiveTimerNow(timer: ActiveTimer | null): Promise<void> {
    // In local (offline) mode there is no server to talk to; the next
    // reconnect reconciles the timer snapshot.
    if (me.status !== 'authenticated' || me.scope !== 'full') return;
    try {
      if (timer) {
        const res = await api.putActiveTimer(deviceId, timer);
        rememberSync(res.updatedAt, deviceId);
      } else {
        const res = await api.clearActiveTimer(deviceId);
        rememberSync(res.updatedAt, deviceId);
      }
    } catch {
      // Offline: the next transition or pull reconciles state.
    }
  }

  function refreshWakeLock(timer: ActiveTimer | null): void {
    if (settings.keepScreenAwake && timer?.status === 'running') {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
  }

  async function pullRemoteTimer(): Promise<void> {
    if (me.status !== 'authenticated' || me.scope !== 'full') return;
    try {
      const remote = await api.getActiveTimer();
      const local = activeRef.current;
      const meta = syncMetaRef.current;
      const metaMs = meta.lastServerUpdatedAt
        ? Date.parse(meta.lastServerUpdatedAt)
        : 0;
      const remoteMs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;

      if (remote.activeTimer) {
        if (remote.originDeviceId === deviceId) {
          rememberSync(remote.updatedAt, remote.originDeviceId);
          return;
        }
        const localUpdatedMs = local?.updatedAtEpoch ?? 0;
        if (!local || remoteMs > Math.max(localUpdatedMs, metaMs)) {
          const state = remote.activeTimer;
          activeRef.current = state;
          setActive(state);
          saveActiveTimer(state);
          rememberSync(remote.updatedAt, remote.originDeviceId);
          if (state.status === 'running') {
            if (settings.ambience !== 'off') {
              startAmbience(settings.ambience, settings.ambienceVolume);
            }
          } else {
            pauseAmbience();
          }
          refreshWakeLock(state);
        }
        return;
      }

      // No remote timer: a tombstone newer than our local timer means
      // another device finished it; clear ours to match.
      if (local && remote.updatedAt) {
        const localUpdatedMs = local.updatedAtEpoch ?? 0;
        if (remoteMs > localUpdatedMs && remoteMs >= metaMs) {
          activeRef.current = null;
          setActive(null);
          saveActiveTimer(null);
          stopAmbience();
          void releaseWakeLock();
          rememberSync(remote.updatedAt, remote.originDeviceId);
        }
      } else if (local && meta.lastServerUpdatedAt) {
        const localUpdatedMs = local.updatedAtEpoch ?? 0;
        if (Date.parse(meta.lastServerUpdatedAt) > localUpdatedMs) {
          activeRef.current = null;
          setActive(null);
          saveActiveTimer(null);
          stopAmbience();
          void releaseWakeLock();
        }
      }
    } catch {
      // Offline: local timer keeps running from timestamps.
    }
  }

  const refreshMe = useCallback(async () => {
    try {
      const data = await api.getMe();
      if (data.authenticated) {
        const scope = data.scope ?? 'full';
        const displayName = data.user?.displayName ?? t.fallbackUserName;
        setMe({ status: 'authenticated', scope, displayName });
        saveMeCache({ scope, displayName });
      } else {
        clearMeCache();
        setMe({ status: 'anonymous', registrationOpen: data.registrationOpen ?? false });
      }
      return data;
    } catch (err) {
      // A server rejection (expired/revoked session) invalidates the cache;
      // a network failure keeps it so the app can start in local mode.
      if (err instanceof ApiError) clearMeCache();
      throw err;
    }
  }, []);

  useEffect(() => {
    refreshMe().catch((err) => {
      const cached = isNetworkError(err) ? loadMeCache() : null;
      if (cached && cached.scope === 'full') {
        setMe({ status: 'local', scope: 'full', displayName: cached.displayName });
        return;
      }
      setAuthError(friendlyError(err, t));
      setMe({ status: 'anonymous', registrationOpen: false });
    });
  }, [refreshMe]);

  useEffect(() => {
    browserSupportsWebAuthnAutofill()
      .then(setSupportsAutofill)
      .catch(() => setSupportsAutofill(false));
  }, []);

  const syncNow = useCallback(async () => {
    if (me.status !== 'authenticated' || me.scope !== 'full') return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('syncing');
    setLastAttemptAt(Date.now());
    try {
      // The server accepts at most 100 sessions per push: send sequential
      // batches. If one fails we stop, leaving the rest pendingSync.
      const pending = sessionsRef.current.filter((s) => s.pendingSync);
      for (let i = 0; i < pending.length; i += PUSH_BATCH_SIZE) {
        const batch = pending.slice(i, i + PUSH_BATCH_SIZE);
        await api.pushSessions(batch);
        const sent = new Set(batch.map((s) => s.id));
        persistSessions(
          sessionsRef.current.map((s) =>
            sent.has(s.id) ? { ...s, pendingSync: false } : s,
          ),
        );
      }
      // Pull page by page (the backend may cap each page); old servers
      // without cursor support simply return hasMore undefined.
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
        const remote = await api.pullSessions(cursor ? { cursor } : {});
        persistSessions(mergeRemote(sessionsRef.current, remote.sessions));
        if (
          !remote.hasMore ||
          !remote.nextCursor ||
          remote.nextCursor === cursor
        ) {
          break;
        }
        cursor = remote.nextCursor;
      }
      const reviewData = await api.listReviews();
      setReviews(reviewData.reviews);
      saveLastSyncAt(Date.now());
      setSyncStatus('ok');
    } catch {
      // Offline/no server: records stay pendingSync for the next attempt.
      setSyncStatus(navigator.onLine ? 'error' : 'offline');
    }
  }, [me, persistSessions]);

  const syncNowRef = useRef(syncNow);
  syncNowRef.current = syncNow;
  const pullRemoteTimerRef = useRef(pullRemoteTimer);
  pullRemoteTimerRef.current = pullRemoteTimer;
  const refreshMeRef = useRef(refreshMe);
  refreshMeRef.current = refreshMe;
  const meRef = useRef(me);
  meRef.current = me;

  useEffect(() => {
    if (me.status === 'authenticated' && me.scope === 'full') {
      void pullRemoteTimer();
      void syncNow();
    }
  }, [me, syncNow]);

  useEffect(() => {
    if (me.status !== 'authenticated' || me.scope !== 'full') return;
    let cancelled = false;
    api
      .listSubjects()
      .then((data) => {
        if (!cancelled) setSubjects(data.subjects);
      })
      .catch((err) => {
        if (!cancelled) setNotice(friendlyError(err, t));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      // Coming back from local mode: re-check who we are before syncing.
      if (meRef.current.status === 'local') {
        void refreshMeRef.current().catch((err) => {
          if (err instanceof ApiError) {
            setMe({ status: 'anonymous', registrationOpen: false });
          }
        });
      }
      void pullRemoteTimerRef.current();
      void syncNowRef.current();
    };
    const onOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void pullRemoteTimerRef.current();
        void syncNowRef.current();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Persist the setup form as a draft (24h TTL) so a reload doesn't lose it.
  const draftSeenRef = useRef(false);
  useEffect(() => {
    if (!draftSeenRef.current) {
      draftSeenRef.current = true;
      return;
    }
    saveSetupDraft({
      presetMinutes,
      customMinutes,
      subjectId: selectedSubjectId,
      intention,
    });
  }, [presetMinutes, customMinutes, selectedSubjectId, intention]);

  const updateSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  const changeTheme = (preference: ThemePreference) => {
    setThemePref(preference);
    saveThemePreference(preference);
    applyTheme(preference);
  };

  useEffect(() => {
    applyTheme(themePref);
    if (themePref !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [themePref]);

  const changeLocale = (preference: LocalePreference) => {
    setLocalePref(preference);
    saveLocalePreference(preference);
    setApiLocale(applyLocale(preference));
  };

  useEffect(() => {
    setApiLocale(applyLocale(localePref));
    if (localePref !== 'system') return;
    const onLanguageChange = () => {
      setApiLocale(applyLocale('system'));
      setLocaleTick((tick) => tick + 1);
    };
    window.addEventListener('languagechange', onLanguageChange);
    return () => window.removeEventListener('languagechange', onLanguageChange);
  }, [localePref]);

  // ---------- Authentication ----------
  async function registerPasskeyFlow(name?: string): Promise<void> {
    setAuthBusy('register');
    setAuthError(null);
    try {
      const optionsJSON = await api.registerOptions(name);
      const response = await startRegistration({ optionsJSON });
      const result = await api.registerVerify(response);
      if (result.recoveryCodes) {
        setCopiedCodes(false);
        setRecoveryCodes(result.recoveryCodes);
      }
      await refreshMe();
    } catch (err) {
      setAuthError(friendlyError(err, t));
    } finally {
      setAuthBusy(null);
    }
  }

  async function loginFlow(useAutofill: boolean): Promise<void> {
    setAuthBusy(useAutofill ? 'conditional' : 'login');
    setAuthError(null);
    try {
      const optionsJSON = await api.loginOptions();
      const response = useAutofill
        ? await startAuthentication({
            optionsJSON,
            useBrowserAutofill: true,
            verifyBrowserAutofillInput: true,
          })
        : await startAuthentication({ optionsJSON });
      await api.loginVerify(response);
      await refreshMe();
    } catch (err) {
      setAuthError(friendlyError(err, t));
      conditionalStartedRef.current = false;
    } finally {
      setAuthBusy(null);
    }
  }

  function triggerConditionalAutofill(): void {
    if (!supportsAutofill || conditionalStartedRef.current || authBusy) return;
    conditionalStartedRef.current = true;
    void loginFlow(true);
  }

  async function submitRecovery(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setAuthBusy('recovery');
    setAuthError(null);
    try {
      await api.recoveryVerify(recoveryCode);
      setRecoveryCode('');
      await refreshMe();
    } catch (err) {
      setAuthError(friendlyError(err, t));
    } finally {
      setAuthBusy(null);
    }
  }

  async function submitEnrollment(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setAuthBusy('enroll');
    setAuthError(null);
    try {
      await api.redeemEnrollmentCode(deviceCodeInput);
      setDeviceCodeInput('');
      await refreshMe();
    } catch (err) {
      setAuthError(friendlyError(err, t));
    } finally {
      setAuthBusy(null);
    }
  }

  async function submitNewSubject(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const name = newSubjectName.trim();
    if (!name) return;
    setNotice(null);
    try {
      const result = await api.createSubject(name);
      setSubjects((prev) => [...prev, result.subject]);
      setSelectedSubjectId(result.subject.id);
      setNewSubjectName('');
      setNewSubjectOpen(false);
    } catch (err) {
      setNotice(friendlyError(err, t));
    }
  }

  async function generateEnrollmentCode(): Promise<void> {
    setAccountError(null);
    try {
      const result = await api.createEnrollmentCode();
      setEnrollmentCode(result);
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function logout(): Promise<void> {
    try {
      // In local mode there is no server session to end.
      if (me.status === 'authenticated') await api.logout();
    } finally {
      clearMeCache();
      setCredentials([]);
      setActiveSessions([]);
      setEnrollmentCode(null);
      setView('focus');
      setMe({ status: 'anonymous', registrationOpen: false });
      void refreshMe().catch(() => undefined);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    }
  }

  async function copyRecoveryCodes(): Promise<void> {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopiedCodes(true);
    } catch {
      setNotice(t.copyFailed);
    }
  }

  // ---------- Timer ----------
  const customEntered = customMinutes.trim() !== '';
  const parsedCustom = Number(customMinutes);
  const customInvalid =
    customEntered &&
    (!Number.isInteger(parsedCustom) || parsedCustom <= 0 || parsedCustom > 1440);
  // An invalid custom value does not silently fall back to the preset.
  const effectiveMinutes = customEntered
    ? customInvalid
      ? 0
      : parsedCustom
    : presetMinutes;
  const breakHintMinutes = customInvalid ? presetMinutes : effectiveMinutes;

  function playEndSound(): void {
    try {
      audioCtxRef.current ??= new AudioContext();
      const ctx = audioCtxRef.current;
      void ctx.resume();
      [0, 0.35].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = i === 0 ? 880 : 1174;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.3);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.32);
      });
    } catch {
      // Audio is optional; without it the timer keeps working.
    }
  }

  function startFocus(): void {
    if (customInvalid) return;
    if (!Number.isFinite(effectiveMinutes) || effectiveMinutes <= 0) return;
    clearSetupDraft();
    const focusSeconds = Math.round(effectiveMinutes * 60);
    const breakSeconds = settings.breaksEnabled
      ? Math.min(20 * 60, Math.max(60, Math.round(focusSeconds * 0.2)))
      : 0;
    const timer: ActiveTimer = {
      phase: 'focus',
      durationSeconds: focusSeconds,
      focusDurationSeconds: focusSeconds,
      breakDurationSeconds: breakSeconds,
      intention: intention.trim(),
      distractions: 0,
      segmentStartedAtEpoch: Date.now(),
      elapsedBeforePauseSeconds: 0,
      status: 'running',
      createdAtEpoch: Date.now(),
      updatedAtEpoch: Date.now(),
      subjectId:
        subjects.find((s) => s.id === selectedSubjectId)?.id ?? null,
      subjectLabel:
        subjects.find((s) => s.id === selectedSubjectId)?.name ?? null,
    };
    setActive(timer);
    saveActiveTimer(timer);
    if (settings.ambience !== 'off') {
      startAmbience(settings.ambience, settings.ambienceVolume);
    }
    void syncActiveTimerNow(timer);
    refreshWakeLock(timer);
    setNotice(null);
    if (settings.cleanScreen) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  function pauseOrResume(): void {
    if (!active) return;
    const now = Date.now();
    const next: ActiveTimer =
      active.status === 'running'
        ? {
            ...active,
            status: 'paused',
            elapsedBeforePauseSeconds: elapsedSeconds(active, now),
            segmentStartedAtEpoch: now,
            updatedAtEpoch: now,
          }
        : {
            ...active,
            status: 'running',
            segmentStartedAtEpoch: now,
            updatedAtEpoch: now,
          };
    setActive(next);
    saveActiveTimer(next);
    if (next.status === 'paused') {
      pauseAmbience();
    } else if (settings.ambience !== 'off') {
      startAmbience(settings.ambience, settings.ambienceVolume);
    }
    void syncActiveTimerNow(next);
    refreshWakeLock(next);
  }

  function addDistraction(): void {
    if (!active) return;
    const next = {
      ...active,
      distractions: active.distractions + 1,
      updatedAtEpoch: Date.now(),
    };
    setActive(next);
    saveActiveTimer(next);
    void syncActiveTimerNow(next);
    navigator.vibrate?.(20);
  }

  function finishSession(completed: boolean): void {
    if (!active || finishingRef.current) return;
    finishingRef.current = true;
    try {
      const elapsed = elapsedSeconds(active, Date.now());
      if ((active.phase ?? 'focus') === 'break') {
        stopAmbience();
        void releaseWakeLock();
        setActive(null);
        saveActiveTimer(null);
        setIntention(active.intention);
        const focusMinutes = Math.round(
          (active.focusDurationSeconds ?? 1500) / 60,
        );
        if ([25, 50, 90].includes(focusMinutes)) {
          setPresetMinutes(focusMinutes);
          setCustomMinutes('');
        } else if (active.focusDurationSeconds) {
          setCustomMinutes(String(focusMinutes));
        }
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined);
        }
        if (completed) {
          if (settings.sound) playEndSound();
          navigator.vibrate?.([120, 60, 120]);
          setNotice(t.breakDoneNotice);
        } else {
          setNotice(t.breakSkippedNotice);
        }
        void syncActiveTimerNow(null);
        return;
      }
      if (!completed && elapsed < 10) {
        if (!window.confirm(t.confirmEndEarly)) return;
      }
      const actual = completed
        ? active.durationSeconds
        : Math.min(active.durationSeconds, Math.round(elapsed));
      const record: FocusSessionRecord = {
        id: crypto.randomUUID(),
        intention: active.intention,
        plannedSeconds: active.durationSeconds,
        actualSeconds: actual,
        startedAt: new Date(active.createdAtEpoch).toISOString(),
        endedAt: new Date().toISOString(),
        completed,
        distractions: active.distractions,
        note: '',
        subjectId: active.subjectId ?? null,
        subjectLabel: active.subjectLabel ?? null,
        pendingSync: true,
      };
      persistSessions(sortSessionsDesc([record, ...sessionsRef.current]));
      if (completed && (active.breakDurationSeconds ?? 0) > 0) {
        if (settings.sound) playEndSound();
        navigator.vibrate?.([120, 60, 120]);
        const now = Date.now();
        const breakTimer: ActiveTimer = {
          phase: 'break',
          durationSeconds: active.breakDurationSeconds!,
          focusDurationSeconds: active.durationSeconds,
          breakDurationSeconds: active.breakDurationSeconds,
          intention: active.intention,
          distractions: 0,
          segmentStartedAtEpoch: now,
          elapsedBeforePauseSeconds: 0,
          status: 'running',
          createdAtEpoch: now,
          updatedAtEpoch: now,
          subjectId: active.subjectId ?? null,
          subjectLabel: active.subjectLabel ?? null,
        };
        setActive(breakTimer);
        saveActiveTimer(breakTimer);
        refreshWakeLock(breakTimer);
        void syncActiveTimerNow(breakTimer);
        setNotice(t.savedNotice);
      } else {
        setActive(null);
        saveActiveTimer(null);
        stopAmbience();
        void releaseWakeLock();
        void syncActiveTimerNow(null);
        setIntention('');
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined);
        }
        if (completed) {
          if (settings.sound) playEndSound();
          navigator.vibrate?.([120, 60, 120]);
          setNotice(t.savedNotice);
        } else {
          setNotice(t.endedNotice);
        }
      }
      void syncNowRef.current();
    } finally {
      finishingRef.current = false;
    }
  }

  useEffect(() => {
    if (!active || active.status !== 'running') return;
    const id = window.setInterval(() => setNowEpoch(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);

  useEffect(() => {
    if (active?.status === 'running') setNowEpoch(Date.now());
  }, [active?.status]);

  useEffect(() => {
    if (!active || me.status !== 'authenticated' || me.scope !== 'full') return;
    const id = window.setInterval(() => {
      void syncActiveTimerNow(activeRef.current);
    }, 30_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.status, me]);

  useEffect(() => {
    if (!settings.keepScreenAwake) return;
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        activeRef.current?.status === 'running'
      ) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [settings.keepScreenAwake]);

  useEffect(() => {
    return () => {
      stopAmbience();
      void releaseWakeLock();
    };
  }, []);

  useEffect(() => {
    if (active?.status === 'running' && elapsedSeconds(active, nowEpoch) >= active.durationSeconds) {
      finishSession(true);
    }
    // finishSession reads current state via closures/refs; runs only at timer rollover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowEpoch, active]);

  // Tab title mirrors the timer; restored when it ends.
  useEffect(() => {
    if (!active) return;
    const original = document.title;
    const isBreak = (active.phase ?? 'focus') === 'break';
    const prefix = active.status === 'paused' ? '⏸' : isBreak ? '☕' : '▶';
    const remainingNow = Math.max(
      0,
      active.durationSeconds - elapsedSeconds(active, nowEpoch),
    );
    document.title = `${prefix} ${formatClock(remainingNow)} · Stay Focused`;
    return () => {
      document.title = original;
    };
  }, [active, nowEpoch]);

  // ---------- Account / credentials ----------
  useEffect(() => {
    if (view !== 'account' || me.status !== 'authenticated' || me.scope !== 'full') return;
    let cancelled = false;
    setCredentialsLoading(true);
    setSessionsLoading(true);
    setAccountError(null);
    Promise.allSettled([api.listCredentials(), api.listSessions()])
      .then(([credResult, sessResult]) => {
        if (cancelled) return;
        if (credResult.status === 'fulfilled') {
          setCredentials(credResult.value.credentials);
        }
        if (sessResult.status === 'fulfilled') {
          setActiveSessions(sessResult.value.sessions);
        }
        const failure =
          credResult.status === 'rejected'
            ? credResult.reason
            : sessResult.status === 'rejected'
              ? sessResult.reason
              : null;
        if (failure) setAccountError(friendlyError(failure, t));
      })
      .finally(() => {
        if (!cancelled) {
          setCredentialsLoading(false);
          setSessionsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [view, me]);

  async function loadCredentials(): Promise<void> {
    setAccountError(null);
    try {
      const data = await api.listCredentials();
      setCredentials(data.credentials);
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function reloadActiveSessions(): Promise<void> {
    setAccountError(null);
    try {
      const data = await api.listSessions();
      setActiveSessions(data.sessions);
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  function authMethodLabel(method: string): string {
    if (method === 'recovery') return t.authMethodRecovery;
    if (method === 'enroll') return t.authMethodEnroll;
    return t.authMethodLogin;
  }

  function reviewGradeLabel(grade: ReviewGrade): string {
    if (grade === 'again') return t.reviewAgain;
    if (grade === 'hard') return t.reviewHard;
    if (grade === 'easy') return t.reviewEasy;
    return t.reviewGood;
  }

  async function scheduleReview(sessionId: string, grade: ReviewGrade): Promise<void> {
    setNotice(null);
    try {
      const result = await api.createReviewFromSession(sessionId, grade);
      setReviews((prev) => [...prev, result.review]);
      setSchedulingSessionId(null);
    } catch (err) {
      setNotice(friendlyError(err, t));
    }
  }

  async function completeReview(review: ReviewItem, grade: ReviewGrade): Promise<void> {
    setNotice(null);
    try {
      const result = await api.completeReview(review.id, grade);
      setReviews((prev) =>
        prev.map((r) => (r.id === result.review.id ? result.review : r)),
      );
    } catch (err) {
      setNotice(friendlyError(err, t));
    }
  }

  function startReviewSession(review: ReviewItem): void {
    setSelectedSubjectId(review.subjectId);
    setIntention(review.topic);
    setView('focus');
  }

  async function revokeSession(session: ActiveSession): Promise<void> {
    if (!session.id) return;
    const label = session.deviceLabel ?? t.unknownDevice;
    if (!window.confirm(t.confirmRevokeSession(label))) return;
    setAccountError(null);
    try {
      await api.revokeSession(session.id);
      await reloadActiveSessions();
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function revokeOtherSessions(): Promise<void> {
    if (!window.confirm(t.confirmRevokeOthers)) return;
    setAccountError(null);
    try {
      await api.revokeOtherSessions();
      await reloadActiveSessions();
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function saveCredentialName(id: string): Promise<void> {
    setAccountError(null);
    try {
      await api.renameCredential(id, editingName);
      setEditingId(null);
      await loadCredentials();
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function removeCredential(cred: CredentialItem): Promise<void> {
    if (!window.confirm(t.confirmRemovePasskey(cred.deviceName))) return;
    setAccountError(null);
    try {
      await api.deleteCredential(cred.id);
      await loadCredentials();
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  async function regenerateCodes(): Promise<void> {
    if (!window.confirm(t.confirmRegenerateCodes)) return;
    setAccountError(null);
    try {
      const result = await api.regenerateRecoveryCodes();
      setCopiedCodes(false);
      setRecoveryCodes(result.recoveryCodes);
    } catch (err) {
      setAccountError(friendlyError(err, t));
    }
  }

  const recoveryCodesPanel = recoveryCodes && (
    <section className="card warning" role="alert">
      <h2 className="heading-icon">
        <AppIcon icon={ShieldAlert} /> {t.codesTitle}
      </h2>
      <p>{t.codesBody}</p>
      <ol className="codes">
        {recoveryCodes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="row">
        <button type="button" onClick={() => void copyRecoveryCodes()}>
          <AppIcon icon={copiedCodes ? Check : Copy} />
          {copiedCodes ? t.copied : t.copyCodes}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => setRecoveryCodes(null)}
        >
          <AppIcon icon={Check} />
          {t.alreadySaved}
        </button>
      </div>
    </section>
  );

  // Landing CTAs scroll to the sign-in card and move focus there.
  function focusLoginTarget(): void {
    window.setTimeout(() => {
      const input = document.getElementById('saved-passkey');
      if (input) {
        input.focus({ preventScroll: true });
      } else {
        document.getElementById('login')?.focus({ preventScroll: true });
      }
    }, 50);
  }

  if (me.status === 'loading') {
    return (
      <main className="app">
        <p className="muted">{t.loading}</p>
      </main>
    );
  }

  if (me.status === 'anonymous') {
    const landingFeatures = [
      { icon: Timer, title: t.landingFeatureTimerTitle, body: t.landingFeatureTimerBody },
      { icon: Fingerprint, title: t.landingFeaturePasskeyTitle, body: t.landingFeaturePasskeyBody },
      { icon: MonitorSmartphone, title: t.landingFeatureSyncTitle, body: t.landingFeatureSyncBody },
      { icon: BookOpen, title: t.landingFeatureSubjectsTitle, body: t.landingFeatureSubjectsBody },
      { icon: Flame, title: t.landingFeatureConsistencyTitle, body: t.landingFeatureConsistencyBody },
      { icon: WifiOff, title: t.landingFeatureOfflineTitle, body: t.landingFeatureOfflineBody },
    ];
    const landingSteps = [
      { title: t.landingStep1Title, body: t.landingStep1Body },
      { title: t.landingStep2Title, body: t.landingStep2Body },
      { title: t.landingStep3Title, body: t.landingStep3Body },
    ];
    return (
      <main className="app auth-screen landing-page">
        <a className="skip-link" href="#login" onClick={focusLoginTarget}>
          {t.landingSkipToLogin}
        </a>
        <header className="landing-header">
          <a className="landing-brand" href="#top" aria-label="Stay Focused">
            <span className="landing-brand-icon" aria-hidden="true">
              <img src="/icon.svg" alt="" width={32} height={32} />
            </span>
            <span>Stay Focused</span>
          </a>
          <div className="landing-menu-scroll">
            <nav className="landing-nav" aria-label={t.tabsLabel}>
              <a href="#recursos">{t.landingNavResources}</a>
              <a href="#como-funciona">{t.landingNavHow}</a>
              <a href="#seguranca">{t.landingNavSecurity}</a>
              <a href="#faq">{t.landingNavFaq}</a>
            </nav>
            <ThemeToggle
              value={themePref}
              onChange={changeTheme}
              labels={{ light: t.themeLight, dark: t.themeDark, system: t.themeSystem }}
            />
            <a
              className="landing-github"
              href="https://github.com/luanxis/stay-focused"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
          <div className="landing-header-actions">
            <LandingLanguageToggle
              current={locale}
              onChange={changeLocale}
              labels={{ group: t.languageTitle, pt: t.languagePortuguese, en: t.languageEnglish }}
            />
          </div>
        </header>

        <section className="landing-hero" id="top" aria-labelledby="landing-hero-title">
          <div className="landing-hero-copy">
            <div className="landing-badges">
              <p className="landing-badge">{t.landingPersonalBadge}</p>
              <p className="landing-badge">{t.landingBadge}</p>
            </div>
            <h1 id="landing-hero-title">{t.landingHeroTitle}</h1>
            <p className="landing-hero-body">{t.landingHeroBody}</p>
            <div className="landing-hero-actions">
              <a
                className="landing-button landing-button--primary"
                href="#login"
                onClick={focusLoginTarget}
              >
                <AppIcon icon={Fingerprint} size={18} />
                {t.landingHeroPrimary}
              </a>
              <a className="landing-button landing-button--ghost" href="#como-funciona">
                {t.landingHeroSecondary}
              </a>
            </div>
            <p className="landing-hero-note">
              <AppIcon icon={WifiOff} size={16} /> {t.landingHeroNote}
            </p>
          </div>
          <div className="landing-visual" aria-hidden="true">
            <div className="landing-device">
              <p className="landing-device-label">{t.landingVisualFocus}</p>
              <p className="landing-device-time">25:00</p>
              <div className="landing-device-bar">
                <span />
              </div>
              <div className="landing-device-chips">
                <span>
                  <AppIcon icon={Check} size={14} /> {t.landingVisualSynced}
                </span>
                <span>
                  <AppIcon icon={WifiOff} size={14} /> {t.landingVisualOffline}
                </span>
              </div>
            </div>
            <div className="landing-heat">
              {Array.from({ length: 14 }, (_, index) => (
                <span key={index} style={{ opacity: 0.12 + ((index * 37) % 5) * 0.18 }} />
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section" id="recursos" aria-labelledby="landing-features-title">
          <h2 id="landing-features-title">{t.landingFeaturesTitle}</h2>
          <p className="landing-section-body">{t.landingFeaturesBody}</p>
          <div className="landing-grid">
            {landingFeatures.map((feature) => (
              <article className="landing-card" key={feature.title}>
                <span className="landing-card-icon">
                  <AppIcon icon={feature.icon} size={20} />
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section" id="como-funciona" aria-labelledby="landing-how-title">
          <h2 id="landing-how-title">{t.landingHowTitle}</h2>
          <ol className="landing-steps">
            {landingSteps.map((step, index) => (
              <li className="landing-card" key={step.title}>
                <span className="landing-step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-section" id="seguranca" aria-labelledby="landing-security-title">
          <div className="landing-security">
            <div>
              <h2 id="landing-security-title">{t.landingSecurityTitle}</h2>
              <p>{t.landingSecurityBody}</p>
            </div>
            <ul className="landing-security-list">
              <li>
                <AppIcon icon={Check} size={16} /> {t.landingSecurityItem1}
              </li>
              <li>
                <AppIcon icon={Check} size={16} /> {t.landingSecurityItem2}
              </li>
              <li>
                <AppIcon icon={Check} size={16} /> {t.landingSecurityItem3}
              </li>
            </ul>
          </div>
        </section>

        <section className="landing-section" id="open-source" aria-labelledby="landing-stack-title">
          <div className="landing-stack">
            <h2 id="landing-stack-title">{t.landingStackTitle}</h2>
            <p>{t.landingStackBody}</p>
            <p className="landing-stack-chips" aria-hidden="true">
              <span>Hono</span>
              <span>Cloudflare Workers Free</span>
              <span>D1</span>
              <span>React</span>
              <span>Passkeys</span>
              <span>MIT</span>
            </p>
          </div>
        </section>

        <section className="landing-section" id="faq" aria-labelledby="landing-faq-title">
          <h2 id="landing-faq-title">{t.landingFaqTitle}</h2>
          <div className="landing-faq">
            <details name="landing-faq">
              <summary>
                {t.landingFaqPasskeyQ}
                <AppIcon icon={ChevronDown} size={16} className="summary-chevron" />
              </summary>
              <p>{t.landingFaqPasskeyA}</p>
            </details>
            <details name="landing-faq">
              <summary>
                {t.landingFaqOfflineQ}
                <AppIcon icon={ChevronDown} size={16} className="summary-chevron" />
              </summary>
              <p>{t.landingFaqOfflineA}</p>
            </details>
            <details name="landing-faq">
              <summary>
                {t.landingFaqBrowserQ}
                <AppIcon icon={ChevronDown} size={16} className="summary-chevron" />
              </summary>
              <p>{t.landingFaqBrowserA}</p>
            </details>
          </div>
        </section>

        {recoveryCodesPanel}
        {authError && (
          <p className="alert error" role="alert">
            {authError}
          </p>
        )}

        {!supportsWebAuthn ? (
          <section className="card" id="login" tabIndex={-1}>
            <h2>{t.unsupportedTitle}</h2>
            <p>{t.unsupportedBody}</p>
          </section>
        ) : (
          <>
            <section className="card" id="login" tabIndex={-1}>
              <h2>{t.loginTitle}</h2>
              <label className="field autofill-field">
                <span className="sr-only">{t.savedPasskeySr}</span>
                <AppIcon icon={Fingerprint} size={18} className="autofill-icon" />
                <input
                  id="saved-passkey"
                  className="autofill-input"
                  autoComplete="username webauthn"
                  placeholder={t.autofillPlaceholder}
                  readOnly
                  onFocus={triggerConditionalAutofill}
                />
              </label>
              <button
                type="button"
                className="primary big"
                disabled={authBusy !== null}
                onClick={() => void loginFlow(false)}
              >
                <AppIcon icon={Fingerprint} size={20} />
                {authBusy === 'login' || authBusy === 'conditional'
                  ? t.waitingPasskey
                  : t.loginButton}
              </button>
              <details className="recovery-box" name="auth-help">
                <summary>
                  <AppIcon icon={ShieldAlert} size={16} /> {t.recoveryDetailsSummary}
                  <AppIcon icon={ChevronDown} size={16} className="summary-chevron" />
                </summary>
                <form onSubmit={submitRecovery} className="row">
                  <input
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder={t.recoveryCodePlaceholder}
                    autoComplete="off"
                    required
                  />
                  <button type="submit" disabled={authBusy === 'recovery'}>
                    <AppIcon icon={KeyRound} />
                    {t.recoverySubmit}
                  </button>
                </form>
              </details>
              <details className="recovery-box" name="auth-help">
                <summary>
                  <AppIcon icon={Smartphone} size={16} /> {t.pairingDetailsSummary}
                  <AppIcon icon={ChevronDown} size={16} className="summary-chevron" />
                </summary>
                <form onSubmit={submitEnrollment} className="row">
                  <input
                    value={deviceCodeInput}
                    onChange={(e) => setDeviceCodeInput(e.target.value)}
                    placeholder={t.pairingCodePlaceholder}
                    autoComplete="off"
                    required
                  />
                  <button type="submit" disabled={authBusy === 'enroll'}>
                    <AppIcon icon={KeyRound} />
                    {t.pairingSubmit}
                  </button>
                </form>
              </details>
            </section>

            {me.registrationOpen && (
              <section className="card">
                <h2>{t.createAccountTitle}</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void registerPasskeyFlow(displayName.trim() || undefined);
                  }}
                >
                  <label className="field">
                    <span>{t.yourNameLabel}</span>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={64}
                      placeholder={t.yourNamePlaceholder}
                      autoComplete="name"
                    />
                  </label>
                  <button
                    type="submit"
                    className="primary big"
                    disabled={authBusy !== null}
                  >
                    <AppIcon icon={KeyRound} size={20} />
                    {authBusy === 'register'
                      ? t.waitingPasskey
                      : t.createPasskeyButton}
                  </button>
                </form>
                <p className="muted">{t.createAccountHint}</p>
              </section>
            )}
          </>
        )}

        <footer className="landing-footer">
          <p>{t.landingFooter}</p>
          <p>
            <a href="https://github.com/luanxis/stay-focused" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </p>
        </footer>
      </main>
    );
  }

  if (me.scope === 'recovery') {
    return (
      <main className="app auth-screen">
        <header className="brand row-between auth-header">
          <h1 className="brand-title">Stay Focused</h1>
          <div className="row header-controls">
            <ThemeToggle
              value={themePref}
              onChange={changeTheme}
              labels={{ light: t.themeLight, dark: t.themeDark, system: t.themeSystem }}
            />
            <LanguageToggle
              value={localePref}
              onChange={changeLocale}
              labels={{
                'pt-BR': t.languagePortuguese,
                en: t.languageEnglish,
                system: t.languageSystem,
              }}
            />
          </div>
        </header>
        {recoveryCodesPanel}
        {authError && (
          <p className="alert error" role="alert">
            {authError}
          </p>
        )}
        <section className="card">
          <h2 className="heading-icon">
            <AppIcon icon={ShieldCheck} size={20} /> {t.temporaryAccessTitle}
          </h2>
          <p>{t.temporaryAccessBody}</p>
          <button
            type="button"
            className="primary big"
            disabled={authBusy !== null}
            onClick={() => void registerPasskeyFlow()}
          >
            <AppIcon icon={Fingerprint} size={20} />
            {authBusy === 'register' ? t.waitingPasskey : t.registerNewPasskey}
          </button>
          <button type="button" className="ghost" onClick={() => void logout()}>
            <AppIcon icon={LogOut} />
            {t.logout}
          </button>
        </section>
      </main>
    );
  }

  const todayKey = localDayKey(new Date());
  const todaySessions = sessions.filter(
    (s) => localDayKey(new Date(s.endedAt)) === todayKey,
  );
  const todaySeconds = todaySessions.reduce((sum, s) => sum + s.actualSeconds, 0);
  const weekDays = getWeekDays(sessions);
  const weekTotalSeconds = weekDays.reduce((sum, d) => sum + d.totalSeconds, 0);
  const weekCompleted = weekDays.reduce((sum, d) => sum + d.completed, 0);
  const weekMaxSeconds = Math.max(0, ...weekDays.map((d) => d.totalSeconds));
  const subjectNameById = new Map(subjects.map((s) => [s.id, s.name] as const));
  const weekBySubject = (() => {
    const weekStart = weekDays[0]?.date;
    if (!weekStart) return [] as Array<{ key: string; label: string; totalSeconds: number }>;
    const totals = new Map<string, { label: string; totalSeconds: number }>();
    for (const session of sessions) {
      if (new Date(session.endedAt) < weekStart) continue;
      const key = session.subjectId ?? session.subjectLabel ?? '__general__';
      const label =
        (session.subjectId ? subjectNameById.get(session.subjectId) : undefined) ??
        session.subjectLabel ??
        t.subjectNone;
      const entry = totals.get(key) ?? { label, totalSeconds: 0 };
      entry.totalSeconds += session.actualSeconds;
      totals.set(key, entry);
    }
    return [...totals.entries()]
      .map(([key, entry]) => ({ key, ...entry }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds);
  })();
  const monthDays = buildMonthDays(sessions);
  const streaks = computeStreaksFromSessions(sessions);
  const monthActiveDays = monthDays.filter((day) => day.completed > 0).length;
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(monthDays[0]?.date ?? new Date());
  const monthOffset = monthDays[0]?.date.getDay() ?? 0;
  const weekDayLabels = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
      new Date(2023, 0, 1 + index),
    ),
  );
  const todayGoal = goalProgress(todaySeconds, settings.dailyGoalMinutes);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const dueReviews = reviews.filter(
    (r) => new Date(r.dueAt) <= endOfToday,
  );
  const scheduledSourceIds = new Set(
    reviews
      .map((r) => r.sourceSessionId)
      .filter((id): id is string => Boolean(id)),
  );
  const visibleSessions = sessions.filter((s) => {
    if (historySubjectFilter === 'all') return true;
    if (historySubjectFilter === '__none__') {
      return !s.subjectId && !s.subjectLabel;
    }
    return s.subjectId === historySubjectFilter;
  });
  const pageSize = 10;
  const maxHistoryPage = Math.max(1, Math.ceil(visibleSessions.length / pageSize));
  const safePage = Math.min(historyPage, maxHistoryPage);
  const pageStart = (safePage - 1) * pageSize;
  const pageSessions = visibleSessions.slice(pageStart, pageStart + pageSize);
  const pendingCount = sessions.filter((s) => s.pendingSync).length;
  const cleanActive = Boolean(active && settings.cleanScreen);
  const elapsed = active ? elapsedSeconds(active, nowEpoch) : 0;
  const remaining = active ? Math.max(0, active.durationSeconds - elapsed) : 0;
  const progress = active
    ? Math.min(100, (elapsed / active.durationSeconds) * 100)
    : 0;
  const ringCircumference = 754;
  const ringOffset = ringCircumference * (1 - progress / 100);

  function syncLineText(): string {
    if (syncing) return t.syncing;
    if (me.status === 'local' || !online || syncStatus === 'offline') {
      return t.syncOffline;
    }
    if (syncStatus === 'error') return t.syncError;
    if (pendingCount > 0) return t.syncPending(pendingCount);
    if (lastAttemptAt !== null) return t.syncAllSynced;
    return t.neverSynced;
  }

  const showSyncRetry =
    !syncing &&
    (syncStatus === 'error' ||
      syncStatus === 'offline' ||
      me.status === 'local' ||
      pendingCount > 0);

  const syncLine = (
    <>
      <AppIcon icon={RefreshCw} size={16} className={syncing ? 'spin' : undefined} />
      {syncLineText()}
      {lastAttemptAt !== null && (
        <span>
          ·{' '}
          {t.syncLastAttempt(
            formatRelativeTime(new Date(lastAttemptAt).toISOString(), locale),
          )}
        </span>
      )}
      {showSyncRetry && (
        <button
          type="button"
          className="ghost small"
          onClick={() => {
            if (me.status === 'local') {
              void refreshMe().catch((err) => {
                if (err instanceof ApiError) {
                  setMe({ status: 'anonymous', registrationOpen: false });
                } else {
                  setSyncStatus('offline');
                }
              });
            } else {
              void syncNow();
            }
          }}
        >
          <AppIcon icon={RefreshCw} size={16} />
          {t.syncRetry}
        </button>
      )}
    </>
  );

  return (
    <main className={`app view-${view} ${cleanActive ? 'clean' : ''}`}>
      {!cleanActive && (
        <div className="rail">
          <header className="brand row-between">
            <div>
              <h1>Stay Focused</h1>
              <p className="muted">{t.hello(me.displayName)}</p>
            </div>
            <div className="row header-actions">
              <ThemeToggle
                value={themePref}
                onChange={changeTheme}
                labels={{ light: t.themeLight, dark: t.themeDark, system: t.themeSystem }}
              />
              <button
                type="button"
                className="ghost"
                aria-label={t.logout}
                onClick={() => void logout()}
              >
                <AppIcon icon={LogOut} />
                <span className="logout-label">{t.logout}</span>
              </button>
            </div>
          </header>

          <nav className="tabs" aria-label={t.tabsLabel}>
            {(
              [
                ['focus', t.tabFocus, Timer],
                ['history', t.tabHistory, History],
                ['settings', t.tabSettings, Settings2],
                ['account', t.tabAccount, KeyRound],
              ] as Array<[View, string, LucideIcon]>
            ).map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                className={view === key ? 'tab active' : 'tab'}
                onClick={() => setView(key)}
              >
                <AppIcon icon={icon} />
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}

      <div className="workspace">
        {!cleanActive && (
          <>
            {me.status === 'local' && (
              <p className="alert" role="status">
                <AppIcon icon={WifiOff} size={16} />{' '}
                <strong>{t.offlineModeTitle}</strong> · {t.offlineModeBody}
              </p>
            )}
            {recoveryCodesPanel}
            {notice && <p className="alert ok">{notice}</p>}
            {authError && (
              <p className="alert error" role="alert">
                {authError}
              </p>
            )}
          </>
        )}

      {view === 'focus' && (
        <section className="card focus-card">
          {active ? (
            <>
              <p className="intention">
                {(active.phase ?? 'focus') === 'break'
                  ? t.breakPhaseLabel
                  : active.intention || t.intentionFallback}
              </p>
              <div className="timer-ring-wrap">
                <svg className="timer-ring" viewBox="0 0 260 260" aria-hidden="true">
                  <circle className="timer-ring-track" cx="130" cy="130" r="120" />
                  <circle
                    className={
                      active.status === 'paused'
                        ? 'timer-progress paused'
                        : 'timer-progress'
                    }
                    cx="130"
                    cy="130"
                    r="120"
                    style={{ strokeDashoffset: ringOffset }}
                  />
                </svg>
                <p className="timer" aria-live="off">
                  {formatClock(remaining)}
                </p>
              </div>
              <p className="muted meta">
                {t.elapsedOf(
                  t.formatDuration(elapsed),
                  t.formatDuration(active.durationSeconds),
                )}
                {active.status === 'paused' ? ` · ${t.pausedWord}` : ''}
                {(active.phase ?? 'focus') === 'focus' &&
                  ` · ${t.distractions(active.distractions)}`}
              </p>
              <div className="row">
                <button type="button" className="primary" onClick={pauseOrResume}>
                  <AppIcon icon={active.status === 'running' ? Pause : Play} />
                  {active.status === 'running' ? t.pause : t.resume}
                </button>
                {(active.phase ?? 'focus') === 'focus' && (
                  <button type="button" onClick={addDistraction}>
                    <AppIcon icon={Zap} />
                    {t.distractionButton}
                  </button>
                )}
                <button
                  type="button"
                  className="danger"
                  onClick={() => finishSession(false)}
                >
                  <AppIcon icon={Square} />
                  {(active.phase ?? 'focus') === 'break'
                    ? t.skipBreak
                    : t.endButton}
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="sr-only">{t.newSessionSr}</h2>
              <div className="presets" role="group" aria-label={t.subjectLabel}>
                <button
                  type="button"
                  aria-pressed={selectedSubjectId === null}
                  className={selectedSubjectId === null ? 'preset active' : 'preset'}
                  onClick={() => setSelectedSubjectId(null)}
                >
                  {t.subjectNone}
                </button>
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    aria-pressed={selectedSubjectId === subject.id}
                    className={
                      selectedSubjectId === subject.id ? 'preset active' : 'preset'
                    }
                    onClick={() => setSelectedSubjectId(subject.id)}
                  >
                    {subject.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="preset"
                  disabled={me.status === 'local'}
                  title={me.status === 'local' ? t.offlineAction : undefined}
                  onClick={() => setNewSubjectOpen((open) => !open)}
                >
                  <AppIcon icon={Plus} size={16} />
                  {t.newSubject}
                </button>
              </div>
              {me.status === 'local' && (
                <p className="muted">{t.offlineAction}</p>
              )}
              {newSubjectOpen && (
                <form className="row" onSubmit={submitNewSubject}>
                  <input
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder={t.newSubjectPlaceholder}
                    maxLength={64}
                    autoComplete="off"
                    required
                  />
                  <button
                    type="submit"
                    className="primary small"
                    disabled={me.status === 'local'}
                  >
                    {t.createSubject}
                  </button>
                </form>
              )}
              <div className="presets" role="group" aria-label={t.durationLabel}>
                {[25, 50, 90].map((min) => (
                  <button
                    key={min}
                    type="button"
                    aria-pressed={presetMinutes === min && !customMinutes}
                    className={presetMinutes === min && !customMinutes ? 'preset active' : 'preset'}
                    onClick={() => {
                      setPresetMinutes(min);
                      setCustomMinutes('');
                    }}
                  >
                    {min} min
                  </button>
                ))}
                <label className="custom-min">
                  <span className="sr-only">{t.customDurationSr}</span>
                  <input
                    type="number"
                    min={1}
                    max={24 * 60}
                    inputMode="numeric"
                    placeholder={t.customDurationPlaceholder}
                    value={customMinutes}
                    aria-invalid={customInvalid}
                    aria-describedby={
                      customInvalid ? 'custom-duration-error' : undefined
                    }
                    onChange={(e) => setCustomMinutes(e.target.value)}
                  />
                  min
                </label>
              </div>
              {customInvalid && (
                <p id="custom-duration-error" className="alert error" role="alert">
                  {t.customDurationInvalid}
                </p>
              )}

              <label className="field">
                <span>{t.intentionLabel}</span>
                <input
                  value={intention}
                  onChange={(e) => setIntention(e.target.value)}
                  maxLength={500}
                  placeholder={t.intentionPlaceholder}
                  autoComplete="off"
                />
              </label>

              <button
                type="button"
                className="primary big"
                disabled={customInvalid || !effectiveMinutes || effectiveMinutes <= 0}
                onClick={startFocus}
              >
                <AppIcon icon={Play} size={20} />
                {customInvalid
                  ? t.startFocusInvalid
                  : t.startFocus(effectiveMinutes)}
              </button>
            </>
          )}
        </section>
      )}

      {!cleanActive && view === 'focus' && (
        <section className="card summary-card">
          <h2>{t.todayTitle}</h2>
          <p className="big-number">{t.formatDuration(todaySeconds)}</p>
          <p className="muted">
            {t.todaySummary(
              todaySessions.length,
              todaySessions.filter((s) => s.completed).length,
            )}
          </p>
          <div className="goal-progress">
            <div
              className="goal-progress-track"
              role="progressbar"
              aria-label={t.dailyGoalLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={todayGoal.percent}
            >
              <div
                className="goal-progress-fill"
                style={{ width: `${todayGoal.percent}%` }}
              />
            </div>
            <p className="muted">
              {todayGoal.met
                ? t.dailyGoalMet
                : t.dailyGoalProgress(
                    t.formatDuration(todaySeconds),
                    t.formatDuration(settings.dailyGoalMinutes * 60),
                  )}
            </p>
          </div>
          <p className="muted sync-line">
            {syncLine}
          </p>
          {dueReviews.length > 0 && (
            <div>
              <p>
                <strong>
                  {t.reviewsDueTitle} ({dueReviews.length})
                </strong>
              </p>
              <ul className="history-list">
                {dueReviews.map((review) => (
                  <li key={review.id}>
                    <div>
                      <strong>{review.topic}</strong>
                      <span className="muted">
                        {[
                          review.subjectLabel,
                          t.lastUsed(formatRelativeTime(review.dueAt, locale)),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="primary small"
                        onClick={() => startReviewSession(review)}
                      >
                        <AppIcon icon={Play} size={16} />
                        {t.startReview}
                      </button>
                      {(['again', 'hard', 'good', 'easy'] as ReviewGrade[]).map(
                        (grade) => (
                          <button
                            key={grade}
                            type="button"
                            className="ghost small"
                            onClick={() => void completeReview(review, grade)}
                          >
                            {reviewGradeLabel(grade)}
                          </button>
                        ),
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {!cleanActive && view === 'history' && (
        <section className="card history-card">
          <h2>{t.historyTitle}</h2>
          <p className="muted">
            {t.historyToday(t.formatDuration(todaySeconds), todaySessions.length)}
          </p>
          {me.status === 'local' && <p className="muted">{t.offlineAction}</p>}
          <div className="history-stats">
          <div className="week-chart">
            {weekDays.map((day) => (
              <div
                key={day.date.toISOString()}
                className="week-day"
                title={`${formatDateTime(day.date.toISOString(), locale)} · ${t.formatDuration(day.totalSeconds)}`}
              >
                <div className="week-bar-track">
                  <div
                    className="week-bar"
                    style={{
                      height:
                        weekMaxSeconds > 0 && day.totalSeconds > 0
                          ? `${Math.max(8, Math.round((day.totalSeconds / weekMaxSeconds) * 100))}%`
                          : '0%',
                    }}
                  />
                </div>
                <span className={day.isToday ? 'week-label today' : 'week-label'}>
                  {new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
                    day.date,
                  )}
                </span>
                <span className="muted week-value">
                  {day.totalSeconds > 0 ? t.formatDuration(day.totalSeconds) : '–'}
                </span>
              </div>
            ))}
          </div>
          <p className="muted">
            {t.weeklySummary(
              t.formatDuration(weekTotalSeconds),
              weekCompleted,
              t.formatDuration(Math.round(weekTotalSeconds / 7)),
            )}
          </p>
          <div className="consistency">
            <p>
              <strong className="streak-line">
                <AppIcon icon={Flame} size={16} />
                {t.currentStreak(streaks.current)} ·{' '}
                {t.longestStreak(streaks.longest)}
              </strong>
            </p>
            <p>
              <strong>
                {monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}
              </strong>{' '}
              <span className="muted">
                · {t.monthSummary(monthActiveDays, monthLabel)}
              </span>
            </p>
            <div
              className="month-calendar"
              role="img"
              aria-label={t.monthSummary(monthActiveDays, monthLabel)}
            >
              <div className="month-weekdays" aria-hidden="true">
                {weekDayLabels.map((label, index) => (
                  <span key={index}>{label}</span>
                ))}
              </div>
              <div className="month-grid">
                {Array.from({ length: monthOffset }, (_, index) => (
                  <span key={`blank-${index}`} className="month-day month-day-blank" />
                ))}
                {monthDays.map((day) => (
                  <span
                    key={day.key}
                    className={`month-day heat-${heatLevel(day.totalSeconds, settings.dailyGoalMinutes)}${
                      day.isToday ? ' heat-today' : ''
                    }${day.isFuture ? ' month-day-future' : ''}`}
                    aria-hidden="true"
                    title={`${formatDateTime(day.date.toISOString(), locale)} · ${t.formatDuration(day.totalSeconds)}`}
                  >
                    <span className="month-day-number">{day.date.getDate()}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="heatmap-legend muted" aria-hidden="true">
              <span>{t.heatmapLess}</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span key={level} className={`heat heat-${level}`} />
              ))}
              <span>{t.heatmapMore}</span>
            </div>
          </div>
          {weekBySubject.length > 0 && (
            <div>
              <p>
                <strong>{t.weekBySubject}</strong>
              </p>
              <ul className="subject-totals">
                {weekBySubject.map((entry) => (
                  <li key={entry.key}>
                    <span>{entry.label}</span>
                    <span>{t.formatDuration(entry.totalSeconds)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          </div>
          <div className="history-sessions">
          {subjects.length > 0 && (
            <div className="presets" role="group" aria-label={t.subjectLabel}>
              <button
                type="button"
                aria-pressed={historySubjectFilter === 'all'}
                className={historySubjectFilter === 'all' ? 'preset active' : 'preset'}
                onClick={() => {
                  setHistorySubjectFilter('all');
                  setHistoryPage(1);
                }}
              >
                {t.subjectAll}
              </button>
              <button
                type="button"
                aria-pressed={historySubjectFilter === '__none__'}
                className={
                  historySubjectFilter === '__none__' ? 'preset active' : 'preset'
                }
                onClick={() => {
                  setHistorySubjectFilter('__none__');
                  setHistoryPage(1);
                }}
              >
                {t.subjectNone}
              </button>
              {subjects.map((subject) => (
                <button
                  key={subject.id}
                  type="button"
                  aria-pressed={historySubjectFilter === subject.id}
                  className={
                    historySubjectFilter === subject.id ? 'preset active' : 'preset'
                  }
                  onClick={() => {
                    setHistorySubjectFilter(subject.id);
                    setHistoryPage(1);
                  }}
                >
                  {subject.name}
                </button>
              ))}
            </div>
          )}
          {sessions.length === 0 ? (
            <p className="muted">{t.historyEmpty}</p>
          ) : visibleSessions.length === 0 ? (
            <p className="muted">{t.noSessionsForSubject}</p>
          ) : (
            <ul className="history-list">
              {pageSessions.map((s) => (
                <li key={s.id}>
                  <div>
                    <strong>{s.intention || t.intentionFallback}</strong>
                    <span className="muted">
                      {formatDateTime(s.endedAt, locale)}
                      {s.subjectLabel ? ` · ${s.subjectLabel}` : ''} ·{' '}
                      {t.elapsedOf(
                        t.formatDuration(s.actualSeconds),
                        t.formatDuration(s.plannedSeconds),
                      )}{' '}
                      · {s.completed ? t.completedWord : t.partialWord}
                      {s.distractions > 0 ? ` · ${t.distractions(s.distractions)}` : ''}
                    </span>
                    {schedulingSessionId === s.id && (
                      <div className="row" role="group" aria-label={t.scheduleReview}>
                        {(['again', 'hard', 'good', 'easy'] as ReviewGrade[]).map(
                          (grade) => (
                            <button
                              key={grade}
                              type="button"
                              className="ghost small"
                              onClick={() => void scheduleReview(s.id, grade)}
                            >
                              {reviewGradeLabel(grade)}
                            </button>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                  <div className="row">
                    {s.completed &&
                      (scheduledSourceIds.has(s.id) ? (
                        <button type="button" className="ghost small" disabled>
                          <AppIcon icon={CalendarCheck} size={16} />
                          {t.reviewScheduled}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ghost small"
                          aria-label={t.scheduleReview}
                          title={
                            me.status === 'local'
                              ? t.offlineAction
                              : t.scheduleReview
                          }
                          disabled={me.status === 'local'}
                          onClick={() =>
                            setSchedulingSessionId((current) =>
                              current === s.id ? null : s.id,
                            )
                          }
                        >
                          <AppIcon icon={CalendarPlus} size={16} />
                        </button>
                      ))}
                    <span className={s.pendingSync ? 'badge pending' : 'badge'}>
                      {s.pendingSync ? t.pendingBadge : t.syncedBadge}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {visibleSessions.length > pageSize && (
            <div className="pagination">
              <button
                type="button"
                className="ghost small"
                disabled={safePage <= 1}
                onClick={() => setHistoryPage((current) => Math.max(1, current - 1))}
              >
                {t.paginationPrevious}
              </button>
              <span className="muted">
                {t.paginationPage(safePage, maxHistoryPage)}
              </span>
              <button
                type="button"
                className="ghost small"
                disabled={safePage >= maxHistoryPage}
                onClick={() => setHistoryPage((current) => Math.min(maxHistoryPage, current + 1))}
              >
                {t.paginationNext}
              </button>
            </div>
          )}
          </div>
        </section>
      )}

      {!cleanActive && view === 'account' &&
        (me.status === 'local' ? (
          <section className="card">
            <h2>{t.accountTitle}</h2>
            <p className="alert" role="status">
              <AppIcon icon={WifiOff} size={16} />{' '}
              <strong>{t.offlineModeTitle}</strong> · {t.offlineModeBody}
            </p>
            <p className="muted">{t.accountIntro(me.displayName)}</p>
          </section>
        ) : (
          <>
          <div className="account-column">
          <section className="card">
            <h2>{t.accountTitle}</h2>
            <p className="muted">{t.accountIntro(me.displayName)}</p>
            <button
              type="button"
              className="primary"
              disabled={authBusy !== null}
              onClick={() => void registerPasskeyFlow()}
            >
              <AppIcon icon={Fingerprint} />
              {authBusy === 'register' ? t.waitingPasskey : t.addPasskeyButton}
            </button>
            <p className="muted">{t.addPasskeyHint}</p>
          </section>
          <section className="card">
            <h2>{t.credentialsTitle}</h2>
            {credentialsLoading ? (
              <p className="muted">{t.loading}</p>
            ) : credentials.length === 0 ? (
              <p className="muted">{t.noCredentials}</p>
            ) : (
              <ul className="history-list">
                {credentials.map((cred) => (
                  <li key={cred.id}>
                    <div>
                      {editingId === cred.id ? (
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          maxLength={64}
                          aria-label={t.deviceNameLabel}
                        />
                      ) : (
                        <strong className="cred-name">
                          <AppIcon icon={KeyRound} size={16} />
                          {cred.deviceName}
                        </strong>
                      )}
                      <span className="muted">
                        {cred.deviceType === 'multi_device'
                          ? t.credentialMulti
                          : cred.deviceType === 'single_device'
                            ? t.credentialSingle
                            : t.credentialGeneric}
                        {cred.backedUp ? ` · ${t.backupActiveSuffix}` : ''}
                        <br />
                        {t.createdAt(formatDateTime(cred.createdAt, locale))}
                        {cred.lastUsedAt
                          ? ` · ${t.lastUsed(formatDateTime(cred.lastUsedAt, locale))}`
                          : ''}
                      </span>
                    </div>
                    <div className="row">
                      {editingId === cred.id ? (
                        <>
                          <button type="button" onClick={() => void saveCredentialName(cred.id)}>
                            <AppIcon icon={Check} />
                            {t.saveButton}
                          </button>
                          <button type="button" className="ghost" onClick={() => setEditingId(null)}>
                            <AppIcon icon={X} />
                            {t.cancelButton}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="ghost small"
                            onClick={() => {
                              setEditingId(cred.id);
                              setEditingName(cred.deviceName);
                            }}
                          >
                            <AppIcon icon={Pencil} size={16} />
                            {t.renameButton}
                          </button>
                          <button
                            type="button"
                            className="danger small"
                            onClick={() => void removeCredential(cred)}
                          >
                            <AppIcon icon={Trash2} size={16} />
                            {t.removeButton}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card">
            <h2>{t.backupCodesTitle}</h2>
            <p className="muted">{t.backupCodesBody}</p>
            <button type="button" onClick={() => void regenerateCodes()}>
              <AppIcon icon={RefreshCw} />
              {t.regenerateCodesButton}
            </button>
          </section>
          </div>
          {accountError && (
            <p className="alert error" role="alert">
              {accountError}
            </p>
          )}
          <div className="account-column">
          <section className="card">
            <h2 className="heading-icon">
              <AppIcon icon={MonitorSmartphone} size={20} /> {t.addDeviceTitle}
            </h2>
            <p className="muted">{t.addDeviceBody}</p>
            {enrollmentCode ? (
              <>
                <p className="device-code">{enrollmentCode.code}</p>
                <p className="muted">
                  {t.deviceCodeExpires(
                    formatDateTime(enrollmentCode.expiresAt, locale),
                  )}
                </p>
                <div>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setEnrollmentCode(null)}
                  >
                    <AppIcon icon={X} />
                    {t.closeButton}
                  </button>
                </div>
              </>
            ) : (
              <div>
                <button type="button" onClick={() => void generateEnrollmentCode()}>
                  <AppIcon icon={KeyRound} />
                  {t.generateDeviceCode}
                </button>
              </div>
            )}
          </section>
          <section className="card">
            <h2 className="heading-icon">
              <AppIcon icon={MonitorSmartphone} size={20} /> {t.sessionsTitle}
            </h2>
            <p className="muted">{t.sessionsBody}</p>
            {sessionsLoading ? (
              <p className="muted">{t.loading}</p>
            ) : activeSessions.length === 0 ? (
              <p className="muted">{t.noSessions}</p>
            ) : (
              <>
                {activeSessions.some((s) => !s.isCurrent) && (
                  <div>
                    <button
                      type="button"
                      className="danger small"
                      onClick={() => void revokeOtherSessions()}
                    >
                      <AppIcon icon={LogOut} size={16} />
                      {t.revokeOthers}
                    </button>
                  </div>
                )}
                <ul className="history-list">
                  {activeSessions.map((session, index) => {
                    const location = [session.city, session.country]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={session.id ?? `${session.createdAt}-${index}`}>
                        <div>
                          <strong className="cred-name">
                            <AppIcon
                              icon={deviceIconForLabel(session.deviceLabel)}
                              size={16}
                            />
                            {session.deviceLabel ?? t.unknownDevice}
                          </strong>
                          <span className="muted">
                            {[location, authMethodLabel(session.authMethod)]
                              .filter(Boolean)
                              .join(' · ')}
                            <br />
                            {t.lastUsed(
                              formatRelativeTime(session.lastSeenAt, locale),
                            )}{' '}
                            · {t.createdAt(
                              formatDateTime(session.createdAt, locale),
                            )}
                          </span>
                        </div>
                        {session.isCurrent ? (
                          <span className="badge">{t.currentDevice}</span>
                        ) : (
                          session.id && (
                            <button
                              type="button"
                              className="danger small"
                              onClick={() => void revokeSession(session)}
                            >
                              <AppIcon icon={X} size={16} />
                              {t.revokeSession}
                            </button>
                          )
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
          </div>
          </>
        ))}

      {!cleanActive && view === 'settings' && (
        <>
          <section className="card">
            <h2>{t.preferencesTitle}</h2>
            <p className="muted">{t.preferencesBody}</p>
            <div className="pref-row">
              <span>{t.syncStatus}</span>
              <span className="muted sync-line">{syncLine}</span>
            </div>
            <div className="pref-row">
              <span>{t.appearanceTitle}</span>
              <ThemeToggle
                value={themePref}
                onChange={changeTheme}
                labels={{ light: t.themeLight, dark: t.themeDark, system: t.themeSystem }}
              />
            </div>
            <div className="pref-row">
              <span>{t.languageTitle}</span>
              <LanguageToggle
                value={localePref}
                onChange={changeLocale}
                labels={{
                  'pt-BR': t.languagePortuguese,
                  en: t.languageEnglish,
                  system: t.languageSystem,
                }}
              />
            </div>
            <div className="pref-row">
              <span>{t.dailyGoalLabel}</span>
              <label className="pref-setting">
                <AppIcon icon={Target} size={16} />
                <select
                  value={settings.dailyGoalMinutes}
                  aria-label={t.dailyGoalLabel}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      dailyGoalMinutes: Number(e.target.value),
                    })
                  }
                >
                  {[30, 60, 120, 180].map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {t.formatDuration(minutes * 60)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
          <section className="card">
            <h2>{t.sessionPreferencesTitle}</h2>
            <label className="pref-setting">
              <input
                type="checkbox"
                checked={settings.sound}
                onChange={(e) =>
                  updateSettings({ ...settings, sound: e.target.checked })
                }
              />{' '}
              <AppIcon icon={Volume2} size={16} />
              {t.soundLabel}
            </label>
            <label className="pref-setting">
              <input
                type="checkbox"
                checked={settings.cleanScreen}
                onChange={(e) =>
                  updateSettings({ ...settings, cleanScreen: e.target.checked })
                }
              />{' '}
              <AppIcon icon={Maximize} size={16} />
              {t.cleanScreenLabel}
            </label>
            <label className="pref-setting">
              <input
                type="checkbox"
                checked={settings.keepScreenAwake}
                onChange={(e) => {
                  const checked = e.target.checked;
                  updateSettings({ ...settings, keepScreenAwake: checked });
                  if (checked && activeRef.current?.status === 'running') {
                    void acquireWakeLock();
                  } else {
                    void releaseWakeLock();
                  }
                }}
              />{' '}
              <AppIcon icon={Eye} size={16} />
              {t.keepScreenAwake}
            </label>
            <label className="pref-setting">
              <input
                type="checkbox"
                checked={settings.breaksEnabled}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    breaksEnabled: e.target.checked,
                  })
                }
              />{' '}
              <AppIcon icon={Coffee} size={16} />
              {t.breaksEnabled}
            </label>
            {settings.breaksEnabled && (
              <span className="muted break-hint">
                {t.breaksForFocus(
                  t.formatDuration(Math.round(breakHintMinutes * 60)),
                  t.formatDuration(
                    Math.min(
                      20 * 60,
                      Math.max(60, Math.round(breakHintMinutes * 60 * 0.2)),
                    ),
                  ),
                )}
              </span>
            )}
            <label className="pref-setting">
              <AppIcon icon={Waves} size={16} />
              {t.ambienceLabel}
              <select
                value={settings.ambience}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    ambience: e.target.value as AmbienceKind,
                  })
                }
              >
                <option value="off">{t.ambienceOff}</option>
                <option value="rain">{t.ambienceRain}</option>
                <option value="ocean">{t.ambienceOcean}</option>
                <option value="brown">{t.ambienceBrown}</option>
              </select>
            </label>
            {settings.ambience !== 'off' && (
              <label className="pref-setting volume-label">
                {t.ambienceVolume}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(settings.ambienceVolume * 100)}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      ambienceVolume: Number(e.target.value) / 100,
                    })
                  }
                />
              </label>
            )}
          </section>
        </>
      )}

      </div>
    </main>
  );
}
