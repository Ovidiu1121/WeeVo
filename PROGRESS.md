# PROGRESS: group trip app (PoliHack Cluj)

Last updated: 2026-12-05 (Saturday night). Judging: Sunday 2026-12-06.
Status (2026-12-06, night): **Our own development build (EAS, organization `weevo`) runs on Venci's phone; §5 "Quick start" is the tested way to run everything. Next: the team's final design, then a full rehearsal on two phones. The TikTok feed plays on a real phone (Expo Go): the player page is loaded directly, see step 1. The 38 seeded Vienna clips now carry what their TikTok captions say (read by hand, in `backend/seed/vienna_clips.json`): an English summary each, a place with a map point for 25, a price for the 6 whose caption states one. The seed uses them without AI or network, so `demo reset-demo --yes --offline` gives the same rich feed every time. Next: our own build with EAS (development profile: the design changes later need no rebuild), then the team's final design, then a full rehearsal on two phones.**

Previous status (2026-12-06, later): **Built the team's three additions (brief §16): accounts with a phone number and invites by phone (`demo invite-me --phone <number>`: Andrei invites the presenters to "Trip to Wien Xmas Market"), the chat AI assistant ("do u wanna go to the X museum?" → "Start a poll" in real time; works with the AI off too), and the "Book & save" partner page (hotels, activities with reservation, Allianz-Tiriac insurance; "Fits everyone" + private "Fits your budget"). Checked: 350 backend tests, 94 app unit tests, typecheck clean, Android bundle builds. New columns: run `python -m app.manage reset` (or `demo reset-demo --yes`) once after pulling. Next: the final design, a thorough test on the phones, then the EAS build.**

Previous status (2026-12-06, after `b9320ba`, third laptop): **The whole repo is English (brief rule 4 changed): every app text, push and digest line, the invite page, the demo CLI, comments, docs and tests; dates read "19–22 Dec 2026", money "1,240 lei". Unknown values are never shown (no "price unknown", no placeholder place; a placeless clip in the itinerary is titled by its caption or author). Gemini now has a fallback chain: `gemini-4-hydrogen` → `GEMINI_FALLBACK_MODELS` (default `gemini-3.5-flash`) → the rules, within the caller's time budget; a model that answers 429/403/404 is skipped for 15 min (`GEMINI_COOLDOWN_SECONDS`). `GEMINI_MODEL` now defaults to `gemini-4-hydrogen`, so the key alone switches the AI on. Checked: 298 backend tests, 85 app unit tests, typecheck clean, Android bundle builds. Next: the phone setup and a rehearsal on the phones (`DEMO.md`), then the EAS build, then P2 only if time is left.**

Previous status (`190f437`, third laptop): **All of P0 and P1 is merged into `main`, including sharing a TikTok into the chat. Checked on this laptop: 293 backend tests and 84 app unit tests pass, typecheck clean, the Android bundle builds (`npx expo export -p android`). The old `wip/*` branches are recorded as merged and deleted; from now on everyone works only on `main` (`CLAUDE.md`, brief rule 10). Rehearsed the whole demo (2026-12-06 night) against a live server with real Gemini, TikTok and Nominatim: no crash, privacy rules held, reminders reached only the non-voter, the poll closed itself and its winner went into the itinerary. Fixed after it: suggestions fall back to the curated list after 8 s; one "tomorrow" in "What you missed"; only the member sent `away` gets a summary; "New poll" notice; the CLI uses 127.0.0.1 and prints no budget amounts; other groups' trip ids hidden in "Everyone"; `trip_id` on every poll event (293 backend + 84 app tests). **Gemini free tier: ~20 requests/day per model, one run uses 6–10; rehearse with `GEMINI_MODEL` empty, switch it on for the jury.** The 38 seeded Vienna clips have no place or price (no text next to the links): add `| <place, price>` to the lines in `backend/seed/vienna_links.txt` and reseed with `--offline`. Left before the jury: the EAS build (team's Expo account), the phone setup (adb, Expo Go or the dev build, ngrok if not on USB) and a rehearsal on the phones (`DEMO.md`). P2 not started.**

Previous status:**All of P0 and P1 is built in code and merged into `main`: trips + invites, anonymous budget, chat, TikTok feed from the chat (+ collective feed, the team's 38 Vienna videos seeded with `uv run python -m app.seed_feed seed/vienna_links.txt --destination Vienna`), polls with deadlines / 3 reminders / auto-closing, itinerary from votes and the feed, expenses with "who owes whom", "What you missed", AI suggestions within the budget. 260 backend tests and 74 app unit tests pass together; typecheck clean. Nothing has been tried on a phone yet. Step 7 in code: the demo runbook is `DEMO.md` (checklist, each §12 step with taps and commands, fallbacks); the simulated members are driven by `uv run python -m app.demo <command>` (join, budgets, chat-sample, poll, vote, expense, plan, away, digest, status, reset-demo); an end-to-end API test walks the whole demo (`tests/test_integration_flow.py`); the EAS build is configured (`mobile/eas.json`, commands in "How to run"). Left: the share-from-TikTok handler (in progress), the EAS build itself (team's Expo account), the phone setup and a rehearsal. Live events in use: member_joined, budget_status, message_created, feed_item_added, feed_item_updated, feed_reacted, poll_created, poll_voted, poll_option_added, poll_closed, poll_reminder (targeted), itinerary_updated, expenses_updated. On this laptop set `UV_LINK_MODE=copy` before `uv sync` (hardlinks fail). Gemini: set `GEMINI_MODEL` next to `GEMINI_API_KEY` in `backend/.env`, otherwise the AI uses rules. For the demo summary's "Tomorrow", set `EXPO_PUBLIC_DEMO_TODAY=2026-12-18` in `mobile/.env`.**

Earlier status: **Work is back on the first laptop. The second laptop's five feature branches never reached GitHub, so their work is redone here by five agents in `C:\Users\stefy\weevo-worktrees2\` (rules in `HANDBOOK.md` there), branches `t2/polls`, `t2/feed`, `t2/chat-itinerary`, `t2/expenses-digest`, `t2/suggestions`, all made from `main` at `21c0f3c`. The first round's partial work is saved on GitHub as `wip/polls` (full polls backend + partial screens) and `wip/chat-feed` (feed backend), and the agents reuse it. Each branch is reviewed, merged into `main` and tested together when its agent finishes.**

Previous status: **Work moved to a second laptop on 2026-12-05 evening. `main` has steps 1–2, the anonymous budget (step 3, backend + app) and the backends of the chat, the itinerary and the expenses, all tested (71 backend tests, 22 app unit tests, typecheck clean). The first six agents' feature branches (first laptop, `C:\Users\stefy\weevo-worktrees\`) are not on GitHub; what of their work isn't in `main` is being rebuilt. Five agents now work in parallel, each in its own git worktree under `C:\Users\Larisa\weevo-worktrees\` on its own branch, following `C:\Users\Larisa\weevo-worktrees\HANDBOOK.md` (shared rules, file ownership, cross-feature routes and live events): polls with deadlines and reminders (step 4, `feature/polls`); the TikTok feed (step 5, `feature/feed`); the chat and itinerary screens (steps 5–6, `feature/chat-itinerary-ui`); the expenses screens and "What you missed" (P1, `feature/expenses-digest`); AI suggestions within the budget (P1, `feature/suggestions`). Each branch is reviewed, merged into `main` and tested together when its agent finishes. Nothing has been tried on a phone yet.**

- Source of truth: [Group_trip_app_prompt_final.md](Group_trip_app_prompt_final.md) (product, MVP scope, data model, API, anonymity rules). This file only tracks progress.
- Rules from the brief: P0 → P1 → P2, strictly. Finish one feature before starting the next. Any change to the stack, data model or API goes into the brief first, then into code.
- After every finished step: commit, push, update this file.

## 1. Done

| What | Where | State |
|---|---|---|
| Team brief, updated 2026-12-05 with the team's decisions (section 2) and the §9 additions | `Group_trip_app_prompt_final.md` | Done |
| Backend: FastAPI + SQLAlchemy 2 (asyncpg) on Postgres 18. All §9 tables. Guest sessions (`POST /auth/guest`, `GET/PATCH /me`, `PUT /me/push-token`; tokens stored only as SHA-256). Trips: `POST /trips`, `POST /trips/join`, `GET /trips`, `GET /trips/{id}` (non-members get 404). Invite page `GET /j/{code}` that opens `grouptrip://join/<code>`. `WS /trips/{id}/live` with a `member_joined` event | `backend/` | Done (step 2). 13 pytest tests pass; smoke-tested on a running server |
| App: expo-router screens. Name screen (guest session, token in `expo-secure-store`) → my trips → new trip (name, destination, dates) → trip screen (invite code + share button, members, live "X joined") → join by code, or straight from an invite link | `mobile/app/`, `mobile/src/` | Done (step 2). Typechecks and bundles for Android; the API client was run against the live backend. Not tried on a phone |
| Android share intent (`expo-sharing`, `text/plain`). The generated manifest has the `SEND` filter. Needs our own build; Expo Go can't receive shares | `mobile/app.json` | Config verified, not tried on a phone |
| Vertical feed prototype: TikTok Embed Player (`player/v1`) in a WebView, one clip per page, text card on the other pages, tap = play/pause, error screen. Opened from the trip screen ("Clipuri TikTok (prototip)") | `mobile/src/PrototypeFeed.tsx`, `mobile/app/trip/[id]/feed.tsx` | Typechecks and bundles; not tried on a phone |
| Sample clips: 2 public Budapest Christmas clips, TikTok's documentation sample, 1 missing clip (error screen). To be replaced by the team's Vienna links | `mobile/src/sampleClips.ts` | Temporary |
| Helpers with unit tests: TikTok links, Romanian date ranges, Romanian plurals (8 tests) | `mobile/src/tiktok.ts`, `dates.ts`, `text.ts`, `mobile/tests/` | Done |
| Step 3, anonymous budget: `PUT/GET /trips/{id}/budget`, `GET /trips/{id}/budget/status` (counts + rounded range from 3 budgets), 409 under 3 members, live `budget_status` with counts only; app card with the private input | `backend/app/routers/budget.py`, `budget_rules.py`, `mobile/src/features/budget/` | Done in code, tested; not tried on a phone |
| Chat backend: `GET/POST /trips/{id}/messages`, live `message_created`; TikTok links handed to `feed_ingest` (feed agent) | `backend/app/routers/chat.py` | Done, tested; app screen in progress |
| Itinerary backend: `GET/POST /trips/{id}/itinerary`, `PATCH/DELETE /itinerary/{id}`, `POST /feed/{id}/to-itinerary`, winners of closed polls through `itinerary_hooks.add_poll_winner` | `backend/app/routers/itinerary.py`, `itinerary_hooks.py` | Done, tested; app screen in progress |
| Expenses backend: `GET/POST /trips/{id}/expenses`, `DELETE /expenses/{id}`, equal/custom split, lei and euro, balances and "who owes whom" | `backend/app/routers/expenses.py`, `balances.py`, `mobile/src/features/expenses/money.ts` | Done, tested; app screens in progress |
| Demo TikTok links resolved (video ids, authors, embeddable or not) | `backend/seed/vienna_links.txt`, `vienna_clips.json` | Done; loaded by the feed seed |

### Still open

- Phone checks for steps 1 and 2 (swipe through the feed, the screens, joining from a second phone) wait for the phone setup. The WebView swipe is the brief's biggest risk (§10, §14): worth 5 minutes as soon as a phone is connected.
- In Expo Go the invite link can't open the app (our `grouptrip://` scheme only exists in our own build). In Expo Go, join with the code.
- `npm audit` reports 3 moderate issues in mobile dependencies. Left alone: `npm audit fix --force` would break the SDK 58 versions.

### Found in step 1: TikTok oEmbed no longer returns caption, author or thumbnail

Checked 2026-12-05 on 3 public clips: `https://www.tiktok.com/oembed?url=...` returns only `embed_product_id` (the video id) and a `player/v1` iframe, whatever the User-Agent. Brief §10 assumed the caption feeds the AI extraction (§11). The feed shows a text card where a thumbnail would be; the player itself shows the caption. See the open decision on the chat below.

### Third laptop (Venci, set up 2026-12-05 night; where the work continues)

- Node 22.23, npm 10.9, Python 3.14 system-wide; uv 0.13 installed with pip, so run it as `python -m uv` (e.g. `python -m uv run pytest`). PostgreSQL 18.7 portable in `%LOCALAPPDATA%\weevo-postgres` (localhost only, no password; start it with the command in "How to run"). Docker Desktop is installed but not used.

### Second laptop (set up 2026-12-05 evening)

- Everything portable and per-user (no admin rights): Node 26.14 and uv 0.13 in `%LOCALAPPDATA%\weevo-tools\`, Python 3.12 managed by uv, PostgreSQL 18.7 in `%LOCALAPPDATA%\weevo-postgres\` (local connections only, no password).
- The tools are not on the system PATH: in every new PowerShell run `. $env:LOCALAPPDATA\weevo-tools\env.ps1` first (Git Bash: `source /c/Users/Larisa/AppData/Local/weevo-tools/env.sh`).
- The Visual C++ runtime isn't installed system-wide, so PostgreSQL's binaries didn't start (`0xC0000135`); `msvcp140.dll`, `vcruntime140.dll` and `vcruntime140_1.dll` (14.51, from Microsoft Edge's folder) were copied next to them, in `pgsql\bin` (Microsoft's app-local deployment).
- The repo is in `C:\Users\Larisa\Desktop\WeeVo` (not synced by OneDrive). Missing, as on the first laptop: `adb`, ngrok, the Android SDK.

### First host laptop (checked 2026-12-05)

- Present: Node 26.13, npm 11.20, Python 3.12.10, uv 0.11, JDK 25, git, winget. PostgreSQL 18.7, portable, in `%LOCALAPPDATA%\weevo-postgres` (outside OneDrive; local connections only, no password).
- Missing: Android platform-tools (`adb`), ngrok, Android Studio / Android SDK.
- `JAVA_HOME` points at the JDK installer (`.msi`), not at a JDK folder. Only matters for local Android builds.
- The repo sits in a OneDrive-synced Desktop folder, so OneDrive also syncs `node_modules` and `.venv`.

## 2. Decisions

| Decision | Source |
|---|---|
| Mobile: React Native + Expo | Brief §7, §15 |
| Backend: Python 3.12, FastAPI, Pydantic; own Postgres; own authentication; realtime over FastAPI WebSockets; no Supabase | Brief §7, §15 |
| Data model and API of §9, with the 2026-12-05 additions (token_hash, created_at everywhere, poll columns, feed_items.confidence, supporting endpoints) | Brief §9 |
| Anonymity rules (§8) are enforced only in the backend. Individual budgets and anonymous voters never go into an LLM prompt | Brief §7, §8, §11 |
| Scheduler: APScheduler. Geocoding: OpenStreetMap Nominatim. Push: Expo Notifications (FCM on Android) | Brief §7 (proposed stack, followed as written) |
| Hosting: FastAPI on a team laptop, exposed to the phones through ngrok | Team, 2026-12-05; brief §7, §15 |
| Authentication: guest sessions, a display name plus a random token in the phone's secure storage | Team, 2026-12-05; brief §7 |
| Testing: a phone on USB through `adb reverse`; remote phones through ngrok | Team, 2026-12-05 |
| Non-voters: 3 automatic reminders before the deadline; whoever still hasn't voted is left out and only the votes cast count (`silence_rule` default `abstain`) | Team, 2026-12-05; brief §3, §4, §15 |
| Demo destination: the Vienna Christmas markets. The team sends the TikTok links | Team, 2026-12-05; brief §6, §10, §12, §15 |
| LLM: Gemini 4 Hydrogen, model id `gemini-4-hydrogen` (checked with the team's key), thinking level `low` (default thinking sometimes took 30 s or returned nothing). Set `GEMINI_MODEL=gemini-4-hydrogen` next to `GEMINI_API_KEY` in `backend/.env` | Team, 2026-12-05; brief §7, §15 |
| TikToks reach the app through the trip's chat: a link sent in the chat appears in the trip's feed for everyone; the text next to it goes to the AI. A simple chat is now P0 | Team, 2026-12-05; brief §4, §5, §10, §11 |
| Demo TikTok links: 48 short links from the team (2026-12-05). Checked: 38 are videos that oEmbed accepts (they play); 10 are photo slideshows (`/photo/`), which TikTok doesn't let us embed, so the feed skips them; 1 slideshow was listed twice. They go into `backend/seed/vienna_links.txt` once the feed is merged | Team, 2026-12-05 |
| Shared LLM helper `backend/app/llm.py`: Gemini (google-genai) when `GEMINI_API_KEY` and `GEMINI_MODEL` are set in `backend/.env`; otherwise every AI feature uses its rule-based fallback | 2026-12-05 |
| Git: everyone works only on `main`; no feature/WIP branches or worktrees (`CLAUDE.md`) | Team, 2026-12-05 |

## 3. Open decisions

- **Anonymous polls hide per-option totals until they close** (my proposal, written into brief §8): otherwise the person next to you sees which total moved when you tapped. Same reason: live budget updates carry only counts.
- **Build and ngrok** (evaluated 2026-12-05, recommendation waiting for OK): ngrok stays the backend's public HTTPS address (WebSockets work; the free static domain keeps the URL in the app fixed; the free plan shows a warning page only to browsers, i.e. on the invite page). ngrok doesn't build the app. Expo Go is enough for development; one EAS build (free Expo account) adds the TikTok share button, one-tap invite links and real push. For the jury demo, both phones on USB, so nothing depends on venue Wi-Fi.
- **Reminders without our own build:** Expo Go on Android can't receive real push. Proposal: the app shows a notification itself when the reminder arrives over the live connection (works while the app is open or recently in the background); real push after P0, if time allows.
- Demo dates: 19–22 December assumed (the original proposal).
- App name. Placeholder: "Group Trip", Android package `ro.polihack.grouptrip.prototype`.
- Who has which role.

## 4. Next: plan

Each step is one vertical slice (backend + app + tests), tried on a phone before the next step starts (phone checks are deferred for now).

**Step 1. Make the app start; test the feed on a real phone** (brief §10: "test this first")
- [x] Missing packages, app entry, sample clips.
- [x] Tried in Expo Go over USB (2026-12-06, Samsung, Android): swipe, autoplay, play/pause work. The documented setup (player/v1 in an iframe of our own page) failed on every clip with SERVER_ERROR 2001 (its cookies count as third-party in the Android WebView); loading the player page itself works, so `src/PrototypeFeed.tsx` loads it directly first (the iframe stays as the fallback) and answers TikTok's cookie banner with "Decline optional cookies".
- [x] Decided: keep the player-per-page feed (it works on the phone).

**Step 2. P0: trip + invitation, with guest sessions**
- [x] Brief first: hosting decided, guest sessions, §9 additions.
- [x] Backend: tables, guest sessions, trips, join, invite page, live `member_joined`.
- [x] App: name → my trips → new trip → trip screen with invite → join by code or link.
- [ ] Try it with two phones. *(waits for the phone setup)*

**Step 3. P0: anonymous budget** (done in code; phone check waits)
- [x] `PUT /trips/{id}/budget`, `GET /trips/{id}/budget` (own amount only), `GET /trips/{id}/budget/status` (how many set + rounded range, only when at least 3 budgets are set).
- [x] App: private budget input, "3/4 budgets set", "under 800 lei/person", the "anonymous to the group, not to the server" explanation.
- [x] Tests: no response ever carries someone else's budget; fewer than 3 budgets → no range.

**Step 4. P0: anonymous vote, deadlines, reminders**
- [x] Polls with kind, anonymous flag, deadline; anyone can add options; one vote per person, changeable until the deadline.
- [x] Results are totals only. Names only for non-anonymous polls. People who haven't voted only as a number.
- [x] Scheduler: 3 reminders to non-voters before the deadline, then automatic closing; non-voters are left out (`abstain`). Live updates over WebSocket.
- [x] Reminders as notifications shown by the app (see open decisions); short deadlines (e.g. 2 minutes) for the demo.

**Step 5. P0: group chat + TikTok feed with voting** *(shape depends on the chat confirmation)*
- [x] Simple chat per trip (`messages` table, live over WebSocket). A TikTok link in a message → feed item: video id, AI extraction from the message text (place, category, price in lei, confidence; Pydantic-validated), geocoding.
- [x] `GET /trips/{id}/feed` (trip + collective feed of the destination), `POST /feed/{id}/react` (anonymous 👍/👎, totals only).
- [x] App: the feed with 👍/👎, "How much?", "Make it a vote". Confidence below 0.6 → confirm or correct the place with one tap.

**Step 6. P0: itinerary from votes**
- [x] `GET/POST /trips/{id}/itinerary`, `POST /feed/{id}/to-itinerary`, edit, move, delete; winners of closed activity/stay polls added automatically.
- [x] App: day-by-day plan, a "to schedule" bucket, source badges, "open in Maps", "Add to itinerary" in the feed.

**Step 7. P0: demo-ready**
- [x] Demo seed with the team's Vienna links, plus a script for the simulated members (join, set budgets, vote, "away for 3 days").
- [ ] Our own build on both phones (if chosen); full rehearsal of the §12 demo; fixes and polish.

**Step 8. P1** (done in code): "What you missed" → AI suggestions within the budget → expenses with "who owes whom" in lei.

**Step 9. P1, added by the team on 2026-12-06 (done in code, not yet tried on a phone; full spec in brief §16):**
- [x] Accounts with a phone number; invite by phone number ("Andrei invited you to Trip to Wien Xmas Market", Accept / Decline; "Send the link by SMS" when the number has no account yet); `demo invite-me --phone <number>` for the demo (brief §16.1).
- [x] Chat AI assistant: watches the chat; "do u wanna go to the X museum?" → in real time "Start a poll: Going to the X museum?" with Start poll / Not now (brief §16.2).
- [x] "Book & save" page: hotels, activities (with prices, "Reservation needed") and travel insurance (Allianz-Tiriac), "Fits everyone" against the anonymous group budget and a private "Fits your budget"; "Partner" labels, Book buttons (brief §16.3). Revenue: commission from the brands + a percentage of each insurance policy (brief §13).
- [ ] The final design (the team is preparing it), then a thorough test on the phones.
- [ ] The database gets new columns (`users.phone`, `messages.kind/payload`, table `trip_invites`): after pulling, run `python -m app.manage reset` (or `demo reset-demo --yes`) once.

**Step 10. Our own build with EAS:** done 2026-12-06 (development build, organization `weevo`, installed on Venci's phone; see §5). Still optional: the Firebase step for real push.

**Step 11. P2, only if time is left:** AI extraction of expenses and tasks from the chat, fuel per kilometre, Revolut link.

### Implementation choices (mine; say if you want something else)

- Backend: `uv`; SQLAlchemy 2 with asyncpg (psycopg 3's async mode doesn't run on Windows' default event loop); tables created from the models with `python -m app.manage reset` (no migrations during the hackathon, so a reset wipes the data); pytest against a separate `grouptrip_test` database; API errors carry short English codes (`invite_code_not_found`) that the app turns into Romanian messages.
- App: expo-router, TanStack Query, `expo-secure-store`, `react-native-webview`, `expo-sharing`. The prototype's visual style (paper, dark green ink, lime accent) unless the team's Figma says otherwise. If the backend forgets a token (e.g. after a reset), the app goes back to the name screen.
- AI: one backend module; prompts in English, user-facing text in Romanian; every output carries `confidence`; the provider can be swapped.

## 5. How to run

### Quick start: the app on a real phone (tested 2026-12-06 on Windows + an Android phone over USB)

This is the exact sequence that works. Three terminals (PowerShell; VS Code terminals are fine), all from the repo root.

**Terminal 1: Postgres + backend**
```powershell
# Postgres (portable, in %LOCALAPPDATA%\weevo-postgres; needed after every reboot; "another server might be running" = already up)
& "$env:LOCALAPPDATA\weevo-postgres\pgsql\bin\pg_ctl.exe" -D "$env:LOCALAPPDATA\weevo-postgres\data" -l "$env:LOCALAPPDATA\weevo-postgres\postgres.log" start
cd backend
.venv\Scripts\python -m app.demo reset-demo --yes --offline   # wipes ALL data, recreates the tables, seeds the 38 Vienna clips
.venv\Scripts\python -m uvicorn app.main:app --port 8000      # leave it running; http://localhost:8000/health → {"ok":true}
```
- Run `reset-demo` again after pulling a change to `backend/app/models.py` (new columns), and before every rehearsal. It deletes every account, so everyone creates theirs again in the app.
- No `uv` on PATH? Use `.venv\Scripts\python -m ...` as above (or `python -m uv run ...`). First time on a laptop: `uv sync` in `backend/` creates `.venv`; copy `.env.example` to `.env` and put the team's `GEMINI_API_KEY` in it (never commit it).

**Terminal 2: the phone + Metro**
```powershell
# Only in a NEW VS Code terminal: VS Code keeps an old PATH, so adb (winget) isn't found until this line runs.
$env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User")
adb devices                      # the phone must say "device" (not "unauthorized": unlock it, allow USB debugging)
adb reverse tcp:8000 tcp:8000    # phone → backend; REDO after replugging the phone or restarting adb/Metro
adb reverse tcp:8081 tcp:8081    # phone → Metro
cd mobile
npx expo start --localhost       # our own build (below). In Expo Go instead: npx expo start --go --localhost
```
Then press `a` (opens the app on the phone). After code changes the app refreshes itself; if it shows old screens, press `r`.
- `--localhost` matters: over Wi-Fi the phone often can't reach the laptop (firewall). Over USB everything goes through `adb reverse`.
- "Can't reach the server" in the app = `adb reverse tcp:8000 tcp:8000` is missing (check with `adb reverse --list`) or the backend isn't running.
- `mobile/.env` (gitignored, create it): `EXPO_PUBLIC_API_URL=http://localhost:8000` and `EXPO_PUBLIC_DEMO_TODAY=2026-12-18` (makes "What you missed" say "Tomorrow, 19 Dec"). Restart Metro after changing it.

**Terminal 3: the simulated friends (demo CLI, see `DEMO.md`)**
```powershell
cd backend
.venv\Scripts\python -m app.demo invite-me --phone 07xx xxx xxx   # Andrei creates "Trip to Wien Xmas Market" and invites that number
.venv\Scripts\python -m app.demo budgets --amounts 900,1500,1100  # Andrei, Bogdan, Carla set budgets in secret
.venv\Scripts\python -m app.demo --help                           # every other command
```
- Create the account in the app first (name + phone), with the same number. Phone format: `0722 123 456` or `+40 722 123 456` (a leading 0 = Romania; other countries need `+` and the country code).

**Which app is on the phone**
- **Our own development build** ("Group Trip (prototype)", installed from EAS, see below) is the normal way now: real app icon, TikTok share button, invite links, push (after the Firebase step). It still loads the code from Metro, so design and code changes need **no new build**; only new native packages do. If it asks to find nearby devices, deny it (we use USB).
- **Expo Go** still works for anyone without the build: `npx expo start --go --localhost`, then `a`.

**Known phone gotchas (all fixed in code, listed so nobody re-debugs them)**
- The TikTok player inside an iframe fails on Android with SERVER_ERROR 2001; `src/PrototypeFeed.tsx` loads the player page directly and answers TikTok's cookie banner by itself. Player diagnostics are logged in dev: `adb logcat -d | findstr "[player"`.
- `onPlayerError` 2005 TOO_MANY_REQUESTS on every clip (2026-12-06, after the redesign): the new bottom dock stacked a new feed screen on every "Feed" tap and each hidden feed kept its TikTok player loading, so TikTok saw several players at once. Fixed: a feed runs its player only while focused (`useIsFocused` in `ClipPager`), and the dock switches tabs instead of stacking (`openTab` in `src/TripChrome.tsx`). If 2005 still shows, the app says "TikTok is busy right now" (Try again / Open in TikTok) without the iframe retry. Later the same day TikTok refused both embed players (player/v1 2005, embed/v2 "watch it on TikTok") on every network, laptop browsers and a teammate's own carrier included, while TikTok's normal mobile page still played. So when the embed fails, `Player` switches to 'page' mode: the clip's TikTok page with a mobile Chrome user agent, everything but the <video> hidden (`VIDEO_ONLY`). Keep a screen recording of the feed playing as a demo backup.
- Gemini's free quota (~20 requests/day per model) runs out fast: the backend falls back to `gemini-3.5-flash`, then to rules (`backend/app/llm.py`). Rehearse with `GEMINI_MODEL=` empty in `backend/.env`.
- 2026-12-06 midday: `gemini-4-hydrogen` out of quota (429) and `gemini-3.5-flash` timing out (504); Venci's `backend/.env` now uses `GEMINI_MODEL=gemini-3.5-flash-lite` with `GEMINI_FALLBACK_MODELS=gemini-3.1-flash-lite,gemini-3.6-flash` (both lite models answered the chat-assistant cases correctly in 1-4 s). Probe which models answer with a short script calling `client.models.list()` and one `generate_content` per model.
- Gemini rejects a request deadline under 10 s (400 "Minimum allowed deadline is 10s"). Until 2026-12-06 every chat-assistant (6 s) and suggestions (8 s) AI call failed this way and only the rules answered; `llm.py` now always sends at least 10 s and keeps the shorter budget with its own asyncio limit.

### Reference (the original setup notes)

Run npm/npx from PowerShell or cmd: on the host laptop, `npx expo` started from Git Bash can't find `node`.

### PostgreSQL (both laptops)

Portable install in `%LOCALAPPDATA%\weevo-postgres`; start it after every reboot (PowerShell):

```
$PG = "$env:LOCALAPPDATA\weevo-postgres"
& "$PG\pgsql\bin\pg_ctl.exe" -D "$PG\data" -l "$PG\postgres.log" start
```

### Backend

```
cd backend
copy .env.example .env                 # once; then edit PUBLIC_BASE_URL when ngrok is set up
uv sync
uv run python -m app.manage reset      # first time, or to wipe all data
uv run pytest                          # 13 tests; needs Postgres running
uv run uvicorn app.main:app --port 8000 --reload
```

API docs while it runs: http://localhost:8000/docs

### Mobile app

```
cd mobile
npm install
npm test            # unit tests (Node's test runner)
npm run typecheck
npm start           # starts Metro; open the app in Expo Go
```

Phone on USB (USB debugging on):

```
adb reverse tcp:8081 tcp:8081   # Metro
adb reverse tcp:8000 tcp:8000   # backend
```

Then press `a` in the Metro terminal, or open `exp://127.0.0.1:8081` in Expo Go. The app calls `http://localhost:8000` unless `mobile/.env` sets `EXPO_PUBLIC_API_URL` (see `mobile/.env.example`).

**Shared team server through ngrok (2026-12-06).** Venci's laptop runs the one backend + Postgres for the whole team, exposed at **`https://disagree-unsigned-idly.ngrok-free.dev`** (Venci's free static ngrok domain; `backend/.env` has `PUBLIC_BASE_URL` set to it). On that laptop: `ngrok http --url=https://disagree-unsigned-idly.ngrok-free.dev 8000` in its own terminal, next to the backend; the laptop must stay awake and online. Check it: `https://disagree-unsigned-idly.ngrok-free.dev/health` gives `{"ok":true}` (a browser shows an ngrok "Visit site" page first; the app doesn't).
Teammates testing on their own phone + laptop: no backend or Postgres of their own. In `mobile/.env` set `EXPO_PUBLIC_API_URL=https://disagree-unsigned-idly.ngrok-free.dev`, phone on USB, `adb reverse tcp:8081 tcp:8081` only (no 8000), `npx expo start --localhost --clear`, press `a` (our development build). Everyone shares the same trips, chat and polls in real time. Demo CLI commands (`invite-me`, `budgets`, `reset-demo`) run on Venci's laptop.

### Our own Android build (EAS, free Expo account)

**Done on 2026-12-06:** Expo organization `weevo` (owner of the project `@weevo/group-trip-prototype`, project id in `mobile/app.json`), a development build installed on Venci's phone. To install it on another phone: open the build's page on expo.dev (weevo → group-trip-prototype → Builds → the latest Android development build) on that phone and install the APK (allow "install unknown apps"). To build yourself: ask Venci to invite your Expo account to the `weevo` organization, then `npx eas-cli login` (the browser login, "Continue with Google" works) and `npx eas-cli build -p android --profile development` from `mobile/`. Rebuild only after adding a native package or changing `app.json` plugins.

Everything is prepared in `mobile/` (`expo-dev-client`, `eas.json`, the `expo-notifications` plugin, push-token registration). From PowerShell in `mobile/`:

```
npx eas-cli login                                        # the team's free Expo account
npx eas-cli init                                         # once: creates the EAS project, writes expo.extra.eas.projectId into app.json; commit that
npx eas-cli build -p android --profile development       # dev client APK, ~15 min in the free queue
```

Install the APK: open the link/QR code `eas build` prints on the phone (allow "install unknown apps"), or download the `.apk` and `adb install <file>.apk`. Then run Metro for the dev client (not Expo Go):

```
npm start              # the dev client on the phone connects to Metro (adb reverse tcp:8081 tcp:8081 over USB)
```

The development build reads `mobile/.env` through Metro, like Expo Go. A stand-alone APK that needs no Metro (the demo build): from `mobile/`, `npx eas-cli build -p android --profile preview`. The `preview` profile in `eas.json` bakes in `EXPO_PUBLIC_API_URL=https://disagree-unsigned-idly.ngrok-free.dev` and `EXPO_PUBLIC_DEMO_TODAY`, and sets `APP_VARIANT=preview`, which `app.config.js` turns into its own Android package (`ro.polihack.grouptrip.prototype.preview`, "Group Trip (preview)"): it installs next to the development build. It has no dev menu or gear button. It needs Venci's laptop running the backend + ngrok. (`.env` files are gitignored, so EAS never sees them.)

What the own build adds over Expo Go: the TikTok share target, one-tap `grouptrip://` invite links, and real push for poll reminders. In Expo Go none of the push code runs; reminders still arrive over the live connection.

**Optional, only for real push (reminders while the app is closed):** Android push goes through FCM. Create a Firebase project, add an Android app with package `ro.polihack.grouptrip.prototype`, download its `google-services.json` into `mobile/`, set `"googleServicesFile": "./google-services.json"` under `expo.android` in `app.json`, then upload an FCM V1 service-account key (Firebase → Project settings → Service accounts → Generate new private key) with `npx eas-cli credentials` (Android → development/preview → Google Service Account → FCM V1), and rebuild. Without it, `getExpoPushTokenAsync` fails quietly and nothing else changes. Commit `google-services.json` (EAS builds from git; it holds no secret), but never the service-account key.

### One-time setup (the team does it later)

- Phones: Developer options → USB debugging on; Expo Go from Google Play.
- `adb`: `winget install -e --id Google.PlatformTools`
- ngrok: `winget install -e --id Ngrok.Ngrok`, a free ngrok account, `ngrok config add-authtoken <your token>`, and claim the free static domain.
