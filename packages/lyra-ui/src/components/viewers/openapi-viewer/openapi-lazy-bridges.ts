import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { trackLazyChildLoad } from '../../../internal/lazy-children.js';
import type { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import type { OpenapiViewContext } from './openapi-context.js';
import type { SchemaParts } from './openapi-detail.js';
import type { ExecutionOutcome, OperationExecution } from './openapi-execution.js';
import type { NavigationModel, OperationScrollSpy } from './openapi-navigation.js';
import type { ResolvedOperationDetail } from './openapi-operation.js';
import type { Fields, Operation } from './openapi-reference.js';
import type { OpenapiOperationFetcher } from './openapi-request.js';
import type { OperationAnswer } from './openapi-response.js';
import type { TryItModel } from './openapi-try-it.js';

type OpenapiNavigationModule = typeof import('./openapi-navigation.js');
type OpenapiDetailModule = typeof import('./openapi-detail.js');
type OpenapiSamplesModule = typeof import('./openapi-samples.js');
type OpenapiTryItModule = typeof import('./openapi-try-it.js');

const defaultLoaders = {
  navigation: (): Promise<OpenapiNavigationModule> => import('./openapi-navigation.js'),
  detail: (): Promise<OpenapiDetailModule> => import('./openapi-detail.js'),
  samples: (): Promise<OpenapiSamplesModule> => import('./openapi-samples.js'),
  tryIt: (): Promise<OpenapiTryItModule> => import('./openapi-try-it.js'),
};
let loaders = defaultLoaders;
let navigationModule: OpenapiNavigationModule | undefined;
let navigationPromise: Promise<OpenapiNavigationModule> | undefined;
let detailModules: { readonly detail: OpenapiDetailModule; readonly samples: OpenapiSamplesModule } | undefined;
let detailPromise: Promise<{ readonly detail: OpenapiDetailModule; readonly samples: OpenapiSamplesModule }> | undefined;
let tryItModule: OpenapiTryItModule | undefined;
let tryItPromise: Promise<OpenapiTryItModule> | undefined;

/** @internal Resets cached lazy modules and optionally overrides dynamic loaders for tests. */
export function setOpenapiLazyBridgeLoadersForTest(overrides?: Partial<typeof defaultLoaders>): void {
  navigationModule = undefined;
  navigationPromise = undefined;
  detailModules = undefined;
  detailPromise = undefined;
  tryItModule = undefined;
  tryItPromise = undefined;
  loaders = overrides ? { ...defaultLoaders, ...overrides } : defaultLoaders;
}

function loadNavigationModule(): Promise<OpenapiNavigationModule> {
  return (navigationPromise ??= loaders.navigation().then(
    (mod) => {
      navigationModule = mod;
      return mod;
    },
    (error: unknown) => {
      navigationPromise = undefined;
      throw error;
    },
  ));
}

function loadDetailModules(): Promise<{ readonly detail: OpenapiDetailModule; readonly samples: OpenapiSamplesModule }> {
  return (detailPromise ??= Promise.all([
    loaders.detail(),
    loaders.samples(),
  ]).then(
    ([detail, samples]) => {
      detailModules = { detail, samples };
      return detailModules;
    },
    (error: unknown) => {
      detailPromise = undefined;
      throw error;
    },
  ));
}

function loadTryItModule(): Promise<OpenapiTryItModule> {
  return (tryItPromise ??= loaders.tryIt().then(
    (mod) => {
      tryItModule = mod;
      return mod;
    },
    (error: unknown) => {
      tryItPromise = undefined;
      throw error;
    },
  ));
}

/** Lazy host bridge for `openapi-navigation.ts` (sidebar navigation + scroll spy); loads only when `withNavigation` is set. */
export class OpenapiNavigationBridge {
  #spy?: OperationScrollSpy;
  #pending?: Promise<unknown>;
  #pinnedTarget?: Element;

  constructor(
    private readonly host: HTMLElement,
    private readonly onActive: (entry: Element) => void,
    private readonly onLoaded: () => Promise<unknown> | void,
    private readonly failures?: LazyPartFailures,
  ) {}

  #ensureSpy(): OperationScrollSpy | undefined {
    if (this.#spy) return this.#spy;
    if (!navigationModule) return undefined;
    this.#spy = new navigationModule.OperationScrollSpy(this.host, this.onActive);
    return this.#spy;
  }

  ensureLoaded(): boolean {
    if (navigationModule) {
      this.failures?.forget('navigation');
      return true;
    }
    if (this.#pending) return false;
    const work = loadNavigationModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('navigation', true);
        if (!this.host.isConnected) return;
        const spy = this.#ensureSpy()!;
        if (this.#pinnedTarget?.isConnected) {
          spy.pin(this.#pinnedTarget);
          this.#pinnedTarget = undefined;
        }
        return this.onLoaded();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('navigation', false);
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return false;
  }

  observe(entries: readonly Element[]): void {
    const spy = this.#ensureSpy();
    if (spy) spy.observe(entries);
    else if (entries.length > 0) this.ensureLoaded();
  }

  pin(entry: Element): void {
    const spy = this.#ensureSpy();
    if (spy) spy.pin(entry);
    else this.#pinnedTarget = entry;
  }

  resume(): void {
    this.#spy?.resume();
  }

  disconnect(): void {
    this.#pinnedTarget = undefined;
    this.#spy?.disconnect();
  }

  revealCurrentEntry(root: ParentNode): void {
    navigationModule?.revealCurrentEntry(root);
  }

  render(context: OpenapiViewContext, model: NavigationModel): TemplateResult | typeof nothing {
    if (!navigationModule) {
      this.ensureLoaded();
      return nothing;
    }
    return navigationModule.renderNavigation(context, model);
  }
}

export interface OpenapiOperationRenderOptions {
  readonly doc: Fields;
  readonly item: Operation;
  readonly context: OpenapiViewContext;
  readonly clients: readonly string[] | undefined;
  readonly view: { readonly URL: typeof URL };
  readonly base: string | undefined;
  readonly schemaParts: ReadonlyMap<string, number>;
  readonly showMore: (slot: string, event: Event) => void;
  readonly renderExecution: (detail: ResolvedOperationDetail) => TemplateResult | typeof nothing;
}

/** Lazy host bridge for operation detail, schema paging, and code samples; loads only when an operation expands. */
export class OpenapiDetailBridge {
  #pending?: Promise<unknown>;
  #resolvedOperations = new WeakMap<object, ResolvedOperationDetail>();
  #resolvedParts = new WeakMap<object, ReturnType<OpenapiDetailModule['schemaPart']>[]>();

  constructor(
    private readonly host: HTMLElement,
    private readonly onLoaded: () => Promise<unknown> | void,
    private readonly failures?: LazyPartFailures,
  ) {}

  clearCaches(): void {
    this.#resolvedOperations = new WeakMap();
    this.#resolvedParts = new WeakMap();
  }

  ensureLoaded(): boolean {
    if (detailModules) {
      this.failures?.forget('operation');
      return true;
    }
    if (this.#pending) return false;
    const work = loadDetailModules().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('operation', true);
        if (!this.host.isConnected) return;
        return this.onLoaded();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('operation', false);
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return false;
  }

  renderOperation(options: OpenapiOperationRenderOptions): TemplateResult | typeof nothing {
    if (!detailModules) {
      this.ensureLoaded();
      return nothing;
    }
    const { detail: detailMod, samples: samplesMod } = detailModules;
    let resolved = this.#resolvedOperations.get(options.item);
    if (!resolved) {
      resolved = detailMod.resolveOperationDetail(options.doc, options.item);
      this.#resolvedOperations.set(options.item, resolved);
    }
    const parts: SchemaParts = {
      extra: (slot, schema) => {
        const wanted = options.schemaParts.get(slot) ?? 0;
        let known = this.#resolvedParts.get(schema);
        if (!known) this.#resolvedParts.set(schema, known = []);
        while (known.length < wanted) {
          known.push(detailMod.schemaPart(options.doc, schema.source, known.length + 1));
        }
        const shown = known.slice(0, wanted);
        const hasMoreAfterShown = shown.at(-1)?.more ?? schema.more;
        const more = wanted < detailMod.MAX_SCHEMA_PARTS - 1 && hasMoreAfterShown;
        return {
          schemas: shown.map(part => part.schema),
          more,
          capped: wanted >= detailMod.MAX_SCHEMA_PARTS - 1 && hasMoreAfterShown,
        };
      },
      showMore: options.showMore,
    };
    return html`<article part="operation">
      ${detailMod.renderOperationDetail(options.context, parts, resolved)}
      ${samplesMod.renderSamples(options.context, {
        item: options.item,
        detail: resolved,
        clients: options.clients,
        view: options.view,
        base: options.base,
      })}
      ${keyed(options.item.operation, options.renderExecution(resolved))}
    </article>`;
  }
}

export interface OpenapiTryItSubmitOptions {
  readonly form: HTMLFormElement;
  readonly handler: OpenapiOperationFetcher;
  readonly item: Operation;
  readonly operationId: string;
  readonly detail: ResolvedOperationDetail;
  readonly mediaType: string;
  readonly maxBodyLength: number;
  readonly maxResponseBytes: number;
  readonly invalidJsonMessage: string;
  readonly view: Window & typeof globalThis;
  readonly onFocusInForm: () => void;
  readonly isCurrent: () => boolean;
}

/** Lazy host bridge for Try-It request forms, execution, and response rendering; loads only when `operationFetcher` is set. */
export class OpenapiTryItBridge {
  #execution?: OperationExecution;
  #pending?: Promise<unknown>;
  #serverTextareaTexts: readonly string[] = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly onChanged: () => void,
    private readonly onLoaded: () => Promise<unknown> | void,
    private readonly failures?: LazyPartFailures,
  ) {}

  #ensureExecution(mod: OpenapiTryItModule): OperationExecution {
    return (this.#execution ??= new mod.OperationExecution(this.host, this.onChanged));
  }

  get outcome(): ExecutionOutcome | undefined { return this.#execution?.outcome; }
  get attempt(): number { return this.#execution?.attempt ?? 0; }
  get running(): boolean { return this.#execution?.running === true; }

  ensureLoaded(): boolean {
    if (tryItModule) {
      this.failures?.forget('try-it');
      return true;
    }
    if (this.#pending) return false;
    const work = loadTryItModule().then(
      (mod) => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('try-it', true);
        if (!this.host.isConnected) return;
        this.#ensureExecution(mod);
        return this.onLoaded();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('try-it', false);
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return false;
  }

  cancel(): void {
    this.#execution?.cancel();
  }

  stop(): void {
    this.#execution?.stop();
  }

  formatHttpStatus(status: number, locale: string | undefined): string {
    return tryItModule ? tryItModule.formatHttpStatus(status, locale) : String(status);
  }

  async submit(options: OpenapiTryItSubmitOptions): Promise<void> {
    const mod = tryItModule ?? await loadTryItModule();
    const execution = this.#ensureExecution(mod);
    if (execution.running || !options.isCurrent()) return;
    if (!mod.checkJsonFields(options.form, options.invalidJsonMessage)) return;
    options.onFocusInForm();
    const data = new options.view.FormData(options.form);
    await execution.run(
      options.handler,
      (signal) => mod.buildRequest(data, {
        method: options.item.method,
        path: options.item.path,
        operationId: options.operationId,
        detail: options.detail,
        media: mod.chosenMedia(options.detail, options.mediaType),
        maxBodyLength: options.maxBodyLength,
        signal,
      }, options.view),
      new options.view.AbortController(),
      options.maxResponseBytes,
      options.isCurrent,
    );
  }

  saveAnswer(answer: OperationAnswer, ownerDocument: Document): void {
    tryItModule?.saveAnswer(answer, ownerDocument);
  }

  clearServerTextareaTexts(): void {
    this.#serverTextareaTexts = [];
  }

  serverTextareaText(): string | readonly string[] {
    if (this.#serverTextareaTexts.length === 0) return '';
    return this.#serverTextareaTexts.length === 1 ? this.#serverTextareaTexts[0]! : this.#serverTextareaTexts;
  }

  render(context: OpenapiViewContext, model: TryItModel): TemplateResult | typeof nothing {
    if (!tryItModule) {
      this.#serverTextareaTexts = [];
      this.ensureLoaded();
      return nothing;
    }
    this.#ensureExecution(tryItModule);
    this.#serverTextareaTexts = tryItModule.tryItTextareaTexts(model);
    return tryItModule.renderTryIt(context, model);
  }
}
