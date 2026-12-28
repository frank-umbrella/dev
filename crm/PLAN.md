# Client CRM - one place for every client's information

Plan v0.1 - 2026-12-09 by Fable 5.2 (design pass with the owner).
Nothing here is built yet. Implementation is a later job, after a planning
pass on Opus that also reviews Hudu and IT Glue (section 11).
Open the clickable design preview next to this file: `design-preview.html`.
All data in the preview is made up.

`crm/` is a working folder name, not a decision. Like the other tools here it
gets a neutral address, no hub tile, `noindex, nofollow`.

## 1. Why

Client information lives in one Google Sheet per client on a shared drive,
all copies of the "Client Information (2026 Template)" sheet. Everyone with
the drive sees everything, passwords included, and nothing records who looked
at what. The CRM replaces those sheets with one site where access can be
limited per kind of information and every password reveal is logged.

## 2. What the template holds

Seven tabs, which become the record types:

| Template tab | In the CRM |
| --- | --- |
| Office Network Info | Client profile, computers, administrator accounts, employee accounts, wireless, network and ISP, mapped drives, applications and licence keys, support numbers |
| Office Devices | Printers, scanners and similar |
| Employee Contacts | The client's staff directory |
| Domain & Hosting | Registrar and hosting logins |
| Accounts | 365 accounts per person |
| Project Progress | Per-project task grid (section 9) |
| SheetData | Dropdown lists: connection type, account type, backup, contract type |

Secrets appear in about a dozen places: local PC passwords, LogMeIn access
codes, admin and staff account passwords, the Wi-Fi key, router and VPN
logins, device logins, mapped drive credentials, application keys, registrar
passwords, 365 passwords and the SentinelOne site token.

## 3. Sign-in

Reuse what Loadout and Maps already have:

- Google sign-in through Firebase, verified company-domain accounts only.
- The roster with roles, and paused accounts.
- The Access page: the CRM is one more app switch there.
- A worker that checks the sign-in token and the roster, as
  `loadout/worker/src/auth.js` does.

To confirm before building: 2-Step Verification is enforced for the whole
Workspace domain (the owner believes so).

## 4. Who sees what

Decided: every tech can open every client. What differs is which information
they can read.

- **Access groups, not levels.** A group is a named, coloured label, for
  example Green General, Blue Network, Orange Server admin, Red Cloud admin,
  Purple Domains and billing. Admins can add groups without a code change.
  Start with four or five.
- **Each record carries one group.** It defaults from its section and can be
  changed on a single record.
- **Each person holds a set of groups.** Job role only sets the starting set.
  A tech can be given some of what a manager has without being a manager.
  Admins hold every group.
- **Colour plus a short name,** never colour alone.
- **Locked records stay visible** by name, with details hidden.
- **Timed access.** A tech can request a locked record. An admin approves it
  for a set time (1 or 4 hours in the preview) or denies it. Decided default:
  approval opens only the record asked for, not the whole group. The preview
  opens the whole group; the build should not.
- **Admin grid:** people down the side, groups across the top, like the
  Access page.

Decided 2026-12-09: a new person starts with **no groups**. They can sign in
and see client names and the locked-record list, nothing else, until an
admin grants groups step by step. Job role suggests a starting set but grants
nothing on its own.

Starting group per section (a default, to adjust). Basic is new: the first
step a new tech is given.

| Group | Sections |
| --- | --- |
| Basic | Profile, contacts, support numbers |
| General | Computers, devices, Wi-Fi, staff accounts |
| Network | Router, access points, network and ISP |
| Server admin | Server and domain admin accounts, VPN, mapped drives, licence keys |
| Cloud admin | 365 global admin, backup credentials, SentinelOne token |
| Domains and billing | Registrar and hosting |

## 5. Passwords

- Masked by default. Not sent to the browser until Reveal or Copy.
- A revealed password hides again after about 10 seconds.
- Every reveal and copy is logged: who, which record, when.
- Stored encrypted, with the key held as a worker secret, outside the
  database.
- Served only through a worker. Firestore rules can hide whole records but
  not single fields, so secrets live in a store browsers cannot read at all.
- Editing a record never shows the current password. The edit field is empty
  and says "leave blank to keep".
- **Offboarding report:** everything a departing employee revealed, as the
  list of passwords to rotate.
- Client staff logins are kept, including their passwords.

## 6. 2FA details on every account

Recorded on each account, shown in the Accounts section, only as far as
known: status (on, on with SMS or voice, off, unknown), method, which app,
which device holds it, backup codes (a secret), and a last-checked date.

Decided: no separate 2FA report page.

## 7. Client page

Sections follow the template: Overview, Computers, Accounts, Network,
Devices, Contacts, Domains, Loadout, Projects.

- **Edit per section.** An Edit button turns one section into fields, with
  Save and Cancel. Saving stamps who edited and when. Locked rows stay
  locked. Still to add beyond the preview: add a row, delete a row.
- **Click to copy.** Outside edit mode, clicking a plain value (computer
  name, username, IP, phone, email) copies it. Not logged. Passwords keep
  their own logged Reveal and Copy.
- **Internal notes** at the bottom of Overview. Each note has an author, a
  time and an access group, and can be pinned. Staff can reply under a note,
  one level deep. Notes are staff-only and never shown to a client. Still to
  add: edit and delete.
- **Maps links.** A computer or device that is on Maps shows its building
  and floor as a link. Maps already has an address per client, building and
  floor. Highlighting the exact item needs a small addition to Maps.
- **Loadout tab.** Product for this client, read live from Loadout and never
  copied: a count per status, then one card per job with product, quantity,
  serial, status and where it is now.

| Shown in the CRM | Loadout state | Where it is |
| --- | --- | --- |
| On order | ordered | Supplier, with arrival date |
| Backordered | backordered | Supplier, no date |
| Dedicated | in stock, on a job | Shelf, with aisle and shelf |
| Pulled | staged | Staging area, with bay |
| Out for install | checked out | In a van, with the tech's name |
| Installed | installed | At the client |
| Returned | returned | Back on the shelf |

Checked 2026-12-09: Loadout has no internal client ID. Clients live in
`loadout_clients` (Firestore `watchtower-6fbe1`), keyed by a slug of the name
(`slug()` in loadout/index.html: "Smith & Co" becomes `smith-and-co`), with
name, notes, archived and portalContactId. Loadout's sheet importer and Maps'
`clientId` both use that same slug id. Renaming a client in Loadout keeps the
id.

So the match needs one link, not a new key in Loadout: each CRM client stores
its `loadoutClientId` (the slug), picked from a list of Loadout clients on the
CRM client page. Clients missing from Loadout simply have none. The CRM's own
internal client ID from the template stays the CRM's key.

## 8. Import and export

- **Import** each client's Google Sheet by its section headings, with a
  review screen before anything is saved. Older sheets will differ from the
  2026 template.
- **Export one client** as a runbook (one printable document, in reading
  order) or as a Google Sheet in the template layout, with extra tabs for
  notes, 2FA details and access groups.
- **Full export** of every client: one sheet per client plus an index, to a
  connected Google Drive folder or as a download, with an optional nightly
  run. Decided: off for everyone by default. Only the owner, signed in with
  the owner's own Google account, can switch it on for a specific admin. The
  owner can always run it. Switching it on or off is logged.
- **Rules for every export:** you can only export what you can read, and the
  export says how many records were left out. Including passwords is a choice
  each time and counts as revealing each one. Every export is logged.
- An exported file with passwords is outside the CRM's protection. The Drive
  folder must be restricted to owners.

## 9. Later

- **Project tracker.** Rows from the client's people or computers, steps as
  columns, an animated progress bar per project, and step sets saved as
  templates (email migration, workstation replacement).
- **Client portal.** Not planned, but do not rule it out in the data layout.

## 10. Look

Umbrella Light is the starting theme. The preview also has Umbrella Dark,
Midnight, Paper and Terminal.

## 11. Before the build

- Review Hudu and IT Glue for ideas worth taking: record history,
  expiration tracking for domains, certificates and warranties, linked
  records, one-time codes, secure one-time sharing links, password health,
  custom layouts.
- Done: 2-Step Verification is enforced on the domain (owner, 2026-12-09).
- Done: starting groups (section 4): no access by default, new Basic group.
- Done: how Loadout identifies clients (section 7).
- Name and folder: working name **CRM** at `devriz/crm` (owner, 2026-12-09).
  A final name comes later; candidates so far: Lowdown, Logbook, Lookup,
  Lockbox, Lineup.

Owner picked (2026-12-09): record history (stage 1), expiration tracking
(stage 6), password health (stage 3), related items (after stage 6). Not
picked: one-time share links, TOTP codes, custom layouts.

Hudu and IT Glue review (2026-12-09, from general product knowledge, not a
hands-on trial). Worth taking, in rough order of value:

1. **Expiration tracking.** One list of what runs out: domains, SSL
   certificates, warranties, licences, contracts, with a 30/60/90-day warning.
   Fits the Domains and Computers sections. Suggest stage 6.
2. **Record history.** Every save keeps the previous version, with who and
   when, and an admin can restore one. The plan already stamps edits; this
   keeps the old values too. Suggest stage 1, since it shapes the data.
3. **Related items.** Link records to each other (this switch serves these
   computers; this account belongs to this contact). Suggest later.
4. **Password health.** Flag passwords that are old, reused across clients,
   or short. Shown to admins only, never revealing the values. Stage 3.
5. **One-time share link.** Send one password to a client as a link that
   works once and expires. Needs care; suggest later, admin only.
6. **TOTP codes.** Store a 2FA seed and show the live 6-digit code. Covered
   by section 6's 2FA details; adding live codes raises the stakes on the
   worker. Suggest later and only if wanted.
7. **Custom layouts.** Admins add fields to a section without code. Skip for
   now; the template is fixed by design.

Not worth taking: client-facing portals, PSA/billing sync, AI summaries.

## 12. Build order

Each stage is usable on its own. Stages 1 and 2 run on made-up data.

1. Sign-in, client list and client pages, with no passwords.
2. Access groups and the admin grid.
3. Passwords through the worker, with reveal, copy and the log. Real client
   passwords first enter the system here.
4. Import from the Google Sheets.
5. Exports and the runbook.
6. Notes, Loadout and Maps links, then projects.

### Stage 1 status: v0.1.0 (2026-12-09)

Built: `crm/index.html`. Google sign-in on the company domain (verified
email), access read from the Loadout roster (`loadout_users/{uid}`, read
only, never written). Closed by default: open to admins, or to anyone whose
roster entry has `apps.crm: true`; paused accounts and people missing from
the roster are refused. Client list with search, client page with the
template's tabs, click to copy. Three made-up clients built into the page;
no password columns; Loadout and Projects tabs say which stage brings them.
`?demo=1` skips sign-in (`&role=admin`, `&off=1` to see the refused card).

Not yet: the Access page has no CRM switch, so only admins get in for
real until one is added there (stage 2). Real Google sign-in is untested;
only demo mode was checked in a browser. Record history was moved to stage 1
in section 11, but needs saved data, so it lands with the first stage that
writes to Firestore.

### Stage 2 status: v0.2.0 (2026-12-09)

LIVE 2026-12-09 at devriz.umbrellaautomation.com/crm/ (with Access Portal
0.4.1). Rules deployed from work/watchtower/firestore.rules (work commit
3bb5ec5). Demo-tested; real Google sign-in not yet tried by the owner.

- **Access page:** another thread's Access Portal 0.4.0 already added a CRM
  switch with `def: false` (off unless the person's own switch or the
  Onboarding default is on; a missing default reads as off). The CRM page
  and rules follow that. Access Portal 0.4.1 drops the CRM's "Not connected
  yet" tag, since the CRM now checks its switch.
- **Access groups.** Six starting groups (Basic, General, Network, Server
  admin, Cloud admin, Domains and billing) in `crm_groups`, written by the
  first admin to open the CRM. Admins add more (name plus one of eight
  colours). Who holds what is in `crm_members/{uid}` (`groups` list).
- **Locked rows.** Every section and row shows its group. A row the viewer
  can't read keeps its first column (the name) and says which group it needs.
  The profile locks as a whole. New people see names only.
- **Admin page "Access groups":** one row per person who has the CRM on,
  with a tick box per group. Laid out as wrapping rows, not a wide grid, so
  it never scrolls sideways as groups are added.
- **Rules:** `crm/crm.rules` is the source; the live copy is in
  `work/watchtower/firestore.rules` (the shared rules file for this project,
  in the work repo). Change both together. The CRM does not use `loadoutGateOk`, which treats a
  missing gate key as open.

Left for later: timed access requests (section 4), and the data being
made up (still built into the page).

### View as: v0.3.0 (2026-12-09)

The owner can't test as a second person, now or later. So admins get a
**View as** button beside each non-admin on the Access groups page. The CRM
then shows exactly what that person sees, under a "Previewing as" banner
with Stop preview. Only the display changes; the admin's own access, the
rules and the data are untouched. Opening Access groups ends the preview.
It checks the page, not the rules: the rules are proved by emulator tests
with made-up accounts, planned for stage 3.

### Look: v0.3.1 (2026-12-09)

Same family as Loadout, Maps and the Access Portal: light only (#f4f6f9
page, white top bar, one blue #1e6fd9), the app's line icon in blue before
its bold name, a small monospace version badge, and a favicon that is the
icon in white on a blue rounded square. The CRM's icon is an ID card
(`crm/favicon.svg`). Link preview `crm/og-image.png` (from `og-image.svg`,
rendered with headless Chrome at 1200x630) follows Loadout's layout.

### Stage 3 status: v0.4.0 (2026-12-11), built and tested, NOT deployed

- **crm-worker** (`crm/worker`, umbrella Cloudflare account): the only way a
  password is stored or read. AES-256-GCM with the worker secret `CRM_KEY`;
  each value is bound to its field, client and group, so one moved elsewhere
  in the database does not decrypt. Routes `/secrets/list`, `/secrets/reveal`,
  `/secrets/set`, from `APP_ORIGINS` only. Every call re-checks the token,
  the CRM switch, paused / signed out everywhere, and the record's group.
- **Logging first:** every reveal, copy, add, change and refused reveal goes
  to `crm_reveal_log` before the answer; if the log can't be written,
  nothing is revealed.
- **Who may set:** only an admin adds a password to an empty field or moves
  one to another group. Anyone else holding the record's group may only
  change its value; the group and label stay as stored.
- **Page:** Reveal (10 seconds), Copy (cleared from the clipboard after 30
  seconds if unchanged), Set/Change in a dialog. Admin **Reveal log**:
  everyone's newest 500, or one person's entries read from the server (up to
  5,000) = the offboarding list, with a notice if cut off.
- **Rules:** `crm_secrets` closed to every browser; `crm_reveal_log` admin
  read only, no writes. Committed in `crm.rules` and in
  work/watchtower/firestore.rules (local, not deployed).
- **Tests:** worker 7/7 (`npm test` in crm/worker); rules 288/288 in the
  emulator (`crm/rules-test/crm.test.mjs`); page checked in demo mode.
- **Security review** (Fable, 2026-12-11) fixed here: browser-chosen group on
  first save (high), offboarding list read only the newest 500 (high), id
  shape and client checks, write preconditions, raw errors to the browser,
  body size, refused reveals unlogged, clipboard left full, encryption bound
  to the id only.
- **Open from the review, not done:** (1) no rate limit or alert on bulk
  reveals; (2) the CRM shares devriz.umbrellaautomation.com with Loadout,
  Maps and Backups, so a script flaw in any of them could call the worker:
  move the CRM to its own subdomain and add a Content-Security-Policy;
  (3) any service-account key on the project can change roles or groups, so
  treat every one as CRM-grade. Decide these before real passwords go in.
  Decided 2026-12-11 (owner): (2) stays on devriz.umbrellaautomation.com for
  now; move to its own address much later, once the CRM is finished.

To deploy: set `FIREBASE_SERVICE_ACCOUNT` and `CRM_KEY` with
`wrangler secret put` (umbrella account), `wrangler deploy`, deploy the
rules, then set `WORKER_URL` in index.html and push.

### Reveal cap and security header (2026-12-11, owner said yes to both)

- **Reveal cap** (crm-worker 0.2.0): at most 30 reveals or copies per person
  in 10 minutes (`RATE_LIMIT`, `RATE_WINDOW_MIN` in wrangler.toml). Over it:
  refused, logged as "Hit the reveal limit", and the Reveal log shows a
  warning naming the person. An email to the owner goes out once per window
  if `RESEND_API_KEY`, `ALERT_TO` and `SENDER_FROM` are set; both existing
  Resend senders are personal domains, so the sender is chosen at deploy.
  Counters live in `crm_rate`, closed to every browser.
- **Security header** (Content-Security-Policy, in index.html): only this
  site's own script and Google's sign-in code may run, and the page may only
  talk to Google and crm-worker. The page script moved to `crm/app.js` so
  inline scripts can be refused. The sign-in popup itself is untested until
  the first live sign-in.
- Tests: worker 8/8, rules 336/336.
- Still open: service-account keys on the project can change roles and
  groups; treat each as carefully as the passwords.

### Deploy (2026-12-11)

- crm-worker 0.2.0 deployed: https://crm-worker.umbrelladev.workers.dev
  (umbrella account). Secrets set: `FIREBASE_SERVICE_ACCOUNT` (service
  account `crm-worker@watchtower-6fbe1`, role Cloud Datastore User, key file
  `T:\.google-tokens\crm-worker.json`) and `CRM_KEY` (backup at
  `T:\.cloudflare-tokens\crm-worker-CRM_KEY.txt`; keep an offline copy too).
- Smoke test: health OK; other origin 403; no sign-in 401.
- Page connected (`WORKER_URL` in app.js).
- Rules deploy waits on the owner's Firebase re-login.
### App switcher: v0.4.0 (2026-12-10)

Getting from the CRM to another work app meant knowing its address. Now
right-clicking the CRM mark at the top left (or pressing and holding it on
a phone, or the down arrow when the mark has focus) opens a short list of
the work apps: Loadout, Maps, CRM, Backup Audits, Watchtower, and Access for
admins. Apps the person cannot open are greyed out and have no link. A
plain click on the mark still does nothing, as before. The list and its
look live in one shared file, `/switcher.js`; the CRM hands it the roster
entry and the Onboarding default it already watches. Demo shows it too:
`?demo=1&role=admin` and `?demo=1` (a tech, CRM switched on). Details in
Loadout PLAN section 39.

### Numbering note: passwords ship as v0.5.0 (2026-12-11)

Another thread shipped the app switcher as CRM 0.4.0 on 2026-12-10 while
stage 3 was being built. The stage 3 notes above say "v0.4.0"; the release
that carries passwords, the reveal cap and the security header is v0.5.0
and includes the switcher (moved into `app.js`). Access Portal 0.7.0 added
"Read only" (`ro_crm`) beside the CRM switch; the CRM does not enforce read
only yet, so a read-only person can still reveal, copy and change. Decide
what read only should mean in the CRM before relying on it.

### Stage 4 status: started 2026-12-11, nothing built yet

Checked before building: the live page (v0.5.0) still shows three made-up
clients written into `app.js`. No client is saved anywhere, the page has no
Edit, and a password is filed under its row's position on the page, which
breaks as soon as rows are added or reordered. An import has nowhere to put
what it reads. So stage 4 is three steps, each one a release:

- **4a. Saved clients.** Clients and their rows saved in the database, one
  access group per row, a name-only list so locked rows still show by name,
  Edit per section with add and delete a row, and record history. Needs new
  database rules (tested in the emulator, deployed only with the owner's yes).
- **4b. Passwords filed under the saved row,** not its position. A change to
  crm-worker, so it gets its own tests and a security review. Passwords
  already stored against the made-up clients are test data and are not moved.
- **4c. The import.** Read one client's sheet, match its section headings,
  show a review screen, save only on Confirm. Passwords go in through the
  worker and are logged as added.

Waiting on the owner:

1. A blank copy of the "Client Information (2026 Template)" as an Excel file.
   The headings in this plan are a summary; the reader needs the real ones.
2. How a sheet gets in: choose a downloaded Excel file (suggested: nothing new
   to connect, and the file is read in the browser) or connect Google Drive.
3. Whether the import also brings the passwords in, or leaves them to be
   typed in afterwards.

Work is on the local branch `crm-import` (folder
`T:\ClaudeCodeRepo\.worktrees\crm-import`), cut from main at Maps 0.22.0.

### Stage 4a status: v0.6.0 (2026-12-11), built, NOT deployed, NOT pushed

What changed and why:

- **Clients are saved now.** Before, the three clients were written into the
  page and nothing could change. Now each client is a record in the
  database. Admins add a client (name, plus its Loadout ID if it has one),
  rename it, and archive it. Archived clients drop out of the list; admins
  can tick "Show archived" to see them. Nothing is ever deleted.
- **Every row is saved on its own,** with one access group each. A row
  someone cannot open still shows by its name, as before. This needed a
  separate name-only list, because the database can hide a whole record
  but not part of one.
- **Edit per section.** Edit turns a section into fields. Save writes it and
  stamps who and when ("Edited by ..." on the card). Cancel drops the
  changes. Add row is there for anyone who holds a group. Only admins can
  delete a row or move it to another group. Locked rows stay locked and
  Edit never touches them. Leaving a section with unsaved changes asks
  first. Nothing can be saved while an admin is using View as.
- **History.** Every save keeps the version it replaced, with who and when.
  Admins open History on a row to see each version and what changed, and
  can restore one. A restore is saved as a new version, so nothing is lost.
  Deleted rows can be brought back from "Deleted rows" on each section.
- **The live CRM starts empty.** The made-up clients only appear in demo
  mode (`?demo=1`), where everything can be edited but nothing is saved.
- **Passwords on saved rows wait for 4b.** The password service only
  accepts the old way of naming a field (by its position on the page). It
  needs a change before it can file a password under a saved row. Until
  then, live password cells say "Passwords for saved rows come in the next
  update". Demo mode already works the new way.
- **Wide tables fold sooner.** A table now turns into stacked cards when
  its own box is narrow, not only on a phone, so columns are never cut off
  next to the client list.

What was tested:

- Database rules, in the emulator: 891 checks, all passed. They cover
  admins, people holding a group, people without it, the CRM switched off,
  paused, signed out everywhere, and outside the company. They also check
  that a row, its name and its history entry can only be saved together
  and must agree, that history can never be edited or deleted, and that a
  password value can never be saved as a plain field.
- The exact reads the page makes are allowed: admins read a client's rows
  directly; everyone else reads the name list, then one read per group
  they hold. A read without the group is refused to a non-admin.
- The page, in demo mode, at desktop width and 375 pixels wide: edit, save,
  add, delete, restore, history, add and archive a client, the "unsaved
  changes" question, and View as.

What is not done:

- Not deployed and not pushed. The new rules must be pasted into
  work/watchtower/firestore.rules and deployed, with the owner's yes, before
  the page can save anything for real.
- Real sign-in with real saving has not been tried. Only demo mode was
  checked in a browser.
- Each row is saved separately. If a save of several rows fails halfway,
  the rows already saved stay saved and the page says how many.
- Two people editing the same section: the page warns before saving over
  someone else's newer change. Their version stays in History.
- A restored deleted row goes to the end of its section.
- Read only (`ro_crm`) is still not enforced.
- Stage 4b (passwords under saved rows, a crm-worker change) and 4c (the
  import) are next.

### Stage 4b status: worker 0.3.0, page v0.7.0 (2026-12-15), built, NOT deployed, NOT pushed

What changed and why:

- **Passwords are filed under their saved row.** Before, a password was
  filed under its place on the page, so adding or moving a row would have
  pointed it at the wrong line. Now each password is named after its
  client, its row and its column (for example the row's Password column).
- **The row decides who can see it.** On every list, reveal, copy and
  change, crm-worker reads the saved row itself. The row must exist, belong
  to that client, and the column must be a password column of that section.
  The person must hold the row's access group as it is at that moment.
  What the browser says about the group or the label is ignored.
- **Anyone holding the row's group can add a password,** not only admins.
  They could already edit the row itself, so this matches.
- **Moving a row to another group moves its passwords too.** The new group
  can read them and the old group cannot. Nothing is re-encrypted. Only
  admins can move a row.
- **Deleted rows keep their passwords, unused.** Nobody can open them while
  the row is deleted. If an admin restores the row from Deleted rows, its
  passwords come back. The delete question on Save now says so.
- **A gap closed while building.** The database rules let anyone with a
  group add a row with any unused name, including the name of a deleted
  row. Without a check, someone could add a row under a deleted row's name,
  in a group they hold, and read its old passwords. crm-worker now spots a
  row that was added again after its password was saved and is in a
  different group. Only an admin can open that password until an admin sets
  it again. The page shows "Needs an admin" there.
- **The Reveal log names fields the same way as before,** for example
  "Domain administrator: Password". crm-worker builds the name from the
  row, not from the page. Refused changes are now logged too, not only
  refused reveals.
- **Old test passwords are refused.** Passwords saved by place on the page
  belong to made-up clients. They are left in the database, untouched, and
  no route will open them.
- **The page talks to crm-worker again** in live mode: Not set, or hidden
  with Reveal (10 seconds), Copy (cleared from the clipboard after 30
  seconds if unchanged) and Change. The same buttons show inside Edit.
  View as still turns them all off. Demo mode follows the same rules.

What was tested:

- crm-worker, 18 test groups, all passed (`npm test` in crm/worker, no
  network). They cover admins and group holders adding, revealing, copying
  and changing; people without the group refused on each, and each refusal
  logged; a missing row; a row of another client; a column that is not a
  password; badly formed names, including the old ones; a group sent by the
  browser being ignored; a row moved to another group; a stored password
  copied onto another field failing to open; a deleted row restored; a
  deleted row added again by someone else; the reveal limit; and nothing
  revealed when the log cannot be written.
- The page in demo mode, as an admin and as a tech, at desktop width and
  375 pixels wide: set, reveal, copy, change, a locked row, Edit, the
  delete question, restore with the password coming back, and View as. No
  console errors and no sideways scrolling.

What is not done:

- Not deployed and not pushed. Real sign-in with the real crm-worker has
  not been tried.
- One database rule was added in review (2026-12-16) as a second guard for
  the gap above: only an admin may add a row under an ID that still has a
  stored password. So the worker and the rules each refuse it on their own.
  Rules tests: 893 checks, all passed. It deploys with the 4a rules.
- A client ID or row ID that starts or ends with an underscore cannot hold
  passwords. Neither the page nor the import makes such IDs.
- Read only (`ro_crm`) is still not enforced.

Deploy order, each step only with the owner's yes:

1. crm-worker 0.3.0: `wrangler deploy` in crm/worker on the umbrella
   account. The secrets stay as they are.
2. The 4a rules: paste into work/watchtower/firestore.rules and deploy.
3. The page (v0.7.0): push.

### Go-live: v0.7.0 (2026-12-16)

Stages 4a and 4b went live together, in this order: crm-worker 0.3.0
deployed, the database rules deployed (the CRM block of
work/watchtower/firestore.rules now matches `crm.rules`), then the page
pushed. The "NOT deployed, NOT pushed" notes in the two status sections
above describe the day each was built.

What this means on the live site: the client list starts empty, because the
made-up clients now exist only in demo mode. An admin adds clients with Add
client until the import (4c) is built. The test passwords saved against the
made-up clients are still stored but cannot be reached.

Not yet tried on the live site: a real sign-in, saving a client, and setting
or revealing a password.

### v0.8.0 status (2026-12-27), live since 2026-12-28 with v0.10.0

Page v0.8.0 and crm-worker 0.4.0.

What changed and why:

- **Read only is real now.** The Access page has offered Read only for the
  CRM since 0.7.0, but it worked like full access. A read-only person can
  look around, and can still reveal and copy passwords for the groups they
  hold. Those are logged and capped as before. They cannot change anything.
  The database rules refuse every row, name and history they try to write,
  crm-worker refuses to set a password (and logs the try), and the page has
  no Edit, Add row, Set or Change for them. A banner across the top says so.
- **Who is read only.** Admins never are. A person's own CRM setting on the
  Access page counts first. Without one, the default for everyone counts. A
  leftover read-only mark without an on or off setting is ignored.
- **It applies at once.** If someone is typing when their access changes,
  what they typed stays on screen, with a note that it is not saved. If full
  access comes back, they can save it. If the CRM is switched off for them
  instead, the text is gone and the page says so.
- **View as** shows the read-only level of the person viewed. Access groups
  marks read-only people.
- **Full 2FA details on accounts** (section 6). Both account sections now
  also record the device and the date last checked. Status is a choice of
  On, On with SMS or voice, Off, or Unknown. Older wording still shows and
  stays as it is until someone picks a new choice.
- **Backup codes are treated like a password.** They are kept only by
  crm-worker, encrypted, with their own Reveal, Copy, Set and log entries.
  They can be several lines long.
- **The deleted row guard covers backup codes too.** Only an admin may add a
  row under an ID that still has a stored password or stored backup codes.
- **The account tables did not get wider.** Method, device, last checked and
  backup codes sit on a second line under each row.
- **Client profile:** a last tile left alone on its row now fills the row.

What was tested:

- crm-worker: 23 test groups, all passed.
- Database rules in the emulator: 1231 checks, all passed. They cover 15
  mixes of own setting, default and role, and try every kind of write in
  each one.
- The page in demo mode, as an admin, a tech and a read-only tech, and with
  View as, at 1280 and 375 pixels wide. No console errors and no sideways
  scrolling. `?demo=1&ro=1` shows read only. The people list in demo mode
  has a made-up read-only person for View as.
- Access changing while someone types, using the live code with stand-ins
  for Google sign-in, the database and crm-worker.

What is not done:

- Not deployed and not pushed. Nothing here has been tried with a real
  sign-in, the real database or the real crm-worker.
- Not tried on a real phone, or in Firefox or Safari.
- The import (4c) still waits on the owner's template file and answers. When
  it is built, it must turn dates into YYYY-MM-DD and match the 2FA choices.

Deploy order, each step only with the owner's yes:

1. crm-worker 0.4.0: `wrangler deploy` in crm/worker on the umbrella
   account. The secrets stay as they are. The live page keeps working.
2. The rules: replace the CRM block in work/watchtower/firestore.rules with
   `crm.rules` and deploy. This must come before the page, or saving an
   account with a device or a date is refused.
3. The page (v0.8.0): push. In the same push, drop `ro: false` from the crm
   entry of APPS in `access/index.html`, so the Access page stops saying
   that Read only works like full access.
4. Ask everyone to reload the CRM. A v0.7.0 page left open does not know the
   new columns, and saving an account row from it would clear them. The old
   values would still be in History.

### Stage 4c status: v0.9.0 (2026-12-27), live since 2026-12-28 with v0.10.0

Page v0.9.0. No worker change and no rules change. It is built on the
v0.8.0 page, so the v0.8.0 worker and rules go out first.

What: an admin can turn one client's Google Sheet, downloaded as .xlsx, into
rows here. There is an "Import from Excel" button near Add client and one on
each client's page. Why: typing seven tabs per client by hand is slow and
invites mistakes.

How it works:

- `crm/xlsx.js` reads the file in the browser. It has limits on size,
  unpacked size, sheets, rows and columns, and never runs a formula.
- `crm/import.js` finds the sections by their headings and matches the
  columns. All heading and column names it knows are in ONE table at the top,
  called TABLE. Add new names there and nowhere else.
- `crm/import-ui.js` shows the review page and saves. Nothing is saved before
  the Save button. Every filled cell that found no place is listed with its
  sheet and cell.
- Rows are only added. A row whose name is already saved is left out unless
  you tick it. The saved profile is filled in only where it is empty.
- Passwords stay in memory and show only as "Password found". Each one goes
  to crm-worker after its row is saved, one at a time, and is logged there.
- If saving stops partway, Save again sends only the rest. No row is added
  twice.
- Mapped drives, applications and licence keys, support numbers and Project
  Progress are listed as not imported yet. The CRM has no place for them.

What was tested:

- 28 node tests: `node --test crm/import-test/import.test.mjs`. They cover
  odd layouts, damaged and oversized files, dates, leading zeros and that a
  recognised password never shows outside the password list.
  `node crm/import-test/make-files.mjs <folder>` writes made-up test files.
- The demo page at desktop width and at 375px: a new client, an existing
  client with rows already there, cancel, a failure partway and a second try,
  refused passwords and a second try, and no button for techs, read only
  people or View as. Add `&failrow=5` or `&failpw=all` to the demo address
  to see the failures.

What is not done:

- NOT tried on a real sheet. The template file was not there, so the headings
  come from this plan. Expect to add names to TABLE after the first real one.
- Not tried with a real sign-in, the real database or the real crm-worker.
- A password with no password heading near it cannot be recognised. It shows
  as plain text under "Not imported". Comments and pictures are not read.
- Dates written as text are read as month, day, year.
- Not tried on a real phone, or in Firefox or Safari.

Added in review (2026-12-27): imported rows start in the access group section 4
gives them, not just their section's usual one. VPN and server rows start in
Server admin, 365 global admin, backup and SentinelOne accounts in Cloud admin,
and Wi-Fi in General. Before this, an imported VPN password would have been open
to everyone holding Network. The group can still be changed on the review page.

### v0.10.0 status (2026-12-27), live since 2026-12-28

Page v0.10.0 and crm-worker 0.5.0. New rules too. Built on the same branch as
v0.8.0 and v0.9.0, so all three go live together.

What was built:

- **Three missing sections.** Mapped drives (Network tab, Server admin),
  Applications and licences (a new Applications tab, Server admin) and Support
  numbers (Contacts tab, Basic). The template has them, so the import now
  brings them in. Only Project Progress still has no place. A licence key is
  stored like a password, under the same column key `pw`, because a third key
  would go over the lookup limit in the rules.
- **Timed access to one record** (section 4). Someone without a record's group
  presses Request access and says why. Admins see a count beside Access
  requests, and approve for 1 or 4 hours or deny, with a note if they like.
  Approval opens that one record for reading, Reveal and Copy. It never allows
  changing anything. The record locks again by itself, or when an admin
  presses End now. Every request, answer and early end is kept.
- **Password health**, admins only. It lists passwords that are over 12 months
  old, under 12 characters, or stored in more than one field or client. No
  password is opened to make the list. Each viewing is in the Reveal log.

How timed access is kept tight:

- `crm_requests` holds each request, numbered per person and record. The next
  number can only be used once the one before is decided, so there is never
  more than one waiting. Requests are never deleted.
- `crm_grants` holds what is open now. A grant is written in the same step as
  the approval and must match it. The rules check the time by the server's
  clock and allow 4 hours at most.
- An admin cannot decide a request they made themselves.
- A grant stops counting when the record moves to another group or client.
  crm-worker also refuses it when the record was deleted and added again.
- Paused, signed out everywhere, or CRM switched off beats a grant.
- A reveal through a grant is marked "Timed access" in the Reveal log and
  counts toward the reveal limit.

How password health works:

- When a password is set, crm-worker stores two marks beside it: whether it is
  short, and a keyed fingerprint. The key for the fingerprint is derived from
  `CRM_KEY` and used for nothing else. Neither mark ever leaves the worker.
- Backup codes and licence keys are checked for age only.
- Passwords saved before worker 0.5.0 have no marks. They show as "Not checked
  until it is next changed".
- One check reads up to 20,000 stored passwords. Past that the page says the
  list is not complete.

What was tested:

- crm-worker: 35 tests (`npm test` in crm/worker).
- Import: 31 tests (`node --test crm/import-test/import.test.mjs`). One of them
  checks that the page, the worker, the rules and the importer name the same
  sections and columns.
- Rules: 1446 checks in the emulator, 0 failed. With seven of the new checks
  taken out on purpose, 18 of them failed, so the tests do notice.
- The demo page at desktop width, 900px and 375px, as admin, tech, read only,
  new hire and View as. The demo now has a Play as switch, so one person can
  ask and another can approve. Add `&grantsecs=20` to the demo address to watch
  a record lock itself again.

What is not done:

- Not tried with a real sign-in, the real database or the real crm-worker.
  Asking, approving, denying, ending and running out were tried with the live
  page code against the Firestore emulator and these rules, with a stand-in
  for the sign-in and for crm-worker.
- Not tried on a real phone, or in Firefox or Safari.
- Nobody is emailed about a request. An admin sees the count when the CRM is
  open.
- A record that is open on screen is locked by the page when the time is up.
  Someone who has already read it has read it.
- The list of an admin's decided requests shows the newest 500.

Deploy order for everything since v0.7.0 (v0.8.0, v0.9.0 and v0.10.0), each
step only with the owner's yes. It replaces the order in the v0.8.0 notes:

1. crm-worker 0.5.0 (`wrangler deploy` in crm/worker, umbrella account). It
   works with the old rules and the old page.
2. The rules: `crm.rules` in place of the CRM block in the work repo's
   Firestore rules, then deploy them.
3. The page, together with `ro: false` dropped from crm in access/index.html so
   the Access page stops saying that Read only works like full access.
4. Ask everyone to reload the CRM, for the reason given in the v0.8.0 notes.

Do not put the page out before the rules: requests would be refused and the
three new sections could not be saved.

Go-live (2026-12-28, owner's yes): crm-worker 0.5.0, then the rules, then this
page with Access Portal 0.8.2, which no longer says read only is not connected
for the CRM. "Not deployed" lines in the 0.8.0 to 0.10.0 sections above describe
the time before that. The rules were built from the live copy plus this block, so a Watchtower
change that was still waiting for its own go-live stayed out.
