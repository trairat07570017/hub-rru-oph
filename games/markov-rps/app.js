import {
  MOVES,
  MOVE_META,
  PREDICTOR_META,
  MarkovRpsEngine,
  createEmptyMemory,
  hydrateMemory,
  createSealedPrediction,
  verifySealedPrediction,
  sha256Hex,
} from './markov-engine.js';
import { SoundFX } from './audio.js';
import { HandRpsTracker } from './hand-tracker.js';

const BOOTH_MEMORY_KEY = 'rru-markov-rps-booth-memory-v1';

// State
const sound = new SoundFX();
let strategy = 'order1'; // 'order1' | 'pro'
let targetRounds = 15; // 10 | 15 | 25 | 0 (endless)
let memoryScope = 'fresh'; // 'fresh' | 'booth'
let inputMode = 'buttons'; // 'buttons' | 'camera'
let xrayOpen = true;

let boothMemory = loadBoothMemory();
let engine = new MarkovRpsEngine({
  strategy,
  memory: memoryScope === 'booth' ? boothMemory : createEmptyMemory(),
  targetRounds,
});

let currentSealed = null; // Pre-locked prediction for the upcoming round
let lastRound = null;     // Most recently resolved round
let isBusy = false;       // True during camera countdown / flip lock
let pendingRevealTimer = 0;
let unlockTimer = 0;
let matchEpoch = 0;       // Incremented on every startNewMatch() to cancel stale async flows

// Elements
const $ = (id) => document.getElementById(id);

const el = {
  mainGrid: $('mainGrid'),
  xrayPanel: $('xrayPanel'),
  xrayToggleBtn: $('xrayToggleBtn'),
  soundToggleBtn: $('soundToggleBtn'),
  soundIconOn: $('soundIconOn'),
  soundIconOff: $('soundIconOff'),
  restartBtn: $('restartBtn'),

  duelStage: $('duelStage'),

  boothCountBadge: $('boothCountBadge'),
  clearBoothBtn: $('clearBoothBtn'),

  playerWinsVal: $('playerWinsVal'),
  tiesVal: $('tiesVal'),
  aiWinsVal: $('aiWinsVal'),
  accuracyVal: $('accuracyVal'),
  roundCounter: $('roundCounter'),
  activeStrategyPill: $('activeStrategyPill'),

  playerDisplay: $('playerDisplay'),
  playerEmoji: $('playerEmoji'),
  playerMoveName: $('playerMoveName'),
  detectedBadge: $('detectedBadge'),

  cameraBox: $('cameraBox'),
  cameraVideo: $('cameraVideo'),
  cameraCanvas: $('cameraCanvas'),
  countdownOverlay: $('countdownOverlay'),
  countdownWord: $('countdownWord'),
  countdownNum: $('countdownNum'),
  cameraHint: $('cameraHint'),
  cameraError: $('cameraError'),

  outcomePill: $('outcomePill'),
  sealStatusPill: $('sealStatusPill'),
  aiFlipCard: $('aiFlipCard'),
  aiRevealFace: $('aiRevealFace'),
  sealedHashChip: $('sealedHashChip'),
  aiEmoji: $('aiEmoji'),
  aiMoveName: $('aiMoveName'),
  aiPredTag: $('aiPredTag'),
  aiHitBadge: $('aiHitBadge'),
  openProofBtn: $('openProofBtn'),
  roundNote: $('roundNote'),

  modeButtonsBtn: $('modeButtonsBtn'),
  modeCameraBtn: $('modeCameraBtn'),
  shootCameraBtn: $('shootCameraBtn'),
  throwButtons: Array.from(document.querySelectorAll('.throw-btn')),
  historyList: $('historyList'),

  matrixTotalLabel: $('matrixTotalLabel'),
  matrixContainer: $('matrixContainer'),
  proPredictorsBlock: $('proPredictorsBlock'),
  predictorList: $('predictorList'),
  accuracyChartWrap: $('accuracyChartWrap'),
  xrayLastReason: $('xrayLastReason'),

  sparkLayer: $('sparkLayer'),

  proofDialog: $('proofDialog'),
  proofDialogBody: $('proofDialogBody'),

  summaryDialog: $('summaryDialog'),
  summaryBadge: $('summaryBadge'),
  summaryDialogTitle: $('summaryDialogTitle'),
  summaryDialogBody: $('summaryDialogBody'),
  summarySwitchStrategyBtn: $('summarySwitchStrategyBtn'),
  summaryPlayAgainBtn: $('summaryPlayAgainBtn'),

  clearMemoryDialog: $('clearMemoryDialog'),
  clearBoothCountText: $('clearBoothCountText'),
  confirmClearBoothBtn: $('confirmClearBoothBtn'),
};

const tracker = new HandRpsTracker(el.cameraVideo, el.cameraCanvas);
let latestStableGesture = null;

tracker.onGesture = ({ stableMove, rawMove, hasHand }) => {
  latestStableGesture = stableMove;
  if (inputMode !== 'camera') return;
  if (!hasHand) {
    el.detectedBadge.textContent = 'ไม่พบมือในกรอบ';
    return;
  }
  const shown = stableMove || rawMove;
  if (shown) {
    const meta = MOVE_META[shown];
    el.detectedBadge.textContent = `${meta.emoji} ${meta.label}`;
  } else {
    el.detectedBadge.textContent = 'กำลังอ่านท่ามือ...';
  }
};

// LocalStorage helpers for Booth Memory (100% client-side)
function loadBoothMemory() {
  try {
    const raw = localStorage.getItem(BOOTH_MEMORY_KEY);
    if (!raw) return createEmptyMemory();
    return hydrateMemory(JSON.parse(raw));
  } catch {
    return createEmptyMemory();
  }
}

function saveBoothMemory() {
  try {
    localStorage.setItem(BOOTH_MEMORY_KEY, JSON.stringify(boothMemory));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function clearBoothMemory() {
  boothMemory = createEmptyMemory();
  try {
    localStorage.removeItem(BOOTH_MEMORY_KEY);
  } catch {
    // Ignore
  }
  if (memoryScope === 'booth') {
    startNewMatch();
  } else {
    renderBoothControls();
  }
}

// Seal next prediction BEFORE player throws
async function prepareNextSealed(epoch = matchEpoch) {
  const nextIndex = engine.history.length + 1;
  const pred = engine.predictNext();
  const sealed = await createSealedPrediction(pred, nextIndex);
  if (epoch !== matchEpoch) return null;
  currentSealed = sealed;
  el.sealedHashChip.textContent = `#${sealed.shortHash}`;
  if (!lastRound) {
    el.sealStatusPill.textContent = `🔒 ล็อก #${sealed.shortHash.slice(0, 6)}`;
    el.sealStatusPill.classList.remove('is-revealed');
  }
  return sealed;
}

function resetCardFaceDown() {
  el.aiFlipCard.style.transition = 'none';
  el.aiFlipCard.classList.remove('is-flipped');
  // Force reflow so next flip animates smoothly
  void el.aiFlipCard.offsetWidth;
  el.aiFlipCard.style.transition = '';
  el.aiRevealFace.classList.remove('win-glow', 'lose-glow', 'tie-glow');
  if (currentSealed) {
    el.sealedHashChip.textContent = `#${currentSealed.shortHash}`;
    el.sealStatusPill.textContent = `🔒 ล็อกแล้ว`;
  } else {
    el.sealStatusPill.textContent = `🔒 กำลังล็อก...`;
  }
  el.sealStatusPill.classList.remove('is-revealed');
}

async function startNewMatch() {
  matchEpoch += 1;
  const epoch = matchEpoch;
  if (pendingRevealTimer) {
    clearTimeout(pendingRevealTimer);
    pendingRevealTimer = 0;
  }
  if (unlockTimer) {
    clearTimeout(unlockTimer);
    unlockTimer = 0;
  }
  if (el.summaryDialog.open) el.summaryDialog.close();
  el.countdownOverlay.hidden = true;
  isBusy = false;
  lastRound = null;
  currentSealed = null;

  engine = new MarkovRpsEngine({
    strategy,
    memory: memoryScope === 'booth' ? boothMemory : createEmptyMemory(),
    targetRounds,
  });

  el.playerEmoji.textContent = '❔';
  el.playerMoveName.textContent = 'รอคุณออกมือ';
  el.playerDisplay.classList.remove('win-glow', 'lose-glow', 'tie-glow');
  el.outcomePill.hidden = true;
  el.openProofBtn.hidden = true;
  setThrowButtonsDisabled(false);
  el.roundNote.innerHTML =
    inputMode === 'camera'
      ? 'กด <strong>เป่า — ยิ้ง — ฉุบ!</strong> เพื่อเริ่มจับท่ามือ หรือกดปุ่มด้านล่างแทนได้เลย'
      : 'กดเลือก <strong>ค้อน / กระดาษ / กรรไกร</strong> เพื่อเริ่มตาแรก — AI ล็อกคำทำนายไว้ให้แล้ว';
  el.xrayLastReason.textContent =
    'ยังไม่มีข้อมูล — ลองเล่นสัก 2–3 ตาแล้วดูตารางเปลี่ยนผ่านเริ่มเรียนรู้แพตเทิร์นของคุณ!';

  resetCardFaceDown();
  await prepareNextSealed(epoch);
  if (epoch !== matchEpoch) return;
  sound.playSeal();
  renderAll();
}

function setThrowButtonsDisabled(disabled) {
  for (const btn of el.throwButtons) btn.disabled = disabled;
  el.shootCameraBtn.disabled = disabled;
}

function spawnSparks(color = '#38bdf8', count = 16) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.36;
  for (let i = 0; i < count; i++) {
    const sp = document.createElement('span');
    sp.className = 'spark';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
    const dist = 60 + Math.random() * 140;
    sp.style.left = `${cx}px`;
    sp.style.top = `${cy}px`;
    sp.style.background = color;
    sp.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    sp.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
    el.sparkLayer.appendChild(sp);
    setTimeout(() => sp.remove(), 900);
  }
}

async function resolvePlayerThrow(playerMove) {
  if (isBusy || engine.isMatchComplete()) return;
  const epoch = matchEpoch;
  isBusy = true;
  setThrowButtonsDisabled(true);

  const sealed = currentSealed || (await prepareNextSealed(epoch));
  if (!sealed || epoch !== matchEpoch) return;

  // Snap card face-down first if previous round was showing
  if (el.aiFlipCard.classList.contains('is-flipped')) {
    resetCardFaceDown();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (epoch !== matchEpoch) return;
  }

  // Record round (updates predictor scores BEFORE updating memory)
  const round = engine.recordRound(playerMove, sealed);
  lastRound = round;
  currentSealed = null;

  if (memoryScope === 'booth') {
    saveBoothMemory();
  }

  // Player display
  const pMeta = MOVE_META[round.playerMove];
  const aMeta = MOVE_META[round.aiMove];
  const predMeta = MOVE_META[round.predictedPlayerMove];

  el.playerEmoji.textContent = pMeta.emoji;
  el.playerMoveName.textContent = pMeta.label;
  el.playerDisplay.classList.remove('win-glow', 'lose-glow', 'tie-glow');

  // Reveal AI sealed card
  el.aiEmoji.textContent = aMeta.emoji;
  el.aiMoveName.textContent = aMeta.label;
  el.aiPredTag.textContent = `ทายว่าคุณจะออก ${predMeta.emoji}${predMeta.label}`;
  el.aiHitBadge.textContent = round.aiPredictedCorrectly ? '✓ ทายใจคุณถูก!' : '✕ ทายพลาด';
  el.aiHitBadge.className = `hit-badge ${round.aiPredictedCorrectly ? 'is-hit' : 'is-miss'}`;
  el.aiRevealFace.classList.remove('win-glow', 'lose-glow', 'tie-glow');

  if (round.winner === 'player') {
    el.playerDisplay.classList.add('win-glow');
    el.aiRevealFace.classList.add('lose-glow');
    el.outcomePill.textContent = 'คุณชนะ!';
    el.outcomePill.className = 'outcome-pill is-player';
    sound.playWin();
    spawnSparks('#34d399', 14);
  } else if (round.winner === 'ai') {
    el.playerDisplay.classList.add('lose-glow');
    el.aiRevealFace.classList.add('win-glow');
    el.outcomePill.textContent = 'AI ชนะ!';
    el.outcomePill.className = 'outcome-pill is-ai';
    sound.playLose();
    spawnSparks('#fb7185', 14);
  } else {
    el.playerDisplay.classList.add('tie-glow');
    el.aiRevealFace.classList.add('tie-glow');
    el.outcomePill.textContent = 'เสมอ!';
    el.outcomePill.className = 'outcome-pill is-tie';
    sound.playTie();
  }

  el.outcomePill.hidden = false;
  el.aiFlipCard.classList.add('is-flipped');
  el.sealStatusPill.textContent = `🔓 เปิดผนึกแล้ว`;
  el.sealStatusPill.classList.add('is-revealed');
  el.openProofBtn.hidden = false;

  // Explain why AI picked that move
  el.xrayLastReason.textContent = `[ตาที่ ${round.roundIndex} • ${PREDICTOR_META[round.source]?.short || 'Order-1'}] ${round.reason}`;

  // Prepare next round commitment immediately (if match isn't done)
  if (!engine.isMatchComplete()) {
    const nextSealed = await prepareNextSealed(epoch);
    if (epoch !== matchEpoch || !nextSealed) return;
    el.roundNote.innerHTML =
      round.aiPredictedCorrectly
        ? `🎯 AI อ่านใจคุณถูก! (${round.reason}) • <span style="color:var(--cyan);font-family:var(--font-mono);">ล็อกตาถัดไป #${nextSealed.shortHash.slice(0, 6)}</span>`
        : `ตาที่ ${round.roundIndex}: ${round.reason} • <span style="color:var(--cyan);font-family:var(--font-mono);">ล็อกตาถัดไป #${nextSealed.shortHash.slice(0, 6)}</span>`;
  } else {
    el.roundNote.innerHTML = `🏁 จบแมตช์ครบ ${engine.targetRounds} ตาแล้ว! ดูสรุปความแม่นยำของ AI ได้เลย`;
  }

  renderAll();

  if (engine.isMatchComplete()) {
    const stats = engine.getStats();
    pendingRevealTimer = setTimeout(() => {
      pendingRevealTimer = 0;
      if (epoch !== matchEpoch) return;
      sound.playMatchEnd(stats.matchWinner);
      openSummaryDialog();
    }, 850);
    isBusy = false;
    setThrowButtonsDisabled(true);
  } else {
    // Short breathing window so animation stays crisp
    unlockTimer = setTimeout(() => {
      unlockTimer = 0;
      if (epoch !== matchEpoch) return;
      isBusy = false;
      setThrowButtonsDisabled(false);
    }, 240);
  }
}

// Camera Mode Countdown ("เป่า — ยิ้ง — ฉุบ!")
async function runCameraCountdown() {
  if (isBusy || engine.isMatchComplete()) return;
  const epoch = matchEpoch;
  isBusy = true;
  setThrowButtonsDisabled(true);

  if (!currentSealed) {
    const sealed = await prepareNextSealed(epoch);
    if (!sealed || epoch !== matchEpoch) return;
  }
  resetCardFaceDown();
  el.outcomePill.hidden = true;
  el.openProofBtn.hidden = true;
  el.countdownOverlay.hidden = false;

  const steps = [
    { word: 'เป่า...', num: '3', step: 3, ms: 620 },
    { word: 'ยิ้ง...', num: '2', step: 2, ms: 620 },
    { word: 'ฉุบ!', num: '1', step: 1, ms: 560 },
  ];

  for (const s of steps) {
    if (epoch !== matchEpoch || inputMode !== 'camera') {
      el.countdownOverlay.hidden = true;
      return;
    }
    el.countdownWord.textContent = s.word;
    el.countdownNum.textContent = s.num;
    el.countdownNum.style.animation = 'none';
    void el.countdownNum.offsetWidth;
    el.countdownNum.style.animation = '';
    sound.playTick(s.step);
    await new Promise((r) => setTimeout(r, s.ms));
  }

  if (epoch !== matchEpoch || inputMode !== 'camera') {
    el.countdownOverlay.hidden = true;
    return;
  }

  sound.playShoot();
  el.countdownWord.textContent = 'จับภาพ!';
  el.countdownNum.textContent = '📸';

  // Wait up to 900ms if hand isn't steady yet
  let captured = latestStableGesture;
  if (!captured) {
    const deadline = Date.now() + 900;
    while (!captured && Date.now() < deadline) {
      if (epoch !== matchEpoch || inputMode !== 'camera') {
        el.countdownOverlay.hidden = true;
        return;
      }
      await new Promise((r) => setTimeout(r, 80));
      captured = latestStableGesture;
    }
  }

  el.countdownOverlay.hidden = true;
  if (epoch !== matchEpoch) return;
  isBusy = false;

  if (captured) {
    await resolvePlayerThrow(captured);
  } else {
    setThrowButtonsDisabled(false);
    el.roundNote.innerHTML =
      '⚠️ ยังอ่านท่ามือไม่ชัด — ขยับมือให้อยู่กลางกรอบแล้วกด <strong>เป่า-ยิ้ง-ฉุบ!</strong> อีกครั้ง หรือกดปุ่มค้อน/กระดาษ/กรรไกรด้านล่างแทนได้';
  }
}

async function switchInputMode(mode) {
  if (mode === inputMode) return;
  el.cameraError.hidden = true;

  if (mode === 'camera') {
    el.modeCameraBtn.disabled = true;
    el.modeCameraBtn.textContent = 'กำลังเปิดกล้อง...';
    try {
      await tracker.start();
      inputMode = 'camera';
      el.playerDisplay.hidden = true;
      el.cameraBox.hidden = false;
      el.duelStage.classList.add('is-camera');
      el.detectedBadge.hidden = false;
      el.shootCameraBtn.hidden = false;
      el.modeCameraBtn.classList.add('is-active');
      el.modeButtonsBtn.classList.remove('is-active');
      el.roundNote.innerHTML =
        'เปิดกล้องแล้ว! ชูมือในกรอบแล้วกด <strong>เป่า — ยิ้ง — ฉุบ!</strong> (หรือกดปุ่ม Space)';
    } catch (err) {
      tracker.stop();
      inputMode = 'buttons';
      el.cameraError.textContent = `เปิดกล้องไม่สำเร็จ: ${err?.message || 'ใช้ปุ่มกด/คีย์บอร์ดเล่นได้ทันที'}`;
      el.cameraError.hidden = false;
      el.modeButtonsBtn.classList.add('is-active');
      el.modeCameraBtn.classList.remove('is-active');
    } finally {
      el.modeCameraBtn.disabled = false;
      el.modeCameraBtn.textContent = '📷 เปิดกล้องจับมือ';
    }
  } else {
    tracker.stop();
    inputMode = 'buttons';
    el.playerDisplay.hidden = false;
    el.cameraBox.hidden = true;
    el.duelStage.classList.remove('is-camera');
    el.detectedBadge.hidden = true;
    el.shootCameraBtn.hidden = true;
    el.modeButtonsBtn.classList.add('is-active');
    el.modeCameraBtn.classList.remove('is-active');
  }
}

// Rendering
function renderBoothControls() {
  el.boothCountBadge.textContent = String(boothMemory.totalRounds);
  el.clearBoothBtn.hidden = boothMemory.totalRounds === 0;
  el.clearBoothCountText.textContent = `${boothMemory.totalRounds} ตา`;
}

function renderScoreboard(stats) {
  el.playerWinsVal.textContent = String(stats.playerWins);
  el.tiesVal.textContent = String(stats.ties);
  el.aiWinsVal.textContent = String(stats.aiWins);
  el.accuracyVal.textContent = stats.rounds > 0 ? `${stats.predictionAccuracy}%` : '—';

  const currentNum = engine.isMatchComplete() ? stats.rounds : stats.rounds + 1;
  el.roundCounter.textContent =
    stats.targetRounds > 0
      ? `ตาที่ ${Math.min(currentNum, stats.targetRounds)} / ${stats.targetRounds}`
      : `ตาที่ ${currentNum} (∞)`;

  el.activeStrategyPill.textContent =
    strategy === 'pro' ? 'Mind Reader Pro (Multi-Model)' : 'Markov Order-1';
}

function renderHistory() {
  const recent = engine.history.slice(-10).reverse();
  if (recent.length === 0) {
    el.historyList.innerHTML = '<span class="history-empty">ยังไม่มีประวัติการดวล</span>';
    return;
  }
  el.historyList.innerHTML = recent
    .map((r) => {
      const p = MOVE_META[r.playerMove].emoji;
      const a = MOVE_META[r.aiMove].emoji;
      const hitMark = r.aiPredictedCorrectly ? '🎯' : '';
      const cls = r.winner === 'player' ? 'is-player' : r.winner === 'ai' ? 'is-ai' : 'is-tie';
      return `<span class="history-chip ${cls}" title="ตาที่ ${r.roundIndex}: คุณ ${MOVE_META[r.playerMove].label} vs AI ${MOVE_META[r.aiMove].label}">${r.roundIndex}: ${p}v${a}${hitMark}</span>`;
    })
    .join('');
}

function renderTransitionMatrix() {
  const matrix = engine.getTransitionMatrix();
  const stats = engine.getStats();
  el.matrixTotalLabel.textContent = `${stats.memoryTotalTransitions} คู่ข้อมูล`;

  let html = '<div class="matrix-grid">';
  html += '<div class="mx-corner">จาก \\ ไป</div>';
  for (const m of MOVES) {
    html += `<div class="mx-col-head">${MOVE_META[m].emoji} ${MOVE_META[m].label}</div>`;
  }

  for (const row of matrix) {
    const fMeta = MOVE_META[row.from];
    html += `<div class="mx-row-head ${row.isActiveRow ? 'is-active' : ''}">
      <span>${fMeta.emoji} ${fMeta.label}</span>
      <small>n=${row.total}${row.isActiveRow ? ' • ล่าสุด' : ''}</small>
    </div>`;

    for (const cell of row.cells) {
      const alpha = row.isUniform ? 0.04 : Math.min(0.58, 0.08 + cell.prob * 0.55);
      const bg = row.isUniform
        ? 'rgba(30, 41, 59, 0.35)'
        : `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
      const pctText = row.isUniform ? '—' : `${cell.pct}%`;
      html += `<div class="mx-cell ${row.isActiveRow ? 'is-active-row' : ''}" style="background:${bg}">
        <span class="mx-pct">${pctText}</span>
        <span class="mx-cnt">${cell.count} ครั้ง</span>
      </div>`;
    }
  }

  html += '</div>';
  el.matrixContainer.innerHTML = html;
}

function renderProPredictors() {
  el.proPredictorsBlock.hidden = strategy !== 'pro';
  if (strategy !== 'pro') return;

  const insight = engine.getInsightSummary();
  const leaderId = engine.lastActiveSource;
  const rows = ['order1', 'order2', 'wsls'].map((id) => {
    const p = insight.predictorStats[id];
    const acc = p.trials > 0 ? Math.round((p.hits / p.trials) * 100) : 0;
    const isLeader = id === leaderId;
    return `
      <div class="predictor-row ${isLeader ? 'is-leader' : ''}">
        <div class="pred-row-top">
          <span>${isLeader ? '👑 ' : ''}${p.label}</span>
          <span class="pred-row-stats">${p.trials > 0 ? `${p.hits}/${p.trials} (${acc}%)` : 'รอข้อมูล'}</span>
        </div>
        <div class="pred-bar"><span style="width:${p.trials > 0 ? acc : 0}%"></span></div>
      </div>
    `;
  });
  el.predictorList.innerHTML = rows.join('');
}

function buildAccuracySvg(series) {
  const W = 360;
  const H = 132;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yOf = (pct) => padT + plotH * (1 - Math.max(0, Math.min(100, pct)) / 100);
  const baselineY = yOf(33.3);

  let grid = '';
  for (const pct of [0, 50, 100]) {
    const y = yOf(pct);
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>`;
    grid += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="9" fill="#64748b" font-family="JetBrains Mono, monospace">${pct}%</text>`;
  }

  let baseline = `
    <line x1="${padL}" y1="${baselineY}" x2="${W - padR}" y2="${baselineY}" stroke="#fbbf24" stroke-dasharray="4 4" stroke-width="1.3"/>
    <text x="${W - padR}" y="${baselineY - 4}" text-anchor="end" font-size="9" fill="#fbbf24" font-family="JetBrains Mono, monospace">เดาสุ่ม 33.3%</text>
  `;

  if (series.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟความแม่นยำการทายใจ">
      ${grid}${baseline}
      <text x="${padL + plotW / 2}" y="${padT + 28}" text-anchor="middle" font-size="11" fill="#94a3b8">เริ่มเล่นเพื่อดูกราฟการเรียนรู้ของ AI</text>
    </svg>`;
  }

  const maxX = Math.max(series.length, 2);
  const xOf = (idx) => padL + (plotW * idx) / (maxX - 1);

  const pts = series.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.accuracy).toFixed(1)}`);
  const last = series[series.length - 1];
  const lastX = xOf(series.length - 1);
  const lastY = yOf(last.accuracy);
  const labelAnchor = series.length === 1 ? 'start' : lastX > W - padR - 26 ? 'end' : 'middle';
  const labelX = series.length === 1 ? lastX + 10 : lastX;
  const labelY = lastY < padT + 14 ? lastY + 14 : lastY - 8;

  const dots = series
    .map((d, i) => {
      const cx = xOf(i).toFixed(1);
      const cy = yOf(d.accuracy).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="${i === series.length - 1 ? 4 : 2.6}" fill="${d.hit ? '#34d399' : '#94a3b8'}"/>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟความแม่นยำการทายใจ">
    ${grid}${baseline}
    <polyline fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}"/>
    ${dots}
    <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${labelAnchor}" font-size="10" font-weight="700" fill="#38bdf8" font-family="JetBrains Mono, monospace">${last.accuracy}%</text>
    <text x="${padL}" y="${H - 5}" font-size="9" fill="#64748b" font-family="JetBrains Mono, monospace">ตา 1</text>
    ${series.length > 1 ? `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="9" fill="#64748b" font-family="JetBrains Mono, monospace">ตา ${series.length}</text>` : ''}
  </svg>`;
}

function renderAll() {
  const stats = engine.getStats();
  renderBoothControls();
  renderScoreboard(stats);
  renderHistory();
  renderTransitionMatrix();
  renderProPredictors();
  el.accuracyChartWrap.innerHTML = buildAccuracySvg(stats.accuracySeries);
}

// Modals
async function openProofDialog() {
  if (!lastRound?.sealed) return;
  const sealed = lastRound.sealed;
  const isValid = await verifySealedPrediction(sealed);
  const recomputed = await sha256Hex(sealed.payload);
  const predMeta = MOVE_META[sealed.predictedPlayerMove];
  const aiMeta = MOVE_META[sealed.aiMove];

  el.proofDialogBody.innerHTML = `
    <div class="proof-status ${isValid ? 'is-valid' : 'is-invalid'}">
      ${isValid ? '✅ ตรวจสอบผ่าน! ค่า SHA-256 ตรงกัน 100% — AI ล็อกคำตอบไว้ก่อนคุณออกมือจริง' : '⚠️ ค่า Hash ไม่ตรงกัน'}
    </div>
    <p class="proof-explain">
      ก่อนคุณออกมือในตาที่ <strong>${sealed.roundIndex}</strong> ระบบสุ่มรหัสลับ (<em>nonce</em>) มาผสมกับคำทำนายแล้วแปลงเป็นรหัส <strong>SHA-256</strong> แสดงบนการ์ดคว่ำไว้ก่อน จากนั้นจึงค่อยเปิดเผยข้อมูลจริงหลังคุณออกมือเสร็จ
    </p>
    <div class="proof-kv">
      <span>คำทำนายที่ล็อกไว้</span>
      <code>ทายว่าคุณจะออก ${predMeta.emoji} ${predMeta.label} → AI จึงออก ${aiMeta.emoji} ${aiMeta.label}</code>
    </div>
    <div class="proof-kv">
      <span>ข้อความต้นฉบับ (Payload)</span>
      <code>${sealed.payload}</code>
    </div>
    <div class="proof-kv">
      <span>รหัส SHA-256 ที่ล็อกไว้ก่อนคุณออกมือ</span>
      <code>${sealed.hash}</code>
    </div>
    <div class="proof-kv">
      <span>รหัส SHA-256 ที่คำนวณซ้ำตอนนี้</span>
      <code>${recomputed}</code>
    </div>
  `;
  el.proofDialog.showModal();
}

function openSummaryDialog() {
  const stats = engine.getStats();
  const insight = engine.getInsightSummary();

  const title =
    stats.matchWinner === 'player'
      ? '🎉 คุณเอาชนะ AI ได้!'
      : stats.matchWinner === 'ai'
      ? '🤖 AI อ่านใจคุณสำเร็จ!'
      : '🤝 เสมอกันอย่างสูสี!';

  el.summaryBadge.textContent = `MATCH COMPLETE • ${stats.rounds} ROUNDS`;
  el.summaryBadge.className = `hero-badge ${
    stats.matchWinner === 'player'
      ? 'badge-emerald'
      : stats.matchWinner === 'ai'
      ? 'badge-coral'
      : 'badge-amber'
  }`;
  el.summaryDialogTitle.textContent = title;

  const habitText = insight.strongestHabit
    ? `หลังจากคุณออก <strong>${MOVE_META[insight.strongestHabit.from].emoji} ${MOVE_META[insight.strongestHabit.from].label}</strong> คุณชอบออก <strong>${MOVE_META[insight.strongestHabit.to].emoji} ${MOVE_META[insight.strongestHabit.to].label}</strong> (${insight.strongestHabit.count}/${insight.strongestHabit.total} ครั้ง = ${insight.strongestHabit.pct}%)`
    : 'ยังไม่มีคู่รูปแบบที่ซ้ำเด่นชัดในแมตช์นี้';

  const wslsText = insight.strongestWsls
    ? `หลังคุณ<strong>${insight.strongestWsls.outcomeLabel}</strong> คุณมัก<strong>${insight.strongestWsls.shiftLabel}</strong> (${insight.strongestWsls.pct}%)`
    : '';

  const deltaSign = stats.accuracyDelta >= 0 ? '+' : '';

  el.summaryDialogBody.innerHTML = `
    <div class="summary-hero">
      <strong>AI ทายใจถูก ${stats.predictionAccuracy}% (${deltaSign}${stats.accuracyDelta}% เทียบเดาสุ่ม)</strong>
      <p>${insight.verdict}</p>
    </div>

    <div class="summary-stats">
      <div class="score-tile score-player"><span class="score-label">คุณชนะ</span><strong class="score-val">${stats.playerWins}</strong></div>
      <div class="score-tile score-tie"><span class="score-label">เสมอ</span><strong class="score-val">${stats.ties}</strong></div>
      <div class="score-tile score-ai"><span class="score-label">AI ชนะ</span><strong class="score-val">${stats.aiWins}</strong></div>
      <div class="score-tile score-acc"><span class="score-label">ทายถูก</span><strong class="score-val">${stats.predictionHits}/${stats.rounds}</strong></div>
    </div>

    <div class="chart-wrap">${buildAccuracySvg(stats.accuracySeries)}</div>

    <div class="insight-box">
      <h4>🔍 นิสัยการออกมือที่ AI จับได้</h4>
      <ul>
        <li>${habitText}</li>
        ${wslsText ? `<li>${wslsText}</li>` : ''}
        <li><strong>ความรู้คณิต & AI:</strong> หากคุณสุ่มจริงๆ โอกาสทายถูกจะอยู่ที่ <strong>33.3%</strong> แต่ <em>Markov Chain</em> ใช้ความน่าจะเป็นแบบมีเงื่อนไข P(ตาหน้า | ตาที่แล้ว) จับแพตเทิร์นซ้ำของมนุษย์ได้!</li>
      </ul>
    </div>
  `;

  el.summarySwitchStrategyBtn.textContent =
    strategy === 'order1' ? 'ท้าดวล Mind Reader Pro' : 'กลับไปลอง Order-1';
  el.summaryDialog.showModal();
}

// Event Wiring
function wireSegmentedButtons(selector, onPick) {
  const buttons = Array.from(document.querySelectorAll(selector));
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      for (const b of buttons) b.classList.toggle('is-active', b === btn);
      onPick(btn);
    });
  }
}

wireSegmentedButtons('[data-strategy]', (btn) => {
  strategy = btn.dataset.strategy === 'pro' ? 'pro' : 'order1';
  startNewMatch();
});

wireSegmentedButtons('[data-rounds]', (btn) => {
  targetRounds = Number(btn.dataset.rounds);
  startNewMatch();
});

wireSegmentedButtons('[data-memory]', (btn) => {
  memoryScope = btn.dataset.memory === 'booth' ? 'booth' : 'fresh';
  startNewMatch();
});

el.xrayToggleBtn.addEventListener('click', () => {
  xrayOpen = !xrayOpen;
  el.xrayPanel.hidden = !xrayOpen;
  el.mainGrid.classList.toggle('xray-hidden', !xrayOpen);
  el.xrayToggleBtn.classList.toggle('is-active', xrayOpen);
  el.xrayToggleBtn.setAttribute('aria-pressed', String(xrayOpen));
});

el.soundToggleBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  el.soundIconOn.hidden = sound.muted;
  el.soundIconOff.hidden = !sound.muted;
});

el.restartBtn.addEventListener('click', () => startNewMatch());

el.modeButtonsBtn.addEventListener('click', () => switchInputMode('buttons'));
el.modeCameraBtn.addEventListener('click', () => switchInputMode('camera'));
el.shootCameraBtn.addEventListener('click', () => runCameraCountdown());

for (const btn of el.throwButtons) {
  btn.addEventListener('click', () => resolvePlayerThrow(btn.dataset.move));
}

el.openProofBtn.addEventListener('click', () => openProofDialog());

el.clearBoothBtn.addEventListener('click', () => {
  el.clearBoothCountText.textContent = `${boothMemory.totalRounds} ตา`;
  el.clearMemoryDialog.showModal();
});

el.confirmClearBoothBtn.addEventListener('click', () => {
  clearBoothMemory();
  el.clearMemoryDialog.close();
});

el.summaryPlayAgainBtn.addEventListener('click', () => {
  el.summaryDialog.close();
  startNewMatch();
});

el.summarySwitchStrategyBtn.addEventListener('click', () => {
  strategy = strategy === 'order1' ? 'pro' : 'order1';
  document.querySelectorAll('[data-strategy]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.strategy === strategy);
  });
  el.summaryDialog.close();
  startNewMatch();
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dlg = $(btn.dataset.close);
    if (dlg) dlg.close();
  });
});

// Keyboard shortcuts: 1/2/3 to throw, Space to shoot in camera mode
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === '1') resolvePlayerThrow('rock');
  else if (e.key === '2') resolvePlayerThrow('paper');
  else if (e.key === '3') resolvePlayerThrow('scissors');
  else if (e.code === 'Space' && inputMode === 'camera') {
    e.preventDefault();
    runCameraCountdown();
  }
});

// Clean up camera when leaving page
window.addEventListener('pagehide', () => tracker.stop());

// Boot
startNewMatch();
