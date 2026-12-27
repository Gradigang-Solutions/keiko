---
'@keiko/web': patch
---

The sign-in dialog and page, and the new deck dialog, own the state they show, instead of copies their forms pushed up from effects; the PDF search looks for what was typed as the text arrives, without an effect
