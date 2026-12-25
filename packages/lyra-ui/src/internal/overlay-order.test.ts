import { expect } from '@open-wc/testing';
import { reserveOverlayOrder, takeOverlayOrder } from './overlay-order.js';

it('uses a reserved position once, and only in the document it was reserved for', () => {
  const reservation = reserveOverlayOrder(document);
  const later = takeOverlayOrder(document);
  const reserved = takeOverlayOrder(document, reservation);
  expect(reserved).to.be.lessThan(later);
  expect(takeOverlayOrder(document, reservation)).to.be.greaterThan(later);

  const moved = reserveOverlayOrder(document);
  const last = takeOverlayOrder(document);
  const elsewhere = document.implementation.createHTMLDocument('');
  expect(takeOverlayOrder(elsewhere, moved)).to.be.a('number');
  expect(takeOverlayOrder(document, moved)).to.be.greaterThan(last);
});
