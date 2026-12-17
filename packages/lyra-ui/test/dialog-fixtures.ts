

// A stand-in for a slotted component (e.g. lr-combobox) whose real
// focusable target lives inside its own shadow root rather than the host
// tag's light-DOM subtree. Mirrors lr-widget's identical test fixture,
// under a distinct tag name so both test files can register their own copy
// in the same browser context.
export class DialogTestShadowInput extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const input = document.createElement('input');
    input.type = 'text';
    root.appendChild(input);
  }
}

export const animationDuration = (target: HTMLElement, id: string): number | undefined => {
  const animation = target.getAnimations().find((candidate) => candidate.id === id);
  const duration = animation?.effect?.getTiming().duration;
  return typeof duration === 'number' ? duration : undefined;
};
