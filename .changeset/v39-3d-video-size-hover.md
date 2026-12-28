---
'@aceshooting/lyra-3d': patch
---

- A 360 degree video keeps playing in the panorama when its size changes, as adaptive streams do at every quality step. It stopped with an error.
- When data changes under a pointer that does not move, the 3D views report the item under it again. The highlight and tooltip stayed away until the pointer left the item. The point cloud and the three.js graph also look again after a new size.
- `Lyra3dViewport.invalidate(true)` asks for this lookup in views of your own.
