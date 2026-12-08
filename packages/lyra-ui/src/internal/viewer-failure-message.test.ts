import { expect } from '@open-wc/testing';
import { LyraResourceLimitError, LyraUserFacingError } from './resource-loader.js';
import { ViewerSourceUrlNotAllowedError } from './viewer-source-controller.js';
import { resolveViewerSourceError, viewerFailureMessage } from './viewer-failure-message.js';

const localize = (key: string): string => `localized:${key}`;

describe('viewer-failure-message', () => {
  it('preserves static and deferred LyraUserFacingError messages', () => {
    const staticError = new LyraUserFacingError('Explicit message');
    expect(viewerFailureMessage(staticError, localize)()).to.equal('Explicit message');

    const deferredError = new LyraUserFacingError('fallback', (loc) => `${loc('customKey')}!`);
    expect(viewerFailureMessage(deferredError, localize)()).to.equal('localized:customKey!');
  });

  it('maps resource limit errors and falls back to default or custom messages', () => {
    expect(viewerFailureMessage(new LyraResourceLimitError(), localize)()).to.equal(
      'localized:documentPreviewResourceTooLarge',
    );
    expect(viewerFailureMessage(new Error('network'), localize)()).to.equal(
      'localized:documentPreviewFailedToLoad',
    );
    expect(viewerFailureMessage(new Error('network'), localize, () => 'custom-fallback')()).to.equal(
      'custom-fallback',
    );
  });

  it('normalizes disallowed URL errors and forwards an optional fallback in resolveViewerSourceError()', () => {
    const blocked = resolveViewerSourceError(new ViewerSourceUrlNotAllowedError(), localize, () => 'ignored');
    expect(blocked.failure).to.be.instanceOf(LyraUserFacingError);
    expect(blocked.message()).to.equal('localized:documentPreviewUrlNotAllowed');

    const generic = new Error('boom');
    const withDefault = resolveViewerSourceError(generic, localize);
    expect(withDefault.failure).to.equal(generic);
    expect(withDefault.message()).to.equal('localized:documentPreviewFailedToLoad');

    const withCustom = resolveViewerSourceError(generic, localize, () => 'viewer-specific');
    expect(withCustom.failure).to.equal(generic);
    expect(withCustom.message()).to.equal('viewer-specific');
  });
});
