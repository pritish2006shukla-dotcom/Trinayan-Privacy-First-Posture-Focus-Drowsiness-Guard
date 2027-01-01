# Trinayan-Privacy-First-Posture-Focus-Drowsiness-Guard

Privacy-first, on-device webcam posture, focus, and drowsiness-risk guard built for **OpenVerse '26**. MediaPipe inference runs locally in the browser so raw video frames do not leave the user's device.

## Key Features
- **3-Second Calibration:** Captures a personal baseline before active monitoring begins.
- **State Synchronization:** Keeps `WebcamHUD` badges, `alertReason` cues, and the `Current Session` `State` card aligned (`IDLE`, `CALIBRATING`, `FOCUSED`, `SLOUCHING`, `DROWSY`, `AWAY`).
- **On-Device Privacy:** No raw camera stream upload; ended sessions store compact numeric summaries in `localStorage` (`score`, `durationSec`, `mode`, `slouchCount`, `drowsyCount`).
- **Simulated Fallback (`Demo Mode`):** Labeled demo scenes let reviewers verify `SLOUCHING`, `DROWSY`, and `AWAY` transitions when live glasses reflection or lighting blocks tracking.
- **Clean Camera Controls:** Includes `Stop Camera` and `End & Save Session` cleanup.

## Tech Stack
- React, Vite, Tailwind CSS
- Browser-based MediaPipe vision engine (`src/core/visionEngine.js`)
- Calibration & state machine (`src/core/calibration.js`, `src/core/statemachine.js`)
- HUD & session summary UI (`src/components/webcamHUD.jsx`, `src/app.jsx`)

## Getting Started
```bash
npm install
npm run dev
