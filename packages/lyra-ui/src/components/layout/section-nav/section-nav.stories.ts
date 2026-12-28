import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-section-nav.js';

const meta: Meta = { title: 'Layout/Section Nav', component: 'lr-section-nav', tags: ['autodocs'] };
export default meta;

export const ReadingSections: StoryObj = {
  render: () => html`<article id="reading-sections" style="block-size:20rem;overflow:auto;scroll-padding-block-start:var(--lr-size-4rem, 4rem)">
    <lr-section-nav for="reading-sections" label="Report sections"></lr-section-nav>
    <section id="summary" style="min-block-size:18rem"><h2>Summary</h2><p>Quarterly report highlights.</p></section>
    <details id="methods"><summary>Methods</summary><p>Sources and definitions.</p></details>
    <section id="results" style="min-block-size:18rem"><h2>Results</h2><p>Quarterly comparisons.</p></section>
  </article>`,
};
