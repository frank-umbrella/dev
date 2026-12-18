# devriz.umbrellaautomation.com

Internal tools for the shop, served by GitHub Pages at
`https://devriz.umbrellaautomation.com/`. The root returns a real 404 on
purpose; each tool lives in its own folder and is reached by its address.

| Folder  | What it is |
| ------- | --- |
| `work/` | The company hub. The client page is at `/work/client/` and the staff bench at `/work/bench/` (unlisted, no sign-in, not linked from the client page). The four client tools live beside them: `/work/logmein/`, `/work/proofpoint/`, `/work/phish/` and `/work/mfa/`. PC Scripts, a staff tool, sits under the bench at `/work/bench/scripts/`. Moved here from `frank-umbrella.github.io/work` on 2026-12-18; the old addresses redirect. `/work/` itself forwards to the client page. |
| `lmi/`  | The client-facing LogMeIn Installer landing page. Mirror of `work/logmein/` in this repo so clients can be sent the shorter `/lmi` address. Re-sync with `sync-from-work.ps1` when the source changes. |
| `loadout/` | Loadout, the office inventory and pick-ticket app (moved here from `work/loadout` on 2026-11-05; the old address redirects) |
| `switcher.js` | The app switcher shared by the apps here (Maps, Access, CRM, Backup Audits so far): right-click or hold an app's mark to jump to another app. The list of apps lives only in this file, so a new app is one entry there. Loadout PLAN section 39. |

The root still returns a real 404 on purpose; the staff tools not yet moved still live at `frank-umbrella.github.io/work`, and the bench links to them there.
