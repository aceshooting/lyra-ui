

// Tests observe picker activation through the native input's click event, never the
// browser-owned chooser. A headed browser opens a real chooser, a native modal that stalls the
// page's frame clock, so every later fixture() of a non-Lyra root (it awaits an animation frame)
// would hang. Cancel the native default action for the whole file.
export function suppressNativeFileChooser(event: Event): void {
  const target = event.composedPath()[0];
  if (target instanceof HTMLInputElement && target.type === "file") event.preventDefault();
}

export function makeFile(name: string, type: string): File {
  return new File(["x"], name, { type });
}

export function makeSizedFile(name: string, type: string, sizeBytes: number): File {
  return new File([new Uint8Array(sizeBytes)], name, { type });
}

export function dropWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: dt });
  el.dispatchEvent(ev);
}

export function dragEnterWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent("dragenter", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: dt });
  el.dispatchEvent(ev);
}

export function dragLeave(el: HTMLElement): void {
  el.dispatchEvent(
    new DragEvent("dragleave", { bubbles: true, cancelable: true })
  );
}
