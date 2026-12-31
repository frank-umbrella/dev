# Loadout - office inventory, pick tickets, and product tracking

Plan v0.4 - 2026-10-29 by Fable 5.1 (design/plan pass; v0.1 was 2026-10-23,
v0.2 was 2026-10-26; v0.3 (2026-10-27) adds the warehouse wall board,
section 4; v0.4 renames the tool Loadout and adds section 17).
Nothing here is built yet. Implementation is a later Opus job once the
decisions in section 13 are answered and the owner has read the storyboard.
Open the design switcher at
`file:///T:/ClaudeCodeRepo/work/loadout/design-preview.html` and the storyboard
and functional SOP for the owner at
`file:///T:/ClaudeCodeRepo/work/loadout/storyboard.html` (section 15).

v0.2 adds, from the 2026-10-26 notes: serialized items with their own QR and
a check-out / check-in log (section 8b), a cut log on wire boxes (section 7),
roles with an accounting console (sections 3, 4), a tracking dashboard for
product on order (section 4), and the storyboard (section 15).

**Loadout** is the name (settled 2026-10-29), folder `work/loadout/`. A
loadout is the gear you take on a job, which is what this tool assembles and
tracks. It is still deliberately not "inventory" or "warehouse" in the URL:
internal tools on the work site get a neutral name, no hub tile, no links from
other pages, `noindex, nofollow`, and the shared Watchtower sign-in wall
(`@umbrellaautomation.com` Google accounts only).

Reference products looked at: Portal's own warehouse pick list export, Sortly
and inFlow (bin and photo-first stock apps), ProjX360 (imports won Portal
proposals into inventory and work orders, which is the closest thing to what
this plan builds in-house).

---

## 1. What this is

A phone-first web app that the office uses to:

1. **Turn an approved Portal proposal into a pick ticket** and lay the product
   out for that client in a staging bay, pulling from stock where we have it
   and ordering the rest.
2. **Track product acquisition** per line: ordered, backordered, shipped,
   delivered, checked in, staged, delivered to site, with vendor order number,
   carrier, and tracking number, all tied back to the client, job, and
   proposal number.
3. **Keep a running inventory** of what is on the shelves: new product that
   has not been assigned to a job, and consumables such as Cat5e/Cat6 boxes,
   conduit, connectors, with **feet left** readings for anything sold by
   length.
4. **Write status back to Portal** as an internal note on the proposal when
   it can (API tier), or hand you a ready-to-paste status block when it cannot.

Everyone on the domain shares one dataset. There are no per-user silos: the
warehouse is one warehouse. What differs by person is the role (section 3):
admins and warehouse staff change stock, techs scan, check out, and check in,
and accounting reads the console and reports without touching counts.

Six things it tracks, in a fixed hierarchy:

- **Client > Job > Proposal.** A client has jobs (site addresses or projects);
  a job has one or more Portal proposals, each identified by Portal's
  sequential proposal number. Portal has no separate project object, so the
  job is ours; it exists to group several proposals and change orders for the
  same site.
- **Pick ticket.** One per approved proposal (or per change order). Lines are
  the proposal's Part items grouped by area, with quantity needed, from stock,
  to order, staged, delivered to site. The pick ticket is the working document
  of the whole flow and the thing a tech looks at when loading the van.
- **Product and stock.** A catalog of products keyed by brand + model (what
  Portal gives us), with UPC/barcode captured the first time one is scanned.
  Stock is on-hand quantity per product per location. Products sold by length
  are tracked as **containers** (one record per box or reel) with a
  feet-left reading, and the product's on-hand is the sum.
- **Order and shipment.** A purchase order to a vendor with its lines, each
  line pointing at the pick ticket line it serves (or at stock, for
  replenishment). Shipments carry carrier + tracking and can be partial. A
  product can exist as "on order" before anything is received, so the order
  number and tracking are attached from day one and watched on the Tracking
  dashboard.
- **Item.** One physical unit of a product that is worth following on its
  own: anything received at or above the QR threshold (a cost in Settings,
  default $250), or anything you choose to serialize. An item gets its own
  QR sticker on receive. Scanning it shows where it is, who has it, and its
  history; Check out and Check in record who took it, for which job, and when
  it came back from a client's home.
- **Wire box.** A box or reel of a by-the-foot product. Received by the UPC
  printed on the box, then given a QR sticker. Scanning the QR opens the box
  sheet: the footage mark the box is stopped at now, and the length cut this
  time. Each entry is logged with the employee and the ticket it was cut for.

Every change writes a **movement** (receive, pick, stage, deliver, adjust,
reading, cut, checkout, checkin, return, transfer) so a count can always be
explained. Every record carries the readable names of what it points at, so
the database reads without the app (section 16).

## 2. Decisions (proposed; settle in section 13)

| Decision | Choice | Why |
|---|---|---|
| Home | `frank-umbrella/work`, folder `loadout/` | Same repo and Pages site as Watchtower, Backup Audits, Sundial. Deploys on push. |
| Sign-in | Google, `@umbrellaautomation.com` only, Firebase project `watchtower-6fbe1` | Zero new setup. Copy `firebaseConfig`, `ALLOWED_DOMAIN`, the `hd` parameter, and the post-sign-in domain check from `backups/index.html`. |
| Storage | Firestore, collections prefixed `loadout_`, shared by everyone on the domain | Same trade-off as Watchtower's rules: every employee has full read/write. Movements are the audit trail, so mistakes are visible, not prevented. |
| Portal integration | **Tiered** (section 6): T0 manual import works on any plan today; T1 Zapier push needs Premium; T2 full API needs Unlimited plus an approved application | We do not know the current Portal plan. The pick ticket must not depend on an API we may not have. |
| Notes back to Portal | Append to the proposal's internal notes via API when allowed; otherwise a **Copy for Portal** button | Portal has no comment thread object. Internal notes is a single text field that the update call replaces, and accepted proposals may return 409. Copy-paste is the guaranteed path. |
| Units | `each` or `ft` per product; `ft` products are tracked per container with a feet-left reading | "Feet left" is a reading you take, not a calculation. Picking 150 ft from a 1000 ft box is a movement against that box. |
| Barcodes | UPC scanned with the phone camera; falls back to typing | Portal's item model has no SKU or UPC, so the catalog learns barcodes on first receive. Chrome on Android has `BarcodeDetector`; a lazy-loaded zxing fallback covers iOS Safari. |
| Mobile | Phone first | Scan, pick, and count happen in the warehouse. Bottom tab bar under 640px, thumb-sized buttons, 16px inputs, PWA manifest, offline shell cache plus Firestore persistent cache. |
| Costs and prices | Off by default; a Settings toggle shows Portal cost per line | The warehouse does not need prices. Salespeople might. Playbook money fields when shown. |
| Labels | Printable QR labels for bins, staging bays, wire boxes, and serialized items | A wire box with a QR sticker takes a feet-left reading in two taps; an item with one answers "who has it" in one scan. Inline QR generator, no CDN. |
| Roles | `admin`, `warehouse`, `tech`, `accounting`, stored per user; the first admin is seeded by hand | Accounting needs to read everything and write nothing. Techs need scan, check out, check in, and readings, not product edits. The rules enforce it, so the UI is not the only guard. |
| Serialized items | Automatic at or above the QR threshold (Settings, default $250); manual for anything else | Cheap stock is counted; expensive stock is followed. One scan answers where an AP, a camera, or a processor is and who signed it out. |
| Wire cuts | Every box entry records the mark now and the length cut, by whom, for which ticket | "Feet left" alone does not say who used 360 ft on Tuesday. The cut log does, and the job gets charged the right footage. |
| Tracking dashboard | Its own view: every line on order, grouped by job, with carrier status and ETA | The office asks "where is the UDM for Acme" more than anything else. One page answers it without opening the PO. |
| Wall board | A read-only full-screen view for the warehouse TV: the active pick tickets, lines grouped by the shelf to pull from, picked lines greyed, live from Firestore | A 50-inch screen by the bays answers "what is left and where is it" without anyone picking up a phone. Nothing on it can be tapped, so a stray hand cannot change a count. |
| Analytics | None | Client names and job addresses live in it. |

## 3. Data model (Firestore, project `watchtower-6fbe1`)

```
/loadout_clients/{clientId}
  name, portalContactId (string|null), notes, archived
  createdAt, updatedAt

/loadout_jobs/{jobId}
  clientId, name ("Main office buildout"), address, status ("open"|"closed")
  stagingLocationId (string|null)      the bay/pallet reserved for this job
  createdAt, updatedAt

/loadout_proposals/{proposalId}          doc id = Portal proposal number as string
  jobId, clientId
  portalId (string|null)               Portal's internal id, when known
  number, name, status                 Accepted | Completed | ...
  acceptedAt, importedAt, importSource ("csv"|"zapier"|"api"|"manual")
  lastNoteSyncAt, lastNoteStatus       for the Portal note push (section 6)

/loadout_products/{productId}
  kind            "device" | "patch-cable" | "splitter" | "connector" |
                  "wire" | "other"            from the sheet tab it came from
  type            "CAT6 UTP patch cable", "2 way coaxial splitter", "XLR",
                  "Network"...                the sheet's Type column, kept
  brand, model, description                   blank on most cables and
                                              connectors (section 17)
  name            display name: brand + model when present, otherwise
                  composed from type and attributes ("Cat6 UTP patch
                  cable, RJ45/M to RJ45/M, blue, 3 ft")
  connector1, connector2, color, length, lengthUnit ("ft"|"m"|"in"),
  gauge, gaugeUnit ("awg"|"mm"), inputs, outputs, sex, band, pins,
  wireType ("23/4", "RG6"), grade ("GP"|"Riser"|"Plenum"|"Shielded")
                                              flat optional attributes;
                                              only the ones the kind uses
  unit            "each" | "ft"
  upc             string|null          learned on first scan, or from the
                                       sheet's UPC column (0.7.0)
  category        string               "Wire", "Network", "Camera", "Mount"...
  consumable      bool                 shows in the Consumables view, has a par level
  parLevel        number|null          reorder point in the product's unit
  defaultLocationId (string|null)
  imageUrl        string|null          photo download link, optional (0.5.0)
  imagePath       string|null          its Storage path, loadout/products/{id}.jpg
  imageAt         Timestamp|null       when the photo was last set
  onHand          number               denormalized sum; recomputed on each movement
  portalItemId    string|null          Portal referencedItemId, when imported
  lastCountAt     Timestamp|null       from the sheet's Last Date / Count Date
  createdAt, updatedAt

  Document id: brand-model slug when both exist ("ubiquiti-u6-pro");
  otherwise kind + type + attributes slug
  ("patch-cable-cat6-utp-rj45m-rj45m-blue-3ft"). Same product, same id,
  so a re-import updates instead of duplicating.

/loadout_users/{uid}
  email, name, role ("admin"|"warehouse"|"tech"|"accounting"|"board"), active
                  "board" is the TV's own account: reads everything, writes
                  nothing, and is sent straight to the Board view on sign-in
  addedBy, addedAt, lastSeen
  First admin seeded in the Firebase console; admins manage the rest from
  the console's People tab. A signed-in domain account with no doc gets
  role "tech" and is listed for an admin to confirm.
  apps            {inventory: bool, maps: bool, ...}   0.20.0 (section 36):
                  the person's own switch per app; a missing key means
                  they follow loadout_settings/gate. Only an admin writes it.

/loadout_items/{itemId}                  one physical unit, serialized
  productId, cost (number|null)
  serial          string|null          as typed or scanned, for warranty
                                       claims and returns
  mac             string|null          stored AA:BB:CC:DD:EE:FF, so a
                                       networked device can be found on the
                                       client's network (0.7.0); typed with
                                       colons, dashes, dots, or none
  qr              "loadout:item:{itemId}"
  status          "on_order" | "in_stock" | "staged" | "checked_out" |
                  "installed" | "returned" | "retired"
  locationId      where it sits when in stock or staged
  holderUid, holderName                who has it while checked out.
                  holderUid is empty when the holder is a name only: a unit
                  pulled on the inventory sheet is held by the name as typed
                  in Pulled For, with no account (0.7.0). Check-in works the
                  same either way.
  holderNote      string|null          the sheet's Note on a pulled unit;
                                       cleared at the next check-out or
                                       check-in (0.7.0)
  clientId, clientName                 the client a sheet row was pulled for
                                       (Client Pulled For), or the ticket's
                                       client (0.7.0)
  jobId, ticketId, ticketLineId        what it is out for
  checkedOutAt, checkedInAt, condition ("good"|"damaged"|"missing")
  orderId, shipmentId                  where it came from
  createdAt, updatedAt

  Document id: random for units made in the app. An imported unit's id is
  deterministic so a re-import finds it: imp-{productId}-m-{12 hex} for a
  row with a MAC, imp-{productId}-s-{serial slug} for a row with a serial,
  and imp-{productId}-{n} for the rest (the 0.1.0 scheme, unchanged).

/loadout_locations/{locationId}
  area ("Storage room", "Computer Room Shelving Rack", "Warehouse")
  shelf ("RCA A/V Video", "Power cables", "C", "")   blank for a bare area
  name            "Storage room, RCA A/V Video"   composed; what labels print
  kind ("shelf"|"bay"|"van"|"vehicle"|"other")
                  vehicle (0.7.0): a person's car or truck that carries
                  stock, from a sheet Area ending in Car, Van, or Truck. It
                  reads like other: a ticket can pull from it.
  jobId (string|null)                  set while a bay is reserved for a job
  qr              string               payload printed on the label
  Document id: area-shelf slug ("storage-room--rca-av-video").

/loadout_stock/{productId_locationId}    one doc per product per location
  productId, locationId, qty           qty in the product's unit

/loadout_containers/{containerId}        only for unit == "ft" products
  productId, locationId
  upc             the barcode printed on the box, scanned at receive
  label           the shop's existing box code ("A826", "BB"), kept as the
                  id and printed on the QR sticker; new boxes continue the
                  scheme (section 17)
  startLength (1000), ftLeft (640), purchasedAt
  lastMark        the footage mark the box is stopped at (boxes count down
                  from startLength; ftLeft = lastMark on a count-down box)
  status ("open"|"empty"|"assigned"), pickTicketId (string|null)
  qr, createdAt, lastReadingAt, lastReadingBy

/loadout_tickets/{ticketId}              pick ticket
  proposalId, jobId, clientId
  status      "open" | "picking" | "staged" | "delivered" | "closed"
  stagingLocationId
  createdAt, createdBy, updatedAt
  summary     {lines, needed, fromStock, toOrder, staged, delivered}  denormalized

/loadout_tickets/{ticketId}/lines/{lineId}
  area ("Living Room"), option, sort
  productId (string|null)              null until matched to the catalog
  brand, model, description            copied from the proposal so the line reads
                                       even before the product exists
  qtyNeeded, qtyFromStock, qtyToOrder, qtyStaged, qtyDelivered
  portalItemId, orderLineRefs [{orderId, orderLineId}]
  notes

/loadout_orders/{orderId}                purchase order
  Document id (0.5.2): a PO created online takes its number from the
  counter in loadout_settings/counters inside a transaction; a PO created
  offline gets id "draft-<random>" and reads "Draft (no number yet)" until
  Mark ordered assigns the number (online only). The id stays as created;
  `number` is the PO number people see and search by. Settled 2026-11-02:
  records are not moved to a numbered id, so history and ticket links hold.
  number, vendor, orderNumber, orderedAt, orderedBy
  status      "draft" | "ordered" | "partial" | "received" | "cancelled"
  jobId, clientId, proposalId          null for stock replenishment
  notes

/loadout_orders/{orderId}/lines/{lineId}
  productId, brand, model, qtyOrdered, qtyReceived
  ticketId, ticketLineId               what this line serves; null = stock
  status      "ordered" | "backordered" | "shipped" | "delivered" | "received"

/loadout_shipments/{shipmentId}
  orderId, carrier ("UPS"|"FedEx"|"USPS"|"Other"), tracking, trackingUrl
  shipTo      "office" | "client"      client = drop-shipped to the job site
  status ("shipped"|"out_for_delivery"|"delivered"|"received")
  statusLog   [{status, at, by, note}] every change, newest last
  shippedAt, expectedAt, deliveredAt, receivedAt
  lines [{orderLineId, qty}]           partial shipments carry only their lines

/loadout_movements/{movementId}          append-only audit trail
  type        "receive"|"pick"|"stage"|"deliver"|"adjust"|"reading"|"cut"|
              "checkout"|"checkin"|"return"|"transfer"
              (0.5.2 vocabulary: "pick" became "pull" (shelf to bay for a
              ticket) and "transfer" became "move" (shelf to shelf, no
              ticket); "writeoff" added; older records convert on read)
  productId, containerId (null), itemId (null), qty
  fromLocationId, toLocationId
  ticketId, ticketLineId, orderId, shipmentId   whichever apply
  cut         {fromMark, toMark, length}        type == "cut" only
  holderUid, holderName, condition             checkout / checkin only
  by (email), byName, at (Timestamp), note

/loadout_settings/{key}
  "general"   {showCosts, carriers: {UPS: urlPattern, ...}, labelSize,
               qrLogo (0.27.0, missing = on: the house mark in every QR),
               qrThreshold: 250}            cost at or above which a received
                                            unit becomes a serialized item
               (as built: also vendors, weekStart, boxStart by cable type,
               and workWeek, the Week view default added in 0.4.0; the
               Console's About tab lists every field from the code)
  "portal"    {tier: "t0"|"t1"|"t2", lastPollAt}   no secrets here
  "importMap" {header -> field} saved CSV column mapping
  "gate"      {inventory: bool, maps: bool, ..., updatedAt, updatedBy,
               updatedByName}   0.20.0 (section 36): who can open each app
               when a person has no switch of their own; missing means on
  "board"     {mode: "pinned"|"all_open", ticketIds: [], rotateSec: 20,
               groupBy: "location"|"area", showStaged: true,
               theme: "dark"|"light"}   set from the ticket's "Show on board"
                                        button and the Console's Board tab
```

Rules to add to `watchtower/firestore.rules` (shared file, deployed with
Watchtower's `firebase.json`, work account `frank@umbrellaautomation.com`):

The deployed source of truth is the `// -------- Loadout (work/loadout) --------`
block in `watchtower/firestore.rules` (copied into `loadout/README.md` under
"Rules"). It differs from the first draft of this section in two ways the
0.1.0 build proved in the Firestore emulator: the `loadout_.*` wildcard no
longer covers collections that have their own rules (Firestore allows a write
if ANY matching rule allows it, so the wildcard was letting warehouse users
edit movements and settings and admins delete movements), and
`loadout_users` lets a signed-in domain account create its own doc as tech,
with the owner account (the existing `backupsOwner()` check) creating its own
as admin, since otherwise the first admin could never exist. Techs may also
write `onHand`, `updatedAt`, `locationName`, `jobName`, and `confirmLocation`
on products and containers so names and totals stay right after a cut or a
check-out, and every movement must carry `by` equal to the signed-in email.
Subcollections use `/{subcoll}/{rest=**}` because a bare `{sub=**}` also
matches the parent document.

The worker (section 6, T1/T2) writes through a service account and bypasses
rules, same as watchtower-worker.

Queries that must stay index-free: open tickets = `status in [open, picking,
staged]`; low stock = client-side filter over `consumable == true` (the
catalog is small); a ticket's lines = subcollection read. Add
`firestore.indexes.json` only when a composite query appears.

## 4. Screens

Current navigation (0.8.0): see section 18. Home with the doors, Jobs (was
Tickets), Scan, Shelf (was Stock and Units), Office (was More and the
Console); the words below are the 0.1.0 to 0.7.0 ones.

Six views. Desktop: top nav like Backup Audits. Phone (under 640px): bottom
tab bar with Tickets, Scan, Stock, Orders, More. A sync pill in the header on
every screen: Synced / Offline, 3 pending.

### Tickets (home)
- List of pick tickets grouped by status, newest first. Each row: client, job,
  proposal number, status pill, progress (staged / needed), staging bay, last
  activity. Sortable, Columns manager, card-stack under 640px.
- **New ticket** opens the import sheet (section 5): paste or upload a Portal
  CSV, or pick an already-imported proposal, or build one by hand.
- Filters: status, client, has items to order, has backorders.
- **States.** Empty: "No pick tickets yet. Import a Portal CSV or build one by
  hand." with the New ticket button under it. Filtered to nothing: "No tickets
  match these filters." with a Clear filters link. Loading: the table header
  with three grey rows and the words "Loading tickets". Error: "Could not load
  tickets. Check your connection and try again." with a Retry button; the sync
  pill shows Offline at the same time.

### Ticket detail
- Header: client, job, proposal number with link to Portal, status, staging
  bay, created by/at, **Copy for Portal** and **Print** buttons.
- Lines grouped by Portal area. Each line: brand/model/description, needed,
  from stock, to order, staged, delivered, order/tracking chips, product match
  state (matched to catalog / new product / unmatched).
- Row actions: **Pull from stock** (choose location, scans allowed, writes a
  pick movement and moves qty to the staging bay), **Order** (adds the line to
  a draft PO; see Orders), **Stage** (marks qty laid out), **Deliver to site**,
  **Note**.
- Bulk: "Pull everything we have in stock" fills from-stock using on-hand and
  the product's default location, then lists what still needs ordering.
- Status moves automatically: any line staged = picking; all lines staged =
  staged; all delivered = delivered; Close is manual and asks about leftovers
  (return to stock or write off).
- Bottom panel: timeline of movements and notes for this ticket.
- **States.** No lines (hand-built ticket, nothing typed yet): "This ticket
  has no lines. Add a line or import a CSV." Timeline empty: "Nothing has
  moved yet." Offline write: the row saves locally, the sync pill counts it,
  and the row gets a small "pending" chip until it reaches the server. Save
  failure after reconnect: toast "Could not save Stage on Ubiquiti U6-Pro.
  Try again." and the row keeps its previous values.
- **Show on board** button in the header pins this ticket to the warehouse
  TV (next screen); it toggles to **Remove from board** while pinned.

### Board (warehouse TV)
- A full-screen, read-only view at `?board=1` (also the landing view for the
  `board` role), meant for a 50-inch TV by the bays, read from three to five
  meters away. No nav, no buttons, no cursor, nothing tappable. Type sizes:
  product line 30px, counts 44px, headers 24px; minimum 4.5:1 on the dark
  theme (default; a light theme exists for a bright shop).
- **What it shows.** The pinned tickets (or every open ticket when the mode
  is "all open"), one ticket per screen, rotating every 20 seconds (set in
  Settings) with a thin progress bar along the top so people know when it
  will flip. Each screen: client, job, ticket number, bay, and a big
  "18 of 24 lines staged" with a bar. Below it the lines, **grouped by the
  shelf to pull from** (the product's location, or its default location when
  stock sits in several), in walking order of the rack labels (A1, A2, A3,
  B1...), so the board is the pick path. Each line: product, quantity still
  to pull, bay, and a state: **Pull** (white, with the shelf), **Picked**
  (greyed, with a check and who picked it), **On order** (amber, with the
  PO and ETA), **Short** (red: shelf count below what the line needs).
  Picked lines sink to the bottom of their shelf group; a shelf group with
  nothing left to pull collapses to one line. With more lines than fit, the
  list scrolls slowly and wraps rather than cutting off.
- **Live.** Firestore listeners update the screen within a second of a
  scan, so a tech watching the board sees the line grey out as the phone
  saves. Offline or disconnected: a red "Not live since 2:14 PM" strip at
  the top; the last data stays on screen.
- **Idle.** No open tickets: the Loadout mark, "Nothing to pick", the three
  lowest consumables with feet left, and the clock. The board never goes to
  a sign-in screen on its own: the TV's account is signed in once and the
  token refreshes in the background.
- **Setup.** Any browser on the TV opens the URL full-screen. The plan's
  recommendation is a small Windows or Linux mini PC in kiosk mode, because
  TV-stick browsers throttle background tabs and lose sign-ins. An admin
  signs it in as the board account and picks the tickets from the Console's
  Board tab or any ticket's Show on board button. Nothing is configured on
  the TV itself.
- **States.** No pinned tickets in pinned mode: "Nothing pinned. Open a
  ticket and press Show on board." Ticket closed while pinned: it drops off
  the rotation on its own.

### Scan (phone)
- Full-screen camera with a scan box. Decoded UPC looks up the product.
  - Known product: shows name, on-hand by location, and three buttons:
    **Receive**, **Pick for ticket**, **Count**.
  - Unknown UPC: "New product" form with brand/model prefilled from the last
    import line that has no UPC yet (one-tap link) or blank.
  - Location or bay QR: switches the active location (shows as a chip).
  - Product QR (a shelf or bin label for a product): the product card,
    same as a UPC hit.
  - Item QR (a serialized unit): the **Item card**: product, serial, where it
    is, who has it, last five movements, and the buttons **Check out**,
    **Check in**, **Move**, **Stage for ticket**. Check out asks for the job
    (or "personal van stock") and notes; the holder is the signed-in user
    unless an admin picks someone else. Check in asks where it went back
    (default: the product's default location) and its condition.
  - Container QR (a wire box): opens the **Box sheet** (section 7): the mark
    the box is stopped at now, the length cut this time (computed from the
    last mark, editable), optional ticket, and Save. The entry is logged with
    the employee's name.
  - Receiving by barcode: with a PO open in Receive mode, each UPC scanned
    counts one unit against the matching line (or asks which line when the
    UPC matches none). Units at or above the QR threshold get an item record
    and a label prompt on the spot.
- Manual entry field under the camera for a typed UPC, model, or QR payload.
- Torch toggle where the browser allows it.
- **States.** Camera permission denied or no camera: the camera area becomes
  a card reading "Camera is off. Allow it in the browser, or type the code
  below." and the manual field takes focus. Nothing recognized after a few
  seconds: "Still looking. Hold steady, or type the code below." Unknown code:
  the New product form, headed "Not in the catalog yet". Lookup error: "Could
  not look that up. It is saved to retry when you are back online."

### Stock
- Catalog table: product, category, unit, on-hand, by location, par level,
  low-stock badge, last movement. Sortable, Columns manager, search.
- **Consumables** tab: only `consumable == true`, with containers expanded
  under each `ft` product: label, location, feet left, last reading. Low
  stock rises to the top with the amber attention treatment.
- Product detail opens **in place under the row** (section 12b item 5), not
  in a modal: edit fields, UPC (scan to set), photo, movements history,
  containers list, **New container** (prints a label), **Adjust** (with
  required reason).
- Locations tab: bins, bays, vans; what is in each; print labels.
- **States.** Empty catalog: "No products yet. Scan a box on the shelf or
  import a proposal to start the catalog." Search with no hits: "Nothing
  matches 'U7-Pro'. Add it as a new product?" with a button that opens the
  form prefilled. No consumables flagged: "No products are marked consumable.
  Edit a product and tick Consumable to see it here with a par level."
  Loading and error states follow the Tickets wording.

### Orders
- List: PO number, vendor, client/job/proposal, status, lines, received /
  ordered, oldest open shipment. Filters by status and vendor.
- Order detail: lines with per-line status and the pick ticket line each
  serves; shipments with carrier, tracking (auto-detected from the number
  pattern: 1Z = UPS, 12/15 digits = FedEx, 20-22 digits starting 9 = USPS),
  link to the carrier page, and dates. **Add shipment** picks the lines it
  carries. **Receive** on a shipment walks each line: scan or tap, qty, into
  the ticket's staging bay (if the line serves a ticket) or into stock.
- Receiving a line serving a ticket bumps that ticket line's staged qty and
  writes a receive movement with ticket, order, and shipment ids.
- **States.** No orders: "No purchase orders yet. Order from a pick ticket
  line or from the low-stock list and the PO appears here." Draft with no
  vendor: the Vendor select carries the amber attention glow and Mark ordered
  is disabled with the tooltip "Pick a vendor first". Tracking number not
  recognized: carrier select stays on Other with "Could not tell the carrier
  from this number. Pick one." Shipment with no lines: "Add at least one line
  to this shipment."

### Tracking (dashboard)
- **Layout (user, 2026-11-02): split down the middle, history along the
  bottom.** Left column: packages coming **to the office**. Right column:
  packages going **straight to a client's site** (drop-shipped), every
  client in that one column, grouped by client and job. Bottom, full width:
  **Recently delivered**, the last 30 days of packages marked delivered or
  received, newest first. Under 900px the two columns stack, office first.
- Each package is one card: carrier chip, tracking number as a link to the
  carrier page, what is in it (product and qty, several lines collapse to
  "3 lines" with a tooltip), the PO and vendor, who it is for (client and
  job, or "Stock" for the office side), the **current status** as a pill,
  and the **date and time of that status** ("Out for delivery, Nov 2 8:14
  AM"). Late packages carry "Expected Oct 30, 3 days late" in amber;
  delivered-but-not-received on the office side float to the top in amber,
  because that is a box in the building nobody scanned. Each card has
  Receive (office side; opens the shipment receive flow), Mark delivered
  (client side; a package to a job site is never received into stock, it is
  staged on the ticket), and Note.
- Status history: every status change on a shipment appends
  `{status, at, by, note}` to `statusLog` on the shipment, and the card's
  pill reads the last entry. A hand-typed status, a delivery date entered on
  the PO, and later a carrier poll all write the same log.
- Filters above both columns: job / client, vendor, carrier, status, late.
  A count in each column header ("Office, 4 packages", "To clients, 2").
- Data: shipments gain `shipTo` ("office" | "client"), set on Add shipment
  from the PO's ship-to (a PO gains `shipTo` and, for client, the job's
  address) and overridable per shipment; `statusLog` as above; `expectedAt`.
- Carrier status is typed by hand or set by the shipment dates in v1; a
  worker cron that polls the carriers' tracking APIs is the later upgrade
  and fills the same log.
- **States.** Nothing on either side: "Nothing in transit. Lines you order
  from a ticket or the low-stock list show here until they are received."
  An empty column keeps its header and says "No packages to the office" or
  "No packages going to clients". Empty history: "Nothing delivered in the
  last 30 days."

### Items (serialized units)
- Table of every serialized item: product, serial, status, location or
  holder, job, days out, last movement. Tabs: Out (checked out), In stock,
  Staged, Installed, Returned, All. Sortable, Columns manager, card-stack.
- **Out** is the page a manager checks on Friday: who has what, since when,
  for which job. Each row has Check in and Nudge (copies a one-line reminder
  to the clipboard; no email in v1).
- Item detail: full history, print label, retire (with reason).
- **States.** No items: "No serialized items yet. Receive something at or
  above the QR threshold (Settings), or open a product and choose Serialize."

### Week (added 2026-10-29, laid out by the user)
- The staging schedule shown like a timesheet. Seven day blocks across the
  top, Sunday to Saturday (week start from Settings), with **Previous week /
  This week / Next week** arrows and the date range above them. Each day is
  its own bordered block with the weekday and date as its header. Days that
  have passed are faded (the whole block at reduced opacity; any text that
  still needs reading stays at 4.5:1, since the cards are a record, not a
  to-do); today's block carries a soft highlighted border (the accent at
  low opacity, 2px, with a faint matching glow) and a "Today" tag; future
  days are full strength.
- Inside a day block, one card per pick ticket due that day: the **client
  name** and the **pick ticket number** as the card header (job name under
  it in small text), then the ticket's **items listed below**, one line
  each, product name on the left and its **status on the right** as a pill:
  Pull, Picked, Staged, On order (with ETA), Short, Delivered. A ticket with
  more than eight lines shows the first eight and "and 14 more" that opens
  the ticket. A small progress figure on the card ("18 of 24 staged").
- A day with nothing: the block stays, with "Nothing due." in muted text.
  Tickets with no install date sit in an **Unscheduled** strip under the
  grid so they are not lost; dragging is not in v1, set the date from the
  ticket or the strip's date field.
- Clicking a card opens the ticket. Clicking a line opens that line's row
  on the ticket.
- Tickets gain an **install date** (`installAt`), set on the ticket header
  and on the import sheet; the Tickets list sorts and filters by it. The
  wall board's pinned mode can also follow "today's tickets" from this
  view (Board setting `mode: "today"`).
- **Layout settled 2026-10-29: B, the timesheet grid** (`week-preview.html`
  compared it with a stacked-lists layout; the user picked B as more visual
  and straight to the point).
- Desktop: the view takes the full window width (no side rail), seven
  columns with `repeat(auto-fit, minmax(180px, 1fr))` so a day block is
  never narrower than 180px; when seven do not fit, the grid wraps to
  four then three per row rather than squeezing. A **Work week** toggle
  in the week strip (remembered per user) hides Saturday and Sunday, so
  five days share the width; a weekend with a ticket on it shows a small
  "1 ticket on Sat" chip that turns the toggle off. Card type is 15px,
  product names wrap to two lines then truncate with a tooltip. Under
  640px: day blocks stack vertically, today first, and the week arrows
  stay fixed at the top.
- Movements under More gains the same Previous / This / Next week arrows
  beside its date fields, so "what moved this week" is one tap.
- **States.** A week with no tickets at all: "Nothing scheduled the week of
  Nov 2. Set an install date on a ticket to see it here." Loading: the seven
  blocks with grey bars. Error: the Tickets wording.

### Console (admin and accounting)
- A separate top-level view, visible to `admin` and `accounting` roles. It
  is read-only for accounting and the management surface for admins.
- **Reports** (each with a date range, a table, and Export CSV / XLSX via the
  lazy-loaded SheetJS pattern from Backups):
  - Stock on hand and value (quantity x last cost), by category and location.
  - Spend by vendor and by month, from POs marked ordered.
  - Product delivered per client and job (from deliver movements), with cost
    when costs are on, for job costing and invoicing checks.
  - Items out: who holds what and for how long.
  - Wire usage: cuts per job and per employee, feet and cost.
  - Movements export: the raw audit trail, filtered.
  - Aging: open tickets by age, open POs by age, delivered-not-received.
- **People** (admin only): the roster from `loadout_users`, role per person,
  confirm newcomers, deactivate.
- **Settings** (admin only): show costs, QR threshold, carriers, label
  size, Portal tier and status, default start length for wire boxes.
- **States.** Reports with no rows in range: "No deliver movements between
  10/01 and 10/26." Accounting sees no edit controls at all, not greyed ones.

### More
- Clients and Jobs management (small tables; most clients arrive by import).
- Movements log (everything, filterable), export CSV.
- Labels: pick locations, containers, or items, print a sheet.
- Link to the Console for admin and accounting roles.
- **States.** Movements log empty: "No movements yet. The first scan, pick,
  or reading lands here." Label sheet with nothing selected: Print is
  disabled with "Pick at least one location or container."

Import sheet errors (section 5): a file with no recognizable header row shows
"Could not find column headers. Pick them below." and the mapping table; a
row with a blank quantity is listed under "Skipped rows" with the reason;
nothing is created until Create ticket is pressed.

## 5. Importing a proposal (T0, works on any Portal plan)

Portal exports a proposal as CSV, PDF, installer PDF, and a warehouse pick list
(with unit of measure since June 2026). The CSV is the import source.

1. In Portal, open the accepted proposal, download the CSV.
2. In Loadout, **New ticket > Import CSV**: drop the file or paste its text.
3. The parser reads area, item type, brand, model, description, quantity, and
   unit where present. Labor, Fee, and CustomItem rows are skipped and listed
   so nothing is silently dropped. Nested accessories keep their parent's
   area.
4. Each row is matched to the catalog by `brand + model` (case-insensitive,
   whitespace-collapsed). Unmatched rows are shown with a **Create product**
   checkbox, ticked by default.
5. You pick or create the client, job, and type the proposal number (prefilled
   when the CSV carries it). Staging bay optional.
6. Create ticket. Lines carry the Portal item id when the CSV has one.

Because Portal's export columns are not published, the parser maps columns by
header name with a preview table so you can fix a mapping once; the mapping is
saved in `loadout_settings/importMap`. The first real CSV decides the final
mapping, so the build needs one sample file from you (section 13, D3).

The same sheet accepts a hand-built ticket (type lines) and a re-import of a
change order, which adds or adjusts lines on the existing ticket rather than
creating a second one.

## 6. Portal integration tiers

What the research found (2026-10-23, docs.portal.io and help.portal.io):

- Public REST API, HMAC-SHA256 signed requests, keys issued by Portal after an
  application; **Unlimited plan only** ($349/mo). Sandbox at
  `sandbox.api.portal.io`; production base URL not published.
- Proposals: list (filter by status, modified-after), get, update. Items are
  readable with brand, model, quantity (decimal), supplier, and `linkedOrders`
  (order id, number, supplier, status). No SKU or UPC anywhere.
- Internal notes: `POST /public/proposals/{id}/internalnotes` replaces the
  field. Accepted and Completed proposals return 409 on edits; whether notes
  are exempt is unconfirmed.
- Webhooks: `proposal.status_changed` and three others; signed; retried.
  No order or shipment events; no tracking numbers anywhere in Portal.
- Zapier (Premium and up, plus the $49/mo Integrations add-on): instant
  triggers for proposal status, order status, payment, change order. The
  proposal payload includes areas, options, items, and CSV/PDF links.
  No Zapier actions, so nothing can be written back this way.

The tiers, each a superset of the one before:

**T0 - Manual (any plan).** CSV import (section 5). **Copy for Portal** builds
a status block and copies it; you paste it into the proposal's internal notes.
Format:

```
[Loadout 2026-10-23 14:05] Pick ticket #1042 - Acme Dental, Main office
Staged 18/24 lines in Bay 2. To order: 4 lines (PO 7731 to ADI, ordered 10/22,
UPS 1Z999AA10123456784 shipped 10/23). Backordered: Ubiquiti U6-Pro x2.
```

**T1 - Zapier push (Premium).** A Zap on "Update Proposal Status" filtered to
Accepted posts the payload to `loadout-worker` (Cloudflare Worker on the
umbrella account, `cf umbrella`). The worker verifies a shared secret, parses
areas/items, writes `loadout_proposals/{number}` and a draft pick ticket through
the Firestore service account, same pattern as watchtower-worker. The ticket
appears in Loadout with "Imported from Portal, review" before anyone touches it.
Order-status triggers can also update order lines to Received when Portal's
own PO is marked received. Still no write-back.

Built 2026-10-29 in `loadout/worker/`; T2 stub only until D1 is answered.

**T2 - API (Unlimited + approved application).** The worker holds the Portal
app id and user key as secrets (`wrangler secret put`, never in chat). It
subscribes to `proposal.status_changed`, pulls the proposal on Accepted, and
on every Loadout status change appends to the proposal's internal notes by
reading the current text, appending the status block, and writing it back.
If accepted proposals return 409 for notes, T2 falls back to T0's copy button
and the plan notes it. Also lets Loadout show Portal's `linkedOrders` beside our
own PO lines.

Build T0 first. T1 and T2 are worker work and need the plan tier known.

## 7. Wire boxes: feet left and the cut log

- A `ft` product has containers (boxes or reels). **Receive** scans the UPC
  printed on the box, which identifies the product; the box gets a container
  record with `startLength` (1000 by default for Cat5e/Cat6 boxes, editable),
  a label like "Cat6 blue box 3", and a QR sticker from the label sheet.
- **Box sheet** (opened by scanning the box QR, or from the product's
  containers list). Two numbers and a Save:
  - **Mark now**: the footage printed on the cable where it leaves the box.
    Pull boxes count down from 1000, so the mark is the feet left.
  - **Cut this time**: computed as last mark minus mark now, editable when
    the box was stopped mid-day and the user knows the real figure.
  - Optional **For ticket** chip (prefilled with the ticket whose bay the
    box sits in), optional note.
  - Save writes one `cut` movement with `{fromMark, toMark, length}`, the
    employee's name, and the ticket, then sets `lastMark` and `ftLeft`. The
    product's on-hand drops by the cut length.
  - Quick buttons -50 / -100 / -250 remain for the common pulls; **Empty**
    writes a final cut to zero and closes the box.
- **Reading** without a cut (a recount) is the same sheet with Cut set to
  zero and the note "recount"; it writes a `reading` movement instead. A
  reading replaces the estimate the picks built up.
- The end-of-day habit the SOP asks for: before the box goes back on the
  rack or the van, scan its QR and enter the mark. Thirty seconds, and the
  job is charged the right footage with the right name on it.
- **Pick for ticket** against a container subtracts the typed feet and tags
  the ticket. The container can be marked assigned to the ticket so it travels
  to the site with the staging bay.
- `Empty` sets `ftLeft = 0`, status `empty`, and drops it from on-hand.
- On-hand for the product = sum of open containers' `ftLeft` plus any
  `loadout_stock` rows (for a `ft` product those should stay at zero; the UI
  hides them).
- Par level on a `ft` product is in feet; low stock shows "640 ft left, par
  1000 ft, order 2 boxes".

## 8. Orders and shipments

- A draft PO collects lines from tickets ("Order" on a line) and from the
  low-stock list ("Reorder"). Vendor and order number are typed once the
  order is placed; **Mark ordered** stamps `orderedAt` and `orderedBy`.
- Line status moves independently: backordered (vendor says so), shipped
  (shipment created carrying it), delivered (carrier says so, set by hand or
  by the date field), received (checked in by scan or tap).
- A shipment needs carrier + tracking; carrier auto-detected, overridable.
  Tracking links use URL patterns in Settings.
- Order status rolls up: all lines received = received; some = partial.
- Everything shows on the pick ticket line as chips: "PO 7731 - UPS - shipped
  10/23". The ticket's **Copy for Portal** block reads from these.
- No carrier API polling in v1. If wanted later, a worker cron with the
  carriers' free tracking APIs fits the same pattern as clover-worker.

## 8b. Serialized items: check-out and check-in

- **What gets an item record.** On receive, any unit whose cost (from the
  PO line, or the product's last cost) is at or above the QR threshold in
  Settings (default $250). Also anything a warehouse user chooses to
  **Serialize** on a product, in any quantity. Item records are created at
  receive, so the QR label prints while the box is still on the bench.
- **The label.** QR payload `loadout:item:{itemId}` plus a human line: product
  and the last 6 of the item id (or the serial when typed or scanned from the
  box). Printed on the 2x4 sheet for anything that will live in a rack, or
  the small sheet for handhelds.
- **Check out.** Scan the item QR, tap Check out, pick the job (or "van
  stock"), optional note. Writes a `checkout` movement with holder, job, and
  time; the item's status becomes `checked_out` and its location clears.
  A pick ticket line can also check out all its serialized items in one tap
  when the ticket is delivered to site, so a van load of five APs is five
  records in five seconds.
- **Check in.** Scan the item QR, tap Check in, confirm where it goes
  (default: the product's default location, or the bay of the ticket it was
  out for), pick a condition (good / damaged / missing-parts), optional note.
  Writes a `checkin` movement; status returns to `in_stock` (or `returned`
  when it came back from a client's home and needs inspection before it is
  stock again; a warehouse user moves it to in_stock after looking at it).
- **Installed.** Delivering a ticket line checks its items out to the tech
  who is delivering (one tap for the whole line). Closing the ticket marks
  every item still checked out on it `installed` with the job; anything
  checked back in before that stays stock. Installed items stop counting as
  stock but keep their history, so a service call two years later can scan
  the sticker on the rack and see when it went in and on which proposal.
- **Who can do what.** Techs check out and check in. Warehouse and admin can
  also move, retire, and change the holder (for "Dana took it, not me").
  Every one of these writes a movement with the signed-in name; there is no
  anonymous change.
- **Where it shows.** The Items view (section 4), the item card on scan, the
  product detail's Items tab, the ticket line's chips ("2 of 4 checked out
  by Tech"), and the Console's Items-out report.

## 9. Offline

- `sw.js` precaches the app shell; Firestore `persistentLocalCache` holds
  data; every write goes local first. Scanning and counting in a dead corner
  of the warehouse must work; the sync pill shows pending writes.
- The camera does not need the network. Lazy-loaded zxing is in the precache
  list so the iOS fallback also works offline.

## 10. Labels and QR

- Payloads: `loadout:loc:{locationId}`, `loadout:ctr:{containerId}`,
  `loadout:prod:{productId}`, `loadout:item:{itemId}`. The Scan view routes on
  the prefix; a plain UPC routes to the product lookup (and, in Receive mode,
  counts a unit against the open PO).
- Every label carries the payload as a QR and a human-readable line, so a
  torn or unreadable sticker can still be typed into the manual field.
- Label sheet: Avery 5160 (30 per sheet) and 2x4 (10 per sheet) layouts, QR
  plus a human-readable line. Inline QR encoder (a small vendored function, no
  CDN). Print via the browser's print dialog with `@page` margins set.
- Square roll labels (0.19.1, for a label printer the owner is buying): a
  roll printer installs as an ordinary printer whose paper is one label, so
  Loadout prints one label per page at that size: Square roll, 1 x 1 in
  (25.4 mm, DYMO / Zebra rolls) and Square roll, 23 mm (Brother QL pre-cut).
  The QR fills the square with a 5-module quiet zone (one spare for a print
  that lands off the die-cut) and no text; at 1 in a readable name does not
  fit beside a full-size code. "Add the name under the code" keeps the same
  square and puts one line at 6 pt under a smaller code (module 0.40 to
  0.47 mm on 23 mm, measured), rather than a taller format, because pre-cut
  squares have no taller format. In the print window: the label printer,
  that paper size, margins None, scale 100%. Chromium writes a 23 mm page as
  65.04 pt (22.94 mm) in a PDF, its 1/300 in rounding; 1 x 1 in is exact.
- 0.27.0: every code, sheet or roll, carries the house mark in the middle
  (level H, 22% of the code's width, section 33.1 item 11). The quiet zones
  stay 4 and 5 modules; the modules get smaller (demo data: 0.30 to 0.40 mm on
  23 mm with the name line, 0.34 to 0.45 mm without). Office, Settings can
  turn the mark off for a printer that fills the middle in.

## 11. Playbook standards checklist

- Toasts top-center for passive confirmations; decisions use modals.
- Form modals close only via X / Cancel / confirm.
- No horizontal scrollbars anywhere; card-stack tables under 640px;
  `minmax(0,1fr)` grids.
- Tables sortable with reset, Columns manager, saved layout per user in
  `/users/{uid}` (the Watchtower per-user prefs doc).
- Unset decision dropdowns get the amber attention glow (vendor on a draft PO,
  client on an import).
- Money fields `$` + 2 decimals when costs are shown.
- Fields wide enough for their values; dates never truncate; tooltips on
  every non-obvious field explaining why.
- Favicon, OG card (house style, no version text), semver in the title, A2HS
  manifest, `noindex, nofollow`, no repo link in the UI.
- Version constant, HTML meta, visible UI, README changelog, and the `sw.js`
  `VERSION` (its cache name) bump together; a stale sw.js serves the old shell.
- Every text color meets WCAG AA on every surface it sits on: 4.5:1 for
  normal text, 3:1 for 18px+ and for control borders. Status text uses the
  `--m-*-text` variables, never the raw status hue. Check with
  `.claude/skills/antislop-human/contrast-check.py` before each release.
- Every control is a real `<button>` or `<a href>`, reachable by Tab in
  visual order, activatable with Enter or Space, with the browser focus ring
  or a replacement that meets 3:1. Modals close with Escape. Never
  `outline: none` without a replacement.
- Every data view ships its empty, loading, and error state with the wording
  in section 4 before the happy path is called done.
- On the phone (under 640px) every control is at least 44px tall with a gap
  between neighbors; desktop may use the smaller sizes.
- Design reasons, written down so the build does not drift:
  - Uppercase labels with .04em tracking (field labels, table headers, stat
    keys): they read as labels beside dense numbers. Never wider tracking;
    Manifest uses serif sentence-case headings instead.
  - Left stripe on a `.need` row: it marks a real state (needs ordering).
    Manifest's tan stripe and ruled lines on the ticket card: the clipboard
    motif, used on that one card only.
  - Palette per theme: one accent, three status hues (ok, warn, danger) plus
    info, and the two carrier colors only on shipment chips. Nothing else.
  - Amber attention glow on unset decision dropdowns: Playbook rule. It stays
    lit and pulses three times on load, then rests; no endless animation.
  - Mono face for anything printed on a box or a label (container names,
    tracking numbers, UPCs), and in Rack for every count; sans elsewhere.
  - Dials: ENERGY 1 / RHYTHM 1 / MOTION 1. A staff tool used while holding a
    box; nothing moves unless it reports a state change.

## 12. Build phases (Opus, after section 13 is answered)

| Version | Scope |
|---|---|
| 0.1.0 | Shell, sign-in, roles and rules, Stock view, product CRUD, locations, movements, Scan with UPC lookup and receive/count, wire boxes with the box sheet and cut log, serialized items with check-out / check-in, QR labels and label sheets, and the **inventory sheet importer** (section 17) so day one starts from the current spreadsheet, not from zero. The warehouse can be counted, labeled, and signed out. |
| 0.2.0 | Clients, jobs, proposals, CSV import with header mapping, pick tickets with lines, pull-from-stock, stage, deliver (checks items out to the tech), close (marks them installed), print, Copy for Portal (T0), the warehouse wall board with Show on board. |
| 0.3.0 | Orders, lines, shipments, carrier detection, receive-by-shipment into bays with barcode counting, chips on ticket lines, low-stock reorder into draft POs, the Tracking dashboard, the Week view with ticket install dates and week arrows on Movements. |
| 0.4.0 | Console: reports with CSV / XLSX export, People, Settings, About (data dictionary), Export everything (one CSV per collection, zipped); accounting role end to end. |
| 0.5.0 | Offline (sw.js + persistent cache + sync pill), PWA manifest, photos on products. |
| 0.6.0 | loadout-worker: T1 Zapier intake (if Premium) or T2 API intake and note push (if Unlimited and approved); nightly CSV export to the project's Storage bucket, listed under Console > Backups (0.6.1); carrier tracking poll if wanted. Settings shows the tier and last sync. |
| 0.8.0 | Simple mode (section 18): Home with the doors (Pick up, Deliver, Pull, Audit), Job and Pull sheet words, Shelf (Stock and Units), Office (More and the Console), the Pick up step and Confirm a delivery screens, Audit a shelf, one strip and one next step per job card, the wall board as a six-card grid, every old address kept as an alias. Built 2026-11-05, not committed. |
| 0.9.0 | Section 20: the focused Pull screen (`#pull/<jobId>`) in pick order, the Pull door split into pullable and waiting on orders, Bring back from a van with the Close job van rule, Receive a shipment as the fourth door (serial or MAC on shipment receive), Arrived for carrier drops, the non-zero progress line, the QR on the printed pull sheet, the board's phone layout (20.3), the leftover-words sweep, `loadout_settings/worker` in the data dictionary, and the tech rules run in the emulator (14 of 14). Built 2026-11-11, not committed, rules not deployed. |
| 0.10.0 | Section 21.4 Photo from a UPC (the sheet after every UPC save, Find a photo, Review photos after an import, the demo fixtures; needs loadout-worker 0.3.0 deployed), 22.1 New job made plain (two choices, three hand-built steps, "Here is what the file says"; the same writes as 0.9.1), 22.2 More for techs (`officeWord()`), 23 the Job report, 24 the account block in the header and the Account sheet. Built 2026-11-11, not committed, no rules change. |
| 0.11.0 | Section 25: Brand and Category as pick lists (comboboxes) on New product and the product panel, Type with suggestions by category, the admin's Add confirm with `tidyName`, the refusal for other roles, `normKey` in the Shelf filters, the Stock report by category, the inventory importer and the proposal file reader, `loadout_settings/lists`, and Office > Settings > Brands and categories (Rename, Merge into, Probably the same, Look alike, batches of 400). Built 2026-11-11, not committed, no rules change. |
| 0.11.1 | Section 27: the `TIPS` table (one sentence per action, keyed by action and a context word), `tipFor` in the panel builders, the fill pass in the MutationObserver for every button and button-styled link drawn as a string, the confirm sheets' button taking the sheet's own sentence, `Loadout.tipAudit()`, and What do these do? under action rows on a coarse pointer. Section 28: the Home link on the five door screens (28.1); Rename (admin, through the Brands and categories runner), Archive and Unarchive (admin, empty locations only), Show archived, the Kind tooltips, and the Settings line for locations (28.2). Built 2026-11-11, not committed, no rules change. |
| 0.12.0 | Section 29: a documentation release. `storyboard.html` opens on a new In pictures tab (the nine-panel comic with the words of 29.1, the flow chart in three lanes with Where the product is, and Your job in Loadout, a printable sheet per role); every sketch checked against the demo, ten redrawn and eleven added, 26 panels in the comic's order, each linked to its SOP; the Overview opens with the chart. In the app only Office, About, How Loadout works (29.3) and the version. Built 2026-11-12, not committed, no rules change. |
| 0.12.1 | Section 31, the pictures only: comic panel 1 redrawn as the office dropping the proposal file (.csv) onto New job ("Client said yes. Uploading the proposal file." / "The file from Portal becomes the job. No file? Make the list yourself."); the flow chart's first box reads New job, Upload the Portal file, or make the list; storyboard panel 1, SOP-3, and the Office sheet say the office uploads the file; deck slides 2, 3 and 8 retaken. The PDF reader is not built. In the app only the version. Built 2026-11-13, not committed, no rules change. |
| 0.12.2 | Documentation only, `storyboard.html`: the header is the mark and title, the subtitle, and one line ("Version 0.12.2, updated Nov 13, 2026" and a What changed link); the run-on release paragraph moves to a new last tab, History (`?tab=history`), one entry per version, newest first, with v0.2 to v0.6.2 under Earlier drafts; it prints alone and last in Print everything. Tidied chrome: seven equal tabs with a tinted selected state (a two-column grid of 44 px tabs on the phone), Read this first and Contents as one box style with one heading size, and a footer with the version and date only. In the app only the version. Built 2026-11-13, not committed, no rules change. |
| 0.13.0 | Section 32: no "bay" in anything a person reads (the kind reads Staging area, stored `bay`; the demo's spots are Tech area, Job shelf 1 to 3; new setups seed one Tech area; jobs share one staging area and Pull picks the only one; Office, Settings prompts while a location name holds the word Bay, demo `&baynames=1`); Close job and Bring back scan the leftovers back with the Pull sheet's scan field and Use the camera, what is not scanned back at close is written off with a reason, and a done box lists what went back and where; a draft PO is an order request with Approve and Send back (admin only, `approvedAt/By/ByName`, `sentBackAt/By/ByName/Note`), Ask again, and Mark ordered only once approved, and the Pull door and screen split short lines into Not requested yet, Waiting for approval, and On order. Comic panels 4 and 8, the flow chart, storyboard panels 7, 15 and 16, the SOPs, the role sheets, and the deck follow. Built 2026-11-13, not committed, rules changed (orders: approval admin-only, ordered only once approved; 52 of 52 in the emulator), not deployed. |
| 0.9.1 | Section 21.1 Shelf filters (Category from the product's own category, Type, Brand, Location, Consumables only; chips, the phone Filter sheet, session only) and 21.3 history as one vertical timeline everywhere; the home-screen strip, card, and Office > This phone on phones and tablets only; an odd last door spans both columns on Home; leftover "Stock" words. 21.2 stays an idea. Built 2026-11-11, not committed. |
| 0.19.1 | Section 10, square roll labels: Square roll, 1 x 1 in and Square roll, 23 mm beside the two sheets on Labels, the preview's new Size picker (so every Print label, the Print a new label after a rename, and QR codes Reprint can use them), and Settings, Default label size. One label per page, `@page` the label's size with no margins, QR fills the square with a 5-module quiet zone, no text unless "Add the name under the code" (one line, 6 pt). Size and name choice kept per device. Built 2026-11-30, not committed, no rules change. |
| 0.20.0 | Section 36, who can open Loadout and Maps: a switch per app on each person's roster entry (`apps`) and a default for everyone else (`loadout_settings/gate`), set on the new Access page at /access/ (0.1.0, admins only); a refusal screen with no data listeners for someone switched off, which opens or closes live when an admin flips the switch; a paused account opens neither app; People gets an Access button, a Can open column and owner-only admin changes (36.10); the account sheet says which apps the account opens; demo `&gate=inventory:off`; emulator mode `?emu=1` on a local host only. With Maps 0.13.0 (the same switch, its own refusal card, Maps writes a missing roster entry). Built 2026-12-02, not committed, rules changed (gate on every `loadout_*` read and write, owner-only admin changes; `rules-test/gate.test.mjs` 3,981 of 3,981 in the emulator), not deployed. |
| 0.20.1 | Section 36.11, fix: since 0.20.0 a returning user (one with a saved layout) stayed on the sign-in card; the app now keeps its own "running" flag instead of reading `S.user`, and the sign-in card shows "Signing you in..." and recovers with an error line. Built 2026-12-03, not committed, no rules change. |
| 0.20.2 | Section 36.13: a fire-and-forget `reportSeen(user, "loadout")` after the domain check in `onAuthStateChanged` posts `{ projectId, site }` to the sign-ups worker, at most once a day per device (`sw-seen:loadout:<uid>`); never awaited, failures silent. Built 2026-12-03, not committed, no rules change. |
| 0.22.0 | The inventory sheet importer reads the Devices tab's newer columns: ASIN headings that start with ASIN, Model beside Part Number as `modelName` (ids unchanged), Serial Only as `serial` with a second serial kept as `serial2`, Pulled For (Employee) as the holder (old Pulled For as fallback), client only on pulled rows, Counted By / Pulled By in movement notes, Status mismatch warnings. Re-import corrects holders on units Import checked out and checks back in units no longer pulled; old shelf counts of products now listed only as units can be set to 0 (ticked by default). Built 2026-12-09, not committed, no rules change. |
| 0.23.0 | Loadout honors Sign out everywhere (section 36.16): a sign-in from before the `signOutAt` stamp on the person's roster entry is signed out in `signedIn()` and by `gateBoot()`'s own-entry listener, with "An admin signed you out. Sign in again." on the sign-in card. No data or rules change in this release. |
| 0.24.0 | Section 37: Retire asks what happened (recycled, trash, vendor, sold, lost, other; `disposal` on the unit and its `writeoff`), Adjust's Got rid of it does the same for counted stock, a Retired tab on Shelf, Units (All leaves them out), the Retired and removed report, and Bring back for an admin (`unretire` movement). No rules change. |
| 0.25.0 | Section 37.9: a box of wire (feet) gets Got rid of it on its box sheet: how many feet (all that is left to start), the same outcome, a note (required for Other). Writes a `writeoff` in feet with the box and lowers `ftLeft`, `lastMark` and `onHand`; every foot empties the box (`status: "empty"`, as a cut to zero). Shows in Retired and removed in feet and in the history. No rules change. |
| 0.25.1 | Section 38, group A of audit 003: one save per tap on Save cut, Pick up, Delivered to site and the other on-screen saves (disabled, Saving..., `aria-busy`), the box sheet re-checks the box as it is now, Serialize stops at 200 units, the crumb links and What do these do? use `--m-accent2`, Up and Down are 44 px wide on a phone, Close job from Home gives focus back, and the two copy boxes have names. No rules change. |
| 0.25.3 | Section 38.3, group C of audit 003: every sheet that shows a quantity or a unit's state checks it again from the live records at confirm (`recheckStop`, `liveJobLine`, `unitRecheck`); a change that matters writes nothing, keeps what was typed, says what changed and the number now on the save line, and refreshes the sheet's figures. Feet taken off a box by Pull from stock and Got rid of it are increments (`boxFeetOff`); an overdraw shows Over-cut. Count and Audit write the counted shelf number. A job's status and line counts are put right from its lines when they arrive (`jobFix`, once per state of the lines). No rules change. |
| 0.25.2 | Section 38.2, group B of audit 003: a sheet stays open (button busy) until its save is answered, so a refusal keeps every typed value and says so above the buttons (`sheetSave`, `trackSave`, `saveErr`); offline or past the 2.5 s wait it closes with "Saved on this device: ... It syncs when the connection is back."; a refusal after that lands in the Not saved box under the header (`#lostBox`) until dismissed. The importer waits for the server on every batch, stops with counts on a refusal, and shows a failed earlier-import check in the dry run with Import anyway to confirm. No data or rules change. |
| 0.26.0 | Section 38.4, audit 003 item 8 (group E): the job page's next step leads, filled (`tkNextKeys`, from the job card's `jobNextAll`), and the other job buttons follow in groups with a divider, Close job apart from the board button. Under 641 px only the step shows, with More (`openTkMore`, a sheet in three groups that presses the original buttons); the header is the job number, client and job, the bar and a counts line, with Job details for the rest; each line is a short row (`lineSumHTML`, `aria-expanded`) that opens in place, kept open across redraws (`S.lnOpen`), with Expand all. Layout only: no write, rules or data change. |
| 0.26.1 | Section 38.5: on a desktop the job page's buttons wrap as three whole units (`.tku`: the step with the work, the paperwork, the board button with Close job at the row's far end), parted by 24 px of space instead of the 0.26.0 dividers, which could hang at a row's end; the five count tiles are flex items from 641 px, so a short last row fills the width. Audit 003 item 9: `sw.js` fetches the shell's own files (`SHELL_PATHS`, any query) with `cache: "no-cache"`, so the browser's HTTP cache cannot hand an old `index.html` to a new worker. Phones unchanged; no write, rules or data change. |
| 0.26.2 | Section 38.6, audit 003 item 7 (group E), the rest of it: the import dry run opens with Changed in Loadout, every shelf count, wire box and unit the sheet would change after Loadout changed it since the last import of it (a shelf or box whose number is not what the last import set, or that no import ever set; a unit or box with activity in Loadout after its last import), with Loadout's number, the sheet's, the difference and what happened since. Default keeps Loadout's (not written, no movement, listed again next time); Use the sheet's number per row or for all; the count replaced shows beside Import and the confirm names each; a replaced row's movement says what Loadout had. History is read per affected product (`impHistory`, at most 300 products), not the newest 500; a failed read shows and Import asks first. No rules change. |
| 0.26.3 | Section 38.7, the two things 38.5 left alone: the top bar never wraps (the name ends in an ellipsis; 641 to 799 px hide the version badge and use 8 px side padding), and the job page's line list shows one title bar at every width (the list card is a container, `tkl`, and its title bar carries Expand all, `.lnallt`, while the lines are compact; the compact list's own bar is gone). CSS and that one button only; no write, rules or data change. |
| 0.26.4 | Section 38.8, the owner's first iPhone report: in one column (up to 860 px, not a phone on its side) the result area (`#scanResW`: a Scan another button, `scanAnother`, over the `#scanResult` card) moves above the Scan card once `S.scan` is set (`placeScanResult`, on every paint and resize), and `route()` scrolls it under the header (smooth, or instant with reduced motion; focus stays put). The camera keeps its height (`sizeCam`). Layout and scroll only; no write, rules or data change. |
| 0.27.0 | Section 33.1 item 11, the owner's ask: the house mark in the middle of every QR Loadout prints. `qrSvg(text, quiet, logo)` stays the one drawing function (the four label sizes, the roll name line, the pull sheet's job QR); with the mark it asks for level H and draws `QR_MARK` at 22% of the module width on a white pad 1.24 x the mark with 12% corners, the test sheet's geometry. Payload text unchanged (decoded at 300 and 600 dpi, equal to 0.26.4 for every size and kind). Module counts at H: 41 to 57 in demo data (33 to 45 at M); smallest module 0.30 mm (23 mm roll with the name line), 0.32 mm on Avery 5160. Office, Settings: "House mark in the code" (`qrLogo` on `loadout_settings/general`, missing = on; `setQrLogo` tooltip); off draws the 0.26.4 markup byte for byte. The roll hint on Labels says the mark is there and where to turn it off. Page counts and sizes unchanged. Rules unchanged: admin and manager already write any key on general. Paper and a label printer not tested yet. |
| 0.27.1 | Three owner reports. (1) Shelf, Locations search also matches what a location holds: `locHits(q)` walks stock rows (qty > 0), open boxes and units in stock, staged or returned once per redraw, testing each product once with `productTextMatches` (split out of `matchesSearch`, which is unchanged), units with `unitMatches`, boxes with `boxMatches`; a location shows on its own name (as before) or on a hit, and archived ones still need Show archived. Hits list under the row as a `subRows` line ("Matches here", product with count here, box with feet left, unit with serial or MAC; five, then "and N more", `S.locMore`); a unit is not listed again when its product already is. "N products match. Show them in All" counts exactly what All shows (`matchesSearch` + `sfPass`). Other lists return the same rows as 0.27.0. (2) The location panel's Area and Shelf are open to `isBoss` (admin or manager, the Rename check); Save runs `locRenamePlan` + `locRenameJob` + `lsRun` (one check shared with Rename; the write set is the same as Rename's for the same change, with Kind in the last batch when it changed too); offline or mid-rename the fields are disabled with the reason; others get a true hint. The false "add a new location if the shelf moved" hint is gone. (3) `unitInStaging(i)` (stored staged, or stored in_stock in a kind "bay" location) drives Units' Staged and In stock tabs (still disjoint, summing to All), the Status and Job columns, the unit panel, `unitNow`, `whereItem` and the job report's unit lines; a unit in staging with no job reads "In the staging area", "Not on a job". `inStockItem`, on-hand, Pull, pick-up and Close job still read the stored status. Empty Staged tab counts counted products in staging areas and links to Locations. Demo flag `stagedunit=1`. |
| 0.28.0 | Section 39: Loadout hosts the app switcher (`/switcher.js`) on `#brandHome`. Started in `startApp` after the gate check and after the board return, closed in `showGateWall` and `stopApp`; `/switcher.js` joined the service worker's shell list. No rules change. |
| 0.29.0 | Section 38.10, the owner's ask for phase 1 (devices only): `general.trackWire`, off by default, hides by-the-foot products, their boxes and wire movements on every screen, and leaves wire lines on a job tagged and uncounted. Stored job status and summary still count every line, with `summary.tracked` beside them. No data is changed and no rules change. |
| 0.29.1 | Section 38.11, four finds from the new-employee review: Scan resolves a unit's six-character ID, the doors lead a tech's Home, menus close on a page change, and Close job lists what was never pulled. No rules or data change |
| 0.30.0 | Sections 38.12 and 38.13, two owner asks. The Shelf screen is called Inventory (words only; the address stays `#shelf`). On a desktop window its filters are a panel at the left with checkboxes, several values to a group, that hides to a thin bar |
| 0.31.0 | Section 38.14, owner ask: Select all and None on each group of the filter panel, and a value for blanks ("No brand") |
| 0.32.0 | Section 38.15, owner approved: short names on the Home doors, in two groups. Words and layout only; no data, rules, route or role change |

Each version is a release: bump the version everywhere, README changelog entry
with the why, small commits.

## 12b. Fix list from the first live run (2026-10-29)

Status: all five items are done in 0.3.0 (README changelog). Item 4 also
closes the space in a connector's hyphen ("Edison- M" reads "Edison-M"),
since a comma there would split one connector in two.

The user deployed the rules, signed in, and imported the workbook on the live
site. Confirmed working: 262 products, 216 consumables, 17 locations, 13
serialized units, 300 import movements naming the workbook tab and row, wire
boxes with feet left and "Confirm location" flags. To fix in the next phase:

1. **Title-casing mangles slash words.** "A/V" became "A/v" in composed names
   ("1 Pin A/v Cable- Black Band"). Keep letters after a slash upper-case
   when the source had them so, and do not title-case a token that is all
   caps and 3 letters or fewer on either side of a slash. Re-import must
   rename the affected products (same ids, new `name`).
2. **Serialized unit labels are ugly.** Units imported as "Unit C-IW-1" and
   "Unit -WHT-1" (the tail of the model slug). The label should be the
   product name plus a number: "Unifi UAP-AC-IW #1". The QR payload and id
   stay as they are.
3. **Import movements carry the import time, not the count date.** Every
   import row shows 10/29/2026 4:42 PM. Section 17 asked for the sheet's
   Last Date / Count Date / As of Date as the movement time (keep the
   import time in a `importedAt` field) so the history reads as the real
   count dates. Movements already written stay; a re-import may not
   duplicate them.
4. **Type spacing from the sheet.** "Audio- Outdoor" and "Cable- Black Band"
   carry the sheet's stray hyphen spacing; normalize " - " / "- " / " -" to
   ", " in composed names only, leaving `type` as typed.

5. **Stock rows expand in place instead of opening a modal.** (User, after
   the first live run.) Clicking a product row opens a panel directly under
   that row, pushing the rows below down: the editable fields in a tidy
   two-column grid (name, brand, model, category, unit, par, default
   location, UPC with Set by scan, consumable toggle, cost when costs are
   on), then the on-hand-by-location list, the containers list for `ft`
   products, and one row of buttons (Save, Receive, Adjust, Serialize, New
   box, Print label, History). One row open at a time; clicking another
   row closes the first; Escape or the chevron closes it; the URL hash
   carries the open product (`#stock/p/<id>`) so a link lands on it open.
   On the phone the card itself expands the same way. Modals stay for the
   decisions (Receive, Adjust, Serialize, New box) because they need a
   confirm; the detail view itself is no longer a modal. Apply the same
   pattern to Items rows and Locations rows so the three tables behave
   alike. Keep the row's height stable while it is closed so sorting and
   scanning the list does not jump.

6. **Tracking-number links are under 44px on the phone** (Tracking and
   Order detail, inline text links from 0.3.0). Give them 44px tap height
   with padding, or wrap them in the carrier chip.

7. **Worker-imported tickets are not marked in the app.** The worker sets
   `needsReview: true` and `importSource: "zapier"`, but 0.5.0 shows neither:
   ticket detail labels every non-manual ticket "Imported from CSV". Show an
   "Imported from Portal, review" chip on the Tickets list and the ticket
   header while `needsReview` is set, with a Reviewed button that clears it
   (warehouse/admin), and label the source by `importSource`.
8. **Order lines should carry a unit cost** (`unitCost` at Mark ordered,
   defaulting from the product's last cost) so the Spend and Delivered
   reports stay fixed when a product's cost later changes.

Status: items 6, 7, and 8 are done in 0.5.1 with the Tracking split (README
changelog). Item 7 reads the source from the ticket's `source` or the
proposal's `importSource`, since the worker writes `source: "zapier"` on the
ticket.

Status (2026-11-02): audit-002 (`anti-slop/audit-002-2026-11-02.md`, 36
findings) is fixed in 0.5.2; the follow-up table at the end of the audit
lists each fix with its evidence. Section 12c is the next release.

Decisions recorded from the 0.5.0 build (2026-10-29): the service worker
registers in demo mode too (needed for the offline test; harmless); product
`imageUrl` stores the Firebase download link, so anyone holding the link can
open the image without the read rule, accepted for product photos because it
lets photos show offline; `sw.js` carries its own `VERSION` that must be
bumped with every release (added to section 11); Storage must be enabled on
`watchtower-6fbe1` (may need Blaze) before the storage rules deploy.

## 12c. Clean pass (user, 2026-11-02): mobile one-handed, desktop, TV

After audit-002's fixes, one release devoted to finish. Fable writes the
detail; Opus makes every edit. The bar: a tech holding a box in one hand
and the phone in the other can do every warehouse action with a thumb, the
desktop reads like one product and not five phases, and the TV board is
legible from the bays.

**Phone, one hand (under 640px)**
1. Primary action at the bottom. Every sheet and modal on the phone opens as
   a **bottom sheet** (slides up, rounded top, drag handle, 16px side gutter)
   with its confirm button full-width at the bottom and Cancel above it, so
   the thumb never reaches the top of the screen. Escape and the handle
   close it; outside-tap does not (Playbook).
2. The bottom tab bar stays: Tickets, Scan, Week, Stock, More; Scan is the
   raised center button. Safe-area padding on iOS. Nothing important sits
   under it (scroll padding equal to the bar height).
3. Row actions on cards sit in the card footer as full-width or half-width
   44px buttons, never as small links; at most two visible, the rest under a
   "..." sheet. The most likely action is first and filled (accent).
4. Scan is the phone's home: the camera area is as tall as the viewport
   allows above the result card; the manual field is one tap away; the
   result card's buttons are large; the Box sheet's number field is 44px
   high with the quick buttons directly under the thumb.
5. Reach: the sticky header shrinks to 48px when scrolling on the phone;
   filters collapse into one "Filters" button that opens a bottom sheet;
   search fields keep a clear (x) button.
6. Inputs: 16px font so iOS does not zoom; numeric fields use
   `inputmode="numeric"` or `decimal`; date fields use the native picker;
   selects are native on the phone.
7. Text: 15px body minimum on cards, 13px for muted meta; nothing smaller.
   Tap targets 44px with 8px between neighbors; pills are not tappable.
8. Feedback: every write shows its toast within the thumb's view (top-center
   stays, but on the phone the toast sits just under the header, not behind
   the notch); offline writes say so once per outage.

**Desktop (640px and up)**
9. One header, one nav order, one spacing scale (8 / 12 / 16 / 24 / 32),
   one card radius, one table style, one pill set across all nine views; the
   consistency map from audit-002 is the checklist.
10. Expand-in-place rows: open state has a visible left accent bar and a
    close chevron at top right; only one open; the row above and below keep
    their height.
11. Tables: header row sticks under the app header on long lists; sort
    arrows visible on hover and on the active column; the Columns manager is
    a popover, not a modal; empty states inside the table body.
12. Forms: labels above fields, 2-column grid at 900px and up, single column
    below; the first field focused on open; Enter submits where there is one
    text field; required fields marked by the glow when they are decisions
    and by a plain "required" note otherwise.
13. Keyboard: Tab order follows the visual order; focus ring 2px accent;
    `/` focuses search; Escape closes anything open.

**TV board (`?board=1`)**
14. Legible from 4 m: product line 32px, counts 48px, headers 26px; line
    height 1.3; no element under 24px.
15. One screen per ticket; if the lines do not fit, the list scrolls slowly
    (40px per second) and pauses 3 s at each end; the header and the
    progress bar stay fixed.
16. The rotation progress bar is 6px and visible from the floor; the "Not
    live since" strip is 32px tall with the time.
17. Burn-in: nothing stays at the exact same pixels for hours; shift the
    layout by 2px every rotation; the idle screen moves its clock.
18. Light theme contrast checked on a bright shop (4.5:1 minimum, 7:1 for
    the counts).

**Details, everywhere**
19. Numbers: tabular figures; feet and counts right-aligned; money `$` with
    two decimals; dates as "Nov 2" in the current year and "Nov 2, 2025"
    otherwise; times as "8:14 AM"; relative "3 days late" only next to the
    absolute date.
20. Words: one term per thing across the app (pick ticket, bay, box, unit,
    PO, shipment); button labels are verbs; pills are states; no two
    spellings of the same state.
21. Icons: the five tab bar icons plus chevrons and the case mark; nothing
    else decorative.
22. Motion: 150 ms for sheets and expands, none for pills; the attention
    glow three pulses then static; no endless animation anywhere but the
    board's rotation bar.
23. Empty, loading, and error states on every list, with the next action.
24. Every non-obvious field has a tooltip that says why; on the phone the
    tooltip is a tappable "?" that opens a small sheet.

Status (2026-11-02): all 24 items built in 0.6.0, not committed (README changelog lists the choices: Scan as the middle tab, Items renamed Units).

## 13. Still open (answer before the build)

**Assumed for the first build (2026-10-29).** The user asked for the build to
start so the shop can feel it out before the owner's decisions are in. The
build proceeds on these defaults; each is a one-line change later and the
decision text below stays until the real answer lands.

| Decision | Assumed |
|---|---|
| D1 Portal plan | Unknown; T0 only (CSV import + Copy for Portal). No worker. |
| D2 Roles | `frank@umbrellaautomation.com` seeded as admin; every other domain sign-in lands as tech until an admin confirms a role. Warehouse and admin receive; techs do not. |
| D3 Sample CSV | None yet; the importer maps by header name with a preview, prefilled for Area, Item Type, Brand, Model, Description, Quantity, Unit. |
| D4 Staging | Labeled bays: Bay 1 to Bay 4 seeded as locations of kind `bay`. |
| D5 Vans | Location kind `van` exists; Van 1 and Van 2 seeded. |
| D6 Receiving | Tap-to-receive by line, scanning optional. |
| D7 Costs | Behind the Settings toggle, off by default. |
| D8 Name | Loadout (settled). |
| D9 Design | B Ledger. |
| D10 Firebase | `watchtower-6fbe1`, collections `loadout_*`, rules appended to `watchtower/firestore.rules`. |
| D11 QR threshold | $250. |
| D12 Wire boxes | Count down from the start length; mark now = feet left. |
| D13 Sign-off | Build is a prototype for feel; the owner's mark-ups land as changes, not as a blocker. |
| D14 Wall board | Any full-screen browser; pinned mode, 20 s rotation. |
| D15 Database | Firestore (settled). |
| D16 Box start lengths | Default by cable type at import: Cat5e / Cat6 / coax 1,000 ft; audio, speaker, and stranded 500 ft; anything else 1,000; every box editable afterwards. Boxes whose feet left exceed the default take their feet left as the start. |
| D17 Assigned inventory | Unassigned only; jobs start from new pick tickets. |

- **D1 Portal plan.** Which plan is Umbrella on (Lite / Pro / Premium /
  Unlimited), and is the Integrations add-on active? Decides whether 0.5.0 is
  Zapier, API, or skipped.
- **D2 Who uses it.** Roles are now in the plan (admin, warehouse, tech,
  accounting). Who is in each? Names or emails per role, and whether techs
  may receive product or only warehouse staff.
- **D3 Sample CSV.** One real Portal proposal CSV (and a warehouse pick list
  export) so the import mapping is right the first time. Scrub prices if you
  like; brand/model/qty/area are what matter.
- **D4 Staging.** Do you stage by bay/pallet with a label, or by a shelf per
  client? Decides the default location kinds and whether bays are reserved
  per job.
- **D5 Vans.** Track van stock as locations now (recommended, it is just
  another location kind) or later?
- **D6 Receiving.** Scan every box on receive, or tap-to-receive by line with
  scanning optional? Plan assumes optional.
- **D7 Costs.** Show Portal cost per line to everyone, nobody, or behind the
  Settings toggle (default)?
- **D8 Name.** Settled 2026-10-29: **Loadout**. (Spool, Depot, Quartermaster,
  Keep, Hold, Manifest, Stow, Dock, Crate, Kit, Packout, Pull and others were
  considered; Pull stays as the fallback.)
- **D9 Design.** Pick A, B, or C from the switcher. Design Read: a staff
  warehouse app for two to five people on phones and one desktop, in the
  Backup Audits family, dial ENERGY 1 / RHYTHM 1 / MOTION 1. B is recommended
  for the same reason Sundial picked Ledger: it matches Backup Audits and
  reads as business software, and it now carries a mark of its own (ruled
  area headers, mono for anything printed on a box or label). A is the pick
  if the phone in the rack room matters more than the desktop next to the
  other tools; C if you want the paper feel and will print tickets often.
- **D10 Firebase.** OK to keep this in `watchtower-6fbe1` with `loadout_`
  collections, or do you want a dedicated project for inventory data?
- **D11 QR threshold.** Serialize every unit received at or above what cost?
  The plan says $250. Say a number, or "everything with a serial number".
- **D12 Wire box direction.** Do your pull boxes print the footage counting
  down from 1000 (mark = feet left), or up from 0? The box sheet's math flips
  on this; the plan assumes counting down.
- **D13 Storyboard sign-off.** The owner reads `storyboard.html` (section
  15) and either approves it or marks up what the flow gets wrong. The build
  starts after that, not before.
- **D15 Database.** Settled 2026-10-29: **Firestore**, as recommended in
  section 16. Postgres is off the table for v1; the one-for-one SQL mapping
  rule stays so the door is not locked.
- **D16 Box start lengths.** The current sheet has feet left per box but
  not what each box started at, and the maximums show they are not all
  1,000 (one box type reads 1,954, coax 1,000, several under 800 and
  already partly used). At import, each open box needs its start length
  typed once, or a default per cable type (Cat6 1,000; RG6 1,000; audio and
  speaker 500?). Which?
- **D17 Assigned inventory.** The sheet is "Unassigned Inventory", so there
  is presumably a per-job or assigned list somewhere. Is there, and should
  it be imported as staged stock against jobs, or does Loadout start with the
  unassigned stock only and build the rest from new pick tickets?
- **D14 Wall board hardware and mode.** What drives the TV: a mini PC in
  kiosk mode (recommended), a Chromecast or Android stick browser, or a
  laptop? And one pinned ticket at a time, or rotate through every open
  ticket? The plan defaults to pinned, rotating every 20 seconds.

## 14. Files

- `work/loadout/PLAN.md` - this file.
- `work/loadout/design-preview.html` - switcher with three directions, four
  views each (Ticket detail, Stock/Consumables, Orders, Scan on phone).
- `work/loadout/anti-slop/audit-001-2026-10-23.md` - antislop audit of the
  switcher and this plan, with the follow-up record of what was fixed.
- `work/loadout/storyboard.html` - the storyboard and functional SOP for the
  owner (section 15). Self-contained, prints to PDF from the browser.
- `work/loadout/samples/` - real test data (the owner's Excel sheet, a Portal
  CSV). Ignored by git because the repo is public; never commit anything in
  it. Sessions read it from disk to shape the import mapping and seed data.
- Later: `index.html`, `sw.js`, `manifest.json`, `og-image.png`, icons,
  `README.md`; rules block in `watchtower/firestore.rules`;
  `loadout-worker/` for T1/T2. The design switcher gains Tracking, Items,
  Console, and Board views once D9 picks a direction.

## 15. Storyboard and functional SOP (for the owner, before the build)

The owner asked for a storyboard and a functional SOP before anything is
built. `storyboard.html` is that document: one page, printable, written for
someone who will never open this plan. It has three parts.

**Part 1, the day in the warehouse (storyboard).** Thirteen panels, each a
sketch of the phone or desktop screen with a caption of what the person does
and what the system records:

1. Approved proposal arrives: download the CSV from Portal, import it, the
   pick ticket appears with every part grouped by room.
2. Pull from stock: scan the shelf label, scan the product, confirm the
   count, the line turns green and the bay fills.
3. Order the rest: one tap builds a draft PO; vendor and order number typed
   when it is placed.
4. Track it: the Tracking dashboard shows each line on order with carrier,
   tracking link, and expected date; late ones rise.
5. Receive: scan each box's UPC against the open PO; counts tick down;
   anything over the threshold prints an item sticker on the spot.
6. Label: QR stickers for the bay, the wire box, the AP.
7. Wire box: scan the box QR, enter the mark where it stopped, Save; the cut
   and your name are logged against the ticket.
8. Load the van: deliver the ticket; the serialized items check out to the
   tech in one tap.
9. On site: an item sticker on the rack can be scanned years later to see
   when it went in and on which proposal.
10. Something comes back: the tech scans the item at the shop, Check in,
    condition, where it goes; the return is logged with the name.
11. End of day: wire boxes back on the rack get their mark entered; the
    sync pill shows everything reached the server.
12. Accounting: the Console shows delivered product per job with cost, spend
    by vendor, items out, and exports to a spreadsheet; nobody in accounting
    can change a count.
13. The wall board: the TV by the bays shows the pinned ticket, lines
    grouped by the shelf to pull from, picked lines greyed as the scans
    land, on-order lines in amber with their ETA.

**Part 2, the functional SOP.** Numbered procedures, each with who does it,
when, the steps, and what gets recorded:

- SOP-1 Receiving product (with and without a PO; the QR threshold).
- SOP-2 Labeling (bays, shelves, wire boxes, items; when to re-label).
- SOP-3 Building a pick ticket from an approved proposal.
- SOP-4 Picking and staging (pull from stock, the wall board as the pick
  path, bay discipline, partial picks).
- SOP-5 Ordering and tracking (draft PO, order number, shipments, the
  dashboard, delivered-but-not-received).
- SOP-6 Wire boxes (receive by UPC, the box sheet, end-of-day marks, empties).
- SOP-7 Check-out and check-in of serialized items (van stock, returns from
  a client's home, damaged or missing).
- SOP-8 Delivering a ticket and closing it (installed items, leftovers back
  to stock or written off).
- SOP-9 Counts and adjustments (who may adjust, the required reason).
- SOP-10 Roles and the Console (what each role sees, how accounting pulls
  a report, how an admin adds a person).
- SOP-11 Portal notes (Copy for Portal today; automatic later).

**Part 3, what it is not.** Half a page of boundaries so the owner's
expectations match: not a replacement for Portal's proposals or QuickBooks,
no carrier polling in v1, no barcode on things that never had one until it
is scanned once, no per-item tracking below the threshold unless chosen.

The page is a self-contained HTML file in the house style of the SOP library
(`work/sop`): print-ready, `?print=1` strips the chrome, noindex. Panels are
inline SVG wireframes, theme-neutral, so the storyboard does not pre-empt D9.

**Tabs (added 2026-10-27).** The page opens on an **Overview** tab: a
five-minute outline in the owner's language (the problem, how a job moves
through in eight steps, what is tracked, who uses it, the screens, Portal,
rollout, what we need from you, what it is not). The **Storyboard** tab is
Part 1 and the **SOP** tab is Parts 2 and 3. Contents links cross tabs.
Two print buttons: **Print this tab** (the Overview alone is a two-page PDF)
and **Print everything** (one PDF, each tab starting a new page).
`?tab=overview|story|sop|tech` opens a tab, `?all=1` shows all four, and
both combine with `?print=1`. The **Tech spec** tab (added 2026-10-27 after
the owner asked what the site runs on and whether a Firestore database stays
readable) is section 16 in the owner's words.

## 16. Tech spec and data readability

The stack is the work site's usual: static HTML on GitHub Pages, Firebase
Authentication with Google restricted to the domain, Cloud Firestore in
`watchtower-6fbe1`, Firebase Storage for photos, browser camera scanning,
browser-printed labels, SheetJS exports, and later a Cloudflare Worker for
Portal. Nothing new to run. D15 keeps Postgres (Supabase) open as the
alternative; the screens are the same either way, offline support is the
cost (section 9 becomes hand-built sync).

**Readability rules.** The owner does not want a database only the app can
read. These are build requirements, checked before each release:

1. Flat collections with plain names (section 3). One collection per kind of
   thing; at most one level of nesting (ticket lines). No encoded blobs, no
   maps-of-maps, no arrays of objects except short chip lists.
2. Field names are English words: `brand`, `model`, `qtyNeeded`, `ftLeft`,
   `holderName`. No abbreviations beyond `qty`, `ft`, and `id`.
3. **Names travel with the record.** Every document that references another
   carries the readable name beside the id, written at the moment of the
   change: `clientName` and `jobName` on tickets, items, and orders;
   `productName` (brand + model) and `locationName` on stock rows,
   containers, items, and every movement; `holderName` and `byName` on
   movements; `ticketNumber` beside `ticketId`. A row reads on its own in
   the console or a CSV. Names are snapshots; renaming a client does not
   rewrite history.
4. Readable document ids where the world has one: `loadout_proposals/{Portal
   number}`, `loadout_products/{brand-model slug}` (`ubiquiti-u6-pro`),
   `loadout_locations/{rack-a3}`, `loadout_tickets/{proposal number}` (or
   `{number}-co2` for a change order). Random ids only for movements,
   shipments, items, and containers, and those carry names (rule 3).
5. A data dictionary: section 3 of this plan is the source; the Console's
   **About** tab renders the same list (collection, field, meaning) from a
   constant in the code, so it cannot drift from the build.
6. **Export everything** in the Console: one CSV per collection, zipped,
   opening in Excel with the headers from rule 2. Phase 0.4.0.
7. Nightly export: loadout-worker writes the same CSVs through its service
   account to the project's own Firebase Storage bucket, under
   `loadout/backups/YYYY-MM-DD/` (one folder per night, 90-day retention),
   and the Console's **Backups** tab lists them for admin and accounting to
   download. Storage, not Google Drive, because the shop's Workspace cannot
   create a Shared Drive and a service account cannot upload into a
   person's My Drive. Worker 0.2.0 with app 0.6.1. Until the worker runs,
   Export everything by hand on Fridays is SOP-10's last step.
8. Reports read the live collections, never a hidden copy.
9. One-for-one SQL mapping: every collection is a table, every field a
   column, every subcollection a table with a parent id. A move to Postgres
   is a copy script, not a rewrite.

**Fixture.** `samples/Unassigned Inventory.xlsx` (ignored, section 17) is
the readability test: the import of it must produce documents a person can
read in the console and a CSV export that round-trips to the same sheet.

**Firestore vs Postgres, for the record.** Firestore: shared sign-in, offline
persistence built in, listeners for the wall board, free tier covers a
five-person shop, console shows one document at a time. Supabase Postgres:
grid view per table, SQL joins for reports, its own auth, no built-in
offline, free tier pauses after a week idle so Pro is the realistic tier.
Settled 2026-10-29 (D15): Firestore with rules 1-9.

## 17. Importing the current inventory sheet

The shop already keeps inventory in a workbook, `Unassigned Inventory.xlsx`
(in `samples/`, never committed). It is the day-one seed and the first real
test of the import mapping. Read on 2026-10-29, and again on 2026-11-05 when
the Devices tab grew pull tracking and serials (the 10-29 copy is kept
beside it under a dated name); what it holds:

| Tab | Rows | What it is | Columns |
|---|---|---|---|
| Patch Cables | 171 | Made-up cables by type and attributes; 31 types (power, stereo audio, Cat6 patch, HDMI, fiber, USB, A/V...) | Type, Make, Part Number, Connector 1, Connector 2, Color, Diameter + Unit of Measure (gauge), Amps, Length + Unit of Measure 2, QTY, Area, Shelf, Last Date |
| Splitters | 15 | Coax, RCA, and 3.5 mm splitters | Type, Make, Part Number, Connector 1, Number of Inputs, Connector 2, Number of outputs, QTY, Area, Shelf, Last Date |
| Devices | 54 (47 on 10-29) | Network, surveillance, speakers, control, racks | 16 columns: Type, Make, Part Number, Description, Color, Condition, QTY, Area, Shelf, Count Date, and from 11-05 Pull Date, UPC, Serial/MAC Device Only, Client Pulled For, Pulled For, Note (two headers hold a line break; the importer reads it as a space) |
| Connectors | 9 | XLR and banana | Type, Make, Part Number, Sex, Band, Pin, QTY, Area, Shelf, Last Date |
| Boxed Cable | 53 | Wire boxes by box code | Box, Type, Wire Type, Color, Purchase Date, QTY (feet left), As of Date, Location |
| Carrier OnhandPricing | 33 | Cable type x color grid with three vendor price columns, almost empty | Type, Grade, Color, Length, and one column per vendor |
| Cable Guide | 5 | Cable type and grade list | Type, Grade |

What the sheet taught the plan (changes already made above):

1. **Most cables and connectors have no make or part number** (143 of 171
   patch cables, 6 of 15 splitters, 6 of 9 connectors). A catalog keyed on
   brand + model cannot hold them. Products now have a `kind`, the sheet's
   `type`, and flat attribute fields; the id and display name compose from
   those when brand and model are blank (section 3).
2. **Locations are two-level**: an Area (Storage room, Computer Room
   Shelving Rack, Computer Room Cabinet, Warehouse, Garage) and a Shelf
   (RCA A/V Video, Power cables, HDMI, USB cables, Patch cables, A, B, C).
   Locations now carry `area` and `shelf` with a composed name.
3. **Wire boxes already have codes** (A826, B626, AA, BB: a letter plus, on
   newer boxes, month and year of purchase). The code becomes the
   container's id and label and goes on the QR sticker; new boxes continue
   the scheme. Feet left is the sheet's QTY; the last reading date is As of
   Date; Purchase Date is kept. Fifteen boxes read zero and two say
   "completed": those import as empty. Thirteen boxes have feet left but no
   location: they import with a "confirm location" flag that the Stock view
   shows until someone scans them onto a shelf.
4. **Every row has a count date** (Last Date, Count Date, As of Date). The
   import writes one `adjust` movement per row, dated from that column, by
   "Import", note "Unassigned Inventory.xlsx, tab X row N", and sets
   `lastCountAt`. The audit trail starts from the sheet, not from nothing.
5. **Condition exists on devices** (new, new in box, used) and maps to the
   item condition field; devices with a condition or a cost above the
   threshold become serialized items at import, one per unit of QTY.
6. **The vendor columns** on the pricing tab seed the vendor list in
   Settings. The prices themselves are empty and are not imported.
7. **Zero-quantity rows stay** as products with on-hand 0, so the catalog
   remembers what the shop stocks.

The 2026-11-05 copy (0.7.0) added six Devices columns, and four more lessons:

8. **UPCs arrive on the sheet.** The UPC column is stored as a number
   (810084690598.0); it lands on `product.upc` as text without the ".0",
   the same fix as part numbers. The sheet's value wins when present; an
   empty cell never clears a UPC learned on Scan.
9. **Serials make units.** A Devices row becomes serialized units when any
   of Condition, Serial/MAC, Pull Date, or Pulled For is filled (before
   0.7.0, only Condition). The Serial/MAC cell is read by shape: set aside a
   leading tag in parentheses ("(AV) ") and any colons, dashes, or dots, and
   if 12 hex characters remain it is a MAC, stored normalized in `mac` with
   the cell as typed kept in `importNote`; anything else is a serial, kept
   exactly as typed in `serial`. The unit id comes from the MAC or the
   serial (section 3), so a re-import finds it. Its label is "Product name,
   MAC" or ", SN" and the last 6 characters. A row with a serial or MAC
   and QTY above 1 gives the identifier to one unit and numbers the rest,
   with a warning. A row without one keeps the "Product name #n" counter,
   so units imported on 10-29 keep their ids and labels.
10. **Pull columns are check-outs.** A row with Pull Date or Pulled For
    comes in checked out: `holderName` is Pulled For as typed (no account,
    so no `holderUid`), `holderNote` is the sheet's Note, the client from
    Client Pulled For is found by name or slug or created, and
    `checkedOutAt` is Pull Date, else the row's count date. Each pulled
    unit gets one `checkout` movement by Import with the same date, keyed
    like every import movement, so a re-import never writes it twice; a
    unit Import has checked out once is never checked out by Import again,
    even if the row moves. Note "DNI/Does Not Exist" means the row counts
    nothing: the product stays in the catalog (lesson 7), with no unit,
    stock, or movement, and a warning names the tab and row. On the
    11-05 copy that row reads QTY 1, not 0; the note wins.
11. **A vehicle is a location.** An Area whose last word is Car, Van, or
    Truck ("<name> Car") imports as a location of kind `vehicle`.

The dry run adds: units with serials and with MAC addresses, pulled units
("checked out to N people for N clients", no names), clients to create,
products gaining a UPC, and vehicles. Warnings name the tab and row, never
the value. A write the database already holds is left out of the plan, so
running the same file twice plans 0 writes the second time.

Normalization the importer applies, shown in the preview before anything is
written:

- Trim, collapse spaces, and fold case on Area, Shelf, Type, Color, units
  ("Storage room" and "storage Room" are one shelf; "grey" and "gray" are
  one color; "foot", "Foot", "feet" are `ft`).
- Make aliases from a small table the user confirms in the preview
  ("Ubiquity" and "Unifi" to "Ubiquiti"); unknown makes pass through as
  typed.
- Part numbers that Excel stored as numbers (13 devices, 5 cables) become
  text without the trailing ".0".
- "N/A" and blanks become empty fields, never the string "N/A".
- Length + unit become `length` and `lengthUnit`; Diameter + Unit of Measure
  become `gauge` and `gaugeUnit`.
- Boxed Cable: Type + Wire Type + Color + grade (from the Cable Guide tab
  when the type names one) compose the wire product; one container per row.

The importer lives at More > Import inventory sheet (admin only), built in
0.1.0: drop the .xlsx (SheetJS reads it in the browser), pick the tab-to-kind
mapping (prefilled for these seven tabs), review a dry-run report (products
to create, locations to create, boxes, items, rows skipped and why, the alias
table), then Import. Re-running it on a newer copy of the sheet updates
counts and adds new rows; it never duplicates, because the ids are
deterministic (section 3). The same screen takes a plain CSV with the same
columns for later bulk edits.

Open: D16 (start length per box) and D17 (assigned inventory).

## 18. Simple mode: organize the app around the three jobs (user, 2026-11-05)

After the first test drive on real data the user said Stock, Units, and the
Console are confusing, and that the app has to be simple for three people:
the one doing inventory, the one pulling product for a job, and the one
confirming the product made it to the client. Today the navigation is
organized by data type (Tickets, Week, Scan, Stock, More with Orders,
Tracking, Units, Console, Movements, Clients, Jobs, Labels, Import). The
fix is to organize it by job.

### 18.1 Words

- "Ticket" goes. In warehousing the paper is a **pick list** or **pick
  ticket**; AV and low-voltage integrators say **pull sheet** and talk about
  "pulling for a job"; field-service shops say **kit**. The shop already says
  "pull product for a job", so the app says **Job** for the thing and **Pull
  sheet** for its lines. Ticket number becomes the job number; the proposal
  number stays beside it.
- The three steps a job goes through are verbs the shop uses: **Pull**
  (from the shelf to the bay), **Stage** (sitting in the bay, ready),
  **Deliver** (on site, confirmed). Lines keep the same states; only the
  labels change.
- **Shelf** replaces both Stock and Units: one list of what the shop owns.
  A product with serialized units expands to show each unit (serial, MAC,
  where it is or who has it). "Out with people" is a tab on Shelf, which is
  the old Units > Out list.
- **Office** replaces More + Console: one screen with sections (Orders and
  tracking, Clients, Reports, People, Settings, Labels, Movements, Import,
  Backups, Export, About). Warehouse and tech roles see only the sections
  they can use (Labels, Movements, About).
- **Count** is the inventory job: pick a shelf, see what should be there,
  confirm or correct each line, done. It is new; today counting means
  editing stock by hand.

### 18.2 Home by role

| Role | Home shows | First action |
| --- | --- | --- |
| warehouse | three doors (Count a shelf, Pull for a job, Confirm a delivery) over the jobs list | Pull for a job |
| tech | jobs with product out with me, plus Confirm a delivery | Confirm a delivery |
| admin | the jobs list with progress strips, Office in the tab bar | New job |
| accounting | Office > Reports | Reports |

Every job card carries one progress strip (Pulled 3 of 8, Staged, Delivered)
and one next-action button (Keep pulling, Stage, Confirm delivery), so a
person never has to pick from five row actions.

### 18.3 Options for the user to pick (switcher: simple-preview.html)

- **A. Three doors (recommended).** Home = three big buttons for the three
  jobs, the jobs list under them. Tab bar: Jobs, Scan, Shelf, Office.
  Reason: the three people the user named each see their door first;
  nothing else competes.
- **B. Jobs first.** Home = the jobs list with progress strips and one
  next-action button per card; Count lives under Shelf. Same tab bar.
  Reason: fewer screens; relies on the strip to carry the three steps.
- **C. Scan first.** Home = the camera. A shelf label starts a count, the
  QR on a printed pull sheet opens the job mid-pull, a delivery is confirmed
  from the job. Lists sit behind a search field. Reason: fastest with a
  phone in one hand; worst for the office.

Word choice is a second switch inside the file: Pull sheet / Pick list /
Job order, so the user can read each screen with the word the shop will use.

### 18.4 What does not change

Data model, ids, rules, the importer, the worker, the wall board, Week,
Orders and Tracking (they move under Office), labels and QR codes. This is a
navigation and wording release, plus the new Count flow.

### 18.5 Decided (user, 2026-11-05: "lets try it")

- D18 Option A, Three doors. The user's own fallback idea was "a landing
  page with a few buttons with colors that state job functions", which is
  A, so the doors carry three distinct colors by job (Count, Pull, Deliver)
  taken from the existing status colors, and each job's screens wear the
  same color as a thin band so the color means the same thing everywhere.
- D19 The word is Pull sheet; the thing is a Job.
- D20 No blind count in the first version; the expected number shows faint.
- Build: 0.8.0 on Opus after the user has seen simple-preview.html.

### 18.6 Wall board as a grid (user, 2026-11-05)

The user does not want the TV cycling one job at a time. The board becomes
a **grid of six job cards, three across and two down**, and rotates only
when there are more than six jobs to show (then page by page, at the saved
rotation interval, with a page dot row at the bottom). Fewer than six: the
cards grow to fill the screen; one job fills the whole screen as today.

Each card: client and job name, job number, bay, the progress strip
(Pulled 3 of 8, Staged, Delivered) with the Pull door color as its band,
then the lines still to pull grouped by shelf in pick order, pulled lines
greyed, on-order amber, and "+N more lines" when the card runs out of room.
Pinned jobs come first, then open jobs by install date. Legible at three
meters: card title 32 px, lines 24 px, nothing under 22 px. `?board=1` and
`?demo=1&board=1` and the `mode=` switch keep working.

### 18.7 Audit, and the pick-up step (user, 2026-11-05, during the 0.8.0 build)

- **Audit** replaces Count everywhere: the door says **Audit a shelf**
  (verb and object, like the other doors), the screen and the Office
  section say Audit, the location field says "Last audited". The movement
  note says "Audit". Nothing else about the flow changes.
- **Pick up** is a missing step. Today "Deliver to site" does two things at
  once: the tech takes the staged product out of the bay, and it is
  confirmed at the client. The shop wants them apart, because product sits
  in a van between the two and someone should be on the hook for it. The
  four steps of a job are now **Pull, Stage, Pick up, Deliver**:
  - Line state `picked_up` sits between `staged` and `delivered`, with
    `pickedUpAt`, `pickedUpBy`, `pickedUpByName` on the line and on the job
    (`TK_STATUS` gains `picked_up`, label "Picked up"). Serialized units on
    those lines are checked out to that person at pick-up (the `checkout`
    movement that deliver writes today moves here); deliver then marks
    them installed as it does on close today, or leaves them checked out
    until the job closes, whichever the current deliver code does.
  - A new door **Pick up from staging** ("Take a job's staged product into
    your van; it is yours until it is delivered") for tech and warehouse.
    It lists jobs with staged lines; on a job, tick the lines you are
    taking (all by default), **Pick up** writes one `pickup` movement per
    line (type added to the movement list and the data dictionary) and the
    unit check-outs.
  - **Confirm a delivery** lists jobs with picked-up lines first, then jobs
    with staged lines (the warehouse delivering straight from the bay),
    and confirms either.
  - **Out with me** (tech home) shows picked-up lines by job as well as
    units, since that is what sits in the van.
  - Progress strips and the TV board cards read Pulled, Staged, Picked up,
    Delivered. The board greys picked-up lines like pulled ones and labels
    them "In the van".
- Door colors: Audit blue, Pull amber, Pick up the dark slate of the app's
  text color (white on it), Deliver green. Red stays for Short only.
- Door order (user, 2026-11-05): most used on top. Warehouse Home: **Pick
  up from staging**, **Confirm a delivery**, **Pull for a job**, **Audit a
  shelf** last. Tech Home: Pick up, Confirm a delivery. The band colors and
  the order of steps in the progress strip do not change.

## 19. Ideas from Sortly and Zoho Inventory (user, 2026-11-09; not scheduled)

The user shared Sortly (sortly.com/features) and Zoho Inventory screens as
reference. Nothing here is scheduled; the owner's test drive comes first.
Ranked by fit:

1. **Counts on the doors (Zoho's dashboard counters).** Zoho's home is four
   counters: To be packed, To be shipped, To be delivered, To be invoiced.
   That is Loadout's job steps. Each door on Home shows its count: "Pick up
   from staging, 3 jobs waiting", "Confirm a delivery, 2 in vans", "Pull
   for a job, 4 open", "Audit a shelf, 5 shelves over 60 days". Small
   build, strong payoff: a person sees whether there is work behind a door
   before tapping it. Built in 0.8.2 (the count is the length of the list
   behind the door; zero reads grey, such as "Nothing staged").
2. **Chain scanning (Sortly's Quick Action).** Scan a location label, then
   scan items, and each item moves there; a sticky card at the bottom shows
   the target. Loadout has location labels and unit QR codes already, so
   Scan gains a "Move to" mode: first scan sets the destination, following
   scans move units or boxes with one `move` movement each. Also the fast
   way to audit a shelf of serialized units (scan each, the rest are "not
   here"). Medium build.
3. **Admin summary on Home (Sortly's dashboard).** One strip above the jobs
   list for admin and accounting: on hand value (when costs are on), low
   stock count, units out with people, jobs in vans, plus the last five
   movements. Everything exists in Reports and Movements; this is a
   digest. Small build.
4. **Location tree on the desktop (Sortly's folder sidebar).** Shelf >
   Locations on a wide screen as an area > shelf tree on the left with the
   products of the chosen shelf on the right. Loadout has flat area+shelf
   locations, so the tree is a view, not a model change. Medium build.
5. **Label preview in search results (Sortly).** A search hit shows the
   label as it prints (name, QR). Loadout's Labels section prints sheets;
   a per-row "Print this label" from Shelf is the useful half. Small.

Not borrowing: photos as the first column (the shop's catalog has few
photos; the name and part number carry the row), tags (kind, type and
attributes already do this), prices on every row (costs are off per D7
until the owner wants them), folders as the data model (locations and
jobs stay flat per section 16), and the red accent (the door colors and
Ledger tokens stay).

## 20. Review of 0.8.2 by role, and release 0.9.0 (2026-11-11)

The user asked what else the design needs. I walked the demo as warehouse,
tech and admin on a phone and read the code behind each door. The doors are
simple; what sits behind two of them is not, and two jobs the shop does
every week have no door at all.

### 20.1 Findings

1. **The Pull door leads to the office page.** Pick up and Confirm a
   delivery each open a focused screen (the lines, a tick each, one button).
   Pull opens the full job page: nine header buttons, six info blocks, a
   five-tile summary, a four-chip summary, five numbers per line, the
   timeline, the Portal note. That page is right for the office and wrong
   for the person with a box in one hand. This is the confusion the user
   named after the first test drive, one level down.
2. **Product in a van has no way back.** Pick up takes product out of the
   bay onto a person. If the job is postponed or a line is not needed, the
   only exits are Deliver and the "Left in the van" note. Close job returns
   or writes off what is left in the bay and ignores what is in a van.
   Inventory would drift on the first postponed job.
3. **Receiving has no door.** Receiving a shipment is the first SOP and the
   only way stock gets in, and it sits at Office > Orders and tracking >
   Tracking, behind a purchase-order table.
4. **"Delivery" means two things.** The door says Confirm a delivery (to the
   client); the carrier status says "Delivered, not received" (to the shop).
5. **The progress line reads zeros.** "Pulled 2 of 9, Staged 2, Picked up 0,
   Delivered 0" makes a person read four numbers to learn one.
6. **The Pull count mixes two things.** Jobs with something to pull now and
   jobs only waiting on orders count the same.
7. **The printed pull sheet has no QR.** Paper on a clipboard is how a pull
   starts; the phone should open that job from the paper.
8. Carried: shipment Receive does not ask for serial or MAC; the data
   dictionary lacks `loadout_settings/worker`; the tech rules from 0.8.0
   were never run in the emulator.

### 20.2 Decisions (Fable, for 0.9.0)

- **Pull gets its own focused screen**, `#pull/<jobId>`, the same shape as
  Pick up and Deliver: client, job, bay; the progress line; lines grouped by
  **where to pull from, in pick order** (the TV board's order), not by the
  client's room; each line is the product, the quantity, and one button
  ("Pull 4"). A line the shelf cannot cover sits in a quiet "Waiting on
  orders" group with its PO status and no button. Pulled lines drop to a
  ticked "In the bay" group. "Open the job" goes to the full page, which
  stays as it is for the office. Every "Keep pulling" goes here.
- **Bring back.** Out with me and the Deliver screen gain "Bring back to
  the shop": tick the lines, pick where they go (the job's bay by default,
  or a shelf), and they leave the person's name. Close job lists what is
  still in a van beside what is in the bay and will not close until each is
  delivered, brought back, or written off.
- **Receive a shipment** becomes a door for warehouse and admin, fourth,
  above Audit: "2 arrived, 3 on the way". Its screen lists arrived
  shipments first, then in transit; Receive asks where it goes (the job's
  bay when the line belongs to a job) and, for a serialized product, the
  serial or MAC of each unit.
- **One word, one meaning.** A carrier drop at the shop is **Arrived**:
  "Arrived, not received". Deliver and Delivered mean the client's site
  everywhere.
- **Progress line names only what is non-zero**: "Pulled 2 of 9, Staged 2";
  "Delivered 2 of 2" when a job is done. The bar keeps all four segments.
- **Pull door and list split**: "3 jobs to pull, 2 waiting on orders"; the
  list shows pullable jobs first and the waiting ones under a quiet heading.
  A job with nothing pulled says "Start pulling".
- **QR on the printed pull sheet** (`loadout:job:<id>`): Scan opens that
  job's Pull screen.
- Carried items 8 are done in the same release; the rules for tech pick-up,
  delivery and bring-back get an emulator run.

Not in 0.9.0: chain scanning, the admin summary strip, the desktop location
tree (section 19 items 2 to 4), and any change to sign-in, which waits on
the user's iPhone home-screen test.

**Built in 0.9.0 (2026-11-11), with these notes:**

- Pull screen: built as decided. A line's share per shelf follows Pull
  everything in stock (the product's own shelf first, then the most stock),
  and two lines of one product share a shelf's count. Groups sort with the
  board's pick order, now one shared function (`pickOrder`). Non-catalog
  lines sit under Waiting on orders. Waiting cards on the Pull list say
  "See what is waiting". Pull list card headers also open the Pull screen.
- Bring back: built, with one narrowing. A **tech brings back to the job's
  bay only**; the shelf choice is warehouse and admin. The rules let a tech
  raise a count only in a location of kind `bay`, so "a tech cannot write
  stock on a shelf" stays provable. Serialized units in a van are taken as
  the line's checked-out units less those already delivered (units stay
  checked out until close, so the app cannot tell which unit was delivered).
  Close job: warehouse sees the block sentence and a disabled Close job;
  admin gets Not yet / Write off radios.
- Receive door: the colour is the neutral pill grey `--m-pilltext` (#4f5a68;
  white 7.01:1, the quiet grey 5.65:1). There is no teal token, and the
  only purple is the FedEx carrier chip, which would read as FedEx. The
  serial and MAC fields are optional, as on Shelf; more lines than units
  is refused. Only boxes coming to the office are listed (a site box is
  never received).
- Arrived: the job-site Mark delivered is also Mark arrived (a carrier drop
  at the site), and the site pill reads "Arrived at the site", so no carrier
  status uses Delivered. "Out for delivery" stays: it is the carrier's own
  status word.
- Progress line order: Pulled N of M, then Delivered, Picked up, Staged,
  furthest along first, matching "Pulled 3 of 3, Picked up 2, Staged 1".
- Emulator: Pick up, Confirm a delivery, and Bring back ran as the exact
  batches the demo app wrote, 14 of 14 checks passed. The 0.7.0 unit
  check-in fields were not part of the run.

### 20.3 The wall board on a phone (owner, 2026-11-11, built in 0.9.0)

The board was built for a 16:9 TV: a 3 by 2 grid, 32 px titles, paging. On a
phone it is unreadable. On a narrow screen (under 760 px wide, or a coarse
pointer in portrait) it switches to a phone layout:

- One column of job cards, full width, scrolling like a page: no paging,
  rotation bar, page dots, auto-scroll, or burn-in shift; every line of
  every job (no "+N more lines").
- Phone type: card title 18 px, lines 16 px, nothing under 14 px. Same
  themes (dark and light) as the TV, the progress line and the amber band
  on each card, lines grouped by shelf in pick order, picked-up lines grey
  as "In the van", on-order amber.
- Order: the board's own list (pinned jobs first, then by install date in
  Every open job mode).
- A slim sticky header: "Board", the mode name, and Live or "Not live since
  8:14 AM" (the red TV strip does not show), with safe-area insets top and
  bottom.
- Read-only. A signed-in role other than Board gets one "Open in Loadout"
  link per card: `#pull/<id>`, or `#job/<id>` for a role that does not pull.
- The TV layout is unchanged at 760 px and wider; a resize or rotation
  switches layout. `?board=1`, `?demo=1&board=1`, and `&mode=` keep working;
  `&layout=tv|phone` forces either, in the demo and in the real app.

Built in 0.9.0: checked at 360, 375, and 412 wide (no horizontal scroll, all
seven demo jobs reachable, smallest text 14 px, dark and light), and at
1600 by 900 (3 by 2 grid, page 1 of 2, rotation bar on).

## 21. Shelf filters (0.9.1) and product photos from a UPC (idea)

### 21.1 Shelf filters (user, 2026-11-11; build as 0.9.1)

Shelf has tabs, a Consumables toggle and search, and no way to narrow by
what a product is. With 268 products the list needs it.

- Four filters, each "All" by default: **Category** (the product's own
  free-text `category`, such as Network, Audio, Cable, Wire; compared
  without regard to case or extra spaces and shown in the spelling most
  products use; a product with an empty category falls under its kind's
  plain label: Devices, Patch cables, Splitters, Connectors, Wire, Other.
  `kind` itself is internal), **Type** (the sheet's Type values, narrowed to
  the chosen category), **Brand** (compared the same case-blind way),
  **Location**. Consumables only moves in beside them as a fifth
  toggle. Every option shows its count and only values that exist appear.
- Desktop: the filters sit in one row at the top of Shelf, above the table.
  Phone: one **Filter** button beside search that opens the app's bottom
  sheet; it reads "Filter, 2" when two are on.
- Active filters show as chips under the search field, each removable, with
  "Clear filters" at the end. Filters combine with the tab and the search.
- They apply to All and Low. Out with people and Locations keep their own
  lists.
- Filters last for the session and reset on reload; a filter that silently
  survives a week hides products from the person looking for them.
- Empty result: "No products match these filters." with Clear filters.

Built in 0.9.1: the row of selects shows when the Shelf card is wider than
720 px, the Filter button below that; option counts are worked out with the
other filters applied, so every count equals the rows it shows; Location
means stock there (counted rows, open boxes, units in stock or staged), or
the default location for a product with nothing on hand. Consumables only
is a session filter too and left the address.

### 21.2 Product photos from a UPC (not scheduled; findings 2026-11-11)

Today a photo is taken or picked by a person on the product's panel and
stored in the project's Storage bucket. Nothing looks a photo up.

Tested: the free UPCitemdb lookup (100 lookups a day, no key) returned the
right product and two retailer photos for a real networking UPC from the
shop's sheet, and the wrong product for a well-known sample barcode. So it
finds name-brand devices and cannot be trusted blind. A browser cannot call
it (it only allows its own site), so the lookup has to go through
loadout-worker.

Limits: only products that carry a UPC can be looked up (a handful today;
the 143 patch cables with no make or part number never will), the photos
are retailer images linked from other sites (copy the chosen one into
Storage, never hotlink), and a match must be confirmed by a person.

Shape if built: on a product with a UPC and no photo, a **Find a photo**
button (admin and warehouse) asks the worker, shows the name it found and
up to four photos, and the person picks one or none; the worker copies the
pick into Storage. A bulk "Find photos for N products" on Office runs the
same thing as a review queue. For everything without a UPC: the phone
camera as today, plus a plain drawn icon per category so rows are not
blank.

### 21.3 History as a vertical timeline (user, 2026-11-11; build in 0.9.1)

"Show history" on a product, unit or location, the Timeline on a job and a
PO, and "Last movements" all draw the same four-column text rows (when,
who, type, what). The user wants it to read as a timeline.

- One shared component, so every history looks the same: a vertical rail
  down the left with a dot per event; events grouped under day headings
  (Today, Yesterday, then the date) with newest first.
- Each event: the time, the verb as its heading (Pulled, Staged, Picked up,
  Delivered, Brought back, Received, Arrived, Audited, Corrected, Cut,
  Reading, Checked out, Checked in, Moved, Written off, Edited), one plain
  sentence of what happened (product, from where to where, for which job),
  and who did it. The quantity sits at the right as a signed number for
  counted stock ("-4", "+100", "-180 ft") and is absent for edits.
- The dot's color is the movement family, using the colors the type labels
  already have: into the shop green, moving toward a job blue, corrections
  amber, write-offs red, edits grey. Color is never the only signal: the
  verb heading carries the meaning.
- A unit's history also shows where it is now as the first, open-ended
  entry ("Now: with Tech, job 1058, since Nov 9" or "Now: Warehouse").
- Long histories show the latest 40 with "Show older" (20 more a tap).
- Phone: time and who drop under the sentence; nothing scrolls sideways.
  Print keeps the rail as a thin line.

Built in 0.9.1: `timelineHTML` and the `.tl` styles, so all five callers
changed at once; `MV_VERB` sits beside `MV_LABEL`, which tables and exports
keep. Families: receive, check in, return, Brought back, and Audited green;
pull, stage, pick up, deliver, check out, and move blue; reading, cut, and
adjust (Corrected) amber; write-off red; edit and note grey. A move and an
arrival show a plain number, since they change where stock is, not how
much. The product, unit, and location history keeps every row it reads
(it stopped at 25), and the PO Timeline every row (it stopped at 30); Last
movements on the Scan card stays at five.

### 21.4 Photo from a UPC, decided (user, 2026-11-11): build as worker 0.3.0 + app 0.10.0

The user's shape replaces the "Find a photo" idea in 21.2: **the moment a
UPC goes onto a product, look the photo up and ask.**

- **When it asks.** Right after a UPC is saved on a product: Scan's "Set
  UPC" and "Link to a product", the UPC field on the product panel, and New
  product. Products that already carry a UPC get a "Find a photo" button on
  their panel, and Office > Import shows "Review photos for N products"
  after an import adds UPCs. Never automatic, never silent.
- **What it shows** (one sheet, "Photo for this UPC"): the name and brand
  the lookup found, set beside the product's own name; a plain warning when
  they do not share a brand or model word ("The lookup calls this ...;
  check that it is the same product."); up to four photos to choose from.
  - No photo on the product yet: **Use this photo** / **None of these**.
  - A photo already there: the current photo beside the found one, **Keep
    the current photo** / **Replace it with this one**.
  - Nothing found, or the lookup is unreachable: one line saying so and
    Close; the UPC is saved either way.
- **What it stores.** The chosen photo goes through the app's existing
  upload (resized, into the project's Storage, same rules as a camera
  photo), never linked from the retailer. The product records
  `photoSource: "upc"`, and `upcLookupAt` / `upcLookupResult` (used, none,
  kept, not_found) so the same UPC is not asked twice; the panel's button
  can ask again.
- **How it is fetched.** A browser cannot call the lookup service, so
  loadout-worker gains two signed-in endpoints: `GET /upc/lookup?upc=`
  (name, brand, model, photo count) and `GET /upc/photo?upc=&i=` (the photo
  bytes, images only, size-capped), both requiring a Firebase sign-in whose
  roster role is admin or warehouse, both answering only to the app's own
  address. The worker fetches a photo only from the list that UPC's lookup
  returned, so it cannot be used to fetch arbitrary addresses.
- **Limits to say plainly in the app.** The free lookup allows 100 a day
  and is shared with other users of the hosting network, so "Lookup is busy,
  try again later" is a normal state; it knows name-brand boxed products
  and little else; photos are retailer product shots, for this internal
  tool only.
- Demo mode answers from fixtures with drawn placeholder pictures marked
  Demo and makes no network call.

Built in 0.10.0: `openUpcPhoto` (one sheet, states looking, found, not found,
busy, unreachable, offline, not allowed), `offerUpcPhoto` called from
`doSaveProduct` whenever a UPC is newly saved (so Set UPC, Link, the panel
field, New product, and Edit product all ask), Find a photo on the panel of
any product with a UPC, and Review photos for N products in the import done
box with Skip the rest. Photos come through `fetch()` with the ID token and
show from blob URLs revoked on close; a chosen one goes through `doSetPhoto`
(same 1200 px JPEG, same path, same Storage rules), which now also writes
`photoSource` (`camera` or `upc`). One field beyond this section:
`upcLookupUpc`, the UPC an answer was about, because "the same UPC" cannot
be told otherwise. The mismatch test compares the product's brand and model
words (its name's when it has neither) of four or more characters with the
lookup's title, brand, and model. Rules unchanged: admin and warehouse
already write any product field. Not done here: the plain drawn icon per
category from 21.2, and any bulk lookup outside the import queue.

## 22. New job, made plain (user, 2026-11-11; build in 0.10.0)

The user: "New job, import a Portal CSV" confuses employees, most of all
the ones with no Portal access. Today the sheet opens on two tabs, "Import
a Portal CSV" (the default) and "Build by hand", and the import tab shows a
column-mapping table before anything else. It assumes the person knows what
Portal is, what a CSV is, and where to get one.

### 22.1 Decisions

- **Say what a job is, once, at the top:** "A job is the list of product
  one client's install needs. Loadout uses it to show what to pull, what to
  order, and what was delivered."
- **Two plain choices instead of two jargon tabs**, each a large card with
  a sentence:
  1. **Make the list yourself.** "Pick products from the shelf list and
     type how many. For service calls and small jobs." First and
     preselected for the warehouse role.
  2. **Use a proposal file.** "The office downloads this from Portal when a
     client accepts a proposal. If someone sent you a file ending in .csv,
     choose this." First for admin. Under it, for people without Portal:
     "No file? Ask the office to send the proposal file, or make the list
     yourself." A "Where the file comes from" disclosure holds the three
     Portal steps for the office.
  The word CSV appears only as "(.csv)" after "proposal file". Buttons and
  empty states say "New job", never "Import a Portal CSV".
- **Make the list yourself, in three short steps:**
  1. *Who it is for*: client (pick one or type a new name), job name with
     an example ("Service call, lobby TV"), install date and bay, both
     optional.
  2. *The list*: one search field over the shelf list, a Scan button beside
     it, tap a product to add it, a minus/plus stepper for the quantity
     (feet for wire). Each added line shows what is on the shelf ("12 on
     the shelf" / "Only 2 on the shelf, 4 will be short"). "Not on the
     list? Type it" adds a note line. Rooms are optional: "Group by room"
     reveals the area field, hidden by default.
  3. *Check and create*: the list with its totals in one sentence ("7 lines:
     5 on the shelf, 2 to order"), **Create job**, which lands on the job's
     Pull screen for people who can pull.
- **Use a proposal file, without the mapping wall:** choose or drop the
  file, then "Here is what the file says": client, job, and the lines in
  plain words, each marked *On the shelf list*, *New to Loadout (will be
  added)*, or *Kept as a note (no brand or model)*. The column table shows
  only when Loadout could not find the columns it needs; otherwise it sits
  closed under "Something look wrong? Fix the columns". Skipped rows sit
  closed under a count. Pasting text stays, under "Paste the text instead".
- **Admin only, one line:** when the Portal connection is on, "Accepted
  proposals arrive here on their own; look for jobs marked To review."
- Nothing about what gets written changes: same ids, same line fields, same
  saved column map, same re-import behavior, Add lines to an existing job
  uses the same two choices.

Built in 0.10.0: the sheet rebuilt around the same `I` state and
`createTicket()`; a picked product carries its id into `handLines()`, which
otherwise matches typed text as before, so a demo write for the same input
names the same collections, ids, and fields as 0.9.1. Choices made in the
build: the stepper moves an each product by 1 and wire by 50 ft; the hand
path asks no proposal number (a made-up one, as 0.9.1 with the field blank)
and no address; the file path asks for both; a client with no open jobs
goes straight to a typed job name. Create job lands on `#pull/<id>` for
warehouse and admin and `#job/<id>` otherwise; an update to an existing job
stays on the job page. The "Accepted proposals arrive here" line shows for
the admin when the Portal tier is t1 or t2. Scan opens a small scanner sheet
over New job (camera where there is one, a typed code always), not the Scan
tab. The sheet asks before X, Cancel, Escape, or the handle throw typed work
away (a guard on `closeModal`).

### 22.2 The last tab's name by role (user, 2026-11-11; build in 0.10.0)

The user asked whether Office should be called Settings, or whether it is
an admin view. It is neither: every role has the tab and sees its own
sections, and Settings is one section inside it. Decided: the tab, its
screen heading, its crumbs and every message that names it read **More**
for the tech role (Labels, Movements, This phone, About) and **Office**
for admin, warehouse and accounting. One helper returns the word for the
signed-in role so no string hard-codes it; hashes stay `#office/...` for
everyone. The storyboard says "Office (More for techs)" once and uses
Office after that.

Built in 0.10.0: `officeWord()` beside the account block code; the nav and
tab bar labels are `data-ow` spans it fills, and the Office screen heading,
crumbs, Back to, the Orders and tracking crumb, the Labels toasts, the
reprint hint on Scan, the This phone strings, and the Movements report hint
use it. The sign-in screen names no tab ("This phone, under the last tab"),
since no role is known there. Still saying Office on purpose: the ship-to
choice and Tracking's Office column (the place, not the tab), and the
admin-only explanations (People's role tooltip, Settings' Show costs, the
data dictionary's notes on admin sections).

## 23. A report for one job (user, 2026-11-11; build in 0.10.0)

The user asked whether Reports can show all the product for one proposal or
job. Not today. Delivered has a "By client and job" view, but it lists only
what was delivered inside the date range. The full picture of a job lives
on the job page, which accounting cannot open and which does not export.

**Job report**, a new report beside Delivered:

- Pick the job by client, job name, job number or proposal number (one
  search field; the latest twenty jobs listed under it). A job page gains
  "Open as a report" for admin and accounting.
- One row per pull sheet line: room, product, brand and model, needed,
  pulled, staged, picked up, delivered, brought back, still to order, the
  PO and its status, and with costs on the unit cost and the line total.
  Serialized units list under their line with serial or MAC and where each
  is now. Wire shows feet and the boxes it was cut from.
- A header block: client, job, proposal number, bay, install date, status,
  who pulled, picked up and delivered, with dates. A totals row. With costs
  on: product value needed, delivered, and still out.
- Views: Every line (default), Only what is not delivered yet, Only what
  was ordered. Sort, Columns, CSV and XLSX export, and Print, like every
  other report. No date range: a job is whole.
- Open to admin and accounting, like the rest of Reports.

Built in 0.10.0: `REPORTS` gains `job` beside Delivered, drawn by
`jobReportHTML` in the same frame without the date range. Pulled is the
line's `qtyStaged` (everything taken off a shelf or a PO for it), Staged
is what is in the bay now, Picked up the larger of picked up and
delivered, Brought back the sum of the line's "Brought back" moves, Still
to order `uncoveredFor()`. Unit cost is the PO line's when there is one,
else the product's last cost. Units and box cuts are sub-rows (a
`subRows` option on `tableHTML`, plus a `foot` totals row); a cut written
without its line id goes to the job's line for the same product. The job
search remembers the last job for the session (sessionStorage). Rules:
lines and units are read by every role on the domain, accounting
included, so nothing changed.

## 24. Who is signed in, in the header (user, 2026-11-11; build in 0.10.0)

Today the footer says "Signed in as <email>, Role: Admin" and the header
has the sync pill and a Sign out button. The user wants the role up top by
the name, under the sync pill, and out of the footer.

- **Header, right side, one account block**: the sync pill on the first
  line with the person's name beside it; the role on the second line under
  them, in the muted text color ("Admin", "Warehouse", "Tech",
  "Accounting"). The whole block is one button that opens a small Account
  sheet: name, email, role with one sentence on what the role can do, and
  **Sign out**. The bare Sign out button leaves the header, so a stray tap
  cannot sign a person out mid-pull.
- **Phone**: the pill, with the role under it; the name lives in the
  Account sheet. The block is a 44 px target and the header keeps its
  48 px shrinking behavior. Nothing wraps or pushes the logo.
- **Footer**: version only. The "Signed in as" and "Role" lines go.
- Demo mode shows the demo role there the same way; the board has no
  header and is unchanged.
- **The mark goes Home** (owner, 2026-11-11, added during the build): the
  Loadout mark and name at the top left are one real link, `<a href="#home">`
  with `aria-label="Loadout, go to Home"`, 44 px tall on the phone, with the
  focus ring. From any screen it lands on `#home` (accounting on Office,
  Reports and the board role on the board, as `#home` already does); on
  Home it scrolls to the top. A relative hash, so the demo keeps its query
  string. It does not change the header's height or push the account block.

Built in 0.10.0: `#acctBtn` holds the sync pill, the name, and the role;
`openAccount()` is the sheet (the role's sentence comes from `ROLE_WHAT`),
and Sign out (Leave the demo in demo mode) is its confirm button. The
footer keeps only the version; its sync text went with the rest, since the
pill above says the same. Demo shows "Demo, Warehouse" under the pill.
The mark is `#brandHome`; a click while already on `#home` (no hashchange)
scrolls to the top. Measured: 61 px header and 48 px shrunk at 360, 375,
and 456 px for all four roles, the same as 0.9.1; on a desktop the header
is 61 px, 3 px taller than 0.9.1's 58 px (the 44 px account block and mark).

## 25. Brand and category as pick lists (user, 2026-11-11; build as 0.11.0)

Brand and category are free-text fields today, so the same brand can be
saved three ways and a filter shows it three times. The user wants drop-down
choices on add and edit, matched without regard to case, new values added
as people go if they are an admin, and stored with correct capitals.

- **Pick or type.** On New product and the product panel, Brand and
  Category are comboboxes: typing narrows the list of values already in
  use (each with its product count); picking one saves that value's stored
  spelling. Matching ignores case and extra spaces, so "sonos", "SONOS" and
  " Sonos " all land on "Sonos". Type keeps its text field with the same
  suggestions, narrowed to the chosen category.
- **New values, admin only.** When nothing matches, an admin sees "Add
  'middle atlantic' as a new brand". It opens a small confirm with the name
  already formatted and editable: "Save as: Middle Atlantic". Other roles
  see "Not on the list. Ask an admin to add it." and cannot save a new
  value; they can leave the field empty.
- **Capitals.** A word typed all lower case, or all upper case and longer
  than four letters, gets a capital first letter and lower case after
  ("UBIQUITI" becomes "Ubiquiti"). A word with capitals inside it or four
  letters or fewer in upper case is kept as typed ("QSC", "URC", "iPort",
  "HDMI"). Small joining words (of, and, the) stay lower case inside a
  name. The admin sees the result before saving and can correct it.
- **One list, used everywhere.** The same lists feed the Shelf filters, the
  Stock report's By category view, the inventory importer and the proposal
  file reader, so a file that says "SONOS" lands on "Sonos". The importer's
  saved make aliases keep working and feed the brand list.
- **Tidy what is there.** Office > Settings gains "Brands and categories":
  both lists with counts, **Rename** (rewrites every product that carries
  the value, in batches, with one movement-style note in the history), and
  **Merge** one entry into another. Entries that differ only by case or
  spacing are flagged at the top as "Probably the same".
- `kind` stays internal and unchanged. Product ids do not change when a
  brand is renamed; the readable name is rebuilt.

**Built in 0.11.0** (2026-11-11, not committed). Everything above, with these
choices and notes:

- An admin who types a new value and presses Save (without choosing Add from
  the list) gets the same confirm; Cancel leaves the field refused with
  "Not on the list yet. Add it, pick one from the list, or clear the field."
- The confirm's hint reads "Fix the capitals if this is not how the maker
  writes it." for a brand and "Fix the capitals if this is not how it should
  read." for a category, since a category has no maker.
- A lower-case word with a digit ("c2g") becomes "C2g"; a short upper-case
  word with a digit ("C2G") stays. The admin corrects the rest in the confirm.
- Brands and categories is its own address (`#office/lists`), linked from a
  section on Settings, with no card on Office. "Probably the same" lists a
  value saved more than one way that differs only by case or spacing (one
  list entry already, since the lists key on `normKey`); "Look alike" groups
  entries that match once punctuation, spaces, and a trailing s are dropped.
- Rename and Merge rewrite `name` only when it was built from the brand
  (rebuilt) or carries the old spelling (swapped in place); a category is not
  part of the name. Stock rows, units, and lines keep the product name they
  were written with, as everywhere else (names are snapshots).
- The inventory importer starts a new make tidied in the alias table (the
  Becomes box is where the admin corrects it) and adds new makes to the
  brand list. New categories from an import are not added to the lists
  document; they are on the list because a product carries them.
- Not done: nothing in this section is left out. A failed batch part way
  through a run was checked by reading the code only; the demo refuses every
  write, so it cannot fail half way.

## 26. A delivery animation (user idea, 2026-11-11; NOT scheduled, awaiting a choice)

The user asked for a "3D Grand Theft Auto type" animation when product is
delivered, cheaply, with an estimate first. Token figures are from this
project's own builds (0.8.2 door counts: about 200k Opus tokens; worker
0.3.0: about 140k; 0.9.0: about 625k). Fable's share is the brief and one
review, about 15k to 25k each time.

| Option | What it is | Opus tokens | Risk |
| --- | --- | --- | --- |
| A. Top-down drive | A small top-down city block drawn in canvas, the van drives from the shop to a house, a box drops, a banner reads "Delivered" with the job. About 3 seconds. No library. This is the look of the first two GTA games. | 80k to 150k | Low |
| B. Low-poly 3D | A real 3D scene (three.js): van, road, house, camera swing, box drop, banner. | 250k to 400k | Medium: a library to load and cache offline, slow phones, hard to check without screenshots |
| C. CSS 3D card | The banner alone, tilted and stamped, no scene. | 40k to 70k | Lowest, least fun |

Rules for any of them: an homage, not a copy (own wording, own font, no
game logos or sounds); plays once when a delivery is confirmed and can be
tapped away; off under reduced motion; a switch in This phone / Account to
turn it off; never blocks the next tap; nothing on the TV board. Built
first as a stand-alone preview file so it can be judged before it goes in
the app. Recommended: A.

### 26.1 Direction from the user (2026-11-11)

Leaning to **B, low-poly 3D**. The van is charcoal grey. Both marks appear
in the scene: the Umbrella Automation wordmark on the van's side (two
lines sharing a left edge, never centered, per the brand guide), and the
Loadout hard-case mark on the box that gets dropped and on the closing
banner. Estimate with the marks: 280k to 450k Opus tokens, one revision
round adds 100k to 150k. In plan terms, measured on 2026-11-11 (about 1.1M
Opus tokens of builds plus Fable's own work used 59% of a 5-hour window and
8% of the week): roughly 15 to 25% of one 5-hour window and 2 to 3.5% of
the week. Still awaiting a go-ahead. Build as `delivery-preview.html`
first; in the app the 3D library loads only when the animation plays and
falls back to the banner alone when offline or on a slow phone.

### 26.2 The opening shot: the shop, from a high angle (user, 2026-11-11)

The user wants the scene to open on the company's own office from a high
angle, with the van leaving from it. Fable looked at the aerial view the
user linked and describes the place for the modeler below. The scene is
drawn from scratch as low-poly shapes; no map imagery, photo, address,
street name or coordinate goes into the file or the repo (it is public).

- **The building.** The south end unit of a long single-story strip of
  shops. Flat roofs with a low parapet: the strip's roof is off-white, the
  end unit's is a darker tan-brown, so it reads as "ours". A few roof units
  (small grey boxes). The front faces east: brick, a band of storefront
  glass, a door. The Umbrella Automation wordmark sits on a sign band over
  the door (two lines sharing a left edge).
- **The lot.** A paved lot along the whole front, one row of stalls nosed
  in to the building and a second row along the road, a grass strip with a
  curb between the lot and the road. A drive aisle runs along the south
  wall of the building to a second lot behind. A handful of parked cars as
  plain colored blocks.
- **The road.** A wide north-south road east of the lot: two lanes each
  way and a center turn lane, with a thick tree line on the far side. A
  smaller cross street to the south, past a separate small building with a
  white roof.
- **The shot.** Camera starts high to the south-east looking down at about
  40 degrees (the angle of the user's link), the charcoal van backs out of
  a stall by the door, pulls to the lot's exit and turns onto the road;
  the camera swings down behind it as it drives off, cut to the house, the
  box with the Loadout mark drops at the door, the banner lands.
- **Estimate with the office scene:** 330k to 550k Opus tokens, about 18
  to 30% of one 5-hour window and 2.5 to 4% of the week; a revision round
  adds 5 to 8% of a window. Length grows to about 5 seconds, still
  skippable with a tap.

### 26.3 Feedback on preview 0.1.1, and version 0.2.0 (user, 2026-11-11)

The user watched 0.1.1 and wants four changes.

1. **The box is carried, not thrown.** Two employees in charcoal grey
   polos and blue jeans take it out of the back of the van together, carry
   it up the walk, and set it down at the door.
2. **No green on the banner.**
3. **The word.** "Delivered" may not be right; the user floated "Product
   Reached Project" and is unsure. The preview gets a wording switch so it
   can be read in place: **Product on site** (Fable's pick: three short
   words, says where the product is), **Delivery complete**, and **Product
   reached project** (the user's). And a color switch: **Brand** (white
   lettering on a charcoal band with the company blue as the rule and the
   mark, matching the van and the polos) and **Gold** (warm gold lettering
   with a dark outline on a dark translucent band). The user picks; the
   app ships one.
4. **More 3D, in the direction of GTA V.** Honest scope: a browser scene
   built from code will not look like a AAA game with artist-made models;
   it can look like a polished 3D game rather than flat blocks. That means
   real cast shadows, lit materials with some texture (asphalt, grass,
   brick, roof), a rounder and more detailed van (arches, rims, mirrors,
   lights, glass that catches the sky), better scene dressing, a low
   cinematic chase camera with a little shake and letterbox bars, and the
   ending handled the way that game does it: the world slows, dims and
   loses color behind the banner as the words land hard.

People are stylized (rounded limbs, a simple head and hair, no drawn
faces), walk with a real cycle, and carry the box between them. They are
nobody in particular. The scene grows to about 8 seconds and stays
skippable. Phones get a lighter quality tier chosen by a quick speed test.
Estimate: 350k to 550k Opus tokens, about 14 to 22% of one 5-hour window
and 2 to 3% of the week, built after the window resets.

### 26.4 Free assets approved (user, 2026-11-11)

The user approved using free CC0 assets, downloaded only from the makers'
own sites: Kenney (kenney.nl), Quaternius (quaternius.com) and Poly Haven
(polyhaven.com). People, the van, cars, houses and street pieces come from
those packs; a real sky image lights the scene; ground and wall textures
come from Poly Haven. The shop building, the lot and road layout, the box
and the banner stay custom. Each license is read before use and recorded
in `delivery/credits.txt`. Shipped files live in `delivery/`, at most 2 MB
each and 6 MB in all, and load only when the animation plays. Not used:
Mixamo (unclear for a public repo) and any credit-required marketplace
asset. The preview works from the published address only, since a browser
blocks model files on a local file address.

## 27. A tooltip on every action (user, 2026-11-11; build as 0.11.1)

The user hovered over "Retire" on a product's panel and got nothing. The
house rule is a tooltip on every non-obvious control, saying what it does
and why, and the app has drifted from it: of about 390 buttons, about 290
carry neither a tooltip nor a label for assistive tech (many are Cancel and
Close, but Retire, Check in, Archive, Remove, Receive, Mark ordered and
others are in that count).

- **One source of truth.** A `TIPS` table keyed by action holds the
  sentence for each action: what it does, what happens next, and for
  anything that removes or ends something, what is lost and whether it can
  be undone ("Retire: takes this unit out of service for good. It leaves
  every list and count but keeps its history. It cannot be brought back
  from the app."). A button that already carries its own, more specific
  tooltip keeps it.
- **Coverage by construction.** Buttons get their tooltip from the table
  when they are drawn, so a new button with a known action cannot ship
  without one. `Loadout.tipAudit()` lists any visible button that has
  none, for checking.
- **Phones have no hover.** On a touch screen, an action row with more
  than one button ends with a small "What do these do?" link that opens a
  sheet listing each button in that row with its sentence. Confirm sheets
  already explain themselves and are left alone.
- Plain Cancel, Close, Back, Done and Next are not given tooltips; the X
  buttons keep their labels for assistive tech.

**Built in 0.11.1** (2026-11-11, not committed). Everything above, with these
choices: the What do these do? link always sits on its own line under the
row (never squeezed beside the buttons), so no row wraps differently at
360; "Got it" on the ? sheet counts as a plain close; the confirm sheets'
button takes the sheet's own sentence as its tooltip, so those sentences
are not repeated in `TIPS`; links styled as buttons (Pick up, Confirm
delivery, Open the job) are covered too, keyed by their address.

## 28. A way back from every door, and renaming locations (user, 2026-11-11; build in 0.11.1)

### 28.1 Back to Home

The user opened a door and could not get back. The door screens (Pull,
Pick up, Confirm a delivery, Receive, Audit) have a color band and a
heading but no way back except the tab bar, and inside the home-screen app
there is no browser Back button.

- Every screen reached from Home starts with a back link above its
  heading: a chevron and the word **Home**. One level in (a job's Pull,
  Pick up or Deliver screen, one shelf's audit) the crumb reads the parent
  first: "Pull for a job / Job 1042", each part a link, as those screens
  already do. Office sections keep "Office / Section" (or More for techs).
- The link is a real link, 44 px tall on the phone, first in the tab order
  after the skip link, and sits inside the band's card so it never scrolls
  sideways. Escape does not navigate; it is not a form.

### 28.2 Locations: add, rename, archive

The user asked whether Settings lets an admin add or rename shelf
locations. Today: New location is on Shelf, Locations (admin and
warehouse); a location's panel edits only its kind; the name cannot be
changed at all, and Settings has no entry for locations.

- **Rename (admin only)** on the location's panel: area and shelf fields,
  with the name they make shown as it will print. The location keeps its
  id, so its printed QR label still scans; the readable name stored beside
  that id is rewritten on stock rows, units, wire boxes, products that use
  it as their default, and open job lines, in batches of at most 400, with
  one edit movement ("Location renamed: Storage room, Shelf B to Storage
  room, B3, 14 records"). Past movements keep the old name; they are
  history. After a rename the panel offers **Print a new label**. A name
  that matches another location (case and spacing ignored) is refused with
  "Another location already has that name."
  0.27.1: the panel's own Area and Shelf fields are open to the same people
  (the code's check is admin or manager) and Save runs this same rename, so
  Rename is no longer the only way in. Others see the fields greyed with
  "Only an admin or a manager can change the area or shelf."
- **Archive (admin only)**: only when nothing is stored there (no stock, no
  units, no boxes); it leaves pick lists and the audit list and stays in
  history. Unarchive from a "Show archived" toggle.
- **Kind** stays editable by admin and warehouse as now, with a tooltip on
  what each kind changes (a bay can hold a job's staged product; a vehicle
  or van counts as "in a van").
- **Settings** gains a "Locations" line: "Shelves, bays and vehicles are
  managed on Shelf, Locations" with a link, so a person who looks there
  finds it.

**Built in 0.11.1** (2026-11-11, not committed, no rules change: the
`loadout_*` wildcard already lets admin write locations, `archived`
included, and admin writes every field the rename touches). Notes: the Home
link is the first control inside the page content; the header (the mark,
the views, the account block) still comes before it in the tab order.
"Open job lines" is read as the staging bay name on open jobs and open job
names (`stagingLocationName`); job lines carry no location name of their
own besides `pickedFromName`, which is history and keeps the old name.
Archive also refuses a location that is an open job's staging bay. The
Kind tooltips follow the code: a vehicle can be pulled from like a shelf,
a van cannot, and neither counts a line as "in a van" (that is the line's
picked-up quantity). New location now also refuses a name another location
has, and a name whose label code belongs to a renamed location says so.

## 29. Loadout in pictures: a comic, a flow chart, and a refreshed storyboard (user, 2026-11-12; build as 0.12.0)

**Built in 0.12.0** (2026-11-12, not committed). The speech is HTML over the
drawn bubble, sized in container units so it wraps the same at every width.
The flow chart is one SVG with two layouts; below 900 px a script moves its
boxes into three columns so no word drops under 12 px. Office steps (1, 4,
8) have no door, so their band is the pale nav-on blue.

The user asked for the storyboard and the flow chart to be improved and for
a nine-panel comic strip that makes the process plain. The storyboard has
been patched release after release; its captions are current but most of
its 19 sketches were drawn before 0.8.0 and no longer look like the app.

### 29.1 A new first tab: "In pictures"

Two things, each printable on one page, for a person who will not read the
rest.

**The comic, nine panels, three by three** (one column on a phone). Flat
drawn figures in charcoal polos and jeans, nobody in particular, named only
by role. Each panel has a number, a short title on a band in that step's
door color, one speech line, and one caption under it. Words are final:

| # | Title | Who and what | Says | Caption |
| --- | --- | --- | --- | --- |
| 1 | A client says yes | Office, at a desk, the screen reads New job | "Client said yes. I will make the job." | A job is the list of product one install needs. |
| 2 | The warehouse sees it | Warehouse, phone in hand, the Pull door reads 1 job to pull; the TV on the wall shows the job | "One to pull." | Home shows what is waiting behind each door. |
| 3 | Pull | Warehouse at a shelf, box in hand, the phone button reads Pull 4 | "Four from Shelf B." | Shelf to the job's bay. Tap Pull and the count drops. |
| 4 | Something is short | A pull sheet line marked Short 2; Office at the screen | "Two short. Ordering them." | Loadout says what the shelf cannot cover. |
| 5 | The box arrives | Warehouse at the dock door with a carrier's box, the phone reads Receive | "It is here. Into Bay 2." | Receive a shipment puts it with the job. |
| 6 | Pick up | Tech loading the charcoal van from the bay | "Loading Bay 2. It is on me now." | Bay to the van. From here it is in the tech's name. |
| 7 | Deliver | Tech at the client's door with the box, the phone reads Confirm delivery | "Product on site." | Van to the client. Tap to confirm what arrived. |
| 8 | Close the job | Office; a leftover box going back on the shelf | "Job is done. Leftovers go back." | Closing returns what was not used. |
| 9 | Keep it honest | Warehouse counting a shelf, phone in hand | "Shelf says 12. I count 12." | Auditing one shelf at a time keeps every number true. |

**The flow chart**, redrawn for print: three lanes (Office, Warehouse,
Tech) with the steps in order, the two side paths (Order what is short,
then Receive a shipment; Bring back), Audit as its own loop, and the TV
board noted on Pull. Under it one strip, "Where the product is": Shelf,
Bay, Van, Client, with the step that moves it written between each pair.
That strip is the whole app in one line.

### 29.2 The storyboard itself

- Every sketch is checked against the live demo screen it claims to show
  and redrawn where it no longer matches (Home with the doors and counts,
  Pull, Pick up, Confirm a delivery, Receive, Audit, Shelf with filters,
  the timeline, New job's two choices, the photo sheet, the Job report,
  Office, the header account block, the TV board grid and its phone
  layout). Same drawing style throughout.
- "A day in the warehouse" follows the comic's order, so the comic is its
  table of contents: each comic panel links to its storyboard panel, and
  each storyboard panel to its SOP.
- Overview opens with the flow chart small, then three sentences, then the
  rest; nothing the comic already says is repeated at length.
- A one-page "Your job in Loadout" sheet per role (warehouse, tech,
  office, accounting): the doors that role uses, in order, one line each.

### 29.3 In the app

Office (More for techs), About gains "How Loadout works", opening the
In pictures tab, so every role can find it from the phone.

## 30. A training deck with real screenshots (user, 2026-11-12; build after 0.12.0)

The user asked for a PowerPoint with actual screenshots of the flow so
employees understand how Loadout will work.

- **File:** `training/Loadout-how-it-works.pptx`, 16:9, plus the
  screenshots it uses in `training/shots/`. Built with the pptx skill.
- **Screenshots are real screens of the app in demo mode** (invented
  clients and products, never the shop's data), captured by script at phone
  size so they can be retaken after any release. The TV board and the Job
  report are captured at desktop size.
- **One idea per slide:** a phone screenshot on one side, a title that
  names the step, and at most three short lines: what you do, what Loadout
  does, what to watch for. The talk track goes in the speaker notes, so the
  slides stay sparse and whoever presents has the words.
- **Order (about 18 slides):** title; the whole thing in one line (Shelf,
  Bay, Van, Client) with the flow chart; the comic; who does what; Home and
  its doors; a job starts (New job); Pull for a job; when something is
  short; Receive a shipment; the TV board; Pick up from staging; Out with
  me; Confirm a delivery; Bring back; Close job; Audit a shelf; Shelf and
  Scan (find anything); getting it on your phone and where to get help.
- **Look:** the company's charcoal and blue with the app's door color as
  the accent on each step's slide, so a slide's color matches the door the
  person will tap. System fonts only, so it opens the same on any PC.
- The app's About row "How Loadout works" gains a second link to the deck
  once it exists.

## 31. Start a job from Portal's pick list PDF (user idea, 2026-11-12; NOT scheduled, needs samples)

The user: whoever learns a proposal was approved should be able to upload
the pick list as a PDF from Portal, as an option, and the comic and the
workflow should show that.

- **Where it goes.** Not a third choice. The "Use a proposal file" card in
  New job takes either file: "The proposal or pick list from Portal (.csv
  or .pdf)". A PDF goes through the same "Here is what the file says"
  check as a CSV, so a misread line is caught before the job exists.
- **How a PDF is read.** In the browser, with a PDF text reader loaded only
  when a PDF is chosen (the same pattern as the barcode fallback). Portal's
  PDFs are generated, not scanned, so the text is there; the work is
  turning positioned text back into rows (room, brand, model, description,
  quantity) and telling product lines from labor, fees and totals. That
  mapping can only be written against real files.
- **Needed before any build:** two or three real pick list PDFs from
  Portal (a small job, a large one, one with wire by the foot and one with
  a change order if possible), saved in `samples/` (git-ignored; never
  committed or quoted), and the matching CSV for at least one of them so
  the two readings can be compared line for line. If a PDF turns out to be
  a scan with no text in it, this cannot work and the CSV stays the way.
- **Who uploads.** Today only admin and warehouse can make a job. If the
  person who hears "approved" is a tech or a salesperson, either they get
  a narrow right to upload a proposal, which creates a job marked To
  review for the office to confirm (the Zapier intake already uses that
  flag), or the upload stays with the office. Open: D21.
- **What changes in the pictures.** Comic panel 1 becomes the upload: the
  person at the screen drops the pick list in ("Client said yes. Uploading
  the pick list." / "The pick list from Portal becomes the job."). The flow
  chart's first box reads "New job: upload the pick list, or make the
  list". SOP-3, the role sheets, and deck slides 3 and 8 follow.
- **Open decisions:** D21 who may upload; D22 whether a PDF upload should
  also keep the PDF itself on the job (in Storage) so the office can open
  the original.
- **D21 decided (user, 2026-11-12): the office.** The office hears first
  and uploads, so no new upload right for techs or sales; New job stays
  with admin and warehouse as today. Comic panel 1 keeps the Office figure.
  D22 (keep the PDF on the job) is still open. Build waits on the sample
  PDFs in `samples/`.
- **Built in 0.12.1:** the pictures and wording show the office uploading
  the proposal file (.csv today); the PDF reader still waits on samples.

## 32. Words and steps that match the shop (user, 2026-11-13; build as 0.13.0 after 0.12.2)

Built in 0.13.0.

Three corrections from the user after reading the comic.

### 32.1 No "bay"

The shop has shelves, a storage room, a tech area, and the warehouse in
general. It has no bays, and "Bay 2" was an assumption from the first plan
(D4). Decisions:

- The generic word for where pulled product waits is **staging area**. The
  location kind's label reads "Staging area" (the stored kind value stays
  `bay`; the rules key on it and nothing in the data changes).
- Every readable string loses "bay": doors ("staging area to your van"),
  progress lines, the job page ("Staging: Tech area"), sheets, tooltips,
  reports, the TV board, print, the data dictionary's descriptions.
- The four places become **Shelf, Staging area, Van, Client**; where a real
  location is shown, its own name is used (assumed: the **Tech area**).
- Demo data: Bay 1, 2, 3 become Tech area spots ("Tech area, Job shelf 1"
  and so on), so the demo, the screenshots and the deck stop teaching the
  wrong word.
- Real data: locations named Bay 1 to 4, if the first setup created them,
  are renamed by an admin with the Rename button from 0.11.1; the release
  note says so and Office, Settings shows a one-line prompt while any
  location name still contains "Bay".
- OPEN (D23): is the tech area where pulled product waits for the tech,
  and is it one shared area or a marked spot per job?
  Assumed and built in 0.13.0: yes, the Tech area, one shared staging area
  (no spot per job).

### 32.2 Closing a job scans the leftovers back

The user: closing must record what was not used and scan it back into
inventory. Today Close job asks "Back to stock" or "Write off" and a
location from a list; nothing is scanned.

- Close job's leftover step (and Bring back) gains the scan field the Pull
  sheet already has: scan the **shelf label** to set where it goes back,
  and scan each **unit's or wire box's QR** to tick it as returned. A
  counted product with no QR is confirmed by a number, as now. Scanning is
  the default path on a phone; picking from the list stays as the fallback.
- The done box lists what went back and where, and the job's timeline
  records each as a move, as now.
- Comic panel 8: "Job is done. Scanning the leftovers back." / "What was
  not used is scanned back onto its shelf, so the count stays right."

### 32.3 Short means approve, then order

The user: a short line still has to be approved and then ordered. Today a
short line goes onto a draft PO and the office presses Mark ordered; no one
approves.

- A draft PO is called an **order request**. It gains **Approve** (admin
  only; `approvedAt`, `approvedBy`, `approvedByName`) and cannot be marked
  ordered until approved. Warehouse can raise and edit a request and sees
  "Waiting for approval". A request can be sent back with a note.
- Home's Pull door wording and the Pull screen's "Waiting on orders" group
  show the three states: Not requested yet, Waiting for approval, On order.
- Comic panel 4: title "Something is short"; "Two short. Asking to order
  them." / "A short line becomes an order request. The office approves it,
  then orders."
- Flow chart: the side path reads Order request, Approve, Order, Receive.

All three change the comic, the flow chart, the storyboard, the role sheets
and the training deck in the same release.

## 33. Every label is a link (user, 2026-11-16; built as 0.13.1)

Cause: the owner pointed the iPhone's own Camera app at a Loadout label and
nothing happened. The QR held plain text, `loadout:<kind>:<id>`, which only
Loadout's Scan screen reads; a phone camera only opens web addresses.
Scanning inside Loadout on a real iPhone is still untested.

- Payload: every printed QR (Office, Labels on Avery 5160 and 2 x 4, and the
  job QR on a printed pull sheet) holds
  `https://devriz.umbrellaautomation.com/loadout/?c=<kind>:<id>`, kinds loc,
  ctr, item, prod, job. The address is a constant, so a label printed from the
  demo or localhost still points at the real site. The id is URL-encoded only
  when it needs it. The line printed under the QR and the stored `qr` field
  stay `loadout:<kind>:<id>`, short enough to type.
- One parser for every scan path (Scan screen, camera sheet, typed code, Pull
  sheet, Bring back, Close job, New job's product scanner) accepts:
  `loadout:<kind>:<id>`; a link on any host, http or https, whose `c` holds
  `<kind>:<id>` or `loadout:<kind>:<id>` (so the old github.io address and
  localhost parse); and a bare `<kind>:<id>` (the five kind words cannot be a
  UPC, a model, a box label or a MAC). Anything else goes on to the UPC,
  model, serial and MAC lookup as before.
- Opening `?c=`: once someone is signed in and the lists have loaded, the
  code resolves the way a scan on the Scan screen does (an unknown id shows
  the same "Label not found"), then `c` leaves the address with
  `history.replaceState`; `demo`, `role` and the hash stay. Not signed in:
  the code waits until sign-in. `?board=1` ignores it. The service worker
  already answers any query string with the cached shell (ignoreSearch).
- Old labels keep working inside the app. Office, Labels says reprinting
  lets the phone's own camera open a label too.
- Density at error correction M: the longest demo product id goes from a
  37 to a 45 module QR, about 0.43 mm a module on Avery 5160 and 0.83 mm on
  2 x 4.
- 0.14.0: every printed QR has a 4-module quiet zone (was 2) at the same
  printed size and error correction M, so the longest demo product id is about
  0.39 mm a module on Avery 5160.

### 33.1 Still on the list (0.14.0, 0.15.0 and 0.16.0 built some)

1. A door "Return from a client": the product goes back on the shelf. Built in 0.15.0: a plum door (tech, warehouse, admin) after Receive, #return and #return/<job>; jobs with delivered product newest delivery first (an open job by its lines, a closed one by its stored summary), search or job QR; the sheet is a window like Bring back (unit QR ticks, UPC or product QR adds one, a number, All of it back, Damaged per row); everything goes to each product's usual shelf (the shelf named as pulled from, else the default shelf, else the most stock) unless a shelf is picked or scanned, which then takes everything; staging areas and vans refused. Writes stock (naming the line), on hand, units in stock with condition, qtyReturned/returnedAt/By/ByName on the line, and a return movement per counted line and per unit (so a unit's own history shows it); the job's status is untouched. Wire (by the foot) and lines not in the catalog are left out. The door's count is jobs delivered this month.
2. A from-to line on every Home door. Built in 0.15.0: under each door name and in each door screen's band. The door's old "why" after the count is dropped where the from-to line now says it; Audit keeps "a check every 60 days".
3. Job report shows wire cut from a box logged on Shelf, and the box sheet asks for the job. Built in 0.16.0: the box sheet's For which job replaces the free-text For job and the old For job chip. It is a required select (attention glow while empty) of open jobs, with a search field above it (proposal or job number, client; one hit is picked), plus Not for a job. Default: the job the sheet was opened from (Pull everything on a job lists the job's wire boxes, data-tk), else the last choice in sessionStorage (this tab only), else empty. The old pre-pick by the staging area the box sits in is dropped, as the brief asked for empty. Required on Save cut and Empty, not on a recount. The cut movement carries ticketId, ticketNumber, ticketLineId (when the job has a line for the wire), proposalId, jobLabel, clientName, jobName, or noJob: true; the box gets lastCutTicketId and lastCutJob (shown on its sheet as "last cut for"). Job report: a Wire used block after the lines (every cut movement with this ticketId, from any screen: box, wire, feet, who, when, then Total feet per wire type), in CSV and XLSX as Wire used and Wire total rows with a new Wire column, and in print. The job page shows Wire used: N ft with the per-type feet. Old cuts with no job are not backfilled.
4. "Proposal #" wording; a hand-made job says "No proposal". Built in 0.16.0. Found: a job made from a proposal file or Portal gets number = proposalId = the proposal number (the ticket id is that number too); a hand-made job gets number "H" + month + day + three random letters and proposalId null. There is no separate internal number on an imported job. jobLabel(t) shows "Proposal #<proposalId>" when proposalId is set, else "Job #<number>" (jobLabelOf(row) for movements, POs, PO lines and units, through their ticketId); every screen, toast, print, export, board card, and new movement note goes through it, lower case mid-sentence. Stored notes written before 0.16.0 keep "job #N"; the demo's own notes were reworded. "No proposal" shows on the job page title and in the Jobs list only. Search (Jobs, Job report, Return, box sheet, Tracking) matches either number, with or without "#", "job #", "proposal #". Demo job 1061 is now hand-made (proposalId null, source manual) and keeps its number 1061 so the fixture's references hold.
5. Scan: UPC library lookup, and a type-to-search list instead of the dropdown. Built in 0.17.0 (with loadout-worker 0.4.0, not deployed): an unknown UPC on Scan calls `/upc/lookup` first (admin, warehouse, tech; "Looking it up", nothing else waits). Found: "This looks like: brand model", the title cut at 80 characters, and up to five closest products as cards (photo, name, brand and model, on hand, usual shelf). Choice made: the model counts most (exact 100, one containing the other 70, case-blind with spaces, dashes, dots, slashes, and underscores dropped), then shared model words of 3+ characters (20 each, up to 50), then the brand (+20); brand alone counts only when no product shares the model; ties by name. Then None of these: make a new product, which opens New product with the title as the display name (cut at 80), brand, model, and the UPC; a brand not on the list still needs an admin, as before. Not found, busy (says the shared daily limit is used up), offline, unreachable, sign-in, or a role the lookup refuses: one line, then the list. The list (all roles) searches name, brand, model, category, type, SKU (no product carries one; the import maps a SKU column to model), ASIN, and UPC, word by word, spaces and dashes optional; empty, it shows up to eight products with no UPC, newest first; typed, the first 30 by name. Rows are 44 px buttons. Choice made: the list and the cards include products that already carry another UPC (the row says so, and the confirm says the new one replaces it). A tap asks "Save UPC code on product?" and saves through the same `doSaveProduct` (upc and name), then the 0.10.0 photo offer, which reuses the cached answer. A tech's tap opens the product; the save and new-product buttons become "The office or warehouse can link this UPC to a product." Each answer (found or not found) is cached per UPC in `localStorage` `loadout.upcLookup` (`.demo` in demo) for 30 days, 300 newest, in try/catch; busy and errors are not cached, and the photo sheet's lookup goes through the same cache. Demo: 810010071231 (two matches), 640177007702 (no match), 012345678905 (not found), 036000291452 (busy). The worker's shared check keeps admin and warehouse; the two UPC routes pass `UPC_ROLES` (admin, warehouse, tech). Rules unchanged.
6. A required reason on every return (client return, Bring back, Close job leftovers). Built in 0.15.0: six chips, Other needs a note, one reason or one per line; stored as reason and reasonNote on each movement. Close's write-off of what is not scanned back keeps its own typed reason in note (not merged).
7. Scan page history of the codes this person scanned. Built in 0.14.0: "Scanned on this phone", per signed-in person, on the device only, 50 entries, 7 days, Clear.
8. A button to lock the reading on the first good scan. Built in 0.14.0: Scan freezes on the first read with Use this code / Scan again; the task scanners take no tap, show the read for 1.5 s, and ignore the same code for 2 s and while it stays in view.
9. Optional Amazon ASIN on a product. Built in 0.17.0: `asin` on `loadout_products`, on the product panel and New product (and Edit product), trimmed and upper-cased, 10 letters or digits or refused with a plain line, empty fine, with a tooltip on where to find it. The panel shows it (read-only roles too) with Open on Amazon (`https://www.amazon.com/dp/<ASIN>`, new tab, rel noopener). Shelf search and the Scan list find by it; Shelf has an Amazon ASIN column, off by default. The export's products tab always carries an `asin` column; the inventory import reads an optional ASIN (or Amazon ASIN) column, never required, and lists and leaves out a bad one. Demo: Ubiquiti U6-Pro and Sonos Amp carry made-up ASINs (B0DEMO0U6P, B0DEMOAMP1). Rules unchanged: admin and warehouse already write any product key, and a tech's product update stays limited to onHand and updatedAt.
10. The scan result shows the jobs the product or unit is on. Built in 0.14.0: "On these jobs", with the Pull screen's own pulled and still-to-pull numbers and Pull for this job.
11. The company house mark in the middle of every QR (needs the highest error correction; test on Avery 5160). Built in 0.27.0: the mark at 22% of the code's width, on every label size and the pull sheet's job QR. The owner's test sheet (`samples/qr-test.html`, 2026-12-17) on an iPhone with Loadout's Scan: 30 of 30 large (today's code, the sturdier code, the mark at 18, 22 and 26%), and the 22 and 26% codes 12 of 12 at 23 mm on a monitor; 18% did not get the small test. One drawing function, `qrSvg(text, quiet, logo)`: with the mark, level H and the mark (`QR_MARK`, solid black, the brand's mono logo without the gradient and bevel) centred on a white rounded pad (pad 1.24 x the mark, corner 12% of the pad); quiet zones unchanged (4 on sheets, 5 on rolls). The text in the code is unchanged, so every printed label keeps scanning and Scan needs no change. Off switch: Office, Settings, "House mark in the code" (`qrLogo` on `loadout_settings/general`, missing = on); off prints exactly the 0.26.4 code (level M, no mark). Rules unchanged. Not yet tested on paper or on a label printer.
12. Tracking numbers show the proposal or job they are for. Built in 0.16.0: each package card's For lists every job its lines serve (a link, with the client) and For stock; Contents names each line's job when a package serves more than one; Recently received or arrived, the Receive cards, and the PO page's shipment lines do the same, and the PO line's Serves column reads For stock. A line's job is its PO line's ticketId, else the PO's (a PO made from Request what is short carries both, so an office shipment for a short line keeps its job). The Delivered report's Job # column uses the label. Tracking gained a search: tracking number, PO, proposal or job number, client, product.

0.16.0 rules: a tech's job-line update may not raise qtyReturned above qtyDelivered on that line (lowering, or leaving it, stays allowed even on an older line already above it); warehouse and admin are not capped. A tech's box update may also write lastCutTicketId and lastCutJob. Emulator: 72 of 72 (65 earlier plus 7 new).

Still open: which role the owner was signed in as when "Receive a shipment"
looked missing.

Answered 2026-11-19: techs may use the UPC lookup too (item 5). Today
loadout-worker lets only admin and warehouse call it (STAFF_ROLES in
worker/src/auth.js), so item 5 needs a worker change and a worker deploy, and
the app must stop hiding the lookup from techs. The free UPCitemdb plan allows
100 lookups a day shared by everyone, so more callers means hitting "busy"
sooner.

## 34. QR codes page and Who sees what (user, 2026-11-19; build as 0.18.0 then 0.19.0)

The user asked whether an admin can see every QR code and change one, and
said there should be an admin console for admins and managers that controls
what everyone else sees. Today: Office is already that console, but the split
is fixed in code (OFFICE list, about index.html line 7102: admin sees every
card; warehouse Orders, Audit, Labels, Movements; tech Labels, Movements;
accounting Reports, Backups, Export). Office > Labels lists every shelf, box
and unit for printing (admin, warehouse, tech). There is no page to manage
codes: every QR is the record's id (`?c=<kind>:<id>`, PAYLOAD / labelLink), so
a code cannot be changed, only reprinted. The user picked both builds below.

### 34.1 Office > QR codes (0.18.0, admin; manager too since 0.19.0)
**Built in 0.18.0 (2026-11-19).** Choices made in the build:
- The generation separator is a dot (`?c=loc:<id>.2`, `loadout:loc:<id>.2`):
  every id comes from slug() or rid(), letters, digits, and dashes only, so
  no id can hold one. A code with no dot is generation 1.
- Label shows Retired while the label was retired and nothing has been
  printed since; a reprint after the retire turns it back to In use.
- A wire box has no Rename (its name is the box code on the sticker, and
  there is no box edit); the button is shown disabled with that reason. A
  unit's and a product's Rename opens its panel, where the name is edited;
  a location's opens the existing Rename.
- The kind filter has four groups: Locations, Wire boxes, Units, Products.
  A product's Where is its usual shelf, else the shelf holding the most.
  Archived locations, empty boxes, and retired or installed units are
  listed too (every code that exists).
- A label can be retired again (labelGen goes up again). A scan of any
  older generation shows the latest retire date and reason.
- The printed stamp is its own write when Print is pressed (no updatedAt),
  so the rules can let a tech send exactly those three keys.
- Demo applies a retire in memory too, so a reprint and a scan of the old
  code can be tried; its retired labels are on Storage room, RCA A/V Video
  and the UDM-SE unit F09FC2A1B3C4.
- One list of every code: shelves and staging areas, vans, wire boxes,
  serialized units, products. Each row: what it points to, kind, where it is,
  the code text, label status (In use / Retired), last printed (date, who).
  Search, filter by kind and status, sortable, Columns manager, card stack on
  a phone.
- Row actions: Open (the thing itself), Rename (its existing edit), Reprint
  (straight to the print preview for that one), Retire label.
- Retire label: a reason is required (Damaged, Lost, On the wrong thing,
  Other + note). Each record gets `labelGen` (missing = 1); printing encodes
  the generation (`?c=<kind>:<id>.<gen>` when gen > 1; gen 1 keeps today's
  form so every label already printed still works). Retire bumps labelGen and
  stamps labelRetiredAt / By / ByName / Reason. Scanning an older generation
  says "This label was retired on <date>: <reason>" with Open and, for
  admin/manager, Reprint. Nothing else about the record changes.
- "Move a label to another thing" is NOT a separate action: a printed code
  is the thing's id, so pointing it elsewhere would leave the first thing with
  no code. The fix for a label on the wrong box is Retire both labels, then
  Reprint both; the page says so in the reason chip "On the wrong thing".
- Printing (Labels and here) stamps labelPrintedAt / labelPrintedBy on each
  record printed, so the list can show it.
- Rules: labelGen, labelRetired*, labelPrinted* on locations, containers,
  items, products: admin and warehouse (writers) today; techs only the
  labelPrinted* pair while they can still print. Emulator-proven.

### 34.2 Who sees what + a Manager role (0.19.0)
**Built in 0.19.0 (2026-11-20).** Choices made in the build:
- Keys: `door_<door>` for the six Home doors, `office_<card>` for the twelve
  Office cards in the grid (Orders and tracking, Clients, Reports, People,
  Settings, Audit, Labels, QR codes, Movements, Import, Backups, Export).
  Brands and categories follows Settings; This phone and About are for
  everyone and not in the grid. Who sees what is its own page
  (`#office/access`, admin only), opened from Settings, with its own Save,
  so the Settings Save (which a manager may use) never writes `access`.
- Stored: only the ticks that differ from the defaults. The save is a
  Firestore update of the whole `access` field, so a tick put back to its
  default is dropped; Reset to defaults writes `access: {}`.
- A stored tick never beats the ceiling: a refused box is off whatever is
  stored. A role's default stays the 0.18.0 split, so a later release that
  changes a default changes it for every shop that did not tick that box.
- Audit has a door and an Office card on the same screen: `#audit` opens
  when either is on, and says it is turned off only when both are.
- A screen opened by link shows "This screen is turned off for your role"
  only when a tick took it away; a screen the role never had keeps its
  0.18.0 message. A next-step button on a job card whose door is off
  becomes Open job. Accounting with Reports off lands on Office.
- Manager in the app: isBoss() (admin or manager) replaced every isAdmin()
  except the first-run location seed. Admin only: People (roster, roles,
  active), Who sees what, the seed, and the last-admin guard.
- Demo: `?demo=1&role=manager`; a Who sees what save applies in memory so
  hiding can be tried.

Ceiling matrix (D = on by default, A = allowed, off by default, R = refused
by the rules or the file store, greyed with the reason):

| Key | Manager | Warehouse | Tech | Accounting |
|---|---|---|---|---|
| door_pickup, door_deliver, door_return | D | D | D | R |
| door_pull, door_receive, door_audit | D | D | R | R |
| office_orders | D | D | R | R |
| office_clients | D | A | R | R |
| office_reports | D | A | A | D |
| office_people | R | R | R | R |
| office_settings | D | R | R | R |
| office_audit | D | D | R | R |
| office_labels | D | D | D | R |
| office_qrcodes | D | A | R | R |
| office_movements | D | D | D | A |
| office_import | D | A | R | R |
| office_backups | D | R | R | D |
| office_export | D | A | A | D |

Reports, Movements, and Export only read, and every role reads every
loadout collection, so any role may be given them. Backups are refused to
warehouse and tech by the storage rules. `watchtower/storage.rules` now
includes manager: admin, manager, and accounting read backups, and admin,
manager, and warehouse upload product photos (checked in the Storage and
Firestore emulators; not deployed).

- New role "manager": everything admin does except People and Who sees what.
  In rules it is a writer like warehouse, plus the reads accounting has.
- Office > Settings > Who sees what (admin only): a grid of roles (manager,
  warehouse, tech, accounting) against every Home door and Office card, with
  ticks. Defaults are today's split. The admin can only take things away
  from a role or give back what the role may have; a box the rules would
  refuse for that role is shown but cannot be ticked, with a tooltip saying
  why. Admin always sees everything (no lock-out). Stored in the general
  settings doc as `access: { <role>: { <key>: true|false } }`.
- Hiding is not security: rules still decide every write. The grid says this
  in one line.
- The People screen gains Manager in its role list; About and the role sheets
  in storyboard describe it.

## 35. Maps (beta): where each product was installed, on the client's floor plan

Asked for 2026-11-29. A sub-site of Loadout at `loadout/maps/` (its own `index.html`, its own version number starting at 0.1.0, same sign-in and same roster as Loadout). A person uploads the client's floor plan PDF, drags equipment onto it where it was installed, and saves or exports the result. First real use: a client install the week of 2026-11-30, mostly from a phone or tablet on site.

Loadout's own `index.html` is not changed by this release. Maps is not linked from Loadout yet (beta); people get the address.

Who can open Maps (and Loadout) is section 36 (Maps 0.13.0): a switch per person and a default for new people, set on the Access page.

### 35.1 Words

- **Map**: one client site (for example one building or campus). Has a name and, optionally, a client picked from Loadout's clients.
- **Sheet**: one page of a floor plan inside a map (floor 1, floor 2, a wing). A map has one or more sheets.
- **Item**: one piece of equipment placed on a sheet.
- UI says "Maps", "sheet", "item". Never "pin", "marker", "asset", "node".
- From Maps 0.2.0 the UI word is **device** instead of item (35.15.1); "item" stays only in code and field names.
- From Maps 0.4.0 the person-facing word for a sheet is **floor plan**, and the map level is hidden: people see Client > Building > Floor > Floor plan (35.17.1); "sheet" and "map" stay in code and collection names.

### 35.2 Item types in 0.1.0

One table in code (`TYPES`); adding a type later is one entry.

| key | Name shown | Label prefix | Shape | Normal size (percent of the sheet's long side) | Color |
|---|---|---|---|---|---|
| `ap` | UniFi access point | AP | round disc, top view, with a ring | 2.2 wide, 2.2 tall | blue `#1A9BE8` |
| `switch24` | UniFi 24-port switch | SW | wide rack unit, two rows of 12 port squares | 5.0 wide, 1.6 tall | teal |
| `switch8` (0.14.0) | UniFi 8-port switch | SW | rack unit, one row of 8 port squares | 3.0 wide, 1.6 tall | teal |
| `switch16` (0.14.0) | UniFi 16-port switch | SW | rack unit, two rows of 8 port squares | 4.0 wide, 1.6 tall | teal |
| `switch48` (0.14.0) | UniFi 48-port switch | SW | the widest rack unit, two rows of 24 port squares | 6.4 wide, 1.6 tall | teal |
| `ups` | UniFi rack-mount UPS | UPS | wide rack unit with a bolt mark and a small display | 5.0 wide, 2.4 tall | amber |

Each item is drawn with a dark outline and a white halo so it reads on a black-and-white plan, and has a label chip under it (white, dark text) such as `AP-03`. Labels number themselves per type per map (next free number), and can be edited.

Every icon is defined ONCE as a list of plain vector parts (SVG path data, fill, stroke, stroke width) in a small view box. The screen (SVG) and the PDF export (pdf-lib `drawSvgPath`) both draw from that list, so the export always matches the screen.

### 35.3 Position and size model

- Items live in the plan's space, like stickers on paper: `x`, `y` are the item's center as fractions (0 to 1) of the displayed page width and height (after the page's own rotation). They zoom with the plan. Nothing is stored in pixels.
- Drawn size = the type's normal size x the sheet's `itemScale` x the item's `size`.
- `size` is 1 at full size, range 0.4 to 4. "Full size" (called "Normal size" until Maps 0.11.1) sets it back to 1. A new device does not start at 1: it starts small, by the rule in 35.22.
- `itemScale` (per sheet, default 1, steps 0.5 / 0.75 / 1 / 1.5 / 2 / 3) is "Size of all items on this sheet", for plans drawn at a very large or very small scale.
- No rotation of items in 0.1.0.

### 35.4 Screens

**Maps list** (`#maps`): one card per map: name, client, number of sheets, counts by type ("12 access points, 2 switches, 1 UPS"), "Edited by <name>, <date>". Search box. "New map" (editors only). Cards stack on a phone; an odd last card spans the full width.

**New map**: name (required), client (pick from Loadout's clients or leave blank), then "Add floor plan" taking one or MORE PDF files at once. For each file: page thumbnails with a tick each (all ticked when the file has 5 pages or fewer; none ticked above that, with "Tick the pages that are floor plans"). Each ticked page becomes a sheet named after the file (without `.pdf`; " p2", " p3" added when a file gives more than one sheet). Sheet names can be edited. More sheets can be added later from the Sheets list.

**Map editor** (`#map/<mapId>/<sheetId>`): the plan fills the screen.
- Top bar (48 px): Back, map name + sheet picker, Undo, Redo, Lock, Output, More. Save status sits under or beside the name.
- Item tray: the three types as tiles with their picture and name. Bottom of the screen on phones (thumb reach, above the safe area); a left rail from 900 px wide.
- Zoom buttons (+, -, Fit) at the edge, 44 px.
- Sheets list (from the sheet picker): thumbnails, rename, reorder, add, remove a sheet (confirm; only when the sheet has no items, otherwise it says how many items must be removed first).

**Edit map** (0.1.1, editors only): an Edit button on each map card and "Edit map" in the editor's More menu open one form with the map name (same rules as New map) and the client (same picker as New map; optional). Save is enabled only when something changed, and writes only what changed: `name` (plus `mapName` on each of the map's sheets), and `clientId` / `clientName`, through the journal. Works on a locked sheet; stays off the undo stack; toast "Map updated".

### 35.5 Gestures

- Empty plan: one finger or mouse drag pans; pinch or wheel zooms toward the fingers / pointer; double tap zooms in. The page itself never pinch-zooms or scrolls sideways (`touch-action: none` on the plan).
- Place an item, two ways: (1) press a tray tile and drag it onto the plan (pointer events, a ghost follows the finger; HTML5 drag-and-drop is not used because it does not work on touch), or (2) tap a tile to arm it ("Tap the plan to place it"; the tile stays highlighted; tap the plan; tap the tile again or Esc to cancel). A placed item becomes the selected item.
- Select: tap an item. Tap empty plan to deselect.
- Move: mouse: drag the item. Touch: a drag that starts on an item moves it only when that item is ALREADY selected; otherwise the drag pans. This is the guard against moving things by accident while looking around on a phone.
- Resize: the selected item shows one corner handle (24 px visual, 44 px hit area, keeps proportions), and the action bar has "-" and "+" (10 percent steps) and "Full size".
- Selected item action bar (replaces the tray on phones, floats near the item on desktop): Smaller, Larger, Full size, Lock in place / Unlock, Details, Remove. Every button has a tooltip.
- Details (bottom sheet on phones, side panel on desktop): Label, Type (can change), Note (free text: room, MAC, switch port, anything), "Placed by <name>, <date>". Closes only with Done / Cancel / X, never by tapping outside.
- Remove takes the item off at once, shows a passive toast top-center ("AP-03 removed"), and Undo in the top bar brings it back. Toasts carry no buttons.
- Undo / Redo: per session, last 50 steps (place, move, resize, edit, lock, remove).
- Desktop keys: Delete removes, arrow keys nudge (Shift = bigger step), Ctrl+Z / Ctrl+Shift+Z, Esc deselects or disarms, + / - zoom, 0 fits, Z arms Zoom to area, Shift + drag draws the zoom box without arming (35.18), R turns the floor plan a quarter turn right and Shift+R left (35.19; not while a text field has focus).
- Spin (Maps 0.11.0, 35.21.1; touch only): the two fingers that pinch also spin the plan about the point between them. A twist is ignored until it passes about 12 degrees from where the gesture started, then the plan follows the fingers for the rest of that gesture; let go within 5 degrees of straight and it snaps straight. Pinch, pan and spin work together in one gesture. The spin is view only (never saved, per device, kept per floor plan for the visit, gone after a reload) and separate from the saved quarter Turn. A Straighten button shows in the zoom group while the plan is spun. Mouse and pen never spin.
- North (Maps 0.12.0, 35.23): while "Set north" is open, Left and Right on the needle turn it 1 degree (Shift: 15) and Esc gives up. The needle can also be dragged (mouse, pen, touch), or set with the Top / Right / Bottom / Left and -1 / +1 buttons.

### 35.6 Locking

- **Lock in place** (one item): it cannot be moved, resized or removed until unlocked. A small padlock shows on it.
- **Lock sheet** (padlock in the top bar): nothing on the sheet can be added, moved, resized, edited or removed; pan, zoom, Details (read only) and Output still work. The tray is replaced by one line: "Locked by <name>, <date>. Unlock to edit." Any editor can unlock. A sheet is NOT locked automatically.
- Both are saved, so they hold on every device.

### 35.7 Saving (nothing is lost)

- There is no Save button for edits. Every change is written to the cloud about half a second after it stops (per item), and a 20-second timer plus `visibilitychange` / `pagehide` flush anything still waiting.
- Before the cloud write, every change goes into a journal on the device (localStorage, keyed by user). The journal entry is removed only when the cloud confirms. On load the journal is replayed. So a dead battery, a closed tab or no signal loses nothing that was done on that device.
- Status line, always visible in the editor: "Saved 2:14 PM" / "Saving..." / "Offline. 3 changes saved on this phone, waiting for a connection." / "Could not save. Trying again." (with the reason on tap).
- Two people on the same map see each other's changes live. Last write wins per item; an item being dragged ignores incoming changes until the drag ends.
- Plans opened once are kept on the device (Firestore's offline cache when it can be switched on; see 35.9), so a sheet opens without signal in a basement.

### 35.8 Output

"Output" menu in the editor:
1. **PDF with the equipment marked**: "This sheet" or "All sheets". Built from the ORIGINAL PDF pages (still vector, still sharp) with the items and labels drawn on top as vectors, plus a last page "Equipment list": map name, client, date, counts by type, then a table (Label, Item, Sheet, Note). File name `<map name> - equipment map - YYYY-MM-DD.pdf`. Must be right on pages that carry a /Rotate value or a CropBox that does not start at 0,0.
2. **Picture of this sheet** (PNG, long side up to 4096 px), for a text message or an email.
3. **Equipment list** (CSV): label, item, type key, sheet, x, y, size, locked, note, placed by, placed at.

From Maps 0.12.0 (35.23) a floor plan with north set also gets a north arrow in the top right corner of its page in the PDF and the picture, the four side chips when they cover no drawing, a line "North: toward the ... of the plan" under its heading on the Equipment list page, and a `north` column in the CSV just before `turn`.

On phones the file goes to the share sheet when the browser can share files (`navigator.canShare`), otherwise it downloads.

### 35.9 Data (flat collections, English field names, names stored beside ids, per section 16)

- `loadout_maps/{mapId}`: `name`, `clientId`, `clientName`, `sheetCount`, `counts` (`{ap, switch24, ups}`), `archived`, `createdAt/By/ByName`, `updatedAt/By/ByName`.
- `loadout_map_sheets/{sheetId}`: `mapId`, `mapName`, `name`, `order`, `fileId`, `fileName`, `page` (page number in the file), `widthPt`, `heightPt`, `rotate`, `itemScale`, `locked`, `lockedAt/By/ByName`, `createdAt/By/ByName`. From Maps 0.6.0 also `turn` (0, 90, 180 or 270 degrees clockwise; missing = 0) and `thumbTurn` (the turn the stored `thumb` was made at; missing = 0), 35.19. From Maps 0.12.0 also `north` (degrees, 0 up to under 360, clockwise from the UP of the unturned page to north; missing = not set), `northLocked` (true once saved), and the stamp `northSetAt` / `northSetBy` / `northSetByName`, 35.23.
- `loadout_map_items/{itemId}`: `mapId`, `sheetId`, `type`, `typeName`, `label`, `note`, `x`, `y`, `size`, `locked`, `createdAt/By/ByName`, `updatedAt/By/ByName`.
- From Maps 0.14.2 (35.27.1): every `photo` and `mainPhoto` object (rack, building, client main photo; never a logo or the site picture) may also carry `takenAt`, the camera's local date and time as text `YYYY-MM-DDTHH:MM:SS` (no time zone), left out when the picture had no date.
- From Maps 0.10.0 (35.15.11): a rack item may also carry `photo` (`{ fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`; its file doc has `kind: "rack"` and `mapId` the floor plan's container; `thumb` is a JPEG data URL under 9,000 characters). Missing = no photo.
- From Maps 0.3.0 (owner addition): devices (not racks) may also carry `mac` (stored `AA:BB:CC:DD:EE:FF`) and `installedOn` (`YYYY-MM-DD`); empty or missing means not set.
- `loadout_map_files/{fileId}`: `mapId`, `fileName`, `bytes`, `pages`, `chunks`, `sha256`, `createdAt/By/ByName`. From Maps 0.7.0 a site picture's file also has `kind: "site"` (a JPEG, `pages` 1), 35.20; from Maps 0.8.0 a building photo's file has `kind: "building"` (35.20.10) a logo's `kind: "logo"` and a main photo's `kind: "main"` (35.20.12).
- From Maps 0.7.0 (35.20): `loadout_maps` gains `site` (the client's site picture: `{ fileId, fileName, w, h, updatedAt, updatedBy, updatedByName }`, `updatedAt` in ms), and an entry of `buildings` may carry `outline` (the building traced on the picture: a flat list `[x0, y0, x1, y1, ...]` of fractions 0..1 of the picture's width and height, at most 60 corners).
- From Maps 0.8.0 (35.20.10): an entry of `buildings` may also carry `photo` (the outside of the building: `{ fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`; `thumb` is a small JPEG data URL, under 6,000 characters, kept inline so the cards need no extra reads; `updatedAt` in ms). Its file is a JPEG of at most 1280 px on the long side, stored like a plan file; its file doc has `kind: "building"` and `mapId` the client's own container.
- From Maps 0.8.0 (35.20.11, 35.20.12): `loadout_maps` (the client's main container) may also carry `address` (plain text, trimmed, at most 200 characters, a line break allowed; empty = none), `note` (0.11.2, 35.22.6: the client's site notes, plain text, trimmed, at most 1,000 characters, line breaks kept; empty = none), with `noteAddedAt` / `noteAddedBy` / `noteAddedByName` and `noteUpdatedAt` / `noteUpdatedBy` / `noteUpdatedByName` (milliseconds, user id and name at the time, like the logo and photo stamps), `logo` (`{ fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`, a JPEG of at most 800 px on white with an inline `thumb` under 8,000 characters; its file doc has `kind: "logo"`), `mainPhoto` (the same fields, a JPEG of at most 1280 px with a `thumb` under 6,000 characters; its file doc has `kind: "main"`) and `cardShow` (`"logo"`, `"photo"` or `"plan"`; missing = automatic). (0.8.0 briefly wrote `main: true` on a building entry and `cardShow: "building"`; 0.8.1 ignores both.)
- From Maps 0.11.0 (35.21.2): an entry of `buildings` may also carry `note` (plain text, trimmed, at most 500 characters, line breaks kept) and `floorNotes` (`{ <floor key>: note }`, the floor key being the same case-blind, space-blind key used to compare floor names; same limits; "No floor set" has none). Every write goes through `writeBuildings`, which carries both by the building's key.
- From Maps 0.11.0 (35.21.4, 35.21.6): a doc in `loadout_map_items` may carry `history` (oldest first, at most 40 entries, the first always kept: `{ at (ms), by, byName, what, ...details }`, `what` one of `placed`, `floorplan`, `rackmoved`, `rackin`, `rackout`, `moved`, `label`, `type`, `mac`, `installed`, `spot`; names stored as they were), written in the same journal entry as the change it records; and a device (never a rack) may carry `spot` (its exact spot, plain text, trimmed, at most 120 characters; empty or missing = not set).
- From Maps 0.14.0 (35.25.3): a device (never a rack) may carry `uplink` ("Wired to": `{ rackId, rackLabel, switchId, switchLabel, port }`, always all five strings, any of them empty; `port` at most 12 characters; missing = not set). The labels are stored beside the ids and rewritten on the loaded devices when that rack or switch is relabelled. `history` gains `what: "wired"` (`from` / `to` as "RACK-01 / SW-02 port 12"). `type` may also be `switch8`, `switch16` or `switch48`, and `counts` on the container gains those keys (35.25.4).
- From Maps 0.14.1 (35.26.3): each `outline` entry on a `loadout_maps` doc also carries `kinds: { ap, switch, ups }` (switches of every size together), written with `devices` and `racks`; `null` on an outline written before 0.14.1 until an editor opens a floor plan of that container.
- `loadout_map_file_chunks/{fileId}_{0000}`: `fileId`, `mapId`, `index`, `data` (Firestore bytes, up to 900,000 per chunk).

**Why the PDF is kept in Firestore and not in Storage (beta decision):** reading a file's bytes from Firebase Storage inside the page needs a cross-origin (CORS) setting on the bucket that is not there today, and both the on-screen drawing (pdf.js) and the PDF export need the bytes. Firestore needs nothing beyond the rules deploy every release needs anyway, and its offline cache gives plans that open without signal. Limit: 10 MB per PDF file in the beta (the first client's plans are 0.2 to 1 MB). All reads and writes of file bytes go through one small `PlanStore` object (`put`, `get`, `remove`) so moving to Storage later changes one place.

Ids: maps and sheets get readable slugs where possible (map: slug of the name plus a short random tail); items get random ids.

### 35.10 Who can do what

- Signed in with the company account and on Loadout's roster (`loadout_users`), exactly like Loadout. No roster entry: the same "ask an admin" message Loadout shows.
- Edit (make maps, add sheets, place and change items, lock, unlock): admin, manager, warehouse, tech.
- Read only (open, pan, zoom, Output): accounting.
- No access: the TV board account.
- Enforced in `firestore.rules` (new block beside Loadout's), proven in the emulator. Not part of "Who sees what" in the beta.

### 35.11 Demo / local mode

`maps/?demo=1` runs with no sign-in and no Firebase: a built-in made-up sample plan ("Sample office", generated, no client data), and everything (uploads, items) kept in this browser only (IndexedDB), with a banner "Demo. Kept in this browser only." It is fully usable, which is also how the build is tested headless. Real client plans are never committed to the repo.

### 35.12 Look

Loadout's own tokens, fonts, buttons, toasts and sheets (B Ledger light), so it reads as part of Loadout. Title `Loadout Maps <version> beta`. Phone first: safe-area insets on every edge, 44 px targets, 16 px inputs, no sideways scrolling anywhere, works one-handed. `noindex, nofollow`. No repo link. No home-screen install prompt of its own in the beta.

### 35.13 Not in 0.1.0 (next)

- Decided 2026-11-30 (owner): Maps stays address-only, and items are not tied to Loadout units or jobs, because a map is drawn as a record once the job is complete.
- More item types (cameras, gateways, other switch sizes), picked from Loadout's products.
- Sharper re-draw of the visible area at high zoom; item rotation; drawing cable runs; photos on an item.
- Moving plan files to Storage (needs the bucket's cross-origin setting).
- Large strip-type scans (24 x 36 in, about 300 megapixels) peak near 1.2 GB of memory while drawing in desktop Chromium; not yet measured on an iPhone. If a phone struggles: draw each sheet once and keep the drawn picture, or shrink such files before upload.

### 35.14 Built in 0.1.0

Built 2026-11-29 as `maps/index.html` (one file, inline CSS and JS, Loadout's
Ledger tokens copied by name), the Maps block in
`../../work/watchtower/firestore.rules`, and a `## Maps (beta)` section in
README. Loadout's `index.html` and `sw.js` are unchanged. Not deployed.

What is there:

- Sign-in, roster role, and Firestore exactly as Loadout: SDK 12.13.0 by
  dynamic import, the same `firebaseConfig`, the default app, and the same
  `persistentLocalCache` + `persistentMultipleTabManager` setting. If that
  cache cannot start, Maps carries on with the memory cache. Maps only reads
  `loadout_users/{uid}`; it never writes it. (Since Maps 0.13.0 it writes a
  missing entry and refreshes `lastSeen` / `name`: section 36.5.)
- Maps list with search, counts by type, "Edited by", odd last card full
  width. New map with several PDFs at once (thumbnails, ticks, editable
  sheet names). Map editor: plan drawn once with pdf.js (capped at 4096 px
  on the long side and 12 million pixels), pan and zoom as one CSS transform
  on the canvas and an SVG overlay, zoom from fit to 12x, tray (bottom on a
  phone, left rail from 900 px), drag-to-place and tap-to-arm, select, move,
  corner handle, Smaller / Larger / Full size, Lock in place, Details,
  Remove, Undo / Redo (50 steps), Lock sheet, Size of all items on this
  sheet, Sheets list (open, rename, reorder, add, remove when empty), keys.
- Saving through the journal (`loadout.maps.journal.<uid>` in localStorage),
  half a second per doc, a 20 second timer, and visibilitychange / pagehide
  flushes; replayed on load and on `online`. Live sync of the open map's
  sheets and items; a dragged item or one with a waiting journal entry
  ignores remote changes.
- Plan files in Firestore through `PlanStore` (put, get, remove): 900,000
  byte `Bytes` chunks first, the file doc last, sheets only after the file is
  complete. Chunks are read cache first (they never change).
- Output: PDF from the original pages with items and labels drawn as vectors
  (pdf-lib, loaded only when asked), honouring the CropBox / MediaBox origin
  and /Rotate through one function, `pointToPage`; Equipment list page(s);
  PNG of the sheet; CSV. Share sheet on touch screens when the browser can
  share files, a download otherwise.
- `?demo=1`: no Firebase import, IndexedDB store with the same interface,
  "Sample office" drawn in code as a small vector PDF, `?role=` to view as a
  role (default tech). `?emu=1` on 127.0.0.1 or localhost only: the local
  Auth and Firestore emulators, project `demo-loadout`, and a test sign-in by
  email (a fake Google credential the Auth emulator accepts).

Where it differs from the sections above, or chose something they left open:

1. No roster doc counts as tech (as the rules already do), not the "ask an
   admin" message of 35.10. Board and paused accounts get "Maps is not
   turned on for your account. Ask an admin."
2. Status line: "saved on this phone" on a touch screen, "saved on this
   device" with a mouse; "1 change" in the singular. It also reads Offline
   when a write has waited more than 10 seconds while the browser still
   claims a connection (a basement with bars and no data).
3. The status line has its own row under the top bar (full width), so the
   long Offline sentence never truncates. Under 380 px wide, Lock sheet and
   Output move into More so the sheet name keeps room.
4. `widthPt` / `heightPt` on a sheet are the displayed page (after /Rotate);
   `rotate` keeps the page's own value.
5. Extra fields: sheets carry `thumb` (a 200 px JPEG data URL, about 10 KB)
   and the updated trio; maps carry `thumb` (the first sheet's); chunks carry
   `createdBy` (the rules want an author on every create).
6. A file that gives more than one sheet names every one " p<page>",
   page 1 included.
7. Adding a floor plan needs a connection (the upload); every edit works
   offline.
8. Undo of a Remove creates the item again in the name of whoever pressed
   Undo (a create must name its own author). On a locked sheet only the
   lock step can be undone or redone.
9. Removing a sheet asks first and cannot be undone; its plan file goes too
   when no other sheet uses it.
10. Client picker: an explicit "No client" choice, amber glow until a choice
    is made; it does not block Create.
11. Labels take the smallest free number per type per map (AP-02 comes back
    after AP-02 is removed). Changing the type of an item whose label is
    still automatic renumbers it for the new type.
12. On a phone the action bar replaces the tray while an item is selected
    (35.5); tap empty plan to get the tray back.
13. When the 44 px targets of nearby items overlap, the item whose center is
    nearest the finger wins. The resize handle stays at least 34 px from the
    item's center on each axis so it never covers a small item.
14. Read-only roles (accounting, or anyone on a locked sheet) get an action
    bar with Details only, and Details opens read only.
15. Padlocks on items show on screen only; exports show the equipment
    without them. Label chips use Helvetica / Arial bold at 0.95 percent of
    the long side times the sheet and item sizes, the same in all outputs.
16. Equipment list page: US Letter, sorted by sheet, type, label; text
    outside WinAnsi is replaced (Helvetica's limit). CSV has a BOM for Excel
    and `placed at` in ISO time.
17. Toasts hide when a dialog opens (they would cover its title). A long
    press on any titled control shows its tooltip in the toast.
18. The whole editor is `touch-action: none` (no page pinch, no leftover
    fling); the desktop rail scrolls vertically.
19. Maps registers Loadout's own `../sw.js` with scope `../`: a no-op when
    Loadout already did, and the offline shell when it did not.
20. `window.MapsTest` exposes the conversion function for tests; the live
    state is added only on 127.0.0.1 / localhost. `?failcache=1` (emulator
    mode only) forces the memory-cache path for the fallback test.
21. Rules: the wildcard's READ also leaves out the five Maps collections
    (otherwise board could read them through it).

### 35.14a Built in 0.1.1 (2026-11-30)

Edit map: change the name or the client, in `maps/index.html` only (no rules
change; Loadout's `index.html` and `sw.js` untouched). The Edit button on each
card and "Edit map" in More open one form sheet (Map name, Client). Save
writes only what changed through the journal (so it works in the cloud, demo
and emulator modes and offline): `name` on the map doc and `mapName` on every
sheet doc of that map, and `clientId` / `clientName` (both empty for No
client, as New map writes). It then repaints the list, top bar and title; the
export file names and the PDF equipment list page read the current values.
The editor already listened to the map doc, so a second device sees the change
by live sync. Not an undo step. Toast: Map updated. Version 0.1.1 in the
constant, title and meta tag.

### 35.14b Built in 0.1.2 (2026-11-30)

Two fixes in `maps/index.html` only. (1) Sheets list: the shared modal now
keeps its body scrolling inside the box and its footer below it (flex
column, `dvh` with a `vh` fallback, safe-area insets kept), instead of a
sticky footer over a scrolling backdrop, so with 6 or more sheets the footer
no longer sits on top of a row's Open button. Every dialog uses the same CSS.
(2) Adding files: each pick reads only the files from that pick (a second
pick during a read used to read the first batch again and made 12 sheets
from 7 files). The same file name and size picked again while it is in the
list is ignored with a toast. A "Reading n of m files..." line shows while
reading and Create / Add sheets stays disabled until all are read. Version
0.1.2 in the constant, title and meta tag.

### 35.15 Racks, and what is on each sheet (owner, 2026-11-30; build as Maps 0.2.0)

The owner asked for two things after the first plans went in: (1) a Rack on the plan that holds the devices mounted in it and slides out a list of them with their information, so a closet with a switch and a UPS is one mark on the plan instead of a pile of marks; (2) the list of floor plans should say how many devices are on each floor, and which.

#### 35.15.1 Words

- From 0.2.0 the word people see for a piece of equipment is **device** (the owner's word), everywhere in the UI, toasts, exports and tooltips. "Item" stays only in code and field names (`loadout_map_items`).
- A **rack** is a container, not a device. Counts say "8 devices, 1 rack". A switch inside a rack still counts as a switch.

#### 35.15.2 The rack on the plan

- New entry in `TYPES`: key `rack`, name "Rack", label prefix `RACK` (`RACK-01`), drawn as a front view of a cabinet (tall rounded frame with horizontal slots), normal size 2.6 wide x 3.4 tall (percent of the sheet's long side), its own color that passes the contrast check on white paper beside the three device colors, `container: true`.
- `switch24` and `ups` get `rackable: true`. Access points do not go in racks.
- The rack is the fourth tile in the tray and is placed, moved, resized, locked in place, labelled and noted exactly like a device. Four tiles must fit the phone tray without sideways scrolling from 320 px up.
- A rack with devices inside shows a small count badge on its corner (the number of devices in it). The badge is drawn in the PDF and PNG output too.

#### 35.15.3 What is inside a rack (data)

A device in a rack is still one `loadout_map_items` doc, so labels, notes, counts, undo and exports work the same. It gains:
- `rackId`: the rack item's id; `rackLabel`: the rack's label (names beside ids; rewritten when the rack's label is edited); `rackOrder`: its place in the rack, top to bottom (numbers; gaps are fine).
- It is not drawn on the plan. Its stored `x`, `y`, `size` are set to the rack's position and 1 when it goes in (the rules need them) and are otherwise ignored while it is in a rack. Moving a rack writes nothing to its devices.
- No rules change: the existing item shape check already passes.

#### 35.15.4 The rack panel (the slide-out)

- Opens from: "Open rack" in the selected rack's action bar (first button), a tap on a rack that is already selected, or a single tap on a rack when the sheet is locked.
- Desktop (900 px and wider): a panel that slides in from the right edge, 360 px wide, over the plan; the plan stays usable beside it. It closes with its X, with Esc, or when another item is selected. Phone and tablet: the app's bottom sheet, closed only with X or Done.
- With reduced motion set, it appears with no slide.
- Content, top to bottom:
  - the rack's label and note, with an Edit button (same Details form as any item);
  - "N devices in this rack", then one row per device in rack order: its picture, label, type name, and its note (up to three lines, the full note in Details). Row actions: Details, Up, Down, Take out, Remove. Each has a tooltip; 44 px targets on touch;
  - "Add to this rack": one button per rackable type ("24-port switch", "UPS"). It creates the device straight into the rack with the next free label and opens its Details so the note can be typed at once;
  - an empty rack says "Nothing in this rack yet. Add a device below, or drag one onto the rack."
- **Take out** puts the device back on the plan just beside the rack (inside the sheet), selected, at the starting size (35.22; at normal size until Maps 0.11.1), and tells you with a passive toast ("SW-01 is on the plan beside RACK-01").
- On a locked sheet, or for a read-only role, the panel shows the same list with no actions except Details (read only).

#### 35.15.5 Getting devices into a rack

1. **Add to this rack** in the panel (new device).
2. **Drag a device onto a rack**: while a rackable device (an existing one being moved, or a tray tile being dragged) is over a rack, the rack shows a clear drop highlight and a line "Drop to put it in RACK-01". Dropping there puts it in the rack (end of the order), with the passive toast "SW-01 is in RACK-01". Anywhere else it is an ordinary move or place. A device that is not rackable, or a rack, never shows the highlight.
3. **Put in a rack** in a rackable device's action bar, shown only when the sheet has at least one rack: one rack on the sheet puts it straight in; several racks ask which (a short pick list with each rack's label and note).

#### 35.15.6 Removing, locking, undo

- Removing an empty rack is an ordinary Remove.
- Removing a rack with devices inside asks first: "Remove RACK-01 and the 3 devices in it?" with Cancel and "Remove all". One Undo brings the rack and everything in it back.
- "Lock in place" on a rack holds the rack's position and size; what is inside can still be changed. Lock sheet freezes everything, as today.
- Undo and Redo cover: into a rack, take out, reorder, add to rack, remove from rack, remove rack with contents.

#### 35.15.7 What is on each sheet (the Sheets list)

- Each row of the Sheets list says what is on that sheet instead of "N items": for example "8 devices: 6 access points, 1 switch, 1 UPS. 1 rack." A sheet with nothing says "Nothing placed yet".
- Each row with anything on it has "Show devices" / "Hide devices". Open, it lists every device by label, grouped: loose devices by type in label order, then each rack as "RACK-01 (IDF closet):" followed by what is in it, in rack order. A device's note shows beside its label, shortened to one line.
- Tapping a device in that list opens its sheet, centres the plan on it (or on its rack) and selects it; for a device in a rack it also opens the rack panel.
- The sheet picker in the editor's top bar shows the device count beside each sheet name.
- The map card on the Maps list adds racks to its counts line ("12 access points, 2 switches, 1 UPS, 1 rack"). `counts` on the map doc gains `rack`.
- The Sheets list stays within the rules that fixed it in 0.1.2: rows scroll above the footer, no sideways scrolling.

#### 35.15.8 Output

- PDF and PNG: the rack with its label and count badge. Devices inside are not drawn on the plan.
- Equipment list page: gains a "Rack" column; per sheet, loose devices first, then each rack on its own line followed by its devices in rack order. Counts at the top say devices by type and racks.
- CSV: two new columns, `rack` (the rack's label) and `rack_order`. For a device in a rack, x and y are the rack's current position.

#### 35.15.9 Built in 0.2.0

Built in `maps/index.html` only (2,200 to about 2,620 lines). No rules change,
and Loadout's own `index.html` and `sw.js` are untouched. Version 0.2.0 in the
constant, the title, the meta tag, the list badge and the account sheet.

What was built:

1. `TYPES.rack`: "Rack", prefix `RACK`, a cabinet front view (rounded frame,
   five white slots, two feet) in one parts list, 2.6 x 3.4, `container: true`.
   `switch24` and `ups` have `rackable: true`. The tray has four tiles; at 320 px
   each is 70 px wide.
2. Rack color plum `#B9529C`, a hue no device uses. Checked with the antislop
   contrast script: 4.42:1 on white paper, dark outline on the fill 3.60:1.
   Against the device fills (luminance only) AP 1.45:1, switch 1.11:1, UPS
   1.67:1, the same low range the three devices already have with each other;
   hue and the tall shape tell them apart, never color alone.
3. Count badge: a dark disc (outline ink) in a white halo on the rack's
   top-right corner, white digits, 15.9:1. The disc is one shared parts list
   (`BADGE`) drawn by the SVG overlay, the PNG (Path2D) and the PDF
   (`drawSvgPath`); the number is text in the label font, so it is vector in
   the PDF. A locked rack shows its lock on the top-left corner.
4. Data: `rackId`, `rackLabel`, `rackOrder` on the device's own item doc;
   x, y = the rack's and size 1 while inside. One helper, `rackOf(item)`, is the
   only "is it in a rack" test: the rack must exist and be on the same sheet.
   Anything else is loose (drawn at its stored x, y, counted and listed as
   loose), so a device whose rack was removed elsewhere never vanishes.
5. Taking a device out REMOVES the three fields: a journal sentinel (`DEL`,
   like `TS`) becomes `deleteField()` in Firestore and a dropped key in the demo
   store; the overlay drops it too. Every item state in the undo stack carries
   the three fields (DEL when absent), so undoing "into a rack" removes them
   again instead of leaving them behind (writes are merges). Writes to a 0.1.x
   item therefore include field deletes of fields that are not there, which
   Firestore accepts (checked in the emulator, including a re-create on undo).
6. Rack panel: desktop (900 px and wider with a mouse, the same test as the
   Details side panel) is a non-modal 360 px panel over the plan's right edge;
   the zoom buttons move to its left and the hint bar re-centres on the plan
   beside it. Focus moves into it; Esc or X closes it and focus goes back to
   the rack's Open rack button. Phones and touch tablets use the bottom sheet
   (X or Done). Reduced motion: no slide. Body: note and Edit, "N devices in
   this rack", rows (picture, label, type, note clamped to three lines,
   Details / Up / Down / Take out / Remove), Add to this rack. It repaints on
   every change, live sync included, keeping keyboard focus on the same button.
7. Into a rack three ways (Add to this rack, drag a selected device or a tray
   tile onto the rack, Put in a rack in the action bar with a pick list for
   two or more racks). Drop detection uses the pointer inside the rack's drawn
   bounds, grown to at least 44 screen px each way. The highlight is a 14 px
   accent frame on a white halo drawn over everything, the dragged device goes
   see-through, the hint bar says "Drop to put it in RACK-01" and an
   `aria-live` line says the same.
8. Undo steps: put in, add to, take out, move up / down, remove from, remove
   rack with contents (one step for the rack and all its devices), and a rack
   label edit together with every device's new `rackLabel` (one step).
9. Sheets list: the summary line per sheet, Show devices / Hide devices
   (`aria-expanded`), loose devices under type headings in label order, then
   each rack ("RACK-01 (note):") with its devices in rack order, notes on one
   line. Tapping a device opens its sheet, centres and selects it (or its rack
   and opens the panel with that row highlighted). Tapping a rack heading does
   the same for the rack.
10. Output: racks and badges drawn, devices inside not drawn; the Equipment
   list has Label, Device, Sheet, Rack, Note, per sheet loose devices first,
   then the rack's own line ("Rack (3 devices)") and its devices in order; the
   counts line is the Sheets list summary. CSV gains `rack` and `rack_order`
   after `sheet`, in the same order as the PDF list; x, y of a device inside
   are the rack's current position.
11. Words: every person-facing "item" became "device" (about 20 strings:
   tooltips, the read-only tray line, keys help, More, the size-of-all control,
   the undo label, Sheets list and Remove sheet, Output tooltips, the PDF list
   heading and the CSV header).

Choices where 35.15 was silent, and deviations:

- The panel also closes when the selection is cleared (a tap on the empty
  plan), not only when another item is selected.
- Take out moves the selection to the device, so the panel closes (both modes)
  and the device is shown selected on the plan.
- A tray tile dropped on a rack goes in with the toast and does NOT open
  Details (Add to this rack does). After any drop the rack is selected.
- A device locked in place cannot be put in a rack (Put in a rack is disabled
  with a tooltip). A device already inside can be taken out or removed even if
  its lock flag is set; the rack's own lock never blocks its contents.
- Details: a rack's type is fixed to Rack; a device cannot be turned into a
  rack; a device inside a rack can only switch between rackable types.
- Up / Down renumber the rack 1..n (gaps are fine, but they get closed).
- Removing a device from the panel is an ordinary Remove (no question; Undo).
- "The sheet picker in the top bar shows the device count": the top-bar title
  shows the open sheet's count beside its name from 600 px up (hidden on
  phones, where the name needs the room), and every row of the Sheets list
  (the picker it opens) shows its count in the summary line.
- An empty rack in Show devices reads "Nothing in it yet"; a sheet with only
  racks reads "No devices yet. 1 rack."
- Seven action buttons wrap on screens under about 350 px: the last one takes
  its own full-width row, so every button stays at least 44 px wide.
- Remove sheet's refusal now names what is on the sheet.
- Not built: tapping an armed rackable tile on a rack (it selects the rack, as
  before).

#### 35.15.10 Bringing a device on the plan into a rack, from the rack (owner, 2026-11-30; Maps 0.9.0)

The owner asked: "If a device sits outside of the rack on a floor plan allow the device to be added into the rack." Until 0.9.0 an existing device got into a rack only from the device's side (drag it onto the rack, or "Put in a rack" in its action bar). From the rack's side the panel offered only "Add to this rack", which makes a NEW device. Maps 0.9.0 adds the rack's own way in.

- **Section "On this floor plan"** in the rack panel, under the rack's list and above the add-new section. Heading "On this floor plan", line "Devices that can go in this rack." It lists every device on THIS floor plan whose type is rackable and that is in no rack: small picture, label, type name, its note (one line, shortened), with a "Put in" button (tooltip "Put SW-01 in RACK-01: it leaves the plan and shows in this list"; 44 px on touch). Switches and UPS first, then access points, each group in label order. With none to list, the section is not shown at all. Not shown on a locked floor plan or for a read-only role, like every other editing control in the panel.
- **Put in** is the same `putInRack` as a drag onto the rack: end of the rack's order, the passive toast "SW-01 is in RACK-01", ONE Undo step, the panel's list repaints at once and stays open. Focus moves to the next Put in button (the one after it, else the one before it), or to the rack's list when none is left.
- **Locked in place**: the device is listed, its button is disabled, and the reason shows as the tooltip and as muted text ("Locked in place. Unlock it first."), as the action bar does.
- **Rename**: the old "Add to this rack" heading is now "Add a new device to this rack". Its buttons are unchanged, except that there are now three (access point, 24-port switch, UPS), which wrap.
- **Long lists**: with more than 8 rows the list scrolls inside its own region (about 46% of the screen height, at most 420 px) so the add-new section stays reachable. With more than 12 rows a "Find a device" box sits above it and narrows the rows by label and note as you type; the filter is kept while the panel repaints, and a line says when nothing matches.
- **Hover and focus** on a row draw the same dashed frame a selected device has around that device on the plan, without changing the selection. It clears on leaving the row, on repaint and when the panel closes.
- **Access points go in racks (owner's decision, 2026-11-30).** 35.15.2 above says access points do not; from 0.9.0 they do. `TYPES.ap` has `rackable: true`, so every device type is rackable. Racks themselves never go in a rack. The `rackable` flag and `isRackable` stay, because a future type may not be. What follows from the flag, all checked: the drop highlight and "Drop to put it in RACK-01" for an access point (an existing one or a tray tile); "Put in a rack" in a selected access point's action bar; the panel row (picture, label, type name, note, MAC, install date, Details, Up, Down, Take out, Remove); Take out puts it back beside the rack at normal size; Details of a device in a rack offers all three types; the floor plan list's Show devices, the count badge, the equipment list, the PDF and the CSV treat it like any other device in a rack.

Choices where this was silent: the new rows use their own class (`lrow`), not `rrow`, so tests and styles that mean "a device inside this rack" never pick them up. The filter text is not saved across panel opens. No data, rules or export change: a device in a rack has the same three fields as before.

#### 35.15.11 A photo of the rack (owner, 2026-12-01; Maps 0.10.0)

The owner asked: "I'd like the option for admins/managers to add a photo of the rack as well once the rack details panel appears." Whoever opens the rack next should see how it was built and labelled.

- **Where**: in the rack panel (side panel or bottom sheet), directly under the rack's label and note and above "N devices in this rack". With a photo: the picture at the panel's width, at most about 200 px tall, shown whole (contain) on the panel's neutral background with rounded corners. Tapping it opens it larger in the building photo's dialog (closes with X or Esc, never by a click outside). Without a photo: people who may add one see one quiet button "Add photo" (tooltip "A photo of this rack, for whoever works on it next"); everyone else sees nothing there.
- **Who**: ONLY admin and manager add, change or remove it. `canAddRackPhoto()` and `canSetUpSite()` both call one neutral test, `isAdminOrManager()`. Tech, warehouse and the read-only role see the photo and can open it larger, with no controls. It is allowed on a locked floor plan (a photo does not change the plan), not for read-only.
- **Controls with a photo**: "Change photo" and "Remove photo" as small buttons under the picture. Remove asks first. The form is the building photo's form (`pictureForm`): file input `accept="image/*"`, Ctrl+V on a desktop, preview before Save, closes only with X, Cancel or Save. Adding, changing and removing need a connection: offline, the form shows that at once and Save changes nothing; Remove says so in a toast and asks nothing. Toasts: "Rack photo added", "Rack photo changed", "Rack photo removed".
- **Storage**: shrunk in the browser to a JPEG with a long side of at most 1600 px (a rack photo is read for port labels), stored through PlanStore (file doc `kind: "rack"`, `mapId` the floor plan's container, chunk docs), plus an inline JPEG thumbnail (320 px long side, quality then size lowered until the data URL is under 9,000 characters). The rack's own doc in `loadout_map_items` gains `photo: { fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`, written through the journal like any other change to that doc, so other devices see it live. It is not an Undo step.
- **Showing it**: the panel shows the inline thumbnail at once (also offline). The full photo is read only when it is opened larger; offline and never seen on the device, the dialog says "The full photo could not be loaded. It opens without signal once it has been seen on this device."
- **Changing and removing**: changing deletes the old stored file after the new one is saved. "Remove photo" deletes the stored file and clears the field.
- **Removing the rack**: the existing Remove, "Remove all" and Undo are unchanged. A removed rack's undo state carries its `photo` (and only that state does: moves, resizes, relabels and the like never carry it, so undoing one cannot bring an older photo back). The photo's file is NOT deleted at that moment. The file ids of racks removed in this editor session are remembered; when the editor is left (the undo history is thrown away), the files of racks that are still removed are deleted, best effort and only when online. A file that any rack doc still points to is never deleted.
- **Guards**: `isKeptFile` also covers a rack photo (ids seen on a rack in this session, plus those of racks removed in this editor), so the plan-file clean-up after Remove floor plan never takes one. The after-move tidy-up never deletes files. When floor plans move between containers (`moveOne`), the file doc and chunks of each rack photo on that floor plan get the new `mapId` in the same batch (a small addition: one file doc read per photo).
- **Untouched**: turning the floor plan, moving, resizing, locking, relabelling the rack and putting devices in or taking them out do not write `photo`.
- **Output**: unchanged. The photo is not in the PDF, the picture or the CSV.
- **Rules**: unchanged. Read in the deployed Maps block (read only): the item shape check requires only `mapId`, `sheetId`, `type`, `x`, `y`, `size` and forbids nothing else; file docs have no shape check; chunk docs need `fileId`, `index`, `data`. Checked against the emulators with the current rules: an admin adds a rack photo (file doc, chunk doc and the rack's `photo` accepted) and removes it (field cleared, file and chunk deleted).
- **Demo**: the sample "IDF closet" rack (RACK-01 on "Ground floor east" of "Demo client 1") has a made-up photo drawn in code (a plain rack front with a patch panel, a switch and a UPS); no other rack has one. An older demo already seeded in a browser keeps its data and has no photo until a fresh browser or a cleared demo. `?demo=1&role=tech` shows the photo and no controls.

Choices where the brief was silent: the helper `isAdminOrManager()` is shared (the brief allowed a rename); the thumbnail and form code is the building photo's (`makeThumb` and `pictureForm` got a thumbnail-size option); the new buttons sit in the panel's own list of controls (class `racts`), "Add photo" being a small quiet button; the photo's Change and Remove buttons stay when the floor plan is locked; a rack removed while offline keeps its photo file for good (the clean-up needs a connection and is not retried); a photo added or changed while the rack is removed by someone else is deleted again. One fix on the way: an Esc that closes a dialog no longer also closes the side rack panel behind it. Not built: the photo in outputs, more than one photo per rack, annotating the photo.

Built in 0.10.0 in `maps/index.html` only; Loadout's `index.html`, `sw.js` and the rules are unchanged. Not deployed.

### 35.16 Client, building, floor (owner, 2026-11-30; build as Maps 0.3.0, after 0.2.0)

The owner wants to find a plan the way they think about a job: pick the client, then the building, then the floor. With twenty sheets in one map, a flat list is hard to use.

#### 35.16.1 The shape

Client > Map > Building > Floor > Sheet.

- **Client**: Loadout's client on the map (or "No client").
- **Map**: stays what it is, the client's site, and stays the unit for device labels (AP-01 is unique across the whole site), for live sync and for "All sheets" output. Most clients have one map; nothing forces that.
- **Building** and **Floor**: two plain text tags on each sheet. A floor can have several sheets (a level drawn in parts). They are NOT new collections and existing maps keep working untouched: their sheets simply start with no building and no floor.

#### 35.16.2 Data

- `loadout_map_sheets` gains `building` and `floor` (strings; empty = not set). Comparison is case-blind and space-blind, the spelling first used is kept (the same rule Loadout uses for brands and categories).
- `loadout_maps` gains `outline`: one small entry per sheet, `{ id, name, building, floor, order, devices, racks }`, rewritten together with `counts` whenever sheets or devices change in the editor. It lets the overview show buildings, floors and device counts from the map doc alone, including offline. A map with no `outline` yet (made before 0.3.0) gets it the first time an editor opens that map or its client page: load its sheets and items once, show the result, and save it back.
- Owner addition during the build: each `outline` entry also carries `fileName`, `page` (the page number in a multi-page file, 0 for a one-page file) and `editedAt` (ms: the last change to that sheet or to any device or rack on it), and the map doc carries `macs` (one entry per device with a MAC address) for the overview search.
- Building and floor order: the order of the first sheet that carries them (sheets already have `order`; Up / Down in the Sheets list moves them).
- No rules change (map and sheet docs have no shape check; confirm by reading the Maps block).

#### 35.16.3 The overview (replaces the flat Maps list)

- **Step 1, Clients** (`#maps`): one card per client that has a map: client name, then "2 buildings, 5 floors, 20 sheets, 46 devices, 3 racks" (only the non-zero parts, in that order). Maps with no client sit under one "No client" card. Search finds clients, maps, buildings, floors and sheet names and jumps straight to the match. "New map" stays here.
- **Step 2, Buildings** (`#client/<clientId>`): the client's buildings as cards: name, floors, sheets, devices, racks. If the client has more than one map, cards sit under a heading per map; each map heading carries "Edit map" (name and client, the 0.1.1 form) and "Add sheets". Sheets with no building appear as one card "No building set" with the line "Set a building and floor in the Sheets list". "New map for <client>" starts New map with the client filled in.
- **Step 3, Floors** (`#client/<clientId>/<mapId>/<building>`): each floor is a section with its sheets as rows: thumbnail, sheet name, "8 devices, 1 rack". Tapping a sheet opens the editor on it. Sheets with no floor sit under "No floor set".
- Owner addition during the build: each sheet row (and each Sheets list row and sheet search hit) shows the original file name on its own line under the sheet name, with ", page N" for a sheet from a multi-page file; every step has a "Sort by" control (Clients: Recently edited by default, Name, Most devices, Most sheets; Buildings and Floors: Plan order by default, Recently edited, Name, Most devices), remembered per step on the device, the unset groups always last.
- **Skipping what offers no choice**: a client with exactly one building (or none set) goes from step 1 straight to step 3; a building whose only floor has exactly one sheet opens that sheet. So a small job with one plan is still one tap from the client.
- **Where you are**: a breadcrumb at the top of steps 2 and 3 and under the map name in the editor, for example "Clients / <client> / <building> / <floor>"; each part is a link; it wraps on a phone and never scrolls sideways. Back goes up one level; Back in the editor returns to the floor list it came from.
- Cards follow the house rules: an odd last card spans the full width; nothing scrolls sideways from 320 px up.

#### 35.16.4 Setting the building and the floor

- **New map and Add sheets**: after the files are picked, two optional fields, Building and Floor, that apply to every sheet in that batch. Each is a pick-or-type list of the names already used on this map. (The expected way of working: add the sheets of one floor of one building in one go.)
- **Sheets list**: grouped under Building and Floor headings ("No building set" last). Each row shows its building and floor and has them in its edit fields. "Select" turns on ticks so several sheets can be given a building and a floor at once ("Set building and floor" for the ticked sheets). The 0.2.0 "Show devices" and the 0.1.2 scrolling rules stay.
- **Rename a building or a floor**: from its card or heading (pencil, tooltip); it rewrites the tag on every sheet that carries it. Renaming to a name that already exists on that map merges the two after a confirm that says so.
- **Sheet picker** in the editor: grouped under building and floor headings.
- Editors only (admin, manager, warehouse, tech); accounting browses read only.

#### 35.16.5 Output

- Equipment list page: rows grouped by building, then floor, then sheet, with Building and Floor shown; the counts at the top stay site-wide.
- "All sheets" PDF: pages in building, floor, sheet order.
- CSV: two new columns, `building` and `floor`.

#### 35.16.6 Built in 0.3.0

Built 2026-11-30 in `maps/index.html` only (about 2,620 to 3,520 lines). No
rules change: the Maps block has no shape check on map and sheet docs, and the
item shape check passes the new item fields (proven in the emulator with the
rules file loaded unchanged). Loadout's own `index.html` and `sw.js` are
untouched. Version 0.3.0 in the constant, the title, the meta tag, the list
badge and the account sheet.

What was built:

1. Routes: `#maps` (Clients), `#client/<clientId>` (Buildings),
   `#client/<clientId>/<mapId>/<building>[/<floor>]` (Floors; names
   URI-encoded; the floor part only scrolls to that floor), and the editor's
   `#map/<mapId>[/<sheetId>]` unchanged. "No client", "No building set" and "No
   floor set" use the route key `~none`; a name can never start with `~`, so it
   cannot collide. An unknown client, map, building or sheet falls back one
   level with a passive toast; an unknown floor stays on the building's floor
   list with a toast.
2. One helper, `normKey` (case-blind, space-blind), decides sameness for
   grouping, the pick-or-type lists, rename and merge. `cleanTag` keeps the
   spelling (spaces collapsed, 60 characters).
3. `outline` on the map doc: `{ id, name, building, floor, order, devices,
   racks, fileName, page, editedAt }` per sheet, fields in a fixed order so a
   JSON compare is a deep compare. Devices inside racks count as devices of
   their sheet; racks count as racks. Written by the same debounced path as
   `counts`, only when it changed, and only once the map, its sheets and its
   items have all loaded. Never `undefined`.
4. A map with no `outline`: the overview reads its sheets and items once (a
   `once` read added to both data layers; no listeners) and shows the result;
   an editing role saves it back, but only from a full read, never from the
   offline cache. Accounting sees the computed result and writes nothing. The
   editor also writes a missing or stale outline when an editor opens the map.
5. The overview: Clients step from the map docs alone (instant, offline), with
   search; Buildings step with cards per map heading (Edit map, Add sheets),
   "No building set" last with its hint, Rename on each named building card;
   Floors step with a section per floor (pencil to rename) and a row per sheet
   (thumbnail, name, file name, devices line, edited date). Skip rules apply
   on forward taps only (a client with one building or none set opens its
   floor list; a building whose only floor has one sheet opens the sheet).
6. Breadcrumb `nav aria-label="Where you are"` with hash links and the current
   level as text with `aria-current="page"`; it wraps. The editor keeps its
   48 px top bar: one line with the last two levels above the sheet name
   (links with a mouse), and the full trail in More (44 px links, ending with
   the sheet).
7. Back: the overview steps have a Back button one level up (skipping a client
   page that offers no choice). The editor's Back returns to where it was
   opened from (kept in memory for the session), else to the sheet's own
   building's floor list, else one more level up when that list offers no
   choice. Its tooltip names the place.
8. New map and Add sheets: Building and Floor pick-or-type fields appear once
   files are picked and apply to the whole batch. Add sheets also works from a
   map heading in the overview (the outline is extended there and then).
   "New map for <client>" starts with the client filled in.
9. Pick-or-type: a combobox with a listbox in the flow under the field (never
   clipped, no sideways scroll), arrow keys, Enter, Escape (closes the list,
   not the dialog), tap; 16 px, 44 px rows on touch; a typed name that matches
   a listed one takes the listed spelling.
10. Sheets list (the sheet picker): grouped under building (h3) and floor (h4)
    headings, "No building set" and "No floor set" last; each row (editors)
    has its Building and Floor fields; Select mode with ticks, "N sheets
    selected", Set building and floor (empty keeps each sheet's value; a Clear
    tick sets it to not set), Cancel. Up and Down still move a sheet in the
    order of the whole map. Rows still scroll above the footer.
11. Rename a building or floor from its card, section heading or Sheets list
    heading (pencil, tooltip); it rewrites the tag on every sheet carrying it.
    A name that already exists on the map asks "Merge into <name>?" first.
    Rack groups in Show devices are now headings like the type groups, with
    the rack's note beside the label (the 0.2.0 owner remark).
12. Output: "All sheets" PDF pages in building, floor, sheet order; the
    Equipment list groups rows under "Building: ... Floor: ..." lines and a
    "Sheet: <name> (<file>)" heading per sheet; the counts at the top cover the
    sheets in the PDF, as before. CSV gains `building`, `floor` (before
    `sheet`) and `file` (after it).
13. Demo: "Demo client 1" with "Main campus" (North building: Ground floor with
    two sheets and Floor 2; South building: Ground floor and a sheet with no
    floor; a site plan with no building), "Demo client 2" with a one-sheet
    "Corner shop", and the "Sample office" with no client, deliberately left
    without an outline (a pre-0.3.0 map). Each sheet reuses the generated plan
    with its own title line. Seeded per map id, so an older demo browser gets
    the new maps beside its own.

Owner additions made during the build (2026-11-30):

14. File names: wherever a sheet is listed (Floors step rows, Sheets list rows,
    sheet search hits) its original file name is its own muted line under the
    sheet name, with ", page N" for a sheet from a multi-page file; it wraps
    anywhere and carries the full name in a tooltip. Search also matches file
    names. The editor's top bar has no file name. Outline entries carry
    `fileName` and `page`. The Equipment list shows the file once beside each
    sheet heading; the CSV has `file`.
15. MAC address and install date: `mac` (stored `AA:BB:CC:DD:EE:FF`) and
    `installedOn` (`YYYY-MM-DD`) on device docs, never on a rack. Details has
    both after Note (optional, tooltips, no glow): the MAC field is 16 px
    monospace, accepts colons, dashes, dots, spaces or nothing, normalises on
    blur and save, blocks Save with "A MAC address is 12 characters, 0-9 and
    A-F.", and warns (without blocking) when another device on the map has
    the same address; the date is a native date field with a Today button.
    Read-only roles and locked sheets see plain text. Rack panel rows show
    "MAC ..." and "Installed <date>" when set. Undo and Redo cover both.
    Search finds a device by MAC with or without separators and opens its
    sheet on it (its rack's panel for a device in a rack). The Equipment list
    gains MAC and Installed columns (the Sheet column made way for the sheet
    headings; long notes wrap to three lines); the CSV gains `mac` and
    `installed_on`.
16. Sort by on all three overview steps: a labelled select and a direction
    button that names the order ("Newest first", "A to Z", "Most first",
    "First sheet first") with Reset when not the default. Clients: Recently
    edited (default), Name, Most devices, Most sheets. Buildings and Floors:
    Plan order (default), Recently edited, Name, Most devices; Floors sorts the
    sections and the rows inside each. Names sort case-blind and natural; the
    unset groups stay last; with several maps of one client the sort applies
    under each map heading. Remembered per step on the device (localStorage,
    try/catch). Each card and row shows "Edited <date>" as its last line.
    `outline[].editedAt` is the last change to the sheet or anything on it.

Choices where 35.16 was silent, and deviations:

- The Clients step sorts by Recently edited by default (owner addition 16);
  the client card lists its map names and "Edited by <name>, <date>".
- Building and floor counts on a client card count each map's buildings
  separately (two maps both with "Main" are two buildings).
- A map heading (Edit map, Add sheets) shows on the Buildings step even when
  the client has only one map, so both are always one tap away.
- The editor top line shows the client and the map name when the sheet has
  no building, instead of "No building set / No floor set".
- On a touch screen the editor's top line is text, not links: links in a
  15 px line cannot be 44 px targets, and the whole 44 px block opens the
  Sheets list as before. The full trail with 44 px links is in More.
- The Floors step reads that one map's sheets once for the thumbnails (cache
  first, works offline); the Clients and Buildings steps read nothing beyond
  the map docs.
- New map's Building and Floor lists offer the names used on the picked
  client's other maps (a new map has none of its own yet).
- A batch's floor takes the spelling of a floor already in that building, or
  of a floor elsewhere on the map when the building has none.
- Retagging and renaming are not undo steps (like a sheet's name). A merge's
  confirm says how to split again.
- Sheets get `filePages` (the file's page count) from 0.3.0, so ", page N" is
  right for page 1 of a multi-page file too; for older sheets the suffix
  shows when the page is not 1 or another sheet of the map uses the same file.
  Outline `page` is 0 for a one-page file.
- `editedAt` for a sheet already in the outline only moves when this device
  changes it (from the journal), so server clock skew never causes a write on
  an idle open; a sheet new to the outline (or a pre-0.3.0 map) takes the
  newest `updatedAt` of the sheet and its items.
- While someone keeps editing, the map doc is written at most once every 10
  seconds (any of `counts`, `outline`, `macs`); the waiting write lands when
  the 10 seconds are up, when the editor closes, or on `visibilitychange` /
  `pagehide`. The 20-second journal timer is unchanged.
- The map doc also carries `macs` (`{ mac, id, sheetId, label }` per device
  with a MAC) so the overview search can find a MAC from the map doc alone;
  written on the same path, with a deep compare.
- After editing a map's client in the overview, the page follows the map to
  its new client's page.
- The search box text stays when returning to Clients, so Back from a search
  hit lands on the same results.
- Not built: a live repaint of an open Sheets list on another person's change
  (as in 0.2.0, it repaints on its own changes).

### 35.17 Add building, floor plans, one place per client (owner, 2026-11-30; build as Maps 0.4.0)

The owner opened 0.3.0 with real data and it did not fit. They had made one map per floor ("<client> - Building 2 2F", "... Building 2 3F", "... Building 3 1F" and so on, one plan each), so the client page showed eight map headings, each with a lone "No building set" card and a hint to go and tag things inside the Sheets list. Their questions: "How do we add buildings? It should be simple with an Add building button at the top", and "Sheet for the map pdf or floorplan is bad naming".

0.3.0 got two things wrong: a building could only come into being as a side effect of tagging, somewhere else; and the "map" level between client and building is plumbing the owner should never see.

#### 35.17.1 The shape people see

Client > Building > Floor > Floor plan. Nothing else.

- **Floor plan** replaces "sheet" in every string a person sees (lists, buttons, tooltips, toasts, exports): "Add floor plan", "Floor plans", "Lock floor plan", "This floor plan / All floor plans", "Size of all devices on this floor plan". Code and collection names keep `sheet`.
- **Map** disappears as a thing people manage. Each client has ONE container (a `loadout_maps` doc) that holds all its buildings and floor plans; device labels are unique across it. The app is still called Maps. "New map", "Edit map", map headings and "New map for <client>" all go.
- A site that is not a Loadout client is still allowed: it is listed on the Clients step by its own name with a quiet "not a Loadout client" tag, and behaves the same.

#### 35.17.2 Data

- `loadout_maps` gains `buildings`: an ordered array of `{ name }`. It is the list of the client's buildings, including empty ones, in the order shown as "Plan order". A building name found on a floor plan but missing from the list (0.3.0 data) is appended the first time an editor opens the client.
- Floor plans keep `building` and `floor` (0.3.0). A building's identity is its name, compared case-blind and space-blind with the one existing helper.
- The client's container is its oldest `loadout_maps` doc (earliest `createdAt`). Its `name` is set to the client's name when it is created and is not shown anywhere for a Loadout client.
- No new collections. No rules change expected (confirm in the emulator).

#### 35.17.3 Clients step

- Primary button **Add client** (replaces New map): pick a Loadout client that has no plans yet (searchable list), or "Not a Loadout client" and type a name. It creates the container and opens the client page, where the next obvious thing is Add building.
- Cards, search and Sort by as in 0.3.0, with "floor plans" for "sheets".

#### 35.17.4 Client page (always shown; no skipping)

- Top row: the client's name, **Add building** (primary), Sort by, and Edit (pencil: change the client it belongs to, or the name of a non-Loadout site).
- **Add building**: a small form with one field, the building's name (required; a name already used is refused with a plain line). Save adds the card at once. No file is needed to make a building.
- Building cards: name, then "3 floors, 5 floor plans, 12 devices, 1 rack" (non-zero parts only; an empty building says "No floor plans yet"), then "Edited <date>". Tapping opens the building. A card menu (a 44 px "More" button with a tooltip, not opening the building): Rename, Move up, Move down, Remove (only when the building has no floor plans; otherwise the menu item is disabled with the reason).
- **Not in a building yet** (shown only when there is something in it): every floor plan of this client that has no building, including floor plans sitting in the client's other, older containers. Each row: thumbnail, floor plan name, file name, and when it comes from an older container that container's name as a caption ("from: <old map name>"), then the devices line, and a **Put in a building** button. "Select" allows several at once.
- **Put in a building** form: Building (pick from the client's buildings or type a new one, which is added to the list) and Floor (pick-or-type from floors already used in that building). For several floor plans at once the form is a short review table, one row per floor plan with its own Building and Floor fields (stacked cards under 640 px), with "Same building for all" above it.
  - The fields arrive pre-filled with a guess read from the old container's name and the floor plan's name: drop the client's name and any separators, then "Building <x>" (or "Bldg <x>") becomes the building and what is left becomes the floor ("Building 2 2F" gives Building 2 / 2F; "Building 3 Basement" gives Building 3 / Basement). No guess, no fill. The person can change every value before saving.
- **Moving between containers** happens as part of Put in a building, with no extra step: a floor plan that lives in an older container is moved into the client's container together with its devices, racks and stored file. Rules:
  - needs a connection; says so if offline and changes nothing;
  - one floor plan at a time, each as one atomic batch (floor plan doc, its items, its file doc and chunks all get the new `mapId`; `mapName` rewritten); with more than 450 documents the items go first in atomic groups and the floor plan doc last, so an interrupted move leaves the floor plan where it was, never half shown;
  - safe to run again after an interruption;
  - progress line "Moving 3 of 8 floor plans...";
  - a device label that already exists in the client's container gets the next free number, and the result says which changed ("AP-01 from 2F is now AP-07"), in a small dialog with OK, not a toast, when anything changed;
  - an older container left with no floor plans and no devices is deleted;
  - `counts` and `outline` are recomputed and saved for both containers.
- If the client has older containers with floor plans that ARE already in buildings (tagged in 0.3.0), a banner offers "Bring <n> floor plans from older maps into <client>" which moves them the same way keeping their building and floor.

#### 35.17.5 Building page (always shown; no skipping)

- Top row: building name, **Add floor plan** (primary), Sort by, Rename.
- **Add floor plan**: pick one or more PDFs (the existing picker, page ticks, progress line), a Floor field (pick-or-type) applying to the batch, names editable. The building is already known.
- Floors as headed sections ("No floor set" last), each with its floor plan rows: thumbnail, name, file name, devices line, "Edited <date>". Tapping a row opens the editor.
- Row menu (44 px "More" button): Rename, Change building or floor, Move up, Move down, Remove (only when nothing is placed on it, as today).
- Floor headings keep the rename pencil from 0.3.0.

#### 35.17.6 Editor

- Back returns to the building page.
- Top bar: "<building> / <floor>" over the floor plan's name; the picker lists the client's floor plans grouped by building and floor (0.3.0), titled "Floor plans".
- The list opened from the picker is now only for switching and for the 0.2.0 "Show devices"; adding, tagging and selecting several moved to the client and building pages. It links back to the building page ("Manage floor plans").
- More menu: "Edit map" and the map trail entries are replaced by the breadcrumb links.

#### 35.17.7 Old links

`#maps`, `#client/<id>`, `#map/<mapId>` and `#map/<mapId>/<sheetId>` keep working. `#client/<id>/<mapId>/<building>` from 0.3.0 opens that building.

#### 35.17.8 Built in 0.4.0

Built 2026-11-30 in `maps/index.html` only (3,526 to about 4,080 lines).
Loadout's own `index.html` and `sw.js` are untouched. No rules change: the
Maps block was read and every write of this release was run in the Firestore
emulator with the rules file loaded unchanged, as a tech (accepted) and as
accounting (refused). Version 0.4.0 in the constant, the title, the meta tag,
the list badge and the account sheet.

What was built:

1. Words: "floor plan" in every person-facing string (lists, buttons,
   tooltips, toasts, aria labels, the PDF list page, Output). 91 strings of
   0.3.0 said "sheet"; none of 0.4.0 does (reworded, or gone with the screens
   they belonged to). "Map" is no longer a thing people manage: New map, Edit
   map, map headings and "New map for <client>" are gone. The CSV column
   `sheet` is now `floor_plan` (nothing documented reads it).
2. One container per client: the client's oldest `loadout_maps` doc by
   `createdAt`, ties by id; a doc still waiting in the journal (no server
   time) counts as the newest, so it never displaces one that exists. A
   site that is not a Loadout client is its own container, routed as
   `#client/~site-<mapId>` and listed by its own name with a quiet "Not a
   Loadout client" tag.
3. `buildings` on the container (`[{ name }]`, Plan order). ONE helper,
   `buildingNames`, feeds every card, pick list and picker group: the
   client's container's list, then the lists of its other containers (two
   clients put together by Edit), then building names found on floor plans.
   An editor's visit writes the merged list back to the client's container
   and empties it on any other container, so a renamed or removed name
   cannot come back from there.
4. Clients step: Add client (a filtered list of Loadout clients that have no
   floor plans yet, or "Not a Loadout client" with a required name; a site
   name already used is refused). It makes the container and opens the
   client's page. Cards, search and Sort by as in 0.3.0 with "floor plans";
   "No client" is gone.
5. Client page (always shown): Add building (one required field with the
   amber glow; a name already used, case-blind and space-blind, is refused),
   Sort by, Edit. Building cards with "3 floors, 5 floor plans, 12 devices,
   1 rack" or "No floor plans yet", then "Edited <date>", and a More menu:
   Rename (a name already used asks to merge, as in 0.3.0), Move up, Move
   down, Remove (only when empty; otherwise disabled with the reason). "Not
   in a building yet" lists every floor plan of the client with no building,
   from all its containers, with "from: <old map name>" for one kept in an
   older container, a Put in a building button, and Select (Select all, Put
   in a building, Cancel). The banner "Bring <n> floor plans from older maps
   into <client>" appears when older containers hold floor plans that
   already have a building.
6. Building page (always shown): Add floor plan (the 0.1.x picker with page
   ticks and names, a pick-or-type Floor for the batch; the building is the
   page's), Sort by, Rename. Floors as sections with the 0.3.0 rename pencil,
   "No floor set" last; rows with thumbnail, name, file name, from: caption,
   devices line, Edited; a row More menu: Rename, Change building or floor,
   Move up, Move down, Remove (only when nothing is placed on it).
7. Put in a building: one floor plan gets Building (required, glow) and
   Floor; several get a review table, one row each (stacked cards under 640
   px) under "Same building for all". Fields arrive with the guess; Change
   building or floor arrives with the floor plan's own values. A building
   typed there joins the client's list. When at least one floor plan comes
   from an older container, the form says before Save: "Devices keep their
   labels unless a label is already used for this client. Those get the next
   free number, and you will see the list." (the banner's form always says
   it; it is not shown when every floor plan is already in the client's
   container, since nothing can be renumbered then).
8. The guess, `guessTags(client, oldMapName, floorPlanName)`, a pure
   function: drop the client's name (case-blind, any spacing or separator)
   and the separators " - ", ":", "/", "_", "|", ","; "Building <x>" or
   "Bldg <x>" (also "Bldg." and "#") becomes "Building <x>" (a single letter
   upper-cased); what is left is the floor. The old map's name is read first;
   when it leaves no floor, the floor plan's own name gives one. No building
   word, no guess. Twelve unit cases in the test suite.
9. The move (Put in a building, the banner), per floor plan, in this order:
   (a) the journal entries waiting for that floor plan, its items and both
   containers are sent and confirmed first, else it refuses with a plain
   line; offline it refuses before changing anything; (b) read from the
   SERVER: the floor plan doc, its items (`mapId` = old, `sheetId` = it), its
   file doc (chunk ids from its `chunks`; the bytes are not read); (c) new
   labels decided for any device or rack whose label the client's container
   already uses: one above the highest number of that prefix ("AP-01 from 2F
   is now AP-07"), a label outside the pattern gets " (2)"; devices in a
   renamed rack get the new `rackLabel`; (d) one `writeBatch` of updates
   only: each item `mapId` (and `label`, `rackLabel` when changed), the floor
   plan `mapId`, `mapName`, `building`, `floor`, `order` (after the client's
   last), the file doc and every chunk doc `mapId`. Ids, `createdBy`,
   `createdAt` and `updatedAt` stay. Over 450 docs: items first in batches of
   450, then the floor plan, file and chunks last; (e) the floor plan doc is
   read back from the server and its `mapId` checked; (f) only then the local
   caches are updated. After all floor plans: every container touched is read
   from the server; an older one with zero floor plans and zero items is
   deleted (that doc only, any journal entry for it dropped first); the
   others get `counts`, `sheetCount`, `outline`, `macs` (and a missing
   `thumb`) recomputed. The move bypasses the journal. A failure shows the
   error in the form with Retry; floor plans already moved stay moved, the
   one that failed and the rest stay where they were; Retry is safe (a floor
   plan already in place only gets its building and floor checked) and the
   result lists the labels renumbered by both tries. The label result is a
   dialog with OK; with no label change it is a toast.
10. Old links: `#maps`, `#client/<id>`, `#map/<mapId>` and
    `#map/<mapId>/<sheetId>` work; a `#map` link to a floor plan that moved
    follows it (outlines first, then its own doc);
    `#client/<id>/<mapId>/<building>` opens that building whatever the map
    id; `#client/~none` opens the one site when there is one, else Clients.
11. Editor: Back goes to the floor plan's building page (the client's page
    for one in no building). Top line "<building> / <floor>" over the name.
    The picker is titled "Floor plans": the client's floor plans from all its
    containers grouped by building and floor, Open and Show devices only, and
    "Manage floor plans" to the building page. More: the trail, Floor plans,
    Lock floor plan, size of all devices, keys, account, Back; no Edit map.
12. Output: file names and the PDF title use the client's (or site's) name;
    the list page shows that name instead of the "Client:" line and says
    "Floor plan: <name>"; "This floor plan / All floor plans". The "All floor
    plans" PDF, the Equipment list page and the CSV list buildings in Plan
    order (the client's `buildings` list, so Move up / Move down change it),
    through one helper (`orderedGroups`, fed by the same `buildingNames` the
    client page sorts by); a building not on the list follows in
    first-floor-plan order and "no building" comes last. Floors and floor
    plans inside a building keep their 0.3.0 order.
13. Demo: "Demo client 1" (North building with three floor plans and a rack,
    an empty Annex, a site plan in no building), "Demo client 2" (five older
    one-plan containers named in the "<client> - Building 2 2F" style, one
    without outline, duplicate labels, a rack), "Sample office" (not a
    Loadout client), and "Demo client 3" with nothing (for Add client).
    Seeded once per id and remembered, so a container the move deleted stays
    deleted.

Choices where 35.17 was silent, and deviations:

- The client's container is the oldest doc even when that is an old
  "<client> - Building 2 2F" map; its name is not changed (it is not shown
  for a Loadout client).
- Floor plans in older containers show everywhere with the client's own
  (cards, counts, building pages, search, picker), marked "from:", so nothing
  disappears before it is moved; device labels are only unique once moved.
- Change building or floor on a floor plan in an older container moves it,
  like Put in a building (one code path).
- Renaming a building to another building's name merges, after the 0.3.0
  question.
- Move up / Move down need the Plan order sort, first to last; otherwise the
  menu item is disabled with that reason. Floor plan order is client-wide:
  the floor's list is reordered in place and every floor plan renumbered.
- Remove of a floor plan re-reads its items first; its plan file goes only
  when no other floor plan anywhere uses that file (a query by `fileId`),
  which also covers a file shared with a floor plan that moved.
- Next free label = one above the highest of that prefix in the client's
  container, not the lowest gap, so an earlier renumbering never takes a
  later floor plan's own label.
- The client card counts buildings including empty ones; floors are counted
  per building.
- Offline refusal is checked in the demo too, so it can be tested there.
- Edit on a client whose floor plans are still in several containers cannot
  turn it into a site (it would split it); the form says to put them in
  buildings first. Picking another Loadout client that already has floor
  plans puts the two together (the older container wins).
- Menus close on a click or tap outside, Tab, Escape or a page scroll, and
  follow a window resize.
- The review table opens with no field focused, so no list covers it.
- Test aids on a local host only: `MapsTest.guessTags` and friends, a
  demo-store `failOn` (the n-th batch fails), and in emulator mode
  `MapsTest.net(off)` with a `window.__mapsBeforeMove` hook.

### 35.18 Reaching the edges, and Zoom to area (owner, 2026-11-30; Maps 0.5.0)

Owner feedback on desktop: zooming the plan is hard, you cannot see the edges of the plan when zoomed in because it stops moving, and a second kind of zoom, where you draw a free rectangle with the mouse, would help.

**35.18.1 Reaching the edges (a fix)**

- Panning used to keep the plan's centre inside the view, so zoomed in only the strip of plan within one view-width of its centre could ever be seen. Now, at every zoom level, any point of the plan, each corner included, can be brought to the middle of the view, and the plan can never be pushed completely out of sight.
- In numbers: the plan's left edge can sit anywhere from half a view width to the left of the view's left side, up to the view's middle; the same for top and bottom. It is one rule (`clampPan`) and every way of moving the view goes through it: mouse drag, touch drag, wheel, pinch, the + / - buttons and keys, Fit, double tap, "centre on this device" from the floor plan list, and a window resize.

**35.18.2 Zoom to area**

- A fourth button in the zoom group (with +, - and Fit): "Zoom to area", a dashed rectangle with a small magnifier, 44 px, tooltip "Zoom to an area: drag a box around what you want to see (Z)". It shows only where the main pointer is a mouse or pen (`@media (hover: hover) and (pointer: fine)`). Phones and tablets keep pinch and do not get the button.
- Pressing it, or pressing Z when no text field has focus, arms the tool: the button looks pressed (`aria-pressed`), the cursor over the plan is a crosshair, and the hint line shows "Drag a box around the area to zoom in. Esc cancels." where the "Tap the plan to place it" hint shows.
- While armed, a mouse or pen drag anywhere on the plan draws a box (accent outline, 2 px, light see-through fill, drawn on the screen so it is the same thickness at any zoom). It beats everything else: it does not select, move or place a device and does not pan, even when the drag starts on a device.
- On release the view zooms so the box fills the view as far as its shape allows, centred, never past the maximum zoom. The tool then turns itself off: one use per press.
- A box under 8 px on either side counts as a click: zoom in one normal step (x1.5, as the + button) at that point, and the tool turns off.
- Esc, pressing the button again, pressing Z again, switching floor plan, or leaving the editor turns it off with no zoom. Arming it disarms an armed tray tile; arming a tray tile disarms it.
- Shift + mouse drag on the plan draws the same box and zooms the same way, without arming. A drag that starts on a device keeps its old meaning with Shift held (it moves the device), so Shift + drag is left out there. Shift + arrow still nudges.
- It works on a locked floor plan and for the read-only role: it only changes the view and saves nothing.
- Zoom never animates anywhere in Maps, so there is no animation to switch off for reduced motion: the view jumps to the new place.
- Touch drags never draw the box.
- Keys list (Keyboard keys in More) gains "Z" and "Shift + drag".

Choices where the brief was silent:

- One tap-size zoom step for a tiny box is x1.5, the same as the + button (double click and double tap stay x2).
- The tiny-box point stays under the pointer (like wheel zoom), rather than moving to the middle.
- A double click right after a Zoom to area click does not zoom a second time.
- Esc while a box is being drawn cancels the box and turns the tool off.
- The box is sized against the whole view, even when the rack panel covers part of it.
- Z is plain Z only (Ctrl+Z is still undo, Ctrl+Shift+Z redo); Shift+Z and Alt+Z do nothing new.
- The "centre on this device" move may stop up to half the side panel's width short of the exact centre for a device on the far right or bottom edge, because the plan edge can only reach the view's middle.

**35.18.3 Floors as cards on the building page**

- Owner: "The floors inside the building should probably be 3 across columns of cards instead of rows width wise."
- The building page is one grid with one card per floor, in the floor order the Sort by control gives ("No floor set" stays last). Three across from 1000 px of the page's own width, two across from 640 px, one across below that. No sideways scroll from 320 px.
- A short last row fills the width: at three across the grid has six tracks and a card spans two; one card left over spans six, two left over span three each. At two across a lone last card spans both.
- Each card has the floor's name as its heading with the rename pencil. A floor with one floor plan shows its thumbnail at the card's full width (the usual placeholder when there is none), then the floor plan's name, file name, devices, "Edited <date>", and its More button in the corner. The whole floor plan area opens the editor; the pencil and More do not.
- A floor with several floor plans lists them inside its card as compact rows (small thumbnail, name, file name, devices, edited, own More button), each opening its own floor plan. The floor's own "Edited <date>" sits by the heading on these cards; on one-plan cards it is the floor plan's line.
- Unchanged: Sort by, keyboard order (pencil, floor plan, More), focus rings, names and tooltips, the read-only role (no pencil, no More), long names wrap. The client page is not changed.

### 35.19 Turning a floor plan (owner, 2026-11-30; Maps 0.6.0)

Owner: "Allow the ability to rotate the floor plan as well and save that rotation too." Scans often arrive sideways.

- Quarter turns only: 0, 90, 180 or 270 degrees clockwise. No free angle.
- Saved per floor plan, for everyone: the field `turn` on the floor plan's doc in `loadout_map_sheets` (missing = 0). It goes through the journal and the debounced write like every other change to that doc, works offline, and reaches other devices through the live listener: a device that has the floor plan open draws it again at the new turn.
- The rule that holds it together: turning a floor plan never rewrites a device. Devices keep `x`, `y` as fractions of the page as shown after the PDF page's own /Rotate, exactly as stored since 0.1.0. One pair of helpers (`turnPt`, `unturnPt`) converts between that unturned page and the turned page on screen, and everything that shows or edits a position goes through it: drawing, hit testing, placing from the tray (drag and tap), moving, the resize handle, arrow-key nudges (Left moves left on screen), dropping onto a rack, Take out (beside the rack on screen, inside the page), centring on a device from the floor plan list, the PNG, the PDF and the CSV. A clockwise quarter turn of a point, origin top left: 90 gives (1 - y, x), 180 gives (1 - x, 1 - y), 270 gives (y, 1 - x); the tests check this against pdf.js's own conversion. Why: one small write instead of rewriting every device, so two phones cannot race and nothing ends up half turned, and a phone still on an older cached version keeps showing a consistent unturned plan.
- Device pictures and label chips stay upright on screen; a switch or UPS stays wide. Sizes do not change (a percent of the page's long side, which a quarter turn keeps).
- Drawing: pdf.js draws the page at (own rotation + turn) mod 360, the stage's width and height swap at 90 and 270, and the view goes to Fit after a turn. The drawn canvas is remembered with its turn (`S.drawnTurn`) so a turn from anywhere (here, Undo, another device) draws it again. Memory use is unchanged: one temporary canvas while drawing, as before.
- Thumbnails: when an editor's device draws a floor plan at a turn its stored thumbnail was not made at, it remakes the thumbnail the same way an upload does (200 px long side, JPEG) and writes `thumb` with `thumbTurn`; the container's `thumb` follows when it was that floor plan's. So the building page's cards and the picker show it the right way up, and if the plan could not be drawn at the time, the next editor who draws it remakes it. This write is not an undo step.
- Controls: a Turn button in the zoom group after Fit and before Zoom to area (a page with a clockwise arrow, 44 px, tooltip "Turn the floor plan a quarter turn. Saved for everyone. (R)"), shown only where the main pointer is a mouse or pen (`@media (hover: hover) and (pointer: fine)`, like Zoom to area). Review change: a turn is saved for everyone, and on a touch screen a tap near the zoom column can be snapped onto a nearby button, so phones and tablets do not get the button; their zoom column stays +, - and Fit as in 0.5.0, and they turn from More. More gains Turn left and Turn right, for everyone who can edit. Desktop keys R (right) and Shift+R (left), not while a text field or the rack panel has focus. A passive toast "Floor plan turned. Saved for everyone."; the status line shows the write as usual. Undo and Redo cover a turn as one step.
- A locked floor plan cannot be turned: the button and the More entries are disabled with the tooltip "Unlock the floor plan to turn it.", and R shows that line as a toast. The read-only role does not see the button or the entries, like Undo and Lock.
- A device being dragged when a turn arrives from another device: the drag is dropped where it started and nothing measured against the old turn is written.
- Output: the PDF page comes out turned (its rotation set to own + turn) with devices, labels and rack count badges upright on it, through the same /Rotate and MediaBox maths as before (the devices are handed to it at their turned spots). The Equipment list pages are unchanged. The PNG is the turned view. In the CSV, `x` and `y` are the position as shown (after the turn), and a new last column `turn` holds the floor plan's value.
- Existing floor plans have no `turn` and behave exactly as before. No data migration. No rules change: floor plan docs have no shape check (checked in the emulator: `turn` and `thumbTurn` are accepted).

Choices where the brief was silent:

- `thumbTurn` is a second new field, so any editor can tell that a thumbnail is out of date and remake it on the next draw, on any device.
- The CSV's `turn` column is the last column, so readers of the old columns by position are not broken.
- A redraw of the same floor plan at a new turn keeps the selected device selected.
- The More entries' tooltips drop "(R)" / "(Shift+R)" on touch screens, where there is no keyboard.
- R is ignored while focus is inside the rack panel, as the other plan keys are.
- On a phone held sideways (568 x 320) even the three zoom buttons do not fit one column above the tray (in 0.5.0 Fit ran under it), so the group is a grid that starts a second column to the left when the plan area is too short.
- Turning a floor plan updates its "Edited" time (the container's outline), like any other change to it.

#### 35.19.1 Built in 0.6.0

Built 2026-11-30 in `maps/index.html` only; Loadout's `index.html` and `sw.js` and the rules are unchanged. Tested headless (outside the repo, made-up demo plan and a made-up rotated test PDF only): the turn suite (the rule that devices are never written, same spot of the drawing as pdf.js at 90, 180 and 270, four turns back to the start, every editing action on a turned plan, reload, Undo and Redo, keys, locked and read-only, PDF pages at own + turn including pages with their own /Rotate 90 and 270 and an offset CropBox, CSV, PNG, thumbnail), the layout check at 320 x 568, 568 x 320, 390 x 844, 1280 x 600 and 1440 x 900, and a live check in the emulators (a second person's screen turns, an offline turn is written when back online). Not deployed.

### 35.20 Site picture: tap a building on the aerial view (owner, 2026-11-30; build as Maps 0.7.0, after 0.6.0)

The owner sent an aerial photo of a client's campus (several buildings around a circular drive) and asked: the client page should show something like it above the Buildings section, and "we need the ability as an admin to trace around each building or make each building interactive so if we click on the building on the aerial map it brings us to the correct building page."

#### 35.20.1 What people see

- On the client page, above "Buildings": the client's **site picture** (an aerial photo, a site drawing, any image), with each traced building outlined on it and labelled with its name. Tapping or clicking a building opens that building's page, the same as its card. The building cards below stay exactly as they are.
- The picture is shown whole (never cropped), as wide as the page allows, at most about 640 px or 70 percent of the window height tall, centred. A "Hide picture" / "Show picture" control beside its heading is remembered on that device only.
- Each outline: a clear line and a light fill in the app's accent colour that stay readable on dark and light imagery (white halo under the line); the building's name on a white chip with dark text at the outline's middle. Hover or keyboard focus strengthens the fill and shows a pointer. Each outline is a real link ("Open <building>") reachable with Tab, with a visible focus ring.
- A building with no outline is simply not on the picture; its card still works. A client with no picture shows nothing here to people who cannot add one.
- Read-only role (accounting) and techs see and use the picture; they do not get the editing controls.

#### 35.20.2 Who can set it up

Admin and manager only (the owner said "as an admin"; Loadout's manager role is the admin's stand-in). This is a screen rule, not a new security rule: the client's doc is already writable by every editor.

#### 35.20.3 Adding the picture

- No picture yet: admins and managers see one slim card above Buildings: "Add a site picture", with the line "An aerial photo or a site drawing. Trace each building on it and people can tap a building to open it."
- The form takes one image: pick a file (JPG, PNG, WebP), or on a desktop paste a screenshot (Ctrl+V) while the form is open. It shows a preview before saving. The form closes only with X, Cancel or Save.
- Before saving, the image is made smaller in the browser: long side at most 2400 px, JPEG. It is stored the way plan files are stored (the existing PlanStore: one file doc plus chunk docs), and it opens without signal once it has been seen on that device.
- The client's container doc gains `site`: `{ fileId, fileName, w, h, updatedAt, updatedBy, updatedByName }`.
- "Replace picture" asks whether to keep the outlines (same view, better picture) or clear them. "Remove picture" confirms, says how many outlines go with it, and removes the stored file.

#### 35.20.4 Tracing a building

- "Trace buildings" (admin, manager) turns on tracing on the picture. A line above the picture says what to do at each step. The picture gets as much room as the page allows while tracing.
- Step 1, which building: a short list of the client's buildings, those without an outline first; "New building" adds one by name (same rule as Add building: a name already used is refused).
- Step 2, the outline: click (or tap) each corner of the building, going around it. Each click adds a corner and the line follows. Finish by clicking the first corner again, by double click, by Enter, or with the Done button. "Undo corner" (button, Backspace) takes the last corner back. Esc or Cancel drops the outline. At least three corners.
- The finished outline shows at once with the building's name. Tracing stays on so the next building can be done straight away.
- Changing an outline (tracing on): click an outline to select it; drag a corner to move it; drag the small mark in the middle of an edge to add a corner there; a selected corner is removed with Delete or its "Remove corner" button (never below three). "Trace again" starts that building's outline over; "Remove outline" takes it off (the building itself stays).
- "Done tracing" leaves tracing. Every change saves by itself like everything else in Maps (journal first, then the cloud), and other devices see it live.
- Works with mouse, pen and touch; corners have 44 px hit areas on touch. No sideways scrolling from 320 px. On a phone tracing is possible but the form says it is easier on a bigger screen.

#### 35.20.4a Magnet (owner, same day: "a magnet trace to make it easier would be nice if possible too")

A "Magnet" switch in the tracing bar, ON by default, remembered on that device. With it on, the outline is pulled to the building's edge in the picture, so corners do not have to be hit exactly.

- **Corners snap.** The point that a click would add is moved to the strongest edge or corner in the picture within a small reach (about 12 px on screen). The pointer shows where the corner will land before the click (a small ring on the snapped spot).
- **The line follows the edge.** Between the last corner and the pointer, the preview line runs along the edges in the picture instead of straight across (the "magnetic lasso" / live-wire method: the cheapest path over an edge-strength map from the last corner). A click keeps that path and it is tidied into as few corners as describe it (line simplification, tolerance about 2 px on screen), so a wall with a jog in it needs one click, not three. If the followed path would be much longer than the straight line (more than about 1.6 times) it is not trusted and the straight line is used.
- Holding Alt while clicking, or switching Magnet off, places an exact corner with a straight line.
- Touch has no pointer to follow: each tap snaps to the nearest edge and the stretch from the previous corner follows the edge when the tap lands.
- How: one working copy of the picture, long side at most 1024 px, turned to grey, with an edge-strength map (Sobel or similar) built once when tracing starts. The path search runs once per placed corner (limited to a window around it, or in a worker made from inline code; no extra file, no library), and moving the pointer only reads the result. Budget: no freeze longer than about 150 ms after a click on a mid-range laptop; pointer movement stays smooth.
- It is a helper, not a promise: it works where the roof stands out from grass or pavement, and less well under trees and in hard shadow. Every corner can still be dragged afterwards. The tracing bar says so in one short line the first time ("Magnet pulls the line to the building's edge. Hold Alt for an exact corner.").
- Corners dragged later (adjusting a finished outline) snap to edges too while Magnet is on; Alt drags freely.

#### 35.20.5 Data

- Outlines live inside the client's `buildings` list, so they follow rename, move up / down and remove: each entry may carry `outline`, a flat list of numbers `[x0, y0, x1, y1, ...]`, each a fraction 0..1 of the picture's width and height (at most 60 corners).
- Renaming a building keeps its outline. Merging two buildings keeps the outline of the one being kept, or takes the other's when it has none. Removing a building (only possible when it is empty) says that its outline goes too.
- No new collections. The picture's file doc carries `mapId` like a plan file. It must never be removed by the "no floor plan uses this file" clean-up.
- Rules: expected unchanged. Check the file and chunk shape rules accept the picture's docs in the emulator; if they do not, stop and report.

#### 35.20.6 Demo

The demo gets a made-up site picture (drawn in code, no real place) for one demo client, with two buildings traced and one not, so every state can be seen and tested.

#### 35.20.7 Not in 0.7.0

Zooming into the site picture, more than one outline per building, the site picture as a page of the PDF export, device counts on the outlines.

#### 35.20.8 Built in 0.7.0

Built 2026-11-30 in `maps/index.html` only; Loadout's `index.html` and `sw.js` and the rules are unchanged. Choices made where 35.20.1 to 35.20.7 were silent:

- Who: one helper, `canSetUpSite()`, true for the `admin` and `manager` roles (the `loadout_users` role Maps reads at sign-in). Everyone else who can open the client page gets the picture, the links and Hide picture, and no Trace, Replace or Remove.
- Storage: the picture goes through `PlanStore.put` like a plan file; its file doc also carries `kind: "site"` (the rules have no shape check on file docs; the chunk docs keep the checked shape). `mapId` is the container that carries `site`: the client's own container when the picture is added. `PlanStore.read` reads it without taking the place of the plan file kept in memory. `site.updatedAt` is a time in ms from the device, because the journal turns only whole fields into server time.
- Never deleted by mistake: the plan-file clean-up after Remove floor plan skips any file that is a client's site picture (even if a floor plan names it), and the clean-up after a move never deletes an older container that carries a picture. When two clients are put together by Edit, the picture stays on the container that has it (`siteHost`: the oldest container with a `site`).
- Outlines: `writeBuildings(c, names, over)` is the only writer of `buildings`; it carries each entry's `outline` by the building's key, and `over` changes one (a trace, a rename, a merge, a cleared picture). Audited writers: Add building, Rename (the outline follows), merge (the kept building's outline, else the merged one's), Move up / down, Remove (the confirm says the outline goes), New building while tracing, Put in a building and Bring in (the names typed in the form are added through it), the first-open append of names found on floor plans, Replace picture (clear) and Remove picture. Two people changing outlines of one client at the same second: the last whole-list write wins, as for the building list since 0.4.0.
- Screen: the picture has its own place between the page head and the cards, so the live repaints of the cards never rebuild it (no flicker; keyboard focus is kept). The box takes its shape from `w` / `h` (CSS aspect-ratio) before the picture loads; at most 640 px or 70 percent of the window tall; while tracing, up to the window height less 150 px. Name chips are placed by the script inside the picture, nudged up or down when they would cover a neighbour's, then shortened (the full name stays in the outline's tooltip and in its link name "Open <building>").
- Remembered on the device (localStorage, inside try/catch): Hide picture per client (`loadout.maps.siteHidden.<client>`), the Magnet switch (`loadout.maps.magnet`, "1" when switched on; off otherwise), and that the first-time Magnet line was shown (`loadout.maps.magnetTip`, set when tracing ends the first time).
- The picture form: JPG, PNG or WebP up to 40 MB in; out a JPEG at quality 0.86, 2400 px on the long side at most, white under a transparent PNG. Replace asks keep or clear only when there are outlines, and that choice is required (it glows until set). Adding, replacing and removing need a connection (an upload or a file delete), like adding floor plans; outlines save offline.
- Tracing: Undo corner takes back what the last click added (with Magnet one click can add several corners). A double click is a second click within 350 ms and 4 px of the first. Trace again keeps the old outline until the new one is finished. Remove outline asks first. "Done" in an outline goes back to the building list; Esc there clears the selected corner, then the selection; Esc in the building list ends tracing. On touch, while an outline is selected the picture does not scroll the page (corners 44 px); otherwise a swipe over the picture scrolls as usual.
- Magnet as built: a grey working copy (long side 1024 px at most), a 1-2-1 blur, Sobel edges with the strength capped at the top 2 percent of the picture (never under 6 times the median, so grain does not count everywhere), and a Harris corner map on the same capped strength. A corner snaps to the nearest clear corner peak within about 12 screen px (distance-weighted, small ripples ignored, and it must beat any other peak there by 1.5 times), refined to a fraction of a pixel; else to the nearest strong edge within about 6 screen px; else it stays where it was clicked. The path search (Dijkstra with a bucket queue over a step cost of 1 + 40 (1 - strength)^2) runs from each placed corner in a worker made from the page's own code (in the page when a worker cannot start). The kept path is simplified at 2 screen px, bends on a picture corner go to it exactly, bends within 3 px of each other are one, and the straight line is used instead when the path is more than 1.6 times the straight line, bends more than min(6, 2 + length / 40) times, strays more than an eighth of the stretch's length from it, or does not run on a clearly stronger edge than the straight line does. The closing stretch follows the edge too. It works on brightness only.
- **Magnet starts off (a change from 35.20.4a, after a test on the owner's real photo).** Five roofs of the client's aerial photo (clean edges, a long wing with jogs, a wing beside trees, the flat dark block, a roof under a drawn map label) were traced from the same human-like clicks (5 to 10 picture px off each careful corner, fixed seed) with Magnet on and off. Off, the outline stayed within the click error (mean 2 to 4 px from the true outline, worst 8 to 14). On, it was never better and often worse: corners pulled up to 50 px onto paving corners, a drawn label letter and a neighbouring roof, two corners merged into one, and extra bends (mean 3 to 6 px, worst 13 to 34); over five click seeds, its corners landed further from the true ones than the clicks themselves. No snapping rule tried (corners, edges only, several reaches) beat plain clicks there by more than about 1 px on average, and every one had worse outliers. So the switch is off until someone turns it on (remembered on the device), and its tooltip says it helps on a clean site drawing and to check each outline on a photo. The rules above were made stricter on the way (they made it less harmful, not better than off).
- Found by that test: two corners of a small jog are often only a few screen pixels apart, and the first rule for a double click (8 px, 400 ms) finished the outline early. A double click is now a second click within 4 px and 350 ms, as a system double click.
- Measured on this machine (headless Chromium): the edge map 50 ms on a 900 x 600 picture and about 130 ms on the 1793 x 1670 photo, once, when Magnet is switched on in tracing (the blur was made separable to get there; it was 177 ms); the path search about 30 ms in the worker; click to settled line under 2 ms; two clicks back to back 26 to 29 ms; pointer move to painted frame 35 ms at worst. On a generated high-contrast L with a jogged wall, clicks 8 px off each corner landed 0.12 to 0.13 px from it, and the two end points of the jogged wall alone gave its four corners within 0.13 px; on a generated low-contrast grainy picture the outline kept 4 corners at 0.99 times the clicked perimeter.- Demo: "Demo campus" (a made-up client, `demo-client-4`) with a site picture drawn in code, Main hall and Library traced, Workshop not.

Tested headless (outside the repo, generated pictures only): the site picture suite in demo mode, 76 of 76 (who sees what, add by file and by paste, 2400 px, reload, no jump, 320 to 1440 px, every way to finish and cancel a trace, fractions at 320, 800 and 1440 px, click, tap and keyboard, adjusting, rename, merge, move, remove, Put in a building and the first-open append, tech and read-only, Hide picture, replace keep and clear, remove, the plan-file clean-up, Magnet on the L and on the grainy picture, chips of crowded neighbours) and in the emulators with the current rules, 14 of 14 (admin's file, chunk and buildings writes accepted, a tech's direct writes of the same shapes accepted, a second person sees a new outline live, an offline trace kept and synced later, opens with no connection once seen, says so plainly when never seen). Regressions: V4 desktop 122/122 and phone 122/122, F5 40/40, A4 desktop 56/56 and phone 53/53, T6 88/88, Z5 62/62 (T6 and Z5 after their version string was moved to 0.7.0). Not deployed.

#### 35.20.9 Change building (owner, 2026-11-30; Maps 0.8.0)

The owner asked: "Are we also able to change the building a trace is tied to in case we make a mistake?" Until now the only way was Remove outline and trace again.

- With an outline selected in tracing, the bar that offers "Trace again" and "Remove outline" also offers "Change building" (tooltip: "Give this outline to a different building"). Same people as the rest of tracing: `canSetUpSite()` (admin, manager).
- It opens a small form: "This outline is on <current building>. Which building should it be on?" with the client's buildings as a pick list (one choice required, glowing until set). The current building is not offered. Buildings with no outline come first; a building that already has one carries the quiet tag "has an outline". "New building" takes a name under the same rule as Add building (a name already used is refused with a plain line). The form closes only with X, Cancel or Save.
- A building with no outline: Save moves the outline to it. The old building keeps everything else and simply has no outline now.
- A building that has an outline: before Save the form says "<target> already has an outline. Saving swaps the two outlines." and the button reads "Swap outlines". Saving exchanges the two (the usual mistake is two buildings traced the wrong way round).
- One write through `writeBuildings` (one `over` entry per building), so it is journaled, seen live on other devices and works offline. Nothing else about a building changes: floor plans, order and name stay.
- After saving the moved outline stays selected under its new building, its name chip and link update at once, and a passive toast says "Outline moved to <building>" or "Outlines of <a> and <b> swapped".
- Keyboard: Tab, arrow keys (the list is a radio group) and Enter work throughout; Enter on a choice or in the name field saves. Focus goes back to the "Change building" button when the form closes.
- Choices where the brief was silent: the list is a radio group, not a drop-down, so each building is a 44 px target and the tag can sit beside it. If the outline or the target building is gone by the time Save is pressed (another device changed it), nothing is written and a short error toast says so; if the target gained or lost an outline while the form was open, the write follows what is there now and the toast says which happened.
- Built in 0.8.0 in `maps/index.html` only; Loadout's `index.html`, `sw.js` and the rules are unchanged. Not deployed.

#### 35.20.10 A photo of each building (owner, 2026-11-30; Maps 0.8.0)

The owner asked: "the thumbnails for each building below the image overview should have the option to add a thumbnail of the building outside view too". Until now each building card showed a generic building icon in its thumbnail box.

- Each building can carry one photo (the outside of the building). On the client page the card shows it in its existing thumbnail box in place of the icon (cover fit, same box size, so the card layout does not change; the icon stays while there is no photo). On the building's own page the photo is a small picture beside the title (a 44 px or larger tap target); tapping it opens it larger in a dialog that closes with X or Esc, never by a click outside. The small thumbnail stands in while the full photo loads.
- Who: every editor (`S.canEdit`: admin, manager, warehouse, tech), because the photo is taken on site with a phone. Read-only sees the photos and has no controls.
- Controls: the building card's More menu and the building page's header offer "Add photo" when there is none, otherwise "Change photo" and "Remove photo" (Remove asks first, and says the building, its floor plans and its outline stay). The form's file input is `accept="image/*"`, so a phone offers the camera or the library; on a desktop Ctrl+V pastes while the form is open, as in the site picture's form. It shows a preview before Save and closes only with X, Cancel or Save. Adding, changing and removing need a connection (an upload or a file delete), as for the site picture, and say so plainly when offline.
- Storage, as the site picture: shrunk in the browser to a JPEG with a long side of at most 1280 px and stored through PlanStore (file doc with `kind: "building"`, `mapId` the client's own container, chunk docs). A 240 px JPEG thumbnail is made as well, its quality (then its size) lowered until the data URL is under 6,000 characters, and kept inline. The building's entry in `buildings` gains `photo: { fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`.
- `writeBuildings(c, names, over, overPhoto)` carries `photo` exactly as it carries `outline`, by the building's key: through rename, Move up / down, the put-in-a-building flows, tracing and Change building. The photo belongs to the building: an outline moving or swapping never moves it. Merging two buildings keeps the kept building's photo, or takes the other's when it has none; when both had one, the stored file of the dropped one is deleted. Removing a building (only possible when empty) deletes its photo's stored file, and its confirm says the photo goes too (and needs a connection when there is a photo). Changing a photo deletes the old stored file after the new one is saved.
- The plan-file clean-up after Remove floor plan and the after-move tidy-up never take a building photo's file (`isKeptFile`: a site picture or a building photo; an older container that carries a building photo is kept too).
- Rules: unchanged. The file doc has no shape check and the chunk doc keeps the checked shape (`fileId` string, `index` int, `data` bytes), as for the site picture; `loadout_maps` updates are open to every writer. Checked against the emulators with the current rules: a tech adds, changes and removes a building photo (file doc, chunk doc and the `buildings` write accepted, the deletes accepted), and a second person sees it live.
- Demo: "Main hall" of "Demo campus" has a made-up photo drawn in code (a plain brick front with windows and a door; no real place), Library and Workshop have none. An older demo already seeded in a browser keeps its data and has no photo until a fresh browser or a cleared demo.
- Choices where the brief was silent: the photo items sit in the card's More menu just before Remove, after Move down; the full photo is read through the same session cache as the site picture; a building page opened while offline and never seen shows the thumbnail and says the full photo could not be loaded.
- Built in 0.8.0 in `maps/index.html` only; Loadout's `index.html`, `sw.js` and the rules are unchanged. Not deployed.

#### 35.20.11 The client's address (owner, 2026-11-30; Maps 0.8.0)

The owner asked: "Ability to add the client's address too if we haven't already in loadout, but in maps it should display under the clients name." Loadout's client doc has no address; addresses live on the client's job names (`loadout_jobs`: `clientId`, `clientName`, `name`, `address`, `status`).

- Stored by Maps on the client's main container (the one that carries `buildings`) as `address`: plain text, trimmed, at most 200 characters, one line break allowed (blank lines dropped), empty = none. Maps never writes to Loadout's clients or jobs.
- Shown on the client page directly under the client's name, in the muted text style, wrapping, never causing sideways scrolling. It is a link that opens a map search in a new tab (`https://www.google.com/maps/search/?api=1&query=<encoded address>`, a line break sent as a comma, `target="_blank" rel="noopener"`, tooltip "Open this address in a map"). On the Clients step the card shows it as one muted line under the name (plain text, ellipsis).
- When Maps has none for a Loadout client, Maps looks at that client's Loadout job names (`loadout_jobs` where `clientId` is the client, open and closed). Exactly ONE distinct non-empty address (trimmed, case-blind, space-blind) shows under the name without saving anything; several different ones show none; Maps' own address always wins once set. If reading the jobs fails or is refused, nothing shows and no error is surfaced. The jobs are read once per client and session (`JOBS`), with no live listener; the Clients card uses a Loadout address only once that client's jobs have been read.
- Editing (every editor, `S.canEdit`; read-only sees the address and no controls): the client's Edit form gains "Address" (a two-line 16 px text area, optional, tooltip "Shown under the client's name. Tap it on site to open a map."). Under it, each distinct Loadout address is a one-tap suggestion "From Loadout: <address>" with the job name in muted text; tapping one fills the field. With no address at all (none in Maps, none usable from Loadout) editors see a quiet "Add address" link under the name that opens the same form with the field focused. Clearing the field and saving removes Maps' own address (a single Loadout one then shows again). A site that is not a Loadout client works the same, without suggestions.
- Output: the Equipment list page of the PDF shows the address on its own line under the client's name (Maps' own, else the single Loadout one). Nothing else in the exports changes.
- Journaled like every other change to the container doc, works offline, seen live on other devices. Rules: container docs have no shape check, so `address` is accepted (confirmed against the emulators with a tech account).
- Demo: "Demo campus" has the made-up address "100 Sample Way, Springfield". The demo has no Loadout, so its store gets five made-up jobs: "Demo client 1" has ONE distinct address (written two ways, so it shows without a save), "Demo client 2" two different ones (none shown, an "Add address" link and two suggestions).
- Built in 0.8.0 in `maps/index.html` only. Not deployed.


#### 35.20.12 The picture on a client's card (owner, 2026-11-30; Maps 0.8.0, corrected in 0.8.1)

The owner asked: "The clients thumbnail here should also be replaceable too, with either their logo or their main building, or both and then choose from one or the other."

- Three possible pictures for a client's card on the Clients step: the floor plan thumbnail it shows today, the client's logo, or a main photo (the front of the main building, the whole site, anything) uploaded directly. A client can have a logo and a main photo at once; `cardShow` ("logo", "photo" or "plan") says which the card shows. Missing = automatic: the logo, else the main photo, else the floor plan thumbnail. A choice whose picture is gone falls back along the same order, so the box is never empty.
- 0.8.0 shipped a pick of one of the client's buildings (its photo, with a `main: true` mark on the building and a "Main building" tag) because "main building" was read as one of the client's buildings. The owner meant just a main photo, so 0.8.1 replaced it: no drop-down, no tag, and `writeBuildings` neither reads nor writes `main`. Data saved by 0.8.0 needs no migration: a stored `cardShow: "building"` counts as nothing chosen (automatic), and a `main: true` on a building entry is ignored and falls away the next time that client's `buildings` list is written. Building photos (35.20.10) stay on their buildings and are not used for the client's card.
- Data on the client's main container: `logo`, `mainPhoto` (`{ fileId, fileName, w, h, thumb, updatedAt, updatedBy, updatedByName }`) and `cardShow`.
- Logo storage, like a building photo: PlanStore, `kind: "logo"`, `mapId` the container, long side at most 800 px, flattened onto white before the JPEG (a see-through background is fine), plus an inline thumbnail (240 px long side, under 8,000 characters). Main photo storage: PlanStore, `kind: "main"`, `mapId` the container, a JPEG of at most 1280 px, thumbnail 240 px under 6,000 characters. `isKeptFile` covers both (and a container that carries either is kept after a move), so the plan-file clean-up never takes one. Changing or removing deletes the old stored file. Adding, changing or removing needs a connection and says so plainly offline; choosing the card's picture works offline.
- On the card: the same thumbnail box and size. A logo is shown whole (contain) on white with 5 px of padding, a main photo fills the box (cover), the floor plan thumbnail as before.
- Set in the client's Edit form (every editor), section "Picture on the client's card": Logo and Main photo rows, each with a small preview and Add / Change / Remove (a file input with `accept="image/*"`, Ctrl+V on a desktop, preview before it is kept; takes effect at once, being an upload), the hint "A photo of the main building or the whole site." under Main photo, and Show on the card (Logo, Main photo, Floor plan; a choice whose picture does not exist is disabled and says why: "Add a logo first", "Add a main photo first", "No floor plan picture yet"). The form says which picture automatic means right now and offers "Back to automatic" once a choice is made. Show on the card is saved with Save; the form closes only with X, Cancel or Save, and its body scrolls above the footer on a phone. Read-only sees the picture and has no controls.
- Demo: "Demo campus" has a made-up logo (a ring, a roof and the words DEMO CAMPUS) and a made-up main photo (a plain campus view of three buildings and trees), both drawn in code, with `cardShow` left automatic, so its card shows the logo; the other demo clients keep the floor plan thumbnail.
- Rules: unchanged (container docs and file docs have no shape check, chunk docs keep theirs). Checked against the emulators with the current rules: a tech adds and removes a logo and a main photo and sets `cardShow` and the address, and the file docs, chunk docs and deletes are accepted.
- Built in 0.8.0, changed to the main photo in 0.8.1, in `maps/index.html` only. Not deployed.

#### 35.20.13 Name (owner, 2026-11-30; Maps 0.8.2)

The owner found "Site picture" a weak name. People now read "Site overview" wherever 35.20 says "site picture": the section heading, the add card and form, Hide overview / Show overview, the hint under it and its messages. The image inside it is still a picture (Replace picture, Remove picture stay). Field names, element ids and the `kind: "site"` marker are unchanged. Wording only, in `maps/index.html`. Not deployed.


#### 35.20.14 Numbers when names do not fit (owner, 2026-12-02; Maps 0.11.0)

The owner: on the iPhone the building names on the site overview "become too much and block the building traces". On a phone the picture is about 340 px wide, the buildings are small, and a 20-character name chip is wider than the building it labels.

- Two ways to label the outlines: **names** (the chips of 0.7.0) and **numbers** (a round 22 px badge at each outline's middle, white with dark text, a dark ring and a white halo, so it reads on any picture). Never a mix.
- The overview picks by measuring, in the same task as the layout (before the browser paints, so nothing flickers), and again whenever the picture's width changes (rotation, resize, Hide / Show, a repaint): if any name chip, placed with its whole name at its outline's middle, overlaps another chip, or covers more than half of its own outline's box, or still has to be shortened after the existing nudging, the whole overview shows numbers. Otherwise names.
- Numbers run 1, 2, 3... over the traced buildings in the client's Plan order (the `buildings` list), so they are the same for everyone and do not follow Sort by; Move up / Move down change them.
- With numbers, a legend sits under the picture, above the hint line: one row per traced building ("1  Main hall"), two columns from 480 px, one below; each row is a link that opens the building (44 px on touch, focus ring, long names wrap). Hovering or focusing a row lights its outline; hovering or focusing an outline lights its row. Each traced building's card shows the same number as a small quiet badge before its name. With names: no legend, no badges. A hidden overview shows no badges.
- Each outline's link name stays "Open <building>" and its tooltip the building's name. Tapping an outline opens the building as before.
- A switch lets a person choose on their own device: one button that says what it will switch to ("Numbers" / "Names", tooltip "Label the buildings with names or with numbers"), beside Hide overview from 400 px. Under 400 px the heading row is full, so it moves: into the overview's More menu for admin and manager ("Label buildings with names" / "... with numbers"), and for everyone else a quiet link under the hint line. Remembered in localStorage (`loadout.maps.siteLabels`, inside try / catch); choosing what the automatic measure would pick right now clears the stored choice, so automatic comes back. Nothing goes to the database.
- Tracing uses the same labels (badges with numbers when crowded), and the legend shows under the picture while tracing too; the tracing bar names the selected outline as before.
- Built in 0.11.0 in `maps/index.html`: `siteNums`, `placeChips` (measures, then `placeNums`), `paintSiteLegend`, `syncCardNums`, `toggleSiteLabels`, `setSiteHl`. The Demo campus keeps names at every width (its two traced names fit); a client with eight long names switches to numbers at 375 and 320 px and keeps names at 1440 px. Not deployed.

### 35.21 Spin, notes, moving a rack, device history (owner, 2026-12-01; Maps 0.11.0)

The owner asked for four things after using Maps on site: spin the plan with two fingers to match where you stand; notes on each building and floor; move a whole rack to another floor; a history on each device. A fifth (exact spot, 35.21.6) and a sixth (35.20.14) came the next day for the same release. Built in `maps/index.html` only; Loadout's `index.html`, `sw.js` and the rules are unchanged. Not deployed.

#### 35.21.1 Spin the plan with two fingers (phones and tablets)

- One view transform for everything: a stage point p (pixels of the drawn plan, already turned by the saved quarter Turn) sits on screen at `t + s * Rot(r) * p`; CSS `translate(t) rotate(r) scale(s)` on the one existing stage, no second canvas. `S.view.r` is the spin in radians. Every mapping between screen and plan goes through `toStage` / `stageToView` / `placeAt`: pan, pinch, wheel, double tap, the +/- buttons, Fit, Zoom to area, the pan limit, hit tests (racks measured on screen, where they stand upright), tray drag and tap placing, moving and resizing, arrow nudges (`screenVec`, so Left is left on screen), the drop onto a rack, Take out (`besideRack` works in the screen-upright frame and checks the page's edges back on the page), "show device" centring and the floating action bar. Stored x, y stay in the unturned page; spinning writes nothing.
- The gesture: the same two fingers that pinch. Touch only (both pointers `touch`); a mouse or pen never spins, but everything a mouse does on a plan spun by touch goes through the same transform. The twist is ignored until it passes 12 degrees from the gesture's start; from then the plan follows the fingers, without a jump, for the rest of that gesture. Each move keeps the plan point under the fingers' midpoint under it (pan, pinch and spin together). On release within 5 degrees of straight it snaps straight about the fingers.
- Upright on screen: each device's group (picture, label chip, lock, rack badge), its selection frame and handle and the drop highlight are turned back by the spin about the device's centre, so only their positions follow the plan.
- Pan limit, said for a spun view: the view's centre, mapped into the plan, stays inside the plan rectangle (`clampPan`); with no spin it is exactly the 0.5.0 rule.
- Fit fits the spun plan's bounding box and keeps the spin. Zoom limits: the 0.10.0 ones for a straight plan; a spun plan may zoom out to its own fit as well.
- Straighten: a compass button in the zoom group after Fit (44 px, tooltip "Straighten the plan"), shown only while spun, for every role. It turns back to 0 about the view's centre in 180 ms, at once with reduced motion.
- Kept per floor plan for the visit (`SPIN`, in memory): coming back to a floor plan keeps its spin; a reload starts straight. Outputs ignore it (PDF, PNG and CSV come out byte for byte as unspun, dates aside).

#### 35.21.2 Notes on buildings and floors

- Data: 35.9. `writeBuildings(c, names, over, overPhoto, overNotes)` reads the current notes by building key (`notesOf`) exactly as it reads outlines and photos, so every writer carries them: Add building, Move up / down, Remove, the first-open append, tracing and Change building, building photos, Put in a building and Bring in.
- Edit building (was Rename: the card menu item and the header button now read "Edit", tooltips say name and note): Name (rename or merge, as before) and Note (500 characters at most, a count shows under 100 left). Edit floor (the floor's pencil, was Rename floor): Name and Note. An empty building note shows a quiet "Add note" link under the building page's title for editors; it opens Edit building with the note focused.
- Renaming a floor moves its note to the new key; merging two floors keeps the kept floor's note and adds the other's on a new line. Renaming a building carries its note and floor notes; merging two buildings does the same for the building note and joins the floor notes floor by floor. "No floor set" has no note.
- Shown: the building card on the client page (muted, two lines, the whole note in the tooltip); the building's page (the whole note under the title, line breaks kept); each floor card (under the floor's name, three lines, the whole note in the tooltip). Read-only sees them and has no controls.
- PDF Equipment list: "Building note: ..." under the building's first heading and "Floor note: ..." under each floor's heading, one muted line each (shortened to the page width). CSV unchanged.

#### 35.21.3 Move a rack, or any device, to another floor plan

- "Move to floor plan" (tooltip "Move to another floor plan of this client") in the selected device's or rack's action bar; in the rack panel "Move to another floor plan" for the rack (under its note) and on every device row (that device leaves the rack). One function, `moveToSheetFlow` / `moveToSheet`.
- The pick list: the other floor plans of the open container, grouped by building and floor in Plan order (the picker's grouping), as a radio list in the app's form (closes only with X, Cancel or Move; amber glow and Move off until one is picked). A locked floor plan is listed, disabled, "Locked. Unlock it to move anything onto it." Floor plans still kept in an older container are not offered; when the open floor plan itself sits in one, the action is disabled with "Put this floor plan in a building first."
- Move: one undo step and one journal entry per doc, written together: the rack (label, note, photo, size, lock kept) and every device inside it get the new `sheetId`, x, y = 0.5, 0.5 (the middle of the destination in its unturned page, so the middle at any turn); devices inside keep `rackId`, `rackLabel`, `rackOrder`. A device moved alone from a rack loses its rack fields. The destination opens with it selected (the rack panel stays closed) and a passive toast says "RACK-01 moved to Floor 2. Drag it into place." Counts, the outline's device and rack numbers and "Edited" update for both floor plans.
- Not allowed: a locked source floor plan (no editing controls, refused in code), a locked destination, a rack or loose device locked in place (disabled with "... is locked in place. Unlock it first to move it to another floor plan."), the read-only role.
- Undo: the undo stack survives switching floor plans inside one client (only leaving the editor clears it), so one Undo brings the rack and everything in it back to the old floor plan and spot and opens it with the rack selected; Redo moves it again. Undo or Redo of a move is held back while either floor plan is locked.

#### 35.21.4 Device history

- `history` on every device and rack doc (35.9). `commit()` works the entries out from each step's before and after (`histEntries`), so they are written in the same journal entry as the change and Undo / Redo carry them (the undo state includes `history`; a doc that had none gets it removed again).
- Recorded: `placed` (building, floor, floor plan names, plus the rack's label when created straight into a rack); `floorplan` (from / to, each building / floor / floor plan, plus `with` the rack's label when it moved inside a rack); `rackmoved` (the rack's own entry when it changes floor plan); `rackin`, `rackout` (rack label); `label`, `type` (type names), `mac`, `installed`, `spot` (from, to); `moved` (on the same floor plan: one entry per person per 12 hours from that entry's first move; a later move in the window moves the entry to the end with the new time and keeps `since`). Not recorded: notes, locks, resizes, a rack's label written onto its devices, the 0.4.0 container move.
- At most 40 entries; when full the oldest goes, except the very first.
- Details (also the read-only Details of a device in a rack) gains "History" under the Placed by line: "Last location: <building> / <floor> / <floor plan>" (the place before its latest floor plan move) and "Last rack: <label>" (the rack it was last taken out of) when they apply, then the entries newest first as "Dec 1, 2:14 PM, <name>: put in RACK-01", the latest 8 with "Show all N". A device from before 0.11.0 shows "Placed by <name>, <date>." and "Changes are recorded from Maps 0.11.0 on." No way to edit or clear it.

#### 35.21.5 Choices where the brief was silent

- Spin: the plan follows from where the twist passed the 12 degree gate (no jump of 12 degrees); a snap happens only at the end of a gesture that spun; Straighten animates for 180 ms unless reduced motion is set; a spun plan may be zoomed out further, to its own fit; the floating action bar and hit tests are measured on screen.
- Notes: a merged note longer than 500 characters is cut at 500; the floor note's key goes with the floor's name, so a floor plan moved to another building takes that building's floor notes, and a floor that empties keeps its note under its key until a floor of that name returns.
- Move: the action bar button reads "Move to floor plan" (the full words are in the tooltip and the panel); a device locked in place inside a rack can still be moved out on its own (as Take out allows); "Site plan" and other floor plans with no building in the same container are offered (they are in the client's container); the pick list shows what is on each floor plan.
- History: a type change keeps the type names, not the keys; a drag that ends on a rack records only "put in"; moving a device out of its rack onto another floor plan records "taken out of" then "moved from ... to ...".
- Undo across floor plans opens the floor plan the step lands on, with the item selected.
- Exact spot is 35.21.6 (its choices are listed there); the overview numbers are 35.20.14.

#### 35.21.6 Exact spot (owner, 2026-12-02)

The owner: an access point needs "the information or clue to where it's mounted or sitting in its physical location beyond just building 1 first floor".

- `spot` on every device (never on a rack): plain text, trimmed, at most 120 characters, separate from Note. Every editor sets it; read-only sees it; journaled like any device change, works offline.
- Details: "Exact spot" directly under Label and Type (16 px, label tooltip "Shown with the device everywhere it is listed.", placeholder "For example: on the ceiling above the dining room table", hint "Where it is mounted or sitting, so the next person can find it."), then quick picks that fill the field with editable text: On the ceiling, Above a ceiling tile, On the wall, In a cabinet, On a shelf, Under a desk (they wrap; 44 px on touch).
- A device in a rack with none typed shows "In <rack label>" (worked out, never stored; Details says so under the field); a typed spot always wins.
- Shown, muted, one line with the whole text in the tooltip: the rack panel's rows (in the rack and under "On this floor plan"), the floor plan list's Show devices lines (spot first, then the note), a line over the selected device's action bar (its label and spot), and the read-only Details. Nothing changes on the plan itself.
- With no spot, the selected device's bar shows a quiet "Add exact spot" link (editors only) that opens Details with the field focused. Placing stays one tap.
- Output: the PDF Equipment list gains an "Exact spot" column after Device; Exact spot and Note each wrap to three lines at most and the row grows to fit, so the table still fits the page (columns re-spaced: Label, Device, Exact spot, Rack, MAC, Installed, Note). A device in a rack with none typed shows "In <rack label>" there. The CSV gains `spot` right after `note` (`turn` stays last); for a device in a rack with none typed it is empty (the `rack` column says it).
- History records `spot` ("exact spot set to ...", "exact spot changed from ... to ...", "exact spot cleared").
- Search: not changed. The Clients step's search reads device data only from the container's `macs` list (MAC, id, sheet, label), not from the device docs, so a spot is not searchable without a new outline field; left alone.
- Choices: the line over the action bar also shows the device's label so the spot has context; racks get no line; the quick-pick buttons replace the field's text (then the cursor goes to the end to add to it).

### 35.22 New devices start small; type change renumbers again (owner, 2026-12-02; Maps 0.11.1)

The owner: "when placing devices on the floor plans, they should default to being small instead of needing to hit smaller a few times." And a bug found during 0.11.0: changing a device's type did not give it a new label.

#### 35.22.1 The starting size

- A new device no longer starts at `size` 1. Its starting size, in this order:
  1. the `size` of the device of the SAME type on this floor plan that was most recently placed or resized;
  2. if there is none of that type on this floor plan, the `size` of the most recently placed or resized device of any type on it (racks included);
  3. if the floor plan has no devices, 0.6.
  The result is clamped to 0.4 to 4 (the rules' range).
- "Most recent" is the doc's `updatedAt`, falling back to `createdAt`; a device whose write is still waiting in the journal counts with its local time. Devices inside a rack are not drawn and do not count for 1 or 2. The timestamp moves on any edit (a drag or a label change too), so "most recent" means most recently touched, not only most recently resized.
- It applies to every way a device lands on the plan: tray drag, tap to place, and Take out of a rack (which used to land at normal size). It does not apply to "Add a new device to this rack" (devices made inside a rack keep `size` 1, which the rules need and nobody sees), to Undo and Redo (they restore the old size) or to Move to another floor plan (the device keeps its size).
- Existing devices are not changed and nothing is migrated. The floor plan's "Size of all devices on this floor plan" (`itemScale`) is untouched. Demo data keeps its seeded sizes.
- The button that sets `size` back to 1 is now called "Full size" (tooltip "Back to full size"; Undo toast "Undone: full size AP-01"), so it is not confused with the new starting size.

#### 35.22.2 Type change renumbers again

- In Details, changing the Type gives the device the next free label of the new type (AP-12 becomes SW-03) when its label is still the old type's automatic form: the old type's prefix, a dash and a number, nothing else. Any other label (typed by hand, or merely starting like one, such as "AP-2 north") is kept.
- 0.11.0 shipped this with the pattern as the string "-\d+$", where the backslash was lost, so the label never changed. It is now a real expression, built with the prefix escaped.
- The history entries are unchanged: one `type` entry and, when the label changes, one `label` entry, both in the same journal write. A device in a rack keeps its place in the rack (only type, typeName and label are written).

#### 35.22.3 Anti-slop pass (owner, 2026-12-02)

The owner asked for an anti-slop pass over the whole of Maps, which grew through eleven releases built one after another. What was checked and changed:

- **Contrast.** Maps has one theme (light, `color-scheme: light`); there is no dark theme. Every text and background pair was checked with the antislop-human script, and every rendered text node on the main screens was measured at 320, 375, 768 and 1440 px (`testAs111.cjs`). One failure: links in the accent blue on the page grey were 4.48:1. The link token is now `--m-info-text` (#1a5cb5, 5.98:1 on the page, 6.48:1 on white). Passing, for the record: muted text 4.96 to 5.83, tags 5.97, demo banner 11.50, placeholder 4.74, warning text on its glow tint 4.70, white on the accent 4.85, toast 15.90, field borders 3.74 to 4.05 (non-text 3:1). Name chips, number badges and the toast sit on solid fills, not on the picture.
- **Copy.** "The overview" became "the site overview" everywhere a person reads it (ten strings), and the toggle reads "Show site overview" / "Hide site overview". The remove-picture offline message now reads like its siblings ("No connection. Removing ... needs one, so nothing was changed. Try again with signal."). The site overview's remove button says "Remove site overview". The Smaller and Larger tooltips no longer repeat their own label.
- **Touch targets.** Breadcrumb links had a 43 px minimum width, now 44. The save-status line grows to 44 px only in its error state, where it can be tapped for the reason; in its normal state it is not interactive (0.11.2 made it plain text, 35.22.4).
- **Comments.** One history paragraph trimmed. The file's comments are mostly design notes (why, constraints) and were kept.

For the owner to decide (not changed, each is a design call):

1. ~~The save-status line is a button that does nothing unless the save failed. Turning it into plain text until an error would remove a dead control.~~ Done in 0.11.2 (35.22.4).
2. Section banner comments (`/* ---------- x ---------- */`, 62 of them) are a navigation aid in a 6,500-line file but match the "decorative separator" pattern.
3. Buttons use #1e6fd9 and text links now use a darker blue (#1a5cb5). If links should match the buttons exactly, the button blue would have to darken until it reaches 4.5:1 on the page grey.
4. Photo and picture are used for two different things (a camera photo of a building or rack, and a picture made from a plan or uploaded as a site overview). It reads fine, but one word for both would be simpler.

The owner's other answers on this list: items 2 (section banner comments), 3 (link blue against button blue) and 4 ("photo" against "picture") stay as they are.

#### 35.22.4 Save status line (owner, 2026-12-02; Maps 0.11.2)

The line under the floor plan's name (35.7) is now plain text: not focusable, no pointer cursor, no hover or pressed style, no button role. It stays a polite live region (`role="status"`), and the text is only rewritten when it changes, so a repaint does not make a screen reader repeat it. A button (`#eStatusBtn`) lies over the line only while a tap has a reason to show: a failed save ("Could not save. Show why"), or offline with a failure on record. It is focusable with a visible focus ring, 44 px tall on touch, and shows the same "Reason: ..." toast as before. When the error clears the button goes away and, if it had focus, focus moves to Back.

The line's own box never changes size: on touch the button reaches down over the top 44 px instead of making the header grow. Plain Offline (nothing failed, changes just waiting) showed nothing on tap, so it is plain text too. `testSv112.cjs` covers every state, and the 44 px exception in `testAs111.cjs` is gone.

#### 35.22.5 Address directly under the client's name (owner, 2026-12-02; Maps 0.11.2)

On a phone the client page's header wrapped, so the address dropped below the Sort by row and the buttons, just above the site overview. The name and the address are now one block (`.ltitle`) inside the header row, so at every width the address is the next line under the name, on the name's left edge (not the back arrow's), and the controls come after the block: below it when the header wraps, to its right on a desktop. A long address wraps inside the block and does not push the controls down. A site that is not a Loadout client keeps its "Not a Loadout client" tag where it was, below the header controls. The building page has no address and is unchanged. Tab order follows the picture: Back, address link, Add note, Sort by, order button, Add building, Edit.

#### 35.22.6 Site notes for the client; notes that can be found (owner, 2026-12-02; Maps 0.11.2)

The owner could not find a place for notes on a client ("under site overview, where do I put the site notes for that client?"), and the building and floor notes were hidden in menus. The client's main container (`loadout_maps`) now carries `note` (plain text, trimmed, at most 1,000 characters, line breaks kept; the building and floor notes stay at 500), journaled like the address, offline-safe, live on other devices, no rules change. It is called "Site notes" everywhere. The client page has a "Site notes" section directly under the site overview (below its hint or legend) and above Buildings; with no overview, or a hidden one, it keeps that slot. With a note it shows the whole note (line breaks kept) and, for editors, an "Edit" button; with none, editors see the heading, one "Add notes" button and the line "Access, parking, who to ask for, anything the next person on site should know.", and read-only sees nothing at all. Both buttons open a small form titled "Site notes" (six lines, 16 px, character count near the limit, closes only with X, Cancel or Save); the client's Edit form carries the same field after Address, labelled "Site notes". The header stays name, address, controls. The Clients card shows one ellipsised line under the address, and the PDF's Equipment list prints "Site notes: ..." under the client's name and address. With a note the section is a tinted box (the app's warm attention tint: the warning colour at 13 percent over the card colour, with a 5 px warning-colour left border) that always shows the whole note in the normal text colour, with a small byline under it inside the box: "Added by <name>, <date>" and, once the text has been changed, ". Updated by <name>, <date>" (the date the way "Edited" lines show it; the full date and time in the tooltip). The first save of a non-empty note sets the Added stamps, a later save that changes the text sets the Updated stamps and keeps the Added ones, saving the same text changes nothing, and clearing the note removes all six stamps and the box. The empty state is a quiet dashed box, not the tinted one. Measured on the page: note text on the tint 14.11:1, byline 5.17:1, heading on the page grey 14.69:1. The PDF line adds "(<name>, <date>)" after the note when it fits on the line. A first version put the note in the header under the address; the owner's request moved it here.

Building and floor notes are now findable: a building card (editors) with no note shows a quiet "Add note" link at the bottom of its text column (a sibling of the card button, so it does not open the building; the card gets one row of extra height), and with a note the card's More menu gains "Edit note" next to "Edit". The building page shows "Edit note" after the note ("Add note" when empty). A floor card with no note shows "Add note" under the floor's name; with a note the pencil's tooltip reads "Edit floor name and note". "No floor set" has no note and no link. All of these open the same form with the Note field focused; every new link or button is 44 px tall on touch.

#### 35.22.7 Loadout job addresses now read on the live site (found in review, 2026-12-02; Maps 0.11.2)

The client address of 0.8.0 (35.20.11) is meant to read the client's Loadout jobs (`loadout_jobs`, one read per client and session), show the address when they all share one, and list them as "From Loadout" suggestions. Review found that only the demo store defined `getJobs`; the cloud store had none, so `loadJobs` returned early and the feature had never worked on the live site (the demo tests passed, which hid it). The cloud store now has `getJobs(clientId)`: one read filtered by `clientId` (a single equality filter, no composite index), from the server when online and from the cache when offline or when the server read fails, returning the same rows the demo store returns. A refused or failed read still shows nothing and no error. `testJb112.cjs` proves it against the emulators: a tech account sees client A's single address and one suggestion, client B (two addresses) shows none and two suggestions, and an accounting account's write to a floor plan is refused (the rules are loaded).

### 35.23 North on a floor plan (owner, 2026-12-02; Maps 0.12.0)

The owner: "For future floor plans, allow users to attach and lock the navigational compass direction to each side of the floor plans so the user knows the direction the building faces correctly." Built in `maps/index.html` only; Loadout's `index.html`, `sw.js` and the rules are unchanged (floor plan docs have no shape check, so no rules change). Not deployed.

**Data.** On the floor plan's doc (35.9): `north` (a number, 0 up to under 360, clockwise from the UP of the unturned page, the page as stored before the saved `turn`, to north; missing = not set), `northLocked` (true once saved), `northSetAt` (server time), `northSetBy`, `northSetByName`. Journaled and offline-safe like `turn`; other devices get it through the live listener. Because it is stored against the unturned page, turning the plan (35.19) or spinning the view (35.21.1) never rewrites it: on the page as drawn north is at north + turn, and on screen at north + turn + spin.

**Setting it** (every editor; not on a locked floor plan; never read-only). More has "Set north" when it is not set and "North" (the info sheet) when it is. "Set north" opens a small mode: a ring with an N needle, centred in the part of the view above a panel, and the panel with a plain sentence ("North is toward the top right of this floor plan." and the degrees), four quick buttons (Top, Right, Bottom, Left: north at that side of the plan as seen now), -1 / +1, Cancel and Save and lock. The needle is dragged (pointer events: mouse, pen, touch) or moved with Left / Right (1 degree, Shift 15). It snaps to the eight main directions of the plan when within 3 degrees (on drags). What the person sets is what they see: the stored number is the needle's screen angle minus the saved turn minus the view spin, so "Top" on a plan with turn 90 stores 270. While the mode is open the tray is out of the way (phones) or inert (desktop), placing, selecting and moving devices are off, Undo and Redo are off; pan, zoom, spin and turn still work and the needle turns with the plan. Save and lock is one Undo step (Undo restores the old value or unsets it). "Unlock to change" (info sheet) clears `northLocked` and reopens the mode with the current value; saving locks it again, and Cancel or Esc puts the lock back. "Remove north" is in the same sheet behind a confirm. A locked north cannot be changed any other way.

**Copy to the building.** After a save, when the same building has other floor plans in the open container with no north set, a dialog (not a toast) asks "Use the same north for other floor plans in <building>?" with a tick list (all unticked; name and floor on each; a locked floor plan is disabled with "Locked. Unlock it first.") and "Only tick floor plans that were scanned the same way round." It is offered once per building per visit and only when at least one floor plan can take it. The ticked ones get the same `north`, locked and stamped, as one Undo step.

**Showing it** (everyone). A compass badge (the rose, 44 px, top left of the plan area, clear of the zoom group, the tray and the save line) whose N points to true north as the plan is shown, live during a spin; tapping it opens the North info sheet: the sentence, "North is 45 degrees clockwise from the top of the plan. The top of the plan faces NW.", "Set by <name>, <date>", North up (spins the VIEW so north is at the top, about the view's centre; 180 ms, none with reduced motion; works on desktop too, and Straighten then shows), and for editors Unlock to change (or Change north when not locked) and Remove north. Each side of the plan carries a chip just outside the page edge, centred on the side, naming what that side faces (the eight-point name nearest to its outward direction), upright at any spin and part of the same overlay as the devices; Fit leaves room for them (40 px each side, 28 px top and bottom) only while they show. The More switch "Show compass on the plan" hides or shows the badge and the chips on this device only (localStorage `loadout.maps.compass`, in try / catch with a memory copy; default on).

**Output.** The PDF and the PNG draw the same rose in the top right corner of the page as exported (the saved turn applied, the view spin ignored), from the same part list as the screen, plus the four chips just inside the edges when a small render of the page shows no drawing under any of them (else the corner arrow only). The Equipment list page gets one muted line "North: toward the top right of the plan" under each floor plan's heading. The CSV gets a `north` column immediately before `turn` (empty when not set; `turn` stays last).

**Demo.** The sample floor plan ("Sample office / Ground floor") has north 45 and locked; every other demo floor plan has none, so Set north and the copy offer can be tried on "Demo client 1 / North building".

Choices where the brief was silent:

- The needle keeps its place on the plan, not on the screen: if the plan is turned or spun while the mode is open the needle goes with it. The sentence and the chips describe north on the plan as drawn (turned, not spun); the quick buttons describe the screen.
- The mode's ring and panel are laid out over the plan area; on a phone held sideways the panel is two rows (sentence with the buttons, then the four quick buttons) and the ring shrinks to fit (72 px at the least).
- Chips are 12 to 14 px on screen at any zoom (they grow with the plan only inside that range) so they stay readable at Fit and do not swell when zoomed in.
- "Unlock to change" is not an undo step; Save and lock is, and Undo takes the value, the lock and the stamp back together.
- The copy offer looks only at floor plans in the same container (the client's one container since 0.4.0) with the same building name (case and space blind); floor plans kept in an older container have no north to read.
- In the PDF a floor plan with edge content (for example a border or a title block near the middle of a side) gets the corner arrow only. The sample plans have walls about 32 pt from the page edge, so their chips are left off; a plan with clear margins gets all five marks.
- Another person's change reaches an open page through the same listener as a turn. The demo store has no second-tab sync, so this was exercised in the demo by a write from inside the page, not by two live browsers.

#### 35.23.1 Hide and show the site notes (owner, 2026-12-02; Maps 0.12.0)

The owner: "option for a user to hide or collapse the site notes once read, but also reopen / expand and read it if needed." A sub-point of 35.23 because it shipped in the same release; it changes only the client page's Site notes section (35.22.6).

- "Hide notes" sits beside the "Site notes" heading for everyone who can see the note (read-only too). It collapses the section to the heading, the note's first line in muted text cut with an ellipsis, and "Show notes"; the collapsed line keeps the tinted box's warm left bar (5 px). Both buttons are real buttons with `aria-expanded` and `aria-controls` (the full note's box, kept in the page but hidden), 44 px on touch, tooltips "Hide the site notes on this device" / "Show the site notes". Focus stays on the toggle. No animation (so reduced motion needs nothing).
- A per-person convenience on this device: `localStorage` key `loadout.maps.snhide.<client id>` holds `{"st": <the note's latest stamp>}` (`noteUpdatedAt`, else `noteAddedAt`, in try / catch, with a memory copy for the visit when storage is not there, so with storage off it starts expanded each visit). Nothing is written to the database or the journal.
- Never hide new information: when the stored stamp is older than the note's, the section shows EXPANDED with a small "Updated" tag beside the heading; hiding it again stores the new stamp. This runs every time the section is drawn, so a change that arrives while the page is open follows the same rule. A person's own save clears their stored hide (their own edit is not news to them).
- Editors: "Edit" stays in both states; from the collapsed state it expands the section and opens the form. The empty state ("Add notes", the quiet dashed box) has no hide button, and read-only still sees nothing with no note. The Clients card line and the PDF are unchanged.
- The heading row is the existing wrapping row, so at 320 px the buttons wrap under "Site notes" when the four parts (heading, Updated tag, Hide notes, Edit) do not fit.

### 35.24 Access (owner, 2026-12-02; Maps 0.13.0)

The owner wanted a field tech on Maps this week without the in-development Loadout inventory. Maps 0.13.0 checks the same per-person switch as Loadout (set by an admin on the Access page at /access/), shows its own card when Maps is off for someone, and writes the roster entry for people who only use Maps so they appear on that page. The whole design, the rules and the tests are in section 36.

#### 35.24.1 Floors in floor order (owner, 2026-12-02; Maps 0.13.1)

The owner asked for a building's floors to show Basement, 1F, 2F, 3F and so on by default. `floorRank(name)` reads the trimmed, lower-cased floor name and gives a level, checked in this order:

- Below ground: sub-basement, subbasement, sb = -2.5 (under B2, so it sorts first); basement, bsmt, cellar, lower level, ll, b = -1; b1, b2, basement 2, lower level 2, p1, p2 = minus that number.
- Ground: ground, ground floor, g, gf, lobby, main, main floor, street = 0.5 (after the basement, before a floor named 1).
- Mezzanine, mezz, m = 1.5, or its own number plus 0.5 ("mezzanine 2" = 2.5).
- Numbered: the first whole number in the name ("1", "1f", "f1", "2nd fl", "level 2", "l2"), or a word one to twelve, first to twelfth.
- Top: attic = 9000; penthouse, ph = 9500; roof, rooftop = 9900.
- Anything else has no rank and sorts after every ranked floor, by natural name order.

Same rank: natural (number-aware, case-blind) name order. "No floor set" is always last. The building page's Sort by gets a first option "Floor" (Lowest first / Highest first), the default for anyone who has not chosen a sort on that device; "Plan order" stays. The same order (lowest first) is used for the editor's floor plan picker, the Move to another floor plan list, the Put in a building floor suggestions, the copy-north list, the All floor plans PDF (buildings stay in Plan order, floor plans inside a floor as they are), the Equipment list page headings and the CSV rows. Nothing is stored.

### 35.25 On-site essentials (owner, 2026-12-02; Maps 0.14.0)

Field techs are on site this week placing access points, switches, UPSs and racks from their phones. This release is the short list of things that help them today. Built in `maps/index.html` only; Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged (item docs have no shape check beyond the 0.1.0 fields, so `uplink` and the new types need no rules change). Not deployed.

#### 35.25.1 Details and the rack panel never stack

The bug: on a desktop, with a rack's Details side panel open, "Open rack" in the floating action bar (still reachable beside the side panel) opened the rack panel under Details, where it could not be seen.

- One open Details at a time is tracked (`DT`). `openRackPanel` closes any open Details first; `openDetails` closes the rack panel first. So the two are never both showing, on a desktop (side panels) or a phone (bottom sheets).
- Details opened from INSIDE the rack panel (a row's Details, the panel's Edit, or a new device from "Add a new device to this rack") remembers the panel (`back`). When that Details closes, any way (Done, Cancel, X or Esc), the same rack panel opens again, the row it came from is marked, and focus goes back to the button that opened it (the row's Details, or Edit). Details opened from anywhere else closes the panel and does not bring it back.
- The panel does not come back when the selection moved on while Details was open (a tap on another device), or when the rack is gone or on another floor plan.
- Esc closes one thing at a time: Details first (the panel comes back), then the panel.
- Links each way, plain buttons with tooltips: a rack's Details has "Open rack" at the top; the Details of a device inside a rack has "Open <rack label>" (it opens the panel with that device's row marked); the panel's header keeps "Edit" (the rack's Details).

#### 35.25.2 Every remove asks first

Every control that removes something a person made opens a small confirm (`confirmBox`): the title names the thing, Cancel has the focus (so Enter or a second tap answers no), the Remove button is red, and it closes only with Cancel, X, Esc (all three answer no) or Remove. An outside click does nothing (as every dialog). What each one did before:

| Remove | Asked before 0.14.0 | Now |
|---|---|---|
| A device: action bar Remove, Delete or Backspace key, the rack panel row's Remove | no (Undo only) | "Remove AP-03 from this floor plan?" ("Remove SW-01 from RACK-01?" inside a rack); Undo still brings it back |
| An empty rack | no (Undo only) | "Remove RACK-02 from this floor plan?"; Undo still brings it back |
| A rack with devices | yes ("Remove all") | unchanged, Cancel now focused; one Undo still brings everything back |
| A floor plan | yes | title now names it: "Remove the floor plan <name>?" |
| A building (with no floor plans) | yes | Cancel focused |
| North | yes | title now names the floor plan: "Remove north from <floor plan>?" |
| A building photo, the rack photo, the logo, the main photo | yes | Cancel focused |
| The site overview | yes | title now names the client: "Remove the site overview of <client>?" |
| An outline | yes | Cancel focused |
| A building note or floor note emptied (Edit building / Edit floor) | no | "Remove the note on <building>?" / "Remove the note on <floor> (<building>)?"; No keeps the form open |
| The site notes emptied (Site notes form or Edit client) | no | "Remove the site notes of <client>?"; No keeps the form open |
| The client's address emptied (Edit client) | no | "Remove the address of <client>?" (one question when both go); No keeps the form open |
| One corner of an outline while tracing | no | unchanged, the one exception: a small geometric edit with its own undo-corner step |

Take out is not a removal (the device goes back on the plan). Device fields cleared in Details (note, exact spot, MAC, install date, Wired to) are edits covered by Undo and do not ask. "Use default" is not in Maps.

The phone action bar: Remove is the last button, and the bar's buttons wrap so the last row (with Remove) is always the bottom row of the tray, inside the space the four tiles had. A finger that tapped a device on the plan was above the tray, so the bar that opens never puts Remove under it (measured at 320 and 390 px with the device just above the tray). The floating bar on wide screens (900 px and up, also touch tablets) now keeps clear of the device's whole 44 px tap circle, not only its picture.

#### 35.25.3 Wired to

The owner: "Maybe we add in the AP details panel which rack they are wired to", as the start of a topology.

- Data (35.9): `uplink` on a device, never a rack: `{ rackId, rackLabel, switchId, switchLabel, port }`, always all five strings (so a merge write can never keep an old part), any part empty; all three choices empty removes the field. Journaled, offline-safe, live like every device change; Undo and Redo carry it.
- Details, directly under Exact spot and its picks: "Wired to" (a fieldset; tooltip on the legend and on each label) with Rack, Switch and Port in one row that wraps on a phone (16 px fields). Rack: "Not set", then this floor plan's racks (group "This floor plan"), then every other floor plan's racks under "building / floor / floor plan" in the picker's order. Switch: off until a rack is picked; "Not set", then the switches inside that rack in rack order (label and size). Port: text, 12 characters at most. Hint: "The rack and switch port this device's cable runs to." For a device inside a rack, Rack starts on its own rack (not stored unless something in Wired to is changed, so opening and closing Details writes nothing). Read-only Details shows it as text.
- Shown as one muted line "Wired to RACK-01 / SW-02 port 12" (only the parts that are set): read-only Details, the line over the action bar (after the exact spot), the floor plan list's Show devices lines (after the spot, before the note), and the rack panel's rows.
- "Wired to this rack" in the rack panel, after the rack's own devices (before "On this floor plan"), for every role: every device of the client whose `uplink.rackId` is this rack and that is not inside it. Grouped by switch (switch label as a small heading, in rack order; a switch no longer there after them; "No switch set" last), each group ordered by port, number-aware (2 before 10), then label. A row: picture, label, type, the floor plan's name when it is another one, switch and port. Tapping a row opens that device (switching floor plan when needed). Hidden when empty.
- Where the other floor plans' devices come from: the editor already holds every device of the open container live (one listener on `loadout_map_items` by `mapId`, since 0.4.0 one container per client), so no extra query and no index are needed, and the section covers every floor plan of the client. Floor plans still kept in an older container are not included (as for Move to another floor plan).
- Names in step: when a rack or a switch is relabelled in Details, every loaded device wired to it gets the new `rackLabel` / `switchLabel` in the same undo step. When a switch is taken out of the rack or removed, or the rack is removed, the devices keep the stored labels and the line says "(no longer there)" after that part until someone changes it; Undo brings the line back. Moving a rack to another floor plan keeps its id, so every link stays.
- History (35.21.4): `what: "wired"` with `from` and `to` ("wired to RACK-01 / SW-02 port 12", "wiring cleared"); only a change of rack, switch or port counts, not a relabel kept in step.
- Outputs: the CSV gains `wired_rack`, `wired_switch`, `wired_port` immediately before `north` (`turn` stays last), as shown (with "(no longer there)" when gone). The PDF's Equipment list gains a "Wired to" column after Exact spot; columns re-spaced to Label 46, Device 80, Exact spot 84, Wired to 78, Rack 42, MAC 84, Installed 52, Note 66 points; Device wraps to two lines, Exact spot, Wired to and Note to three, so the table still fits the page.

#### 35.25.4 Switch sizes

- New types `switch8`, `switch16`, `switch48` beside `switch24` (35.2): "UniFi 8-port switch" (short "8-port switch") and so on, prefix SW and ONE label sequence for all sizes (SW-01, SW-02 whatever the size), rackable, the switch colour, `fam: "switch"`. Each icon comes from the same part-list approach: port squares in one row for 8, two rows of 8 for 16, two rows of 24 for 48 (`portGrid`); the 24-port's parts are unchanged. Sizes 3.0, 4.0, 5.0 (unchanged) and 6.4 wide, all 1.6 tall.
- The tray keeps four tiles. The switch tile shows the size last used on this device (localStorage `loadout.maps.swsize`, with a memory copy; default 24) and a caret beside it (a split control; 44 px wide on a phone, a strip under the tile in the desktop rail, 44 px tall on touch). The switch tile takes a little more of the tray's width than the other three so "24-port switch" fits on two lines at 320 px. The caret, or a press and hold on the tile on touch (500 ms), opens a small chooser (a menu of the four sizes with their pictures, the current one marked "In use"); picking one makes it the tile's size and arms it. A tap or a drag on the tile itself places the shown size, as before.
- Details' Type list offers every size; a change between sizes keeps the label (both are SW). The rack panel's "Add a new device to this rack" has one "Switch" button that opens the same chooser (picking also sets the tray's size).
- Counts everywhere say "switches" for all sizes together (`famCounts`); the floor plan list's type headings and the Equipment list name the size ("8-port switches", "UniFi 48-port switch"). Exports draw each size from its own parts; existing 24-port devices are untouched.

#### 35.25.5 Exact spot: rack mounted

- A new quick pick, "Rack mounted", after the six of 35.21.6. A device inside a rack gets "Rack mounted in <rack label>" as the first pick.
- The worked-out text for a device in a rack with no spot typed is now "Rack mounted in <rack label>" (was "In <rack label>") everywhere it shows: rack panel rows, the floor plan list, the line over the action bar, read-only Details, the Details hint, the PDF. Still never stored; a typed spot wins; the CSV `spot` column stays empty for it.

#### 35.25.6 Empty rack wording

The empty rack panel reads "Nothing in this rack yet. Put in a device that is already on the floor plan, or add a new one below." When the floor plan has no device that could go in (no "On this floor plan" list), it reads "Nothing in this rack yet. Add a new device below, or drag one from the floor plan onto this rack." Read-only is unchanged.

#### 35.25.7 Default order

The sort control's small "Reset" link (client and building pages) is now a small secondary button "Default order" with the tooltip "Back to the default sorting. Nothing is changed or removed." It shows only when the sort differs from the default, puts the sort back, and asks nothing (it removes nothing). The header row still wraps inside 320 px.

#### 35.25.8 A note goes under the card's information (owner, 2026-12-02)

On the client page a building card with a note showed the note above its counts line. The card text now reads, top to bottom: the building's name (with its photo or icon, and its number in numbers mode, as before), the counts line, the "Edited ..." line, then the note (muted, two lines, the whole note in the tooltip); for editors with no note the "Add note" link stays at the bottom. The floor cards on a building page follow the same order: the floor's name (and Edited), its floor plans, then the floor's note (three lines) or "Add note". Checked with and without a photo, with a long note, in names and numbers mode, at 1440 and 320 px (`testCard14.cjs`).

#### 35.25.9 Choices where the brief was silent

- The confirm for a device inside a rack names the rack ("Remove SW-01 from RACK-01?"); a rack with devices keeps its "Remove all" button.
- A Details opened from the rack panel returns to it even when the device in it was renamed or had its type changed; it does not return when the selection moved on.
- Opening Details while another Details is open closes the first (no stacking).
- In-rack Rack pre-fill is shown, not stored, until something in Wired to is changed.
- The CSV writes "(no longer there)" after a gone part, like every other place.
- Not built: wiring for devices in older containers; a switch's own uplink to another rack is allowed (a switch is a device) but racks have none.

### 35.26 Rack panel and card polish (owner, 2026-12-02; Maps 0.14.1)

The owner sent phone screenshots of the rack panel ("the round X close button looks clunky and not clean as a circle button"; Change photo and Remove photo "smaller or icons or something cleaner") and asked for four pieces of visual polish. Built in `maps/index.html` only; Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged (outline entries and item docs have no shape check, so no rules change). Not deployed.

#### 35.26.1 Rack panel clean-up

- **Close control.** One shared control (`.mh .x`, used by every dialog, bottom sheet, Details panel and the rack panel) is now a plain X: an 18 px stroke icon in the app's ink colour inside a 44 px square, no border and no circle. A soft rounded-square background shows on hover and press; the focus ring is the app's. Name and tooltip are as before ("Close"; the rack panel's is "Close the rack panel", tooltip "Close the rack panel (Esc)"). It is 44 px on a desktop too (it was 38 there).
- **Rack photo.** The "Change photo" / "Remove photo" button row is gone. One More button (three dots) sits on the photo's top right corner: a 32 px round chip (white at 88 percent with a thin ink ring) in a 44 px tap area, tooltip "Photo options" (accessible name "Photo options for RACK-01"). It opens the app's menu (35.17 menus: arrow keys, Esc gives the focus back) with "Change photo" and "Remove photo" (red). Remove still asks first (35.25.2). Only `canAddRackPhoto()` (admin and manager) gets the control; everyone else sees the photo and nothing else. "Add photo" for a rack with no photo is unchanged.
- **Photo box.** The box takes the picture's own shape from the stored `w` and `h` (`aspect-ratio` set from them, so nothing jumps while the thumbnail loads): as wide as 240 px times the picture's width over its height, never wider than the panel, so never taller than 240 px, with no letterbox bars and rounded corners. An upright photo gets a narrow box on the left of the panel; a wide one fills the panel's width and is shorter. The whole photo shows (contain) and a tap still opens it larger. The 1 px edge is an inset outline, not a border, so the picture fills the box exactly. A photo doc with no `w` / `h` (not made by the app) falls back to the thumbnail's own shape, 240 px tall at most.
- **Move to another floor plan.** The button and its long disabled-reason paragraph under the note are gone. The panel header has a More button (three dots, tooltip "More for this rack: move it to another floor plan", name "More for RACK-01") beside "Edit", for editors only, with one item "Move to another floor plan". When moving is not allowed (`moveWhy`: locked in place, no other floor plan, floor plan not in a building yet) the item is disabled and the reason shows as muted text under it (the menu's own disabled style); pressing it repeats the reason in a toast. The device rows keep their own "Move to another floor plan" buttons.
- **Order of the panel**: label and close; note with Edit and More; photo (or Add photo); "N devices in this rack" and its rows; "Wired to this rack"; "On this floor plan"; "Add a new device to this rack".

#### 35.26.2 A photo badge on the plan, and a preview on desktop

- **Badge.** Any device doc with a `photo` (today only racks have one) shows a small picture badge on its top LEFT corner on the plan: a tiny picture glyph (frame, hill, sun) in a white disc with the ink outline, the count badge's size and level with it (the count badge is on the top right). It is drawn in the same overlay group as the count badge, so it stays upright at any turn and spin. Screen only: the PDF and the PNG never draw it (the exports have their own drawing code and were not touched; the test compares the PNG byte for byte, and the PDF's page contents, with and without the photo). `hasPhoto(doc)` is the one test, so a later release that adds photos to other devices gets the badge and the preview for free. A locked rack's lock normally sits top left too, so on a locked rack with a photo the lock moves down its left edge, just under the badge.
- **Preview.** With `(hover: hover) and (pointer: fine)` and a mouse, resting the pointer on such a device for about 1.2 seconds shows a card beside it: the photo's inline thumbnail (no network read), 220 px on its long side, the device's label under it, in the dark tooltip look. It prefers the right of the device, then the left, then below, then above; it stays 8 px inside the window and never covers the device. It goes away when the pointer leaves, on a press, on a wheel turn, on any pan, zoom or spin, on Esc, when the window loses focus, and when the device loses its photo. Touch never shows it; the badge and the rack panel are the way there. With reduced motion it appears with no fade. "Photo taken ..." is not in this release.

#### 35.26.3 Device icons with counts on floor plans

- Wherever a floor plan's summary line showed text (the floor cards on a building page, the "Not in a building yet" rows and their tick rows, the editor's Floor plans list) it is now a row of small type icons, each followed by a count bubble: access point, switch (every size together, drawn with the 24-port icon), UPS, rack, in that order, only the types that are there. Icons are about 18 px tall (the existing icon part lists); the bubble is a small rounded pill with ink digits on a pale grey. A floor plan with nothing on it keeps "Nothing placed yet". The building cards on the client page keep their text line ("3 floors, 5 floor plans, 12 devices, 1 rack").
- **Accessibility.** The row is one element (`role="img"`) whose accessible name is the by-type sentence ("6 access points, 1 switch, 1 UPS, 1 rack"); each icon has a tooltip with its part ("6 access points"); the icons and numbers inside are hidden from screen readers. The row wraps inside its card (flex wrap) and never pushes the card sideways, checked at 320 px.
- **Data.** A floor plan's outline entry (35.9) gains `kinds: { ap, switch, ups }` (switch is every size together); `devices` and `racks` stay. The editor computes it with the other counts (`computeOutline`), so a floor plan's card follows its devices as before. An outline written before 0.14.1 has `kinds: null`; its cards keep the old text ("8 devices, 1 rack") until an editor opens a floor plan of that container, which rewrites the outline once. No rules change (`loadout_maps` updates are open to every writer). The editor's own list reads the open floor plan's devices directly, so it is never behind.
- The accessible name for a card is the by-type sentence, not the old totals text ("8 devices, 1 rack"): the totals text carried less than the icons do.

#### 35.26.4 Building and floor notes in the tinted style

- The building's page has a "Building notes" section under the title and above the floors, built like the client's Site notes (35.22.6): with a note, the whole note (line breaks kept) in the same warm tinted box (the same tokens and left bar), "Edit note" in the heading row for editors; with none, editors see the heading and a quiet dashed box holding a line of help and "Add note"; read-only sees nothing. No byline in this release. The header under the title now shows only the totals.
- Each floor card shows the floor's note as a slim tinted strip below its floor plans (the same 13 percent warm tint, a 3 px left accent, text in the normal colour, at most three lines, the whole note in the tooltip). "Add note" and the pencil are as in 0.11.2.
- The client page's building cards keep the muted two-line note of 0.14.0, so cards in a grid do not all shout.
- Contrast (measured on the page, WCAG): building note text on the tint 14.11:1; the "Building notes" heading on the page grey 14.69:1; floor note text on its strip 14.11:1; count bubble digits on their bubble 12.95:1; the empty-state help line (muted grey) on the page grey 5.38:1 (worked out from the tokens). All pass AA (4.5:1).

#### 35.26.5 Choices where the brief was silent

- The close X has a 6 px negative right margin so the glyph lines up with the header's content edge while the tap area stays 44 px.
- The rack panel's header More is 30 px (44 px on touch), like the Edit button beside it; the photo chip is the only 32 px control.
- The photo box is left-aligned in the panel (an upright picture does not float in the middle).
- The More chip is on the photo itself, so a keyboard user reaches it right after the photo button; the menu is the shared `openMenu`.
- The lock icon of a locked rack that has a photo moves down its left edge, just under the badge (the photo badge takes the top left).
- The preview's label is the device's label only; it keeps no delay timer once shown and restarts the 1.2 s while the pointer is still moving on a device it has not shown yet.
- A floor plan whose outline has no `kinds` yet keeps its text instead of guessing from the totals.
- The empty "Building notes" box carries one line of help ("Access, keys, who to ask for, anything the next person in this building should know.") next to "Add note".
- Not built: "Photo taken ..." in the preview, device photos, a byline on building and floor notes.

### 35.27 Photo dates, cropping, readable badges, overview focus (owner, 2026-12-02; Maps 0.14.2)

Four requests from the owner, built in `maps/index.html` only (Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged; photo objects have no shape check, so `takenAt` needs no rules change). Not deployed.

#### 35.27.1 "Photo taken" date

The owner: "taking the metadata from the photo for the date the photo was taken so we know how fresh or old the photo is, and including that detail under the photo in the open rack panel."

- **Reading it.** `readTakenAt(blob)` reads the ORIGINAL file before it is shrunk (the canvas re-encode drops every tag). A small dependency-free reader walks a JPEG's segments to the "Exif" block (both byte orders, the sub-directory pointer 0x8769) and reads ONLY three dates, in this order of preference: the time taken (0x9003), the time digitised (0x9004), the file's date (0x0132). The first one that is a real date wins. Nothing else is read, kept or stored: no place, no camera. A PNG, WebP, pasted screenshot, a file with no block, a truncated file or junk gives "no date" and never throws. A date before 2000 or more than a day ahead is ignored.
- **Stored.** `takenAt` on the photo object (rack `photo`, building `photo`, client `mainPhoto`): the camera's local date and time as "YYYY-MM-DDTHH:MM:SS", not converted (the tags carry no time zone), or the field is left out. `normPhoto` keeps it only when it is a real date. The logo and the site overview never read or store a date. The stored image is re-encoded as before and carries no tag segment (tested: no APP1 in the file or in the thumbnail, the photo doc holds only the usual fields and `takenAt`, even when the source had a place block).
- **Shown.** Under the photo in the rack panel, a muted 12.5 px caption: "Photo taken Nov 30, 2026. Added by <name>, <date>." (the time of the shot in the tooltip of the taken date); with no date: "Date taken not recorded. Added by <name>, <date>." The same caption is under the larger view of a rack, building or main photo (the main photo's thumbnail in the client Edit form now opens it larger), and the desktop hover preview card gets the taken line only ("Photo taken ..." or "Date taken not recorded"). Existing photos show the not-recorded form; nothing is migrated.
- **In the form.** Before Save the preview shows "Taken Nov 30, 2026" or "No date in this picture", with the time in the tooltip.
- Choices where the brief was silent: the date format is the long form with the year (the app's `toLocaleDateString` month, day, year) so an old photo is obvious; `Added by` shows only the date when no name was stored; a file with a bad shot date but a good file date uses the file date.

#### 35.27.2 Crop when adding, and "Edit photo"

The owner: "Adding a crop photo feature when adding photos to the rack or anywhere might be very helpful. This should also have an edit photo in the options of existing photos to crop if needed, it might be helpful for saving on space too." Then: "the crop photo UI should have quick buttons to aspect ratios too, and the freeform mode should have a grid to help crop. As you crop the pixel dimensions should be displayed and visible."

- **The step.** The shared picture form (`pictureForm`: rack, building, main photo, logo) and the site overview's own form get a crop step under the preview: a frame with eight handles (corners and edges) and drag-to-move inside, starting at the whole picture. The area outside is dimmed. The frame is kept as fractions of the picture, so the shrunk preview and the original agree; the minimum is 64 x 64 pixels of the original. Pointer events (mouse, pen, touch), 44 px handle hit areas on touch, `touch-action: none` on the frame and handles. Handles are focusable buttons with names ("Crop: top left corner"); the arrow keys move a handle (1 percent a press, Shift 5 percent), and the frame itself moves the same way.
- **Shapes.** One wrapping row of 44 px buttons with `aria-pressed`: Free (default), Original, Square, 4:3, 3:4, 16:9, 9:16, each with a tooltip ("Wide, 16 to 9"). Picking a shape fits the largest frame of that shape, centred where the frame was. With a shape chosen every handle keeps it: a corner holds the opposite corner, an edge holds the opposite edge and keeps the other side centred; arrow keys on a handle keep it too. "Whole picture" resets the frame AND the shape to Free. Nothing about the shape is stored; each new picture starts at Free. The buttons work from the keyboard (Enter, Space).
- **Grid.** Thirds (two lines each way) inside the frame, a light line with a dark hairline beside it, in Free and in every shape, never catching a pointer event.
- **Live size.** A line under the picture, always visible while cropping: "Crop 2,480 x 1,860 px. Saves as 1,600 x 1,200 px." (the crop in source pixels and the size after the shrink to that kind's limit). It updates on every pointer move and key step; two lines are reserved so nothing moves; a separate polite live region speaks it only when the frame is let go. Beside it, "About 40 percent of the original area." when cropped. While the frame is not the whole picture, the older size line under the preview ("1600 x 1067 pixels, 14 KB, made smaller from ...") is replaced by "Original picture 3,200 x 2,133 px." so the two never disagree; it returns when the frame is whole again, and the line keeps its two-line height so nothing moves.
- **Saving.** Crop FIRST from the original pixels, then shrink to the kind's limit, then make the thumbnail, so a tight crop keeps more detail and a crop below the limit is never enlarged. The saved file's real size equals the "Saves as" numbers (tested). Applies to the rack photo, building photo, main photo, logo, and the site overview ONLY while it has no outlines (the outlines are fractions of the picture); with outlines there is no crop step.
- **Edit photo.** In the rack photo's corner menu (between Change photo and Remove photo), the building card's menu and the building page's controls, and the main photo and logo rows of the client Edit form. It loads the STORED full image (offline it says plainly that it needs a connection and Save is off) and opens the same step. Save writes the cropped result as a new file and deletes the old one, exactly as Change photo does; `takenAt`, the file name and the original "Added by" stamp are kept (no "Edited by"). A Save with the frame still at the whole picture changes nothing and writes nothing (a "Nothing was changed" toast).
- Choices: the toast words are "Photo cropped", "Rack photo cropped", "Main photo cropped", "Logo cropped"; the preview shows the shrunk picture (the frame is in fractions) and the original is kept in memory until Save; the size line of the form ("made smaller from ...") is unchanged and the crop lines are separate; the crop is not an Undo step (photos never were).

#### 35.27.3 Badges readable on a phone

The photo badge and the rack's count badge were drawn relative to the plan, about 7 px at Fit on a phone. Both now have a minimum of 16 px across on screen at any zoom, turn or spin (`badgeLayout`), growing with the plan above that as before and staying upright. They keep clear of the label chip (the level moves up when they would reach it) and, on a very small rack, of each other (pushed apart). A locked rack's lock sits under the badge, wherever the badge now is. The PDF and PNG keep the count badge's size (`badgeGeom(g, n)` without a layout is unchanged) and the photo badge stays absent. Tested at 320 px at Fit, zoomed in, and turned.

#### 35.27.4 Site overview: focus on the building under the pointer

The owner: "If you highlight over a building traced, the rest of the image should maybe go black and white so it acts as an extra focus?"

- With a mouse (`(hover: hover) and (pointer: fine)`), while the pointer is over a traced building's outline, its name chip or number badge, or its legend row, or while its outline has keyboard focus, the rest of the picture goes greyscale and a little dim and the area inside that outline stays in full colour; outlines, chips, number badges and the legend never go grey. Leaving restores colour.
- Built as the picture drawn a second time inside the SVG (an `<image>` using the picture's own object URL, so no second download), greyscale (CSS filter), under the outlines, cut by a mask: white everywhere, a black polygon over the focused building. The fade is 120 ms, none with reduced motion. No layout shift (tested: nothing moves, no layout-shift entries).
- Not in tracing mode and not on touch (the grey layer is not even created there). A chip or badge lets the pointer through to the picture, so it is found by its rectangle.
- Choice: moving the mouse over empty picture clears a focus set by the keyboard.

### 35.28 Name checks, who edited, phone notices and a newer-version bar, picture of the view (owner, 2026-12-02; Maps 0.14.3)

Five requests from the owner, built in `maps/index.html` only. Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged (no new collection, no new field with a shape check: `editedByName` rides on the outline entry, which the rules never inspect). Not deployed.

#### 35.28.1 Warn when a name is already in use

The owner: "Warn if a device or rack already exists with the same name somewhere else."

- Where: the Label field of Details, the only place a device's or a rack's label is typed by hand (racks and devices share it). Read-only Details has no field and no warning.
- What counts: another device or rack of the same CLIENT, on this floor plan or any other, with the same label after trimming and ignoring capitals. The name the device already has never warns (typing it back, or with other capitals or spaces, shows nothing).
- The line, under the field, in the app's amber hint style (`hint warnl`, the same one as the twin MAC line): `"SW-01" is already used on 2F (Main hall).` The place is "floor (floor plan)", the building too when the client has more than one ("Building A, 2F (Main hall)"), "this floor plan" for the one you are on, the floor plan's own name when it has no floor. Up to three places, then "and N more"; two or three read "A and B", "A, B and C". Each place is named once. The line is a polite live region and tied to the field (`aria-describedby`).
- It warns, it never blocks. While the warning shows, the primary button reads "Use it anyway" instead of "Done" (chosen over a second confirm box: the button change is the deliberate step, the person sees it before tapping, and Details has no other confirm). Everything else about saving is unchanged. Undo and the history entry are as before.
- Where the names come from. The open container's devices are already in memory (`S.items`, one listener on `loadout_map_items` by `mapId`, overlaid with the journal), so the check costs nothing and is live. A client's floor plans still kept in older containers (35.17) are read once per container, the first time a name is typed in Details (`otherNames`: one `DB.once` of the items by map each, the floor plan names from the container's outline), kept for ten minutes (`NU.cache`). A client with one container reads nothing.
- Offline, or a read that fails: "Could not check the other floor plans." under the field (plain hint, only when the typed name differs from the current one), the warning for this container still shows if it applies, and Done saves as normal.
- Automatic names are not touched and never warn: a device dropped from the tray, or added to a rack, gets the next free number as before. HOW IT IS SCOPED TODAY (`nextLabel`): it looks at `S.items`, which is the whole open container, so the number is unique across every floor plan of the client's own container (Demo client 1: AP-01 to AP-03 on the ground floors, AP-04 and AP-05 on Floor 2, the next one anywhere is AP-06). Two floors of one client therefore do NOT both get AP-01. The exceptions: floor plans still kept in an older container are invisible to it, so each container numbers from its own next free number (Demo client 2's second container has AP-01 and AP-02 and takes AP-03 although another container of that client also holds an AP-01); all switch sizes share SW; and two people placing a device at the same moment on two phones can still pick the same number (there is no server counter).
- Demo mode runs the same code on the same data.

#### 35.28.2 Edited time and who

The owner: the client page's building cards say "Edited <date>" only.

- Building cards, floor plan rows on the building page and a floor card's own heading now read "Edited Dec 2, 2:14 PM by <name>" (`editedText`, the app's `fmtWhen`: the year only when it is not this year). An entry with no stored name reads "Edited Dec 2, 2:14 PM". Nothing is invented. The client cards on the first screen keep their own line ("Edited by <name>, <date>", from the container's last write).
- Stored where the card already reads it: `editedByName` beside `editedAt` on each outline entry (35.9), written in the same outline write that moves `editedAt` (`computeOutline` when an editor changes something, `writeSheetPatches` for a rename or a move of a floor plan). Rule: a change made on this device is this person's (`S.user.name`); a time kept from the outline keeps its name; an entry new to the outline takes the name stamped on whichever of the floor plan and its devices is newest; an entry written before 0.14.3 keeps no name until the next real change to it. An idle open writes nothing (the outline compare still sees no difference). `buildings` is untouched; it is still written only through `writeBuildings`.
- A building card or floor heading shows the newest of its floor plans and that one's name (`lastEdit`).
- Layout: the line is a normal wrapping line (`.edl`; the floor heading's `.when` may now shrink and wrap), so at 320 px it wraps inside the card and never scrolls the page. On a building card the order stays: name, counts, Edited line, then the note.

#### 35.28.3 Smaller notices on phones, and a newer-version bar

The owner: "if changes are made and the user needs to refresh to reflect it it should let them know, on mobile these notifications should not be too large either."

- **Toasts under 640 px.** A fixed box with `left: 50%` only got half the screen to wrap in, which is why phone toasts stacked many lines. Now they sit between two 24 px margins (plus the safe-area sides), at most 340 px wide, 13 px type, top-centre, still placed under the top bar by `--toast-top`. Never cut off: no line clamp, no ellipsis, no clipping; a long message takes as many lines as it needs (a first build clamped to two lines and hid the instruction at the end of the locked-floor-plan message, so the clamp was removed). Still passive: no buttons, no pointer events. Desktop toasts are unchanged (14 px, centred, up to 520 px). Reduced motion: no slide.
- **The bar.** `#vbar`, `role="status"`: "A newer version of Maps is ready.", a "Refresh" button and a plain X (both 44 px). It is fixed at the very top, below modals (z-index 90), and sets `--vbh` to its own height; the page body, the list's sticky top bar and the editor (now `inset: var(--vbh) 0 0 0`) all move down by that much, so it covers neither the top bar's controls nor the tray; its own top padding is the safe-area inset (and the top bar's own inset is dropped while it shows). One line on a desktop, two at most at 320 px. No motion at all, so reduced motion is respected.
- **Detecting.** `checkNewVersion`: `fetch` of the page's own address (origin and path, no query string, no fragment) with `cache: "no-store"` and no credentials; the first 32 KB are read for `<title>Loadout Maps X.Y.Z beta</title>`; a higher version than `VERSION` (compared as three numbers, so 0.14.10 is newer than 0.14.3) shows the bar. A failed check, a non-OK answer or a page with no readable version says nothing. Not run on `file:`. When: 20 seconds after load, when the tab becomes visible (never within 5 minutes of the last check), and by a one-minute tick that checks only when 15 minutes have passed since the last one and the tab is visible. The X hides the bar for the session (`sessionStorage`, with a memory copy); it comes back only for a version newer than the hidden one.
- **Refresh** (`refreshForUpdate`) never loses work. It first writes what is waiting for the map doc (`flushCounts`). With changes in the journal and a connection, the bar says "Saving your changes first..." and waits (`J.settle`, up to 20 seconds) until the server has them, then reloads. Offline, or if the save did not finish, it asks (`confirmBox`, Cancel focused): "Refresh now?" and says the N changes are kept on this device and go to the server when back online; only "Refresh" reloads. The journal lives in localStorage and is replayed on load, so even then nothing is lost. The page never reloads by itself. The reload first fetches the page with `cache: "reload"` (3 seconds at most) so the browser's own copy is replaced.
- **What `loadout/sw.js` does with the Maps page** (read, not changed): its scope is `/loadout/`, which covers `/loadout/maps/`, and `maps/index.html` registers the same worker. Every same-origin GET goes through `networkFirst`: the network answers when it can within 4 seconds (the answer is also put in the shell cache), the cached copy only when it cannot, and a navigation falls back to the cached Loadout shell. So the version check and the reload both get the live page whenever there is a connection (the page's request keeps its `no-store` / `reload` mode through the worker's `fetch(request)`); on a very slow connection the worker may serve the cached copy for a check, which means "no newer version seen" until the next check. The worker's own "loadout-update" message is not used by Maps; Loadout shows a reload offer on it, Maps now has this bar. The worker needed no change. Not tested against a real deployed worker (the tests run in demo mode, where the worker is not registered): the check was tested by answering the page's own fetch with a higher version.
- Test aid on a local host only: `window.__mapsCheckVersion()` runs a check at once, ignoring the gaps.

#### 35.28.4 A picture of the view on screen

The owner: "button to have the ability to quickly download a png screenshot of the current view of the floorplan with devices laid out."

- Output's "Picture of this floor plan" still makes the whole plan, unspun. The new camera button (Lucide `camera`, inline SVG, tooltip and name "Save a picture of this view") is the last button of the zoom group (under Zoom to area on a computer, under Fit on a phone). It is 44 px, in the same column that wraps into a second one when the screen is short; checked at 320 and 375 px (no overlap, clear of the compass, between the top bar and the tray). It is for everyone who can open the floor plan, read-only people included (nothing is written), and is off while the plan is still drawing.
- `exportViewPng`: a canvas the size of the plan area times `max(device pixel ratio, 2)`, the long side capped at 4096 pixels and the area at 12 million. White background. The drawn plan (the same canvas the Output picture starts from) goes on at the live view transform (`translate, rotate (the spin), scale`), so zoom, pan, the saved quarter turn and the two-finger spin are all as on screen. Devices are drawn again as vector at the output size by `drawViewItems`, from the same part lists, in place on the spun plan and upright like the overlay: icon, label chip, lock, the rack's count badge and the photo badge at their on-screen minimum size (`badgeLayout`), the side chips of the compass, and the compass badge where it sits on screen. No buttons, tray, panels, selection frame, toasts. The plan raster itself has the resolution of the drawn canvas (up to 4096 px on the long side), so at deep zoom the plan lines are as soft as on screen; devices and text stay sharp.
- Delivery: `deliver` (as the Output files): on a touch device the share sheet when `navigator.canShare` takes the PNG, otherwise a download; a computer downloads. File name `client-building-floor-plan-2026-12-02-1414.png` (each part made file-safe by `slug`, empty parts left out). A download shows a passive "Picture saved" toast; the share sheet is its own confirmation. A failure says "Could not make the picture: ..." in a red toast.

#### 35.28.5 A rack's photo moves with the rack

The owner: "if a rack moves floor plans, it should take the rack's photo with it already if it does not."

Checked, not changed. The photo is a field on the rack's own doc (`photo`: file id, size, thumbnail, shot date, who) and the move writes only `sheetId`, `x` and `y` (merge writes; `itemState` leaves `photo` alone, so neither the move nor its Undo touches it). The photo's file and chunks are removed only when a rack is removed (`keepRackPhoto` / `sweepRackPhotos`), never by a move. Proved against the Firestore emulator with the live rules file loaded (`testRack143emu.cjs`, a write with no sign-in is refused with 403 to show the rules are on): a rack with a real photo (a JPEG with a shot date added through the app) is moved to another floor plan with `moveToSheet`; on the server the rack's `photo` object is identical and the file doc and chunk are still there after a wait; on the new floor plan the thumbnail shows, the full photo opens at 1600 px and the caption is the same text ("Photo taken Nov 26, 2026. Added by <name>, <date>."); Undo brings it back with the same result; leaving the editor and coming back deletes nothing. No fix was needed.

#### 35.28.6 Choices where the brief was silent

- Toast strings shortened so the usual ones fit two lines at 320 px (old -> new): the offline photo, logo, main photo and site overview removals "No connection. Removing a photo needs one, so nothing was changed. Try again with signal." (and the same with "the main photo", "the logo", "the site overview") -> "No connection. Nothing was changed. Try again with signal."; "<device> is locked in place. Unlock it first to move it to another floor plan." -> "<device> is locked in place. Unlock it first to move it."; "Put this floor plan in a building first. Then its devices can move to the client's other floor plans." -> "Put this floor plan in a building first, then devices can move."; the menu reason "Only a building with no floor plans can be removed. <name> has 3 floor plans." -> "<name> still has 3 floor plans. Remove them first." and its toast "Only a building with no floor plans can be removed." -> "Remove its floor plans first."; the toast when a floor plan still holds things "Remove what is on "<name>" first (8 devices: 6 access points, 1 switch, 1 UPS. 1 rack.)" -> "Remove what is on "<name>" first (8 devices, 1 rack)". Left long on purpose (they take three or more lines): error texts that carry a system reason ("Reason: ..."), "Could not make the picture: ...", and the long-press help texts, which are the controls' own tooltips.
- The duplicate check ignores capitals and the ends of the name but not spaces inside it; "AP 01" is not "AP-01".
- The warning is for Details only. There is no other typed label in the app.
- A name used only in an older container of the client says "another floor plan" when that container has no outline to name it from.
- The first screen's client cards keep their "Edited by <name>, <date>" line; only building and floor plan lines changed.
- The bar sits above the page's own demo banner; the demo banner moves down with the rest.
- The version check runs in demo mode too (the bar is the same).
- Not built: a server counter for automatic numbers, checking names on the plan while dragging, a re-render of the plan from the PDF at the view's own resolution for the picture.

## 36. Access: who can open Loadout and Maps (owner, 2026-12-02; Loadout 0.20.0, Maps 0.13.0, Access page 0.1.0)

The owner asked two things. First: "Will an umbrellaautomation.com user logged into Maps now have access to the Loadout inventory too, or can we create an admin side inside both to gate it ... because Loadout / inventory is still in development." Checked on 2026-12-02: yes, they would. Sign-in is shared (same site, same Firebase app), the rules let every verified company account read almost every `loadout_*` collection (`isMSPAdmin()` only), and Loadout treats a first-time visitor as a tech and writes their roster entry itself. Second, after a first design with three levels per app: "is there an admin table or portal for both that can let the admins log in and distribute access with checkboxes or toggle switches within the table, to make it easier moving forward?" So the design is a table of people with a switch per app, on one admin page that both apps link to. Later the same day the owner added: "on the access portion, don't let all admins have the ability to remove other admins; let my account be able to if needed" (36.10).

### 35.29 Phone space pass and clearer rack wording (owner, 2026-12-03; Maps 0.14.4)

The owner used 0.14.2 on an iPhone on site and sent marked-up screenshots. Their summary: "overall my screenshots biggest complaint on mobile was the use of space." Several labels also confused them. Built in `maps/index.html` only; Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged, and no data shape changed (stored history entries are never rewritten). Not deployed.

#### 35.29.1 Rack panel wording and controls

- **Words.** "Take out" is now **Remove from rack** and "Put in" is **Add to rack**, each with the rack glyph (two stacked units, Lucide `server`) and a small minus or plus badge in front of the words (`ICON.rackrem`, `ICON.rackadd`; icon and words, never the icon alone). The same pair is used in the rack panel's rows, the loose-device list, the device action bar ("Put in a rack" is now "Add to rack"), the "which rack" dialog ("Add SW-01 to which rack?"), tooltips, aria-labels ("Remove from rack: SW-01", "Add to rack: SW-01"), toasts ("SW-01 added to RACK-01"; "SW-01 removed from RACK-01. It is on the plan beside it."), the drag hint ("Drop to add it to RACK-01") and the undo labels. History lines are made at read time, so they now read "added to RACK-01" and "removed from RACK-01". Entries are stored as `{ what: "rackin" | "rackout", rack }`, not as text, so nothing is rewritten and old entries read in the new words too. "Put in a building" (the floor plan flow) is a different action and keeps its words.
- **The red button.** In the rack panel's device rows "Remove" is **Remove from floor plan** (still red, still asks). Its confirm now reads "Remove SW-01 from this floor plan?", the button "Remove from floor plan", and the text says "It leaves RACK-01 and the floor plan. To keep it on the floor plan, use Remove from rack instead. Undo brings it back." Elsewhere "Remove" is unchanged.
- **Up and Down** are arrow icon buttons (Lucide `arrow-up`, `arrow-down`), 44 px targets, `aria-label` "Move up" / "Move down", tooltips "Move SW-01 up one place in the rack"; disabled at the first and last row as before.
- **The loose list** is a fold, closed each time the panel opens: a button "Add a device from this floor plan (N)" with a caret, `aria-expanded` and `aria-controls`; it opens the same list (switches and UPSs before access points, locked devices keep their reason line and a disabled button). The state lives on the panel's own object (`RP.looseOpen`), so it survives repaints while the panel is open and is gone when it closes. The "On this floor plan / Devices that can go in this rack." heading and line are gone; the Find box (more than 12 devices) is inside the fold.
- **Wired to this rack.** Under a switch's heading a row shows "Port 12" when a port is set and no third line when not. Rows under "No switch set" with only a port read "Port 3" (capital P, the same as under a switch); with neither switch nor port they read "No switch or port set"; a typed switch name with no switch picked keeps the name plus "port 3".
- **Switch size chooser** (tray caret and the rack panel's Add a new device, Switch): the "In use" tag is gone; the current size has a Lucide `check` on the right and keeps `aria-checked`. What a tap does: in the **tray** it makes that size the remembered one for this device (`setSwSize`) and arms it (the tile shows it; tap the plan to place one); nothing is added. In the **rack panel** it makes that size the remembered one AND adds a new switch of that size to the rack straight away (`addToRack`, next free SW number, then Details opens for its note), every time: picking 48 twice adds two 48-port switches.

#### 35.29.2 Use of space on a phone

- **More menu, size of all devices:** one row of six equal segments (0.5x to 3x), 44 px tall, the current one marked (`aria-pressed`), fits 320 px; the same segmented row is used for Turn left / Turn right.
- **Client page:** the tap hint is directly under the site overview picture, above the numbered legend. "Trace buildings" is in the button row with Add building and Edit (same people: admin and manager, and only with a site overview, not while tracing); the heading row keeps Hide site overview and More.
- **Sort by** (clients list, client page, building page): the select grows to fill its row (`flex: 1 0 auto`, so it is never narrower than its longest option, which is what a select's automatic width is) with 28 px of room on its right for the arrow, and the direction button keeps its own width beside it (when "Default order" shows and does not fit the row, it fills a row of its own instead of sitting half-width); the first version of the 0.14.4 rule left only 6 px for the arrow, which put the arrow on top of "Recently edited". Under 640 px the visible label takes no room (it stays the select's accessible name, and the select also has `aria-label`), and the sort select and its direction button stay together as one unit that shares rows with the title and the page's buttons (`display: contents` on the button group, so its buttons wrap in the same rows). On the clients list "Add client" sits in the title row, the search box has its own row, then the sort controls. The page's buttons stretch to fill their rows so no small button is left alone. Desktop keeps the visible label and its layout.
- **Crop step:** "Whole picture" is the last button of the shape row (quiet dashed edge, 44 px) and still resets the frame and the shape. Under 640 px the eight buttons (Free, Original, Square, 4:3, 3:4, 16:9, 9:16, Whole picture) are a four-column grid of two full rows; "Whole picture" may use two lines inside its button. The reserved empty lines between the "Crop W x H px. Saves as..." line and the size line under it, and between "Drag a corner or an edge to crop." and the date line, are gone (a change of text can move the lines below it, but never the picture being dragged).
- **Rack panel, "Add a device from this floor plan (N)":** each row has the picture, the name and type, and the Add to rack button on the first line (button right-aligned, 44 px, icon and words kept); the exact spot, "Wired to ...", the note and "Locked in place. Unlock it first." run the full row width underneath. Long names wrap. This applies at every width (the side panel on a desktop is as narrow as a phone).
- **Rack panel, "Add a new device":** under 640 px Access point, Switch and UPS are one row of three equal buttons, the picture above the word (the Switch caret sits after its word); the size chooser still opens from Switch and stays on screen.
- **More menu:** Floor plans sits beside Output, and Lock floor plan beside Set north (or North), in a pair (`.mpair`, flex); when one of a pair is not shown (Output and Lock only show under 380 px; read-only people have no Lock or Set north) the other fills the row. Turn left / Turn right, the size row, "Your account (...)" and "Back to <building>" are as before. Every `data-m` and `data-k` is unchanged.
- **Cards under 480 px:** building cards and client cards put the picture and the name on the first row and the counts, the Edited line and the note across the whole card (order: counts, Edited, note); the menu button only reserves room beside the name. Floor plan rows on the building page do the same (picture, name and file name beside each other, counts and Edited line across the row; the menu sits at the row's top right).
- **Client cards on the first screen** read "Edited Dec 2, 2:14 PM by <name>" like the others (`editedLine`); an entry with no stored name shows the date and time only.

#### 35.29.3 General pass (every main screen and dialog at 375 and 320 px)

Changed:

- **Page margin** of the list pages (`.lbody`) is 16 px each side under 480 px instead of 24 px (it was the cause of the sort select and its direction button not fitting one row at 320 px, and it gives every card 16 px more width).
- **Turn left / Turn right** in More share one row, like the size choices (`.menu .seg`).
- **Rack panel row buttons** have 8 px side padding under 480 px so Move to another floor plan and Remove from floor plan can share a row.
- **Crop shape buttons** have 7 px side padding and a 5 px gap, so the shapes and Whole picture fit one row on a desktop dialog; under 640 px they are a four-column grid (35.29.2).
- **Client cards, building cards, floor plan rows** use the width under the picture (see 35.29.2); the sort select has slightly less side padding and the direction button 10 px under 640 px.

Looked at and left alone (reason): the account and Back buttons in More stay full width (a half-width label such as "Your account (Demo admin)" would wrap); Keyboard keys stays full width too; the crumbs in More wrap with a leading slash at 320 px (a line wrap of one path, nothing wasted); the single floor plan card shows a 140 px placeholder picture when no thumbnail exists yet (real floor plans have one); the Output dialog repeats "PDF with the equipment marked" as a heading and as the button (changing it changes what the controls say); the rack photo stays up to 240 px tall (owner's 0.14.1 choice); the empty Building notes box keeps its help line beside Add note.

#### 35.29.4 Roster entry: keep trying until it exists

What was wrong: Maps wrote the person's roster entry (`loadout_users/{uid}`) once, at sign-in, and only when that first read came from the server and found nothing. On a weak signal the read came from the cache or threw, the create was skipped, and nothing tried again. The rules treat a missing entry as a tech, so the person kept working in Maps but never showed on the Access page.

The fix is `ensureRoster` (inside `rosterStart`, `maps/index.html`). The rule: **write only after the server itself has just said the entry does not exist.** It reads with `getDocFromServer`; if the entry exists it is done and nothing is written (an admin's entry is never overwritten); if it does not exist it writes the same fields as before (`email`, `name`, role tech, `active: true`, `confirmed: false`, `addedBy: "self-sign-in"`, `addedAt` and `lastSeen` server times, no `apps`) and is done; on any error it logs a warning and stays not done. It runs at sign-in (after the app has started, so nothing waits on it; an existing entry still gets its `lastSeen` / `name` refresh), when the browser fires `online`, when the page becomes visible again, and on a timer about every 2 minutes, at most 12 tries. When done, and on sign-out, the listeners and the timer are removed (`gateStop`), and a result that comes back after a different person signed in is ignored. A test hook, `window.__mapsEnsureRoster`, exists on local hosts only. The rules did not change. Proof: `testRoster144emu.cjs` against the emulators (a failed first read gives no entry, the entry appears after the connection is back with exactly those fields, an admin entry is untouched, a good-signal sign-in still creates it, and a write the rules refuse is refused).

#### 35.29.5 Long notes fold to 3 lines (owner, 2026-12-03)

The filled-in "Site notes" (client page) and "Building notes" (building page) show their first 3 lines (line breaks the person typed are kept). Only when the rendered text is longer than that, a quiet button under it reads "Show all" (then "Show less"): a real button with `aria-expanded`, `aria-controls` the note, 44 px tall, a tooltip, working from the keyboard. Whether it is longer is measured on the rendered text (`scrollHeight` against `clientHeight` once the clamp is on), again on resize and rotation; a note of 3 lines or fewer shows in full with no button. The page opens folded; the open state is kept while the person stays on the page (repaints, saving another edit) and is cleared by `route()` when they leave. Edit, Add notes and the "who wrote it, when" line stay visible in both states. The short one-line notes on cards are not folded. All widths.

Changed in 0.15.0 (owner, after using 0.14.4 live: the folded box "still shows too much"): the fold is ONE line, not three. See 35.31.

### 35.30 The activity record, step 1 of 2 (Maps 0.15.0, 2026-12-03)

Why: a device's `history` (35.21.4) goes with the device when it is removed, and floor plans, buildings, notes and pictures have no history at all. An admin needs to see who changed what in Maps, per person and per floor plan, removals included. Step 1 (this release) writes the record; nothing new is shown in Maps. Step 2 is the view, on the Access page (admins only).

**The rules must be deployed before this release goes live.** Without them every activity write is refused; the edits still save (see "Never in the way"), but nothing is recorded and every edit logs a console warning.

#### 35.30.1 The collection and the rules

`loadout_map_activity/{id}`, one write-once doc per change. Rules (`work/watchtower/firestore.rules`, the Maps block): read `loadoutAdmin()` only; create `loadoutMapsWriter() && loadoutMapActivityShape()`; update and delete never, for anyone, admins included. The shape check: only the keys below; `v == 1`, `app == 'maps'`, `by` is the writer's own uid, `at` is the server's request time, `kind` a string of 1 to 24 characters, `what` 1 to 300, `mapId` at most 200, `byName` at most 120, `clientAt` a number, `items` absent or a list of at most 40. The collection is added to the generic `loadout_*` wildcard's exclusion list, read and write, as the five other Maps collections are, so the domain cannot read it and warehouse or admin cannot delete it through the wildcard.

#### 35.30.2 One entry

`v` 1, `app` "maps", `at` (server time: when it reached the server), `clientAt` (ms: when it happened on the device; well before `at` when the device was offline), `by` (uid), `byName`, `kind`, `what`, `mapId`, `client` (client or site name), `sheetId` ("" when the change is not about one floor plan), `building`, `floor`, `plan` (floor plan name), `items` (optional, at most 40 `{ id, label, type, did }`), `more` (how many devices were left out past 40; only when there were). Every name is stored as it is at the time, so a later rename or removal does not change old entries.

- `kind`: "edit" (a change made in the editor, one Undo step), "undo", "redo", "plan" (floor plan added, removed, renamed, moved up or down, put on another building or floor, locked or unlocked), "building" (added, renamed, merged, moved, removed; floors renamed or merged; outlines traced, adjusted, moved or removed), "client" (client or site added, Loadout client changed, site renamed, address, the picture on the card), "note" (site notes, building and floor notes), "photo" (logo, main photo, building photo, rack photo, site overview).
- `what`: the Undo label for editor changes ("place AP-01", "remove RACK-01 and 2 devices", "add SW-01 to RACK-01"), the same label for its Undo and Redo, and a short plain fragment for the rest ("remove floor plan Ground floor east", "add 2 floor plans (East, West) to North building, floor 2", "rename building North to North wing", "add the site notes of Demo client 1"). Trimmed to 300 characters.
- `items[].did`: "placed", "removed", or the device history words of the change joined with commas ("moved", "rackin", "rackout", "floorplan", "label", "type", "mac", "installed", "spot", "wired"); "changed" when the change has none (a resize, a lock, a note). An Undo runs the step backwards, so undoing a removal says "placed".

#### 35.30.3 Writing it (maps/index.html)

- One helper, `logAct(kind, what, extra)`, builds the entry and writes it with its own `setDoc` on a new doc id (`DB.act`). It is never awaited by the edit and never put in the same write or journal entry as the change; a failed or refused write logs one `console.warn` and nothing else. Offline, Firestore queues it and sends it on reconnect.
- Only a signed-in person who may edit (`S.canEdit` and a real `S.user`) writes one; a viewer never does. The demo keeps the entries in memory only. On local hosts `window.__mapsActLog()` returns this session's entries and `window.__mapsActBreak = true` spoils the next one with a key the rules refuse (tests only).
- `commit()` (with or without an Undo step), `undo()` and `redo()` write one entry per step. The device words come from the same pass that stamps device `history` (`stampHistory` now also answers them), so device `history` is unchanged. A step that only moves one device writes an entry only if this session has not recorded a move of that device in the last 60 seconds (ten nudges are one entry); adjusting a building outline counts the same way per building.
- Also hooked: add / rename / merge / move / remove building, add building while tracing, Edit floor (rename, merge, note), Edit building note, rename / move up or down / remove floor plan, Add floor plan (one entry per save, also when it stops part way), Put in a building and Bring floor plans in (one entry per save with what got done), Add client, Edit client (Loadout client or site name, address, site notes, the picture on the card: one entry each), Site notes, logo, main photo, building photo, rack photo (add, change, crop, remove), the site overview (add, replace, remove), and outlines (trace, adjust, move or swap to another building, remove).
- Left out (automatic, not a person's choice): map counts, `sheetCount`, `outline`, `macs`, thumbnails, the building list sync on an editor's first visit, the recount and the removal of an emptied older container after a move (the move's own entry covers it), plan file clean-up, rack photo file sweeps, the roster entry and the gate.

#### 35.30.4 Never in the way

The record is best effort. A refused, failed or slow activity write never blocks, slows or undoes the change; the change goes through the journal exactly as before. Proof (`testAct150emu.cjs`, emulators): with `__mapsActBreak` on, the device is still saved on the server while its entry is refused, and the next entry goes through again.

#### 35.30.5 Step 2 (not built)

The view on the Access page: activity per person and per floor plan, for admins, reading `loadout_map_activity`.

### 35.31 Long notes fold to one line (owner, 2026-12-03; Maps 0.15.0)

The owner, after using 0.14.4 live: the folded Site notes / Building notes box "still shows too much" (three lines, then a Show all row, then the "Added by" row). Replaces the 3-line fold of 35.29.5.

- Folded: ONE line of the note (line breaks shown as spaces), cut with an ellipsis, and "Show all" on the SAME row at its right end. The text takes the rest of the row (`min-width: 0`) and gives way first; the button never wraps and keeps its 44 px target, so the box is one row (about 46 px). Nothing else shows while folded: the "Added by ... / Updated by ..." line is hidden until the note is open. CSS: `.nfold` on the `.snbox` (a flex row).
- A note folds whenever it would take more than one line: it has a line break, or its text lays out on more than one line (measured unfolded, from the text's line boxes). A note that fits on one line shows as before, with its "Added by" line and no button.
- Open: the whole note, the "Added by / Updated by" line, and "Show less" under the text, as before.
- Unchanged from 35.29.5: Site notes and Building notes alike, every width; starts folded on each page open; the open state survives repaints and saving an edit; `aria-expanded` / `aria-controls`; the tooltips (folded "Show the whole note", open "Fold the note back to one line"); measured again on resize. At 320 px the button stays on the row and the text gives way. The heading's Hide notes and Edit buttons and the cards' one-line notes are unchanged.

### 35.32 Click another device while Details is open (owner, 2026-12-03; Maps 0.15.1)

The owner found it on a wide screen: with Details open for one device, clicking another device on the floor plan did nothing to the panel. Also asked for a clearer mark on the device whose panel is open, and for Redo to be easier to find.

- Details, wide screens: clicking a different device opens THAT device's Details and selects it. A rack counts as a device here. Clicking the same device again does nothing new. Clicking empty floor plan is as before (nothing selected, Details stays open). Viewers (read only) switch at once. On a phone the sheet covers the plan, so nothing changes there.
- Unsaved edits: nothing in Details tracked them before. The form's values are now compared with what it opened with (label, type, spot, note, MAC, install date, rack, switch, port). No difference: switch at once. A difference: the app's own confirm sheet asks "Save your changes to <name> first?" with Keep editing (the focused, safe answer; also Escape and X), Don't save and Save. Keep editing leaves the panel and the typed text alone and puts focus back in the field the person was in. Don't save drops the edits and switches. Save runs the very same save as the Done button (the Done handler became one function, `doSave`, that returns true or false); if a field is not valid it returns false, the panel stays on the first device and the field's error shows as it does today.
- The activity record: switching and selecting log nothing. A prompted Save logs exactly the one entry a normal save logs.
- Rack panel: with a rack's panel open, clicking a different rack opens that rack's panel (it saves as it goes, so no question). Clicking a non-rack device closes the panel as before.
- Halo: while a Details or rack panel is open for the selected device, a soft blue halo (see-through fill, a slightly stronger outline) sits behind the device, 11 px clear of it at any zoom, drawn in the screen overlay only. It takes no clicks (`pointer-events: none`), is static for everyone (no animation, so nothing for reduced motion to turn off) and is not part of the PDF, the picture or the list, which never read the overlay. The dashed selection outline stays.
- Undo and Redo: the pair keeps its shape, 1 px border and full opacity when disabled, with the icon in the muted text colour (about 5.8 to 1 on the white header). Only the tooltip and the disabled state say there is nothing to do. What the buttons do is unchanged.
- Test aids on a local host only: `openDetails` and `switchDetails` on `window.MapsTest`.
- Not built: dragging a different device while Details is open still leaves that Details open (the halo then goes, since the selection moved).

### 35.33 The sign-ups note (owner's sign-ups dashboard, 2026-12-03; Maps 0.15.2)

- The owner's sign-ups dashboard shows which site each new account was first seen on. Several sites share one login, so it could not tell. Maps now tells it, as site `loadout-maps` (Loadout sends `loadout`, Access `loadout-access`).
- `reportSeen(user, "loadout-maps")` is called in `onAuthStateChanged` right after the `@umbrellaautomation.com` check and before the awaited roster and gate reads. That covers a fresh sign-in, a returning person at boot, and a person the gate then refuses. It is never awaited, and it runs once per person per page load (an in-memory set), so a gate retry or a second auth event cannot send twice.
- POST `https://pawprints-worker.sevendwarfs.workers.dev/signupwatch/seen`, `keepalive`, headers `Authorization: Bearer <ID token>` and `Content-Type: application/json`, body `{"projectId":"watchtower-6fbe1","site":"loadout-maps"}`. The token is only ever in that header, never in a URL, never logged.
- Once a day per device: `localStorage` `sw-seen:loadout-maps:<uid>` holds the time of the last success (any 2xx; the worker answers 204). Under 24 h old means skip. Any other answer, a throw or a hang stores nothing, so the next load retries. Failures are swallowed (one `console.debug` line at most); nothing is shown, no toast, no banner.
- Off in demo mode. On localhost and 127.0.0.1 it is off unless the address has `?seen=1`; on any other host `?seen=1` does nothing. Offline: nothing is queued, the next load tries.
- Unlike Loadout's copy, the emulator is not a reason to skip (the emulator needs a local host anyway, so `?seen=1` is the one switch, and the tests rely on it).
- No CSP on the page, so none was added. `sw.js` returns early for every request that is not a GET, so it never sees this POST, and the worker is not in its cache lists. Only the app version changed; `sw.js` is untouched.
- No rules change. Nothing on screen changes.
- Test: `testSeen152emu.cjs` (emulator; the worker URL is intercepted, nothing reaches the real worker).

### 35.34 Export fixes: nothing cut at the plan edge, a full equipment list, a safer CSV (Maps 0.15.3)

A read-only audit of the four exports (35.33 was the last release before it) found three defects worth fixing at once. This release fixes exactly those three. Nothing else about the exports changed.

What was wrong

- A device placed at or near the edge of a floor plan lost part of its symbol and most of its label chip in the PDF, the PNG and the view picture. The symbol and chip were drawn at the true spot, but the page or picture stopped at the plan's edge. A device at 0, 0 had its chip cut about 200 px on the left and 45 px on the top; one at 1, 1 with a 40 letter label lost about 500 px on the right and 107 px at the bottom. Real plans have devices at walls, so this would have shown on real jobs.
- The PDF equipment list cut text short with "...": labels ("AP-ED..."), install dates (the year was lost on every row: "Nov 24, 2..."), device names (two lines), the rack column, and notes (three lines, then "...").
- The CSV wrote a text cell that starts with `=`, `+`, `-` or `@` as it was, so a spreadsheet opening the file could run it as a formula (a note of `=HYPERLINK(...)` was confirmed).

What changed

- `exportExtent(items, W, H, isc, measure)` works out how far each device symbol (with its outline), label chip (with its border) and rack count badge reaches past the plan's own edges, and returns the white margin each side needs: nothing on a side where nothing sticks out, the overshoot plus 3 units on a side that does. The device stays at its true spot on the plan; nothing is moved.
- `exportPng`: when something sticks out, the picture is drawn on a white canvas with that margin, the plan placed inside it. If the grown picture would pass the existing size limits (4096 px on the long side, 12 million pixels) the whole picture is scaled down to fit, so the long side stays at or under 4096. When nothing sticks out the picture is the plan, exactly as before (same pixel size, checked against 0.15.2).
- `exportPdf`: when something sticks out, the original page is not copied. It is put on a new, larger page as an embedded page, cut to its visible box (the crop box, else the media box) and turned the way it is shown (own rotation plus the saved turn), and the devices and the north mark are drawn on top at the same spots of the plan. So rotation and offset crop boxes keep working, and anything the original page drew outside its crop box stays hidden. The new page has no rotation of its own (it looks the same). When nothing sticks out the page is copied as before (same page size, still a turned page when it was). `drawItemsOnPdf` and `drawNorthPdf` take an optional frame (plan size and where its top left sits on the page).
- `exportViewPng` was NOT changed. It is a picture of what is on screen, and the markers and chips are drawn as vector over the plan with no clip at the plan's edge, the same as on screen. The audit's cut chip in the phone picture was the edge of the screen, not of the plan. A test now compares every device box on screen with the picture.
- `listPages` (the Equipment list): no text is cut with "..." any more. Every cell wraps inside its column (a long word with no spaces, such as a 40 letter label, breaks between letters), the row grows to fit, and a row is never split across pages: it moves whole to the next page under a repeated column header. The Installed column is as wide as the longest date with its year (measured), so the date is on one line. The columns were rebalanced across the same 532 points. The title block (site name, address, site notes, "Made by", counts), the building, floor and floor plan headings and the building and floor notes wrap instead of being cut too. Only a row taller than a whole page (a very long note, say 2,000 characters) carries on to the next page, line by line, under the repeated header.
- `exportCsv`: a text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading single quote, then the usual quoting applies. The numeric columns (x, y, size, rack_order, north, turn) are left alone. The header is unchanged and there are still 24 columns.
- Test aids on a local host only: `exportExtent` and `onScreen` on `window.MapsTest`.
- Test: `testEx153.cjs` (desktop and phone). Test floor plans of four shapes (1200 x 800, a turned page with an offset crop box, A0, tall and narrow), each with a calm twin and an edge twin; the PNG and PDF are captured from the real downloads and checked for size, margins, ink inside every symbol and chip box, a blank outer row and column, kept plan content, and the list text with PyMuPDF.

Left for later (found by the audit, deliberately not touched here)

- Non-Latin text (Greek, Chinese and so on) still prints as "?" in the PDF list and chips (the PDF font is Helvetica, WinAnsi only). The CSV keeps it.
- The CSV always covers every floor plan of the open container; there is no "this floor plan only" choice.
- The PDF and PNG do not draw the device lock icon or the photo badge that the screen and the view picture show.
- "All floor plans" means the open container only; a whole-client PDF or CSV is not possible yet.
- iPhone and iPad: the share sheet is asked after the PDF is built, which may be outside the tap; a download is the fallback. Not testable here.
- Memory on older phones when a 4096 px picture or a many-plan PDF is made; offline "All floor plans" fails whole if one plan was never opened on the device; file names are not cleaned of control characters, trailing dots or reserved Windows names.
- Two devices that are close together still overlap their chips, and a device at the very top right corner has its chip partly under the north arrow (the arrow stays where it was). Neither is a cut, so neither is fixed here.
- A grown PDF page is a new page, so a PDF page's other contents that are not page content (links, form fields on the original plan page) are not carried to it. The scanned plans in use have none; a plan with links would lose them only on a page that needed a margin.

### 35.35 Rack view: a U-by-U face of each rack, over its photo or on its own (owner, 2026-12-08; NOT built, plan only)

The owner saw Hudu's rack page (a numbered face, Front and Rear, a + on every
empty slot, reserved slots, colored blocks by type, utilization bars) and
wants the same in Maps, plus one idea Hudu does not have: draw the U slots
over the real photo of the rack, so a device on screen sits where it sits in
life, with one switch that hides the photo when it is out of date or missing.

How it opens (easy to reach, nothing new to learn)

- The rack panel (35, 0.2.0) gets a **Rack view** button on its first line,
  beside Edit; the rack's photo thumbnail in the panel opens it too.
- On the plan, a double-click (desktop) or long-press (phone) on a rack opens
  Rack view straight away; a single click still opens the panel as now.
- Its own address, `#rack/<rackId>`, so it can be bookmarked, sent, and opened
  by a rack label's QR later. Back returns to the plan with the panel open.
- A full-screen view on a phone, a wide modal on a desktop. Print button
  (one page: the face, the list, the counts).

What it shows

- The face: rows numbered 1 to the rack's height, top to bottom or bottom to
  top (the rack's own setting, as Hudu's "Ascending"). Front and Rear
  columns side by side on a desktop; a Front / Rear switch on a phone.
- Each device is one block that spans its U (a 2U UPS is two rows tall),
  colored by its Maps type color (`--t-sw`, `--t-ups`...), label on top and
  type under it, the same icon as the plan. Full-depth devices fill both
  sides. Reserved slots are hatched with their note ("Reserved for the
  NVR"). An empty slot reads "Empty" with a + (44 px) that opens Add with
  Start and End set to that slot.
- Clicking a block opens that device's Details, as clicking a row in the
  panel does now (and comes back to Rack view when it closes).
- Above the face: U used (for example 11 of 16, 69%), and, when wattages are
  known, power draw against the rack's max watts. Under it, Unplaced: the
  rack's devices that have no U yet, each with Place.

The photo overlay

- **Photo on / off** sits at the top of the face. On: the rack's photo
  (35, 0.10.0) fills the face area and the U grid is drawn over it, the
  blocks semi-transparent with a solid outline and a label chip, so the
  real gear shows through. Off: the plain digital face. Remembered per
  device (browser); on by default only when the rack has a photo and it has
  been aligned.
- **Align the photo** (editors only, once per photo): drag four corner
  handles onto the rack's rail corners (top-left, top-right, bottom-right,
  bottom-left of the mounting rails) and confirm the top and bottom U
  numbers they span. The grid is then warped to that quadrilateral (a
  perspective transform), so a photo taken a little off-square still lines
  up. Saved with the photo; replacing the photo clears it and asks again.
- A note under the switch says when the photo was taken (`takenAt`, 0.14.2)
  and, when it is older than the newest placement change, "The photo is
  older than the last change to this rack", so a stale photo is obvious.
  Rear photo: optional second photo with its own alignment, used when the
  Rear side is showing.

Adding and changing

- Add (from a + or the Add button): Start and End U, Side (Front, Rear, Full
  depth), Mark as Reserved (note) or Used by a device; the device comes from
  a search over this floor plan's rackable devices (label, MAC), or "New
  device" of a chosen type, as the panel's Add does today.
- Drag a block to another slot (desktop), or Move with Up and Down U
  buttons (phone and keyboard). A slot already used refuses with its name.
- Every change writes the existing `history` entry (`rackin`, `rackmoved`)
  with the U range, so the activity record (35.30) reads "moved to U12-13".

Data (additive; no migration needed to keep working)

- A device in a rack gains `rackU` (the lowest U it takes, as the rails
  number them; built this way in Maps 0.19.0), `rackUs` (height
  in U, default 1) and `rackSide` (`front`, `rear`, `full`; default
  `full`; owner 2026-12-10: gear fills its U front to back unless shallow). `rackOrder` stays and keeps the panel's list order; when `rackU`
  is set the list sorts by it.
- A rack gains `heightU` (default 42 until set; the first Rack view asks), [built 0.19.0 without a default: Rack view asks; reserved slots and blocks are stored together in `rackBlocks`, 0.20.0]
  `startU` (1), `ascending` (bool), `maxWatts` (optional), `reserved` (a list
  of `{ id, u, us, side, note }`), `blocks` (non-device gear, see the
  owner's answers), and on its photo `align` (the four
  corners as fractions 0 to 1 of the picture, and the top and bottom U they
  span); `rearPhoto` the same, optional.
- Device height and wattage default from the type (switch 1U, UPS 2U) and,
  later, from the Ubiquiti reference list in `catalog/ubiquiti.json`
  (Loadout 0.21.0) once it carries `rackUs` and `watts` per model.
- Existing racks keep working: devices with no `rackU` show under Unplaced,
  and **Place all in order** fills U1 down in their current order in one
  write.
- The CSV export gains `rack_u`, `rack_us`, `rack_side`; the PDF list shows
  "U12-13 Front" in the Rack column; the PDF gets an optional rack page.

Build order (each its own release)

1. Data fields, Rack view read-only (digital face, Unplaced, Place all),
   entry points. Maps 0.16.0.
2. Add, reserve, move, drag, history. 0.16.1.
3. Photo overlay: align, on/off, stale note; rear photo. 0.17.0.
4. Power and print, and sizes from the catalog. 0.17.1.

Owner's answers (2026-12-08)

- Rack height: asked the first time anyone opens Rack view for a rack with
  no `heightU` (6U, 9U, 12U, 24U, 42U, or a number); no silent default.
- Numbering: U1 at the bottom by default (`ascending` true), with the
  per-rack switch to flip it.
- Wall-mount and small cabinets: vertical only; a 6U to 12U cabinet is a
  short vertical rack. No horizontal layout.
- Patch panels, shelves, blanks, cable managers: simple named blocks on the
  rack itself, `blocks: [{ id, kind ("patch"|"shelf"|"cable"|"blank"|"other"),
  label, u, us, side }]`, no device record, no MAC, no plan marker.
- Aligning a photo: any editor (the people who can place devices today).

### 35.36 Client report (Maps 0.17.0, 2026-12-09)

A PDF to hand to the customer at handover, from Output. It follows the approved preview (future/maps-report, preview 0.2.0), Client preset only. Internal report and Runbook come in later releases and are not shown yet.

The dialog

- Output gains "Client report" under "For the customer". It closes Output and opens its own dialog, in the house style: it closes only by X, Cancel or Escape, every target is 44 px, and nothing scrolls sideways at 320 px.
- Covers: "This floor plan" or "All floor plans" (the open container), shown only when the container has more than one floor plan. Paper: Portrait or Landscape, US Letter like the equipment list.
- Include, with the Client preset's defaults: MAC addresses (off), Wiring (off), Notes (off), Photos (on), Who and when (off), Network diagram (on).
- "Make the PDF" builds it in the browser with pdf-lib and hands it to deliver(), the same path as the other outputs. Nothing is written to the database (the test counts the writes). It works in demo mode and offline once the floor plans have been opened.

What is in it, in order

- Cover: the Maps lockup (the Maps line mark, "Maps", and "UMBRELLA AUTOMATION" in small letterspaced capitals under it, left-aligned), "Install handover report", one line on what it covers, then client, building, floor, floor plan (or buildings and the number of floor plans), date and who made it.
- Contents with page numbers, only when it covers more than one floor plan.
- Each floor plan on a new page: its title (floor, building), the plan picture with the devices, made by markPlanPage (the drawing of "PDF with the equipment marked", moved out of exportPdf unchanged, exportExtent margins included) and placed inside the page, a key of the symbols on it, the device table, and the counts by kind. A plan with nothing on it says so, with no table and no counts.
- Device table: Name, Kind, Where it is, Installed, then one column per switch that is on (MAC address, Wired to, Note, Placed and last changed). It uses pdfWrap, now shared with the equipment list: nothing is cut or ends in "...", a row moves whole to the next page under a repeated title and header, and dates and MACs stay on one line. "Not recorded" or "Not wired" is shown, in grey, where a value is missing.
- Network diagram (see below), when the switch is on and at least one uplink is recorded.
- Racks: each rack's devices in rack order, with the rack's photo beside the list when Photos is on (the stored photo, else the small copy on the rack) and its note when Notes is on.
- Counts by kind for all floor plans, when it covers more than one.
- Site and building notes (Notes on): the client's site note, then each building's and floor's note in the report.
- Sign-off: "Installed by" and "Accepted by", each with Name, Signature and Date lines, kept on one page.
- Every page has a footer: client, what it covers, "page N of M", and "Client report".
- A part with no data is left out, heading and all.

The network diagram

- A top-down tree per floor plan, drawn from each device's stored uplink (rack, switch, port). It starts at whatever has no uplink, because Maps keeps no carrier or gateway record. A device hangs under the switch its cable runs to, with "port N" on the line when Wiring is on. A switch's plain devices wrap into rows under a spine, as in the preview, so no name shrinks.
- A device fed from a switch on another floor plan starts its own tree there, with "Fed from <switch>" (and the port when Wiring is on, and that floor plan's name) under its name.
- An uplink to a rack with no switch set, or to a switch that is no longer there, hangs under a plain rounded box named for it.
- A device with no uplink that feeds nothing goes in a "Not wired yet" group.
- No power lines: Maps does not keep what a UPS powers.
- A floor plan taller than a page is scaled down to fit, so nothing is cut. A loop in the uplinks (A to B, B to A) is cut at the second link.
- The same symbols and labels as the plan, and a key under it.

Waiting on data (left out of this release, nothing made up for them)

- Contacts and who to call; what feeds a panel, breaker or carrier hand-off; model and serial; device photos (only racks have photos); what a UPS powers; rack units (racks list in rack order, no positions). Rack units come with Rack view (35.35). That plan's build order said Rack view would be Maps 0.16.0; that number went to Sign out everywhere and this report took 0.17.0, so Rack view starts at 0.18.0 or later.
- Whole building or whole site across other containers (one read per container): 0.17.1.
- Internal report, Runbook and the spreadsheet rows output from the preview.

Test: testRep170.cjs (desktop 1280 and phone 375, demo mode). It checks the dialog, reads the real downloaded PDFs with PyMuPDF, and turns each switch on and off. It also covers empty parts, long text, both paper sizes and both Covers choices, and the diagram from uplinks set in memory.

### 35.37 Rack panel device rows, one row of buttons (Maps 0.17.1, 2026-12-09)

The owner said the desktop rack panel had "way too many buttons stacked". Each device showed four rows of buttons. Design B of the approved preview (future/maps-rack-rows, "B. More menu") is built.

- One row per device: Details, Move up, Move down, and More (the Lucide ellipsis, three dots). More has the label "More actions for <device>" and the tooltip "More actions".
- The More menu holds "Remove from rack", "Move to another floor plan", a divider, then "Remove from floor plan" in the danger colour. Each item has the icon its old button had and runs exactly what the old button ran: same toast, same confirmation, same history. "Move to another floor plan" is left out when the old button was (no other floor plan to move to). Read-only people see Details only, as before, so they get no More button.
- The menu is the app's existing openMenu (role=menu, menuitem, aria-expanded, arrow keys, Home, End, Escape gives focus back, Tab or a click outside closes it, one open at a time). It sits on the page, fixed, so the panel's scroll area cannot clip it, and it flips up or shifts when it is near the bottom or the edge. New in openMenu: an optional class, small icons, and a divider before an item. Arrow Down on the More button also opens it.
- If the panel repaints while a menu is open (another person's change), the menu closes instead of being left without a button.
- Every text line in the row wraps (the exact spot, "Wired to ...", the note): nothing ends in "...". The note is no longer cut at three lines in this row. The install date now shows its year (the same formatter the PDF list uses).
- Sizes: 32 px buttons on a desktop with a mouse, 44 px at 640 px wide and under or on touch (the row may then wrap to two lines). Nothing scrolls sideways from 320 px.
- Same markup is used in the desktop side panel and in the phone dialog. The list of devices that can be added to the rack is not changed.

Client report cover: the tail of the "p" in "Maps" touched the "UMBRELLA AUTOMATION" line. The company line moved down 5.5 pt, so there is clear space between them. The mark stays centred on the two lines.

Test: testRows171.cjs (desktop 1280 and phone 375, demo mode, with 640 and 320 widths). Old rack-row button clicks in testRk9, testRp10 and testSp144 now go through the menu.

### 35.38 Printer, a new device type (Maps 0.18.0, 2026-12-09)

The owner asked for a printer icon to place on a floor plan, with its make, model, MAC address, network mode (Static with the IP, or just DHCP), and connection (Wired or Wi-Fi; wired also records the switch, the switch port and the rack). Built in `maps/index.html` only. Loadout's `index.html`, `sw.js`, the Access page and the rules are unchanged: item docs have no shape check beyond the 0.1.0 fields, so the new type and the new fields need no rules change. Not deployed.

- Type `printer` in `TYPES`: name and short "Printer", prefix `PR` (labels PR-01, PR-02), counts "printer" / "printers", `w` 2.6, not rackable, not a container. It sits after UPS and before Rack, so the tray, the type lists and the list order follow (access point, switch, UPS, printer, rack).
- Symbol: an original drawing in the house style (no Lucide printer path was on file in the app or under `future\`): a white halo, a sheet standing in the top, a brick red body (`#C8483B`, not used by any other type) with a dark paper slot and a green ready light, and a printed sheet with two lines coming out of the front. 120 x 100 view box, seven parts. Defined once in `PRINTER_ICON`, so a later release can offer other drawings to pick from. The screen, the tray, the PNG and the PDFs draw from it like every other symbol.
- Stored on the item (strings; empty or missing = not set): `make`, `model` (trimmed, spaces collapsed, at most 60 characters), `netMode` (`"dhcp"` or `"static"`), `ip` (only with `"static"`: four numbers 0 to 255 with dots, leading zeros dropped), `conn` (`"wired"` or `"wifi"`). A Wi-Fi printer keeps no `uplink`; a wired one uses the same `uplink` (rack, switch, port) as every other device. They are in `ITEM_FIELDS`, so Undo, Redo and Remove then Undo carry them. Each is written only when it changes (an old doc without one reads as not set; its undo state says ""). Writes merge, so a save from an older Maps leaves them alone.
- Details: Make and Model under Type; Connection (Wired / Wi-Fi) just above Wired to; Network (DHCP / Static IP) under the MAC address. They show while the Type picker says Printer and come and go when it changes (Cancel saves nothing). Each two-way choice is a framed pair of radio buttons (44 px rows); neither is chosen on a new printer and each has the amber glow until one is. Static IP shows "IP address"; a wrong one says "That is not an IP address. It is four numbers from 0 to 255 with dots between them, for example 192.168.1.50." and an empty one on Done says "Type the printer's IP address, for example 192.168.1.50, or choose DHCP." Done stays open with the message, as for a bad MAC. DHCP hides the field and clears a saved address on save. Wired shows the existing Wired to controls; Wi-Fi (or no choice yet) hides them, and Wi-Fi clears the wiring on save. A printer opened with wiring but no connection starts on Wired. Every new field has a tooltip. Read only: Make, Model, Network ("DHCP" / "Static 192.168.1.50") and Connection as text, and no Wired to line for a Wi-Fi printer.
- History (35.21.4): `make`, `model`, `network` ("network set to DHCP", "network changed from Static 10.0.0.9 to DHCP"), `conn` ("connection set to Wi-Fi"). The activity record carries the same words.
- Counts: "1 printer", "2 printers" everywhere the counts are words; the icon rows on floor plan cards gain a printer icon. Outline `kinds` gains `printer` only when there is one, so an outline with no printers keeps its 0.14.1 shape and nothing is written on open; an outline written by an older Maps counts the devices it does not name as printers.
- CSV: five columns added at the end, after `turn`: `make`, `model`, `network_mode` ("DHCP" or "Static IP"), `ip_address` (static only), `connection` ("Wired" or "Wi-Fi"). Empty for every other type. The 0.15.3 formula guard applies.
- Equipment list PDF: Device reads "Printer, <make> <model>". The MAC cell adds the IP mode on its own line ("DHCP" or "Static 192.168.1.50"). No new column.
- Client report: Kind reads "Printer, <make> <model>". With MAC addresses on, the MAC cell adds the IP mode on a second line; with it off (the client preset) neither shows. The floor plan's key, the counts by kind and the network diagram's key include Printer. A wired printer hangs under its switch in the diagram; a Wi-Fi printer is in "Not wired yet".
- Tray: five tiles. At 400 px wide and under the gaps, the tile padding and the name size are a little smaller, so every tile stays at least 44 px wide at 320 px and no name breaks inside a word.

Test: testPr180.cjs (desktop 1280 and phone 375, demo mode, with 320 wide). Version checks moved to 0.18.0 in the suites that assert it; testR4 counts five tray tiles; testEx153 counts 29 CSV columns.

### 35.39 New device symbols and a clearer tray (owner's picks, Maps 0.22.0, 2026-12-11)

The owner compared symbol options in the preview page `future\maps-icons\index.html` (preview 0.1.0) and picked option A for every type in the "colour tile, white symbol" style, plus tray option C. Built in `maps/index.html` only. No data, rules or Loadout change; every type keeps its colour, view box, `w`, label prefix and fields, so a device takes the same room on the plan as before.

- Symbols (Lucide, ISC licence, official path data from the preview): access point = `wifi` on the blue disc; switch (8, 16, 24, 48) = `ethernet-port` on the teal bar with the port count as white bold text to its right; UPS = `battery-charging` on the amber box; printer = `printer` on the brick red tile; rack = `server` on the plum tile (the count badge stays). Each is a white halo, the colour tile with the dark outline (4 units), and the glyph at stroke 2.5 glyph units with round ends and joins.
- The glyphs are constants (`GLYPH_WIFI`, `GLYPH_ETHERNET`, `GLYPH_BATTERY`, `GLYPH_PRINTER`, `GLYPH_SERVER`): Lucide's `rect` and `line` turned into paths, every arc turned into cubic curves, and every point already scaled and placed in the type's view box at the preview's size and spot. So the screen (SVG symbol), the PNG (Path2D) and the PDF (pdf-lib `drawSvgPath`) draw plain absolute paths with no transform. The old drawings (`portRows`, `portGrid`, the port squares, `PRINTER_ICON`, `rect`) are gone.
- Part fields: a glyph part has no fill and `cap: 1`; a part with `text` is a number (`x` centre, `y` baseline, `size`, `fill`) in the label font, as the rack's count badge already was. One helper per renderer draws a parts list: `partSvg` / `partsSvg` (screen, tray, drag ghost, list rows, menus, counts row, rack panel, rack view), `drawPartsCtx` (both PNG pictures), `drawPartsPdf` (the marked-up PDF and so the report's plan pictures, plus `repIcon` for the report's key, network diagram and rack lists). In pdf-lib the round joins and ends come from `setLineJoin` / `setLineCap` in a graphics state around the paths; the number is `drawText` in Helvetica Bold placed through the same page mapping as the label chip, so it follows a turned page.
- `SWITCH_ICON` (84 x 80, the tile and port glyph, no number) stands for every switch size where sizes are counted together: the counts row (`SUM_PARTS`, which used the 24-port icon before), the report plan key and the network diagram key. `iconOf("switch")` returns it.
- Tray: an "Add to map" heading first, and a plus badge on every tile drawn by CSS (`.tile::after`: Lucide `plus`, white, stroke 3, on `#1e6fd9` with a 2 px white ring; 22 px with a 14 px plus in the desktop rail, inside the corner; 20 px with a 13 px plus below 900 px). The badge is never read out; the tile's name and title still say what it does. Phone layout: the tray wraps, the heading takes its own line (about 17 px more height). Builder's change from the preview: below 600 px the badge sits on the corner, half out (top -6 px, right -3 px, 8 px under the heading), because inside the corner it covered a third of each symbol and all of the switch's "24" at 320 px. From 600 px the tiles are wide enough for the preview's inside-the-corner place.
- Readability at 18 px (counts row): the switch numbers stay readable; the thin glyphs blur (the Wi-Fi waves become a small fan, the battery's bolt and the server's dots mostly disappear) but the colour tells the type. In the rack view's 22 px icons the switch number is too small to read; the block text names the size there.

Test: testIc220.cjs (desktop 1280 and phone 375, demo mode): symbols in every place above, the tray badge and heading, the size arrow, tap and drag to place, no sideways scroll at 320 to 1280, and the PNG, marked-up PDF and client report rendered and checked for the white glyphs (Wi-Fi arcs above the dot, port glyph left of the number). Version checks moved to 0.22.0 in the older suites; testPr180 now counts 3 parts for the printer symbol.

### 35.40 Layers: show or hide devices by type (owner's decisions, Maps 0.23.0, 2026-12-15)

A busy floor plan is hard to read when every kind of device is drawn at once. Layers lets whoever is looking hide whole types for a while. Built in `maps/index.html` only. No data, rules or Loadout change: Layers writes nothing, so it works the same for read-only viewers.

- Control: a "Layers" button (Lucide `layers`, official path data) in the editor's top bar, between Output and More, at every width. It opens the app's menu (`openMenu`, class `lay`) with "Show all" and one row per type in `TYPE_KEYS` (symbol, short name, how many are on this floor plan including those in racks, an on/off switch, role `menuitemcheckbox`). A type added to `TYPES` later shows up by itself. The menu stays open while switches are flipped (`keep` items and a `rebuild` callback, new in `openMenu`); arrow keys move, Escape closes and puts focus back on the button, a click outside closes it as the other menus do.
- State: `LAY`, a Set of hidden type keys in memory only. Not in Firestore, not in localStorage, no undo step. It is cleared whenever a floor plan is drawn fresh (`drawSheet` with a new sheet, which also covers opening the editor and a reload).
- On the plan: `shownPlanItems` leaves hidden types out of the overlay, so their markers and label chips are not drawn and cannot be tapped, selected or dragged. A hidden rack also takes the devices inside it out of the exports' lists and stops being a drop target. If the selected device's type is hidden, `paintEditor` clears the selection, which closes its bar and rack panel. The rack panel, rack view, counts row and Details are unchanged and keep full counts.
- Never looks like missing data: while anything is hidden the button carries a count badge (how many types), its label and tooltip name them, and a passive line at the bottom left of the plan says "Hidden: Access points, UPS" with a "Show all" link. Placing a device of a hidden type from the tray (tap or drag) turns that type back on with a top-centre toast ("Access points are showing again."). Going to a hidden device from the Floor plans list does the same.
- Exports: the picture of the floor plan (PNG) and the PDF with the equipment marked (its plan pages and its own equipment list pages, counts included) leave hidden types out and carry "Hidden in this export: ..." in a white band under each plan and under the list's summary line. The picture of the view (camera button) follows the screen too and says "Hidden in this picture: ...". The client report and the CSV always include every device: `markPlanPage` and `listPages` only filter when their new `layers` argument is set, which only the marked-up PDF passes.
- Phones: menu rows and the line's "Show all" are 44 px at 640 px and under or on touch; the menu scrolls inside itself when it is taller than the screen; nothing scrolls sideways from 320 px.

Test: testLay230.cjs (desktop 1280 and phone 375 and 320, demo mode). Version checks moved to 0.23.0 in testEx153, testRep170, testPr180, testPol141 and testIc220.

### 35.41 Wired to: Rack and Switch wide enough to read (Maps 0.23.1, 2026-12-27)

In Details, Rack and Switch sat side by side in the 360 px panel with 115 px of room for text each, so "RACK-01 (IDF closet)" (127 px) and "SW-01 (24-port switch)" (143 px) were cut off. House rule: a field is wide enough to show its value. Built in `maps/index.html` only. No data, rules or Loadout change.

- Layout: `.wcell` takes a full row, so Rack and Switch are each as wide as the panel. Port keeps its 96 px (`.wport`) on the row under them.
- Names that are still too long: a rack's choice can be a 40-character label plus 40 characters of its note. `fullChoice(sel, line)` measures the chosen text in the select's own font against the room inside it. When it does not fit, the whole text shows in a small wrapped line under that select (`.wfull`, `#dWRackF` and `#dWSwF`); when it fits, the line is hidden. Checked on change, when the Switch list is filled again for another rack, and by a `ResizeObserver` whenever the select's width changes, which also covers a printer's Wired to appearing when Wired is chosen.
- The selects stay native. The line is `aria-hidden`, because a screen reader already gets the whole choice from the select.
- Every device type uses the same fields, printers included. Read-only Details already showed the wiring as wrapped text and is unchanged.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs` (local folder, outside every repo; replaces the earlier suites, which were in a cleaned-out temp folder). Demo mode at 1280 and 375, with the Wired to fields at 320 too: this fix, the tray and plan symbols, a printer's Details, Layers, the four exports and the camera button's picture with a type hidden, and console errors. Run against 0.23.0, the Wired to part fails as it should.

### 35.42 Printers: Wi-Fi in the client report, and a static address left blank (Maps 0.23.2, 2026-12-27)

Two changes the owner approved. Built in `maps/index.html` only. No new stored field, no rules or Loadout change.

- Wi-Fi in the client report: a printer whose Connection is Wi-Fi sat under "Not wired yet" in the network diagram, which read as unfinished work. Each floor plan's band now has a "Wi-Fi" group, in the same style and just above "Not wired yet". Either group is left out when it is empty. "Wired to" in the device table says "Wi-Fi" for these printers, in normal text and not the grey of a missing value.
- `onWifi(it)` decides this and also checks the type, because an access point that was once a printer can still carry `conn`. A printer with no Connection chosen stays under "Not wired yet". The diagram still appears only when at least one device has wiring on record.
- Static IP with no address: Done used to refuse it. A blank address now saves, with a quiet hint under the field while it is blank (`#dIpHint`). An address that is typed but not valid still blocks Done with the same message.
- `netWords` says "Static, address not recorded", which covers read-only Details, the device's History, the equipment list PDF and the client report (MAC addresses on). The activity record names only which field changed ("network"), so it has no wording to change.
- The CSV is data: `network_mode` stays "Static IP" and `ip_address` is empty.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, parts 6 and 7, demo mode at 1280 and 375. The two sizes now run at the same time in one browser when memory allows. Run against 0.23.1, the new checks for both changes fail as they should.

### 35.43 Runbook: a PDF for when something is down (Maps 0.24.0, 2026-12-27)

The Runbook from the approved preview (`future/maps-report`), for our own staff. Built in `maps/index.html` only. No new stored field, no rules or Loadout change, and making one writes nothing.

- Output has a "For our own staff" heading with "Runbook". `reportDialog(kind)` is the same dialog as the client report: Covers, Paper, Include. MAC addresses, wiring, notes, photos and network diagram are on; who and when is off (`REP_RUN`).
- Covers (`rbScopes`): This floor plan, This floor, This building, from the building and floor tags. This floor is picked first. This floor plan is offered when the floor has more than one. A floor plan with no building or floor covers itself, and the dialog says how to get more.
- What is read (`rbLoad`): the open map has all its floor plans in memory, so nothing is read for those. Only the client's other maps are read, one after the other, each once for its floor plans and once for its devices, and only when the PDF is made. A map whose outline is not known yet is read too, because it may hold a floor of this building.
- A floor plan that cannot be read, or whose copy on this device holds fewer devices than its outline says, counts as missing. The PDF is still made. A box on page 1 and the dialog name what is missing.
- `rbUsing` lets the existing helpers draw from what was read by swapping `S.map`, `S.mapId`, `S.sheets` and `S.items` and putting them back. Everything inside it must run without waiting, so `repDrawDiagram` is no longer async and photos are read beforehand.
- One page writer, two bodies: `exportReport({ kind: "runbook" })`. The title, contents, racks, notes, diagram and footer are now shared functions inside it.
- Order: title, contents (more than one floor plan), How to get in, Racks, Network diagram, Switch ports, UPS, Look-up by device name, If an access point is down. An empty part is left out with its heading.
- Racks with a height are listed top to bottom with U positions, panels and reserved slots, then anything without a slot. Racks without a height keep rack order. Two racks without photos stand side by side when they fit.
- The look-up is always on landscape pages, so names, dates and MAC addresses stay whole with every column on.
- The access point steps use the wired access point with the most on record as the example. With none, or with Wiring off, the wording is general. With no access points at all the part is left out. Nothing is said about what a UPS powers, and there are no contacts, because Maps stores neither.
- Column widths, both reports: when the columns do not fit, the text goes from 9 to 8 pt first, and then the widest wrapping columns give way first. Before, all of them shrank together and broke short words.
- Layers does not affect it, like the client report.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 8 (`runbook-checks.cjs`), demo mode at 1280 and 375, with an invented building whose third floor is in another map. Sample: `runbook-sample.pdf` there, pages in `shots\`.

### 35.44 Internal report: everything on record, and what still needs fixing (Maps 0.25.0, 2026-12-27)

The Internal report from the approved preview (`future/maps-report`), for our own staff. Built in `maps/index.html` only. No new stored field, no rules or Loadout change, and making one writes nothing.

- Output has "Internal report" under "For our own staff", next to "Runbook". Same dialog, and the same Covers and loading as the Runbook (`rbScopes`, `rbLoad`). MAC addresses, wiring, notes, who and when, and network diagram are on; photos is off (`REP_INT`).
- One page writer, three bodies: `exportReport({ kind: "internal" })`. `REP_KINDS` holds each report's name, words and switches. The floor plan part (`planPicture`, `floorPart`) is now shared with the client report, and the box for what is missing, the racks and the switch ports (`missingBox`, `racksPart`, `portsPart`) with the Runbook. Those two PDFs are unchanged.
- Order: title, "Needs attention" summary, contents (more than one floor plan); per floor plan the picture, locked or not, key, device table, counts, "Needs attention"; then network diagram, racks, switch ports, counts for everything covered (more than one floor plan), and site, building and floor notes. No sign-off. An empty part is left out with its heading.
- Locked says by whom and when from `lockedByName` and `lockedAt`. The Who and when switch does not change that line.
- What needs attention (`repGaps`), whatever the Include switches say:
  - No MAC address: access points, switches, printers.
  - No exact spot: any device that is not in a rack.
  - Not wired: access points, printers not on Wi-Fi, and switches with no uplink that feed nothing. A switch that feeds something and has no uplink is probably the main switch.
  - Wired but no port recorded; wired to a rack or switch that is no longer there.
  - Printers: connection not chosen; static address not recorded.
  - A UPS is only ever listed for its spot. A cable to a rack with a port but no switch is not listed, because it can end at a panel.
- The device table keeps "Not wired" for every device without a cable on record (owner's decision), so the main switch reads "Not wired" there and is not on the list.
- Plan pictures of floor plans in another map: `markPlanPage` takes `using`, so the devices and the rack counts are drawn from what was loaded. A picture that cannot be loaded is named on page 1 and in the dialog; that floor plan's devices are still listed.
- `rbLoad` also notes the maps it knows only in part (`partial`: an incomplete copy on this device). There a rack or switch that seems gone, or a switch that seems to feed nothing, is not listed.
- Pages: with two or more of MAC addresses, wiring, notes, and who and when on, each floor plan is on landscape pages and the rest follows the Paper choice. A floor plan starts a new page unless its picture fits under what is already there at 60% or more of its full size, so no page is left almost empty. For the same reason the last three rows of a table stay together, and the notes stay on one page when they fit.
- Very long names: when they would squeeze the other columns of the device table, they wrap sooner, so the notes and the who and when column stay readable (`tight` and `least` in `table`, this report only).
- The network diagram's key: "Rack with no switch set, or a switch no longer there" takes a line of its own when it does not fit beside the other symbols. The client report and the Runbook still let it run into the right margin (`keyWraps` in `repDrawDiagram` is on for this report only), because they had to stay as they were.
- Layers does not affect it.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 9 (`internal-checks.cjs`), demo mode at 1280 and 375. It has one device for each side of every rule, and compares the client report and the Runbook with 0.24.0 page by page (text and picture; `maps-0.24.0.html` is that release). Sample: `internal-sample.pdf` there, pages in `shots\`.

### 35.45 Client report for a whole floor or building (Maps 0.26.0, 2026-12-27)

The client report covered the open floor plan or the open map only, so a floor of the same building in another map was missed. Built in `maps/index.html` only. No new stored field, no rules or Loadout change, and making one writes nothing.

- Covers (`rbScopes(true)`): This floor plan (always offered, picked first), This floor, This building, with the rules of 35.43. "All floor plans" (the open map) is offered only when that map holds floor plans the building does not cover, or when the floor plan is in no building. The line under Covers shows for this report too.
- This floor plan is offered next to This floor even when the floor has only one, because it is the first choice and must always be there.
- Loading is `rbLoad`, drawing is inside `rbUsing`, as for the staff reports: other maps are read only when the PDF is made, with progress, and the open floor plan's spelling of the building is used. The cover uses the same facts (`D.facts`). The file name carries the floor or building; for the other two choices it is unchanged.
- Order of work: plan pictures and rack photos are made first, then everything is drawn in one go.
- Something could not be loaded: `exportReport` gives null and hands the list to `left`, each with an `id`. No PDF is made. The dialog names what is missing (`#rMiss`) and offers "Try again" and "Make it without them".
  - "Make it without them" passes the ids that were shown (`without`). If something else fails on that second run, the dialog asks again, so nothing is left out that the person did not see.
  - A floor that is missing is left out everywhere. A floor plan whose picture is missing keeps its heading, device table and counts. The PDF says nothing about either; the dialog says what was left out.
  - Another choice in the dialog takes the question away.
  - This applies to This floor, This building and All floor plans. One floor plan alone that cannot be loaded is an error, as before.
  - A rack photo counts as missing only when neither the full photo nor the small copy on the rack can be used. In a report on This floor plan it is left out without a question, as before.
- Not in it, whatever the switches say: lock state, Needs attention, U positions, reserved slots, port tables, the staff footer.
- The diagram's key: "Rack with no switch set, or a switch no longer there" takes a line of its own in all three reports when it does not fit (`keyWraps` is gone). "Network cable" now also moves down when its own text does not fit; with only access points and UPS before it, it could still pass the margin. The key keeps 16 points more room than before in the client report and the Runbook, so it can move to the next page a little sooner.
- Layers does not affect it.
- Known limit, as before and in all three reports: when another map is only partly on this device, a cable to a rack on a floor plan that is not there reads "(no longer there)".

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 10 (`client-checks.cjs`), demo mode at 1280 and 375. It compares the reports that had to stay the same with 0.25.0 page by page (text and picture; `maps-0.25.0.html` is that release). Sample: `client-building-sample.pdf` there, pages in `shots\`.

### 35.46 Counts never alone on a page (Maps 0.26.1, 2026-12-27)

Client report only. `table()` takes `after`, the height of what must stay on
the page with its last three rows, and `dry`, which only returns its height;
`counts()` has `dry` too. `floorPart` passes the height of the counts as
`after`, and when a plan picture of at least 80% of its size gets picture,
table and counts on one page, it uses that size. No stored field, no rules
change.

Tests: client reports are compared with 0.24.0 and 0.25.0 by their words, not
page by page, and 33 table lengths in both paper directions check that at least
three rows stand with the counts. The runbook and internal report are still
compared page by page.

### 35.47 Chosen building numbers and the photo banner (Maps 0.27.0, 2026-12-27)

The owner: the numbers of 35.20.14 follow Plan order, so "1" landed on a building whose name says 3. An admin or manager should choose which building gets which number. Also: the building photo as a quiet banner on the desktop building page. Built in `maps/index.html` only. One new stored field, no rules or Loadout change.

**Numbers**

- Data: an entry of `buildings` (`loadout_maps`, the client's main container) may also carry `num`, short text: digits with at most one letter at the end, stored as a capital, 4 characters at most. Missing = automatic. The rules do not check the shape of `buildings`.
- `writeBuildings(c, names, over, overPhoto, overNotes, overNums)` carries `num` by the building's key. Rename keeps it; a merge keeps the kept building's, or takes the other's when it has none; removing the building drops it. Moving or swapping an outline, a new or removed site picture, and photo or note edits do not touch it.
- `siteNums` is still the one source of what is shown. Chosen numbers win; the other traced buildings take the lowest free numbers in Plan order. A number chosen for a building that is not traced yet stays taken. 03 and 3 count as the same number. If two devices saved the same number on two buildings, the first in Plan order keeps it and the other shows a free one.
- The legend is in number order. From 3 characters on the circle becomes a pill (`.pill`), and `placeNums` places it by its real width.
- "Number the buildings" is in the site overview's More menu, for `canSetUpSite()` only (a screen rule, like tracing). One field per building, with the automatic number as placeholder; it follows what is typed. "Use the numbers in the names" takes the number after "Building" or "Bldg", else the first number in the name; it only fills fields. "Clear all" empties them. A number used twice is named beside both fields and Save is refused. Cancel, X and Esc drop what was typed, as in the other forms.
- Save writes only the numbers changed in the dialog over the list as it is then, and logs one activity line (kind `building`).
- Known limit: a tab still running an older version does not know `num`. When it writes the buildings list (rename, move, trace, note, photo, add, remove), the chosen numbers of that client are dropped and go back to automatic.

**Photo banner**

- `#ovBanner`, under the building page's head: full content width, 180 px, cropped to fill, from 900 px of window width. It opens the large photo, by mouse or keyboard. While it shows, `#ovPhoto` is hidden. Under 900 px nothing changed and the full photo is not loaded.
- It loads the stored photo through `sitePicURL`, the large view's loader and cache. A plain tinted box holds the place until then, so nothing moves. If the photo cannot be loaded, the small picture comes back, and the banner is tried again the next time the page is opened.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 11 (`building-checks.cjs`), demo mode at 1280 and 375. With nothing chosen, circles, legend and cards are compared with 0.26.0 (`maps-0.26.0.html`).

### 35.48 A Google Drive link per rack and a client info sheet (Maps 0.28.0, 2026-12-28)

The owner: each rack should carry the Google Drive address of its photos and files, and each client the address of its Google Sheet. Built in `maps/index.html` only. New stored fields, no rules or Loadout change (the rules of `loadout_maps` and `loadout_map_items` do not limit which fields a doc has).

**Data**

- Rack doc: `driveUrl`, `driveUrlAt` (ms), `driveUrlBy`, `driveUrlByName`. Client's main container: `sheetUrl`, `sheetUrlAt`, `sheetUrlBy`, `sheetUrlByName`. Missing = no link; removing deletes all four.
- `checkLink` is the one check, for what is typed and for what is stored: trimmed, https, host exactly drive.google.com or docs.google.com, no user name, no port, 500 characters at most. A link pasted without a scheme gets https. A stored value that fails is never drawn as a link; an admin or manager sees it in the form, with the reason.
- Maps never opens or reads a link itself. Links open in a new tab with `rel="noopener noreferrer"`.

**Who**

- Everyone who can open the rack or the client sees the link. `canSetUpSite()` (admin and manager) adds, changes and removes. This is a screen rule, like tracing: the database rules let every Maps writer write these docs.

**Rack**

- "Open in Google Drive" shares the line of the device count. Add, Change and Remove are in the panel's More menu, so they need an unlocked floor plan, like the label and the note.
- A change is one Undo step and one history entry (`what: "drive link"`, `did: added / changed / removed`), without the address. Only that step, and the state kept of a removed rack, carry the four fields. Moving or editing the rack never writes them, so an older copy on another device cannot take a newer link back.

**Client**

- "Client info sheet" shares the address line. On a phone the address folds to two lines beside it; at 320 px it goes under. The field is in Edit, under the address. Emptying it asks first, like the address and the notes. The activity line does not carry the address.
- Putting two clients together: only the oldest container's link is read, so `joinSheetLinks` writes the kept link there, with its who and when, and takes it off the others. The kept client's link wins, else the other's. If one had to go, the message and an activity line say so.

**Icons**: Google Drive and Google Sheets from selfh.st/icons, inline, shapes and colours as they are. The picture badge on the Drive mark is Lucide `image`.

**Left out on purpose**: client report, internal report, runbook, marked-up plan, CSV and pictures do not have the links.

Known limits with a tab still running an older version: saving a rack or a client leaves the new fields alone. If it removes a rack and undoes that, the rack comes back without its link. If it puts two clients together, it does not carry the link over, so the kept client's link may stop showing. Its history shows the entry as "drive link".

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 12 (`links-checks.cjs`), demo mode at 1280 and 375, widths down to 320.

### 35.49 A switch's own uplink port, and where the internet comes in (Maps 0.29.0, 2026-12-28)

The owner: "a switch needs to identify what the uplink is and the port on whatever main switch has the incoming uplink for internet/isp." The Topology view also needs it, to know where to start. Built in `maps/index.html` only. Two new stored fields on a switch, no rules or Loadout change (the rules of `loadout_map_items` do not limit which fields a doc has).

**Data** (item doc, switches only)

- `uplinkFrom`: "internet", or not there. "Another switch" is not stored: it is what a switch with an `uplink` means, so old data needs no change.
- `uplinkPort`: text, 12 characters at most, the port on this switch: of the uplink, or of the internet line. Free text like every port in Maps, so "SFP 1" and "1/0/24" work. Not there = not recorded.
- `uplink` (rack, switch, port on that switch) is as before. Internet clears it, in the same save and Undo step. Changing the type to something that is not a switch takes both new fields off.
- A doc with both an `uplink` and "internet" can only come from an older copy of the app, which wrote the uplink later. The uplink counts then, and the next save tidies it.

**Details**

- Two choices and a Clear button. Another switch shows Rack, Switch, "Port on that switch" and "Port on this switch"; Internet shows only the last one. Rack starts as not set on a switch without an uplink, not as its own rack, because what the form shows is saved.
- Another switch with every field empty is not saved, and the hint says so.
- A used port is said, never refused. Ports are compared without spaces and capitals ("sfp1" is "SFP 1"). Two devices on one port of a switch are still not compared with each other, as before.
- A switch is never wired to itself. A loop between two or more switches is still possible, as before; the diagram cuts it.

**Where it shows**

- One wording everywhere: "RACK-01 / SW-01 port 24, from port SFP 1 on this switch" and "Internet (ISP), port 1" or "Internet (ISP), port not recorded".
- Switch ports (runbook, internal report): a row for the switch's own port, "Uplink to SW-01 port 24" or "Internet (ISP)". An uplink without its own port adds no row.
- Runbook: "The internet comes in on port 1 of SW-01 (RACK-01, U9)." under the heading Network diagram, or under Switch ports when the diagram is off. One line per switch, no port when Wiring is off.
- Network diagram, all three reports: a globe and "Internet" over the switch. The port is on its line only when Wiring is on.
- Needs attention: a switch marked Internet has no wiring to miss. A missing "Port on this switch" is not flagged. A UPS, or a main switch with nothing recorded, keeps "Not wired" in the look-up.
- CSV: `uplink_type` and `uplink_port`, after `connection`.
- With nothing recorded every report is the same as in 0.28.0, page by page (tested).

**Later (owner's note)**: what a UPS powers may be added in the future. It can change without anyone telling Maps, so it needs a "last checked" date and the name of who checked.

Known limits with a tab still running an older version: saving a switch leaves both fields alone. If it removes a switch and undoes that, the switch comes back without them. It does not show the Internet mark, and its history shows the entries as "internet" and "uplink port".

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 13 (`uplink-checks.cjs`), demo mode at 1280 and 375, widths down to 320.

### 35.50 Topology of a building, the Outline (Maps 0.30.0, 2026-12-28)

The owner picked from three previews: "I like all the preview views to be honest, maybe a view changer could help, i like the outline one best for phone." The Outline comes first, alone. Built in `maps/index.html` only. No new stored fields, no rules change, nothing is written.

**Address and ways in**

- `#client/<cid>/<mapId>/<building>/~topology[/<floor>]`. An older Maps opens the building's page. An unknown client, building or floor goes one level up, as everywhere.
- The Topology button on the building page, also for people who can only view. In a floor plan's More menu: "Topology of this floor", or "of this building" when the plan has no floor. A floor plan in no building does not have it.

**Data**

- `rbReadMap` is taken out of `rbLoad`, so a report and this page read a map the same way. Each of the client's maps with floor plans of the building is read once: its floor plans and its devices. No listener is added.
- Coming from a floor plan, that map stays open behind the page. It is live, costs no read, and its Undo steps are kept. Other maps are read again with Refresh in the More menu.
- A plan that did not load is named, the count says "not complete", and no switch is called gone while something is missing.

**The tree** (`tpModel`)

- `repNetModel` draws one floor plan at a time and stays as it is for the reports. `tpModel` joins the switches of all floor plans and maps of the building.
- Starts, in order: internet, no uplink recorded, a loop, a switch outside this building, a rack with no switch set, a switch no longer there, "Another switch". Then Wi-Fi, Not wired yet, UPS.
- A loop is cut at one switch and its row says so. Every device is in the list exactly once.
- Children by port, 2 before 10, SFP after the numbers, no port last; then by name.

**The page**

- The look is the Outline theme of the Theme Library. Dimmed rows change colour, not opacity, so they keep 4.5:1.
- Folds, Find, floor and port numbers last while the page is open. The floor is in the address; the selected device is in the history entry, so Back and a reload find it.

**Next, 0.31.0**: the Tree and Floors views and a view changer in the toolbar. Phones open in Outline. Each view is a function in `TP_BODY` over the same model, with the same panel.

**Later (owner's note)**: what a UPS powers, with a "last checked" date, because it can change without anyone telling Maps.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 14 (`topology-checks.cjs`), demo mode at 1280 and 375, widths 768 and 320 too.

### 35.51 Topology: Tree, Floors and the view changer (Maps 0.31.0, 2026-12-28)

The two other previews the owner liked, over the model of 35.50. Built in `maps/index.html` only. No new stored fields, no rules change, no new reads or listeners, nothing is written. Outline is as it was.

**The view**

- Address: `~topology[/<floor>[/<view>]]`, view `outline`, `tree` or `floors`. With no floor its part is empty: `~topology//tree`. The page writes it with `replaceState`, so Back gets no extra step. An unknown view falls back without a word. Maps 0.30.0 reads the floor, ignores the rest and shows its list.
- Which view opens: the one in the address; else, on a computer, the last one picked (`loadout.maps.topoView` in localStorage); else Outline. A phone never remembers one.
- The changer is in the title row, so it costs no row. From 700 px a radio group; below that one button with the current view, which opens the app's menu.
- Folds are shared by the views. Until someone folds something, the drawings start folded on a phone.

**Tree** (`tpTree`, `tpLayTree`)

- Columns of 96 px, names wrap in full. The devices of a switch come first in rows, then the switches below it. Lines run only in the gaps over a row or beside it.
- The width is the one that shows the most at once. When that would be under 80 percent, it is as wide as the screen at 80 percent, and the rest is below.

**Floors** (`tpFloors`, `tpLayFloors`)

- The app's floor order turned round, floors without a rank after the ranked ones, "No floor set" last. Racks with switches and UPS units from the top U down; "Not in a rack" for switches without one. Beside a rack a group for each switch and floor plan, then devices fed from another floor, Wi-Fi, Not wired yet, UPS.
- CSS places the boxes; the cables are drawn from where they landed. Each switch has its own lane, so no two cables run over each other.
- On a phone it is a page that scrolls, with only the lines between switches. The rest is said in words.

**Both**

- Same rows, keys, panel, path and dimming (colour, not opacity) as Outline. Find marks the matches and moves to them instead of taking the others away.
- Moving and zooming is a small piece of its own (`tv...`). The editor's is tied to the plan's canvas, its spin and its symbols.
- The panel stands beside the drawing or under it, never over it. `tvFree` is the part that the zoom buttons leave free; Fit, selecting and Find use only that part.
- Fit on a large building lays the drawing out again in the shape of the screen, because the layout for reading is a long strip.

**Not taken from the preview**: names on the path that grow when zoomed out, and a list of matches under Find.

**Later (owner's note)**: what a UPS powers, with a "last checked" date, because it can change without anyone telling Maps.

Test: `T:\ClaudeCodeRepo\tools\maps-tests\maps-regression.cjs`, part 15 (`views-checks.cjs`), demo mode at 1280 and 375, widths 768 and 320 too. Overlaps, lines through names and buttons over devices are measured from the boxes on the page.

### 36.1 The model

- Each person's roster entry (`loadout_users/{uid}`) may carry `apps`: `{ inventory: true|false, maps: true|false }`. A key that is present is that person's own switch.
- `loadout_settings/gate` holds the switches for everyone who has no switch of their own, including people who sign in for the first time: `{ inventory: true|false, maps: true|false, updatedAt, updatedBy, updatedByName }`. A missing doc or key means ON, so releasing this changes nothing until an admin changes something.
- A person can open an app when: they are signed in with a verified company account, AND they are not paused (`active` is not false), AND (their role is admin, OR their own switch for that app is on, OR they have no switch for it and the default is on).
- An admin ALWAYS opens both apps (their switches show on and locked), so the people who can change access can never lock themselves out. The existing "keep at least one active admin" guard still applies.
- A paused account opens neither app. (Until 0.20.0 a paused account could still read everything; this release makes pausing mean what it says. The changelog says so.)
- The wall board account (role `board`) always reads inventory (it is a TV an admin set up on purpose; its Loadout switch shows on and locked with the tag "Wall board") and never opens Maps, as before.
- Only an admin may change any of this, in the page and in the rules. Only the owner changes an admin (36.10).

### 36.2 The Access page (devriz\access\index.html, served at https://devriz.umbrellaautomation.com/access/ , its own version 0.1.0)

ADDRESS: the owner first suggested `/admin` at the site root (so future tools on the dev site can be gated from the same place), then asked for a better suggestion. Chosen: `/access/`. It is named for what the page does, it matches the page's title, and it is not one of the addresses scanners try on every site (`/admin`, `/login`, `/wp-admin`). It sits at the site root, outside Loadout's folder, so Loadout's service worker (scope /loadout/) neither caches nor controls it: it needs a connection, which is right for an access page. Sign-in is shared because it is the same origin and the same default Firebase app. The page gives away nothing before sign-in: the screen shows "Access", "Sign in" and the version, no names, no counts; all data loads only after the signed-in account's own roster entry says admin, and the rules refuse everyone else regardless.

One small page, same sign-in, same look (Loadout's tokens, B Ledger light), `noindex, nofollow`, no link from anywhere public, phone friendly, installed nowhere. Admins only: anyone else who opens it sees "This page is for admins. Ask an admin." and Sign out. Title "Access 0.1.0".

- Top: "New people" card with one switch per app ("Loadout", "Maps"): what someone gets the first time they sign in, and what everyone without a switch of their own has now. Turning one off that would shut people out asks first and names them (everyone without their own switch for that app who can open it now; admins, paused accounts and the wall board are never on that list). Turning one on does not ask.
- The table, one row per person on the roster (`loadout_users`): Name, Email, Role, one switch column per app, Last seen. Under 640 px, and whenever the table would not fit its box (many apps on a narrow window), each row becomes a card with the switches side by side (they wrap with many apps). Columns sort ascending / descending / back to the default (name) by clicking the header; on cards a Sort menu does the same. A Columns control shows or hides Email, Role and Last seen, with Reset. The chosen sort and columns are remembered on that device. A search box filters by name or email. Never scrolls sideways from 320 px.
- A switch that follows "New people" shows a quiet "default" tag beside it; flipping it gives that person their own switch; "Use default for <app>" in the row's More menu removes it again (More also links to People in Loadout).
- Admin rows: every switch on and locked, tooltip "Admins can always open both." ("every app" when there are more than two). Paused rows: every switch off and locked, tag "Paused", tooltip pointing to People in Loadout. Board rows: Loadout on and locked, Maps off and locked, tag "Wall board".
- Each change saves at once (one write to that person's entry, `apps.<key>` only, or to `gate`, that key only), with a passive toast top centre ("Maps turned on for <name>") and an inline "Could not save" on failure that puts the switch back. A save that does not reach the server in 12 seconds counts as failed. Switches are real checkboxes with `role="switch"`, labelled "Loadout for <name>", 44 px targets.
- The page lists people who have signed in. A line explains: "Someone missing? They appear here the first time they sign in to Loadout or Maps." A second line: "Admins always have every app. Only the owner can change who is an admin; do that on People in Loadout." The page works out nothing about who the owner is.
- Roles, confirming and pausing stay on Loadout's People screen; the Access page links to it and People links back.
- Demo: `?demo=1` with made-up people, kept in memory, no Firebase loaded; `&fail=1` makes every save fail, to see the failed state.
- Emulator mode (tests): `?emu=1&fs=<port>&auth=<port>` on 127.0.0.1 or localhost only, project `demo-loadout`.

### 36.3 Rules (T:\ClaudeCodeRepo\work\watchtower\firestore.rules)

Hiding a screen is not security; the rules must refuse.

- New helpers beside `loadoutRole()`: `loadoutAppOn(app)` (the person's own switch if present, else `gate`, else on), `loadoutGateOk(app)` (`loadoutRole() == 'admin'`, or not paused and `loadoutAppOn(app)`), and `loadoutInvRead()` = `isMSPAdmin() && (loadoutGateOk('inventory') || loadoutRole() == 'board')`. `exists` + `get` on the same path count once; a request reads at most the person's entry and `gate` for access.
- Inventory reads: every `allow read: if isMSPAdmin()` on a non-Maps `loadout_*` block is now `loadoutInvRead()` (`loadout_movements`, `loadout_items`, `loadout_containers`, `loadout_products`, `loadout_orders` and its `lines`, the generic `match /{coll}/{docId}` read and its subcollection read). Three exceptions:
  - `loadout_users/{uid}`: a person can ALWAYS read their own entry; other entries need `loadoutInvRead()` (an admin always passes). A list of `loadout_users` by a blocked person is refused.
  - `loadout_settings/gate`: readable by every verified company account. Every other settings doc needs `loadoutInvRead()` (a list of `loadout_settings` by a blocked person is refused).
  - `loadout_clients` and `loadout_jobs`: readable when the person passes the inventory gate OR the Maps gate (Maps reads the client list and a client's jobs).
- Inventory writes: every existing write rule on a non-Maps `loadout_*` block additionally requires `loadoutGateOk('inventory')`, EXCEPT the person's own first roster entry (self-create with role tech) and their `lastSeen` / `name` self-update, so a blocked or paused person still appears on the Access page. Built by putting the gate inside `loadoutBoss()`, `loadoutWriter()` and `loadoutTechOnly()` (they guard inventory writes only) and on each rule that does not use them.
- `apps` on a roster entry: only an admin may write it. The self-create rule refuses an entry that carries `apps`; the self-update whitelist (`lastSeen`, `name`) already excludes it; the admin update path allows it (36.10 limits it to non-admins for anyone but the owner).
- `loadout_settings/gate`: admin-only writes, in its own block; any key whose value is a boolean (one per app), plus `updatedAt` (timestamp), `updatedBy` and `updatedByName` (text). Rules cannot loop, so the keys are checked by position, up to 15 keys (12 apps and the three stamps). The generic settings rule that lets a manager write any doc other than `general` now excludes `gate`.
- Maps: `loadoutMapsReader()` additionally requires `loadoutGateOk('maps')`; every Maps write rule uses `loadoutMapsWriter()` = `loadoutTech() && loadoutGateOk('maps')`.
- `storage.rules` is NOT changed in this release: product photos stay readable by every company account, and backups keep their role list. A person switched off Loadout could still open a product photo if they had its exact address.
- Lookup budget: role (1 doc) + gate (1 doc). Worst case: a tech's Return from a client, the shelf stock write in the same batch as the job line: person + gate + the location + the job line through `get` and `getAfter` = 5 of the 10 allowed per document (20 per batch). An order line written with its order: person + gate + `getAfter(order)` = 3. Both run in the saved test (36.8).

### 36.4 Loadout app (devriz\loadout\index.html, sw.js)

- After sign-in and after the person's own roster entry is read or self-created (the self-create stays even when they will be refused), and BEFORE `DB.start()`: read `loadout_settings/gate` as one doc (the device cache when offline; none cached means on), decide, and keep single-doc listeners on `gate` and on the person's own entry.
- Not allowed: a full-page screen with no data listeners running: "Loadout", "Loadout is not open to you yet. Ask an admin.", the signed-in email, Sign out. If their switch or the default changes so they pass, the app starts by itself; if a running session stops passing, listeners stop and this screen shows. The whole-collection `users` and `settings` listeners start only for people who pass (they are inside `DB.start()`).
- People screen (admin): an "Access" button that opens the Access page, a "Can open" column with a small tag per app ("Loadout", "Maps") showing what each person can open now (or "Nothing"), and a line pointing to the Access page. Who sees what and Settings get the same link. No access switches are duplicated inside Loadout.
- Account sheet: one line, "Apps: This account can open Loadout and Maps." (or Loadout, Maps, or neither).
- Pausing: the Deactivate confirm and the Active tickbox's tooltip now say a paused person "can still sign in, but opens neither Loadout nor Maps".
- Demo: `?gate=inventory:off` (and `maps:off`) presets the default, so `?demo=1&role=tech&gate=inventory:off` shows the refusal screen.
- Emulator mode (tests): `?emu=1&fs=<port>&auth=<port>`, local host names only, project `demo-loadout`, sign-in with a typed test address; the role line reads "Emulator, <role>".
- Version 0.20.0 everywhere the release checklist names (index.html title, meta, badge, footer, `VERSION`; sw.js `VERSION`; manifest.json; README current version + changelog `### 0.20.0 (2026-12-02)`; storyboard.html title, meta, version line, the two role-sheet headers, What is built and its own history; PLAN release table). sw.js does not cache the Access page (it is outside the worker's scope); links to it are plain absolute links to /access/ .

### 36.5 Maps app (devriz\loadout\maps\index.html, Maps 0.13.0)

- (0.14.4: the write is no longer a one-shot at sign-in; it is retried until the entry is known to exist: section 35.29.4.)
- At sign-in, when the server says the person has no roster entry, Maps writes it with the same fields as Loadout (`email`, `name`, role tech, `active: true`, `confirmed: false`, `addedBy: "self-sign-in"`, `addedAt`, `lastSeen`; no `apps`), so someone who only uses Maps appears on the Access page. An existing entry gets only `lastSeen` / `name`, in the background, failures silent. Maps does not know the owner, so its entry is always tech: an owner whose first sign-in is in Maps opens Loadout, People and sets their own role back to admin (the rules let the owner do that, 36.10).
- Maps decides with the same test as the rules: a role Maps accepts (admin, manager, warehouse, tech, accounting; never board or a paused account), then an admin always, else the person's own `apps.maps`, else `gate.maps`, else on. Single-doc listeners on `gate` and on the person's own entry carry a change to an open tab in both directions: a waiting card lets the person in; a running session closes the editor and the client list listener, clears the signed-in user (so the journal sends nothing) and shows the card. A role change that keeps Maps open (tech to accounting) recomputes who can edit and repaints, no reload.
- The card (`#refused`): "Maps is not open to you yet. Ask an admin." for a switch that is off; "This account is paused. Ask an admin." for a paused account; the wall board keeps "Maps is not turned on for your account. Ask an admin." It names the signed-in email and has Sign out. Changes still waiting in the journal from an earlier session stay on the device, and the card says so ("1 change saved on this device, waiting until Maps is open to you again."); they go out when Maps opens for the person again.
- Offline: the cached entry and `gate` decide, as the role did before. With neither ever cached, a person signed in before carries on as tech with what the device holds; the rules still decide on the server. Maps never writes a roster entry from the cache's "not there".
- Admins get an "Access" button in the account sheet (same tab, tooltip "Who can open each app"); nobody else sees it.
- Demo: `?gate=maps:off` presets the default (`?demo=1&role=tech&gate=maps:off` shows the card); admin still passes.
- Emulator: `?emu=1` takes `&fs=` / `&auth=` ports, like Loadout and the Access page, so one emulator run serves all three.
- Version 0.13.0 in the title, meta tag, `VERSION`, README.

### 36.6 Rollout

1. Push the three pages (everything keeps working: no switches and no `gate` doc means on for everyone).
2. The owner deploys the rules (their own Firebase sign-in).
3. An admin opens the Access page, turns "New people: Loadout" off, and turns Loadout on for the few who need it.

A phone still running the cached old Loadout after step 3 gets "Your role cannot read this. Ask an admin." boxes until it updates. A paused account loses its read-only view at step 2.

### 36.7 Built to take more apps

The owner chose `/admin` at the site root "so that future logins on that part of the dev portion of the site can be gated if need be too". So nothing in the Access page, the data or the rules assumes there are exactly two apps.

- The Access page builds its switches from ONE list in its code, `APPS`: `[{ key: "inventory", name: "Loadout", path: "/loadout/" }, { key: "maps", name: "Maps", path: "/loadout/maps/" }]`. The "New people" card, the table columns, the cards, the toasts, the sort and the Columns control loop over that list. Tested with five apps (a local-only test hook, `?testapps=reports,fleet,timesheets` on 127.0.0.1): no sideways scrolling at 1200, 700, 641, 600 and 320 px; the table turns into cards whenever it would not fit.
- The data is keyed by app: `apps.<key>` on the person's entry and `<key>` on `loadout_settings/gate`. An unknown key is ignored by apps that do not know it and kept by every writer (the Access page writes one key with `updateDoc` on a field path, or `setDoc` with merge on `gate`).
- The rules helper takes the key: `loadoutGateOk('<key>')`. The `gate` doc's shape check allows any key whose value is a boolean (plus the three stamp fields), up to 12 apps.
- Adding an app later is three steps, also written as a comment at the top of the Access page: (1) add one entry to `APPS`; (2) in the new app, after sign-in, read the person's own roster entry and `loadout_settings/gate` and show the refusal screen when the switch is off; (3) in the rules, add `&& loadoutGateOk('<key>')` to that app's read and write rules.
- The roster stays in `loadout_users` and the settings in `loadout_settings` (both apps already use them, and renaming would mean migrating live data). The names are historical; the page calls them "people" and "access".
- The Access page heading is "Access", with the line "Who can open each app on this site."

### 36.8 Tests that are kept

Until now rules proofs lived only as prose in the README. This release adds a saved, dependency-free rules test, `devriz\loadout\rules-test\gate.test.mjs`, run against the Firestore emulator with the real rules file through the emulator's REST API and unsigned test tokens (no npm packages). It covers 81 operations x 10 people (admin, the owner, manager, warehouse, tech, accounting, board, paused, no roster entry, outside the domain) x 5 switch states (own switch on with the default off, own switch off with the default on, no switch with the default on and no gate doc at all, no switch with the default off, and the rollout state: default Loadout off, Maps on). The operations: reads and list queries of every inventory collection, the person's own entry, another entry, the people list, the settings list, the gate doc, clients and jobs, Maps reads; inventory writes of every kind, including the batched writes that use `get` / `getAfter` (a tech's return from a client, an order line with its order); Maps writes; self-create with and without `apps`; `apps` writes by non-admins, admins and the owner; the owner-only admin changes (36.10); and gate writes, good and bad. Expected results come from a small model of this section. On top of that, the all-on state is compared with what the 0.19.1 rules allowed for the same table (recorded once, kept in the test as `BASELINE`); the only differences allowed are the ones this section makes on purpose, and the test lists them. Before the table it checks that the emulator applies the rules and the tokens (no token, an outside token and an unverified email are refused; an accounting account creating a product is refused, which passes only with the rules loaded). The README says how to run it. Result on 2026-12-02: 3,981 pass, 0 fail; 46 cases differ from 0.19.1, all documented. A deliberately broken copy of the rules (the wildcard read put back to `isMSPAdmin()`) gave 425 failures, so the test does catch a hole.

### 36.9 Built (2026-12-02, Part 1: rules, rules test, Access page, Loadout 0.20.0)

Choices made where the design was silent:

- Rules: the inventory gate sits inside `loadoutBoss()`, `loadoutWriter()` and `loadoutTechOnly()` (inventory-only helpers), and is added by hand to the rules that do not use them (movement create, item / box / product updates, the location label stamp, a tech's stock count). `loadoutTech()` is shared with Maps, so it is unchanged and Maps uses the new `loadoutMapsWriter()`.
- Rules: the two read rules that mix the gate with a document test put the gate first (`loadoutInvRead() || (... uid == own)`), so a list query by someone who passes is decided by the gate alone.
- Rules: the gate doc's shape is checked by key position (rules have no loops): at most 15 keys, each one a stamp field of the right type or an app key (letters, digits, underscore) with a boolean value. Deleting the gate doc (back to "everything on") is allowed to an admin.
- Rules: `backupsOwner()` now reads the owner's address from one new function, `backupsOwnerEmail()`, so the people rules (36.10) name the owner the same way without a second copy of the address.
- Access page: Firestore with a memory cache (no offline queue), so the page never says Saved for a change still waiting on the device; a save that does not reach the server in 12 seconds counts as failed and the switch goes back (the live listener corrects it if it lands later).
- Access page: before the table loads, only the person's own roster entry is read. If an open admin is demoted, the page drops to the refusal screen at once.
- Access page: the "New people" confirm lists up to 25 names and then "and N more"; it does not ask when turning a default on, or when nobody would lose the app.
- Access page: Maps switches for a role that cannot open Maps (only the board today) are shown off and locked.
- Access page: card view also switches on when the table is wider than its box, not only under 640 px, so five apps never scroll sideways on a 641 to 900 px window.
- Access page: Escape closes the confirm like Cancel (keyboard use); a click outside does not.
- Loadout: the refusal screen uses the sign-in card's look, with `role="status"` on the message. Signing out from it goes back to sign-in; in the demo it leaves the demo.
- Loadout: a refused person's personal layout doc (`users/{uid}`, Watchtower's own collection) is still read at sign-in, as before; no `loadout_*` collection is listened to.
- Loadout: emulator mode also points Storage at a `demo-loadout` bucket, so nothing reaches the real bucket. Storage has no emulator in these tests, so Office, Backups shows its usual "could not list" state there.
- Loadout: the demo's owner is its Warehouse admin, so People is fully usable in the demo (Owner tag on that row); `?demo=1&role=admin2` signs in as the demo's second admin ("Office admin", added to the demo roster) to show admin rows locked.
- Loadout: every sentence that said a paused person "only reads" now says they cannot open Loadout or Maps: the Deactivate tooltip, the Active tickbox, the Deactivate confirm, and the in-app data dictionary (which also lists `apps` and `loadout_settings/gate`). The People hint reads "Roles are set here. Who can open Loadout and Maps is set on the Access page."

Built in Part 2 (2026-12-02, Maps 0.13.0 and the Loadout follow-ups):

- Maps, as 36.5: the roster entry written at sign-in, the two single-doc listeners, the card's three messages with the email and the waiting-changes line, live switching both ways, the role change reaching an open tab, the admin's Access button, `?gate=maps:off` in the demo, and `&fs=` / `&auth=` in emulator mode.
- Rules: one more line, so the owner can always repair their own entry (36.10). Without it an owner whose entry Maps made as tech could not change it back: they would not be an admin, and only the owner can make an admin.

Tests run (not kept in the repo; scratch suites): Maps in the emulator 32 of 32 (a tech with Loadout off and Maps on places a device, reads the client list and job addresses, adds a building photo, writes site notes and sets north; own switch off, paused and board refused with their own words and no permission errors; accounting read only, its write refused by the rules; live switching both ways from the Access page, a refused waiting change kept on the device; a new account's entry; default off with own switch on; the admin's Access button), the owner's scenario across all three pages 13 of 13, the demo owner and admin2 views 6 of 6, and the Part 1 suites again: Loadout in the emulator 72 of 72 (the gate for admin, manager, techs with Loadout on and off, a brand-new account, a paused account and the board; live switch on and off from the Access page; owner-only admin changes; regression with everything on for admin, manager, warehouse, tech and accounting across Home, Jobs, Shelf, Office and every Office card; the demo for every role and the gate preset), Loadout at 320 and 390 px 8 of 8, the Access page 78 of 78, loadout-worker's unit tests 78 of 78, contrast on every colour pair of the Access page (all text 4.5:1 or better, every control edge 3:1 or better). Maps regression suites against 0.13.0 (demo data): A4 desktop 56 and phone 53, Z5 62, T6 88, Sp11 108, V4 desktop and phone 122 each, Cn112 desktop 58 and phone 184, No12 165, As111 101, all passing (Z5, T6 and No12 needed only their version strings moved to 0.13.0). E11emu was not run: it is fixed to emulator port 8080, which another program holds on this computer; the Maps gate suite covers the same writes with the rules loaded.

### 36.10 Only the owner changes admins (owner, 2026-12-02)

"On the access portion, don't let all admins have the ability to remove other admins; let my account be able to if needed." Admins still manage everyone else; only the owner makes, changes, pauses or removes an admin.

- The owner is the account the rules already call `backupsOwner()` (the same address as Loadout's `ADMIN_EMAIL`, the one account that becomes admin on its first sign-in). There is no second way of naming the owner, and the Access page does not know who it is.
- Rules (`loadout_users/{uid}`, helper `loadoutPeopleOk(before, after)`): any write that touches an admin's entry needs the owner, apart from that person's own `lastSeen` / `name`: updating an entry whose current role is admin (role, `active`, `confirmed`, `apps`, anything) and deleting it. Making someone an admin (a create or update whose resulting role is admin) needs the owner. The owner's own entry (its `email` is the owner's) changes only by the owner, whatever its role, and the owner may make these changes even while their own entry is not admin (so an entry Maps created as tech can be set back). If the owner's entry is missing, the owner's first sign-in in Loadout creates it as admin; a first sign-in in Maps creates it as tech, which the owner then sets back to admin on People in Loadout. An admin changing their own role or pausing themselves is refused unless they are the owner.
- Unchanged: any admin changes roles among manager, warehouse, tech, accounting and board, confirms, pauses and reactivates non-admins, and flips non-admins' switches. `loadout_settings/gate` and the Who sees what map stay writable by any admin (this request is about people, not settings).
- Loadout, People: for an admin who is not the owner, "Change role", "Deactivate" (and "Confirm as Admin") on admin rows are disabled with the tooltip and a muted line "Only the owner can change an admin."; in Change role for anyone else the Admin choice is disabled with the same reason; a hint under the intro says so. The owner's row carries an "Owner" tag. For the owner everything works as before, including "Keep at least one active admin". A write that goes around the screen is refused by the rules and shows the usual "Your role cannot save ..." toast.
- Access page: no change in behaviour (admin rows are already locked on); the line under the table says only the owner changes who is an admin.

### 36.11 0.20.1 fix: returning users stuck on the sign-in card (2026-12-03)

Since 0.20.0 anyone whose `users/{uid}` doc has a `loadoutLayout` (nearly everyone who had used Loadout) stayed on the sign-in card after signing in. Sign-in set `S.user` to read the saved layout, and the gate's `decide()` used `S.user` as "the app is running", so it never called `startApp`. The 0.20.0 suites signed in only fresh accounts with no layout.

- "Running" is its own flag (`appRunning`), set first thing in `startApp` and cleared in `stopApp`; `decide()` starts only when it is false and stops only when it is true. `S.user` is no longer set before the gate decides (`layoutKey(uid)` / `loadLocalPrefs(uid)` take the uid).
- Each auth change gets a number; a sign-in still reading when the person signs out or in again stops at its next step. `stopApp` also clears `S.me` and the seeding flag.
- The sign-in button reads "Signing you in..." (disabled) while the roster, layout and gate reads run; if they throw, the card comes back with a plain error line. Four seconds after sign-in, a signed-in person on neither the app nor the gate screen gets the same error line and a console error.
- Nothing about the gate itself changes.

### 36.12 Access page 0.2.0: the "Added" column (owner, 2026-12-03)

- Display only. Nothing new is written. The cell reads `addedAt` on the roster entry (Firestore Timestamp, Date, `{ seconds }`, a number, or missing; a pending server stamp reads as missing) and shows it with the viewer's own locale and time zone, year always included.
- The column sits right before "Last seen". Header tooltip: "When this person first signed in or was added." Cell tooltip from `addedBy`: "Signed in on their own" for `self-sign-in`, "Added by an admin" for any other value, none when `addedBy` is missing. The identity in `addedBy` is never printed.
- No `addedAt`: the cell says "Not recorded" in the muted text colour. Sorting by Added puts these people last in both directions; ascending is oldest first, descending is newest first.
- Hideable under Columns, shown by default. The saved layout (`access.layout.v1`) is merged over the defaults on read, so a 0.1.0 layout without an `added` key shows the column. Hiding it clears a sort on it, like the other columns. Reset columns shows it again.
- Date cells (Added and Last seen) are two no-wrap pieces, "Feb 16, 2026," and "11:31 AM", so a date wraps only between day and time. Email cells carry a `<wbr>` before the "@" (copied text and search unchanged) and use `overflow-wrap: break-word`, so a long address breaks at the "@" first and anywhere only as a last resort.
- Phone cards show "Added: <date>" on its own line between Role and Last seen. At 1024 and 1280 the table stays a table; at 768 the existing fit check switches to cards (no horizontal scroll at any width).
- Demo mode (`?demo=1`): dates spread over the past year, the unconfirmed newest person added today, one person with no `addedAt`.
- Tests kept: `access	estAdded020.cjs` (demo mode, 51 checks).

### 36.13 0.20.2: the sign-ups note (2026-12-03)

- The owner's sign-ups dashboard shows which site each new account was first seen on. Loadout now tells it, as site `loadout` (Maps and Access send `loadout-maps` and `loadout-access`).
- `reportSeen(user, "loadout")` runs in `onAuthStateChanged` right after the `ALLOWED_DOMAIN` check, before and outside the awaited `signedIn()`, so fresh sign-ins, returning people and people the gate refuses are all reported. It is never awaited.
- POST `https://pawprints-worker.sevendwarfs.workers.dev/signupwatch/seen`, `keepalive`, headers `Authorization: Bearer <ID token>` and `Content-Type: application/json`, body `{"projectId":"watchtower-6fbe1","site":"loadout"}`. The token is only ever in that header.
- Once a day per device: `localStorage` `sw-seen:loadout:<uid>` holds the time of the last HTTP 204; under 24 h old means skip. An in-memory set stops a second auth event sending while one is in flight. Anything but 204 (or a throw, or a hang) stores nothing, shows nothing, logs nothing.
- Off in demo mode, emulator mode, offline (nothing queued), and on localhost, 127.0.0.1, [::1], `.test` and `.localhost` hosts unless `?seen=1` is in the address; on the live host `?seen=1` does nothing.
- `sw.js` returns early for anything that is not a GET, so it never touches the POST; only its version changed. No CSP on the page.

### 36.14 Access 0.2.1: the sign-ups note (owner, 2026-12-03)

- The same note as 35.33 (Maps) and 36.13 (Loadout), sent as site `loadout-access`.
- `reportSeen(user, "loadout-access")` runs in `onAuthStateChanged` after the verified-company-domain check and before the admin check, so it covers a fresh sign-in and a returning person, admin or not. An account that fails the domain check is signed out first and is not reported. It is never awaited.
- POST `https://pawprints-worker.sevendwarfs.workers.dev/signupwatch/seen`, `keepalive`, headers `Authorization: Bearer <ID token>` and `Content-Type: application/json`, body `{"projectId":"watchtower-6fbe1","site":"loadout-access"}`. The token is only ever in that header, never in a URL, never logged.
- Once a day per device: `localStorage` `sw-seen:loadout-access:<uid>` holds the time of the last success (any 2xx; the service answers 204). Under 24 h old means skip. Any other answer or a network error stores nothing, so the next load retries. An in-memory set stops a second auth event sending twice in one page load. Failures are swallowed (one `console.debug` line at most); nothing is shown.
- On localhost and 127.0.0.1 it is off unless the address has `seen=1`; on any other host `seen=1` does nothing. The demo has no real person, so nothing is sent there.
- No CSP on the page, so none was added. Nothing is added to the page: before an admin signs in it still shows only Access, Sign in and the version. No rules change.
- Tests: `access/testSeen021.cjs` (emulator; the service URL is intercepted, nothing reaches the real service; 31 checks). Reruns: `testAdded020.cjs` 51, `gate/testAccess.cjs` 78.

### 36.15 Access Portal 0.2.2: the name and the key (owner, 2026-12-04; built 2026-12-09)

- The owner asked for the page to be branded "Access Portal". Branding only: the folder stays `access`, the address stays `/access/`, and `ACCESS_URL` in Loadout and Maps is untouched.
- Changed in `access/index.html`: `<title>`, the header comment, the three `<h1>` (sign-in card, refusal card, signed-in header), the footer, `VERSION` and the version meta (0.2.2).
- A key mark sits before the name in each `<h1>` (inline SVG, class `key`, stroked in `--accent`, `aria-hidden`) and the same drawing is the tab icon (an SVG data URI in `<link rel="icon">`, which was empty before). The owner asked for the key from the app switcher mock-up; that mock-up was never saved to a file, so this key was drawn new in the same spirit. Swap the two SVGs if the switcher lands with a different key.
- Not changed: console lines still start `Access:`, the `access-version` meta name, the `access.layout.v1` storage key, the site name `loadout-access` sent to the sign-ups service, and the link labels in Loadout and Maps ("Access", "Access page"), which belong to those apps' own releases.
- No rules change, no data change. Checked in the demo (`?demo=1`) at desktop and phone widths; the older test scripts were not rerun.

### 36.16 Access Portal 0.3.0, Maps 0.16.0: Sign out everywhere (owner, 2026-12-09; built 2026-12-09)

- The owner wanted an admin to be able to end a person's sign-ins to Loadout and Maps on every device at once (a lost phone, a computer left signed in). It does not keep anyone out: that stays Paused. The person can sign in again at once, with the same role and switches.
- Data: three fields on the person's roster entry `loadout_users/{uid}`: `signOutAt` (server timestamp), `signOutBy` (the admin's email), `signOutByName`. The Access Portal writes them in one `updateDoc` together with the usual `updatedAt`, `updatedBy`, `updatedByName`. Nothing clears them; a newer stamp replaces an older one.
- The stale test, the same in the rules and in every app: a sign-in is stale when the ID token's `auth_time` claim (seconds) times 1000 is not greater than `signOutAt` in milliseconds. A missing `signOutAt` (or one that is not a timestamp) is never stale. Signing in again gives a new `auth_time`, so one stamp never signs anyone out twice. Token refreshes keep the old `auth_time`, so a stale tab cannot refresh its way back in. `auth_time` is whole seconds, so a sign-in in the same second as the stamp still counts as stale; signing in once more fixes it.
- Rules (`watchtower/firestore.rules`): new `loadoutFresh(d)`, and `loadoutRole()` returns `'none'` (the paused value) for a stale sign-in, from the document it already reads, so there is no extra lookup. Every rule that goes through it refuses: `loadoutGateOk`, `loadoutInvRead`, `loadoutAdmin`, `loadoutBoss`, `loadoutWriter`, `loadoutTech`, `loadoutTechOnly`, the Maps reader and writer, and the wildcard. Traced for rules that skip `loadoutRole()`: only the owner's `backupsOwner()` path in the roster update rule did; it now also needs `loadoutSignInFresh()` (same path, counts once). Still allowed while stale: the person's own entry (that is how the apps see the stamp) and `loadout_settings/gate` (any company account reads it).
- Who writes the fields: a self-created entry may not carry any of the three; the self-update allows only `lastSeen` and `name`, so a person cannot set, change or clear them; admins write them through the existing admin paths, so 36.10 holds and only the owner stamps an admin's entry. The `lastSeen` / `name` self-update is also refused to a stale sign-in, so a device that is about to be signed out cannot clear the "Signed out" tag.
- Not covered: Storage. `storage.rules` reads the roster itself (`loadoutWriter`, `loadoutReader`) and does not know the stamp, so until the app signs it out a stale admin, manager or accounting sign-in can still read the nightly backups, and a stale warehouse one can still upload a product photo. Adding `loadoutFresh` to those two functions is a follow-up.
- Access Portal 0.3.0: "Sign out everywhere" in each person's More menu, for everyone but the signed-in admin's own row (paused people and other admins included). Confirm "Sign <name> out everywhere?" with a Sign out button; toasts "<name> was signed out everywhere" and "Could not sign <name> out." plus the usual permission or connection sentence (on an admin's row, a refusal reads "Only the owner can change an admin."); the 12 s `withTimeout`; focus back on the More button. A "Signed out" tag beside the name while `signOutAt` is newer than `lastSeen`, its title giving the date and time. Demo: `DATA.signOut` in memory, `&fail=1` fails it, Jordan Pike starts signed out. The page's own sign-in: after reading the admin's own entry, a stale sign-in is signed out with "An admin signed you out. Sign in again." on the sign-in card; the people listener checks the same if a stamp arrives while the page is open.
- Maps 0.16.0: `staleSignIn(user, d)` and `signOutStale(user)` beside `onAuthStateChanged`. At sign-in the own entry is read (the server, or the cache offline); a stale one is signed out before `lastSeen` is written or the app starts. While open, the existing `onSnapshot` on the own entry runs the same check. The message goes in `#signinErr` on the sign-in card. Changes waiting in the journal stay on the device and are sent after the next sign-in. Demo mode has no Firebase and is unchanged; emulator mode uses the Auth emulator's `auth_time`.
- Loadout: the same two functions in its `onAuthStateChanged` block, checked in `signedIn()` before the `lastSeen` write and in `gateBoot()`'s own-entry listener, the message through `signinFail()`. Shipped separately as Loadout 0.23.0 (2026-12-09), because Loadout 0.22.0 was being built in the same files when the rest was made. Version bumped in index.html (title, meta, badge, footer, `VERSION`), sw.js, manifest.json and the README; storyboard.html was not touched (it has been on 0.20.2 since before 0.21.0). Checked by `node --check` on the page script only.
- Tests: `rules-test/gate.test.mjs` gains a Sign out everywhere section after the table (62 checks, "all on" state; `token()` takes `auth_time`): a stamped tech's stale sign-in is refused 11 reads and list queries and 5 writes it had (inventory and Maps), the same tech signed in again is allowed each one, a sign-in in the same second as the stamp is stale, the stale tech still reads its own entry and the gate doc but cannot write `lastSeen`; a tech cannot set, change, null or remove the fields on their own entry, a manager cannot stamp anyone, a self-created entry cannot carry any of the three; an admin stamps a tech (server time, as the page writes it) and a paused person and may clear it, an admin cannot stamp another admin and the owner can; a stale admin loses the people list and stamping, a stale owner loses the `backupsOwner()` path. Result: 4,043 of 4,043 in the Firestore emulator (cached v1.21.0 jar, port 8281). Against the rules before this change, 25 of the new checks fail, as they should. Access Portal checked in demo mode in a browser: not on the own row, the confirm text, Cancel and Escape, the success toast and tag, the `&fail=1` toast, focus back on More. Maps: script syntax checked only; not run against the Auth emulator.

### 36.17 Access Portal 0.3.1: "New people" becomes "Onboarding Default Access" (owner, 2026-12-09)

- The owner asked for the section to be renamed. In `access/index.html` every capitalised "New people" (the section `<h2>`, the CSS comment, the switch tooltip, the `default` tag title, the screen-reader `#dtag` text, the Use default menu tooltip and its toast) now reads "Onboarding Default Access".
- Lowercase "new people" stays where it means the people, not the section: the default switches' labels and tooltips, the turn-off confirm title, and the gate toasts.
- Ids and data are unchanged (`newH`, `loadout_settings/gate`). Loadout and Maps do not use the section name. Version 0.3.1 in the title, meta, header comment, footer and `VERSION`. Checked in the demo.

### 36.18 Access Portal 0.4.0: CRM and Backup Audits, off to start (owner, 2026-12-09)

- The owner asked for CRM and Backup Audits to be on the Access Portal and "turned off by default for other employees other than Frank right now". Built as: off for everyone who is not an admin. Admins keep every app, as before (an admin can flip any switch anyway, so "off for an admin" would mean nothing). Frank is the owner and an admin.
- `APPS` gains `{ key: "crm", name: "CRM", path: "/crm/", def: false, live: false }` and `{ key: "backups", name: "Backup Audits", path: "/backups/", def: false, live: false }`. `path` is not used by the page; the CRM one is a placeholder until CRM has an address.
- `def: false`: `gateOn(key)` reads a missing key in `loadout_settings/gate` as OFF for that app (Loadout and Maps still read a missing key as on). So nothing has to be written for the two apps to start off. Flipping the default writes the key as usual.
- `live: false`: a "Not connected yet" tag beside the app under Onboarding Default Access. Remove the flag from an entry once that app checks its switch.
- NOT DONE, and the switches do nothing until it is: (1) CRM does not exist yet (planned in the "Client Information CRM" thread). (2) Backup Audits (`work/backups`, its rules in `work/watchtower/firestore.rules`) lets every signed-in company account read and submit audits, with the Activity log on its own allowlist; it reads no switch.
- CONTRACT for those two apps when they are wired: read the person's own `loadout_users/{uid}` and `loadout_settings/gate`; the app is open when the role is admin, or the role is not paused and `apps.<key>` is true, or `apps.<key>` is absent and `gate.<key>` is true. A missing `gate.<key>` means OFF. In the rules do not use `loadoutGateOk('<key>')` as it is: `loadoutAppOn` defaults a missing key to true. Use the same lookup with a false default.
- No rules change in this release: the gate shape rule already takes any bool key (up to 15), and a person's `apps` map is written the same way as for Loadout and Maps. Not checked against the emulator for the two new keys. Checked in the demo at desktop and phone widths: both off with the `default` tag for everyone, on and locked for the admin, off and locked for the wall board and a paused person.

### 36.19 Access Portal 0.4.2, Backup Audits 0.9.0: Backup Audits checks its switch (owner, 2026-12-09)

- Why: 36.18 put a Backup Audits switch on the Access Portal, but the app (`work/backups`) let every signed-in company account read and submit audits, so the switch did nothing. Now it follows the 36.18 contract. The version is 0.4.2 because the CRM thread shipped 0.4.1 (CRM's tag removed) the same afternoon.
- Rule, the same in the rules and in the app: Backup Audits is open for the owner (`backupsOwner()`, always, even with no roster entry and even when paused or stale, so the owner can never be locked out), an admin, or anyone whose `loadoutRole()` is not `'none'` (not paused, not stale after Sign out everywhere) and whose `apps.backups` is true, or who has no `apps.backups` while `gate.backups` is true. A missing `gate.backups`, or no gate doc, means OFF. No roster entry counts as tech, so it follows the default. The wall board role is not excluded by the rules (the portal shows its switch off and locked, but a default turned on lets it in).
- Rules (`work/watchtower/firestore.rules`, Backup Audits helpers): new `backupsGateOk()` (the `loadoutAppOn` lookup with a false default for the key `backups`, plus the admin and `'none'` tests of `loadoutGateOk`) and `backupsOpen()` = `isMSPAdmin() && (backupsOwner() || backupsGateOk())`. The shared Loadout functions are untouched. `backup_audits` get, list, create, update, delete: `backupsOpen()` (was `isMSPAdmin()`). `backup_activity` read: `isBackupsActivityViewer() && backupsOpen()` (the allowlist stays, and an allowlisted viewer who is switched off stops reading too); create: `backupsOpen()`; update and delete stay owner-only. `backup_settings` read: `backupsOpen()`; write stays owner-only. `backup_users/{uid}` (own preferences) unchanged. Lookups per request: 0 for the owner; 2 otherwise (the roster entry, counted once for `exists()` and `get()`, and the gate doc); 3 for an Activity read (plus the viewer list). Well under the limit of 10.
- App, Backup Audits 0.9.0 (`work/backups/index.html`): after the domain check, a "Checking your access..." card while the own `loadout_users/{uid}` and `loadout_settings/gate` are read from the server (`getDocFromServer`). A failed read shows "Could not check your access. Check the connection and reload." and loads nothing; the owner alone goes on. A stale sign-in (the token's `auth_time` not after `signOutAt`) is signed out before anything is written, with "An admin signed you out. Sign in again." on the sign-in card, as Maps does. A missing entry is written as Maps writes it (`email`, `name`, `role: "tech"`, `active: true`, `confirmed: false`, `addedBy: "self-sign-in"`, `addedAt`, `lastSeen`), once per sign-in, failures quiet; a present one gets `lastSeen` and `name` only. Then `onSnapshot` on both docs (a "missing" answer from the cache alone is skipped): open starts the app (audits, viewer list, Activity if allowed, preferences); closed stops every listener, clears the audits and Activity from the page, closes any open drawer, and shows "Backup Audits is off for your account. Ask an admin to turn it on." or, for a paused account, "This account is paused. Ask an admin.", with "Signed in as <email>" and Sign out. A stamp arriving while open signs the person out. The audits listener no longer falls back to an unordered query when it is refused.
- Access Portal 0.4.2: `live: false` dropped from the `backups` entry (CRM's went in 0.4.1), the header comment says both apps now check their switch, and the People hint reads "They appear here the first time they sign in to Loadout, Maps or Backup Audits." Version in the title, `access-version` meta, header comment, footer and `VERSION`. Not changed: the Sign out everywhere menu tooltip and confirm still say "Loadout and Maps", though Backup Audits now honours the stamp too.
- Tests: `rules-test/gate.test.mjs` gains a Backup Audits section (164 checks): 20 scenarios, each running the app's ordinary use (get and list audits, create, edit and delete one, log to Activity, read the viewer list): refused for a tech with no gate doc, with a gate doc lacking the key, with `gate.backups` false, with own switch off and gate on, a person with no entry and no gate or gate off, paused, a stale tech, a stale admin, an outside account; allowed for gate on, own switch on with gate off or missing, switches for other apps only with gate on, a manager with gate on, an admin with own switch off, the owner with no entry, the owner whose entry is a paused tech, a person with no entry and gate on, the same tech signed in again. Then the Activity allowlist with and without the switch, owner-only writes, the ungated own preferences doc, the roster entry as the app writes it, the stale own-entry read and refused `lastSeen`, and that the backups key moves nothing in Loadout or Maps. Result: 4,207 of 4,207 in the Firestore emulator (cached v1.21.0 jar run with Java directly, port 8281, no firebase CLI); the matrix and Sign out everywhere parts (4,043) are unchanged. Against the rules at git HEAD: 4,141 pass and 66 fail, all of them new refusals that HEAD still allows. App: `node --check` on the page script, and its real script run in Node against an in-memory stand-in for Firebase and the page (20 of 20): the off card and the Maps-style entry for someone new, opening and closing live as the gate and own switch change, the paused card, Sign out everywhere at sign-in and while open, `lastSeen` and `name` only for an existing entry, owner and admin let in, a gate doc without the key, the failed check (refused for a tech, owner let in), the domain check, Sign out on the card. Not run in a browser or against the real Firebase SDK.


### 36.20 Access Portal 0.4.3, Backup Audits 0.9.1: wall board shut out, sign-out wording (owner, 2026-12-09)

- The owner approved both leftovers from 36.19.
- Rules: `backupsGateOk()` now also needs `r != 'board'`, so the wall board account never opens Backup Audits whatever `apps.backups` or `gate.backups` say. Backup Audits 0.9.1: `backupsOpenFor()` returns false for the board role, so the app shows the off card instead of failed loads. The owner path is unchanged.
- Access Portal 0.4.3: the Sign out everywhere tooltip, confirm text and code comment say "Loadout, Maps and Backup Audits". CRM is not named: its rules refuse a stale sign-in (`crmOpen` uses `loadoutRole()`), but the CRM page does not sign the person out itself.
- Tests: `gate.test.mjs` gains two wall board scenarios (default on; own switch on), 14 checks. Full run on the local emulator: 4221 PASS, 0 FAIL (Backup Audits section 178). `node --check` on both page scripts. Neither page was opened in a browser for this change.

### 36.21 Access Portal 0.5.0: the same frame as Loadout and Maps (owner, 2026-12-09)

- The owner said the desktop page had a lot of empty space at its sides and should match Loadout and Maps in some ways. Measured at 1440px: Loadout and Maps both have a sticky white top bar (about 60px, padding 8px 24px, a bottom border, brand and version chip left, account right) with the yellow demo strip above it; Loadout's body is 1280px wide, Maps' 1100px. The Access Portal had no bar and a 1080px column.
- Now: `#app` holds `p.demobar#banner` (yellow strip, was an amber box inside the column), `header.top` (sticky, z-index 30; `a.brand` with the key, the name and `span.v#verBadge` filled from `VERSION`; `.me` with `.acct` showing the email over "Admin", and the Sign out button), then `main.wrap` at 1280px with 24px padding. The page `<h1>` moved from the name to `.phead`: "Who can open each app" with a one-line lede.
- The `.key` stroke rules are shared by the heading key (sign-in and refusal cards) and the bar key. Ids the script uses are unchanged (`banner`, `meName`, `outBtn`), so no behaviour changed; `enterApp()` also fills `verBadge`.
- Under 640px the bar wraps to two rows, so it is `position: static` there and scrolls away. The sign-in and refusal cards are unchanged. The two cards stay stacked: a side column for the defaults was considered and dropped, because a narrower People table would tip into the card layout sooner (`fit()`).
- Checked in the demo at 1440, 1024 and 375 wide: no sideways scroll, table (not cards) at 1024 and up, More menu opens under the bar, sign-in card as before.

### 36.22 Access Portal 0.5.1: no heading block (owner, 2026-12-09)

- The owner found the `.phead` block from 0.5.0 ("Who can open each app" and its lede) clunky and not needed. Removed, with its CSS. The page keeps one `<h1>` for screen readers (`class="sr"`, "Access Portal: who can open each app"); nothing visible replaces it. Do not add a visible page heading back above the cards.

### 36.23 Access Portal 0.6.1: Watchtower switch, off to start, not connected (owner, 2026-12-10)

- The owner asked whether Watchtower, being in the app switcher, should be under Onboarding Default Access and off for now. Yes: `APPS` gains `{ key: "watchtower", name: "Watchtower", path: "https://watchtower.umbrellaautomation.com/", def: false, live: false }`. The key matches the switcher's (`/switcher.js`). Same behaviour as CRM and Backup Audits had in 0.4.0: a missing `gate.watchtower` reads as off, admins on and locked, wall board and paused off and locked, and the "Not connected yet" tag while `live: false`.
- NOT DONE: Watchtower (`work/watchtower/index.html`, about 814 KB, on v0.14.176 and released several times a day by its own thread) reads no switch, and its rules (`users`, `activity`, `settings`, `clients`, `install_tokens`, `agents` and its subcollections) allow every signed-in company account. The switcher also lists it with `always: true`, so it shows for everyone. Wiring it follows the contract in 36.18 and the Backup Audits pattern in 36.19 (`backupsGateOk` / `backupsOpen`), with one check first: which of those collections the agents, the installer and the worker write with a person's sign-in, so the gate does not cut off check-ins. Then the switcher entry changes from `always: true` to `defOff: true`. Coordinate with the Watchtower thread.
- No rules change. Checked in the demo.
### 36.24 Access Portal 0.7.0: Off / Read only / Full access (owner, 2026-12-11)

- The owner approved a mock-up that replaces every on/off switch with a three-position control: Off, Read only, Full access. The same control is used under Onboarding Default Access and in each person's cell. Built as a radio group (`.seg`, `role="radiogroup"`, three `button.sg` with `role="radio"`, `aria-checked`, roving `tabindex`; arrow keys, Home and End move and choose). Icons are inline SVG line drawings in the key's style: a slashed circle, an eye, a pencil. Selected colours: Off `--card2` / `--text`; Read only `#fdf6ec` / `#6b4710` / border `#e9c98f`; Full `--accent` / `--onaccent`. The caption under each control names the level, with ", default" when following the default; locked cells keep the lock icon and dashed edge.
- Data contract, no rules change (the gate doc already accepts any bool key matching `[a-zA-Z][a-zA-Z0-9_]{0,39}`, up to 15 keys; only admins write `apps`):
  - Stored as two bools per app. On a person: `apps.<key>` (on/off, unchanged) and `apps.ro_<key>`. On `loadout_settings/gate`: `<key>` and `ro_<key>`.
  - A person has their own setting only when `apps.<key>` is a bool. Then: false is Off; true with `apps.ro_<key> === true` is Read only; true otherwise is Full. Every entry saved before 0.7.0 has no `ro_<key>`, so it reads as Full. `apps.ro_<key>` on its own means nothing.
  - With no own setting they follow the gate: Off when `gate.<key>` is false, or missing for a `def: false` app (missing is on for the others); otherwise Read only when `gate.ro_<key> === true`, else Full.
  - Admins: Full, locked. Paused: Off, locked. Wall board: Loadout Full and locked, every other app Off and locked (as before). Roles that do not open Maps: Maps Off, locked.
  - Writes, one per click, every other key left alone. Person: Off sets `apps.<key>=false` and deletes `apps.ro_<key>`; Read only sets both true; Full sets `true` / `false`; Use default deletes both. Gate: Off `false` / `false`, Read only `true` / `true`, Full `true` / `false`, plus the usual `updatedAt`, `updatedBy`, `updatedByName`.
  - The gate doc now holds 5 apps x 2 + 3 stamps = 13 keys. One more app fits (15); a seventh needs the rules' key limit raised.
  - The full contract is also in the comment at the top of `access/index.html`, for the apps to copy.
- Read only counts as on wherever on/off mattered: sorting by an app column, the Sort menu, and `shutOutBy` (the confirm before a default goes to Off). The confirm is kept only for a default going to Off when people lose the app; no confirm was added elsewhere. Toasts read "Maps set to read only for new people", "Maps turned off for Casey Morgan", and so on.
- Honesty: every `APPS` entry has `ro: false` ("this app does not honour Read only yet"). From it the page renders one hint under Onboarding Default Access ("Read only is not connected yet in Loadout, Maps, CRM, Backup Audits and Watchtower. Until it is, Read only works like Full access there.") and adds the same sentence, per app, to that app's Read only button tooltip. The line disappears when no app has `ro: false`. Watchtower's "Not connected yet" tag (`live: false`) is unchanged.
- Layout: the app columns are wider, so their side padding went from 8px to 4px, the buttons are 32px wide (the mock-up said about 34px) by 32px tall, and emails wrap after a dot in the name and before a dot in the domain. Measured with company-length emails, the table's narrowest width is 1168px against 1180px available at a 1280px window, so the table still shows there; narrower windows get the cards, where each button is at least 44px tall and the controls stretch. `fit()` is unchanged.
- Test hook: `window.AccessTest.cellState()` returns `level` ("off", "ro" or "full") beside `on`; the hook also exposes `gateLevel`. Demo: the Maps default is Read only, Casey has her own Read only for CRM, Riley his own Off for Loadout (and a pre-0.7.0 Maps `true` that reads as Full), Quinn his own Full for Backup Audits.
- NOT DONE: no app enforces Read only. Each app needs, one app at a time: a "Read only" banner across its top, with the wording the owner approved: "Read only. You can look around, but you can't change anything. Ask an admin for full access."; its editing controls disabled; and its Firestore rules refusing that person's writes (reads stay allowed). Then drop `ro: false` from that app's `APPS` entry. Until then, Read only works like Full access everywhere.

### 36.25 Access Portal 0.9.0: one row per person, a pill per app (owner, 2026-12-28)

- Why: with 8 apps the three-button control (36.24) no longer fitted even at 1440px, so `fit()` put every desktop into the cards layout and each person took many rows. The owner asked for one row per employee and fewer icons, and approved this from a mock-up.
- One pill per cell (`pillHTML`, `.pill`), 46px by 26px, with the level as a word: Full, Read, Off. Full is a light accent tint, Read the page's amber, Off transparent. Dashed edge: follows the default. Solid edge: their own setting. Locked cells (admins, paused, wall board, roles that do not open Maps) have the lock glyph, a solid edge, `aria-disabled` and no menu; they stay reachable by Tab so the reason can be read. `title` and `aria-label` read "Maps for Casey Morgan: Read only, default.", plus the "not connected yet" sentence for `ro: false` apps on Read only.
- Pressing a pill opens a menu under it (`.menu.pmenu`, `role="menu"`, `menuitemradio` items): Off, Read only, Full access, a divider, "Use default (Read only)" naming the current default. For someone on the default the mark is on Use default, so the same level can still be chosen as their own setting. Escape, a click outside, or Tab closes it; arrow keys, Home and End move (now in the More menu too). `ST.pill` holds the open one; it is never open together with More. `placeMenu()` keeps it inside the window and opens it upward when there is no room below.
- The items call the same save paths as before (`flipPerson`, `flipGate`, `useDefault`). No change to the data, the rules, the confirm before a default goes to Off, the toasts or the rollback.
- The defaults are the first body row of the people table (`defRowHTML`): "Default / For anyone new", always solid edges, no Use default in the menu. Not searched, sorted or counted. The separate Onboarding Default Access card is gone; its heading, explanation and the read-only line are a short note above the table. "Not connected yet" (`live: false`) is a hollow dot over the column name with the same tooltip, and the words themselves in the Default card.
- Widths, measured with company-length emails: app columns 60px (Watchtower 71px), 491px for all 8. The table needs at least 1078px of the 1180px available at 1280. Under 1240px the other columns tighten and emails may also break before ".com": it needs 991px of the 1000px available at 1100. When it does not fit, `fit()` still falls back to cards, with no sideways scrolling.
- Cards: one per person, the Default card first; the apps are a wrapped grid of name and pill, each pill 44px tall.
- Removed: `segHTML`, `ICON`, `renderDefaults`, `.seg`, `.sg`, `.cap`, `.defaults`, `.dsw`, `.dhead`.

### 36.26 Access Portal 0.9.1: what each level means (owner, 2026-12-28)

- The owner asked for the top of the page to say what each permission means, and was unsure what Full access gives. Added `.levels` above the Onboarding Default Access note: one sentence each for Full access, Read only and Off, and a `<details class="lvmore">` fold-out, "What Full access allows in each app".
- The point it makes: Full access opens the app; what the person can change inside comes from their role (People in Loadout), and it never makes anyone an admin. Per app, taken from the rules: Loadout (admin and manager stock and settings, warehouse stock, tech records the stock they move, accounting looks), Maps (all Maps roles but accounting write), CRM (records; read only enforced), Backup Audits (audits; server passwords owner only), Canned Replies and SOPs (reading only, so Read only equals Full access), LinkLock (own links), Watchtower (not connected).
- The fold-out text is hand-written in the markup, not built from `APPS`. When an app is added, or an app starts enforcing read only, update its line there.

## 37. What happened to it: recycled, thrown away, and the rest (owner, 2026-12-09; built as Loadout 0.24.0)

The owner: "Well need an option to also tell if a product from inventory has been recycled out of inventory and into the trash too." Before this, Retire on a unit took a free-text reason and the unit left every list; there was no fixed outcome, nowhere to see what was retired, and counted stock with no serial could only go down through Adjust (Damaged, Lost, Other) or an audit, with no outcome either. The release was planned as 0.23.0; that number went to Sign out everywhere, so this is 0.24.0.

### 37.1 The outcome

- Six fixed values, `DISPOSAL` in index.html: `recycled` (Recycled (e-waste)), `trash` (Thrown away), `vendor` (Returned to the vendor), `sold` (Sold or given away), `lost` (Lost or missing), `other` (Other). Each has a `TIPS` sentence (`disposal:<value>`) that says when to use it; the chosen one's sentence shows under the drop-down, so a phone reads it too.
- Retire asks the outcome first (a required drop-down with the attention glow while empty), then an optional note. Other needs the note, the way Adjust's Other does. The confirm button is the only way to commit; the sheet does not close on an outside click.
- On the unit: `disposal`, `retiredReason` (now the note, may be empty), `retiredAt`, `retiredByName`, beside `status: "retired"` as before. On the `writeoff` movement: `disposal`, `disposalNote`, and the note "Retired: <outcome>. <note>".
- Older retirements have only `retiredReason` and a "Retired: <reason>" note. They read as Other with that text everywhere (`dispOf`, `dispNote`); nothing stored is rewritten. Job close write-offs also read as Other.

### 37.2 Counted stock

- Adjust already lowers a count with a reason, so it is the one door: a new reason, Got rid of it (`ADJUST_GONE`), shows the same outcome drop-down, needs a negative Change by, and writes a `writeoff` movement (qty negative, `fromLocationId`, `disposal`, `disposalNote`, note "Removed from stock: <outcome>. <note>") with the stock row and the product's `onHand` lowered, instead of an `adjust`. The other reasons are unchanged. Wire (feet) products have no Adjust and are not covered.

### 37.3 Seeing it

- Shelf, Units has a Retired tab, last after All. All now leaves retired units out (before, All listed them). The Status column shows the Retired pill and the outcome as a text chip; Where or who reads "Retired <date> by <name>. <note>". The unit's panel has What happened and Retire note.
- Office, Reports, Retired and removed (`k: "retired"`): every `writeoff` in the date range, with Date, Product, Serial or quantity, What happened (chip), Who, Note, and From and Now in Columns. Filter by outcome, sort, Columns, CSV and XLSX like the other reports, a card stack on a phone. A unit brought back after the row shows a Brought back mark. It sits inside the Reports card, so Who sees what's Reports tick governs it; no new key.
- The history timeline heads a retire "Retired" (a count: "Removed from stock") and its sentence starts with the outcome in words: "Recycled by Warehouse.", "Taken out by Warehouse for another reason." for Other.

### 37.4 Bring back

- Admin, and on the live site the owner whatever their role (`canUnretire`; in the demo the owner check is skipped because the demo's warehouse role shares the owner's demo id), sees Bring back on the Retired tab and the retired unit's panel. It asks for a shelf (staging areas and vans left out) and an optional note, sets `status: "in_stock"`, the location, `updatedAt`, raises `onHand` by 1, and writes an `unretire` movement ("Brought back from retired, was <outcome>"). `disposal` and `retiredReason` stay as the record of the last retire. Everyone else still cannot.

### 37.5 Rules

- No change. Retire and Got rid of it are warehouse, manager, and admin actions (as Retire and Adjust were), and those roles write any field on units, products, and stock. Movements check only `by`. Bring back writes only `status`, `locationId`, `locationName`, `updatedAt` on the unit and `onHand`, `updatedAt` on the product, which a tech's update may already write, so the owner passes whatever their role. Not run against the emulator.

### 37.6 Importer

- The Devices tab's headings (2026-12-07b workbook) have no column that means recycled, trashed, or disposed; Status holds only "In Inventory" and "Pulled for Client" (and one blank), Condition only new, opened, refurbished, or used. Nothing in the importer changed.

### 37.7 Demo

- Four retired units (recycled, back to vendor, lost, and one from before 0.24.0 with only "Water damage"), their movements (the old one stored as `adjust`, read as `writeoff`), and two counted removals (thrown away, sold). Retire, Got rid of it, and Bring back keep their change in memory in the demo (`demoMirror`), the way Retire label does.

### 37.8 Open for the owner

- Other needs a note (the brief said the note is optional).
- Job close write-offs show in the report as Other; Close job does not ask the outcome.
- All on Shelf, Units no longer lists retired units.

### 37.9 Wire in feet (owner, 2026-12-09; built as Loadout 0.25.0)

- The owner: "ya do the wired measure fix thing". 37.2 left wire out, because a by-the-foot product has no Adjust; leftover cable that was recycled or thrown out had no way to say so.
- The box sheet (modal and Scan card) has Got rid of it for warehouse, manager, and admin (the Retire and Adjust roles), on a box with feet left. It asks How many feet (starts at every foot left; above zero, no more than is left), the same What happened drop-down (`dispField`, glow, the choice's sentence under it), and a note, required for Other. Confirm is the only commit.
- `doBoxGone`: the box's `ftLeft` and `lastMark` go down by the feet, `lastReadingAt/By` are stamped, and `status` becomes `empty` when nothing is left, the state a cut to zero already gives (no new status). The product's `onHand` goes down by the same feet. The `writeoff` movement carries `qty` (negative feet), `containerId`, `containerLabel`, `fromLocationId`, `disposal`, `disposalNote`, `boxEmptied` when it took every foot, and the note "Removed from box <label>: <outcome>. <note>".
- Retired and removed shows the row as "40 ft, box C926"; the total counts feet apart from counted stock. The history heads it "Removed from box" with the outcome sentence, and adds "The box is empty and closed" when it was.
- Rules: no change. Warehouse, manager, and admin write any field on boxes and products; the keys written are also ones a tech's cut may write. Demo: the action works in memory (`demoMirror` now mirrors boxes too), and one demo removal (40 ft off box C926, recycled) gives the report a feet row.

## 38. Audit 003 and the Save once fixes (built as Loadout 0.25.1)

Audit 003 (2026-12-10) was read-only, on 0.25.0: system and UI/UX, with every finding reproduced in the demo (V) or read from the code (S). It found 16 things, put in five groups. Group A, "Save once", was all small and needed no rules change, so it went first. FIXED marks what 0.25.1 fixes.

1. A. V Save cut tapped twice on a slow connection records the cut twice; Pick up and Delivered to site have the same shape. FIXED.
2. C. V Pull and Check out save against numbers read when the sheet opened, so a shelf can go negative or a unit be reassigned. FIXED in 0.25.3 (38.3).
3. B. V A refused save closes the sheet and loses what was typed (Receive, Pull, Check out, Adjust, Retire, Serialize). FIXED in 0.25.2 (38.2).
4. D. V Slow at real size (1,000 products, 5,000 units, 300 jobs): every snapshot redraws the whole screen.
5. A. V Serialize has no upper limit: 300 units is about 601 writes in one batch, where Receive stops at 200. FIXED.
6. C. S Two phones cutting one box both write the feet left, so one cut can be lost. FIXED in 0.25.3 (38.3).
7. E. S Re-importing an older sheet resets shelf counts; a failed earlier-import lookup only warns in the console; a slow save counts as done. FIXED: the lookup warning and the slow save in 0.25.2 (38.2), the shelf-count reset (and the same for wire boxes and units) in 0.26.2 (38.6).
8. E. V The phone job page opens with nine equal buttons, about 650 px before the lines. FIXED in 0.26.0 (38.4).
9. E. S The service worker's network-first fetch can be answered from the browser cache after an update. FIXED in 0.26.1 (38.5).
10. D. S Last movement only knows the newest 500 movements.
11. D. S One listener per open job and purchase order.
12. C. S A job's status summary is last writer wins. FIXED in 0.25.3 (38.3).
13. A. V The Office crumb link (Orders, Order, Tracking, Week on a phone) is 4.48:1 and What do these do? is 4.40:1. FIXED.
14. A. V The Up and Down buttons in Settings, wall board order and in the Columns sheet are 38 px wide on a phone. FIXED.
15. A. V Closing Close job opened from Home leaves focus on the page body; the Copy for Portal fallback box and the Nudge reminder box have no name. FIXED.
16. E. S The rules let a tech lower any shelf count; the app only lets a tech change a staging area. FIXED in the database rules (38.9), no app change.

### 38.1 What changed

- `busyRun(btn, key, fn)` beside `confirmModal`: while a save is out its button is disabled, reads Saving..., and has `aria-busy`; the key stops a second start from a redrawn copy of the button. It comes back when the save settles, so a refusal can be tried again. Guarded: Save cut (box sheet, modal and Scan card), Pick up and Delivered to site (the Pick up and Deliveries screens), the job page's per-line Pick up and Deliver, Finish audit, Save settings, Save who sees what, the row panel's Save, Show on board, Archive or restore client, Archive or reopen job, Ask for approval again, and Confirm on People. Add box, Receive shipment and the New brand or category sheet already disabled their button and are unchanged. `commit` and the way sheets close are unchanged (group B).
- Save cut reads the box again when tapped. If it is gone, empty, or its last mark moved since the sheet opened, nothing is saved: the sheet shows the new mark and asks to check and save again.
- Serialize refuses more than 200 units with "Serialize at most 200 units at a time. Do 200 now and the rest in a second go."
- `.crumb .textbtn` and `.whatdo` use `--m-accent2` (5.96:1 on `--m-bg`, 5.85:1 on `--m-card2`). The app has one theme; the wall board's two themes have neither link.
- Under 640 px or a coarse pointer, `.collist li .btn` is at least 44 px wide.
- Close job opened from Home or Jobs: Cancel or Escape goes back to that screen and focuses the button that opened it. A job that did close stays on its page. `#copyFallback` is named "Text to copy", the Nudge box "Reminder text to copy".

### 38.2 Don't lose typed work (built as Loadout 0.25.2, group B)

Fixes item 3 and the importer part of item 7. What is written is unchanged; only when a sheet closes and what it says.

- How a save's answer reaches the sheet. `trackSave(fn)` sets one save context while `fn` runs. Every `DB.commit` (and `commitCreate`, `allocPo`, and the demo store) notes how it ended on that context: `ok`, `queued` (offline, or no answer within the 2.5 s wait), `refused` (with the error), or `demo`. The do-functions are unchanged; they do not pass anything back. A background write (the admin's seed of the staging area and vans) runs with the context cleared, so it cannot join a sheet's save. While a sheet saves, the page under it is inert, so nothing else the person does can join it either.
- When a sheet closes. `sheetSave(w, btn, fn)` wraps 0.25.1's `busyRun`: the confirm button is disabled, reads Saving... and has `aria-busy` until the answer. Then:
  - nothing written (a check in the sheet stopped it): the sheet stays with its own message;
  - refused: the sheet stays with every value as typed; a line right above the buttons (`.saveerr`, `role="alert"`, focused) says "Not saved, so nothing changed. Everything you entered is still here. Check the connection and tap Receive again." (the button's own label), or for a permission refusal "Not saved: your role is not allowed to do this, so nothing changed. Ask an admin." If part of a multi-batch save went in first: "Only part of this was saved before the server refused the rest. Close this, check what went in, and do the rest again.";
  - accepted: the sheet closes and its usual success toast shows;
  - queued: the sheet closes (an offline tech is never stuck) and the toast says "Saved on this device: <action and item>. It syncs when the connection is back." The plain success toast does not show.
  Cancel, Escape and the handle still close a sheet while it saves; a refusal that comes after that goes to the Not saved box. Modals still never close on an outside click.
- The slow path and a later refusal. Once commit has said queued, a refusal from the server goes to `lostAdd`: the Not saved box under the header (`#lostBox`, `role="alert"`, an error-coloured box like `.errbox`) lists each action and item, for example "Retire of Sonos Port, Sonos Port #2", says "The server refused it after the sheet had closed, so it was undone. Do it again.", and stays until Dismiss. A later acceptance shows nothing. The context's label names the action and the item (Receive, Pull, Check out, Adjust, Retire, Serialize, box Got rid of it and most others set one); otherwise the commit's own description is used. This applies to every write, not only sheets: a toast-only save that was queued and then refused also lands in the box instead of a toast. No retry queue, nothing kept across a reload.
- Sheets converted (all in `index.html`): Receive, Receive a box, Receive shipment, Pull from stock (count and wire), Pull everything in stock, Stage, Note on a job line, Close job, New job / add to a job, Bring back, Return, Check out, Check in, Move unit and Back to stock, Retire unit, Bring back unit, box Got rid of it, Adjust (and its Got rid of it), Count, Move stock, Serialize, New and Edit product, New and Edit location, New and Edit client, New and Edit job name, Request what is short, Reorder, Add a product to a PO, Mark ordered, Add shipment, Update shipment, Mark arrived, Mark backordered and No longer backordered, Note on a PO line, Quantity on a PO line, Note on a package or PO, Send back, Retire label, Change role. The box sheet's Save cut (modal and Scan card) uses `trackSave` the same way, with its own error line.
- Left as they were: confirm sheets with nothing typed (Approve, Archive location, Empty the box and the other `confirmModal` uses: they close first, and a refusal shows the usual toast; a queued one later refused now lands in the Not saved box), the New brand or category sheet (already kept its sheet open with its own error), Rename and Merge (`lsSheet`: its own progress and stopped-after-N message), the UPC photo sheet (the choice is a photo, not typed work), Columns and layout (saved to the person's own layout, not a batch).
- Importer. Import needs a connection ("Import needs a connection. Nothing was written."). Each batch waits for the server's own answer (`run.server`), past the 2.5 s wait, with "Waiting for the server to take records 1 to 450. Keep this page open." A refused batch stops the run: "Import stopped: 450 of 1,203 records went in and 753 did not. Importing the same file again is safe: what went in is skipped, and only the rest is written." (or the role wording for a permission refusal), shown as a toast and in the dry run, which is then planned again from the earlier-import keys. That claim holds because Firestore batches are all or nothing, products, locations, stock, boxes and units are set by id and left out when the database already holds the same values (`sameDoc`), and movements carry `importKey`, which the next plan skips. "Imported." shows only when every batch was taken. When the earlier-import lookup fails, the dry run shows "Could not check earlier imports, so rows already imported may be written again as extra movements. Check the connection and press Check again, or import anyway." with a Check again button, and Import opens "Import without the check?" with an Import anyway button.
- Demo mode is unchanged: writes stay in memory, sheets close at once with "Demo mode: not saved" or the success toast as before, and the Not saved box never shows.
- Still open: a save of more than 450 writes is several batches, and a refusal after the first leaves the first in (the partial wording above). Item 7's shelf-count reset on an older sheet stays with group E.

### 38.3 Check again before saving (built as Loadout 0.25.3, group C)

Fixes items 2, 6 and 12.

- The confirm-time check. A sheet shows numbers (what a shelf holds, what a line still needs, the feet in a box) or a unit's state as they were when it opened; the listeners keep the records current while it is open. When the confirm button is tapped, the sheet reads what it depends on again and runs its checks on that. When something changed in a way that matters (less on that shelf than asked, the line already fully staged, the unit no longer available or held by someone else, less in the box than asked, the job closed or removed, less left to receive or return), nothing is written. `recheckStop(w, msg, refresh)` redraws the sheet's figures and limits (the head line, the location choices with their counts, the box choices, the input's max), hides the sheet's older message, and says on the 0.25.2 save line (`saveErr`: `role="alert"`, focused) what changed and the number now, ending "Nothing was saved.", for example "Someone else took from Storage room, Patch cables while this was open. It now has 1. Nothing was saved." Every value typed stays (a count above the new limit on Bring back and Return is lowered to it). The next tap checks again from the new figures. A change that does not matter (more on the shelf than before, a count still enough) lets the save go on. There is no override: a manager who wants a shelf below zero uses Adjust or Count. Helpers: `liveJobLine(t, l)` (the job and line now, or why not), `unitRecheck` with `unitSig` and `unitNow` (the unit's status, holder, place and job, in words), `redrawOpts` (a select drawn again, keeping the choice).
- Sheets converted: Pull from stock (counted and wire), Pull everything in stock (planned again; any move that is less, or a unit gone, stops it and the list is drawn again), Stage, Check out, Check in, Move unit and Back to stock, Retire, Bring back unit, Move stock, Adjust (and its Got rid of it), Count (stops when the shelf changed after its hint showed the number, since the count may or may not include that change), Serialize, box Got rid of it (any change to the box's feet stops it), Bring back from the van, Return from a client (a closed job still takes returns; only a removed one stops), Close job (stops when the leftovers, the van or the units out changed; it does not draw the sheet again, since that would lose the scans, and says to cancel and open it again), Receive shipment.
- Left as they were: Save cut on the box sheet and the Scan card (0.25.1's check of the last mark already does this with its own message beside Save cut, and the Scan card is not a sheet), Receive and Receive a box (they only add), New job, Request what is short and Reorder (they ask for stock, they do not move it), Quantity on a PO line, Add shipment, Update shipment and the notes (a typed fact, not a quantity read from stock), the confirm sheets with nothing typed, and the Pick up and Deliveries screens (not sheets; they work from the lines as drawn on every snapshot).
- Increments and absolute writes. Written as an increment, so two devices' actions add up: a shelf count on every pull, move, adjust, receive, return and serialize (already so), the product's on hand (already), a ticket line's `qtyFromStock`, `qtyStaged`, `qtyPickedUp`, `qtyDelivered` and `qtyReturned` (already), a PO line's `qtyOrdered`, `qtyShipped` and `qtyReceived` (already), and now a box's `ftLeft` and `lastMark` on Pull from stock and Got rid of it (`boxFeetOff`). Kept absolute, because the person is stating a fact: Save cut and Recount (the mark read on the cable), the audit's box readings, Count and the audit's shelf counts (changed in 0.25.3 from a difference to the number counted, with on hand moved by the difference from what the device showed), every edit, the importer, and a job's close. Fields worked out from others: `ftLeft` and `lastMark` move by the same amount, so the gap between them stays; a box with no `lastMark` yet gets it written from the device's view, since an increment on a missing field starts from zero. A box's `status` stays the saving device's view (empty when its own figure reaches zero). A line's step comes from its counts on every screen, so increments keep it right. Two offline actions that take more than a box held leave `ftLeft` below zero: the box row shows "Over-cut, take a reading", the box sheet shows Over-cut with how to fix it and stays open for a reading even if a cut marked it empty, and the product panel shows Below zero with the shelf or box named; a shelf count below zero shows there too ("Count that shelf to set it right"). The 0.25.1 box sheet check lets an over-cut box be read.
- The status correction (`jobFix`). A job's status and summary are written whole with each line change from the saving device's view, so the last of two devices wins. When a job's lines arrive from the server with none of this device's writes still on the way and the job itself not pending, the device works out the status and the line counts (`lines`, `needed`, `fromStock`, `staged`, `delivered`, `pulled`, `inBay`, `pickedUp`; `toOrder` is left out because it follows the shelves) and, if the stored ones differ, writes `status` and `summary` (not `updatedAt`, so a correction does not show as Last activity on the job). Guards: a role that may write the job (tech and up; not accounting or the board), never in the demo, never while a sheet's save is out (it waits 1.5 s and tries again), 1.2 s after the last lines change so the job's own update can arrive, and at most one write per job for each state of its lines (`JOB_FIX_SEEN`), so two devices cannot answer each other. The write runs on a quiet save context: a refusal is logged, never shown in the Not saved box. Screens that have the lines loaded already use the worked-out figures (`tkStatus`, `tkSummary`, Return's job list); closed jobs and Aging read the stored copy, which this keeps right.
- Rules (`firestore.rules`, read only, unchanged). A tech's box update allows `ftLeft`, `lastMark` and `status` with no value check, so the increments pass; warehouse, manager and admin write any box field that keeps `createdAt`. A tech's stock update needs the new `qty` below the old one (or a staging area); increments down pass as before, and Count is a warehouse and up action. A tech's ticket update allows `status`, `summary` and `updatedAt`, which covers the correction (it writes the first two); warehouse and up write tickets through the wildcard; accounting and the board are not given the correction. No role loses anything it could do in 0.25.2.
- Tests (scratchpad `lo0253`): the fake Firebase applies `increment`, `serverTimestamp` and `arrayUnion` the way the server does and feeds a second device's write back through the listeners. 167 checks on the real save path (19 sheets each through a change made elsewhere, a refusal and an acceptance, then the audit's cases and the three findings), the same cases reproduced on 0.25.2, and 65 checks at 360 px in the demo; the 0.25.2, 0.25.1, 0.25.0, 0.24 and boot suites pass unchanged.

### 38.4 The job page on a phone (built as Loadout 0.26.0, group E, item 8)

Layout and navigation only: every button presses the same handler as before and writes the same records. Measured at 360 x 740 on the demo's Proposal #1042 (9 lines), admin, home-screen tip dismissed, demo bar showing: page 8,725 px before, 3,793 after (4,355 with one line open); buttons above the first line 13 (11 of them job actions) before, 4 after (Details, the step, More, Expand all); the first line at 1,756 px before, 453 after; a line 384 to 568 px tall before, 58 to 78 px folded and about 620 px open after; lines wholly on the first screen above the tab bar 0 before, 3 after.

- The next step (`tkNextKeys`). It is the job card's own step (`jobNextAll`: van first, then pulling while the shelves have it, then pick up, then close), turned into the job page's buttons. It shows first and filled on every width; on a phone it is the one big button. At most one second button, only where two steps are equally likely.

  | Where the job stands | Admin, manager, warehouse | Tech | Accounting |
  | --- | --- | --- | --- |
  | A Portal job waiting for review | Mark reviewed, then the step below as the second button | as below | none |
  | Something in a van | Confirm delivery (plus Pick up when something also waits in the staging area) | same | none |
  | Lines the shelves can cover | Start pulling, or Keep pulling once something is staged (the Pull screen; none when the role's Pull door is off) | (techs do not pull) | none |
  | Something waits in the staging area | Pick up | Pick up | none |
  | Every line delivered | Close job (its own confirm sheet, unchanged) | none (Close job is not a tech's) | none |
  | Only short lines left | Request what is short | none | none |
  | Closed, or no lines yet | none (an empty job's own Add lines button stays in the list) | none | none |

- Desktop and tablets. The same buttons as 0.25.3, in this order: the step (and second), then Work on the job, Paperwork, the board button, Close job, with a thin divider between groups so Close job never sits beside Show on board / Remove from board at the same weight. Nothing folds away. (0.26.1 replaced the dividers with groups that wrap whole; see 38.5.)
- More (phone, under 641 px). The step and More share one row; every other job button sits in a sheet (`openTkMore`, the app's bottom sheet, `role="dialog"`) in three groups: Work on the job (Pick up, Confirm delivery, Mark reviewed, Request what is short, which is listed greyed with its reason when every line is covered, Pull everything in stock, Add lines), Paperwork (Copy for Portal, Print pull sheet, Open as a report), Board and closing (Show on board or Remove from board, Close job, Edit columns). Only what the role has today is listed, and More is not drawn when nothing would be in it. A choice closes the sheet and presses the original button, so Close job opens its own confirm sheet as before and its Cancel or Escape returns focus to More. Arrow keys, Home and End move through the items; on a keyboard and mouse screen focus starts on the first item; Escape closes and returns focus to More.
- Header (phone). The job number with its state pill and a Details button (`aria-expanded`), the client and job, the progress bar, and one line of counts ("9 lines: 4 to pull, 1 short, 2 on order, 2 staged"; a short line also says Short in words) with Expand all beside it, then the step and More. Details shows the 0.25.3 details (client, job, proposal, staging area, the install date field, created) and the Needed / From stock / To order / Staged / Delivered card. The Jobs crumb is hidden on a phone (the tab bar's Jobs is the way back, and the pill says the state).
- The compact line (where the table turns into cards, under 720 px of table width). Each line is one button (`lineSumHTML`, `data-act="lnToggle"`, `aria-expanded`, `aria-controls` the row): the product name (wrapping), its state as the same text pill as the Status column, and the numbers the pill does not already say (Need N, then any part staged, in a van, or delivered). Tapping it opens the row in place to the full 0.25.3 card: every column, its chips, and its per-line buttons with their ... sheet. Short lines keep the amber edge. Which lines are open is kept per job in memory (`S.lnOpen`), so a snapshot redraw does not close a line; a line the Week view jumps to opens. Expand all / Collapse all (`lnAll`) opens or folds every line. Not kept across a reload.
- Also: the done box's Hide on the job page is at least 44 px wide on a phone (it was 36).
- Standards checked: no sideways scroll at 360 px in every state, every control at least 44 px, new text 4.5:1 or better, states in words (pills, counts), visible focus, tooltips on every new control (`TIPS` and titles; `Loadout.tipAudit()` empty), no sticky bar (the tab bar already sits at the bottom and a second bar would cover lines and the keyboard).
- Tests: scratchpad `lo0260`. `test.js` (demo, 221 checks): the before and after measures; for all five roles, all ten demo jobs, at 360 px and 1366 px, every button 0.25.3 shows (or keeps behind a row's ...) is shown, behind a row's ..., or in More on 0.26.0, and nothing folds on the desktop; open lines across redraws, Expand all / Collapse all, a row by keyboard, Details; the More sheet by keyboard at 360 px (touch) and 600 px (mouse), Close job, Print pull sheet, Edit columns and Request what is short from it; contrast of the new text; no sideways scroll; 44 px; `tipAudit`; console. `flow.js` (18 checks, the lo0253 fake Firebase, since the demo refuses writes): Proposal #1053 on a phone from open to closed through the new layout only, warehouse pulling from each line's short row, the tech picking up and confirming the delivery, warehouse closing; the step at each state, everything reachable, Show on board from More saving. The 0.25.3 (167 and the 65 at 360 px), 0.25.2 (80), 0.25.1 (39), 0.25.0 (64), 0.24 (83) and boot (23, demo 20) suites pass unchanged.

### 38.5 The desktop button row and the worker's fetch (built as Loadout 0.26.1, item 9)

- The desktop row (641 px and up). 0.26.0's thin dividers sat between buttons in one wrapping row, so at 1366 px a divider hung at the end of the first row and Close job sat alone on the second (across the 5 roles and 10 demo jobs, 0 to 13 single-button rows and 4 to 31 hanging dividers per width; 6 and 6 at 1366 px). Now the buttons sit in three units (`.tku`) that wrap whole: the step (and second) with Work on the job, then Paperwork, then the board button with Close job (`.tku-end`). Units are 24 px apart, buttons 8 px apart inside one; there are no divider lines. The last unit keeps to the row's right end (`margin-left:auto`), and Close job has 16 px more before it, so it reads apart from Show on board / Remove from board on the same row or the next. When Close job is the step (or not the role's), the board button joins the paperwork unit instead of wrapping alone. Under 641 px the units are `display:contents`, so the phone layout is the 0.26.0 one, pixel for pixel. Same buttons, same handlers.
- The in-between band (641 to 719 px: desktop header, compact lines). Checked at 641, 660, 680, 700 and 719: the header parts, details grid and install date field stay inside the card with no overlap and no sideways scroll; the list shows both its title bar (Pull everything in stock, Add lines, Edit columns) and the compact list's own bar (Pull sheet, N lines, Expand all). One thing was off: the five count tiles (Needed to Delivered) fit four to a row from about 651 to 790 px, so Delivered sat alone in a quarter of the last row. From 641 px up they are now flex items (`flex:1 1 130px`), so a short last row fills the width (3 + 2 at 641, 4 + 1 with Delivered full width to 790, 5 in a row above). Left as they are: the app's top bar puts Demo and the signed-in name on a second line below about 720 px (app-wide, not this page), and the list shows both its title bar and the compact list's own "Pull sheet, N lines / Expand all" bar.
- The worker's fetch (audit item 9). Install already precached the shell with `cache: "reload"`, which also refreshes the browser's HTTP cache, and a Reload revalidates the page itself, so Reload on index.html after a release did load the new version. The hole was every other address of the shell: `networkFirst` used a plain `fetch(request)`, so `./?board=1` (the warehouse TV) or any other query opened again within the host's 10-minute cache time came back as the old `index.html`, was stored in the new version's cache under that address, and opened old with no signal too, with no second prompt. Now `networkFirst` fetches the shell's own files (`SHELL_PATHS`: the paths in `SHELL`, any query) with `cache: "no-cache"`: the browser always asks the host, which answers 304 when nothing changed. Everything else (other same-origin files, the Firebase and zxing scripts, product photos) is fetched as before, non-GET requests are still ignored, and the cache fallback for no signal is unchanged.
- Tests: scratchpad `lo0261`. `test.js` (42 checks, demo): for all 5 roles and 10 demo jobs at 641, 680, 720, 800, 1024, 1280, 1366, 1440 and 1920 px, against 0.26.0: no divider first or last on a row, the same actions shown, no sideways scroll, nothing past the card, Close job at least 20 px from the board button and at its row's right end, the single-button rows counted (0 at every width); the 641 to 719 band; `probe.js`, the count tiles from 641 to 1920 px (no lone last tile); the job card at 360 px matching 0.26.0 in layout and pixels for 4 roles on every job; console and `tipAudit`. `swtest.js` (11 checks): a local server sending `Cache-Control: max-age=600` and ETags, the real `sw.js` of 0.26.0 and 0.26.1 with a stand-in page, a release from v1 to v2: on 0.26.0 `?board=1` opened again showed v1 and its cache held v1; on 0.26.1 it shows v2, holds v2, and opens v2 with the host down; Reload and a normal open of index.html show v2 on both. The 0.26.0, 0.25.3, 0.25.2, 0.25.1, 0.25.0, 0.24 and boot suites pass (two 0.26.0 selectors read `.tkbtns .tkp` now that the step sits inside a unit).

### 38.6 What the sheet would undo in Loadout (built as Loadout 0.26.2, item 7)

- What an import could overwrite before (read from the 0.26.1 code, the shelf case reproduced). A shelf count (`loadout_stock.qty`) is set to the sheet's number whenever it differs; its movement is keyed by tab, row, shelf and the number, so when the sheet goes back to a number an earlier import already recorded (the usual case after a pull in the app) no movement is written at all and the reset leaves no trace. A wire box's `ftLeft`, `lastMark`, `status` and, when the sheet names one, its location are set the same way. A product's `onHand` is worked out again from those. On units, only three things change the state of a unit already in Loadout: a unit in stock or back from a site that the sheet shows as pulled (and that Import never checked out) is checked out to the sheet's name; a unit Import checked out to a name gets the sheet's holder, note and client; and one the sheet no longer shows as pulled is checked back in at the row's shelf. A unit someone checked out in the app (it has a `holderUid`), a retired unit, and a unit moved in the app were never touched, and still are not. Unchanged and left as they were (not part of this item): a product's name, type, maker, model, category, colour and the other details come from the sheet on every import; unit labels and Serial Only values; Old shelf counts to clear (it already lists each count and has its own tick box).
- The signal. `importDoneKeys` already read every movement by Import (one query, all of them, not the newest 500). It now also keeps, for each shelf count and box, the number the latest import of it set (the last part of its `importKey`; `:clear` means 0) and when that import ran (`importedAt`), and for each unit when an import last wrote anything for it. A shelf count counts as changed in Loadout when Loadout's number now is not what the last import set, or no import ever set it. This needs no history and also catches a change made outside the app. A box counts as changed when its feet are not what the last import set, no import set them, or there is activity on the box in Loadout after that import (a move does not change the feet). A unit counts as changed when there is activity on it in Loadout after its last import, or no import ever wrote it. Activity means movements with no `importKey` and not by Import.
- Reading the history (finding 10). The live list holds only the newest 500 movements, so for each product with a candidate row the dry run reads that product's whole history (`DB.movementsWhere("productId", id)`, read only, six at a time, at most 300 products per file; `IMP_HIST_CAP`) and adds the live list on top for anything newer. With no connection, a refused read, or past the cap, the product is "could not read": a shelf count is still judged by its number, but a box or unit that cannot be judged is listed, kept by default, and says "Could not read Loadout's history for this product". The dry run then shows "Could not read what was done in Loadout for N products, so the dry run cannot tell whether their counts or units changed since the last import. Those rows are listed under Changed in Loadout and kept unless you pick the sheet's. Check the connection and press Check again, or import anyway." with Check again, and Import opens "Import without the check?" with Import anyway, as 0.25.2 does for the earlier-import lookup. When that lookup itself fails, every changed shelf count is listed as "Could not check earlier imports, so the dry run cannot tell whether this was changed in Loadout." and kept. Rules: `loadout_movements` is readable by `loadoutInvRead()`, which every role that can import has; no rules change.
- The group. Above the figures in the dry run: "Changed in Loadout since the last import (N)", then "These counts were changed in Loadout after the sheet was last imported. Importing will replace them with the sheet's numbers, so each one is set to keep Loadout's number. Pick the sheet's only where the sheet is newer." and a table (Product, Shelf or box, Loadout now, Sheet says, Difference, In Loadout since, Import will). In Loadout since reads, for example, "1 adjustment and 1 move since the import on Dec 11. Last on Dec 11." Units have their own table ("These units were checked out, checked in, returned or changed in Loadout after the sheet was last imported. Importing will set them back to what the sheet says, so each one is set to keep Loadout's state."; Unit, Loadout now, Sheet says, In Loadout since, Import will), states in words ("Back from a site at Storage Room, Shelf C, waiting for a look", "Pulled for Crew Two for Test Client"). Both sort like every table and turn into cards where the table is narrow, the choice taking the card's full width. Under them: Keep Loadout's for all and Use the sheet's for all, and a status line ("All 2 kept as they are in Loadout. Import writes nothing for them." or "Will replace 1 of 2 with the sheet's. 1 kept as they are in Loadout.").
- The default and the choice. Every row starts on Keep Loadout's number (or state); there is no unset value. Beside Import: "N writes. None of the 2 rows changed in Loadout will be replaced" or "1 row changed in Loadout will be replaced by the sheet, 1 kept". With any row on the sheet's, the confirm is titled "Import and replace 1 row?", its button reads "Import and replace 1" in the danger style, and it says "This replaces 1 row changed in Loadout since the last import with what the sheet says: <product>, <shelf>: 7 becomes 10. What was done in Loadout stays in the history, and each replacement is noted on its movement." Kept rows are named too ("1 row changed in Loadout is kept: Import writes nothing for it.").
- A kept row. Its shelf count, box or unit is taken out of the plan: no write to that record, no movement, and the product's `onHand` is worked out with Loadout's number for it. Nothing marks it as done, so the next import of the same sheet sees the same difference and lists it again. A replaced row writes what 0.26.1 wrote, and its movement is always written (even when its key matches an older import's) with the note ending "Replaced a count changed in Loadout since the last import: Loadout had 7, the sheet says 10" (boxes: "Replaced feet left changed in Loadout ...: Loadout had 420 ft, the sheet says 500 ft"; units: "Replaced a state changed in Loadout since the last import: Loadout had it <state>"). After that Loadout matches the sheet, so the next import does not list it. A box replaced only for its place writes no movement, as before.
- Unchanged: a first import into an empty Loadout, and a re-import of the same file, plan exactly the writes 0.26.1 planned (compared op by op) and read no history. Demo mode imports as before.
- Tests: scratchpad `lo0262` (`test.js`, the lo0253 fake Firebase extended to honour `where`, `orderBy` and `limit`, and SheetJS replaced by a stub reading a JSON workbook of invented products). On 0.26.1: a pull of 2 and a move of 1 take a shelf from 10 to 7; importing the older sheet puts it back to 10 with no warning and no movement. On 0.26.2: the row, its numbers and activity; the default import leaves 7 and writes nothing for it while an untouched shelf imports as before; a third import lists it again; the sheet's number writes one movement with the note and is not listed again; both bulk buttons; 600 newer movements on another product still find the shelf's adjustment; failed history read and failed earlier-import lookup; units (returned in the app, Import's check-out moved in the app; checked out, retired and moved in the app not listed); a box cut in the app; 360 px (no sideways scroll, 44 px controls, cards), keyboard, `tipAudit`, console, demo.
- Open for the owner: whether product details (name, category and the rest) edited in Loadout should get the same treatment; whether a box replaced only for its place should write a movement.

### 38.7 One-row top bar and one list title bar (built as Loadout 0.26.3)

- The top bar. 0.26.2 let `.top` wrap, so from 641 px (where the desktop nav comes back) to about 720 px the account block dropped to a second row: in the demo the bar was 113 px tall at 700 px for admin, warehouse and accounting (61 px for the others; a longer name or sync pill moves the wrap point up). Now `.top` never wraps; the brand and nav keep their size (`flex:none`) and the account block gives way (`flex:0 1 auto`): the name ends in an ellipsis and the role line can too. The full name stays in the button's accessible name and the Account sheet. From 641 to 799 px the version badge hides (it stays in the footer and the tab title) and the side padding and gaps step from 16 to 8 px. Phones (640 px and under) are as before: pill and role, no name, no badge. No control removed or made smaller: the nav keeps 36 px for a mouse and 44 px on a touch screen, as since 0.5.2. Measured for all five roles at 320, 360, 390, 430, 560, 640, 641, 660, 680, 700, 719, 720, 768, 800, 900, 1024 and 1366 px: 61 px and one row everywhere (before: 113 px and two rows at 700 for three roles).
- The line list. 0.26.0 hid the list's title bar (Pull sheet, by area, with Pull everything in stock, Add lines, Edit columns) only under 641 px (a media query), but showed the compact list's own bar (Pull sheet, N lines, with Expand all) whenever the table was under 720 px of card (a container query on `.tblwrap`), and the job's counts row with its Expand all is phone only. So from 641 px until the card reached 720 px (about 819 px of window) both bars showed. The design intent (38.4) is the counts row with Expand all on a phone and the title bar from 641 px; the second bar only existed to carry Expand all. Now the list card is a named container (`.mcard.tklines`, `container: tkl / inline-size`), the title bar carries its own Expand all (`.lnallt`, `data-x="t"` so focus comes back to it after a redraw) shown only while the lines are compact (`@container tkl (max-width:719.98px)`, the same test as the table), and the compact list's bar is gone. Measured 600 to 820 px in 10 px steps: 0 list bars under 641 (the counts row's Expand all), 1 from 650 up (before: 2 from 641 to 810); Expand all shown exactly once wherever the lines are compact, none once they are a table (820).
- Also checked in the band: on the job page no control shows twice for any role on any demo job at 641, 680, 719 and 760 px; on Shelf from 600 to 820 px either the Filter button or the filter row shows, never both, and nothing is doubled. Nothing else to fix.
- Tests: scratchpad `lo0263`. `measure.js` (before and after numbers on a copy of 0.26.2 and the new build); `test.js` (38 checks): the bar per role and width, one row, no sideways scroll, nothing past the edge, 44 px where the app asks for it, the badge only from 800, the tab bar only on phones; a long name with "Offline, 12 pending" from 320 to 1024 px; a touch tablet from 641 to 1024 px (44 px nav, one row); the list bars from 600 to 820 px; Expand all in the title bar by keyboard (focus stays); every role and demo job in the band; the phone's Jobs crumb still hidden; Shelf in the band; `tipAudit`; console. The 0.26.2 (62), 0.26.1 (42), 0.26.0 (221 and flow 18), 0.25.3 (167 and phone 65) and 0.25.0 (64) suites pass; 0.26.1's action key list now also reads `.lnbar button`, so Expand all counts on both sides of its 0.26.0 comparison.

### 38.8 The scan result comes first in one column (built as Loadout 0.26.4)

- The owner's first real-iPhone report (Safari, about 390 px): after scanning a unit's QR the result card appeared below the whole Scan card (camera, code field, hint, Scanned on this phone), more than a screen down, so nothing seemed to happen. 12c item 4 sized the camera to leave a strip of the result card in view, but the history list (0.14.0) sits between them and pushed it off. Measured on 0.26.3 at 844 px tall right after a typed look-up: the result card's top at 881 to 1368 px for every kind (unit, product, box, shelf, not found, retired label, offline retry) at 320, 360, 390 and 430 px wide; at 641 to 860 px (also one column) at 805 px.
- Now: in one column (up to 860 px wide; a phone on its side keeps its two columns) the result area moves above the Scan card once something has been scanned. The result area (`#scanResW`) is a Scan another button over the result card; `placeScanResult` moves it with the DOM, not CSS `order`, so the tab order is the visual order, and it is the result area that moves, never the Scan card (moving that would pause the camera's video and drop focus from the code field). It runs on every result paint and on resize. Before the first scan the Scan card stays first and the "Nothing scanned yet" card stays below it, as before.
- `route()` then scrolls the result area to the top (`scrollIntoView`, block start; html's scroll-padding clears the sticky header, `.scanres` adds 4 px): a camera read (Use this code), a typed code and a history row all go through it. Smooth, or instant with reduced motion. Focus is not moved, so a typed code keeps the field focused. After: the area's top 12 px under the header and the card's top 64 px under it at every phone width and kind.
- Scan another (Lucide scan icon, 44 px, tooltip) scrolls the Scan card to the top, moves focus to its heading, and starts the camera if it is off. A second read replaces the result in the same card at the top and scrolls to it again. The camera keeps the height it has with the Scan card first (`sizeCam` measures from the top of the grid when the result area is above it).
- 861 px and up (two columns): the result already sits beside the camera at the top (129 px at 861x1000, 1024x768 and 1366x860, no scroll); unchanged.
- Checked, nothing to fix: the Scan title row at 320 px puts "Scan a shelf label to set the location" on its own line under the title, nothing overflows; at 390 they share one row.
- Not testable here: a real iPhone and the real camera (headless Chromium has none, so scans are driven through the code field and history rows); whether VoiceOver reads the first result after the card moves (the live region moves into place and fills in the same step).
- Tests: scratchpad `lo0264\test.js` (93 checks, before numbers from a copy of 0.26.3): every kind at 320, 360, 390 and 430; a second look-up; a history row; Scan another; tab order and real Tab presses; reduced motion; 641, 768, 860, 861, 1024 and 1366 px; resizing between one and two columns; no sideways scroll, 44 px controls, `tipAudit`, console. The 0.26.3 (38), 0.26.2 (62), 0.26.0 (221 and flow 18), 0.25.3 (167 and phone 65) and 0.25.0 (64) suites pass unchanged.

### 38.9 A tech cannot lower a shelf count (rules only, 2026-12-27, item 16)

- `work/watchtower/firestore.rules`, `loadout_stock` update: a tech changes a count only in a location of kind bay (a staging area). Before, a tech could lower any count from outside the app. The app never offered it: pull, move, adjust, retire and close are for the warehouse and up, and a tech's Bring back goes only to the job's staging area.
- Unchanged: a tech's Pick up, Deliver and Bring back (staging), and Return from a client, which raises a shelf only by what the job line's return covers.
- To know: if a staging area's kind is changed to shelf while a job still uses it, a tech's pick-up of counted product there is refused until the kind is set back or the warehouse does it.
- Tests: `rules-test/gate.test.mjs` 4,423 pass, 0 fail in the local emulator, with four new operations (lower and raise in staging, raise a shelf with no return, the whole pick-up batch). Control run on the old rules: exactly the four shelf-count cases fail.

### 38.10 Wire hidden until a later phase (built as Loadout 0.29.0, 2026-12-27)

Phase 1 of the rollout is devices only. One switch, `loadout_settings/general.trackWire` (Office, Settings, "Track wire and cable boxes"), hides wire everywhere. Missing or false is off, so it takes effect on publish. No rules change: admins and managers already write settings/general.

- Wire is a product with unit `ft`, its containers, and job lines where `lineIsFt` is true. Patch cables, connectors and splitters are unit each and stay.
- Helpers, in one block above "on-hand": `wireOn`, `wireKnown`, `isWire`, `wireHidden`, `shownProducts`, `shownBoxes`, `lineTracked`, `jobLines`, `jobWireLines`, `wireOnlyJob`, `mvHidden`, `shownMvs`. Screens read these. Data checks read the raw maps on purpose: duplicate UPC and box label, location rename and archive, export, backups.
- What a job stores never depends on the switch. `storedSummary` and the stored status count every line, as 0.28.0 does, and add `summary.tracked` (the same counts without wire) when the job has wire. The screens work out their own status and counts from `jobLines`. So `jobFix` on two versions, or on two devices with different views of the setting, agrees and writes once at most.
- Settings not loaded yet reads as hidden on screen. Closing a job that has wire on it waits until they have loaded.
- Scans: `wireHit` answers for a box label, box QR, wire product QR, UPC or model with "Wire is not tracked in Loadout yet" and no actions.
- Purchase orders and receiving are unchanged for wire lines already on a PO. "Request what is short" and "to order" skip wire.
- Import: a wire tab defaults to Skip, with a line saying why, and is not read whatever was picked for it.
- To know: the stored status of an open job with wire can trail what the screens show (Delivered on screen, Staged in the database) until the job is closed. Exports carry the stored one.
- To know: the owner's comic, flow chart and training deck still show wire.
- To turn wire on: tick the setting. Demo: `&wire=1`.

### 38.11 New-employee review fixes (built as Loadout 0.29.1, 2026-12-27)

- `resolveCode` tries `shortId` after UPC, model, box, serial and MAC, and before part of a name. More than one match returns kind `units`, a list to pick from. The scan fields inside sheets are unchanged: they still take a label, UPC or model.
- `techHomeHTML` prints the doors first, then Out with me.
- `sheetsOnNav` runs on `hashchange` only, so a move the app makes itself (`go`, which uses replaceState) is unaffected. It closes from the top down and stops at a sheet with an OK button that was used (`_used`: typed, picked, pressed or scanned).
- `closeUnpulled` lists needed minus the larger of staged and gone out, for tracked lines only. It never blocks closing.
- Still open from the review: shorter Shelf rows on a phone.

### 38.12 The Shelf screen is called Inventory (built as Loadout 0.30.0, 2026-12-28)

- Owner: "calling it shelf is not a good name for an inventory system in the long run". The word came with the 0.8.0 tab bar (18.3) and also named a real shelf.
- The screen is Inventory everywhere a person reads it. "Shelf" is kept for a physical location only. Older sections of this plan still say Shelf for the screen.
- The address (`#shelf`, `#shelf/p/...`), `data-go="stock"` and the code names are unchanged, so printed labels, bookmarks and open links work.
- The comic, flow chart and training deck still say Shelf (parked).

### 38.13 Filter panel at the left on a desktop (built as Loadout 0.30.0, 2026-12-28)

Owner: "I also want that collapsable filter to the left like we have on other sites for desktop to make it easier to browse the inventory on desktop". The pattern is Backup Audits' panel (0.16.0) in Loadout's own colors.

- Where: All, Low and Consumables only. Locations and Out with people have no panel. The page's title, tabs and search stay in the card at the right.
- Width: `FPQ`, 1120 px. The panel (260), its gap (16), the page and card padding (98) and a 17 px scrollbar leave the table 729 px there, and a table turns into cards under 720. Below it the 21.1 row and the phone sheet are unchanged. The script draws the panel or the row, never both. An open Filter sheet closes when the window crosses the width, because the dropdowns it copies are gone.
- `#app.inv` raises the page's 1280 px limit to 1556 (panel plus gap) while the panel or its bar is on, so on a big screen the table is as wide as it was.
- `S.sf` holds a list per filter: any value in a group matches, groups combine with AND. `sfNew()` empties it. Counts come from `sfOptions` as before, each group counted under the other groups. A value that would give 0 is left out unless it is ticked.
- Types follow the categories (`sfTick`): with any category ticked, a ticked type stays while a product in one of them has it. In a dropdown, a new category still clears Type.
- A dropdown takes one value. With several ticked it opens on an extra entry that names them (or "3 picked"); leaving it alone changes nothing, and picking another value replaces them. The Filter button counts every value.
- A redraw keeps the focused checkbox, the panel's scroll, folded groups and the text in a group's search box. Hide, Show and folding change the page in place, with no redraw. Hide moves focus to the bar, Show moves it to Hide. After a tick a screen reader hears the new count (`#fpLive`).
- Stored on the device: hidden, and which groups are folded, under `loadout.invPanel` (`loadout.invPanel.demo` in the demo). Ticks are never stored.
- `sfTidy` takes a tick off when its location is archived, or when only wire has that value and Track wire is off.
- A group lists its first 12 values and every ticked one until Show all; over 8 it has a search box.

### 38.14 Select all and None on each filter group (built as Loadout 0.31.0, 2026-12-28)

Owner: "we may need a select all for each section and deselect none or something".

- Two text buttons beside the group's name (`sfPick`). Each shows only while it has something to do, and both go while the group is folded. They act on every value, the ones behind Show all too, or on what the group's search box found. Focus moves to the other button when the pressed one goes.
- A product with no type, brand or (live) location has the value `n:` ("No brand"), last in the list. All ticked therefore gives every product. The dropdowns have it too.
- Over three ticked in a group, one chip reads "Type: 11 picked"; its remove control clears the group.
- Types still follow the categories (`sfFitTypes`, shared with a single tick).

### 38.15 Shorter names on Home (built as Loadout 0.32.0, 2026-12-31)

The six doors had long names people had to read to tell apart. The owner approved short ones, with the from-to line kept under each.

- Names: Pick up, Deliver, Return, Pull, Receive, Audit. `DOORS[k].label` is the one source: the door, its screen's heading, the crumb one level in, and the row in Who sees what. Sections above this one use the old names.
- Action buttons keep theirs (Confirm delivery, Pull for job, Check out). Bring back stays apart from Return: it is for goods that never got delivered.
- `DOOR_GROUPS`: Field (Pick up, Deliver, Return), then Warehouse (Pull, Receive, Audit). Field is first because Pick up and Deliver are used most. `HOME_DOORS` is the two joined, so Who sees what has the same order. `doorsHTML` draws the headings only when both groups have a door left.
- From 900 px a group has as many columns as it has doors (three, two or one), so no tile sits alone at part width. Below that it is one column, with tighter padding and gaps that pay for the two headings.
- The storyboard's text has the new names. Its comic, chart and phone sketches, and the training deck, still have the old ones (parked).

## 39. App switcher (owner, 2026-12-09; built as Maps 0.21.0, Access Portal 0.6.0, CRM 0.4.0, Backup Audits 0.14.0)

The owner wants to jump between the apps on the work sign-in from the mark at the top left of each app. Brief and mock: `future/loadout-switcher/build-brief.md`, `index.html` (mock 0.3.0) and `compare.html` preset 9. Loadout itself gets it in a later release (39.6).

### 39.1 How it opens and closes
- Right-click the mark with a mouse; press and hold it about 500 ms on a touch screen (a bar fills under the mark while holding; moving more than 10 px cancels); ArrowDown, ContextMenu or Shift+F10 while the mark has focus. A plain click or tap does what it did before (Maps: All clients; Access: back to the top; CRM and Backup Audits: nothing, and their marks get `tabindex="0"` and `role="button"` so the keyboard can reach them, where Enter and Space also open the list).
- Closes with Esc (focus back to the mark), a click or tap outside, or choosing a row. Opened from the keyboard, focus goes to the first row and the arrows, Home and End move through the rows; opened by mouse or touch, focus goes to the list itself.
- No iOS text selection or link long-press menu: the mark gets `user-select:none`, `-webkit-touch-callout:none`, and its `contextmenu`, `selectstart` and `dragstart` are cancelled.
- With reduced motion the list appears at once with no slide or fade (the owner's PC asks for reduced motion).
- Only after sign-in: each app calls `Switcher.init` once it has decided the person may use it, never on the sign-in, refused or checking screens; it closes when those screens come back.

### 39.2 Look (compare.html preset 9)
- One row per app: its own line mark and a bold name at one size (26 px icon, 19 px name), no sub-text, no arrows, no company line. Loadout, Maps, CRM and Access in blue #1e6fd9; Backup Audits teal #1f9d8f and Watchtower teal #0a6b6b (the colours their own pages use). The marks are copied from each app's own page; Backup Audits uses the shield and tick from its tile as lines, Watchtower the line tower from the mock.
- Rows are at least 52 px tall. The list is 340 px wide, or the screen less 16 px at 375 and 320 wide, under the header at the mark's left. Site headers are otherwise unchanged.
- The current app's row is tinted with a thin bar in its colour, `aria-current="page"`, and is not a link.
- 2026-12-28 (owner): Canned Replies, SOPs and LinkLock (`small: true` in `APPS`) sit in one row of icons at the very bottom, after Access, under a thin line. Pointing at an icon, or reaching it with the keyboard, slides it left and shows its name beside it. Each icon has a slot as wide as its own name, so the other two never move (owner wanted B with the easy reading of D; that is F in `future/loadout-switcher/icon-row-options.html`). The three names fill the row: a fourth small app needs a second row or a wider list. Left and Right also move along this row. A screen without hover shows the names under the icons. The slide stays on with reduced motion, because the owner asked for it and their PC has that setting on.
- 2026-12-28 (owner): the list opens 4 px under the mark itself. It used the bottom of the page's `<header>`, which on SOPs and Canned Replies also holds the page title, and on a phone the wrapped buttons of CRM, LinkLock, Access and Backup Audits. Checks: `future/loadout-switcher/minirow-check.js` and `place-check.js`.

### 39.3 Who sees what
- Rows in order: Loadout (key `inventory`), Maps (`maps`), CRM (`crm`), Backup Audits (`backups`), Watchtower (no key: open to every signed-in staff member until it gets a switch on the Access page), Access (admins only; not drawn at all for anyone else).
- A row is open when: the person is an admin; else (paused: nothing; wall board account: Loadout only; Maps only for the Maps roles) their own switch `loadout_users/{uid}.apps[key]` if set; else `loadout_settings/gate[key]`; a missing gate key is OFF for CRM and Backup Audits (def: false on the Access page) and ON for the rest. This is `Switcher.canOpenFrom(role, entry, gate)`, the same test as the Access page's `cellState`.
- A row that is not open is greyed, `aria-disabled="true"`, not focusable, and has no `href`: its address is not in the page's markup for that person. (The addresses are still in `/switcher.js` itself, as Maps' own source already carries `/access/`; the rules, not the list, keep people out.)
- The switcher reads nothing from Firestore. Each app hands over what it already watches, asked fresh every time the list opens, so a switch flipped on the Access page shows the next time it opens:
  - Maps: `isAdmin: S.role === "admin"`, `canOpen: Switcher.canOpenFrom(S.role, S.meDoc, S.gate)`.
  - Access Portal: only admins get past its check, so `isAdmin: true` and every row opens.
  - CRM: `st.role`, plus `st.meDoc` (new: the roster entry it already listens to) and `st.gate`.
  - Backup Audits: `roleOf(ACC.me)` (the owner counts as admin), `ACC.me`, `ACC.gate`.

### 39.4 One shared file
- `devriz/switcher.js` (site root, served as `/switcher.js`) holds the list of apps, their marks and colours, the panel, its CSS (added as one `<style id="sw-style">`) and the open and close handling. Each app loads it with `<script src="/switcher.js" defer>` just before its module script and calls `Switcher.init({ current, mark, isAdmin, canOpen, demo })`. Every call is guarded with `if (window.Switcher)`, so an app still works if the file fails to load.
- Adding an app later: one entry in `APPS` in `switcher.js` (key, name, address, colour, mark, `defOff` if it starts off), plus the `init` call in the new app.
- No page here has a Content-Security-Policy, so nothing blocks the file. Maps is inside Loadout's service worker scope; `sw.js` serves same-origin files network first and keeps a copy, so `/switcher.js` comes fresh from the network when online and from that copy offline once it has been fetched. `sw.js` was not changed.
- Demo (`?demo=1`): the switcher shows, and links to Loadout, Maps, CRM and Access keep `?demo=1`. Maps `&role=tech` (or any role) and `&gate=crm:on`, CRM `&role=admin`, Access is always the demo admin. Backup Audits has no demo mode.

### 39.5 Tests
- `future/loadout-switcher/switcher.spec.js` (Playwright, one headless Chromium, a local static server): open by right-click, hold and keyboard; close by Esc and outside; greyed rows have no href; Access row absent for a non-admin; current row; screenshots at 375, 320 and desktop. Backup Audits is checked with the Firebase modules replaced by small fakes in the test.

### 39.6 Loadout (built as 0.28.0, 2026-12-22)
- Loadout hosts the list on `#brandHome`. `Switcher.init` runs in `startApp(user)`, after the gate check and after the wall board has returned, so the board never gets it. `Switcher.close()` runs in `showGateWall` and `stopApp`. `/switcher.js` is in the `sw.js` shell list, so it opens offline. Check: `future/loadout-switcher/loadout-check.js`.

### 39.7 Watchtower (2026-12-28, Watchtower 0.14.197)
- Watchtower was in the list but did not show it. It now hosts it on `#brandHome`, after sign-in and never on the TV wall (`?wall=1`); leaving the wall starts it.
- Watchtower is on its own site, so it loads `https://devriz.umbrellaautomation.com/switcher.js`. `switcher.js` notes the site it was loaded from (`document.currentScript`) and puts it in front of the rows' addresses when the page is on another site. On this site the addresses are unchanged.
- The page fetches the file from its script after sign-in instead of with a `defer` tag, because a slow deferred file would hold up Watchtower's own start.
- Watchtower does not watch the roster, so it reads the person's `loadout_users` entry and `loadout_settings/gate` once at sign-in. A switch flipped on the Access page shows there after a reload. If the defaults cannot be read, rows without the person's own switch are grey.
- On another site only, the list also gets dark colours for `html[data-theme="dark"]`, and it allows for Watchtower's text size setting (a CSS zoom on body).
- Push devriz before Watchtower: an older `switcher.js` would give rows that point at Watchtower's own site.
- `sw.js` is unchanged: Loadout asks the network first for `/switcher.js`.

