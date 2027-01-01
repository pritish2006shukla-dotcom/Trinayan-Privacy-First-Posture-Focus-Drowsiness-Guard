export function computeWellnessScore({
  monitoredSeconds = 0,
  slouchSeconds = 0,
  drowsySeconds = 0,
  slouchWeight = 0.5,
  drowsyWeight = 0.5,
}) {
  if (monitoredSeconds <= 0) {
    return { score: 100, monitoredSeconds: 0, isProvisional: true };
  }

  const slouchRatio = Math.min(1, slouchSeconds / monitoredSeconds);
  const drowsyRatio = Math.min(1, drowsySeconds / monitoredSeconds);
  const penalty = 100 * (slouchWeight * slouchRatio + drowsyWeight * drowsyRatio);
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  return { score, monitoredSeconds, isProvisional: false };
}

import { useCallback, useEffect, useRef, useState } from "react";
import WebcamHUD from "./components/webcamHUD.jsx";
import { createVisionEngine } from "./core/visionEngine";
import { createCalibrator } from "./core/calibration";
import { createStateMachine } from "./core/statemachine.js";

const STORAGE_KEY = "trinayan_sessions_v1";

const EMPTY_STATS = {
  focusedMs: 0,
  slouchMs: 0,
  drowsyMs: 0,
  slouchCount: 0,
  drowsyCount: 0,
  monitoredMs: 0,
  awayMs: 0,
  idleMs: 0,
};

const DEMO_SCENES = [
  { state: "FOCUSED", ear: 0.29, neckAngle: 7.5, shoulderTilt: 1.2, deltaFocusMs: 400 },
  { state: "SLOUCHING", ear: 0.28, neckAngle: 22.0, shoulderTilt: 12.5, deltaSlouchMs: 400, slouchInc: 1 },
  { state: "DROWSY", ear: 0.14, neckAngle: 15.0, shoulderTilt: 3.0, deltaDrowsyMs: 400, drowsyInc: 1 },
  { state: "AWAY", ear: null, neckAngle: null, shoulderTilt: null, deltaFocusMs: 0 },
];

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSession(entry) {
  const prev = loadHistory();
  const next = [entry, ...prev].slice(0, 10);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

function playSoftBeep(freq = 620) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Ignore audio permission blocks during headless/muted demos
  }
}

export default function App() {
  const videoRef = useRef(null);
  const engineRef = useRef(null);
  const calibratorRef = useRef(createCalibrator(3000));
  const baselineRef = useRef(null);
  const stateMachineRef = useRef(null);
  const rafRef = useRef(null);
  const streamRef = useRef(null);
  const loopTokenRef = useRef(0);
  const demoStatsRef = useRef({ ...EMPTY_STATS });
  const demoIdxRef = useRef(0);
  const lastAlertStateRef = useRef("FOCUSED");
  const sessionStartRef = useRef(Date.now());

  const [running, setRunning] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [status, setStatus] = useState("IDLE");
  const [calProgress, setCalProgress] = useState(0);
  const [score, setScore] = useState(100);
  const [metrics, setMetrics] = useState(null);
  const [landmarks, setLandmarks] = useState(null);
  const [stats, setStats] = useState({ ...EMPTY_STATS });
  const [history, setHistory] = useState(loadHistory);
  const [error, setError] = useState("");
  const [alertReason, setAlertReason] = useState(null);
  const [trackingStatus, setTrackingStatus] = useState("camera_off");

  const stopCamera = useCallback(() => {
    loopTokenRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setRunning(false);
    setTrackingStatus("camera_off");
  }, []);

  const persistCurrentSummary = useCallback((finalStats, finalScore, modeLabel) => {
    const totalMs = finalStats.focusedMs + finalStats.slouchMs + finalStats.drowsyMs;
    if (totalMs < 1000) return;
    const entry = {
      id: Date.now(),
      endedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      mode: modeLabel,
      score: finalScore,
      durationSec: Math.round(totalMs / 1000),
      slouchCount: finalStats.slouchCount,
      drowsyCount: finalStats.drowsyCount,
    };
    setHistory(saveSession(entry));
  }, []);

  const handleAlertSound = useCallback(
    (nextState) => {
      if (!soundEnabled) return;
      if (nextState === lastAlertStateRef.current) return;
      lastAlertStateRef.current = nextState;
      if (nextState === "SLOUCHING") playSoftBeep(520);
      if (nextState === "DROWSY") playSoftBeep(880);
    },
    [soundEnabled]
  );

  const recalibrate = useCallback(() => {
    baselineRef.current = null;
    stateMachineRef.current = null;
    calibratorRef.current.reset();
    setCalProgress(0);
    setAlertReason(running || demoMode ? "calibrating" : "camera_off");
    setStatus(running || demoMode ? "CALIBRATING" : "IDLE");
  }, [running, demoMode]);

  const startLiveSession = useCallback(async () => {
    setError("");
    setDemoMode(false);
    sessionStartRef.current = Date.now();
    recalibrate();

    stopCamera();
    const token = loopTokenRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: 640, height: 480 },
        audio: false,
      });

      if (token !== loopTokenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      if (!engineRef.current) {
        try {
          engineRef.current = await createVisionEngine({ delegate: "GPU" });
        } catch {
          engineRef.current = await createVisionEngine({ delegate: "CPU" });
        }
      }

      if (token !== loopTokenRef.current) return;

      setRunning(true);
      setTrackingStatus("active");
      setAlertReason("calibrating");
      setStatus("CALIBRATING");

      const loop = (now) => {
        if (token !== loopTokenRef.current) return;

        const frame = engineRef.current?.detectFrame(videoRef.current, now);
        if (frame && !frame.skipped) {
          setLandmarks(frame.landmarks);

          if (!baselineRef.current) {
            const { ear, neckAngle, shoulderTilt } = frame.metrics || {};
            if (frame.faceDetected && ear != null && neckAngle != null) {
              const cal = calibratorRef.current.addSample(ear, neckAngle, shoulderTilt ?? 0, now);
              setCalProgress(cal.progress);
              if (cal.done) {
                baselineRef.current = cal.baseline;
                stateMachineRef.current = createStateMachine(cal.baseline);
                setAlertReason(null);
                setStatus("FOCUSED");
              }
            }
          } else if (stateMachineRef.current) {
            const base = baselineRef.current;
            const inputMetrics = {
              faceDetected: frame.faceDetected,
              ear: frame.metrics?.ear ?? null,
              neckAngle: frame.metrics?.neckAngle ?? null,
              shoulderTilt: frame.metrics?.shoulderTilt ?? null,
            };

            const res =
              typeof stateMachineRef.current.update === "function"
                ? stateMachineRef.current.update(inputMetrics, {
                    baseline: base,
                    now,
                    isStreaming: true,
                  })
                : stateMachineRef.current({
                    ...inputMetrics,
                    ear: inputMetrics.ear ?? base.ear0,
                    neckAngle: inputMetrics.neckAngle ?? base.neckAngle0,
                    shoulderTilt: inputMetrics.shoulderTilt ?? base.shoulderTilt0,
                    now,
                  });

            const nextState = res.state || "IDLE";
            setStatus(nextState);
            setAlertReason(res.alertReason ?? null);
            setTrackingStatus(res.trackingStatus ?? "active");
            if (res.metrics) setMetrics(res.metrics);

            if (res.stats) {
              setStats({ ...res.stats });
              if (typeof res.score === "number") setScore(res.score);
            } else {
              setStats((prev) => {
                const next = { ...prev };
                if (res.isMonitored) next.monitoredMs += 100;
                else if (nextState === "AWAY") next.awayMs += 100;
                else next.idleMs += 100;

                if (nextState === "FOCUSED") next.focusedMs += 100;
                if (nextState === "SLOUCHING") {
                  next.slouchMs += 100;
                  if (res.changed) next.slouchCount += 1;
                }
                if (nextState === "DROWSY") {
                  next.drowsyMs += 100;
                  if (res.changed) next.drowsyCount += 1;
                }
                return next;
              });
            }

            handleAlertSound(nextState);
          }
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setError(err?.message || "Webcam permission denied or unavailable.");
      stopCamera();
    }
  }, [handleAlertSound, recalibrate, stopCamera]);

  useEffect(() => {
    if (!demoMode) return;

    stopCamera();
    setError("");
    setLandmarks(null);
    setStatus("FOCUSED");
    setAlertReason(null);
    setTrackingStatus("active");
    setCalProgress(1);
    setScore(100);
    setStats({ ...EMPTY_STATS });
    demoStatsRef.current = { ...EMPTY_STATS };
    demoIdxRef.current = 0;

    const timer = setInterval(() => {
      const scene = DEMO_SCENES[demoIdxRef.current % DEMO_SCENES.length];
      demoIdxRef.current += 1;

      const next = demoStatsRef.current;
      const deltaMonitored = scene.state === "AWAY" ? 0 : 400;
      next.monitoredMs += deltaMonitored;
      if (scene.state === "AWAY") next.awayMs += 400;
      next.focusedMs += scene.deltaFocusMs || 0;
      next.slouchMs += scene.deltaSlouchMs || 0;
      next.drowsyMs += scene.deltaDrowsyMs || 0;
      next.slouchCount += scene.slouchInc || 0;
      next.drowsyCount += scene.drowsyInc || 0;

      const { score: computedScore } = computeWellnessScore({
        monitoredSeconds: next.monitoredMs / 1000,
        slouchSeconds: next.slouchMs / 1000,
        drowsySeconds: next.drowsyMs / 1000,
      });

      setStats({ ...next });
      setScore(computedScore);
      setStatus(scene.state);
      setTrackingStatus(scene.state === "AWAY" ? "tracking_unavailable" : "active");
      setAlertReason(
        scene.state === "SLOUCHING"
          ? "sustained_posture_drift"
          : scene.state === "DROWSY"
            ? "prolonged_eye_closure"
            : scene.state === "AWAY"
              ? "tracking_unavailable"
              : null
      );
      setMetrics({
        ear: scene.ear,
        neckAngle: scene.neckAngle,
        shoulderTilt: scene.shoulderTilt,
      });
      handleAlertSound(scene.state);
    }, 1800);

    return () => clearInterval(timer);
  }, [demoMode, handleAlertSound, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
      engineRef.current?.close?.();
    };
  }, [stopCamera]);

  const hasMetrics =
    metrics &&
    (typeof metrics.ear === "number" ||
      typeof metrics.neckAngle === "number" ||
      typeof metrics.shoulderTilt === "number");

  const isStreaming = Boolean(running && videoRef?.current?.srcObject);

  const hudState = !isStreaming && !demoMode
    ? "IDLE"
    : !hasMetrics && status === "FOCUSED"
      ? "AWAY"
      : status || "IDLE";

  const monitoredSec =
    stats.monitoredMs > 0
      ? stats.monitoredMs / 1000
      : (stats.focusedMs + stats.slouchMs + stats.drowsyMs) / 1000;

  const { score: focusScore } =
    monitoredSec > 0
      ? computeWellnessScore({
          monitoredSeconds: monitoredSec,
          slouchSeconds: stats.slouchMs / 1000,
          drowsySeconds: stats.drowsyMs / 1000,
        })
      : { score };

  const handleEndSession = () => {
    persistCurrentSummary(stats, focusScore, demoMode ? "DEMO" : "LIVE");
    setDemoMode(false);
    stopCamera();
    setAlertReason("camera_off");
    setStatus("IDLE");
  };

  const dimScreen = hudState === "DROWSY" && (running || demoMode);

  return (
    <div className="min-h-screen bg-[#0B0F19] px-4 py-6 text-slate-100">
      {dimScreen && (
        <div className="pointer-events-none fixed inset-0 z-40 bg-rose-950/35 transition-opacity duration-500" />
      )}

      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Trinayan</h1>
            <p className="text-xs text-slate-400">
              Privacy-first webcam posture, focus & drowsiness-risk guard
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {demoMode && (
              <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                Simulated Fallback
              </span>
            )}

            {!running && !demoMode ? (
              <button
                onClick={startLiveSession}
                className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-300"
              >
                Start Webcam
              </button>
            ) : (
              <button
                onClick={handleEndSession}
                className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-4 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                End & Save Session
              </button>
            )}

            <button
              onClick={() => setDemoMode((v) => !v)}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                demoMode
                  ? "border-indigo-400 bg-indigo-500/25 text-indigo-200"
                  : "border-white/15 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {demoMode ? "Demo Mode: ON" : "Demo Mode"}
            </button>

            <button
              onClick={recalibrate}
              className="rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Recalibrate (3s)
            </button>

            <button
              onClick={() => setSoundEnabled((s) => !s)}
              className="rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              {soundEnabled ? "Sound: ON" : "Sound: OFF"}
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <WebcamHUD
              videoRef={videoRef}
              landmarks={landmarks}
              state={hudState}
              alertReason={alertReason}
              trackingStatus={trackingStatus}
              isStreaming={isStreaming}
              isDemoMode={demoMode}
              score={focusScore}
              metrics={metrics}
              onStopCamera={stopCamera}
            />

            {hudState === "CALIBRATING" && (
              <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 p-3">
                <div className="mb-1.5 flex justify-between text-xs text-indigo-200">
                  <span>Sit upright & look at camera for 3s calibration...</span>
                  <span>{Math.round(calProgress * 100)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-150"
                    style={{ width: `${Math.round(calProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
              <h2 className="mb-3 text-sm font-semibold text-white">Current Session</h2>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <dt className="text-xs text-slate-400">Wellness Score</dt>
                  <dd className="mt-1 text-lg font-bold text-cyan-300">{focusScore}%</dd>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <dt className="text-xs text-slate-400">State</dt>
                  <dd className="mt-1 text-lg font-bold text-white">{hudState}</dd>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <dt className="text-xs text-slate-400">Slouch Alerts</dt>
                  <dd className="mt-1 text-lg font-bold text-amber-300">{stats.slouchCount}</dd>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <dt className="text-xs text-slate-400">Drowsy Alerts</dt>
                  <dd className="mt-1 text-lg font-bold text-rose-400">{stats.drowsyCount}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Saved Summaries</h2>
                {history.length > 0 && (
                  <button
                    onClick={() => {
                      localStorage.removeItem(STORAGE_KEY);
                      setHistory([]);
                    }}
                    className="text-xs text-slate-400 hover:text-rose-300"
                  >
                    Clear
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-400">
                  End a session to save local telemetry in localStorage.
                </p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {history.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-white/5 bg-slate-950/70 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-cyan-300">{item.score}%</span>{" "}
                        <span className="text-slate-400">
                          {`\u00B7 ${item.durationSec}s \u00B7 ${item.mode}`}
                        </span>
                      </div>
                      <span className="text-slate-400">
                        S:{item.slouchCount} D:{item.drowsyCount}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}