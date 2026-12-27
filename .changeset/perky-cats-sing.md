---
'@keiko/web': patch
---

The stats filter's context value is memoized, so the minute's refresh no longer redraws every stats card, and autoplay removes its listeners from a card's sounds when it stops
