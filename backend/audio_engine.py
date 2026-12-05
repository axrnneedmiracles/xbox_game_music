"""Real-time WASAPI loopback audio analyzer and dual-motor haptic mapper."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, asdict
import math
import threading
import time
from typing import Any, Deque, Dict, List, Optional

import numpy as np
import pyaudiowpatch as pyaudio

from backend.xinput_driver import XInputDriver


@dataclass
class HapticConfig:
    enabled: bool = True
    master_intensity: float = 0.85
    left_gain: float = 1.15
    right_gain: float = 1.0
    sensitivity: float = 1.0
    mode: str = "dual_split"  # dual_split | bass_cannon | beat_pulse | chill_wave
    controller_index: int = -1  # -1 = auto first connected
    device_index: Optional[int] = None


class AudioHapticEngine:
    """Captures system audio via WASAPI loopback and drives XInput dual motors."""

    FFT_SIZE = 2048
    NUM_BANDS = 48
    WAVE_POINTS = 64
    TARGET_FPS = 60.0

    def __init__(self, xinput: XInputDriver) -> None:
        self.xinput = xinput
        self.config = HapticConfig()
        self._config_lock = threading.Lock()

        self._pa: Optional[pyaudio.PyAudio] = None
        self._stream: Any = None
        self._sample_rate: int = 48000
        self._channels: int = 2
        self._device_name: str = "Initializing..."
        self._device_index: Optional[int] = None
        self._error: Optional[str] = None

        # Ring buffer for incoming mono & stereo audio samples
        self._buf_lock = threading.Lock()
        self._mono_ring: Deque[np.ndarray] = deque(maxlen=16)
        self._last_audio_ts: float = 0.0
        self._latest_lr = (0.0, 0.0)

        # DSP / AGC state
        self._hann = np.hanning(self.FFT_SIZE).astype(np.float32)
        self._bass_env = 0.02
        self._mid_env = 0.02
        self._high_env = 0.02
        self._prev_bass = 0.0
        self._prev_high = 0.0
        self._left_smooth = 0.0
        self._right_smooth = 0.0
        self._beat_times: Deque[float] = deque(maxlen=24)
        self._last_beat_ts = 0.0
        self._beat_flash = 0.0
        self._estimated_bpm = 0.0

        # Test pulse override
        self._pulse_until = 0.0
        self._pulse_left = 0.0
        self._pulse_right = 0.0

        # Latest telemetry snapshot
        self._telemetry_lock = threading.Lock()
        self._telemetry: Dict[str, Any] = self._empty_telemetry()

        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._last_slot_check = 0.0
        self._connected_slots: List[int] = []

    def _empty_telemetry(self) -> Dict[str, Any]:
        return {
            "ts": time.time(),
            "audio_active": False,
            "device_name": self._device_name,
            "device_index": self._device_index,
            "sample_rate": self._sample_rate,
            "error": self._error,
            "controller_connected": False,
            "connected_slots": [],
            "active_slot": None,
            "left_motor": 0.0,
            "right_motor": 0.0,
            "bass": 0.0,
            "mid": 0.0,
            "high": 0.0,
            "rms_db": -60.0,
            "peak_db": -60.0,
            "stereo_l": 0.0,
            "stereo_r": 0.0,
            "bpm": 0.0,
            "beat_hit": False,
            "beat_flash": 0.0,
            "bands": [0.0] * self.NUM_BANDS,
            "waveform": [0.0] * self.WAVE_POINTS,
            "gamepad": self.xinput.get_gamepad_input(0),
            "config": asdict(self.config),
        }

    def list_loopback_devices(self) -> List[Dict[str, Any]]:
        """List available WASAPI loopback audio output devices."""
        devices: List[Dict[str, Any]] = []
        pa = self._pa or pyaudio.PyAudio()
        own_pa = self._pa is None
        try:
            try:
                wasapi_info = pa.get_host_api_info_by_type(pyaudio.paWASAPI)
                wasapi_idx = wasapi_info["index"]
            except OSError:
                return devices

            for i in range(pa.get_device_count()):
                info = pa.get_device_info_by_index(i)
                if info.get("hostApi") == wasapi_idx and info.get("isLoopbackDevice"):
                    devices.append(
                        {
                            "index": int(info["index"]),
                            "name": str(info["name"]),
                            "sample_rate": int(info["defaultSampleRate"]),
                            "channels": int(info["maxInputChannels"]),
                            "is_active": info["index"] == self._device_index,
                        }
                    )
        finally:
            if own_pa:
                pa.terminate()
        return devices

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._pa = pyaudio.PyAudio()
        self._open_loopback_stream(self.config.device_index)
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._running = False
        if self._thread is not None:
            self._thread.join(timeout=1.5)
            self._thread = None
        self._close_stream()
        if self._pa is not None:
            try:
                self._pa.terminate()
            except Exception:
                pass
            self._pa = None
        self.xinput.stop_all()

    def update_config(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        switch_dev = False
        new_dev_idx = None
        with self._config_lock:
            for key in (
                "enabled",
                "master_intensity",
                "left_gain",
                "right_gain",
                "sensitivity",
                "mode",
                "controller_index",
            ):
                if key in updates:
                    setattr(self.config, key, updates[key])
            if "device_index" in updates and updates["device_index"] != self.config.device_index:
                self.config.device_index = updates["device_index"]
                switch_dev = True
                new_dev_idx = updates["device_index"]

            self.config.master_intensity = max(0.0, min(1.0, float(self.config.master_intensity)))
            self.config.left_gain = max(0.0, min(2.0, float(self.config.left_gain)))
            self.config.right_gain = max(0.0, min(2.0, float(self.config.right_gain)))
            self.config.sensitivity = max(0.25, min(2.5, float(self.config.sensitivity)))
            cfg_dict = asdict(self.config)

        if switch_dev:
            self._open_loopback_stream(new_dev_idx)

        return cfg_dict

    def trigger_test_pulse(self, left: float = 0.85, right: float = 0.85, duration_s: float = 0.35) -> None:
        self._pulse_left = max(0.0, min(1.0, float(left)))
        self._pulse_right = max(0.0, min(1.0, float(right)))
        self._pulse_until = time.time() + max(0.05, min(2.0, float(duration_s)))

    def get_telemetry(self) -> Dict[str, Any]:
        with self._telemetry_lock:
            return dict(self._telemetry)

    def _close_stream(self) -> None:
        if self._stream is not None:
            try:
                if self._stream.is_active():
                    self._stream.stop_stream()
                self._stream.close()
            except Exception:
                pass
            self._stream = None

    def _open_loopback_stream(self, requested_index: Optional[int] = None) -> None:
        self._close_stream()
        if self._pa is None:
            return

        try:
            device_info = None
            if requested_index is not None:
                device_info = self._pa.get_device_info_by_index(int(requested_index))
            else:
                try:
                    device_info = self._pa.get_default_wasapi_loopback()
                except Exception:
                    # Fallback: pick first loopback device
                    for i in range(self._pa.get_device_count()):
                        info = self._pa.get_device_info_by_index(i)
                        if info.get("isLoopbackDevice"):
                            device_info = info
                            break

            if not device_info:
                self._error = "No WASAPI loopback audio device found."
                self._device_name = "Unavailable"
                return

            self._device_index = int(device_info["index"])
            self._device_name = str(device_info["name"])
            self._sample_rate = int(device_info["defaultSampleRate"])
            self._channels = max(1, int(device_info["maxInputChannels"]))
            self._error = None

            def _audio_callback(in_data, frame_count, time_info, status):
                if in_data:
                    samples = np.frombuffer(in_data, dtype=np.float32)
                    if self._channels >= 2 and len(samples) >= self._channels:
                        reshaped = samples.reshape(-1, self._channels)
                        l_rms = float(np.sqrt(np.mean(reshaped[:, 0] ** 2)))
                        r_rms = float(np.sqrt(np.mean(reshaped[:, 1] ** 2)))
                        mono = np.mean(reshaped, axis=1).astype(np.float32)
                    else:
                        mono = samples.astype(np.float32)
                        rms = float(np.sqrt(np.mean(mono ** 2))) if len(mono) else 0.0
                        l_rms = rms
                        r_rms = rms

                    with self._buf_lock:
                        self._mono_ring.append(mono)
                        self._latest_lr = (l_rms, r_rms)
                        self._last_audio_ts = time.time()
                return (None, pyaudio.paContinue)

            self._stream = self._pa.open(
                format=pyaudio.paFloat32,
                channels=self._channels,
                rate=self._sample_rate,
                frames_per_buffer=1024,
                input=True,
                input_device_index=self._device_index,
                stream_callback=_audio_callback,
            )
            self._stream.start_stream()
        except Exception as exc:
            self._error = f"Audio loopback error: {exc}"
            self._device_name = "Error"

    def _run_loop(self) -> None:
        frame_interval = 1.0 / self.TARGET_FPS
        while self._running:
            t0 = time.perf_counter()
            self._step()
            elapsed = time.perf_counter() - t0
            sleep_for = frame_interval - elapsed
            if sleep_for > 0:
                time.sleep(sleep_for)

    def _step(self) -> None:
        now = time.time()

        # Poll XInput connected slots at ~2 Hz
        if now - self._last_slot_check >= 0.5:
            self._connected_slots = self.xinput.get_connected_slots()
            self._last_slot_check = now

        with self._config_lock:
            cfg = HapticConfig(**asdict(self.config))

        active_slot: Optional[int] = None
        if cfg.controller_index >= 0 and cfg.controller_index in self._connected_slots:
            active_slot = cfg.controller_index
        elif self._connected_slots:
            active_slot = self._connected_slots[0]

        # Grab latest audio chunks
        with self._buf_lock:
            audio_age = now - self._last_audio_ts
            chunks = list(self._mono_ring)
            stereo_l, stereo_r = self._latest_lr

        audio_active = audio_age < 0.12 and len(chunks) > 0

        if audio_active:
            merged = np.concatenate(chunks)
            if len(merged) >= self.FFT_SIZE:
                window_samples = merged[-self.FFT_SIZE :]
            else:
                window_samples = np.pad(merged, (self.FFT_SIZE - len(merged), 0))
        else:
            window_samples = np.zeros(self.FFT_SIZE, dtype=np.float32)
            stereo_l = 0.0
            stereo_r = 0.0

        rms = float(np.sqrt(np.mean(window_samples ** 2))) if len(window_samples) else 0.0
        peak = float(np.max(np.abs(window_samples))) if len(window_samples) else 0.0
        rms_db = 20.0 * math.log10(max(rms, 1e-4))
        peak_db = 20.0 * math.log10(max(peak, 1e-4))

        # Check if signal is effectively silent
        is_audible = audio_active and rms > 0.0012

        if is_audible:
            spectrum = np.abs(np.fft.rfft(window_samples * self._hann)) / (self.FFT_SIZE * 0.25)
            freqs = np.fft.rfftfreq(self.FFT_SIZE, d=1.0 / self._sample_rate)

            bass_mask = (freqs >= 24) & (freqs <= 145)
            mid_mask = (freqs > 145) & (freqs <= 1600)
            high_mask = (freqs > 1600) & (freqs <= 8000)

            raw_bass = float(np.sqrt(np.mean(spectrum[bass_mask] ** 2))) if np.any(bass_mask) else 0.0
            raw_mid = float(np.sqrt(np.mean(spectrum[mid_mask] ** 2))) if np.any(mid_mask) else 0.0
            raw_high = float(np.sqrt(np.mean(spectrum[high_mask] ** 2))) if np.any(high_mask) else 0.0

            # Adaptive AGC envelopes
            self._bass_env = max(0.015, self._bass_env * 0.992 + raw_bass * 0.008)
            self._mid_env = max(0.012, self._mid_env * 0.992 + raw_mid * 0.008)
            self._high_env = max(0.008, self._high_env * 0.992 + raw_high * 0.008)

            norm_bass = min(1.3, (raw_bass / (self._bass_env * 2.15)) * cfg.sensitivity)
            norm_mid = min(1.3, (raw_mid / (self._mid_env * 2.25)) * cfg.sensitivity)
            norm_high = min(1.3, (raw_high / (self._high_env * 2.35)) * cfg.sensitivity)

            # Transient / onset flux
            bass_flux = max(0.0, norm_bass - self._prev_bass)
            high_flux = max(0.0, norm_high - self._prev_high)
            self._prev_bass = norm_bass * 0.72 + self._prev_bass * 0.28
            self._prev_high = norm_high * 0.65 + self._prev_high * 0.35

            # Beat detection on bass transient
            beat_hit = False
            if bass_flux > 0.22 and norm_bass > 0.55 and (now - self._last_beat_ts) > 0.24:
                beat_hit = True
                self._beat_flash = 1.0
                if self._last_beat_ts > 0 and (now - self._last_beat_ts) < 1.8:
                    self._beat_times.append(now - self._last_beat_ts)
                    if len(self._beat_times) >= 4:
                        median_dt = float(np.median(list(self._beat_times)))
                        if median_dt > 0.25:
                            bpm = 60.0 / median_dt
                            while bpm < 70:
                                bpm *= 2
                            while bpm > 175:
                                bpm /= 2
                            self._estimated_bpm = round(bpm, 1)
                self._last_beat_ts = now
            else:
                self._beat_flash = max(0.0, self._beat_flash * 0.84)

            # 48 log-spaced frequency bands for visualizer
            bands = self._compute_log_bands(spectrum, freqs)

            # Downsampled waveform
            step = max(1, len(window_samples) // self.WAVE_POINTS)
            waveform = [
                round(float(np.clip(x * 2.2, -1.0, 1.0)), 4)
                for x in window_samples[::step][: self.WAVE_POINTS]
            ]

            # Dual motor mapping based on selected mode
            target_left, target_right = self._map_motors(
                mode=cfg.mode,
                bass=norm_bass,
                mid=norm_mid,
                high=norm_high,
                bass_flux=bass_flux,
                high_flux=high_flux,
                beat_flash=self._beat_flash,
            )
        else:
            norm_bass = 0.0
            norm_mid = 0.0
            norm_high = 0.0
            beat_hit = False
            self._beat_flash = max(0.0, self._beat_flash * 0.80)
            bands = [0.0] * self.NUM_BANDS
            waveform = [0.0] * self.WAVE_POINTS
            target_left = 0.0
            target_right = 0.0

        # Smooth motor transitions so motors feel punchy yet organic
        self._left_smooth = self._left_smooth * 0.35 + target_left * 0.65
        self._right_smooth = self._right_smooth * 0.25 + target_right * 0.75

        out_left = min(1.0, self._left_smooth * cfg.left_gain * cfg.master_intensity)
        out_right = min(1.0, self._right_smooth * cfg.right_gain * cfg.master_intensity)

        if not cfg.enabled:
            out_left = 0.0
            out_right = 0.0

        # Test pulse overrides normal output briefly when triggered from UI
        if now < self._pulse_until:
            out_left = self._pulse_left
            out_right = self._pulse_right

        # Send to XInput controller and read live gamepad state
        if active_slot is not None:
            self.xinput.set_vibration(active_slot, out_left, out_right)
            gamepad_state = self.xinput.get_gamepad_input(active_slot)
        else:
            gamepad_state = self.xinput.get_gamepad_input(0)

        snapshot = {
            "ts": now,
            "audio_active": is_audible,
            "device_name": self._device_name,
            "device_index": self._device_index,
            "sample_rate": self._sample_rate,
            "error": self._error,
            "controller_connected": active_slot is not None,
            "connected_slots": self._connected_slots,
            "active_slot": active_slot,
            "left_motor": round(out_left, 4),
            "right_motor": round(out_right, 4),
            "bass": round(min(1.0, norm_bass), 4),
            "mid": round(min(1.0, norm_mid), 4),
            "high": round(min(1.0, norm_high), 4),
            "rms_db": round(rms_db, 1),
            "peak_db": round(peak_db, 1),
            "stereo_l": round(min(1.0, stereo_l * 4.0), 4),
            "stereo_r": round(min(1.0, stereo_r * 4.0), 4),
            "bpm": self._estimated_bpm,
            "beat_hit": beat_hit,
            "beat_flash": round(self._beat_flash, 4),
            "bands": bands,
            "waveform": waveform,
            "gamepad": gamepad_state,
            "config": asdict(cfg),
        }

        with self._telemetry_lock:
            self._telemetry = snapshot

    def _compute_log_bands(self, spectrum: np.ndarray, freqs: np.ndarray) -> List[float]:
        edges = np.geomspace(28.0, min(14000.0, self._sample_rate * 0.45), self.NUM_BANDS + 1)
        out: List[float] = []
        for i in range(self.NUM_BANDS):
            mask = (freqs >= edges[i]) & (freqs < edges[i + 1])
            if np.any(mask):
                val = float(np.mean(spectrum[mask]))
                # Mild perceptual scaling
                scaled = min(1.0, math.log1p(val * 18.0) / 2.6)
            else:
                scaled = 0.0
            out.append(round(scaled, 4))
        return out

    @staticmethod
    def _map_motors(
        mode: str,
        bass: float,
        mid: float,
        high: float,
        bass_flux: float,
        high_flux: float,
        beat_flash: float,
    ) -> tuple[float, float]:
        if mode == "bass_cannon":
            left = min(1.0, (bass ** 1.15) * 0.95 + bass_flux * 0.7)
            right = min(1.0, (bass ** 1.3) * 0.65 + high_flux * 0.45)
        elif mode == "beat_pulse":
            left = min(1.0, beat_flash * 0.95 + bass_flux * 0.8)
            right = min(1.0, high_flux * 1.4 + beat_flash * 0.45)
        elif mode == "chill_wave":
            left = min(1.0, bass * 0.65 + mid * 0.2)
            right = min(1.0, (mid * 0.45 + high * 0.45))
        else:  # dual_split (default): Bass -> Left heavy motor, Mids/Highs/Transients -> Right crisp motor
            left = min(1.0, (bass ** 1.2) * 0.85 + bass_flux * 0.65)
            right = min(1.0, (high * 0.55 + mid * 0.30) + high_flux * 1.1)

        # Noise gate so subtle background hiss doesn't buzz the controller
        if left < 0.06:
            left = 0.0
        if right < 0.06:
            right = 0.0
        return left, right
