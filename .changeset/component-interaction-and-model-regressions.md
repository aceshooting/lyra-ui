---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-3d": patch
---

Respect changes made by form event listeners during token entry, date selection, and time picker transitions. Keep period picker navigation within the offered granularities. Preserve keyboard and pointer behavior when a popover loses focus, a picked element is removed, or a graph renderer is replaced.

Restore trace and span activation after reconnect, handle heatmap reveals requested before the first render, and preserve the canvas viewport when minimap coordinates are unavailable. Paint single-click pen marks in previews and exports, and release failed PDF page elements when they scroll out of the virtual list.

Preserve focus when carousel resizing removes a navigation button or an application moves focus during prompt reordering. Ignore negative split-panel snap distances. Render spatial bubble radii in canvas and PNG output, keep cross-page PDF selections readable, announce the current flow node name after a keyboard connection, and emit the final seek once when a step listener seeks again.

Load interleaved glTF and GLB data when the final row omits unused padding.

The interaction and rendering fixes add 308 gzip bytes to complete browser registration and 289 to server registration. Initial marginal transfers measure 19,555 gzip bytes for popover focus restoration and 27,977 for the time picker. The affected bundle ceilings use the next 64-byte boundary.

The unpacked package estimate grew by 1,703 bytes to 27,010,100 bytes. Its measured ceiling is 27,010,176 bytes after the existing allowance and rounding.
