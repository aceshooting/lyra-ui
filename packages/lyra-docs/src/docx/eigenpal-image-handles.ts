import type { DocxEditorInstance } from '@docx-editor.dev/core';
import { captureImageIntent, type ImageCopy, type ImageIntent } from './eigenpal-images.js';
import type { DocxEngineModule } from './engine-loader.js';
import type { DocxEngineImageInsertion, DocxEngineImageReplacement } from './engine-port.js';
import type { DocxResult } from './types.js';

/** What the open document tells an image operation, and what the operation changes in it. */
interface ImageHandleAccess {
  readonly module: DocxEngineModule;
  readonly readOnly: boolean;
  /** Whether the document was destroyed or lost its mount. */
  gone(): boolean;
  faulted(): boolean;
  /** Whether another write or native input holds the document. */
  busy(): boolean;
  composing(): boolean;
  current(): DocxEditorInstance;
  editor(): DocxEditorInstance | null;
  image(): ImageCopy | null;
  selectionEpoch(): number;
  compositionVersion(): number;
  retained(token: object): { readonly epoch: number; readonly image: ImageIntent | null } | undefined;
  /** Blocks input and commands while an operation owns the document. */
  hold(held: boolean): void;
  clearNativeSettlement(): void;
}

/** Creates the handles that insert or replace one image. At most one of them owns the document. */
export function createImageHandles(access: ImageHandleAccess) {
  const { module } = access;
  let insertionOwner: object | null = null;
  let releaseInsertion: (() => void) | null = null;

  const beginImageInsertion = (): DocxResult<DocxEngineImageInsertion> => {
    if (access.gone()) return { ok: false, code: 'destroyed' };
    if (access.faulted()) return { ok: false, code: 'engine-failed' };
    if (access.busy()) return { ok: false, code: 'busy' };
    if (access.composing()) return { ok: false, code: 'composing' };
    if (access.readOnly) return { ok: false, code: 'read-only' };
    const dependencies = module.imageInsertion;
    if (!dependencies) return { ok: false, code: 'unsupported' };
    const owner = {}, active = access.current(), epoch = access.selectionEpoch(), composition = access.compositionVersion();
    let terminal = false, executed = false;
    const release = () => {
      if (terminal) return;
      terminal = true;
      if (insertionOwner === owner) {
        insertionOwner = null; releaseInsertion = null; access.hold(false);
      }
    };
    insertionOwner = owner; releaseInsertion = release; access.hold(true);
    try {
      const generation = active.mountGeneration, surface = active.surface;
      if (!surface) { release(); return { ok: false, code: 'unsupported' }; }
      const session = surface.session, pkg = session.currentPackage(), revision = session.packageRevision(), part = session.part();
      const state = surface.state(), target = { paragraphId: state.selection.anchor.paragraphId, offset: state.selection.anchor.offset };
      const validate = (retainedSelection?: object): DocxResult<void> => {
        const scalar = (): DocxResult<void> => {
          if (access.gone()) return { ok: false, code: 'destroyed' };
          if (access.faulted()) return { ok: false, code: 'engine-failed' };
          if (terminal || insertionOwner !== owner || access.editor() !== active || active.mountGeneration !== generation ||
              active.surface !== surface || surface.session !== session || access.selectionEpoch() !== epoch ||
              access.compositionVersion() !== composition) return { ok: false, code: 'stale-selection' };
          if (access.composing()) return { ok: false, code: 'composing' };
          return { ok: true, value: undefined };
        };
        const before = scalar(); if (!before.ok) return before;
        const currentPackage = session.currentPackage(), currentRevision = session.packageRevision(), currentPart = session.part();
        const currentState = surface.state(), scope = surface.storyScope(), drawing = surface.drawingSelectionIntent();
        const after = scalar(); if (!after.ok) return after;
        if (currentPackage !== pkg || currentRevision !== revision || currentPart !== part) return { ok: false, code: 'stale-revision' };
        if (scope.kind !== 'body' || currentState.cellSelection || drawing.kind !== 'none' ||
            currentState.selection.anchor.paragraphId !== target.paragraphId || currentState.selection.head.paragraphId !== target.paragraphId ||
            currentState.selection.anchor.offset !== target.offset || currentState.selection.head.offset !== target.offset ||
            !Number.isSafeInteger(target.offset) || target.offset < 0 || part !== pkg.parts.get(pkg.mainDocumentPart)) {
          return { ok: false, code: 'unsupported' };
        }
        if (retainedSelection !== undefined && access.retained(retainedSelection)?.epoch !== epoch) return { ok: false, code: 'stale-selection' };
        return { ok: true, value: undefined };
      };
      const captured = validate();
      if (!captured.ok) { release(); return captured; }
      return { ok: true, value: {
        validate, release,
        async execute(source, request) {
          if (executed) return { ok: false, code: 'stale-selection' };
          executed = true;
          const valid = (): DocxResult<void> => {
            const local = validate(request.retainedSelection);
            return local.ok ? request.validateOriginal() : local;
          };
          try {
            const original = valid(); if (!original.ok) return original;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            surface.flushPendingInput();
            access.clearNativeSettlement();
            const settled = valid(); if (!settled.ok) return settled;
            const [, { preflightImageInsertion }] = await Promise.all([
              module.prepareFeatures(['drawings']),
              import('./eigenpal-image-insertion.js'),
            ]);
            const ready = valid(); if (!ready.ok) return ready;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            const decodePort = surface.imageDecodePort();
            const decoding = valid(); if (!decoding.ok) return decoding;
            const candidate = await preflightImageInsertion(pkg, target, source, dependencies, decodePort, valid, request.signal);
            if (!candidate.ok) return candidate;
            const prepared = valid(); if (!prepared.ok) return prepared;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            const armed = request.armCommit(); if (!armed.ok) return armed;
            const result = await surface.insertImage({ ...target, bytes: source.bytes, mime: source.metadata.mimeType,
              widthPoints: source.widthPoints, heightPoints: source.heightPoints, title: source.title, description: source.description,
              expectedPackageRevision: revision, commitGuard: () => valid().ok });
            // A committed change is already latched by the facade. Its new revision
            // and caret are expected and cannot turn success into a stale refusal.
            if (result.ok && result.change) return { ok: true, value: undefined };
            const refused = valid(); if (!refused.ok) return refused;
            return { ok: false, code: !result.ok && result.reason === 'resource-limit' ? 'resource-limit' :
              !result.ok && result.reason === 'invalidArgs' && result.detail === 'invalid-image' ? 'invalid-document' : 'engine-failed' };
          } catch {
            const refused = valid();
            return refused.ok ? { ok: false, code: 'engine-failed' } : refused;
          }
        }
      } };
    } catch {
      release();
      return { ok: false, code: access.gone() ? 'destroyed' : 'engine-failed' };
    }
  };

  const beginImageReplacement = (): DocxResult<DocxEngineImageReplacement> => {
    if (access.gone()) return { ok: false, code: 'destroyed' };
    if (access.faulted()) return { ok: false, code: 'engine-failed' };
    if (access.busy()) return { ok: false, code: 'busy' };
    if (access.composing()) return { ok: false, code: 'composing' };
    if (access.readOnly) return { ok: false, code: 'read-only' };
    const image = access.image();
    if (!image) return { ok: false, code: 'no-selection' };
    if (!image.description.ok) return image.description;
    if (!image.supported || !module.imageInsertion) return { ok: false, code: 'unsupported' };
    const dependencies = module.imageInsertion;
    const owner = {}, active = access.current(), epoch = access.selectionEpoch(), composition = access.compositionVersion();
    const intent = captureImageIntent(active, image), surface = active.surface;
    if (!intent || !surface || !intent.valid()) return { ok: false, code: 'stale-selection' };
    const generation = active.mountGeneration, session = surface.session;
    const pkg = session.currentPackage(), revision = session.packageRevision(), part = session.part();
    let terminal = false, executed = false;
    const release = () => {
      if (terminal) return;
      terminal = true;
      if (insertionOwner === owner) {
        insertionOwner = null; releaseInsertion = null; access.hold(false);
      }
    };
    insertionOwner = owner; releaseInsertion = release; access.hold(true);
    const validate = (retainedSelection?: object): DocxResult<void> => {
      const scalar = (): DocxResult<void> => {
        if (access.gone()) return { ok: false, code: 'destroyed' };
        if (access.faulted()) return { ok: false, code: 'engine-failed' };
        if (terminal || insertionOwner !== owner || access.editor() !== active || active.surface !== surface ||
          active.mountGeneration !== generation || surface.session !== session || access.selectionEpoch() !== epoch ||
          access.compositionVersion() !== composition) return { ok: false, code: 'stale-selection' };
        if (access.composing()) return { ok: false, code: 'composing' };
        return { ok: true, value: undefined };
      };
      const before = scalar(); if (!before.ok) return before;
      if (session.currentPackage() !== pkg || session.packageRevision() !== revision || session.part() !== part)
        return { ok: false, code: 'stale-revision' };
      if (!intent.valid()) return { ok: false, code: 'stale-selection' };
      if (retainedSelection !== undefined) {
        const retained = access.retained(retainedSelection);
        if (!retained || retained.epoch !== epoch || retained.image?.id !== intent.id || !retained.image.valid())
          return { ok: false, code: 'stale-selection' };
      }
      return scalar();
    };
    try {
      const captured = validate(); if (!captured.ok) { release(); return captured; }
      return { ok: true, value: {
        validate, release,
        async execute(source, request) {
          if (executed) return { ok: false, code: 'stale-selection' };
          executed = true;
          const valid = (): DocxResult<void> => {
            const local = validate(request.retainedSelection);
            return local.ok ? request.validateOriginal() : local;
          };
          try {
            const original = valid(); if (!original.ok) return original;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            surface.flushPendingInput(); access.clearNativeSettlement();
            const settled = valid(); if (!settled.ok) return settled;
            const [, { preflightImageReplacement }] = await Promise.all([
              module.prepareFeatures(['drawings']),
              import('./eigenpal-image-replacement.js'),
            ]);
            const ready = valid(); if (!ready.ok) return ready;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            const decodePort = surface.imageDecodePort();
            const decoding = valid(); if (!decoding.ok) return decoding;
            const candidate = await preflightImageReplacement(pkg, { drawingId: intent.id, paragraphId: intent.paragraphId },
              source, dependencies, decodePort, valid, request.signal);
            if (!candidate.ok) return candidate;
            const prepared = valid(); if (!prepared.ok) return prepared;
            if (request.signal.aborted) return { ok: false, code: 'aborted' };
            const armed = request.armCommit(); if (!armed.ok) return armed;
            const result = await surface.replaceImage(intent.id, source.bytes, source.metadata.mimeType,
              { expectedPackageRevision: revision, commitGuard: () => valid().ok });
            if (result.ok && result.change) return { ok: true, value: undefined };
            const refused = valid(); if (!refused.ok) return refused;
            return { ok: false, code: !result.ok && result.reason === 'resource-limit' ? 'resource-limit' :
              !result.ok && result.reason === 'invalidArgs' && result.detail === 'invalid-image' ? 'invalid-document' : 'engine-failed' };
          } catch {
            const refused = valid(); return refused.ok ? { ok: false, code: 'engine-failed' } : refused;
          }
        },
      } };
    } catch {
      release(); return { ok: false, code: access.gone() ? 'destroyed' : 'engine-failed' };
    }
  };

  return {
    beginImageInsertion,
    beginImageReplacement,
    /** Ends the operation that owns the document. */
    release(): void { releaseInsertion?.(); },
  };
}
