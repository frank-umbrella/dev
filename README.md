# devriz.umbrellaautomation.com

Internal tools for the shop, served by GitHub Pages at
`https://devriz.umbrellaautomation.com/`. The root returns a real 404 on
purpose; each tool lives in its own folder and is reached by its address.

| Folder  | What it is |
| ------- | --- |
| `client/` | The client page, at `/client/`, with the four client tools under it: `/client/logmein/`, `/client/proofpoint/`, `/client/phish/` and `/client/mfa/`. It carries its own copy of `hub.css` and the favicon and never mentions `/work/`, so clients do not learn the staff address. Moved here from `frank-umbrella.github.io/work` on 2026-12-18; the old addresses redirect. |
| `work/` | The staff bench, at `/work/bench/` (unlisted, no sign-in, not linked from the client page). PC Scripts sits under it at `/work/bench/scripts/`. `/work/` itself returns a 404 on purpose. The other folders here only hold tile thumbnails for staff tools that have not moved yet. |
| `work/bench/canned/` | Canned Replies, ready-to-send replies for common ticket questions, at `/work/bench/canned/` (with its step-by-step guide page beside it). Staff sign-in plus an Access Portal switch (key `canned`) that is off by default. The text is not in this repo: it lives in Firestore `bench_docs` (project watchtower-6fbe1), is edited in the private bench-docs folder, and is published with that folder's script. The page here is an empty shell that fetches the text after an allowed sign-in. Moved here from `frank-umbrella.github.io/work/canned` on 2026-12-18; the old addresses redirect. |
| `work/bench/sop/` | SOPs, the numbered standard operating procedures with PDF download, at `/work/bench/sop/` (library) and one page per SOP beside it. Gated, stored and published the same way as Canned Replies (Access key `sop`, off by default). Moved here from `frank-umbrella.github.io/work/sop` on 2026-12-18; the old addresses redirect. |
| `work/bench/gate.js` | The shared sign-in gate for those two tools (with `gate.css`): Google sign-in on the company domain, the Access switch check (live, so a switch turned off removes the text at once), the roster entry for first-time sign-ins, and the fetch from `bench_docs`. The Firestore rules (`benchAppOpen` in `watchtower/firestore.rules` in the work repo) refuse the text to everyone else. |
| `lmi/`  | The client-facing LogMeIn Installer landing page. Mirror of `client/logmein/` in this repo so clients can be sent the shorter `/lmi` address. Re-sync with `sync-from-work.ps1` when the source changes. |
| `loadout/` | Loadout, the office inventory and pick-ticket app (moved here from `work/loadout` on 2026-11-05; the old address redirects) |
| `linklock/` | LinkLock, one-time encrypted password sharing, at `/linklock/`. Moved here from `frank-umbrella.github.io/work/linklock` on 2026-12-18; the old address redirects and keeps the secret key in the link. It is opened by people outside the company, which is why it sits at the top level and never mentions `/work/` or the bench. Staff sign in at `/linklock/dash/` (unlisted, noindex, switched on per person in the Access Portal) to make links and see whether each one was opened. |
| `spftoolkit/` | SPF Toolkit, which builds, looks up and checks SPF records, at `/spftoolkit/`. Moved here from `frank-umbrella.github.io/work/spf` on 2026-12-18; the old address redirects. |
| `domainaudit/` | Domain Audit, a bulk SPF, DKIM and DMARC check for a list of domains, at `/domainaudit/`. Moved here from `frank-umbrella.github.io/work/domainaudit` on 2026-12-18; the old address redirects. |
| `mailview/` | Mail Viewer, which opens .eml and .msg files safely in the browser, at `/mailview/`. Moved here from `frank-umbrella.github.io/work/mailview` on 2026-12-18; the old address still serves the old copy for now. |
| `switcher.js` | The app switcher shared by the apps here (Maps, Access, CRM, Backup Audits, Canned Replies, SOPs, LinkLock so far): right-click or hold an app's mark to jump to another app. The list of apps lives only in this file, so a new app is one entry there. Loadout PLAN section 39. |

The root still returns a real 404 on purpose; the staff tools not yet moved still live at `frank-umbrella.github.io/work`, and the bench links to them there.

## Thumbnails

Every tool's og-image comes from `tools/build_thumbs.py`. These cards are link-preview images only (what chat apps and email show for a shared link); the hub tiles on the client page and the bench no longer show them. The tiles draw the same disc and mark inline, beside the tool's name. All cards share one template: a solid blue disc with the tool's own mark, UMBRELLA AUTOMATION over the tool name, the disc at the same height on every card, and all text on one left edge. To add a card, add one entry to the CARDS table in that script, then run it with `--install` and the `--map` options described at the top of the file. A tool that still lives in the old work repo, or has a redirect stub there, keeps a copy of its card there too.

## Hub changelog

The client page (`client/`) and the staff bench (`work/bench/`) carry their own version numbers.

- **Bench 0.11.1 (2026-12-18).** Canned Replies and SOPs now open from the bench itself and ask for a staff sign-in. Their text used to sit in a public page that anyone with the address could read; it is now sent only to signed-in staff whose access is switched on.
- **Client page 0.11.0, bench 0.11.0 (2026-12-18).** The tiles no longer show the wide thumbnail picture. It repeated the name and description printed right under it, and its icon and words never quite lined up. Each tile now shows the tool's icon beside its name, with the description below. The thumbnails still appear when a link is shared in chat or email.

## LinkLock changelog

LinkLock (`linklock/`) and its worker (`linklock/worker/`) carry their own version numbers.

- **App switcher.** Choosing an app now opens it in a new tab. It used to replace
  the page you were on, which could lose something you were in the middle of.
  Canned Replies, SOPs and LinkLock now share one row of icons at the bottom, so
  the list is shorter and the main apps stand out. Point at an icon and its name
  slides out beside it; on a phone the name sits under the icon. LinkLock shows
  its newest mark, the lock with a link in it. The list also opens right under the
  logo on every page. On SOPs and Canned Replies it used to open far below it.
- **LinkLock 0.3.2, linklock-worker 0.3.0.** Staff asked for the extra choices that password.link offers, so the staff page now has More options under the label. Each one keeps the rule that the server can never read the secret. A message to the recipient shows before they click Reveal, such as "Wi-Fi password for the front desk. Call me if it fails." It is encrypted with the same key as the password, so the server cannot read it either. Number of views lets a link be opened up to 10 times before the password is erased; the list shows how far along it is, like "Opened 2 of 5". A passphrase makes the recipient type a word you send them another way. The passphrase never leaves the browser: the password is locked with both the link and the passphrase, so the link alone cannot open it, and the server keeps only a check value. Five wrong tries lock the link for good and erase the password. The page checks that the message does not contain the password, and that neither the label nor the message gives away the passphrase. Links made on the public page work as before: one view, no message, no passphrase. The recipient page now asks the server what a link needs before Reveal is clicked, without using up a view, so it can show the message, the passphrase box, or why a link no longer works straight away.

- **LinkLock 0.3.1.** The label on a staff link is stored as plain text so the list can show it, which means a label that repeats the password would undo the encryption. The staff page now refuses a label that contains the password or a password-looking part of it, and says so while you type. The check runs in the browser, because the server never sees the password and so cannot compare the two. Ordinary words are left alone: "Front desk Wi-Fi" is fine for a Wi-Fi password. The worker is unchanged.

- **LinkLock 0.3.0, linklock-worker 0.2.0.** Staff can now see whether a link they sent was opened. A new staff page at `/linklock/dash/` takes the same work Google sign-in as the CRM, and an admin switches it on per person in the Access Portal. Links made there are listed with their status (unopened, viewed, expired or deleted) and an optional label that only the sender and the admins can see. An unopened link can be deleted, and the person who opens it is told the sender withdrew it. The server now keeps a log of staff sign-ins and of links made, opened, deleted and expired, with the IP address of whoever opened a staff link, for one year. The public page works as before: a link made there without signing in records nothing about anyone. The encryption code now lives in one shared file for both pages. The public page gained a quiet Staff sign-in link in its footer.

- **LinkLock 0.2.0, linklock-worker 0.1.0.** A small server now stores the encrypted text and deletes it in the same step that hands it over, so a second person can never open a link. Before this, the recipient's browser did the deleting, and nothing stopped a link being read without being burned. The server never receives the key (it stays in the link after the `#`) and keeps nothing about the visitor. Recipients now get separate messages for a link that was already opened, one that expired, and one that is not valid. Links made before this release keep working until they expire.
