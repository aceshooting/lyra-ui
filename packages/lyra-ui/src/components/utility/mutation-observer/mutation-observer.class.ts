import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { observerWrapperStyles as styles } from '../../../internal/observer-wrapper.styles.js';
import { ownerObserverConstructor, SlottedObserverController } from '../../../internal/slotted-observer.js';
import { projectFrozenRows } from '../../../internal/data-descriptors.js';

const MAX_OBSERVER_ATTRIBUTE_FILTERS = 10_000;
const EMPTY_FILTER: readonly string[] = Object.freeze([]);
const OBSERVER_OPTION_KEYS = Object.freeze([
  'disabled',
  'childList',
  'attr',
  'attrOldValue',
  'charData',
  'charDataOldValue',
  'withoutSubtree',
] as const);

function normalizedAttributeFilter(value: unknown): readonly string[] {
  return projectFrozenRows(
    value,
    (entry) => (typeof entry === 'string' ? entry : undefined),
    MAX_OBSERVER_ATTRIBUTE_FILTERS,
    EMPTY_FILTER,
  );
}

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((name, index) => name === b[index]);
}

export interface LyraMutationObserverEventMap {
  'lr-mutation': CustomEvent<
    Readonly<{
      records: readonly MutationRecord[];
      mutationList: readonly MutationRecord[];
    }>
  >;
}

/**
 * `<lr-mutation-observer>` — observes element children in the default slot
 * and forwards native mutation records as a composed event. It is useful for
 * integrating third-party renderers while keeping observer cleanup declarative.
 *
 * @customElement lr-mutation-observer
 * @slot - Elements to observe.
 * @event lr-mutation - Observed DOM mutations; `detail.records` and
 * `detail.mutationList` reference the same frozen readonly batch, whose native records retain
 * identity.
 * @csspart base - The non-layout wrapper around the observed slot.
 * @status stable
 * @since 4.0.0
 */
export class LyraMutationObserver extends LyraElement<LyraMutationObserverEventMap> {
  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-mutation',
  ]);

  protected static override readonly identityEventDetailCollectionItems =
    Object.freeze({
      'lr-mutation': Object.freeze(['records', 'mutationList']),
    });

  /** Stops observing while set. Reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Reports additions and removals of child nodes (attribute `child-list`) on the slotted elements. Reflects to the attribute. */
  @property({ type: Boolean, attribute: 'child-list', reflect: true }) childList = false;
  /** Mapped attribute selector: `*` observes all attributes; otherwise use space-separated names. Reflects to the attribute. */
  @property({ reflect: true }) attr: string | null = null;
  /** Includes each attribute's previous value in the records (attribute `attr-old-value`); also enables attribute observation. Reflects to the attribute. */
  @property({ type: Boolean, attribute: 'attr-old-value', reflect: true }) attrOldValue = false;
  /** Reports changes to text-node content (attribute `char-data`). Reflects to the attribute. */
  @property({ type: Boolean, attribute: 'char-data', reflect: true }) charData = false;
  /** Includes each text node's previous content in the records (attribute `char-data-old-value`); also enables character-data observation. Reflects to the attribute. */
  @property({ type: Boolean, attribute: 'char-data-old-value', reflect: true }) charDataOldValue = false;
  /** Observes only the slotted elements themselves, not their descendants (the native
   *  `subtree: false` option). */
  @property({ type: Boolean, attribute: 'without-subtree' }) withoutSubtree = false;
  /** Attribute names to observe as an array; observing is limited to these names. Ignored while `attr` is set. */
  @property({
    attribute: false,
    // Every assignment is compared in updated() against the snapshot the observer was configured
    // with, so an array mutated in place after assignment cannot mask a real change.
    hasChanged: () => true,
  })
  attributeFilter: string[] = [];

  private attributeFilterSnapshot: readonly string[] = EMPTY_FILTER;

  // @renderController SlottedObserverController
  private readonly slotted = new SlottedObserverController<MutationObserver>(this, {
    schedule: (rebuild) => this.scheduleAfterUpdate(rebuild),
    // Records queued before a reconfiguration belong to the old options; deliver them first.
    flush: (observer) => {
      let pending: readonly MutationRecord[];
      try {
        pending = Object.freeze([...observer.takeRecords()]);
      } catch {
        return undefined;
      }
      return pending.length > 0 ? () => this.emit('lr-mutation', { records: pending, mutationList: pending }) : undefined;
    },
    configure: (ownerDocument) => {
      const MutationObserverCtor = ownerObserverConstructor(ownerDocument, 'MutationObserver');
      const disabled = this.disabled === true;
      const childList = this.childList === true;
      const attrValue = this.attr;
      const attr = typeof attrValue === 'string' ? attrValue.trim() : null;
      const attrTokens = (attr ?? '').split(/\s+/).filter(Boolean);
      const mappedAttributes = attr === '*' || attrTokens.length > 0;
      const attrOldValue = this.attrOldValue === true;
      const charData = this.charData === true;
      const charDataOldValue = this.charDataOldValue === true;
      const subtree = this.withoutSubtree !== true;
      const attributeFilter = attr === null ? this.attributeFilterSnapshot : EMPTY_FILTER;
      const observesAttributes = mappedAttributes || attrOldValue || attributeFilter.length > 0;
      const observesCharacterData = charData || charDataOldValue;
      if (disabled || !MutationObserverCtor || (!childList && !observesAttributes && !observesCharacterData)) return undefined;
      const options: MutationObserverInit = { childList, attributes: observesAttributes, characterData: observesCharacterData, subtree };
      const mappedFilter = attr === '*' ? EMPTY_FILTER : attrTokens;
      const effectiveFilter = attr === null ? attributeFilter : mappedFilter;
      if (effectiveFilter.length > 0) options.attributeFilter = [...effectiveFilter];
      if (attrOldValue && observesAttributes) options.attributeOldValue = true;
      if (charDataOldValue && observesCharacterData) options.characterDataOldValue = true;
      return {
        create: (session) => new MutationObserverCtor((records) => {
          if (!session.current()) return;
          let mutationList: readonly MutationRecord[];
          try {
            mutationList = Object.freeze([...records]);
          } catch {
            return;
          }
          this.emit('lr-mutation', { records: mutationList, mutationList });
        }),
        observe: (observer, target) => observer.observe(target, options),
      };
    },
  });

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.slotted.retire();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    let reconfigure = false;
    if (changed.has('attributeFilter')) {
      const next = normalizedAttributeFilter(this.attributeFilter);
      if (!sameNames(next, this.attributeFilterSnapshot)) {
        this.attributeFilterSnapshot = next;
        reconfigure = true;
      }
    }
    for (const key of OBSERVER_OPTION_KEYS) if (changed.has(key)) reconfigure = true;
    if (reconfigure) this.slotted.schedule();
  }

  override render(): TemplateResult {
    return this.slotted.renderSlot();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-mutation-observer': LyraMutationObserver;
  }
}
