# PULSESYNC — Dual-Motor Xbox Haptics & Beat Flight

Sync your Xbox-style controller's dual vibration motors with any music playing on YouTube (or anywhere on Windows), complete with a live 60 FPS audio-reactive visualizer and **BEAT FLIGHT** — a controller-piloted arcade plane game where the music's beats drive the top and bottom walls, sync rings, and drones.

## Features
- **Real-Time WASAPI Audio Loopback**: Captures system audio from YouTube in the built-in deck or any browser/app at 60 FPS (`pyaudiowpatch` + `numpy` FFT).
- **Native Windows XInput Dual-Motor Haptics**: Drives the Left (heavy low-frequency) and Right (crisp high-frequency) motors independently with 4 modes (`Dual Split`, `Bass Cannon`, `Beat Pulse`, `Chill Wave`), adaptive AGC, and gain/sensitivity sliders.
- **BEAT FLIGHT Arcade Game**: Fly a cyber-jet with your Xbox Left Stick / D-Pad (or WASD / Arrows) and Dash with `A` / `RT` / `Space` through smooth, live beat-driven top & bottom neon walls. Automatically pauses when music stops and resumes when music plays.
- **Live Telemetry & Visualizer**: 48-band radial spectrum, oscilloscope waveform, estimated BPM, RMS/Peak dB, stereo L/R meters, and live glowing controller motor telemetry.

## Quick Start (Windows)
1. Connect your Xbox-style controller via USB or Bluetooth.
2. Create a virtual environment and install dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```
3. Run the server (or double-click `run.bat`):
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 127.0.0.1 --port 8765
   ```
4. Open `http://127.0.0.1:8765` in your browser and play any YouTube track!
