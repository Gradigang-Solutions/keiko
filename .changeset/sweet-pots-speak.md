---
'@keiko/ui-web': patch
---

`MenuSheet` memoizes its context value, so opening or closing a phone menu no longer redraws the parts that only read its levels and actions
