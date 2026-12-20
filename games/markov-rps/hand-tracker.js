/**
 * MediaPipe HandLandmarker wrapper for Rock / Paper / Scissors camera input.
 * Runs 100% locally in the browser — zero video frames leave the device.
 * Gracefully falls back to buttons/keyboard if camera or CDN is unavailable.
 */

const MEDIAPIPE_ESM =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MEDIAPIPE_WASM =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Classifies rock / paper / scissors from 21 MediaPipe hand landmarks.
 * Uses wrist-relative distance ratios so hand orientation & camera distance stay forgiving.
 */
export function classifyRpsLandmarks(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return null;
  const wrist = landmarks[0];

  const isFingerExtended = (tipIdx, pipIdx) => {
    const tipDist = dist2D(landmarks[tipIdx], wrist);
    const pipDist = dist2D(landmarks[pipIdx], wrist);
    return tipDist > pipDist * 1.16;
  };

  const indexExt = isFingerExtended(8, 6);
  const middleExt = isFingerExtended(12, 10);
  const ringExt = isFingerExtended(16, 14);
  const pinkyExt = isFingerExtended(20, 18);

  const extendedCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;

  // Paper: 4 non-thumb fingers extended, or index+middle+ring open even if pinky angled
  if (extendedCount >= 4 || (indexExt && middleExt && ringExt)) {
    return 'paper';
  }
  // Scissors: index + middle extended, ring + pinky curled
  if (indexExt && middleExt && !ringExt && !pinkyExt) {
    return 'scissors';
  }
  // Rock: 0 fingers extended (allow 1 slight flicker only if index+middle not both out)
  if (extendedCount === 0) {
    return 'rock';
  }
  // Slight tolerance for fist with pinky/index twitch
  if (extendedCount === 1 && !indexExt && !middleExt) {
    return 'rock';
  }
  return null;
}

export class HandRpsTracker {
  constructor(videoEl, canvasEl) {
    this.video = videoEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.rafId = 0;
    this.lastVideoTime = -1;
    this.recentVotes = [];
    this.onGesture = null;
  }

  async ensureModel() {
    if (this.landmarker) return this.landmarker;
    const vision = await import(MEDIAPIPE_ESM);
    const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    try {
      this.landmarker = await vision.HandLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch {
      // Fallback to CPU delegate on devices/browsers without usable WebGL2 GPU delegate
      this.landmarker = await vision.HandLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    }
    return this.landmarker;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง (ใช้ปุ่มกด/คีย์บอร์ดเล่นได้ทันที)');
    }
    this.stop();

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    await this.ensureModel();
    this.running = true;
    this.recentVotes = [];
    this.lastVideoTime = -1;
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    this.recentVotes = [];
  }

  getStableGesture() {
    const counts = { rock: 0, paper: 0, scissors: 0 };
    let valid = 0;
    for (const v of this.recentVotes) {
      if (v && counts[v] !== undefined) {
        counts[v] += 1;
        valid += 1;
      }
    }
    if (valid < 2) return null;
    let bestMove = null;
    let bestCount = 0;
    for (const m of ['rock', 'paper', 'scissors']) {
      if (counts[m] > bestCount) {
        bestMove = m;
        bestCount = counts[m];
      }
    }
    return bestCount >= Math.max(2, Math.ceil(valid * 0.55)) ? bestMove : null;
  }

  drawHand(landmarks, detectedMove) {
    if (!this.ctx || !this.canvas) return;
    const w = this.video.videoWidth || 640;
    const h = this.video.videoHeight || 480;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    if (!landmarks) return;

    const strokeColor =
      detectedMove === 'rock'
        ? '#fbbf24'
        : detectedMove === 'paper'
        ? '#38bdf8'
        : detectedMove === 'scissors'
        ? '#c084fc'
        : 'rgba(148, 163, 184, 0.75)';

    ctx.save();
    // Mirror horizontally to match CSS scaleX(-1) video
    ctx.translate(w, 0);
    ctx.scale(-1, 1);

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
      ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
    }
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    for (const pt of landmarks) {
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  loop() {
    if (!this.running) return;
    const now = performance.now();
    if (this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      let landmarks = null;
      let rawMove = null;
      try {
        const result = this.landmarker.detectForVideo(this.video, now);
        if (result?.landmarks?.length > 0) {
          landmarks = result.landmarks[0];
          rawMove = classifyRpsLandmarks(landmarks);
        }
      } catch {
        // Skip single detection frame error gracefully
      }

      this.recentVotes.push(rawMove);
      if (this.recentVotes.length > 7) this.recentVotes.shift();

      const stableMove = this.getStableGesture();
      this.drawHand(landmarks, stableMove || rawMove);
      if (this.onGesture) {
        this.onGesture({ rawMove, stableMove, hasHand: Boolean(landmarks) });
      }
    }
    this.rafId = requestAnimationFrame(() => this.loop());
  }
}
