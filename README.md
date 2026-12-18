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
| `linklock/` | LinkLock, one-time encrypted password sharing, at `/linklock/`. Moved here from `frank-umbrella.github.io/work/linklock` on 2026-12-18; the old address redirects and keeps the secret key in the link. It is opened by people outside the company, which is why it sits at the top level and never mentions `/work/` or the bench. |
| `spftoolkit/` | SPF Toolkit, which builds, looks up and checks SPF records, at `/spftoolkit/`. Moved here from `frank-umbrella.github.io/work/spf` on 2026-12-18; the old address redirects. |
| `domainaudit/` | Domain Audit, a bulk SPF, DKIM and DMARC check for a list of domains, at `/domainaudit/`. Moved here from `frank-umbrella.github.io/work/domainaudit` on 2026-12-18; the old address redirects. |
| `mailview/` | Mail Viewer, which opens .eml and .msg files safely in the browser, at `/mailview/`. Moved here from `frank-umbrella.github.io/work/mailview` on 2026-12-18; the old address still serves the old copy for now. |
| `switcher.js` | The app switcher shared by the apps here (Maps, Access, CRM, Backup Audits so far): right-click or hold an app's mark to jump to another app. The list of apps lives only in this file, so a new app is one entry there. Loadout PLAN section 39. |

The root still returns a real 404 on purpose; the staff tools not yet moved still live at `frank-umbrella.github.io/work`, and the bench links to them there.
