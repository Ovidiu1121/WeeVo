# WeeVo

WeeVo helps friends plan a trip together. Share ideas in chat, vote on what to do, build an itinerary and split expenses.

[Pitch presentation (PDF)](presentation/AppDev_FCEchipaTeam.pdf) · [Guided demo](DEMO.md)

## Run on an Android phone

On your computer, install Node.js 22.23 with npm, uv (for Python 3.12), PostgreSQL and Android SDK Platform Tools (`adb`). Start PostgreSQL. On your phone, install Expo Go for SDK 58, enable USB debugging and connect it to the computer by USB.

### 1. Set up the backend once

Open PowerShell at the repository root.

```powershell
cd backend
uv sync --python 3.12
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

In `backend/.env`, set `DATABASE_URL` to a **fresh local database** using your PostgreSQL credentials, for example `postgresql+asyncpg://postgres:YOUR_PASSWORD@localhost:5432/grouptrip`. The Gemini API key is optional.

Run this once to create the database and its tables. **Running it again erases existing app data in that database.**

```powershell
uv run python -m app.manage reset
```

### 2. Start the API

Start the API from the same `backend/` terminal.

```powershell
uv run uvicorn app.main:app --port 8000
```

Leave it running. Open [the health check](http://localhost:8000/health) on your computer. It should show `{"ok":true}`.

### 3. Open the app

Open a second PowerShell terminal at the repository root. Run `adb devices`, accept the USB debugging prompt on the phone and check that the phone is listed as `device`. If you already have a `mobile/.env`, check that `EXPO_PUBLIC_API_URL` is set to `http://localhost:8000`, the default for this USB setup.

```powershell
cd mobile
npm ci
adb reverse tcp:8000 tcp:8000
adb reverse tcp:8081 tcp:8081
npx expo start --go --localhost
```

Press **a** in that terminal to open WeeVo on the phone. Enter your name and phone number, then create a trip or join one with an invite code.

**On later runs**, start PostgreSQL and repeat steps 2 and 3. You can skip `npm ci` until the mobile dependencies change.
