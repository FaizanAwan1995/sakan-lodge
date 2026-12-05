# Staff Ledger UI cleanup

The scope is presentation and navigation; persisted data, authorization, calculations, and send logic are unchanged. The public website is out of scope.

| Area | Changes and retained workflows |
| --- | --- |
| Shared header | Keep Home, Rooms, Cleaning and Reservations visible. More holds Expenses, Reports, Enquiries, Emails, Reviews, Website photos and Activity. Account & sync retains account switching, Google sign-in linking, refresh and status. The separate Activity sign-out and repeated brand block were redundant. |
| Home | Give the page and tenant finder priority. Remove the shortcut strip: its two routes are in navigation, and its search button only focused the existing finder. Preserve the user's order for surviving dashboard cards and keep tenant payment shortcuts. |
| Rooms and resident accounts | Name property settings explicitly and shorten room list profile cues. Individual tenancy details, check-ins, scheduled checkout, room history, bills, receipts and payment actions remain as before. |
| Expenses | Show recorded expenses and reimbursements first. Open the Add/Edit form only when requested; retain Repairs, Quarterly electricity bill, and all existing save/delete paths. |
| Cleaning | Retain the roster, Email Log and all existing reminders and history. Uses the compact shared shell. |
| Reports | Use a single switcher for Property reports, Admin collections and Transactions. Legacy rent links still open Transactions. Replace the reporting-period button strip with an accessible selector; retain statements, reporting modes, warnings and exports. |
| Enquiries | Shorter heading and optional-email toggle. Show an explicit empty result when search/status filters match nothing; retain Gmail sync, routing, status/owner controls and preview-before-send. |
| Emails | Remove redundant header copy and duplicated automatic-CC text. Put Confirm & Send below the actual preview while keeping the existing final confirmation, sender settings, templates and recipient controls. |
| Reservations | Use one action header and clear Requests/Public listings/Room blocks labels. Move guidance into a disclosure, keeping approvals, signing, check-in and listing workflows unchanged. |
| Reviews | Keep private verification, publishing and moderation; move guidance to a short disclosure. |
| Website Photos | Shorten the header and selector labels without merging the distinct segment/room galleries or upload options. |
| Activity | Account & sync is now the single sign-out location. Searchable audit history and local backup/restore remain. |
