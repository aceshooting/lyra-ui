import { normalizeDocxReplacement, normalizeDocxSearch } from './commands.js';
import type { DocxEnginePort } from './engine-port.js';
import { equalRevision, ok, randomId, refused, searchRevisionOptions } from './session-results.js';
import type { DocxRefusalCode, DocxResult, DocxRevision, DocxSearchResults } from './types.js';

/** The session's private state that a search reads, and the command ownership it takes. */
interface SessionSearchAccess {
  gate(): DocxRefusalCode | null;
  composing(): boolean;
  readOnly(): boolean;
  changingImage(): boolean;
  owned(): boolean;
  engine(): DocxEnginePort | null;
  revision(): DocxRevision | null;
  readFailure(engine: DocxEnginePort, revision: DocxRevision): DocxRefusalCode | null;
  completionFailure(): DocxRefusalCode | null;
  releaseLease(): void;
  claim(owner: object): void;
  /** Ends the command of `owner` and publishes the state. */
  release(owner: object): void;
}

/** Finds text, and selects or replaces a match while the document still has the searched revision. */
export class SessionSearch {
  private version = 0;
  private readonly matches = new Map<string, { token: object; revision: DocxRevision }>();

  constructor(private readonly access: SessionSearchAccess) {}

  clear(): void { this.version++; this.matches.clear(); }

  find(query: string, options: { matchCase?: boolean; wholeWord?: boolean; limit?: number } = {}): DocxResult<DocxSearchResults> {
    const gate = this.access.gate();
    if (gate) return refused(gate);
    if (this.access.composing()) return refused('composing');
    const normalized = normalizeDocxSearch(query, options);
    if (!normalized.ok) return normalized;
    this.clear();
    const generation = this.version, engine = this.access.engine()!, revision = this.access.revision()!;
    try {
      const result = engine.find(normalized.value.query, normalized.value);
      const failure = this.access.readFailure(engine, revision);
      if (failure) return refused(failure);
      if ('ok' in result) return refused(result.code);
      if (generation !== this.version) return refused('stale-search');
      const matches = result.matches.map(match => {
        const id = randomId();
        this.matches.set(id, { token: match.token, revision });
        return Object.freeze({ id, text: match.text, before: match.before, after: match.after });
      });
      return ok(Object.freeze({ revision, matches: Object.freeze(matches), truncated: result.truncated }));
    } catch { return refused(this.access.completionFailure() ?? 'unsupported'); }
  }
  private searched(id: string, expectedRevision?: DocxRevision): DocxResult<{ token: object; revision: DocxRevision }> {
    const gate = this.access.gate();
    if (gate) return refused(gate);
    if (this.access.composing()) return refused('composing');
    if (expectedRevision && !equalRevision(expectedRevision, this.access.revision())) return refused('stale-revision');
    if (typeof id !== 'string') return refused('invalid-option');
    const match = this.matches.get(id);
    return match && equalRevision(match.revision, this.access.revision()) ? ok(match) : refused('stale-search');
  }
  selectMatch(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    if (this.access.changingImage()) return refused('busy');
    const normalized = searchRevisionOptions(options);
    if (!normalized.ok) return normalized;
    const match = this.searched(id, normalized.value.expectedRevision);
    if (!match.ok) return match;
    const engine = this.access.engine()!;
    this.access.releaseLease();
    const before = this.access.readFailure(engine, match.value.revision);
    if (before) return refused(before);
    const retained = this.searched(id, normalized.value.expectedRevision);
    if (!retained.ok) return retained;
    const owner = {};
    this.access.claim(owner);
    let result: DocxResult<void>;
    try {
      result = engine.selectMatch(match.value.token);
      if (!this.access.owned()) result = refused('destroyed');
      else {
        const after = this.access.completionFailure();
        if (after) result = refused(after);
        else if (this.access.engine() !== engine || !equalRevision(match.value.revision, this.access.revision())) result = refused('stale-revision');
        else if (this.access.composing()) result = refused('composing');
      }
    } catch { result = refused(this.access.completionFailure() ?? 'unsupported'); }
    finally {
      this.access.release(owner);
    }
    const failure = this.access.readFailure(engine, match.value.revision);
    if (failure) return refused(failure);
    return this.access.composing() ? refused('composing') : result;
  }
  replaceMatch(id: string, text: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<DocxRevision> {
    if (this.access.changingImage()) return refused('busy');
    const checkedOptions = searchRevisionOptions(options);
    if (!checkedOptions.ok) return checkedOptions;
    const match = this.searched(id, checkedOptions.value.expectedRevision);
    if (!match.ok) return match;
    if (this.access.readOnly()) return refused('read-only');
    const normalized = normalizeDocxReplacement(text);
    if (!normalized.ok) return normalized;
    const engine = this.access.engine()!;
    this.access.releaseLease();
    const before = this.access.readFailure(engine, match.value.revision);
    if (before) return refused(before);
    const retained = this.searched(id, checkedOptions.value.expectedRevision);
    if (!retained.ok) return retained;
    const owner = {};
    this.access.claim(owner);
    let result: DocxResult<void>;
    let committed: DocxRevision | null = null;
    try {
      result = engine.replaceMatch(match.value.token, normalized.value);
      this.access.owned();
      const after = this.access.completionFailure();
      if (after) result = refused(after);
      else if (result.ok) committed = this.access.revision();
    } catch { result = refused(this.access.completionFailure() ?? 'unsupported'); }
    finally {
      this.access.release(owner);
    }
    this.access.owned();
    const failure = this.access.completionFailure();
    return failure ? refused(failure) : committed ? ok(committed) : result.ok ? ok(this.access.revision()!) : result;
  }
}
