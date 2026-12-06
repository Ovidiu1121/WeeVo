# Jury demo runbook (brief §12, 3–4 minutes)

Five friends go to the Vienna Christmas markets, "Trip to Wien Xmas Market" (19–22 Dec).

| Who | Device | Name in the app |
|---|---|---|
| Presenter | Phone A, on USB | **Ana** (use your own name and change it everywhere below) + her real phone number |
| Second presenter: the member who "hasn't opened the app for 3 days" | Phone B, on USB | **Dana** + her real phone number |
| Operator at the laptop: the three simulated friends. **Andrei** is the organiser who invites the presenters | `app.demo` CLI | **Andrei**, **Bogdan**, **Carla** |

The CLI (`backend/app/demo.py`) drives the running backend over HTTP as Andrei, Bogdan and Carla. Their sessions are
saved in `backend/.demo_sessions.json`. That file holds tokens and isn't in `.gitignore` yet, so never commit
it. Every command prints what happened in English and exits non-zero on errors.

## 0. The operator's terminal (PowerShell)

```powershell
cd C:\path\to\WeeVo\backend
. $env:LOCALAPPDATA\weevo-tools\env.ps1          # only on a laptop whose tools aren't on PATH
$env:UV_LINK_MODE = "copy"                        # hardlinks fail on this laptop
function demo { uv run python -m app.demo @args } # so every step below is `demo ...`
demo --help                                       # every command; `demo <command> --help` for its options
```

The defaults are the backend at `http://127.0.0.1:8000` (not `localhost`: on Windows that tries IPv6 first and adds
about 2 s to every command) and the database from `DATABASE_URL` (the default local `grouptrip` database is fine).
Use `--base-url` for another backend. Make the font big: the jury may see this window.

## 1. Before the demo (T−30 min), in this order

1. **Postgres up:**
   `& "$env:LOCALAPPDATA\weevo-postgres\pgsql\bin\pg_ctl.exe" -D "$env:LOCALAPPDATA\weevo-postgres\data" -l "$env:LOCALAPPDATA\weevo-postgres\postgres.log" start`
2. **Backend config:** on localhost the defaults are fine (the local `grouptrip` database, `PUBLIC_BASE_URL=http://localhost:8000`).
   For the AI, `backend/.env` must hold `GEMINI_API_KEY=<key>` and `GEMINI_MODEL=gemini-4-hydrogen` (without them the AI
   uses its rules; the demo texts are made to work with the rules too). Then `uv sync`.
   > **Gemini quota:** the free tier allows about 20 requests per day per model, and one full run uses 6–10.
   > When `gemini-4-hydrogen` runs out (or fails), the backend moves on to `GEMINI_FALLBACK_MODELS`
   > (default `gemini-3.5-flash`), then to the rule-based answers: the demo never breaks, only gets less clever.
   > Still, rehearse with the AI off (`GEMINI_MODEL=` empty, restart the backend) to save the quota for the jury.
   > Never reseed the feed with the AI on: use `demo reset-demo --yes --offline`, or empty `GEMINI_MODEL` first.
3. **Clean database + collective feed:** `demo reset-demo --yes`. This wipes every table, then seeds the 38 Vienna
   clips of "Everyone" (about 30 s with internet; `--offline` takes about 12 s, with no AI and no geocoding). Expected output:
   `Collective feed "Vienna": 38 clips added, 10 skipped (photo slideshows)`.
4. **Backend up**, with no `--reload`: `uv run uvicorn app.main:app --port 8000`. Check it with `curl http://localhost:8000/health` → `{"ok":true}`.
   Restart it after every `reset-demo`.
5. **App config:** `mobile/.env`:
   ```
   EXPO_PUBLIC_API_URL=http://localhost:8000
   EXPO_PUBLIC_DEMO_TODAY=2026-12-18
   ```
   `EXPO_PUBLIC_DEMO_TODAY` makes "What you missed" say "Tomorrow, 19 Dec: …". It's read when Metro bundles, so restart Metro after changing it.
6. **Phones on USB:** USB debugging on, `adb devices` lists both. For **each** phone:
   ```
   adb -s <serial> reverse tcp:8000 tcp:8000    # backend
   adb -s <serial> reverse tcp:8081 tcp:8081    # Metro (not needed with the EAS build)
   ```
7. **The app:** from PowerShell, `cd mobile; npx expo start`, then open `exp://127.0.0.1:8081` in Expo Go on both phones
   (or install our EAS build). On each phone, on "Create your account", enter the name (Ana / Dana) **and the phone number** (the one you will give the operator in step 2) and stop on "My trips". Check that "Invitations" is empty.
   Allow notifications, sound on, Do Not Disturb off, screen timeout ≥ 10 min.
8. **Rehearse once without phones** (section 4), then run `demo reset-demo --yes` again, restart the backend, and create the two accounts (name + phone) on the phones again.
9. **Phone A's clipboard** for step 4: a TikTok link and a text the AI understands. For example:
   `Look, the Schönbrunn market! Mulled wine 5€, shall we go? https://www.tiktok.com/@romina_munteanu/video/7709184571949993238`
   (`demo clips` lists every playable video with its full link).

## 2. The demo, step by step

Times are cumulative. **Bold** lines are what the operator types, at the moment shown.

### Step 1: hook (0:00–0:15)
Show the screenshot of the WhatsApp group with 200 unread messages. "Anyone who has organized a group trip knows what this looks like."

### Step 2: create and invite (0:15–0:35)
- Both phones already have an account with their phone number (section 1.7). The presenter says: "A friend invites me by my phone number."
- Operator, with the presenters' two numbers (any format, e.g. `0722 123 456` or `+40 722 123 456`):
  **`demo invite-me --phone "<Ana's number>" --phone "<Dana's number>"`**
  Andrei creates "Trip to Wien Xmas Market" (Vienna, 19–22 Dec 2026), invites both numbers, and Bogdan and Carla join it by its code.
- Phones A and B: within 5 seconds "My trips" shows **Invitations**: "Andrei invited you to Trip to Wien Xmas Market". Tap **Accept**: the trip opens.
  Dana stays on the trip screen until step 6. Phone A shows live that the others joined (5 members).
- Optional: on phone A, **Invite by phone number** with a number that has no account shows "Not on WeeVo yet" and **Send the link by SMS**.

### Step 3: anonymous budget (0:35–1:15)
- Phones A and B: in "Anonymous budget" type an amount (e.g. 1200 and 1000), then **Save my budget**.
- Operator: **`demo budgets --amounts 900,1500,1100`** (Andrei 900, Bogdan 1500, Carla 1100).
  Output: `5/5 budgets set; group: under 1,000 lei/person`. The phones show "5/5 budgets set".
- Phone A: **View suggestions**: the stays fit everyone's budget. "Nobody had to say how much they have."
  Optional: pick 2 and tap **Make it a vote** (a 24-hour poll that Dana will find in "What you missed" as still open).

### Step 4: TikTok feed (1:15–2:15)
- Operator, **as soon as the presenter starts step 4**, starts the vote of step 5 so its 2-minute deadline lands at the end of step 5:
  **`demo poll --as Bogdan "Albertina Museum, yes or no?" --options "Yes,No" --minutes 2`** (anonymous, kind activity)
  The phones get "New poll" live. Nobody needs to look at it yet. **Note the poll id** it prints (`started poll <id>`): step 5 needs it.
- Phone A: **Chat**, paste the link and text from the clipboard, send. Within seconds the clip shows in **TikTok feed** → "Our trip", with the place found by the AI ("Weihnachtsmarkt Schloss Schönbrunn") and **How much?** (25 lei).
  (A real share from TikTok into the app isn't possible yet; see section 5.)
- Operator, while the presenter opens the feed: **`demo chat-sample`**. Bogdan and Carla send 3 clips with a place and a price:
  Spittelberg, punch 6€ (30 lei); langos at Naschmarkt, 5€; skating at Rathausplatz, 12€.
- Phone A: swipe through "Our trip", then **Everyone** (the 38 seeded clips), tap 👍 / 👎, then on a clip **Add to itinerary**.
- Operator: **`demo react`** (Bogdan and Carla give 👍 to the newest clip). Totals only, never who.

### Step 5: anonymous vote with a deadline (2:15–2:55)
- Phone A: **View polls** → "Albertina Museum, yes or no?". Vote **Yes**. "The result is anonymous: only the totals show."
- Operator: **`demo vote-all --option Yes --poll <id>`** (the id `demo poll` printed in step 4; without `--poll` it takes the
  newest open poll, which is the wrong one if the presenter made another poll meanwhile) → `4/5 voted; 1 haven't yet`.
- Phone B (Dana) does **not** vote. At about 1:00, 1:30 and 1:48 after the poll started, the app reminds her ("Time to vote"). Show the banner.
  Phone A may get the first reminder too, if Ana hasn't voted yet. That's fine.
- At 2:00 the poll closes by itself. The totals appear, and "Albertina Museum" goes into the itinerary because Yes won.
- Operator, during this step (Dana's summary needs these before step 6):
  **`demo expense --as Bogdan "Accommodation" 1200 --split equal`** (Dana now owes 240 lei)
  **`demo plan --as Carla "Christkindlmarkt am Rathausplatz" --day 2026-12-19 --time 18:00`** (for "Tomorrow")
  **`demo away --name Dana --days 3`** (Dana "hasn't opened the app since 3 days ago")

### Step 6: "What you missed" (2:55–3:25)
- Phone B: back to "My trips", then tap the trip. At the top: **What you missed**, since 3 days ago:
  what was decided (Albertina Museum: Yes), how much she owes (240 lei), what she still has to vote on, and "Tomorrow, 19 Dec: Christkindlmarkt am Rathausplatz at 18:00".
- Don't tap **Got it** before this moment. Tapping it ends the summary.

### Step 7: closing (3:25–3:45)
- Phone A: **View itinerary**: the day-by-day plan (19 Dec 18:00 Christkindlmarkt; the museum from the vote; the clip from the feed).
  Then **View expenses** → "Who owes whom".
- Pitch and business model (brief §13).

## 3. Fallbacks for every risky moment

| Moment | What can go wrong | Do this |
|---|---|---|
| Step 2 | The invite doesn't show on a phone | Check that the number typed in `invite-me` is the one in that phone's account (the CLI says "no account yet" otherwise). Pull down on "My trips" to refresh. A wrong number: `invalid_phone` (use the international format). Both: run `invite-me` again, it creates a new trip. |
| Step 2 | `phone_taken` when creating an account | Another account (a rehearsal) already has that number: `demo reset-demo --yes`, restart the backend. |
| Step 2 | `The backend does not answer` | Start uvicorn (section 1.4), or check `--base-url`. |
| Step 2 | A phone doesn't reach the backend | Run `adb -s <serial> reverse tcp:8000 tcp:8000` again (it's lost when the cable is unplugged). |
| Step 3 | `budget_needs_three_members` | The CLI members haven't joined yet. Run `demo invite-me` first. |
| Step 3 | Suggestions are slow or the LLM is down | After about 8 s they fall back to the curated list by themselves. Keep talking about the "under X lei" range. |
| Step 4 | The TikTok player fails or freezes | The clip's card stays, with place, price, 👍/👎 and **Open in TikTok** / **Retry**. Swipe on: the point is the extracted place and the vote, not playback. |
| Step 4 | No share from TikTok | Paste the link into the chat (as above), or the operator sends it: `demo chat --as Bogdan "Let's go to Schönbrunn, mulled wine 5€" --clip 1`. |
| Step 4 | No internet (venue Wi-Fi down) | Everything runs on USB: backend on localhost, `adb reverse`, the seed already in the database, and the CLI sends full links that need no network. Only playback needs internet: use the phone's mobile data, or show the cards. |
| Step 4 | The LLM is down or slow | Without Gemini the rules read the place and the price. The demo texts are tested against the rules (`tests/test_demo.py`). To force the rules: empty `GEMINI_API_KEY` in `backend/.env` and restart the backend. |
| Step 4 | `The feed is still empty` from `demo react` | The clips take a few seconds. Run it again. |
| Step 5 | The deadline lands at the wrong moment | Show the closing in step 7 instead. A new short poll: `demo poll --as Bogdan "Albertina Museum, yes or no?" --minutes 1`. The app's own preset is "2 minutes (demo)" (**New poll** → **Closes in**). |
| Step 5 | `poll_closed` from `vote-all` | It already closed. Vote on a new one (`--poll latest` takes the newest open poll, `--poll <id>` a specific one). |
| Step 5 | No reminder banner (Expo Go has no real push) | The app shows the reminder itself while it's open. Otherwise show "Time to vote" on the trip screen. |
| Step 6 | "What you missed" doesn't show | Run `demo away --name Dana --days 3` again, then in Metro press `r` to reload (this clears the app's cache), and open the trip. The summary is read when the trip opens, at most once a minute. |
| Step 6 | "Tomorrow" is missing | `EXPO_PUBLIC_DEMO_TODAY=2026-12-18` wasn't bundled (restart Metro), or the `demo plan ... --day 2026-12-19` step was skipped. |
| Any | The backend crashed | Restart uvicorn. The data is in Postgres. |
| Between rehearsals | Start over | `demo reset-demo --yes`, restart the backend. The phones go back to the name screen. |

## 4. Rehearsal without phones (about 3 minutes)

Every person is simulated, so the operator can check the whole flow alone. `demo digest --as Dana` prints what
Dana's phone would show.

```powershell
demo reset-demo --yes                      # then restart the backend
demo new-trip --as Ana                     # prints the invite code
demo status                                # shows the code again
demo join <CODE> --names "Dana"
demo join <CODE> --names "Bogdan,Carla"
demo budgets --as "Bogdan,Carla,Ana,Dana" --amounts 900,1500,1200,1000
demo chat-sample --as "Bogdan,Carla"
demo poll --as Bogdan "Albertina Museum, yes or no?" --minutes 1   # prints the poll id
demo vote-all --option Yes --poll <id> --except Dana
demo react --as "Bogdan,Carla"
demo expense --as Bogdan "Accommodation" 1200 --split equal
demo plan --as Carla "Christkindlmarkt am Rathausplatz" --day 2026-12-19 --time 18:00
demo away --name Dana --days 3
# wait for the poll to close (1 min), then:
demo status
demo digest --as Dana --today 2026-12-18
```

To rehearse the phone invite alone, create an account with a phone number (e.g. `curl -X POST http://localhost:8000/auth/guest -H "Content-Type: application/json" -d '{"name":"Dana","phone":"0722123456"}'`), run `demo invite-me --phone 0722123456`, and the invite is returned by `GET /me/invites` for Dana.

## 5. Known gaps (for the team)

- **Sharing from TikTok into the app isn't implemented:** `mobile/src/features/chat/IncomingShare.tsx` is still a stub that renders nothing. Even the EAS build only gets the share sheet entry. In the demo the link is pasted into the chat (same pipeline, same AI extraction).
- `backend/.demo_sessions.json` isn't covered by `.gitignore` yet.
