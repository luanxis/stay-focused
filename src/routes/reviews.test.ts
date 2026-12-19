import { describe, expect, it } from 'vitest';
import { nextIntervalDays } from './reviews';

describe('nextIntervalDays', () => {
  it('resets to 1 day on "again" at any repetition', () => {
    expect(nextIntervalDays('again', 1, 0)).toBe(1);
    expect(nextIntervalDays('again', 20, 5)).toBe(1);
  });

  it('uses fixed first steps when repetitions is 0', () => {
    expect(nextIntervalDays('hard', 1, 0)).toBe(2);
    expect(nextIntervalDays('good', 1, 0)).toBe(4);
    expect(nextIntervalDays('easy', 1, 0)).toBe(7);
  });

  it('scales the current interval by grade on later repetitions', () => {
    expect(nextIntervalDays('hard', 10, 1)).toBe(12); // x1.2
    expect(nextIntervalDays('good', 10, 1)).toBe(15); // x1.5
    expect(nextIntervalDays('easy', 10, 1)).toBe(20); // x2
  });

  it('enforces per-grade minimums when scaling tiny intervals', () => {
    expect(nextIntervalDays('hard', 1, 1)).toBe(2);
    expect(nextIntervalDays('good', 1, 1)).toBe(2);
    expect(nextIntervalDays('easy', 1, 1)).toBe(3);
  });

  it('caps the interval at 30 days', () => {
    expect(nextIntervalDays('easy', 20, 2)).toBe(30);
    expect(nextIntervalDays('good', 25, 3)).toBe(30);
    expect(nextIntervalDays('hard', 30, 4)).toBe(30);
  });
});
