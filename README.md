# ROADMEMORY

**A self-learning near-miss intelligence agent for fleet safety teams.** ROADMEMORY captures driver-reported near-misses, analyzes them, stores experiences in Hindsight, recalls related incidents, and reflects over accumulated memory to help safety teams identify patterns.

> This is a hackathon prototype. Demo reports are synthetic. Risk flags are hypotheses for human review, not verified road hazards or autonomous routing instructions.

## What is implemented

- React + Vite fleet-safety dashboard with a Leaflet map, incident register, analytics and Hindsight memory view.
- FastAPI backend with SQLite incident/outcome persistence.
- Groq-powered incident extraction with a transparent local fallback when no Groq key is configured.
- Actual Hindsight Python SDK integration: `retain` on new reports and operator outcomes, `recall` and `reflect` from the Memory Intelligence page.
- Synthetic Hyderabad demo scenario to show how independent reports can be connected.

## Prerequisites (Windows)

1. Python 3.11 or newer.
2. Node.js 20 or newer.
3. Docker Desktop (for local Hindsight) OR a Hindsight Cloud API URL/key.
4. Groq API key. Use the same key for Hindsight's memory LLM and the incident analyst.

## Setup

### 1. Configure keys

Copy `backend/.env.example` to `backend/.env` and fill in `GROQ_API_KEY`. The suggested model is `openai/gpt-oss-120b`; if your Groq account exposes a different supported model, update `GROQ_MODEL` and `HINDSIGHT_LLM_MODEL` accordingly.

### 2. Start Hindsight

From the project root in PowerShell:

```powershell
$env:GROQ_API_KEY="gsk_your_key"
docker compose up -d
```

Hindsight API: http://localhost:8888  
Hindsight Control Plane: http://localhost:9999

The compose file configures Hindsight to use Groq. Hindsight's persistent data is stored in a Docker volume.

If using Hindsight Cloud instead, do not start the local Hindsight container. Set `HINDSIGHT_BASE_URL` and `HINDSIGHT_API_KEY` in `backend/.env` using your Cloud credentials.

### 3. Start the backend

Open a new PowerShell window:

```powershell
cd roadmemory\backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env -ErrorAction SilentlyContinue
uvicorn app.main:app --reload --port 8000
```

Edit `.env` and add your Groq key before testing. API docs: http://localhost:8000/docs

### 4. Start the frontend

Open another PowerShell window:

```powershell
cd roadmemory\frontend
npm install
npm run dev
```

Open http://localhost:5173

## 60-second judge demo

1. Open the dashboard and click **Load demo scenario**. This inserts four clearly labelled synthetic incident reports around Hyderabad.
2. Open **Memory intelligence**. Run **Recall + reflect**. Hindsight retrieves the reports and generates a reflection over its persistent memory.
3. Return to **Incident reports** and record an outcome for one report. The outcome is retained as a new Hindsight memory.
4. Submit another similar report and run recall + reflect again. Show the evidence and explain how the new outcome is now available to inform future reasoning.
5. Show Hindsight Control Plane at http://localhost:9999 to make the memory layer visible.

## API endpoints

- `GET /api/health`
- `GET /api/incidents`
- `POST /api/incidents`
- `POST /api/incidents/{incident_id}/feedback`
- `POST /api/memory/recall?query=...`
- `POST /api/memory/reflect?query=...`
- `POST /api/demo/seed`
- `GET /api/analytics`

## Important implementation notes

- Hindsight is the persistent memory system. The local SQLite database is only the operational incident register; it is not a replacement for Hindsight memory.
- New incident reports and operator outcome feedback are sent to Hindsight using the official Python client.
- The agent's pattern statements must remain cautious: repeated reports suggest a possible risk and should trigger human inspection, not be presented as a proven causal conclusion.
- Do not submit personal driver details or sensitive live location information in a public demo. Use synthetic data unless you have authorization and consent.

## Content submission checklist

The event's content guide asks each member for a public technical article and LinkedIn post, plus one 2–5 minute team video. The article should be 800–1,500 words and explain the actual Hindsight integration, include a code snippet, before/after example, screenshots and honest limitations. The article and social post must not mention the hackathon. Publish the team demo video publicly on YouTube. See the organizer-provided content guide for the full requirements.

## Links

- Hindsight docs: https://hindsight.vectorize.io/
- Hindsight GitHub: https://github.com/vectorize-io/hindsight
- Groq: https://console.groq.com/
