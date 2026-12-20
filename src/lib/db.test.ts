import { describe, expect, it } from 'vitest';
import { parseTransports } from './db';

describe('parseTransports', () => {
  it('parses a JSON array of strings', () => {
    expect(parseTransports('["usb","nfc","internal"]')).toEqual([
      'usb',
      'nfc',
      'internal',
    ]);
    expect(parseTransports('[]')).toEqual([]);
  });

  it('returns [] for invalid JSON', () => {
    expect(parseTransports('not json')).toEqual([]);
    expect(parseTransports('')).toEqual([]);
    expect(parseTransports('["usb"')).toEqual([]);
  });

  it('returns [] when the JSON value is not an array', () => {
    expect(parseTransports('{"usb":true}')).toEqual([]);
    expect(parseTransports('"usb"')).toEqual([]);
    expect(parseTransports('42')).toEqual([]);
    expect(parseTransports('null')).toEqual([]);
  });

  it('keeps only string entries from a mixed array', () => {
    expect(
      parseTransports('["usb",1,null,"internal",{"x":1},["nfc"],true]'),
    ).toEqual(['usb', 'internal']);
  });
});
