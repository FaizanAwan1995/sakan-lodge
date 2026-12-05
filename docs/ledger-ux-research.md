# SAKAN staff UX: benchmark and implementation decisions

Research pass: 5 December 2026. Scope: staff UI, not the public booking website.

- [PropertyMe dashboard](https://www.propertyme.com.au/features/dashboard) combines a due-first queue with drill-down. SAKAN already has a tenant finder, overdue balances, repairs, and booking/cleaning shortcuts. Keep those in Home; avoid building a competing second task list.
- [PropertyMe property and contact views](https://www.propertyme.com.au/features/property-view) keep supporting records with the entity. Keep tenant history and contracts alongside the tenant, but make the current action and section clear.
- [DoorLoop lease transactions](https://support.doorloop.com/en/articles/6076741-lease-transactions-overview) gives transactions one canonical location. SAKAN keeps one tenant transaction list under Account and a link from Invoices or the bond section. Invoice files, past-fortnight generation, payment receipts, and bond receipts remain distinct capabilities. Selecting Update rent opens the same future-rent control available in Account rather than mounting a second form.
- [DoorLoop unit transfers](https://support.doorloop.com/en/articles/8201244-move-a-tenant-from-one-unit-to-another-unit) and [Rentec Direct property transfers](https://help.rentecdirect.com/article/712-transfer-a-tenant-to-another-property) preserve the old account or lease history rather than silently changing the unit. SAKAN's own effective-date workflow must be tested against past occupancy, rent, and invoices before any change to live tenancy rules.
- [WAI-ARIA Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) guides keyboard interaction, selected state, and relationships to detail panels. Use manual activation for Tenant and Reports, so arrow keys don't discard a draft or switch a view before confirmation.
- [Carbon data table guidance](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) supports grouped filters and secondary actions. Keep existing filters with their respective Enquiry, Expenses, and Activity lists; don't add blanket menus over common actions.

## Audit of the current screens

| Area | Outcome |
| --- | --- |
| Home, Rooms | Keep quick search and room/bed occupancy; second navigation would duplicate the compact site navigation. |
| Tenant details | Account: balance, transactions, receipts and billing. Details: current edits and occupancy actions. Stay history: completed and dated events. Invoices: issued documents with a clear route to a transaction. Documents: agreement snapshots and supporting files. |
| Expenses | Keep Add/Edit, Repairs and Electricity separate operations. They do not share the same save behavior. |
| Reports | Keep a single switcher, with a bookmarkable Transactions route and accessible nested navigation. |
| Cleaning | Keep roster versus delivery history separate. Do not combine tenant receipt confirmation with sent status. |
| Enquiries, Emails | Incoming conversations and reviewed outbound messages are different workflows; preserve both. |
| Reservations | Keep Requests, Public listings, and Room blocks separate; signed agreements and approval remain deliberate steps. |
| Reviews, Website Photos, Activity | Moderation, media and audit records serve separate purposes. Preserve underlying actions and permissions. |

No payment, rate, occupancy, booking, message, or receipt records are modified by this UX change.
