---
"@aceshooting/lyra-ui": patch
---

- `lr-pptx-viewer`: names in charts are shown as text, also in the box that appears on hover. A name that contains HTML was shown formatted there.
- `lr-pptx-viewer`: SVG pictures in a presentation follow the same rules as in `lr-svg-viewer`. They need the optional `dompurify` peer; without it the placeholder for a missing picture is shown.
- `lr-pptx-viewer`: the limits of a presentation now also apply to embedded fonts.
