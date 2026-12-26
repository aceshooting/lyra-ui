import { expect } from '@open-wc/testing';
import { chooseSrcsetCandidate } from './srcset.js';

const view1x = { devicePixelRatio: 1, innerWidth: 800 } as Window;
const view2x = { devicePixelRatio: 2, innerWidth: 800 } as Window;

describe('chooseSrcsetCandidate', () => {
  it('preserves commas inside data: URIs with and without descriptors', () => {
    const oneX = 'data:image/png;base64,AAAA,BBBB';
    const twoX = 'data:image/png;base64,CCCC,DDDD';

    expect(chooseSrcsetCandidate(`${oneX} 1x, ${twoX} 2x`, '', view1x)).to.equal(oneX);
    expect(chooseSrcsetCandidate(`${oneX} 1x, ${twoX} 2x`, '', view2x)).to.equal(twoX);
    expect(chooseSrcsetCandidate(`${oneX}, ${twoX} 2x`, '', view1x)).to.equal(oneX);
    expect(chooseSrcsetCandidate(`${oneX}, ${twoX} 2x`, '', view2x)).to.equal(twoX);
    expect(chooseSrcsetCandidate(oneX, '', view2x)).to.equal(oneX);
  });

  it('preserves commas inside CDN transform URLs such as w_800,q_auto', () => {
    const small = 'https://cdn.example/image/upload/f_auto,w_400,q_auto/photo.jpg';
    const large = 'https://cdn.example/image/upload/f_auto,w_800,q_auto/photo.jpg';
    const list = `${small} 400w, ${large} 800w`;

    expect(chooseSrcsetCandidate(list, '350px', view1x)).to.equal(small);
    expect(chooseSrcsetCandidate(list, '600px', view1x)).to.equal(large);
    expect(chooseSrcsetCandidate(large, '', view1x)).to.equal(large);
  });

  it('handles compact comma separators, parenthesized descriptors, and blank lists per HTML srcset grammar', () => {
    expect(chooseSrcsetCandidate('a.jpg 1x,b.jpg 2x', '', view2x)).to.equal('b.jpg');
    expect(chooseSrcsetCandidate('ignored.jpg (foo, bar), valid.jpg 2x', '', view1x)).to.equal('valid.jpg');
    expect(chooseSrcsetCandidate(' , , , ', '', view1x)).to.equal('');
    expect(chooseSrcsetCandidate('bad.jpg 400w 2x, fallback.jpg 1x', '', view1x)).to.equal('fallback.jpg');
  });
});

it('tolerates repeated spacing, a missing view and mixed descriptor kinds', () => {
  expect(chooseSrcsetCandidate('a.png 1x   , b.png   2x', '', null)).to.equal('a.png');
  expect(chooseSrcsetCandidate('small.png 100w, plain.png, large.png 2000w', '50vw', null)).to.equal('large.png');
  expect(chooseSrcsetCandidate('b.png 3x, a.png', '', {} as Window)).to.equal('a.png');
});
