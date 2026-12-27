---
'@aceshooting/lyra-map': minor
---

- The renderer is generated from MapLibre GL JS 6.23.1 instead of 6.22.0. Each style change and each removed map now frees all of its textures, framebuffers and buffers, and ground fog also shows on the globe with terrain.
