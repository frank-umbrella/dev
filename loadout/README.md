# loadout

Loadout is the shop's inventory tool: what is on each shelf, how many feet are
left in each wire box, who has each expensive unit, and the jobs whose pull
sheets turn an accepted Portal proposal into product laid out in the staging
area, a van load, and a confirmed delivery. Since 0.8.0 it opens on the jobs the shop does (pick up,
deliver, return, pull, receive, audit) rather than on data types. Phone first for the
warehouse, desktop for the office. Internal: no hub tile, no links from other
pages, `noindex, nofollow`, and the shared Watchtower sign-in
(`@umbrellaautomation.com` Google accounts only). The plan is `PLAN.md`; the
chosen look is direction B, Ledger, in `design-preview.html`.

Sign-ups note (0.20.2): once a day per device, after someone signs in with a work account, Loadout tells the owner's private sign-ups dashboard (`pawprints-worker`, `/signupwatch/seen`) that this account was seen on Loadout. It sends only the site name and the project id, with the person's sign-in token as proof of who they are. It runs in the background: if it fails or never answers, sign-in, the access check and the app carry on as normal and nothing is shown. It is not sent in demo mode, in emulator mode, or when the phone is offline.

Current version: **0.32.0**.

**Wire is hidden for now** (0.29.0). Phase 1 of the rollout is devices only, so
wire sold by the foot and its boxes stay out of every screen until an admin or
manager ticks Office, Settings, "Track wire and cable boxes"
(`loadout_settings/general.trackWire`; missing means off). Nothing is deleted.
Everything below about wire, boxes, cuts and readings describes Loadout with
that setting on. In the demo, `?demo=1` has it off and `&wire=1` turns it on.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app: markup, styles, and script in one file. |
| `qr.js` | Vendored QR encoder (qrcode-generator 1.4.4, MIT, by Kazuhiko Arase), loaded locally so labels never depend on a CDN. |
| `favicon.svg`, `icon-192.png`, `icon-512.png` | The hard-case mark. The PNGs are rendered from the SVG. |
| `manifest.json` | Add to Home Screen: standalone, named Loadout, opens on Home (`start_url` `./#home`). |
| `sw.js` | Service worker: keeps the app shell, the zxing barcode fallback, and the Firebase modules on the device so Loadout opens with no signal. The cache name carries the version. Since 0.26.1 the shell's own files are always checked with the server (never taken from the browser's cache) before they are stored. |
| `og-image.svg`, `og-image.png` | Link preview card in the house style. |
| `PLAN.md`, `design-preview.html`, `storyboard.html` | Plan, design switcher, and the owner's storyboard. The storyboard opens on In pictures (a nine-panel comic, the flow chart, and a sheet per role), then Overview, Test drive, Storyboard (26 sketches in the comic's order), SOP, and Tech spec; `?tab=`, `?print=1`, `?all=1`, and `?sheet=<role>` pick what it shows and prints. |
| `simple-preview.html` | The 0.8.0 Simple mode switcher (PLAN 18): option A, three doors, and the word Pull sheet, as approved. |
| `samples/` | Real data for testing the importer. Git-ignored; never commit it. |
| `catalog/` | Reference product lists, `ubiquiti.json` and `hp-printers.json` (0.21.0): brand, model, part number, UPC, and ASIN, each with the pages they came from. Office, Product catalog loads them through the same review as any file. |
| `maps/index.html` | Loadout Maps (beta, its own version, 0.2.0): where each product was installed, on the client's floor plan. One file like the app; see Maps (beta) below and PLAN section 35. |

## Using it

Words (0.8.0, PLAN 18): a **Job** is what was called a ticket (same number,
same record); its lines are the **Pull sheet**. A job goes **Pull** (shelf to
the staging area), **Stage** (laid out in the staging area), **Pick up** (out
of the staging area into a person's van), **Deliver** (confirmed at the
client's site). The **staging area** (0.13.0, PLAN 32.1) is where pulled
product waits; in the shop it is the Tech area, one area shared by every job.
It is a location of kind Staging area (stored as `bay`). The four places
product can be are Shelf, Staging area, Van, and Client. **Inventory** (called Shelf before 0.30.0) is what were Stock and
Units; **Office** is what were More and the Console; **Audit** is counting a
shelf. A carrier's box at the shop has **Arrived** (since 0.9.0); Deliver and
Delivered only ever mean the client's site. The tab bar on the phone and the nav on the desktop are the same five:
Home, Jobs, Scan (the raised button), Inventory, Office. Since 0.10.0 (PLAN 22.2)
the last one reads **More** for a tech, whose sections there are Labels,
Movements, This phone, and About; its heading, crumbs, and every message that
names it follow the role, and the address stays `#office/...` for everyone.

**Who is signed in** (0.10.0, PLAN 24) sits at the right of the header: the
sync pill with the person's name beside it, and the role under them in grey
(Admin, Warehouse, Tech, Accounting). On a phone the name moves into the
sheet and the block is the pill with the role under it. The whole block is
one 44 px button that opens the **Account** sheet: name, email, role, one
sentence on what that role can do, and **Sign out** (Leave the demo in demo
mode). Sign out is no longer a bare button in the header, so a stray tap
cannot end a session in the middle of a pull. The footer shows the version
only. The Loadout mark and name at the top left are one link to your Home
(`#home`, so a middle-click or the keyboard work as on any link; 44 px tall
on a phone): accounting lands on Office, Reports as before, the demo keeps
its address, and on Home already it scrolls back to the top.

- **Home**: six colored doors for warehouse and admin, in two groups (0.32.0),
  each with a short name, where the product moves, and one line that leads
  with how much waits behind it. **Field**, first because it is used most:
  **Pick up** (dark slate, "3 jobs waiting"), **Deliver** (green, "2 in vans,
  1 in the staging area") and **Return** (plum, "4 jobs delivered this
  month"). **Warehouse**: **Pull** (amber, "1 job to pull, 2 not requested
  yet, 1 waiting for approval, 1 on order", the last three counting short
  lines), **Receive** (slate grey, "2 arrived, 3 on the way") and **Audit**
  (blue, "5 shelves due", never audited or over 60 days). The group headings
  show only when a person has doors in both. The count is the length of the list the
  door opens; a door with nothing behind it reads in grey (Nothing staged,
  Nothing to deliver, Nothing to pull, Nothing on the way, All shelves audited). Hovering a door
  shows when to use it. Under them, every open job as a card with one progress
  line that names only the steps above zero ("Pulled 2 of 9, Staged 2";
  "Pulled 3 of 3, Picked up 2, Staged 1"; "Delivered 2 of 2" when it is done)
  and one button, its next step: Start pulling (nothing pulled yet), Keep
  pulling, Pick up, Confirm delivery, or Close job. Admins also get New job and a Week link there. A tech's Home is **Out
  with me** (picked-up lines by job with Confirm delivery and **Bring back**,
  then the units checked out to them, each with its job and since when) and
  the Pick up, Deliver and Return doors, with the same counts. Accounting lands on Office, Reports; the board account on the wall
  board. A door's color runs as a thin band along the top of its screens
  (the job page and the Pull screen take the Pull amber) and nowhere else.
  Each door's list (`#pull`, `#pickup`, `#deliver`, `#receive`, `#audit`)
  starts with a **Home** link above its heading (0.11.1, PLAN 28.1: a
  chevron and the word, 44 px on a phone), since the home-screen app has no
  browser Back; one level in, the crumb's first part leads back to the list
  ("Pull / Job 1042", "All locations").
- **Pull** (0.9.0): the jobs a shelf can feed now, soonest install
  first, then a quiet **Waiting on orders** group for jobs whose lines only
  an order can cover. A card opens the job's **Pull screen** (`#pull/<jobId>`),
  the same shape as Pick up and Deliver: client, job, staging area, install
  date, Open the job, and the progress line; then the lines grouped by the
  shelf to pull from, in the board's pick order. Each line is the product
  (with the wire box label for a box), how much is needed from that shelf,
  and one button, "Pull 4", which opens the pull sheet with that shelf and
  quantity filled in. A line split across two shelves shows under each with
  its share. **Waiting on orders** lists what the shelves cannot cover, each
  line marked **Not requested yet**, **Waiting for approval** (on an order
  request not approved yet), or **On order** (approved or ordered; an
  approved request not marked ordered yet reads "Approved, not ordered
  yet"), the same three states and counts as the door; warehouse and admin
  get **Request what is short** there. **In the staging area** lists the
  pulled lines, ticked. With
  nothing left on a shelf the screen says "Everything on the shelf is
  pulled." with a Pick up button. The full job page stays as it was for the
  office.
- **Receive** (0.9.0, warehouse and admin): boxes coming to the
  shop, arrived first ("Arrived, not received", the box is in the building),
  then on the way with the expected date. Each card has the vendor, the PO,
  the carrier and tracking link, each line with where it goes (the job's
  staging area when the line serves a job, else the product's own shelf), and **Receive**.
  A product worth its own QR (cost at or above the QR threshold) asks for
  each unit's serial number or MAC address on the receive sheet, the same
  two fields and MAC check as Receive and Serialize in Inventory. Office, Orders
  and tracking keeps its Tracking tab with every package.
- **Pick up**: the jobs with product in the staging area. On a job, every
  staged line is ticked; untick what stays and press **Pick up**. One
  `pickup` movement per line, serialized units check out to you (the check-out
  Deliver used to write), counted stock leaves the staging area, and the job and lines
  carry who picked up and when.
- **Deliver**: picked-up jobs first, then jobs still in the
  staging area (the warehouse delivering straight from it), newest install
  date first. On a job every line in a van or the staging area is ticked; **Delivered to site** writes
  the deliver movements for the ticked lines in one batch and stamps who and
  when on the job. An unticked line stays where it is, with an optional note
  ("Left in the van") on the line. The done box says who confirmed it and when.
- **Bring back** (0.9.0): on Out with me and on the Deliver
  screen when a line is in a van. For a postponed job or a line that is not
  needed. Since 0.13.0 (PLAN 32.2) the sheet has the same **Scan or type a
  code** field as Pull from stock, with **Use the camera** (the camera
  scanner New job uses): scan a unit's QR to tick that unit, type the count
  for a product with no QR (scanning its UPC adds one), and warehouse and
  admin can scan a shelf label to send it there. Nothing is ticked to start;
  a code that is not in the van on this job says so and changes nothing, and
  scanning twice is harmless. Picking from the list stays as the fallback
  with no camera. Where it goes: the job's staging area, preselected (a tech
  brings back there only); warehouse and admin can also pick a shelf. Per
  line it lowers what is picked up by what came back, puts the count back on
  that location, writes one `move` movement ("Brought back from the van, job
  #1058") naming the units, checks those units in there (staged in the
  staging area, or in stock with the job cleared on a shelf, where the line
  then needs pulling again), and stamps who and when on the line. What is
  not ticked stays in the van. A done box lists what came back and where.
- **Audit**: every location (shelves, staging areas, vans, vehicles) with
  "Last audited Nov 2" or "Never audited", the longest since an audit first;
  over 60 days reads amber. On a location: each product with stock there, the
  expected number faint, a number field with - and + and **Matches**; each
  serialized unit with Here and Not here; each wire box with its last reading
  and a Mark now field. **Finish audit** writes one `adjust` movement (note
  "Audit") per corrected product, a `note` movement for a unit not found
  (its status does not change; Inventory shows "Not found at last audit" for the
  admin to decide), a reading for each box with a new mark, and
  `lastAuditedAt` on the location, then toasts "2 corrected, 9 matched".
  Warehouse and admin audit; offline it saves on the device like any change.
- **Jobs** (was Tickets): jobs grouped by status, with a
  search (job number, client, job name, proposal, or staging area; `/` jumps to it),
  filters for status, client, install date, items to order, and backorders,
  and an Install column that sorts, a Progress strip, and one next-step
  button per job. **New job** (rebuilt in 0.10.0, PLAN 22.1) says what a job
  is in one sentence, then offers two large choices. **Make the list
  yourself** (first and picked for the warehouse) is three short steps with
  "Step 2 of 3" above each: *Who it is for* (the client, picked or typed as
  New client, the job name, "Service call, lobby TV" for example, and an
  optional staging area and install date), *The list* (one search over the shelf list
  with a **Scan** button beside it; tap a result to add it, a minus and plus
  stepper of 44 px sets how many, in feet for wire; each line says what the
  shelf holds: "12 on the shelf", "Only 2 on the shelf, 4 will be short", or
  "Not on the shelf, will need ordering"; **Not on the list? Type it** adds a
  note line; **Group by room** is off until wanted), and *Check and create*,
  the list with its totals in one sentence ("7 lines: 5 on the shelf, 2 to
  order"). **Create job** lands on the job's Pull screen for warehouse and
  admin. **Use a proposal file (.csv)** (first and picked for the admin)
  says where the file comes from (the three Portal steps sit in a
  disclosure), takes the file by Choose or by drop, and shows **Here is what
  the file says**: the proposal number, then every line in plain words
  marked *On the shelf list*, *New to Loadout (will be added)* (with Add to
  the shelf list to untick), or *Kept as a note (no brand or model)*. The
  column table opens only when Loadout cannot find a quantity and a brand,
  model, or description; otherwise it sits closed under **Something look
  wrong? Fix the columns**, and the skipped rows sit closed under their
  count. **Paste the text instead** stays, closed. The client, job, proposal
  number, staging area (picked already when there is only one), and install
  date follow under Who it is for. The word CSV
  shows only as "(.csv)", and every button and empty state says New job.
  Back keeps what was added, and Cancel, the X, or Escape ask before
  throwing typed lines away. Nothing about what is written changed: the
  same ids, line fields, saved column map, and re-import rule (the same
  proposal number again adds or adjusts lines on that job). **Add lines** on
  a job offers the same two choices. Each job says where it came from (From
  the proposal file, Imported from Portal, or Built by hand), and a job
  Zapier made from Portal carries an "Imported from Portal, review" chip
  until someone checks it.
- **Job** (was Ticket): the pull sheet grouped by area. Each line shows one
  button, its next step (Pull 2 from Warehouse, Short: request 2, Stage, Pick
  up, Deliver), and the rest (Stage, Note, and so on) under the **...** sheet;
  Pull everything in stock; Copy for Portal (it now lists what is on order,
  with PO, carrier, and dates); Print pull sheet; Show on board; Pick up and
  Confirm delivery when they apply; and Close job, which scans the leftovers
  in the staging area back onto their shelves (or writes them off) and marks
  units out on the job installed. Since 0.13.0 (PLAN 32.2) its Back to stock
  choice has the **Scan or type a code** field and **Use the camera**: scan a
  shelf label to set where leftovers go, then each unit's QR to tick it (a
  wire box never sits in the staging area, so its QR says it is not part of
  the job); a counted product with no QR takes a number (its UPC adds one).
  Each leftover goes to the shelf in force when it was confirmed, so
  leftovers can go to different shelves. **All of it back** ticks every unit
  and fills every count for the shelf picked. Anything not scanned back asks
  for a reason and is written off, and the sheet says so before Close job.
  A code that is not a leftover on this job says so and changes nothing.
  Write off, for every leftover with one reason, is as before. A done box on
  the job lists what went back and where; the timeline has a `move` per
  leftover. Since 0.9.0 Close job also lists what is **Still in a
  van** and with whom, and will not close until each of those lines is
  delivered or brought back; only an admin may write it off there instead,
  with a reason. The header carries the install date and the strip.
  Since 0.26.0 the job's next step leads, filled (Start or Keep pulling,
  Pick up, Confirm delivery, Close job, Request what is short, or Mark
  reviewed while a Portal job waits for review), and the other buttons
  follow in groups, with Close job set apart from Show on board (since
  0.26.1 the groups wrap whole, parted by space, with the board button and
  Close job at the row's right end). On a
  phone only that step shows, beside **More**, which lists the rest under
  Work on the job, Paperwork, and Board and closing; the header is the job
  number, the client and job, the progress bar, and one line of counts
  ("9 lines: 4 to pull, 1 short, 2 on order, 2 staged"), with **Job
  details** for the rest. Each line is a short row (name, its numbers, its
  state) that opens in place to the full card and its buttons, and stays
  open while you work; **Expand all** opens every line.
  Each line leads with its state: Pull, Staged (or "Staged 2 of 4"), Picked
  up, Delivered, On order (with the ETA, or "Arrived, not received"), or Short
  (red: the shelves and open POs do not cover it). **Request what is short**
  and a line's **Short: request** put the Short quantity on an **order
  request** (0.13.0, PLAN 32.3; it was a draft PO), and each
  line shows a chip per PO, for example "PO 7731, UPS 1Z999AA1: Shipped,
  Oct 23". The Jobs list, its "Has items to order" filter, the job's
  strip, the board, and Week all count Short the same way. A job flagged for review has a
  **Mark reviewed** button (warehouse and admin) that clears the flag and logs who
  did it.
- **Orders**: purchase orders and order requests with filters for status and
  vendor. An **order request** (stored as status `draft`) reads **Waiting for
  approval**, **Sent back** (with the admin's note), or **Approved**. An
  admin has **Approve** and **Send back** (a note is required) on it;
  warehouse and admin raise and edit requests (New request, Request what is
  short, Reorder) and press **Ask again** on one that was sent back. Changing
  an approved request's lines (Quantity, Remove, Add a product, or adding
  lines to it) takes the approval off, and the sheet says so first.
  **Mark ordered** stays unavailable, with the reason shown, until the
  request is approved. For an admin, Office's Orders and tracking card says
  how many requests wait for approval and the list puts them first (sent
  back first for warehouse). Requests already ordered before 0.13.0 are
  untouched, and older drafts read as Waiting for approval. A request's
  empty Vendor select glows until one is picked; a vendor typed there joins the
  list in Settings. An order shows its lines (ordered, backordered with the
  vendor's ETA, shipped, arrived, received, and the job line each serves)
  and its shipments. **Mark ordered** needs the vendor and the vendor's order
  number, and asks where it ships: the office, or straight to the job's site
  (the select glows until picked; left alone it means the office; a stock PO
  always ships to the office). With Show costs on it also lists each line's
  unit cost, filled from the product's last cost and editable; with costs off
  the last cost is stored without asking. **Add shipment** guesses the carrier from the tracking number (1Z is
  UPS, 12 or 15 digits FedEx, 20 to 22 digits starting with 9 USPS; it can be
  changed), carries some or all of the lines, takes the expected date, and
  can send that one box somewhere other than the PO says. **Receive** walks a shipment
  line by line: tap to take the quantity, or scan each unit's UPC to count it;
  lines for a job go into its staging area and count as staged, the rest go
  on a shelf; units at or above the QR threshold become serialized units
  ("Product name #n"), with a serial and a MAC field on the sheet (0.9.0)
  and a prompt to print their labels.
- **Tracking**: split down the middle. Left, packages coming to the office;
  right, packages going straight to a client's site, grouped by client and job;
  along the bottom, Recently received or arrived, the last 30 days newest first (a
  sortable table with Columns). Each package is a card with the carrier, the
  tracking number as a link (a 44 px target), what is in it, the PO and vendor,
  who it is for, and its status with the date and time of that status. Late
  packages say "Expected Oct 30, 3 days late" in amber; a box that arrived at the
  office and is not received floats to the top in amber. Office cards have
  Receive, job-site cards have **Mark arrived** (the lines count as received
  on the PO and staged on the job; nothing goes into stock), and both have
  Note. Lines no shipment carries yet show as one card per PO (Ordered or
  Backordered, with Add shipment). Filters for client and job, vendor,
  carrier, status, and late apply to all three parts, and each column header
  counts its packages. Under 900 px the columns stack, office first.
- **Week**: the staging schedule as a timesheet, one block per day with a card
  per job by its install date and each line's status on the right. Previous
  week, This week, Next week; a Work week toggle (remembered per person) hides
  the weekend and shows a chip when a hidden day has work. Past days are faded,
  today has a soft blue border, and jobs with no install date sit in an
  Unscheduled list with a date field. On the phone the days stack, today first.
- **Board** (`?board=1`, and the landing view for the board role): the
  warehouse TV, since 0.8.0 a grid of up to six job cards, three across and
  two down (PLAN 18.6). With more than six it turns page by page at the saved
  rotation interval, with a dot per page along the bottom and the 6 px bar
  along the top; with fewer the cards grow to fill the screen, and one job
  fills it. Each card: client, job name and number, staging area, the strip with the
  Pull amber as a band, then the lines still to pull grouped by shelf in rack
  order, pulled lines greyed, picked-up lines greyed as "In the van",
  on-order amber, short red, and "+3 more lines" when the card runs out of
  room (a line is never cut). Pinned jobs come first (Every open job mode
  adds the rest by install date). Card titles 32 px, lines 24 px, nothing
  under 22 px; the light theme keeps 7:1. A 32 px red "Not live since 8:14
  AM" strip shows when the connection drops. Against burn-in the whole board
  steps 2 px on every page turn (once a minute when nothing turns), and the
  idle screen walks its clock. The Today mode shows the jobs whose install
  date is today, from the Week view. **On a phone** (0.9.0, PLAN 20.3:
  under 760 px wide, or a touch screen held upright) the board becomes one
  column of the same job cards, full width, scrolling like a page: every
  line of every job (no "+N more"), no paging, rotation bar, dots, or 2 px
  shift, card titles 18 px and lines 16 px with nothing under 14 px, the
  same theme and progress line and amber band. A slim sticky header reads
  "Board", the mode, and Live or "Not live since 8:14 AM", clear of the
  notch and the home bar. It stays read-only; a signed-in person who is not
  the Board account gets one "Open in Loadout" link per card (the Pull
  screen, or the job page for a role that does not pull). A resize or a
  turn of the phone switches layout. `&layout=tv` or `&layout=phone` forces
  one for checking.
- **Inventory** (Stock and Units, one screen since 0.8.0): the catalog with
  search (brand, model, UPC, box label, and now a unit's serial or MAC),
  sorting, a Columns manager, and tabs for All, Low (with Reorder), Out with
  people (the old Units, Out list: same columns, Check in and Nudge), and
  Locations. **Filters** (0.9.1, PLAN 21.1) narrow All and Low by what a
  product is: Category (the product's own category, such as Network or
  Cable; a blank one falls under its kind, such as Patch cables), Type (the
  sheet's Type, narrowed to the category picked), Brand, and Location (stock
  there, or the default location for a product with none), plus Consumables
  only (wire boxes with feet left). Each option shows its count and only
  values that exist appear; case and extra spaces do not split a category or
  a brand. On a desktop window (1120 px and up, since 0.30.0) they are a panel
  at the left: tick as many values as you like in each group, fold a group,
  search a long one, or press Hide to fold the panel to a thin bar. The
  device remembers hidden and folded, never what was ticked. On a narrower
  window they are one row of dropdowns above the table; on a phone
  a Filter button beside search ("Filter, 2") opens them in a sheet whose
  confirm reads "Show 12 products". Active filters show as chips under the
  search, each removable, with Clear filters. They last until the page
  reloads and never go in the address. Out with people and Locations keep
  their own lists. A product with serialized units lists them in place under its name:
  serial or MAC (last six; the full value is on the unit), where it is or who
  has it, since when, Check in or Check out, and Open unit. All units opens
  the full Units list (`#shelf/units`). A product or location row opens in place under itself: fields in
  two columns, on hand by location, boxes, and one row of buttons (Save,
  Receive or Receive a box, Pull for job, Move, Count, Adjust, Serialize,
  Reorder, Print label, Show history); the Scan card shows the first of the
  same buttons, in the same order. **Locations** (0.11.1, PLAN 28.2): New
  location (admin and warehouse) adds a shelf, staging area, van, or vehicle;
  the Kind select says what each kind changes (a staging area holds pulled
  product waiting for pick-up and is never pulled from; jobs share it, a van is never pulled from, a shelf,
  vehicle, or other is). An admin or manager changes the area and shelf right
  in a location's panel and saves (0.27.1), or uses **Rename** there, which
  shows the name they make as it will print. Both run the same rename. The id (the
  label code) never changes, so a printed label still scans; the readable
  name is rewritten on stock rows, units, wire boxes, products that use it as
  their default, and the staging area named on open jobs and open job names,
  in batches of at most 400 with one `edit` movement ("Location renamed:
  Storage room, Shelf B to Storage room, B3, 14 records"), using the same
  runner as Brands and categories (progress, Run it again, needs a
  connection). Past movements keep the old name. A name another location
  has (case and spacing ignored) is refused with "Another location already
  has that name." When it is done the panel offers **Print a new label**.
  **Archive** (admin) works only on an empty location that is no open job's
  staging area; it leaves the pick lists (pull sources, Receive targets, a
  product's default location, every location select), the Audit list, and
  the Inventory Location filter, and still names itself wherever history shows
  it. **Show archived** in Inventory, Locations lists them again, with
  **Unarchive**. **History** (0.9.1, PLAN 21.3) reads as a
  timeline everywhere it shows (a product, unit, or location's Show history,
  the Timeline on a job and a PO, Last movements on the Scan card): newest
  first under Today, Yesterday, and dated headings, a rail with a dot per
  event colored by family (green into the shop, blue toward a job, amber
  corrections, red write-offs, grey edits), the verb as the heading
  (Pulled, Received, Brought back), one sentence, the time and who, and the
  signed quantity at the right ("-4", "+100", "-180 ft"). A unit's history
  opens on where it is now. The latest 40 show first; Show older adds 20. One is open at a time, marked by a blue
  bar down its left edge; Escape or the chevron at its top right closes it,
  and the address carries it
  (`#shelf/p/<id>`, `#shelf/l/<id>`), so a link lands on it open. Modals stay
  for the decisions that need a confirm. **Brand and Category** (0.11.0,
  PLAN 25), on New product and the product panel, are pick lists: a field
  with a list under it (a combobox: arrows move, Enter picks, Escape closes,
  44 px options on a phone). Typing narrows the values already in use, each
  with its product count; matching ignores case and extra spaces, and
  leaving the field puts a match in the list's spelling. An admin who types
  something new gets "Add 'middle atlantic' as a new brand" and a small
  confirm with the name tidied ("Middle Atlantic": a word all lower case, or
  all upper case and longer than four letters, gets a capital first letter;
  capitals inside a word and short codes such as QSC stay; of, and, the stay
  lower case inside a name), to correct before Add. Typing a new value and
  pressing Save opens the same confirm. Anyone else sees "Not on the list.
  Ask an admin to add it." and Save refuses that field with the same
  sentence under it, keeping the rest of the form; clearing the field saves.
  Brand may be empty; Category glows amber on New product until it is set.
  **Type** keeps its text field and suggests the types already used in the
  category picked (any type can still be typed). `kind` is unchanged and
  stays internal.
- **Scan**: point the phone at a UPC or a Loadout label, or type the code.
  Shelf labels set the active location; box labels open the box sheet (mark
  now, cut this time, quick -50 / -100 / -250, Empty, recount); unit labels
  show who has it with Check out and Check in. Product and unit cards have
  Pull for job, the box sheet a required For which job (0.16.0), and a staging area's label
  shows the jobs staged there. The QR on a printed pull sheet (0.9.0,
  `loadout:job:<id>`; a link to the app since 0.13.1) opens that job's Pull screen, or the job page for a
  role that does not pull. Since 0.14.0 the camera stops on the first good
  read (Use this code or Scan again; a typed code opens at once), "Scanned on
  this phone" lists the last 7 days of codes for whoever is signed in (device
  storage only), and a unit or product card ends with "On these jobs": the
  open jobs it is on, with Pull for this job opening that job's Pull screen at
  its line. On a phone or tablet, a label that explains itself
  has a ? beside it that opens the explanation (a mouse shows it on hover).
- **Units** (Inventory, All units; called Items before 0.6.0): every serialized unit, with Out as
  the Friday list, and a search that finds a unit by serial, MAC address
  (typed with colons, dashes, or none), product, or who has it. Serial and
  MAC address are columns, on by default and sortable. A unit opens in place
  the same way (`#shelf/units/i/<id>`), with its label, serial, MAC address,
  condition, Check out, Check in, Move, Retire, and Show history. A serial or
  MAC typed on Scan opens its unit.
- **Retired and removed** (0.24.0): Retire asks what happened to the unit
  (Recycled (e-waste), Thrown away, Returned to the vendor, Sold or given
  away, Lost or missing, or Other) before an optional note; Other needs the
  note. Counted stock with no serial leaves the same way through Adjust,
  reason Got rid of it, which asks the same question. Inventory, Units has a
  Retired tab (All leaves retired units out) with the outcome as a labelled
  chip, and an admin can Bring back a unit retired by mistake. Office,
  Reports, Retired and removed lists every retirement and removal in the
  date range, filtered by outcome, with CSV and XLSX export. Units retired
  before 0.24.0 read as Other with their typed reason.
  Wire in feet leaves through Got rid of it on its box sheet (0.25.0).
- **Office** (More and the Console, one screen since 0.8.0): a card per
  section, each with a one-line why: Orders and tracking (Orders, Tracking,
  and Week as tabs), Clients (clients and the job names under them), Reports,
  People, Settings, Audit, Labels, QR codes (0.18.0), Movements, Import inventory sheet,
  Backups, Export everything, and About. Admins see them all; warehouse sees
  Orders and tracking, Audit, Labels, Movements, and About; techs see Labels,
  Movements, and About, under a tab that reads More for them (0.10.0); accounting sees Reports, Backups, Export everything,
  and About. A section opens the same screen as before, under Office
  (`#office/<section>`). **Reports**,
  each with a From and To date (this month by default, with This month and
  Last month buttons), a sortable table with the Columns manager, a one-line
  total, and Export CSV / Export XLSX of the rows and columns shown: Stock on
  hand (by product and location, category, or location, with value at last
  cost when costs are on), Spend (POs marked ordered, by vendor and month),
  Delivered (every Deliver to site, by delivery or by client and job), Units
  out (who held which unit and for how long), Wire usage (box cuts by cut, job,
  person, or both), Movements (the raw trail for the range, filtered by type
  and person), and Aging (open jobs, open POs, and arrived-not-received
  shipments in age bands). Reports read the range fresh from the database, not
  the latest-500 list. The **Job report** (0.10.0, PLAN 23) sits beside
  Delivered and has no date range, since a job is whole: one search finds the
  job by client, job name, job number, or proposal number, with the latest
  twenty listed under it (the last job opened stays for the session). Then a
  header block (client, job, proposal, staging area, install date, status, who pulled,
  picked up, and delivered, with dates) and one row per pull sheet line:
  room, product, brand and model (in Columns), needed, pulled, staged,
  picked up, delivered, brought back, still to order, the PO and its status,
  and with Show costs on the unit cost and line total. Serialized units
  (serial or MAC and where each is now) and the boxes wire was cut from sit
  under their line. A totals row closes the table, and with costs on the
  sentence under it gives the product value needed, delivered, and still
  out. Views: Every line, Only what is not delivered yet, Only what was
  ordered; sort, Columns, Export CSV and XLSX (units and boxes as their own
  rows with the line's key repeated), and Print. `#office/reports/job/<jobId>`
  opens it on a job, and the job page has **Open as a report** for admin and
  accounting. **People** (admin): confirm newcomers, change a role
  (including the wall board TV's Board account), deactivate or reactivate.
  **Settings** (admin): show costs, QR threshold, week start, the Work week
  default for the Week view, label sheet, box start lengths, carriers,
  vendors, the Portal tier, and the wall board (mode, rotation, grouping,
  theme, picked lines, pinned jobs), all saved by one button. Settings also
  links to **Brands and categories** (0.11.0, admin, `#office/lists`; no card
  of its own on Office), and (0.11.1) has a **Locations** line saying
  locations are managed in Inventory, Locations, with a link there. Since 0.13.0
  Settings opens with a one-line prompt while any location still has the
  whole word Bay in its name ("2 locations still have Bay in their name.
  Rename them in Inventory, Locations.", with **Open Locations**); it goes away
  by itself when none are left.
  Brands and categories has the two lists with name and product count, sortable
  with the Columns manager, one search over both, cards under 720 px, and
  Add a brand or Add a category. At the top, **Probably the same** lists a
  value saved more than one way that differs only by case or spacing, and a
  weaker **Look alike** group (punctuation, spaces, or a trailing s, such as
  Rack and Racks); each has Merge into one with the spelling to keep.
  **Rename** (the new name tidied and editable; the sheet says how many
  products change, and a name already on the list merges the two) and
  **Merge into...** (pick the entry to keep) rewrite `brand` or `category`,
  and the readable `name` when it carries the brand, on every product with
  the value, in batches of at most 400 writes, then the lists document and
  one `edit` movement ("Brand renamed: Iport to iPort, 3 products"). Ids
  never change, and other records keep the product name they were written
  with. Progress shows while it runs; if it stops part way it says how many
  were done and offers Run it again, which only touches products still
  carrying the old value. Both need a connection, and say so when offline.
  **About**:
  the version, then **How Loadout works** (0.12.0, PLAN 29.3), one row for
  every role that opens `storyboard.html?tab=pictures` (the nine-panel comic
  and the flow chart) in a new tab, then the data dictionary for every
  collection, rendered from `DATA_DICTIONARY` in the code, with the
  readability rules. **Export everything**: every
  collection as one workbook or as zipped CSVs, file names stamped with the
  date and time. **Backups** (0.6.1): the nightly copies loadout-worker
  writes to the project's Storage bucket, newest day first with a status
  line from `loadout_settings/worker` (the last run's time in UTC, file and
  row counts, or the last error); a day opens in place to its 18 CSVs with
  their sizes and Download links. The first 30 days show, then Show older.
  The list comes straight from Storage, so it needs a connection.
  `#office/backups` opens it. Accounting sees Reports, About, Export, and
  Backups with no edit controls at all. **Movements**: the log with filters,
  Previous / This / Next week buttons, and CSV. **Clients**: clients and job
  names (add, edit, archive; a job name names its staging area, which jobs
  share).
  **Labels**: four sizes. Two sheets for a regular printer (Avery 5160, 30
  per sheet, or 2 x 4, 10 per sheet) and, since 0.19.1, two square rolls for
  a label printer that feeds one label at a time: Square roll, 1 x 1 in
  (DYMO, Zebra and others) and Square roll, 23 mm (Brother QL pre-cut). A
  roll prints one label per page, `@page` set to the label with no margins,
  the QR filling the square with a 5-module quiet zone and no text. Since
  0.27.0 every code Loadout prints, sheet, roll or pull sheet, has the house
  mark in the middle; Office, Settings, "House mark in the code" (on by
  default) turns it off. "Add the
  name under the code" (roll sizes only, off by default) prints the name in
  one line at 6 pt under a smaller code, on the same square; a long name is
  cut short. The preview shows rolls at true size and says what to pick in
  the print window (label printer, that paper size, margins None, scale
  100%). The preview also has a Size picker, so a panel's Print label, the
  Print a new label after a location rename, and a QR codes Reprint can go
  to any size. Each device remembers the last size and the name choice
  (`localStorage` `loadout.labelSize`, `loadout.labelRollName`); Office,
  Settings, Default label size covers a device that has not picked yet.
  Print in the preview stamps who printed each label and when (0.18.0).
  **QR codes** (0.18.0, admin): one table of every code (locations, wire
  boxes, units, products) with what it points to, where it is, the code
  printed under the QR, In use or Retired, and when it was last printed and
  by whom; search, kind and label filters, sortable, Columns manager. Open,
  Rename, Reprint (that one label, straight to the preview), and Retire
  label (reason required: Damaged, Lost, On the wrong thing, Other with a
  note). A code is the thing's own id, so it is never moved to another
  thing: retire raises `labelGen` and every label printed before stops
  working; a label printed at generation 2 or more ends its code with
  `.2`, `.3`, and so on, and generation 1 keeps the old form. Scanning a
  retired label (Scan, a task scanner, or a `?c=` link) says "This label
  was retired on <date>: <reason>" and does nothing else. Settings, at the end of
  the wall board part, also has **Open the demo board** (`?demo=1&board=1`),
  to show the TV screen without signing a TV in. Office also carries the Add
  to home screen card until it is dismissed on that device. **This phone**
  (0.8.1, `#office/phone`, every role) never goes away on a phone or tablet:
  the install steps for the browser in hand, and Show the tip again once the
  strip or the card was dismissed. Since 0.9.1 it is not listed on a
  computer, and `#office/phone` there lands on Office.
- **Old addresses**: every link an older build printed or bookmarked still
  opens: `#tickets`, `#ticket/<id>`, `#stock/...`, `#items/...`,
  `#more/...`, and `#console/...` land on the 0.8.0 screen and the address
  is rewritten to `#jobs`, `#job/<id>`, `#shelf/...`, `#shelf/units/...`, or
  `#office/...`. The 0.8.0 screens are `#home`, `#pull`, `#pull/<jobId>`
  (0.9.0), `#pickup`, `#pickup/<jobId>`, `#deliver`, `#deliver/<jobId>`,
  `#receive` (0.9.0), `#audit`,
  `#audit/<locationId>` (`#count` lands there too), `#shelf/out`, and
  `#shelf/locations`.
- **Offline**: Loadout opens and works with no signal once it has been opened
  online on that device. Every change saves on the device first; the sync
  pill in the header reads Synced, Offline, or "3 pending" (changes waiting
  for the server), and a row changed while offline carries a small dashed
  "pending" chip until the server has it. The first change made offline says
  "Saved on this device. It syncs when you are back online." Scan works
  offline too: the camera, the zxing fallback on iOS, and lookups against what
  the device already holds. A change the server refuses later toasts and the
  row goes back to what it was. When a new release takes over a page that is
  still open, a "New version available, reload" toast offers a Reload button.
- **Desktop**: tables keep their header row in view under the app header on
  a long list, and show a sort arrow on hover; Edit columns opens a small
  panel under its button instead of a dialog; an empty list says so inside
  the table under its headers, with the next step. Forms put two fields side
  by side from 900 px up and one below; the first field takes focus, Enter
  saves a form that has one text field, and a required field that is not a
  choice says "required". `/` jumps to the view's search field.
  **Tooltips** (0.11.1, PLAN 27): every button carries a hover sentence on
  what it does and, for anything that removes, ends, writes off, archives,
  retires, cancels, or signs out, what is lost and whether the app can undo
  it. They come from one table in the code (`TIPS`, keyed by action) as the
  button is drawn; a button that builds its own, more specific sentence from
  live data keeps it. Plain Cancel, Close, Back, Done, Next, and Keep working
  carry none, and the X buttons keep their label for screen readers.
- **Photos**: a product's panel (Inventory, open a row) has a Photo slot with Add
  photo, Replace photo, and Remove photo for admin and warehouse. The photo
  is shrunk to 1200 px and saved as JPEG before upload, and shows on the Scan
  product card and in an optional Photo column (off by default; turn it on in
  Columns). Adding or removing a photo needs a connection. **Photo from a
  UPC** (0.10.0, PLAN 21.4): the moment a UPC goes onto a product (Scan's
  Set UPC, a product picked on Scan for an unknown UPC (0.17.0), the UPC
  field on the panel, New product), the UPC is saved and then one sheet, **Photo for this UPC**,
  asks loadout-worker what the free public lookup knows. It shows the name
  and brand the lookup found beside the product's own name, a plain warning
  when they share no brand or model word of four letters or more ("The
  lookup calls this ...; check that it is the same product."), and up to
  four photos as a radio group, the first picked. With no photo on the
  product the buttons are **Use this photo** and **None of these**; with one,
  the current photo sits beside the chosen one and the buttons are **Keep
  the current photo** and **Replace it with this one**. Nothing found, the
  lookup busy (the free lookup allows 100 a day, shared, so "The lookup is
  busy. Try again later." is normal), unreachable, offline (nothing is
  queued), or a role that cannot look up each get one line and Close. A
  chosen photo goes through the same upload as a camera photo (1200 px,
  `loadout/products/{id}.jpg`, the same Storage rules), never linked from a
  retailer. A product that already has a UPC has **Find a photo** on its
  panel (admin and warehouse), which always asks; the automatic sheet does
  not come back for a UPC it has an answer for. After an inventory import
  that gave products a UPC, the done box offers **Review photos for N
  products**, one sheet at a time with **Skip the rest**. A muted line on the
  sheet says the photos come from a public product lookup and are for use
  inside Loadout. The photo is fetched with the person's sign-in and shown
  from a blob, so nothing else can load it.
- **Find it by UPC** (0.17.0, PLAN 33.1 item 5): when Scan reads a UPC no
  product carries, it asks the same lookup first ("Looking it up", the rest
  of the screen stays usable). Found: "This looks like: brand model", the
  library's title cut short, and up to five closest products already in
  Loadout (model first, case-blind, spaces and dashes ignored; then shared
  model words; then brand), each with its photo, name, brand and model, on
  hand, and usual shelf; then **None of these: make a new product**, which
  opens New product with the name, brand, model, and UPC filled in. Not
  found, busy ("the free lookup's shared daily limit is used up"), offline,
  unreachable, or a role that may not look up: one line, then the list.
  Under it a search list replaces the old dropdown: name, brand, model,
  category, type, ASIN, or UPC, spaces and dashes optional, 44 px rows;
  empty, it shows the products with no UPC yet, newest first. Tapping a
  product asks once, "Save UPC code on product?", then saves only the UPC,
  and the photo offer follows as before. Techs see the lookup, the matches,
  and the list, and a tap opens the product; the save and new-product
  buttons are replaced by "The office or warehouse can link this UPC to a
  product." Each answer (found or not) is kept on the phone for 30 days per
  UPC (`localStorage` `loadout.upcLookup`, 300 newest), so the same box does
  not spend the shared 100-a-day limit twice; busy and errors are not kept.
  Demo: 810010071231 (found, two matches), 640177007702 (found, no match),
  012345678905 (not found), 036000291452 (busy).
- **Amazon ASIN** (0.17.0, PLAN 33.1 item 9): an optional field on the
  product panel and New product, 10 letters or digits, trimmed and upper
  cased; anything else is refused with a plain line. Where set, the panel
  shows it with **Open on Amazon** (`https://www.amazon.com/dp/<ASIN>`, new
  tab). Inventory search and the Scan list find a product by it; Inventory has an
  Amazon ASIN column (off by default); the export carries an `asin` column
  and the inventory import reads an optional ASIN column (a bad one is
  listed and left out).

Roles: the account named in the rules as the project owner becomes admin on
its first sign-in; everyone else lands as Tech until an admin changes the role
under Office, People. Warehouse and admin change stock, audit shelves, and build,
pull, and close jobs; techs scan, check out, check in, record box readings,
and stage, pick up, and deliver job lines; accounting and board only read.
The role shows under the name in the header (0.10.0), and the Account sheet
says in one sentence what it can do. Admin, warehouse, and (since 0.17.0)
tech can use the UPC lookup; only admin and warehouse save a UPC or a photo
on a product. The worker checks the role on the roster itself.

### Demo mode

`?demo=1` opens the app on invented sample data with no sign-in. Every write is
refused with a "Demo mode: not saved" toast (the refused batch stays on
`window.Loadout.state.lastOps` for checking by script); since 0.8.0 the
Pick up, Confirm a delivery, and Audit screens still show their done state,
marked "Demo mode: nothing was saved", so the flow can be walked end to end.
`?demo=1` opens on Home with the doors. `&role=tech`,
`&role=warehouse`, `&role=accounting`, or `&role=board` shows that role's
view (`&role=accounting` reads everything and changes nothing); (0.27.1)
`&stagedunit=1` adds a unit checked in to Tech area, Job shelf 1 with no job,
stored as in stock, to see it under Staged in Inventory, Units; `&costs=1` turns Show
costs on so the reports show values; `&board=1` opens the wall board (`&mode=today`, `&mode=pinned`, or
`&mode=all_open` overrides the saved board mode on that screen); `&empty=1`
loads no jobs or orders, for the
empty states and the board's idle screen; (0.6.1) `&backups=error` shows the
Backups tab after a failed night, `&backups=many` gives 45 days so Show older
appears, and `&backups=empty`, `&backups=denied`, and `&backups=offline` show
those states (the plain demo has three days, the oldest one stopped at 9
files, and its Download links are dead `#` links marked Demo); `&print=1` opens a label sheet
preview. The New job sheet has a **Use the sample file** button (a made-up
proposal file) in demo mode only. 0.10.0: Photo for this UPC answers from
three fixture UPCs with no network call: the Ubiquiti U6-Pro's
(810010074409) finds four drawn pictures marked "Demo photo", so Find a
photo on it shows Keep versus Replace; the Leviton keystone's
(078477581138) finds two under another brand's name, so the mismatch
warning shows with Use this photo and None of these; the CAT6 riser's
(612825120034) and any other code find nothing. `&upc=busy` and
`&upc=offline` show those two states. 0.13.0: the demo's staging locations
are Tech area, Job shelf 1 to 3 (kind Staging area), and `&baynames=1` adds
two more named Bay 1 and Bay 4 so Office, Settings shows its prompt to
rename them. Close job and Bring back take typed codes in the scan field
(`loadout:loc:<id>`, `loadout:item:<id>`, or a UPC), so scanning the
leftovers back can be walked with no camera. Choosing a photo hands the refused
write (the photo fields and `photoSource: "upc"`) to the demo hook. The
Import done box shows in the demo too, so Review photos can be walked.
Job #1042's wire line carries the box cut from A1026, so the Job report
shows a box under a line. The fixture has four purchase orders (an order request with no
vendor, a partial one with two shipments, one ordered with a late shipment,
one received), install dates across this week, and imported rows that show the
0.3.0 name fixes. 0.5.1 adds two POs drop-shipped to job sites (three boxes on
the client side for two clients, one late, one out for delivery, and one
already arrived at the site), order request 7739 with its vendor picked for
trying Approve and Mark ordered, unit costs on the ordered lines, status logs with clock
times on the newer shipments (the older ones read through the migration), and
job #1056, made by Zapier from Portal and still flagged for review. 0.8.0 adds job #1058, picked up by Tech (two lines in the van, one still in
Tech area, Job shelf 3), job #1061 with lines to pull (0.16.0: built by hand, so it shows Job #1061 and No proposal while the rest show Proposal #), seven open jobs pinned to the board so
it turns to a second page, and two locations with an audit date (Warehouse
over 60 days ago, so it reads amber) while the rest were never audited.
0.9.0 pulls job #1056's keystones, so it sits under Waiting on orders on
the Pull list, and adds PO 7740, a restock box that arrived this morning
with two UDM-SE gateways (over the QR threshold, so Receive asks for their
serials or MACs) and 50 keystones; job #1058 is the one to try Bring back
and the Close job van rule on. `&board=1&layout=phone` (or `layout=tv`)
forces the board's phone or TV layout. 0.4.0 adds costs on the catalog, a closed job and four
more POs from last month and this month (one still open and backordered), and
the deliveries, box cuts, and check-outs around them, dated inside this month
and last month so every report has rows on any day, plus a roster with Lead
tech, Accounting, Board TV, and a deactivated Former tech. 0.5.0 gives the
Ubiquiti U6-Pro and the Sonos Amp a drawn placeholder labeled "Sample photo";
Add, Replace, and Remove photo answer with the usual "Demo mode: not saved".
The demo hook adds `window.Loadout.sync({online: false, pending: 3})` to drive
the sync pill (`sync(null)` goes back to Demo),
`window.Loadout.pending("products", id, true)` to put the pending chip on a
row, `window.Loadout.install("prompt" | "ios" | "menu" | "none")` to pick
which Add to home screen card shows (0.8.1: the address takes it too,
`?demo=1&install=ios#office/phone`, plus `install=home` for the already on
the home screen state), and (0.5.2) `window.Loadout.exportTables()`
to read the Export everything tables without downloading, and (0.6.0)
`window.Loadout.boardRotate(6)` to set the board's rotation for watching the
scroll and the 2 px shift. 0.11.0 adds `window.Loadout.lists` (`normKey`,
`tidyName`, `brandList()`, `categoryList()`, `listSpell(f, s)`, and
`importOps()` for the loaded workbook) and `window.Loadout.state.demoLog`,
the last 50 refused batches, so a Rename or Merge run in batches can be read
back whole. A brand or category added through the confirm stays on this
tab's lists until reload. 0.5.2 adds a Short
line with stock elsewhere (job #1053 needs 80 keystones; 64 are on the
shelves and 24 ride in Van 1, which a job never pulls from, so 16 are
Short), an order request started with no connection (no PO number until Mark ordered
numbers it), and PO 7738 with an office box out for delivery, so every
shipment state shows. `sync({online: false})` also makes the demo act offline
for numbering: a new request has no number, and Mark ordered on it
says "Connect to assign the PO number". No Firebase code loads in demo mode. The
service worker does register in demo mode, since the demo is how the offline
shell is checked.

## On the phone

Loadout is laid out for one hand: a tech holding a box in one hand and the
phone in the other. Everything you press sits in the lower half of the
screen, where the thumb already is.

- **The tab bar** along the bottom: Home, Jobs, Scan, Inventory, Office. Scan is
  the raised button in the middle. Nothing on a page ends up hidden behind
  the bar; the page always scrolls far enough.
- **Every dialog is a sheet that slides up from the bottom.** The button that
  does the job is the last one, full width, right above the bar; Cancel sits
  above it. The body scrolls between the title and the buttons, so the
  confirm button never moves off screen. Swipe the handle at the top down, or
  tap it, to close; Escape on a keyboard does the same. A tap on the dimmed
  page above does nothing, so a stray thumb never throws away what was typed.
- **Cards, not tables.** Each row of a list is a card. Its buttons sit at the
  bottom of the card: at most two, the likely one first and blue, the rest
  under the **...** button, which opens them in a sheet.
- **Filters fold away.** A list with filters shows one Filters button (it says
  how many are on); the filters open in a sheet with Clear filters and Done.
  Search fields stay on the page and have their own clear button.
- **The header shrinks** to 48 px once you scroll, and messages appear just
  under it, never behind the notch.
- **Scan** gives the camera as much of the screen as it can, with the type-it
  field right under it and the result card peeking above the tab bar. The
  box sheet keeps -50, -100, -250, Empty, and Save cut in the bottom bar.
- **Typing**: number fields open the number pad; fields use 16 px text so the
  phone does not zoom in; dates use the phone's own date picker.
- **Reading**: card text is 15 px, small grey text 13 px, nothing smaller; every
  button is at least 44 px tall with 8 px between neighbors. A field whose
  reason is not obvious has a ? that opens the reason.
- **What do these do?** (0.11.1): a phone has no hover, so a row of two or
  more buttons with tooltips (a card's footer, a panel's buttons, the job
  page header, a Tracking card) ends with this link on its own line. It
  opens a sheet named for the row with each button and its sentence; Close
  only. Confirm sheets, the tab bar, and the doors do not get one.
- **On its side** the full desktop menu shows, the header scrolls away with
  the page, sheets put their buttons in one row, and Scan puts the camera and
  the result side by side.

## Install on a phone

Open Loadout once with signal and sign in, then add it to the home screen. It
opens on Home, full screen, and keeps working in the warehouse with
no signal.

- **Android (Chrome)**: tap **Add to home screen** on the card under Office, or
  on the strip that shows once under the header. Chrome asks to confirm.
  Without the card, use the Chrome menu and pick **Add to Home screen** or
  **Install app**.
- **iPhone or iPad (Safari)**: tap **Share** (the square with the arrow) in
  Safari's toolbar, scroll down, and tap **Add to Home Screen**. The card under
  Office shows the same two steps.

The whole home-screen feature (the strip, the card, and Office > This phone)
is for phones and tablets only (0.9.1): a desktop or laptop browser never
shows it, even when Chrome or Edge offer their own install. The card and the
strip each go away on that device once dismissed. Office > This phone
(0.8.1) is for every role and never goes away on a phone: it shows the same
steps for the browser in hand, and **Show the tip again** brings the card and
the strip back. On a phone the sign-in screen says to sign in first, then use
Office > This phone: sign-in is a Google popup, and an app opened from the
iPhone home screen may not be able to finish it.
The first sign-in needs a connection; after that the phone stays signed in
and opens offline. Changes made offline go up the next time the phone has
signal with Loadout open.

## Data

The collection is still called `loadout_tickets` (and its `lines`
subcollection); since 0.8.0 the screens call a ticket a **Job** and its lines
the **Pull sheet**. Nothing was renamed in the database. 0.8.0 adds:

- `loadout_locations`: `lastAuditedAt`, `lastAuditedBy` (email),
  `lastAuditedByName`, written by Finish audit.
- `loadout_tickets`: `pickedUpAt`, `pickedUpBy`, `pickedUpByName` (the
  latest pick-up) and `deliveredAt`, `deliveredBy`, `deliveredByName` (the
  latest Confirm a delivery); `status` may now be `picked_up` (every line out
  of the staging area, shown as Picked up), and `summary` gains `pulled`, `inBay`, and
  `pickedUp` for the progress strip.
- Ticket lines: `qtyPickedUp`, `pickedUpAt`, `pickedUpBy`, `pickedUpByName`,
  and `deliveryNote` (why an unticked line was not delivered, cleared when it
  is). In the van = `qtyPickedUp` minus `qtyDelivered`; in the staging area =
  `qtyStaged` minus the larger of the two.
- Movement types: `pickup` (staging area to a person's van, one per line) and `note`
  (a line not delivered, or a unit not found at an audit). An `adjust` with
  note "Audit" is an audit correction; `deliver` is unchanged and now means
  confirmed on site.

0.9.0 adds:

- Job lines: `broughtBackAt`, `broughtBackBy` (email), `broughtBackByName`,
  the latest Bring back of the line from a van. Bring back lowers
  `qtyPickedUp`, and `qtyStaged` too when it goes to a shelf, and writes one
  `move` movement per line ("Brought back from the van, job #N").
- A shipment's stored `status` stays `delivered`; the screens, reports, and
  exports call it Arrived (a carrier drop), and `deliveredAt` is when it
  arrived. The `poline` status `delivered` reads the same way.
- `loadout_settings/worker` (written by loadout-worker since 0.6.1, now in
  the data dictionary): `lastExportAt`, `lastExportFolder` (the day),
  `lastExportBucket`, `lastExportPrefix` (the day's path, as
  `loadout/backups/2026-11-11/`), `lastExportFiles`, `lastExportRows`,
  `lastExportPruned` (the dated folders deleted), `lastExportError` (empty
  after a good run), `lastExportErrorAt`, and `updatedAt`.
- The printed pull sheet's QR carries `loadout:job:<id>`.

0.10.0 adds, on `loadout_products` (PLAN 21.4):

- `photoSource`: where the current photo came from, `camera` (taken or
  picked on a phone or computer) or `upc` (chosen from the UPC lookup).
  Written with every photo from now on; photos from before 0.10.0 have none.
- `upcLookupAt`, `upcLookupResult`, and `upcLookupUpc`: when someone last
  answered Photo for this UPC, the answer (`used`, `none`, `kept`, or
  `not_found`), and the UPC it was about. The sheet does not open on its own
  again for the same UPC; Find a photo always asks. `upcLookupUpc` is the one
  field beyond the plan's list: without it "the same UPC" could not be told
  apart from a UPC that changed after the answer.
- Nothing else changes: New job writes the same ids and fields as 0.9.1 for
  the same input, and the Job report only reads.

0.17.0 adds, on `loadout_products`: `asin`, the optional Amazon ASIN (10
letters or digits, upper case). Admin and warehouse already write any
product field, so the rules do not change.

0.20.0 adds (PLAN 36):

- `loadout_users/{uid}.apps`: optional map of the person's own switches, one
  boolean per app key, today `inventory` (Loadout) and `maps` (Maps), for
  example `{ inventory: false, maps: true }`. A key that is present is that
  person's own switch; a missing key means they follow
  `loadout_settings/gate`. Written only by an admin from the Access page,
  one key at a time (other keys are kept), with `updatedAt`, `updatedBy`
  (email) and `updatedByName`. A self-created entry never carries it.
- `loadout_settings/gate`: the default for everyone without their own
  switch, including people signing in for the first time. One boolean per
  app key (`inventory`, `maps`; any future app adds its own key), plus
  `updatedAt`, `updatedBy` (email) and `updatedByName`. A missing doc or a
  missing key means on. Readable by every company account (each app reads
  it to decide whether to open); written only by an admin.
- Who can open an app: an admin always; a paused account (`active: false`)
  never; the wall board account (role `board`) always opens Loadout and
  never Maps; everyone else by their own switch, else `gate`, else on.

Firestore project `watchtower-6fbe1`, collections `loadout_users`,
`loadout_settings`, `loadout_products`, `loadout_locations`, `loadout_stock`,
`loadout_containers`, `loadout_items`, `loadout_movements`, `loadout_clients`,
`loadout_jobs`, `loadout_proposals`, `loadout_tickets` with a `lines`
subcollection per ticket, `loadout_orders` with a `lines` subcollection per
purchase order, and `loadout_shipments` (field lists in PLAN section 3). Ticket ids are the
proposal number; line ids are the area plus brand and model, so a change
order re-import finds the line it changes. Settings hold `board` (the wall
board) and `importMap` (the saved CSV column mapping). Line quantities, all in
the product's unit: `qtyNeeded` from the proposal, `qtyFromStock` pulled off
our shelves, `qtyToOrder` what stock cannot cover, `qtyStaged` laid out in the
staging area, `qtyPickedUp` (0.8.0) taken out of the staging area into a van, `qtyDelivered`
confirmed on site. A ticket's `installAt` is the day it
installs (the Week view), and a ticket line's `orderLineRefs` names the order
lines that serve it. Order ids are the PO number (from 7701 up); order line
quantities are `qtyOrdered`, `qtyShipped`, and `qtyReceived`, and each order
line carries the ticket number and line it serves. A shipment carries its
carrier, tracking number and link, dates, and the lines with the quantity on
it and received. Received units carry `label` ("Sonos Amp #2"), `orderId`, and
`shipmentId`; receive movements carry `orderId`, `orderNumber`, and
`shipmentId`. Movements written by the inventory importer are dated from the
sheet's count date and keep `importedAt`, `importTab`, `importRow`, and
`importKey`, so a re-import skips what is already written. Every record
carries readable names next to its ids, so the
database and the export read without the app. Each person's table layout is
saved on their own `/users/{uid}` doc under `loadoutLayout`. Settings
`general` gained `workWeek` in 0.4.0. `loadout_settings/worker` is written by
loadout-worker after each nightly backup (`lastExportAt`, `lastExportFolder`
(the day), `lastExportBucket`, `lastExportPrefix`, `lastExportFiles`,
`lastExportRows`, `lastExportPruned`, `lastExportError`,
`lastExportErrorAt`); Office, Backups reads it. Products gained `imageUrl` (the photo's
download link), `imagePath` (`loadout/products/{id}.jpg` in Firebase Storage),
and `imageAt` in 0.5.0. In 0.5.1 purchase orders gained `shipTo` ("office"
or "client") and `shipToAddress`; order lines gained `unitCost`, fixed at
Mark ordered; shipments gained `shipTo`, `shipToAddress`, `note`,
`deliveredBy` and `deliveredByName`, and `statusLog`, a list of every status
change (`status`, `at`, `by`, `byName`, `note`) that Tracking reads the last
entry of. A shipment written before 0.5.1 has no log and reads its status with
the matching date; its first change seeds the log from its dates. Tickets
gained `reviewedAt`, `reviewedBy`, and `reviewedByName` beside the worker's
`needsReview`.

0.5.2 (audit-002):

- PO numbers come from `loadout_settings/counters` (`po`, the last number
  handed out, with `updatedAt`, `updatedBy`, `updatedByName`), read and bumped
  in one transaction with the PO it numbers, so two people never take the
  same number. On first use it starts from the highest PO in Loadout. A draft
  started with no connection has the id `draft-<random>` and an empty
  `number` until Mark ordered gives it one (online only); its id stays as it
  is, so its history and the ticket lines that point at it keep working.
- A new box is written with a create precondition: online, in a transaction
  that stops if the label exists; offline, the rules refuse a write that would
  replace another box (its `createdAt` may not change).
- Units carry `ticketNumber` and `clientName` beside `ticketId` and `jobId`,
  and boxes received for a ticket carry `pickTicketNumber`. A unit received
  on a PO takes the PO line's `unitCost` as its `cost` (the product's last
  cost only when the line has none), and the QR threshold reads the same cost.
- A ticket line's `qtyToOrder` is now a cache, rewritten with every
  warehouse save: needed minus staged minus what the shelves hold for that
  product (staging areas and vans left out) minus what open PO lines for that line
  still bring. The screens work the same sum out live and never read the
  cache alone.
- Movement types: `receive`, `pull` (shelf to the staging area for a ticket), `move`
  (shelf to shelf, no ticket), `stage`, `deliver`, `cut`, `reading`,
  `adjust`, `checkout`, `checkin`, `return` (a unit back from a client's
  site), `writeoff`, and `edit`. Rows written before 0.5.2 keep what they say
  in the database (`pick`, `transfer`, `return` for close leftovers, `adjust`
  for write-offs and retirements); the app reads them as the new words.
- Export everything writes a shipment's `statusLog` as its own file,
  `loadout_shipments_status.csv` (shipment id first, one row per change), and
  its `lines` as `loadout_shipments_lines.csv` (one row per line); the
  shipments file no longer carries either. A ticket line's `orderLineRefs`
  reads as one `orderId/orderLineId; ...` column. Nothing in the export is
  JSON text any more.
- Each person's saved table layout (`loadoutLayout` on `/users/{uid}`)
  carries `updatedAt`; at sign-in the newer of the device's copy and the
  account's wins.

0.7.0 (the inventory sheet's pull tracking and serials):

- Units carry `mac` beside `serial`: `serial` as typed, for warranty claims
  and returns; `mac` stored as `AA:BB:CC:DD:EE:FF` so a networked device can
  be found on the client's network. Receive and Serialize ask for both, one
  per line, neither required; a unit's panel edits both.
- A unit pulled on the sheet is checked out to a name with no account:
  `holderName` as typed in Pulled For and no `holderUid`. It carries
  `holderNote` (the sheet's Note) and `clientId` with `clientName` (Client
  Pulled For); the next check-out or check-in clears them.
- Imported unit ids: `imp-{productId}-m-{12 hex}` for a row with a MAC,
  `imp-{productId}-s-{serial slug}` for a row with a serial, and
  `imp-{productId}-{n}` for the rest (unchanged). The sheet's Serial/MAC cell
  is kept as typed in `importNote` when it was read as a MAC.
- Products take `upc` from the sheet's UPC column; an empty cell never clears
  one. Clients named in Client Pulled For are created with the usual slug id.
- Locations gain the kind `vehicle` (a sheet Area ending in Car, Van, or
  Truck). It reads like `other`.
- Pulled units get one `checkout` movement by Import, dated from Pull Date
  (else the count date), with an `importKey` ending in `:checkout`.

0.22.0 (the Devices tab's newer columns):

- Columns read on the Devices tab, by header: Status, Type, Make, Model,
  Part Number, Description, Color, Condition, QTY, Area, Shelf, Count Date,
  Counted By, Pull Date, Pulled By, UPC, Serial Only, Serial/MAC Device Only,
  any heading that starts with ASIN (such as ASIN # (Amazon)), Client Pulled
  For, Pulled For (Employee), and Note. Older files with a Pulled For column
  still import.
- Products: the id is still brand + Part Number. When a tab has both Part
  Number and Model, Model is stored as `modelName` (written when the cell is
  filled, never cleared by a blank one). A tab with Model and no Part Number
  reads Model as the part number, as before.
- Unit ids and labels still come from the Serial/MAC cell only, so units
  imported earlier are found again. When Serial Only is filled it becomes
  `serial`; a MAC in the Serial/MAC cell stays in `mac`; a different non-MAC
  serial there is kept as `serial2` (Other serial). A row with only Serial
  Only is a unit too: it takes the next "Product name #n" id and carries the
  serial. A unit already in Loadout is updated in place when its serials
  differ.
- Pulls: the holder is Pulled For (Employee), else the older Pulled For. A
  row is pulled when it has a Pull Date or a holder. The client (Client
  Pulled For) is stored only on a pulled row; a row in inventory that names
  a client is counted in the dry run and the client is left out. Status is
  not stored; a row whose Status disagrees with its pull gets a warning.
  Counted By goes into the note of a new count movement, Pulled By into the
  note of a new check-out.
- Re-import: for a unit Import itself checked out to a name (no
  `holderUid`), a different holder, note, or client on the sheet is corrected
  in place with one `edit` movement by Import, and a row no longer pulled
  checks the unit back in at the row's location with one `checkin` movement
  by Import. A unit someone checked out in the app is never touched.
- Old shelf counts: when every row of a device product on the sheet is now
  serialized, its earlier shelf counts above 0 (not in staging areas or
  vans) are listed under Old shelf counts to clear. With the box ticked (the
  default) Import sets them to 0 and writes one `adjust` movement by Import
  for each. Unticked, the counted-twice warning lists them instead.
- These corrections are dated when the import runs and carry an `importKey`
  (ending `:holder:...`, `:checkin`, or `:clear`), so the same file a second
  time still plans 0 writes. No rules change: admins and managers already
  write any field on products, units, and stock.
- Changed in Loadout (0.26.2): a shelf count, wire box, or unit the sheet
  would change, but which Loadout changed after the last import of it, is
  listed in its own group at the top of the dry run and kept as it is unless
  you pick Use the sheet's number (per row, or for all); a kept row is not
  written and is listed again by the next import, and a replaced one notes
  the old and new number on its movement.

0.11.0 (PLAN 25):

- `loadout_settings/lists` holds `brands` and `categories`, each an array of
  `{ name, key }`: `name` is the spelling shown and saved, `key` is the name
  trimmed, inner spaces collapsed, and lower case (`normKey`), the one key
  every comparison of a brand or category uses. Plus `updatedAt`,
  `updatedBy`, `updatedByName`. It is optional: a list is the values in use
  on products plus these entries, so the app works from products alone when
  the document is missing. It records the display spelling (otherwise the
  spelling most products use) and holds a value added before any product
  carries it. Only admins write it: an add appends with `arrayUnion`, so two
  admins adding offline both land; Rename and Merge write the whole array.
- `brand` and `category` on a product are saved in the list's spelling.
  Rename and Merge rewrite them, and `name` when it was built from the brand
  (or carries the old spelling), with `updatedAt`; ids never change, and
  stock rows, units, and lines keep the product name they were written with
  (names are snapshots). Each run writes one `edit` movement with no product
  and a note such as "Brand renamed: Iport to iPort, 3 products".
- The inventory sheet import writes brands and categories in the list's
  spelling, starts a new make tidied in the alias table, and appends new
  makes to `brands`. The proposal file reader writes a line's `brand` in the
  list's spelling. Ids and the re-import keys are unchanged.

0.13.0 (PLAN 32):

- `loadout_orders`: `approvedAt`, `approvedBy` (email), `approvedByName`,
  written by Approve (admin only) and set back to null when an approved
  request's lines change; `sentBackAt`, `sentBackBy` (email),
  `sentBackByName`, `sentBackNote`, written by Send back (admin only) and
  set back to null by Ask again or Approve. The stored status of a request
  stays `draft`; nothing migrates, and a draft with no `approvedAt` reads as
  Waiting for approval.
- `loadout_locations`: the kind `bay` reads Staging area. A job no longer
  stamps `jobId` and `jobName` on its staging location, since jobs share it;
  values written before 0.13.0 stay and are not read for anything new.
- Close job and Bring back write the same records as before (a `move` per
  leftover or line, with the units named), so no field changed there.

Office, About lists every field of every collection.

## Rules

The block below is appended to `../watchtower/firestore.rules` (one ruleset per
project). It was tested in the local Firestore emulator (0.2.0 added the
ticket, stock, and board-settings rules near the end; 0.3.0 added the
vendor-list rule on `settings/general`, 36 of 36 checks passing, including
orders, order lines, and shipments as warehouse-only writes); it is **not
deployed**. 0.4.0 changed no rules: the Console writes only `loadout_users`
and `loadout_settings`, which were already admin-only (apart from the
warehouse carve-outs for board pins, the import mapping, and the vendor list),
and accounting and board appear in no writer list, so they read everything
and write nothing. 0.5.1 changed no rules either: the new fields on purchase
orders, order lines, and shipments fall under the wildcard (warehouse and
admin write, techs do not), and clearing a ticket's `needsReview` is a ticket
update a tech's carve-out (`status`, `summary`, `updatedAt`) does not allow.
0.8.0 (PLAN 18.7) lets a tech's ticket update also write `pickedUpAt`,
`pickedUpBy`, `pickedUpByName`, `deliveredAt`, `deliveredBy`, and
`deliveredByName`, and a tech's line update also write `qtyPickedUp`,
`pickedUpAt`, `pickedUpBy`, `pickedUpByName`, and `deliveryNote`, so a tech
can Pick up and Confirm a delivery. The `pickup` and `note` movements need
nothing new (any role from tech up creates movements under its own name),
and an audit writes stock, boxes, and `lastAuditedAt` on a location, which
warehouse and admin could already write. Not checked in the emulator yet and
**not deployed**; until it is, a tech's Pick up and Confirm a delivery are
refused and a warehouse or admin account can do both.
0.9.0 (PLAN 20.2) adds `broughtBackAt`, `broughtBackBy`, and
`broughtBackByName` to a tech's line update, and lets a tech raise (or start)
a stock count in a location whose `kind` is `bay`, which Bring back needs to
put counted units from a van back in the job's bay. A tech still cannot raise
a count on a shelf, so Bring back to a shelf is warehouse and admin. On
2026-11-11 this whole block ran in the Firestore emulator (`firebase
emulators:start --only firestore --project demo-loadout`) with a browser
script that replayed the exact batches the app writes: a tech's Pick up (13
writes), Confirm a delivery (9), and Bring back to the bay (9, one of them a
new bay count) were allowed; a tech raising or starting a count on a shelf,
bringing back to a shelf, or changing `qtyNeeded` was refused; a warehouse
audit (`lastAuditedAt` on a location, an `adjust` movement, the count) was
allowed; accounting writing a movement, a count, a location, a job, a job
line, or a product was refused. 14 of 14 checks passed, so the 0.8.0 tech
Pick up and Confirm a delivery rules below are now checked too (the 0.7.0
unit check-in fields were not in this run). Still **not deployed**.
0.7.0 adds `clientId` and `holderNote` to a tech's unit update: a check-out
or check-in clears them on a unit that came in pulled on the inventory sheet,
and only writes them when the unit has them. Not checked in the emulator yet
and **not deployed**; until it is, a tech checking in a pulled unit is
refused, and an admin or warehouse account can do it.
0.5.2 changes three things, checked in the local Firestore emulator on a
scratch port (34 of 34 checks passing): `loadout_settings/counters` (the PO
number) may be created and bumped by warehouse and admin, holding only `po`
and who took it, and `po` only goes up; a warehouse or admin write to a box
may not change its `createdAt`, so a box write never replaces another box;
and a tech's unit update may also write `ticketNumber` and `clientName`
(Deliver to site and check-in), and a tech's box update `pickTicketNumber`.
**Not deployed.**
0.13.0 (PLAN 32.3) takes `loadout_orders` and its lines out of the wildcard
and gives them their own rules. A request (status `draft`) is created by
warehouse or admin with no approval or send-back fields. Only an admin sets
or changes `approvedAt`, `approvedBy`, `approvedByName`, `sentBackAt`,
`sentBackBy`, `sentBackByName`, and `sentBackNote`; a warehouse write may
leave them as they are or set them to null (Ask again, or a change that takes
the approval off), never set them. A draft becomes `ordered`, `partial`, or
`received` only when the result has `approvedAt`. A warehouse write to an
order line checks the order after the batch (`getAfter`): if it is still a
draft, its approval must be cleared, so an approved request cannot be edited
and then ordered on the old approval. Orders that are already ordered keep
shipments, receiving, notes, backorders, and cancel as before. Bring back and
Close job write the same shapes as 0.12.2, so the tech carve-outs did not
change. On 2026-11-13 this block ran in the local Firestore emulator with a
script that replayed the app's writes as admin, warehouse, tech, and
accounting: 52 of 52 cases passed (approve, send back, ask again, forged or
warehouse approvals refused, Mark ordered refused while waiting or sent back,
line edits with and without clearing the approval, pre-0.13.0 receiving and
cancel, a tech's Pick up, Confirm a delivery, and Bring back of one scanned
unit plus a count to the staging area, and a tech refused raising a shelf
count). **Not deployed.**
0.15.0 (PLAN 33.1 item 1) lets a tech do Return from a client. A tech's
line update may also write `qtyReturned`, `returnedAt`, `returnedBy`, and
`returnedByName`. A tech may raise a stock count on a location that is not a
staging area or a van (or start one there) only when the write names the job
line in `returnTicketId` and `returnLineId`, that line is for the same
product, and the same batch raises its `qtyReturned` by at least as much
(`getAfter`). So a tech still cannot raise a shelf count by itself, and a
counted return to a van or a staging area is refused. A unit going back in
stock with its condition and `return` movements with `reason` and
`reasonNote` already fit the tech unit and movement rules. On 2026-11-18 the
block ran in the local Firestore emulator with the app's own write sets:
65 of 65 cases passed (the 52 above, plus a tech, warehouse, and admin
return to a shelf, a new shelf row, and refusals for raising more than was
returned, naming a line that did not change, another product, a van, a
staging area, accounting, and a tech touching another line field).
0.18.0 (PLAN 34.1) lets a tech's update of a location, box, unit, or product
write `labelPrintedAt`, `labelPrintedBy`, and `labelPrintedByName` and
nothing else, with `labelPrintedBy` equal to their own sign-in id, so
printing a label can say who printed it. Locations had no tech update path,
so they get one limited to those three keys. Admin and warehouse already
write any field on these four collections (a box keeps its `createdAt`), so
`labelGen` and the `labelRetired*` fields need no new rule, and a
`label_retired` movement passes the movements rule. On 2026-11-19 the block
ran in the local emulator: 96 of 96 cases passed (the 72 earlier cases, a
tech stamping printed on each of the four collections, warehouse and admin
retiring labels, and refusals for a tech writing `labelGen` or
`labelRetired*`, stamping in someone else's name, adding another key, a
tech retiring a label, and accounting stamping).
0.19.0 (PLAN 34.2) adds the manager role. `loadoutBoss()` is admin or
manager; manager joins `loadoutWriter()`, `loadoutTech()`, and the item, box,
and product update functions, so a manager writes wherever warehouse does
(it already read everything, like accounting). The three order-approval
checks use `loadoutBoss()` instead of `loadoutRole() == 'admin'`, so a
manager approves and sends back requests. A manager writes every settings
document except `general` through `{key}`, and `general` in full except the
`access` map (Who sees what), which stays admin-only; roles and the roster
stay admin-only (`loadoutAdmin()`). On 2026-11-20 the block ran in the local
emulator: 131 of 131 cases passed (the 96 earlier cases and 35 new ones:
manager receiving, raising, approving, sending back, retiring a label,
editing items, boxes, products, locations, stock, and jobs, saving general
settings, the board, and the brand lists; refusals for a manager writing
`access`, deleting `general`, changing a role, adding a person, or writing a
movement in another name; warehouse still cannot approve or write `access`
or other general settings; tech and accounting cannot write `access`; admin
writes and clears `access` and makes a person a manager). The storage
rules below now include manager too: a manager uploads product photos like
warehouse and reads and lists backups like accounting (13 of 13 checks in
the local Storage and Firestore emulators, an inactive manager refused;
storage rules not deployed either).
**Not deployed.**
The owner of the Firebase project deploys it from `work/watchtower` with:

`firebase deploy --only firestore:rules --account frank@umbrellaautomation.com --project watchtower-6fbe1`

```
// -------- Loadout (work/loadout) --------
// Shop inventory. Shares THIS project's login like Backup Audits and
// Sundial. Data lives in loadout_* collections shared by everyone on
// the domain; what differs per person is the role on
// /loadout_users/{uid}: admin, manager, warehouse, tech, accounting,
// board. 0.19.0 (PLAN 34.2): manager writes wherever warehouse does and
// also approves order requests and saves settings; only an admin changes
// roles and the access map (Who sees what) in settings/general.
// Accounting and board appear in no writer list, so they only read.
// A signed-in account with no roster doc counts as tech; a paused one
// (active == false) counts as 'none' and only reads.
//
// Firestore allows a request when ANY matching statement allows it,
// so the wildcard match at the end leaves out the collections that
// have their own rules here. Without that, a warehouse user could
// update the append-only movements through the wildcard.
//
// loadoutRole() reads one document. exists() and get() on the same
// path count once toward the per-request lookup limit, and every rule
// below calls loadoutRole() once (the update rules bind it with let).
function loadoutRole() {
  let path = /databases/$(database)/documents/loadout_users/$(request.auth.uid);
  return !exists(path) ? 'tech'
    : (get(path).data.get('active', true) == true ? get(path).data.get('role', 'tech') : 'none');
}
function loadoutAdmin()  { return isMSPAdmin() && loadoutRole() == 'admin'; }
// 0.19.0: admin or manager, for order approval and settings
function loadoutBoss()   { return isMSPAdmin() && loadoutRole() in ['admin', 'manager']; }
function loadoutWriter() { return isMSPAdmin() && loadoutRole() in ['admin', 'manager', 'warehouse']; }
function loadoutTech()   { return isMSPAdmin() && loadoutRole() in ['admin', 'manager', 'warehouse', 'tech']; }
function loadoutOnly(keys) {
  return request.resource.data.diff(resource.data).affectedKeys().hasOnly(keys);
}
// techs may change the fields their scans touch, nothing else.
// 0.5.2: a unit also carries ticketNumber and clientName beside its
// ticket and job ids (PLAN 16 rule 3), so a tech's Deliver to site and
// check-in may write those two as well.
// 0.7.0: also clientId and holderNote, which a check-out or check-in clears
// on a unit that came in pulled on the inventory sheet.
// 0.18.0 (PLAN 34.1): printing a label stamps who printed it and when on
// the record. Techs print labels (Office, Labels), so a tech may write these
// three keys on their own, in their own name, and nothing about labelGen or
// a retired label. Admin and warehouse already write any field.
function loadoutPrintStamp() {
  return loadoutOnly(['labelPrintedAt', 'labelPrintedBy', 'labelPrintedByName'])
    && request.resource.data.get('labelPrintedBy', '') == request.auth.uid;
}
function loadoutItemUpdate() {
  let r = loadoutRole();
  return r in ['admin', 'manager', 'warehouse']
    || (r == 'tech' && loadoutPrintStamp())
    || (r == 'tech' && loadoutOnly(['status', 'holderUid', 'holderName', 'jobId', 'jobName',
         'clientName', 'clientId', 'holderNote', 'ticketId', 'ticketNumber', 'ticketLineId', 'locationId', 'locationName',
         'checkedOutAt', 'checkedInAt', 'condition', 'updatedAt']));
}
// 0.5.2: a box write never replaces another box. A new box is written
// with createdAt, so a write that would land on a label another device
// already took (two people receiving offline) changes createdAt and is
// refused, instead of overwriting that box's feet and shelf.
function loadoutKeepsCreated() {
  return request.resource.data.get('createdAt', null) == resource.data.get('createdAt', null);
}
function loadoutContainerUpdate() {
  let r = loadoutRole();
  return (r in ['admin', 'manager', 'warehouse'] && loadoutKeepsCreated())
    || (r == 'tech' && loadoutPrintStamp())
    || (r == 'tech' && loadoutOnly(['ftLeft', 'lastMark', 'status', 'pickTicketId', 'pickTicketNumber',
         'lastReadingAt', 'lastReadingBy', 'locationId', 'locationName', 'confirmLocation',
         // 0.16.0 (PLAN 33.1 item 3): a cut stamps the box with the job it was for
         'lastCutTicketId', 'lastCutJob']));
}
// a tech's cut or check-out moves the product's denormalized on-hand total
function loadoutProductUpdate() {
  let r = loadoutRole();
  return r in ['admin', 'manager', 'warehouse'] || (r == 'tech' && loadoutPrintStamp())
    || (r == 'tech' && loadoutOnly(['onHand', 'updatedAt']));
}

// Roster. A person's first sign-in writes their own doc as tech; the
// project's hardwired owner (backupsOwner() above, PLAN D2) may write
// it as admin. Everyone may refresh their own lastSeen and name;
// only admins change roles.
match /loadout_users/{uid} {
  allow read: if isMSPAdmin();
  allow create: if loadoutAdmin()
    || (isMSPAdmin() && request.auth.uid == uid
        && request.resource.data.email == request.auth.token.email.lower()
        && (request.resource.data.role == 'tech'
            || (request.resource.data.role == 'admin' && backupsOwner())));
  allow update: if isMSPAdmin()
    && ((request.auth.uid == uid && loadoutOnly(['lastSeen', 'name'])) || loadoutAdmin());
  allow delete: if loadoutAdmin();
}
// 0.19.0: a manager writes every settings doc but general, which has
// its own rule below (everything there except the access map).
match /loadout_settings/{key} {
  allow read: if isMSPAdmin();
  allow write: if loadoutAdmin() || (key != 'general' && loadoutBoss());
}
// Audit trail: append-only, and each entry names its own author.
match /loadout_movements/{id} {
  allow read: if isMSPAdmin();
  allow create: if loadoutTech() && request.resource.data.by == request.auth.token.email.lower();
  allow update, delete: if false;
}
match /loadout_items/{id} {
  allow read: if isMSPAdmin();
  allow create, delete: if loadoutWriter();
  allow update: if isMSPAdmin() && loadoutItemUpdate();
}
match /loadout_containers/{id} {
  allow read: if isMSPAdmin();
  allow create, delete: if loadoutWriter();
  allow update: if isMSPAdmin() && loadoutContainerUpdate();
}
match /loadout_products/{id} {
  allow read: if isMSPAdmin();
  allow create, delete: if loadoutWriter();
  allow update: if isMSPAdmin() && loadoutProductUpdate();
}
// 0.18.0 (PLAN 34.1): locations are written by warehouse and admin through
// the wildcard below; this adds only a tech's label-printed stamp.
match /loadout_locations/{id} {
  allow update: if isMSPAdmin() && loadoutRole() == 'tech' && loadoutPrintStamp();
}
// Pick tickets (0.2.0; the screens say Job since 0.8.0, the collection
// keeps its name). Tickets, their lines, clients, jobs, and proposals
// fall under the wildcard below (warehouse and admin write). These add
// only what a tech's Stage, Pick up, Confirm a delivery, and box cut
// for a ticket need. The board role is in no list, so it still only reads.
function loadoutTechOnly(keys) {
  return isMSPAdmin() && loadoutRole() == 'tech' && loadoutOnly(keys);
}
match /loadout_tickets/{tid} {
  // status and line counts are rewritten with every line change.
  // 0.8.0 (PLAN 18.7): a pick-up and a confirmed delivery also stamp
  // who and when on the ticket, and on the line how much is in the van
  // and why a line was left undelivered.
  allow update: if loadoutTechOnly(['status', 'summary', 'updatedAt',
    'pickedUpAt', 'pickedUpBy', 'pickedUpByName', 'deliveredAt', 'deliveredBy', 'deliveredByName']);
  // 0.9.0 (PLAN 20.2): Bring back lowers qtyPickedUp and stamps who and when.
  match /lines/{lineId} {
    allow update: if loadoutTechOnly(['qtyStaged', 'qtyDelivered', 'updatedAt',
      'qtyPickedUp', 'pickedUpAt', 'pickedUpBy', 'pickedUpByName', 'deliveryNote',
      'broughtBackAt', 'broughtBackBy', 'broughtBackByName',
      // 0.15.0 (PLAN 33.1 item 1): Return from a client raises qtyReturned and stamps who and when.
      'qtyReturned', 'returnedAt', 'returnedBy', 'returnedByName'])
      // 0.16.0: a tech may not raise qtyReturned above what was delivered on the line.
      && (request.resource.data.get('qtyReturned', 0) <= resource.data.get('qtyReturned', 0)
        || request.resource.data.get('qtyReturned', 0) <= request.resource.data.get('qtyDelivered', 0));
  }
}
// Pick up (0.8.0) and Deliver to site take counted units out of the bay: a tech may
// lower a stock count and change nothing else. 0.9.0 (PLAN 20.2): Bring back puts
// counted units from a van back into the job's bay, so a tech may also raise a count
// (or start one) in a location of kind bay, and nowhere else. Shelves stay with
// warehouse and admin through the wildcard below.
function loadoutIsBay(locId) {
  return get(/databases/$(database)/documents/loadout_locations/$(locId)).data.get('kind', '') == 'bay';
}
// 0.15.0 (PLAN 33.1 item 1): Return from a client puts delivered product back on a
// shelf. A tech may raise a count on a location that is not a staging area or a van,
// only by as much as the same batch raises qtyReturned on the job line the write
// names (returnTicketId, returnLineId), and only for that line's product.
function loadoutIsShelf(locId) {
  return !(get(/databases/$(database)/documents/loadout_locations/$(locId)).data.get('kind', '') in ['bay', 'van', 'vehicle']);
}
function loadoutReturnCovers(before) {
  let d = request.resource.data;
  let line = /databases/$(database)/documents/loadout_tickets/$(d.returnTicketId)/lines/$(d.returnLineId);
  return getAfter(line).data.get('productId', '') == d.productId
    && getAfter(line).data.get('qtyReturned', 0) - get(line).data.get('qtyReturned', 0) >= d.qty - before;
}
match /loadout_stock/{id} {
  allow update: if (loadoutTechOnly(['qty', 'updatedAt'])
      && (request.resource.data.qty < resource.data.qty || loadoutIsBay(resource.data.locationId)))
    || (loadoutTechOnly(['qty', 'updatedAt', 'returnTicketId', 'returnLineId'])
      && request.resource.data.qty > resource.data.qty
      && loadoutIsShelf(resource.data.locationId)
      && loadoutReturnCovers(resource.data.qty));
  allow create: if isMSPAdmin() && loadoutRole() == 'tech'
    && id == request.resource.data.productId + '__' + request.resource.data.locationId
    && request.resource.data.qty > 0
    && ((request.resource.data.keys().hasOnly(['productId', 'productName', 'locationId', 'locationName', 'qty', 'updatedAt'])
        && loadoutIsBay(request.resource.data.locationId))
      || (request.resource.data.keys().hasOnly(['productId', 'productName', 'locationId', 'locationName', 'qty', 'updatedAt', 'returnTicketId', 'returnLineId'])
        && loadoutIsShelf(request.resource.data.locationId)
        && loadoutReturnCovers(0)));
}
// Warehouse may pin tickets to the wall board (Show on board) and save
// the CSV column mapping; the rest of settings stays admin-only above.
match /loadout_settings/board {
  allow create: if loadoutWriter()
    && request.resource.data.keys().hasOnly(['ticketIds', 'updatedAt', 'updatedBy', 'updatedByName']);
  allow update: if loadoutWriter()
    && loadoutOnly(['ticketIds', 'updatedAt', 'updatedBy', 'updatedByName']);
}
match /loadout_settings/importMap {
  allow write: if loadoutWriter();
}
// 0.5.2: the shared PO number counter. Warehouse and admin take the next
// number in the same transaction as the PO it numbers; it holds only the
// number and who took it, and it only goes up.
match /loadout_settings/counters {
  allow create: if loadoutWriter()
    && request.resource.data.keys().hasOnly(['po', 'updatedAt', 'updatedBy', 'updatedByName'])
    && request.resource.data.po is int;
  allow update: if loadoutWriter()
    && loadoutOnly(['po', 'updatedAt', 'updatedBy', 'updatedByName'])
    && request.resource.data.po is int
    && request.resource.data.po > resource.data.po;
}
// A vendor typed on a purchase order (0.3.0) joins the vendor list in
// settings/general. Warehouse may add to that list and nothing else
// there; the rest of general stays admin-only above.
match /loadout_settings/general {
  allow create: if loadoutWriter()
    && request.resource.data.keys().hasOnly(['vendors', 'updatedAt', 'updatedBy', 'updatedByName']);
  allow update: if loadoutWriter()
    && loadoutOnly(['vendors', 'updatedAt', 'updatedBy', 'updatedByName']);
  // 0.19.0 (PLAN 34.2): a manager saves Settings like an admin, but the
  // access map (Who sees what) stays admin-only.
  allow create: if loadoutBoss() && !request.resource.data.keys().hasAny(['access']);
  allow update: if loadoutBoss()
    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['access']);
}
// 0.13.0 (PLAN 32.3): a draft PO is an order request. An admin approves
// it (approvedAt, approvedBy, approvedByName) or sends it back with a
// note (sentBackAt, sentBackBy, sentBackByName, sentBackNote). Warehouse
// and admin still raise and edit requests; only an admin sets or changes
// those seven fields, and anyone else may only clear them (null), which
// is what Ask again and an edit of an approved request write. A request
// leaves draft for ordered, partial, or received only when the result
// carries an approval. Orders already past draft are not checked here,
// so POs ordered before 0.13.0 keep their shipments, receiving, notes,
// backorders, and cancel. Techs and accounting write no orders.
// 0.19.0 (PLAN 34.2): a manager approves and sends back like an admin
// (loadoutBoss).
function loadoutSameOrNull(k) {
  return request.resource.data.get(k, null) == null
    || request.resource.data.get(k, null) == resource.data.get(k, null);
}
function loadoutApprovalKept() {
  return loadoutSameOrNull('approvedAt') && loadoutSameOrNull('approvedBy')
    && loadoutSameOrNull('approvedByName') && loadoutSameOrNull('sentBackAt')
    && loadoutSameOrNull('sentBackBy') && loadoutSameOrNull('sentBackByName')
    && loadoutSameOrNull('sentBackNote');
}
function loadoutNoApproval() {
  let d = request.resource.data;
  return d.get('approvedAt', null) == null && d.get('approvedBy', null) == null
    && d.get('approvedByName', null) == null && d.get('sentBackAt', null) == null
    && d.get('sentBackBy', null) == null && d.get('sentBackByName', null) == null
    && d.get('sentBackNote', null) == null;
}
function loadoutLeavesDraftApproved() {
  return resource.data.get('status', '') != 'draft'
    || request.resource.data.get('status', '') in ['draft', 'cancelled']
    || request.resource.data.get('approvedAt', null) != null;
}
match /loadout_orders/{oid} {
  allow read: if isMSPAdmin();
  allow create: if loadoutWriter()
    && request.resource.data.get('status', '') == 'draft'
    && (loadoutBoss() || loadoutNoApproval());
  allow update: if loadoutWriter()
    && (loadoutBoss() || loadoutApprovalKept())
    && loadoutLeavesDraftApproved();
  allow delete: if loadoutWriter();
  // order lines: a non-admin's write may not leave an approved request
  // behind, so changing a request's lines takes its approval off in the
  // same batch.
  match /lines/{lid} {
    allow read: if isMSPAdmin();
    allow write: if loadoutWriter()
      && (loadoutBoss()
          || getAfter(/databases/$(database)/documents/loadout_orders/$(oid)).data.get('status', '') != 'draft'
          || getAfter(/databases/$(database)/documents/loadout_orders/$(oid)).data.get('approvedAt', null) == null);
  }
}
// Everything else under loadout_* (stock, locations, clients, jobs,
// proposals, tickets, and shipments): everyone on the domain reads,
// warehouse and admin write. Orders have their own rules above (0.13.0).
// Techs write none of the order collections; receiving is warehouse and
// admin. The prefix check keeps this from touching any other
// tool's collections.
match /{coll}/{docId} {
  allow read: if isMSPAdmin() && coll.matches('loadout_.*');
  allow write: if coll.matches('loadout_.*')
    && !(coll in ['loadout_users', 'loadout_settings', 'loadout_movements',
                  'loadout_items', 'loadout_containers', 'loadout_products',
                  'loadout_orders'])
    && loadoutWriter();
  // subcollections (ticket lines; order lines have their own rule
  // above). {rest=**} sits under a named segment because a bare
  // {sub=**} also matches zero segments, which would re-match the
  // parent documents and undo the exclusion above.
  match /{subcoll}/{rest=**} {
    allow read: if isMSPAdmin() && coll.matches('loadout_.*');
    allow write: if coll.matches('loadout_.*') && coll != 'loadout_orders' && loadoutWriter();
  }
}
```

### The access gate and its saved test (0.20.0)

Every `loadout_*` read and write now also passes the app's switch
(`loadoutGateOk('inventory')` or `loadoutGateOk('maps')`), a person can
always read their own roster entry and `loadout_settings/gate`, clients and
jobs are readable through either app's switch, only an admin writes `apps`
or `gate`, and only the owner (`backupsOwner()`) changes an admin's entry or
makes someone an admin (the owner can do that even while their own entry is
not admin, so an entry Maps created as tech can be set back). PLAN 36.3 and 36.10 have the details and the lookup
count (at most 5 per request, a tech's return from a client).

The rules are now proved by a saved test instead of prose:
`loadout/rules-test/gate.test.mjs`. It needs Node 18 or later and the
Firebase CLI, and no npm packages. It talks to the Firestore emulator with
made-up people and wipes that emulator's data first; it refuses to run
against anything but an emulator on this computer.

```
cd T:\ClaudeCodeRepo\work\watchtower
firebase emulators:exec --only firestore --project demo-loadout "node T:/ClaudeCodeRepo/devriz/loadout/rules-test/gate.test.mjs"
```

That uses `work/watchtower/firebase.json`, so the rules file is the real
one, on the emulator's default port 8080. Where 8080 is taken (it is on the
office PC), pass `--config <firebase.json>` with another Firestore port and
`"firestore": { "rules": "T:/ClaudeCodeRepo/work/watchtower/firestore.rules" }`;
without that rules line no rules load and the test stops at its first
checks. It prints a table per switch
state (+ allowed as expected, . refused as expected, X wrong), the cases
that differ from the 0.19.1 rules with the reason for each, and the PASS and
FAIL counts, and exits 1 on any failure. `--quiet` drops the tables.
Result on 2026-12-02: 3,981 pass, 0 fail (81 operations, 10 people, 5
switch states); 46 cases differ from 0.19.1, all of them PLAN 36 changes
(a paused account no longer reads; a self-created entry cannot carry
`apps`; only an admin writes the gate doc, and its shape is checked; only
the owner changes an admin).

### Storage rules (0.5.0, backups 0.6.1)

Product photos live in Firebase Storage in the same project, under
`loadout/products/{productId}.jpg`. The rules are in `../watchtower/storage.rules`
(new in 0.5.0, holding only the Loadout block), and `../watchtower/firebase.json`
gained the matching `storage` entry. Admin and warehouse (read from the
`loadout_users` roster, the same way the Firestore rules do) may add, replace,
and delete a photo; anyone signed in with a verified `@umbrellaautomation.com`
account may read one. Each file must be under 2 MB and JPEG, PNG, or WebP, by
both its content type and its name. Tested in the local Storage and Firestore
emulators (25 of 25 checks passing: role, paused account, no roster doc,
outside account, unverified email, type, name, size at the 2 MB edge, other
paths, read, and delete); it is **not deployed**. Before the first deploy the
owner turns on Storage for `watchtower-6fbe1` in the Firebase console (the
default bucket `watchtower-6fbe1.firebasestorage.app` the app already names).
The first deploy of a rule that reads Firestore also asks to let Storage read
Firestore; answer yes. Deploy from `work/watchtower` with:

`firebase deploy --only storage --account frank@umbrellaautomation.com --project watchtower-6fbe1`

0.6.1 adds the nightly backups, `loadout/backups/YYYY-MM-DD/<collection>.csv`,
written by loadout-worker through its service account (which skips these
rules). `loadoutReader()` lets admin and accounting read them, reading the
roster exactly as `loadoutWriter()` does; nobody may write them from the app.
A list of the day folders is a list request one level up, on
`loadout/backups/`, which the per-file match does not cover, so a second
match allows only `list` there for the same two roles. Checked in the local
Storage and Firestore emulators: admin and accounting read, download, and
list both levels; warehouse, tech, an account with no roster doc, a paused
admin, an outside account, and a signed-out request get 403 on all of them;
nobody can write or delete. Not deployed; until it is, the Backups tab shows
its "Storage rules do not allow your role" message. Since 0.19.0 (PLAN 34.2)
both `loadoutWriter()` and `loadoutReader()` also accept manager, so a
manager uploads photos like warehouse and reads backups like accounting.

```
rules_version = '2';

// Umbrella Automation - watchtower-6fbe1 project
// Cloud Storage security rules.
//
// Only Loadout (work/loadout) stores files in this project so far: one
// photo per catalog product, and the nightly CSV backups loadout-worker
// writes. A path no block matches is denied, so nothing else in the
// bucket is reachable. A tool that adds files later adds its own block
// beside this one.

service firebase.storage {
  match /b/{bucket}/o {

    // -------- Loadout (work/loadout) --------
    // Same domain check as isMSPAdmin() in firestore.rules.
    function loadoutSignedIn() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email.matches('.*@umbrellaautomation[.]com');
    }
    // Admin, manager, and warehouse, read from the Loadout roster in
    // Firestore (manager uploads product photos like warehouse since Loadout
    // 0.19.0, PLAN 34.2). A missing roster doc counts as tech and a paused
    // one (active == false) as nobody, exactly as loadoutRole() does in
    // firestore.rules.
    function loadoutWriter() {
      let path = /databases/(default)/documents/loadout_users/$(request.auth.uid);
      return loadoutSignedIn()
        && firestore.exists(path)
        && firestore.get(path).data.get('active', true) == true
        && firestore.get(path).data.get('role', 'tech') in ['admin', 'manager', 'warehouse'];
    }
    // Admin, manager, and accounting: the roles that see the Console, where
    // the Backups tab lists the nightly files (manager reads backups like
    // accounting since Loadout 0.19.0, PLAN 34.2). Reads the roster exactly
    // as loadoutWriter() does.
    function loadoutReader() {
      let path = /databases/(default)/documents/loadout_users/$(request.auth.uid);
      return loadoutSignedIn()
        && firestore.exists(path)
        && firestore.get(path).data.get('active', true) == true
        && firestore.get(path).data.get('role', 'tech') in ['admin', 'manager', 'accounting'];
    }
    // Product photos: loadout/products/{productId}.{jpg|jpeg|png|webp}.
    // The app shrinks a photo to 1200 px and uploads JPEG; the rule holds
    // the line at 2 MB and the three image types whatever the client does.
    match /loadout/products/{file} {
      allow read: if loadoutSignedIn();
      allow create, update: if loadoutWriter()
        && file.matches('[A-Za-z0-9_-]+[.](jpg|jpeg|png|webp)')
        && request.resource.size < 2 * 1024 * 1024
        && request.resource.contentType in ['image/jpeg', 'image/png', 'image/webp'];
      allow delete: if loadoutWriter();
    }
    // Nightly backups (loadout-worker 0.2.0): loadout/backups/YYYY-MM-DD/
    // <collection>.csv. Every collection is in them, the roster and costs
    // included, so only admin, manager, and accounting may read or list them. The
    // worker writes and prunes through its service account, which skips
    // these rules, so no one writes here from the app.
    match /loadout/backups/{day}/{file} {
      allow read: if loadoutReader();
      allow write: if false;   // only the worker writes, through the service account
    }
    // Listing the days themselves (the Backups tab's first call) is a list
    // one level up, which the match above does not cover: a list request
    // on loadout/backups/ is checked against loadout/backups/{day}. Only
    // list is allowed here; nothing is stored at that level.
    match /loadout/backups/{day} {
      allow list: if loadoutReader();
    }
  }
}
```

## Worker

`worker/` is loadout-worker, a Cloudflare Worker on the umbrella account. It
takes accepted Portal proposals from a Zap (PLAN section 6, T1) and writes the
proposal, the job, and its lines with the same ids the CSV import uses,
flagged `needsReview` until someone looks. Every night at 09:00 UTC it writes
one CSV per collection to this project's Storage bucket under
`loadout/backups/YYYY-MM-DD/` and deletes days older than 90 (PLAN section 16
rule 7); Office, Backups lists them for admin, manager, and accounting. It
writes through a service account, so the Firestore rules do not change and
the Storage rules only need to let those roles read. The
Portal API intake (T2) is a stub until D1 is answered. Secrets, owner setup,
the Zap, and deploy steps are in `worker/README.md`.

## Maps (beta)

Maps shows where each piece of equipment went, on the client's own floor
plan. Upload the plan PDF, drag access points, switches and UPS units onto
it where they were installed, then send a marked-up PDF, a picture, or a
list. It is built for a phone on site and works with no signal once a plan
has been opened. PLAN section 35 is the spec; 35.14, 35.15.9, 35.15.10, 35.16.6, 35.17.8, 35.18, 35.19 and 35.20.8 list what was built.

- Address: `https://devriz.umbrellaautomation.com/loadout/maps/` (not linked
  from Loadout yet; people get the address). `noindex, nofollow`.
- Its own file and version: `maps/index.html`, Maps 0.9.0 beta.
- Opening screens (0.4.0): Clients, then the client's page (its buildings,
  Add building, and the floor plans not in a building yet), then a
  building's page (its floors and floor plans, Add floor plan), then the
  floor plan itself. Add client starts a new one. Each step can be sorted.
  Search finds a client, building, floor, floor plan, plan file name or MAC
  address. The screens say "floor plan"; the code still says sheet.
- Sign-in: the same Google sign-in, Firebase app and offline cache as
  Loadout, so someone signed in to Loadout is already signed in to Maps.
  The role comes from `loadout_users/{uid}` (Maps only reads it; no doc
  counts as tech). Admin, manager, warehouse and tech edit; accounting opens
  maps and uses Output; board and paused accounts are turned away.
- Device types: UniFi access point, UniFi 24-port switch, UniFi rack-mount UPS
  (the `TYPES` table; one entry per new type). Labels number themselves per
  type per map (AP-01, SW-01, UPS-01) and can be edited. The screen says
  "device"; the code and the collections still say item.
- Racks (0.2.0): a Rack (RACK-01) is placed like a device but holds devices.
  Switches and UPS units go in it; access points do not. A device in a rack is
  not drawn on the plan; the rack shows how many it holds, and its panel lists
  them in order with their notes.
- Saving: no Save button. Each change goes into a journal on the device
  first (`loadout.maps.journal.<uid>` in localStorage), then to the cloud
  about half a second later; the journal entry goes only when the cloud
  confirms. The status line says Saved, Saving..., Offline (with how many
  changes are waiting), or Could not save.
- Limit: 10 MB per PDF in the beta. Plans are stored in Firestore in
  900,000-byte pieces, because reading a file back from Storage inside the
  page needs a bucket setting that is not there today. All plan reads and
  writes go through one `PlanStore` object, so moving to Storage later
  changes one place.
- Demo: `maps/?demo=1` needs no sign-in and loads no Firebase code. It opens
  on made-up clients ("Demo client 1" with two buildings, one of them
  empty; "Demo client 2" with five older one-plan maps to try "Not in a
  building yet" and the move; "Demo client 3" with nothing yet) and a
  "Sample office" that is not a Loadout client, all on a plan drawn in
  code, and "Demo campus" (0.7.0) with a made-up site picture drawn in code
  (two of its three buildings traced), and keeps everything in this browser (IndexedDB),
  with the banner "Demo. Kept in this browser only."
  `?demo=1&role=accounting` (or another role) shows that role's view.
- Testing the real data path: `maps/?emu=1` works only on `127.0.0.1` or
  `localhost` and talks to the local Auth and Firestore emulators (project
  `demo-loadout`) with a test sign-in by email. It cannot switch on at the
  live address.

### Maps data

| Collection | Fields |
| --- | --- |
| `loadout_maps/{mapId}` | `name`, `clientId`, `clientName`, `sheetCount`, `counts` (`{ap, switch24, ups, rack}`; maps made before 0.2.0 have no `rack` until their next change), `outline` (0.3.0: one entry per sheet, `{ id, name, building, floor, order, devices, racks, fileName, page, editedAt }`; `page` is the page number in a multi-page file, 0 for a one-page file; `editedAt` is the last change to the sheet or anything on it, in ms; 0.14.3: `editedByName` beside it, who made that change, left out on an entry written before 0.14.3), `macs` (0.3.0: `{ mac, id, sheetId, label }` per device with a MAC address, for search), `buildings` (0.4.0: `[{ name }]`, the client's buildings in Plan order, empty ones too; kept on the client's own container, its oldest doc; 0.7.0: an entry may carry `outline`, the building traced on the site picture as a flat list `[x0, y0, x1, y1, ...]`, each a fraction 0 to 1 of the picture's width and height, at most 60 corners; 0.8.0: an entry may also carry `photo`, the outside of the building, `{ fileId, fileName, w, h, thumb, updatedAt (ms), updatedBy, updatedByName }` (and from 0.14.2 `takenAt`, as for a rack photo), with `thumb` a small JPEG data URL under 6,000 characters; 0.11.0: an entry may also carry `note`, plain text up to 500 characters with line breaks, and `floorNotes`, `{ <floor key>: note }` with the same limits, keyed by the floor's case-blind, space-blind name), `address` (0.8.0: the client's address, plain text, at most 200 characters), `note` (0.11.2: the client's site notes, plain text, at most 1,000 characters, line breaks kept), `noteAddedAt`/`noteAddedBy`/`noteAddedByName` and `noteUpdatedAt`/`noteUpdatedBy`/`noteUpdatedByName` (0.11.2: when and by whom the note was added and last changed), `logo` (0.8.0: `{ fileId, fileName, w, h, thumb, updatedAt (ms), updatedBy, updatedByName }`, `thumb` under 8,000 characters), `mainPhoto` (0.8.1: the same fields, a JPEG of at most 1280 px, `thumb` under 6,000 characters; 0.14.2: and `takenAt` as above; a logo never has one), `cardShow` (0.8.0: `logo`, `photo` or `plan`; missing = automatic), `site` (0.7.0: the client's site picture, `{ fileId, fileName, w, h, updatedAt (ms), updatedBy, updatedByName }`; `w` and `h` are the stored picture's pixels), `archived`, `thumb`, `createdAt/By/ByName`, `updatedAt/By/ByName` |
| `loadout_map_sheets/{sheetId}` | `mapId`, `mapName`, `name`, `order`, `fileId`, `fileName`, `filePages` (0.3.0: pages in that file), `page`, `widthPt`, `heightPt` (the displayed page), `rotate`, `itemScale`, `locked`, `lockedAt/By/ByName`, `thumb`, `building`, `floor` (0.3.0: plain text, empty = not set; compared case-blind and space-blind, the first spelling kept), `turn` (0.6.0: 0, 90, 180 or 270, a clockwise quarter turn of how the floor plan is shown; missing = 0; device `x`, `y` stay in the unturned page), `thumbTurn` (0.6.0: the turn `thumb` was made at; missing = 0), `north` (0.12.0: degrees clockwise from the up of the unturned page to north, 0 up to under 360; missing = not set), `northLocked` (0.12.0: true once saved), `northSetAt/By/ByName` (0.12.0: who set it and when), `createdAt/By/ByName`, `updatedAt/By/ByName` |
| `loadout_map_items/{itemId}` | `mapId`, `sheetId`, `type` (`ap`, `switch8`, `switch16`, `switch24`, `switch48`, `ups`, `rack`), `typeName`, `label`, `note`, `x`, `y` (0 to 1 of the displayed page), `size` (0.4 to 4), `locked`, `createdAt/By/ByName`, `updatedAt/By/ByName`; a device inside a rack also has `rackId` (the rack's item id), `rackLabel` (the rack's label, rewritten when it changes) and `rackOrder` (its place, top to bottom), with `x`, `y` set to the rack's and `size` 1. Taking it out deletes the three fields. From 0.19.0 a device in a rack may also carry `rackU` (the lowest U it takes, a whole number), `rackUs` (its height in U; missing means 2 for a UPS and 1 otherwise) and `rackSide` (`front`, `rear` or `full`; missing means `full`, from 0.19.2); taking it out, putting it in another rack, or moving it to another floor plan deletes them. A rack may carry `heightU` (1 to 60; missing means not set, and Rack view asks) and `ascending` (false puts U1 at the top; missing means U1 at the bottom). From 0.20.0 a rack may carry `rackBlocks`, the reserved slots and the gear that is not a device: `[{ id, kind, label, u, us, side }]`, `kind` one of `reserved`, `patch`, `shelf`, `cable`, `blank`, `other`, `u` the lowest U, `us` the height, `side` as `rackSide`; missing means none. A device's `history` may have `rackslot` entries (`{ rack, from, to }`, each like "U7-8 rear", empty when not placed). A `rackId` that names no rack on the same sheet counts as loose. From 0.3.0 a device (never a rack) may carry `mac` (`AA:BB:CC:DD:EE:FF`) and `installedOn` (`YYYY-MM-DD`); empty or missing means not set. From 0.10.0 a rack may carry `photo` (`{ fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`, and from 0.14.2 `takenAt`, the camera's local date and time as text `YYYY-MM-DDTHH:MM:SS`, left out when the picture had none; a JPEG of at most 1600 px stored like a building photo with its file doc `kind: "rack"`, plus a small inline `thumb` under 9,000 characters); removing it deletes the field and the stored file. From 0.11.0 a device (never a rack) may carry `spot` (its exact spot, plain text up to 120 characters; empty or missing means not set), and any device or rack may carry `history` (oldest first, at most 40 entries, the first always kept: `{ at (ms), by, byName, what, ... }` with `what` one of `placed`, `floorplan`, `rackmoved`, `rackin`, `rackout`, `moved`, `label`, `type`, `mac`, `installed`, `spot` (and from 0.14.0 `wired`); names are stored as they were at the time), written in the same write as the change it records. From 0.14.0 a device (never a rack) may carry `uplink` ("Wired to": `{ rackId, rackLabel, switchId, switchLabel, port }`, always all five strings, any empty, `port` up to 12 characters; missing means not set; the labels are rewritten when that rack or switch is renamed), and `type` may also be `switch8`, `switch16` or `switch48` (8, 16 and 48-port switches; all switches share the SW labels). |
| `loadout_map_files/{fileId}` | `mapId`, `fileName`, `bytes`, `pages`, `chunks`, `sha256`, `createdAt/By/ByName`; a site picture's file (0.7.0) also has `kind: "site"` and is a JPEG, `pages` 1; a building photo's file (0.8.0) has `kind: "building"`, a JPEG of at most 1280 px, `pages` 1; a logo's file (0.8.0) has `kind: "logo"`, a JPEG of at most 800 px on white; a main photo's file (0.8.1) has `kind: "main"`, a JPEG of at most 1280 px |
| `loadout_map_file_chunks/{fileId}_{0000}` | `fileId`, `mapId`, `index`, `data` (Firestore bytes, up to 900,000), `createdBy` |

Map ids are a slug of the name plus a short random tail; sheet ids a slug of
the sheet name plus a tail; items get random ids. `counts`, `sheetCount`,
`outline` and `macs` are recomputed from the loaded items and sheets and
written with the item changes, only when they changed, and at most once every
10 seconds while someone keeps editing. A map made before 0.3.0 gets its
`outline` the first time someone who can edit opens it or its client.
From 0.4.0 each client's floor plans belong in one map doc, the client's
oldest. Moving a floor plan into it changes `mapId` in place on the floor
plan, its items, its file doc and its chunk docs (one batch; ids, authors and
times stay; a clashing device label gets the next free number), and an older
map doc left with no floor plans and no items is deleted.

### Maps rules

Since Maps 0.13.0 (Loadout 0.20.0) every Maps read and write also needs the Maps switch (`loadoutGateOk('maps')`), and Maps writes a missing roster entry as tech; see "The access gate and its saved test" under Rules and PLAN section 36. The block below is as it was in 0.12.0.

This block sits in `../../work/watchtower/firestore.rules` just before the
`loadout_*` wildcard, and the wildcard now leaves the five Maps collections
out of both its read and its write list (otherwise board could read them,
and warehouse could write them past the shape checks). Checked in the
Firestore emulator on 2026-11-29: 77 of 77 cases, covering admin, manager,
warehouse, tech, accounting, board, a paused account, an account with no
roster doc and an outside-domain account, with the app's real write shapes
(server timestamps, `Bytes` chunks of 900,000 bytes), plus 11 existing
Loadout paths that still behave as before. **Not deployed.**

```
// Maps (loadout/maps 0.1.0 beta, PLAN 35): client floor plans with the
// installed equipment placed on them. Five flat collections. Read: the
// roles that may open Maps (admin, manager, warehouse, tech, accounting;
// not board, not a paused account). Write: admin, manager, warehouse,
// tech (loadoutTech). Cheap shape checks keep a bad client from writing
// an item off the page or a chunk that is not bytes. Every create names
// its own author. The wildcard below leaves these five out, read and write.
function loadoutMapsReader() {
  return isMSPAdmin() && loadoutRole() in ['admin', 'manager', 'warehouse', 'tech', 'accounting'];
}
function loadoutMapsByMe() {
  return request.resource.data.get('createdBy', '') == request.auth.uid;
}
function loadoutMapItemShape() {
  let d = request.resource.data;
  return d.get('mapId', null) is string && d.get('sheetId', null) is string
    && d.get('type', null) is string
    && d.get('x', null) is number && d.x >= 0 && d.x <= 1
    && d.get('y', null) is number && d.y >= 0 && d.y <= 1
    && d.get('size', null) is number && d.size >= 0.4 && d.size <= 4;
}
function loadoutMapChunkShape() {
  let d = request.resource.data;
  return d.get('fileId', null) is string && d.get('index', null) is int
    && d.get('data', null) is bytes;
}
match /loadout_maps/{id} {
  allow read: if loadoutMapsReader();
  allow create: if loadoutTech() && loadoutMapsByMe();
  allow update, delete: if loadoutTech();
}
match /loadout_map_sheets/{id} {
  allow read: if loadoutMapsReader();
  allow create: if loadoutTech() && loadoutMapsByMe();
  allow update, delete: if loadoutTech();
}
match /loadout_map_items/{id} {
  allow read: if loadoutMapsReader();
  allow create: if loadoutTech() && loadoutMapsByMe() && loadoutMapItemShape();
  allow update: if loadoutTech() && loadoutMapItemShape();
  allow delete: if loadoutTech();
}
match /loadout_map_files/{id} {
  allow read: if loadoutMapsReader();
  allow create: if loadoutTech() && loadoutMapsByMe();
  allow update, delete: if loadoutTech();
}
match /loadout_map_file_chunks/{id} {
  allow read: if loadoutMapsReader();
  allow create: if loadoutTech() && loadoutMapsByMe() && loadoutMapChunkShape();
  allow update: if loadoutTech() && loadoutMapChunkShape();
  allow delete: if loadoutTech();
}
```

### Maps 0.31.0 (2026-12-28)

A list is quick to read, but it does not show how a building hangs together.
The Topology page now has three views of the same devices, and you pick the one
that fits the question.

- Outline is the list from the last release. Best on a phone, and to look up one
  device.
- Tree is a drawing that starts where the internet comes in. Best to follow a
  cable from switch to switch, with the port on each line.
- Floors has a band for each floor, the highest on top, with its racks and what
  their switches feed. A thick line is an uplink that crosses floors. Best to
  see what is where.
- Outline, Tree and Floors stand beside the title. On a phone it is one button
  that opens a menu.
- A computer opens the view you used last. A phone opens in Outline. The view is
  part of the address, so a reload or a link you share shows the same one.
- Changing the view keeps the device you picked, Find, the floor, the port
  numbers and what you folded.
- Drag to move a drawing. Scroll, pinch or use the buttons to zoom. The last
  button fits everything on screen, beside the details panel when that is open.
- A device you pick always comes to a free spot, never under a button or the
  panel.
- The page still only reads what Maps has recorded. Reports are the same as
  before. PLAN section 35.51.

### Maps 0.30.0 (2026-12-28)

When something loses its network you want to know what it hangs on: which
switch, which port, and what is between it and the internet. Maps had those
facts, but spread over the Details of each device. Now a building has one page
that puts them together.

- The building page has a Topology button, for everyone who can open Maps. The
  More menu of a floor plan has "Topology of this floor".
- It is a list that folds. It starts where the internet comes in, with each
  switch and what is plugged into it below, over all floors of the building.
- Pick a device and its cable path lights up, back to the internet or the first
  switch. The panel shows what is recorded about it. "Show on floor plan" takes
  you to it, and Back brings you back to the same place.
- Find works with a name, a MAC address, a rack or an exact spot. You can show
  one floor, fold switches and hide the port numbers.
- What is missing is said: a switch with no uplink recorded, a switch that is no
  longer there, two switches that feed each other.
- If a floor plan cannot be loaded, the page names it, says the list is not
  complete and offers Try again.
- The page only reads. It shows what Maps has recorded, not whether a device is
  working. Reports are the same as before. PLAN section 35.50.

### Maps 0.29.0 (2026-12-28)

Maps knew which switch a switch is wired to, and the port at the other end. It
did not know which of its own ports the cable uses, or where the internet comes
into the building. Those are the first things you look for when the network is
down. Now a switch can say both.

- A switch's Details have "Uplink" in place of "Wired to". Pick Another switch
  or Internet (ISP). Clear takes the choice off again.
- "Port on this switch" is new. Type it like any other port: 24, 1/0/24 or
  SFP 1. It is optional.
- Internet (ISP) marks the switch the internet line is plugged into. More than
  one switch can have it, for a site with two providers.
- Maps says when a port is already used, both ways: by a device wired to this
  switch, or by the other switch's uplink or internet line. You can still save.
- The runbook says where the internet comes in, at the top of the network part.
- The port tables of the runbook and the internal report list the uplink port
  and the internet port. The network diagram of every report has an Internet
  mark over the switch.
- The internal report no longer lists a switch marked Internet as not wired.
- The CSV has two new columns at the end: uplink_type and uplink_port.
- Switches you already wired read as Another switch. Nothing changes in a report
  until you fill in something new. PLAN section 35.49.

### Maps 0.28.0 (2026-12-28)

The photos and papers of a rack live in Google Drive, and the facts about a
client live in a Google Sheet. Until now you had to go and look for them. Now
they are one tap away, from the rack and from the client's page.

- A rack can have one Google Drive link. It shows in the rack panel as "Open in
  Google Drive", on the line that counts the devices.
- A client can have one "Client info sheet" link. It shows as a small button by
  the address.
- An admin or manager adds, changes and removes them: the rack's in the rack
  panel's More menu, the client's in Edit. Everyone else sees a link when there
  is one, and nothing when there is none.
- Only https links to drive.google.com and docs.google.com are kept. Anything
  else is refused, and the form says why.
- The rack's link moves with the rack. Undo and Redo work on it, and the rack's
  history says when it was added, changed or removed.
- When two clients are put together, the link of the client you keep stays. If
  it has none, the other one's comes along.
- Maps only keeps the address. Who may open the file is set in Google Drive.
- The links are not in the reports, the runbook, the CSV or the pictures.
  PLAN section 35.48.

### Maps 0.27.0 (2026-12-27)

The circles on the site overview were numbered by the order of the building
list, so "1" could land on a building whose own name says 3. And the photo of a
building was only a small picture in the page's head, even on a wide screen.

- An admin or manager can now choose each building's number: "Number the
  buildings" in the More menu of the site overview. A number is up to 4
  characters, digits with one letter at most, such as 12A.
- A building with no chosen number takes the next free one, in the order of the
  list. If nobody chooses anything, the overview looks as it did before.
- "Use the numbers in the names" fills the fields from names like Building 3.
  Nothing is saved until you press Save. "Clear all" goes back to automatic.
- Two buildings cannot be saved with the same number. The dialog names them.
- The number belongs to the building. It stays when the building is renamed or
  its outline changes. In a merge the kept building's number stays.
- The list under the picture is in number order.
- On a wide screen the building page shows the photo as a low banner. Click it
  to see the whole photo. Phones and small tablets keep the small picture.
  PLAN section 35.47.

### Maps 0.26.1 (2026-12-27)

In the client report, the "Counts by kind" boxes could land alone on an almost
empty page when they did not fit under the device table.

- The counts now always share a page with the last rows of the table.
- When a slightly smaller floor plan picture is enough to get the picture, the
  table and the counts on one page, the picture is made smaller, by a fifth at
  the most.

Nothing was added to or taken out of the report. The runbook and the internal
report are unchanged.

### Maps 0.26.0 (2026-12-27)

The client report covered one floor plan or everything in the open map. A
floor kept in another map of the same client was missed, and nothing said so.

- The client report now covers this floor plan, this floor or this building,
  like the reports for our own staff. A floor kept in another map is included.
  A line under Covers says what the choice includes.
- "This floor plan" is still the first choice. "All floor plans" is there only
  when the open map has floor plans outside the building.
- This PDF goes to the customer, so it is never made with a gap you do not know
  about. If a floor, a plan picture or a rack photo cannot be loaded, the
  dialog names it. You can try again, or make the PDF without it. Then the
  cover and the contents list only what is in the PDF.
- If this floor plan is the only one covered and it cannot be loaded, you get
  an error, as before.
- The key under the network diagram could run into the right margin. It now
  goes on to the next line in all three reports. PLAN section 35.45.

### Maps 0.25.0 (2026-12-27)

The client report leaves out what only we should see, so there was no single
PDF with everything in it, and no list of what was never filled in. Gaps such
as a missing MAC address were found one device at a time.

- Output has a new "Internal report" button under "For our own staff", next to
  "Runbook". It has everything in the client report except the sign-off, plus
  MAC addresses, wiring, notes, who placed and changed each device, the racks
  with their U positions, the ports per switch, and whether each floor plan is
  locked.
- Each floor plan gets a "Needs attention" list: the device, what is missing
  and where it is. The first page says how many devices are on those lists.
- The list leaves out what is fine as it is. A UPS needs no MAC address, a
  device in a rack needs no exact spot, a printer on Wi-Fi needs no cable, and
  a switch that feeds other devices is not called unwired.
- It covers this floor plan, this floor or this building, like the Runbook. If
  a floor or a plan picture cannot be loaded, the first page and the dialog
  both name it.
- The device tables are on landscape pages, so names, dates and MAC addresses
  stay whole. Every page says "Internal, not for the customer".
- The client report and the Runbook have not changed. PLAN section 35.44.

### Maps 0.24.0 (2026-12-27)

When something is down, whoever takes the call had to open Maps and click from
device to rack to switch to find out what feeds what. The Runbook puts that in
one PDF that can be kept at hand.

- Output has a new "Runbook" button under "For our own staff". It holds the
  notes on how to get in, the racks, the network diagram, a table of ports per
  switch, the UPS units, a look-up by device name, and steps for an access
  point that is down.
- It covers this floor plan, this floor or this building. A floor kept in an
  older map of the same client is loaded when the PDF is made. If that fails,
  the first page and the dialog both name the floor that is missing.
- It only prints what is recorded in Maps, and leaves out a part that has
  nothing in it. Notes can hold access details, so every page says
  "Internal, not for the customer".
- Tables with many columns no longer break short words such as "Printer" in
  two. This helps the client report too. PLAN section 35.43.

### Maps 0.23.2 (2026-12-27)

Two printer details got in the way. A Wi-Fi printer looked like unfinished
work in the client report, and a printer known to have a static address could
not be saved until someone found out what the address was.

- In the client report's network diagram, printers on Wi-Fi now have their
  own "Wi-Fi" group on each floor plan, apart from "Not wired yet". The
  device table says "Wi-Fi" for them under "Wired to".
- A printer with no Connection chosen still counts as not wired yet.
- With Static IP chosen, the address can be left blank and added later. Until
  then it reads "Static, address not recorded". An address that is typed
  wrong still has to be fixed first.
- In the CSV, a blank address stays an empty cell. PLAN section 35.42.

### Maps 0.23.1 (2026-12-27)

In Details, under "Wired to", the Rack and Switch lists sat side by side and
were too narrow, so even a short name such as "RACK-01 (IDF closet)" was cut
off.

- Rack and Switch now have a full row each, so ordinary names fit. Port stays
  small under them.
- A very long name can still be wider than the panel or a phone. The whole
  name then shows in a small line under the list, and goes away when a
  shorter one is picked.
- This covers every device that can be wired, printers included. What is
  saved has not changed. PLAN section 35.41.

### Maps 0.23.0 (2026-12-15)

A floor plan with every kind of device on it can be hard to read. Layers
lets you hide whole types for a moment, for example to see only the access
points.

- A new Layers button in the editor's top bar lists every type of device with
  its symbol, how many are on this floor plan, and an on/off switch, plus
  "Show all". It works for read-only viewers too.
- Nothing is saved. Opening a floor plan or reloading shows every type again,
  and it makes no undo step.
- Hidden devices and their labels are not drawn and cannot be picked. The
  rack panel, the counts and Details are not changed.
- So a hidden type never looks like missing data, the button shows how many
  types are hidden and a line over the plan names them, with a "Show all"
  link. Placing a device of a hidden type turns that type back on and says so.
- The picture of the floor plan and the PDF with the equipment marked follow
  the screen and say which types were left out. The client report and the
  CSV always list every device. PLAN section 35.40.

### Maps 0.22.0 (2026-12-11)

The owner picked simpler symbols from the icon preview, because the old
drawings turned into clutter at small sizes. The tray now also says that its
tiles add to the map.

- Every device is now a coloured tile with one white line symbol on it:
  Wi-Fi waves for an access point, a network port for a switch, a charging
  battery for a UPS, a printer for a printer, and a server for a rack. The
  colours, sizes and labels are the same as before, so an existing map only
  changes in the drawing itself.
- A switch shows its port count (8, 16, 24 or 48) in white numbers, so the
  four sizes are easy to tell apart. Where one symbol stands for every
  switch (the counts row and the report's key), it has no number.
- The same symbols come out on screen, in the picture of the floor plan, in
  the PDF with the equipment marked and in the client report.
- The tray starts with a short "Add to map" heading, and each tile has a
  small blue plus in its top right corner. On a phone the plus sits on the
  corner, half outside the tile, so it does not cover the symbol.
- The symbols are Lucide icons (ISC licence). PLAN section 35.39.

### Maps 0.21.0 (2026-12-10)

Moving from Maps to another work app meant typing its address or keeping a
bookmark.

- Right-click the Maps mark at the top left, or press and hold it on a
  phone, and a short list of the work apps opens: Loadout, Maps, CRM,
  Backup Audits and Watchtower, plus Access for admins. Pick one to go
  there. From the keyboard, focus the mark and press the down arrow.
- Apps your account cannot open are greyed out and cannot be chosen. The
  list follows the same switches as the Access page.
- A quick tap or click on the mark still goes to All clients, as before.
- Demo mode shows the list too (`?demo=1`, with `&role=tech` to see it as a
  tech). PLAN section 39.

### Maps 0.20.1 (2026-12-10)

The question that asks for a rack's height was easy to misread, and its
hint was wrong.

- It now asks: How tall is the rack named "BLDG-4-3"? The name is in
  quotes so it does not read as part of the sentence.
- The hint no longer says to count the holes. A rack has three holes for
  every U, so counting holes gave a number three times too big. It now
  says to read the highest U number on the rails or the cabinet label,
  and to divide the hole count by 3 only when the rails have no numbers.

### Maps 0.20.0 (2026-12-10)

The rack view can now be edited, so the picture of a rack can match the
real one: each device in its own slot, reserved space marked, and the gear
that is not a device (patch panels, shelves) shown too.

- Tap an empty slot to fill it. Choose a device waiting in the rack, one on
  the floor plan that is not in a rack yet (it goes into this rack), a new
  device, or something that is not a device: Reserved (with a note, such
  as "Reserved for the NVR"), Patch panel, Shelf, Cable manager, Blank
  panel or Other.
- Each choice sets the U it runs from and to, and its side: Full depth
  (most rack gear, the default), Front only or Rear only (shallow gear such
  as a patch panel, which leaves the other side free).
- Tap a block to change its slot, side or label, open the device's Details,
  take the device off its slot (it goes back to Not placed yet), or remove
  a reservation or panel.
- On a computer, drag a block onto an empty slot to move it there; the slot
  you drop on becomes its top U.
- A device waiting under Not placed yet has its own Place button.
- A slot that is taken is refused with what is in it ("U8 rear is taken by
  SW-02"), and so is a slot past the top of the rack.
- A device's history says where it was placed or moved ("moved at U7-8 in
  RACK-01"). Undo takes back every change, including setting a rack's height
  the first time (in 0.19 Undo left the height behind).
- People who cannot edit see the same picture without the buttons.

### Maps 0.19.2 (2026-12-10)

A device in a rack now fills its slot front and rear, because rack gear
sits in the same U from front to back: the rear of that U is the back of
the same switch or UPS. Before, the rack view drew everything on the
front only and left the rear looking empty.

- Full depth is the default. Front-only and rear-only (patch panels,
  brush panels, shallow switches) come with choosing a slot by hand in the
  next step.
- Devices already placed by 0.19.0 or 0.19.1 were saved as front-only;
  open the rack and they show as before until changed. Only the demo has
  any so far.

### Maps 0.19.1 (2026-12-10)

Double-clicking a rack on the plan now opens its rack view, as 0.19.0
promised; the plan's own tap handling had been swallowing the double-click.
Two quick taps on a phone do the same.

### Maps 0.19.0 (2026-12-10)

Each rack now has a rack view: a picture of the rack U by U, so you can see
what sits where and how much room is left without opening the cabinet.

- Open it with **Rack view** in a rack's panel, or double-click the rack on
  the plan. It has its own address (the floor plan's address plus
  `/rack/<id>`), so a link opens straight to it.
- The first time anyone opens it for a rack, an editor sets the rack's
  height (6, 9, 12, 24 or 42U, or any number to 60). U1 is at the bottom,
  as printed on most rails; the height button can put it at the top.
- Rows are numbered, with Front and Rear side by side (one at a time on a
  phone, with a Front / Rear switch). Each device is a block in its type's
  colour, as tall as it is: a UPS takes 2U, everything else 1U for now.
  Empty slots read Empty. A bar shows how many U are used.
- Devices with no slot yet are listed under Not placed yet. **Place all in
  order** puts them in from the top, in the rack panel's order, in one step
  that Undo takes back. A device that would overlap another, or sits above
  a lowered height, is listed there too, with the reason.
- Clicking a block opens that device's Details; closing Details comes back
  to the rack view.
- Taking a device out of a rack, putting it in another, or moving it to
  another floor plan clears its slot.
- Not yet: choosing a slot by hand, reserving slots, patch panels and
  shelves, moving blocks, and the photo overlay. Those are the next steps
  in PLAN 35.35.

### Maps 0.18.0 (2026-12-09)

Printers can now go on a floor plan. Techs were asked to record where each printer is and how it reaches the network, so the next person does not have to hunt for it.

- The tray has a new Printer tile with its own red printer symbol. Drag it onto the plan or tap it, then tap the plan, like the other devices.
- A printer's Details ask for its make and model, and use the same MAC address field as the other devices.
- Network: choose DHCP or Static IP. DHCP needs nothing else. Static IP asks for the address and checks it is a real one (four numbers from 0 to 255, like 192.168.1.50). Switching to DHCP clears a saved address.
- Connection: choose Wired or Wi-Fi. Wired shows the same Wired to boxes as other devices (rack, switch, port), so a wired printer shows under that rack's "Wired to this rack" and in the client report's network diagram. Wi-Fi hides them and clears the wiring.
- Until a tech picks Network or Connection, that choice has the amber glow, so it is easy to see what is left to fill in.
- Printers are counted everywhere ("1 printer", "2 printers"), and the history says what changed, for example "network set to DHCP". Undo and Redo work as usual.
- The spreadsheet (CSV) has five new columns at the end: make, model, network mode, IP address and connection. The older columns did not move.
- The equipment list PDF and the client report show "Printer, make model" as the device. The DHCP or static address shows under the MAC address, and only where MAC addresses are shown, since it is internal detail.
- Printers do not go inside racks.
- On narrow phones the tray is a little tighter so all five tiles still fit.

### Maps 0.17.1 (2026-12-09)

The rack panel was crowded. Each device had four rows of buttons, so a few devices filled the screen. Now each device has one row.

- Each device shows Details, move up, move down and a three-dot button.
- The three-dot menu has the rare actions: Remove from rack, Move to another floor plan, and Remove from floor plan (in red, last). They do what the buttons did before.
- Long lines in the rack list, such as where a device is wired to, now wrap onto more lines instead of ending in dots.
- The install date shows its year.
- Buttons are smaller on a desktop, and stay big enough to tap on a phone.
- In the client report, the company line on the cover was touching the tail of the "p" in "Maps". It now has a little room.

### Maps 0.17.0 (2026-12-09)

You can now make a report to hand to the customer when an install is done. It is a PDF, made from what is already in Maps.

- In Output, pick "Client report". Choose this floor plan or all of them, portrait or landscape, and what goes in.
- It opens with a cover, then each floor plan with its devices drawn on, a list of the devices and how many of each kind there are.
- The racks are listed with what is in each, and the rack photo when there is one.
- It ends with a page for both sides to sign.
- You can add MAC addresses, wiring, notes and who placed each device. They are off at first, because the customer usually does not need them.
- A network diagram shows which switch and port each device's cable runs to. It shows up once wiring has been recorded.
- A part with nothing in it is left out, so there are no empty headings.
- Nothing is cut short: long names and notes wrap onto more lines.
- Making the report changes nothing in Maps.
- Not yet: a report for a whole building or site across older maps, contacts, and the staff-only versions.

### Maps 0.16.0 (2026-12-09)

An admin can now sign someone out everywhere from the Access Portal. Maps
follows it, so a lost phone does not stay signed in to Maps.

- If an admin signed you out, Maps signs you out on that device and the
  sign-in screen says "An admin signed you out. Sign in again."
- It is checked when Maps opens and while it is open.
- Sign in again and you are back. Changes waiting on the phone stay there
  and are sent once you are signed in.

### Maps 0.15.3 (2026-12-03)

A check of the Output menu found three problems. A device placed at the edge of a floor plan was cut off in the PDF and the picture. The equipment list in the PDF cut words short with "...". And a CSV cell that started with "=" could run as a formula in a spreadsheet. This release fixes those three.

- Nothing is cut off at the edge any more. When a device or its label sticks out past the floor plan, the PDF page or the picture grows a plain white margin on that side, only as far as needed. The device stays where you put it. A floor plan with nothing near its edge comes out exactly as before, the same size.
- The picture of this floor plan stays within 4096 pixels on its long side. If a margin would pass that, the picture is made a little smaller instead.
- The PDF equipment list never cuts words short. Long names and notes wrap onto more lines, the row grows to fit, and the install date shows with its year. A row stays whole on one page, and each new page repeats the column names. A very long note carries on to the next page.
- In the CSV, a cell that starts with =, +, -, @, a tab or a line break now starts with a single quote, so a spreadsheet shows it as plain text. The number columns are not changed.
- The camera button (picture of the view on screen) was checked and needed no change. It already shows what is on screen.
- Still to do, found by the same check: letters outside the western alphabet print as "?" in the PDF, the PDF and picture leave out the lock and photo marks, and the CSV always covers every floor plan.

### Maps 0.15.2 (2026-12-03)

The owner's sign-ups dashboard could not tell which site a new person used, because several sites share one login. This release lets Maps say so.

- Once a day on each device, after someone signs in, Maps sends one small note to the owner's own sign-ups service. The note says "this person was seen on Maps".
- What is sent: the person's sign-in proof, the project name and the site name. The service keeps only the user id, the site and the times.
- It runs quietly in the background. If it fails, is slow or the phone is offline, nothing changes and nothing is shown. Maps tries again on the next load.
- It is not sent in demo mode.
- Nothing on screen changes.

### Maps 0.15.1 (2026-12-03)

The owner found a flaw on a wide screen. With a device's Details open, clicking another device did nothing to the panel. This release fixes that, and makes two other things easier to see.

- Click another device while Details is open, and Details switches to that device. This works for racks too.
- If you had typed something that is not saved yet, Maps asks first: "Save your changes to AP-02 first?" You can Save, Don't save, or Keep editing. Keep editing leaves everything as it was.
- If a field is not valid, saving stops and the panel stays where it was, with the error showing.
- Click another rack while a rack panel is open, and that rack's panel opens.
- The device whose panel is open now has a soft blue glow behind it, so you can tell which one the panel is about. It never shows in the PDF, the picture or the list.
- Undo and Redo always look like buttons now. Redo used to fade out so far that the owner thought it was missing. It still switches off when there is nothing to redo.

### Maps 0.15.0 (2026-12-03)

A device's own history goes away when the device is removed, and floor plans, buildings, notes and pictures had no history at all. So there was no way to see who removed something, or what one person changed last week. Maps now keeps a record of who changed what, and where, including removals.

- Every change made in Maps is written down once: who made it, when, what it was, and which client, building, floor and floor plan it was on. Names are kept as they were at the time.
- Nobody can change or delete the record, admins included. Only admins can read it.
- There is nothing new to see in Maps. The view comes next, on the Access page.
- Working is never held up by it. The record is saved on its own, after the change. If it cannot be saved, the change still is.
- Nudging a device around ten times in a minute is one line in the record, not ten.
- The security rules have to be updated before this version goes live.
- Long notes now fold to a single line. The owner found three lines plus a "Show all" row plus the "Added by" line still took too much room. A folded Site note or Building note is now one line, cut short with "...", with "Show all" at the end of that same line. The "Added by" line shows once the note is open. A note that fits on one line shows as before.

### Maps 0.14.4 (2026-12-03)

After using Maps on a phone on site, the owner said the biggest complaint was wasted space. This release gives the room back and clears up some confusing words.

- The rack panel says what it means. "Take out" is now "Remove from rack" and "Put in" is "Add to rack", each with a small rack picture and a minus or plus. The red button in a device's row now says "Remove from floor plan", so nobody mixes it up with taking the device out of the rack. Its question explains the difference too. Up and Down are now arrow buttons.
- The list of loose devices is tucked away. Open "Add a device from this floor plan (3)" to see them. It starts closed each time, so a long list of ceiling access points no longer fills the panel.
- In "Wired to this rack", a device under a switch's heading shows just "Port 12". The switch name is not repeated. A device with a port but no switch reads "Port 3", with a capital P, like the rest.
- The switch size menu no longer says "In use". A check mark shows the size you have now. It never meant that size was taken. In the tray, tapping a size picks it for placing. In the rack panel, tapping a size adds a switch of that size to the rack, as many times as you like.
- More menu: the size of all devices is one row of six choices instead of six long buttons. Turn left and Turn right share a row too. On a phone, Floor plans sits beside Output and Lock floor plan beside Set north, so the menu is shorter.
- Client page: the "tap a building" hint is right under the picture. "Trace buildings" now sits next to Add building and Edit.
- "Sort by" no longer takes a line on a phone. The sort choices and the page's buttons share rows. On the clients list, Add client sits beside the title.
- Cropping a photo: "Whole picture" is in the row with the shape buttons. On a phone the eight buttons make two even rows of four, and the empty gaps between the size lines are gone.
- Building cards, client cards and floor plan rows on a phone use the whole width for their lines, so "Edited Nov 25, 2:03 AM by Demo admin" no longer wraps over four lines. Client cards on the first screen now say when and who, like the others.
- The page margins on a phone are a little narrower, which gives every list and card more room.
- The sort box fills its row on a phone and always has room for its longest choice, so the little arrow no longer sits on top of "Recently edited".
- In the rack panel, "Add to rack" now sits on the first line of each row in the loose device list, next to the picture and name. The spot, the wiring and the lock line run full width underneath. In "Add a new device", Access point, Switch and UPS share one row on a phone.
- Long site notes and building notes show their first 3 lines. If there is more, a "Show all" button opens the rest, and "Show less" folds it back. A short note shows in full with no button. The page opens folded each time.
- Fixed: someone who signed in on a weak signal could work in Maps without ever showing on the Access page. Maps wrote their entry once, at sign-in, and gave up if the connection was poor at that moment. Now it keeps trying, when the connection comes back, when the page is shown again and every couple of minutes, until the entry is there. It never writes over an entry that exists.

### Maps 0.14.3 (2026-12-02)

Five things from the owner's list, all about knowing where you stand.

- Maps now warns when a name is already taken. When you type a label for a device or a rack, Maps looks at every other device and rack of the same client, on every floor plan. If the name is used, a line under the field says where, for example: "SW-01" is already used on 2F (Main hall). It names up to three places, then "and 2 more". It only warns. While the warning shows, the button reads "Use it anyway", so keeping the name is always your choice. If Maps cannot check the other floor plans (no signal, or the read failed), it says "Could not check the other floor plans." and saves as normal. Names Maps gives by itself (AP-01, SW-01) are not changed by this, and they do not pop a warning.
- Building cards, floor plan rows and a floor's heading now say when and who: "Edited Dec 2, 2:14 PM by <name>". Entries edited before this release have no name stored, so they show the date and time only. From now on the name is stored with the time, and nothing is guessed.
- On a phone the small messages at the top are smaller and tidier: narrower than the screen with side margins, and always under the top bar. A long message is never cut off; it simply takes more lines. A few long messages were also made shorter. On a computer they look as before.
- When a new release of Maps comes out while a page is already open, a slim bar at the top says "A newer version of Maps is ready." with a Refresh button and an X. Other people's edits already show up on their own, so this bar is only for a new release of the app. Refresh saves anything still waiting first, then reloads. With no signal and a change still waiting, it asks first and tells you the change is kept on your device. It never reloads by itself, and the X hides it until an even newer release appears.
- A camera button next to the zoom buttons saves a PNG of exactly what is on the screen now: your zoom, your pan, the floor plan's turn and any spin you did with two fingers, with the devices, names, badges and the compass. It leaves out the buttons and panels, and has a white background. On a phone it opens the share sheet when the phone allows it, otherwise it downloads. Anyone who can open the floor plan can use it, including read-only people.
- Checked, no change needed: a rack's photo already moves with the rack. Tested against a test copy of the live rules: after "Move to another floor plan" the small picture, the full photo and its "Photo taken" line are all there on the new floor plan, and still there after Undo. The photo's file is not deleted.

### Maps 0.14.2 (2026-12-02)

Four changes that matter to people using Maps on a phone this week.

- A photo now remembers when it was taken. When you add or change a rack photo, a building photo or a client's main photo, Maps reads the date the picture was taken from the file, and shows it before you save ("Taken Nov 30, 2026", or "No date in this picture"). Under the photo, in the rack panel and in the larger view, you now see "Photo taken ..." and who added it and when, so you can tell how fresh a photo is. Older photos show "Date taken not recorded". Only that date is kept. The saved picture carries no other details, and nothing about where it was taken.
- You can crop a photo when you add it, and crop one you already have with "Edit photo" (in the rack photo's menu, on the building photo, and on the client's main photo and logo). The crop frame has handles on every corner and edge, a grid of thirds, and shape buttons (Free, Original, Square, 4:3, 3:4, 16:9, 9:16). It always shows the crop size in pixels and the size the saved photo will be. A tight crop keeps more detail, and a smaller photo saves space. The site overview can be cropped only until buildings are traced on it, because the outlines depend on the whole picture.
- The small badges on a rack (the photo badge and the device count) were about 7 px wide on a phone and could not be read. They are now never smaller than 16 px, and they keep clear of the rack's name.
- On a computer, pointing at a traced building on the client's site overview turns the rest of the picture grey, so the building stands out. It does not happen on a touch screen, or while you are tracing.

### Maps 0.14.1 (2026-12-02)

Four small clean-ups, from the owner's phone screenshots. Nothing new to learn; things that looked clunky now look finished.

- The close button on every panel, sheet and dialog is a plain X now, with no ring around it. The tap area is still a full 44 px square, and it greys softly when you hover or press it. The old round button looked heavy next to the text.
- In the rack panel, "Change photo" and "Remove photo" are gone as buttons. A small three-dot button sits on the photo's top right corner and opens a short menu with both. Remove still asks first. The photo's box now takes the picture's own shape, so an upright photo no longer sits in a wide box with grey bars. "Move to another floor plan" moved out of the top of the panel into a three-dot menu beside Edit; when moving is not allowed, the menu says why.
- A rack that has a photo now shows a small picture badge on its top left corner on the plan, so you can tell from the plan which racks have one. On a computer, resting the mouse on such a rack for a moment shows the photo beside it. Phones and tablets do not get the preview; the badge and the rack panel are the way in. The badge is on screen only, never in a PDF or picture.
- Under each floor plan's name, "2 devices, 1 rack" is now a row of small pictures (access point, switch, UPS, rack), each with its count, so you can see what is on a floor plan at a glance. Screen readers still hear the plain sentence. A floor plan counted before this release keeps its words until someone opens one of that client's floor plans.
- The building's note and each floor's note now have the same warm tint as the site notes, so a note is easy to spot. The building has its own "Building notes" heading. The building cards on the client page keep their quiet grey note so a grid of cards does not shout.

### Maps 0.14.0 (2026-12-02)

A release for the techs on site this week, from what they hit first.

- A rack's details and its list no longer hide each other. Before, opening a rack's list while its details were open put the list underneath, out of sight. Now only one shows at a time. Opening a device's details from inside a rack's list brings you back to that list when you close them. A rack's details have an "Open rack" button, and a device that sits in a rack has "Open RACK-01" (its rack's name).
- Removing anything now asks first, so a stray tap on a phone cannot take a device, a rack, a floor plan, a photo or a note away. The question names what goes, and Cancel is the button already picked. Undo still brings back a removed device or rack. The one exception is removing a single corner while tracing a building, which has its own undo.
- A device can now say what it is wired to: the rack, the switch in that rack, and the port ("Wired to RACK-01 / SW-02 port 12"). Set it in the device's details, under Exact spot. It shows wherever the device is listed, and a rack's list now has a "Wired to this rack" part that gathers every device cabled to it, from any floor plan of the client, by switch and port. Tap one to go to it. If a rack or switch is renamed, the wiring follows; if it is taken away, the line says "(no longer there)". The equipment list PDF has a "Wired to" column, and the spreadsheet has three new columns. This is the start of a map of the network.
- Switches now come in 8, 16, 24 and 48 ports. The switch tile in the tray shows the size you used last; the small arrow beside it (or a long press on a phone) picks another size. All sizes share one numbering (SW-01, SW-02 and so on) and still count together as "switches". Existing switches stay 24-port.
- Exact spot has a "Rack mounted" pick, and a device inside a rack gets "Rack mounted in RACK-01" as its first pick. A device in a rack with no spot typed now reads "Rack mounted in RACK-01" instead of "In RACK-01".
- An empty rack's list explains itself better: "Put in a device that is already on the floor plan, or add a new one below."
- The small "Reset" link next to Sort by looked like it reset something important. It is now a "Default order" button that only puts the sorting back; nothing is changed or removed.
- A building's note now sits under its card's information (floors, floor plans, devices and the Edited date) instead of above it, so the card reads in order. Floor cards do the same: the floor plans first, then the floor's note.

### Maps 0.13.1 (2026-12-02)

A building's floors now show from the basement up by default, so Basement, 1F, 2F, 3F is how people expect to read them. The PDF and the spreadsheet follow the same order.

### Maps 0.13.0 (2026-12-02)

Maps now follows the switches on the new Access page, so a field tech can
use Maps this week without being able to open the Loadout inventory.

- Maps checks the person's Maps switch (or the default for new people) at
  sign-in and keeps listening. Someone whose switch is off sees a page that
  says "Maps is not open to you yet. Ask an admin.", with their email and
  Sign out, and nothing of Maps loads behind it.
- A switch turned on while that page is open lets the person in without a
  reload; turned off, an open Maps closes the same way. Changes still
  waiting on the phone are kept and go out once Maps is open to them again.
- A paused account can no longer open Maps; its page says "This account is
  paused. Ask an admin." The wall board account still cannot open Maps.
- People who only use Maps now appear on the Access page: Maps adds them to
  the roster the first time they sign in, as a tech, like Loadout does. If
  the owner's very first sign-in is in Maps, they are added as a tech too;
  they set themselves back to admin on People in Loadout.
- Only the owner can change who is an admin (set in Loadout, People).
- A change of role while Maps is open (say tech to accounting) takes effect
  at once.
- Admins have an Access button in the account sheet.
- Demo: `?demo=1&role=tech&gate=maps:off` shows the page a switched-off
  person sees.

### Maps 0.12.0 (2026-12-02)

A floor plan does not say which way the building faces. Now you can set north once, and the plan shows it for everyone: a small compass in the corner, and each side of the plan labelled with the direction it faces (N, NE, E and so on). To set it, open More and choose "Set north", turn the needle to where north is on the plan (or tap Top, Right, Bottom or Left), then "Save and lock". It is locked so nobody moves it by accident; "Unlock to change" is in the compass details. It stays right when you turn the plan or twist it with two fingers. If the building has other floor plans with no north, Maps offers to copy it to the ones you tick (only tick plans that were scanned the same way round). "North up" in the compass details turns your view so north is at the top. The PDF and the picture get a north arrow in the top right corner, the equipment list says which way north is for each floor plan, and the CSV has a new "north" column. You can switch the compass off on your own device from More.

The Site notes on a client's page can now be hidden once read ("Hide notes") and opened again ("Show notes"). It is remembered on your own device only. If someone changes the notes after you hid them, they open again with an "Updated" tag, so nothing new is missed.

### Maps 0.11.2 (2026-12-02)

The "Saved" line under the floor plan's name looked like a button but did nothing. It is now plain text, and only becomes a button when a save fails and there is a reason to show.

On a phone the client's address had dropped below the buttons; it is back directly under the client's name. A client can now have Site notes, in a tinted box under the site overview that shows who added them and when, and the "Add note" link now shows right on the building and floor cards, where it used to be hidden in menus.

Also fixed: the client's address from Loadout's job names was only ever read in the demo. It now works on the live site too.

### Maps 0.11.1 (2026-12-02)

Every new device came out large on the plan and had to be shrunk by hand, a few taps each time. A new device now starts small. It takes the size of the device of the same type you last placed or resized on that floor plan, or the size of the last one of any type, or 60 percent when the floor plan is empty. This also holds when you take a device out of a rack. Devices made inside a rack, Undo and Move to another floor plan are not affected, and devices already on a plan keep the size they have. The button that sets a device back to its standard size is now called "Full size", so it is not mistaken for the starting size.

Also fixed: changing a device's type in Details gave it no new label. An automatic label such as AP-12 now becomes the next free label of the new type (SW-03). A label you typed yourself is kept.

Wording and small visual inconsistencies across the app were cleaned up (the site overview is named the same way everywhere, links are easier to read, tap targets are 44 px).

### Maps 0.11.0 (2026-12-01)

Six changes the owner asked for after using the floor plans on site.

- **Spin the plan with two fingers (phones and tablets).** Standing in a room, the plan rarely points the way you face. Twist the same two fingers you pinch with and the plan spins to match where you stand; a small twist is ignored so pinching does not spin it by accident, and letting go close to straight snaps it straight. A Straighten button (a compass) shows while it is spun. The spin is only on your screen: nothing is saved, the PDF, picture and CSV are unchanged, and the saved quarter Turn still works as before. Devices and their labels stay upright at any angle.
- **Notes on buildings and floors.** Things like "keys at the front desk" or "ceiling tiles lift near the stairs" had nowhere to go. Edit building (was Rename) and Edit floor (the pencil) now have a Note field. The note shows on the building's card (two lines), on the building's page (all of it) and on each floor's card (three lines), and as one line under the building and floor on the PDF's equipment list.
- **Move a rack, or any device, to another floor plan.** A rack placed on the wrong floor used to mean taking everything out and building it again. "Move to floor plan" in the action bar and in the rack panel now moves the rack with everything inside it in one step: it lands in the middle of the floor plan you pick, which opens with the rack selected so you can drag it into place. Undo puts it all back where it was. A locked floor plan, a rack locked in place and the read-only role cannot move anything.
- **Device history.** Nobody could tell where a switch had been before. Each device and rack now keeps a short history in its Details: when and by whom it was placed, moved to another floor plan, put in or taken out of a rack, relabelled, or had its type, MAC address, install date or exact spot changed. "Last location" and "Last rack" sit at the top. Dragging it around on the same plan counts once per person per 12 hours, and the list keeps the last 40 changes (always with the first one). Devices from before this version say so and start their history with their next change.
- **Exact spot.** "Building 1, first floor" does not say the access point is above the dining room table. Every device now has an optional Exact spot (up to 120 characters) with quick picks like "On the ceiling" or "In a cabinet", shown with the device in the rack panel, the floor plan list, its action bar and Details, and as its own column in the PDF list and the CSV. A device in a rack with no spot typed shows "In RACK-01". A device with no spot shows an "Add exact spot" link when it is selected.
- **Numbers on the site overview when the names do not fit.** On a phone the building names covered the small buildings on the aerial picture. When any name would cover another or most of its own building, the overview now shows small numbered badges instead, with a list of the names (as links) under the picture and the same number on each building card. A Names / Numbers switch lets you choose on your own device.

### Maps 0.10.0 (2026-12-01)

Whoever opens a rack next had no way to see how it was built or labelled without a trip to the closet. A rack can now carry one photo, shown in its panel under the label and note. Admins and managers add, change or remove it from the rack's own panel (Add photo, Change photo, Remove photo). Everyone else who can open the rack sees the photo and can open it larger, with no buttons. The photo is kept at up to 1600 pixels so port labels stay readable, and saving or removing it needs a connection. Removing a rack keeps its photo until you leave the floor plan, so Undo still brings both back. The photo is not in the PDF, the picture or the CSV.

### Maps 0.9.0 (2026-11-30)

You could only put a device that was already on the floor plan into a rack from the device itself. If you opened the rack looking for the switch sitting right beside it, there was nothing to press. The rack's own panel now has an "On this floor plan" list of the devices that can go in, with a Put in button on each. Access points can now go in a rack too, so the list and the new-device buttons cover them as well.

### Maps 0.8.2 (2026-11-30)

The "Site picture" is now called "Site overview", which says better what it is for: one view of the whole site where you tap a building to open it. Only the wording changed, and nothing else.

### Maps 0.8.1 (2026-11-30)

The card's second picture was meant to be a photo you add yourself, not one of the
client's buildings you pick. The Edit form now has a Main photo next to the logo:
add the front of the main building, the whole site, or anything that says who the
client is, and choose it for the card. Photos already on the buildings stay where
they are.

### Maps 0.8.0 (2026-11-30)

Sometimes an outline gets traced onto the wrong building. Before, the only fix
was to remove it and draw it again. Now a selected outline has a Change building
button: pick another building and the outline moves there, or, if that building
already has an outline, the two swap places. No drawing again, and the buildings'
floor plans are left alone.

Each building card also had a plain icon where a picture of the real building
belongs. Whoever is on site can now add a photo of the outside, so the card
shows the building people will actually see.

- Change building: with tracing on and an outline selected, pick another
  building from the list. Picking one that already has an outline swaps the two
  and the button says so before you save. "New building" makes one on the spot.
- A photo of each building: in a card's More menu or on the building's page,
  Add photo (then Change photo and Remove photo). On a phone it offers the camera
  or the library; on a computer, Ctrl+V pastes. The photo replaces the icon on
  the card, and tapping the small picture on the building's page opens it larger.
  It is made smaller before it is saved and needs a connection to add or remove.
- The photo belongs to the building. Moving or swapping an outline never moves it,
  and merging two buildings keeps one photo.
- Admins, managers, warehouse and techs can add photos. Accounting sees them only.
- The client's address: in the client's Edit form, so it shows under the client's
  name (tap it on site to open a map) and on its card. If Loadout's jobs for the
  client all carry one address, Maps shows that one without saving anything. Two
  different ones are offered as suggestions in the form. The PDF's Equipment list
  page carries it too.
- The picture on a client's card: the floor plan picture, the client's logo, or a
  main photo you add directly (the front of the main building, the whole site).
  Pick which in the Edit form, or leave it on automatic (logo, then main photo,
  then floor plan). Logos are put on white and shown whole.

### Maps 0.7.0 (2026-11-30)

On a campus with many buildings it is easier to find your way from above than
from a list of names. A client's page can now show a site picture, an aerial
photo or a site drawing, with each building outlined on it. Tap a building on
the picture and its page opens, the same as tapping its card.

- Admins and managers see "Add a site picture" above the buildings. Pick a
  JPG, PNG or WebP picture, or on a computer paste a screenshot with Ctrl+V.
  It is made smaller before it is saved, and it opens with no signal once it
  has been seen on that device.
- Trace buildings: pick a building, click or tap each of its corners going
  around it, and finish on the first corner, with a double click, Enter or
  Done. Each building only needs tracing once. Corners can be dragged
  afterwards, added from the small square in the middle of an edge, or
  removed.
- Magnet is a switch in the tracing bar, off unless you turn it on (the
  device remembers). When on, it pulls the line to the building's edge, so a
  wall with a jog in it needs one click instead of three. It helps on a clean
  site drawing. On the owner's real aerial photo it did not beat careful
  clicks and sometimes pulled a corner onto paving, a shadow or a drawn map
  label, which is why it starts off. Hold Alt for an exact corner.
- Everyone who can open the client page sees the picture and can open
  buildings from it, including techs and the read-only role. Only admins and
  managers can add, replace or trace.
- "Hide picture" folds it away on that device only.
- Outlines follow their building: renaming keeps the outline, and removing a
  building or the picture takes its outlines away. Replace picture asks
  whether to keep the outlines (same view, a better picture) or clear them.
- A client with no picture looks the same as before for everyone else.

### Maps 0.6.0 (2026-11-30)

Floor plan scans often arrive sideways, so you had to tilt your head or your
phone to read them. Now you can turn a floor plan the right way up, once, and
it stays that way for everyone who opens it.

- On a phone or tablet, open More and use Turn left or Turn right. There is
  no Turn button by the zoom buttons there, because a turn is saved for
  everyone and a thumb near those buttons could press it by accident.
- On a computer the new Turn button, under Fit in the zoom buttons, turns
  the floor plan a quarter turn to the right each time you click it. More
  has Turn left and Turn right too, and R turns right and Shift+R turns left.
- The turn is saved for everyone, like any other change, and works with no
  signal: it is sent when the connection comes back. Someone else who has
  the same floor plan open sees it turn on their screen.
- Devices stay exactly where they were put on the drawing. Turning does not
  move or rewrite any of them, so nothing can end up half turned.
- Device pictures and labels stay upright, so a switch is still wide and a
  label still reads left to right.
- Undo and Redo cover a turn. A locked floor plan cannot be turned until it
  is unlocked, and people who can only look do not get the button.
- The marked-up PDF, the picture and the equipment list all come out turned.
  In the list, x and y are where each device sits on the turned floor plan,
  and a new last column, `turn`, says how far it was turned.
- The small pictures of the floor plan on the building page and in the floor
  plan picker are remade the right way up.
- On a phone held sideways the zoom buttons now make a second column when
  they do not fit in one, instead of running under the device tiles.

### Maps 0.5.0 (2026-11-30)

Zoomed in, the floor plan stopped moving before its edges came into view, so
you could not see the corners. That was a bug, and it is fixed: at any zoom
you can now bring any part of the plan, corners included, to the middle of
the screen. Zooming was also fiddly on a desktop, so there is a quicker way.
And the floors of a building were a long stack of wide, mostly empty rows.

- The plan moves all the way to every edge and corner when zoomed in. It can
  never be pushed completely off the screen.
- New on a computer with a mouse: Zoom to area, the fourth button under the
  zoom buttons (or press Z). Drag a box around what you want to see and the
  view zooms to it. It works once per press. Esc cancels. Holding Shift and
  dragging does the same without pressing anything first.
- It only changes what you see. It works on a locked floor plan and for
  people who can only look, and it saves nothing.
- Phones and tablets do not get the button. Pinching works as before.
- A building's page now shows one card per floor, three across on a wide
  screen, two across on a tablet and one on a phone. A floor with one floor
  plan shows a big picture of it. A floor with several lists them inside its
  card. Tap a floor plan to open it. The pencil renames the floor and the
  three dots open the floor plan's menu, as before.

### Maps 0.4.0 (2026-11-30)

The team had made one map per floor, so a client showed eight separate
maps, each with one lonely "No building set" card. There was no simple way
to add a building, and "sheet" was the wrong word. Now each client has one
place, and you work the way you think: client, building, floor, floor plan.

- Add client and Add building are buttons at the top. A building can exist
  before it has any floor plans.
- Add floor plans from the building's own page and give them a floor.
- "Sheet" is now "floor plan" everywhere you read it.
- Floor plans from the old one-per-floor maps show under "Not in a building
  yet". Tick them all, check the building and floor Maps guessed from the
  old names, and save. They move in with their devices, racks and files,
  and the empty old maps go away.
- If two plans used the same device label (two AP-01s), one gets the next
  free number. The form says so before you save, and Maps shows you which
  changed after.
- The PDF and the spreadsheet list buildings in the same order as the
  client's page, so Move up and Move down change it there too.
- Each building card and floor plan row has a More button: rename, move up
  or down, remove.
- Back in a floor plan takes you to its building. Old links still work.
- No rules change.

### Maps 0.3.0 (2026-11-30)

With twenty floor plans in one map, the flat list was hard to use. The team
thinks of a job as client, then building, then floor, so Maps now works that
way.

- The opening screen lists clients. Tap one to see its buildings, then a
  building to see its floors and their sheets. A job with one plan is still
  one tap from the client.
- Each sheet can have a building and a floor. Set them when you add the
  plans, one floor at a time, or later in the Sheets list. Select lets you
  tick several sheets and set them in one go.
- Rename a building or a floor once and every sheet follows. Pick a name that
  already exists and the two are merged, after a question.
- A trail at the top ("Clients / client / building") shows where you are.
  Back takes you to where you came from.
- Search finds a client, a map, a building, a floor, a sheet, a plan's file
  name, or a device's MAC address, and jumps to it.
- Each sheet shows the name of the file it came from, with the page number
  when the file had several pages.
- Every device can have its MAC address and install date. They show in the
  rack's list and in the exports.
- Each step can be sorted: recently edited, name, most devices, and so on.
  Your choice is kept on your device.
- The PDF puts the pages in building, floor, sheet order, and its list page
  shows building, floor and the file name. The spreadsheet gains building,
  floor, file, MAC and install date.
- Old maps and old links keep working. No rules change.

### Maps 0.2.0 (2026-11-30)

A closet with a switch and a UPS used to be two marks piled on top of each
other, and the list of floor plans did not say what was on each floor. Both
are fixed.

- New: a Rack. Put it on the plan like any device, then put switches and UPS
  units in it. The plan shows one mark with a number on its corner.
- Open the rack to see what is in it, top to bottom, with each note. Add a
  device there, change the order, take one out, or remove it.
- Three ways in: Add to this rack, drag a device onto the rack, or Put in a
  rack. The rack lights up when a drop will put the device in it.
- Removing a rack that has devices in it asks first. One Undo brings it all
  back.
- The Sheets list now says what is on each floor, such as "8 devices: 6 access
  points, 1 switch, 1 UPS. 1 rack." Show devices lists them by name, and a tap
  takes you to the device.
- The PDF list has a Rack column, and the spreadsheet has rack and rack order.
- The app now says "device" everywhere it used to say "item".
- Maps made before this release open and work as they did. No rules change.

### Maps 0.1.2 (2026-11-30)

Two things went wrong with big jobs. Both are fixed.

- With six or more sheets, the buttons at the bottom of the Sheets list sat on
  top of the rows. Some Open buttons could not be tapped. The list now scrolls
  by itself and the buttons stay below it. Every other pop-up works the same way.
- Picking more floor plans while the first ones were still loading read the
  first ones twice. Seven files made twelve sheets. Now each pick reads only its
  own files, and the same file picked twice is skipped with a short message.
- While files load you see "Reading 3 of 20 files...". The Create button waits
  until they are all read.

### Maps 0.1.1 (2026-11-30)

A map's name and client were fixed the moment it was made. A typo, a changed
site name, or a client picked later had no fix. Now you can change both.

- Edit is on each card in the maps list, and "Edit map" is in More inside a map.
- One form: the map name and the client (or No client).
- It is there for the install team; accounting does not see it.
- It works even when a sheet is locked. The lock is for the items, not the map.
- The new name and client show everywhere at once, including the file names
  you export and the equipment list page of the PDF.
- It saves like every other change: on the phone first, then to the cloud.

### Maps 0.1.0 (2026-11-29)

The first client install is the week of 2026-11-30, and the team needs a
record of where each access point, switch and UPS went, on the client's own
plan, that does not get lost on a phone in a basement.

- Upload one or more floor plan PDFs; each page becomes a sheet.
- Drag equipment onto the plan, or tap a tile and then tap the plan.
- Move, resize, lock an item in place, add a note, remove, undo.
- Lock a whole sheet when the install is signed off.
- Every change is kept on the phone first, then saved to the cloud.
  No signal means it waits and goes up later.
- Output: a PDF of the original plan with the equipment drawn on it and a
  list page, a picture for a text message, or a spreadsheet list.
- Two people on the same map see each other's changes as they happen.
- Accounting can open and export maps but not change them.

## Access Portal

Named "Access" until 0.2.2. The folder and the address are still `access`.

`devriz/access/index.html`, served at `https://devriz.umbrellaautomation.com/access/`.
Admins only: anyone else sees "This page is for admins. Ask an admin." and
Sign out. Before sign-in it shows only "Access Portal" and "Sign in", and nothing
about people loads until the signed-in account's own roster entry says
admin. `noindex, nofollow`, no links from public pages, outside Loadout's
service worker, so it needs a connection. Demo: `/access/?demo=1` (made-up
people, kept in the tab; `&fail=1` makes every save fail). PLAN section 36.

### Access Portal 0.9.2 (2026-12-28)

Local Users, the bench page that makes the script for adding accounts to a
PC, needs a way to be opened up to staff.

- It has its own column and its own line in the fold-out, and starts Off.
- The Firestore rules now allow 21 keys on the access default. Without that,
  saving a default would have been refused once a ninth app was added.

### Access Portal 0.9.1 (2026-12-28)

The page said Off, Read and Full but never said what each one lets a
person do, and Full access in particular was unclear.

- A box above the table now explains the three levels in a sentence each.
- Full access means the app is open and used normally. What a person can
  change inside still depends on their role, and it never makes them an
  admin.
- A fold-out, "What Full access allows in each app", lists it app by app,
  including where Read only and Full access are the same.

### Access Portal 0.9.0 (2026-12-28)

With eight apps, three buttons per app no longer fit on a computer screen, so
every person took up many lines. Each person is one row again, with far fewer
icons to look at.

- Each app is now one small pill that says Full, Read or Off. Press it to
  choose Off, Read only, Full access, or Use default.
- A dashed edge means the person follows the default. A solid edge is their
  own setting. A lock means it cannot be changed here, as for admins.
- The defaults for anyone new are now the first row of the table, called
  Default. It stays first whatever you search for or sort by.
- App columns are narrow, so the table fits on a 1280px screen and down to
  about 1100px. On a phone each person is still a card, with the pills inside.
- An app that does not check its switch yet has a small hollow dot over its
  name. Hover over it to see why.
- What is saved, and who can open what, did not change.

### Access Portal 0.8.1 (2026-12-18)

LinkLock now has a staff page where a signed-in person can see whether a
link they sent was opened, and the owner wants to choose who can use it.

- **LinkLock** is a new column, off for everyone but admins until it is
  switched on. Its worker checks the switch on every request.
- The gate document now holds its full 19 keys. The next app needs the key
  cap in the Firestore rules raised before its default can be saved.

### Access Portal 0.8.0 (2026-12-18)

Canned Replies and SOPs now sit behind the staff sign-in, and the owner wants
to choose who can read them, the same way as Backup Audits.

- Two new columns and two new defaults: Canned Replies and SOPs.
- Both start Off for everyone but admins until an admin turns them on.
- Read only works like Full access there, since nothing in them can be edited.
- The wall board account never opens them, and paused people never do.
- People who sign in to either one for the first time now show up here too.

### Access Portal 0.7.0 (2026-12-11)

On or off was too blunt. The owner wants some people to be able to look
around an app without being able to change anything in it.

- Every switch is now a three-way control: Off, Read only, and Full access.
  It is the same under Onboarding Default Access and on each person's row.
- Everyone keeps what they had. A person or a default that was on now shows
  Full access, and one that was off shows Off.
- No app enforces Read only yet. Until each app is updated, someone set to
  Read only can still change things there, just like Full access. The page
  says so in a line under Onboarding Default Access.
- Admins still always have full access. The wall board account and paused
  people are unchanged.
- Turning a default to Off still asks first when it would take the app away
  from someone. The other changes save straight away, as before.
- Emails in the People table can now wrap at their dots, so the wider
  controls still fit in the table on a 1280px screen.

### Access Portal 0.6.1 (2026-12-10)

Watchtower is in the app switcher, so the owner wants it handled here like
the other apps, and off for everyone but admins for now.

- A new Watchtower switch for each person and under Onboarding Default
  Access. It starts off.
- It carries a "Not connected yet" tag: Watchtower does not check its
  switch yet, so today every signed-in employee can still open Watchtower
  and it still shows in their app switcher. What you set is saved and takes
  effect when Watchtower is updated.
- The other four apps are unchanged.

### Access Portal 0.6.0 (2026-12-10)

Admins move between the work apps a lot, and each one had its own address
to remember.

- Right-click the key mark at the top left (press and hold on a phone, or
  press the down arrow when it has focus) and a short list of the apps
  opens: Loadout, Maps, CRM, Backup Audits, Watchtower and Access. Pick one
  to go there. Esc or a click elsewhere closes it.
- A normal click on the mark still goes back to the top.
- The same list is in Maps, CRM and Backup Audits; Loadout gets it in a
  later release. PLAN section 39.

### Access Portal 0.5.1 (2026-12-09)

The heading and line added in 0.5.0 ("Who can open each app") were clutter:
the bar already says where you are.

- The heading and the line under it are gone. The page starts with
  Onboarding Default Access, right under the bar.
- Screen readers still get a page heading; it is just not shown.

### Access Portal 0.5.0 (2026-12-09)

On a desktop the page sat in a narrow column with empty space on both
sides, and it did not look like Loadout or Maps. It now shares their frame.

- A white bar runs across the top and stays put as you scroll: the key,
  the name and the version on the left, your account and Sign out on the
  right. It is the same bar Loadout and Maps have.
- The page is as wide as Loadout now, so the People table has room. Emails
  and dates fit on one line on a normal desktop window.
- The demo notice is the same yellow strip across the top as in the other
  apps.
- The heading says what the page is for: "Who can open each app".
- On a phone the bar scrolls away with the page, and everything else is as
  before. The sign-in card is unchanged.
- Nothing about the switches or who can open what changed.

### Access Portal 0.4.3 (2026-12-09)

Two loose ends from connecting Backup Audits.

- Sign out everywhere now says what it really does: the tooltip and the
  confirm box name Loadout, Maps and Backup Audits. Backup Audits has
  signed people out since its 0.9.0; only the words were behind.
- The wall board TV account can never open Backup Audits. This page already
  showed its switch as off and locked; the rules and Backup Audits 0.9.1
  now agree, even if the onboarding default is turned on.

### Access Portal 0.4.2 (2026-12-09)

Backup Audits now listens to its switch, so the owner decides who can open
it. Until now every signed-in employee could.

- The "Not connected yet" tag is gone from Backup Audits. Its switches now
  work: off means the person sees "Backup Audits is off for your account"
  and no audit data.
- It still starts off for everyone but admins and the owner. Turn it on for
  one person, or for everyone with Onboarding Default Access.
- A switch you flip takes effect at once, even for someone who has Backup
  Audits open.
- Someone who signs in to Backup Audits for the first time now shows up in
  People here, so you can switch them on.
- Version 0.4.1 was the CRM's own update (its tag was removed then).

### Access Portal 0.4.0 (2026-12-09)

The owner wants CRM and Backup Audits handled from the same page as Loadout
and Maps, and off for everyone but admins for now.

- Two new switches: CRM and Backup Audits. Each person has one, and
  Onboarding Default Access has one for each.
- Both start off. Nobody has to turn anything off first: until an admin
  turns one on, only admins have these two apps.
- Both carry a "Not connected yet" tag. CRM is not built yet, and Backup
  Audits does not check its switch yet, so today every signed-in employee
  can still open Backup Audits. What you set is saved and takes effect when
  each app is updated to check it.
- Loadout and Maps are unchanged and still start on.

### Access Portal 0.3.1 (2026-12-09)

The owner wanted the top section named for what it does. "New people" read
like a list of people, when it is really the starting access for anyone who
joins.

- The "New people" section is now called "Onboarding Default Access".
- Every hint and message that pointed to it by name uses the new name, for
  example "follows Onboarding Default Access" on a switch.
- Messages that talk about the people themselves still say "new people",
  for example "Maps turned on for new people".
- Nothing about how the switches work changed.

### Access Portal 0.3.0 (2026-12-09)

The owner wanted a way to get someone out of Loadout and Maps on every
device at once, for example after a lost phone or a computer left signed in.

- Each person's More menu has "Sign out everywhere". It asks first, then
  signs them out of Loadout and Maps on every phone and computer.
- They can sign in again right away. Their role and switches stay as they
  were. To keep someone out, pause them on People in Loadout, as before.
- They see "An admin signed you out. Sign in again." on the sign-in screen.
- A small "Signed out" tag sits beside their name until they sign in again.
  Hover it to see when it happened.
- It is not on your own row: use Sign out at the top. Only the owner can
  sign out another admin.
- Maps follows it from Maps 0.16.0. Loadout gets the same sign-out screen
  in its next release; until then a Loadout screen that was already open
  just stops getting new data.

### Access Portal 0.2.2 (2026-12-09)

The owner wanted the page to have a proper name of its own, so it is easy to
tell apart from the word "access" used everywhere else.

- The page is now called "Access Portal": in the browser tab, on the sign-in
  card, at the top of the page and in the footer.
- A small blue key sits beside the name and is the tab icon. The tab had no
  icon before.
- The address stays `/access/`, and nothing about how the page works
  changed. Loadout and Maps still label their links "Access"; they change
  with their own next releases.
### Access 0.2.1 (2026-12-03)

The owner's sign-ups dashboard could not tell which site a new person used,
because several sites share one login. The Access page now says so too.

- After you sign in, at most once a day on each device, the page sends one
  small note to the owner's own sign-ups service: "this person was seen on
  Access".
- What is sent: your sign-in proof, the project name and the site name. The
  service keeps only the user id, the site and the times.
- If the service cannot be reached, nothing breaks and nothing is shown. The
  page tries again the next time it opens.
- Nothing on screen changes.
### Access 0.2.0 (2026-12-03)

The owner could not tell when someone signed up or was added. The date was
already stored; the page just did not show it.

- A new "Added" column sits before "Last seen" and shows the date and time
  in your own time zone. Hover the cell to see whether the person signed in
  on their own or was added by an admin. It never shows who.
- Older entries from before the date was kept say "Not recorded", and they
  stay at the bottom when you sort by Added, either way.
- You can sort by it, and hide or show it under Columns like the others.
  A column layout you saved on 0.1.0 keeps working, and the new column
  shows until you hide it.
- A date wraps only between the day and the time, never inside "11:31 AM".
  The same goes for Last seen.
- An email address that has to wrap breaks at the "@" first, not in the
  middle of the domain.

### Access 0.1.0 (2026-12-02)

The owner wanted one place where an admin hands out access to Loadout and
Maps with switches, instead of everyone with a company account getting
everything.

- A "New people" card with a switch per app: what someone gets on their
  first sign-in, and what everyone without their own switch has now.
  Turning one off asks first and names everyone who would lose that app.
- A table of everyone on the roster: name, email, role, a switch per app,
  last seen. Sort by any column (ascending, descending, back to the
  default), show or hide Email, Role and Last seen, search by name or email.
  The sort and columns are remembered on that device. On a phone each
  person is a card with the switches side by side.
- A switch that follows "New people" says "default"; flipping it gives that
  person their own switch, and "Use default" in the row's More menu takes it
  away again.
- Admins show on and locked, paused accounts off and locked, the wall board
  Loadout on and Maps off, both locked.
- Each flip saves at once with a short note at the top; if it cannot save,
  the switch goes back and says "Could not save".
- Built for more apps later: the switches come from one list in the page,
  and adding an app is three steps (written at the top of the page and in
  PLAN 36.7).

## Changelog

### 0.32.0 (2026-12-31)

The six buttons on Home had long names that people had to read to tell apart.

- **Each button has a short name now**: Pick up, Deliver, Return, Pull,
  Receive, Audit. The line under it still says where the product goes, such as
  "Van to client". Each button opens the same screen as before, and that
  screen has the same short name.
- **The buttons sit in two groups**, Field (Pick up, Deliver, Return) and
  Warehouse (Pull, Receive, Audit). Field is first because Pick up and Deliver
  are used most. Someone with buttons from only one group sees no headings, so
  a tech's Home still has just three buttons.
- On a computer each group is one row. On a phone the buttons are a little
  tighter, to make room for the headings.
- Who sees what lists the buttons by the new names, in the same order as Home.
  Nobody's settings change.
- **Bring back** keeps its name. It is for product that never got delivered;
  Return is for product the client already had.

### 0.31.0 (2026-12-28)

Leaving out one or two things meant ticking every other box by hand.

- **Select all and None on each filter group.** Select all ticks the whole
  group, so you can untick the few you do not want. With words in the group's
  search box, both act only on what it found.
- **Products with a blank are listed too**, as "No brand", "No type" or "No
  location". Without that, Select all would have hidden them. The dropdowns on
  the phone have the same choice.
- Past three ticked in a group, the list shows one tag, such as "Type: 11
  picked", instead of a row of them.

### 0.30.0 (2026-12-28)

Two changes to make the inventory easier for employees: a clearer name, and a
faster way to browse it on a desktop.

- **Filters sit at the left of the list on a desktop**, as in Backup Audits.
  The row of dropdowns took one category or one brand at a time. The panel has
  a checkbox for each value, so you can tick two brands, or a category and two
  shelves. Each value shows how many products it would give.
- Groups fold, and a long one has its own search box. **Hide** folds the panel
  to a thin bar that shows how many filters are on. This device remembers
  whether the panel is hidden and which groups are folded. It does not remember
  the ticks: a reload starts with the whole list, as before.
- The page is wider on a big screen, so the table keeps its room beside the
  panel. Narrow windows and phones keep the dropdowns and the Filter button.
  If you make the window narrow with several values ticked, they stay on.
- A long category such as Surveillance no longer breaks in the middle of the word,
  and the Low stock tag stays on one line.

"Shelf" meant two things: the screen with every product on it, and a real shelf
such as Shelf B. That is confusing for someone new, and too small a word for the
whole inventory.

- **The Shelf screen is now called Inventory**, on the tab bar, the page itself,
  and in every tip and message that points to it.
- A real shelf is still a shelf: labels, locations, counts and "Shelf to pull
  from" read as before.
- Only the name changed. Bookmarks, printed labels and links keep working.

### 0.29.1 (2026-12-27)

Four small things that would trip up a new employee, found by walking through
the app as one.

- **Scan finds a unit by its short ID.** Units without a serial show a
  six-character ID, but typing it into Scan said "Not in the catalog yet". It
  now opens the unit. If two units share the same six, Scan lists both.
- **A tech's Home starts with what they came to do.** Pick up, deliver and
  return are on top, and Out with me is below them.
- **Menus close when the page changes.** Going back with a menu open used to
  leave it on top of the next page. A form with something typed or scanned in it
  still stays open, so no work is lost.
- **Close job says what was never pulled.** The lines still on the shelf are
  listed with how many. It is a reminder only: the job can still be closed.

### 0.29.0 (2026-12-27)

The rollout starts with devices only, so new employees should not meet wire
yet. One setting now hides it until the shop is ready.

- **Office, Settings, "Track wire and cable boxes"** is off to start with. While
  it is off, wire sold by the foot and its boxes do not show on Shelf,
  Locations, Labels, QR codes, Audit, Movements, the reports, the wall board or
  any search. New product and Receive no longer offer them.
- Nothing is deleted. Turn the setting on and the same boxes, feet and history
  are there again. Exports and backups always include wire.
- Patch cables, connectors and splitters are counted one by one, so they stay.
- **Jobs keep their wire lines**, on the job page and the printed pull sheet,
  tagged "Wire, not tracked yet". They have no buttons and count toward
  nothing: once everything else is delivered, the job is Delivered and can be
  closed. A job with only wire on it says so and can be closed too.
- Scanning a wire box, its label or its UPC says "Wire is not tracked in Loadout
  yet" instead of "Not in the catalog yet".
- A purchase order that already has wire on it can still be received in full.
- The inventory sheet import skips the wire tab and says why.
- Phones still on the older version keep working beside this one. Both save the
  same status and counts on a job, so they do not undo each other.

### 0.28.0 (2026-12-22)

The app switcher now opens from Loadout too.

- **Right-click the Loadout mark at the top left** (press and hold it on a
  phone) to get the list of the other apps. Maps, Access, CRM and Backup
  Audits got it first; Loadout was being changed at the time and was left
  out, so the owner right-clicked here and nothing happened. A normal click
  still goes to Home.
- Apps the person cannot open are greyed out, and Access shows only to
  admins, the same as everywhere else. The wall board does not get the list.
- The list is kept with the rest of the app, so it still opens with no
  signal.

### 0.27.1 (2026-12-21)

Three fixes from the owner's first week with the shop's own data.

- **Search on Shelf, Locations finds what is on a shelf.** The owner typed an
  item there and got nothing, although that item sat on one of the shelves.
  The box only looked at area and shelf names, and a search box should not
  quietly search less than it seems to. Now a location shows when its name
  matches or when something on it does: a product, a wire box label, or a
  unit's serial or MAC, with the same rules as the All list. Under that
  location, "Matches here" names each thing with how many are there (five at
  most, then "and N more"), each one opening the product, box sheet, or
  unit. A line above says how many products match, with a link to see them
  in All. The box now reads "Area, shelf, or what is on it".
- **Area and shelf can be changed in the location's own panel.** The panel
  greyed them out and said to add a new location if the shelf moved,
  although Rename has existed since 0.11.1 and the owner found it extra
  steps. An admin or manager now types the new area or shelf and saves; it
  runs the same rename as the Rename button (which stays), with the same
  checks. Others see the fields greyed with a hint that says who can change
  them.
- **The Staged tab counts every unit sitting in a staging area.** It only
  counted units pulled for a job, so a unit put in a staging area any other
  way (Check in, Receive, import) counted as in stock and the tab read 0.
  Such a unit now reads "In the staging area" and "Not on a job". Nothing
  stored changes, and pulling, picking up and closing a job work as before.
  The Units screen now says it lists items tracked one by one, by serial
  number or MAC; counted product is on Shelf, and an empty Staged tab points
  there when counted product sits in a staging area.

### 0.27.0 (2026-12-17)

The owner wanted the company's own mark on its labels. Every QR code Loadout
prints now has the house mark in the middle, on a small white square.

- It is on every label size (Avery 5160, 2 x 4 in, both square rolls, with
  or without the name line) and on the job code of a printed pull sheet.
- To make room for the mark, the code is drawn denser, so it still reads
  with its middle covered. The mark takes 22% of the code's width.
- Why 22%: on a test sheet, Loadout's own Scan on an iPhone read 30 of 30
  codes at a large size, and the 22% codes read 12 of 12 at 23 mm, the
  smallest roll label (the 26% codes did too). The 18% codes were not tried
  at 23 mm, so 22% is the smallest mark that has passed both.
- What the code says has not changed. Labels already stuck on shelves,
  boxes and units keep scanning, and Scan works the same.
- Office, Settings has a new switch next to Default label size: "House mark
  in the code", on by default. Turn it off if a label printer prints the
  middle too dark to scan; codes then print exactly as they did before.
- Not tested on paper or on a real label printer yet. Print one sheet and
  one roll label and scan them before printing a batch.

### 0.26.4 (2026-12-17)

On a phone, the answer to a scan showed up more than a full screen below the
camera, under the code field and the list of earlier scans. You scanned a
label and saw nothing change until you scrolled down.

- After a scan or a typed look-up, the result card now sits at the top of
  the Scan screen, just under the header, and the screen scrolls to it. The
  same goes for tapping a code in "Scanned on this phone".
- A "Scan another" button above the result scrolls back to the camera and
  starts it if it is off.
- Tablets held upright (up to 860 px wide) get the same order, since the
  result fell low there too. Wider screens, where the result already sits
  beside the camera, are unchanged.
- Layout only: no card shows or does anything different, and nothing about
  what gets saved changed. PLAN section 38.8.

### 0.26.3 (2026-12-16)

On a narrow laptop window or a tablet (641 to about 720 px wide), the top
bar dropped the signed-in name and role to a second row, and a job's line
list showed two title bars, one above the other.

- The top bar now stays one row at every width. A long name ends in "..."
  (the Account sheet shows it whole), and from 641 to 799 px the version
  badge hides (it is still in the footer).
- The line list has one title bar. Where the lines are short rows, Expand
  all sits in it beside Add lines and Edit columns. Phones are unchanged.
- Layout only: nothing about what gets saved changed. PLAN section 38.7.

### 0.26.2 (2026-12-11)

Importing an older copy of the inventory sheet quietly undid work done in
the app. A shelf someone had pulled from went back to the sheet's number,
and the dry run only said "count changed", so nothing told you that pulls,
receives, or cuts made in Loadout since the last import were about to be
lost.

- The import's dry run now starts with a Changed in Loadout group: every
  shelf count, wire box, and unit the sheet would change after Loadout
  changed it, with Loadout's number, the sheet's, the difference, and what
  happened in Loadout since (for example "1 adjustment and 1 move since the
  import on Dec 7").
- Each of those rows keeps Loadout's number unless you switch it, or all of
  them, to the sheet's. The count that will be replaced shows beside Import,
  and the confirm names each one before anything is written.
- A kept row is left alone and listed again next time. A replaced one says
  on its history line what Loadout had and what the sheet set.
- If the app cannot read what was done in Loadout (no signal, for example),
  the dry run says so and Import asks before going ahead.

### 0.26.1 (2026-12-10)

On a computer the job page's buttons often ran past one row, and the
thin divider lines between groups could be left hanging at the end of a
row, with Close job alone on the next one. Separately, a screen opened by
an address with something after a question mark, like the warehouse TV's
`?board=1`, could come back on the old version after a release and keep
that old copy for when there is no signal.

- The job page's buttons now wrap in whole groups: the next step with the
  work on the job, then the paperwork, then the board button with Close
  job. Space marks the groups instead of lines, and Close job sits at the
  right end, set apart from the board button. Phones are unchanged.
- On a narrow computer window the five count boxes under the job header
  no longer leave Delivered alone in a corner: a short last row now fills
  the width.
- The app always checks with the server for a newer copy of its own page
  and files before saving them for offline use, so a release cannot be
  undone by a copy the browser kept. It still opens with no signal.

### 0.26.0 (2026-12-10)

On a phone the job page opened with nine buttons of equal weight before
the first line, with Close job right next to Remove from board, and each
line was a card most of a screen tall: the demo job ran to about 8,800
pixels. Techs and the warehouse use this page on phones all day, so the
thing to do next was hard to find and the lines were a long scroll.

- The job page now leads with one button, the job's next step: Start or
  Keep pulling, Pick up, Confirm delivery, Close job, or Request what is
  short. A Portal job waiting for review leads with Mark reviewed. A tech
  with product both in the van and in the staging area gets Confirm
  delivery and Pick up side by side. Someone with nothing to do on the
  job (accounting) gets no button there.
- On a phone everything else is under **More**, in three groups: Work on
  the job, Paperwork, and Board and closing. Each choice does exactly
  what its button did, and Close job still asks first.
- On a phone each line is one short row: the product, its numbers, and
  its state. Tap it to open the full card with its buttons; it stays open
  while you work, and **Expand all** opens every line at once.
- The top of the page is the job number, the client and job, the progress
  bar, and a line of counts. **Job details** shows the rest, including the
  install date.
- On a computer the buttons are the same, the next step first and filled,
  and Close job sits apart from Show on board. Nothing that is saved has
  changed.

### 0.25.3 (2026-12-10)

A sheet saved against the numbers it showed when it opened. If someone
else pulled from the same shelf, checked out the same unit, or cut from
the same box while it was open, the save went through anyway: a shelf
could go below zero, a line could be staged past what it needs, and a
unit checked out to one tech could be handed to another without a word.
Two phones cutting the same box could also lose one of the cuts.

- When you tap the button, the sheet looks again at the shelf, line, box
  or unit as it is right now. If something changed that matters, nothing
  is saved: the sheet stays with what you typed, shows the new number
  (for example "Someone else took from Shelf A while this was open. It
  now has 0. Nothing was saved."), and updates its own figures so you can
  adjust and tap again.
- Feet cut from a box, and taken off with Got rid of it, now add up when
  two phones do it at once. If two offline cuts take more than a box
  held, the box says Over-cut until someone takes a reading.
- Count and Audit save the number you counted, not the difference from
  what the phone last saw.
- A job's stored status is put right from its lines when they load, so
  closed jobs and Aging no longer keep a stale summary.

### 0.25.2 (2026-12-10)

When the server refused a save, the sheet had already closed, so whatever
was typed into it (three serial numbers on Receive, a note on Retire) was
gone and only a short message said "Try again". Now a sheet stays open
until its save is answered.

- If the save is refused, the sheet stays with everything you entered and
  says right above its buttons that nothing was saved and to try again.
- With no connection, or a connection too slow to answer within a few
  seconds, the sheet closes and says the change is saved on this device
  and syncs when the connection is back, instead of the usual "saved".
- If the server refuses such a change later, a Not saved box under the
  header names what was not saved. It stays until you dismiss it.
- The importer says "Imported." only once the server has taken every
  batch. If a batch is refused it stops, says how many records went in
  and how many did not, and running the same file again is safe.
- If the importer cannot check what earlier imports wrote, the dry run
  says so, and Import asks you to confirm before going ahead anyway.

### 0.25.1 (2026-12-10)

On a slow connection a second tap on Save cut could record the same cut
twice, because the button stayed live while the first save was still on
its way. Now each save button goes grey and says Saving... until the save
is done, and comes back if the save is refused.

- The same goes for Pick up, Delivered to site, Finish audit, Save
  settings and the other buttons that stay on screen while they save.
- Save cut checks the box again when tapped. If someone else saved that
  box in the meantime, it shows the new mark and asks you to check before
  saving.
- Serialize takes at most 200 units at a time, the same as Receive. For
  more, do it in two goes.
- The small links at the top of Orders, Tracking and Week, and What do
  these do?, are a darker blue so they are easier to read.
- The Up and Down buttons for column order and the wall board order are
  wider on a phone.
- Cancelling Close job from Home puts you back on the button you tapped,
  and the two copy boxes are named for screen readers.

### 0.25.0 (2026-12-09)

Leftover cable could not be recorded as recycled or thrown out, because
wire counted in feet has no Adjust. Now it can, the same way as everything
else.

- A box sheet has a Got rid of it button for warehouse, managers and
  admins. It asks how many feet (all that is left, to start), what
  happened to them, and a note, which is required for Other.
- The feet come off the box and off on hand. Taking every foot empties
  and closes the box, as a cut to zero does.
- The Retired and removed report lists it in feet with the box, for
  example "40 ft, box C926", and the history says what happened.

### 0.24.4 (2026-12-09)

HP's own product data (through Icecat, a catalog manufacturers feed) now
backs the HP reference list, so its barcodes are the US models' own.

- 69 of 72 HP printers have a UPC (was 65). Icecat agreed with 36 of the
  barcodes already there; one that disagreed (Tank 1504w) now carries the
  US version's barcode.
- Five more part numbers gained their US ending (#BGJ).
- Ubiquiti is not in Icecat's free tier, so its list is unchanged.

### 0.24.3 (2026-12-09)

More of the reference lists' barcodes are filled in, so fewer products
wait for their first scan to learn one.

- Ubiquiti: 75 of 397 products have a UPC (was 51). Amazon ASINs are
  still only 3; the stores that show them refused automated lookups.
- HP: 65 of 72 printers have a UPC (was 53) and 61 have an ASIN (was 32),
  and four part numbers gained their US ending (#BGJ or #B1H).
- Every number still comes from a page that names that exact model; where
  two pages disagreed, the field is left blank rather than guessed.

### 0.24.2 (2026-12-09)

The catalog review was hard to read: part number, UPC, and ASIN ran
together in one column headed "What".

- Part number, UPC, and ASIN now have a column each. A blank reads "Not
  found", so a missing barcode is plain to see instead of just absent.
- On a product already in the catalog, a changed number reads stored then
  file value, and a value only the catalog has reads "(kept)".
- "What" is now "Notes": the category for a new product, other changed
  fields (name, description) for a changed one, and the reason for a
  possible duplicate.

### 0.24.1 (2026-12-09)

The Product catalog page now says what its reference list buttons do, so
the review table is easy to find.

- The buttons read "Review the Ubiquiti list" and "Review the HP printer
  list", under "Bring a file in, or review a reference list", with a line
  saying each opens a review table and nothing changes until Apply.
- With no review open, the page says where the table will appear; once a
  file or list loads, the page scrolls to it.

### 0.24.0 (2026-12-09)

The owner asked for a way to record that something from inventory was
recycled or thrown out. Before this, Retire took a free-text reason and the
unit vanished: nobody could list what had been retired, and stock with no
serial could only be adjusted down with no record of where it went.

- Retire now asks what happened to the unit: Recycled (e-waste), Thrown
  away, Returned to the vendor, Sold or given away, Lost or missing, or
  Other. The note is optional, except for Other. The choice glows until it is
  set, and each choice says when to use it.
- Stock counted without serials: Adjust has a new reason, Got rid of it. It
  asks the same question, takes the number away from that shelf, and logs it.
- Shelf, Units has a Retired tab. Retired units stay out of All and every
  count, as before.
- Office, Reports has Retired and removed: date, product, serial or
  quantity, what happened, who, and the note, with a filter by outcome.
- A unit retired by mistake can now be brought back by an admin, from the
  Retired tab or the unit's panel. Its history keeps both steps.
- The history reads "Recycled by Warehouse" and so on.
- Units retired before this release show as Other, with the reason that was
  typed. Nothing old was changed.
- Data: a unit gets `disposal`, `retiredAt` and `retiredByName` beside
  `retiredReason` (now the note); a `writeoff` movement gets `disposal` and
  `disposalNote`; Bring back writes an `unretire` movement. No rules change:
  warehouse, manager and admin already write these, and Bring back writes
  only keys a tech may already write.

### 0.23.0 (2026-12-09)

An admin can now sign a person out of Loadout on every device at once, for a
lost phone or a computer left signed in. The button is on the Access Portal
(Access Portal 0.3.0); this release is Loadout's side of it.

- When an admin chooses Sign out everywhere for you, Loadout signs you out
  and the sign-in card says "An admin signed you out. Sign in again." It
  happens when Loadout opens, or within a moment if it is already open.
- You can sign in again right away. Your role and what you can open do not
  change. To keep someone out, an admin still pauses them on People.
- Nothing else on screen changes.

### 0.22.0 (2026-12-09)

The shop's inventory sheet gained columns on the Devices tab, and the import
now reads them.

- Holders were wrong. The old Pulled For column often held a client's name,
  so units came in checked out to a client. The sheet now has Pulled For
  (Employee) for the person and Client Pulled For for the client, and the
  import uses both. Units the import checked out earlier get their holder
  corrected, and units no longer pulled are checked back in. Units someone
  checked out in Loadout are left alone.
- Some units have two numbers. The new Serial Only column becomes the
  unit's serial, a MAC stays in its own field, and a second serial is kept
  as Other serial. Searches on Scan, Units, and QR codes find either one.
- Products can carry a model name beside the part number, from the Model
  column. Shelf search and Scan find it.
- Double counts had to be cleared by hand when a product moved from a shelf
  count to units. The dry run now lists those old counts, and Import sets
  them to 0 unless you untick the box.
- Counted By and Pulled By go into the notes of the movements, and a Status
  that disagrees with the row shows as a warning.

### 0.21.0 (2026-12-08)

So the catalog can leave Loadout and come back without anyone retyping it,
and so Ubiquiti and HP gear arrive with their barcodes already known.

- Office has a **Product catalog** card (admin and manager). It downloads
  every product as Excel or CSV, with UPC, ASIN, model, and part number
  kept as text so Excel does not drop leading zeros.
- A catalog file comes back in through a review, not straight into the
  database. Each row is sorted as New, Changed (stored and file values side
  by side), Same, or Possible duplicate (the same product twice in the
  file, a UPC already on another product, or a different UPC from the one
  stored), and each gets its own choice. Nothing is written until Apply,
  and a blank cell never erases a stored value.
- Two reference lists ship with the app, Ubiquiti (UniFi, UISP) and HP
  LaserJet and OfficeJet, in `catalog/`. A UPC or ASIN is only there when a
  retailer page for that exact model showed it; the rest are left blank and
  are learned on the first scan, as before.
- Products can carry a part number (`partNumber`), for HP's product numbers.

### 0.20.2 (2026-12-03)

- What: once a day per device, a signed-in work account sends one small note to the owner's private sign-ups dashboard (`https://pawprints-worker.sevendwarfs.workers.dev/signupwatch/seen`) saying it was seen on Loadout. The note holds only the site name and the project id; the sign-in token rides along so the dashboard knows who it is.
- Why: the dashboard shows which site each new account was first seen on. Maps and Access send the same note under their own names.
- How often: at most once every 24 hours per account on each device. A note that did not go through is tried again at the next sign-in or reload.
- A failure never affects sign-in: the note runs in the background, nothing waits for it, and nothing is shown or saved if it fails. It is not sent in demo mode, emulator mode, or offline.
- Nothing on screen changes.

### 0.20.1 (2026-12-03)

A fix for a sign-in bug that 0.20.0 brought in.

- What broke: after signing in, Loadout stayed on the "Sign in with Google"
  card. No error showed, and reloading did not help.
- Who it hit: almost everyone who had used Loadout before 0.20.0, because
  their saved screen layout is stored with their account. People signing in
  for the first time were not affected, which is why the 0.20.0 tests missed
  it.
- Why: sign-in loads the saved layout before the new access check runs, and
  that step marked the person as already inside the app. The access check
  then thought the app was running and never opened it.
- The fix: the app keeps its own note of whether it is running, separate
  from who is signed in. While sign-in finishes, the button reads "Signing
  you in...". If sign-in cannot finish, the card says so in plain words
  instead of sitting idle.
- Nothing about who can open Loadout changes.

### 0.20.0 (2026-12-02)

Loadout is still being built, and Maps is ready for a field tech this week.
Until now anyone with a company Google account who opened Maps could also
open Loadout and read the whole inventory, because the two share one
sign-in. This release lets an admin decide, person by person, who can open
each app.

- A new Access page at `/access/` (admins only) lists everyone who has
  signed in to Loadout or Maps, with a Loadout switch and a Maps switch on
  each row. A "New people" pair of switches sets what someone gets the first
  time they sign in, and what everyone without a switch of their own has.
  Nothing changes on release day: with no switches set, everyone keeps what
  they have.
- Someone Loadout is switched off for sees a short screen ("Loadout is not
  open to you yet. Ask an admin.") with their email and Sign out, and none
  of the inventory loads behind it. If an admin switches them on, Loadout
  opens by itself, no reload; switched off, it closes the same way.
- The database itself refuses, not just the screen. Inventory reads and
  writes now check the switch as well as the role, Maps checks its own
  switch, and a person can always read their own roster entry so the apps
  can tell them they are shut out.
- A paused (deactivated) account now opens neither app. Before, a paused
  account could still read everything; pausing now means what it says. The
  Deactivate confirm says so.
- Only the owner can make, change, pause, or remove an admin. Other admins
  still manage everyone else. On People, an admin who is not the owner sees
  Change role and Deactivate greyed out on admin rows ("Only the owner can
  change an admin."), and the Admin choice greyed out when changing anyone
  else. The owner's row carries an Owner tag.
- People has an Access button and a "Can open" column showing which apps
  each person can open right now. Settings and Who sees what link to the
  Access page too. The Account sheet says which apps this account opens.
- Admins always open both apps, so the people who hand out access can never
  lock themselves out. The wall board account always shows the board.
- Demo: add `&gate=inventory:off` to see the screen a switched-off person
  gets (`?demo=1&role=tech&gate=inventory:off`).
- For testing on this computer only, `?emu=1` runs Loadout against local
  emulators; it cannot switch on at the live address.
- Rules change: yes (deploy after pushing the pages). Storage rules: no
  change, so product photos stay readable by company accounts.
- A phone still running the old Loadout after an admin switches someone off
  shows "Your role cannot read this" boxes until it updates.

### 0.19.1 (2026-11-30)

The owner is buying a label printer that prints one square label at a
time. Loadout could only lay labels out on letter sheets, and a label
printer's paper is one label, so the browser has to print one label per
page at exactly that size.

- Two new label sizes beside the sheets: Square roll, 1 x 1 in and Square
  roll, 23 mm (the Brother pre-cut size). One label per printed page, the
  page set to the label, nothing else on it.
- The QR fills the square. A 1 inch label has no room for readable text, so
  there is none unless "Add the name under the code" is ticked; then the
  name prints in one line at 6 pt and the code shrinks to make room.
- The code keeps 5 blank modules around it on a roll (4 on sheets), so a
  print that lands half a millimetre off still has the 4 a scanner needs.
- The print preview has a Size picker, so any Print label can go to a roll.
  It shows rolls at true size, with one line on what to pick in the print
  window. Each device remembers the last size picked.
- The Settings link to Who sees what gained its missing tooltip.
- Sheet printing is unchanged: same page size and page count as 0.19.0.

### 0.19.0 (2026-11-20)

The owner wanted someone to run the shop day to day without also handing
over control of who works there, and wanted to decide which doors and Office
cards each role sees, so people only see what they use (PLAN 34.2).

- New role: Manager. Everything an admin does (approving order requests,
  QR codes and retiring labels, Settings, Import, Reports, Backups, Export)
  except People and Who sees what. Only an admin gives someone a role.
- Office, Settings, Who sees what (admin): a grid of every Home door and
  Office card against Manager, Warehouse, Tech, and Accounting. Untick a
  box and that role no longer sees the door or card, its count, or its
  shortcuts; a link to it says the screen is turned off. A box the database
  would refuse for that role is greyed, and its tooltip says why. Admins
  always see everything. Reset to defaults puts back the split Loadout
  ships with. Nothing changes for anyone until an admin saves.
- Hiding is not security: the database still decides every change.
- Rules: manager writes wherever warehouse does, approves requests, and
  saves settings; only an admin changes roles or Who sees what. Not
  deployed.
- loadout-worker 0.5.0 lets a manager through wherever warehouse goes.
  Not deployed.

### 0.18.0 (2026-11-19)

The owner asked to see every QR code in one place, and to stop a damaged,
lost, or misplaced label from working (PLAN 34.1). A code cannot be pointed
at another thing, because it is that thing's id: the first thing would be
left with no code. So the fix is retire the bad label, then print a new one.

- Office, QR codes (admin): every code, what it points to, where it is,
  In use or Retired, and when it was last printed and by whom. Search by
  name, code, serial, MAC, or box; filter by kind and label; sort; choose
  columns. Each row has Open, Rename, Reprint, and Retire label.
- Retire label asks why (Damaged, Lost, On the wrong thing, Other with a
  note). Every label printed for that thing so far stops working; scanning
  one says when and why it was retired and offers Open (and Reprint for the
  admin). The retire is on the thing's history.
- A label printed after a retire ends its code with the new number (`.2`).
  Labels that were never retired print exactly as before, so every label
  already stuck on a shelf keeps working.
- Printing from Labels or QR codes now records who printed each label and
  when, when Print is pressed (not on the preview).
- Rules: techs may write those three printed fields, in their own name and
  nothing else. Proven in the emulator, not deployed.

### 0.17.0 (2026-11-19)

Tying a new box's UPC to a product meant picking it out of one long
dropdown, which was slow on a phone; techs, who are usually the ones holding
the box, could not use the lookup at all; and people wanted to keep the
Amazon listing next to the product (PLAN 33.1 items 5 and 9).

- Scan looks an unknown UPC up first and shows what it probably is, with
  the closest products already in Loadout as cards and None of these: make
  a new product, which fills New product in from the lookup.
- A search list replaces the dropdown: type a name, brand, model, or ASIN.
  Saving the UPC still asks once.
- Techs can use the lookup and see the matches (a tap opens the product);
  saving a UPC or making a product stays with the office and warehouse.
  This needs loadout-worker 0.4.0 deployed; until then a tech's lookup says
  their role cannot use it and goes to the list.
- The free lookup allows 100 a day, shared, so each answer is remembered on
  the phone for 30 days and the same box is never looked up twice there.
  When the limit is used up, Scan says so and goes to the list.
- Products can carry an Amazon ASIN with an Open on Amazon link; search,
  the export, and the inventory import know it.

### 0.16.0 (2026-11-18)

Wire cut from a box on the Shelf tab did not show on the job it went to,
two names for one number (job number and proposal number) confused people,
and shipments did not say which job they were for (PLAN 33.1 items 3, 4
and 12).

- The box sheet asks For which job on every cut: an open job, found by
  proposal or job number or client, or Not for a job for shop use. It is
  required, glows amber until picked, and remembers the last choice on this
  phone until the tab closes. Opened from Pull everything on a job, it starts
  on that job. The free-text For job field is gone.
- A cut carries the job's id, its label, and the client on its movement, and
  the box keeps the last cut's job. The Job report has a Wire used block
  (box, wire, feet, who, when, and feet per wire type) on screen, in CSV and
  XLSX, and in print; the job page shows Wire used with the same numbers.
  Older cuts with no job stay as they were.
- One label for a job's number: a job made from a proposal file or Portal
  reads "Proposal #1042" everywhere; a hand-made job reads "Job #H1118ABC"
  and shows No proposal on the job page and the Jobs list. Search finds a job
  by either number.
- Tracking, Receive, and the order page name the job each line is for (a
  link), or For stock; a package for several jobs lists each. Tracking has a
  search by tracking number, PO, proposal or job number, or client.
- Rules: a tech may not raise a line's returned count above what was
  delivered on it, and may stamp a box with its last cut's job.

### 0.15.0 (2026-11-18)

Product that came back from a client had no way back onto the shelf, people
asked to know why things come back, and the doors did not say where product
moves (PLAN 33.1 items 1, 2 and 6).

- A new door, Return from a client, for techs, the warehouse, and the admin.
  Pick the job (newest delivery first, search, or scan its QR), then scan,
  tick, or count what came back, or press All of it back. It goes to each
  product's usual shelf, or to the shelf whose label you scan. A staging area
  or a van is refused. Mark anything damaged; it still goes on the shelf with
  that noted. The job keeps its status.
- Every return asks why: Not needed, Wrong part, Client changed mind, Swapped
  out, Damaged, or Other with a few words. One reason covers the sheet, or
  each line gets its own. This applies to Return from a client, Bring back,
  and leftovers scanned back at Close job. Close's write-off keeps its own
  reason.
- The reason shows in the unit and product history, the Job report, and the
  Movements report. The job page and the Job report show what was returned
  and when.
- Every door, and the color band on each door screen, now says where product
  moves: Staging area to van, Van to client, Shelf to staging area, Carrier to
  shelf or staging area, Client to shelf, Count what is on a shelf.
- The Firestore rules change so a tech can return product to a shelf, and only
  by what the job line records as returned. Not deployed.

### 0.14.0 (2026-11-18)

The reading on the Scan screen jumped as the phone moved, people wanted to
see what they had just scanned, and they wanted to know which job needs the
thing in their hand (PLAN 33.1 items 7, 8 and 10).

- Scan locks on the first good read: the picture freezes and shows the code
  and what it is. Use this code opens it; Scan again drops it. A typed code
  opens at once.
- Pull, Bring back and Close job do not ask for a tap. The code shows on the
  picture for a moment, and the same label is not counted twice while it is
  still in view.
- Scan lists what was scanned on this phone in the last 7 days, newest first.
  Tap one to look it up again; Clear empties it. It stays on the phone.
- A scanned unit or product shows the open jobs it is on. A product shows
  how much is pulled and how much is still to pull on each job, with a button
  that opens that job's Pull screen at its line.
- Printed QR codes have a wider white border (4 squares, the QR standard),
  which helps phone cameras read them. The labels stay the same size.

### 0.13.1 (2026-11-17)

The owner pointed the iPhone's own camera at a Loadout label and nothing
happened. The QR held plain text (`loadout:loc:<id>`), which only Loadout's
Scan screen understands; a phone camera only opens web addresses (PLAN 33).

- Every QR Loadout prints is now a link: shelf, box, unit and product labels
  from Office, Labels (Avery 5160 and 2 x 4), and the job QR on a printed
  pull sheet. The link is `https://devriz.umbrellaautomation.com/loadout/?c=<kind>:<id>`,
  always the real site, even when printed from the demo.
- Opening that link signs in if needed, then shows the same result the Scan
  screen would. The code then leaves the address, so a reload does not repeat it.
- Old labels keep working inside the app. Every scan field reads the old
  text, the new link, and a typed `loc:<id>` alike; anything else is looked
  up as a UPC, model, serial or MAC exactly as before.
- Office, Labels says so in one line, so nobody reprints everything at once.
- The line printed under each QR, and the `qr` field saved on a record, stay
  the short `loadout:<kind>:<id>` code, so it can still be typed by hand.

### 0.13.0 (2026-11-13)

The owner read the comic and found three places where Loadout described a
shop that is not theirs (PLAN 32). The shop has shelves, a storage room, a
Tech area and the warehouse; it has no bays, and "Bay 2" was a guess from the
first plan. Leftovers at the end of a job were put back by picking a shelf
from a list, never scanned, so the counts drifted from what was really on
the shelves. And a short line went straight onto a draft PO that the office
marked ordered, with nobody approving the spend.

- **Staging area, not bay.** Every screen, sheet, tooltip, report column,
  export, print, the TV board and the data dictionary now say staging area,
  or the location's own name. The location kind reads Staging area (it is
  still stored as `bay`, so no data changes). The four places product can be
  are Shelf, Staging area, Van, Client. Jobs share one staging area, the
  shop's Tech area: a job no longer reserves a spot, and with only one
  staging location Pull picks it for you. New setups start with one Tech
  area instead of Bay 1 to 4, and the demo's spots are Tech area, Job shelf
  1 to 3.
- **Renaming real Bay locations.** If the first setup made locations named
  Bay 1 to 4, an admin renames them with Rename on Shelf, Locations (0.11.1);
  the printed labels keep scanning. Until none are left, Office, Settings
  opens with a one-line prompt saying how many still have Bay in their name,
  with a link to Locations.
- **Scan the leftovers back.** Close job's Back to stock and the Bring back
  sheet have the same scan field as Pull from stock, now with Use the
  camera. Scan a shelf label to say where things go, then each unit's QR; a
  product with no QR takes a number. Anything from another job says so and
  changes nothing. At close, what is not scanned back is written off with a
  reason, so every leftover is accounted for. A done box lists what went
  back and where.
- **Order request, approve, then order.** A draft PO is now an order
  request. An admin approves it, or sends it back with a note; Mark ordered
  waits for the approval, and changing an approved request's lines takes the
  approval off. The Pull door and the Pull screen split what is short into
  Not requested yet, Waiting for approval, and On order, and an admin sees
  how many requests wait on Office's Orders and tracking card. Requests
  ordered before this release are untouched.
- **The pictures** follow: comic panels 4 and 8, the flow chart's side path
  (Order request, Approve, Order, Receive), storyboard panels 7, 15 and 16,
  the SOPs, the role sheets, and the training deck.
- **Demo:** `?demo=1&baynames=1` adds two locations named Bay 1 and Bay 4 to
  show the Settings prompt.
- **Rules:** order requests get their own rules in the Loadout block (the
  copy is under Rules). Only an admin sets or changes the approval and the
  send-back fields; anyone else may only clear them. A request becomes
  ordered only once approved, and a warehouse change to an approved
  request's lines has to take the approval off in the same write. Techs and
  accounting still write no orders. Close job and Bring back write the same
  kinds of records as before, so their rules did not change. Checked in the
  local Firestore emulator, 52 of 52 cases. **Not deployed**: until it is,
  every role can still do its work, but only the app's buttons hold the
  approval; the server would let a warehouse account approve a request or
  mark one ordered without approval.

### 0.12.2 (2026-11-13)

The owner found the top of the storyboard messy: under the title sat a
thirty-line paragraph of every release note since v0.2, and it pushed the tabs
below the fold. The document is the shop's reference now, so the top should
read like one.

- **The header** is the mark and the title, the subtitle, and one line:
  "Version 0.12.2, updated Nov 13, 2026" with a What changed link. The tabs
  show on the first screen on a laptop and on a phone.
- **History** is a new last tab (`?tab=history`): one entry per version,
  newest first, in short sentences, with v0.2 to v0.6.2 under Earlier drafts.
  It prints on its own and comes last in Print everything.
- **The page chrome** is tidied: seven equal tabs with a clear selected
  state (two columns of 44 px tabs on a phone), Read this first and Contents
  in one box style with one heading size, and a footer with the version and
  date only. No tab's content changed. In the app only the version.

### 0.12.1 (2026-11-13)

The owner wanted the pictures to start where the work starts: the office
uploading the file from Portal the day a client accepts a proposal. The
comic began with someone holding paper, and the chart's first box only said
New job.

- **Comic panel 1** now shows the office dropping the proposal file (.csv)
  onto New job, with Use a proposal file picked. The words: "Client said
  yes. Uploading the proposal file." and "The file from Portal becomes the
  job. No file? Make the list yourself."
- **The flow chart's first box** reads New job, Upload the Portal file, or
  make the list, on In pictures and on the Overview, and the list under the
  chart says the same.
- **Storyboard panel 1, SOP-3, and the Office sheet** each say that the
  office uploads the proposal file, checks Here is what the file says, and
  creates the job, with making the list by hand as the other way.
- **The training deck** has the new comic and chart pictures, and the notes
  on the comic slide and the New job slide follow the same words.
- No change in the app beyond the version. New job still takes the
  proposal file ending in .csv; the rest of PLAN section 31 waits on
  sample files.

### 0.12.0 (2026-11-12)

The storyboard's pictures no longer matched the app: most of its sketches
were drawn before 0.8.0, with menus and screens that have since moved. The
owner also asked for the whole process in a form anyone in the shop can take
in at a glance, without reading the procedures.

- **In pictures**, the storyboard's new first tab and the page it opens on.
  A nine-panel comic follows one job from the client's yes to the shelf
  audit, with the same three people throughout (Office, Warehouse, Tech),
  each step's title in its door color, and the real screen element of that
  step on the phone or monitor. Each panel's title opens the same step in
  the Storyboard. Under it, the flow chart in three lanes, with the side
  path for what is short, the way back from a van, the audit loop, and one
  strip, Where the product is: Shelf, Bay, Van, Client. The comic and the
  chart print on one page each.
- **Your job in Loadout.** One sheet per role (Warehouse, Tech, Office,
  Accounting): the doors and screens that role uses, in order. Pick a role
  and print its sheet for the wall or the van.
- **The storyboard, redrawn.** All 15 sketches were checked against the
  demo; ten were redrawn and eleven added (Home and its doors, the board on
  a phone, the Pull screen, Receive a shipment, Confirm a delivery, Close
  job, Audit a shelf, Shelf with its filters, the photo sheet, the Job
  report, and the account block). The 26 panels follow the comic's order and
  each ends with a link to its procedure. The Overview opens with the chart.
- **How Loadout works** under Office (More for techs), About opens the
  comic and the chart in a new tab, so anyone can find them from the phone.

### 0.11.1 (2026-11-11)

The owner hovered over Retire on a unit and got nothing. Of about 390
buttons, about 290 had no tooltip, Retire, Check in, Archive, and Receive
among them, so the only way to learn what a button did was to press it.
The owner also opened a door on the phone and could not get back, and asked
whether locations can be renamed.

- **A sentence on every button.** Hovering any button now says what it
  does and what happens next. Anything that removes, ends, writes off,
  archives, retires, cancels, or signs out also says what is lost and
  whether the app can undo it ("Retire: takes this unit out of service for
  good ... It cannot be brought back from the app"). The sentences live in
  one table, so a new button picks one up as it is drawn, and
  `Loadout.tipAudit()` lists any button on the screen that still has none.
  Plain Cancel, Close, Back, Done, and Next stay quiet.
- **What do these do?** A phone has no hover, so a row of buttons with
  tooltips ends with this link on its own line. It lists each button with
  its sentence.
- **A way back from every door.** Pull, Pick up, Confirm a delivery,
  Receive, and Audit start with a Home link above their heading.
- **Rename and archive a location** (admin). Rename changes the area and
  shelf on every record that shows the name, in batches, and keeps the
  label code so printed labels still scan; it then offers a new label.
  Archive takes an empty location off the pick lists and the audit list,
  and Show archived brings it back. Settings points to Shelf, Locations so
  people who look there find it.

No rules change: admin could already write locations (the `loadout_*`
wildcard lets warehouse and admin write them, `archived` included) and every
field the rename rewrites on stock rows, units, wire boxes, products, jobs,
and job names. Nothing to deploy for the rules.

### 0.11.0 (2026-11-11)

Brand and category were free text, so the same brand could be saved three
ways ("Sonos", "SONOS", " sonos ") and the Shelf filter, the Stock report,
and anyone reading the data saw it three times. They are now pick lists.

- **Pick or type.** On New product and the product panel, Brand and
  Category are a field with a list under it: typing narrows the values
  already in use, each with its product count, and case and extra spaces do
  not matter. Leaving the field puts a match in the list's spelling. Type
  keeps its text field and suggests the types already used in the category
  picked. Brand may stay empty (cables have none); Category glows on New
  product until it is set.
- **New values are an admin's call.** An admin who types something new
  sees "Add 'middle atlantic' as a new brand" and a small confirm with the
  name already capitalized ("Middle Atlantic") to correct before it is
  saved. Anyone else sees "Not on the list. Ask an admin to add it." and
  cannot save that value; the rest of the form is kept and the field can be
  cleared. This keeps the lists short and spelled one way.
- **One list everywhere.** The Shelf filters, the Stock report's By
  category view, the inventory sheet importer, and the proposal file reader
  all match the same way and write the list's spelling, so a file that says
  "SONOS" lands on "Sonos". Product ids, line ids, and re-imports do not
  change; a re-import no longer renames "Sonos Amp" to "SONOS Amp" because
  the sheet shouted. New makes from an inventory import join the brand list.
- **Tidy what is there.** Office, Settings, Brands and categories (admin)
  lists both with their counts, flags the ones that are probably the same,
  and has Rename and Merge into. Either one rewrites the value and the
  readable name on every product carrying it, in batches, with one line in
  the history; if the connection drops part way, running it again finishes
  the job without doing anything twice.

No rules change: admin could already write any document under
`loadout_settings`, and the new `loadout_settings/lists` is one of them.

### 0.10.0 (2026-11-11)

Five changes the owner asked for after walking the app by role.

- **A photo from the UPC.** Photographing a boxed switch that a retailer has
  already photographed is wasted time, so the moment a UPC goes onto a
  product Loadout now asks whether the public lookup's photo is the right
  one. A person always decides, the photo is copied into the shop's own
  storage like a camera photo, and a busy or missing lookup just says so;
  the UPC is saved either way. Products that already carry a UPC get Find a
  photo, and an inventory import that adds UPCs offers to review them one at
  a time. The lookup runs through loadout-worker 0.3.0, so it needs that
  deploy before it works outside the demo.
- **New job, made plain.** "Import a Portal CSV" lost the people who have
  never seen Portal or a CSV file. The sheet now says what a job is and
  offers two choices in plain words: make the list yourself (three short
  steps, with what the shelf holds beside each line) or use the proposal
  file the office sends. The column-mapping table only appears when the
  file needs it. What gets written is exactly what 0.9.1 wrote.
- **More for techs.** A tech's last tab holds labels, movements, this
  phone, and About, none of it office work, so for techs it now reads More.
  Everyone else still reads Office, and links are unchanged.
- **A report for one job.** Accounting could not see everything on one
  proposal, and the job page does not export. The Job report shows every
  line of one job with its units, boxes, PO, and costs, and exports or
  prints like the other reports.
- **Who is signed in, up top.** The role sat in the footer where nobody
  looked, and Sign out sat one stray tap from a pull. The header now shows
  the name and role, and Sign out moved into the Account sheet behind them.
  The Loadout mark at the top left now goes Home from any screen, the way
  people already expected it to.

No rules change: admin and warehouse could already write every product
field, and every role on the domain can already read job lines and units.

### 0.9.1 (2026-11-11)

Shelf holds 268 products, and the only ways to narrow it were a tab, the
Consumables button, and search. Someone looking for "the patch cables in the
storage room" had to know what to type. History drew the same four-column
rows everywhere, which read like a spreadsheet when the question is "what
happened to this, in order" (PLAN 21).

- **Shelf filters** (PLAN 21.1): Category, Type, Brand, and Location, each
  All by default, with Consumables only beside them. Category is the
  product's own category (Network, Cable, Wire), and a product with none
  falls under its kind; Type narrows to the category picked; case and extra
  spaces do not split a category or brand. Every option shows its count, so
  picking one shows exactly that many. One row on a wide screen; a Filter
  button beside search on a phone, with a sheet that says how many products
  it will show. Chips under the search remove one filter each, and Clear
  filters removes them all. They reset on reload, so a filter set last week
  never hides a product from the person looking for it, and Consumables
  only no longer rides in the address either.
- **History as a timeline** (PLAN 21.3): one component for a product, unit,
  or location's history, the job and PO Timeline, and Last movements on the
  Scan card. Day headings, a dot per event in its family's color, the verb
  as the heading, one sentence, who and when, and the signed quantity on the
  right. A unit's history opens on where it is now. Show older pages through
  long histories 20 at a time; the product, unit, and location history no
  longer stops at 25 and the PO Timeline no longer at 30.
- **The home-screen tip is for phones and tablets only.** Desktop Chrome and
  Edge offer their own install, which made the strip, the Office card, and
  Office > This phone show on a computer. A computer now sees none of them;
  `#office/phone` lands on Office, and the desktop "open this address on
  your phone" state is gone.
- **Home**: with five doors on a wide screen, Audit a shelf spans the full
  width instead of sitting alone at half width.
- Words: three leftover "on Stock" and "under Stock" strings and the
  Consumables tooltip now say Shelf.

### 0.9.0 (2026-11-11)

A walk through 0.8.2 as warehouse, tech, and admin on a phone found that the
doors were simple but two of the screens behind them were not, and that two
jobs the shop does every week had no door at all (PLAN 20).

- **Pull has its own screen.** Pick up and Confirm a delivery each opened a
  short list with one button; Pull opened the full office job page with nine
  buttons and five numbers per line. The new Pull screen (`#pull/<jobId>`)
  shows only what to take from each shelf, in the board's walking order, with
  one "Pull 4" button per line. What the shelves cannot cover waits in its
  own group with its PO, and what is pulled drops to "In the bay". Every Keep
  pulling button lands here, and a job with nothing pulled says Start
  pulling. The job page is unchanged for the office.
- **Product can come back from a van.** A postponed job used to leave stock
  stuck on a person, and Close job ignored it, so counts would drift on the
  first postponed job. **Bring back** on Out with me and on the delivery
  screen returns ticked lines to the job's bay (or, for the warehouse, a
  shelf). Close job now lists what is still in a van and will not close until
  it is delivered or brought back; only an admin can write it off there.
- **Receiving has a door.** Receiving was the only way stock got in and sat
  four taps deep under Office. **Receive a shipment** is now the fourth door
  for warehouse and admin ("2 arrived, 3 on the way"), arrived boxes first.
  A unit worth its own QR now asks for its serial or MAC when it comes off a
  shipment, which it never did before.
- **One word, one meaning.** "Delivered, not received" was a carrier's box at
  the shop, while Confirm a delivery was ours at the client. A carrier's box
  is now **Arrived** everywhere ("Arrived, not received", Mark arrived);
  Deliver means the client's site. Stored values did not change.
- **The progress line reads one number, not four.** "Pulled 2 of 9, Staged
  2" instead of "Pulled 2 of 9, Staged 2, Picked up 0, Delivered 0", and
  "Delivered 2 of 2" when a job is done.
- **The Pull door splits.** "3 jobs to pull, 2 waiting on orders", and the
  list puts the ones you can work on first.
- **The printed pull sheet has a QR.** Scan it and the phone opens that
  job's Pull screen, so a pull can start from the clipboard.
- **The wall board reads on a phone.** Opened on a phone it becomes one
  scrolling column with every line of every job at phone type sizes, and a
  signed-in person gets an Open in Loadout link per card. The TV layout is
  unchanged.
- **Leftover words.** Messages that still said More, the Console, Units view,
  or ticket now say Office, Shelf, and job.
- **Carried items.** The data dictionary now lists `loadout_settings/worker`
  and the new line fields, and the tech rules from 0.8.0 plus the new Bring
  back rule ran in the Firestore emulator for the first time (14 of 14
  checks). The rules are still not deployed.

### 0.8.2 (2026-11-09)

The owner looked at Zoho Inventory's home screen, which opens on counters
(to be packed, to be shipped, to be delivered), and wanted the same from
Loadout: see whether work is waiting behind a door before tapping it.

- **Counts on the doors**: the line under each door now starts with what is
  behind it. Pick up from staging: jobs with staged lines not yet picked up.
  Confirm a delivery: jobs in vans and jobs in the bay. Pull for a job: open
  jobs with lines still on a shelf. Audit a shelf: shelves, bays, and vans
  never audited or audited over 60 days ago. Each count is the length of the
  list the door opens, worked out from the same code, so the two always
  agree, and it moves as soon as the data syncs.
- **Nothing waiting reads quiet**: a door with nothing behind it says so in
  grey (Nothing staged, Nothing to deliver, Nothing to pull, All shelves
  audited). A count is white with the number in bold. No badges.
- The short why after the count (shelf to bay, bay to your van) drops on a
  phone when it would push the line to two; the longer when-to-use sentence
  is the door's hover tip now.
- A door's hover is a thin white ring instead of a lighter color, so the
  grey text keeps 4.5:1 on every door while the pointer is over it.

### 0.8.1 (2026-11-06)

The owner asked two things: is there a setting to add the icon in case
someone on an iPhone or Android phone has trouble, and does anything show on
the first visit before sign-in. Until now the strip and the Office card could
each be dismissed for good on a device, nothing brought them back, and the
sign-in screen said nothing.

- **Office > This phone**: a card for every role on every device that never
  goes away. It shows Add to home screen where Chrome offers its own dialog,
  the two Share steps on an iPhone, the browser menu steps elsewhere, and on
  a desktop the app's address with Copy address to send it to a phone. Once
  Loadout runs from the home screen it says so and nothing else.
- **Show the tip again**: on This phone, once the strip or the card was
  dismissed, brings both back on that device.
- **Sign-in screen**: on a phone or tablet, one line says to sign in first,
  then use Office > This phone. Sign-in stays first because it is a Google
  popup, and an app opened from the iPhone home screen may not be able to
  finish it.
- The demo takes `&install=ios`, `prompt`, `menu`, `none`, or `home` in the
  address, so each state of This phone can be seen.

### 0.8.0 (2026-11-05)

The first test drive on real data showed that Stock, Units, and the Console
were confusing. The shop does three jobs, really four: someone audits a
shelf, someone pulls product for a job, someone takes it out to the site, and
someone confirms it got there. So the app now opens on those jobs instead of
on data types (PLAN 18, option A, approved in simple-preview.html).

- **Home with doors**: Pick up from staging, Confirm a delivery, Pull for a
  job, and Audit a shelf, most used on top, each its own color, with the open jobs under them.
  The color repeats as a thin band on that job's screens, so it means the
  same thing everywhere. A tech's Home starts with what is out with them.
- **New words**: Ticket is now Job and its lines the Pull sheet, Stock and
  Units are Shelf, More and the Console are Office, and counting a shelf is
  Audit. The database keeps its names.
- **Pick up is its own step**: product sits in a van between the bay and the
  site, and someone should be on the hook for it, so Pick up (out of the
  bay, units checked out to you) and Confirm a delivery (on site) are two
  steps now, each with its own screen that ticks every line by default.
- **One button per job and per line**: every job card has a progress strip
  and one next step; every pull sheet line shows one button, the rest under
  the ... sheet.
- **Audit a shelf** is new: what should be on a shelf, confirm or correct
  each product, mark each unit here or not, read each box, finish.
- **Wall board grid**: six job cards at a time instead of one job cycling;
  it only turns pages when more than six jobs show.
- Old links and printed QR codes still open (#tickets, #stock, #more/...,
  #console/...). Firestore rules: a tech may write the pick-up and delivery
  fields (watchtower/firestore.rules, copied above). Not deployed.

### 0.7.0 (2026-11-05)

The shop's inventory sheet grew pull tracking and serials on the Devices tab:
a UPC, a serial or MAC, who a unit was pulled for and for which client, the
pull date, and a note. The import had to keep up so the test drive runs on
the real data, and the shop asked for the MAC on its own field, because for
anything on the network the MAC is how you find the device later, whether or
not the serial is known.

- **Import**: the Devices tab reads six new columns. UPCs land on products.
  A row with a serial or MAC becomes its own unit, with an id that a
  re-import finds again. A row with Pull Date or Pulled For comes in checked
  out to that name (no Loadout account needed), for the client named, with a
  Check out by Import; new clients are created. An Area ending in Car, Van,
  or Truck becomes a vehicle location. A row noted DNI/Does Not Exist keeps
  its product and counts nothing. The dry run shows units with serials and
  with MACs, pulled units (as counts of people and clients, no names),
  clients to create, products gaining a UPC, and vehicles.
- **Import twice, write nothing**: a record the database already holds is
  left out of the plan, so the same file a second time plans 0 writes.
- **Units**: serial and MAC address on every unit, as table columns, in the
  unit panel, on Receive and Serialize, in the Units out report, and in
  Export everything. A search box on Units finds a unit by either, and
  typing one on Scan opens it.
- **Storyboard 0.7.0**: a Test drive tab, 14 steps for one morning in the
  shop, with a printable "What felt off" table.
- Firestore rules: a tech's unit update may write `clientId` and
  `holderNote` (watchtower/firestore.rules, copied above). Not deployed.

### 0.6.1 (2026-11-03)

The nightly backup moves from Google Drive to the project's own Storage
bucket, and the Console gets a Backups tab to find it. The shop's Google
Workspace cannot make a Shared Drive, and a service account cannot upload
into a folder in someone's My Drive, so the Drive plan had nowhere to put
the files. The bucket that already holds product photos needs no new
account or sharing, and admins are already signed in to the app.

- **Console > Backups**, after Export everything, for admin and accounting:
  when the last backup ran (in UTC, the worker's clock), how many files and
  rows, or the error if the last night failed; then the days, newest first.
  A day opens in place to its 18 CSVs, each with its size and a Download
  link. The first 30 days show; Show older lists the rest. It needs a
  connection, and says so offline. Accounting gets the same tab: it has
  nothing to change.
- Storage rules: admin and accounting may read and list the backups; nobody
  writes them from the app (watchtower/storage.rules, copied above). Not
  deployed; until then the tab says the rules do not allow reading.
- loadout-worker 0.2.0 writes the files (worker/README.md). Still not
  deployed.
- No Firestore rule changes.

### 0.6.0 (2026-11-02)

The clean pass (PLAN 12c). Nothing new to learn; everything gets easier to
reach with one thumb, reads like one product on the desktop, and reads from
across the shop on the TV.

- On the phone every dialog is now a sheet from the bottom, with the button
  that does the job at the bottom, full width, and Cancel above it. Before,
  the confirm button sat at the top right of a dialog that could run off the
  screen, which meant two hands or a scroll for every pull and every cut.
  The sheet's body scrolls on its own, so Save is always in reach. A swipe
  down on the handle closes it; a tap outside still does not.
- Card buttons on the phone sit at the bottom of each card, two at most, the
  likely one first. A ticket line with five buttons used to wrap into a
  block of small ones; the rest are now under a ... button.
- Filters fold into one Filters button on the phone, so a list starts with
  the list, not with five dropdowns. Search fields gain a clear button, and
  Tickets gains a search.
- The header drops to 48 px as soon as you scroll, and messages show just
  under it. The tab bar puts Scan in the middle, raised, where the thumb rests.
- Scan's camera fills the screen above the result card. The box sheet keeps
  the quick -50 / -100 / -250 buttons and Save cut at the bottom, under the
  thumb. On a touch screen a sheet no longer pops the keyboard up over itself.
- Text on the phone is 15 px on cards and never under 13 px; number fields
  open the number pad (the Adjust field keeps the minus key).
- Desktop: one spacing scale and one corner radius across every view; table
  headers stay in view on long lists; Edit columns opens under its button;
  an empty list shows inside its table; forms go two-up only from 900 px;
  Enter saves a one-field form; `/` jumps to search; the open row in Stock,
  Units, and Locations has a blue bar and its chevron.
- The TV board is sized for four meters: 32 px lines, 48 px counts, nothing
  under 24 px. A long list scrolls at a steady 40 px a second with a pause at
  each end, the "Not live since" strip is 32 px with the time, and the board
  moves 2 px every rotation so a ticket left up all day does not burn in. On
  the light theme the counts now pass 7:1 for a bright shop.
- Details: one date format everywhere ("Nov 2" this year, "Nov 2, 2025"
  otherwise); "3 days ago" only next to the date it counts from; button
  labels are verbs (Edit columns, Print label, Open details, Show history,
  Mark reviewed); one word per thing, so Items is now Units and a label sheet
  picks locations, boxes, and units; the check mark on the board's staged
  lines is gone (the word Staged says it); nothing moves except sheets and
  panels opening (150 ms) and the board's rotation bar.
- No Firestore rule changes.

### 0.5.2 (2026-11-02)

The fixes from the second audit (audit-002, all 36 findings), so the app
says the same thing in every view, cannot lose a PO or a box to a second
device, and works for a keyboard, a thumb, and a tablet.

- A short line can now be ordered from its ticket. "To order" used to read a
  number saved when the line last changed, so stock taken by another ticket
  never made a line orderable and Order missing stayed off. It is now worked
  out live everywhere it shows: what the line still needs, less what the
  shelves hold (bays and vans do not count), less what open POs for that
  line still bring. The Tickets list, its filter, the ticket, the board, and
  Week all agree.
- One set of words and colors for every state, in every view, the board,
  Week, Tracking, and the exports. Lines read Pull, Staged ("Staged 2 of 4"
  when part of it is), Delivered, On order, or Short; "Picked" is gone, since
  it meant two different things. A box delivered and not scanned in reads
  "Delivered, not received" everywhere, instead of seven different phrasings.
  Delivered and installed are a green outline, closed, cancelled, and retired
  a grey one, so finished things no longer look like things in progress.
- Movement history uses one word per thing: pull (shelf to a bay for a
  ticket), move (shelf to shelf), return (a unit back from a client's site),
  write off. Older entries read in the new words without being rewritten.
- PO numbers come from one shared counter, so two people starting a PO at
  the same time, or one of them offline, can no longer take the same number
  and merge two orders. A PO started with no signal is a draft with no number
  until Mark ordered, which needs a connection. A new box label works the same
  way: if someone else already used it, Loadout says so and offers the next
  free one, rather than writing over their box.
- Every field, button, and chevron edge is dark enough to see (3:1 or
  better), and grey pills and links inside open panels pass 4.5:1, because
  a secondary button used to be found by its text alone.
- Keyboard: Tab stays inside an open dialog and focus goes back where it came
  from when it closes; the file pickers are real buttons; a Skip to content
  link starts every page.
- Phones in landscape and tablets get the same 44 px controls as a phone in
  portrait, and on any touch screen the "why" behind a field is a ? you can
  tap, since nothing there ever shows a hover tooltip.
- Units keep the cost on their PO line, so Items out and stock value match
  what was paid. Units and boxes carry the ticket number and client name, so a
  row reads on its own in the database and the export.
- Export everything gives a shipment's status history and its lines their own
  files, one row each, instead of JSON text in a cell.
- A saved column layout follows you: the newest change wins on every device.
- Smaller things: dates read "Nov 2" or "Nov 2, 2026" everywhere; "Mark
  backordered" and "Change ETA" say what they do; a deactivated person reads
  Deactivated, not Paused; "Low stock" everywhere; one "Receive a box" button;
  an error the rules cause says so instead of blaming the connection; the
  board's title carries the version; the link preview uses a full image URL;
  the label print preview fits a 360 px phone.
- The Firestore rules changed (the PO counter, the box guard, and two unit
  fields a tech's delivery writes); checked in the local emulator, not
  deployed.

### 0.5.1 (2026-11-02)

Tracking now answers "where is it" the way the shop asks it: what is coming
here, and what is going straight to a client.

- Tracking is split down the middle. Packages coming to the office are on the
  left; packages the vendor ships straight to a job site are on the right,
  grouped by client and job; the last 30 days of deliveries run along the
  bottom. Before, everything sat in one long table and a drop-shipped box
  looked like one waiting to be scanned in.
- Each package is a card with its current status and the time of that status
  ("Out for delivery, Nov 2, 8:14 AM"), so nobody has to open the carrier page
  to see whether today's box is on the truck. Late boxes say how late, in
  amber, and a box delivered here but never scanned stays at the top of the
  office side until someone receives it.
- A box sent to a job site has Mark delivered instead of Receive. It counts
  the lines as received on the PO and staged on the ticket without adding
  anything to the shelves, because the box never came through the building.
- Every status change on a shipment is now kept with who made it and when, so
  the history of a box reads in order, and a later carrier lookup can add to
  the same list. Older shipments show their last known status and date.
- Mark ordered asks where the order ships, office or the job's site, and a
  single shipment can be sent elsewhere when the vendor splits an order.
- Purchase order lines keep the unit cost from the day they were ordered.
  Spend and Delivered now use it, so last month's numbers stay put when a
  product's price changes.
- Tickets made by Zapier from Portal now say so, with an "Imported from
  Portal, review" chip on the list and the ticket until someone presses
  Reviewed. Every ticket names its source: CSV, Portal, or built by hand.
- Tracking links are a full thumb-sized target on the phone, on Tracking and
  on the order page, so tapping one opens the carrier page and not the card.
- A ticket line with many buttons no longer pushes the table past the edge of
  a laptop-width window: the buttons wrap instead.

### 0.5.0 (2026-10-29)

Offline use, the home screen, and photos, so the phone keeps working in the
corner of the warehouse with no signal and a new tech can tell one gray box
from another.

- Loadout now opens with no signal once it has been opened online on that
  phone. A service worker keeps the app, the iPhone barcode decoder, and the
  database code on the device, and the database already kept its own copy, so
  Scan, counts, cuts, and check-outs all work in a dead spot.
- Every change saves on the device first and goes up when there is signal.
  The pill in the header says Synced, Offline, or how many changes are still
  waiting, and a row changed offline carries a small "pending" chip until the
  server has it, so nobody wonders whether a count stuck. The first change
  made offline says so in a toast, once, instead of on every tap.
- Screens no longer wait on a slow connection before moving on: if the server
  has not answered in a couple of seconds the change counts as saved on the
  device. A change the server refuses later still toasts, and the row goes
  back to what it was.
- When a new release reaches a phone that has Loadout open, a toast offers a
  Reload button, rather than leaving the old version running all day.
- Add to home screen: a card under More (and once, a strip under the header on
  the phone) with Chrome's own install button on Android and the two Share
  steps on iPhone, because iPhones never offer it on their own. The home
  screen icon opens straight to Scan.
- Product photos: Add, Replace, and Remove in the product panel, a thumbnail
  on the Scan card, and an optional Photo column on Stock. Photos are shrunk
  to 1200 px and saved as JPEG on the phone first, which keeps uploads small on
  a weak signal and drops the camera's location data. The Storage rules keep
  photos to admin and warehouse for writing and the domain for reading.

### 0.4.0 (2026-10-29)

The Console, so the office can answer money and accountability questions
(what is on the shelves worth, what did we spend, what went to which job, who
has the gateway) without exporting the database and building the sum by hand.

- Seven reports with a date range that starts on this month: stock on hand
  and its value, spend by vendor and month, product delivered per client and
  job, items out, wire usage per job and person, the movement trail, and
  aging. Each sorts, keeps its column layout, ends with a one-line total, and
  exports to CSV or Excel, because the reports exist to be checked against
  invoices.
- Reports read the range straight from the database instead of the latest
  500 movements the app keeps live, so a month-end report is complete.
- Accounting gets the Console with no buttons that change anything, rather
  than greyed ones, so there is no doubt about what the role can do.
- People and Settings moved into the Console with the wall board settings,
  so the admin screens live in one place; More keeps links. Deactivate keeps
  a person's name on everything they touched.
- A shop-wide Work week default for the Week view, for anyone who has not
  chosen for themselves.
- About shows the data dictionary from the code itself, so the description
  of the database cannot drift from what the app writes.
- Export everything is in the Console, adds zipped CSVs beside the workbook,
  and stamps the file name with the date and time, so a weekly copy never
  overwrites the last one.

### 0.3.0 (2026-10-29)

Purchase orders, tracking, and the week, so "what is missing for Thursday"
and "where is that box" have answers without opening three screens, plus the
fixes from the first live run.

- Lines stock cannot cover go onto a draft purchase order from the ticket
  (Order missing, or Order on one line) or from the low-stock list (Reorder).
  The ticket then shows a chip per PO instead of "no PO yet", and Copy for
  Portal says what is on order and when it is due, because that is the
  question the office answers on the phone.
- Mark ordered asks for the vendor's order number, since that is what you
  quote when you call them. Shipments guess the carrier from the tracking
  number and link straight to its tracking page.
- Receive walks a shipment line by line, by tap or by scanning each UPC.
  What serves a ticket lands in its staging bay and counts as staged; the rest
  goes on a shelf. Units worth following get their own QR on the spot, so
  nothing expensive reaches a van without a label.
- Tracking lists everything on order and not received in one place. A box
  marked delivered but not scanned in floats to the top in amber, because
  that is the one sitting in a corner of the shop.
- The Week view lays the staging schedule out like a timesheet by install
  date, so the warehouse sees the week at a glance and what is short today.
  The wall board can follow it (Today mode), and Movements gained week
  buttons for "what moved this week".
- Products, units, and locations open in place under their row instead of in
  a modal, so you keep your place in a long list; the decisions (Receive,
  Adjust, Serialize, Check out) still confirm in a modal.
- Inventory sheet fixes from the first live run: "A/v" reads "A/V"; the
  sheet's stray hyphen spacing ("Cable- Black Band") reads as a comma in names
  while the type stays as typed, and a connector keeps its hyphen ("Edison-M");
  imported units are labeled "Product name #n" instead of the tail of an id;
  import movements are dated from the sheet's count date, with the import time
  kept beside it. Running the import again renames products and units in place
  and skips movements it already wrote.
- Warehouse may add a vendor to the list in Settings and nothing else there;
  the rules change was checked in the local emulator.

### 0.2.0 (2026-10-29)

Pick tickets, so an accepted proposal becomes a list the warehouse can pull,
stage, and send to site without retyping it, and the office can see how far
each job has got.

- A Portal proposal CSV becomes a pick ticket in one pass. Columns are matched
  by header name and the mapping is remembered, because Portal does not
  publish its export format. Labor, fees, custom items, and rows with no
  quantity are listed as skipped instead of vanishing, and a change order
  imported later adjusts the same ticket rather than making a second one.
- Pull from stock moves the quantity from the shelf to the job's staging bay
  and logs it with your name, so the bay and the ticket agree on what is
  ready. Pull everything in stock does the whole ticket and says what is left
  to order.
- Deliver to site checks the line's serialized units out to the person taking
  them, and closing the ticket marks them installed at the job, so a unit
  scanned years later still says which job it went to. Leftovers in the bay
  go back to a shelf or are written off with a reason.
- Copy for Portal builds the status block for the proposal's internal notes,
  since Loadout cannot write to Portal until the API question is settled.
- The wall board turns the TV by the bays into the pick path: lines grouped by
  shelf in rack order, picked lines greyed as the scans land, and a red strip
  when it stops being live, so nobody trusts a stale screen.
- Techs can stage and deliver, and only lower a stock count when they do; the
  board account still reads only. Orders and backorders arrive in 0.3.0; until
  then Order missing is shown but off.

### 0.1.0 (2026-10-29)

First release, so the shop can start counting, labeling, and signing things out
before the owner settles the open decisions in PLAN section 13 (the build uses
the defaults listed there).

- The shop's current inventory workbook imports in one pass with a dry run
  first, because starting from the sheet beats starting from zero. Spellings
  are merged (makes, shelves, colors, units), each row becomes an audit entry
  dated from the sheet, and running it again on a newer copy updates counts
  instead of adding duplicates.
- Wire boxes keep their existing codes and get a box sheet, so a cut of 360 ft
  is logged with the person's name in two taps instead of guessed at the end
  of the month.
- Units worth following one by one (at or above the QR threshold, $250 by
  default) get their own QR, Check out, and Check in, so "who has the gateway"
  has an answer.
- Every change writes a movement, and the rules make that log append-only,
  so a count can always be explained.
- Pick tickets, purchase orders, tracking, and offline use come in later
  versions (PLAN section 12).
