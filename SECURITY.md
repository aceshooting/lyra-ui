# Security Policy

## Supported Versions

Lyra UI follows semantic versioning. Only the latest published `major.minor` release of each
package receives security fixes.

| Package                  | Supported          |
| ------------------------ | ------------------- |
| `@aceshooting/lyra-ui`    | Latest release only |
| `@aceshooting/lyra-flags` | Latest release only |
| `@aceshooting/lyra-docs`  | Latest release only |
| `@aceshooting/lyra-ide`   | Latest release only |
| `@aceshooting/lyra-translations` | Latest release only |
| `@aceshooting/lyra-map` | Latest release only |
| `@aceshooting/lyra-3d` | Latest release only |
| `@aceshooting/lyra-gen` | Latest release only |
| `@aceshooting/lyra-live` | Latest release only |
| `@aceshooting/lyra-cdn` | Latest release only |

Older versions will not receive backported patches. Please upgrade to the latest release before
reporting an issue.

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Report vulnerabilities privately using [GitHub Private Vulnerability Reporting](https://github.com/aceshooting/lyra-ui/security/advisories/new)
(Security tab → "Report a vulnerability"). This opens a private advisory visible only to maintainers
until a fix is ready.

If you're unable to use GitHub's private reporting, email **info@aceshooting.com** instead.

Please include:
- A description of the vulnerability and its potential impact
- Steps to reproduce (a minimal repro, e.g. a StackBlitz/CodeSandbox or code snippet, is ideal)
- Affected package name and version
- Any suggested mitigation, if known

## What to Expect

- **Acknowledgment** within 3 business days.
- **Initial assessment** (validity, severity, affected versions) within 7 days.
- We'll keep you updated as a fix is developed and coordinate a disclosure timeline with you.
- Once a fix for your report is released, we'll publish a GitHub Security Advisory and credit you
  (unless you prefer to remain anonymous).

Problems that we find ourselves are fixed in the next release and listed in its release notes, without a
separate advisory. Staying on the latest version is the best protection.

## Scope

The core `@aceshooting/lyra-ui` package is a client-side web component library (Lit-based custom
elements) with no server-side runtime, database, or authentication layer of its own. The optional
`@aceshooting/lyra-live` companion also ships a server HTTP handler (`createLiveChatHandler`,
`toNodeListener`) with authorization, identification, rate-limiting, session-history, and SSE/JSON
protocol boundaries. See [Security requirements and assurance](docs/security-assurance.md) for the
library controls and [Lyra Live security](packages/lyra-live/docs/security.md) for the server
handler boundaries. In-scope concerns include:

- Cross-site scripting (XSS) via component rendering, slots, or property/attribute binding
  (e.g. unsafe `innerHTML`/`unsafeHTML` usage, insufficient sanitization of user-supplied content)
- Unsafe URL handling or remote-resource loading from a consumer-supplied `src`/URL — for
  example, bypassing a component's scheme validation or documented response limits.
  `safeFetchUrl()` checks schemes; it does not restrict destination hosts.
- Authorization, rate-limiting, input-bound, session-isolation, or protocol-handling bypasses in
  `@aceshooting/lyra-live`'s server handler and browser/server transports
- Prototype pollution or supply-chain issues in published npm artifacts
- ReDoS or other resource-exhaustion bugs in bundled utilities (e.g. localization, validation)
- Build/publish pipeline compromise (npm package tampering, dependency confusion)

Out of scope: vulnerabilities requiring physical access, social engineering, issues only
reproducible in unsupported/end-of-life versions, and vulnerabilities in third-party dependencies
that should be reported upstream (though we appreciate a heads-up so we can update).

## Disclosure Policy

We ask for a **90-day coordinated disclosure window** (or sooner once a fix ships) before public
details are shared, to give downstream consumers time to upgrade.
