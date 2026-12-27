# @aceshooting/lyra-ide

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-ide.json)](https://codecov.io/gh/aceshooting/lyra-ui)

[![npm](https://img.shields.io/npm/v/%40aceshooting%2Flyra-ide)](https://www.npmjs.com/package/@aceshooting/lyra-ide)
[![Node.js](https://img.shields.io/node/v/%40aceshooting%2Flyra-ide)](https://www.npmjs.com/package/@aceshooting/lyra-ide)

Generated editor data for [`@aceshooting/lyra-ui`](https://github.com/aceshooting/lyra-ui/tree/main/packages/lyra-ui):
tag, attribute, property, event, slot and CSS custom-property completion for HTML, Vue, Angular and CSS.

| File | Consumer |
| --- | --- |
| `web-types.json` | WebStorm / IntelliJ: found automatically once the package is installed |
| `vscode-html-data.json` | VS Code `html.customData` |
| `vscode-css-data.json` | VS Code `css.customData` |
| `custom-elements.json` | Custom Elements Manifest tooling (Storybook, API docs, analyzers) |

## Install

```bash
pnpm add -D @aceshooting/lyra-ide
```

`@aceshooting/lyra-ui` is a peer. Both packages are versioned together; install matching versions.

## VS Code

```json
{
  "html.customData": ["./node_modules/@aceshooting/lyra-ide/vscode-html-data.json"],
  "css.customData": ["./node_modules/@aceshooting/lyra-ide/vscode-css-data.json"]
}
```

## Manifest

```ts
import manifest from '@aceshooting/lyra-ide/custom-elements.json' with { type: 'json' };
```

This is the full manifest, with descriptions, status, deprecations and the companion packages' tags.
An attribute description that repeats its property's text may be stored once, on the property
named by `fieldName`. The notes of a maturity profile (`rationale`, `graduationCriteria`) are stored
once, in `maturityProfiles` under the element's `maturity.profile`. The manifest keeps public modules, custom elements and the declarations they
reference. It omits unreachable internal helpers, including private controller classes.
`@aceshooting/lyra-ui` itself points its `customElements` field at a slim, prose-free manifest
(`custom-elements.slim.json`), so tools that only discover tags and their attributes, properties,
events, slots, parts and CSS properties work without this package.

Upgrading from lyra-ui 26 or earlier: editor data moved to this package in [v27](https://github.com/aceshooting/lyra-ui/blob/main/docs/changelog/v27.md#2700); the
[upgrade table](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/README.md#upgrading) covers v28 onward.

MIT licensed.
