/**
 * MediaPipe PoseLandmarker wrapper for 2-player AR Motion Tracking
 * Runs 100% locally in the browser (no webcam frames leave the device).
 * Gracefully falls back when offline, blocked, or camera unavailable.
 */

const MEDIAPIPE_ESM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MEDIAPIPE_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const SKELETON_PAIRS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
];

export class PoseTracker {
  constructor(videoEl) {
    this.video = videoEl;
    this.landmarker = null;
    this.stream = null;
    this.devices = [];
    this.currentDeviceId = '';
    this.mirrored = true;
    this.lastVideoTime = -1;
    this.ready = false;
    this.smoothState = {
      p1: [],
      p2: [],
    };
  }

  async startCamera(preferredDeviceId = '') {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง (ใช้โหมดคลิก/ทัชแทนได้)');
    }
    this.stopCamera();

    const videoConstraint = preferredDeviceId
      ? { deviceId: { exact: preferredDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } };

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraint,
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    // Enumerate available video cameras for switching
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter((d) => d.kind === 'videoinput');
      const track = this.stream.getVideoTracks()[0];
      this.currentDeviceId = track?.getSettings?.().deviceId || preferredDeviceId || '';
    } catch {
      this.devices = [];
    }
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  async switchCamera() {
    if (this.devices.length <= 1) return false;
    const idx = this.devices.findIndex((d) => d.deviceId === this.currentDeviceId);
    const next = this.devices[(idx + 1) % this.devices.length];
    await this.startCamera(next.deviceId);
    return true;
  }

  async loadModel() {
    if (this.landmarker) {
      this.ready = true;
      return;
    }
    const visionMod = await import(MEDIAPIPE_ESM);
    const { FilesetResolver, PoseLandmarker } = visionMod;
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);

    try {
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 2,
        minPoseDetectionConfidence: 0.45,
        minPosePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      // Fallback to CPU delegate on older GPUs / Safari restrictions
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 2,
        minPoseDetectionConfidence: 0.45,
        minPosePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
    this.ready = true;
  }

  projectToViewport(nx, ny, containerRect) {
    const vw = this.video.videoWidth || 1280;
    const vh = this.video.videoHeight || 720;
    const cw = containerRect.width;
    const ch = containerRect.height;

    const videoAspect = vw / vh;
    const containerAspect = cw / ch;

    let scale = 1;
    let offsetX = 0;
    let offsetY = 0;

    // Exact object-fit: cover mapping
    if (videoAspect > containerAspect) {
      scale = ch / vh;
      offsetX = (vw * scale - cw) / 2;
    } else {
      scale = cw / vw;
      offsetY = (vh * scale - ch) / 2;
    }

    const mirroredX = this.mirrored ? 1 - nx : nx;
    return {
      x: mirroredX * vw * scale - offsetX,
      y: ny * vh * scale - offsetY,
    };
  }

  detect(containerRect, mode) {
    if (!this.ready || !this.landmarker || this.video.readyState < 2) {
      return { p1Hands: [], p2Hands: [], skeletons: [] };
    }
    const videoTime = this.video.currentTime;
    if (videoTime === this.lastVideoTime) {
      return {
        p1Hands: this.smoothState.p1,
        p2Hands: this.smoothState.p2,
        skeletons: [],
      };
    }
    this.lastVideoTime = videoTime;

    let result;
    try {
      result = this.landmarker.detectForVideo(this.video, performance.now());
    } catch {
      return { p1Hands: [], p2Hands: [], skeletons: [] };
    }

    const poses = result?.landmarks || [];
    if (poses.length === 0) {
      this.smoothState.p1 = [];
      this.smoothState.p2 = [];
      return { p1Hands: [], p2Hands: [], skeletons: [] };
    }

    const mappedPoses = poses.map((lm) => {
      const lShoulder = lm[11];
      const rShoulder = lm[12];
      const rawCenterX = lShoulder && rShoulder ? (lShoulder.x + rShoulder.x) / 2 : 0.5;
      const displayCenterX = this.mirrored ? 1 - rawCenterX : rawCenterX;

      const wrists = [];
      // Left wrist (15) nudged slightly toward left index (19)
      if (lm[15] && (lm[15].visibility ?? 1) > 0.3) {
        const tx = lm[19] && (lm[19].visibility ?? 1) > 0.3 ? lm[15].x * 0.6 + lm[19].x * 0.4 : lm[15].x;
        const ty = lm[19] && (lm[19].visibility ?? 1) > 0.3 ? lm[15].y * 0.6 + lm[19].y * 0.4 : lm[15].y;
        wrists.push(this.projectToViewport(tx, ty, containerRect));
      }
      // Right wrist (16) nudged slightly toward right index (20)
      if (lm[16] && (lm[16].visibility ?? 1) > 0.3) {
        const tx = lm[20] && (lm[20].visibility ?? 1) > 0.3 ? lm[16].x * 0.6 + lm[20].x * 0.4 : lm[16].x;
        const ty = lm[20] && (lm[20].visibility ?? 1) > 0.3 ? lm[16].y * 0.6 + lm[20].y * 0.4 : lm[16].y;
        wrists.push(this.projectToViewport(tx, ty, containerRect));
      }

      const segments = [];
      for (const [a, b] of SKELETON_PAIRS) {
        if (lm[a] && lm[b] && (lm[a].visibility ?? 1) > 0.3 && (lm[b].visibility ?? 1) > 0.3) {
          segments.push([
            this.projectToViewport(lm[a].x, lm[a].y, containerRect),
            this.projectToViewport(lm[b].x, lm[b].y, containerRect),
          ]);
        }
      }

      return { displayCenterX, wrists, segments };
    });

    let p1Pose = null;
    let p2Pose = null;

    if (mode === 'solo') {
      // Closest/largest pose drives Player 1 using both hands
      p1Pose = mappedPoses[0];
    } else if (mappedPoses.length >= 2) {
      mappedPoses.sort((a, b) => a.displayCenterX - b.displayCenterX);
      p1Pose = mappedPoses[0];
      p2Pose = mappedPoses[1];
    } else {
      const single = mappedPoses[0];
      if (single.displayCenterX < 0.5) p1Pose = single;
      else p2Pose = single;
    }

    const p1Hands = this._smooth('p1', p1Pose?.wrists || []);
    const p2Hands = this._smooth('p2', p2Pose?.wrists || []);

    const skeletons = [];
    if (p1Pose) skeletons.push({ color: '#38bdf8', segments: p1Pose.segments });
    if (p2Pose) skeletons.push({ color: '#f472b6', segments: p2Pose.segments });

    return { p1Hands, p2Hands, skeletons };
  }

  _smooth(playerKey, incoming) {
    const prev = this.smoothState[playerKey];
    const alpha = 0.48;
    const out = incoming.map((pt, i) => {
      const old = prev[i];
      if (!old) return pt;
      return {
        x: old.x + (pt.x - old.x) * alpha,
        y: old.y + (pt.y - old.y) * alpha,
      };
    });
    this.smoothState[playerKey] = out;
    return out;
  }

  dispose() {
    this.stopCamera();
    try {
      this.landmarker?.close();
    } catch {
      // ignore
    }
    this.landmarker = null;
    this.ready = false;
  }
}
