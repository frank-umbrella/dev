# Backup Audits

Internal tool for Umbrella Automation employees to submit and track **backup
audits** for client servers: the digital replacement for the
`Backup Audits.xlsx` spreadsheet.

Live: <https://devriz.umbrellaautomation.com/backups/>

## What it does

- **Google sign-in, restricted to `@umbrellaautomation.com`.** It shares
  Watchtower's login: the **same Firebase project** (`watchtower-6fbe1`), so
  a signed-in employee is signed into both. Nobody else can see anything.
- **Submit / edit audits** per server or workstation. The form asks for the
  machine and what backs it up, then shows only the checks that apply: each
  ticked solution opens its own section, and the machine type (physical
  server, virtual machine, workstation) decides the drive and hardware checks.
  Login, IDs and paths fold away at the bottom. A new audit of a known machine
  carries its setup over and leaves the checks blank, with last time's value
  beside each one. The backup drive is a dropdown of the drives that machine
  has used, plus Add a new drive; the one it replaces moves to Past drives.
- **Dashboard** with summary stats, a search box, a column chooser, and
  sortable columns (click a header for ascending, again for descending, a
  third time to go back to newest audit first). The table fits the screen,
  with no horizontal scrolling. Since 0.17.0 every row is one line tall:
  long text ends in "...", backup solutions show short names (WSB for Windows
  Server Backup) with a "+1" chip when they run out of room, and stale or
  problem values are small colored pills. Click a row, or its arrow at the
  left, to open it in place: the cut-short values, Errors, drive state and
  Notes in full, the audit date and auditor, and buttons for the full record
  and a new audit. Several rows can be open; Collapse all closes them. The
  server name still opens the full detail drawer. Up and Down move between
  the row arrows. Columns that do not fit the width leave the table (a note
  above it says how many) and show in the opened row instead, right-most
  extras first; server, client, audit date and backup solutions always
  stay. Columns > Rows > Wrap text brings back rows that grow to
  show everything. On a phone the table becomes a stack of cards and
  Import / Export / Columns sit in a More menu.
- **Filter panel** (since 0.16.0, the same idea as Watchtower's) on the left
  of the table. Tick values in six groups: Client, Auditor, Priority, Backup
  solution, Needs a look (backup over 30 days old, problem reported, errors
  logged; the same rules that color the table cells), and Show (Highlighted
  only, Latest per server, Show retired). Ticks in one group widen the list,
  ticks in different groups narrow it, and the search narrows it further.
  Latest per server is on when the page opens: the table and the totals use
  each server's newest audit, and older ones stay in its History.
  Each value shows how many audits it would leave. Active filters show as
  chips above the table, each with an x, plus "Showing 12 of 45 audits".
  Clicking a backup-solution tag in the table ticks that solution. The panel
  folds to a thin strip (it starts folded on screens under 1280px wide and
  remembers your choice); under 900px wide it opens from the Filters button
  as a sheet. Ticks last until the browser tab closes.
- **Look.** It shares Loadout and Maps' "Ledger" look: a flat, light business
  tool with one blue accent, three status colors and the same tokens by name.
  Icons are Lucide (ISC license) drawn inline, so they look the same on every
  computer. Status values show as an icon and a word (Done, Failed, Needs
  attention, Not applicable); the stored values in Firestore are unchanged.
- **Forms and dialogs** close only by X, Cancel, the action button or Esc. A
  click outside does nothing, and closing a form you typed in asks first.
  Messages appear at the top, just under the header.
- **Activity on a record.** The Activity tab in a record's details lists every
  audit of that server with its date, its auditor, who entered it and what
  changed since the audit before. People with access to the Activity page also
  see each edit there.
- **Windows updates from Watchtower.** The audit form looks the machine up by
  name and client. A certain match with a report from the last 7 days fills in
  a new audit; anything else is offered with a button. It only reads.
- **Import / export.** Pull rows in from a filled `.xlsx` or `.csv` (rows whose
  client, server and audit date are already in the app are skipped), export
  the current view to Excel or CSV, and download a **blank template** (`.xlsx`
  with a "How to fill" sheet listing the allowed values). Passwords are never
  in an export or the template. On import, a Password column is saved to the
  owner-only store when the owner imports it, and skipped for anyone else.
  Date cells that aren't dates are left blank, and the result message says
  how many. Powered by SheetJS, lazy-loaded only when used.
- **Light / dark theme** toggle (remembers your choice; defaults to your OS
  preference). Light is the main look; every text and control color in both
  themes was checked for contrast, and the measured ratios sit in a comment
  next to the color tokens in `index.html`.
- **Demo mode** for training: open `?demo=1`. It needs no sign-in, never
  connects to Firebase, and shows 22 invented audits for 15 invented clients
  (Northwind Dental, Acme Supply and so on) under a yellow "Demo data" bar. Nothing is saved; any
  save says "Demo: nothing is saved." Add `&owner=1` to see the owner-only
  parts (the password row, with a fake value), `&theme=dark` or
  `&theme=light`, or `&state=loading`, `&state=error` or `&state=empty` to see
  those screens.
- **Activity log**: every create / edit / delete / import, with a per-field
  diff. Visible only to an owner-managed allowlist (Settings tab).
- **End-of-day email digest** of all changes, sent to
  `frank@umbrellaautomation.com` by `backups-worker` (see `worker/`).

## Architecture

- `index.html`: single-file SPA. Firebase Auth (Google) + Firestore.
  No build step.
- Firestore collections (in `watchtower-6fbe1`): `/backup_audits`,
  `/backup_activity`, `/backup_settings/activity_viewers`, `/backup_users`,
  and `/backup_secrets` (owner-only credential store, see below).
- Security rules live in **`../watchtower/firestore.rules`** (a Firebase
  project has one ruleset; Backups' rules were appended there). Deploy from
  `work/watchtower` with the account that owns `watchtower-6fbe1`.
- `worker/`: `backups-worker`, a Cloudflare Worker on the Umbrella account
  that emails the daily digest. See `worker/README.md`.
- `anti-slop/audit-001-2026-12-10.md` is the design and accessibility audit
  that 0.14.1 and 0.15.0 work through (finding numbers refer to it).
- `test/labels.test.mjs` checks that spreadsheet headers from older exports
  still import and that every stored status value has an icon and a word.
  Run `node test/labels.test.mjs` from this folder.
- `test/filters.test.mjs` checks the filter panel's rules: ticks in one group
  widen, groups narrow, each count leaves out its own group, the search
  narrows, Latest per server picks the newest audit before the filters, and
  days since the local backup count from its date. Run
  `node test/filters.test.mjs` from this folder.
- `test/rows.test.mjs` checks the one-line rows: the short backup names, which
  long fields an opened row always shows, how many solution chips fit before
  "+N", and the count of earlier audits. Run `node test/rows.test.mjs`.

## Access control

- Since v0.9.0, a verified `@umbrellaautomation.com` user can read and submit
  audits only when Backup Audits is switched on for them on the **Access
  Portal** (`/access/` on the Loadout site, key `backups`): their own switch,
  or the Onboarding default when they have none. No default saved means off.
  The owner and admins always get in; a paused account never does. The rules
  (`backupsOpen()` in `../watchtower/firestore.rules`) enforce the same test.
- The **Activity** tab is gated: `frank@umbrellaautomation.com` (owner) always
  sees it and is the only one who can add/remove other viewers via **Settings**.
- Passwords entered under Login, IDs and paths are masked in the table and detail
  drawer (press Reveal to show, Hide to mask again; the row says None when no
  password is stored), and never displayed in the
  digest email.

## Deploying

The SPA is static: pushing to `frank-umbrella/dev` publishes it via GitHub
Pages. Two server-side pieces are deployed separately:

1. **Firestore rules** (required before reads/writes work):
   ```sh
   cd work/watchtower
   firebase deploy --only firestore:rules --project watchtower-6fbe1
   ```
   Must be run by the Google account that owns `watchtower-6fbe1`.
2. **Digest worker**: see `worker/README.md`.

## Changelog

### v0.22.0 - 2026-12-31
It was hard to see who recorded what on a server, and when.
- A record's details have an Activity tab: every audit of that server with its
  date, auditor, who entered it and what changed since the one before.
- New machine type, Hyper-V host, for a server that runs virtual machines.
  Physical server now means one that does not. Names with HYPERV start as hosts.
- Windows updates come from Watchtower when it knows the machine. The client
  has to match too, because several clients have a SERVER2.
- Import skips rows already in the app, so the same sheet can be imported
  twice without making duplicates.

### v0.21.0 - 2026-12-31
Adding an audit meant scrolling past about 60 fields, most of them for
backups or hardware the machine does not have.
- The form asks for the machine and what backs it up, then only what applies.
  Recovery media, for example, is only asked for Veeam.
- New Machine type field. A virtual machine is not asked about drives or
  iDRAC. Older records get their type from what the spreadsheet said.
- A new audit of a known machine starts with its setup filled in and its
  checks blank. Last time's value sits beside each one, with Use again. Before,
  old dates and errors were copied in and could be saved as today's.
- The backup drive is a dropdown with Add a new drive. The drive it replaces
  moves to Past drives.
- A line above Save names the main checks that are still empty.
- Values from the spreadsheet that are not in a dropdown's list are kept when
  you edit a record. They used to be wiped.
- A new audit made in the evening no longer gets tomorrow's date.

### v0.20.0 - 2026-12-31
Ticking Windows Server Backup on an audit only seemed to offer a date. The
rest of its fields were there, but buried in the closed Advanced section.
- Tick Windows Server Backup and its details open right under it: last local
  backup, destination drive, total backups, backups available, schedule,
  rotation disks and past drives.
- Untick it and the details go back to Advanced. Nothing typed is lost.
- The date in the main part of the form now says Last backup (Veeam), so a
  Windows Server Backup date does not end up in it.

### v0.19.1 - 2026-12-31
The owner had to press Reveal to find out that a record had no password.
- The Password row now says None when nothing is stored. Reveal only appears
  when there is a password to show.

### v0.19.0 - 2026-12-30
The spreadsheet crosses out a backup drive when it is replaced. The import
could not see that, so old and current drives sat together in one field.
- New field, Past external backup drives, in the Windows Server Backup part of
  the form and the record. It is also an optional column.
- Disk 1 now holds only the drive in use. Both fields take one drive per line.
- Editing a record no longer runs the lines of a longer value together.

### v0.18.1 - 2026-12-28
Servers with no audit date were missing from the page, and the "Days since"
column showed only the first digit of longer numbers.
- Every server now shows, dated or not. Those without a date sort last.
- Number columns are always wide enough for the whole number.

### v0.18.0 - 2026-12-28
A server audited twice showed up twice, and "Days since local backup" was a
number copied from the spreadsheet that never went up. Some changes were also
missing from the activity log and the daily email.
- Each server now shows once, by its newest audit, and the totals count it
  once. Two audits with the same newest date both show, for a server with two
  backup setups. Untick Latest per server in the filter panel to see older audits.
  They are always in the server's History too.
- Filters look at the newest audit only, so a problem that has been fixed no
  longer brings the old audit back.
- Days since local backup is counted from the last Disk 1 backup date, so it
  goes up every day and turns amber after 30. You no longer type it in.
- Ticking a row highlight and changing a password are now logged. The log
  says a password changed, never what it is.
- If the activity log can't record a change, you see a message saying so.
- Opening two records quickly can no longer put one server's password in the
  other's form.
- New optional column, Hardware monitoring (OpenManage, iDrac, Issue, Not
  Dell, or not applicable), from the spreadsheet's column beside iDRAC IP.

### v0.17.0 - 2026-12-18
Rows in the audits table were different heights. Backup names stacked up,
long notes wrapped, and a warning filled its whole cell with color. The table
looked ragged and fewer servers fit on the screen.
- Every row is now one line tall. Long text is cut short with "...", and the
  full text shows when you point at it.
- Backup names are shorter in the table (WSB, Veeam Cloud). When they don't
  fit, a "+1" chip says how many more there are.
- Click a row to open the rest right under it: anything cut short, Errors,
  drive state and Notes in full, plus buttons for the full record and a new
  audit. Open as many as you like; Collapse all closes them.
- Warnings are small colored pills now, so the row stays clean.
- Prefer the old look? Columns > Rows > Wrap text brings it back, and it is
  remembered with your other column settings.
- The demo has more invented clients, so the client search in the filter
  panel shows up.
- Client and server names keep their room; long notes and errors give way
  first. When you switch on more columns than fit, the extra ones show when
  you expand a row instead of being cut off.

### v0.16.0 - 2026-12-16
Finding the audits you care about took several dropdowns that each held one
choice. Now a side panel, like the one in Watchtower, does it in one place.
- Narrow the list by client, auditor, priority, backup type or problems
  (backup over 30 days old, problem reported, errors logged).
- Tick more than one: two clients show both. Ticks in different groups
  narrow the list, and the search narrows it further.
- Each choice shows how many audits it would leave, so you never pick one
  that empties the table.
- Active filters show above the table, each with an x to remove it, plus a
  Clear all button and a line like "Showing 12 of 45 audits".
- Clicking a backup-solution tag in the table ticks it in the panel.
- The panel folds away to a thin strip when you want the room. It remembers
  that choice.
- On a phone it opens from the Filters button.

### v0.15.0 - 2026-12-10
Backup Audits now looks and behaves like Loadout and Maps, so moving between
the three feels like one app.
- A new light look with one blue accent. The dark theme is still there, and
  both themes were checked so all text is easy to read.
- Icons instead of emoji, so they look the same on every computer. Status
  marks now say what they mean: Done, Failed, Needs attention, Not applicable.
  Old dates and failing drives get a small icon too, not only a color.
- A stray click outside a form no longer throws away what you typed. Closing a
  form you changed asks first. Delete, import and preset questions use the
  app's own dialog instead of the browser's.
- Works on a phone: audits show as cards, filters open in a sheet, buttons are
  big enough for a thumb, and the screen never scrolls sideways.
- Everything works from the keyboard: sort headers, opening a record, menus
  and dialogs.
- The table says "Loading audits..." while it loads, says plainly when it
  could not load, and tells apart "no audits yet" from "no audits match these
  filters" (with a Clear filters button).
- A demo mode (`?demo=1`) with invented data, for training and for checking
  the app without signing in. It never touches the real data.
- Field labels lost their long dashes ("Path 1 program name"). Spreadsheets
  exported by older versions still import, old column names included.

### v0.14.1 - 2026-12-10
A safety fix for spreadsheets and passwords.
- A spreadsheet import could carry hidden code inside a date cell. That code
  would then run for everyone who opened the table. Odd text in a date field
  now shows as plain text, and an import leaves non-date cells blank and says
  how many.
- Passwords could slip around the owner-only store through import and export.
  They no longer can. Exports and the blank template have no Password column.
  An import by the owner saves passwords to the owner-only store; an import
  by anyone else skips them and says so.
- The client name suggestions in the New audit form now work.
### v0.14.0 - 2026-12-10
You can now jump straight to the other work apps. Right-click the Backup
Audits mark at the top left (or press and hold it on a phone) and a short
list opens: Loadout, Maps, CRM, Watchtower, and Access for admins. Before,
you had to remember or bookmark each address. Apps you are not allowed to
open show greyed out and do nothing. A normal click on the mark works as
before. The same list now appears in Maps, CRM and the Access Portal.

### v0.13.0 - 2026-12-10
Moved the tool to its new home. It now lives at
<https://devriz.umbrellaautomation.com/backups/> instead of the old GitHub
Pages address. Nothing about how it works changed - same Google sign-in, same
data - only the web address. The old link is being retired.

### v0.12.0 - 2026-12-10
The dashboard table was feeling crammed. This is a density pass — no columns
were added or removed and the table still fits without sideways scrolling.
- Taller rows with more line spacing so wrapped tag and error cells no longer
  run into the row below.
- Quieter headers: sentence case instead of ALL CAPS (which also narrows the
  columns), with a single stronger line under the header row.
- Backup-solution tags get a little more breathing room, and numbers line up
  (tabular figures) so dates and counts read cleanly down a column.

### v0.11.0 - 2026-12-10
Two dashboard tweaks for working with a growing list.
- **Retired records are hidden by default.** Audits marked retired (dead or
  past clients) no longer clutter the active list. A **Show retired** toggle in
  the toolbar brings them back when you need them, and a **Retired** stat card
  shows how many there are. The fleet counts (audited servers, clients, etc.)
  now count active audits only.
- **Tag-click ordering.** Clicking a backup-solution tag already filters to it;
  now it also pulls that solution to the front of every row's tag cell, so the
  matching tags line up neatly down the column.

### v0.10.0 - 2026-12-10
Server passwords are now visible only to the owner. Before this, the password
for each audit sat on the audit record itself, where any signed-in Umbrella
admin could reveal it. Now each password lives in a separate, owner-only store
that Firestore refuses to anyone but `frank@umbrellaautomation.com` — real
access control, not just a hidden field.
- Passwords moved out of `/backup_audits` into a new `/backup_secrets`
  collection, locked to the owner by a Firestore rule. Existing passwords were
  migrated across and removed from the audit records.
- The **Password** field only appears — in the form and in the detail
  drawer — when the owner is signed in. Everyone else no longer sees it at all.
- The owner reveals a password on demand in the detail drawer; it's fetched
  only at that moment, never loaded with the rest of the audit.

### v0.9.1 - 2026-12-09
The wall board TV's account could have opened Backup Audits if the
onboarding default was ever turned on, even though the Access Portal shows
its switch as off and locked.
- The wall board account never opens Backup Audits now, in the app and in
  the rules. Nothing changes for anyone else.

### v0.9.0 - 2026-12-09
Backup Audits now follows the **Access Portal**, like Loadout and Maps, so
the owner decides who can open it instead of everyone on the domain. It
starts **off** for everyone except the owner and admins; turn it on per
person, or for everyone at once with the Onboarding default.
- Signing in adds you to the Access Portal's list if you are not on it yet,
  so an admin can find you and switch you on.
- When it is off for you, you see a short card that says so, with a Sign out
  button. No audit data loads.
- A switch flipped by an admin opens or closes the app right away, no reload.
- A paused account sees a "paused" card. After an admin uses **Sign out
  everywhere**, you are signed out and asked to sign in again.
- If the access check cannot reach the server, the app stays closed and asks
  you to check the connection and reload.

### v0.8.1 — 2026-11-23
Added **Veeam ClientId** and **Veeam JobId** fields (new columns in the audit
sheet). They're available in the column chooser and the detail drawer, marked
with the Veeam icon; not shown by default so the dashboard stays clean. Also
re-synced the live data from the updated Google Sheet (46 servers, 23 clients).

### v0.8.0 — 2026-06-15
- **Per-server audit history.** Each audit is its own dated record and is never
  overwritten. The detail drawer shows a **History** list of every past audit
  for that client + server (click any to view it), and a **"+ New audit"**
  button creates a fresh dated record pre-filled from the current one (the old
  audit is kept). A **"Latest per server"** toolbar toggle collapses the
  dashboard to each server's most recent audit, with the full history a click away.
- **Column presets.** Save the current columns (visibility + order + widths) as
  a named preset from the Columns menu; apply or delete presets. Stored on your
  profile, so they sync across devices.

### v0.7.0 — 2026-06-15
**Drag-to-resize columns**, like a spreadsheet: grab the right edge of any
column header and drag to widen/narrow it. Widths are saved to your profile
(cross-device). Double-click the edge to reset a column to automatic sizing.
(Resize is available in normal mode; the Reorder button still handles drag
reordering separately.)

### v0.6.1 — 2026-06-15
Fixed the detail-drawer Export menu showing as an empty white box: it was
anchored right and opened off the drawer's left edge, where the drawer's
overflow clipped the text. It now anchors left and opens within the drawer.

### v0.6.0 — 2026-06-15
- **"VM - N/A" / "Workstation - N/A" cells** now show a compact **VM / WS bubble**
  instead of the repeated text.
- **"Last backup" with a Veeam icon** (dropped the "(Veeam)" suffix). Column
  headers may now wrap to two lines so date columns stay narrow.
- **Click a backup-solution tag** (Veeam / Carbonite / Windows Server Backup …)
  to filter the dashboard to that solution; a chip shows the active filter,
  click it (or the tag again) to clear.
- **"Days since local backup"** turns amber when over 30 days, matching the
  WSB date rule.

### v0.5.0 — 2026-06-15
- **Clients editor** in Settings: rename a client or set its ID; the change
  applies to every audit for that client (and is logged to Activity).
- **30-day staleness highlight**: the WSB "Last local backup", the Veeam "Last
  backup", the rotation-disk copies, and the OMSA/iDRAC "Drive health last
  checked" date cells turn amber when older than 30 days.
- **Health highlight**: drive-state / OME-state / system-state cells turn red
  when the value reads as a problem (failure, non-critical, predicted, etc.)
  and green when healthy.
- **Windows icon** marks every Windows Server Backup / local column (the sheet's
  "LOCAL" section) in the table headers and detail drawer.
- (Last WSB backup was already a default column.)

### v0.4.1 — 2026-06-15
Columns now size to their content (auto layout): short columns like Client ID,
dates, and status shrink to fit, while wide columns (backup-solution tags, long
free text) are capped so their content wraps instead of stretching the table.
Still fits the width without a horizontal scrollbar.

### v0.4.0 — 2026-06-15
- **Reorder columns by drag-and-drop.** A "Reorder" button unlocks the table
  headers so you can drag them into the order you want; click "Done" to lock.
  The order saves to your profile. While locked, headers sort as before.
- Fixed the **light theme** not recoloring the top bar / active tab (they used
  hardcoded dark values; now themed).

### v0.3.0 — 2026-06-15
- **Per-audit export** from the detail drawer: branded **PDF** (Umbrella
  Automation logo), **Excel**, **CSV**, and a **screenshot** (PNG). Passwords
  are masked in the PDF/screenshot.
- **Column layout + theme now save to your profile** (`/backup_users/{uid}`),
  so they follow your account across devices (localStorage still paints first).
- **Colour-coded backup-solution tags** (Veeam Cloud, Veeam USB, Carbonite,
  Windows Server Backup, None).
- Imported the **Client ID** column from the sheet and turned it on by default.
- Disambiguated the backup dates: **"Last backup (Veeam)"** (Veeam Cloud) vs
  **"Last local backup [Disk 1]"** (Windows Server Backup) — both shown by
  default — matching the sheet's grouped headers.

### v0.2.1 — 2026-06-15
Dropped the spreadsheet-only "Focus / needs attention" data column. In its
place, every row has a checkbox in a leading column that **highlights the row**
(amber tint + left bar) when ticked — toggled inline without opening the record.
The "Highlighted only" filter and stat still work off the same flag.

### v0.2.0 — 2026-06-15
Spreadsheet round-trip and polish. Added Excel/CSV import, Excel/CSV export,
and a downloadable blank template (with a "How to fill" sheet) so the tool can
fully replace passing the `.xlsx` around — people can still work in Excel when
they want and load it back in. Added a light/dark theme toggle. Fixed the
dashboard's horizontal scrollbar (the table now wraps to fit any width).
Added a proper favicon set, an Open Graph share image, and theme-color meta.

### v0.1.0 — 2026-06-15
Initial release. Replaces the `Backup Audits.xlsx` "Data" sheet with a
collaborative web tool so any employee can submit audits and everyone sees a
live dashboard instead of passing a spreadsheet around. Built on Watchtower's
existing Google login so there's nothing new to authorize. Adds a
viewer-restricted Activity log and an end-of-day digest email — the two things
a shared spreadsheet couldn't do.
