---
'@keiko/server': patch
'@keiko/mcp': patch
---

A stop ends the `subscriptions/listen` streams of MCP clients, and cuts what is still running after 8 seconds before closing the libraries
