import type { ComplexAttributeConverter } from 'lit';
import { finiteNumber } from './numbers.js';

export const timeStepConverter: ComplexAttributeConverter<number | 'any'> = {
  fromAttribute(value: string | null): number | 'any' {
    if (value === 'any') return 'any';
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 60;
  },
  toAttribute(value: number | 'any'): string {
    return String(value);
  },
};

/** Tests a clock or instant against a step in seconds, retaining fractional-millisecond grids. */
export function timeStepMismatch(milliseconds: number, base: number, step: number | 'any'): boolean {
  if (step === 'any') return false;
  const seconds = finiteNumber(Number(step), 60);
  const interval = (seconds > 0 ? seconds : 60) * 1000;
  const remainder = Math.abs((milliseconds - base) % interval);
  return remainder > 0.000_001 && interval - remainder > 0.000_001;
}
