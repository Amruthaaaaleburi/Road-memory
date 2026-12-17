from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from groq import Groq
except Exception:  # pragma: no cover
    Groq = None  # type: ignore

try:
    from hindsight_client import Hindsight
except Exception:  # pragma: no cover
    Hindsight = None  # type: ignore

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")
DB_PATH = BASE_DIR / "roadmemory.db"
BANK_ID = os.getenv("HINDSIGHT_BANK_ID", "roadmemory-fleet")
HINDSIGHT_URL = os.getenv("HINDSIGHT_BASE_URL", "http://localhost:8888")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

app = FastAPI(title="ROADMEMORY API", version="1.0.0", description="Near-miss intelligence powered by persistent Hindsight memory")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

hindsight_client = None
memory_status = "not_configured"


class IncidentIn(BaseModel):
    reporter: str = Field(default="Fleet Driver", max_length=80)
    vehicle_id: str = Field(default="VAN-001", max_length=40)
    incident_type: str = Field(default="Near collision", max_length=80)
    description: str = Field(min_length=8, max_length=3000)
    location_name: str = Field(default="Hyderabad", max_length=160)
    latitude: float = Field(default=17.3850, ge=-90, le=90)
    longitude: float = Field(default=78.4867, ge=-180, le=180)
    weather: str = Field(default="Clear", max_length=60)
    occurred_at: str | None = None


class FeedbackIn(BaseModel):
    outcome: str = Field(min_length=3, max_length=1200)
    action_taken: str = Field(default="", max_length=1200)


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with closing(db()) as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY, reporter TEXT, vehicle_id TEXT, incident_type TEXT,
            description TEXT, location_name TEXT, latitude REAL, longitude REAL,
            weather TEXT, occurred_at TEXT, severity TEXT, factors TEXT,
            recommended_action TEXT, created_at TEXT, outcome TEXT, action_taken TEXT
        )""")
        conn.commit()


def get_hindsight():
    global hindsight_client, memory_status
    if hindsight_client is not None:
        return hindsight_client
    if Hindsight is None:
        memory_status = "sdk_missing"
        return None
    try:
        api_key = os.getenv("HINDSIGHT_API_KEY")
        hindsight_client = Hindsight(base_url=HINDSIGHT_URL, api_key=api_key, timeout=45.0) if api_key else Hindsight(base_url=HINDSIGHT_URL, timeout=45.0)
        try:
            hindsight_client.create_bank(
                bank_id=BANK_ID,
                name="ROADMEMORY Fleet Safety",
                mission="Remember fleet near-miss incidents, their conditions, contributing factors, interventions and outcomes. Help identify recurring patterns without overstating evidence.",
            )
        except Exception:
            # The bank may already exist; the first memory operation will verify connectivity.
            pass
        memory_status = "connected"
        return hindsight_client
    except Exception as exc:
        memory_status = f"disconnected: {type(exc).__name__}"
        return None


def llm_client():
    key = os.getenv("GROQ_API_KEY")
    if not key or Groq is None:
        return None
    return Groq(api_key=key)


def analyze_incident(payload: IncidentIn) -> dict[str, Any]:
    client = llm_client()
    if client:
        prompt = f"""Analyze this reported road near-miss for a fleet safety team.
Return ONLY valid JSON with keys: severity (Low|Medium|High), factors (array of short strings),
recommended_action (one cautious action for a human fleet manager to review), summary (one sentence).
Do not claim a crash is certain or infer facts not supplied. Recommendations must be preventive and must not direct a driver to take unsafe action.
Incident type: {payload.incident_type}
Description: {payload.description}
Location: {payload.location_name}
Weather: {payload.weather}
"""
        try:
            result = client.chat.completions.create(
                model=GROQ_MODEL,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.2,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result.choices[0].message.content or "{}")
            if parsed.get("severity") not in {"Low", "Medium", "High"}:
                parsed["severity"] = "Medium"
            parsed.setdefault("factors", [payload.weather, payload.incident_type])
            parsed.setdefault("recommended_action", "Ask a fleet safety manager to review this location and report.")
            parsed.setdefault("summary", payload.description[:180])
            return parsed
        except Exception:
            pass
    # Transparent local fallback: keeps report submission usable if Groq is not configured.
    text = f"{payload.description} {payload.weather} {payload.incident_type}".lower()
    severity = "High" if any(w in text for w in ["collision", "almost hit", "brake failure", "brakes failed", "blind turn"]) else "Medium"
    factors = [payload.weather, payload.incident_type]
    if "rain" in text or "wet" in text:
        factors.append("Reduced traction / wet conditions")
    if "visibility" in text or "fog" in text:
        factors.append("Reduced visibility")
    return {
        "severity": severity,
        "factors": list(dict.fromkeys(factors)),
        "recommended_action": "Flag this report for human fleet-safety review; verify the location and conditions before changing routes.",
        "summary": payload.description[:180],
    }


def incident_dict(row: sqlite3.Row) -> dict[str, Any]:
    data = dict(row)
    data["factors"] = json.loads(data["factors"] or "[]")
    return data


@app.on_event("startup")
def startup() -> None:
    init_db()


@app.get("/api/health")
def health():
    client = get_hindsight()
    hindsight_ok = False
    if client:
        try:
            client.get_version()
            hindsight_ok = True
            memory_status_local = "connected"
        except Exception as exc:
            memory_status_local = f"unavailable: {type(exc).__name__}"
    else:
        memory_status_local = memory_status
    return {
        "status": "ok",
        "hindsight": memory_status_local,
        "hindsight_connected": hindsight_ok,
        "groq_configured": bool(os.getenv("GROQ_API_KEY")),
        "bank_id": BANK_ID,
    }


@app.get("/api/incidents")
def list_incidents():
    with closing(db()) as conn:
        rows = conn.execute("SELECT * FROM incidents ORDER BY created_at DESC").fetchall()
    return [incident_dict(r) for r in rows]


@app.post("/api/incidents")
def create_incident(payload: IncidentIn):
    incident_id = "RM-" + uuid.uuid4().hex[:7].upper()
    created_at = datetime.now(timezone.utc).isoformat()
    analysis = analyze_incident(payload)
    occurred_at = payload.occurred_at or created_at
    record = {
        "id": incident_id,
        "reporter": payload.reporter,
        "vehicle_id": payload.vehicle_id,
        "incident_type": payload.incident_type,
        "description": payload.description,
        "location_name": payload.location_name,
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "weather": payload.weather,
        "occurred_at": occurred_at,
        "severity": analysis["severity"],
        "factors": json.dumps(analysis["factors"]),
        "recommended_action": analysis["recommended_action"],
        "created_at": created_at,
        "outcome": "Pending review",
        "action_taken": "",
    }
    with closing(db()) as conn:
        conn.execute("""INSERT INTO incidents VALUES
            (:id,:reporter,:vehicle_id,:incident_type,:description,:location_name,:latitude,:longitude,
             :weather,:occurred_at,:severity,:factors,:recommended_action,:created_at,:outcome,:action_taken)""", record)
        conn.commit()

    memory_saved = False
    client = get_hindsight()
    if client:
        memory_text = (
            f"Fleet near-miss incident {incident_id}. Reporter: {payload.reporter}. Vehicle: {payload.vehicle_id}. "
            f"Incident type: {payload.incident_type}. Description: {payload.description}. "
            f"Location: {payload.location_name} (latitude {payload.latitude}, longitude {payload.longitude}). "
            f"Weather: {payload.weather}. Severity assessed: {analysis['severity']}. "
            f"Contributing factors: {', '.join(analysis['factors'])}. "
            f"Suggested human-reviewed action: {analysis['recommended_action']}. Outcome: pending."
        )
        try:
            client.retain(bank_id=BANK_ID, content=memory_text, context="ROADMEMORY fleet near-miss report", metadata={"incident_id": incident_id, "location": payload.location_name, "severity": analysis["severity"]})
            memory_saved = True
        except Exception as exc:
            memory_status_local = f"retain_failed: {type(exc).__name__}"
        else:
            memory_status_local = "retained"
    else:
        memory_status_local = "not_connected"

    return {"incident": {**record, "factors": analysis["factors"]}, "analysis": analysis, "memory_saved": memory_saved, "memory_status": memory_status_local}


@app.post("/api/incidents/{incident_id}/feedback")
def add_feedback(incident_id: str, payload: FeedbackIn):
    with closing(db()) as conn:
        row = conn.execute("SELECT * FROM incidents WHERE id=?", (incident_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Incident not found")
        conn.execute("UPDATE incidents SET outcome=?, action_taken=? WHERE id=?", (payload.outcome, payload.action_taken, incident_id))
        conn.commit()
        updated = conn.execute("SELECT * FROM incidents WHERE id=?", (incident_id,)).fetchone()
    client = get_hindsight()
    memory_saved = False
    if client:
        try:
            client.retain(
                bank_id=BANK_ID,
                content=f"Outcome update for near-miss {incident_id} at {row['location_name']}: action taken: {payload.action_taken or 'not specified'}. Reported outcome: {payload.outcome}. Use this outcome when considering similar future fleet safety incidents.",
                context="ROADMEMORY verified operator feedback",
                metadata={"incident_id": incident_id, "record_type": "outcome"},
            )
            memory_saved = True
        except Exception:
            pass
    return {"incident": incident_dict(updated), "memory_saved": memory_saved}


@app.post("/api/memory/recall")
def recall_memory(query: str = "near-miss patterns, recurring locations and successful interventions"):
    client = get_hindsight()
    if not client:
        raise HTTPException(status_code=503, detail="Hindsight is not connected. Start the Hindsight service and check backend/.env.")
    try:
        result = client.recall(bank_id=BANK_ID, query=query, budget="mid", max_tokens=2500)
        memories = [{"text": item.text, "type": getattr(item, "type", "memory")} for item in result.results]
        return {"query": query, "memories": memories, "count": len(memories)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Hindsight recall failed: {type(exc).__name__}")


@app.post("/api/memory/reflect")
def reflect_memory(query: str = "What recurring near-miss patterns should fleet safety managers investigate?"):
    client = get_hindsight()
    if not client:
        raise HTTPException(status_code=503, detail="Hindsight is not connected. Start the Hindsight service and check backend/.env.")
    try:
        answer = client.reflect(bank_id=BANK_ID, query=query, budget="mid", context="Fleet safety review. Distinguish evidence from hypotheses. Never claim a location is dangerous based on insufficient reports.")
        return {"query": query, "reflection": answer.text}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Hindsight reflection failed: {type(exc).__name__}")


@app.post("/api/demo/seed")
def seed_demo():
    samples = [
        IncidentIn(reporter="Driver A", vehicle_id="VAN-014", incident_type="Poor visibility", description="I had to brake suddenly because visibility dropped near the junction. No collision occurred.", location_name="Uppal Junction", latitude=17.4050, longitude=78.5590, weather="Rain"),
        IncidentIn(reporter="Driver B", vehicle_id="VAN-021", incident_type="Sudden braking", description="A vehicle emerged from the side road and I braked hard. The road surface was wet.", location_name="Uppal Junction", latitude=17.4054, longitude=78.5585, weather="Rain"),
        IncidentIn(reporter="Driver C", vehicle_id="TRK-008", incident_type="Near collision", description="A near collision while turning; parked vehicles blocked the view of cross traffic.", location_name="Uppal Junction", latitude=17.4047, longitude=78.5594, weather="Cloudy"),
        IncidentIn(reporter="Driver D", vehicle_id="VAN-033", incident_type="Unsafe merge", description="Another vehicle merged abruptly and I had to slow down. No contact occurred.", location_name="Hitech City Road", latitude=17.4435, longitude=78.3772, weather="Clear"),
    ]
    created = []
    for sample in samples:
        created.append(create_incident(sample))
    return {"seeded": len(created), "message": "Synthetic demo incidents added. They are not verified real-world reports."}


@app.get("/api/analytics")
def analytics():
    with closing(db()) as conn:
        rows = conn.execute("SELECT * FROM incidents ORDER BY created_at DESC").fetchall()
    incidents = [incident_dict(r) for r in rows]
    locations: dict[str, dict[str, Any]] = {}
    for item in incidents:
        key = item["location_name"].strip().lower()
        group = locations.setdefault(key, {"location": item["location_name"], "count": 0, "high": 0, "latitude": item["latitude"], "longitude": item["longitude"], "reports": []})
        group["count"] += 1
        group["high"] += int(item["severity"] == "High")
        group["reports"].append(item["id"])
    hotspots = sorted(locations.values(), key=lambda x: (x["count"], x["high"]), reverse=True)
    return {
        "total": len(incidents),
        "high": sum(i["severity"] == "High" for i in incidents),
        "medium": sum(i["severity"] == "Medium" for i in incidents),
        "low": sum(i["severity"] == "Low" for i in incidents),
        "pending": sum(i["outcome"] == "Pending review" for i in incidents),
        "hotspots": hotspots,
        "incidents": incidents,
    }
