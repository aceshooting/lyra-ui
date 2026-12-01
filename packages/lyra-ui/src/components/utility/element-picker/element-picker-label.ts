import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';

/** Longest name or text snippet a label carries, in code points, before it is truncated. */
export const ELEMENT_PICKER_LABEL_TEXT_MAX = 40;

const ELLIPSIS = '…';

/**
 * Collapses every whitespace run to one space, trims, and cuts the result to at most `max` code
 * points, ending a cut string with an ellipsis that counts toward `max`. Never splits a surrogate
 * pair. A non-positive or non-finite `max` yields an empty string.
 */
export function normalizeLabelText(text: string, max: number = ELEMENT_PICKER_LABEL_TEXT_MAX): string {
  if (!Number.isFinite(max) || max < 1) return '';
  const limit = Math.floor(max);
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  const points = Array.from(collapsed);
  if (points.length <= limit) return collapsed;
  return `${points.slice(0, limit - 1).join('').trimEnd()}${ELLIPSIS}`;
}

/** The parts a picker label is built from. */
export interface ElementLabelParts {
  /** The element's local name. */
  readonly tag: string;
  /** Its accessible name or visible text, already free of form-control values. */
  readonly text: string;
}

/**
 * The short label of a picked element: its local name, followed by its normalized name or text in
 * quotes when there is any, for example `button "Save draft"`.
 */
export function formatElementLabel(parts: ElementLabelParts, max: number = ELEMENT_PICKER_LABEL_TEXT_MAX): string {
  const tag = parts.tag.trim().toLowerCase();
  const text = normalizeLabelText(parts.text, max);
  return text ? `${tag} "${text}"` : tag;
}

const VALUE_ELEMENTS = new Set(['input', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'output']);

/**
 * Whether `element` renders a user-entered or selected value: a native form control, editable
 * content, or a form-associated custom element. Its text is never read into a label.
 */
export function isValueBearingElement(element: Element): boolean {
  if (VALUE_ELEMENTS.has(element.localName)) return true;
  if ((element as HTMLElement).isContentEditable) return true;
  const ctor = element.constructor as { formAssociated?: unknown };
  return ctor.formAssociated === true;
}

const TEXT_OPTIONS = {
  maxCharacters: 400,
  maxNodes: 512,
  shouldPrune: isValueBearingElement,
};

function referencedText(element: Element): string {
  const ids = element.getAttribute('aria-labelledby')?.trim().split(/\s+/u) ?? [];
  const root = element.getRootNode() as Document | ShadowRoot;
  const nodes: Element[] = [];
  for (const id of ids) {
    const target = typeof root.getElementById === 'function' ? root.getElementById(id) : null;
    if (target && target !== element) nodes.push(target);
  }
  return nodes.length > 0 ? composedAccessibilityText(nodes, { ...TEXT_OPTIONS, requireRendered: false }) : '';
}

/**
 * The name of a value-bearing control from its labelling only: `aria-label`, `aria-labelledby`,
 * associated `<label>` elements, then `title`. Its value, placeholder and option text are never read.
 */
function controlName(element: Element): string {
  const ariaLabel = element.getAttribute('aria-label')?.trim();
  if (ariaLabel) return ariaLabel;
  const referenced = referencedText(element).trim();
  if (referenced) return referenced;
  const labels = (element as { labels?: NodeListOf<HTMLLabelElement> | null }).labels;
  if (labels && labels.length > 0) {
    const text = composedAccessibilityText([...labels], TEXT_OPTIONS).trim();
    if (text) return text;
  }
  return element.getAttribute('title')?.trim() ?? '';
}

/**
 * The short description of `element` used by `lr-element-picker`: its tag plus its accessible
 * name, or its rendered text read through slots and open shadow roots. Form-control values and
 * editable content are never included.
 */
export function describePickedElement(element: Element): string {
  let insideControl = false;
  for (let current = flattenedParentElement(element); current; current = flattenedParentElement(current)) {
    if (isValueBearingElement(current)) {
      insideControl = true;
      break;
    }
  }
  // A part rendered inside a control (the displayed value of a custom select, say) is named by its
  // own labelling only, exactly like the control itself.
  const text = isValueBearingElement(element) || insideControl
    ? controlName(element)
    : composedAccessibilityText(element, TEXT_OPTIONS) || (element.getAttribute('title') ?? '');
  return formatElementLabel({ tag: element.localName, text });
}
