import { describe, expect, it } from 'vitest';
import { isDevFastStartEnabled } from './devFastStart';

describe('isDevFastStartEnabled', () => {
  it('returns false when DEV is false even if flag is true', () => {
    expect(
      isDevFastStartEnabled({
        DEV: false,
        MODE: 'production',
        VITE_DEV_FAST_START: 'true',
      }),
    ).toBe(false);
  });

  it('returns false when MODE is test even if DEV and flag are true', () => {
    expect(
      isDevFastStartEnabled({
        DEV: true,
        MODE: 'test',
        VITE_DEV_FAST_START: 'true',
      }),
    ).toBe(false);
  });

  it('returns true in dev mode for true, TRUE, and padded 1', () => {
    expect(
      isDevFastStartEnabled({
        DEV: true,
        MODE: 'development',
        VITE_DEV_FAST_START: 'true',
      }),
    ).toBe(true);
    expect(
      isDevFastStartEnabled({
        DEV: true,
        MODE: 'development',
        VITE_DEV_FAST_START: 'TRUE',
      }),
    ).toBe(true);
    expect(
      isDevFastStartEnabled({
        DEV: true,
        MODE: 'development',
        VITE_DEV_FAST_START: ' 1 ',
      }),
    ).toBe(true);
  });

  it('returns false in dev mode for false, 0, empty string, or undefined', () => {
    for (const value of ['false', '0', '', undefined]) {
      expect(
        isDevFastStartEnabled({
          DEV: true,
          MODE: 'development',
          VITE_DEV_FAST_START: value,
        }),
      ).toBe(false);
    }
  });

  it('returns false in Vitest with default env argument', () => {
    expect(isDevFastStartEnabled()).toBe(false);
  });
});
