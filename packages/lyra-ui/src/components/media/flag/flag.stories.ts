import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import './flag-peer.js';
import '../../lr-popover.js';
import { languageToCountry, languageNativeName } from './language-map.js';

const meta: Meta = {
  title: 'Flag',
  component: 'lr-flag',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Gallery: Story = {
  render: () => html`
    <div style="display:flex; gap:1rem; align-items:center;">
      <lr-flag country="fr" label="France" style="height: 1.5rem"></lr-flag>
      <lr-flag language="en" label="English" style="height: 1.5rem"></lr-flag>
      <lr-flag language="de" label="German" shape="circle" style="--lr-flag-size: 1.5rem"></lr-flag>
      <lr-flag country="jp" label="Japan" shape="circle" style="--lr-flag-size: 1.5rem"></lr-flag>
    </div>
  `,
};

export const ThemeableFraming: Story = {
  render: () => html`
    <div style="display:flex; gap:1rem; align-items:center;">
      <lr-flag
        country="fr"
        aria-label="French flag in a wide frame"
        style="height: 3rem; --lr-flag-aspect-ratio: 2 / 1; --lr-flag-object-fit: contain;"
      ></lr-flag>
      <lr-flag country="jp" aria-label="Japanese flag in a circular frame" shape="circle" style="--lr-flag-size: 3rem;"></lr-flag>
    </div>
  `,
};

export const FidelityTiers: Story = {
  name: 'Fidelity tiers (compact / standard / detailed)',
  render: () => html`
    <div style="display:flex; gap:2rem; align-items:flex-end;">
      <div style="display:flex; flex-direction:column; align-items:center; gap:0.5rem;">
        <lr-flag country="es" fidelity="compact" label="Spain (compact)" style="height: 6rem"></lr-flag>
        <span><code>fidelity="compact"</code><br />~2 KB WebP · for icons</span>
      </div>
      <div style="display:flex; flex-direction:column; align-items:center; gap:0.5rem;">
        <lr-flag country="es" label="Spain (standard)" style="height: 6rem"></lr-flag>
        <span>default (standard)<br />~48 KB vector · for cards</span>
      </div>
      <div style="display:flex; flex-direction:column; align-items:center; gap:0.5rem;">
        <lr-flag country="es" fidelity="detailed" label="Spain (detailed)" style="height: 6rem"></lr-flag>
        <span><code>fidelity="detailed"</code><br />full vector · for hero display</span>
      </div>
    </div>
  `,
};

/**
 * A locale picker is a composition, not a component: `lr-popover` supplies the light-dismiss
 * surface, `lr-flag` the country mark, `languageNativeName()` the endonym (each locale named in its
 * own language, from `Intl.DisplayNames` — no name table ships), and `aria-current="true"` marks
 * the active choice. Which locales exist is the app's decision, so the app owns the list.
 */
export const LocalePicker: Story = {
  name: 'Locale picker recipe (popover + flag + native names)',
  render: () => {
    const locales = ['en', 'fr', 'de', 'pt-BR', 'ja', 'ar'];
    const current = 'fr';
    return html`
      <lr-popover placement="bottom-start">
        <button slot="trigger" style="display:flex; align-items:center; gap:0.5rem;">
          <lr-flag language=${current} label="" style="height: 1rem"></lr-flag>
          <span>${languageNativeName(current)}</span>
        </button>
        <ul role="list" style="list-style:none; margin:0; padding:0; min-width:12rem;">
          ${locales.map(
            (tag) => html`
              <li>
                <button
                  lang=${tag}
                  aria-current=${tag === current ? 'true' : 'false'}
                  style="display:flex; align-items:center; gap:0.6rem; width:100%; padding:0.4rem 0.6rem; border:0; background:transparent; font:inherit; text-align:start; cursor:pointer;"
                  @click=${() => console.log('locale selected', tag)}
                >
                  <lr-flag language=${tag} fidelity="compact" label="" style="height: 1rem"></lr-flag>
                  <span>${languageNativeName(tag)}</span>
                  <span style="margin-inline-start:auto; opacity:0.6;">${languageToCountry(tag)}</span>
                </button>
              </li>
            `,
          )}
        </ul>
      </lr-popover>
    `;
  },
};

/**
 * The bulk-registration scenario: a table listing every country, where each `<lr-flag>` resolving
 * itself would cost one loader-chunk fetch per flag. Registering a bulk resolver instead backs
 * every element on the page with a single shared map — one import, no `src` threading by hand:
 *
 * ```js
 * // one shared fetch, standard tier only — the detailed/compact tiers stay out of the graph
 * import '@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk-standard.js';
 * ```
 *
 * Import exactly one peer entry: `flag-peer.js` (per-code lazy, all three fidelity tiers),
 * `flag-peer-bulk.js` (one shared fetch, all three tiers reachable), or
 * `flag-peer-bulk-standard.js` (one shared fetch, standard tier only). Each registration replaces
 * the previous one, so importing two just makes whichever loaded last win. The standard-tier entry
 * is the right default for a grid like this one — nothing here switches `fidelity` per instance,
 * and routing bulk resolution through the package root instead pulls both other tiers' whole
 * lazy-chunk graph into the build. Its tradeoff is exactly that commitment:
 * `fidelity="compact"/"detailed"` on an individual element then resolves to that code's standard
 * asset.
 *
 * These docs register `flag-peer.js` so the fidelity stories above stay honest, so this grid
 * renders through that resolver — the markup is identical either way; only the registration
 * import changes.
 */
export const BulkRegistration: Story = {
  name: 'Bulk registration (many flags at once)',
  render: () => html`
    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(9rem, 1fr)); gap:0.6rem; max-width:48rem;">
      ${[
        ['ar', 'Argentina'],
        ['au', 'Australia'],
        ['br', 'Brazil'],
        ['ca', 'Canada'],
        ['ch', 'Switzerland'],
        ['cn', 'China'],
        ['de', 'Germany'],
        ['dk', 'Denmark'],
        ['eg', 'Egypt'],
        ['es', 'Spain'],
        ['fi', 'Finland'],
        ['fr', 'France'],
        ['gb', 'United Kingdom'],
        ['gr', 'Greece'],
        ['in', 'India'],
        ['it', 'Italy'],
        ['jp', 'Japan'],
        ['ke', 'Kenya'],
        ['mx', 'Mexico'],
        ['ng', 'Nigeria'],
        ['nl', 'Netherlands'],
        ['no', 'Norway'],
        ['pl', 'Poland'],
        ['pt', 'Portugal'],
        ['se', 'Sweden'],
        ['us', 'United States'],
        ['za', 'South Africa'],
      ].map(
        ([code, label]) => html`
          <div style="display:flex; align-items:center; gap:0.5rem;">
            <lr-flag country=${code} label=${label} style="height: 1.1rem"></lr-flag>
            <span>${label}</span>
          </div>
        `,
      )}
    </div>
  `,
};

export const LanguageSelector: Story = {
  name: 'Compact flags as menu icons',
  render: () => html`
    <ul style="list-style:none; margin:0; padding:0.5rem 0; width:14rem; border:1px solid var(--lr-color-border); border-radius:0.5rem; font-family:system-ui;">
      ${[
        ['es', 'Español'],
        ['fr', 'Français'],
        ['pt', 'Português'],
        ['hr', 'Hrvatski'],
        ['rs', 'Српски'],
      ].map(
        ([code, label]) => html`
          <li style="display:flex; align-items:center; gap:0.6rem; padding:0.4rem 0.9rem; cursor:pointer;">
            <lr-flag country=${code} fidelity="compact" label=${label} style="height: 1.1rem"></lr-flag>
            <span>${label}</span>
          </li>
        `,
      )}
    </ul>
  `,
};
