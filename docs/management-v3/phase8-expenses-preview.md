# Phase 8 — Local expense recording

Run the review and acceptance SQL only in the synthetic restore-test database.
Acceptance expects no saved expenses yet and rolls back all fictional records.
The business expense screen is behind the existing local management and admin
checks. Record payments already made; no transfers, payroll, tax filing or
accounting classification are performed. Total paid includes any tax; optional
tax is recorded only, not a claim or a calculated tax rate. A correction voids the
record with reason and actor, keeps its history, and excludes it from active totals.
Do not enter real business records until production readiness is reviewed.

Month totals count all active records; up to 500 records are displayed and
exported, with export blocked if the month contains more. Invoice receipts
exclude reversals. Recorded difference is not profit. CSV includes void records,
references and void reasons, excludes private notes, and escapes formula-like
text. This is a basic expense log, not an accounting system or receipt storage.

Manual acceptance: add a fictional 115 CAD expense including 15 CAD tax, verify
its category and the monthly total; 1,610 CAD already recorded invoice receipts
should show 1,495 CAD recorded difference if no other expenses exist. Export CSV
and confirm the row. Void the expense with a fictional correction reason and
verify that the original remains visible while the totals return to zero
expenses. Do not upload actual financial records.
