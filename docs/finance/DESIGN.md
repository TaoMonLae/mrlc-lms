# Finance workspace design lock — 7 September 2026

Designing the MRLC web finance module for school administrators and community finance officers. Goal: record, independently review, and trace funds without confusing invoices, cash, or pledges. Direct build within the existing School Operations Fieldbook system (docs/ui/REFERO-UI-AUDIT.md).

Research: three style searches; full Attio (9f0c028b-6b11-415e-ab92-f32e4597cbe2), Ramp (0eba5a60-4fd9-44fc-b430-8345454f09d5), and Increase (9d8d6c7a-019f-4c0e-99a6-eee747f4379a) styles; Mercury expenses screen cc994704-4376-4bb4-893a-3f8384164405. Mercury's described submission → receipt review → decision → reconciliation journey supplies the workflow pattern.

Primary build target: existing Fieldbook design system. Preserve IBM Plex Sans, flat ruled panels, navy structure, teal links, gold primary actions, coral attention. No marketing imagery is required for a working ledger. Use real records, Lucide icons, and data charts. Reject decorative gradients, invented bank balances, unreadable micro-labels, and animation of financial values.

| Decision | Source | Role | Reason |
| --- | --- | --- | --- |
| Shared finance navigation and flat panel structure | Existing Fieldbook; React Bits Pro dashboard-11 already installed | Product chrome | Keep reports and registers connected |
| Distinct cash summary and decision queue | Mercury expenses screen | Review workflow | Expose evidence and pending decisions |
| 12px minimum supporting text, tabular amounts | Increase technical data clarity, existing IBM Plex | Financial data | Read long values without truncation |
| Restrained focus and hover transitions | Attio controls; installed Pro motion pattern | Interactive feedback only | Keyboard and reduced-motion support |
| Explicit recording forms with date, amount, reference and notes | User procedure brief; Mercury receipt review | Payment evidence | Replace browser prompts and support partial payments |

React Bits Pro provenance: adapt the installed components/blocks/dashboard-11.tsx structure and reduced-motion-aware entrance pattern. New registry access was denied by automatic approval review; no fresh Pro download is claimed.

## Visual QA result

Passed against the existing Fieldbook lock at 1440×1050 and 390×844, including dark theme. The overview has clear cash/commitment roles and a readable review queue; payment forms work at mobile width. Automated WCAG A/AA checks found no serious/critical violations in the finance overview after correcting text-accent contrast and naming the fiscal-year selector. Viewport screenshots are saved in outputs/finance-audit. The app's scrolling content area means a screenshot captures the current viewport, not every report row.

Validation: all 273 unit tests; five PostgreSQL concurrency scenarios (six test-runner entries including the parent); five live API/browser tests. TypeScript and production build pass. Database testing used only a disposable local cluster. No production migration was applied.

Dark-theme QA explicitly selected the Dark menu item and verified the html.dark class before the accessibility scan; the corrected dark screenshot is included.

## Finance registers · 13 December 2026

The workspace keeps Overview, Fees, Fee Structures, Expenses, Budgets and Vendors together. At narrow widths a section picker replaces the tabs. Tables switch to labelled rows when the workspace has less than 58rem of horizontal space. The page keeps the same controls, totals and record links in both layouts.

The [Monarch Money overview](https://refero.design/pages/4d932a7d-3bab-49c5-aeda-aa865dd01a52) informed the summary hierarchy. [Expensify](https://mobbin.com/screens/bbf6febc-6de1-4a05-8e79-07378dc4b4f6) and [Bonsai](https://mobbin.com/screens/ed8db7d4-8dae-426e-9029-26b6c2bcef19) informed the register filters and reset action. Controls use the current MRLC theme.

- Opening unpaid balances from Overview selects the due year. Selecting a billing month in Fees switches back to the billing period. A December bill due in January belongs to December billing and the following year's due balances.
- A student can owe more than one currency. Each currency has its own totals. A payment against an assignment reduces that assignment's balance and creates a cash collection.
- Purchases include tax on approved, partially paid and paid invoices in the school currency. The vendor's expense link also includes drafts, so its record count can exceed the approved invoice count.
- A budget or vendor with linked expenses stays available for review. Only drafts allow staff to clear those links. Archiving a fee structure keeps its assignments and payment plans accessible.

The Playwright scenarios in `tests/finance-e2e/finance.spec.ts` use synthetic records. They check register widths, visible controls, accessibility, linked records and the distinction between billing dates, due dates and cash collections.
