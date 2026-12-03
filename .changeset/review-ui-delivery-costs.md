---
'@aceshooting/lyra-ui': patch
---

Refresh delivery measurements for the new component registrations, reference documentation and locale strings. The family bundles include the controls they register, while the split-route budgets measure what a page initially downloads. The standalone utility family includes the appearance launcher's locale and theme controls. The data family includes tile maps, description lists and Flow Canvas editing. The viewers family includes the OpenAPI reference browser. The form controls include date ranges with time, durations and mention completion.

The registration bundle measures 1,744,677 gzip bytes for 339 elements. Deferring the date picker keeps date input at 36,850 bytes above the representative page shell. Using the shared locale number parser keeps standalone Flow Canvas at 82,129 bytes.

The localized date-time field adds its value parser, rendering and styles to the forms family. Numeric scatter bands and independent axis zoom controls extend the chart family. The split locale loader measures 1,330 gzip bytes with selected catalogs, and theme startup supports custom storage and document theme colors. Shared runtime updates reach standalone controls, generated-view lazy chunks and chat composition.

The standalone control budgets also account for combobox query handling, gauge labels, popover interaction and shared localization changes. Chart and media families include expanded chart and map rendering, including coordinate context menus and anchor arrows. Layout entry points include section navigation and tab overflow handling. Autoloader and SSR totals include the new registrations.

The full and core theme stylesheets now carry the shape, elevation, locale typography and chart palette presets, so pages can apply them before JavaScript runs. After grouping identical palette declarations, the two sheets measure 15,374 and 12,541 gzip bytes. Composed stylesheet totals include the same preset rules.

The editor archive includes metadata for the new APIs, including ten label and required-marker styling properties on the date-time field. It measures 2,100,183 packed and 11,161,594 unpacked bytes. The translations archive includes their localized strings. The CDN distributes the controls, theme styles and compact flag URL resolver. The map testing subpath ships its fake map, markers, popups and host alongside the production map entry points. The 3D archive includes the graph label contrast and panorama visibility updates.

The UI package continues to require a download below 10 MB and at least a 25% unpacked reduction from its historical size. Its file-count reserve remains seven files for the next component.

Chart axis fitting and time-comparison bands, calendar month rendering, map layer controls, style-panel sheet loading and theme-color startup reach the direct component and registration bundles. Generated views load the updated chart and calendar chunks on demand. The map testing host includes overlay groups, and the translations companion includes the style-panel label. The UI archive ships four additional compiled modules or declarations and retains seven files of scaffold headroom.

The CDN archive includes the map layer-change event in its immutable event list. The event name adds 22 unpacked bytes and changes six content-addressed chunk names, bringing the archive to 17,281,215 packed bytes. Sharing the map icon types across layer controls adds 222 declaration bytes, bringing the UI package estimate to 27,695,067 unpacked bytes. The editor manifest records the three type re-exports in 398 bytes, bringing its archive to 2,100,256 packed and 11,161,992 unpacked bytes.

MapLibre GL JS 6.20.0 and the updated GeoJSON tiler add a line-attribute module and expand the projection, tiling and public type definitions. The map archive measures 1,095,905 packed and 4,469,241 unpacked bytes in 697 files. The updated bundled document engine and map renderer bring the CDN archive to 17,468,603 packed and 65,788,638 unpacked bytes in 2,760 files. The document engine partitions document layout, embedded drawing and image decoding code into lazy chunks.

In the Chromium comparison with 34.0.0, filtering 10,000 documents increased the median wait for two animation frames from 11.9 to 13.8 ms. Median total time stayed near 97 ms. Updating progress in a 5,000-item queue took 47.3 ms end to end at p95, up from 31.2 ms. That same sample spent 32.8 ms waiting for frames, up from 21.7 ms. Median total time moved from 31.1 to 30.7 ms.

Updating 1,000 option labels increased the update-phase p95 from 6.3 to 7.6 ms for select and from 5.7 to 7.3 ms for combobox. End-to-end p95 decreased for both controls. Each p95 represents the slowest of seven samples. All 105 sample pairs recorded the same workload counts. [Benchmark results](https://github.com/aceshooting/lyra-ui/actions/runs/47141608308)
