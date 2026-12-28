import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-code-editor.js';
const meta: Meta = {
  title: 'Code Editor',
  component: 'lr-code-editor',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;
const longUnwrappedSource = `${'x'.repeat(4_803)}${'\n'.repeat(80)}`;
export const Json: Story = {
  render: () =>
    html`<lr-code-editor
      label="Configuration"
      language="json"
      .value=${'{\n  "enabled": true\n}'}
    ></lr-code-editor>`,
};

/** Opt-in syntax highlighting through the optional `shiki` peer. The colored layer sits behind the
 *  native textarea, so editing, selection and undo are unchanged; without the peer the editor stays
 *  plain text. */
export const SyntaxHighlighting: Story = {
  name: 'Syntax highlighting (SQL, JSON, YAML)',
  render: () =>
    html`<div style="display: grid; gap: var(--lr-space-m); max-inline-size: 32rem">
      <lr-code-editor
        label="Query"
        language="sql"
        syntax-highlighting
        .value=${'SELECT id, name\nFROM users\nWHERE active = true\nORDER BY name;'}
      ></lr-code-editor>
      <lr-code-editor
        label="Configuration"
        language="json"
        syntax-highlighting
        .value=${'{\n  "enabled": true,\n  "retries": 3\n}'}
      ></lr-code-editor>
      <lr-code-editor
        label="Workflow"
        language="yaml"
        syntax-highlighting
        wrap="soft"
        .value=${'name: build\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest'}
      ></lr-code-editor>
    </div>`,
};

/**
 * An unsized host stays content-sized (see `Json`); a host with an explicit block size, here
 * `block-size: 100%` inside a definite-height container, makes the form-control, editor, and
 * textarea chain fill the allocation and scroll internally.
 */
export const FillHeightContainer: Story = {
  name: 'Fills a definite-height container',
  render: () =>
    html`<div style="block-size: 16rem; max-inline-size: 28rem">
      <lr-code-editor
        label="Configuration"
        language="json"
        style="block-size: 100%"
        .value=${'{\n  "enabled": true\n}'}
      ></lr-code-editor>
    </div>`,
};

/** The opt-in theme-level scrollbar hooks retheme the editor scrollport, plus every other internal
 *  scroll container in the library, from one declaration on an ancestor. */
export const ThemedScrollbar: Story = {
  name: 'Themed scrollbar (theme-level cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Setting `--lr-theme-scrollbar-width` and `--lr-theme-scrollbar-gutter` on an ancestor retunes the `editor` scrollport -- and, set on `:root`, every other internal scroll container in the library (`lr-table`, `lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-time-input`, `lr-emoji-picker`, `lr-code-block`) at once.',
      },
    },
  },
  render: () => html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable;">
      <lr-code-editor
        label="Themed scrollbar"
        language="json"
        style="--lr-code-editor-min-block-size: 6rem;"
        .value=${longUnwrappedSource}
      ></lr-code-editor>
    </div>
  `,
};
// Tab width precedence: an inherited `--lr-code-editor-tab-size` drives both editors' tab stops and
// their Tab key, except where `tab-size` is set explicitly -- the property still wins.
export const TabWidth: Story = {
  render: () =>
    html`<div style="display: grid; gap: 1rem; --lr-code-editor-tab-size: 8;">
      <lr-code-editor
        label="Token-driven (8)"
        language="go"
        .value=${'func main() {\n\tprintln("hi")\n}'}
      ></lr-code-editor
      ><lr-code-editor
        label="Property wins (2)"
        language="go"
        tab-size="2"
        .value=${'func main() {\n\tprintln("hi")\n}'}
      ></lr-code-editor>
    </div>`,
};

export const AsymmetricPadding: Story = {
  name: 'Asymmetric code padding in an RTL frame',
  render: () => html`
    <lr-code-editor
      dir="rtl"
      label="Configuration"
      wrap="soft"
      style="
        --lr-code-editor-padding-block-start: var(--lr-space-m);
        --lr-code-editor-padding-block-end: var(--lr-space-s);
        --lr-code-editor-padding-inline-start: var(--lr-space-l);
        --lr-code-editor-padding-inline-end: var(--lr-space-xs);
      "
      .value=${'{\n  "enabled": true\n}'}
    ></lr-code-editor>
  `,
};

export const NativeTextSurface: Story = {
  name: 'Native text-control surface',
  parameters: {
    docs: {
      description: {
        story:
          'The original editor forwards native rows/columns, length, editing-assistance and hard-wrap submission semantics while retaining its unwrapped live value. Submit to see the wrapped text that the form sends.',
      },
    },
  },
  render: () => html`
    <form @submit=${(event: Event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      form.querySelector('output')!.textContent = String(new FormData(form).get('source'));
    }}>
      <lr-code-editor
        name="source"
        label="Source"
        language="typescript"
        rows="6"
        cols="32"
        maxlength="240"
        wrap="hard"
        autocomplete="off"
        inputmode="text"
        enterkeyhint="done"
        autocorrect="off"
        .value=${'const message = "Edit this source";'}
      ></lr-code-editor>
      <button type="submit">Inspect with FormData</button>
      <output style="display: block; white-space: pre;"></output>
    </form>
  `,
};

export const ScopedStateTheme: Story = {
  name: 'Scoped hover / invalid border',
  parameters: {
    docs: {
      description: {
        story:
          'Hover the editor, then submit it empty, to exercise its independent frame-state hooks.',
      },
    },
  },
  render: () => html`
    <form>
      <lr-code-editor
        label="Required configuration"
        required
        style="--lr-code-editor-border: var(--lr-color-brand); --lr-code-editor-hover-border-color: var(--lr-color-success); --lr-code-editor-invalid-border-color: var(--lr-color-warning)"
      ></lr-code-editor>
      <button type="submit">Validate</button>
    </form>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow RTL long content (320px)',
  parameters: {
    docs: {
      description: {
        story:
          'Long translated chrome wraps at the host boundary while unbroken source remains reachable through the editor-owned scrollport.',
      },
    },
  },
  render: () => html`
    <div
      dir="rtl"
      style="inline-size:320px;max-inline-size:100%;overflow:hidden"
    >
      <lr-code-editor
        label="${'LocalizedUnbrokenEditorLabel'.repeat(12)}"
        hint="${'LocalizedUnbrokenEditorHint'.repeat(12)}"
        resize="none"
        .value=${`const payload = '${'unbrokenSourceToken'.repeat(64)}';`}
        style="max-inline-size:100%"
      ></lr-code-editor>
    </div>
  `,
};

export const SingleEditorScrollport: Story = {
  name: 'Single editor scrollport',
  parameters: {
    docs: {
      description: {
        story:
          'Both direction samples keep the long source, caret, gutter, wheel input, and public scroll API on the editor frame rather than a nested textarea scrollbar.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m)">
      ${(['ltr', 'rtl'] as const).map(
        (direction) => html`
          <div dir=${direction} style="inline-size: 200px; block-size: 160px">
            <lr-code-editor
              label=${`${direction.toUpperCase()} long source`}
              resize="none"
              style="block-size: 100%"
              .value=${longUnwrappedSource}
            ></lr-code-editor>
          </div>
        `,
      )}
    </div>
  `,
};

export const WrappedSource: Story = {
  parameters: {
    docs: { description: { story: 'Soft and hard text wraps within the allocation. The textarea, caret measurement, and logical line-number gutter follow the same wrapping and tab width; the editor frame owns scrolling.' } },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); inline-size: 320px; max-inline-size: 100%;">
      ${(['soft', 'hard'] as const).map((wrap) => html`
        <lr-code-editor label=${`${wrap} wrapping`} wrap=${wrap} tab-size="8" resize="none"
          style="block-size: 200px"
          .value=${`const sentence = "${'A longer source sentence. '.repeat(12)}";\n\treturn sentence;`}
        ></lr-code-editor>
      `)}
    </div>
  `,
};

export const DescribedRequiredEditor: Story = {
  parameters: {
    docs: { description: { story: 'External guidance describes the native text editor alongside its hint. Blur the empty editor, then reset: interaction feedback becomes pristine while required validity remains.' } },
  },
  render: () => html`
    <form>
      <p id="code-editor-story-guidance">Provide the source for this configuration.</p>
      <lr-code-editor label="Source" required aria-describedby="code-editor-story-guidance"
        hint="Enter code in the editor."></lr-code-editor>
      <button type="reset">Reset</button>
    </form>
  `,
};

export const Appearance: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem)">
      <lr-code-editor appearance="outlined" label="outlined"></lr-code-editor>
      <lr-code-editor appearance="filled-outlined" label="filled-outlined"></lr-code-editor>
      <lr-code-editor appearance="filled" label="filled"></lr-code-editor>
      <lr-code-editor appearance="plain" label="plain"></lr-code-editor>
      <lr-code-editor appearance="accent" label="accent"></lr-code-editor>
    </div>
  `,
};

/** `--lr-code-editor-font-family` swaps the face of the gutter and the text together. */
export const FontFamily: Story = {
  render: () => html`<lr-code-editor label="Query" value="SELECT 1;"
    style="--lr-code-editor-font-family: ui-monospace, monospace"></lr-code-editor>`,
};

/** `label-placement="start"` sets the label in an inline-start column, with the hint under the
 *  field; below `--lr-form-control-label-collapse-inline-size` it returns above the field. */
export const LabelPlacementStart: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-code-editor label="Payload" label-placement="start" hint="JSON sent with the webhook" language="json" value='{ "ok": true }'></lr-code-editor>
    </div>
  `,
};

export const CappedViewport: Story = {
  render: () => html`<lr-code-editor
    label="Configuration"
    style="block-size: 24rem; --lr-code-editor-max-block-size: 12rem"
    .value=${'enabled = true\n'.repeat(40)}
  ></lr-code-editor>`,
};
