import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { FlatToolParamSchema, LyraToolParamForm } from './tool-param-form.class.js';

function inputFor(el: LyraToolParamForm, pathKey: string): HTMLInputElement | null {
  const field = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="field"]'))
    .find((node) => node.dataset['key'] === pathKey);
  return field?.querySelector<HTMLInputElement>(':scope > input.control') ?? null;
}

describe('lr-tool-param-form recursive schemas, arrays, patterns, and local $ref', () => {
  it('renders nested object fieldsets, materializes defaults, validates required subfields, and resets cleanly', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        address: {
          type: 'object',
          title: 'Address',
          description: 'Destination street address.',
          properties: {
            street: { type: 'string', title: 'Street' },
            country: { type: 'string', title: 'Country', default: 'US' },
          },
          required: ['street'],
        },
      },
    };
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-tool-param-form name="args" .schema=${schema} .value=${{}}></lr-tool-param-form>
      </form>
    `);
    const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
    await el.updateComplete;

    // Optional nested object is absent initially, so the form starts valid.
    expect(el.checkValidity()).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(1);

    const countryInput = inputFor(el, 'address.country');
    expect(countryInput?.tagName).to.equal('INPUT');
    countryInput!.value = 'FR';
    countryInput!.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    // Once populated, nested required subfield `address.street` becomes enforced.
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['address.street'])).to.equal(true);
    expect(el.effectiveValue).to.deep.equal({ address: { country: 'FR' } });

    const streetInput = inputFor(el, 'address.street')!;
    streetInput.value = '10 Rue de Rivoli';
    streetInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(el.checkValidity()).to.equal(true);
    expect(el.effectiveValue).to.deep.equal({
      address: { country: 'FR', street: '10 Rue de Rivoli' },
    });
    await expect(el).to.be.accessible();

    form.reset();
    await el.updateComplete;
    expect(el.value).to.deep.equal({});
    expect(el.checkValidity()).to.equal(true);
  });

  it('fails closed when an absent optional nested object contains an invalid constraint', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        nested: {
          type: 'object',
          properties: {
            bad: { type: 'number', minimum: 10, maximum: 5 },
          },
        },
      },
    };
    const el = await fixture<LyraToolParamForm>(
      html`<lr-tool-param-form .schema=${schema} .value=${{}}></lr-tool-param-form>`,
    );
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['nested.bad'])).to.equal(true);
  });

  it('renders repeatable primitive and object arrays with add/remove, bounds, and focus continuity', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          title: 'Tags',
          minItems: 1,
          maxItems: 2,
          items: { type: 'string', title: 'Tag' },
        },
        ports: {
          type: 'array',
          title: 'Ports',
          items: {
            type: 'object',
            title: 'Port rule',
            properties: {
              name: { type: 'string', title: 'Rule name' },
              port: { type: 'integer', title: 'Port', minimum: 1, maximum: 65535, default: 80 },
            },
            required: ['name'],
          },
        },
      },
      required: ['tags'],
    };

    const el = await fixture<LyraToolParamForm>(
      html`<lr-tool-param-form .schema=${schema} .value=${{ tags: [] }}></lr-tool-param-form>`,
    );
    await el.updateComplete;

    // minItems: 1 fails on empty array.
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['tags'])).to.equal(true);

    const events: unknown[] = [];
    el.addEventListener('lr-change', (e) => events.push(e.detail.value));

    const tagsArray = el.shadowRoot!.querySelector<HTMLElement>('[part="array"][data-key="tags"]')!;
    const addTags = tagsArray.querySelector<HTMLButtonElement>(':scope > [part="array-add"]')!;
    addTags.click();
    await el.updateComplete;

    expect(tagsArray.querySelectorAll(':scope > [part="array-item"]').length).to.equal(1);
    expect(events.length).to.equal(1);
    expect(el.checkValidity()).to.equal(true);

    // Focus moves to the newly added row input.
    const firstTagInput = inputFor(el, 'tags[0]')!;
    expect(el.shadowRoot!.activeElement?.id).to.equal(firstTagInput.id);

    firstTagInput.value = 'alpha';
    firstTagInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    // Adding a second row hits maxItems: 2 and disables the Add button.
    addTags.click();
    await el.updateComplete;
    expect(tagsArray.querySelectorAll(':scope > [part="array-item"]').length).to.equal(2);
    expect(addTags.disabled).to.equal(true);

    const secondTagInput = inputFor(el, 'tags[1]')!;
    secondTagInput.value = 'beta';
    secondTagInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.effectiveValue['tags']).to.deep.equal(['alpha', 'beta']);

    // Add a nested object row to `ports` and verify defaults + required subfield.
    const portsArray = el.shadowRoot!.querySelector<HTMLElement>('[part="array"][data-key="ports"]')!;
    const addPort = portsArray.querySelector<HTMLButtonElement>(':scope > [part="array-add"]')!;
    addPort.click();
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['ports[0].name'])).to.equal(true);
    expect(el.effectiveValue['ports']).to.deep.equal([{ port: 80 }]);

    const portNameInput = inputFor(el, 'ports[0].name')!;
    portNameInput.value = 'http';
    portNameInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    await expect(el).to.be.accessible();

    // Removing row 0 of `tags` shifts `beta` to index 0 and moves focus to the surviving remove button.
    const removeFirst = tagsArray.querySelector<HTMLButtonElement>('[part="array-item"][data-index="0"] > [part="array-remove"]')!;
    removeFirst.click();
    await el.updateComplete;
    expect(el.effectiveValue['tags']).to.deep.equal(['beta']);
    expect(addTags.disabled).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('array-remove');

    // Removing the last remaining row returns focus to the array Add button.
    const removeLast = tagsArray.querySelector<HTMLButtonElement>('[part="array-item"][data-index="0"] > [part="array-remove"]')!;
    removeLast.click();
    await el.updateComplete;
    expect(el.effectiveValue['tags']).to.deep.equal([]);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('array-add');
  });

  it('validates string pattern constraints, respects .strings override, and rejects malformed or unsafe patterns', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        code: { type: 'string', title: 'Code', pattern: '^[A-Z]{2}-\\d{3}$' },
      },
      required: ['code'],
    };
    const el = await fixture<LyraToolParamForm>(
      html`<lr-tool-param-form .schema=${schema} .value=${{ code: 'bad' }}></lr-tool-param-form>`,
    );
    expect(el.checkValidity()).to.equal(false);
    expect(el.errors['code']).to.equal('Use the requested format.');

    el.strings = { inputPatternMismatch: 'Enter code like AB-123.' };
    await el.updateComplete;
    expect(el.errors['code']).to.equal('Enter code like AB-123.');

    el.value = { code: 'AB-123' };
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);

    // Malformed regex fails closed even when field is optional and absent.
    el.schema = {
      type: 'object',
      properties: { broken: { type: 'string', pattern: '[unclosed' } },
    };
    el.value = {};
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['broken'])).to.equal(true);

    // A nested quantifier is matched in linear time instead of blocking every keystroke.
    el.schema = {
      type: 'object',
      properties: { nested: { type: 'string', pattern: '^((a)+)+$' } },
    };
    const start = performance.now();
    el.value = { nested: `${'a'.repeat(40)}!` };
    expect(el.checkValidity()).to.equal(false);
    el.value = { nested: 'aaaa' };
    expect(el.checkValidity()).to.equal(true);
    expect(performance.now() - start).to.be.lessThan(1_000);

    // A pattern that cannot be matched cheaply fails closed.
    el.schema = {
      type: 'object',
      properties: { unsafe: { type: 'string', pattern: '(a+)\\1' } },
    };
    el.value = { unsafe: 'aaaa' };
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['unsafe'])).to.equal(true);
  });

  it('resolves local #/$defs and #/definitions $ref pointers with RFC 6901 unescaping and sibling overrides', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      $defs: {
        'geo/point~1': {
          type: 'object',
          title: 'Point',
          properties: {
            lat: { type: 'number', title: 'Latitude', minimum: -90, maximum: 90 },
            lng: { type: 'number', title: 'Longitude', minimum: -180, maximum: 180 },
          },
          required: ['lat', 'lng'],
        },
      },
      definitions: {
        slug: {
          type: 'string',
          pattern: '^[a-z0-9-]+$',
        },
      },
      properties: {
        origin: { $ref: '#/$defs/geo~1point~01', title: 'Origin' },
        destination: { $ref: '#/$defs/geo~1point~01', title: 'Destination' },
        id: { $ref: '#/definitions/slug', title: 'Route ID' },
      },
      required: ['origin', 'id'],
    };

    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form
        .schema=${schema}
        .value=${{
          origin: { lat: 48.85, lng: 2.35 },
          destination: { lat: 51.5, lng: -0.12 },
          id: 'paris-london',
        }}
      ></lr-tool-param-form>
    `);
    await el.updateComplete;

    expect(el.checkValidity()).to.equal(true);
    expect(el.formError).to.equal('');
    const legends = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"] > [part="label"]'))
      .map((node) => node.textContent?.trim());
    expect(legends).to.deep.equal(['Origin', 'Destination']);
    await expect(el).to.be.accessible();

    el.value = {
      origin: { lat: 120, lng: 2.35 },
      id: 'INVALID ID',
    };
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.errors['origin.lat'])).to.equal(true);
    expect(Boolean(el.errors['id'])).to.equal(true);
  });

  it('fails closed on cyclic, dangling, external, or over-deep $ref schemas', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);

    // Direct self-reference cycle.
    el.schema = {
      type: 'object',
      $defs: { node: { type: 'object', properties: { child: { $ref: '#/$defs/node' } } } },
      properties: { root: { $ref: '#/$defs/node' } },
    };
    expect(el.checkValidity()).to.equal(false);
    expect(el.formError).to.equal('Circular schema reference');

    // Dangling local reference.
    el.schema = {
      type: 'object',
      $defs: {},
      properties: { missing: { $ref: '#/$defs/doesNotExist' } },
    };
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.formError)).to.equal(true);

    // External URL reference is never fetched and fails closed.
    el.schema = {
      type: 'object',
      properties: { remote: { $ref: 'https://example.com/schema.json' } },
    };
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.formError)).to.equal(true);

    // Nesting deeper than the depth budget fails closed.
    const deep: FlatToolParamSchema = {
      type: 'object',
      properties: {
        a: {
          type: 'object',
          properties: {
            b: {
              type: 'object',
              properties: {
                c: {
                  type: 'object',
                  properties: {
                    d: {
                      type: 'object',
                      properties: {
                        e: {
                          type: 'object',
                          properties: {
                            f: {
                              type: 'object',
                              properties: {
                                g: { type: 'string' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    };
    el.schema = deep;
    expect(el.checkValidity()).to.equal(false);
    expect(Boolean(el.formError)).to.equal(true);
  });
});

describe('lr-tool-param-form at the edges of its value model', () => {
  const mount = async (schema: unknown, value: unknown): Promise<LyraToolParamForm> => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-tool-param-form name="args" .schema=${schema as FlatToolParamSchema} .value=${value as Record<string, never>}></lr-tool-param-form>
    </form>`);
    return form.querySelector('lr-tool-param-form')!;
  };
  const text = { type: 'string' };

  it('submits nothing instead of a value that its defaults pushed past the limit', async () => {
    const properties = Object.fromEntries(Array.from({ length: 5 }, (_, index) => [`f${index}`, { ...text, default: 'x' }]));
    const schema = { type: 'object', properties: { rows: { type: 'array', items: { type: 'object', properties } }, destination: text } };
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    el.schema = schema as FlatToolParamSchema;
    el.value = { rows: Array.from({ length: 9_000 }, () => ({})), destination: 'chosen' } as never;
    expect([el.checkValidity(), el.formError !== '', el.effectiveValue]).to.deep.equal([false, true, {}]);
    el.value = { rows: [{}], destination: 'chosen' } as never;
    expect([el.checkValidity(), el.formError, el.effectiveValue['destination']]).to.deep.equal([true, '', 'chosen']);
  });

  it('keeps existing rows and reports an error without emitting edits when a new row exceeds the value limit', async () => {
    const properties = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`f${i}`, { ...text, default: 'x' }]));
    const cells = { type: 'array', default: Array.from({ length: 1_000 }, () => ({})), items: { type: 'object', properties } };
    const rows = { type: 'array', items: { type: 'object', properties: { cells } } };
    const value = { note: 'keep', rows: [{ cells: [] }] };
    const el = await mount({ type: 'object', properties: { note: text, rows } }, value);
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    const events: string[] = [];
    for (const type of ['lr-input', 'lr-change']) el.addEventListener(type, () => events.push(type));
    const root = el.shadowRoot!;
    root.querySelector<HTMLButtonElement>('[data-key="rows"] > [part="array-add"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(value);
    expect(el.effectiveValue).to.deep.equal(value);
    expect(root.querySelectorAll('[part="array-remove"]').length).to.equal(1);
    expect(events).to.deep.equal([]);
    expect(el.formError).not.to.equal('');
    expect(root.querySelector('.form-error')?.textContent).to.equal(el.formError);
    expect(el.checkValidity()).to.equal(false);
    root.querySelector<HTMLButtonElement>('[part="array-remove"]')!.click();
    expect(el.checkValidity()).to.equal(true);
    expect(el.value).to.deep.equal({ note: 'keep', rows: [] });
  });

  it('keeps a literal dotted name apart from the nested path that reads the same', async () => {
    const el = await mount({
      type: 'object',
      properties: { 'a.b': text, a: { type: 'object', properties: { b: text }, required: ['b'] } },
    }, { 'a.b': 'ok', a: {} });
    el.reportValidity();
    await el.updateComplete;
    expect(Object.keys(el.errors)).to.deep.equal(['["a","b"]']);
    const invalid = [...el.shadowRoot!.querySelectorAll('input')].map((input) => input.getAttribute('aria-invalid'));
    expect(invalid).to.deep.equal(['false', 'true']);
    inputFor(el, '["a","b"]')!.value = 'set';
    inputFor(el, '["a","b"]')!.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect([el.value, el.checkValidity()]).to.deep.equal([{ 'a.b': 'ok', a: { b: 'set' } }, true]);
  });

  it('keeps a number draft on its nested field when literal names occupy successive JSON keys', async () => {
    const number = { type: 'number' };
    const el = await mount({
      type: 'object',
      properties: {
        a: { type: 'object', properties: { b: number } },
        'a.b': number,
        '["a","b"]': number,
        '#["a","b"]': number,
      },
    }, { a: {}, 'a.b': 1, '["a","b"]': 2, '#["a","b"]': 3 });
    await el.updateComplete;
    const controls = [...el.shadowRoot!.querySelectorAll('lr-number-input')];
    await Promise.all(controls.map((control) => control.updateComplete));
    const nested = controls[0]!.input!;
    nested.value = '-';
    nested.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(Object.keys(el.errors)).to.deep.equal(['##["a","b"]']);

    el.value = { ...el.value, '["a","b"]': 4, '#["a","b"]': 5 };
    await el.updateComplete;
    await Promise.all(controls.map((control) => control.updateComplete));
    expect(controls.map((control) => control.input!.value)).to.deep.equal(['-', '1', '4', '5']);
    expect(el.validity.badInput).to.equal(true);
  });

  it('reserves JSON keys that another field reaches through an array index and a dotted path', async () => {
    const el = await mount({
      type: 'object',
      properties: {
        'a.b[0].c': text,
        'a.b[00].c': text,
        a: {
          type: 'object',
          properties: { 'b[0].c': text, 'b[00].c': text },
          required: ['b[0].c', 'b[00].c'],
        },
        '["a","b': { type: 'array', items: { type: 'object', properties: { 'c"]': text } } },
      },
    }, { a: {}, '["a","b': [{ 'c"]': 'row' }] });
    el.reportValidity();
    await el.updateComplete;
    // Only [0] can be produced by the array, so [00] keeps its plain JSON key.
    expect(Object.keys(el.errors)).to.deep.equal(['#["a","b[0].c"]', '["a","b[00].c"]']);
    const row = inputFor(el, '["a","b[0].c"]');
    expect([row?.value, row?.getAttribute('aria-invalid')]).to.deep.equal(['row', 'false']);
  });

  it('shows and focuses the error for an undeclared required property of a row', async () => {
    const el = await mount({
      type: 'object',
      properties: { rows: { type: 'array', items: { type: 'object', properties: {}, required: ['name'] } } },
    }, { rows: [{}] });
    el.reportValidity();
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[data-missing-property]');
    expect([error?.dataset['key'], error?.textContent!.includes('rows[0].name')]).to.deep.equal(['rows[0].name', true]);
    expect(el.shadowRoot!.activeElement === error).to.equal(true);
  });
});
