# @aceshooting/lyra-ide

## 39.0.5

No changes in this release.

## 39.0.4

No changes in this release.

## 39.0.3

No changes in this release.

## 39.0.2

No changes in this release.

## 39.0.1

No changes in this release.

## 39.0.0

### Major Changes

- 011bcc2: - **Breaking:** in `custom-elements.json`, the `rationale` and `graduationCriteria` of an element's `maturity` are stored once per profile at the top of the manifest instead of repeated on each element. Before: `element.maturity.rationale` and `element.maturity.graduationCriteria`. After: `element.maturity.rationale ?? manifest.maturityProfiles[element.maturity.profile]?.rationale` (and likewise for `graduationCriteria`). Every tag, attribute, event, slot, part and custom property is unchanged.

### Patch Changes

- e02d188: The React, Vue and Svelte types accept every value that a property setter accepts. Examples are a `Set` for `selectedRowKeys` and `expandedRowKeys` of `lr-table`, a boolean `schema` in `lr-json-schema-viewer`, `autocorrect={null}`, and `null` for `name` and `value` of form controls. The manifest gives `lr-rubric-form`, `lr-token-input` and `lr-transfer-list` a reset default of their own value type instead of an empty string.
- Updated dependencies [75896e6]
- Updated dependencies [66bca30]
- Updated dependencies [9c637b4]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f7043d6]
- Updated dependencies [6dce7f5]
- Updated dependencies [8ab519a]
- Updated dependencies [f8237af]
- Updated dependencies [823771b]
- Updated dependencies [823771b]
- Updated dependencies [997fafc]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [d5d6507]
- Updated dependencies [8a4a430]
- Updated dependencies [1a0239b]
- Updated dependencies [7bbf153]
- Updated dependencies [8a4a430]
- Updated dependencies [c6f424c]
- Updated dependencies [ef313f2]
- Updated dependencies [5b4b574]
- Updated dependencies [454c7ce]
- Updated dependencies [50cf1a5]
- Updated dependencies [8a4a430]
- Updated dependencies [24049cd]
- Updated dependencies [de95203]
- Updated dependencies [7951e38]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [4d64575]
- Updated dependencies [f7043d6]
- Updated dependencies [dca4e9b]
- Updated dependencies [266c35e]
- Updated dependencies [ae10c7d]
- Updated dependencies [64c759b]
- Updated dependencies [4532d38]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [999bc6a]
- Updated dependencies [75896e6]
- Updated dependencies [c6764f0]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [2011cc6]
- Updated dependencies [f95d954]
- Updated dependencies [0fc996a]
- Updated dependencies [50cf1a5]
- Updated dependencies [f95d954]
- Updated dependencies [d5d6507]
- Updated dependencies [f95d954]
- Updated dependencies [f95d954]
- Updated dependencies [454c7ce]
- Updated dependencies [d008332]
- Updated dependencies [5f96e1f]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [454c7ce]
- Updated dependencies [1a0239b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [9a2ace6]
- Updated dependencies [d5d6507]
- Updated dependencies [2d51e82]
- Updated dependencies [1ba893e]
- Updated dependencies [346b723]
- Updated dependencies [c0f5bfc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [15bc3d0]
- Updated dependencies [9b0818c]
- Updated dependencies [9b0818c]
- Updated dependencies [f3a5a63]
- Updated dependencies [c3ffca4]
- Updated dependencies [315a8ce]
- Updated dependencies [dc2bb22]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [e02d188]
- Updated dependencies [f7043d6]
- Updated dependencies [fab2e13]
- Updated dependencies [64c759b]
- Updated dependencies [0bc646b]
- Updated dependencies [f95d954]
- Updated dependencies [2011cc6]
- Updated dependencies [1aa8112]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [25c8704]
- Updated dependencies [f7043d6]
- Updated dependencies [ef313f2]
- Updated dependencies [11a1c87]
- Updated dependencies [6e599a2]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [11c0413]
- Updated dependencies [7bbf153]
- Updated dependencies [e02d188]
- Updated dependencies [346b723]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [2011cc6]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [29035f1]
- Updated dependencies [64c759b]
- Updated dependencies [1de24c9]
- Updated dependencies [8a4a430]
- Updated dependencies [705432a]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [e463c93]
- Updated dependencies [231ad09]
- Updated dependencies [c192324]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [94ef073]
- Updated dependencies [94ef073]
- Updated dependencies [a33dedb]
- Updated dependencies [94e7718]
- Updated dependencies [94e7718]
- Updated dependencies [6cf99bc]
- Updated dependencies [11c0413]
- Updated dependencies [f3a5a63]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [1ba893e]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [05b7cae]
- Updated dependencies [346b723]
- Updated dependencies [a7aacc8]
- Updated dependencies [31dbe96]
- Updated dependencies [454c7ce]
- Updated dependencies [94ef073]
- Updated dependencies [929fc1e]
- Updated dependencies [8a4a430]
- Updated dependencies [0fc996a]
- Updated dependencies [d5d6507]
- Updated dependencies [454c7ce]
- Updated dependencies [f5d16a5]
- Updated dependencies [7bbf153]
- Updated dependencies [7bbf153]
- Updated dependencies [0b03ecc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f1bbd93]
- Updated dependencies [454c7ce]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [6c9c504]
- Updated dependencies [64c759b]
- Updated dependencies [de4175a]
- Updated dependencies [64c759b]
- Updated dependencies [7105276]
- Updated dependencies [1b9bbae]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [230d611]
- Updated dependencies [346b723]
- Updated dependencies [0bc646b]
- Updated dependencies [d5d6507]
- Updated dependencies [64c759b]
- Updated dependencies [a8886d8]
- Updated dependencies [64c759b]
- Updated dependencies [e02d188]
- Updated dependencies [8a4a430]
- Updated dependencies [dc2bb22]
- Updated dependencies [7561cc7]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [ac6f367]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f95d954]
- Updated dependencies [c6364cf]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [9a2ace6]
- Updated dependencies [dc2bb22]
- Updated dependencies [dc2bb22]
- Updated dependencies [454c7ce]
- Updated dependencies [1691ef4]
- Updated dependencies [58f34fa]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [94ef073]
- Updated dependencies [e964835]
- Updated dependencies [997fafc]
- Updated dependencies [346b723]
- Updated dependencies [75b1301]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [c6764f0]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
- Updated dependencies [48932f2]
- Updated dependencies [9f3dd05]
- Updated dependencies [5b4b574]
- Updated dependencies [0bc646b]
- Updated dependencies [1b7263c]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [6d5f133]
- Updated dependencies [f61d576]
- Updated dependencies [1603a65]
- Updated dependencies [f95d954]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [9b0818c]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [d008332]
- Updated dependencies [f7043d6]
- Updated dependencies [64c759b]
- Updated dependencies [f95d954]
- Updated dependencies [e287060]
- Updated dependencies [64c759b]
- Updated dependencies [6f9b054]
- Updated dependencies [40d6e0b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [2722086]
- Updated dependencies [4f4e54a]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [71d9e1c]
- Updated dependencies [d5cc3d9]
- Updated dependencies [7bbf153]
- Updated dependencies [9b0818c]
- Updated dependencies [f95d954]
- Updated dependencies [31dbe96]
- Updated dependencies [31dbe96]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [a49339a]
- Updated dependencies [dc2bb22]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [9f3dd05]
- Updated dependencies [454c7ce]
- Updated dependencies [f95d954]
- Updated dependencies [9c637b4]
- Updated dependencies [64c759b]
- Updated dependencies [31dbe96]
- Updated dependencies [7bbf153]
- Updated dependencies [64c759b]
- Updated dependencies [3b335b6]
- Updated dependencies [7efd865]
- Updated dependencies [64c759b]
- Updated dependencies [75896e6]
- Updated dependencies [64c759b]
- Updated dependencies [7bbf153]
- Updated dependencies [0e35229]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [d7e794b]
- Updated dependencies [14111d5]
- Updated dependencies [14111d5]
- Updated dependencies [fb10ca8]
- Updated dependencies [0fc996a]
- Updated dependencies [0fc996a]
- Updated dependencies [5b4b574]
- Updated dependencies [9f3dd05]
- Updated dependencies [c6764f0]
- Updated dependencies [8a4a430]
- Updated dependencies [1b94cd6]
- Updated dependencies [d5d6507]
- Updated dependencies [a1b1d2b]
- Updated dependencies [1603a65]
- Updated dependencies [f7043d6]
- Updated dependencies [9a2ace6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [71d8b9e]
- Updated dependencies [db0d9a4]
- Updated dependencies [5f96e1f]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [8c6011c]
- Updated dependencies [823771b]
- Updated dependencies [f7043d6]
- Updated dependencies [5f96e1f]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [1ba831c]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [e261695]
- Updated dependencies [5f96e1f]
- Updated dependencies [2011cc6]
- Updated dependencies [c0c3bf7]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [064d522]
- Updated dependencies [d4b5df1]
- Updated dependencies [5f96e1f]
- Updated dependencies [e261695]
- Updated dependencies [71d8b9e]
- Updated dependencies [e261695]
- Updated dependencies [e261695]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [e75f9ad]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [588e312]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [604bcbd]
- Updated dependencies [026530a]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1067af1]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [346b723]
- Updated dependencies [a244f7d]
- Updated dependencies [c412d23]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [823771b]
- Updated dependencies [c0c3bf7]
- Updated dependencies [2519655]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [fef5e98]
- Updated dependencies [66bca30]
- Updated dependencies [9f3dd05]
- Updated dependencies [d5e114c]
- Updated dependencies [10f3ed0]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [05b7cae]
- Updated dependencies [3e0d31e]
- Updated dependencies [4f64f95]
- Updated dependencies [9b0818c]
- Updated dependencies [1067af1]
- Updated dependencies [1067af1]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [a87fd43]
- Updated dependencies [39c579c]
- Updated dependencies [bd68798]
- Updated dependencies [0222de2]
- Updated dependencies [63d2248]
- Updated dependencies [3a810c6]
- Updated dependencies [7b138e1]
- Updated dependencies [1ba831c]
- Updated dependencies [3912c20]
- Updated dependencies [b56e605]
- Updated dependencies [6e1c5ac]
- Updated dependencies [7557714]
- Updated dependencies [13cdcc6]
- Updated dependencies [71d8b9e]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [83d8f0e]
- Updated dependencies [d957d12]
- Updated dependencies [c9b52ac]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [db0d9a4]
- Updated dependencies [f3b1b13]
- Updated dependencies [71d8b9e]
- Updated dependencies [71d8b9e]
- Updated dependencies [50cf1a5]
- Updated dependencies [df51b43]
- Updated dependencies [a244f7d]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [346b723]
- Updated dependencies [7ec072d]
- Updated dependencies [f7043d6]
- Updated dependencies [a09523f]
- Updated dependencies [9b0818c]
- Updated dependencies [1834ede]
- Updated dependencies [346b723]
- Updated dependencies [f7043d6]
- Updated dependencies [e2ba14c]
- Updated dependencies [05b7cae]
- Updated dependencies [27a74fb]
- Updated dependencies [df51b43]
- Updated dependencies [25dc805]
- Updated dependencies [441b9a7]
- Updated dependencies [2011cc6]
- Updated dependencies [2011cc6]
- Updated dependencies [9f3dd05]
- Updated dependencies [1ba831c]
- Updated dependencies [0bc646b]
- Updated dependencies [33b85d0]
- Updated dependencies [346b723]
- Updated dependencies [a33dedb]
- Updated dependencies [454c7ce]
- Updated dependencies [d5d6507]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [823771b]
- Updated dependencies [c6764f0]
- Updated dependencies [823771b]
- Updated dependencies [7bbf153]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
  - @aceshooting/lyra-ui@39.0.0

## 38.4.0

No changes in this release.

## 38.3.0

No changes in this release.

## 38.2.0

No changes in this release.

## 38.1.1

No changes in this release.

## 38.1.0

### Patch Changes

- 316c4b2: Report which editor data files were already replaced when a sync rename fails, and re-verify every replaced file afterwards.

## 38.0.0

### Patch Changes

- e66c658: The published `custom-elements.json` no longer lists internal helper modules that `@aceshooting/lyra-ui` does not export. Every component, base class and importable module stays listed.
- Editor data now includes the viewer link policy, the `lr-link-activate` event and the OpenAPI viewer’s `max-bytes` attribute.
- Upgrade `@aceshooting/lyra-ui` alongside this package. The peer dependency is now `^38.0.0`.

## 37.0.0

### Patch Changes

- e5f579e: Hardens the companion packages and how they are assembled.

  `@aceshooting/lyra-cdn`: the loader reads its attributes from the marked or configuring script tag, whatever the case of `type="module"`, and never from an unrelated module script. `data-lyra-optional-peers` now also governs the companion elements and flag artwork, ignores the case of `all` and `none`, and treats a value that names no peer as the default. Companions load for a `start()` or `discover()` that runs before the document is ready. `stop()` also ends the language watch, a newer language ends an older catalog load, and a catalog request that fails is reported in the console. The bundle carries the compact locale catalogs that `@aceshooting/lyra-translations` publishes.

  `@aceshooting/lyra-flags` and `@aceshooting/lyra-ui`: the `flag-peer-bulk-standard.js` registration imports `@aceshooting/lyra-flags/standard/bulk`, so a bundler no longer emits one loader chunk per country beside the shared table. Every shipped flag is checked to be a passive drawing.

  `@aceshooting/lyra-ide`: references between companion modules in `custom-elements.json` now name the modules the manifest lists, and the editor data is validated and replaced as a whole.

  `@aceshooting/lyra-translations`: a refused assembly keeps the previous catalogs, a locale missing from the build is reported, and the freshness check reads catalogs as data instead of running them.
- Updated dependencies [e0aebd0]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [6ec91cf]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [01fc3aa]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [ea999d8]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [23bfe3d]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [d7cf20f]
- Updated dependencies [d7eded2]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [71f4391]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
  - @aceshooting/lyra-ui@37.0.0

## 36.2.0

No changes in this release.

## 36.1.0

No changes in this release.

## 36.0.1

No changes in this release.

## 36.0.0

### Patch Changes

- Updated dependencies [29b4d16]
- Updated dependencies [9768ad4]
- Updated dependencies [40a1e33]
- Updated dependencies [28c4cce]
- Updated dependencies [dc71eab]
- Updated dependencies [12a84ef]
- Updated dependencies [d760f85]
- Updated dependencies [d760f85]
- Updated dependencies [54a5606]
- Updated dependencies [9ef6b88]
- Updated dependencies [bd9cec1]
- Updated dependencies [58641bb]
- Updated dependencies [3fd5b6f]
- Updated dependencies [9a4acc3]
  - @aceshooting/lyra-ui@36.0.0

## 35.4.0

No changes in this release.

## 35.3.1

No changes in this release.

## 35.3.0

No changes in this release.

## 35.2.0

No changes in this release.

## 35.1.0

No changes in this release.

## 35.0.0

### Patch Changes

- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d5c61d0]
- Updated dependencies [3586ca6]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [0e49577]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [d3fceee]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [3586ca6]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
  - @aceshooting/lyra-ui@35.0.0

## 34.0.0

### Patch Changes

- Updated dependencies [5cbb5df]
- Updated dependencies [ece86cd]
- Updated dependencies [dccef6f]
- Updated dependencies [ece86cd]
- Updated dependencies [3beb2b7]
- Updated dependencies [1675eb5]
- Updated dependencies [bd8fd00]
- Updated dependencies
- Updated dependencies [e73b7a5]
- Updated dependencies [e56959e]
- Updated dependencies [fdf92a9]
- Updated dependencies [b99a014]
- Updated dependencies [6b87240]
- Updated dependencies [9461214]
- Updated dependencies [1586320]
- Updated dependencies [a0dcf8d]
- Updated dependencies
- Updated dependencies [e30e030]
- Updated dependencies [95067bb]
- Updated dependencies [a303d65]
- Updated dependencies [5ae7f63]
- Updated dependencies [c73af78]
- Updated dependencies [62e9327]
- Updated dependencies [fe0a70e]
- Updated dependencies [ece86cd]
- Updated dependencies [a3ce3fd]
- Updated dependencies [d03c22c]
- Updated dependencies
- Updated dependencies [a043e8b]
- Updated dependencies [43c9018]
- Updated dependencies [aa99437]
- Updated dependencies
- Updated dependencies
- Updated dependencies [c5bb38c]
- Updated dependencies [e495e20]
- Updated dependencies [bc50a56]
- Updated dependencies [fbb0007]
- Updated dependencies
- Updated dependencies [b13df28]
- Updated dependencies [8b8f4fb]
- Updated dependencies
- Updated dependencies [721b488]
- Updated dependencies [d3f45a2]
- Updated dependencies [1e2e8d3]
- Updated dependencies [e4f8677]
- Updated dependencies [c14069c]
- Updated dependencies [8e2d830]
- Updated dependencies [1c4da14]
- Updated dependencies [800c4d7]
- Updated dependencies [6327f06]
- Updated dependencies
- Updated dependencies [2f9195b]
- Updated dependencies [583fa8e]
- Updated dependencies
- Updated dependencies [ee11c13]
- Updated dependencies [d9ed037]
- Updated dependencies [b99722b]
- Updated dependencies [583fa8e]
- Updated dependencies [38a58ab]
- Updated dependencies [d0b9a11]
- Updated dependencies [b5e9f4b]
- Updated dependencies [fdb3e08]
- Updated dependencies [849a701]
  - @aceshooting/lyra-ui@34.0.0

## 33.11.0

No changes in this release.

## 33.10.0

No changes in this release.

## 33.9.0

No changes in this release.

## 33.8.1

No changes in this release.

## 33.8.0

No changes in this release.

## 33.7.0

No changes in this release.

## 33.6.0

No changes in this release.

## 33.5.0

No changes in this release.

## 33.4.0

### Patch Changes

- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 33.3.0

No changes in this release.

## 33.2.0

No changes in this release.

## 33.1.0

No changes in this release.

## 33.0.0

### Patch Changes

- Updated dependencies [d02b1b6]
- Updated dependencies [22a4f2f]
- Updated dependencies [6dc25b2]
- Updated dependencies [53802fc]
- Updated dependencies [5b4d9ac]
- Updated dependencies [6dc25b2]
- Updated dependencies [3cbc444]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [e4f09a0]
- Updated dependencies [7f10f6e]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6756f15]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [599ae22]
- Updated dependencies [e2ef760]
- Updated dependencies [1fa99d5]
- Updated dependencies [91a6b10]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [f920ad2]
- Updated dependencies [72f11d6]
  - @aceshooting/lyra-ui@33.0.0

## 32.1.0

No changes in this release.

## 32.0.0

### Patch Changes

- b42179f: Size ceilings follow reviewed measurements: the four peer-free SVG charts add about 15.5 KB gzip to the data barrel, `all.js`, `ssr/all.js` and the autoloaders, and about 7 KB to the packed editor data. Chart Escape dismissal, roving tree focus, shared slot, scroll-region and file-intake helpers, and the member descriptions now documented for every public member account for the remaining growth. Exceeded bundle ceilings advance to 2% above their measurement; the button canary, initial-route ceilings and the editor-data archive ceiling advance only to the next 64-byte boundary.
- 723f026: Smaller `custom-elements.json`: an attribute whose description is identical to its backing property's (named by `fieldName`) is now stored once, on the property. Other editor data is unchanged.
- Updated dependencies [d72f7b0]
- Updated dependencies [7f5ec4a]
- Updated dependencies [d7c393e]
- Updated dependencies [844a92c]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [b42179f]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [dba234e]
- Updated dependencies [afb2b75]
- Updated dependencies [5bb1448]
- Updated dependencies [f226c9b]
- Updated dependencies [8e9ad29]
- Updated dependencies [67673cb]
- Updated dependencies [c768915]
- Updated dependencies [71a8b37]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [f226c9b]
- Updated dependencies [67673cb]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [cb9fb3d]
- Updated dependencies [d72f7b0]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [7e55a01]
- Updated dependencies [b68579a]
- Updated dependencies [5026900]
- Updated dependencies [0a87a8b]
- Updated dependencies [d72f7b0]
- Updated dependencies [14a0730]
- Updated dependencies [600bf98]
- Updated dependencies [369dc81]
- Updated dependencies [81bd291]
- Updated dependencies [921d77a]
- Updated dependencies [8b312f4]
- Updated dependencies [6fb4cdf]
- Updated dependencies [7d210b5]
- Updated dependencies [d266133]
- Updated dependencies [44b9c4f]
- Updated dependencies [7f31eef]
- Updated dependencies [59cb878]
- Updated dependencies [9ba9cca]
- Updated dependencies [9ba9cca]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [5cbe812]
- Updated dependencies [70a9046]
- Updated dependencies [0d12725]
- Updated dependencies [2a6d019]
- Updated dependencies [7386ae0]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [181418d]
- Updated dependencies [55c733d]
- Updated dependencies [3814758]
- Updated dependencies [23afcda]
- Updated dependencies [b183985]
- Updated dependencies [17a0be0]
- Updated dependencies [b183985]
- Updated dependencies [8db6263]
- Updated dependencies [23afcda]
- Updated dependencies [ee5dc18]
- Updated dependencies [ee5dc18]
- Updated dependencies [3bd1aa6]
- Updated dependencies [8db6263]
- Updated dependencies [88f2a91]
- Updated dependencies [e75ecdd]
- Updated dependencies [e75ecdd]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [17a0be0]
- Updated dependencies [181418d]
- Updated dependencies [e75ecdd]
- Updated dependencies [17a0be0]
- Updated dependencies [e0ab518]
- Updated dependencies [c6489ec]
- Updated dependencies [fdb38b1]
- Updated dependencies [3f4a1ef]
- Updated dependencies [e87ee1d]
- Updated dependencies [2a4a51c]
- Updated dependencies [76d8604]
- Updated dependencies [81f9ed8]
- Updated dependencies [f7fc46c]
- Updated dependencies [a3635b5]
- Updated dependencies [a9446ce]
- Updated dependencies [f92b674]
- Updated dependencies [5608cb5]
- Updated dependencies [d8397b8]
- Updated dependencies [1e2bd68]
- Updated dependencies [ce63ef5]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [d8c0eb1]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [150dd68]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [ef57ee6]
- Updated dependencies [723f026]
- Updated dependencies [fff6b42]
- Updated dependencies [e4d6610]
- Updated dependencies [fff6b42]
- Updated dependencies [fff6b42]
- Updated dependencies [180a4ba]
- Updated dependencies [52e8c37]
  - @aceshooting/lyra-ui@32.0.0

## 31.2.1

No changes in this release.

## 31.2.0

### Patch Changes

- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
  - @aceshooting/lyra-ui@31.2.0

## 31.1.1

### Patch Changes

- Updated dependencies [03eaaf1]
  - @aceshooting/lyra-ui@31.1.1

## 31.1.0

### Patch Changes

- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [32cbf4c]
- Updated dependencies [cb780e1]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [63e863b]
- Updated dependencies [3a0f6aa]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6dd5f5a]
- Updated dependencies [6d20578]
- Updated dependencies [15a78de]
- Updated dependencies [3a0f6aa]
- Updated dependencies [7daef56]
- Updated dependencies [3a0f6aa]
- Updated dependencies [32cbf4c]
- Updated dependencies [6dd5f5a]
- Updated dependencies [32cbf4c]
- Updated dependencies [a7eeb1d]
- Updated dependencies [6dd5f5a]
- Updated dependencies [86ab216]
- Updated dependencies [6dd5f5a]
- Updated dependencies [32cbf4c]
- Updated dependencies [8deb78a]
  - @aceshooting/lyra-ui@31.1.0

## 31.0.0

### Patch Changes

- Updated dependencies [47d5ced]
- Updated dependencies [fceec2c]
- Updated dependencies [c3498de]
- Updated dependencies [44b9773]
- Updated dependencies [5e894d7]
- Updated dependencies [53874fa]
- Updated dependencies [3b2998e]
- Updated dependencies [5cc0590]
- Updated dependencies [a0d873c]
- Updated dependencies [33515ec]
- Updated dependencies [f9b769c]
- Updated dependencies [e69c1a0]
- Updated dependencies [f044d39]
- Updated dependencies [411cb01]
- Updated dependencies [055fb82]
- Updated dependencies [fdee86f]
- Updated dependencies [926d1b0]
- Updated dependencies [2dbef4f]
- Updated dependencies [eb64a53]
- Updated dependencies [88c0382]
- Updated dependencies [43c4859]
- Updated dependencies [a182932]
- Updated dependencies [4decda0]
- Updated dependencies [5d47cee]
- Updated dependencies [71b8079]
- Updated dependencies [81b0923]
- Updated dependencies [d77a865]
- Updated dependencies [b23677f]
- Updated dependencies [a1dadb4]
- Updated dependencies [7b61dc8]
- Updated dependencies [4e1f338]
- Updated dependencies [707146a]
- Updated dependencies [11cb9f6]
- Updated dependencies [5236f0d]
- Updated dependencies [6a59684]
- Updated dependencies [c6fde08]
- Updated dependencies [bc213b1]
- Updated dependencies [ec87368]
- Updated dependencies [26bef2a]
- Updated dependencies [a1dadb4]
- Updated dependencies [5363490]
- Updated dependencies [ddac560]
- Updated dependencies [7a85d8d]
- Updated dependencies [2391e13]
- Updated dependencies [2f03bb2]
- Updated dependencies [ddf7081]
- Updated dependencies [04fb410]
- Updated dependencies [fed2225]
- Updated dependencies [a7a5763]
- Updated dependencies [e52be70]
- Updated dependencies [e104409]
- Updated dependencies [29cb92f]
- Updated dependencies [7bf8abe]
- Updated dependencies [474c4cb]
- Updated dependencies [524f2f4]
- Updated dependencies [b5c8da4]
- Updated dependencies [7378f05]
- Updated dependencies [65c60d4]
- Updated dependencies [644b1f2]
- Updated dependencies [bdb0150]
- Updated dependencies [644b1f2]
- Updated dependencies [a76b936]
- Updated dependencies [79d296f]
- Updated dependencies [2229e1a]
- Updated dependencies [50f634b]
- Updated dependencies [88e7806]
- Updated dependencies [2060c47]
- Updated dependencies [b43b4dc]
- Updated dependencies [ccb0d35]
- Updated dependencies [57fb2a3]
- Updated dependencies [f7ccc57]
- Updated dependencies [d531e88]
- Updated dependencies [fbbfdda]
- Updated dependencies [f916304]
- Updated dependencies [7b1badf]
- Updated dependencies [fdee86f]
- Updated dependencies [f282fc2]
- Updated dependencies [a49df38]
- Updated dependencies [353292c]
- Updated dependencies [922d2d3]
- Updated dependencies [52fafa4]
- Updated dependencies [45063a8]
- Updated dependencies [711b1fa]
- Updated dependencies [f4ffb25]
- Updated dependencies [40780b4]
- Updated dependencies [6218e9e]
- Updated dependencies [644b7ab]
- Updated dependencies [2170466]
- Updated dependencies [bac361a]
- Updated dependencies [d867044]
- Updated dependencies [6a24221]
- Updated dependencies [f251b0d]
- Updated dependencies [ee91edf]
- Updated dependencies [38b99fa]
- Updated dependencies [e868ed4]
- Updated dependencies [cf16424]
- Updated dependencies [ecaebc3]
- Updated dependencies [c8b457a]
- Updated dependencies [2479fe6]
- Updated dependencies [31a13bc]
- Updated dependencies [fbbfdda]
- Updated dependencies [5b86df0]
- Updated dependencies [4ba3e5e]
- Updated dependencies [2279caf]
  - @aceshooting/lyra-ui@31.0.0

## 30.9.0

### Patch Changes

- Updated dependencies [8e590fc]
- Updated dependencies [b96b689]
- Updated dependencies [d90f34a]
- Updated dependencies [b96b689]
  - @aceshooting/lyra-ui@30.9.0

## 30.8.0

### Patch Changes

- Updated dependencies [fddd9e7]
- Updated dependencies [c8efd9b]
  - @aceshooting/lyra-ui@30.8.0

## 30.7.0

### Patch Changes

- Updated dependencies [630bae1]
- Updated dependencies [9a6b7bb]
- Updated dependencies [ee377e2]
- Updated dependencies [5afdde7]
- Updated dependencies [4bcb093]
- Updated dependencies [80e85b6]
- Updated dependencies [a1cde90]
- Updated dependencies [ee377e2]
- Updated dependencies [df2c163]
- Updated dependencies [6113927]
- Updated dependencies [4c6b8d9]
- Updated dependencies [8d430ea]
- Updated dependencies [5979980]
- Updated dependencies [7f8a11f]
- Updated dependencies [c77649c]
- Updated dependencies [36f1381]
- Updated dependencies [f0277da]
- Updated dependencies [cfc6524]
- Updated dependencies [6488a11]
- Updated dependencies [5481ded]
  - @aceshooting/lyra-ui@30.7.0

## 30.6.0

### Patch Changes

- Updated dependencies [0bd9ba4]
- Updated dependencies [0bd9ba4]
  - @aceshooting/lyra-ui@30.6.0

## 30.5.0

### Patch Changes

- Updated dependencies [13b4c5d]
  - @aceshooting/lyra-ui@30.5.0

## 30.4.0

### Patch Changes

- Updated dependencies [fea5203]
  - @aceshooting/lyra-ui@30.4.0

## 30.3.0

### Patch Changes

- Updated dependencies [0d840bd]
- Updated dependencies [0d840bd]
- Updated dependencies [0d840bd]
- Updated dependencies [0d840bd]
- Updated dependencies [0d840bd]
- Updated dependencies [c3b40ec]
- Updated dependencies [3d5644c]
  - @aceshooting/lyra-ui@30.3.0

## 30.2.0

### Patch Changes

- Updated dependencies [d9fe8ee]
- Updated dependencies [6c9751f]
  - @aceshooting/lyra-ui@30.2.0

## 30.1.0

### Patch Changes

- Updated dependencies [1e233d8]
- Updated dependencies [1e233d8]
- Updated dependencies [e7ed92d]
- Updated dependencies [49b43b3]
- Updated dependencies [49b43b3]
- Updated dependencies [49b43b3]
- Updated dependencies [55ec21c]
- Updated dependencies [1e233d8]
- Updated dependencies [1e233d8]
- Updated dependencies [1e233d8]
- Updated dependencies [1e233d8]
- Updated dependencies [e7ed92d]
- Updated dependencies [49b43b3]
- Updated dependencies [e487c79]
- Updated dependencies [49b43b3]
- Updated dependencies [e143d1c]
- Updated dependencies [e143d1c]
- Updated dependencies [49b43b3]
- Updated dependencies [1e233d8]
- Updated dependencies [1e233d8]
  - @aceshooting/lyra-ui@30.1.0

## 30.0.0

### Patch Changes

- Updated dependencies [bdc75cc]
- Updated dependencies [955817c]
- Updated dependencies [52792ec]
- Updated dependencies [7fa4f02]
- Updated dependencies [3c2bace]
- Updated dependencies [6e32333]
- Updated dependencies [30ca106]
- Updated dependencies [d60e64e]
- Updated dependencies [9c55bdd]
- Updated dependencies [d60e64e]
- Updated dependencies [afc026a]
- Updated dependencies [afc026a]
- Updated dependencies [2e3e192]
- Updated dependencies [5c4824f]
- Updated dependencies [afc026a]
- Updated dependencies [afc026a]
- Updated dependencies [38a734c]
- Updated dependencies [166f12c]
- Updated dependencies [daaf791]
- Updated dependencies [ff668f9]
- Updated dependencies [daaf791]
- Updated dependencies [631a5d5]
- Updated dependencies [7fa4f02]
- Updated dependencies [daaf791]
- Updated dependencies [6e32333]
- Updated dependencies [ba97350]
- Updated dependencies [7fa4f02]
- Updated dependencies [f5b4bde]
- Updated dependencies [c9a3891]
- Updated dependencies [5c66e18]
- Updated dependencies [aae417a]
- Updated dependencies [5b83018]
- Updated dependencies [3cc71c2]
- Updated dependencies [631a5d5]
- Updated dependencies [7fa4f02]
- Updated dependencies [1c49a93]
- Updated dependencies [d84c719]
- Updated dependencies [04a9d6f]
  - @aceshooting/lyra-ui@30.0.0

## 29.2.2

### Patch Changes

- Updated dependencies [e020642]
  - @aceshooting/lyra-ui@29.2.2

## 29.2.1

### Patch Changes

- Updated dependencies [b7262ed]
- Updated dependencies [0ef480e]
  - @aceshooting/lyra-ui@29.2.1

## 29.2.0

### Patch Changes

- Updated dependencies [d756bce]
- Updated dependencies [2fd9f5c]
- Updated dependencies [d3725d2]
- Updated dependencies [58eb5b2]
- Updated dependencies [5dd23d3]
  - @aceshooting/lyra-ui@29.2.0

## 29.1.0

### Patch Changes

- Updated dependencies [b603b71]
- Updated dependencies [3807e35]
- Updated dependencies [88c3542]
  - @aceshooting/lyra-ui@29.1.0

## 29.0.2

### Patch Changes

- Updated dependencies [cb8c8c5]
  - @aceshooting/lyra-ui@29.0.2

## 29.0.1

### Patch Changes

- Updated dependencies [6590e5d]
  - @aceshooting/lyra-ui@29.0.1

## 29.0.0

### Patch Changes

- Updated dependencies [919bd25]
  - @aceshooting/lyra-ui@29.0.0

## 28.2.0

### Patch Changes

- Updated dependencies [21686f9]
- Updated dependencies [70ecffc]
  - @aceshooting/lyra-ui@28.2.0

## 28.1.6

### Patch Changes

- Updated dependencies [91e0b33]
  - @aceshooting/lyra-ui@28.1.6

## 28.1.5

### Patch Changes

- Updated dependencies [1910139]
  - @aceshooting/lyra-ui@28.1.5

## 28.1.4

### Patch Changes

- Updated dependencies [edae457]
- Updated dependencies [edae457]
  - @aceshooting/lyra-ui@28.1.4

## 28.1.3

### Patch Changes

- Updated dependencies [53edd10]
  - @aceshooting/lyra-ui@28.1.3

## 28.1.2

### Patch Changes

- Updated dependencies [ea2a845]
- Updated dependencies [4ceefc4]
- Updated dependencies [7a119cc]
- Updated dependencies [b3cc650]
- Updated dependencies [829c00d]
- Updated dependencies [e607435]
- Updated dependencies [bfd071f]
- Updated dependencies [e449f0b]
  - @aceshooting/lyra-ui@28.1.2

## 28.1.1

### Patch Changes

- Updated dependencies [992d6a2]
- Updated dependencies [07d9075]
- Updated dependencies [c529f00]
- Updated dependencies [7a28693]
- Updated dependencies [7a28693]
- Updated dependencies [6ea4454]
- Updated dependencies [b582d6d]
  - @aceshooting/lyra-ui@28.1.1

## 28.1.0

### Patch Changes

- Updated dependencies [be521ef]
  - @aceshooting/lyra-ui@28.1.0

## 28.0.0

### Patch Changes

- Updated dependencies [3160025]
- Updated dependencies [de6b148]
- Updated dependencies [9767b43]
- Updated dependencies [3e9e251]
- Updated dependencies [b6636b8]
- Updated dependencies [39b4dd0]
- Updated dependencies [4eadd60]
- Updated dependencies [5a25138]
- Updated dependencies [458b832]
- Updated dependencies [c4a8e96]
- Updated dependencies [bcd2daa]
- Updated dependencies [0a55cfb]
- Updated dependencies [bf50c85]
- Updated dependencies [b6636b8]
- Updated dependencies [0845756]
- Updated dependencies [0fea4be]
- Updated dependencies [081312e]
- Updated dependencies [c5ea949]
- Updated dependencies [bbcd486]
- Updated dependencies [8147014]
- Updated dependencies [95f07d1]
  - @aceshooting/lyra-ui@28.0.0

## 27.0.0

### Minor Changes

- fe2bb4e: Initial release: the Custom Elements Manifest, JetBrains `web-types.json` and VS Code HTML/CSS custom data for `@aceshooting/lyra-ui`, previously published inside it.

### Patch Changes

- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [902c90b]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [ee0b543]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [902c90b]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
  - @aceshooting/lyra-ui@27.0.0
