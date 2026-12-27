import { html, LitElement, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../src/internal/lyra-element.js';
import { installServerControlSupport } from '../../src/internal/server-control-gate.js';

const STEPS = [0, 1, 2, 3];
type State = Record<'text' | 'area' | 'box' | 'radio' | 'select', string | boolean | undefined>;

/** The served markup of the probe: every kind of native field in the state of step 0. */
export const servedFields = `<input id="text" value="0"><textarea id="area">0</textarea><input id="box" type="checkbox">${
  STEPS.map((step) => `<input id="radio${step}" type="radio" name="radio"${step ? '' : ' checked'}>`).join('')
}<select id="select">${STEPS.map((step) => `<option value="${step}"${step ? '' : ' selected'}>${step}</option>`).join('')}</select>`;

/** What each kind of field shows. */
export function shownState(root: ShadowRoot): State {
  return {
    text: root.querySelector<HTMLInputElement>('#text')!.value,
    area: root.querySelector('textarea')!.value,
    box: root.querySelector<HTMLInputElement>('#box')!.checked,
    radio: root.querySelector('input[type="radio"]:checked')?.id,
    select: root.querySelector('select')!.selectedOptions[0]?.value,
  };
}

/** Puts every field into the state of `step` as a visitor does: without the `value` or `checked` property of the element. */
export function visit(root: ShadowRoot, step: number): void {
  const native = (node: Element, property: string, value: unknown): void => {
    Reflect.set(Object.getPrototypeOf(node) as object, property, value, node);
    for (const type of ['input', 'change']) node.dispatchEvent(new Event(type, { bubbles: true }));
  };
  native(root.querySelector('#text')!, 'value', String(step));
  native(root.querySelector('#area')!, 'value', String(step));
  native(root.querySelector('#box')!, 'checked', step % 2 === 1);
  native(root.querySelector(`#radio${step}`)!, 'checked', true);
  native(root.querySelector('select')!, 'selectedIndex', step);
}

/** An element that renders every kind of field. With `adopts` it keeps the served nodes, as hydration does. */
export function defineFields(name: string, { adopts, wait }: { adopts: boolean; wait?: Promise<void> }): void {
  installServerControlSupport();
  class ServedFields extends LyraElement {
    static override properties = { step: { type: Number }, disabledRadio: { type: Number } };
    declare step: number;
    declare disabledRadio: number | undefined;
    /** The last state that an `input` event reported per kind. */
    readonly reported: Partial<State> = {};

    constructor() {
      super();
      this.step = 0;
    }

    protected override async scheduleUpdate(): Promise<void> {
      await wait;
      await super.scheduleUpdate();
    }

    override connectedCallback(): void {
      super.connectedCallback();
      this.shadowRoot!.addEventListener('input', (event) => {
        if (!this.hasUpdated) return;
        const { id, type } = event.target as HTMLInputElement;
        const kind = (type === 'radio' ? 'radio' : id) as keyof State;
        this.reported[kind] = shownState(this.shadowRoot!)[kind];
      });
    }

    protected override update(changed: PropertyValues): void {
      if (!adopts) {
        super.update(changed);
        return;
      }
      const root = this.shadowRoot!;
      const write = (selector: string, property: string, value: unknown): void => {
        const node = root.querySelector(selector) as unknown as Record<string, unknown>;
        if (node[property] !== value) node[property] = value;
      };
      write('#text', 'value', String(this.step));
      write('#area', 'value', String(this.step));
      write('#box', 'checked', this.step % 2 === 1);
      for (const step of STEPS) {
        write(`#radio${step}`, 'disabled', step === this.disabledRadio);
        write(`#radio${step}`, 'checked', step === this.step);
        write(`option[value="${step}"]`, 'selected', step === this.step);
      }
      (Object.getPrototypeOf(LitElement.prototype) as { update(this: LitElement, changed: PropertyValues): void }).update.call(this, changed);
    }

    override render(): TemplateResult {
      return html`<input id="text" .value=${live(String(this.step))}><textarea id="area" .value=${live(String(this.step))}></textarea>
        <input id="box" type="checkbox" .checked=${live(this.step % 2 === 1)}>
        ${STEPS.map((step) => html`<input id=${`radio${step}`} type="radio" name="radio" ?disabled=${step === this.disabledRadio} .checked=${live(step === this.step)}>`)}
        <select id="select">${STEPS.map((step) => html`<option value=${step} .selected=${live(step === this.step)}>${step}</option>`)}</select>`;
    }
  }
  customElements.define(name, ServedFields);
}
