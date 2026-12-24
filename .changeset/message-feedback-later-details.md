---
'@aceshooting/lyra-ui': minor
---

- `lr-message-feedback` can save a rating as soon as a thumb is pressed and send the details later: set `immediate-rating` and read `stage` (`'rating'` or `'details'`) in `lr-feedback-submit-request`.
- `keep-comment` keeps the comment, and the reasons that still apply, when the user switches to the other rating.
- `detailByRating` gives each rating its own reasons and comment settings.
- `with-close` adds a Close button that closes the detail panel without submitting and returns focus to the thumb.
