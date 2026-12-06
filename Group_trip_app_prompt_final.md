# Group trip app — full project brief for the coding agent

## How to work with me (read first)

You are my assistant in a hackathon team. This document describes the product, the MVP scope and the architecture the team agreed on. It is the team's shared source of truth: every teammate gives this same document to their own AI.

**Rules:**

1. Follow the stack, data model and API contracts in this document. Don't invent alternatives without clearly marking them as a proposal.
2. If a task contradicts this document, tell me before writing any code.
3. You build the whole project: the React Native app, the FastAPI backend and the AI parts. The team uses one AI (you) for all of it.
4. Everything in English: the app's user-facing texts, code, identifiers, comments, docs and tests. No Romanian anywhere in the repo (the currency stays lei/RON, written in English).
5. Don't change the product, features, stack, data model or API on your own. Suggest improvements only when we ask for them.
6. Parts marked **Proposal** or **Open decision** have not been voted on by the team yet. If my task depends on one, ask me; don't choose yourself.
7. Any change to the stack, data model or API is made in this document first, then in code.
8. Follow the priority order P0 → P1 → P2 strictly (see "MVP scope").
9. **Few features, but each one done well.** Finish and polish a feature before starting the next.
10. **Git: work only on the `main` branch.** No feature or WIP branches, no worktrees: pull `main`, commit finished steps to `main`, push soon. Never force-push or rewrite `main`'s history. Details in `CLAUDE.md` at the repo root.

**Your first reply, before writing any code:**

1. Summarise in 5–8 lines what you understood about the whole project.
2. List the open decisions that block the work, as questions.
3. Propose a short step-by-step plan for the whole project (app, backend, AI), in P0 → P1 → P2 order.
4. Wait for my OK.

---

## 1. Hackathon context and judging criteria

- **Event:** PoliHack Cluj, a business-oriented hackathon. We are mid-hackathon; judging is on Sunday.
- **Category:** AppDev. **Theme:** "Zero-Friction Living – Smart Tools for Everyday Problems".
- **Deliverable:** a mobile app with a Python backend.

| Criterion | What it means for us |
|---|---|
| Relatable | Anyone who has organised a group vacation has lived the chaos of the WhatsApp group |
| Easy to explain | It can be said in one sentence (see the pitch) |
| Catchy | The "wow" moments in the demo: the anonymous budget, and the feed of TikToks that become votes |
| Scalable | The same engine works for parties, group gifts, city breaks, projects |
| No direct competitor in Romania | The base features exist globally, so we stand out through anonymity, automatic decisions and adaptation to Romania |
| Solid business plan | Freemium (Premium per trip or an annual pass), plus money from partner service companies: sponsored suggestions, booking commissions, listings (see section 13) |

## 2. Problem, pitch, target users

**Pitch:** "Everything a group needs to go on vacation, in one place, plus the things nobody says out loud."

- The app is a complete group vacation planner: chat, itinerary, expenses, votes, AI suggestions and an inspiration feed.
- What sets it apart from the rest of the market: the anonymous budget, the anonymous vote, and automatic handling of people who don't respond.
- **Short version for the feed:** "The TikToks you save and forget become your vacation."

**The real problems we solve:**

- **Chat chaos:** decisions get lost in hundreds of messages, and half the group reads nothing.
- **Money embarrassment:** nobody wants to say "I can't afford this" in front of friends.
- **Embarrassment of being the only one against:** "I don't want to go to museum X, but I'm ashamed to say so."
- **The group that never decides:** votes stay open forever, and the organiser ends up being "the annoying one".
- **Scattered ideas:** saved TikToks, links and screenshots in 5 different places.
- **Expenses:** who paid what and who owes whom, calculated at the end, with arguments.

**Target users:**

- **First:** students and young people aged 18–30 in Romania who do city breaks, cabin trips and vacations with friends.
- **Later:** families, groups of colleagues, parties and bachelorette parties.

## 3. Competition and what's new

We have all the base features of the competitors (itinerary, expenses, voting, chat, AI suggestions), at least at the same level. The difference comes from the extras below, which we didn't find as core features anywhere. All the apps in the table work in Romania, but none of them is Romanian.

| App | What it already does |
|---|---|
| [Wevntr](https://apps.apple.com/app/id6762028726) | Itinerary, expenses with "who owes whom", swipe voting |
| [PlanIt](https://apps.apple.com/us/app/planit/id6757501458) | Group chat per trip, availability calendar, voting, expenses |
| [Travita](https://apps.apple.com/app/id6761736495) | Itinerary, polls, documents, an "AI Captain" that co-plans |
| [Troupe](https://apps.apple.com/us/app/troupe/id1610022190) | Voting on dates, destinations, stays |
| [TripLinq](https://apps.apple.com/us/app/triplinq-group-trip-planner/id6751021075) | Itinerary, expenses in any currency, booking import |
| [TRIPTI.ai](https://apps.apple.com/app/id6759098014) | Date voting without an account, expenses |

**What we bring that is new:**

1. **Anonymous budget:** everyone secretly sets their maximum budget, and suggestions fit everyone without revealing who has how much.
2. **Anonymous vote:** you can be the only one against without anyone knowing.
3. **Decisions that close themselves:** a deadline on every vote and 3 automatic reminders; whoever still hasn't voted at the deadline is left out, and only the votes cast count.
4. **AI that centralises:** it extracts decisions, expenses and tasks from the chat and updates the plan by itself.
5. **Personalised "What you missed":** a summary just for you, for people who don't read the messages.
6. **TikToks that become votes:** you share from TikTok, the video appears in a vertical feed, and from there you vote or add it to the itinerary.
7. **Adapted to Romania:** lei, Revolut, fuel split by kilometre, road vignettes, cabins that aren't on Booking.

## 4. All features (12 modules)

Modules 1–6 are the base that every competitor has. Modules 7–12 are our extras. The MVP column says what we build for the hackathon (see section 5).

| # | Module | What it does | Type | MVP |
|---|---|---|---|---|
| 1 | Trips and invitations | Create an account (name + phone number); create a trip (destination, period); invite by phone number, link or code; friends join with one tap (phone invites added 2026-12-06, section 16.1) | Base | Yes |
| 2 | Group chat | A chat per trip with messages and links; TikTok links sent in the chat appear in the trip's feed for everyone (team decision 2026-12-05); an AI assistant watches the conversation and, when someone proposes a plan, offers to start a poll in real time (added 2026-12-06, section 16.2) | Base | Simple (text + links + AI assistant) |
| 3 | Polls | Votes on destination, dates, stay and activities; anyone can add options | Base | Yes |
| 4 | Itinerary | Day-by-day plan with times, places, notes and a map; filled from winning votes | Base | Yes |
| 5 | Expenses | Who paid what, equal or custom split, who owes whom, settlement in lei, Revolut payment link | Base | Simple |
| 6 | AI suggestions | Proposes stays, activities and restaurants based on the destination, the group's preferences and budget | Base | Yes |
| 7 | Anonymous budget | Everyone secretly sets their maximum budget; the AI proposes only options that fit everyone, without revealing who has how much (rules in section 8) | Extra | Yes |
| 8 | Anonymous vote | The organiser can make any poll anonymous; only totals are visible, not who voted what (rules in section 8) | Extra | Yes |
| 9 | Non-responders | A deadline on every vote; 3 automatic reminders sent by the app (not by the organiser) to whoever hasn't voted; at the deadline, whoever still hasn't voted is left out and only the votes cast count (per-poll `silence_rule`, default `abstain`, see section 9) | Extra | Yes |
| 10 | "What you missed" | Personal summary: decisions made since your last visit, how much you owe, which votes you still have open; plus "What to know for tomorrow" one day before | Extra | Yes |
| 11 | TikTok feed | Share from TikTok into the app; the video appears in a vertical feed. On each video: 👍/👎 vote, "Add to itinerary", "How much?", "Make it a vote". Plus a collective feed per destination from all groups (section 10) | Extra | Yes |
| 12 | Adapted to Romania | Fuel split by car and kilometres, road vignettes, cabins and guesthouses that aren't on Booking, lei | Extra | Partial |
| 13 | "Book & save" | A page of partner offers per trip: hotels, activities (including the ones that need a reservation, with prices) and travel insurance, marked against the group's anonymous budget and, privately, against your own (added 2026-12-06, section 16.3) | Extra | Yes |

**Ideas kept for later (not built now; roadmap only):**

- **WhatsApp import:** upload the .txt export of the conversation, and the AI extracts the destination, dates, ideas and expenses already mentioned.
- **Availability calendar:** everyone marks their free days, and the app proposes the dates that work for the most people.
- **YouTube Shorts:** a feed that fills itself through the official YouTube search API, alongside TikTok.
- **Group documents:** tickets, bookings and insurance in one place.
- **Other event types:** parties, bachelorette parties, group gifts, with the same voting and budget engine.

## 5. MVP scope vs. later

**Team principle: few features, but each one done well.**

For the hackathon we build a complete app at a basic level, but we only truly polish the extras. The jury remembers 2–3 "wow" moments, so that's where most of the time goes.

| Priority | What's included | Level of finish |
|---|---|---|
| P0 – mandatory | Trip + invitation, anonymous budget, anonymous vote, deadlines + reminders, a simple group chat (the source of the TikTok feed), TikTok feed with voting, itinerary from votes | Works end to end, looks good in the demo |
| P1 – important | "What you missed" summary, AI suggestions within the budget, expenses with "who owes whom"; added by the team on 2026-12-06: accounts with a phone number and invites by phone, the chat AI assistant that proposes polls, the "Book & save" partner page (section 16) | Works, simple UI |
| P2 – if time is left | AI extraction of expenses and tasks from the group chat (poll proposals are P1, section 16.2), fuel per kilometre, Revolut link | Simple or a mock-up |
| After the hackathon | WhatsApp import, availability calendar, YouTube Shorts, documents, other event types, iOS Share Extension | Only in the pitch, as the roadmap |

## 6. Team roles (Proposal, to be confirmed by the team)

Note: one AI (you) builds all the code. The roles below are how the people on the team split the work.

- **Mobile:** the screens, navigation, the share intent for TikTok, the vertical feed.
- **Backend:** the FastAPI API, database, authentication, realtime, push notifications.
- **AI:** extracting data from links and the chat, suggestions within the budget, summaries.
- **Design + pitch:** UI in Figma, the demo data (20–30 TikToks about the Vienna Christmas markets), the presentation and the business plan.

## 7. Technical architecture and stack

The mobile app talks only to our Python backend. All sensitive rules (budgets, anonymous votes, deadlines) are enforced there: not on the phone, and not in the LLM.

```
                 The Python backend holds the anonymity rules; the AI only proposes

 TikTok (their app)
   user taps Share
        │ shared link
        ▼
 Mobile app                    REST + WS         Backend (FastAPI)              ┌─► Postgres: private budgets and votes
 React Native / Expo   ◄─────────────────────►   REST + WebSocket               ├─► LLM API: extraction and summaries
 vertical feed (WebView)                         anonymity and budget rules  ───┼─► TikTok oEmbed: video data + Embed Player
 share intent, push                              scheduler: deadlines           └─► Push (FCM / Expo): reminders, summaries
        ▲                                        Python, Pydantic                         │
        └───────────────────────────── push notifications ────────────────────────────────┘
```

The TikTok video reaches the app through Share. The backend enriches it with oEmbed and the LLM, saves it in Postgres, and the scheduler sends the reminders by push.

| Layer | Proposed choice | Why |
|---|---|---|
| Mobile | React Native + Expo (**decided by the team**) | WebView for the Embed Player, share intent, simple push. The share intent probably needs a development build, not Expo Go: to be checked |
| Backend | Python 3.12, FastAPI, Pydantic | The team already works in Python; Pydantic validates the LLM outputs |
| Database and authentication | Team-managed Postgres and our own authentication (**decided by the team**). Authentication = guest sessions: a display name plus a random access token kept in the phone's secure storage; no email, no password | The FastAPI backend controls access; joining takes one tap |
| Realtime | WebSockets in FastAPI (**decided by the team**) | Chat and live vote updates |
| Scheduler | APScheduler in the backend | Vote deadlines, reminders, automatic poll closing |
| AI | LLM through an API, with JSON output: **Gemini 4 Hydrogen** (`gemini-4-hydrogen`, thinking level `low`; decided 2026-12-05). When it fails or its quota runs out, the next model of `GEMINI_FALLBACK_MODELS` (default `gemini-3.5-flash`), then the rule-based fallback (2026-12-06) | Extraction, suggestions, summaries |
| Geocoding | OpenStreetMap Nominatim (free) or Google Places | Coordinates for the map from the extracted place name |
| Push | Expo Notifications / Firebase Cloud Messaging | Reminders and the daily summary |
| Hosting | The FastAPI backend runs on a team laptop and is exposed to the phones through ngrok (**decided by the team**); a phone on USB reaches it through `adb reverse` | No deploy step; the backend can be debugged directly on the laptop |

## 8. Anonymity rules (must hold everywhere; key to our credibility with the jury)

- **Anonymous to the group, not to the server.** The server knows who voted, so it can allow one vote per person and remind those who haven't voted. We say this openly in the app.
- **At least 3 members for the anonymous budget and the anonymous vote.** With 2 people, anonymity makes no sense.
- **The group's budget cap is never shown exactly.** Otherwise the lowest budget could be guessed. The app shows only the suggestions that fit and, at most, a rounded range (e.g. "under 800 lei/person").
- **People who haven't voted are shown only as a number** ("2 people haven't voted yet"). The app sends them the reminders.
- **Budgets and anonymous votes are private in the API:** no endpoint returns them individually, only as aggregates.
- **Team decision (2026-12-05).** While an anonymous poll is open, the group sees only how many voted. Per-option totals appear when it closes. Live updates of the budget status carry only counts.

## 9. Data model and API (approved by the team)

**Postgres tables:**

| Table | Main fields | Notes |
|---|---|---|
| `users` | id, name, phone, avatar_url, push_token, token_hash | `token_hash` = SHA-256 of the guest access token; the token itself is never stored. `phone` (unique, normalised, section 16.1) is shown only to its owner |
| `trip_invites` | id, trip_id, phone, invited_by, status (pending/accepted/declined) | invites by phone number (section 16.1); unique per trip and phone |
| `trips` | id, name, destination, start_date, end_date, currency, invite_code, created_by | currency defaults to RON |
| `trip_members` | trip_id, user_id, role (owner/member), last_seen_at | last_seen_at feeds "What you missed" |
| `budgets` | trip_id, user_id, max_amount, currency | **Private.** Only the owner sees their own amount |
| `polls` | id, trip_id, question, kind (destination/dates/stay/activity/other), is_anonymous, deadline, silence_rule (agree/abstain, default abstain), status, created_by, closed_at, winning_option_id, reminders_sent | silence_rule decides what happens to people who don't vote; reminders_sent counts the automatic reminders (at most 3); winning_option_id is fixed when the poll closes |
| `poll_options` | id, poll_id, label, price_estimate, feed_item_id | an option can come from a TikTok |
| `votes` | poll_id, option_id, user_id, value | for an anonymous poll, only totals are returned |
| `feed_items` | id, trip_id, destination_key, url, platform, video_id, author, caption, thumbnail_url, place_name, lat, lng, category, price_estimate, added_by, confidence | empty trip_id = only in the collective feed; confidence comes from the AI extraction |
| `feed_reactions` | feed_item_id, user_id, value (+1/−1) | anonymous to the group |
| `itinerary_items` | id, trip_id, day, start_time, title, place_name, lat, lng, cost_estimate, source (poll/feed/manual) | |
| `expenses` | id, trip_id, paid_by, amount, currency, description, split_type | |
| `expense_shares` | expense_id, user_id, amount | |
| `messages` | id, trip_id, user_id, text, kind (user/assistant), payload, created_at | `user_id` is empty and `kind` = assistant for the AI assistant's messages; `payload` (JSON) holds the proposed action (section 16.2) |

Every table also has `created_at`.

**Poll closure rules approved on 2026-12-05.** An open poll accepts one changeable vote per member until its deadline. By default, silence counts as abstention. The optional `agree` rule applies only to a binary poll with explicit yes and no options. In that case, silent eligible members count toward yes at closure. A poll with no votes cast or a tie for first place closes without a winner. For closed polls, eligibility is determined by membership at the deadline. The group never sees a list of non-voters.

The poll creation request supplies the question, kind, anonymity flag, deadline with a time zone, silence rule and options. Each option has a label and optional price estimate and feed-item ID. A vote supplies an `option_id`. The detail, results and mutation responses include the poll settings, status, winning option ID, participation counts, whether the caller voted and the options. Each option has a nullable total and nullable list of public voter names. The list route returns these same views. Live change notifications carry the trip and poll IDs. Reminders go only to eligible members who have yet to vote.

**Main endpoints (FastAPI, REST + WebSocket):**

| Method | Route | What it does |
|---|---|---|
| POST | `/trips` | Creates a trip, returns invite_code |
| POST | `/trips/join` | Joins a trip with invite_code |
| POST | `/trips/{id}/leave` | Leaves the trip (204; 409 `settle_expenses_first` while you owe or are owed money). Your private budget goes with you; the next member becomes owner if the owner leaves; live event `member_left` (added 2026-12-06; the app's "Leave trip" button is at the bottom of the trip home) |
| PUT | `/trips/{id}/budget` | Sets your own private budget once the trip has at least three members. A smaller trip receives HTTP 409 with `budget_needs_three_members`. |
| GET | `/trips/{id}/budget/status` | How many people have set a budget + the rounded range; nothing individual |
| POST | `/trips/{id}/polls` | Creates a poll (anonymous or not, with a deadline) |
| POST | `/polls/{id}/vote` | Votes |
| GET | `/polls/{id}/results` | Totals; names only if the poll isn't anonymous |
| POST | `/trips/{id}/feed` | Receives a shared link, runs oEmbed + AI extraction |
| GET | `/trips/{id}/feed` | The trip's feed (+ the collective feed for the destination) |
| POST | `/feed/{id}/react` | Anonymous 👍/👎 |
| POST | `/feed/{id}/to-itinerary` | Turns a video into an itinerary item |
| GET/POST | `/trips/{id}/itinerary` | Reads or adds to the itinerary |
| GET/POST | `/trips/{id}/expenses` | Expenses and the "who owes whom" balance |
| GET | `/trips/{id}/digest` | The "What you missed" summary for the current user |
| POST | `/trips/{id}/suggestions` | AI suggestions within the group's budget |
| WS | `/trips/{id}/live` | Chat and real-time updates |

**Supporting endpoints** (added 2026-12-05, for guest sessions and the app screens):

| Method | Route | What it does |
|---|---|---|
| POST | `/auth/guest` | Creates an account from a display name and (optionally in the API, required in the app) a phone number; returns the access token once |
| GET/PATCH | `/me` | Your own profile (name, phone) |
| PUT | `/me/push-token` | Saves the phone's push token |
| GET | `/trips` | The trips you're a member of |
| GET | `/trips/{id}` | Trip details, members, invite code |
| GET | `/trips/{id}/budget` | Your own budget only |
| GET | `/trips/{id}/polls` | The trip's polls |
| GET | `/polls/{id}` | One poll with its options |
| POST | `/polls/{id}/options` | Adds an option (anyone in the trip) |
| PATCH | `/feed/{id}` | Confirms or corrects what the AI extracted |
| PATCH/DELETE | `/itinerary/{id}` | Edits, moves or deletes an itinerary item |
| POST | `/trips/{id}/seen` | Updates your `last_seen_at` (feeds "What you missed") |
| GET | `/j/{code}` | Invite web page that opens the app |
| GET/POST | `/trips/{id}/messages` | Chat history; sends a message (TikTok links in it go to the feed) |
| DELETE | `/expenses/{id}` | Deletes an expense entered by mistake (the payer or the organiser) |
| POST | `/trips/{id}/invites` | Invites a phone number to the trip (section 16.1) |
| GET | `/me/invites` | Your pending invites (matched by your phone number) |
| POST | `/invites/{id}/accept`, `/invites/{id}/decline` | Answers an invite; accepting joins the trip |
| POST | `/trips/{id}/messages/{message_id}/accept`, `.../dismiss` | Accepts (starts the poll) or dismisses an AI assistant proposal (section 16.2) |
| GET | `/trips/{id}/offers` | The "Book & save" partner offers (section 16.3) |

## 10. TikTok integration: what is and isn't possible

Videos can play inside our app, in a vertical feed like TikTok's, but only videos whose link we receive through Share. The app cannot search TikTok by itself.

| Possible | Not possible |
|---|---|
| Share from TikTok to our app (Android share intent; iOS Share Extension) | Keyword search: TikTok's public API doesn't offer it ([source](https://apify.com/sentry/tiktok-search-api)) |
| oEmbed: from the URL we get the video ID, caption, author and thumbnail ([docs](https://developers.tiktok.com/docs/en/embed-videos)) | Research API: limited in 2026 to academic and public-interest institutions ([source](https://www.getphyllo.com/post/tiktok-content-discovery-how-developers-use-the-tiktok-search-api-iv)) |
| Playback with the official Embed Player (iframe), muted autoplay ([docs](https://developers.tiktok.com/doc/embed-videos)) | Third-party scrapers (Apify etc.): they break TikTok's terms, we don't use them |
| Collective feed: the links of all users, grouped by destination. Other groups see only the clip and the place the AI extracted, never the message text that shared it or who shared it (2026-12-05) | Downloading or re-uploading videos |

**Technical flow:**

1. A member sends a TikTok link in the trip's chat: pasted, or shared from TikTok into our app, which puts it in the chat (team decision 2026-12-05).
2. The backend finds the link in the message (`POST /trips/{id}/messages`; `POST /trips/{id}/feed` does the same for a bare link) and creates the feed item, so the clip appears in the feed for everyone.
3. The backend resolves short links and checks the video with `https://www.tiktok.com/oembed?url=<link>` (since 2026 it returns only the video ID).
4. The AI reads the text of the message that shared the link (no caption is available) and extracts the place, the category and the estimated price, then the place is geocoded.
5. The feed loads each video in the Embed Player, inside a WebView, one per screen, with vertical swipe.
6. Our buttons sit on top of the player: anonymous 👍/👎, "Add to itinerary", "How much?", "Make it a vote".

**Keep in mind:**

- TikTok announced that the old Embed Videos will be retired, so we use the Embed Player directly.
- If the author deletes a video, it also disappears from our feed. We still keep the place the AI extracted, so the idea isn't lost.
- Swiping through a WebView isn't as smooth as in TikTok. **Test this first:** a prototype that shows 3 links one below the other.
- For the demo, the feed is filled by hand with 20–30 links about the Vienna Christmas markets.
- **Checked 2026-12-05:** oEmbed now returns only the video ID and the `player/v1` iframe: no caption, author or thumbnail. Where the AI gets the clip's text is being decided (see PROGRESS.md).
- Alternative for a feed that fills itself: the YouTube Data API allows official search for Shorts (after the hackathon).

## 11. AI: pipelines and prompts

- The AI proposes, a person confirms with one tap, and the strict rules (budget, deadlines, anonymity) are enforced by code, not by the model.
- All LLM calls are made from the backend, with JSON output validated by Pydantic.

| Pipeline | Input | Output | Who enforces the rule |
|---|---|---|---|
| TikTok extraction | text of the chat message that shared the link + author + trip destination | place_name, category, price_estimate_ron, confidence | LLM, then geocoding |
| Chat assistant (real time, section 16.2) | one new chat message + the trip destination | is_proposal, poll_question, place_name, options, confidence | A rule gate picks the candidate messages; the LLM (or the rules) proposes; a member taps "Start poll" |
| Chat extraction (P2) | new messages since the last run | expenses, tasks, open_questions | LLM proposes; a member confirms before it enters the plan |
| Suggestions within budget | destination, dates, preferences from feed reactions | list of options with estimated prices | LLM generates; code removes everything above the group's cap |
| "What you missed" | all changes since the user's last_seen_at | 3–5 personal lines | LLM writes; the data comes from the database |
| Deadlines and reminders | polls with a deadline | push notifications, closing the poll | Code only (scheduler), no LLM |

**Rules for anyone writing prompts:**

- An individual budget never goes into a prompt. The model gets at most the group's aggregate cap.
- The names of anonymous voters never go into any prompt.
- Every output includes `confidence`. Below 0.6, the app asks for explicit confirmation.
- **Language:** prompts and the AI's output in English, user-facing texts in English.

**Example prompt for TikTok extraction:**

```
You extract travel information from a TikTok caption.
Trip destination: {destination}
Caption: {caption}
Author: {author}
Return JSON only:
{"place_name": str | null, "city": str | null, "category": "food"|"sight"|"nightlife"|"activity"|"stay"|"other", "price_estimate_ron": number | null, "confidence": number}
If the caption does not name a specific place, set place_name to null and confidence below 0.5. Never invent prices; use null when unknown.
```

## 12. Demo flow for the jury (3–4 minutes)

The demo follows a group of 4 friends going to the Vienna Christmas markets. It runs on 2 phones (the organiser + one member); the other members are simulated.

1. **The hook (15 s):** a screenshot of a WhatsApp group with 200 unread messages. "Anyone who has organised a group vacation knows what this looks like."
2. **Create and invite (20 s):** the presenter creates an account with their phone number; Andrei (simulated) invites that number to "Trip to Wien Xmas Market" and the invite pops up on the phone: one tap to join. The others join through the link.
3. **Anonymous budget (40 s):** everyone sets their budget in secret. The screen shows "4/4 budgets set", and the accommodation suggestions automatically fit everyone. "Nobody had to say how much they have."
4. **TikTok feed (60 s):**
   - A live share from TikTok into the app; the video appears in the feed with the place extracted by the AI.
   - Swipe through the collective feed of Christmas markets, 👍/👎, then "Add to itinerary".
5. **Anonymous vote with a deadline (40 s):**
   - In the chat someone writes "do u wanna go to the Albertina museum?"; the AI assistant answers in real time with "Start a poll: Going to the Albertina museum?". One tap starts it.
   - "Museum X, yes or no?". The result shows only totals.
   - One member hasn't voted, so the app sends them a reminder. At the deadline the vote closes by itself.
6. **"What you missed" (30 s):** the member who hasn't opened the app for 3 days gets their personal summary: what was decided, how much they owe, what they still have to vote on.
7. **Closing (20 s):** "Book & save" (hotels, activities and travel insurance that fit the group's budget: our commission), the final day-by-day itinerary and the expenses, then the pitch and the business model.

## 13. Business model (updated; Proposal)

**In short:** the app is free for small groups. Users pay for Premium per trip (or an annual pass), and partner service companies pay us to be integrated and shown as suggestions. Amounts are indicative and must be validated.

| Revenue source | How it works | Why it works |
|---|---|---|
| Pay per trip | Free for small groups and the basic AI features; a one-time payment per trip for large groups, unlimited AI and the full collective feed | The organiser pays once, when they really need it, not a monthly subscription |
| Sponsored suggestions | Brands and services pay to appear in the AI suggestions and in the feed: restaurants, bars, tours, car rentals, eSIM, travel insurance | They appear exactly when the group is deciding, for its destination and dates |
| Service integrations | Booking directly from the app: stays (Booking, cabin platforms), activities (e.g. GetYourGuide), transport; a commission per booking | The suggestions already fit the group's budget, so conversion is high |
| Local partnerships | Romanian guesthouses and cabins that aren't on Booking pay to be listed | It covers an area the global competitors don't |
| Aggregated data (later) | Anonymised reports for tourism: which destinations and activities young groups choose, and at what budgets | Only aggregated and with consent; no individual data |

### Plans: Free and Premium

The extras that bring users in (anonymous budget, anonymous vote, reminders) stay free, so the app spreads through groups. Premium unlocks unlimited AI and convenience. Prices are indicative and must be validated.

| Feature | Free (0 lei) | Premium per trip (~30 lei) | Annual pass (~99 lei/year) |
|---|---|---|---|
| Active trips | 1 | 1 (the paid one) | Unlimited |
| Members per trip | Up to 6 | Unlimited | Unlimited |
| Chat, polls, itinerary | Yes | Yes | Yes |
| Anonymous budget and anonymous vote | Yes | Yes | Yes |
| Deadlines and automatic reminders | Yes | Yes | Yes |
| Expenses | Equal split | Custom split, multi-currency, fuel per km | Same as Premium |
| The group's TikTok feed | Up to 20 videos | Unlimited | Unlimited |
| Collective feed per destination | First 10 | Full | Full |
| AI suggestions within budget | 3 per trip | Unlimited | Unlimited |
| AI extraction from chat | No | Yes | Yes |
| "What you missed" summary | Weekly | Daily + "What to know for tomorrow" | Same as Premium |
| WhatsApp import | No | Yes | Yes |
| Itinerary export (PDF / offline) | No | Yes | Yes |

- **A pricing idea that sells easily:** the Premium cost can be split automatically between members, like any other expense. With 5 friends, 30 lei is 6 lei per person.
- **The annual pass** is for people who organise often: city breaks, cabins, festivals.

**Rules for paid suggestions:**
- They are clearly marked "Sponsored".
- They never go above the group's anonymous budget.
- They appear as a voting option, not as a decision already made.
- Individual budgets are never sold or shared with partners.

**Note:** since 2026-12-06 the MVP includes the "Book & save" partner page (section 16.3): partner offers clearly labelled "Partner", booking through the partner's link (a commission per booking from the brands) and travel insurance (a percentage of every policy sold through the app; partner: Allianz-Tiriac). No agreement is signed yet: the prototype opens plain links and shows indicative prices. It still doesn't include in-app payments or the Free/Premium limits. If my task touches them, ask me how far to go.

## 14. Risks and fallback plans

| Risk | Impact | Fallback plan |
|---|---|---|
| The TikTok feed in a WebView isn't smooth | The "wow" moment looks weak | Tested on day one; if needed, a thumbnail in the feed and the player opens on tap |
| Competitors already have the base features | The jury asks "what's new?" | The demo starts with the extras, not with chat and expenses |
| Too many features for the time we have | Nothing gets finished well | The order P0 → P1 → P2 is followed strictly |
| The AI extracts wrong places or prices | Wrong data in the plan | One-tap confirmation; a value the AI doesn't know stays null and is not shown at all (no "unknown" labels; team decision 2026-12-06) |
| Phone numbers aren't verified (no SMS code in the prototype) | Someone could register another person's number and receive their invites | Invites only reveal a trip's name; after the hackathon: a one-time SMS code before a number is linked (added 2026-12-06) |
| Anonymity is questioned | We lose our main argument | The rules in section 8, explained openly in the app |

## 15. Open decisions (the team decides; ask me, don't choose yourself)

- [ ] App name
- [x] Mobile framework: React Native (Expo) (decided)
- [x] Hosting: FastAPI on a laptop + ngrok (decided); joining through guest sessions
- [x] Our own Postgres, authentication and FastAPI WebSockets; section 9 approved by the team.
- [x] Which LLM we use: Gemini 4 Hydrogen (`gemini-4-hydrogen`), key in `backend/.env` (2026-12-05). Still open: who pays for the API key
- [ ] Who has which role
- [x] Demo destination: the Vienna Christmas markets (dates: proposal 19–22 December)
- [x] Silence on a vote: 3 automatic reminders, then the member abstains: only the votes cast count

---

Now give your first reply as described in "How to work with me".

## 16. Additions decided by the team on 2026-12-06 (P1, needed for the demo)

### 16.1 Accounts with a phone number, invites by phone

- **Account:** the first screen ("Create your account") asks for a name and a phone number. The phone is required in the app and optional in the API, so older sessions keep working; they see a card "Add your phone number so friends can invite you". No SMS verification in the prototype (a one-time code is on the roadmap; see section 14).
- **Normalisation:** remove spaces, dashes, dots and parentheses; a leading `00` becomes `+`; a leading `0` (Romanian national format, e.g. `0722 123 456`) becomes `+40`. The result must match `^\+[1-9]\d{7,14}$`, otherwise HTTP 422 `invalid_phone`. A number already used by another account: HTTP 409 `phone_taken`.
- **Invite:** any member enters a phone number on the trip screen ("Invite by phone number"). If an account has that number, the invite appears in that person's app within seconds ("Andrei invited you to Trip to Wien Xmas Market", Accept / Decline) and, with our own build, as a push notification. If nobody has it yet, the app offers "Send the link by SMS" (opens the phone's SMS app with the invite link); the invite waits and shows up as soon as an account registers that number.
- **API:**
  - `POST /auth/guest` `{name, phone?}`; `GET /me` and `PATCH /me` `{name?, phone?}` return `{id, name, phone}` (the phone only to its owner).
  - `POST /trips/{id}/invites` `{phone}` (members only) → 201 `{id, status, registered, invite_url}`; the same phone again → 200 with the same invite (a declined one becomes pending again); a number that is already a member → 409 `already_member`.
  - `GET /me/invites` → the pending invites for your phone: `[{id, trip: {id, name, destination, start_date, end_date}, invited_by: {id, name}, created_at}]`.
  - `POST /invites/{id}/accept` → the trip's details (joins exactly like `/trips/join`, including `member_joined`); `POST /invites/{id}/decline` → 204. Only for the account whose phone matches; anyone else gets 404.
- **Privacy:** a phone number never appears in trip details, member lists, live events or anyone else's responses. The inviter only sees what they typed.

### 16.2 Chat AI assistant

- The assistant watches every new chat message. When someone proposes a plan ("do u wanna go to the Albertina museum?", "let's go ice skating tonight", "should we book Café Sacher?"), it answers in the chat within seconds: "Sounds like something to vote on. Start a poll: "Going to the Albertina museum?"" with the buttons **Start poll** and **Not now**.
- **Detection:** a cheap rule gate first (proposal phrases such as wanna / want to / should we / shall we / let's / how about / what about / anyone up for / we could, followed by go / visit / see / try / book / do / eat). With the LLM on, any question or message with a suggestion word (want, let's, think, idea, maybe, go, visit, try, book, ...) also passes, in any language ("vreti la Disneyland?", "I saw ice skating at the palace, what do you think?"). Only messages that pass reach the LLM (the model chain of section 7, 12 s budget; it runs after the message is sent), which returns `{is_proposal, poll_question, place_name, options, confidence}`. Without the LLM, or when it fails, the rules build the question from the words after the verb ("Going to the Albertina museum?"). While the LLM reads a message, the live event `{"type": "assistant_thinking", "trip_id", "message_id", "thinking": true|false}` makes the chat show "WeeVo AI is thinking…". A question offering choices ("the hotel for 100, 200 or 300 lei?") becomes a poll with those options, listed on the card. Confidence below 0.6: no proposal. No proposal when the trip already has an open poll or an open proposal with the same question.
- **Storage:** an assistant message is a row of `messages` with `kind` = `assistant`, no `user_id`, and `payload` = `{"action": "poll", "question", "options": ["Yes", "No"], "status": "open" | "accepted" | "dismissed", "poll_id"}`. It goes out live as `message_created` like any message; its later changes as `message_updated` `{trip_id, message}`.
- **API:** message objects gain `kind` and `payload`; `user` is null for the assistant. `POST /trips/{id}/messages/{message_id}/accept` creates the poll once (the proposal's question and options, deadline in 24 h, anonymous when the trip has at least 3 members, kind `activity`, silence rule `abstain`); a second tap returns the same poll; a dismissed proposal can't be accepted (409 `proposal_dismissed`). `POST /trips/{id}/messages/{message_id}/dismiss` closes the proposal for everyone.
- **Privacy:** the LLM gets only the message text and the trip's destination: never a budget, never a voter.
- **App:** assistant messages are a distinct card ("WeeVo AI") with the two buttons; once accepted, "Poll started" and "Open poll".

### 16.3 "Book & save": partner offers

- A page per trip with three sections: **Hotels**, **Activities** (including the ones that need a reservation) and **Travel insurance**.
- Each offer: title, partner, short description, price per person in lei (an estimate, with a note such as "per person, 3 nights"; no price shown when unknown), a "Reservation needed" badge where it applies, the "Partner" label (paid placements are always marked, section 13) and a **Book** button that opens the partner's page.
- **Budget fit:** "Fits everyone" when the price is within the group's anonymous cap (only once 3 budgets are set; the same rule as the suggestions, and the cap never leaves the server), and a private "Fits your budget" badge computed from the viewer's own budget, present only in that viewer's response. A switch "Only what fits everyone" hides the rest. Insurance has no fit badge. Filter chips at the top: All, Hotels, Activities, Insurance. Allianz-Tiriac travel insurance: Classic 30 lei/person and Plus 70 lei/person for the trip (team decision).
- **Data:** a curated partner catalogue for Vienna (hotels, activities, insurance) with indicative prices; other destinations get the partners' search links without prices. No LLM.
- **API:** `GET /trips/{id}/offers` → `{ready, range_label, sections: [{kind: "stay" | "activity" | "insurance", title, offers: [{id, title, partner, description, price_ron, price_note, reservation_required, url, partner_label, fits_group, fits_you}]}]}` (`price_ron`, `price_note`, `fits_group` and `fits_you` may be null).
- **Revenue:** see the note in section 13 (a commission per booking from the brands, a percentage of every travel-insurance policy).
