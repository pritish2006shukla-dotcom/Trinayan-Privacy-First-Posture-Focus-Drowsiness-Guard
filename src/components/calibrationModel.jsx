export default function CalibrationModal({ open, progress = 0, onCancel }) {
  if (!open) return null;

  const pct = Math.min(100, Math.max(0, Math.round(progress * 100)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <h2 className="text-base font-semibold text-white">Baseline Calibration</h2>
        <p className="mt-1 text-xs text-slate-400">
          Sit upright, face the camera naturally, and hold steady for 3 seconds.
        </p>

        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-cyan-300">
            <span>Sampling landmarks</span>
            <span>{pct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-cyan-400 transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {onCancel && (
          <div className="mt-4 flex justify-end">
            <button
              onClick={onCancel}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}