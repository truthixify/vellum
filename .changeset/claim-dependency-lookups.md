---
"@usevellum/sdk": patch
---

Speed up `writeClaim` and `writeClaims` by loading independent cell dependencies in parallel and sharing lookups within each validation pass. The SDK checks liveness again after signer preparation.
