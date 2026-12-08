import { describe, expect, it } from 'vitest';
import {
  cmToInches,
  heightFromStorage,
  heightToStorage,
  inchesToCm,
  kgToLbs,
  lbsToKg,
  weightFromStorage,
  weightToStorage,
} from './units';

describe('weight and height precision', () => {
  it('keeps three-decimal kg and cm values instead of rounding to one decimal', () => {
    expect(weightToStorage('2.345', 'kg')).toBe('2.345');
    expect(heightToStorage('45.25', 'cm')).toBe('45.25');
  });

  it('preserves stored kg and cm values when displayed in the same unit', () => {
    expect(weightFromStorage('2.345', 'kg')).toBe('2.345');
    expect(heightFromStorage('45.25', 'cm')).toBe('45.25');
  });

  it('converts pounds and inches with three-decimal precision', () => {
    expect(weightToStorage('5', 'lbs')).toBe('2.268');
    expect(heightToStorage('18', 'inches')).toBe('45.72');
    expect(lbsToKg(5)).toBe(2.268);
    expect(inchesToCm(18)).toBe(45.72);
    expect(kgToLbs(2.345)).toBe(5.17);
    expect(cmToInches(45.25)).toBe(17.815);
  });
});
