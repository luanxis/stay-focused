let sentinel: WakeLockSentinel | null = null;

/**
 * Keeps the screen on while a focus session runs (Wake Lock API).
 * Best-effort: silently no-ops where unsupported or denied. The browser
 * releases the lock automatically when the document becomes hidden, so
 * callers re-acquire on visibility return while a timer is running.
 */
export async function acquireWakeLock(): Promise<void> {
  try {
    if (!('wakeLock' in navigator)) return;
    sentinel ??= await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
    });
  } catch {
    // Denied or interrupted: the timer keeps working either way.
  }
}

export async function releaseWakeLock(): Promise<void> {
  try {
    await sentinel?.release();
  } catch {
    // Already released.
  }
  sentinel = null;
}
