## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-overlays-chip-chip-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/chip/chip-group.class.js`.
  `ChipGroupOverflowToggleDetail {
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/chip/chip-group.class.js`.
  `ChipGroupChangeDetail {
    value: string | string[];
  }`

- **`components-overlays-chip-chip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/chip/chip.class.js`.
  `ChipRemoveDetail {
    value?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/chip/chip.class.js`.
  `ChipSelectDetail {
    value?: string;
    selected: boolean;
  }`

- **`components-overlays-context-menu-context-menu-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/context-menu/context-menu.class.js`.
  `LyraContextMenuShowDetail {
    readonly source: LyraContextMenuSource;
    readonly target: Element | null;
    readonly path: readonly Element[];
    readonly clientX: number;
    readonly clientY: number;
    readonly originalEvent: Event | null;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/context-menu/context-menu.class.js`.
  `LyraContextMenuPoint {
    x: number;
    y: number;
    contextElement?: Element | undefined;
  }`

- **`components-overlays-dialog-confirm-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/confirm.js`.
  `confirm(options: ConfirmOptions): Promise<boolean>`
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/confirm.js`.
  `ConfirmOptions {
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'neutral' | 'danger';
    size?: LyraSize;
    headingLevel?: LyraHeadingLevel;
    className?: string;
    ownerDocument?: Document;
  }`

- **`components-overlays-dialog-prompt-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/prompt.js`.
  `prompt(options: PromptOptions): Promise<string | null>`
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/prompt.js`.
  `PromptOptions {
    title: string;
    label: string;
    description?: string;
    value?: string;
    placeholder?: string;
    validate?: (value: string) => string | null | undefined;
    confirmLabel?: string;
    cancelLabel?: string;
    size?: LyraSize;
    headingLevel?: LyraHeadingLevel;
    className?: string;
    ownerDocument?: Document;
  }`

- **`components-overlays-dialog-dialog-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js`.
  `LyraDialogHideDetail {
    reason: DialogCloseReason;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js`.
  `LyraDialogModalController {
    activateExternal(): void;
    deactivateExternal(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js`.
  `LyraDialogRequestCloseDetail {
    source: LyraDialogRequestCloseSource;
  }`

- **`components-overlays-kbd-kbd-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/kbd/kbd.class.js`.
  `KbdKeyLabel {
    visual: string;
    word: string;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/kbd/kbd.class.js`.
  `parseShortcut(keys: string, isMac: boolean, localize?: KbdLocalize): KbdKeyLabel[]`
  Import: `@aceshooting/lyra-ui/components/overlays/kbd/kbd.class.js`.
  `shortcutTokenLabel(rawToken: string, isMac: boolean, localize?: KbdLocalize): KbdKeyLabel`

- **`components-overlays-rating-rating-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/rating/rating.class.js`.
  `LyraRatingChangeRequestDetail {
    readonly value: number;
    readonly previousValue: number;
  }`

- **`components-overlays-toast-toast-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/toast/toast.class.js`.
  `LyraToastOptions {
    message: string;
    placement?: LyraToastPlacement | undefined;
    ownerDocument?: Document | undefined;
    variant?: LyraToastVariant | undefined;
    duration?: number | undefined;
    size?: LyraSize | undefined;
    withIcon?: boolean | undefined;
    icon?: LyraToastIcon | undefined;
    action?: {
      label: string;
      onClick: (item: LyraToastItem) => void;
    } | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/overlays/toast/toast.class.js`.
  `LyraToastOverflowDetail {
    count: number;
  }`

- **`components-overlays-toast-toaster-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/overlays/toast/toaster.js`.
  `toast(input: LyraToastOptions | string): ToastHandle`
  Import: `@aceshooting/lyra-ui/components/overlays/toast/toaster.js`.
  `ToastHandle {
    item: Promise<LyraToastItem>;
    dismiss: () => void;
  }`
