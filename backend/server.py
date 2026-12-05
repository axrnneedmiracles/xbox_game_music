"""FastAPI + WebSocket server for Controller Music Haptics & Visualizer."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.audio_engine import AudioHapticEngine
from backend.xinput_driver import XInputDriver

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"

xinput = XInputDriver()
engine = AudioHapticEngine(xinput)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine.start()
    try:
        yield
    finally:
        engine.stop()


app = FastAPI(title="PulseSync Xbox Haptics", lifespan=lifespan)

if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/api/devices")
async def get_devices():
    return {
        "devices": engine.list_loopback_devices(),
        "xinput_available": xinput.available,
        "connected_slots": xinput.get_connected_slots(),
    }


@app.get("/api/status")
async def get_status():
    return engine.get_telemetry()


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    async def receiver():
        try:
            while True:
                raw = await websocket.receive_text()
                msg: Dict[str, Any] = json.loads(raw)
                action = msg.get("action")
                if action == "set_config":
                    engine.update_config(msg.get("config", {}))
                elif action == "test_pulse":
                    engine.trigger_test_pulse(
                        left=float(msg.get("left", 0.85)),
                        right=float(msg.get("right", 0.85)),
                        duration_s=float(msg.get("duration", 0.35)),
                    )
                elif action == "list_devices":
                    await websocket.send_json(
                        {"type": "devices", "devices": engine.list_loopback_devices()}
                    )
        except (WebSocketDisconnect, asyncio.CancelledError):
            pass
        except Exception:
            pass

    recv_task = asyncio.create_task(receiver())
    try:
        while True:
            telemetry = engine.get_telemetry()
            await websocket.send_json({"type": "telemetry", "data": telemetry})
            await asyncio.sleep(1.0 / 60.0)
    except (WebSocketDisconnect, asyncio.CancelledError):
        pass
    finally:
        recv_task.cancel()
