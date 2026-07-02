# Autoclicker + Aim Assist

A Windows desktop autoclicker with humanized click timing, a color-based soft
aim-assist, and a Minecraft armor-swap macro. Built with Electron and
[koffi](https://koffi.dev/) FFI bindings that call the native Windows `user32`
and `gdi32` APIs directly — no Python, no RobotJS, no native build step.

> **Use responsibly.** Automating input in online games commonly violates their
> terms of service and anti-cheat rules and can get your account banned. Only
> use this against software where automation is permitted (single-player,
> practice, accessibility, UI testing, your own projects). You are responsible
> for how you use it.

## Features

- **Autoclicker** — 1–20 clicks per second, left or right button. Runs while you
  hold the physical left mouse button (detected via `GetAsyncKeyState`) and can
  be armed/disarmed with a global hotkey (default `F6`).
- **Humanized timing** — optional variance layer (`humanizer.js`) that combines
  Perlin-style noise, a Box-Muller Gaussian jitter, occasional micro-bursts, and
  rare short pauses so the click interval is not perfectly constant. This varies
  *timing only*; it does not move the cursor or guarantee anything about
  detection.
- **Soft aim-assist** — `aim-assist.js` samples screen pixels around the cursor
  with `GetPixel`, looks for bright/saturated colors, and applies a smooth,
  clamped magnetic pull toward the nearest match. Adjustable strength and range.
- **Armor-swap macro** — calibrate eight inventory slots once, then swap two
  Minecraft armor sets with a single hotkey (default `F7`).
- **System tray** — closing the window hides it to the tray; global hotkeys keep
  working in the background.
- **Panic quit** — a confirmation button that immediately stops all automation
  and exits.

## How it works

| File | Responsibility |
|------|----------------|
| `main.js` | Electron main process: window/tray, hotkeys, click loop, armor macro, IPC. |
| `renderer.js` | UI logic and IPC messages to the main process. |
| `index.html` / `styles.css` | The control-panel UI. |
| `mouse-controller.js` | FFI wrapper around `SendInput`/`SetCursorPos`/`GetCursorPos` for mouse and key events. |
| `humanizer.js` | Timing-variance math (Perlin noise, Box-Muller). |
| `aim-assist.js` | Screen-pixel sampling (`GetDC`/`GetPixel`) and soft-aim vector math. |

The app makes **no network calls** and collects **no telemetry** — everything
runs locally. Armor-swap calibration is the only persisted state, saved to
`armor-settings.json` under Electron's per-user `userData` directory.

## Requirements

- Windows 10 or 11 (uses `user32.dll` / `gdi32.dll`; Windows-only).
- Node.js 18+ and npm.

## Setup

```bash
npm install
npm start
```

`koffi` ships prebuilt binaries, so there is no native compiler or Python
toolchain to install.

## Usage

1. Launch the app (`npm start`).
2. Set clicks-per-second and pick left/right click.
3. (Optional) toggle **Human-Like Randomization** and/or **Soft Aim Assist** and
   tune their sliders.
4. Press the toggle hotkey (default `F6`) to arm the clicker, then hold the
   physical left mouse button to click.
5. Close the window to keep it running in the system tray; use **Panic Quit** or
   the tray menu to exit.

### Armor swap (Minecraft)

Open the **Armor Swap** tab, run calibration once (it walks you through clicking
your four equipped and four spare armor slots), then press the armor hotkey
(default `F7`) to swap sets.

## Build a Windows executable

```bash
npm run build
```

Output goes to `dist/`. `npm run lint` runs a `node --check` syntax pass over the
source files.

## License

[MIT](LICENSE).
