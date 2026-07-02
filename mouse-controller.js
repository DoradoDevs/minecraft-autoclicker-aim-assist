// Professional-grade native Windows API mouse controller using Koffi FFI
// Zero Python dependencies - pure JavaScript FFI to Windows DLLs

const koffi = require('koffi');

class MouseController {
  constructor() {
    try {
      // Load user32.dll - Windows native library
      this.user32 = koffi.load('user32.dll');

      // Define POINT structure for Windows API
      const POINT = koffi.struct('POINT', {
        x: 'long',
        y: 'long'
      });

      // Define MOUSEINPUT structure for SendInput
      const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
        dx: 'long',
        dy: 'long',
        mouseData: 'uint',
        dwFlags: 'uint',
        time: 'uint',
        dwExtraInfo: 'uintptr_t'
      });

      // Define KEYBDINPUT structure for keyboard input
      const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
        wVk: 'ushort',
        wScan: 'ushort',
        dwFlags: 'uint',
        time: 'uint',
        dwExtraInfo: 'uintptr_t'
      });

      // Define INPUT union structure (simplified - we'll use separate mouse/keyboard inputs)
      const INPUT = koffi.struct('INPUT', {
        type: 'uint',
        mi: MOUSEINPUT
      });

      const KBDINPUT = koffi.struct('KBDINPUT', {
        type: 'uint',
        ki: KEYBDINPUT
      });

      // Define Windows API functions with proper signatures
      this.GetCursorPos = this.user32.func('bool GetCursorPos(POINT *lpPoint)');
      this.SetCursorPos = this.user32.func('bool SetCursorPos(int X, int Y)');
      this.SendInput = this.user32.func('uint SendInput(uint nInputs, INPUT *pInputs, int cbSize)');

      // Input type constants
      this.INPUT_MOUSE = 0;
      this.INPUT_KEYBOARD = 1;

      // Mouse event flags for SendInput
      this.MOUSEEVENTF_LEFTDOWN = 0x0002;
      this.MOUSEEVENTF_LEFTUP = 0x0004;
      this.MOUSEEVENTF_RIGHTDOWN = 0x0008;
      this.MOUSEEVENTF_RIGHTUP = 0x0010;
      this.MOUSEEVENTF_MIDDLEDOWN = 0x0020;
      this.MOUSEEVENTF_MIDDLEUP = 0x0040;

      // Keyboard event flags
      this.KEYEVENTF_KEYUP = 0x0002;

      // Virtual key codes
      this.VK_E = 0x45;

      this.POINT = POINT;
      this.MOUSEINPUT = MOUSEINPUT;
      this.KEYBDINPUT = KEYBDINPUT;
      this.INPUT = INPUT;
      this.KBDINPUT = KBDINPUT;
      this.INPUT_SIZE = koffi.sizeof(INPUT);
      this.KBDINPUT_SIZE = koffi.sizeof(KBDINPUT);
      this.isNative = true;

      console.log('✓ Native Windows API mouse controller initialized (SendInput)');
    } catch (error) {
      console.error('Failed to initialize native mouse controller:', error);
      this.isNative = false;
    }
  }

  getPosition() {
    if (!this.isNative) return { x: 0, y: 0 };

    try {
      const point = {};
      this.GetCursorPos(point);
      return { x: point.x, y: point.y };
    } catch (error) {
      console.error('GetPosition error:', error);
      return { x: 0, y: 0 };
    }
  }

  moveMouse(x, y) {
    if (!this.isNative) return false;

    try {
      return this.SetCursorPos(Math.round(x), Math.round(y));
    } catch (error) {
      console.error('MoveMouse error:', error);
      return false;
    }
  }

  // Rapid click - send down and up immediately for complete click
  click(button = 'left', duration = 1) {
    if (!this.isNative) return false;

    try {
      let upFlag, downFlag;

      switch (button) {
        case 'left':
          upFlag = this.MOUSEEVENTF_LEFTUP;
          downFlag = this.MOUSEEVENTF_LEFTDOWN;
          break;
        case 'right':
          upFlag = this.MOUSEEVENTF_RIGHTUP;
          downFlag = this.MOUSEEVENTF_RIGHTDOWN;
          break;
        case 'middle':
          upFlag = this.MOUSEEVENTF_MIDDLEUP;
          downFlag = this.MOUSEEVENTF_MIDDLEDOWN;
          break;
        default:
          return false;
      }

      // Send DOWN event
      const inputDown = {
        type: this.INPUT_MOUSE,
        mi: {
          dx: 0,
          dy: 0,
          mouseData: 0,
          dwFlags: downFlag,
          time: 0,
          dwExtraInfo: 0
        }
      };

      // Send UP event immediately after
      const inputUp = {
        type: this.INPUT_MOUSE,
        mi: {
          dx: 0,
          dy: 0,
          mouseData: 0,
          dwFlags: upFlag,
          time: 0,
          dwExtraInfo: 0
        }
      };

      // Send both events as fast as possible
      this.SendInput(1, [inputDown], this.INPUT_SIZE);
      this.SendInput(1, [inputUp], this.INPUT_SIZE);

      return true;
    } catch (error) {
      console.error('Click error:', error);
      return false;
    }
  }

  mouseDown(button = 'left') {
    if (!this.isNative) return false;

    try {
      let downFlag;

      switch (button) {
        case 'left':
          downFlag = this.MOUSEEVENTF_LEFTDOWN;
          break;
        case 'right':
          downFlag = this.MOUSEEVENTF_RIGHTDOWN;
          break;
        case 'middle':
          downFlag = this.MOUSEEVENTF_MIDDLEDOWN;
          break;
        default:
          return false;
      }

      const input = {
        type: this.INPUT_MOUSE,
        mi: {
          dx: 0,
          dy: 0,
          mouseData: 0,
          dwFlags: downFlag,
          time: 0,
          dwExtraInfo: 0
        }
      };

      this.SendInput(1, [input], this.INPUT_SIZE);
      return true;
    } catch (error) {
      console.error('MouseDown error:', error);
      return false;
    }
  }

  mouseUp(button = 'left') {
    if (!this.isNative) return false;

    try {
      let upFlag;

      switch (button) {
        case 'left':
          upFlag = this.MOUSEEVENTF_LEFTUP;
          break;
        case 'right':
          upFlag = this.MOUSEEVENTF_RIGHTUP;
          break;
        case 'middle':
          upFlag = this.MOUSEEVENTF_MIDDLEUP;
          break;
        default:
          return false;
      }

      const input = {
        type: this.INPUT_MOUSE,
        mi: {
          dx: 0,
          dy: 0,
          mouseData: 0,
          dwFlags: upFlag,
          time: 0,
          dwExtraInfo: 0
        }
      };

      this.SendInput(1, [input], this.INPUT_SIZE);
      return true;
    } catch (error) {
      console.error('MouseUp error:', error);
      return false;
    }
  }

  // Synchronous busy-wait. This intentionally blocks the calling thread so the
  // armor-swap macro can run its click sequence with tight, predictable timing.
  // It spins the CPU for the duration, so only use it for the short delays
  // (tens of milliseconds) the macro needs, never for long waits.
  sleep(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Spin until the deadline.
    }
  }

  pressKey(key) {
    if (!this.isNative) return false;

    try {
      let vkCode;

      // Map keys to virtual key codes
      switch (key.toLowerCase()) {
        case 'e':
          vkCode = this.VK_E;
          break;
        default:
          console.error(`Key ${key} not mapped`);
          return false;
      }

      // Key down
      const inputDown = {
        type: this.INPUT_KEYBOARD,
        ki: {
          wVk: vkCode,
          wScan: 0,
          dwFlags: 0,
          time: 0,
          dwExtraInfo: 0
        }
      };

      // Key up
      const inputUp = {
        type: this.INPUT_KEYBOARD,
        ki: {
          wVk: vkCode,
          wScan: 0,
          dwFlags: this.KEYEVENTF_KEYUP,
          time: 0,
          dwExtraInfo: 0
        }
      };

      // Send key down then key up
      this.SendInput(1, [inputDown], this.KBDINPUT_SIZE);
      this.sleep(10);
      this.SendInput(1, [inputUp], this.KBDINPUT_SIZE);

      return true;
    } catch (error) {
      console.error('PressKey error:', error);
      return false;
    }
  }

  cleanup() {
    // Koffi handles cleanup automatically
  }
}

module.exports = new MouseController();
