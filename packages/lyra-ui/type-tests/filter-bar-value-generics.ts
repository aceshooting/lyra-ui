import type {
  LyraFilterBar,
  LyraFilterBarComboboxDefinition,
  LyraFilterBarFilterDefinition,
  LyraFilterBarValue,
  LyraFilterBarValueFor,
  LyraFilterBarInputEvent,
  LyraFilterBarResetEvent,
} from '../src/components/layout/filter-bar/filter-bar.class.js';

// --- a literal filter schema, narrowed per-filterId -------------------------
const FILTERS = [
  { filterId: 'status', label: 'Status', type: 'select', options: [] },
  { filterId: 'tags', label: 'Tags', type: 'combobox', multiple: true, options: [] },
  { filterId: 'owner', label: 'Owner', type: 'combobox', options: [] },
  { filterId: 'query', label: 'Query', type: 'text' },
  { filterId: 'day', label: 'Day', type: 'chip' },
  {
    filterId: 'archived',
    label: 'Archived',
    type: 'custom',
    custom: {
      render: () => {
        throw new Error('unused in a type test');
      },
      adapter: { valueFromEvent: () => undefined, clearValue: false },
    },
  },
] as const satisfies readonly LyraFilterBarFilterDefinition[];

declare const narrowed: LyraFilterBar<typeof FILTERS>;

// A 'select' filter (and a non-multiple 'combobox' filter) narrow to a bare string.
const statusValue: string | undefined = narrowed.value.status;
const ownerValue: string | undefined = narrowed.value.owner;
void statusValue;
void ownerValue;

// A `multiple: true` 'combobox' filter narrows to a readonly string array, like 'checkbox-menu'.
const tagsValue: readonly string[] | undefined = narrowed.value.tags;
void tagsValue;

// 'text'/'date'/'date-range' narrow to a bare string, same as 'select'.
const queryValue: string | undefined = narrowed.value.query;
void queryValue;

// 'custom' keeps the full unconstrained field value -- its adapter may use either boolean meaning.
const archivedValue: string | readonly string[] | boolean | undefined = narrowed.value.archived;
void archivedValue;

// A 'chip' filter keeps the full unconstrained field value -- its value is owned elsewhere.
const dayValue: string | readonly string[] | boolean | undefined = narrowed.value.day;
void dayValue;
type ChipNarrowed = LyraFilterBarValueFor<typeof FILTERS>;
const chipAcceptsBoolean: ChipNarrowed = { day: true };
void chipAcceptsBoolean;

// @ts-expect-error a single-value ('select'/non-multiple 'combobox') filter's value is never an array
const statusAsArray: readonly string[] = narrowed.value.status;
void statusAsArray;

// @ts-expect-error a `multiple: true` 'combobox' filter's value is never a bare string
const tagsAsString: string = narrowed.value.tags;
void tagsAsString;

// --- the untyped default keeps today's widened record -----------------------
declare const untyped: LyraFilterBar;
const widened: LyraFilterBarValue = untyped.value;
void widened;
const anyField: string | readonly string[] | boolean | undefined = widened['anything'];
void anyField;

// The tag map keeps the un-narrowed element type, so `document.querySelector('lr-filter-bar')`
// and every shipped `.value` read compile exactly as they did before this parameter existed.
declare const fromTagMap: HTMLElementTagNameMap['lr-filter-bar'];
const fromTagMapValue: LyraFilterBarValue = fromTagMap.value;
void fromTagMapValue;

// --- event details narrow with the same parameter ---------------------------
declare const narrowedInput: LyraFilterBarInputEvent<typeof FILTERS>;
const narrowedInputStatus: string | undefined = narrowedInput.detail.value.status;
void narrowedInputStatus;

// @ts-expect-error the input detail narrows just as tightly as `value` does
const narrowedInputTagsAsString: string = narrowedInput.detail.value.tags;
void narrowedInputTagsAsString;

declare const narrowedReset: LyraFilterBarResetEvent<typeof FILTERS>;
const narrowedResetTags: readonly string[] | undefined = narrowedReset.detail.value.tags;
void narrowedResetTags;

declare const widenedInput: LyraFilterBarInputEvent;
const widenedInputValue: LyraFilterBarValue = widenedInput.detail.value;
void widenedInputValue;

// --- the alias itself --------------------------------------------------------
type NarrowedValue = LyraFilterBarValueFor<typeof FILTERS>;
const aliasStatus: string | undefined = ({} as NarrowedValue).status;
void aliasStatus;
const aliasTags: readonly string[] | undefined = ({} as NarrowedValue).tags;
void aliasTags;

// --- a `multiple` that is only known at runtime -------------------------------
declare function dynamicFilters(multiple: boolean): readonly [
  { readonly filterId: 'tags'; readonly label: 'Tags'; readonly type: 'combobox'; readonly options: readonly []; readonly multiple: boolean },
  { readonly filterId: 'one'; readonly label: 'One'; readonly type: 'combobox'; readonly options: readonly []; readonly multiple: false },
];
declare const dynamic: LyraFilterBar<ReturnType<typeof dynamicFilters>>;
const dynamicTags: string | readonly string[] | undefined = dynamic.value.tags;
const dynamicOne: string | undefined = dynamic.value.one;
void dynamicTags;
void dynamicOne;
// @ts-expect-error a runtime `multiple` can give a list
const dynamicTagsAsString: string | undefined = dynamic.value.tags;
void dynamicTagsAsString;

// --- defaults have the shape of their filter -----------------------------------
const listDefaults: readonly LyraFilterBarFilterDefinition[] = [
  { filterId: 'menu', label: 'Menu', type: 'checkbox-menu', options: [], defaultValue: ['a'] },
  { filterId: 'query', label: 'Query', type: 'text', defaultValue: 'a' },
];
void listDefaults;
// @ts-expect-error a text filter has no list default
const textList: LyraFilterBarFilterDefinition = { filterId: 'q', label: 'Q', type: 'text', defaultValue: ['a'] };
void textList;

const combo = { filterId: 'owner', label: 'Owner', type: 'combobox', options: [] } as const;
declare const runtimeMultiple: boolean;
declare const optionalMode: { readonly multiple?: boolean };
const comboDefaults: readonly LyraFilterBarComboboxDefinition[] = [
  { ...combo, defaultValue: 'a' },
  { ...combo, multiple: false, defaultValue: 'a' },
  { ...combo, multiple: true, defaultValue: ['a'] as const },
  { ...combo, multiple: runtimeMultiple },
  { ...combo, ...optionalMode },
  runtimeMultiple ? { ...combo, multiple: true, defaultValue: ['a'] } : { ...combo, defaultValue: 'a' },
];
void comboDefaults;
// @ts-expect-error a multiple combobox requires a list default
const multiScalar: LyraFilterBarFilterDefinition = { ...combo, multiple: true, defaultValue: 'a' };
void multiScalar;
// @ts-expect-error omitting multiple selects the single-value mode
const singleList: LyraFilterBarFilterDefinition = { ...combo, defaultValue: ['a'] };
void singleList;
// @ts-expect-error an explicitly single combobox requires a string default
const falseList: LyraFilterBarComboboxDefinition = { ...combo, multiple: false, defaultValue: ['a'] };
void falseList;
// @ts-expect-error an uncorrelated flag cannot guarantee a scalar default fits
const dynamicScalar: LyraFilterBarComboboxDefinition = { ...combo, multiple: runtimeMultiple, defaultValue: 'a' };
void dynamicScalar;

// --- `filters` reads as admitted definitions, not as the assigned tuple --------
narrowed.filters = FILTERS;
const admittedFilters: readonly LyraFilterBarFilterDefinition[] = narrowed.filters;
void admittedFilters;
// @ts-expect-error the assigned tuple is not what a read returns
const admittedTuple: typeof FILTERS = narrowed.filters;
void admittedTuple;
declare const mutableBar: LyraFilterBar<LyraFilterBarFilterDefinition[]>;
// @ts-expect-error the admitted array is frozen
void mutableBar.filters.push;

// --- A default of another shape is a type error --------------------------------
// @ts-expect-error a text filter holds a string
const mismatchedDefault: LyraFilterBarFilterDefinition = { filterId: 'q', type: 'text', label: 'Q', defaultValue: true };
void mismatchedDefault;
