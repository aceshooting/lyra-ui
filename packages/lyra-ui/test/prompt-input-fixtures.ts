

export interface PromptInputEditingFacade {
  readonly input: HTMLTextAreaElement | null;
  spellcheck: boolean;
  autocapitalize: string;
  autocorrect: boolean | string;
  wrap: "hard" | "soft" | "off";
  autocomplete: string;
  inputMode: string;
  enterKeyHint: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: "forward" | "backward" | "none" | null;
  select(): void;
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: "forward" | "backward" | "none"
  ): void;
  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
}
