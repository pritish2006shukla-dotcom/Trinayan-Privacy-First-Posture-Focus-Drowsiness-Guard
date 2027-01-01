import { FilesetResolver, FaceLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import { LEFT_EYE, RIGHT_EYE, calcEAR, calcNeckAngle, calcShoulderTilt } from "./metrics";

const VISION_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";

const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// MediaPipe Pose landmark indices
const LEFT_EAR = 7;
const RIGHT_EAR = 8;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;

export async function createVisionEngine({ delegate = "GPU" } = {}) {
  const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

  const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: false,
  });

  const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });

  let lastVideoTime = -1;

  function detectFrame(videoEl, timestampMs = performance.now()) {
    if (!videoEl || videoEl.readyState < 2) {
      return { faceDetected: false, poseDetected: false, metrics: null, landmarks: null };
    }

    // Skip duplicate frames so MediaPipe gets monotonic timestamps
    if (videoEl.currentTime === lastVideoTime) {
      return { skipped: true };
    }
    lastVideoTime = videoEl.currentTime;

    const faceRes = faceLandmarker.detectForVideo(videoEl, timestampMs);
    const poseRes = poseLandmarker.detectForVideo(videoEl, timestampMs);

    const face = faceRes.faceLandmarks?.[0] ?? null;
    const pose = poseRes.landmarks?.[0] ?? null;

    const ear = face ? calcEyePairEAR(face) : null;
    const posture = pose ? calcPoseMetrics(pose) : null;

    return {
      skipped: false,
      faceDetected: Boolean(face),
      poseDetected: Boolean(pose),
      metrics: {
        ear,
        neckAngle: posture?.neckAngle ?? null,
        shoulderTilt: posture?.shoulderTilt ?? null,
      },
      landmarks: { face, pose },
    };
  }

  function close() {
    faceLandmarker.close();
    poseLandmarker.close();
  }

  return { detectFrame, close };
}

function calcEyePairEAR(faceLandmarks) {
  const leftEye = LEFT_EYE.map((idx) => faceLandmarks[idx]);
  const rightEye = RIGHT_EYE.map((idx) => faceLandmarks[idx]);

  if (leftEye.some((p) => !p) || rightEye.some((p) => !p)) return null;

  const leftEAR = calcEAR(leftEye);
  const rightEAR = calcEAR(rightEye);
  return (leftEAR + rightEAR) / 2;
}

function calcPoseMetrics(poseLandmarks) {
  const lEar = poseLandmarks[LEFT_EAR];
  const rEar = poseLandmarks[RIGHT_EAR];
  const lSh = poseLandmarks[LEFT_SHOULDER];
  const rSh = poseLandmarks[RIGHT_SHOULDER];

  if (!lEar || !rEar || !lSh || !rSh) return null;

  return {
    neckAngle: calcNeckAngle(lEar, rEar, lSh, rSh),
    shoulderTilt: calcShoulderTilt(lSh, rSh),
  };
}