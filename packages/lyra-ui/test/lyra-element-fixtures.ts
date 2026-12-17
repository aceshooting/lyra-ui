import { collectionSupport } from '../src/internal/collection-snapshot.js';
import { html } from '@open-wc/testing';
import { css, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../src/internal/lyra-element.js';

export class Demo extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = [
    "lr-snapshot",
    "lr-map-snapshot",
    'lr-identity-items',
  ];
  protected static override readonly identityEventDetailCollectionItems = {
    'lr-identity-items': ['first', 'second'],
  };

  beginLoadForTest(): AbortSignal | undefined {
    return this.beginAbortableLoad();
  }

  override render() {
    return html`<span>hi</span>`;
  }
}

export class ResumableLoadDemo extends LyraElement {
  resumed = 0;
  signal: AbortSignal | undefined;

  startLoad(): void {
    this.signal = this.beginAbortableLoad();
  }

  finishLoad(): void {
    this.endAbortableLoad(this.signal);
  }

  protected override resumeInterruptedLoad(): void {
    this.resumed += 1;
  }

  override render() {
    return html`<span>resumable</span>`;
  }
}

export class StyledDemo extends LyraElement {
  static override styles = [
    LyraElement.styles,
    css`
      :host {
        display: block;
        padding: 3px;
      }
    `,
  ];

  override render() {
    return html`<span>styled</span>`;
  }
}

export class WarnDemo extends LyraElement {
  @property({ reflect: true, attribute: 'chart-axis' }) chartAxis = '';

  override render() {
    return html`<span>warn-demo</span>`;
  }
}

export interface DemoCollectionEntry {
  readonly label: string;
  readonly nested: Readonly<{ values: readonly number[] }>;
  readonly when?: Date;
}

export class DemoOwnedCollection extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ["items"];

  @property({ attribute: false })
  items: readonly DemoCollectionEntry[] = [];
}

export class DemoOwnedRecord extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['value'];

  @property({ attribute: false })
  value: Readonly<Record<string, unknown>> = {};
}

export class DemoIdentityCollection extends DemoOwnedCollection {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = [
    "items",
    "registry",
    'registrySet',
  ];
  protected static override readonly identityCollectionProperties = [
    "items",
    "registry",
    'registrySet',
  ];

  @property({ attribute: false })
  registry: ReadonlyMap<string, object> = new Map();

  @property({ attribute: false })
  registrySet: ReadonlySet<object> = new Set();
}

export class DemoLocale extends LyraElement {
  get exposedLocale() {
    return this.effectiveLocale;
  }
  get exposedMessageLocale() {
    return this.effectiveMessageLocale;
  }
  get exposedIntlLocale() {
    return (this as unknown as { effectiveIntlLocale: string })
      .effectiveIntlLocale;
  }
  get exposedDirection() {
    return this.effectiveDirection;
  }
  exposeLocalize(
    key: string,
    fallback?: string,
    values?: Record<string, string | number>
  ): string {
    return this.localize(key, fallback, values);
  }
  override render() {
    return html`<span>${this.localize("cancel")}</span>`;
  }
}

export class DemoHydration extends LyraElement {
  renderCalls = 0;
  seedCallsAtRender: number[] = [];
  secondSeedRan = false;
  presenceAtRender: boolean[] = [];

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.seedFirstRenderState(() => {
      this.seedCallsAtRender.push(this.renderCalls);
    });
    this.seedFirstRenderState(() => {
      this.secondSeedRan = true;
    });
  }

  override render() {
    this.renderCalls += 1;
    this.presenceAtRender.push(this.renderSlotPresence(false));
    return html`<span>hydration</span>`;
  }
}

export class DemoHydrationThrow extends LyraElement {
  seedRan = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.seedFirstRenderState(() => {
      this.seedRan = true;
    });
  }

  retrySeedForTest(): void {
    this.seedFirstRenderState(() => {
      this.seedRan = true;
    });
  }

  override render() {
    throw new Error("hydration boom");
  }
}

export class DemoDirection extends LyraElement {
  renderCalls = 0;

  override render() {
    this.renderCalls += 1;
    return html`<span>${this.effectiveDirection}</span>`;
  }
}

export class DemoUpdatedDirection extends DemoDirection {
  mutateDirectionAfterRender = false;

  protected override updated(changedProperties: PropertyValues): void {
    super.updated(changedProperties);
    if (!this.mutateDirectionAfterRender) return;
    this.mutateDirectionAfterRender = false;
    this.style.direction = "ltr";
  }
}

export class DemoInheritedContext extends LyraElement {
  renderCalls = 0;

  override render() {
    this.renderCalls += 1;
    return html`<span
      >${this.effectiveDirection}|${this.effectiveMessageLocale}</span
    >`;
  }
}

export class DemoHostAria extends LyraElement {
  override render() {
    return html`<div
      role="group"
      aria-label=${this.getAttribute("aria-label") ?? nothing}
      aria-describedby=${this.getAttribute("aria-describedby") ?? nothing}
    ></div>`;
  }
}

export class DemoAfterUpdate extends LyraElement {
  ran: string[] = [];
  scheduleTwoDistinct(): void {
    this.scheduleAfterUpdate(() => this.ran.push("load"));
    this.scheduleAfterUpdate(() => this.ran.push("search"), "search");
  }
  scheduleTwoSameKey(): void {
    this.scheduleAfterUpdate(() => this.ran.push("first"));
    this.scheduleAfterUpdate(() => this.ran.push("second"));
  }
  scheduleThrowingThenSearch(): void {
    this.scheduleAfterUpdate(() => {
      throw new Error("load failed synchronously");
    });
    this.scheduleAfterUpdate(() => this.ran.push("search"), "search");
  }
  override render() {
    return html`<span>after-update</span>`;
  }
}
