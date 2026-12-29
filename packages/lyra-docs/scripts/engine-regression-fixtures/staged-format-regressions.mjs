import { serializeOoxmlPart } from '@docx-editor.dev/core/store';
import { createDocxEditor } from 'virtual:docx-engine/editor/docx-editor.ts';
import { createClipboardHandlers } from 'virtual:docx-engine/editor/surface-input.ts';
import { performanceDocxFixture } from '../../test/performance-fixture.mjs';

/** The engine stages formatting, instead of writing it at once, from 4,096 paragraphs on. */
const STAGED_PARAGRAPHS = 4_200;

function check(value, message) {
    if (!value)
        throw new Error(message);
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function writtenBody(surface) {
    return new DOMParser().parseFromString(serializeOoxmlPart(surface.session.part()), 'application/xml');
}

/** Whether the document has a run with this text and every such run is written as bold. */
function isBold(surface, text) {
    const runs = [...writtenBody(surface).getElementsByTagNameNS(W, 'r')].filter(run => run.textContent.includes(text));
    return runs.length > 0 && runs.every((run) => {
        const bold = run.getElementsByTagNameNS(W, 'b')[0];
        return !!bold && !['0', 'false', 'off'].includes(bold.getAttributeNS(W, 'val'));
    });
}

/** The note and the paste replace the selected text, so its formatting can be read only before they land. */
function stagedFormatWritten(surface) {
    return [1, STAGED_PARAGRAPHS].every(paragraph => isBold(surface, `Performance fixture paragraph ${paragraph}:`));
}

async function withEditor(paragraphs, run) {
    const scroller = document.body.appendChild(document.createElement('div'));
    scroller.className = 'docx-editor__scroll-container';
    scroller.style.cssText = 'width:900px;height:700px;overflow:auto';
    const container = scroller.appendChild(document.createElement('div'));
    const editor = createDocxEditor({ container, fonts: [], document: performanceDocxFixture(paragraphs) });
    try {
        await editor.save();
        check(editor.surface, 'the document did not mount');
        await run(editor.surface, container);
    }
    finally {
        editor.destroy();
        scroller.remove();
    }
}

function stageBold(surface, container) {
    surface.flushPendingInput();
    surface.selectAll();
    const revision = surface.session.packageRevision();
    const press = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true });
    container.querySelector('.docx-pages').dispatchEvent(press);
    check(press.defaultPrevented, 'the shortcut must be taken');
    check(surface.session.packageRevision() === revision, 'the formatting must be staged, not written');
}

/** Formatting staged before an action that prepares features belongs to its starting state. */
export async function stagedFormatRegression() {
    await withEditor(STAGED_PARAGRAPHS, async (surface, container) => {
        stageBold(surface, container);
        const inserted = surface.insertNotePrepared('footnote');
        const written = stagedFormatWritten(surface);
        surface.layout();
        check(await inserted, 'a note after staged formatting must be inserted');
        check(written, 'the staged formatting must be written before the note');
        check(writtenBody(surface).getElementsByTagNameNS(W, 'footnoteReference').length === 1, 'the note must be in the document');
    });
    await withEditor(STAGED_PARAGRAPHS, async (surface, container) => {
        stageBold(surface, container);
        const pasted = surface.pasteRichPrepared('Pasted', '<b>Pasted</b>');
        const written = stagedFormatWritten(surface);
        surface.layout();
        check(await pasted, 'a paste after staged formatting must land');
        check(written, 'the staged formatting must be written before the paste');
        check(isBold(surface, 'Pasted'), 'the pasted text must be in the document');
        const stale = surface.pasteRichPrepared('Late', '<b>Late</b>');
        surface.type('Edited');
        check(!await stale, 'a paste must still be refused after an edit during its preparation');
        surface.flushPendingInput();
        const text = writtenBody(surface).documentElement.textContent;
        check(text.includes('Pasted') && text.includes('Edited'), 'the first paste and the edit must stay');
        check(!text.includes('Late'), 'nothing of the refused paste may reach the document');
    });
}

/** "Paste without formatting" applies to one paste, also when that paste is refused. */
export async function refusedPlainPasteRegression() {
    await withEditor(3, async surface => {
        let accepts = false;
        const pasted = [];
        const { onPaste } = createClipboardHandlers({
            armForcePlainPaste: surface.armForcePlainPaste,
            pasteRichPrepared: (...args) => { pasted.push(surface.pasteRichPrepared(...args)); return pasted.at(-1); },
        }, { adoptBeforeInput: () => accepts });
        const paste = () => onPaste({
            preventDefault() {},
            clipboardData: { types: ['text/plain', 'text/html'], files: [], items: [], getData: type => type === 'text/html' ? '<b>Bold words</b>' : 'Bold words' },
        });
        surface.armForcePlainPaste();
        paste();
        check(pasted.length === 0, 'the paste must be refused');
        accepts = true;
        paste();
        check(pasted.length === 1 && await pasted[0], 'the next paste must land');
        check(isBold(surface, 'Bold words'), 'the next paste must keep its formatting');
    });
}
