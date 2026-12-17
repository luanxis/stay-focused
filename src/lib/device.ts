/**
 * Minimal User-Agent parser for display labels only (e.g. "Chrome · Windows").
 * The raw UA string is never stored — only the derived label.
 */
export function parseUserAgent(userAgent: string | undefined | null): string {
  const ua = userAgent ?? '';
  if (!ua) return 'Unknown device';

  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  if (browser && os) return `${browser} · ${os}`;
  return browser ?? os ?? 'Unknown device';
}

function detectBrowser(ua: string): string | null {
  if (/EdgiOS|EdgA|Edg\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/CriOS|Chrome\//.test(ua)) return 'Chrome';
  if (/FxiOS|Firefox\//.test(ua)) return 'Firefox';
  if (/Version\/[\d.]+.*Safari\//.test(ua)) return 'Safari';
  return null;
}

function detectOs(ua: string): string | null {
  if (/Windows NT/.test(ua)) return 'Windows';
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return null;
}
