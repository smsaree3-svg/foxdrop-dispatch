# Foxdrop Dispatch Board (Lumisha site version)

The dispatch board for the Lumisha / Foxdrop team, without Claude accounts.

- Agents open the page, type the **team code** once per computer, pick their name and their DSPs.
- Leads also type the **lead code** (More, I am a lead) to load dispense sheets, change team names, assign DSPs and see reported problems.
- Live data is in the Firebase Realtime Database `foxdrop-dispatch` (Singapore). Nothing is readable without the team code; the route plan is not stored in this page.
- Install as a Windows app: open the page in Edge or Chrome, then More, Install as Windows app (or the install icon in the address bar).

First-time setup (owner, once): open the page with `?setup` at the end of the address and choose the two codes.

Files: `index.html` (the board), `firebase-config.js` (public Firebase settings), `manifest.webmanifest` + `sw.js` + icons (Windows app), `rules.json` (the database rules, already published in Firebase).

Foxdrop Fetch from Nash: `extension/` holds its source files, and `foxdrop-fetch.zip` is the same files zipped for install. Change the files in `extension/`, then rebuild the zip from them.

Tests: `node --test tests/board.test.js tests/fetch.test.js` runs the board's real script from `index.html` and the Fetch's `nashlib.js` against known Nash situations (Node 20 or newer, nothing to install).
