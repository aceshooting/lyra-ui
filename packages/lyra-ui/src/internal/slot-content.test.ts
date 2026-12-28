import { expect } from '@open-wc/testing';
import { isDefaultLabelNode } from './default-label-forwarding.js';
import {
  assignedConsumerNodes,
  hasSlotContent,
  isSlotElement,
  slotConsumerNodes,
  slotContentKindOf,
} from './slot-content.js';

describe('slot-content', () => {
  it('ignores comment nodes so Lit markers and HTML comments never read as text content', () => {
    const comment = document.createComment('?lit$12345$');
    const htmlComment = document.createComment('slot note');
    const whitespace = document.createTextNode('  \n\t  ');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const text = document.createTextNode('Label');

    expect(slotContentKindOf([comment])).to.equal(0);
    expect(slotContentKindOf([comment, htmlComment, whitespace])).to.equal(0);
    expect(slotContentKindOf([comment, icon])).to.equal(2);
    expect(slotContentKindOf([icon, comment])).to.equal(2);
    expect(slotContentKindOf([comment, text])).to.equal(1);
    expect(slotContentKindOf([document.createProcessingInstruction('xml', 'version="1.0"')])).to.equal(0);
  });

  it('agrees with hasSlotContent when light DOM contains only comments or whitespace', () => {
    const host = document.createElement('div');
    host.append(document.createComment('?lit$marker$'), document.createTextNode('   '));
    expect(slotContentKindOf(slotConsumerNodes(host))).to.equal(0);
    expect(hasSlotContent(host)).to.equal(false);

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.append(icon);
    expect(slotContentKindOf(slotConsumerNodes(host))).to.equal(2);
    expect(hasSlotContent(host)).to.equal(true);
  });

  it('expands forwarding slots through assignedConsumerNodes without counting fallback chrome', () => {
    const outer = document.createElement('div');
    const outerRoot = outer.attachShadow({ mode: 'open' });
    const inner = document.createElement('div');
    const forwarder = document.createElement('slot');
    forwarder.slot = 'label';
    forwarder.append(document.createTextNode('fallback text'));
    inner.append(forwarder);
    outerRoot.append(inner);
    document.body.append(outer);

    try {
      expect(isSlotElement(forwarder)).to.equal(true);
      expect(assignedConsumerNodes(forwarder).length).to.equal(0);
      expect(slotConsumerNodes(inner, 'label').length).to.equal(0);
      expect(slotContentKindOf(slotConsumerNodes(inner, 'label'))).to.equal(0);

      const commentOnly = document.createComment('marker');
      outer.append(commentOnly);
      expect(slotContentKindOf(slotConsumerNodes(inner, 'label'))).to.equal(0);

      const consumer = document.createElement('span');
      consumer.textContent = 'Real label';
      outer.append(consumer);
      expect(assignedConsumerNodes(forwarder).length).to.equal(1);
      expect(slotContentKindOf(slotConsumerNodes(inner, 'label'))).to.equal(1);
    } finally {
      outer.remove();
    }
  });
});

it('places and counts a form by itself, not by a field named nodeType', () => {
  const host = document.createElement('div');
  host.innerHTML = '<form slot="start"><input name="nodeType"></form>';
  const form = host.firstElementChild!;
  expect(isDefaultLabelNode(form)).to.equal(false);
  expect(slotConsumerNodes(host)).to.have.length(0);
  expect(hasSlotContent(host, 'start')).to.equal(true);
});
