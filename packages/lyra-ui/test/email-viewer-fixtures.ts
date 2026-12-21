import { waitUntil } from "@open-wc/testing";
import type { LyraEmailViewer } from "../src/components/lr-email-viewer.js";

export const SAMPLE_EML = [
  "From: Ada Lovelace <ada@example.test>",
  "To: Grace Hopper <grace@example.test>",
  "Subject: Quarterly report",
  "Date: Tue, 14 Jul 2026 09:30:00 +0000",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Totals are <strong>up 12%</strong>.</p>",
  "",
].join("\r\n");

export const TEXT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Plain note",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "See you at noon.",
  "",
].join("\r\n");

export const ATTACHMENT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Report attached",
  'Content-Type: multipart/mixed; boundary="BOUNDARY"',
  "",
  "--BOUNDARY",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "See attached.",
  "",
  "--BOUNDARY",
  'Content-Type: text/plain; name="notes.txt"',
  'Content-Disposition: attachment; filename="notes.txt"',
  "Content-Transfer-Encoding: base64",
  "",
  typeof Buffer !== "undefined"
    ? Buffer.from("hello attachment").toString("base64")
    : btoa("hello attachment"),
  "--BOUNDARY--",
  "",
].join("\r\n");

export const QUOTED_TEXT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Re: thread",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Sounds good.",
  "",
  "> On Tue, Grace wrote:",
  "> Let’s meet at noon.",
  "> I will bring the report.",
  "",
].join("\r\n");

export function response(body: string, ok = true): Response {
  const bytes = new TextEncoder().encode(body);
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(bytes.buffer),
  } as Response;
}

export function stubFetch(body: string, ok = true): () => void {
  const original = window.fetch;
  window.fetch = (() =>
    Promise.resolve(response(body, ok))) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

// Budget for every wait on a message load. The first real load in a page cold-imports postal-mime and
// dompurify through the dev server (about 80 ms idle, 0.7 to 1.1 s on one core shared with eight busy
// loops), so the 1,000 ms default has no margin; 5 s stays under mocha's 6 s test timeout, so a miss
// reports its own message.
export const LOAD_WAIT = { timeout: 5000 };

/** Waits for `selector` to render in `el`'s shadow root, i.e. for the message load to settle. */
export function untilRendered(el: LyraEmailViewer, selector: string): Promise<void> {
  return waitUntil(
    () => el.shadowRoot!.querySelector(selector) !== null,
    `${selector} never rendered after the message load`,
    LOAD_WAIT,
  );
}
