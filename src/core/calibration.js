export function createCalibrator(durationMs = 3000) {
  let startTime = null;
  const samples = { ear: [], neckAngle: [], shoulderTilt: [] };

  return {
    reset() {
      startTime = null;
      samples.ear = [];
      samples.neckAngle = [];
      samples.shoulderTilt = [];
    },
    addSample(ear, neckAngle, shoulderTilt, now = performance.now()) {
      if (startTime === null) startTime = now;
      samples.ear.push(ear);
      samples.neckAngle.push(neckAngle);
      samples.shoulderTilt.push(shoulderTilt);

      const elapsed = now - startTime;
      const done = elapsed >= durationMs;
      if (!done) return { done: false, progress: elapsed / durationMs, baseline: null };

      const avg = (arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
      return {
        done: true,
        progress: 1,
        baseline: {
          ear0: avg(samples.ear),
          neckAngle0: avg(samples.neckAngle),
          shoulderTilt0: avg(samples.shoulderTilt),
        },
      };
    },
  };
}