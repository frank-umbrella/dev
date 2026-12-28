"""Build the 1200x630 og-image thumbnails (link previews) for the
Umbrella internal tools, all from one template.

What it does: for every entry in CARDS it draws one card and writes an editable
og-image.svg (text as real text in Segoe UI) plus an og-image.png. The PNG is the
SVG's shapes rasterized with cairosvg, with the text drawn by PIL from the real
Segoe UI font files, so every measurement comes from the font itself.

Template rules:
  - 1200x630, background #F4F6F9, 6px #1E6FD9 rule along the bottom edge
    (userscripts get a 20px rounded #1E6FD9 frame instead).
  - Solid #1E6FD9 disc (136px) with the tool's own mark in white, centered at
    x=164, y=236 on EVERY card, so icons line up card to card. (The hub tiles
    no longer show these cards; they draw the disc inline from glyph_fit().)
  - To its right: UMBRELLA AUTOMATION (Segoe UI Semibold 22, #1E6FD9) over the
    name (Segoe UI Bold 84, shrinks to 64, then two lines); the disc is centered
    on that pair. Description (Regular 28, max 2 lines) and footer flow below.
  - Every text line's first ink pixel sits on one left edge (x=268); nothing
    passes x=1104.

Requires: Python 3, Pillow, numpy, cairosvg, and the Windows Segoe UI fonts
(C:/Windows/Fonts/segoeui.ttf, seguisb.ttf, segoeuib.ttf).

Preview (default; writes nothing into any repo):
  python tools/build_thumbs.py
      -> <temp>/umbrella-thumbs-preview/<slug>.png plus contact sheets
  python tools/build_thumbs.py --preview DIR --only linklock,crm

Install into the repos (explicit; dest paths in CARDS are repo-relative, "dev:"
for this repo and "work:" for the old frank-umbrella work repo):
  python tools/build_thumbs.py --install --map dev=PATH_TO_DEVRIZ --map work=PATH_TO_WORK
  python tools/build_thumbs.py --verify  --map dev=... --map work=...   # checks the installed PNGs

Install only replaces og-image files that already exist (it refuses to start a
new folder unless the card says new_ok). The canned and sop cards are flagged
"separate": a plain --install skips them; place them on their own with
  python tools/build_thumbs.py --install --only canned,sop --map ...
"""
import argparse
import io
import os
import re
import sys
import tempfile
from collections import Counter

import cairosvg
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------- template
W, H = 1200, 630
BG = "#F4F6F9"
BLUE = "#1E6FD9"
NAME_C = "#1A2233"
BODY_C = "#5B6675"
BEACON = "#A5C5F0"

FONT_DIR = "C:/Windows/Fonts"
F_REG = os.path.join(FONT_DIR, "segoeui.ttf")
F_SEMI = os.path.join(FONT_DIR, "seguisb.ttf")
F_BOLD = os.path.join(FONT_DIR, "segoeuib.ttf")
SVG_FONT = "'Segoe UI', Arial, sans-serif"

DISC_X = 96
DISC_D = 136
DISC_R = DISC_D / 2
DISC_CX = DISC_X + DISC_R
TEXT_X = DISC_X + DISC_D + 36          # 268
MAX_X = 1104
NAME_MAX_W = MAX_X - TEXT_X            # 836
DESC_MAX_W = min(880, MAX_X - TEXT_X)  # 836: 880 from x=268 would pass x=1104

CO_TEXT = "UMBRELLA AUTOMATION"
CO_SIZE = 22
CO_LS = 0.08 * CO_SIZE                 # letter-spacing 0.08em
CO_GAP = 13                            # company baseline to name ascender top; renders as a 14px clear ink gap
DISC_CY = 236                          # disc center y, the same on every card
EDGE_MIN = 60                          # company line top / footer from the top edge / bottom rule
NAME_FLOOR = 56                        # smallest name size allowed when a 2-line name must shrink
NAME_SIZES = list(range(84, 63, -2))   # 84, 82, ... 64
NAME_LH = 1.1
DESC_SIZE = 28
DESC_LH = 40
DESC_GAP = 64                          # name last baseline to desc first baseline
FOOT_SIZE = 24
FOOT_GAP = 56                          # desc last baseline to footer baseline
RULE_H = 6

GLYPH_BOX = 0.56 * DISC_D              # ~76 px visual size
GLYPH_STROKE = 7.5                     # final px for the dominant stroke

FOOT_WEB = "umbrellaautomation.com"
FOOT_US = "USERSCRIPT \u00b7 Tampermonkey"

# ---------------------------------------------------------------- glyphs
# Local-coordinate markup, white on the blue disc. mode "stroke" = line icon
# whose stroke widths are normalized so the dominant one ends at GLYPH_STROKE.
# mode "fill" = solid mark, scaled as drawn. size = visual box in px.
_S7 = 'stroke="#FFFFFF" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"'
_LU = 'fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"'


def _g(attrs, body):
    return '<g %s>%s</g>' % (attrs, body)


GLYPHS = {
    # real logos
    "client_tiles": dict(mode="fill", size=72, src="devriz/client/favicon.svg", svg=(
        '<rect x="17" y="17" width="13" height="13" rx="3" fill="#FFFFFF"/>'
        '<rect x="34" y="17" width="13" height="13" rx="3" fill="#FFFFFF" opacity="0.6"/>'
        '<rect x="17" y="34" width="13" height="13" rx="3" fill="#FFFFFF" opacity="0.6"/>'
        '<rect x="34" y="34" width="13" height="13" rx="3" fill="#FFFFFF"/>')),
    "linklock_padlock": dict(mode="fill", size=78, src="work/linklock/favicon.svg", svg=(
        '<g transform="translate(12 12.6) scale(1.25)">'
        '<path d="M11 14V9a5 5 0 0 1 10 0v5" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>'
        '<rect x="7" y="14" width="18" height="13" rx="2.5" fill="#FFFFFF"/>'
        '<g transform="translate(9.4 13.9) scale(0.55)" fill="none" stroke="#1E6FD9" stroke-width="3.5" '
        'stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>'
        '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></g></g>')),
    "watchtower_tower": dict(mode="fill", size=78, src="work/watchtower/favicon.svg", svg=(
        '<rect x="18" y="14" width="4" height="6" fill="#FFFFFF"/>'
        '<rect x="26" y="14" width="4" height="6" fill="#FFFFFF"/>'
        '<rect x="34" y="14" width="4" height="6" fill="#FFFFFF"/>'
        '<rect x="42" y="14" width="4" height="6" fill="#FFFFFF"/>'
        '<rect x="16" y="20" width="32" height="4" fill="#FFFFFF"/>'
        '<rect x="20" y="24" width="24" height="30" fill="#FFFFFF"/>'
        '<circle cx="32" cy="32" r="4" fill="' + BEACON + '"/>'
        '<rect x="24" y="38" width="3" height="8" fill="#1E6FD9"/>'
        '<rect x="37" y="38" width="3" height="8" fill="#1E6FD9"/>'
        '<path d="M28 54 L28 50 Q32 46 36 50 L36 54 Z" fill="#1E6FD9"/>')),
    # devriz/switcher.js APPS icons
    "sw_loadout": dict(mode="stroke", src="devriz/switcher.js APPS inventory", svg=(
        '<rect x="8" y="20" width="48" height="34" rx="6" fill="none" stroke="#FFFFFF" stroke-width="5"/>'
        '<path d="M24 20v-6a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v6" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>'
        '<path d="M8 35h48" stroke="#FFFFFF" stroke-width="4"/>'
        '<rect x="27" y="31" width="10" height="8" rx="2" fill="#FFFFFF"/>')),
    "sw_maps": dict(mode="stroke", src="devriz/switcher.js APPS maps", svg=(
        '<path fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linejoin="round" '
        'd="M6 12l12-5 12 5 12-5v29l-12 5-12-5-12 5z M18 7v29 M30 12v29"/>')),
    "sw_crm": dict(mode="stroke", src="devriz/switcher.js APPS crm", svg=_g(
        'fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round"',
        '<rect x="3" y="9" width="42" height="30" rx="5" stroke-width="3.5"/>'
        '<circle cx="16" cy="21" r="4.5" stroke-width="3.2"/>'
        '<path d="M8.5 33c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4" stroke-width="3.2"/>'
        '<path d="M28 19h10M28 25h10M28 31h6" stroke-width="3.2"/>')),
    "sw_backups": dict(mode="stroke", src="devriz/switcher.js APPS backups", svg=(
        '<path d="M16 6l8 3v6c0 5-3.4 8.6-8 11-4.6-2.4-8-6-8-11V9z" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>'
        '<path d="M12 16l3 3 5-6" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>')),
    "sw_access": dict(mode="stroke", src="devriz/switcher.js APPS access", svg=_g(
        'fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"',
        '<circle cx="7.5" cy="16.5" r="4.5"/><path d="M10.7 13.3 20 4M16.5 7.5l3 3M13.5 10.5l2 2"/>')),
    "lucide_user_plus": dict(mode="stroke", src="devriz/switcher.js APPS localusers", svg=_g(
        'fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"',
        '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>')),
    # glyphs kept from each tool's existing og-image.svg badge
    "og_branding": dict(mode="stroke", src="work/branding/og-image.svg", svg=(
        '<rect x="20" y="14" width="46" height="15" rx="5" %s/>'
        '<rect x="20" y="35" width="46" height="15" rx="5" %s/>'
        '<rect x="20" y="56" width="46" height="15" rx="5" %s/>' % (_S7, _S7, _S7))),
    "og_canned": dict(mode="stroke", src="work/canned/og-image.svg", svg=(
        '<rect x="10" y="14" width="64" height="42" rx="11" %s/>'
        '<path d="M26 56 L26 68 L38 56" %s/>'
        '<path d="M38 28 L28 36 L38 44" %s/>'
        '<path d="M28 36 H52 C58 36 58 42 58 48" %s/>' % (_S7, _S7, _S7, _S7))),
    "og_domainaudit": dict(mode="stroke", src="work/domainaudit/og-image.svg", svg=(
        '<path d="M14 22 H40" %s/><path d="M14 34 H44" %s/><path d="M14 46 H32" %s/>'
        '<circle cx="52" cy="50" r="13" %s/><path d="M61 59 L70 68" %s/>' % ((_S7,) * 5))),
    "og_incidents": dict(mode="stroke", src="work/incidents/og-image.svg", svg=(
        '<path d="M42 10 L66 19 V40 C66 57 55 66 42 72 C29 66 18 57 18 40 V19 Z" %s/>'
        '<path d="M42 28 V45" %s/><circle cx="42" cy="56" r="3.4" fill="#FFFFFF"/>' % (_S7, _S7))),
    "og_kipling": dict(mode="stroke", src="work/kipling/og-image.svg", svg=(
        '<path d="M20 56 L48 28" %s/><path d="M28 64 L56 36" %s/><path d="M48 28 L56 36" %s/>'
        '<path d="M44 32 L52 40" %s/><path d="M20 56 L15 69 L28 64" %s/>' % ((_S7,) * 5))),
    "og_logmein": dict(mode="stroke", src="work/logmein/og-image.svg", svg=(
        '<rect x="14" y="12" width="58" height="42" rx="6" %s/>'
        '<path d="M30 54 V66 M56 54 V66 M24 66 H62" %s/>'
        '<path d="M43 20 V38 M35 31 L43 39 L51 31" %s/>' % (_S7, _S7, _S7))),
    "og_mailview": dict(mode="stroke", src="work/mailview/og-image.svg", svg=_g(_LU,
        '<path d="M2 6 a2 2 0 0 1 2 -2 h16 a2 2 0 0 1 2 2 v12 a2 2 0 0 1 -2 2 H4 a2 2 0 0 1 -2 -2 z"/>'
        '<path d="m22 7 -8.97 5.7 a1.94 1.94 0 0 1 -2.06 0 L2 7"/>')),
    "og_mfa": dict(mode="stroke", src="work/mfa/og-image.svg", svg=_g(
        'stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"',
        '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 '
        '4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>')),
    "og_onboarding": dict(mode="stroke", src="work/onboarding/og-image.svg", svg=(
        '<rect x="20" y="16" width="44" height="54" rx="6" %s/>'
        '<rect x="32" y="9" width="20" height="12" rx="3" %s/>'
        '<path d="M42 34 V58" %s/><path d="M30 46 H54" %s/>' % ((_S7,) * 4))),
    "og_phish": dict(mode="stroke", src="work/phish/og-image.svg", svg=(
        '<circle cx="50" cy="14" r="5" %s/><path d="M50 19 V47" %s/>'
        '<path d="M50 47 C50 63 38 67 30 60 C24 55 26 46 34 46" %s/>'
        '<path d="M34 46 L39 53" %s/>' % ((_S7,) * 4))),
    "og_proofpoint": dict(mode="stroke", src="work/proofpoint/og-image.svg", svg=(
        '<rect x="8" y="14" width="52" height="38" rx="6" %s/>'
        '<path d="M10 19 L34 36 L58 19" %s/>'
        '<path d="M43 52 L54 64 L76 38" %s/>' % (_S7, _S7, _S7.replace('stroke-width="7"', 'stroke-width="8"')))),
    "og_scripts": dict(mode="stroke", src="work/scripts/og-image.svg", svg=(
        '<rect x="10" y="16" width="64" height="52" rx="7" %s/>'
        '<path d="M24 36 L36 46 L24 56" %s/><path d="M44 56 H58" %s/>' % (_S7, _S7, _S7))),
    "og_sop": dict(mode="stroke", src="work/sop/og-image.svg", svg=(
        '<path d="M22 10 H52 L64 22 V74 H22 Z" %s/><path d="M52 10 V22 H64" %s/>'
        '<path d="M30 32 H54" %s/><path d="M30 44 H54" %s/><path d="M30 56 H46" %s/>' % ((_S7,) * 5))),
    "og_spf": dict(mode="stroke", src="work/spf/og-image.svg", svg=(
        '<path d="M42 10 L66 19 V40 C66 57 55 66 42 72 C29 66 18 57 18 40 V19 Z" %s/>'
        '<path d="M30 40 L39 50 L56 30" %s/>' % (_S7, _S7))),
    "og_spicecloud": dict(mode="stroke", src="work/spicecloud-ads/og-image.svg", svg=_g(_LU,
        '<path d="M3 7h18v7H3z"/><path d="m4 20 16-16"/>')),
    "og_tack": dict(mode="stroke", src="work/tack/og-image.svg", svg=_g(_LU,
        '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 '
        '1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 '
        '0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>')),
    "og_ticketlink": dict(mode="stroke", src="work/ticketlink/og-image.svg", svg=_g(_LU,
        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>'
        '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>')),
    "og_unlink": dict(mode="stroke", src="work/unlink/og-image.svg", svg=_g(_LU,
        '<path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>'
        '<path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'
        '<path d="M8 2v3"/><path d="M2 8h3"/><path d="M16 19v3"/><path d="M19 16h3"/>')),
    # no og-image.svg today: drawn from the tool's own favicon / old PNG
    "fav_sundial": dict(mode="stroke", src="work/sundial/favicon.svg (clock, line version)", svg=(
        '<circle cx="32" cy="32" r="22" fill="none" stroke="#FFFFFF" stroke-width="4"/>'
        '<g stroke="#FFFFFF" stroke-width="4" stroke-linecap="round">'
        '<path d="M32 13 V18"/><path d="M51 32 H46"/><path d="M32 51 V46"/><path d="M13 32 H18"/></g>'
        '<g stroke="#FFFFFF" stroke-width="4" stroke-linecap="round">'
        '<path d="M32 32 L32 20"/><path d="M32 32 L41 38"/></g>'
        '<circle cx="32" cy="32" r="3" fill="#FFFFFF"/>')),
    "lucide_monitor": dict(mode="stroke", src="Lucide monitor (old PNG showed a monitor)", svg=_g(_LU,
        '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>')),
}

# ---------------------------------------------------------------- cards
# dests: "dev:<dir>" (devriz repo) or "work:<dir>" (old work repo), each holding an
# og-image.png today; install writes og-image.png and og-image.svg there.
# separate=True: skipped by a plain --install (placed on their own with --only).
# new_ok=True: the card may create its first og-image in a folder that has none.
CARDS = [
    dict(slug="client", name="Client Resources", desc="Guides and tools from your IT team.",
         kind="web", glyph="client_tiles", dests=["dev:client"]),
    dict(slug="logmein", name="LogMeIn Installer",
         desc="Download the Umbrella support helper, with screenshots and the run-as-admin flow.",
         kind="web", glyph="og_logmein", dests=["dev:client/logmein", "dev:lmi", "work:logmein"]),
    dict(slug="proofpoint", name="Proofpoint Email Guide",
         desc="Release a quarantined message and manage your safe-sender list.",
         kind="web", glyph="og_proofpoint", dests=["dev:client/proofpoint", "work:proofpoint"]),
    dict(slug="phish", name="Phishing Awareness",
         desc="Spot phishing emails, fake login pages, and fake 2FA prompts before they catch you.",
         kind="web", glyph="og_phish", dests=["dev:client/phish", "work:phish"]),
    dict(slug="mfa", name="Set Up MFA",
         desc="Protect your Microsoft 365 sign-in with a quick approval on your phone. "
              "About five minutes, one step at a time.",
         kind="web", glyph="og_mfa", dests=["dev:client/mfa", "work:mfa"]),
    dict(slug="computer-name", name="Find Your Computer Name",
         desc="A quick, illustrated guide for Windows & macOS users.",
         kind="web", glyph="lucide_monitor", dests=["work:computer-name"]),
    dict(slug="linklock", name="LinkLock",
         desc="Share a one-time password or secret over a self-destructing link.",
         kind="web", glyph="linklock_padlock", dests=["dev:linklock", "work:linklock"]),
    dict(slug="kipling", name="Kipling Site Editing",
         desc="Edit pages on the Kipling community site with WordPress and Elementor.",
         kind="web", glyph="og_kipling", dests=["dev:work/kipling", "work:kipling"]),
    dict(slug="onboarding", name="Onboarding",
         desc="New hire, rehire, termination, and position-change requests, fulfilled from a cross-client queue.",
         kind="web", glyph="og_onboarding", dests=["dev:work/onboarding", "work:onboarding"]),
    dict(slug="incidents", name="Incident Response",
         desc="Open, investigate, and resolve client security incidents with a timestamped audit trail.",
         kind="web", glyph="og_incidents", dests=["dev:work/incidents", "work:incidents"]),
    dict(slug="watchtower", name="Watchtower",
         desc="Daily phone-home from client PCs: IP, backups, AV state, and asset inventory.",
         kind="web", glyph="watchtower_tower", dests=["dev:work/watchtower", "work:watchtower"]),
    dict(slug="backups", name="Backup Audits",
         desc="Per-server backup audits: Veeam, Carbonite, WSB, drives, and recovery media.",
         kind="web", glyph="sw_backups", dests=["dev:backups", "dev:work/backups", "work:backups"]),
    dict(slug="loadout", name="Loadout", desc="Shelf counts, wire boxes, and who has which unit.",
         kind="web", glyph="sw_loadout", dests=["dev:loadout", "dev:work/loadout", "work:loadout"]),
    dict(slug="maps", name="Maps", desc="Floor-plan equipment mapping: racks, APs, and device pulls.",
         kind="web", glyph="sw_maps", dests=["dev:loadout/maps", "dev:work/maps", "work:maps"]),
    dict(slug="crm", name="CRM", desc="Every client's information, in one place.",
         kind="web", glyph="sw_crm", dests=["dev:crm"]),
    dict(slug="access", name="Access Portal", desc="Who can open each internal app, set in one place.",
         kind="web", glyph="sw_access", dests=["dev:access"], new_ok=True),
    dict(slug="spf", name="SPF Toolkit",
         desc="Look up, generate, and validate SPF records against the 10-lookup limit.",
         kind="web", glyph="og_spf", dests=["dev:spftoolkit", "work:spf"]),
    dict(slug="domainaudit", name="Domain Audit",
         desc="Bulk SPF, DKIM, and DMARC audit across a list of client domains.",
         kind="web", glyph="og_domainaudit", dests=["dev:domainaudit", "work:domainaudit"]),
    dict(slug="mailview", name="Mail Viewer",
         desc="Open .eml and .msg files without Outlook; check sender, headers, links, attachments.",
         kind="web", glyph="og_mailview", dests=["dev:mailview", "work:mailview"]),
    dict(slug="sop", name="Standard Operating Procedures",
         desc="Numbered, versioned procedures, each a branded downloadable PDF.",
         kind="web", glyph="og_sop", dests=["dev:work/sop", "work:sop"], separate=True),
    dict(slug="canned", name="Canned Replies",
         desc="Copy-paste client replies for common support situations.",
         kind="web", glyph="og_canned", dests=["dev:work/canned", "work:canned"], separate=True),
    dict(slug="localusers", name="Local Users",
         desc="Makes the PowerShell script that adds local accounts to a Windows PC.",
         kind="web", glyph="lucide_user_plus", dests=["dev:work/bench/localusers"], new_ok=True),
    dict(slug="scripts", name="PC Scripts",
         desc="Windows setup and maintenance scripts for new and existing client PCs.",
         kind="web", glyph="og_scripts", dests=["dev:work/bench/scripts", "work:scripts"]),
    dict(slug="branding", name="Brand Guidelines",
         desc="Logos, colors, typography, and usage rules for the Umbrella Automation brand.",
         kind="web", glyph="og_branding", dests=["dev:work/branding", "work:branding"]),
    dict(slug="sundial", name="Sundial",
         desc="Internal hours tracker. Restricted to @umbrellaautomation.com accounts.",
         kind="web", glyph="fav_sundial", dests=["work:sundial"]),
    dict(slug="ticketlink", name="Ticket Linker",
         desc="Finds ticket numbers in Gmail and Sheets and links them to Spiceworks.",
         kind="userscript", glyph="og_ticketlink", dests=["dev:work/ticketlink", "work:ticketlink"]),
    dict(slug="unlink", name="Unlink",
         desc="Removes links on a Google Sheets tab and keeps typed web addresses plain.",
         kind="userscript", glyph="og_unlink", dests=["dev:work/unlink", "work:unlink"]),
    dict(slug="tack", name="Tack",
         desc="Draggable, resizable sticky notes on top of any website, backed up to your Drive.",
         kind="userscript", glyph="og_tack", dests=["dev:work/tack", "work:tack"]),
    dict(slug="spicecloud-ads", name="Spiceworks No-Ads",
         desc="Hides the ad banners in the Spiceworks Cloud Helpdesk and widens the view.",
         kind="userscript", glyph="og_spicecloud", dests=["dev:work/spicecloud-ads", "work:spicecloud-ads"]),
]

# ---------------------------------------------------------------- fonts
_font_cache = {}


def font(path, size):
    key = (path, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(path, size)
    return _font_cache[key]


def text_w(path, size, s):
    return font(path, size).getlength(s)


def cap_h(path, size):
    return -font(path, size).getbbox("H", anchor="ls")[1]


def asc_h(path, size):
    """Height of the tallest lowercase ascenders (b d f h k l t), above the baseline."""
    return -font(path, size).getbbox("Hbdfhklt", anchor="ls")[1]


def wrap(path, size, text, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if text_w(path, size, t) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    if len(lines) == 2:
        # balance the two lines so no single word is left alone on the second
        best = None
        for i in range(1, len(words)):
            a, b = " ".join(words[:i]), " ".join(words[i:])
            wa, wb = text_w(path, size, a), text_w(path, size, b)
            if wa <= max_w and wb <= max_w and (best is None or max(wa, wb) < best[0]):
                best = (max(wa, wb), [a, b])
        if best:
            lines = best[1]
    return lines


def fit_name(name):
    for sz in NAME_SIZES:
        if text_w(F_BOLD, sz, name) <= NAME_MAX_W:
            return sz, [name]
    sz = NAME_SIZES[-1]
    words = name.split()
    best = None
    for i in range(1, len(words)):
        a, b = " ".join(words[:i]), " ".join(words[i:])
        m = max(text_w(F_BOLD, sz, a), text_w(F_BOLD, sz, b))
        if best is None or m < best[0]:
            best = (m, [a, b])
    if best is None or best[0] > NAME_MAX_W:
        raise SystemExit("name does not fit even on two lines at %dpx: %r" % (sz, name))
    return sz, best[1]


# ---------------------------------------------------------------- glyph fitting
_glyph_cache = {}


def _scaled_markup(g, s):
    """Markup with stroke widths changed so the dominant one renders at GLYPH_STROKE px."""
    svg = g["svg"]
    if g["mode"] != "stroke":
        return svg
    widths = [float(v) for v in re.findall(r'stroke-width="([0-9.]+)"', svg)]
    ref = Counter(widths).most_common(1)[0][0]
    f = (GLYPH_STROKE / s) / ref
    return re.sub(r'stroke-width="([0-9.]+)"',
                  lambda m: 'stroke-width="%.4f"' % (float(m.group(1)) * f), svg)


def _probe(g, s, t=300, size=900):
    doc = ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d">'
           '<g transform="translate(%d %d) scale(%.6f)">%s</g></svg>' % (size, size, t, t, s, _scaled_markup(g, s)))
    png = cairosvg.svg2png(bytestring=doc.encode("utf-8"), output_width=size, output_height=size)
    im = Image.open(io.BytesIO(png))
    bb = im.getchannel("A").getbbox()
    im.close()
    return bb


def glyph_fit(key):
    """Return (scale, local_cx, local_cy, markup) so the glyph's visual box is its target size."""
    if key in _glyph_cache:
        return _glyph_cache[key]
    g = GLYPHS[key]
    target = g.get("size", GLYPH_BOX)
    t = 300
    s = 1.0
    bb = _probe(g, s, t)
    for _ in range(5):
        s *= target / max(bb[2] - bb[0], bb[3] - bb[1])
        bb = _probe(g, s, t)
    cx = ((bb[0] + bb[2]) / 2.0 - t) / s
    cy = ((bb[1] + bb[3]) / 2.0 - t) / s
    res = (s, cx, cy, _scaled_markup(g, s), (bb[2] - bb[0], bb[3] - bb[1]))
    _glyph_cache[key] = res
    return res


# ---------------------------------------------------------------- layout
_lbear_cache = {}
INK_COVER = 64   # coverage (0-255) that counts as ink, for bearings and for the PNG checks


def lbear(path, size, text):
    """Left side bearing in px: first ink column of the rendered string, minus the pen x.

    PIL's getbbox reports the advance box (x0 = 0), not the ink, so the string is
    rendered on its own and measured."""
    key = (path, size, text)
    if key not in _lbear_cache:
        pen = 40
        im = Image.new("L", (pen + int(text_w(path, size, text)) + 80, size * 2), 0)
        ImageDraw.Draw(im).text((pen, size * 1.3), text, font=font(path, size), fill=255, anchor="ls")
        px = im.load()
        first = None
        for x in range(im.width):
            if any(px[x, y] >= INK_COVER for y in range(im.height)):
                first = x
                break
        im.close()
        _lbear_cache[key] = first - pen
    return _lbear_cache[key]


def _layout_at(card, size, name_lines, desc_lines):
    co_cap = cap_h(F_SEMI, CO_SIZE)
    name_asc = asc_h(F_BOLD, size)
    # relative coordinates, company baseline at 0 (company caps have no descenders)
    co_b = 0.0
    name_bs = [co_b + CO_GAP + name_asc]
    for _ in name_lines[1:]:
        name_bs.append(name_bs[-1] + NAME_LH * size)
    pair_top = co_b - co_cap
    pair_bot = name_bs[-1]
    disc_cy = (pair_top + pair_bot) / 2.0
    desc_bs = [name_bs[-1] + DESC_GAP + i * DESC_LH for i in range(len(desc_lines))]
    foot_b = desc_bs[-1] + FOOT_GAP
    dy = DISC_CY - disc_cy
    return dict(
        name_size=size, name_lines=name_lines, desc_lines=desc_lines,
        co_b=co_b + dy, name_bs=[b + dy for b in name_bs], desc_bs=[b + dy for b in desc_bs],
        foot_b=foot_b + dy, disc_cy=DISC_CY,
        foot=FOOT_US if card["kind"] == "userscript" else FOOT_WEB,
        co_top=pair_top + dy,
    )


def _fits_vertically(L):
    return L["co_top"] >= EDGE_MIN and L["foot_b"] <= H - RULE_H - EDGE_MIN


def layout(card):
    size, name_lines = fit_name(card["name"])
    desc_lines = wrap(F_REG, DESC_SIZE, card["desc"], DESC_MAX_W)
    if len(desc_lines) > 2:
        raise SystemExit("description runs to %d lines: %s" % (len(desc_lines), card["slug"]))
    L = _layout_at(card, size, name_lines, desc_lines)
    while not _fits_vertically(L) and len(name_lines) > 1 and size - 2 >= NAME_FLOOR:
        size -= 2
        L = _layout_at(card, size, name_lines, desc_lines)
    L["shrunk"] = size < NAME_SIZES[-1]
    return L


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_svg(card, L, with_text=True):
    s, lcx, lcy, markup, _ = glyph_fit(card["glyph"])
    tx = DISC_CX - s * lcx
    ty = L["disc_cy"] - s * lcy
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d">' % (W, H, W, H)]
    out.append('<rect width="%d" height="%d" fill="%s"/>' % (W, H, BG))
    if card["kind"] == "userscript":
        out.append('<rect x="16" y="16" width="1168" height="598" rx="22" fill="none" stroke="%s" stroke-width="20"/>' % BLUE)
    else:
        out.append('<rect x="0" y="%d" width="%d" height="%d" fill="%s"/>' % (H - RULE_H, W, RULE_H, BLUE))
    out.append('<circle cx="%.2f" cy="%.2f" r="%.2f" fill="%s"/>' % (DISC_CX, L["disc_cy"], DISC_R, BLUE))
    out.append('<g transform="translate(%.3f %.3f) scale(%.5f)">%s</g>' % (tx, ty, s, markup))
    if with_text:
        out.append('<text x="%d" y="%.2f" font-family="%s" font-size="%d" font-weight="600" fill="%s" '
                   'letter-spacing="%.2f">%s</text>' % (TEXT_X - lbear(F_SEMI, CO_SIZE, CO_TEXT), L["co_b"],
                                                       SVG_FONT, CO_SIZE, BLUE, CO_LS, CO_TEXT))
        for line, b in zip(L["name_lines"], L["name_bs"]):
            out.append('<text x="%d" y="%.2f" font-family="%s" font-size="%d" font-weight="700" fill="%s">%s</text>'
                       % (TEXT_X - lbear(F_BOLD, L["name_size"], line), b, SVG_FONT, L["name_size"], NAME_C, esc(line)))
        for line, b in zip(L["desc_lines"], L["desc_bs"]):
            out.append('<text x="%d" y="%.2f" font-family="%s" font-size="%d" font-weight="400" fill="%s">%s</text>'
                       % (TEXT_X - lbear(F_REG, DESC_SIZE, line), b, SVG_FONT, DESC_SIZE, BODY_C, esc(line)))
        foot = esc(L["foot"]).replace("\u00b7", "&#183;")
        out.append('<text x="%d" y="%.2f" font-family="%s" font-size="%d" font-weight="400" fill="%s">%s</text>'
                   % (TEXT_X - lbear(F_REG, FOOT_SIZE, L["foot"]), L["foot_b"], SVG_FONT, FOOT_SIZE, BLUE, foot))
    out.append("</svg>")
    return "\n".join(out) + "\n"


def build_png(card, L):
    shapes = build_svg(card, L, with_text=False)
    png = cairosvg.svg2png(bytestring=shapes.encode("utf-8"), output_width=W, output_height=H)
    im = Image.open(io.BytesIO(png)).convert("RGB")
    d = ImageDraw.Draw(im)
    # company line, letter-spaced, keeping the font's own kerning for each prefix
    f = font(F_SEMI, CO_SIZE)
    x0 = TEXT_X - lbear(F_SEMI, CO_SIZE, CO_TEXT)
    for i, ch in enumerate(CO_TEXT):
        x = x0 + f.getlength(CO_TEXT[:i]) + i * CO_LS
        d.text((x, L["co_b"]), ch, font=f, fill=BLUE, anchor="ls")
    for line, b in zip(L["name_lines"], L["name_bs"]):
        d.text((TEXT_X - lbear(F_BOLD, L["name_size"], line), b), line, font=font(F_BOLD, L["name_size"]),
               fill=NAME_C, anchor="ls")
    for line, b in zip(L["desc_lines"], L["desc_bs"]):
        d.text((TEXT_X - lbear(F_REG, DESC_SIZE, line), b), line, font=font(F_REG, DESC_SIZE),
               fill=BODY_C, anchor="ls")
    d.text((TEXT_X - lbear(F_REG, FOOT_SIZE, L["foot"]), L["foot_b"]), L["foot"], font=font(F_REG, FOOT_SIZE),
           fill=BLUE, anchor="ls")
    return im


def check(card, L):
    """Return a list of problems (empty when the card holds the spec)."""
    probs = []
    right = [TEXT_X + text_w(F_BOLD, L["name_size"], n) for n in L["name_lines"]]
    right += [TEXT_X + text_w(F_REG, DESC_SIZE, t) for t in L["desc_lines"]]
    right.append(TEXT_X + text_w(F_REG, FOOT_SIZE, L["foot"]))
    if max(right) > MAX_X + 0.01:
        probs.append("text runs to x=%.1f" % max(right))
    if not _fits_vertically(L):
        probs.append("company top %.1f / footer %.1f closer than %dpx to an edge"
                     % (L["co_top"], L["foot_b"], EDGE_MIN))
    if "\u2014" in card["name"] + card["desc"]:
        probs.append("em dash")
    return probs


def measure(im, L):
    """Measure the rendered PNG: disc center y, ink left x per text line, company-to-name gap."""
    import numpy as np
    a = np.asarray(im).astype(int)
    bg = np.array([int(BG[i:i + 2], 16) for i in (1, 3, 5)])
    blue = np.array([int(BLUE[i:i + 2], 16) for i in (1, 3, 5)])
    ink = np.abs(a - bg).sum(axis=2) > 90
    # disc extent: any non-background pixel in the disc's columns (glyph sits inside the disc)
    disc_cols = ink[:, DISC_X:DISC_X + DISC_D]
    rows = np.where(disc_cols.any(axis=1))[0]
    rows = rows[(rows > 30) & (rows < H - 30)]
    disc_cy = (rows.min() + rows.max() + 1) / 2.0
    x_lo = TEXT_X - 30

    diff = np.abs(a - bg).sum(axis=2)

    def rgb(c):
        return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)])

    def left(b, size, color):
        # cap-height band of this line only (no ascenders/descenders from neighbours);
        # ink = coverage of this line's own color at or above INK_COVER, as lbear measures it
        full = np.abs(rgb(color) - bg).sum()
        top, bot = int(round(b - 0.68 * size)), int(round(b)) - 1
        band = (diff[top:bot + 1, x_lo:MAX_X + 40] * 255.0 / full) >= INK_COVER - 0.5
        cols = np.where(band.any(axis=0))[0]
        return int(cols.min()) + x_lo

    lefts = [("co", left(L["co_b"], CO_SIZE, BLUE))]
    lefts += [("name%d" % (i + 1), left(b, L["name_size"], NAME_C)) for i, b in enumerate(L["name_bs"])]
    lefts += [("desc%d" % (i + 1), left(b, DESC_SIZE, BODY_C)) for i, b in enumerate(L["desc_bs"])]
    lefts.append(("foot", left(L["foot_b"], FOOT_SIZE, BLUE)))

    def right(b, size, color):
        full = np.abs(rgb(color) - bg).sum()
        top, bot = int(round(b - 0.75 * size)), int(round(b + 0.22 * size))
        band = (diff[top:bot + 1, x_lo:MAX_X + 40] * 255.0 / full) >= INK_COVER - 0.5
        cols = np.where(band.any(axis=0))[0]
        return int(cols.max()) + x_lo

    rights = [right(b, L["name_size"], NAME_C) for b in L["name_bs"]]
    rights += [right(b, DESC_SIZE, BODY_C) for b in L["desc_bs"]]
    rights.append(right(L["foot_b"], FOOT_SIZE, BLUE))
    rights.append(right(L["co_b"], CO_SIZE, BLUE))
    cols = slice(x_lo, MAX_X + 40)
    cb = int(L["co_b"])
    co_rows = np.where(ink[cb - 30:cb + 1, cols].any(axis=1))[0]
    co_bot = cb - 30 + co_rows.max()
    co_top = cb - 30 + co_rows.min()
    nm_rows = np.where(ink[co_bot + 1:int(L["name_bs"][0]), cols].any(axis=1))[0]
    nm_top = co_bot + 1 + nm_rows.min()
    return dict(disc_cy=disc_cy, lefts=lefts, gap=nm_top - co_bot - 1, co_top=co_top, right=max(rights))


# ---------------------------------------------------------------- sheets
def contact_sheets(cards, prev_dir, out_dir):
    cw, ch, gap, lab = 600, 315, 24, 34
    per, cols = 12, 3
    paths = []
    lf = font(F_SEMI, 20)
    for n in range(0, len(cards), per):
        chunk = cards[n:n + per]
        rows = (len(chunk) + cols - 1) // cols
        sw = cols * cw + (cols + 1) * gap
        sh = rows * (ch + lab) + (rows + 1) * gap
        sheet = Image.new("RGB", (sw, sh), "#D9DEE5")
        d = ImageDraw.Draw(sheet)
        for i, c in enumerate(chunk):
            x = gap + (i % cols) * (cw + gap)
            y = gap + (i // cols) * (ch + lab + gap)
            d.text((x, y + 24), c["slug"], font=lf, fill="#1A2233", anchor="ls")
            im = Image.open(os.path.join(prev_dir, c["slug"] + ".png"))
            sheet.paste(im.resize((cw, ch), Image.LANCZOS), (x, y + lab))
            im.close()
        p = os.path.join(out_dir, "sheet%d.png" % (n // per + 1))
        sheet.save(p, optimize=True)
        sheet.close()
        paths.append(p)
    return paths


def png_problems(im, L):
    """Checks on a rendered or installed PNG. Returns (measurements, problems)."""
    probs = []
    if im.size != (W, H):
        return None, ["image is %dx%d, not %dx%d" % (im.size[0], im.size[1], W, H)]
    M = measure(im.convert("RGB"), L)
    xs = [x for _, x in M["lefts"]]
    if max(xs) - min(xs) > 1:
        probs.append("ink left edges differ: %s" % M["lefts"])
    if M["right"] > MAX_X:
        probs.append("ink runs to x=%d" % M["right"])
    return M, probs


def parse_maps(items):
    roots = {}
    for it in items or []:
        if "=" not in it:
            raise SystemExit("--map wants KEY=PATH, got %r" % it)
        k, v = it.split("=", 1)
        roots[k.strip()] = v.strip()
    return roots


def resolve(dest, roots):
    key, rel = dest.split(":", 1)
    if key not in roots:
        raise SystemExit("no --map given for %r (needed by %s)" % (key, dest))
    return os.path.join(roots[key], rel)


def pick_cards(a):
    if a.only:
        want = set(a.only.split(","))
        unknown = want - set(c["slug"] for c in CARDS)
        if unknown:
            raise SystemExit("unknown slugs: %s" % ", ".join(sorted(unknown)))
        return [c for c in CARDS if c["slug"] in want]
    if a.install or a.verify:
        return [c for c in CARDS if not c.get("separate")]
    return CARDS


def main():
    ap = argparse.ArgumentParser(description="Umbrella og-image thumbnails (see the header of this file).")
    ap.add_argument("--preview", default=os.path.join(tempfile.gettempdir(), "umbrella-thumbs-preview"),
                    help="preview dir for <slug>.png and the contact sheets (default: outside any repo)")
    ap.add_argument("--out", default=None, help="also write <out>/<slug>/og-image.svg + .png")
    ap.add_argument("--install", action="store_true", help="write into the repos named by --map")
    ap.add_argument("--verify", action="store_true", help="check the installed PNGs named by --map")
    ap.add_argument("--map", action="append", help="KEY=PATH repo root, e.g. dev=... work=...")
    ap.add_argument("--only", default=None, help="comma-separated slugs")
    a = ap.parse_args()
    roots = parse_maps(a.map)
    cards = pick_cards(a)
    bad = False

    if a.verify:
        discs = []
        for c in cards:
            L = layout(c)
            for dest in c["dests"]:
                path = os.path.join(resolve(dest, roots), "og-image.png")
                if not os.path.exists(path):
                    print("MISSING  %s" % path)
                    bad = True
                    continue
                im = Image.open(path)
                im.load()
                M, probs = png_problems(im, L)
                im.close()
                if M:
                    discs.append(M["disc_cy"])
                bad = bad or bool(probs)
                print("%-6s %-34s disc %.1f right %s %s" % (
                    "FAIL" if probs else "ok", dest, M["disc_cy"] if M else -1,
                    M["right"] if M else "-", "; ".join(probs)))
                if not os.path.exists(os.path.join(resolve(dest, roots), "og-image.svg")):
                    print("MISSING svg next to %s" % path)
                    bad = True
        if len(set(discs)) != 1:
            bad = True
            print("FAIL disc center y differs:", sorted(set(discs)))
        else:
            print("disc center y identical on all %d installed PNGs: %.1f" % (len(discs), discs[0]))
        sys.exit(1 if bad else 0)

    if a.install:
        # refuse before writing anything if a destination is not an existing og-image folder
        for c in cards:
            for dest in c["dests"]:
                d = resolve(dest, roots)
                if not os.path.isdir(d):
                    raise SystemExit("destination folder missing: %s" % d)
                if not os.path.exists(os.path.join(d, "og-image.png")) and not c.get("new_ok"):
                    raise SystemExit("no og-image.png in %s today; add new_ok to the card to create one" % d)

    os.makedirs(a.preview, exist_ok=True)
    report, discs, written = [], [], []
    for c in cards:
        L = layout(c)
        probs = check(c, L)
        svg = build_svg(c, L)
        im = build_png(c, L)
        M, pp = png_problems(im, L)
        probs += pp
        discs.append(M["disc_cy"])
        bad = bad or bool(probs)
        im.save(os.path.join(a.preview, c["slug"] + ".png"), optimize=True)
        targets = []
        if a.out:
            d = os.path.join(a.out, c["slug"])
            os.makedirs(d, exist_ok=True)
            targets.append(d)
        if a.install:
            targets += [resolve(dest, roots) for dest in c["dests"]]
        for d in targets:
            im.save(os.path.join(d, "og-image.png"), optimize=True)
            with open(os.path.join(d, "og-image.svg"), "w", encoding="utf-8", newline="\n") as fh:
                fh.write(svg)
            written.append(d)
        im.close()
        report.append("%-15s name %dpx x%d%s | disc cy %.1f | gap %d | co top %d | ink left %s | right %d | %s" % (
            c["slug"], L["name_size"], len(L["name_lines"]), " SHRUNK" if L["shrunk"] else "",
            M["disc_cy"], M["gap"], M["co_top"], " ".join("%s=%d" % t for t in M["lefts"]), M["right"],
            "; ".join(probs) or "ok"))
    print("\n".join(report))
    if len(set(discs)) != 1:
        bad = True
        print("FAIL disc center y differs across cards:", discs)
    else:
        print("disc center y identical on all %d cards: %.1f" % (len(discs), discs[0]))
    for d in written:
        print("wrote:", d)
    if not a.only:
        for p in contact_sheets(cards, a.preview, a.preview):
            print("sheet:", p)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
