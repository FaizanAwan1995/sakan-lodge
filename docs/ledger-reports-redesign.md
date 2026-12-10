# Ledger Reports: presentation review

The original property report put a future forecast first, followed by wide actual, forecast and reconciliation tables, then a resident statement. On narrow screens those tables needed sideways scrolling, two accounting bases appeared together, and the statement was hard to find. Admin collections also put an eight-column table ahead of the common questions: how much was collected, by whom, and how.

## Research and decisions

- [PropertyMe Financial Activity](https://support.propertyme.com.au/hc/en-us/articles/8725926076057-Accessing-Your-Financial-Activity-PropertyMe-Mobile-App-Owner) presents the top-level financial position before a breakdown. Start with portfolio numbers and compare houses on one scale. Keep statement lookup separate, as in [PropertyMe Statements](https://support.propertyme.com.au/hc/en-us/articles/29191489358617-Accessing-Your-Statements-PropertyMe-Mobile-App-Owner).
- [Xero Profit and Loss](https://central.xero.com/0/article/Profit-and-Loss-New) distinguishes cash received from earned income; [Xero Business Performance](https://central.xero.com/0/guide/a5B3m000000nzcFEAQ/understand-your-business-performance-with-reports) distinguishes actuals and budgets. Keep receipts, due-basis operating result, and forecasts explicitly labelled. Bond balances and arrears remain separate.
- [DoorLoop Cash Receipts](https://support.doorloop.com/en/articles/11030551-cash-receipts-report) keeps payment-specific filters and details with receipts. Preserve Admin Collections' date/handler/payment filters, both export paths and transaction details; put net receipts, collected, and refunded first.
- [GOV.UK Details](https://design-system.service.gov.uk/components/details/) is useful for optional explanations. Keep material discrepancies visible by default, while leaving transaction checks and definitions available. Keep one screen switcher with existing keyboard conventions, not layered navigation.

## Scope and verification

No change to ledger calculations, financial records, transaction adjustments, CSV columns, access controls or tenant permissions. The portfolio result uses the existing due-basis model; actual receipts are explicitly marked as recorded, and no future receipts are inferred. Comparisons use matching property periods and the same visual scale. Whole-business overhead appears once in the portfolio totals. The existing Admin Collections and Transactions deep links still work; Forecast and Tenant Statements have separate deep links. Each property report remembers its chosen period while switching report views.
