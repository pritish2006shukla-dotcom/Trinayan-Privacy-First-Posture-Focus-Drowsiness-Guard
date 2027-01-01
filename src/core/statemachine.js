const DEFAULT_THRESHOLDS = {
  earDrowsy: 0.21,
  neckSlouchDeg: 18,
  tiltSlouchDeg: 12,
  slouchHoldMs: 500,
  drowsyHoldMs: 500,
  recoveryHoldMs: 350,
  awayHoldMs: 700,
};

const ALERT_REASONS = {
  IDLE: "camera_off",
  CALIBRATING: "calibrating",
  FOCUSED: null,
  AWAY: "tracking_unavailable",
  SLOUCHING: "sustained_posture_drift",
  DROWSY: "prolonged_eye_closure",
};

function hasValidMetrics(metrics) {
  if (!metrics || metrics.faceDetected === false) return false;
  return (
    typeof metrics.ear === "number" ||
    typeof metrics.neckAngle === "number" ||
    typeof metrics.shoulderTilt === "number"
  );
}

export function createStateMachine(customThresholds = {}) {
  const cfg = { ...DEFAULT_THRESHOLDS, ...customThresholds };

  let currentState = "IDLE";
  let candidateState = null;
  let candidateSince = 0;
  let lastMetrics = null;
  let lastAlertReason = ALERT_REASONS.IDLE;

  function buildResult(state, changed, metrics, isStreaming = true) {
    lastAlertReason = ALERT_REASONS[state] ?? null;
    const trackingStatus = !isStreaming
      ? "camera_off"
      : state === "AWAY"
        ? "tracking_unavailable"
        : "active";

    return {
      state,
      changed,
      metrics,
      alertReason: lastAlertReason,
      trackingStatus,
      isMonitored: state === "FOCUSED" || state === "SLOUCHING" || state === "DROWSY",
    };
  }

  function setImmediateState(nextState, now = Date.now(), isStreaming = true) {
    currentState = nextState;
    candidateState = null;
    candidateSince = now;
    return buildResult(currentState, true, lastMetrics, isStreaming).state;
  }

  function classifyFrame(metrics, baseline = null, isStreaming = true) {
    if (!isStreaming) return "IDLE";
    if (!hasValidMetrics(metrics)) return "AWAY";

    const ear = typeof metrics.ear === "number" ? metrics.ear : 0.3;
    const baseNeck = baseline?.neckAngle ?? 0;
    const baseTilt = baseline?.shoulderTilt ?? 0;

    const neckDelta =
      typeof metrics.neckAngle === "number"
        ? Math.abs(metrics.neckAngle - baseNeck)
        : 0;
    const tiltDelta =
      typeof metrics.shoulderTilt === "number"
        ? Math.abs(metrics.shoulderTilt - baseTilt)
        : 0;

    if (ear < cfg.earDrowsy) return "DROWSY";
    if (neckDelta > cfg.neckSlouchDeg || tiltDelta > cfg.tiltSlouchDeg) {
      return "SLOUCHING";
    }
    return "FOCUSED";
  }

  function update(
    metrics,
    { baseline = null, now = Date.now(), force = false, isStreaming = true } = {}
  ) {
    lastMetrics = metrics;

    if (force && metrics?.forcedState) {
      currentState = metrics.forcedState;
      candidateState = null;
      candidateSince = 0;
      return buildResult(currentState, true, metrics, isStreaming);
    }

    if (!isStreaming) {
      const changed = currentState !== "IDLE";
      currentState = "IDLE";
      candidateState = null;
      candidateSince = 0;
      return buildResult(currentState, changed, metrics, false);
    }

    if (currentState === "CALIBRATING") {
      return buildResult(currentState, false, metrics, true);
    }

    const target = classifyFrame(metrics, baseline, true);

    // Missing face / landmarks should never sit inside DROWSY or SLOUCHING holds.
    if (target === "AWAY" && currentState !== "AWAY") {
      if (candidateState !== "AWAY") {
        candidateState = "AWAY";
        candidateSince = now;
        return buildResult(currentState, false, metrics, true);
      }
      if (now - candidateSince >= cfg.awayHoldMs) {
        currentState = "AWAY";
        candidateState = null;
        candidateSince = 0;
        return buildResult(currentState, true, metrics, true);
      }
      return buildResult(currentState, false, metrics, true);
    }

    if (target === currentState) {
      candidateState = null;
      candidateSince = 0;
      return buildResult(currentState, false, metrics, true);
    }

    if (candidateState !== target) {
      candidateState = target;
      candidateSince = now;
      return buildResult(currentState, false, metrics, true);
    }

    const elapsed = now - candidateSince;
    let requiredHold = cfg.recoveryHoldMs;
    if (target === "SLOUCHING") requiredHold = cfg.slouchHoldMs;
    else if (target === "DROWSY") requiredHold = cfg.drowsyHoldMs;
    else if (target === "AWAY") requiredHold = cfg.awayHoldMs;

    if (elapsed >= requiredHold) {
      const prev = currentState;
      currentState = target;
      candidateState = null;
      candidateSince = 0;
      return buildResult(currentState, prev !== currentState, metrics, true);
    }

    return buildResult(currentState, false, metrics, true);
  }

  function reset(nextState = "IDLE") {
    currentState = nextState;
    candidateState = null;
    candidateSince = 0;
    lastAlertReason = ALERT_REASONS[nextState] ?? null;
    return currentState;
  }

  return {
    update,
    reset,
    setImmediateState,
    getState: () => currentState,
    getLastMetrics: () => lastMetrics,
    getAlertReason: () => lastAlertReason,
    config: cfg,
  };
}