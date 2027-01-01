export default function SessionSummary({
  summaries = [],
  onClear,
  onEndSession,
  isSessionActive = false,
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4 text-slate-100">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Saved Summaries</h3>
          <p className="text-[11px] text-slate-400">
            Stored locally in browser (wellness indicator, not clinical)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {typeof onEndSession === "function" && (
            <button
              type="button"
              onClick={onEndSession}
              disabled={!isSessionActive}
              className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 disabled:opacity-40"
            >
              End & Save
            </button>
          )}
          {typeof onClear === "function" && summaries.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {summaries.length === 0 ? (
        <p className="mt-3 text-xs text-slate-400">
          No saved sessions yet. End a session to store a local summary.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {summaries.map((item, idx) => {
            const modeLabel = item.isDemoMode ? "DEMO" : "LIVE";
            const durationSec = Math.max(0, Math.round(item.durationSec ?? 0));
            const score = Math.round(item.score ?? 100);
            const slouchCount = item.slouchCount ?? 0;
            const drowsyCount = item.drowsyCount ?? 0;

            return (
              <li
                key={item.id ?? idx}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs"
              >
                <span className="font-medium text-cyan-300">
                  {`${score}% · ${durationSec}s · ${modeLabel}`}
                </span>
                <span className="text-slate-300">
                  {`S:${slouchCount} D:${drowsyCount}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}