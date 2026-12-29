# Vititi VTT

A simple virtual tabletop: Svelte 5 + Bootstrap 5 on the front end, PocketBase (v0.23+) for the backend and real-time sync.

## Run the front end

```bash
pnpm install
cp .env.dev.example .env.dev   # then set VITE_PB_URL to your PocketBase server
pnpm dev                       # dev server (http://localhost:7778), reads .env.dev
VITE_PB_URL=https://pb.example.com pnpm build   # static build in dist/ (host it anywhere)
```

`.env.dev` is only for `pnpm dev`; Docker uses `.env` (see [Run with Docker](#4-run-with-docker)).

## Connect your PocketBase server

### 1. Point the app at it
For `pnpm dev`, in `.env.dev`:
```
VITE_PB_URL=https://pb.example.com
```
The URL is baked in at build time: for `pnpm build`, pass it as above (or put it in a `.env`, which Vite reads for builds); for Docker, use `EXTERNAL_PB_URL` (see section 4).

- If the VTT is served over **https**, PocketBase must be **https** too, or the browser blocks it as mixed content.
- CORS: PocketBase allows every origin by default. If you started it with `--origins=...`, add the VTT's URL to that list.
- If PocketBase sits behind nginx or Caddy, the proxy must allow **SSE** (Server-Sent Events) for `/api/realtime`. For nginx that means `proxy_buffering off;`, `proxy_read_timeout 360s;`, and `proxy_http_version 1.1;`. Uploads of map assets can be up to 200 MB, so allow that too (nginx: `client_max_body_size 210m;`).

### 2. Create the collections

The app uses its **own** auth collection, `vititi_users`, and leaves PocketBase's default `users` collection alone. Players log in with **username + password** (the username is the `name` field). The built-in `email` field still exists (PocketBase requires it on auth collections), but it's optional and unused. Names must be unique.

**Option A: JSON import (easiest).** Open **Settings → Import collections** in the dashboard and paste or load `pocketbase/pb_schema.json`. Make sure the "delete missing collections" option is **off**, so your other collections are kept. Review the changes, then confirm. This creates `vititi_users`, `maps`, `map_images`, `tokens`, `drawings`, `pings` and `game` with all fields and API rules.

**Option B: migration.** Copy `docker/pocketbase/pb_migrations/1793400001_import_vititi_schema.js` into the `pb_migrations/` folder next to your `pocketbase` executable and start it with `PB_SCHEMA_FILE=/path/to/pb_schema.json ./pocketbase serve` (or run `./pocketbase migrate up`). It imports `pocketbase/pb_schema.json` once, on a fresh database.

**Updating an existing database.** A newer version of the app can need new fields, and `pb_schema.json` is only imported automatically on a fresh database. For any existing database, Docker included, repeat Option A in the dashboard. Without the new fields, those values aren't saved: for example, renaming an AoE would appear to do nothing, a rotated rectangle would turn back after a reload, the initiative order would be lost on reload, and assigning players to a token would not stick. Maps made of several images need the `map_images` collection, turning them needs its `rotation` field, flipping them needs `flip_x` / `flip_y`, fading them needs `opacity`, adding videos (and files over 50MB) needs the updated `image` field, playing a GIF or video once needs `play_once`, light previews in the Maps list need the `100x100f` thumb size of `map_images` (without it they load the full images), video tokens need the updated `image` field and rules of `tokens`, cropping token pictures needs its `crop` field and rules (without them a crop isn't saved), a minimum map size needs `min_width` / `min_height` on `maps`, and cone areas need the `cone` option on the `shape` field of `drawings` (without it, placing a cone fails with an error). Pings need the rules of the `pings` collection up to date (without them, pinging fails with an error); older records in it whose `id` differs from their `author` are leftovers you can delete. Shown names (in the profile) need `display_name` on `vititi_users`. Map pings need the `pings` collection (without it, pinging fails with an error and everything else works). The import also removes fields the app no longer uses, with their data: `kind` on `drawings` is gone, because `shape` already tells circles and rectangles apart, and `dm_only` on `tokens` is replaced by `anyone_can_move` (tokens start DM-only, so switch 🔓 back on where players should move freely). `image` on `maps` is gone too, since a map's pictures now live in `map_images`: maps made before this change come up empty, so add their image again under **Map images** (or delete them and drop the image on **Maps** to make a fresh one).

**What gets created** (for reference, or if you'd rather build it by hand):

| Collection | Fields |
|---|---|
| `vititi_users` (auth) | `name` text (the username: required, unique index, set as the only *identity field* under Options → Password auth), `display_name` text (optional, max 50: the shown name; blank = the username), `role` select (`dm`,`player`). The built-in `email` field is set to not required. |
| `maps` | `name` text (required), `width` `height` numbers (the map area in px, from the top-left corner to the furthest image edge, but at least the minimum; kept up to date by the app), `min_width` `min_height` numbers (the DM's minimum map size in px, 0 = none), `grid_type` select (`square`,`hex`), `grid_size` `grid_offset_x` `grid_offset_y` numbers, `fog` json, `created` autodate |
| `map_images` | `map` relation→maps (single, required, cascade delete), `image` file (single, required, an image, GIF or video, max 200MB), `name` text (the file's name), `x` `y` `width` `height` numbers (placement in map px, before turning), `rotation` number (degrees clockwise around its centre), `opacity` number (percent, 0–100; 0 or blank = fully opaque), `locked` bool, `flip_x` `flip_y` bools (mirrored left-right / upside down), `play_once` bool (a GIF or video that doesn't loop), `order` number (stacking, bottom first), `created` autodate |
| `tokens` | `map` relation→maps (single, required, cascade delete), `name` text, `image` file (an image, GIF or video, max 50MB), `x` `y` `size` numbers, `hidden` bool, `anyone_can_move` bool, `deceased` bool, `play_once` bool (a GIF or video that doesn't loop), `crop` json (the part of the picture shown: `x` and `y` from 0 to 1, `zoom` from 1; empty = the middle), `owners` relation→vititi_users (multiple, optional: the players assigned to it), `created` autodate |
| `drawings` | `map` relation→maps (cascade), `author` relation→vititi_users, `shape` select (`circle`,`half`,`quarter`,`cone`,`rect`, required), `x1` `y1` `x2` `y2` numbers, `rotation` number (degrees, rectangles only), `color` text, `name` text (optional, max 50), `created` autodate |
| `pings` | `map` relation→maps (single, required, cascade), `author` relation→vititi_users (single, required, cascade), `x` `y` numbers (the spot, in map px), `color` text, `created` `updated` autodates. One record per account, with the same `id` as the account, holding their last ping; every new ping updates it. |
| `game` | `active_map` relation→maps (single, not cascade), `initiative` json (turn order), `created` autodate |

API rules (A = `@request.auth.id != ""`, DM = `@request.auth.role = "dm"`):

| Collection | List/View | Create | Update | Delete |
|---|---|---|---|---|
| vititi_users | A | `@request.body.role = "player"` | `id = @request.auth.id && @request.body.role:isset = false` | superusers only |
| maps | A | DM | DM | DM |
| map_images | A | DM | DM | DM |
| tokens | A | DM | see below | DM |
| drawings | A | `@request.auth.id != "" && @request.body.author = @request.auth.id` | DM, or the author (who can't change `author` or `map`) | `author = @request.auth.id \|\| @request.auth.role = "dm"` |
| pings | A | `@request.auth.id != "" && @request.body.id = @request.auth.id && @request.body.author = @request.auth.id` | `id = @request.auth.id && @request.body.author:isset = false` | `author = @request.auth.id \|\| @request.auth.role = "dm"` |
| game | A | DM | DM | DM |

tokens update rule. Players never touch hidden tokens or the DM's settings (`map`, `size`, `hidden`, `anyone_can_move`, `deceased`, `owners`). They can move (`x`, `y`) a token they are assigned to, or one with `anyone_can_move` on. Only assigned players can change `name`, `image`, `play_once` and `crop`:
```
@request.auth.role = "dm" || (@request.auth.id != "" && hidden = false && @request.body.map:isset = false && @request.body.size:isset = false && @request.body.hidden:isset = false && @request.body.anyone_can_move:isset = false && @request.body.deceased:isset = false && @request.body.owners:isset = false && ((@request.body.name:isset = false && @request.body.image:isset = false && @request.body.play_once:isset = false && @request.body.crop:isset = false) || owners.id ?= @request.auth.id) && ((@request.body.x:isset = false && @request.body.y:isset = false) || anyone_can_move = true || owners.id ?= @request.auth.id))
```

### 3. Create the DM account
Register in the app with a username and password. New accounts start as `player`. Then in the dashboard open **vititi_users**, find your record, and set `role` to `dm`. Log out and back in. Players just register.

### 4. Run with Docker

```bash
cp .env.example .env     # set PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD
docker compose up -d --build
```

`compose.yaml` covers two setups, and `.env` picks one:
- **Bundled PocketBase (default):** `COMPOSE_PROFILES=pocketbase` runs PocketBase in a container next to the app. nginx serves the app and passes `/api` and `/_/` through to PocketBase, so everything is on one address.
  - App: http://localhost:7777 (change with `WEB_PORT`)
  - PocketBase dashboard: http://localhost:7777/_/
  - The collections from `pocketbase/pb_schema.json` are imported automatically on the first start.
  - Data (database + uploaded maps/tokens) lives in the `pb_data` volume.
- **External PocketBase:** remove `COMPOSE_PROFILES` and set `EXTERNAL_PB_URL` to your server; only the app container runs. Set the server up as in sections 1–2 (its dashboard is on that server, not `/_/`).

Either way, register in the app, then set your user's `role` to `dm` in the dashboard (`vititi_users`).

| Variable | Default | What it does |
|---|---|---|
| `COMPOSE_PROFILES` | (none) | `pocketbase` = run the bundled PocketBase. Leave it out for an external one. |
| `EXTERNAL_PB_URL` | `/` (same address) | External PocketBase URL. Baked into the build. |
| `WEB_PORT` | `8080` | Host port for the app (`.env.example` uses 7777). |
| `WEB_BIND` | `0.0.0.0` (all) | Address the app listens on. `127.0.0.1` = only this machine, e.g. behind your own reverse proxy or tunnel. |
| `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD` | (none) | Bundled only: dashboard superuser, created or updated on every start. Without them, use the install link in `docker compose logs pocketbase`. |
| `PB_PORT` | (random) | Bundled only: also publish PocketBase on this host port, e.g. `8090` so `pnpm dev` can use it (`VITE_PB_URL=http://127.0.0.1:8090`). Unset, Docker picks a random port on `PB_BIND`. |
| `PB_BIND` | `127.0.0.1` | Bundled only: address for `PB_PORT`. |

Changing `EXTERNAL_PB_URL` or switching setups needs `docker compose up -d --build` (the URL is part of the build). After switching from bundled to external, `docker compose --profile pocketbase down` stops the old PocketBase container; its data stays in the `pb_data` volume.

## Using it

The sidebar on the right has three cards, top to bottom: **Map** (Maps, Map Assets and Map settings for the DM; just the Show grid switch for players), **Tokens**, and **Areas of effect** (shown once a map is open).

**DM**
- **Maps:** press **+ New map** under **Maps** in the sidebar and give it a name and a size in px (a side left blank is 1000). The new map opens empty for you, and is made active if no map is yet; then add its pictures and videos under **Map Assets**. The size you give is the map's **Minimum** (see below), so you can change it later, and the map grows if they're bigger. The little picture shows the whole map from far away, without tokens. "View" previews a map for you only. **"Set active"** makes it the **active map**, the one every player is on (shown in the toolbar). Click a map's name to rename it: Enter or clicking away saves, Esc cancels.
- **Map Assets (DM):** a map is made of one or more images, GIFs and videos (MP4 or WebM, up to 200 MB each), e.g. an animated battle map, dungeon tiles side by side or a separate room. Everything below about images goes for GIFs and videos too. Drop or upload them under **Map Assets** in the sidebar: each one lands in the map's top-left corner, on top and selected. With the Select tool, drag an unlocked image to move it, and drag a corner to resize it; it keeps its proportions unless you hold Shift. Drag the blue knob above it to turn it; with Snap to grid on it turns in 15° steps, and the list shows the angle (↻ 90°). With Snap to grid on, moving puts its top-left corner (as drawn) on the grid, and resizing snaps the corner you drag; a turned image resizes at any angle, but its corner only snaps at right angles (0°, 90°, 180°, 270°). **⇋ / ⇅** (under 🔒 next to a selected image) mirror it left-right or upside down; press again to undo. The flip goes along the image's own sides, so on a turned image it follows the turn (on a 90° image, ⇋ mirrors it top-to-bottom on screen). A flipped button is shown blue, and the list shows ⇋/⇅ with a mirrored thumbnail. **Opacity:** a selected image has a slider under its name in the list, from 1% to 100%, to fade it into the images below it (or the dark background). Everyone sees it change as you drag. The other images show their percentage in the list when they're faded; unlock a locked image to change it. **Loop:** a selected GIF or video has a Loop switch under the slider. It's on to begin with; switched off, the GIF or video plays once and stays on its last frame (marked 1× in the list), and switching it back on starts it again. It plays from the start whenever someone opens the map, so screens aren't exactly in step. Videos are always silent. **🔒 Lock** (on the map, or the 🔒/🔓 toggle in the list) fixes an image in place: locked images ignore clicks, so tokens and the selection box work on top of them. New images start unlocked; lock the map's main picture once it's in place, so it can't be dragged by accident. ▲/▼ restack images, and × or Delete removes one. Click an unlocked image's name in the list to rename it (Enter or clicking away saves, Esc cancels), and click its thumbnail to select it on the map. The map area (what the grid, fog and **Fit map** cover) grows to fit the images, from the top-left corner; images can't go left of or above it, and turning one near the edge nudges it right or down to keep it there. **Minimum** (under the list) sets a smallest map size in px, with the grid cells it makes shown below; the map is never smaller, but still grows past it to fit the images. Leave it blank for none. Players see the images move but can't touch them.
- **Map settings** (in the sidebar, below Map Assets): grid type (square/hex), cell size in px (1 cell = 5 ft), and X/Y offset so the grid lines up with the map art. Changes sync live. Whether the grid is shown is up to each person (see **Show grid** below).
- **Tokens:** use the "Add token" form, or drag files straight onto the map. A token's picture can be an image, a GIF or a video (MP4 or WebM, up to 50 MB); a WebM with a see-through background keeps it. GIFs and videos loop unless you switch off **Loop** on the selected token: then they play once and stay on the last frame. Videos are always silent, and the turn order shows a still. A token shows the middle of its picture; **Crop picture** on the selected token lets you choose another part: drag the picture under the circle and set how close with **Zoom** (or the mouse wheel). What's inside the circle is what shows on the map. The file itself isn't changed, so you can crop it again at any time (**Reset**, then **Save**, goes back to the middle), and a new picture starts uncropped. Change `MAX_CROP_ZOOM` in `src/lib/crop.js` to allow zooming in further. Select a token to rename or resize it, toggle 👻 hidden, 🔓 anyone can move or 💀 deceased (greyed out with a skull badge), move it to another map, clone it, or delete it. A clone copies the token's name, picture, crop, size, toggles and assigned players, and appears next to the original.
- **Who can move a token:** only the DM, by default. Tick players under 👤 Assigned players on a selected token, and they can move it too. Tick several to share it. Assigned players can also rename the token, replace or crop its picture and switch Loop on or off from the sidebar, for example to name their own character. Switch on 🔓 **Anyone can move** for tokens the whole table should push around, like a cart or a door. That covers moving only: renaming and the image stay with the assigned players. A player who selects a token they can't move is told who can, e.g. "Only Ana, Bob (& the DM) can move this token." In the token list, 🔓 marks tokens anyone can move, and the DM also sees 👤 on assigned ones.
- **Fog:** turn it on in Map settings, then drag rectangles with the **Reveal Fog** and **Hide Fog** tools. "Cover all" and "Reveal all" reset it. Every change fades in over a moment on everyone's screen; change `FOG_FADE_MS` in `src/components/Fog.svelte` to adjust how long. The DM sees fog at 50% opacity; players see it solid. Fog edges are softened, fading inward from the edge of each revealed area; change `FOG_SOFTNESS` in `src/lib/geometry.js` to adjust this. If a player drops a token with its center in the fog, it goes back to where the drag started. The DM can place tokens anywhere.
- **Initiative:** the tracker in the bottom-left corner of the map holds the turn order, with whoever is acting now at the bottom (marked ▶). Add tokens with **+ Add all** (every token on the viewed map) or **Add to initiative** on a selected token. **Next ▶** sends the current token to the back of the queue: its card swipes out to the left while the highlight moves up to the next token, then the card slides back in at the top of the list while the others move down. Everyone sees the same animation. Drag an entry up or down to move its turn earlier or later (action advance or delay), and × removes it. Deleted tokens drop out automatically. Players see the same order live, without hidden tokens, but can't change it. ▾ collapses the tracker for you only.
- **Backups:** in the menu under your name at the top right. A backup is a copy of the whole PocketBase server: every map, token and image, and all accounts. PocketBase only lets its superuser handle backups, so log in with the dashboard's email and password (with the bundled PocketBase: `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD`). That login is forgotten when you close the window. An account with two-step login only works in the dashboard.
  - **Make backup** adds one to the list, which also shows those made in the dashboard. It can take a while on a big server.
  - **Download** it to keep a copy somewhere else: backups are stored with PocketBase's own data (the `pb_data` volume in Docker), so losing that loses them too. A backup contains password hashes, so keep it private.
  - **Upload backup** sends a downloaded backup to the server, for example to move everything to a new machine. It's only added to the list; use **Restore…** to apply it. Use the same PocketBase version as the backup came from, or a newer one. The bundled setup has no size limit for this, but your own reverse proxy or tunnel in front may have one.
  - **Restore…** puts *everything* back as it was, accounts and passwords too, and any other app's data in the same PocketBase. Type the backup's name to confirm. By default the current state is backed up first (`…_before-restore.zip`). PocketBase then restarts and everyone's table reloads; accounts whose login doesn't exist in the backup go to the login screen.
  - After restoring a backup from before a schema change, import the schema again (see "Updating an existing database"). The superuser's password also goes back to the one in the backup; the bundled PocketBase applies the one from `.env` again the next time its container restarts.

**Everyone**
- **Profile:** the button with your name at the top right opens a menu with **Edit profile** and **Logout** (and **Backups** for the DM). In the profile you can set:
  - **Shown name:** what everyone sees, e.g. your character's name: on your pings, in the toolbar, and where the app says who can move a token. Leave it blank to show your username. Two people can pick the same one, so the DM sees "Thorin (ana)", with the username, when assigning players to a token.
  - **Username:** what you log in with. It must be unique.
  - **Password:** press **Change password** to show the fields. It needs your current one. You stay logged in here (the table reloads for a moment), and your other devices have to log in again. If someone forgot theirs, set a new one for them in the PocketBase dashboard (**vititi_users** → their record).
- **Loading:** after logging in or reloading, the map area shows a spinner and "Loading the table…" until everything has arrived. If PocketBase can't be reached, it says "Couldn't connect to PocketBase." instead, and the error is shown at the top.
- **Camera:** mouse wheel zooms. Right-drag, middle-drag or Space+drag pans. The **Fit map** button (the framed-square icon, top left of the map) re-centres. The **sidebar** button (the panel icon, top right of the map) hides the sidebar to give the map the full width, and shows it again; hover either one for its name. The **fullscreen** button (the outward-arrows icon, top left of the map, above Fit map) hides everything but the map and the Fit map button: the toolbar, the sidebar, the initiative tracker and the hints. The map takes the whole window and works as usual; press the button again (now inward arrows) to bring everything back. Going in or out of fullscreen re-centres the map on the new space. It only affects your own screen. For a true fullscreen without the browser bar, also press F11. The icons are plain SVG files in `src/assets/icons/` (`fit-map.svg`, `sidebar-show.svg`, `sidebar-hide.svg`, `fullscreen-enter.svg`, `fullscreen-exit.svg`): replace one with your own and rebuild to change it.
- **Touch (phones and tablets):** one finger drags tokens and areas, and on empty map it pans; tapping empty space deselects. Two fingers pinch to zoom and drag to pan; if a second finger lands while you're dragging something, the drag is put back (like Esc) and the pinch takes over. **Hold** a token or area still for half a second to add it to the selection, or take it out (Shift+click on a mouse); a short buzz confirms it where the device supports it. There's no selection box on touch; hold each item to add it instead. Handles and the ×/🔒 buttons are bigger on touch screens. To remove something, use its × on the map or the sidebar (there's no Delete key). Tune the hold time and how far a finger may wobble before a press becomes a drag with `LONG_PRESS_MS` and `TOUCH_SLOP` in `src/lib/ui.svelte.js`. A mouse or pen works exactly as described above, also on a touch laptop.
- **Dropped connection:** changes made while you're cut off (a phone locked for a minute, wifi dropping, the server restarting) don't get lost on your screen. When the connection comes back, or you return to the tab after at least 5 seconds away, the app reloads maps, images, fog, tokens, areas and the turn order from the server, keeping anything you're dragging at that moment. There's no need to reload the page. Change the 5 seconds with `RESYNC_AFTER_HIDDEN_MS` in `src/lib/game.svelte.js`.
- **Show grid:** the switch under **Map settings** in the sidebar shows or hides the grid on your own screen only. It's on to begin with, and your browser remembers your choice. Snapping works the same with the grid hidden.
- **Select / Move:** drag tokens (players: the ones assigned to them, or marked 🔓). Positions sync live while you drag and snap to the grid on release if *Snap to grid* is on (it starts off). While dragging, a ruler shows how far the token has moved. Where tokens overlap, the one you selected last on its own is drawn on top, and stays there after you deselect it until you select another. Selecting several tokens (box, Shift+click) doesn't change which is on top (this stacking is yours only; other people's screens keep their own).
- **Selecting several:** with the Select tool, drag on empty space to draw a selection box. It picks the tokens and areas you're allowed to move whose centre is inside it (a circle counts by its origin). Shift+click (or Ctrl/Cmd+click) a token or area, on the map or in the sidebar lists, to add or remove it; Shift+drag adds a box to the current selection. Drag any selected item and the rest move with it, keeping their spacing. With snap on, the item you grab snaps and the others follow it. If a player drops a group with some tokens in the fog, just those tokens go back. Click empty space or press Esc to deselect, and Esc during a drag puts everything back. Delete removes everything selected (tokens after a confirmation).
- **Several tokens selected (DM):** the sidebar shows one set of checkboxes for 👻 Hidden, 🔓 Anyone can move, 💀 Fallen and 👤 Assigned players. A box with a dash means only some of the selected tokens have it ("1 of 3"); clicking it switches it on for all of them, and clicking again switches it off for all. **Move all to map** sends them to another map together: they land in its middle, keep their layout counted in cells (so a different grid size doesn't squash or spread them), and snap to cells. There are also buttons to delete them or add them all to the initiative. Players with several tokens selected can only move them.
- **Measure:** drag to measure. Distances show to the nearest foot (Euclidean to 0.1 ft); with *Snap to grid* on, the ends snap to cell centres, so you get whole cells. Choose how diagonals count (5e = 5 ft each, 5/10/5, or Euclidean). The line disappears as soon as you let go. *Measurements are local and other players don't see them.*
- **Ping:** point everyone at a spot. Pick the **Ping** tool and click (or tap) the map, or press **P** with any tool to ping where the mouse is, also on top of a token. A pulse with your name (the DM's has "(DM)" after it) shows for about 4 seconds to everyone looking at that map, above the fog too. If the spot is outside someone's view, they see an arrow with your name at the edge of their screen instead; nobody's view moves. Pings use the toolbar colour (the swatch next to the tools, shared with Area of Effect). Each person has one ping at a time, so a new one replaces the last. Change the time with `PING_MS` in `src/lib/game.svelte.js`, and how long the fade-out takes with `FADE_MS` in `src/components/Pings.svelte`.
- **Area of Effect:** pick full, half or quarter circle, cone or rectangle, and a colour (click the colour swatch in the toolbar: its popup has eight presets, and **Custom** opens the browser's picker for any other colour), then drag from the origin outward. The drag sets radius and direction. With snap on, the radius snaps to 5 ft steps. A **Cone** follows the D&D rule: it is as wide as it is far from its origin at every point, so a 30 ft cone ends in a 30 ft wide edge; drag from the origin to the middle of that far edge, and the length is shown ("30 ft cone"). Pick **Rectangle** to drag a rectangle from corner to corner instead; its size is shown in feet. Once you let go, the toolbar switches to **Select / Move** with the new area selected, so you can adjust, recolour, rename or delete it straight away; pick Area of Effect again to place another.
- AoEs stay on the map and sync to everyone. You can edit your own (the DM can edit any): with the Select tool, drag a shape to move it, or select it and drag a white handle to resize it. An AoE's handle sets its radius and direction; a rectangle has one on each corner. Esc cancels a drag in progress.
- **Recolouring:** with the Select tool, select one or more of your areas (the DM can pick any), on the map or in the sidebar list. The toolbar then shows the same colour swatch and popup: pick a colour and all the selected areas change for everyone. The Custom picker previews as you drag it and saves when you close it. In the popup, the preset matching the selection is outlined; when the selected areas differ, the toolbar swatch shows a rainbow and no preset is outlined. Recolouring doesn't change the colour for new areas.
- **Rotating:** a selected rectangle also has a blue handle above it: drag it to turn the rectangle around its centre. With *Snap to grid* on it turns in 15° steps. With snap on, the corners of a rectangle at an angle other than a right angle resize it in 5 ft steps, as it can no longer line up with the grid. The sidebar list shows the angle. Half and quarter circles and cones turn with their own handle (at the far edge), which sets their direction and length.
- **Naming shapes:** click ✏️ next to a shape in the sidebar list to give it a name, like "Fireball". The name shows on the map next to its size. Enter or clicking away saves, Esc cancels, and saving it blank removes the name. Names are optional, and you can rename your own shapes (the DM can rename any).
- Remove a shape by selecting it (Select tool) and clicking its red ×, by pressing Delete, or from the sidebar list ("Clear mine"; the DM also gets "Clear all").

## Code layout

```
src/
  lib/pb.js            PocketBase client (reads VITE_PB_URL)
  lib/auth.svelte.js   login/register/logout, profile and password changes, current user, isDM()
  lib/game.svelte.js   shared state + realtime subscriptions + CRUD
  lib/backups.js       server backups, with the superuser's login (DM)
  lib/ui.svelte.js     local UI state (current tool, snap, colour…)
  lib/geometry.js      grid snapping (square/hex), distances, AoE shapes
  lib/media.js         images, GIFs and videos: which files, their size, looping GIFs
  lib/crop.js          which part of its picture a token shows
  lib/gif.svelte.js    shows a GIF looping or once
  lib/glide.svelte.js  smooth movement of others' edits
  lib/tools/           the pointer tools, one module each
    index.js           tool id → module, and what Table.svelte calls
    shared.js          what tools get from the table (ctx), the drag shape, snapping helpers
    select.js          Select / Move: selection box, picking, moving the selection, Delete
    select-handles.js  Select / Move: an area's resize / rotate handles
    select-images.js   Select / Move: map assets (DM): move, resize, rotate, lock, delete
    measure.js         Measure: the ruler
    ping.js            Ping: point everyone at a spot (also the P key)
    aoe.js             Area of Effect: draw a shape, then hand over to Select / Move
    fog.js             Reveal Fog / Hide Fog (DM)
  components/
    Table.svelte       viewport: camera, layers, keyboard; hands presses to the tools
    ToolPreview.svelte what a tool shows while dragging (ruler, shape, fog box, selection box)
    Pings.svelte       map pings, or arrows at the screen edge for those out of view
    MapMediaItem.svelte  one image, GIF or video on the map (HTML, under the SVG)
    Token.svelte       a token: its picture or video under a small SVG
    SilentVideo.svelte a video on the map or a token, looping or once, always muted
    Grid/Fog/Drawing/DrawingHandles/MediaHandles/Ruler.svelte   SVG layers
    Toolbar, ColorPicker, Sidebar, MapManager, MapMedia, MapSettings, TokenPanel, DrawingList, Login
    MediaThumb.svelte  a small still of one image, GIF or video (Map Assets list, turn order)
    MapThumb.svelte    a whole map in miniature (Maps list)
    TokenCrop.svelte   the Crop picture window: which part of its picture a token shows
    NewMap.svelte      the New map window: name and size (DM)
    UserMenu.svelte    the account button at the top right: Edit profile, Backups (DM), Logout
    Profile.svelte     the Edit profile window: shown name, username, password
    Backups.svelte     the Backups window (DM)
```

Map Assets (the `map_images` records) are plain HTML images and videos, bottom to top, because SVG can't show videos. Over them lies an SVG: boxes to grab the images by (DM) → grid → drawings. Then come the tokens, each in a layer of its own (its picture or video as HTML, under a small SVG with the ring, name and skull), and over those a second SVG: fog → handles → live previews, with map pings in an overlay on top. Each tool exports `down(ctx, e)`, called when you press on empty map with that tool; to start a drag it returns `{ move(e), end(), cancel() }` (any can be left out), and Table.svelte calls those on pointer move, release and Esc. To add a tool, write a module like `measure.js`, list it in `pointerTools` in `lib/tools/index.js`, and add it to `TOOLS` in `lib/ui.svelte.js` so the toolbar shows it. World coordinates are map pixels, with (0, 0) at the map's top-left corner. Useful CSS hooks for styling: `.vtt-map-image` (an `<img>` or `<video>`), `.vtt-map-empty` (the backdrop of a map without images), `.vtt-token`, `.token-hidden`, `.token-deceased` (both on the token's layer, around `.vtt-token`), `.vtt-token-body`, `.vtt-token-skull`, `.vtt-grid-line`, `.vtt-fog`, `.vtt-drawing`, `.vtt-drawing-handle`, `.vtt-ruler`, `.vtt-marquee`, `.vtt-ping`, `.vtt-ping-arrow`. CSS beats SVG presentation attributes, so for example `.vtt-grid-line { stroke: red }` works.

## Known limitations (by design, to keep it simple)
- Hidden tokens and fog are hidden **on the client** (the token isn't rendered for players). A player who inspects network traffic could still see hidden token data. Making this secure requires server-side filtering plus extra handling of realtime events.
- Measurement lines aren't broadcast to other players.
- The fog teleport also runs **on the client**. It stops normal play, but a player calling the API directly could still move a token into fog.
- Which videos play depends on the browser: MP4 with H.264 works everywhere, WebM nearly everywhere. An iPhone or iPad in Low Power Mode shows a still until the page is touched.
- Cloudflare's free plan refuses uploads over 100 MB, whatever the limit here.
- On touch screens, resizing a map image always keeps its proportions (there's no Shift), and image files can't be dropped onto the map; use the file pickers in the sidebar. The layout isn't adapted to small screens yet: on a phone, hide the sidebar or use fullscreen to give the map room.
