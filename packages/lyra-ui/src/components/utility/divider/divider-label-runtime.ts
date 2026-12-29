import type { ReactiveControllerHost } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';

export interface DividerLabelRuntime {
  setEnabled(enabled: boolean): void;
  adopted(): void;
  slottedLabel(): string | undefined;
}

/**
 * Lazily loaded label text observer and accessibility visibility walker for labeled `<lr-divider>`
 * instances, keeping unlabeled dividers free of visibility-walking code.
 */
export function createDividerLabelRuntime(
  host: HTMLElement & ReactiveControllerHost,
  onChange: () => void,
): DividerLabelRuntime {
  const controller = new AccessibleTextController(host, [''], onChange, [], true, false, false);
  return {
    setEnabled(enabled: boolean): void {
      controller.setEnabled(enabled);
    },
    adopted(): void {
      controller.adopted();
    },
    slottedLabel(): string | undefined {
      const nodes: Node[] = [];
      for (let node = host.firstChild; node; node = node.nextSibling) {
        if (
          node.nodeType === 3 ||
          (node.nodeType === 1 && (attributeOf(node, 'slot') ?? '') === '')
        ) {
          nodes.push(node);
        }
      }
      const text = composedAccessibilityText(nodes, {
        ancestorBoundary: host,
        skipRootAncestorValidation: true,
        requireRendered: false,
      });
      return normalizeLabel(text.replace(/\s+/g, ' '));
    },
  };
}
