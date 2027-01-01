import { useEffect, useRef } from "react";

const STATUS_STYLES = {
  IDLE: "border-slate-700 text-slate-300",
  CALIBRATING: "border-indigo-400/60 text-indigo-200",
  FOCUSED: "border-emerald-400/60 text-emerald-300",
  SLOUCHING: "border-amber-400/60 text-amber-300",
  DROWSY: "border-rose-500/70 text-rose-300",
  AWAY: "border-slate-500/60 text-slate-300",
};

const REASON_LABELS = {
  sustained_posture_drift: "Sustained posture drift",
  prolonged_eye_closure: "Prolonged eye closure",
  tracking_unavailable: "Tracking unavailable",
  calibrating: "Calibrating baseline",
  camera_off: "Camera off",
};

export default function WebcamHUD({
  videoRef,
  landmarks,
  state = "IDLE",
  alertReason = null,
  trackingStatus = "camera_off",
  score = 100,
  metrics = null,
  isStreaming = false,
  isDemoMode = false,
  onStopCamera,
  className = "",
}) {
  const canvasRef = useRef(null);

  const hasMetrics =
    metrics &&
    (typeof metrics.ear === "number" ||
      typeof metrics.neckAngle === "number" ||
      typeof metrics.shoulderTilt === "number");

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef?.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);

    if (!isStreaming || !hasMetrics) return;

    const pts = landmarks?.face;
    if (!Array.isArray(pts) || pts.length === 0) return;

    ctx.fillStyle = "#22d3ee";
    for (const pt of pts) {
      if (!pt || typeof pt.x !== "number" || typeof pt.y !== "number") continue;
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [landmarks, videoRef, isStreaming, hasMetrics]);

  const resolvedState = !isStreaming
    ? "IDLE"
    : !hasMetrics && state === "FOCUSED"
      ? "AWAY"
      : state || "IDLE";

  const badgeClass = STATUS_STYLES[resolvedState] || STATUS_STYLES.IDLE;
  const reasonText =
    REASON_LABELS[alertReason] ||
    (resolvedState === "SLOUCHING"
      ? "Sustained posture drift"
      : resolvedState === "DROWSY"
        ? "Prolonged eye closure"
        : resolvedState === "AWAY"
          ? "Tracking unavailable"
          : null);

  const cameraIndicator = !isStreaming
    ? isDemoMode
      ? "Demo Feed"
      : "Camera Off"
    : "Camera Active";

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-slate-950 ${className}`}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        className="h-full w-full -scale-x-100 object-cover"
      />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100"
      />

      {!isStreaming && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 px-4 text-center">
          <p className="text-sm font-medium text-slate-200">
            {isDemoMode ? "Simulated Fallback active" : "Camera idle"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {trackingStatus === "tracking_unavailable"
              ? "Face landmarks unavailable; alerts paused."
              : "Start Webcam ya Demo Mode use karo."}
          </p>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border bg-slate-950/85 px-3 py-1 text-xs font-semibold backdrop-blur ${badgeClass}`}
          >
            {resolvedState}
          </span>
          <span className="rounded-full border border-white/15 bg-slate-950/85 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur">
            {cameraIndicator}
          </span>
          {isDemoMode && (
            <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 backdrop-blur">
              Simulated Fallback
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 backdrop-blur">
            On-Device Only
          </span>
          <span className="rounded-full border border-white/15 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-cyan-300 backdrop-blur">
            Wellness {Math.round(score)}%
          </span>
          {isStreaming && typeof onStopCamera === "function" && (
            <button
              type="button"
              onClick={onStopCamera}
              className="pointer-events-auto rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200 backdrop-blur hover:bg-rose-500/25"
            >
              Stop Camera
            </button>
          )}
        </div>
      </div>

      {reasonText && resolvedState !== "FOCUSED" && (
        <div className="pointer-events-none absolute left-3 bottom-12 rounded-md border border-white/10 bg-slate-950/85 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
          Why: {reasonText}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 text-[11px] text-slate-200">
        <span className="rounded-md bg-slate-950/80 px-2 py-1">
          EAR: {typeof metrics?.ear === "number" ? metrics.ear.toFixed(2) : "--"}
        </span>
        <span className="rounded-md bg-slate-950/80 px-2 py-1">
          Neck: {typeof metrics?.neckAngle === "number" ? `${metrics.neckAngle.toFixed(1)}°` : "--"}
        </span>
        <span className="rounded-md bg-slate-950/80 px-2 py-1">
          Tilt: {typeof metrics?.shoulderTilt === "number" ? `${metrics.shoulderTilt.toFixed(1)}°` : "--"}
        </span>
      </div>
    </div>
  );
}