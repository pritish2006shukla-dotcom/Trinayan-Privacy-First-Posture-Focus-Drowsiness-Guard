export default function AlertOverlay({ state, onRecalibrate, onDismiss }) {
  if (state !== "SLOUCHING" && state !== "DROWSY") return null;

  const isDrowsy = state === "DROWSY";

  return (
    <div className="fixed inset-x-0 bottom-5 z-50 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-white/15 bg-slate-950/95 px-4 py-3 shadow-2xl backdrop-blur">
      <div>
        <p className={`text-sm font-semibold ${isDrowsy ? "text-rose-300" : "text-amber-300"}`}>
          {isDrowsy ? "Drowsiness detected" : "Posture drift detected"}
        </p>
        <p className="text-xs text-slate-400">
          {isDrowsy
            ? "Take a quick blink/stretch break or sit back up."
            : "Align shoulders and bring chin level with the screen."}
        </p>
      </div>

      <div className="flex shrink-0 gap-2">
        {onRecalibrate && (
          <button
            onClick={onRecalibrate}
            className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            Recalibrate
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}