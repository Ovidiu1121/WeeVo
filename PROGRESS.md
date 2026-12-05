# PROGRESS: group trip app (PoliHack Cluj)

Last updated: 2026-12-05 (Saturday). Judging: Sunday 2026-12-06.
Status: **step 1 code done: the app starts in Expo Go with the feed prototype. Its phone check waits until the phones are set up (the team does that later). Step 2 waits for the team's OK, including the brief §9 additions.**

- Source of truth: [Group_trip_app_prompt_final.md](Group_trip_app_prompt_final.md) (product, MVP scope, data model, API, anonymity rules). This file only tracks progress.
- Rules from the brief: P0 → P1 → P2, strictly. Finish one feature before starting the next. Any change to the stack, data model or API goes into the brief first, then into code.
- After every finished step: commit, push, update this file.

## 1. Done

| What | Where | State |
|---|---|---|
| Team brief. Own Postgres, own authentication and FastAPI WebSockets decided; data model and API (§9) approved | `Group_trip_app_prompt_final.md` | Done |
| Expo SDK 58 app: React Native 0.88.1, React 19.3, TypeScript 6 (strict), Android only. Step 1 added the missing packages (`react-native-webview`, `react-native-safe-area-context`, `expo-sharing`, at SDK 58 versions) and the `App.tsx` entry; `npm start` opens it in Expo Go | `mobile/` | Done (step 1) |
| Android share intent: `expo-sharing` config plugin that accepts `text/plain` shares (the TikTok link). In SDK 58 the shared link is read with `useIncomingShare()` (experimental API). The generated manifest has the `SEND` / `text/plain` filter (checked with `npx expo config --type introspect`). Needs a development build; Expo Go can't receive shares | `mobile/app.json` | Config verified, not tried on a phone |
| Vertical feed prototype: one clip per page (`FlatList` paging). The TikTok Embed Player (`https://www.tiktok.com/player/v1/{id}`, muted autoplay, no controls, caption shown) runs in a WebView only on the visible page; the other pages show a text card. The WebView gets no touches, so vertical swipes stay with the list. Tap = play/pause through `postMessage`. Error fallback: retry button, 15 s load timeout. ↑/↓ buttons, "TikTok ↗" link, Romanian UI. Step 1 fixed the empty-list crash and the RN 0.88 type errors | `mobile/src/PrototypeFeed.tsx` | Typechecks and bundles for Android; not tried on a phone |
| Sample clips: 2 public Budapest Christmas market clips, TikTok's documentation sample, and 1 clip that doesn't exist (to see the error screen) | `mobile/src/sampleClips.ts` | Done (step 1) |
| TikTok link helpers: find the link in shared text, read the video id and the @author from a URL; 4 unit tests | `mobile/src/tiktok.ts`, `mobile/tests/tiktok.test.mjs` | Done (step 1) |

### Still open

- The brief's first test (WebView swipe on a real phone, §10 and §14) waits for the phone setup.
- No backend yet.
- `npm audit` reports 3 moderate issues in dependencies. Left alone: `npm audit fix --force` would break the SDK 58 versions.

### Found in step 1: TikTok oEmbed no longer returns caption, author or thumbnail

Checked 2026-12-05 on 3 public clips: `https://www.tiktok.com/oembed?url=...` returns only `embed_product_id` (the video id) and a `player/v1` iframe, whatever the User-Agent. Brief §10 assumes oEmbed gives the caption, author and thumbnail, and the AI extraction (§11) reads the caption. Needs a team decision before step 5 (see open decisions). Until then the feed shows a text card where a thumbnail would be; the player itself shows the caption.

### Host laptop (checked 2026-12-05)

- Present: Node 26.13, npm 11.20, Python 3.12.10, uv 0.11, JDK 25, git, winget. 757 GB free disk, 15 GB RAM.
- Missing: PostgreSQL, Android platform-tools (`adb`), ngrok, Android Studio / Android SDK.
- `JAVA_HOME` points at the JDK installer (`.msi`), not at a JDK folder. Local Android builds would fail.
- The repo sits in a OneDrive-synced Desktop folder, and Windows long paths are off. OneDrive would sync tens of thousands of `node_modules` files, and local Android builds there can fail (locked files, paths over 260 characters).

## 2. Decisions

| Decision | Source |
|---|---|
| Mobile: React Native + Expo | Brief §7, §15 (decided) |
| Backend: Python 3.12, FastAPI, Pydantic; own Postgres; own authentication; realtime over FastAPI WebSockets; no Supabase | Brief §7, §15 (decided) |
| Data model and main API of §9 | Brief §9 (approved) |
| Anonymity rules (§8) are enforced only in the backend. Individual budgets and anonymous voters never go into an LLM prompt | Brief §7, §8, §11 |
| Scheduler: APScheduler. Geocoding: OpenStreetMap Nominatim (free, no key). Push: Expo Notifications (FCM on Android) | Brief §7 (proposed stack, followed as written) |
| Hosting: FastAPI runs on a team laptop and is exposed to the phones through ngrok | Team, 2026-12-05 (to be written into brief §7 and §15 in step 2) |
| "Join in one tap" = guest sessions: a display name plus a random access token kept in the phone's secure storage. No email, no password | Team, 2026-12-05 (brief §9 additions in step 2) |
| Testing: a phone on USB through `adb reverse`; remote phones through ngrok | Team, 2026-12-05 |
| Test data: public sample TikTok clips until the demo set (20–30 Budapest Christmas clips) is ready | Team, 2026-12-05 |

## 3. Open decisions

From brief §15:
- App name. Placeholder for now: "Group Trip", Android package `ro.polihack.grouptrip.prototype`.
- LLM provider, and who pays for the key. Until then the AI code sits behind one module with a rule-based fallback.
- Default `silence_rule` for new polls: `agree` or `abstain`.
- Demo destination and dates (proposal: Budapest, 19–22 December).
- Who has which role.

New, found in step 1 (blocks step 5):
- Where the AI gets the clip's text, now that oEmbed has no caption. (a) Whoever shares types the place or a few words in one field, and the AI turns it into place, category and price. (b) Captions copied by hand into the demo set, so the AI extraction runs on real captions. (c) Reading the caption from TikTok's page is scraping, which brief §10 rules out. Proposal: (a) + (b), plus any text TikTok puts in the share itself.

New, asked together with the plan:
- Development build in the cloud (EAS, free Expo account) or locally (Android Studio). Local builds also mean moving the repo out of OneDrive.
- Real push for reminders (Expo account + Firebase project) or in-app reminders only.
- The brief §9 additions listed under step 2.

## 4. Next: plan (proposed, waiting for the team's OK)

Each step is one vertical slice (backend + app + tests), tried on a phone before the next step starts.

**Step 1. Make the app start; test the feed on a real phone** (brief §10: "test this first")
- [x] Add the missing packages with `npx expo install`, the app entry, 3 public sample clips.
- [ ] Run it in Expo Go over USB (`adb reverse`). Check swipe, autoplay, play/pause, the error fallback. *(waits for the phone setup)*
- [ ] Decide: keep the player-per-page feed, or switch to the §14 fallback (thumbnail in the feed, player opens on tap).

**Step 2. P0: trip + invitation, with guest sessions**
- [ ] Brief first: hosting decided, plus the §9 additions below.
- [ ] Backend in `backend/`: FastAPI app, Postgres tables for all of §9, guest sessions, `POST /trips`, `POST /trips/join`, `GET /trips`, `GET /trips/{id}`, `WS /trips/{id}/live` (member joined).
- [ ] App: name screen → my trips → create a trip (name, destination, dates) → trip screen with the invite code and a share button → join by link or code.
- [ ] Invite link `https://<ngrok domain>/j/<code>`: a FastAPI page that opens the app (`grouptrip://join/<code>`). Typing the code is the fallback.

**Step 3. P0: anonymous budget**
- [ ] `PUT /trips/{id}/budget`, `GET /trips/{id}/budget` (your own amount only), `GET /trips/{id}/budget/status` (how many set + rounded range, only when at least 3 budgets are set).
- [ ] App: private budget input, „3/4 bugete setate", „sub 800 lei/persoană", the "anonymous to the group, not to the server" explanation.
- [ ] Tests: no response ever carries someone else's budget; fewer than 3 budgets → no range.

**Step 4. P0: anonymous vote, deadlines, reminders**
- [ ] Polls with kind, anonymous flag, deadline and `silence_rule`; anyone can add options; one vote per person, changeable until the deadline.
- [ ] Results are totals only. Names only for non-anonymous polls. People who haven't voted only as a number.
- [ ] Scheduler (every few seconds): reminders to non-voters (halfway and near the end), automatic closing at the deadline with `silence_rule` applied, live updates over WebSocket.
- [ ] Reminders: in-app banner and notification; real push (Expo + FCM) if the accounts exist.
- [ ] Short deadlines (e.g. 2 minutes) for the demo.

**Step 5. P0: TikTok feed with voting**
- [ ] `POST /trips/{id}/feed`: resolve the short link → oEmbed (video id, caption, author, thumbnail) → AI extraction (place, category, price in lei, confidence; validated with Pydantic) → geocoding. The clip shows up at once; the AI result follows over WebSocket.
- [ ] `GET /trips/{id}/feed` (trip feed + collective feed of the destination), `POST /feed/{id}/react` (anonymous 👍/👎, totals only).
- [ ] App: the step 1 feed with the overlay buttons 👍/👎, „Cât costă?" (AI price, and whether it fits the group's rounded range), „Fă din asta un vot" (yes/no poll linked to the clip). Share from TikTok (development build) or paste a link (works everywhere). Confidence below 0.6 → confirm or correct the place with one tap.

**Step 6. P0: itinerary from votes**
- [ ] `GET/POST /trips/{id}/itinerary`, `POST /feed/{id}/to-itinerary`, edit, move and delete. The winner of a closed activity or stay poll is added automatically.
- [ ] App: day-by-day plan built from the trip dates, a "to schedule" bucket, source badges (vote / TikTok / manual), "open in Maps" for each place, and „Adaugă în itinerariu" in the feed.

**Step 7. P0: demo-ready**
- [ ] Demo seed data and a small script for the simulated members (join, set budgets, vote, "away for 3 days").
- [ ] Development build with the share intent (and push) on both phones. Full rehearsal of the §12 demo; fixes and polish.

**Step 8. P1, in this order:** „Ce ai ratat" (`GET /trips/{id}/digest`: data from the database, the LLM only writes the 3–5 lines) → AI suggestions within the budget (code drops anything above the group cap) → expenses with "who owes whom" in lei.

**Step 9. P2, only if time is left:** chat with AI decision extraction, fuel per kilometre, Revolut link.

### Brief §9 additions needed from step 2 on (to approve)

- Data: `users.token_hash` (hash of the guest token), `created_at` on every table (needed by „Ce ai ratat"), `polls.created_by`, `polls.closed_at`, `polls.winning_option_id`, `polls.reminders_sent`, `feed_items.confidence`.
- Supporting endpoints: `POST /auth/guest`, `GET /me`, `PATCH /me`, `PUT /me/push-token`, `GET /trips`, `GET /trips/{id}`, `GET /trips/{id}/budget` (own amount only), `GET /trips/{id}/polls`, `GET /polls/{id}`, `POST /polls/{id}/options`, `PATCH /feed/{id}` (confirm or correct what the AI extracted), `PATCH /itinerary/{id}`, `DELETE /itinerary/{id}`, `POST /trips/{id}/seen` (updates `last_seen_at`), `GET /j/{code}` (invite page).

### Implementation choices (mine; say if you want something else)

- Backend: `uv` for the virtualenv and packages; SQLAlchemy 2 with psycopg 3; tables created from the models, plus a reset-and-seed script (no migrations during the hackathon); pytest against a separate local test database; httpx for oEmbed, Nominatim and Expo push.
- App: expo-router (screens and invite deep links), TanStack Query for server data, `expo-secure-store` for the token, `react-native-webview`, `expo-sharing`, `expo-notifications`. The prototype's visual style stays unless the team's Figma says otherwise.
- AI: one backend module; prompts in English, user-facing text in Romanian; every output carries `confidence`; the provider can be swapped.

## 5. How to run

This section grows with every step.

### Mobile app (from step 1)

Run npm and npx from PowerShell or cmd. On the host laptop, `npx expo` started from Git Bash can't find `node`.

```
cd mobile
npm install
npm test            # unit tests (Node's test runner)
npm run typecheck
npm start           # starts Metro; open the app in Expo Go
```

Phone on USB (USB debugging on): `adb reverse tcp:8081 tcp:8081`, then press `a` in the Metro terminal, or open `exp://127.0.0.1:8081` in Expo Go.

### One-time setup (the team does it later)
- Phones: Developer options → USB debugging on; Expo Go from Google Play.
- `adb`: `winget install -e --id Google.PlatformTools`
- ngrok: `winget install -e --id Ngrok.Ngrok`, a free ngrok account, `ngrok config add-authtoken <your token>`, and claim the free static domain (the app needs a backend URL that doesn't change).
- PostgreSQL: installed in step 2.
