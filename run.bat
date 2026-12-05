@echo off
title PULSESYNC - Xbox Dual-Motor Music Haptics
cd /d "%~dp0"
start "" http://127.0.0.1:8765
.\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 127.0.0.1 --port 8765
