# rsg-inventory · V3 Redesign

Western-ledger inventory UI for the **RSG Framework** on RedM — rebuilt purely from the resource's own PNG textures (torn paper, paper ribbons, item plates), with a three-stage layout and bright red accents.

![Full inventory — satchel, inspect card and shop](screenshots/01-full.png)

![version](https://img.shields.io/badge/version-3.2.0-ef5138?style=flat-square)
![license](https://img.shields.io/badge/license-GPL--3.0-c62c19?style=flat-square)
![platform](https://img.shields.io/badge/platform-RedM%20%2F%20rdr3-6b4f3f?style=flat-square)

This is a **UI redesign** built on top of **[Rexshack-RedM/rsg-inventory](https://github.com/Rexshack-RedM/rsg-inventory)**. The server logic, shops, stashes, API and configuration come from the original project — see [Credits](#credits).

---

## The redesign

- **PNG-only surfaces.** Every panel, slot, chip, button and menu uses `border-image` 9-slice from `html/assets/bg/` — `background.png` for large torn panels, `item.png` for small plates, `ribbon.png` for paper labels. CSS only handles size, spacing and colour, so the torn edges never stretch or blur.
- **Three-stage layout.** Satchel only → inspect card slides out when you hover an item → full layout (satchel + card + ground/stash/shop) appears when a container is near.
- **Bright red accents.** Dividers, diamonds, hover tints and the count badges use `#ef5138` (`--red-bright`), so the dark paper never feels flat or muddy.
- **Clean slot badges.** Hotbar numbers 1–5 are plain dark grey text — no boxes. Item amounts sit in a small solid red circle in the slot corner and show the number only (no `x24`).
- **Readable details.** Stronger micro-text contrast, weight/quality bars, dimmed empty state, and an opaque base under floating menus so nothing ghosts through.

| Inspect card | Right-click options |
|---|---|
| ![Inspect stage](screenshots/02-inspect.png) | ![Context menu](screenshots/03-context.png) |

![Hotbar](screenshots/04-hotbar.png)

---

## Features

- **Slot + weight inventory** — player slots/weight come from rsg-core PlayerData (fallbacks in config).
- **Hotbar** — first 5 slots, shown with `Z`, used with `1`–`5`.
- **Drag & drop** — move, swap, merge, split (amount box), Shift-drag for half, Ctrl-click quick move.
- **Right-click menu** — Use, Give, Drop, Move to / Take, Split, Buy / Sell, Copy serial — each with One / Half / All / Amount….
- **Give** — to the nearest player within `Config.GiveDistance`, with an animation.
- **Ground drops** — dropping creates a bag prop (`p_bag01x`) other players can open; empty or expired drops are removed automatically.
- **Persistent stashes** — stored in the `inventories` table, saved on close, when idle, on resource stop and on txAdmin shutdown.
- **Stash action buttons** — a script can add up to 3 of its own buttons to a stash header and handle the click on the server.
- **Player search** — open another player's inventory from the server (e.g. lawman / robbery scripts).
- **Shops** — created by other resources; buy by dragging out, sell by dragging in; optional persistent stock, restocking and quality-scaled prices.
- **Category filter chips** — based on each item's `category` in rsg-core shared items.
- **Coin exchange** — every 100 cents / blood cents become 1 dollar / blood dollar automatically.
- **Metadata-aware stacking** — stacks only merge when `info` matches (quality, serial, etc.).
- **Weapons** — serial and quality added automatically; using a weapon hands off to rsg-weapons.
- **Crash-safe, server-authoritative** — both sides of a move are written together; distance, dead / last stand / handcuffed checks and cooldowns are enforced on the server.
- **Localised** — en, de, el, es, fr, ja, nl, pl, pt-br, ro.
- **Auto-creates its database tables** (manual SQL still provided).

---

## Dependencies

| Dependency | Required | What it does | Link |
|---|---|---|---|
| **rsg-core** | Yes | Framework core: items, PlayerData, locale, shared config | [github.com/Rexshack-RedM/rsg-core](https://github.com/Rexshack-RedM/rsg-core) |
| **oxmysql** | Yes | MySQL layer for players, `inventories` and `shop_stock` tables | [github.com/overextended/oxmysql](https://github.com/overextended/oxmysql) |
| **bln_notify** | Yes | Notifications and item toasts (received / removed / used) | [github.com/blnStudio/bln_notify](https://github.com/blnStudio/bln_notify) |
| rsg-log (event) | Optional | Logs item / money movements by emitting `rsg-log:server:CreateLog` — any resource that listens for it works | — |

> `ox_lib` is **not** required.

---

## Installation

1. Download and place `rsg-inventory` in your resources folder (replace any older rsg-inventory).
2. Ensure start order in `server.cfg`:
   ```cfg
   ensure oxmysql
   ensure rsg-core
   ensure bln_notify
   ensure rsg-inventory
   ```
3. Put item images (PNG, named after the item's `image` field) in `html/images/`.
4. **Database** — the `inventories` and `shop_stock` tables are created automatically on first start. For a manual install, run `install.sql`.
5. Restart the server.

Existing data loads as-is: player items stay in `players.inventory`, stashes in `inventories`.

---

## Controls

| Input | Action |
|---|---|
| `I` | Open / close inventory |
| `Z` | Show hotbar |
| `1`–`5` | Use hotbar slot |
| Drag | Move / swap / merge (amount box, `0` = whole stack) |
| Shift-drag | Move half a stack |
| Ctrl-click | Quick move to the other panel |
| Right-click | Options menu |
| Double-click | Use item |
| Drag onto **Use** / **Give** | Use, or give to the nearest player |
| Hover an item | Shows it in the middle card (image, weight, quality, serial) |
| Click **Use** / **Give** | Acts on the item currently shown in the middle card |
| `< >` buttons | Step the amount up / down (`0` = whole stack) |

---

## Configuration & API

All options live in `shared/config.lua` (notifications, slots, weights, keys, stash/drop limits, shop restock, category labels and more).

The full API, data formats and integration examples are in **[DOCS.md](DOCS.md)** — add/remove items, stashes, shops, player search and stash header buttons.

---

## UI assets

```
html/assets/
├── bg/            background.png · item.png · ribbon.png  (torn paper surfaces)
├── icons/         category, item-detail and action icons (PNG, used as CSS masks)
└── branding/      westfury.png — server logo in the Satchel header
```

Replace any icon with your own 96×96 white-on-transparent PNG (same file name) to re-skin the UI without touching code. `html/images/` holds the item images.

---

## Credits

This project would not exist without the people below.

- **[Rexshack-RedM](https://github.com/Rexshack-RedM)** — thank you for the original **[rsg-inventory](https://github.com/Rexshack-RedM/rsg-inventory)** (and the whole RSG framework). All backend logic, server code, shops, stashes, API and configuration in this repository come from that project. If you find this useful, consider supporting the original author: <https://buymeacoffee.com/rexshack>.
- **[blnStudio](https://github.com/blnStudio)** — thank you for **[bln_notify](https://github.com/blnStudio/bln_notify)**, the notification and item-toast system this inventory depends on.
- **[Overextended](https://github.com/overextended)** — thank you for **[oxmysql](https://github.com/overextended/oxmysql)**.
- **UI redesign (V3)** — [`xcode1506`](https://github.com/xcode1506), built on top of the original resource and its PNG assets.

---

## License

Released under the **GNU General Public License v3.0**, the same license as the original resource. See [LICENSE](LICENSE).
