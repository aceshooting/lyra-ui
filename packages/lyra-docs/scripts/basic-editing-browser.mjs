import assert from 'node:assert/strict';
import { zipEntry } from '../test/zip.mjs';
import { assertExternalHyperlink, wordText } from '../test/xml.mjs';
import { assertNoAxeViolations, selectDocumentText } from './lib/harness.mjs';

export async function runBasicEditing(page, check, { createEditor, saveEditor, assertProtectedParts }) {
  let basicSource;
  await check('basic editing fixture opens with actual paragraph styles and preserved OPC parts', async () => {
    basicSource = await createEditor(page, 'basic-style', 'basic-editing');
    const catalogs = await page.locator('#basic-style').evaluate(element => ({
      styles: element.paragraphStyles(), fonts: element.fontFamilies(),
      absent: element.can({ type: 'paragraph-style', styleId: 'Heading1' }),
      sourceText: element.querySelector('.docx-pages')?.textContent ?? ''
    }));
    assert.equal(catalogs.styles.ok, true, JSON.stringify(catalogs.styles));
    assert.ok(catalogs.styles.value.items.some(item => item.id === 'CustomHeading' && item.label === 'Custom Heading'));
    assert.equal(catalogs.styles.value.items.some(item => item.id === 'Heading1'), false);
    assert.deepEqual(catalogs.absent, { enabled: false, reason: 'invalid-option' });
    assert.equal(catalogs.fonts.ok, true, JSON.stringify(catalogs.fonts));
    assert.ok(catalogs.sourceText.includes('Café 東京'));
  });
  await check('paragraph select keeps selection, edits style, and undo/redo round trips', async () => {
    await selectDocumentText(page, 'basic-style');
    const select = page.locator('#basic-style lr-select[data-edit="paragraph-style"]');
    await select.getByRole('combobox').click();
    await select.locator('[part="option"][data-value="CustomHeading"]').click();
    const styled = await saveEditor(page, 'basic-style');
    assert.match(zipEntry(styled, 'word/document.xml'), /<w:pStyle\b[^>]*w:val="CustomHeading"/u);
    assertProtectedParts(styled, basicSource);
    const history = await page.locator('#basic-style').evaluate(async element => ({
      undo: await element.execute('undo'), redo: await element.execute('redo')
    }));
    assert.equal(history.undo.ok, true, JSON.stringify(history));
    assert.equal(history.redo.ok, true, JSON.stringify(history));
    const redone = await saveEditor(page, 'basic-style');
    assert.match(zipEntry(redone, 'word/document.xml'), /<w:pStyle\b[^>]*w:val="CustomHeading"/u);
    assertProtectedParts(redone, basicSource);
    const reopened = await page.evaluate(async bytes => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'basic-style-reopened';
      document.querySelector('#fixture').append(element);
      const result = await element.open(Uint8Array.from(bytes));
      return { result, text: element.querySelector('.docx-pages')?.textContent ?? '', styles: element.paragraphStyles() };
    }, redone);
    assert.equal(reopened.result.ok, true, JSON.stringify(reopened.result));
    assert.ok(reopened.text.includes('Café 東京'));
    assert.equal(reopened.styles.ok, true, JSON.stringify(reopened.styles));
    assert.ok(reopened.styles.value.items.some(item => item.id === 'CustomHeading'));
  });
  await check('mixed selections expose unavailable values and match selection restores concrete formatting', async () => {
    const source = await createEditor(page, 'basic-mixed', 'mixed-formatting');
    await selectDocumentText(page, 'basic-mixed');
    const mixed = await page.locator('#basic-mixed').evaluate(element => element.snapshot().formatting);
    for (const name of ['paragraphStyleId', 'alignment', 'fontFamily', 'fontSizePoints'])
      assert.equal(mixed[name], null, `Mixed ${name} must not be inferred from one paragraph`);
    const selected = await page.locator('#basic-mixed').evaluate(element => {
      const found = element.find('First mixed paragraph');
      if (!found.ok) return { found };
      const result = element.selectMatch(found.value.matches[0].id);
      return { result, formatting: element.snapshot().formatting };
    });
    assert.equal(selected.result.ok, true, JSON.stringify(selected));
    assert.equal(selected.formatting.paragraphStyleId, 'Normal');
    assert.equal(selected.formatting.alignment, 'left');
    assert.equal(selected.formatting.fontFamily, 'Arial');
    assert.equal(selected.formatting.fontSizePoints, 12);
    assertProtectedParts(await saveEditor(page, 'basic-mixed'), source);
  });
  await check('alignment controls serialize all four values including Word both for justify', async () => {
    const source = await createEditor(page, 'basic-alignment', 'basic-editing');
    await page.locator('#basic-alignment .docx-pages').getByText('Corpus opening', { exact: true }).click();
    await page.keyboard.insertText('Aligned paragraph');
    for (const [value, serialized] of [['left', 'left'], ['center', 'center'], ['right', 'right'], ['justify', 'both']]) {
      await page.locator(`#basic-alignment [data-edit="alignment"][data-value="${value}"]`).click();
      assert.equal(await page.locator('#basic-alignment').evaluate(element => element.snapshot().formatting.alignment), value);
      const bytes = await saveEditor(page, 'basic-alignment');
      assertProtectedParts(bytes, source);
      assert.match(zipEntry(bytes, 'word/document.xml'), new RegExp(`<w:jc\\b[^>]*w:val="${serialized}"`, 'u'));
    }
    const bytes = await saveEditor(page, 'basic-alignment');
    const reopened = await page.evaluate(async source => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'basic-alignment-reopened';
      document.querySelector('#fixture').append(element);
      return element.open(Uint8Array.from(source));
    }, bytes);
    assert.equal(reopened.ok, true, JSON.stringify(reopened));
    const roundTrip = await saveEditor(page, 'basic-alignment-reopened');
    assert.match(zipEntry(roundTrip, 'word/document.xml'), /<w:jc\b[^>]*w:val="both"/u);
    assertProtectedParts(roundTrip, source);
  });
  await check('bullet and numbered buttons create undoable list structure', async () => {
    for (const kind of ['bullet', 'numbered']) {
      const id = `basic-${kind}`;
      const source = await createEditor(page, id, 'basic-editing');
      await page.locator(`#${id} .docx-pages`).getByText('Corpus opening', { exact: true }).click();
      await page.keyboard.insertText(`${kind} item`);
      await page.locator(`#${id} [data-edit="toggle-list"][data-kind="${kind}"]`).click();
      const bytes = await saveEditor(page, id);
      assertProtectedParts(bytes, source);
      assert.match(zipEntry(bytes, 'word/document.xml'), /<w:numPr(?:\s|>)/u);
      assert.match(zipEntry(bytes, 'word/numbering.xml'), kind === 'bullet' ? /w:val="bullet"/u : /w:val="decimal"/u);
      const result = await page.locator(`#${id}`).evaluate(async element => ({ undo: await element.execute('undo'), redo: await element.execute('redo') }));
      assert.equal(result.undo.ok, true, JSON.stringify(result));
      assert.equal(result.redo.ok, true, JSON.stringify(result));
      const redone = await saveEditor(page, id);
      assert.match(zipEntry(redone, 'word/document.xml'), /<w:numPr(?:\s|>)/u);
      assertProtectedParts(redone, source);
    }
  });
  await check('font family, half-point size, and color controls serialize run formatting', async () => {
    const source = await createEditor(page, 'basic-type', 'basic-editing');
    await page.locator('#basic-type .docx-pages').getByText('Corpus opening', { exact: true }).click();
    await page.keyboard.insertText('Typography sample');
    await selectDocumentText(page, 'basic-type');
    const family = page.locator('#basic-type lr-combobox[data-edit="font-family"]');
    await family.locator('[part="combobox-input"]').fill('Arial');
    await family.locator('[part="combobox-input"]').press('Enter');
    assert.match(zipEntry(await saveEditor(page, 'basic-type'), 'word/document.xml'), /<w:rFonts\b[^>]*Arial/u);
    assert.equal((await page.locator('#basic-type').evaluate(element => element.execute('undo'))).ok, true);
    assert.equal(/<w:rFonts\b[^>]*Arial/u.test(zipEntry(await saveEditor(page, 'basic-type'), 'word/document.xml')), false);
    assert.equal((await page.locator('#basic-type').evaluate(element => element.execute('redo'))).ok, true);
    await selectDocumentText(page, 'basic-type');
    const size = page.locator('#basic-type lr-number-input[data-edit="font-size"]');
    await size.locator('[part="input"]').fill('14.5');
    await size.locator('[part="input"]').press('Tab');
    await selectDocumentText(page, 'basic-type');
    await page.locator('#basic-type [part="text-color"]').click();
    const color = page.locator('#basic-type [part="text-color-custom"]');
    await color.locator('[part="input"]').fill('#D02030');
    await color.locator('[part="input"]').press('Enter');
    await page.keyboard.press('Escape');
    const bytes = await saveEditor(page, 'basic-type');
    const xml = zipEntry(bytes, 'word/document.xml');
    assert.match(xml, /<w:rFonts\b[^>]*Arial/u);
    assert.match(xml, /<w:sz\b[^>]*w:val="29"/u);
    assert.match(xml, /<w:color\b[^>]*w:val="D02030"/u);
    assertProtectedParts(bytes, source);
    assert.equal((await page.locator('#basic-type').evaluate(element => element.execute('undo'))).ok, true);
    assert.equal(/<w:color\b[^>]*w:val="D02030"/u.test(zipEntry(await saveEditor(page, 'basic-type'), 'word/document.xml')), false);
    assert.equal((await page.locator('#basic-type').evaluate(element => element.execute('redo'))).ok, true);
    assert.match(zipEntry(await saveEditor(page, 'basic-type'), 'word/document.xml'), /<w:color\b[^>]*w:val="D02030"/u);
    const reopened = await page.evaluate(async source => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'basic-type-reopened';
      document.querySelector('#fixture').append(element);
      return element.open(Uint8Array.from(source));
    }, bytes);
    assert.equal(reopened.ok, true, JSON.stringify(reopened));
    const roundTrip = await saveEditor(page, 'basic-type-reopened');
    const reopenedXml = zipEntry(roundTrip, 'word/document.xml');
    const reopenedText = [...reopenedXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gu)].map(match => match[1]).join('');
    assert.ok(reopenedText.includes('Typography sample'));
    assert.match(reopenedXml, /<w:rFonts\b[^>]*Arial/u);
    assert.match(reopenedXml, /<w:sz\b[^>]*w:val="29"/u);
    assert.match(reopenedXml, /<w:color\b[^>]*w:val="D02030"/u);
    assertProtectedParts(roundTrip, source);
  });
  await check('automatic color and invalid formatting inputs have bounded behavior', async () => {
    await selectDocumentText(page, 'basic-type');
    await page.locator('#basic-type [part="text-color"]').click();
    await page.locator('#basic-type [data-edit="text-color-auto"]').click();
    assert.match(zipEntry(await saveEditor(page, 'basic-type'), 'word/document.xml'), /<w:color\b[^>]*w:val="auto"/u);
    const result = await page.locator('#basic-type').evaluate(async element => {
      const before = element.snapshot().revision;
      const refusals = [
        await element.execute({ type: 'font-size', points: 2.25 }),
        await element.execute({ type: 'font-size', points: Number.POSITIVE_INFINITY }),
        await element.execute({ type: 'font-family', family: 'A,'.repeat(40) }),
        await element.execute({ type: 'text-color', color: '#XYZXYZ' }),
        await element.execute({ type: 'paragraph-style', styleId: 'MissingStyle' })
      ];
      return { refusals, unchanged: before === element.snapshot().revision, color: element.snapshot().formatting.color };
    });
    assert.ok(result.refusals.every(entry => !entry.ok), JSON.stringify(result));
    assert.equal(result.unchanged, true);
    assert.equal(result.color, null);
  });
  await check('link popover inserts safe relationship and remove-link is undoable', async () => {
    const source = await createEditor(page, 'basic-link', 'basic-editing');
    await page.locator('#basic-link .docx-pages').getByText('Corpus opening', { exact: true }).click();
    const beforeTyping = await page.locator('#basic-link').evaluate(element => {
      const pages = element.querySelector('.docx-pages');
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      const record = { event: null, listener: null };
      record.listener = event => {
        let focused = document.activeElement;
        while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
        record.event = { data: event.data, inputType: event.inputType,
          targetOwned: pages.contains(event.target), focusOwned: pages.contains(focused) };
      };
      pages.__nativeInputRecord = record;
      pages.addEventListener('beforeinput', record.listener, { capture: true, once: true });
      return { revision: element.snapshot().revision.value, focusOwned: pages.contains(active) };
    });
    let nativeInput;
    try {
      assert.equal(beforeTyping.focusOwned, true, 'Linked text must be typed into basic-link');
      await page.keyboard.insertText('Linked words');
    } finally {
      nativeInput = await page.locator('#basic-link .docx-pages').evaluate(pages => {
        const record = pages.__nativeInputRecord;
        pages.removeEventListener('beforeinput', record.listener, { capture: true });
        delete pages.__nativeInputRecord;
        return record.event;
      });
    }
    assert.equal(nativeInput?.data, 'Linked words', JSON.stringify(nativeInput));
    assert.equal(nativeInput.targetOwned, true, JSON.stringify(nativeInput));
    assert.equal(nativeInput.focusOwned, true, JSON.stringify(nativeInput));
    // Native input is queued by the editor; its dispatch does not commit the document synchronously.
    await page.waitForFunction(revision => {
      const element = document.querySelector('#basic-link');
      const pages = element.querySelector('.docx-pages');
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return element.snapshot().revision.value > revision && pages.textContent.includes('Linked words') && pages.contains(active);
    }, beforeTyping.revision);
    const selectLinkedWords = async id => {
      const selected = await page.locator(`#${id}`).evaluate(element => {
        const found = element.find('Linked words');
        if (!found.ok) return { found };
        const matches = found.value.matches;
        return { matchCount: matches.length, selected: matches.length === 1 ? element.selectMatch(matches[0].id) : null };
      });
      assert.equal(selected.matchCount, 1, `${id}: expected exactly one linked-text match: ${JSON.stringify(selected)}`);
      assert.equal(selected.selected.ok, true, `${id}: ${JSON.stringify(selected)}`);
    };
    await selectLinkedWords('basic-link');
    const triggerState = () => page.locator('#basic-link').evaluate(element => {
      const popover = element.shadowRoot.querySelector('[part="link-popover"]');
      const host = popover?.querySelector('[part="link-trigger"]');
      const native = host?.shadowRoot?.querySelector('[part~="base"]');
      return { hostExpanded: host?.getAttribute('aria-expanded') ?? null,
        nativeExpanded: native?.getAttribute('aria-expanded') ?? null,
        controls: native?.getAttribute('aria-controls') ?? null, popoverId: popover?.id ?? null,
        controlsPublicHost: native && 'ariaControlsElements' in native ? native.ariaControlsElements?.includes(popover) ?? false : null };
    });
    const closed = await triggerState();
    assert.equal(closed.hostExpanded, null);
    assert.equal(closed.nativeExpanded, 'false');
    assert.ok(closed.popoverId);
    if (closed.controlsPublicHost === null) assert.equal(closed.controls, closed.popoverId);
    else assert.equal(closed.controlsPublicHost, true);
    await page.locator('#basic-link [part="link-trigger"]').click();
    await page.waitForFunction(() => {
      const popover = document.querySelector('#basic-link')?.shadowRoot?.querySelector('[part="link-popover"]');
      return popover?.querySelector('[part="link-trigger"]')?.shadowRoot?.querySelector('[part~="base"]')?.getAttribute('aria-expanded') === 'true';
    });
    const expanded = await triggerState();
    assert.equal(expanded.hostExpanded, null);
    assert.equal(expanded.nativeExpanded, 'true');
    if (expanded.controlsPublicHost === null) assert.equal(expanded.controls, closed.popoverId);
    else assert.equal(expanded.controlsPublicHost, true);
    await page.locator('#basic-link [part="link-href"] [part="input"]').fill('https://example.test/linked');
    await page.locator('#basic-link [part="link-apply"]').click();
    await page.waitForFunction(() => {
      const popover = document.querySelector('#basic-link')?.shadowRoot?.querySelector('[part="link-popover"]');
      return popover?.querySelector('[part="link-trigger"]')?.shadowRoot?.querySelector('[part~="base"]')?.getAttribute('aria-expanded') === 'false';
    });
    const bytes = await saveEditor(page, 'basic-link');
    assertExternalHyperlink(zipEntry(bytes, 'word/document.xml'), zipEntry(bytes, 'word/_rels/document.xml.rels'), {
      text: 'Linked words', target: 'https://example.test/linked'
    });
    assertProtectedParts(bytes, source);
    const refused = await page.locator('#basic-link').evaluate(async element => ({
      http: await element.execute({ type: 'link', href: Object.assign(new URL('http://example.test/unsafe'), { username: 'user', password: 'pw' }).href }),
      script: await element.execute({ type: 'link', href: 'javascript:alert(1)' })
    }));
    assert.deepEqual(refused.http, { ok: false, code: 'invalid-option' });
    assert.deepEqual(refused.script, { ok: false, code: 'invalid-option' });
    const reopened = await page.evaluate(async source => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'basic-link-reopened';
      document.querySelector('#fixture').append(element);
      return element.open(Uint8Array.from(source));
    }, bytes);
    assert.equal(reopened.ok, true, JSON.stringify(reopened));
    const roundTrip = await saveEditor(page, 'basic-link-reopened');
    assertExternalHyperlink(zipEntry(roundTrip, 'word/document.xml'), zipEntry(roundTrip, 'word/_rels/document.xml.rels'), {
      text: 'Linked words', target: 'https://example.test/linked'
    });
    assertProtectedParts(roundTrip, source);
    await selectLinkedWords('basic-link-reopened');
    await page.locator('#basic-link-reopened [part="link-trigger"]').click();
    await page.locator('#basic-link-reopened [part="link-remove"]').click();
    const unlinked = await saveEditor(page, 'basic-link-reopened');
    assert.equal((zipEntry(unlinked, 'word/document.xml').match(/<w:hyperlink\b/gu) ?? []).length,
      (zipEntry(roundTrip, 'word/document.xml').match(/<w:hyperlink\b/gu) ?? []).length - 1);
    assert.ok(wordText(zipEntry(unlinked, 'word/document.xml')).includes('Linked words'));
    const undo = await page.locator('#basic-link-reopened').evaluate(element => element.execute('undo'));
    assert.equal(undo.ok, true, JSON.stringify(undo));
    assert.match(zipEntry(await saveEditor(page, 'basic-link-reopened'), 'word/document.xml'), /<w:hyperlink\b/u);
  });
  await check('literal find spans OOXML runs without dirtying the revision', async () => {
    const result = await page.locator('#basic-style-reopened').evaluate(element => {
      const before = element.snapshot();
      const found = element.find('Café 東京');
      if (!found.ok || !found.value.matches.length) return { found };
      const first = found.value.matches[0];
      const selected = element.selectMatch(first.id, { expectedRevision: found.value.revision });
      const after = element.snapshot();
      return {
        found, selected, sameRevision: before.revision === after.revision, sameDirty: before.dirty === after.dirty,
        selectionAdvanced: after.selection.version > before.selection.version,
        frozen: Object.isFrozen(found.value) && Object.isFrozen(first),
      };
    });
    assert.equal(result.found.ok, true, JSON.stringify(result));
    assert.equal(result.found.value.matches.length, 2);
    assert.equal(result.found.value.matches[0].text, 'Café 東京');
    assert.equal(result.selected.ok, true, JSON.stringify(result));
    assert.equal(result.sameRevision, true);
    assert.equal(result.sameDirty, true);
    assert.equal(result.selectionAdvanced, true);
    assert.equal(result.frozen, true);
    for (const match of result.found.value.matches) {
      assert.ok(match.before.length <= 48 && match.after.length <= 48);
    }
  });
  await check('find options, stale ids, foreign ids and bounded results refuse safely', async () => {
    const result = await page.locator('#basic-style-reopened').evaluate(element => {
      const first = element.find('alpha', { matchCase: true, wholeWord: true });
      const id = first.ok ? first.value.matches[0]?.id : '';
      const second = element.find('Alpha', { matchCase: true, wholeWord: true });
      return {
        first, second,
        stale: element.selectMatch(id),
        forged: element.replaceMatch('forged', 'X'),
        wrongRevision: second.ok && second.value.matches[0]
          ? element.selectMatch(second.value.matches[0].id, { expectedRevision: { documentId: 'foreign', value: 0 } }) : null
      };
    });
    assert.equal(result.first.ok, true, JSON.stringify(result));
    assert.equal(result.first.value.matches.length, 1, 'whole-word alpha included alphabeta');
    assert.equal(result.second.ok, true, JSON.stringify(result));
    assert.equal(result.second.value.matches.length, 1);
    assert.deepEqual(result.stale, { ok: false, code: 'stale-search' });
    assert.deepEqual(result.forged, { ok: false, code: 'stale-search' });
    assert.equal(result.wrongRevision.ok, false);
    await createEditor(page, 'basic-limit', 'search-limit');
    const limited = await page.locator('#basic-limit').evaluate(element => element.find('needle'));
    assert.equal(limited.ok, true, JSON.stringify(limited));
    assert.equal(limited.value.matches.length, 100);
    assert.equal(limited.value.truncated, true);
    const foreign = await page.evaluate(() => {
      const first = document.querySelector('#basic-style-reopened');
      const second = document.querySelector('#basic-limit');
      const found = first.find('Café');
      return found.ok ? second.selectMatch(found.value.matches[0].id) : found;
    });
    assert.deepEqual(foreign, { ok: false, code: 'stale-search' });
  });
  await check('mailto and fragment links survive bounded edits, save and reopen', async () => {
    for (const [name, href] of [['mail', 'mailto:reader@example.test'], ['fragment', '#chapter']]) {
      const id = `basic-link-${name}`;
      const source = await createEditor(page, id, 'basic-editing');
      const applied = await page.locator(`#${id}`).evaluate((element, href) => {
        const found = element.find('Café 東京');
        if (!found.ok) return found;
        const selected = element.selectMatch(found.value.matches[0].id);
        return selected.ok ? element.execute({ type: 'link', href, text: 'Bounded link' }) : selected;
      }, href);
      assert.equal(applied.ok, true, JSON.stringify(applied));
      const bytes = await saveEditor(page, id);
      assertProtectedParts(bytes, source);
      const checkTarget = data => {
        const xml = zipEntry(data, 'word/document.xml');
        assert.match(xml, /<w:hyperlink\b/u);
        assert.ok(xml.includes('Bounded link'));
        const relationships = zipEntry(data, 'word/_rels/document.xml.rels');
        assert.ok(relationships.includes(href) || (name === 'fragment' && /w:anchor="chapter"/u.test(xml)));
      };
      checkTarget(bytes);
      const reopened = await page.locator(`#${id}`).evaluate((element, data) => element.open(Uint8Array.from(data)), bytes);
      assert.equal(reopened.ok, true, JSON.stringify(reopened));
      const roundTrip = await saveEditor(page, id);
      checkTarget(roundTrip);
      assertProtectedParts(roundTrip, source);
    }
  });
  await check('XML-invalid authored text is refused before any content or revision changes', async () => {
    await createEditor(page, 'basic-xml-text', 'basic-editing');
    const result = await page.locator('#basic-xml-text').evaluate(async element => {
      const invalid = ['\u0000', '\u000b', '\ufffe', '\ud800', '\udc00'];
      const found = element.find('Café 東京');
      if (!found.ok) return { found };
      const before = element.snapshot().revision;
      const links = [];
      for (const text of invalid) links.push(await element.execute({ type: 'link', href: 'https://example.test', text }));
      const replacements = invalid.map(text => element.replaceMatch(found.value.matches[0].id, text));
      const unchanged = element.snapshot().revision === before;
      const valid = element.replaceMatch(found.value.matches[0].id, '😀 東京\tline\nnext\rend');
      return { found, links, replacements, unchanged, valid };
    });
    assert.equal(result.found.ok, true, JSON.stringify(result));
    for (const refusal of [...result.links, ...result.replacements])
      assert.deepEqual(refusal, { ok: false, code: 'invalid-option' });
    assert.equal(result.unchanged, true);
    assert.equal(result.valid.ok, true, JSON.stringify(result));
    const saved = await saveEditor(page, 'basic-xml-text');
    assert.ok(zipEntry(saved, 'word/document.xml').includes('😀'));
    assertProtectedParts(saved, basicSource);
  });
  await check('empty replacement deletes one match and one undo restores it', async () => {
    await createEditor(page, 'basic-delete', 'basic-editing');
    const result = await page.locator('#basic-delete').evaluate(element => {
      const found = element.find('Café 東京');
      if (!found.ok) return { found };
      const before = element.snapshot().revision;
      const replaced = element.replaceMatch(found.value.matches[0].id, '', { expectedRevision: found.value.revision });
      const stale = element.replaceMatch(found.value.matches[0].id, 'stale');
      return { found, replaced, stale, advanced: element.snapshot().revision.value === before.value + 1 };
    });
    assert.equal(result.found.ok, true, JSON.stringify(result));
    assert.equal(result.replaced.ok, true, JSON.stringify(result));
    assert.deepEqual(result.stale, { ok: false, code: 'stale-search' });
    assert.equal(result.advanced, true);
    const deleted = await saveEditor(page, 'basic-delete');
    assert.equal(zipEntry(deleted, 'word/document.xml').includes('Café 東京'), true, 'The second match must remain');
    assertProtectedParts(deleted, basicSource);
    const undo = await page.locator('#basic-delete').evaluate(element => element.execute('undo'));
    assert.equal(undo.ok, true, JSON.stringify(undo));
    const restored = await page.locator('#basic-delete').evaluate(element => element.find('Café 東京'));
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal(restored.value.matches.length, 2);
  });
  await check('find Previous wraps to last, then fresh Next starts at first', async () => {
    await createEditor(page, 'basic-navigation', 'basic-editing');
    const id = 'basic-navigation';
    await page.locator(`#${id} [part="find-toggle"]`).click();
    await page.locator(`#${id} [part="find-query"] [part="input"]`).fill('Café 東京');
    const composing = await page.locator(`#${id}`).evaluate(async element => {
      const field = element.shadowRoot.querySelector('[part="find-query"]');
      const input = field.shadowRoot.querySelector('[part="input"]');
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', isComposing: true, bubbles: true, composed: true, cancelable: true,
      }));
      await element.updateComplete;
      return element.shadowRoot.querySelector('[part="find-count"]').textContent.trim();
    });
    assert.equal(composing, '', 'IME confirmation must not submit a find query');
    await page.locator(`#${id} [part="find-submit"]`).click();
    assert.equal(await page.locator(`#${id} [part="find-replace"]`).getAttribute('hint'), 'Choose Previous match or Next match before replacing.');
    await page.locator(`#${id} [part="find-previous"]`).click();
    assert.equal(await page.locator(`#${id} [part="find-replace"]`).getAttribute('hint'), '');
    await page.locator(`#${id} [part="find-replace"] [part="input"]`).fill('Last only');
    await page.locator(`#${id} [part="find-replace-button"]`).click();
    const last = zipEntry(await saveEditor(page, id), 'word/document.xml');
    assert.ok(last.includes('Last only'));
    assert.ok(last.indexOf('Last only') > last.indexOf('Alpha alphabeta'), 'Previous selected the first match');
    const remaining = await page.locator(`#${id}`).evaluate(element => element.find('Café 東京'));
    assert.equal(remaining.ok, true, JSON.stringify(remaining));
    assert.equal(remaining.value.matches.length, 1);
    await page.locator(`#${id} [part="find-submit"]`).click();
    await page.locator(`#${id} [part="find-next"]`).click();
    await page.locator(`#${id} [part="find-replace"] [part="input"]`).fill('First only');
    await page.locator(`#${id} [part="find-replace-button"]`).click();
    const bytes = await saveEditor(page, id);
    const first = zipEntry(bytes, 'word/document.xml');
    assert.ok(first.includes('First only'));
    assert.ok(first.indexOf('First only') < first.indexOf('Alpha alphabeta'), 'Next skipped the first match');
    assert.ok(first.indexOf('Last only') > first.indexOf('Alpha alphabeta'));
    assertProtectedParts(bytes, basicSource);
  });
  await check('find pane navigates and replaces one match through native controls', async () => {
    const id = 'basic-style-reopened';
    await page.locator(`#${id} [part="find-toggle"]`).click();
    await page.locator(`#${id} [part="find-query"] [part="input"]`).fill('Café 東京');
    await page.locator(`#${id} [part="find-submit"]`).click();
    assert.match((await page.locator(`#${id} [part="find-count"]`).textContent()) ?? '', /2/u);
    await page.locator(`#${id} [part="find-next"]`).click();
    await page.locator(`#${id} [part="find-replace"] [part="input"]`).fill('Replaced 東京');
    await page.locator(`#${id} [part="find-replace-button"]`).click();
    const changed = await saveEditor(page, id);
    assert.ok(zipEntry(changed, 'word/document.xml').includes('Replaced 東京'));
    assertProtectedParts(changed, basicSource);
    const undo = await page.locator(`#${id}`).evaluate(element => element.execute('undo'));
    assert.equal(undo.ok, true, JSON.stringify(undo));
    const restored = await saveEditor(page, id);
    assert.equal(zipEntry(restored, 'word/document.xml').includes('Replaced 東京'), false);
    assert.ok(zipEntry(restored, 'word/document.xml').includes('Café'));
  });
  await check('read-only search selects matches but refuses replacement', async () => {
    const source = await page.evaluate(() => window.__docxTest.fixture('basic-editing'));
    const result = await page.evaluate(async bytes => {
      const element = document.createElement('lr-docx-editor');
      element.id = 'basic-readonly';
      element.readOnly = true;
      document.querySelector('#fixture').append(element);
      const opened = await element.open(Uint8Array.from(bytes));
      if (!opened.ok) return { opened };
      const found = element.find('Café 東京');
      if (!found.ok || !found.value.matches.length) return { opened, found };
      const before = element.snapshot();
      const selected = element.selectMatch(found.value.matches[0].id);
      const replaced = element.replaceMatch(found.value.matches[0].id, 'Forbidden');
      return { opened, found, selected, replaced, sameRevision: before.revision === element.snapshot().revision };
    }, [...source]);
    assert.equal(result.opened.ok, true, JSON.stringify(result));
    assert.equal(result.found.ok, true, JSON.stringify(result));
    assert.equal(result.selected.ok, true, JSON.stringify(result));
    assert.deepEqual(result.replaced, { ok: false, code: 'read-only' });
    assert.equal(result.sameRevision, true);
  });
  await check('ordinary typing avoids catalogs, find and save', async () => {
    await createEditor(page, 'basic-typing');
    await page.locator('#basic-typing').evaluate(element => {
      element.__catalogSpy = { paragraphStyles: 0, fontFamilies: 0, find: 0, save: 0 };
      element.__catalogOriginals = {};
      for (const name of Object.keys(element.__catalogSpy)) {
        element.__catalogOriginals[name] = element[name];
        element[name] = function (...args) {
          this.__catalogSpy[name]++;
          return this.__catalogOriginals[name].apply(this, args);
        };
      }
    });
    await page.locator('#basic-typing .docx-pages').click();
    for (const character of 'ordinary') await page.keyboard.insertText(character);
    await page.waitForFunction(() => {
      const editor = document.querySelector('#basic-typing');
      return editor?.snapshot()?.revision?.value > 0 && editor.querySelector('.docx-pages')?.textContent.includes('ordinary');
    });
    const result = await page.locator('#basic-typing').evaluate(element => {
      const calls = { ...element.__catalogSpy };
      for (const [name, original] of Object.entries(element.__catalogOriginals)) element[name] = original;
      return { calls, text: element.querySelector('.docx-pages')?.textContent ?? '' };
    });
    assert.deepEqual(result.calls, { paragraphStyles: 0, fontFamilies: 0, find: 0, save: 0 });
    assert.ok(result.text.includes('ordinary'));
  });
  await check('open find pane remains accessible in narrow RTL layout', async () => {
    const element = page.locator('#basic-style-reopened');
    await element.evaluate(async editor => {
      editor.setAttribute('dir', 'rtl');
      await editor.updateComplete;
    });
    await page.setViewportSize({ width: 320, height: 780 });
    const fontSize = await element.evaluate(editor => {
      const input = editor.shadowRoot.querySelector('[part="font-size"]').shadowRoot.querySelector('[part="input"]');
      const context = document.createElement('canvas').getContext('2d');
      context.font = getComputedStyle(input).font;
      return { width: input.getBoundingClientRect().width, required: context.measureText('14.5').width };
    });
    assert.ok(fontSize.width >= fontSize.required, 'The font-size field must visibly fit a fractional value at 320px');
    await assertNoAxeViolations(page, 'basic-style-reopened');
    assert.ok(await element.locator('[part="find"]').isVisible());
    await page.setViewportSize({ width: 1440, height: 900 });
  });
}
