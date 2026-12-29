import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-markdown.js';
import '../../lr-markdown-core.js';
import { finishMarkdownHtml, markdownSanitizerPolicy } from './markdown-shared.js';
import { loadMarkdownDeps } from './markdown-loader.js';

type MarkdownTag = 'lr-markdown' | 'lr-markdown-core';
type MarkdownHost = HTMLElement & {
  content: string;
  htmlMode: 'sanitize' | 'escape' | 'trusted';
  withoutImages: boolean;
  streaming: boolean;
  streamingRender: 'plain' | 'progressive';
  updateComplete: Promise<boolean>;
};

const TAGS: readonly MarkdownTag[] = ['lr-markdown', 'lr-markdown-core'];
const mounted: HTMLElement[] = [];

afterEach(() => {
  for (const element of mounted.splice(0)) element.remove();
});

let beaconSequence = 0;
/** A unique, unreachable URL per assertion, so resource timing can prove it was never requested. */
function beaconUrl(): string {
  beaconSequence += 1;
  return `https://example.invalid/lyra-without-images-${beaconSequence}-${Date.now()}.png`;
}

function mount(tag: MarkdownTag, setup: (el: MarkdownHost) => void): MarkdownHost {
  const el = document.createElement(tag) as MarkdownHost;
  setup(el);
  mounted.push(el);
  document.body.append(el);
  return el;
}

function contentOf(el: MarkdownHost): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>('[part="content"]') ?? null;
}

async function rendered(el: MarkdownHost, text: string): Promise<HTMLElement> {
  await el.updateComplete;
  await waitUntil(
    () => contentOf(el)?.querySelector('p') != null && (contentOf(el)?.textContent ?? '').includes(text),
    `${el.localName} did not render ${text}`,
  );
  return contentOf(el)!;
}

function imageLoaders(root: ParentNode): number {
  return root.querySelectorAll('img, picture source, image, feImage, input[type="image"], video[poster]').length;
}

function requested(url: string): boolean {
  return performance.getEntriesByName(url).length > 0;
}

for (const tag of TAGS) {
  describe(`<${tag}> without-images`, () => {
    it('defaults to false and still renders a Markdown image (unset-regression)', async () => {
      const src = beaconUrl();
      const el = mount(tag, (host) => { host.content = `before ![chart](${src}) after`; });
      expect(el.withoutImages).to.equal(false);
      expect(el.hasAttribute('without-images')).to.equal(false);
      await el.updateComplete;
      await waitUntil(() => contentOf(el)?.querySelector('img') != null, 'default image did not render');
      const img = contentOf(el)!.querySelector('img')!;
      expect(img.getAttribute('src')).to.equal(src);
      expect(img.getAttribute('alt')).to.equal('chart');
      expect(img.getAttribute('part')).to.equal('img');
    });

    it('drops a reference whose address only looks like a fragment, and keeps real ones', async () => {
      const el = mount(tag, (host) => {
        host.htmlMode = 'trusted';
        host.withoutImages = true;
        host.content = '<p>body</p><svg width="20" height="20"><defs><path id="tp" d="M0 9h20"/><linearGradient id="fill"/></defs>'
          + '<text><textPath class="far" href="&#xA0;#tp">a</textPath><textPath class="near" href=" #tp">b</textPath></text>'
          + '<rect class="far" fill="url(&#xA0;#fill)"/><rect class="near" fill="url( #fill )"/></svg>';
      });
      const root = await rendered(el, 'body');
      const kept = (name: string): boolean[] => [...root.querySelectorAll(`.${name}`)].map((node) => node.hasAttribute('href') || node.hasAttribute('fill'));
      expect([kept('far'), kept('near')]).to.deep.equal([[false, false], [true, true]]);
    });

    it('judges a link by the address the browser opens', async () => {
      const el = mount(tag, (host) => {
        host.htmlMode = 'trusted';
        host.setAttribute('link-schemes', 'https');
        host.content = '<p>body</p><a href="&#xA0;https://example.test/">a</a><a href=" https://example.test/">b</a>'
          + '<math><mi href="&#xA0;https://example.test/">c</mi><mi href="https://example.test/">d</mi></math>';
      });
      const root = await rendered(el, 'body');
      expect([...root.querySelectorAll('[href]')].map((node) => node.textContent)).to.deep.equal(['b', 'd']);
    });

    it('reflects the without-images attribute into the property', async () => {
      const el = mount(tag, (host) => { host.setAttribute('without-images', ''); });
      await el.updateComplete;
      expect(el.withoutImages).to.equal(true);
    });

    it('renders a Markdown image as its alt text and never requests its source', async () => {
      const src = beaconUrl();
      const el = mount(tag, (host) => {
        host.setAttribute('without-images', '');
        host.content = `before ![tracking *pixel*](${src} "title") after`;
      });
      const root = await rendered(el, 'after');
      expect(imageLoaders(root)).to.equal(0);
      expect(root.textContent).to.include('before tracking pixel after');
      // Give a hypothetical request time to surface in resource timing.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(requested(src)).to.equal(false);
    });

    it('renders a linked image as alt text inside the surviving link', async () => {
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.content = `[![badge](${beaconUrl()})](https://example.com/build) done`;
      });
      const root = await rendered(el, 'done');
      expect(imageLoaders(root)).to.equal(0);
      const link = root.querySelector('a[part="link"]')!;
      expect(link.getAttribute('href')).to.equal('https://example.com/build');
      expect(link.textContent).to.equal('badge');
    });

    for (const mode of ['sanitize', 'trusted'] as const) {
      it(`strips raw-HTML image loaders in ${mode} mode, keeping img alt text`, async () => {
        const src = beaconUrl();
        const srcset = beaconUrl();
        const poster = beaconUrl();
        const svgImage = beaconUrl();
        const el = mount(tag, (host) => {
          host.withoutImages = true;
          host.htmlMode = mode;
          host.content = [
            `lead <img src="${src}" srcset="${srcset} 2x" alt="raw alt"> tail`,
            '',
            `<picture><source srcset="${srcset}"><img src="${src}" alt="pictured"></picture>`,
            '',
            `<p><svg width="10" height="10"><image href="${svgImage}" width="10" height="10"></image></svg> svg</p>`,
            '',
            `<video poster="${poster}"></video>`,
            '',
            `<p><input type="image" src="${src}" alt="submit image"> end</p>`,
          ].join('\n');
        });
        const root = await rendered(el, 'end');
        expect(imageLoaders(root)).to.equal(0);
        expect(root.querySelector('video')?.hasAttribute('poster') ?? false).to.equal(false);
        expect(root.textContent).to.include('lead raw alt tail');
        expect(root.textContent).to.include('pictured');
        expect(root.textContent).to.include('submit image');
        await new Promise((resolve) => setTimeout(resolve, 50));
        for (const url of [src, srcset, poster, svgImage]) expect(requested(url), url).to.equal(false);
      });
    }

    it('drops background attributes and external SVG references, keeping local ones', async () => {
      const urls = [beaconUrl(), beaconUrl(), beaconUrl()];
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.content = [
          `<table/background="${urls[0]}"><tr><td>cell</td></tr></table>`,
          '',
          `<p><svg width="9" height="9"><rect id="a" width="9" height="9" mask="&#117;rl(${urls[1]})"></rect>`
          + `<rect id="b" width="9" height="9" filter='url("${urls[2]}")' fill="url(#paint)"></rect></svg> end</p>`,
        ].join('\n');
      });
      const root = await rendered(el, 'end');
      expect(root.querySelectorAll('[background], [mask], [filter]').length).to.equal(0);
      expect(root.querySelectorAll('rect').length).to.equal(2);
      expect(root.querySelector('[fill]')?.getAttribute('fill')).to.equal('url(#paint)');
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const url of urls) expect(requested(url), url).to.equal(false);
    });

    it('drops references of drawings to other files, keeping local ones and links', async () => {
      const names = ['linearGradient', 'radialGradient', 'pattern', 'filter', 'textPath'];
      const drawing = (attribute: string, target: string): string => `<svg width="9" height="9">${names
        .map((name) => `<${name} ${attribute}="${target}"></${name}>`).join('')}<a ${attribute}="/page"><text>t</text></a></svg>`;
      const left = async (attribute: string, target: string): Promise<(string | null)[]> => {
        const el = mount(tag, (host) => {
          host.withoutImages = true;
          host.content = `<p>${drawing(attribute, target)} end</p>`;
        });
        const root = await rendered(el, 'end');
        return [...root.querySelectorAll('svg > *')].map((element) => element.getAttribute(attribute));
      };
      for (const attribute of ['href', 'xlink:href']) {
        expect(await left(attribute, `/file-${Date.now()}.svg#x`), attribute).to.deep.equal([...names.map(() => null), '/page']);
        expect(await left(attribute, '#x'), attribute).to.deep.equal([...names.map(() => '#x'), '/page']);
      }
    });

    it('drops media sources and MathML glyph images', async () => {
      const urls = [beaconUrl(), beaconUrl(), beaconUrl(), beaconUrl()];
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.content = [
          `<audio controls src="${urls[0]}"></audio>`,
          '',
          `<video controls src="${urls[1]}"><source src="${urls[2]}"><track default src="${urls[2]}"></video>`,
          '',
          `<p><math><mi><mglyph src="${urls[3]}" alt="glyph"></mglyph></mi></math> end</p>`,
        ].join('\n');
      });
      const root = await rendered(el, 'end');
      expect(root.querySelectorAll('audio[src], video[src], source, track, mglyph').length).to.equal(0);
      expect(root.querySelectorAll('audio, video').length).to.equal(2);
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const url of urls) expect(requested(url), url).to.equal(false);
    });

    it('keeps escape mode showing raw HTML as text while dropping Markdown images', async () => {
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.htmlMode = 'escape';
        host.content = `![alt words](${beaconUrl()}) and <img alt="x" src="y"> end`;
      });
      const root = await rendered(el, 'end');
      expect(imageLoaders(root)).to.equal(0);
      expect(root.textContent).to.include('alt words and <img alt="x" src="y"> end');
    });

    it('removes authored style elements in sanitize mode', async () => {
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.content = `styled <span>x</span><style>:host { background: url(/lyra-without-images-beacon.png); }</style> end`;
      });
      const root = await rendered(el, 'x end');
      expect(root.querySelector('style') === null).to.equal(true);
    });

    it('re-renders when the property toggles in either direction', async () => {
      const src = beaconUrl();
      const el = mount(tag, (host) => { host.content = `![toggle alt](${src}) end`; });
      await el.updateComplete;
      await waitUntil(() => contentOf(el)?.querySelector('img') != null, 'image did not render before toggling');

      el.withoutImages = true;
      await el.updateComplete;
      await waitUntil(() => contentOf(el)?.querySelector('img') == null, 'image survived without-images');
      expect(contentOf(el)!.textContent).to.include('toggle alt end');

      el.withoutImages = false;
      await el.updateComplete;
      await waitUntil(() => contentOf(el)?.querySelector('img') != null, 'image did not return after clearing');
      expect(contentOf(el)!.querySelector('img')!.getAttribute('src')).to.equal(src);
    });

    it('applies to progressively streamed settled blocks and the settled document', async () => {
      const el = mount(tag, (host) => {
        host.withoutImages = true;
        host.streaming = true;
        host.streamingRender = 'progressive';
        host.content = `# Answer\n\n![streamed alt](${beaconUrl()})\n\n<img src="${beaconUrl()}" alt="raw streamed">\n\nnext block\n\n`;
      });
      await el.updateComplete;
      await waitUntil(() => (contentOf(el)?.textContent ?? '').includes('next block'), 'progressive blocks did not settle');
      expect(imageLoaders(contentOf(el)!)).to.equal(0);
      expect(contentOf(el)!.textContent).to.include('streamed alt');

      el.streaming = false;
      await el.updateComplete;
      await waitUntil(() => contentOf(el)?.querySelector('h1') != null && !el.hasAttribute('aria-busy'), 'document did not settle');
      expect(imageLoaders(contentOf(el)!)).to.equal(0);
      expect(contentOf(el)!.textContent).to.include('raw streamed');
    });
  });
}

describe('without-images helpers', () => {
  it('forbids style elements in the sanitize policy and has none in trusted mode', () => {
    expect(markdownSanitizerPolicy({ htmlMode: 'sanitize', math: false }))
      .to.have.property('FORBID_TAGS').that.includes('style');
    expect(markdownSanitizerPolicy({ htmlMode: 'trusted', math: false })).to.equal(null);
  });

  it('strips images even when the parser reported no raw HTML (consumer renderer output)', async () => {
    const deps = await loadMarkdownDeps();
    const markup = '<p><img src="https://example.invalid/a.png" alt="from extension"> ok</p>';
    expect(finishMarkdownHtml(deps, null, markup, false, true)).to.equal('<p>from extension ok</p>');
    expect(finishMarkdownHtml(deps, null, markup, false)).to.equal(markup);
  });
});

for (const tag of TAGS) {
  it(`${tag}: sanitized content cannot add a style element to the shadow root by default`, async () => {
    const el = mount(tag, host => {
      host.content = '# Title\n\n<style>:host { display: none !important; }</style>\n\n'
        + '<svg><style>[part="content"] { opacity: 0.5; }</style><path d="M0 0h1"></path></svg>\n\nbody text';
    });
    const root = await rendered(el, 'body text');
    expect(el.shadowRoot!.querySelectorAll('[part="content"] style').length).to.equal(0);
    expect(getComputedStyle(el).display).to.not.equal('none');
    expect(getComputedStyle(root).opacity).to.equal('1');
  });
}

it('drops an image with missing alt text and keeps an ordinary input in the document', async () => {
  const el = mount('lr-markdown-core', host => {
    // Sanitize mode removes text inputs on its own, so trusted mode isolates the images pass.
    host.htmlMode = 'trusted';
    host.withoutImages = true;
    host.content = `<p>Before <img src="${beaconUrl()}"> after.</p>\n\n<p><input type="text" value="Draft"></p>`;
  });
  const root = await rendered(el, 'after.');
  expect(imageLoaders(root)).to.equal(0);
  expect(root.querySelector('p')?.textContent).to.equal('Before  after.');
  expect(root.querySelector('input')?.value).to.equal('Draft');
  el.content = '<p>Draft <input type="text" value="Ready"></p>';
  const updated = await rendered(el, 'Draft');
  expect(updated.querySelector('input')?.value).to.equal('Ready');
});
