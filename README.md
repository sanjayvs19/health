# HealthSnap

A wellness-tracking web app: log meals, sleep, steps and daily check-ins, and see simple
summaries and reports. **React + Vite** frontend, **FastAPI** backend, **Firebase (Cloud Firestore)** database.

> HealthSnap is for habit awareness only. It does not diagnose or treat anything.

## Set up the database (Firebase)

1. Create a project at <https://console.firebase.google.com>.
2. Open **Firestore Database** -> **Create database** -> production mode.
3. Open **Project settings** -> **Service accounts** -> **Generate new private key**.
4. Save the downloaded file as `backend/firebase-key.json`. It gives full access to your
   data, so never commit or share it.

## Run it on your computer

You need **Node 20+** and **Python 3.12+**. Use two terminals.

```bash
# Terminal 1 - backend  (http://localhost:8000)
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # macOS/Linux: cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

```bash
# Terminal 2 - website  (http://localhost:5173)
npm install
npm run dev                       # forwards /api to the backend automatically
```

In `backend/.env` set `EXPOSE_RESET_TOKEN=true` while developing if you want "Forgot password"
to work without configuring e-mail (it then shows the reset key on screen).

## Put it on the internet (one service, one URL)

The backend serves the built website as well, so there is **nothing to wire together**:
no CORS, no "frontend points at the wrong backend URL".

**Render (easiest):** push this repo to GitHub -> Render dashboard -> *New* -> *Blueprint* -> pick the
repo. [`render.yaml`](render.yaml) creates the service and a secret `SECRET_KEY`. Paste the contents
of your Firebase key file into `FIREBASE_CREDENTIALS_JSON` when asked.

**Anywhere else (Fly, Railway, a VPS...):** build and run the [`Dockerfile`](Dockerfile).

```bash
docker build -t healthsnap .
docker run -p 8000:8000 -e FIREBASE_CREDENTIALS_JSON="$(cat backend/firebase-key.json)" -e SECRET_KEY="$(python -c 'import secrets;print(secrets.token_urlsafe(48))')" healthsnap
```

### Configuration (environment variables)

| Variable | Needed? | Meaning |
|---|---|---|
| `SECRET_KEY` | **Yes** in production | Signs login tokens. Without it a random key is used and everyone is signed out on each restart. |
| `ENVIRONMENT` | Recommended | Set to `production` when deployed (the Docker image does). |
| `FIREBASE_CREDENTIALS` or `FIREBASE_CREDENTIALS_JSON` | **Yes** | Path to the Firebase key file (default `backend/firebase-key.json`), or its contents. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional | Needed for **password-reset e-mails**. Without them, reset is switched off (users are told to contact you). |
| `GEMINI_API_KEY` | Optional | Turns on **AI estimates from meal photos** (Google Gemini vision; get a key at <https://aistudio.google.com/apikey>). Without it users type the values in. Keep it server-side only. |
| `FOOD_AI_MODEL`, `FOOD_AI_DAILY_LIMIT`, `FOOD_AI_GLOBAL_DAILY_LIMIT` | Optional | Which model (default `gemini-3.5-flash-lite`), and how many photo analyses one user / all users may run per day - these cap your bill. |
| `FRONTEND_CORS_ORIGINS` | Only if the site is hosted elsewhere | e.g. `https://my-site.vercel.app` |
| `VITE_API_URL` | Only if the site is hosted elsewhere | Build-time URL of the API. Leave empty normally. |

Full list with comments: [`backend/.env.example`](backend/.env.example).

### After every deploy: run the smoke test

```bash
python backend/smoke_test.py https://your-app.onrender.com
```

It creates a throw-away account, tries the main features, deletes the account, and exits non-zero
if anything is broken. (On free hosting the first request can take about a minute while the
server wakes up - the script waits for it.)

## What is real and what is not (read before sharing it)

- **Real:** accounts, logging of meals / sleep / steps / check-ins, daily-weekly-monthly reports
  (CSV / JSON / PDF), the 7-day charts, the pattern notes on the Insights page (computed from the
  user's own logs).
- **AI photo estimates (optional):** with `GEMINI_API_KEY` set, a meal photo is analysed by a
  Gemini vision model (`backend/app/services/food_service.py`) and fills in an **estimate** (name,
  calories, macros, ingredients, confidence) that the user can edit before saving. Photos are shrunk in
  the browser first, usage is capped per user and per day, and any failure falls back to manual entry.
  Without a key, `/api/food/analyze` answers `501` and users type the values in.
- **Voice:** the browser's speech-to-text turns speech into words and a simple keyword reader tags
  them (not AI-backed).
- **Demo mode** shows made-up sample data and saves nothing to an account.
- The *Trends* page only has sample data, so signed-in users are pointed to *Progress* and *Reports*.

## Project layout

```
src/                 React app (components/, context/WellnessContext.jsx, services/api.js)
backend/app/         FastAPI app (routes/, services/, models/, schemas/, config.py)
backend/smoke_test.py  post-deploy check
Dockerfile, render.yaml  deployment
```
