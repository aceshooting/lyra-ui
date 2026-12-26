import { composedAccessibilityText, composedAccessibilityTextResult } from '../../../internal/accessibility-visibility.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { attributeOf, hasAttributeOf, localNameOf } from '../../../internal/safe-dom-read.js';

/** Longest name or text snippet a label carries, in code points, before it is truncated. */
const ELEMENT_PICKER_LABEL_TEXT_MAX = 40;

const ELLIPSIS = '…';

/**
 * Collapses every whitespace run to one space, trims, and cuts the result to at most `max` code
 * points, ending a cut string with an ellipsis that counts toward `max`. Never splits a surrogate
 * pair. A non-positive or non-finite `max` yields an empty string.
 * @internal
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
interface ElementLabelParts {
  /** The element's local name. */
  readonly tag: string;
  /** Its accessible name or visible text, already free of form-control values. */
  readonly text: string;
}

/**
 * The short label of a picked element: its local name, followed by its normalized name or text in
 * quotes when there is any, for example `button "Save draft"`.
 * @internal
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
function isValueBearingElement(element: Element): boolean {
  if (VALUE_ELEMENTS.has(localNameOf(element))) return true;
  // Compared with `true`: a form control named like the property replaces it with an element.
  if ((element as HTMLElement).isContentEditable === true) return true;
  const ctor = element.constructor as { formAssociated?: unknown };
  return ctor.formAssociated === true;
}

const TEXT_OPTIONS = {
  maxCharacters: 400,
  maxNodes: 512,
  shouldPrune: isValueBearingElement,
};

function referencedText(element: Element): string {
  if (!hasAttributeOf(element, 'aria-labelledby')) return '';
  const name = composedAccessibilityTextResult(element, {
    ...TEXT_OPTIONS,
    requireRendered: false,
    shouldPrune: candidate => candidate !== element && isValueBearingElement(candidate),
    // Follow the explicit relationship, including hidden labels, without treating the control's
    // own descendants as a name when the relationship is empty or broken.
    shouldPruneNode: node => node !== element,
  });
  return name.referencedElements.size > 0 ? name.text : '';
}

/**
 * The name of a value-bearing control from its labelling only: `aria-label`, `aria-labelledby`,
 * associated `<label>` elements, then `title`. Its value, placeholder and option text are never read.
 */
function controlName(element: Element): string {
  const ariaLabel = attributeOf(element, 'aria-label')?.trim();
  if (ariaLabel) return ariaLabel;
  const referenced = referencedText(element).trim();
  if (referenced) return referenced;
  const labels = (element as { labels?: NodeListOf<HTMLLabelElement> | null }).labels;
  if (labels && labels.length > 0) {
    const text = composedAccessibilityText([...labels], { ...TEXT_OPTIONS, referencedRoots: true }).trim();
    if (text) return text;
  }
  return attributeOf(element, 'title')?.trim() ?? '';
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
    : composedAccessibilityText(element, TEXT_OPTIONS) || (attributeOf(element, 'title') ?? '');
  return formatElementLabel({ tag: localNameOf(element), text });
}
