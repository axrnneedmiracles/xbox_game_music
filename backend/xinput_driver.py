"""Windows XInput driver for Xbox-style controller dual-motor haptics."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import threading
from typing import Dict, List, Optional


class XINPUT_VIBRATION(ctypes.Structure):
    _fields_ = [
        ("wLeftMotorSpeed", wintypes.WORD),
        ("wRightMotorSpeed", wintypes.WORD),
    ]


class XINPUT_GAMEPAD(ctypes.Structure):
    _fields_ = [
        ("wButtons", wintypes.WORD),
        ("bLeftTrigger", ctypes.c_ubyte),
        ("bRightTrigger", ctypes.c_ubyte),
        ("sThumbLX", ctypes.c_short),
        ("sThumbLY", ctypes.c_short),
        ("sThumbRX", ctypes.c_short),
        ("sThumbRY", ctypes.c_short),
    ]


class XINPUT_STATE(ctypes.Structure):
    _fields_ = [
        ("dwPacketNumber", wintypes.DWORD),
        ("Gamepad", XINPUT_GAMEPAD),
    ]


ERROR_SUCCESS = 0
MAX_CONTROLLERS = 4


class XInputDriver:
    """Thread-safe wrapper around Windows XInput DLL for dual-motor rumble."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._dll = self._load_xinput()
        self._last_speeds: Dict[int, tuple[int, int]] = {}

        if self._dll is not None:
            self._dll.XInputSetState.argtypes = [
                wintypes.DWORD,
                ctypes.POINTER(XINPUT_VIBRATION),
            ]
            self._dll.XInputSetState.restype = wintypes.DWORD

            self._dll.XInputGetState.argtypes = [
                wintypes.DWORD,
                ctypes.POINTER(XINPUT_STATE),
            ]
            self._dll.XInputGetState.restype = wintypes.DWORD

    @staticmethod
    def _load_xinput() -> Optional[ctypes.WinDLL]:
        for dll_name in ("xinput1_4.dll", "xinput1_3.dll", "xinput9_1_0.dll"):
            try:
                return ctypes.WinDLL(dll_name)
            except OSError:
                continue
        return None

    @property
    def available(self) -> bool:
        return self._dll is not None

    def get_connected_slots(self) -> List[int]:
        """Return list of connected XInput controller indices (0-3)."""
        if self._dll is None:
            return []
        connected: List[int] = []
        state = XINPUT_STATE()
        with self._lock:
            for idx in range(MAX_CONTROLLERS):
                res = self._dll.XInputGetState(idx, ctypes.byref(state))
                if res == ERROR_SUCCESS:
                    connected.append(idx)
        return connected

    def set_vibration(
        self,
        user_index: int,
        left_motor: float,
        right_motor: float,
    ) -> bool:
        """Set dual motor speeds in [0.0, 1.0].

        Left motor = low-frequency heavy rumble.
        Right motor = high-frequency crisp/buzz rumble.
        """
        if self._dll is None or not (0 <= user_index < MAX_CONTROLLERS):
            return False

        left_clamped = max(0.0, min(1.0, float(left_motor)))
        right_clamped = max(0.0, min(1.0, float(right_motor)))

        left_word = int(round(left_clamped * 65535))
        right_word = int(round(right_clamped * 65535))

        with self._lock:
            vib = XINPUT_VIBRATION(
                wLeftMotorSpeed=left_word,
                wRightMotorSpeed=right_word,
            )
            res = self._dll.XInputSetState(user_index, ctypes.byref(vib))
            if res == ERROR_SUCCESS:
                self._last_speeds[user_index] = (left_word, right_word)
                return True
            return False

    def stop(self, user_index: int) -> None:
        self.set_vibration(user_index, 0.0, 0.0)

    def stop_all(self) -> None:
        for idx in range(MAX_CONTROLLERS):
            self.set_vibration(idx, 0.0, 0.0)

    def get_gamepad_input(self, user_index: int) -> Dict[str, float | bool]:
        """Read normalized sticks, triggers, and face/dpad buttons for a controller."""
        empty: Dict[str, float | bool] = {
            "lx": 0.0,
            "ly": 0.0,
            "lt": 0.0,
            "rt": 0.0,
            "up": False,
            "down": False,
            "left": False,
            "right": False,
            "a": False,
            "b": False,
            "x": False,
            "y": False,
        }
        if self._dll is None or not (0 <= user_index < MAX_CONTROLLERS):
            return empty

        state = XINPUT_STATE()
        with self._lock:
            res = self._dll.XInputGetState(user_index, ctypes.byref(state))
        if res != ERROR_SUCCESS:
            return empty

        gp = state.Gamepad
        deadzone = 3800.0

        def _norm_stick(val: int) -> float:
            if abs(val) < deadzone:
                return 0.0
            sign = 1.0 if val > 0 else -1.0
            mag = (abs(val) - deadzone) / (32767.0 - deadzone)
            # Smooth precision curve near center
            curved = mag ** 1.65
            return round(max(-1.0, min(1.0, sign * curved)), 4)

        btns = int(gp.wButtons)
        return {
            "lx": _norm_stick(gp.sThumbLX),
            "ly": _norm_stick(gp.sThumbLY),
            "lt": round(gp.bLeftTrigger / 255.0, 3),
            "rt": round(gp.bRightTrigger / 255.0, 3),
            "up": bool(btns & 0x0001),
            "down": bool(btns & 0x0002),
            "left": bool(btns & 0x0004),
            "right": bool(btns & 0x0008),
            "a": bool(btns & 0x1000),
            "b": bool(btns & 0x2000),
            "x": bool(btns & 0x4000),
            "y": bool(btns & 0x8000),
        }
