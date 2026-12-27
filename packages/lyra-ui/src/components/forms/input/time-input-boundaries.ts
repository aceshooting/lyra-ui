import type { Placement } from '@floating-ui/dom';
import type { ComplexAttributeConverter } from 'lit';
import { isElementNode } from '../../../internal/dom-guards.js';
import type { TimeHourFormat } from './time-input-shared.js';

export const hourFormatConverter: ComplexAttributeConverter<TimeHourFormat> = {
  fromAttribute(value: string | null): TimeHourFormat {
    return value === '12' || value === '24' ? value : 'auto';
  },
  toAttribute(value: TimeHourFormat): string {
    return value;
  },
};

const PLACEMENTS = new Set<Placement>([
  'top',
  'top-start',
  'top-end',
  'right',
  'right-start',
  'right-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
]);

export const placementConverter: ComplexAttributeConverter<Placement> = {
  fromAttribute(value: string | null): Placement {
    return PLACEMENTS.has(value as Placement)
      ? (value as Placement)
      : 'bottom-start';
  },
  toAttribute(value: Placement): string {
    return value;
  },
};

/** Whether `value`, whatever a caller passed, is an element inside `container`. */
export function containsElement(container: Element | null, value: unknown): value is Element {
  if (!container || !isElementNode(value)) return false;
  try {
    // Calling a native Node method also rejects a structural lookalike that is not a real DOM node.
    return container.contains(value);
  } catch {
    return false;
  }
}
