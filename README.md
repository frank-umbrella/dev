# devriz.umbrellaautomation.com

Internal tools for the shop, served by GitHub Pages at
`https://devriz.umbrellaautomation.com/`. The root returns a real 404 on
purpose; each tool lives in its own folder and is reached by its address.

| Folder  | What it is |
| ------- | --- |
| `client/` | The client page, at `/client/`, with the four client tools under it: `/client/logmein/`, `/client/proofpoint/`, `/client/phish/` and `/client/mfa/`. It carries its own copy of `hub.css` and the favicon and never mentions `/work/`, so clients do not learn the staff address. Moved here from `frank-umbrella.github.io/work` on 2026-12-18; the old addresses redirect. |
| `work/` | The staff bench, at `/work/bench/` (unlisted, no sign-in, not linked from the client page). PC Scripts sits under it at `/work/bench/scripts/`. `/work/` itself returns a 404 on purpose. The other folders here only hold tile thumbnails for staff tools that have not moved yet. |
| `lmi/`  | The client-facing LogMeIn Installer landing page. Mirror of `client/logmein/` in this repo so clients can be sent the shorter `/lmi` address. Re-sync with `sync-from-work.ps1` when the source changes. |
| `loadout/` | Loadout, the office inventory and pick-ticket app (moved here from `work/loadout` on 2026-11-05; the old address redirects) |
| `linklock/` | LinkLock, one-time encrypted password sharing, at `/linklock/`. Moved here from `frank-umbrella.github.io/work/linklock` on 2026-12-18; the old address redirects and keeps the secret key in the link. It is opened by people outside the company, which is why it sits at the top level and never mentions `/work/` or the bench. Staff sign in at `/linklock/dash/` (unlisted, noindex, switched on per person in the Access Portal) to make links and see whether each one was opened. |
| `spftoolkit/` | SPF Toolkit, which builds, looks up and checks SPF records, at `/spftoolkit/`. Moved here from `frank-umbrella.github.io/work/spf` on 2026-12-18; the old address redirects. |
| `domainaudit/` | Domain Audit, a bulk SPF, DKIM and DMARC check for a list of domains, at `/domainaudit/`. Moved here from `frank-umbrella.github.io/work/domainaudit` on 2026-12-18; the old address redirects. |
| `mailview/` | Mail Viewer, which opens .eml and .msg files safely in the browser, at `/mailview/`. Moved here from `frank-umbrella.github.io/work/mailview` on 2026-12-18; the old address still serves the old copy for now. |
| `switcher.js` | The app switcher shared by the apps here (Maps, Access, CRM, Backup Audits, LinkLock so far): right-click or hold an app's mark to jump to another app. The list of apps lives only in this file, so a new app is one entry there. Loadout PLAN section 39. |

The root still returns a real 404 on purpose; the staff tools not yet moved still live at `frank-umbrella.github.io/work`, and the bench links to them there.

## Thumbnails

Every tool's og-image comes from `tools/build_thumbs.py`. These cards are link-preview images only (what chat apps and email show for a shared link); the hub tiles on the client page and the bench no longer show them. The tiles draw the same disc and mark inline, beside the tool's name. All cards share one template: a solid blue disc with the tool's own mark, UMBRELLA AUTOMATION over the tool name, the disc at the same height on every card, and all text on one left edge. To add a card, add one entry to the CARDS table in that script, then run it with `--install` and the `--map` options described at the top of the file. A tool that still lives in the old work repo, or has a redirect stub there, keeps a copy of its card there too.

## Hub changelog

The client page (`client/`) and the staff bench (`work/bench/`) carry their own version numbers.

- **Client page 0.11.0, bench 0.11.0 (2026-12-18).** The tiles no longer show the wide thumbnail picture. It repeated the name and description printed right under it, and its icon and words never quite lined up. Each tile now shows the tool's icon beside its name, with the description below. The thumbnails still appear when a link is shared in chat or email.

## LinkLock changelog

LinkLock (`linklock/`) and its worker (`linklock/worker/`) carry their own version numbers.

- **LinkLock 0.3.0, linklock-worker 0.2.0.** Staff can now see whether a link they sent was opened. A new staff page at `/linklock/dash/` takes the same work Google sign-in as the CRM, and an admin switches it on per person in the Access Portal. Links made there are listed with their status (unopened, viewed, expired or deleted) and an optional label that only the sender and the admins can see. An unopened link can be deleted, and the person who opens it is told the sender withdrew it. The server now keeps a log of staff sign-ins and of links made, opened, deleted and expired, with the IP address of whoever opened a staff link, for one year. The public page works as before: a link made there without signing in records nothing about anyone. The encryption code now lives in one shared file for both pages. The public page gained a quiet Staff sign-in link in its footer.

- **LinkLock 0.2.0, linklock-worker 0.1.0.** A small server now stores the encrypted text and deletes it in the same step that hands it over, so a second person can never open a link. Before this, the recipient's browser did the deleting, and nothing stopped a link being read without being burned. The server never receives the key (it stays in the link after the `#`) and keeps nothing about the visitor. Recipients now get separate messages for a link that was already opened, one that expired, and one that is not valid. Links made before this release keep working until they expire.
