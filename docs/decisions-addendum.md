# Decisions Register: addendum

Decisions agreed during the build, continuing the numbering of the Discovery and
Decisions Register (D-01 to D-87). IDs are never reused or renumbered.

| ID | Decision | Date | Status |
|---|---|---|---|
| D-88 | Registering with an email that already has an account returns a clear "email already registered" error (409). Accepted trade-off: the registration form reveals whether an email is registered; registration stays rate-limited at 5 per IP per hour (SAD 15). | 16 Dec 2026 | Agreed |
| D-89 | Signing in reactivates a DEACTIVATED account. A PENDING_DELETION account from a voluntarily scheduled deletion may sign in during the recovery period and is offered cancellation (D-62). A legitimate erasure request blocks sign-in. SUSPENDED and DELETED accounts cannot sign in. | 16 Dec 2026 | Agreed |
| D-90 | The web UI is built with the Astryx design system (`@astryxdesign/core` 0.7.25, exact pin): pages start from Astryx templates and use its components and tokens, with no hand-written CSS. Requested by the product owner. | 16 Dec 2026 | Agreed |
