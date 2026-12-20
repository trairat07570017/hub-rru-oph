import { CONFIG } from '../../config.js';
import {
  isBackendConfigured,
  getStoredToken,
  clearStoredToken,
  adminLogin,
} from '../../api.js';
import { SEED_PACKS } from './packs-seed.js';
import {
  MAX_PACK_JSON_CHARS,
  validateQuestionPack,
  buildTemplatePack,
  isSafeHttpUrl,
} from './pack-schema.js';
import { BattleAudio } from './audio.js';
import { ArenaFX } from './arena-fx.js';
import { PoseTracker } from './tracker.js';
import { ARENA_THEMES, THEME_ORDER, resolveTheme } from './themes.js';

const PACKS_CACHE_KEY = 'openhouse_ar_packs_cache_v1';
const THEME_STORAGE_KEY = 'openhouse_ar_theme_v1';
const HOLD_DURATION_MS = 800;
const WRONG_COOLDOWN_MS = 1200;
const FEEDBACK_DURATION_MS = 1400;

const audio = new BattleAudio();
let fx = null;
let tracker = null;
let rafId = 0;

const state = {
  packs: [],
  adminPacks: [],
  selectedPackId: '',
  mode: 'versus', // 'versus' | 'coop' | 'solo'
  selectedThemeId: 'mages', // 'mages' | 'dragons' | 'mecha' | 'celestial' | 'random'
  activeTheme: ARENA_THEMES.mages,
  useCamera: true,
  cameraActive: false,
  showSkeleton: true,
  shuffleQuestions: true,
  shuffleChoices: true,
  maxHp: 5,
  questionLimit: 10,

  // Active match state
  phase: 'lobby', // 'lobby' | 'playing' | 'feedback' | 'paused' | 'result'
  deck: [],
  qIndex: 0,
  currentQ: null,
  timeLeft: 15,
  timerInterval: null,
  feedbackTimer: null,

  p1Hp: 5,
  p2Hp: 5,
  p1Score: 0,
  p2Score: 0,
  teamScore: 0,
  teamCombo: 0,
  teamMaxCombo: 0,
  teamCorrect: 0,
  answeredCount: 0,

  p1LockUntil: 0,
  p2LockUntil: 0,
  hold: {
    p1: { idx: -1, elapsed: 0 },
    p2: { idx: -1, elapsed: 0 },
  },
  lastFrameTime: 0,
  token: getStoredToken(),
  pendingPack: null,
};

const els = {};

document.addEventListener('DOMContentLoaded', () => {
  cacheElements();
  fx = new ArenaFX(els.fxCanvas);
  tracker = new PoseTracker(els.cameraVideo);

  window.addEventListener('resize', () => fx.resize());
  initTheme();
  bindEvents();
  initPacks();
});

function cacheElements() {
  const ids = [
    'arenaRoot', 'cameraVideo', 'fxCanvas', 'splitDivider', 'reticleLayer',
    'lobbyScreen', 'packSyncPill', 'openPackAdminBtn', 'packSelect', 'refreshPacksBtn',
    'packSummary', 'hpOptionWrap', 'hpSelect', 'limitOptionWrap', 'questionLimitSelect',
    'useCameraToggle', 'shuffleQuestionsToggle', 'shuffleChoicesToggle', 'cameraStatusNote',
    'startGameBtn',
    'gameHud', 'timerPill', 'timerValue', 'roundPill', 'trackingPill',
    'quickThemeBtn', 'mirrorBtn', 'switchCamBtn', 'skeletonBtn', 'muteBtn', 'fullscreenBtn', 'pauseBtn', 'exitToLobbyBtn',
    'themePicker', 'p1SpriteImg', 'p2SpriteImg', 'p1NameText', 'p2NameText',
    'dataStrip', 'questionImageWrap', 'questionImage', 'promptSubjectTag', 'promptText',
    'p1Choices', 'p2Choices',
    'feedbackOverlay', 'feedbackCard', 'feedbackTitle', 'feedbackSub',
    'pauseOverlay', 'resumeBtn', 'pauseExitBtn',
    'hudBottomVersus', 'p1Turret', 'p2Turret', 'p1HpBar', 'p2HpBar', 'p1ScoreText', 'p2ScoreText',
    'hudBottomScore', 'scoreModeLabel', 'teamScoreValue', 'teamComboValue', 'teamCorrectValue',
    'resultScreen', 'resultTrophy', 'resultHeadline', 'resultSub', 'resultStats',
    'playAgainBtn', 'resultLobbyBtn',
    'packAdminDialog', 'adminLoginView', 'adminLoginHint', 'adminLoginForm',
    'adminPasswordInput', 'adminLoginError', 'adminLoginSubmit',
    'adminWorkspaceView', 'downloadTemplateBtn', 'adminLogoutBtn',
    'packTabUpload', 'packTabList', 'jsonDropzone', 'jsonFileInput',
    'packPreviewBox', 'previewTitle', 'previewMeta', 'previewSizeBadge',
    'previewQuestions', 'clearPreviewBtn', 'uploadPackBtn', 'uploadErrorBox',
    'packAdminList', 'toastRegion',
  ];
  ids.forEach((id) => { els[id] = document.getElementById(id); });
}

function bindEvents() {
  // Mode buttons
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
      els.hpOptionWrap.hidden = state.mode !== 'versus';
      els.limitOptionWrap.hidden = state.mode === 'versus';
    });
  });

  els.packSelect.addEventListener('change', (e) => {
    state.selectedPackId = e.target.value;
    renderPackSummary();
  });

  els.refreshPacksBtn.addEventListener('click', () => loadPacks(true));
  els.startGameBtn.addEventListener('click', startGame);

  // HUD controls
  els.quickThemeBtn.addEventListener('click', cycleActiveTheme);
  els.mirrorBtn.addEventListener('click', () => {
    tracker.mirrored = !tracker.mirrored;
    els.cameraVideo.classList.toggle('is-mirrored', tracker.mirrored);
    els.mirrorBtn.classList.toggle('is-off', !tracker.mirrored);
  });
  els.switchCamBtn.addEventListener('click', async () => {
    try {
      await tracker.switchCamera();
      showToast('สลับกล้องแล้ว');
    } catch (err) {
      showToast(err.message, true);
    }
  });
  els.skeletonBtn.addEventListener('click', () => {
    state.showSkeleton = !state.showSkeleton;
    els.skeletonBtn.classList.toggle('is-off', !state.showSkeleton);
  });
  els.muteBtn.addEventListener('click', () => {
    audio.setMuted(!audio.muted);
    els.muteBtn.textContent = audio.muted ? '🔇' : '🔊';
  });
  els.fullscreenBtn.addEventListener('click', toggleFullscreen);
  els.pauseBtn.addEventListener('click', pauseGame);
  els.resumeBtn.addEventListener('click', resumeGame);
  els.exitToLobbyBtn.addEventListener('click', returnToLobby);
  els.pauseExitBtn.addEventListener('click', returnToLobby);

  els.playAgainBtn.addEventListener('click', startGame);
  els.resultLobbyBtn.addEventListener('click', returnToLobby);

  // Admin dialog
  els.openPackAdminBtn.addEventListener('click', openAdminDialog);
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.dataset.closeDialog);
      if (dlg?.open) dlg.close();
    });
  });
  document.querySelectorAll('dialog').forEach((dlg) => {
    dlg.addEventListener('close', () => { dlg.returnValue = ''; });
  });
  els.adminLoginForm.addEventListener('submit', handleAdminLogin);
  els.adminLogoutBtn.addEventListener('click', handleAdminLogout);

  document.querySelectorAll('[data-pack-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.packTab));
  });

  els.downloadTemplateBtn.addEventListener('click', downloadTemplateJson);

  // Drag & Drop JSON file
  els.jsonFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleJsonFile(file);
    e.target.value = '';
  });
  els.jsonDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.jsonDropzone.classList.add('is-dragover');
  });
  els.jsonDropzone.addEventListener('dragleave', () => {
    els.jsonDropzone.classList.remove('is-dragover');
  });
  els.jsonDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.jsonDropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleJsonFile(file);
  });

  els.clearPreviewBtn.addEventListener('click', clearPendingPack);
  els.uploadPackBtn.addEventListener('click', handleUploadPendingPack);
}

/* -------------------------------------------------------------------------- */
/* Question Pack Loading (GAS + Cache + Seed fallback)                        */
/* -------------------------------------------------------------------------- */
async function initPacks() {
  // Show cached packs immediately if present
  try {
    const cached = JSON.parse(localStorage.getItem(PACKS_CACHE_KEY) || 'null');
    if (Array.isArray(cached) && cached.length > 0) {
      applyPacks(cached);
    } else {
      applyPacks(SEED_PACKS);
    }
  } catch {
    applyPacks(SEED_PACKS);
  }
  await loadPacks(false);
}

async function loadPacks(showFeedbackToast) {
  if (!isBackendConfigured()) {
    els.packSyncPill.dataset.state = 'fallback';
    els.packSyncPill.textContent = 'โหมดตัวอย่าง (ยังไม่ต่อ GAS)';
    applyPacks(SEED_PACKS);
    return;
  }

  els.packSyncPill.dataset.state = 'loading';
  els.packSyncPill.textContent = 'กำลังโหลดโจทย์จากชีท…';

  try {
    const url = `${CONFIG.GAS_WEB_APP_URL.trim()}?action=packs&_t=${Date.now()}`;
    const res = await fetch(url);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'โหลดชุดโจทย์ไม่สำเร็จ');

    const packs = Array.isArray(json.packs) && json.packs.length > 0 ? json.packs : SEED_PACKS;
    try { localStorage.setItem(PACKS_CACHE_KEY, JSON.stringify(packs)); } catch { /* ignore */ }
    applyPacks(packs);

    if (json.packs?.length > 0) {
      els.packSyncPill.dataset.state = 'live';
      els.packSyncPill.textContent = `ซิงก์ชีทแล้ว (${json.packs.length} ชุด)`;
    } else {
      els.packSyncPill.dataset.state = 'fallback';
      els.packSyncPill.textContent = 'ใช้ชุดตัวอย่าง (ชีทยังว่าง)';
    }
    if (showFeedbackToast) showToast('อัปเดตชุดโจทย์ล่าสุดจาก Google Sheets แล้ว');
  } catch (err) {
    els.packSyncPill.dataset.state = 'fallback';
    els.packSyncPill.textContent = 'ใช้ข้อมูลสำรอง (ออฟไลน์)';
    if (showFeedbackToast) showToast(err.message, true);
  }
}

function applyPacks(packs) {
  state.packs = packs.filter((p) => p && Array.isArray(p.questions) && p.questions.length > 0);
  if (!state.selectedPackId || !state.packs.some((p) => p.id === state.selectedPackId)) {
    state.selectedPackId = state.packs[0]?.id || '';
  }

  els.packSelect.replaceChildren();
  state.packs.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.title} (${p.gradeLevel || 'ทุกคน'} • ${p.questions.length} ข้อ)`;
    if (p.id === state.selectedPackId) opt.selected = true;
    els.packSelect.appendChild(opt);
  });
  renderPackSummary();
}

function renderPackSummary() {
  const pack = getSelectedPack();
  els.packSummary.replaceChildren();
  if (!pack) return;
  [pack.subject || 'ทั่วไป', `ระดับ ${pack.gradeLevel || 'ทุกคน'}`, `${pack.questions.length} ข้อ`, `${pack.timePerQuestion || 15} วิ/ข้อ`]
    .forEach((txt) => {
      const chip = document.createElement('span');
      chip.className = 'meta-chip';
      chip.textContent = txt;
      els.packSummary.appendChild(chip);
    });
}

function getSelectedPack() {
  return state.packs.find((p) => p.id === state.selectedPackId) || state.packs[0] || null;
}

/* -------------------------------------------------------------------------- */
/* Game Lifecycle                                                             */
/* -------------------------------------------------------------------------- */
async function startGame() {
  const pack = getSelectedPack();
  if (!pack || !pack.questions?.length) {
    showToast('ไม่พบชุดโจทย์ กรุณาเลือกหรืออัปโหลดไฟล์ JSON ก่อน', true);
    return;
  }

  audio.unlock();
  audio.playStart();

  if (state.selectedThemeId === 'random') {
    applyArenaTheme(resolveTheme('random'));
  } else {
    applyArenaTheme(resolveTheme(state.selectedThemeId));
  }

  state.useCamera = els.useCameraToggle.checked;
  state.shuffleQuestions = els.shuffleQuestionsToggle.checked;
  state.shuffleChoices = els.shuffleChoicesToggle.checked;
  state.maxHp = Number(els.hpSelect.value) || 5;
  state.questionLimit = Number(els.questionLimitSelect.value) || 0;

  // Build deck
  const baseQuestions = state.shuffleQuestions ? shuffle([...pack.questions]) : [...pack.questions];
  if (state.mode !== 'versus' && state.questionLimit > 0) {
    state.deck = baseQuestions.slice(0, state.questionLimit);
  } else {
    state.deck = baseQuestions;
  }

  state.qIndex = 0;
  state.p1Hp = state.maxHp;
  state.p2Hp = state.maxHp;
  state.p1Score = 0;
  state.p2Score = 0;
  state.teamScore = 0;
  state.teamCombo = 0;
  state.teamMaxCombo = 0;
  state.teamCorrect = 0;
  state.answeredCount = 0;
  state.p1LockUntil = 0;
  state.p2LockUntil = 0;
  resetHolds();

  els.lobbyScreen.hidden = true;
  els.resultScreen.hidden = true;
  els.pauseOverlay.hidden = true;
  els.feedbackOverlay.hidden = true;
  els.gameHud.hidden = false;
  els.splitDivider.hidden = state.mode === 'solo';
  els.p2Choices.hidden = state.mode === 'solo';
  els.hudBottomVersus.hidden = state.mode !== 'versus';
  els.hudBottomScore.hidden = state.mode === 'versus';
  els.scoreModeLabel.textContent = state.mode === 'coop' ? 'คะแนนทีม' : 'คะแนน';
  els.promptSubjectTag.textContent = `${pack.subject || 'คำถาม'} • ${pack.gradeLevel || 'ทุกคน'}`;

  els.cameraStatusNote.hidden = true;
  if (state.useCamera) {
    await enableCameraAndModel();
  } else {
    disableCamera();
    els.trackingPill.textContent = '👆 โหมดคลิก / ทัช';
  }

  renderHpAndScores();
  state.phase = 'playing';
  loadQuestion(0);
  startLoop();
}

async function enableCameraAndModel() {
  els.trackingPill.textContent = 'กำลังเปิดกล้อง…';
  try {
    await tracker.startCamera();
    els.cameraVideo.classList.add('is-active');
    els.cameraVideo.classList.toggle('is-mirrored', tracker.mirrored);
    els.switchCamBtn.hidden = tracker.devices.length <= 1;
    state.cameraActive = true;

    els.trackingPill.textContent = 'กำลังโหลด AI จับท่าทาง…';
    await tracker.loadModel();
    els.trackingPill.textContent = state.mode === 'solo' ? '✨ AR AI พร้อม (1 คน)' : '✨ AR AI พร้อม (2 คน)';
  } catch (err) {
    state.cameraActive = false;
    els.trackingPill.textContent = '👆 โหมดคลิก/ทัช (สำรอง)';
    showToast(`ใช้โหมดคลิก/ทัชแทน: ${err.message}`, true);
  }
}

function disableCamera() {
  state.cameraActive = false;
  els.cameraVideo.classList.remove('is-active');
  els.switchCamBtn.hidden = true;
  tracker.stopCamera();
  els.reticleLayer.replaceChildren();
}

function pauseGame() {
  if (state.phase !== 'playing') return;
  state.phase = 'paused';
  clearInterval(state.timerInterval);
  els.pauseOverlay.hidden = false;
}

function resumeGame() {
  if (state.phase !== 'paused') return;
  els.pauseOverlay.hidden = true;
  state.phase = 'playing';
  startQuestionTimer();
}

function returnToLobby() {
  clearInterval(state.timerInterval);
  clearTimeout(state.feedbackTimer);
  cancelAnimationFrame(rafId);
  rafId = 0;
  disableCamera();
  state.phase = 'lobby';
  els.gameHud.hidden = true;
  els.resultScreen.hidden = true;
  els.pauseOverlay.hidden = true;
  els.feedbackOverlay.hidden = true;
  els.splitDivider.hidden = true;
  els.lobbyScreen.hidden = false;
}

/* -------------------------------------------------------------------------- */
/* Question Rendering & Timer                                                 */
/* -------------------------------------------------------------------------- */
function loadQuestion(idx) {
  if (state.deck.length === 0) return finishGame();

  // In versus mode, loop shuffled deck if HP remains
  if (state.mode === 'versus' && idx >= state.deck.length) {
    const pack = getSelectedPack();
    state.deck = state.shuffleQuestions ? shuffle([...pack.questions]) : [...pack.questions];
    idx = 0;
  } else if (state.mode !== 'versus' && idx >= state.deck.length) {
    return finishGame();
  }

  state.qIndex = idx;
  const raw = state.deck[idx];
  const indexed = raw.choices.map((label, origIdx) => ({
    label,
    isCorrect: origIdx === raw.answerIndex,
  }));
  const displayChoices = state.shuffleChoices ? shuffle(indexed) : indexed;
  state.currentQ = { ...raw, displayChoices };
  state.p1LockUntil = 0;
  state.p2LockUntil = 0;
  resetHolds();

  const totalLabel = state.mode === 'versus' ? `รอบ ${state.answeredCount + 1}` : `ข้อ ${idx + 1} / ${state.deck.length}`;
  els.roundPill.textContent = totalLabel;

  // Data chips
  if (Array.isArray(raw.data) && raw.data.length > 0) {
    els.dataStrip.replaceChildren(...raw.data.map((d) => {
      const span = document.createElement('span');
      span.className = 'data-chip';
      span.textContent = d;
      return span;
    }));
    els.dataStrip.hidden = false;
  } else {
    els.dataStrip.hidden = true;
  }

  // Optional image
  if (raw.imageUrl && isSafeHttpUrl(raw.imageUrl)) {
    els.questionImage.src = raw.imageUrl;
    els.questionImageWrap.hidden = false;
  } else {
    els.questionImageWrap.hidden = true;
  }

  els.promptText.textContent = raw.prompt;

  renderChoiceButtons(els.p1Choices, 'p1', displayChoices);
  if (state.mode !== 'solo') {
    renderChoiceButtons(els.p2Choices, 'p2', displayChoices);
  }

  const pack = getSelectedPack();
  state.timeLeft = Number(pack?.timePerQuestion) || 15;
  els.timerValue.textContent = String(state.timeLeft);
  els.timerPill.classList.remove('is-urgent');
  state.phase = 'playing';
  startQuestionTimer();
}

function renderChoiceButtons(container, playerKey, choices) {
  container.replaceChildren();
  choices.forEach((choice, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-btn';
    btn.dataset.player = playerKey;
    btn.dataset.index = String(idx);

    const span = document.createElement('span');
    span.textContent = choice.label;
    btn.appendChild(span);

    btn.addEventListener('click', () => {
      audio.unlock();
      submitAnswer(playerKey, idx);
    });
    container.appendChild(btn);
  });
}

function startQuestionTimer() {
  clearInterval(state.timerInterval);
  state.timerInterval = setInterval(() => {
    if (state.phase !== 'playing') return;
    state.timeLeft--;
    els.timerValue.textContent = String(Math.max(0, state.timeLeft));
    if (state.timeLeft <= 4 && state.timeLeft > 0) {
      els.timerPill.classList.add('is-urgent');
      audio.playTick();
    }
    if (state.timeLeft <= 0) {
      clearInterval(state.timerInterval);
      handleTimeout();
    }
  }, 1000);
}

/* -------------------------------------------------------------------------- */
/* Answer Evaluation & VFX                                                    */
/* -------------------------------------------------------------------------- */
function submitAnswer(playerKey, choiceIdx) {
  if (state.phase !== 'playing' || !state.currentQ) return;
  const now = performance.now();
  const lockUntil = playerKey === 'p1' ? state.p1LockUntil : state.p2LockUntil;
  if (now < lockUntil) return;

  const choice = state.currentQ.displayChoices[choiceIdx];
  if (!choice) return;

  const col = playerKey === 'p1' ? els.p1Choices : els.p2Choices;
  const btn = col.querySelector(`[data-index="${choiceIdx}"]`);

  if (choice.isCorrect) {
    clearInterval(state.timerInterval);
    state.phase = 'feedback';
    state.answeredCount++;
    audio.playLaserHit(state.activeTheme.id);
    btn?.classList.add('is-correct');

    if (state.mode === 'versus') {
      const winner = playerKey;
      const loser = winner === 'p1' ? 'p2' : 'p1';
      if (winner === 'p1') {
        state.p1Score += 100 + state.timeLeft * 5;
        state.p2Hp = Math.max(0, state.p2Hp - 1);
      } else {
        state.p2Score += 100 + state.timeLeft * 5;
        state.p1Hp = Math.max(0, state.p1Hp - 1);
      }
      fireTurretAttack(winner, loser);
      showFeedback(
        `${winner === 'p1' ? 'ผู้เล่น 1' : 'ผู้เล่น 2'} ตอบถูก! ${state.activeTheme.icon}`,
        state.currentQ.explanation || `คำตอบคือ: ${choice.label}`,
        false
      );
    } else {
      state.teamCombo++;
      state.teamMaxCombo = Math.max(state.teamMaxCombo, state.teamCombo);
      state.teamCorrect++;
      const pts = 100 + state.timeLeft * 5 + state.teamCombo * 20;
      state.teamScore += pts;
      const rect = btn?.getBoundingClientRect();
      if (rect) {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        fx.spawnExplosion(cx, cy, state.activeTheme.p1Color, 26, state.activeTheme.projectile);
        fx.spawnFloatingText(
          cx,
          cy - 24,
          state.teamCombo >= 2 ? `COMBO ×${state.teamCombo}!` : `+${pts}`,
          '#fde047',
          30
        );
      }
      showFeedback(`ยอดเยี่ยม! +${pts} คะแนน`, state.currentQ.explanation || `คำตอบคือ: ${choice.label}`, false);
    }

    renderHpAndScores();
    state.feedbackTimer = setTimeout(() => {
      els.feedbackOverlay.hidden = true;
      if (state.mode === 'versus' && (state.p1Hp <= 0 || state.p2Hp <= 0)) {
        finishGame();
      } else {
        loadQuestion(state.qIndex + 1);
      }
    }, FEEDBACK_DURATION_MS);
  } else {
    // Wrong answer: lock that player for 1.2s (Cooldown)
    audio.playWrong();
    btn?.classList.add('is-wrong');
    setTimeout(() => btn?.classList.remove('is-wrong'), 420);

    if (playerKey === 'p1') state.p1LockUntil = now + WRONG_COOLDOWN_MS;
    else state.p2LockUntil = now + WRONG_COOLDOWN_MS;

    if (state.mode !== 'versus') {
      state.teamCombo = 0;
      renderHpAndScores();
    }
    resetPlayerHold(playerKey);
  }
}

function handleTimeout() {
  state.phase = 'feedback';
  state.answeredCount++;
  audio.playTimeout();

  const correctChoice = state.currentQ?.displayChoices.find((c) => c.isCorrect);
  if (state.mode === 'versus') {
    state.p1Hp = Math.max(0, state.p1Hp - 1);
    state.p2Hp = Math.max(0, state.p2Hp - 1);
    flashTurretHit(els.p1Turret);
    flashTurretHit(els.p2Turret);
    showFeedback(
      'หมดเวลา! โดนทั้งคู่ -1 HP',
      `เฉลย: ${correctChoice?.label || '-'}${state.currentQ?.explanation ? ` — ${state.currentQ.explanation}` : ''}`,
      true
    );
  } else {
    state.teamCombo = 0;
    showFeedback(
      'หมดเวลา!',
      `เฉลย: ${correctChoice?.label || '-'}${state.currentQ?.explanation ? ` — ${state.currentQ.explanation}` : ''}`,
      true
    );
  }

  renderHpAndScores();
  state.feedbackTimer = setTimeout(() => {
    els.feedbackOverlay.hidden = true;
    if (state.mode === 'versus' && (state.p1Hp <= 0 || state.p2Hp <= 0)) {
      finishGame();
    } else {
      loadQuestion(state.qIndex + 1);
    }
  }, FEEDBACK_DURATION_MS + 350);
}

function fireTurretAttack(attacker, defender) {
  const fromEl = attacker === 'p1' ? els.p1Turret : els.p2Turret;
  const toEl = defender === 'p1' ? els.p1Turret : els.p2Turret;
  const arenaRect = els.arenaRoot.getBoundingClientRect();
  const f = fromEl.getBoundingClientRect();
  const t = toEl.getBoundingClientRect();
  const fxColor = attacker === 'p1' ? state.activeTheme.p1Color : state.activeTheme.p2Color;
  const startX = f.left + f.width / 2 - arenaRect.left;
  const startY = f.top + f.height / 2 - arenaRect.top - 26;
  const endX = t.left + t.width / 2 - arenaRect.left;
  const endY = t.top + t.height / 2 - arenaRect.top - 26;

  fromEl.classList.remove('is-attacking');
  void fromEl.offsetWidth;
  fromEl.classList.add('is-attacking');
  setTimeout(() => fromEl.classList.remove('is-attacking'), 380);

  fx.fireBeam(startX, startY, endX, endY, fxColor, state.activeTheme.projectile);
  fx.spawnFloatingText(endX, endY - 46, '-1 HP', '#f87171', 34);
  fx.spawnFloatingText(arenaRect.width / 2, arenaRect.height * 0.42, state.activeTheme.critLabel, fxColor, 30);

  flashTurretHit(toEl);
  triggerScreenShake();
}

function triggerScreenShake() {
  if (fx?.reducedMotion) return;
  els.arenaRoot.classList.remove('is-shaking');
  void els.arenaRoot.offsetWidth;
  els.arenaRoot.classList.add('is-shaking');
  setTimeout(() => els.arenaRoot.classList.remove('is-shaking'), 340);
}

function flashTurretHit(el) {
  el.classList.remove('is-hit');
  void el.offsetWidth;
  el.classList.add('is-hit');
}

function showFeedback(title, sub, isTimeout) {
  els.feedbackTitle.textContent = title;
  els.feedbackSub.textContent = sub;
  els.feedbackCard.classList.toggle('is-timeout', isTimeout);
  els.feedbackOverlay.hidden = false;
}

function renderHpAndScores() {
  if (state.mode === 'versus') {
    els.p1ScoreText.textContent = `${state.p1Score} pts`;
    els.p2ScoreText.textContent = `${state.p2Score} pts`;
    renderHpBar(els.p1HpBar, state.p1Hp, state.maxHp, 'is-filled-p1');
    renderHpBar(els.p2HpBar, state.p2Hp, state.maxHp, 'is-filled-p2');
  } else {
    els.teamScoreValue.textContent = String(state.teamScore);
    els.teamComboValue.textContent = `×${state.teamCombo}`;
    els.teamCorrectValue.textContent = `${state.teamCorrect} / ${state.answeredCount}`;
  }
}

function renderHpBar(container, hp, maxHp, fillClass) {
  container.replaceChildren();
  for (let i = 0; i < maxHp; i++) {
    const seg = document.createElement('div');
    seg.className = `hp-seg${i < hp ? ` ${fillClass}` : ''}`;
    container.appendChild(seg);
  }
}

function finishGame() {
  clearInterval(state.timerInterval);
  clearTimeout(state.feedbackTimer);
  state.phase = 'result';
  audio.playVictory();
  els.gameHud.hidden = true;
  els.resultScreen.hidden = false;

  els.resultStats.replaceChildren();
  if (state.mode === 'versus') {
    let headline = 'เสมอกัน! 🤝';
    let trophy = '⚔️';
    if (state.p1Hp > state.p2Hp) { headline = 'ผู้เล่น 1 ชนะ!'; trophy = '🏆'; }
    else if (state.p2Hp > state.p1Hp) { headline = 'ผู้เล่น 2 ชนะ!'; trophy = '🏆'; }
    els.resultTrophy.textContent = trophy;
    els.resultHeadline.textContent = headline;
    els.resultSub.textContent = getSelectedPack()?.title || '';
    addStatBox('ผู้เล่น 1 (pts)', state.p1Score);
    addStatBox('ผู้เล่น 2 (pts)', state.p2Score);
    addStatBox('จำนวนรอบ', state.answeredCount);
  } else {
    els.resultTrophy.textContent = '🎉';
    els.resultHeadline.textContent = state.mode === 'coop' ? 'ภารกิจทีมสำเร็จ!' : 'สรุปคะแนนของคุณ';
    els.resultSub.textContent = getSelectedPack()?.title || '';
    addStatBox('คะแนนรวม', state.teamScore);
    addStatBox('ตอบถูก', `${state.teamCorrect}/${state.deck.length}`);
    addStatBox('คอมโบสูงสุด', `×${state.teamMaxCombo}`);
  }
}

function addStatBox(label, value) {
  const box = document.createElement('div');
  box.className = 'stat-box';
  const strong = document.createElement('strong');
  strong.textContent = String(value);
  const span = document.createElement('span');
  span.textContent = label;
  box.append(strong, span);
  els.resultStats.appendChild(box);
}

/* -------------------------------------------------------------------------- */
/* Animation & AR Pose Tracking Loop                                          */
/* -------------------------------------------------------------------------- */
function startLoop() {
  cancelAnimationFrame(rafId);
  state.lastFrameTime = performance.now();

  const tick = (now) => {
    const dt = Math.min(80, now - state.lastFrameTime);
    state.lastFrameTime = now;

    const rect = els.arenaRoot.getBoundingClientRect();
    let skeletons = [];

    if (state.cameraActive && tracker.ready && (state.phase === 'playing' || state.phase === 'feedback')) {
      const detected = tracker.detect(rect, state.mode);
      skeletons = state.showSkeleton ? detected.skeletons : [];
      renderReticles(detected.p1Hands, detected.p2Hands);

      if (state.phase === 'playing') {
        processHandsHover('p1', detected.p1Hands, rect, dt, now);
        if (state.mode !== 'solo') {
          processHandsHover('p2', detected.p2Hands, rect, dt, now);
        }
      }
    }

    // Update cooldown styling
    if (state.phase === 'playing') {
      updateCooldownVisuals(els.p1Choices, now < state.p1LockUntil);
      if (state.mode !== 'solo') updateCooldownVisuals(els.p2Choices, now < state.p2LockUntil);
    }

    fx.render(skeletons);
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
}

function renderReticles(p1Hands, p2Hands) {
  els.reticleLayer.replaceChildren();
  p1Hands.forEach((pt) => {
    const el = document.createElement('div');
    el.className = 'hand-reticle';
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    els.reticleLayer.appendChild(el);
  });
  p2Hands.forEach((pt) => {
    const el = document.createElement('div');
    el.className = 'hand-reticle is-p2';
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    els.reticleLayer.appendChild(el);
  });
}

function processHandsHover(playerKey, hands, arenaRect, dt, now) {
  const lockUntil = playerKey === 'p1' ? state.p1LockUntil : state.p2LockUntil;
  const col = playerKey === 'p1' ? els.p1Choices : els.p2Choices;
  const btns = [...col.querySelectorAll('.choice-btn')];

  if (now < lockUntil || hands.length === 0) {
    resetPlayerHold(playerKey);
    return;
  }

  let hitIdx = -1;
  for (const btn of btns) {
    const b = btn.getBoundingClientRect();
    const hit = hands.some((pt) => {
      const gx = pt.x + arenaRect.left;
      const gy = pt.y + arenaRect.top;
      // generous 12px padding around buttons for easier AR hitting
      return gx >= b.left - 12 && gx <= b.right + 12 && gy >= b.top - 12 && gy <= b.bottom + 12;
    });
    if (hit) {
      hitIdx = Number(btn.dataset.index);
      break;
    }
  }

  const h = state.hold[playerKey];
  if (hitIdx === -1) {
    resetPlayerHold(playerKey);
    return;
  }

  if (h.idx !== hitIdx) {
    h.idx = hitIdx;
    h.elapsed = 0;
    audio.playHoverStart(state.activeTheme.id);
  } else {
    h.elapsed += dt;
  }

  const pct = Math.min(100, (h.elapsed / HOLD_DURATION_MS) * 100);
  btns.forEach((btn) => {
    const isTarget = Number(btn.dataset.index) === hitIdx;
    btn.classList.toggle('is-hovering', isTarget);
    btn.style.setProperty('--hold-pct', isTarget ? `${pct}%` : '0%');
  });

  if (h.elapsed >= HOLD_DURATION_MS) {
    resetPlayerHold(playerKey);
    submitAnswer(playerKey, hitIdx);
  }
}

function resetPlayerHold(playerKey) {
  state.hold[playerKey] = { idx: -1, elapsed: 0 };
  const col = playerKey === 'p1' ? els.p1Choices : els.p2Choices;
  col.querySelectorAll('.choice-btn').forEach((btn) => {
    btn.classList.remove('is-hovering');
    btn.style.setProperty('--hold-pct', '0%');
  });
}

function resetHolds() {
  resetPlayerHold('p1');
  resetPlayerHold('p2');
}

function updateCooldownVisuals(col, isLocked) {
  col.querySelectorAll('.choice-btn').forEach((btn) => {
    btn.classList.toggle('is-locked', isLocked);
  });
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    els.arenaRoot.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* -------------------------------------------------------------------------- */
/* Fantasy Arena Theme Picker & Live Switching                                */
/* -------------------------------------------------------------------------- */
function initTheme() {
  let saved = 'mages';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'random' || ARENA_THEMES[raw]) saved = raw;
  } catch { /* ignore */ }
  state.selectedThemeId = saved;
  applyArenaTheme(resolveTheme(saved));
  renderThemePicker();
}

function renderThemePicker() {
  els.themePicker.replaceChildren();
  THEME_ORDER.forEach((id) => {
    const theme = ARENA_THEMES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-card${state.selectedThemeId === id ? ' active' : ''}`;
    btn.setAttribute('aria-checked', String(state.selectedThemeId === id));
    const img = document.createElement('img');
    img.className = 'theme-thumb';
    img.src = theme.p1Sprite;
    img.alt = theme.name;
    const title = document.createElement('strong');
    title.textContent = `${theme.icon} ${theme.name}`;
    const sub = document.createElement('small');
    sub.textContent = theme.subtitle;
    btn.append(img, title, sub);
    btn.addEventListener('click', () => selectTheme(id));
    els.themePicker.appendChild(btn);
  });

  // Random card
  const randBtn = document.createElement('button');
  randBtn.type = 'button';
  randBtn.className = `theme-card${state.selectedThemeId === 'random' ? ' active' : ''}`;
  const icon = document.createElement('div');
  icon.className = 'theme-thumb-random';
  icon.textContent = '🎲';
  const title = document.createElement('strong');
  title.textContent = 'สุ่มธีม';
  const sub = document.createElement('small');
  sub.textContent = 'เปลี่ยนใหม่ทุกรอบ!';
  randBtn.append(icon, title, sub);
  randBtn.addEventListener('click', () => selectTheme('random'));
  els.themePicker.appendChild(randBtn);
}

function selectTheme(idOrRandom) {
  state.selectedThemeId = idOrRandom;
  try { localStorage.setItem(THEME_STORAGE_KEY, idOrRandom); } catch { /* ignore */ }
  applyArenaTheme(resolveTheme(idOrRandom));
  renderThemePicker();
}

function cycleActiveTheme() {
  const idx = THEME_ORDER.indexOf(state.activeTheme.id);
  const nextId = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
  state.selectedThemeId = nextId;
  try { localStorage.setItem(THEME_STORAGE_KEY, nextId); } catch { /* ignore */ }
  applyArenaTheme(ARENA_THEMES[nextId]);
  renderThemePicker();
  showToast(`เปลี่ยนธีมเป็น ${ARENA_THEMES[nextId].icon} ${ARENA_THEMES[nextId].name}`);
}

function applyArenaTheme(theme) {
  state.activeTheme = theme;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--p1', theme.p1Color);
  rootStyle.setProperty('--p2', theme.p2Color);
  rootStyle.setProperty('--p1-glow', `0 0 24px ${theme.p1Glow}`);
  rootStyle.setProperty('--p2-glow', `0 0 24px ${theme.p2Glow}`);

  els.splitDivider.style.borderLeftColor = theme.dividerColor;
  els.arenaRoot.style.backgroundImage = `${theme.bgTint}, linear-gradient(160deg, #070b18 0%, #0d1326 100%)`;

  els.p1SpriteImg.src = theme.p1Sprite;
  els.p2SpriteImg.src = theme.p2Sprite;
  els.p1NameText.textContent = `P1 • ${theme.p1Name}`;
  els.p2NameText.textContent = `${theme.p2Name} • P2`;

  if (fx) fx.setTheme(theme);
}

/* -------------------------------------------------------------------------- */
/* Admin JSON Pack Manager (Google Sheets via GAS)                            */
/* -------------------------------------------------------------------------- */
function openAdminDialog() {
  els.adminLoginError.hidden = true;
  const configured = isBackendConfigured();
  els.adminLoginSubmit.disabled = !configured;
  if (!configured) {
    els.adminLoginHint.textContent = 'ยังไม่ได้ตั้งค่า GAS_WEB_APP_URL ในไฟล์ config.js ที่หน้าฮับ';
  }

  state.token = getStoredToken();
  if (configured && state.token) {
    showAdminWorkspace();
    refreshAdminPacks();
  } else {
    showAdminLogin();
  }
  if (!els.packAdminDialog.open) els.packAdminDialog.showModal();
}

function showAdminLogin() {
  els.adminLoginView.hidden = false;
  els.adminWorkspaceView.hidden = true;
  els.adminPasswordInput.value = '';
}

function showAdminWorkspace() {
  els.adminLoginView.hidden = true;
  els.adminWorkspaceView.hidden = false;
}

function switchAdminTab(name) {
  document.querySelectorAll('[data-pack-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.packTab === name);
  });
  els.packTabUpload.hidden = name !== 'upload';
  els.packTabList.hidden = name !== 'list';
}

async function handleAdminLogin(e) {
  e.preventDefault();
  els.adminLoginError.hidden = true;
  els.adminLoginSubmit.disabled = true;
  try {
    const res = await adminLogin(els.adminPasswordInput.value);
    state.token = res.token;
    showAdminWorkspace();
    await refreshAdminPacks();
    showToast('เข้าสู่ระบบแอดมินสำเร็จ');
  } catch (err) {
    els.adminLoginError.textContent = err.message;
    els.adminLoginError.hidden = false;
  } finally {
    els.adminLoginSubmit.disabled = false;
  }
}

function handleAdminLogout() {
  clearStoredToken();
  state.token = null;
  showAdminLogin();
  showToast('ออกจากระบบแอดมินแล้ว');
}

async function postGasAdmin(payload) {
  const res = await fetch(CONFIG.GAS_WEB_APP_URL.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, token: state.token }),
  });
  const json = await res.json();
  if (!json.ok) {
    const err = new Error(json.error || 'บันทึกไม่สำเร็จ');
    err.code = json.code;
    throw err;
  }
  return json;
}

function handleAuthError(err) {
  if (err?.code === 'UNAUTHORIZED') {
    clearStoredToken();
    state.token = null;
    showAdminLogin();
    els.adminLoginError.textContent = err.message;
    els.adminLoginError.hidden = false;
    return true;
  }
  return false;
}

async function refreshAdminPacks() {
  try {
    const res = await postGasAdmin({ action: 'admin_list_packs' });
    state.adminPacks = res.packs || [];
    renderAdminPackList();
    // Keep public selector synced
    const visible = state.adminPacks.filter((p) => p.status !== 'hidden');
    if (visible.length > 0) {
      applyPacks(visible);
      try { localStorage.setItem(PACKS_CACHE_KEY, JSON.stringify(visible)); } catch { /* ignore */ }
    }
  } catch (err) {
    if (!handleAuthError(err)) showToast(err.message, true);
  }
}

function handleJsonFile(file) {
  els.uploadErrorBox.hidden = true;
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result || ''));
    } catch (err) {
      els.uploadErrorBox.textContent = `ไฟล์ JSON รูปแบบไม่ถูกต้อง: ${err.message}`;
      els.uploadErrorBox.hidden = false;
      els.packPreviewBox.hidden = true;
      return;
    }

    const result = validateQuestionPack(parsed);
    if (!result.ok) {
      els.uploadErrorBox.textContent = `ตรวจพบข้อผิดพลาด:\n• ${result.errors.join('\n• ')}`;
      els.uploadErrorBox.hidden = false;
      els.packPreviewBox.hidden = true;
      return;
    }

    state.pendingPack = result.pack;
    els.previewTitle.textContent = result.pack.title;
    els.previewMeta.textContent = `${result.pack.subject} • ระดับ ${result.pack.gradeLevel} • ${result.pack.questionCount} ข้อ • ${result.pack.timePerQuestion} วิ/ข้อ`;
    els.previewSizeBadge.textContent = `${result.charLength.toLocaleString()} / ${MAX_PACK_JSON_CHARS.toLocaleString()} chars`;

    els.previewQuestions.replaceChildren();
    result.pack.questions.slice(0, 8).forEach((q, idx) => {
      const div = document.createElement('div');
      div.className = 'preview-item';
      div.textContent = `${idx + 1}. ${q.prompt} — เฉลย: ${q.choices[q.answerIndex]}`;
      els.previewQuestions.appendChild(div);
    });
    if (result.pack.questions.length > 8) {
      const more = document.createElement('div');
      more.className = 'preview-item';
      more.textContent = `…และอีก ${result.pack.questions.length - 8} ข้อ`;
      els.previewQuestions.appendChild(more);
    }

    els.packPreviewBox.hidden = false;
  };
  reader.readAsText(file, 'utf-8');
}

function clearPendingPack() {
  state.pendingPack = null;
  els.packPreviewBox.hidden = true;
  els.uploadErrorBox.hidden = true;
}

async function handleUploadPendingPack() {
  if (!state.pendingPack) return;
  els.uploadPackBtn.disabled = true;
  els.uploadPackBtn.textContent = 'กำลังอัปโหลด…';
  try {
    const res = await postGasAdmin({ action: 'save_pack', pack: state.pendingPack });
    state.adminPacks = res.packs || [];
    state.selectedPackId = res.pack?.id || state.selectedPackId;
    renderAdminPackList();
    applyPacks(state.adminPacks.filter((p) => p.status !== 'hidden'));
    try {
      localStorage.setItem(PACKS_CACHE_KEY, JSON.stringify(state.adminPacks.filter((p) => p.status !== 'hidden')));
    } catch { /* ignore */ }
    clearPendingPack();
    switchAdminTab('list');
    showToast('บันทึกชุดโจทย์ลง Google Sheets สำเร็จ!');
  } catch (err) {
    if (!handleAuthError(err)) {
      els.uploadErrorBox.textContent = err.message;
      els.uploadErrorBox.hidden = false;
    }
  } finally {
    els.uploadPackBtn.disabled = false;
    els.uploadPackBtn.textContent = 'บันทึกขึ้น Google Sheets';
  }
}

function renderAdminPackList() {
  els.packAdminList.replaceChildren();
  if (state.adminPacks.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'ยังไม่มีชุดโจทย์ใน Google Sheets — ลองอัปโหลดไฟล์ JSON ที่แท็บแรก';
    els.packAdminList.appendChild(p);
    return;
  }

  state.adminPacks.forEach((pack) => {
    const row = document.createElement('div');
    row.className = 'pack-admin-row';

    const info = document.createElement('div');
    info.className = 'pack-admin-info';
    const title = document.createElement('strong');
    title.textContent = `${pack.title}${pack.status === 'hidden' ? ' (ซ่อน)' : ''}`;
    const meta = document.createElement('small');
    meta.textContent = `${pack.subject} • ระดับ ${pack.gradeLevel} • ${pack.questions?.length || 0} ข้อ`;
    info.append(title, meta);

    const btns = document.createElement('div');
    btns.className = 'pack-admin-btns';

    const useBtn = makeSmallBtn('เลือกเล่น', () => {
      state.selectedPackId = pack.id;
      applyPacks(state.adminPacks.filter((p) => p.status !== 'hidden'));
      els.packAdminDialog.close();
      showToast(`เลือกชุดโจทย์ "${pack.title}" แล้ว`);
    });

    const dlBtn = makeSmallBtn('⬇ JSON', () => downloadJsonObject(pack, `${pack.id || 'pack'}.json`));

    const toggleBtn = makeSmallBtn(pack.status === 'hidden' ? 'เปิดแสดง' : 'ซ่อน', async () => {
      try {
        const nextStatus = pack.status === 'hidden' ? 'active' : 'hidden';
        const res = await postGasAdmin({ action: 'save_pack', pack: { ...pack, status: nextStatus } });
        state.adminPacks = res.packs || [];
        renderAdminPackList();
        applyPacks(state.adminPacks.filter((p) => p.status !== 'hidden'));
        showToast(nextStatus === 'active' ? 'เปิดแสดงชุดโจทย์แล้ว' : 'ซ่อนชุดโจทย์แล้ว');
      } catch (err) {
        if (!handleAuthError(err)) showToast(err.message, true);
      }
    });

    const delBtn = makeSmallBtn('ลบ', async () => {
      if (!window.confirm(`ต้องการลบชุดโจทย์ "${pack.title}" ออกจาก Google Sheets ใช่ไหม?`)) return;
      try {
        const res = await postGasAdmin({ action: 'delete_pack', id: pack.id });
        state.adminPacks = res.packs || [];
        renderAdminPackList();
        applyPacks(state.adminPacks.filter((p) => p.status !== 'hidden'));
        showToast('ลบชุดโจทย์แล้ว');
      } catch (err) {
        if (!handleAuthError(err)) showToast(err.message, true);
      }
    }, true);

    btns.append(useBtn, dlBtn, toggleBtn, delBtn);
    row.append(info, btns);
    els.packAdminList.appendChild(row);
  });
}

function makeSmallBtn(label, onClick, isDanger = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn-outline btn-sm${isDanger ? ' danger-text' : ''}`;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function downloadTemplateJson() {
  downloadJsonObject(buildTemplatePack(), 'question-pack-template.json');
  showToast('ดาวน์โหลดเทมเพลต JSON แล้ว');
}

function downloadJsonObject(obj, filename) {
  const clean = {
    id: obj.id,
    title: obj.title,
    subject: obj.subject,
    gradeLevel: obj.gradeLevel,
    timePerQuestion: obj.timePerQuestion,
    status: obj.status || 'active',
    questions: obj.questions,
  };
  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = msg;
  els.toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}
