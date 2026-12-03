---
'@aceshooting/lyra-ui': patch
---

Map coordinate menus wrap the longitude into the -180 to 180 range after the view crosses a world copy, so copied text, the copy event and external map links stay valid. The copy item's string now receives locale-formatted `{lat}` and `{lng}` values for custom labels.
