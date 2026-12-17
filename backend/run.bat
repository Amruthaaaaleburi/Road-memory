@echo off
cd /d %~dp0
if not exist .venv (
  py -3.11 -m venv .venv 2>nul || py -3 -m venv .venv
)
call .venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
if not exist .env copy .env.example .env
echo Starting ROADMEMORY API at http://localhost:8000
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
