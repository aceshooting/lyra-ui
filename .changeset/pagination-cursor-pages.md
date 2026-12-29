---
"@aceshooting/lyra-ui": minor
---

`lr-pagination` suits cursor-based data better. With an unknown total, `max-page` limits the page field to the pages the application can load: a higher number is marked invalid with a visible message, while the next button still follows `has-next`. The new `without-jump` leaves out the page field, so only the previous and next buttons remain.
