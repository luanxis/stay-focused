import { describe, expect, it } from 'vitest';
import { parseUserAgent } from './device';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FIREFOX_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const EDGE_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 EdgA/120.0.0.0';

describe('parseUserAgent', () => {
  it('recognizes Chrome on Windows', () => {
    expect(parseUserAgent(CHROME_WINDOWS)).toBe('Chrome · Windows');
  });

  it('recognizes Firefox on Linux', () => {
    expect(parseUserAgent(FIREFOX_LINUX)).toBe('Firefox · Linux');
  });

  it('recognizes Safari on iPhone', () => {
    expect(parseUserAgent(SAFARI_IPHONE)).toBe('Safari · iOS');
  });

  it('recognizes Edge on Android', () => {
    expect(parseUserAgent(EDGE_ANDROID)).toBe('Edge · Android');
  });

  it('returns "Unknown device" for empty or missing input', () => {
    expect(parseUserAgent('')).toBe('Unknown device');
    expect(parseUserAgent(undefined)).toBe('Unknown device');
    expect(parseUserAgent(null)).toBe('Unknown device');
  });

  it('returns "Unknown device" for an unrecognized UA', () => {
    expect(parseUserAgent('curl/8.4.0')).toBe('Unknown device');
  });

  it('detects Edge before Chrome (Edge UAs also contain Chrome)', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
    expect(parseUserAgent(ua)).toBe('Edge · Windows');
  });

  it('detects Opera before Chrome', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0';
    expect(parseUserAgent(ua)).toBe('Opera · Windows');
  });

  it('detects Android before Linux (Android UAs also contain Linux)', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    expect(parseUserAgent(ua)).toBe('Chrome · Android');
  });

  it('detects Firefox on iOS (FxiOS)', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/121.0 Mobile/15E148 Safari/605.1.15';
    expect(parseUserAgent(ua)).toBe('Firefox · iOS');
  });

  it('detects Chrome on macOS', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    expect(parseUserAgent(ua)).toBe('Chrome · macOS');
  });

  it('falls back to whichever half is known', () => {
    expect(parseUserAgent('Chrome/120.0')).toBe('Chrome');
    expect(parseUserAgent('Windows NT 10.0')).toBe('Windows');
  });
});
