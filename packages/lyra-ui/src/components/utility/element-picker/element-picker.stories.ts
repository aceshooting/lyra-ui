import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraElementPickDetail, LyraElementPicker } from './element-picker.class.js';
import '../../lr-element-picker.js';
import '../../lr-button.js';
import '../../lr-card.js';
import '../../lr-input.js';

const meta: Meta = {
  title: 'Utility/Element Picker',
  component: 'lr-element-picker',
  tags: ['autodocs'],
};

export default meta;

function startPicking(event: Event): void {
  const scope = (event.currentTarget as HTMLElement).closest('[data-picker-demo]')!;
  const picker = scope.querySelector<LyraElementPicker>('lr-element-picker')!;
  const output = scope.querySelector<HTMLOutputElement>('output')!;
  picker.addEventListener('lr-element-pick', (pick) => {
    output.value = `Picked ${(pick as CustomEvent<LyraElementPickDetail>).detail.label}`;
  }, { once: true });
  picker.addEventListener('lr-element-pick-cancel', () => { output.value = 'Cancelled'; }, { once: true });
  picker.active = true;
}

/** Press the button, then point at anything (including the inside of components) and click, or use
 * the arrow keys and Enter. Escape cancels. The toolbar is excluded from picking. */
export const Default: StoryObj = {
  render: () => html`
    <div data-picker-demo>
      <div class="toolbar">
        <lr-button @click=${startPicking}>Pick an element</lr-button>
        <output>Nothing picked yet</output>
      </div>
      <lr-card>
        <h3 slot="header">Quarterly report</h3>
        <p>Revenue grew in every region this quarter.</p>
        <lr-input label="Owner" value="Not shown in labels"></lr-input>
      </lr-card>
      <lr-element-picker exclude=".toolbar"></lr-element-picker>
    </div>
  `,
};

/** Right-to-left: ArrowLeft and ArrowRight swap, and the outline is placed with logical insets. */
export const RightToLeft: StoryObj = {
  render: () => html`
    <div data-picker-demo dir="rtl" lang="ar">
      <div class="toolbar">
        <lr-button @click=${startPicking}>اختر عنصرًا</lr-button>
        <output></output>
      </div>
      <lr-card><p>نص داخل البطاقة</p></lr-card>
      <lr-element-picker exclude=".toolbar"></lr-element-picker>
    </div>
  `,
};

/** Narrow allocation: the tooltip stays within the viewport and truncates long labels. */
export const Narrow: StoryObj = {
  render: () => html`
    <div data-picker-demo style="max-inline-size: 320px">
      <div class="toolbar">
        <lr-button @click=${startPicking}>Pick</lr-button>
        <output></output>
      </div>
      <p>A long paragraph whose label is cut to forty characters in the picker tooltip.</p>
      <lr-element-picker exclude=".toolbar"></lr-element-picker>
    </div>
  `,
};
