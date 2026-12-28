---
"@aceshooting/lyra-ui": patch
---

Lists keep up with changing data. The to-do list keeps the focus on the chosen item after its action. The sequence strip returns the focus after a new revision of its source. The tree select keeps the active row on its item while branches load, and closes a branch whose loaded items were replaced. The transfer list shows its rows after a long list shrank and grew again, and a Shift selection starts at the row that was chosen. The virtual list asks for more rows after a new array of the same or a smaller length (an indexed source must change its length or its last key), and measures all group headers that stay on screen.
