import type { ConditionBuilderField } from '../src/components/lr-condition-builder.js';

export const FIELDS: ConditionBuilderField[] = [
  { name: 'name', label: 'Name', type: 'string', placeholder: 'e.g. Acme' },
  { name: 'age', label: 'Age', type: 'number' },
  { name: 'active', label: 'Active', type: 'boolean' },
  { name: 'createdAt', label: 'Created', type: 'date' },
  {
    name: 'status',
    label: 'Status',
    type: 'enum',
    options: [
      { value: 'open', label: 'Open' },
      { value: 'closed', label: 'Closed' },
    ],
  },
];

export function setAndDispatch(target: HTMLElement, prop: string, value: unknown, eventName: string): void {
  (target as unknown as Record<string, unknown>)[prop] = value;
  target.dispatchEvent(new Event(eventName, { bubbles: true, composed: true }));
}
