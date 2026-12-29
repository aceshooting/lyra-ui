import { expect, fixture, html } from '@open-wc/testing';
import { render } from 'lit';
import {
  hitTestAnnotations, PdfDrawingController, readPdfFormFields, renderAnnotationLayer, renderFormLayer, selectionBoxes,
  type PdfDrawingHost,
} from './pdf-annotation-runtime.js';
import { PDF_ANNOTATION_LIMITS, type LyraPdfAnnotation, type LyraPdfAnnotationTool, type LyraPdfFormValue, type PdfPageGeometry } from './pdf-annotation-model.js';

// An unrotated 200×100 page at scale 1: PDF y grows upwards, viewport y downwards.
const geometry: PdfPageGeometry = { width: 200, height: 100, transform: [1, 0, 0, -1, 0, 100] };
const point = { pointerId: 3, isPrimary: true, button: 0, buttons: 1, bubbles: true, cancelable: true };

async function drawing(tool: LyraPdfAnnotationTool) {
  const commits: string[] = [];
  const state = { tool, geometry: geometry as PdfPageGeometry | undefined };
  const host: PdfDrawingHost = {
    tool: () => state.tool,
    geometry: () => state.geometry,
    commitInk: (_page, stroke) => commits.push(`ink:${stroke.length}`),
    commitRect: (_page, rect) => commits.push(`rect:${rect.map(Math.round).join()}`),
    placeNote: () => commits.push('note'),
    placeSignature: () => commits.push('signature'),
  };
  const controller = new PdfDrawingController(host);
  const page = await fixture<HTMLDivElement>(html`<div style="position: relative; inline-size: 200px; block-size: 100px"></div>`);
  render(renderAnnotationLayer({
    page: 1, geometry, annotations: [], activeId: null, tabStopId: null, groupLabel: 'Annotations',
    targetLabel: () => '', onTargetClick: () => {}, onTargetKeydown: () => {}, onTargetFocus: () => {},
    surface: { label: 'Draw', description: '', onPointerDown: controller.down, onKeydown: controller.keydown, onFocus: () => {}, onBlur: () => {} },
  }), page);
  const surface = page.querySelector<HTMLElement>('[part="annotation-surface"]')!;
  surface.style.cssText = 'position: absolute; left: 0; top: 0; inline-size: 200px; block-size: 100px';
  surface.setPointerCapture = () => {};
  const send = (type: string, x: number, y: number, init: PointerEventInit = {}) => {
    const box = surface.getBoundingClientRect();
    surface.dispatchEvent(new PointerEvent(type, { ...point, clientX: box.left + x, clientY: box.top + y, ...init }));
  };
  const key = (name: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    surface.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { commits, controller, state, surface, send, key, draft: () => surface.querySelector('[part="annotation-draft"]')!.getAttribute('d') };
}

describe('pdf annotation drawing', () => {
  it('draws only with the primary pointer that pressed', async () => {
    const { commits, controller, send } = await drawing('rect');
    send('pointerdown', 10, 10, { button: 2 });
    send('pointerdown', 10, 10, { isPrimary: false });
    expect(controller.drawing).to.equal(false);
    send('pointerdown', 10, 10);
    send('pointermove', 90, 60, { pointerId: 9 });
    send('pointerup', 90, 60, { pointerId: 9 });
    expect(controller.drawing).to.equal(true);
    send('pointermove', 50, 40);
    send('pointerup', 50, 40);
    expect(commits).to.deep.equal(['rect:10,60,50,90']);
  });

  it('starts nothing without a page or with a selection tool', async () => {
    const { controller, key, send, state, surface } = await drawing('ink');
    state.geometry = undefined;
    send('pointerdown', 10, 10);
    expect(key('Enter')).to.equal(false);
    state.geometry = geometry;
    surface.style.display = 'none';
    send('pointerdown', 0, 0);
    surface.style.display = '';
    for (const tool of ['select', 'highlight'] as const) {
      state.tool = tool;
      send('pointerdown', 10, 10);
      expect(key('Enter')).to.equal(false);
    }
    expect(controller.drawing).to.equal(false);
  });

  it('keeps the stroke while its page is momentarily unmeasurable, and drops it if the page is gone on release', async () => {
    const { commits, draft, send, state } = await drawing('ink');
    send('pointerdown', 10, 10);
    send('pointermove', 30, 10);
    const drawn = draft();
    state.geometry = undefined;
    send('pointermove', 60, 10);
    expect(draft()).to.equal(drawn);
    state.geometry = geometry;
    send('pointermove', 60, 10);
    expect(draft()).to.not.equal(drawn);
    state.geometry = undefined;
    send('pointerup', 60, 10);
    expect(commits).to.deep.equal([]);
    expect(draft()).to.equal('');
  });

  it('keeps the start of a rectangle in place on the page when the page is resized during the drag', async () => {
    const { commits, controller, draft, send, state, surface } = await drawing('rect');
    send('pointerdown', 50, 30);
    send('pointermove', 100, 60);
    expect(draft()!.startsWith('M50.00 30.00')).to.equal(true);
    state.geometry = { width: 400, height: 200, transform: [2, 0, 0, -2, 0, 200] };
    surface.style.inlineSize = '400px';
    surface.style.blockSize = '200px';
    controller.repaint(1);
    expect(draft()!.startsWith('M100.00 60.00')).to.equal(true);
    send('pointermove', 300, 160);
    send('pointerup', 300, 160);
    expect(commits).to.deep.equal(['rect:50,20,150,70']);
  });

  it('leaves Escape to the page until a draft exists, ignores a held Enter and a pointer stroke in progress', async () => {
    const { commits, controller, key, send } = await drawing('ink');
    expect(key('Escape')).to.equal(false);
    expect(key('Enter', { repeat: true })).to.equal(true);
    expect(controller.drawing).to.equal(false);
    send('pointerdown', 10, 10);
    expect(key('Enter')).to.equal(true);
    expect(commits).to.deep.equal([]);
    expect(key('Escape')).to.equal(true);
    expect(controller.drawing).to.equal(false);
  });
});

it('finds the topmost annotation under a point and nothing between a highlight’s lines', () => {
  const annotations = [
    { id: 'lines', page: 1, kind: 'highlight', rects: [[10, 80, 90, 90], [10, 40, 90, 50]] },
    { id: 'note', page: 1, kind: 'note', point: [150, 50] },
  ] as unknown as LyraPdfAnnotation[];
  const hit = (x: number, y: number) => hitTestAnnotations(geometry, annotations, [x, y])?.id;
  expect([hit(20, 15), hit(20, 35), hit(20, 55), hit(150, 50), hit(190, 90)]).to.deep.equal(['lines', undefined, 'lines', 'note', undefined]);
});

describe('pdf form widgets', () => {
  const widget = (fields: Record<string, unknown>) => ({ annotationType: 20, rect: [10, 10, 60, 30], ...fields });

  it('reads only complete, fillable widgets out of malformed annotation data', () => {
    const { fields, omitted } = readPdfFormFields([
      null, 'text', widget({ fieldType: 'Btn' }), widget({ fieldType: 'Unknown' }), widget({ fieldType: 'Tx', rect: 'none' }),
      widget({ fieldType: 'Btn', pushButton: true }), widget({ fieldType: 'Tx', hidden: true }),
      widget({ fieldType: 'Btn', radioButton: true, fieldName: 'plan', buttonValue: 'pro', fieldValue: 'Off' }),
      widget({ fieldType: 'Btn', radioButton: true, fieldName: 'plan', buttonValue: 'free', fieldValue: 'free' }),
      widget({ fieldType: 'Btn', checkBox: true, fieldName: 'agree', exportValue: 'Agreed', fieldValue: 'Agreed' }),
      widget({ fieldType: 'Btn', checkBox: true, fieldName: 'news', fieldValue: 'Off' }),
      widget({ fieldType: 'Ch', fieldName: 'size', combo: true, fieldValue: ['l'], options: [
        null, { displayValue: 'No value' }, { exportValue: 's', displayValue: 'Small' }, { exportValue: 'l' },
      ] }),
      widget({ fieldType: 'Tx', fieldName: 'code', maxLen: 4, fieldValue: 'AB' }),
    ], 2);
    expect(omitted).to.equal(0);
    expect(fields.map(field => `${field.type}:${field.name}=${String(field.defaultValue)}`)).to.deep.equal([
      'radio:plan=', 'radio:plan=free', 'checkbox:agree=true', 'checkbox:news=false', 'choice:size=l', 'text:code=AB',
    ]);
    expect(fields[4]!.options).to.deep.equal([{ value: 's', label: 'Small' }, { value: 'l', label: 'l' }]);
    expect(fields[5]!.maxLength).to.equal(4);
    expect(readPdfFormFields('not a list', 1).fields).to.deep.equal([]);
  });

  it('renders the widgets as named native controls that report their values', async () => {
    const { fields } = readPdfFormFields([
      widget({ fieldType: 'Btn', radioButton: true, buttonValue: 'pro' }),
      widget({ fieldType: 'Tx', fieldName: 'code', maxLen: 4 }),
    ], 1);
    const values: [string, LyraPdfFormValue, boolean][] = [];
    const page = await fixture<HTMLDivElement>(html`<div></div>`);
    render(renderFormLayer({
      page: 1, geometry, fields, omittedNotice: null, groupLabel: 'Form', values: { code: 7 as unknown as string },
      fieldLabel: (field, ordinal) => field.label || `Field ${ordinal}`, signLabel: label => label, radioGroup: name => `group-${name}`,
      onValue: (field, value, committed) => values.push([field.type, value, committed]), onSign: () => {},
    }), page);
    const [radio, code] = page.querySelectorAll('input');
    // A radio button without a name still gets a group of its own.
    expect(radio!.name).to.equal('group-p1-f0');
    expect([code!.value, code!.maxLength, code!.getAttribute('aria-label')]).to.deep.equal(['', 4, 'code']);
    radio!.click();
    code!.value = 'AB';
    code!.dispatchEvent(new Event('input', { bubbles: true }));
    code!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(values).to.deep.equal([['radio', 'pro', true], ['text', 'AB', false], ['text', 'AB', true]]);
  });

  it('limits a multiline field without a length of its own', async () => {
    const { fields } = readPdfFormFields([widget({ fieldType: 'Tx', fieldName: 'notes', multiLine: true })], 1);
    const page = await fixture<HTMLDivElement>(html`<div></div>`);
    const typed: LyraPdfFormValue[] = [];
    render(renderFormLayer({
      page: 1, geometry, fields, omittedNotice: null, groupLabel: 'Form', values: { notes: 'one' },
      fieldLabel: field => field.name, signLabel: label => label, radioGroup: name => name,
      onValue: (_field, value) => typed.push(value), onSign: () => {},
    }), page);
    const area = page.querySelector('textarea')!;
    expect(area.value).to.equal('one');
    expect(area.maxLength).to.equal(PDF_ANNOTATION_LIMITS.fieldText);
    area.value = 'two';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    expect(typed).to.deep.equal(['two']);
  });
});

describe('pdf text selection boxes', () => {
  it('scales the selected text of a page and skips text outside every known page', async () => {
    const root = await fixture<HTMLDivElement>(html`<div style="font: 16px monospace"><p
      style="margin: 0; inline-size: 100px; block-size: 50px">inside</p><p style="margin: 0">outside</p><p
      style="margin: 0; inline-size: 100px; block-size: 50px">unmeasured</p></div>`);
    const [inside, , unmeasured] = root.querySelectorAll('p');
    const range = document.createRange();
    range.selectNodeContents(root);
    const boxes = selectionBoxes(range, new Map([[1, inside!], [2, unmeasured!]]), new Map([[1, geometry]]));
    expect([...boxes.keys()]).to.deep.equal([1]);
    const text = document.createRange();
    text.selectNodeContents(inside!);
    const rect = text.getBoundingClientRect();
    // The 200x100 page is shown at 100x50, so every box is twice its size on screen.
    expect(boxes.get(1)!.some(box => Math.abs(box.width - rect.width * 2) < 1 && Math.abs(box.height - rect.height * 2) < 1)).to.equal(true);
  });
});
