---
"@aceshooting/lyra-ui": patch
---

The map documentation now explains how to bundle the `@aceshooting/lyra-map` worker with esbuild, webpack and Rspack: build the worker entry as its own ES-module entry and pass its URL to `setWorkerUrl()`. Each configuration is verified by bundling a fixture and rendering a feature in a browser.
