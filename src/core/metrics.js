// 2D Euclidean distance between two MediaPipe landmarks
export function dist(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// Eye Aspect Ratio (EAR) for 6 eye landmarks: [p1, p2, p3, p4, p5, p6]
export function calcEAR(eye) {
  const vertical = dist(eye[1], eye[5]) + dist(eye[2], eye[4]);
  const horizontal = dist(eye[0], eye[3]);
  return horizontal === 0 ? 0 : vertical / (2 * horizontal);
}

// MediaPipe FaceMesh eye landmark indices
export const LEFT_EYE = [33, 160, 158, 133, 153, 144];
export const RIGHT_EYE = [362, 385, 387, 263, 373, 380];

// Neck / slouch angle in degrees (ear midpoint vs shoulder midpoint)
export function calcNeckAngle(leftEar, rightEar, leftSh, rightSh) {
  const earX = (leftEar.x + rightEar.x) / 2;
  const earY = (leftEar.y + rightEar.y) / 2;
  const shX = (leftSh.x + rightSh.x) / 2;
  const shY = (leftSh.y + rightSh.y) / 2;

  const dx = Math.abs(earX - shX);
  const dy = Math.abs(shY - earY);
  return Math.atan2(dx, dy) * (180 / Math.PI);
}

// Shoulder roll tilt in degrees
export function calcShoulderTilt(leftSh, rightSh) {
  return Math.atan2(rightSh.y - leftSh.y, rightSh.x - leftSh.x) * (180 / Math.PI);
}

// Exponential Moving Average (EMA) to stop jitter/flicker
export function ema(prev, current, alpha = 0.3) {
  return prev === null ? current : alpha * current + (1 - alpha) * prev;
}