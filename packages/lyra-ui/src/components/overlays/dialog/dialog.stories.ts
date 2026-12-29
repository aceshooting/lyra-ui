import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { confirm } from './confirm.js';
import { prompt } from './prompt.js';
import '../../lr-popover.js';

export const GlassAndSolid = {
  render: () => html`<div style="display:flex;flex-wrap:wrap;gap:var(--lr-space-l);padding:var(--lr-space-l);min-block-size:16rem;background:linear-gradient(125deg,var(--lr-color-brand-quiet),var(--lr-color-surface),var(--lr-color-brand-quiet))">
    ${(['glass', 'solid'] as const).map(surface => html`<section data-lr-surface=${surface}>
      <button @click=${(event: Event) => {
        void ((event.currentTarget as HTMLElement).parentElement!.querySelector('lr-dialog') as LyraDialog).show();
      }}>Open ${surface} dialog</button>
      <lr-dialog label=${`${surface === 'glass' ? 'Glass' : 'Solid'} dialog`} style="--lr-dialog-width:32rem;--lr-dialog-height:24rem">
        <p>The shell follows the surface choice. Long content scrolls inside the stationary material.</p>
        <label>Name <input value="Project" style="background:var(--lr-color-surface-raised);color:var(--lr-color-text);border:var(--lr-border-width-thin) solid var(--lr-color-border)" /></label>
        <lr-popover top-layer><button slot="trigger">More options</button><p>This floating panel opens as its own material.</p></lr-popover>
        <div style="min-block-size:30rem"><p>Scroll to the footer.</p></div>
        <button slot="footer" @click=${(event: Event) => {
          void ((event.currentTarget as HTMLElement).closest('lr-dialog') as LyraDialog).hide();
        }}>Done</button>
      </lr-dialog>
    </section>`)}
  </div>`,
};

const meta: Meta = {
  title: 'Dialog',
  component: 'lr-dialog',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A general-purpose modal. `label` renders as a visible title and the close button is present by default; slot body content into the default slot and actions into `footer`. Removing label safely omits its fallback title. Open dialog and drawer names follow supported name and exclusion attribute changes on direct unslotted headings, while host naming retains precedence; nested and slot-empty headings remain outside automatic discovery.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

function openDialog(e: Event): void {
  const trigger = e.currentTarget as HTMLElement;
  const dialog = trigger.parentElement!.querySelector('lr-dialog') as LyraDialog;
  dialog.open = true;
}

export const Default: Story = {
  render: () => html`
    <div>
      <button @click=${openDialog}>Open dialog</button>
      <lr-dialog label="Project settings">
        <p style="margin: 0;">Body content -- a form, a summary, anything a consumer slots in.</p>
        <div slot="footer">
          <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('cancel')}>
            Cancel
          </button>
          <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('save')}>
            Save
          </button>
        </div>
      </lr-dialog>
    </div>
  `,
};

export const OpenInitially: Story = {
  render: (_args, context) => html`
    <lr-dialog .open=${context.viewMode !== 'docs'} label="Rendered already open">
      <p style="margin: 0;">Backdrop, centered panel, and dialog semantics -- no trigger needed for this story.</p>
      <div slot="footer">
        <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('ok')}>
          Got it
        </button>
      </div>
    </lr-dialog>
  `,
};

export const LabelPropNoHeading: Story = {
  name: 'Visible mapped label',
  render: () => html`
    <div>
      <button @click=${openDialog}>Open dialog</button>
      <lr-dialog label="Delete this item?">
        <p style="margin: 0;">
          The <code>label</code> property visibly renders in the mapped title row and names the
          dialog. Use a host <code>aria-label</code> for an accessible-only override.
        </p>
        <div slot="footer">
          <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('cancel')}>
            Cancel
          </button>
        </div>
      </lr-dialog>
    </div>
  `,
};

export const AccessibleNameWithVisibleHeading: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A host `aria-label` overrides the panel’s announced name by attribute presence, including an explicitly empty value, without suppressing the visible `heading` property.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading="Visible account settings"
      aria-label="Account settings dialog"
    >
      <p>The visible heading remains present while assistive technology receives the explicit host name.</p>
    </lr-dialog>
  `,
};

export const NestedDialogs: Story = {
  render: () => html`
    <div>
      <button @click=${openDialog}>Open settings</button>
      <lr-dialog label="Settings">
        <p style="margin: 0;">
          Escape and Tab only ever act on the topmost open dialog -- confirming discard below
          leaves this settings dialog untouched underneath it until the confirm is answered.
        </p>
        <div slot="footer">
          <button
            @click=${async (e: Event) => {
              const ok = await confirm({ title: 'Discard unsaved changes?', variant: 'danger' });
              if (ok) ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('discard');
            }}
          >
            Close without saving
          </button>
        </div>
      </lr-dialog>
    </div>
  `,
};

export const ConfirmHelper: Story = {
  render: () => html`
    <div style="display:flex; gap:1rem;">
      <button
        @click=${async () => {
          const ok = await confirm({ title: 'Discard changes?', description: 'Unsaved edits will be lost.' });
          alert(ok ? 'Confirmed' : 'Cancelled');
        }}
      >
        Neutral confirm()
      </button>
      <button
        @click=${async () => {
          const ok = await confirm({
            title: 'Delete conversation?',
            description: 'This cannot be undone.',
            confirmLabel: 'Delete',
            variant: 'danger',
          });
          alert(ok ? 'Deleted' : 'Cancelled');
        }}
      >
        Danger confirm()
      </button>
    </div>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow RTL viewport with long content (320px)',
  parameters: {
    layout: 'fullscreen',
    viewport: { defaultViewport: 'mobile1' },
    docs: {
      description: {
        story:
          'A real 320px Storybook viewport, rather than a narrow wrapper on a desktop canvas. RTL heading, long body text, and long footer actions stay within the panel while the body remains scrollable.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      dir="rtl"
      heading="إعداداتالمشروعالدوليةطويلةجداً"
    >
      <p>محتوىواجهةحوارمحليطويلجداًبدونأيفرصةللفصلالتلقائي</p>
      <p>تبقى التفاصيل الطويلة ورسائل التحقق قابلة للقراءة والتمرير داخل مساحة الحوار الضيقة.</p>
      <p>تغطي هذه القصة العنوان والمحتوى والإجراءات عند أصغر عرض مدعوم للواجهة.</p>
      <div slot="footer">
        <button type="button">إلغاءالتغييراتغيرالمحفوظةالآن</button>
        <button type="button">حفظومتابعةالإعداداتالدولية</button>
      </div>
    </lr-dialog>
  `,
};

export const KeyboardScrollAfterResize: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Use Resize to narrow or widen the dialog. When the prose overflows, Tab from the close button reaches the body, where arrow keys scroll it; the next Tab reaches Done. Shift+Tab follows the reverse order. A body that fits is skipped.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading="Reading view"
      style="--lr-dialog-width: 70rem"
    >
      <button
        type="button"
        slot="header-actions"
        @click=${(event: Event) => {
          const dialog = (event.currentTarget as HTMLElement).closest('lr-dialog') as LyraDialog;
          const width = dialog.style.getPropertyValue('--lr-dialog-width');
          dialog.style.setProperty('--lr-dialog-width', width === '20rem' ? '70rem' : '20rem');
        }}
      >Resize</button>
      <span>${Array.from({ length: 25 }, () =>
        'Long dialog prose wraps across multiple lines at a narrow width.').join(' ')}</span>
      <button type="button" slot="footer" @click=${(event: Event) =>
        ((event.currentTarget as HTMLElement).closest('lr-dialog') as LyraDialog).close('ok')}>Done</button>
    </lr-dialog>
  `,
};

export const HeaderSlots: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The `label` slot supplies rich header content (and the accessible name) where the plain-string `heading` property is not enough; `header-actions` adds controls beside the built-in close button. `--lr-dialog-spacing` retunes the padding of all three regions and `--lr-dialog-backdrop-filter` frosts the scrim.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading-level="2"
      style="--lr-dialog-spacing: 1.25rem; --lr-dialog-backdrop-filter: blur(3px);"
    >
      <span slot="label">Project <strong>settings</strong></span>
      <button slot="header-actions" type="button">Help</button>
      <p style="margin: 0;">Rich header content, an extra header action, and a frosted backdrop.</p>
    </lr-dialog>
  `,
};

export const AssertiveHeight: Story = {
  name: 'Assertive height (--lr-dialog-height)',
  parameters: {
    docs: {
      description: {
        story:
          'Left unset the panel shrink-wraps to its content (see `Default`). `--lr-dialog-height` gives the panel a definite block size instead, mirroring `--lr-dialog-width` on the other axis; `header` and `footer` keep their natural size and `body` grows to fill and scroll whatever space is left.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading="Release notes"
      style="--lr-dialog-height: 20rem;"
    >
      ${Array.from({ length: 20 }, (_, i) => html`<p>Line ${i + 1} of the changelog.</p>`)}
      <div slot="footer">
        <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).close('ok')}>
          Close
        </button>
      </div>
    </lr-dialog>
  `,
};

export const SizeTiers: Story = {
  name: 'Size tiers',
  parameters: {
    docs: {
      description: {
        story:
          '`size` steps the panel\'s width cap on the library\'s shared six-step ladder, from a compact `2xs` (20rem) up to a roomy `xl` (48rem); `m` (32rem) is the unchanged, unset default. An explicit `--lr-dialog-width` or `--lr-dialog-max-width` still wins over every tier. Each button opens the same content at a different tier.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`
          <div>
            <button @click=${openDialog}>Open size="${size}"</button>
            <lr-dialog size=${size} label="Size ${size}">
              <p style="margin: 0;">This panel's width cap is <code>size="${size}"</code>.</p>
            </lr-dialog>
          </div>
        `,
      )}
    </div>
  `,
};

export const WithoutHeader: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`no-header` (and the Web Awesome/legacy `without-header` alias) drops the header row entirely. Pair custom chrome with a host `aria-label` or a direct heading.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading="Never rendered"
      no-header
      aria-label="Custom chrome"
    >
      <p style="margin: 0;">No header row is rendered even though a heading and the default close button are both set.</p>
    </lr-dialog>
  `,
};

export const InitialFocusVeto: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`lr-initial-focus` fires once immediately before automatic focus movement. Cancel it when application state has already placed focus deliberately; the trap and eventual focus return remain active.',
      },
    },
  },
  render: () => html`
    <div>
      <button @click=${openDialog}>Open without moving focus</button>
      <lr-dialog label="Focus stays outside" @lr-initial-focus=${(event: Event) => event.preventDefault()}>
        <button type="button">First dialog action</button>
      </lr-dialog>
    </div>
  `,
};

export const AutofocusAndLifecycle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`[autofocus]` on slotted content wins over the default "first focusable element" rule. `lr-show` and `lr-close-request` are cancelable, and `lr-after-show`/`lr-after-hide` fire once the enter/exit animation has finished.',
      },
    },
  },
  render: () => html`
    <div>
      <button @click=${openDialog}>Open dialog</button>
      <lr-dialog
        heading="Rename project"
        @lr-after-show=${() => console.info('lr-after-show')}
        @lr-after-hide=${() => console.info('lr-after-hide')}
      >
        <label>Cancel first, but the field takes focus: <input autofocus /></label>
        <div slot="footer">
          <button @click=${(e: Event) => ((e.target as HTMLElement).closest('lr-dialog') as LyraDialog).hide()}>
            Cancel
          </button>
        </div>
      </lr-dialog>
    </div>
  `,
};

export const ReasonedDismissal: Story = {
  render: () => html`
    <div>
      <button @click=${openDialog}>Open dialog</button>
      <lr-dialog
        label="Dismissal events"
        @lr-close-request=${(event: CustomEvent<{ reason: string }>) => console.info('Dismissal requested', event.detail.reason)}
        @lr-close=${(event: CustomEvent<{ reason: string }>) => console.info('Dismissal accepted', event.detail.reason)}
      >
        Escape or the close button proposes dismissal before notifying listeners that it closed.
      </lr-dialog>
    </div>
  `,
};


export const AboveNativeModal: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Open a native modal, then a Lyra dialog mounted beside it. The Lyra controls remain interactive; Escape closes only the current dialog and focus returns to its opener.',
      },
    },
  },
  render: () => html`
    <div>
      <button @click=${(event: Event) => {
        const scope = (event.currentTarget as HTMLElement).parentElement!;
        scope.querySelector('dialog')!.showModal();
      }}>Open native modal</button>
      <dialog>
        <h2>Native modal</h2>
        <button @click=${(event: Event) => {
          const native = (event.currentTarget as HTMLElement).closest('dialog')!;
          void (native.parentElement!.querySelector('lr-dialog') as LyraDialog).show();
        }}>Open project settings</button>
        <button @click=${(event: Event) => {
          (event.currentTarget as HTMLElement).closest('dialog')!.close();
        }}>Close native modal</button>
      </dialog>
      <lr-dialog label="Project settings">
        <label>Project name <input value="Example project" /></label>
        <button slot="footer" @click=${(event: Event) => {
          void ((event.currentTarget as HTMLElement).closest('lr-dialog') as LyraDialog).hide();
        }}>Done</button>
      </lr-dialog>
    </div>
  `,
};

export const PromptHelper: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`prompt()` asks for one line of text and resolves the submitted string, or `null` when dismissed. Focus lands in the field; Enter submits; a `validate()` message keeps the dialog open.',
      },
    },
  },
  render: () => html`
    <button
      @click=${async () => {
        const name = await prompt({
          title: 'Rename conversation',
          label: 'Name',
          value: 'Quarterly review',
          validate: (value) => (value.trim() ? null : 'Enter a name'),
        });
        alert(name === null ? 'Cancelled' : `Renamed to ${name}`);
      }}
    >
      prompt()
    </button>
  `,
};

export const SizingAndPanelTokens: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`fullscreen-narrow` fills a viewport narrower than 40rem. `--lr-dialog-max-height` and `--lr-dialog-viewport-inset` size the panel, `--lr-dialog-panel-bg` fills only the panel (the popover inside keeps the overlay surface), `--lr-dialog-divider-color` colours the header and footer rules, and `--lr-dialog-radius`, `--lr-dialog-close-size` and `--lr-dialog-close-radius` shape the panel and its close button.',
      },
    },
  },
  render: () => html`
    <button
      @click=${(event: Event) => {
        void ((event.currentTarget as HTMLElement).nextElementSibling as LyraDialog).show();
      }}
    >
      Open sized dialog
    </button>
    <lr-dialog
      fullscreen-narrow
      label="Sizing and panel tokens"
      style="--lr-dialog-max-height: 24rem; --lr-dialog-viewport-inset: var(--lr-space-s); --lr-dialog-panel-bg: var(--lr-color-surface-raised); --lr-dialog-divider-color: var(--lr-color-brand); --lr-dialog-radius: var(--lr-radius); --lr-dialog-close-size: 1.75rem; --lr-dialog-close-radius: var(--lr-radius-pill)"
    >
      <lr-popover><button slot="trigger">Popover keeps the overlay surface</button><p>Floating content.</p></lr-popover>
      <div style="min-block-size: 40rem"><p>Scroll the body inside the capped panel.</p></div>
      <button slot="footer" @click=${(event: Event) => {
        void ((event.currentTarget as HTMLElement).closest('lr-dialog') as LyraDialog).hide();
      }}>Done</button>
    </lr-dialog>
  `,
};

export const HeadingLetterSpacing: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-dialog-heading-letter-spacing` sets the letter spacing of the visible header title; unset, the title keeps `normal`.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-dialog
      .open=${context.viewMode !== 'docs'}
      heading="Spaced heading"
      heading-level="2"
      style="--lr-dialog-heading-letter-spacing: var(--lr-size-0-04em);"
    >
      <p style="margin: 0;">The header title is tracked out through the heading token.</p>
    </lr-dialog>
  `,
};

export const DeclarativeOpenAndClose: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'No script: `data-dialog="open <id>"` on any element opens the dialog with that `id`, and `data-dialog="close"` on a descendant closes the nearest owning dialog with reason `close-action`. Both run the ordinary cancelable lifecycle.',
      },
    },
  },
  render: () => html`
    <div>
      <button type="button" data-dialog="open declarative-dialog">Open dialog</button>
      <lr-dialog id="declarative-dialog" label="Declarative dialog">
        <p style="margin: 0;">Opened and closed from markup alone.</p>
        <div slot="footer">
          <button type="button" data-dialog="close">Close</button>
        </div>
      </lr-dialog>
    </div>
  `,
};

function onMenuItemOpen(event: MouseEvent): void {
  const item = event.currentTarget as HTMLButtonElement;
  const root = item.closest('[data-story-root]')!;
  const menu = root.querySelector<HTMLElement>('[data-story-menu]')!;
  menu.hidden = true;
  void root.querySelector<LyraDialog>('lr-dialog')!.show({
    returnFocusTo: () => root.querySelector<HTMLButtonElement>('[data-story-menu-button]'),
  });
}

function onMenuButtonClick(event: MouseEvent): void {
  const root = (event.currentTarget as HTMLElement).closest('[data-story-root]')!;
  const menu = root.querySelector<HTMLElement>('[data-story-menu]')!;
  menu.hidden = !menu.hidden;
}

export const ReturnFocusTo: Story = {
  name: 'Focus return for a dialog opened from a menu item',
  parameters: {
    docs: {
      description: {
        story: 'The menu item that opened this dialog is hidden by the time it closes, so focus would fall to the page. `show({ returnFocusTo })` looks up the current menu button at close, so it can return focus even if a render has replaced that button. It writes no ARIA on the target. The `returnFocusTo` property is the persistent form; a per-call option wins over it, and a target that cannot take focus falls back to the opener.',
      },
    },
  },
  render: () => html`
    <div data-story-root>
      <button type="button" data-story-menu-button @click=${onMenuButtonClick}>Actions</button>
      <div data-story-menu hidden>
        <button type="button" @click=${onMenuItemOpen}>Rename</button>
      </div>
      <lr-dialog label="Rename">
        <p style="margin: 0;">Close this dialog: focus returns to the Actions button.</p>
        <div slot="footer">
          <button type="button" data-dialog="close">Close</button>
        </div>
      </lr-dialog>
    </div>
  `,
};
