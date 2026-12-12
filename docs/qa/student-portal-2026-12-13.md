# Student and family records review

13 December 2026 · Web · Student dashboard, attendance, profile, fees, receipts and linked guardian summaries

## Findings and fixes

| Priority | What a user could see | Change |
| --- | --- | --- |
| High | A partial payment still appeared fully due on the dashboard. Voided charges counted and uncollected assignments disappeared. | The dashboard uses the same transaction source as My Fees. Balances use integer minor units and stay separate by currency. |
| High | Family balances combined currencies, used the school currency for assigned fees and stopped after 50 charges and 30 open assignments. | The family statement, reminders and printed summary use the complete authorized fee history and the assigned currency. |
| High | Upcoming exams could include tests assigned to classmates and miss individual schedules. | The dashboard checks the student's assignments, class access, opening times and attempt limits before taking the next five. |
| High | Monthly attendance showed all records. Daily and class-session attendance were counted together. | The API validates the requested month and attendance type. The page shows the school date and can export the selected records as CSV. |
| Medium | Payment actions promised an unavailable checkout and bank details. Receipt access was an icon at the far end of a wide table. | The page explains office payment, links configured contacts, filters charges and labels receipt links. A receipt lists individual collections when available. |
| Medium | Failed requests looked like zero balances or empty academic records. A score of 8/10 produced an 8% progress bar. | Core pages have loading and retry states. Each recent result links to the released attempt and shows its actual score and grade. |
| Medium | Mobile chat covered records and some family navigation labels were off screen. | Record pages use the existing layout without the floating launcher. Chat remains in navigation. Family sections wrap into two rows on small screens. |

## Behavior to confirm with the school

- Attendance follows the existing school reports. Present and late marks count as attended. The denominator includes all recorded marks, including excused absences. The dashboard and profile show all daily records. Families see the last three months. Student history opens on the current school month.
- Fee filters change the visible history. Totals and the printed statement always cover all records. Individual payment entries are visible on the receipt page. The existing downloadable PDF summarizes the charge.
- The fee and attendance policy text comes from the existing pages. Check the policy wording with the office before publication, especially the attendance threshold and fee surcharge.

## Design and checks

MRLC's Blue & Slate tokens, typography and flat surfaces remain the visual baseline. The [Square report](https://mobbin.com/screens/db67dd90-e64c-4989-b7d3-f6dd06a0d8bb?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) informed the placement of period controls and export. The [fal billing history](https://mobbin.com/screens/d13091a5-c08e-4f4a-a9fa-d6783b9ccbb2?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) informed the explicit receipt action. [Refero's invoice history](https://refero.design/pages/166d852a-a0f8-4910-8949-3986f9e39ff8) and [PDF flow](https://refero.design/flows/11704) informed empty states and the preview-to-download sequence.

- [Unit checks](../../tests/unit/studentStatement.test.ts) cover currency grouping, rounding, voids, assignments and attendance.
- [PostgreSQL integration checks](../../tests/integration/student-portal.test.ts) cover school-month boundaries, student scoping, assigned exams, receipt details and PDF delivery.
- [Edge browser checks](../../tests/e2e/student-portal.spec.ts) use simulated API responses, desktop and phone viewports, a US time zone and scoped Axe checks. The Impeccable source detector only performed regex checks on TSX. Physical devices, assistive technology and full Burmese and Mon translations remain unverified.

## Next feature candidates

1. Give guardians a receipt download within the Family Portal. Check the active learner link and fee-sharing consent on every request and keep staff notes out of the document.
2. Let authorized staff maintain payment instructions and attendance policy in school settings. Store the effective date so families can tell which version applies.
3. Add an optional due-date reminder per outstanding charge, with a fresh balance check before sending and a link to that charge.

## Local verification

TypeScript passed. The unit run passed 783 tests, and both PostgreSQL integration cases passed. The production client and server bundles built in a temporary directory. After the dark receipt balance failed contrast, it was switched to the theme's destructive text token. All eight browser cases subsequently reported a pass. The runner stalled during teardown and was stopped manually. A separate print test counted all 60 sample charges across five PDF pages with the screen filtered to outstanding fees only.
