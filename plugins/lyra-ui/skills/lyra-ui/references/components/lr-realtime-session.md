<!-- GENERATED from llms/conversation/lr-realtime-session.md -->

# `lr-realtime-session`

- **Import** `import '@aceshooting/lyra-ui/components/lr-realtime-session.js';` (stable alias, registers tag)
- **Class** `LyraRealtimeSession`, unregistered from `@aceshooting/lyra-ui/components/conversation/realtime-session/realtime-session.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-realtime-session`

Whitespace-only name overrides use the same fallback as an omitted name.

Set `disabled` to disable the built-in session actions and capture. The `lr-mute-change` event requests a new mute state. Assign `muted` to apply it.
Supply `.captureOptions` with `mode`, `deviceId`, `mimeType`, `timesliceMs`, `streamOnly`, `levelEvents`, `maxDurationMs`, `withoutTimer` or `audioConstraints`.
Set `streamOnly: true` with a positive `timesliceMs` when chunks go to a transport during a long take: the recorder then keeps no copy, and `lr-record-stop` carries an empty Blob.
Supply `.transcriptOptions` with `follow`, `withTimestamps`, `formatTimestamp` or `maxRenderedEntries`. Replace either object to update its options. Omitted members use the child control’s defaults, except `levelEvents`, which defaults to `true` so `lr-level` keeps reaching the session; set it to `false` to stop level sampling.

Host `aria-labelledby` and `aria-describedby` name and describe the session region. The built-in capture control supports click-only start and stop in hold mode.

Provider-neutral realtime voice shell composing connection state, `lr-audio-visualizer`,
`lr-push-to-talk`, and `lr-transcript-feed`. Transport/authentication/playback remain host-owned.
When the shell's own admission drops older entries, its `input-limit` note reports the original
assigned count and retained count. The child transcript's smaller rendered window remains a
separate limit. Initial and reconnect notes are quiet; later changed omissions are politely
announced.

**Properties:** `state: RealtimeConnectionState = 'disconnected'` (reflected), where the closed set
is `'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'`; `voiceState:
AudioVisualizerState = 'idle'` (attribute `voice-state`); `level: number | null = null` (finite,
clamped by the composed visualizer); `stream: MediaStream | null = null`; `sessionId: string = ''`
(attribute `session-id`) — forwarded to the transcript feed so changing sessions resets finalized
entry announcement identity; `entries: LyraTranscriptEntry[] = []` (attribute: false);
`muted: boolean = false` (reflected);
`withoutCapture: boolean = false` (attribute `without-capture`, reflected) — hides native
push-to-talk capture and cancels a take in progress with `lr-record-cancel`; `label?: string` — accessible name for the session shell. Omitting it localizes the
default `realtimeSessionLabel` message; an explicit empty string suppresses that default and
renders no label. Invalid attribute or direct-property values for `state` and
`voiceState` normalize to their safe defaults (`'disconnected'` and `'idle'`) through the same
closed-set converter.

When a state transition removes a focused session action, focus moves to the replacement
connect/disconnect action. Setting `withoutCapture` applies that handoff only when the
capture control owned focus; a surviving built-in, slotted, or external focus destination is not
moved.

**Events:** session intents are `lr-connect`, `lr-disconnect`, `lr-mute-change` (`{ muted }`), and
`lr-interrupt`. The composed capture's complete public event surface bubbles through unchanged and
is also included in `LyraRealtimeSessionEventMap`: `lr-record-start` (`{ stream }`),
`lr-record-chunk` (`{ blob }`), `lr-record-stop` (`{ blob, durationMs }`), `lr-record-cancel` (no
detail), `lr-record-error` (`{ error }`), `lr-level` (`{ level }`), and
`lr-record-state-change` (`{ state }`). These are the child's original bubbling/composed events rather than
parent re-emissions;
normal Shadow DOM retargeting means a listener outside the session observes the session as `target`.
The composed transcript's internal `lr-follow-change` event is contained and is not part of this
session shell's public event surface.

**CSS parts:** `base`, `header`, `status`, `activity`, `controls`, `connect`, `disconnect`, `mute`,
`interrupt`, `capture`, `transcript`, `error`, `input-limit`.

Visible status and error text remain ordinary, non-live content. After the initial baseline,
non-error `state` transitions are appended to the shared polite light-DOM announcement sink and a
transition to `error` uses the shared assertive sink instead. Initial and reconnect renders stay
silent, and sinks follow the component's `ownerDocument` when it is adopted.

**Slots:** `controls` — provider-specific actions appended to the built-in session controls.
**Optional peer deps:** none. Transport, credentials, capture permission, and media playback
remain host-owned.

```ts
import "@aceshooting/lyra-ui/components/lr-realtime-session.js";
```
