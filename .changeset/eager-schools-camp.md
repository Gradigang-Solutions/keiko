---
'@keiko/web': patch
'@keiko/ui-web': patch
---

Apply the `::-webkit-scrollbar` fallback only with a fine pointer, since it takes 10px in Android's web view; drop an imported card's side padding on narrow cards without a background of their own.
