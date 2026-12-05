# Jury demo runbook (brief §12, 3–4 minutes)

Four friends go to the Vienna Christmas markets, „Viena, 19–22 decembrie”.

| Who | Device | Name in the app |
|---|---|---|
| Presenter: the organiser | Phone A, on USB | **Ana** (use your own name and change it everywhere below) |
| Second presenter: the member who „hasn't opened the app for 3 days” | Phone B, on USB | **Dana** |
| Operator at the laptop: the two simulated friends | `app.demo` CLI | **Bogdan**, **Carla** |

The CLI (`backend/app/demo.py`) drives the running backend over HTTP as Bogdan and Carla. Their sessions are
saved in `backend/.demo_sessions.json`. That file holds tokens and isn't in `.gitignore` yet, so never commit
it. Every command prints what happened in Romanian, with English in brackets, and exits non-zero on errors.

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
   > Rehearse with the AI off (`GEMINI_MODEL=` empty, restart the backend) and switch it on only for the real run.
   > Never reseed the feed with the AI on: use `demo reset-demo --yes --offline`, or empty `GEMINI_MODEL` first.
3. **Clean database + collective feed:** `demo reset-demo --yes`. This wipes every table, then seeds the 38 Vienna
   clips of „Toată lumea” (about 30 s with internet; `--offline` takes about 12 s, with no AI and no geocoding). Expected output:
   `Feed-ul colectiv „Viena”: 38 clipuri adăugate, 10 sărite (slideshow-uri foto)`.
4. **Backend up**, with no `--reload`: `uv run uvicorn app.main:app --port 8000`. Check it with `curl http://localhost:8000/health` → `{"ok":true}`.
   Restart it after every `reset-demo`.
5. **App config:** `mobile/.env`:
   ```
   EXPO_PUBLIC_API_URL=http://localhost:8000
   EXPO_PUBLIC_DEMO_TODAY=2026-12-18
   ```
   `EXPO_PUBLIC_DEMO_TODAY` makes „Ce ai ratat” say „Mâine, 19 dec.: …”. It's read when Metro bundles, so restart Metro after changing it.
6. **Phones on USB:** USB debugging on, `adb devices` lists both. For **each** phone:
   ```
   adb -s <serial> reverse tcp:8000 tcp:8000    # backend
   adb -s <serial> reverse tcp:8081 tcp:8081    # Metro (not needed with the EAS build)
   ```
7. **The app:** from PowerShell, `cd mobile; npx expo start`, then open `exp://127.0.0.1:8081` in Expo Go on both phones
   (or install our EAS build). On each phone, enter the name (Ana / Dana) and stop on „Excursiile mele”.
   Allow notifications, sound on, Do Not Disturb off, screen timeout ≥ 10 min.
8. **Rehearse once without phones** (section 4), then run `demo reset-demo --yes` again, restart the backend, and enter the names on the phones again.
9. **Phone A's clipboard** for step 4: a TikTok link and a text the AI understands. For example:
   `Uitați, târgul de la Schönbrunn! Vin fiert 5€, mergem? https://www.tiktok.com/@romina_munteanu/video/7709184571949993238`
   (`demo clips` lists every playable video with its full link).

## 2. The demo, step by step

Times are cumulative. **Bold** lines are what the operator types, at the moment shown.

### Step 1: hook (0:00–0:15)
Show the screenshot of the WhatsApp group with 200 unread messages. „Cine a organizat o vacanță în grup știe cum arată asta.”

### Step 2: create and invite (0:15–0:35)
- Phone A: **Excursie nouă**. Name `Viena, 19–22 decembrie`, Destinația `Viena`, Plecarea 19.12.2026, Întoarcerea 22.12.2026, then **Creează excursia**. The invite code is on screen; say it aloud.
- Phone B: **Am un cod de invitație**, type the code, **Intră în excursie**. Dana stays on the trip screen until step 6.
- Operator, right after Dana is in:
  **`demo join <COD> --names "Bogdan,Carla"`**
  Phone A shows live that Bogdan and Carla joined (4 members).

### Step 3: anonymous budget (0:35–1:15)
- Phones A and B: in „Buget anonim” type an amount (e.g. 1200 and 1000), then **Salvează bugetul meu**.
- Operator: **`demo budgets --amounts 900,1500`** (Bogdan 900, Carla 1500).
  Output: `4/4 bugete setate; grupul: sub 1.000 lei/persoană`. The phones show „4/4 bugete setate”.
- Phone A: **Vezi sugestiile**: the stays fit everyone's budget. „Nimeni n-a trebuit să spună cât are.”
  Optional: pick 2 and tap **Fă un vot cu ele** (a 24-hour poll that Dana will find in „Ce ai ratat” as still open).

### Step 4: TikTok feed (1:15–2:15)
- Operator, **as soon as the presenter starts step 4**, starts the vote of step 5 so its 2-minute deadline lands at the end of step 5:
  **`demo poll --as Bogdan "Muzeul Albertina, da sau nu?" --options "Da,Nu" --minutes 2`** (anonymous, kind activity)
  The phones get „Vot nou” live. Nobody needs to look at it yet. **Note the poll id** it prints (`a pornit votul <id>`): step 5 needs it.
- Phone A: **Chat**, paste the link and text from the clipboard, send. Within seconds the clip shows in **Feed TikTok** → „Grupul”, with the place found by the AI („Weihnachtsmarkt Schloss Schönbrunn”) and **Cât costă?** (25 lei).
  (A real share from TikTok into the app isn't possible yet; see section 5.)
- Operator, while the presenter opens the feed: **`demo chat-sample`**. Bogdan and Carla send 3 clips with a place and a price:
  Spittelberg, punch 6€ (30 lei); langoș at Naschmarkt, 5€; skating at Rathausplatz, 12€.
- Phone A: swipe through „Grupul”, then **Toată lumea** (the 38 seeded clips), tap 👍 / 👎, then on a clip **Adaugă în itinerariu**.
- Operator: **`demo react`** (Bogdan and Carla give 👍 to the newest clip). Totals only, never who.

### Step 5: anonymous vote with a deadline (2:15–2:55)
- Phone A: **Vezi voturile** → „Muzeul Albertina, da sau nu?”. Vote **Da**. „Rezultatul e anonim: se văd doar totalurile.”
- Operator: **`demo vote-all --option Da --poll <id>`** (the id `demo poll` printed in step 4; without `--poll` it takes the
  newest open poll, which is the wrong one if the presenter made another poll meanwhile) → `3/4 au votat; 1 încă nu`.
- Phone B (Dana) does **not** vote. At about 1:00, 1:30 and 1:48 after the poll started, the app reminds her („Mai ai de votat”). Show the banner.
  Phone A may get the first reminder too, if Ana hasn't voted yet. That's fine.
- At 2:00 the poll closes by itself. The totals appear, and „Muzeul Albertina” goes into the itinerary because Da won.
- Operator, during this step (Dana's summary needs these before step 6):
  **`demo expense --as Bogdan "Cazare" 1200 --split equal`** (Dana now owes 300 lei)
  **`demo plan --as Carla "Christkindlmarkt am Rathausplatz" --day 2026-12-19 --time 18:00`** (for „Mâine”)
  **`demo away --name Dana --days 3`** (Dana „hasn't opened the app since 3 days ago”)

### Step 6: „Ce ai ratat” (2:55–3:25)
- Phone B: back to „Excursiile mele”, then tap the trip. At the top: **Ce ai ratat**, since 3 days ago:
  what was decided (Muzeul Albertina: Da), how much she owes (300 lei), what she still has to vote on, and „Mâine, 19 dec.: Christkindlmarkt am Rathausplatz la 18:00”.
- Don't tap **Am înțeles** before this moment. Tapping it ends the summary.

### Step 7: closing (3:25–3:45)
- Phone A: **Vezi itinerariul**: the day-by-day plan (19 Dec 18:00 Christkindlmarkt; the museum from the vote; the clip from the feed).
  Then **Vezi cheltuielile** → „Cine cui dă”.
- Pitch and business model (brief §13).

## 3. Fallbacks for every risky moment

| Moment | What can go wrong | Do this |
|---|---|---|
| Step 2 | Wrong code, or the CLI says `invite_code_not_found` | Read the code again from phone A. `demo status` shows the trip the CLI is in. |
| Step 2 | `Backend-ul nu răspunde` | Start uvicorn (section 1.4), or check `--base-url`. |
| Step 2 | A phone doesn't reach the backend | Run `adb -s <serial> reverse tcp:8000 tcp:8000` again (it's lost when the cable is unplugged). |
| Step 3 | `budget_needs_three_members` | The CLI members haven't joined yet. Run `demo join` first. |
| Step 3 | Suggestions are slow or the LLM is down | After about 8 s they fall back to the curated list by themselves. Keep talking about the „sub X lei” range. |
| Step 4 | The TikTok player fails or freezes | The clip's card stays, with place, price, 👍/👎 and **Deschide în TikTok** / **Reîncearcă**. Swipe on: the point is the extracted place and the vote, not playback. |
| Step 4 | No share from TikTok | Paste the link into the chat (as above), or the operator sends it: `demo chat --as Bogdan "Hai la Schönbrunn, vin fiert 5€" --clip 1`. |
| Step 4 | No internet (venue Wi-Fi down) | Everything runs on USB: backend on localhost, `adb reverse`, the seed already in the database, and the CLI sends full links that need no network. Only playback needs internet: use the phone's mobile data, or show the cards. |
| Step 4 | The LLM is down or slow | Without Gemini the rules read the place and the price. The demo texts are tested against the rules (`tests/test_demo.py`). To force the rules: empty `GEMINI_API_KEY` in `backend/.env` and restart the backend. |
| Step 4 | `Feed-ul e gol încă` from `demo react` | The clips take a few seconds. Run it again. |
| Step 5 | The deadline lands at the wrong moment | Show the closing in step 7 instead. A new short poll: `demo poll --as Bogdan "Muzeul Albertina, da sau nu?" --minutes 1`. The app's own preset is „2 minute (demo)” (**Vot nou** → **Se închide peste**). |
| Step 5 | `poll_closed` from `vote-all` | It already closed. Vote on a new one (`--poll latest` takes the newest open poll, `--poll <id>` a specific one). |
| Step 5 | No reminder banner (Expo Go has no real push) | The app shows the reminder itself while it's open. Otherwise show „Mai ai de votat” on the trip screen. |
| Step 6 | „Ce ai ratat” doesn't show | Run `demo away --name Dana --days 3` again, then in Metro press `r` to reload (this clears the app's cache), and open the trip. The summary is read when the trip opens, at most once a minute. |
| Step 6 | „Mâine” is missing | `EXPO_PUBLIC_DEMO_TODAY=2026-12-18` wasn't bundled (restart Metro), or the `demo plan ... --day 2026-12-19` step was skipped. |
| Any | The backend crashed | Restart uvicorn. The data is in Postgres. |
| Between rehearsals | Start over | `demo reset-demo --yes`, restart the backend. The phones go back to the name screen. |

## 4. Rehearsal without phones (about 3 minutes)

Every person is simulated, so the operator can check the whole flow alone. `demo digest --as Dana` prints what
Dana's phone would show.

```powershell
demo reset-demo --yes                      # then restart the backend
demo new-trip --as Ana                     # prints the invite code
demo status                                # shows the code again
demo join <COD> --names "Dana"
demo join <COD> --names "Bogdan,Carla"
demo budgets --as "Bogdan,Carla,Ana,Dana" --amounts 900,1500,1200,1000
demo chat-sample --as "Bogdan,Carla"
demo poll --as Bogdan "Muzeul Albertina, da sau nu?" --minutes 1   # prints the poll id
demo vote-all --option Da --poll <id> --except Dana
demo react --as "Bogdan,Carla"
demo expense --as Bogdan "Cazare" 1200 --split equal
demo plan --as Carla "Christkindlmarkt am Rathausplatz" --day 2026-12-19 --time 18:00
demo away --name Dana --days 3
# wait for the poll to close (1 min), then:
demo status
demo digest --as Dana --today 2026-12-18
```

## 5. Known gaps (for the team)

- **Sharing from TikTok into the app isn't implemented:** `mobile/src/features/chat/IncomingShare.tsx` is still a stub that renders nothing. Even the EAS build only gets the share sheet entry. In the demo the link is pasted into the chat (same pipeline, same AI extraction).
- `backend/.demo_sessions.json` isn't covered by `.gitignore` yet.
