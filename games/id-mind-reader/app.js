/**
 * AI ทายใจเลขบัตร 13 หลัก — Client-side controller
 * Privacy guarantee: digits stay strictly in JS memory. Zero network calls, zero storage writes.
 */
import {
  ID_LENGTH,
  WEIGHTS,
  BLIND_SPOT_INDEX,
  solveMissingDigit,
  generateDemoId,
  parsePastedInput,
} from './id-math.js';
import { MindReaderAudio } from './audio.js';

const GROUP_SIZES = [1, 4, 5, 2, 1]; // X-XXXX-XXXXX-XX-X
const IDLE_WARN_MS = 75_000;
const IDLE_CLEAR_MS = 90_000;
const SCAN_DURATION_MS = 1450;

const SCAN_MESSAGES = [
  'กำลังสแกนโครงสร้าง 12 หลัก…',
  'กำลังถอดรหัสน้ำหนักตำแหน่ง 13 → 2…',
  'กำลังล็อกตัวเลขที่หายไป…',
];

const state = {
  slots: Array(ID_LENGTH).fill(null),
  focusedIndex: 0,
  isDemo: false,
  hideDigits: false,
  phase: 'input', // 'input' | 'scanning' | 'revealed'
  lastResult: null,
  feedback: null, // 'hit' | 'miss' | null
  scanTimerId: null,
  scanIntervalId: null,
  idleWarnTimerId: null,
  idleClearTimerId: null,
  idleTickId: null,
  idleRemainingSec: 15,
};

const audio = new MindReaderAudio();
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// DOM references
const el = {
  holoCard: document.getElementById('holoCard'),
  idBoard: document.getElementById('idBoard'),
  inputModeChip: document.getElementById('inputModeChip'),
  slotHint: document.getElementById('slotHint'),
  boardHelper: document.getElementById('boardHelper'),
  actionRow: document.getElementById('actionRow'),
  predictBtn: document.getElementById('predictBtn'),
  demoBtn: document.getElementById('demoBtn'),
  clearBtn: document.getElementById('clearBtn'),
  eyeToggleBtn: document.getElementById('eyeToggleBtn'),
  soundToggleBtn: document.getElementById('soundToggleBtn'),
  scanPanel: document.getElementById('scanPanel'),
  scanSpinnerDigit: document.getElementById('scanSpinnerDigit'),
  scanStatusText: document.getElementById('scanStatusText'),
  scanProgressBar: document.getElementById('scanProgressBar'),
  revealPanel: document.getElementById('revealPanel'),
  revealBadge: document.getElementById('revealBadge'),
  revealVisual: document.getElementById('revealVisual'),
  revealTitle: document.getElementById('revealTitle'),
  revealDesc: document.getElementById('revealDesc'),
  feedbackRow: document.getElementById('feedbackRow'),
  hitBtn: document.getElementById('hitBtn'),
  missBtn: document.getElementById('missBtn'),
  feedbackResponse: document.getElementById('feedbackResponse'),
  openSecretBtn: document.getElementById('openSecretBtn'),
  swapMaskBtn: document.getElementById('swapMaskBtn'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  keypadWrap: document.getElementById('keypadWrap'),
  idleBanner: document.getElementById('idleBanner'),
  idleCountdown: document.getElementById('idleCountdown'),
  idleKeepBtn: document.getElementById('idleKeepBtn'),
  secretDialog: document.getElementById('secretDialog'),
  secretDialogBody: document.getElementById('secretDialogBody'),
  closeSecretBtn: document.getElementById('closeSecretBtn'),
  closeSecretFooterBtn: document.getElementById('closeSecretFooterBtn'),
  sparkLayer: document.getElementById('sparkLayer'),
};

const slotButtons = [];
const slotUnits = [];

/* -------------------------------------------------------------------------- */
/* Build 13-slot board                                                        */
/* -------------------------------------------------------------------------- */
function buildBoard() {
  el.idBoard.innerHTML = '';
  slotButtons.length = 0;
  slotUnits.length = 0;

  let cursor = 0;
  GROUP_SIZES.forEach((size, groupIdx) => {
    const group = document.createElement('div');
    group.className = 'id-group';

    for (let k = 0; k < size; k++) {
      const idx = cursor++;
      const unit = document.createElement('div');
      unit.className = 'slot-unit';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';
      btn.dataset.index = String(idx);
      btn.setAttribute('aria-label', `หลักที่ ${idx + 1}`);
      btn.addEventListener('click', () => handleSlotClick(idx));

      const indexLabel = document.createElement('span');
      indexLabel.className = 'slot-index';
      indexLabel.textContent = String(idx + 1);

      unit.append(btn, indexLabel);
      group.appendChild(unit);
      slotButtons.push(btn);
      slotUnits.push(unit);
    }

    el.idBoard.appendChild(group);

    if (groupIdx < GROUP_SIZES.length - 1) {
      const dash = document.createElement('span');
      dash.className = 'id-dash';
      dash.textContent = '–';
      dash.setAttribute('aria-hidden', 'true');
      el.idBoard.appendChild(dash);
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */
function countFilled() {
  return state.slots.filter((v) => v !== null).length;
}

function getNullIndices() {
  const out = [];
  for (let i = 0; i < ID_LENGTH; i++) {
    if (state.slots[i] === null) out.push(i);
  }
  return out;
}

function findNextEmpty(fromIndex) {
  for (let offset = 1; offset <= ID_LENGTH; offset++) {
    const idx = (fromIndex + offset) % ID_LENGTH;
    if (state.slots[idx] === null) return idx;
  }
  return Math.min(ID_LENGTH - 1, fromIndex + 1);
}

function spawnSparks(colorList = ['#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#ec4899']) {
  if (reducedMotion) return;
  const rect = el.revealPanel.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + 80;

  for (let i = 0; i < 24; i++) {
    const dot = document.createElement('span');
    dot.className = 'spark';
    const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.25;
    const dist = 60 + Math.random() * 140;
    dot.style.left = `${originX}px`;
    dot.style.top = `${originY}px`;
    dot.style.background = colorList[i % colorList.length];
    dot.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    dot.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
    el.sparkLayer.appendChild(dot);
    setTimeout(() => dot.remove(), 950);
  }
}

/* -------------------------------------------------------------------------- */
/* Idle Auto-Clear Privacy Timer (only for Visitor-typed digits)              */
/* -------------------------------------------------------------------------- */
function stopIdleTimers() {
  clearTimeout(state.idleWarnTimerId);
  clearTimeout(state.idleClearTimerId);
  clearInterval(state.idleTickId);
  state.idleWarnTimerId = null;
  state.idleClearTimerId = null;
  state.idleTickId = null;
  el.idleBanner.hidden = true;
}

function resetIdleTimer() {
  stopIdleTimers();
  if (state.isDemo || countFilled() === 0) return;

  state.idleWarnTimerId = setTimeout(() => {
    state.idleRemainingSec = Math.round((IDLE_CLEAR_MS - IDLE_WARN_MS) / 1000);
    el.idleCountdown.textContent = String(state.idleRemainingSec);
    el.idleBanner.hidden = false;

    state.idleTickId = setInterval(() => {
      state.idleRemainingSec = Math.max(0, state.idleRemainingSec - 1);
      el.idleCountdown.textContent = String(state.idleRemainingSec);
    }, 1000);
  }, IDLE_WARN_MS);

  state.idleClearTimerId = setTimeout(() => {
    clearAll({ silent: true });
    el.boardHelper.textContent = '🛡️ ล้างตัวเลขอัตโนมัติเรียบร้อยแล้วเพื่อความเป็นส่วนตัว';
  }, IDLE_CLEAR_MS);
}

/* -------------------------------------------------------------------------- */
/* Render UI                                                                  */
/* -------------------------------------------------------------------------- */
function render() {
  const filled = countFilled();
  const blanks = getNullIndices();
  const isRevealed = state.phase === 'revealed' && state.lastResult !== null;

  // Mode chip
  if (state.isDemo) {
    el.inputModeChip.textContent = '🎲 เลขจำลอง (Demo)';
    el.inputModeChip.dataset.kind = 'demo';
  } else {
    el.inputModeChip.textContent = '🔒 โหมดกรอกเอง (ในเครื่อง)';
    el.inputModeChip.dataset.kind = 'custom';
  }

  // Slot hint & CTA
  if (state.phase === 'scanning') {
    el.slotHint.textContent = 'กำลังอ่านใจ…';
    el.slotHint.dataset.state = '';
  } else if (isRevealed) {
    el.slotHint.textContent = `ซ่อนหลักที่ ${state.lastResult.maskedPosition}`;
    el.slotHint.dataset.state = 'ready';
  } else if (filled === 12 && blanks.length === 1) {
    el.slotHint.textContent = `✨ พร้อมแล้ว! ซ่อนหลักที่ ${blanks[0] + 1}`;
    el.slotHint.dataset.state = 'ready';
  } else if (filled === 13) {
    el.slotHint.textContent = 'ครบ 13 หลักแล้ว — แตะซ่อน 1 ช่อง';
    el.slotHint.dataset.state = 'complete';
  } else {
    const need = Math.max(0, 12 - filled);
    el.slotHint.textContent = filled === 0 ? 'กรอกเลขอีก 12 หลัก' : `กรอกแล้ว ${filled}/12 หลัก (เหลืออีก ${need})`;
    el.slotHint.dataset.state = '';
  }

  el.predictBtn.disabled = !(state.phase === 'input' && blanks.length === 1);

  // Render slots
  for (let i = 0; i < ID_LENGTH; i++) {
    const btn = slotButtons[i];
    const unit = slotUnits[i];
    const val = state.slots[i];

    btn.classList.remove(
      'is-focused',
      'is-masked',
      'is-blind-spot',
      'is-revealed-exact',
      'is-revealed-ambiguous',
      'is-revealed-invalid'
    );
    unit.classList.remove('is-blind-label');

    const isMaskedResult = isRevealed && state.lastResult.maskedIndex === i;

    if (isMaskedResult) {
      const res = state.lastResult;
      if (res.status === 'exact') {
        btn.textContent = String(res.candidates[0]);
        btn.classList.add('is-revealed-exact');
        btn.setAttribute('aria-label', `หลักที่ ${i + 1} ทายได้ ${res.candidates[0]}`);
      } else if (res.status === 'ambiguous') {
        btn.textContent = res.candidates.join('/');
        btn.classList.add('is-revealed-ambiguous');
        btn.setAttribute('aria-label', `หลักที่ ${i + 1} เป็นไปได้ ${res.candidates.join(' หรือ ')}`);
      } else if (res.status === 'blind_spot') {
        btn.textContent = '0–9';
        btn.classList.add('is-blind-spot', 'is-revealed-ambiguous');
        unit.classList.add('is-blind-label');
        btn.setAttribute('aria-label', `หลักที่ 3 จุดบอดของสูตร`);
      } else {
        btn.textContent = '!';
        btn.classList.add('is-revealed-invalid');
        btn.setAttribute('aria-label', `หลักที่ ${i + 1} เลขไม่เข้าสูตร`);
      }
    } else if (val === null) {
      btn.textContent = '?';
      btn.classList.add('is-masked');
      btn.setAttribute('aria-label', `หลักที่ ${i + 1} เว้นว่าง`);
    } else {
      btn.textContent = state.hideDigits ? '•' : String(val);
      btn.setAttribute('aria-label', `หลักที่ ${i + 1} มีค่า ${state.hideDigits ? 'ซ่อนอยู่' : val}`);
    }

    if (state.phase === 'input' && i === state.focusedIndex) {
      btn.classList.add('is-focused');
    }
  }

  // Toggle panel visibility
  el.holoCard.classList.toggle('is-scanning', state.phase === 'scanning');
  el.actionRow.hidden = state.phase !== 'input';
  el.keypadWrap.hidden = state.phase !== 'input';
  el.boardHelper.hidden = state.phase === 'scanning';
  el.scanPanel.hidden = state.phase !== 'scanning';
  el.revealPanel.hidden = !isRevealed;

  if (state.phase === 'input') {
    if (filled === 13) {
      el.boardHelper.textContent = 'แตะเลือก 1 ช่องที่ต้องการซ่อนเพื่อให้ AI ทาย!';
    } else if (filled === 12 && blanks.length === 1) {
      el.boardHelper.innerHTML = 'กด <strong>🔮 ให้ AI ทาย!</strong> ได้เลย หรือแตะช่องอื่นเพื่อเปลี่ยนหลักที่ซ่อน';
    } else {
      el.boardHelper.innerHTML = 'แตะช่องไหนก็ได้เพื่อแก้ไข • กด <kbd>?</kbd> หรือปุ่ม <strong>เว้นว่าง</strong> เพื่อซ่อนหลักนั้น • วาง (Paste) เลข 12–13 หลักได้';
    }
  } else if (isRevealed) {
    el.boardHelper.innerHTML = 'แตะช่องอื่นบนกระดานเพื่อ <strong>สลับไปซ่อนหลักนั้น</strong> และให้ AI ทายต่อได้เลย!';
  }

  // Eye & Sound icon states
  el.eyeToggleBtn.classList.toggle('is-active', state.hideDigits);
  el.eyeToggleBtn.querySelector('.icon-eye-open').hidden = state.hideDigits;
  el.eyeToggleBtn.querySelector('.icon-eye-off').hidden = !state.hideDigits;

  el.soundToggleBtn.classList.toggle('is-active', audio.isMuted());
  el.soundToggleBtn.querySelector('.icon-sound-on').hidden = audio.isMuted();
  el.soundToggleBtn.querySelector('.icon-sound-off').hidden = !audio.isMuted();

  if (isRevealed) renderRevealPanel(state.lastResult);
}

function renderRevealPanel(res) {
  el.revealPanel.dataset.status = res.status;
  el.revealVisual.innerHTML = '';

  const showFeedback = res.status === 'exact' || res.status === 'ambiguous';
  el.feedbackRow.hidden = !showFeedback || state.feedback !== null;
  el.feedbackResponse.hidden = !state.feedback;
  el.swapMaskBtn.textContent =
    res.candidates.length === 1 ? '🔀 ลองซ่อนหลักอื่น' : '✏️ กลับไปแก้ตัวเลข';

  if (res.status === 'exact') {
    const posNote = res.isCheckDigitMasked ? ' (หลักตรวจสอบ)' : '';
    el.revealBadge.textContent = `✨ ล็อกเป้าหมายสำเร็จ • หลักที่ ${res.maskedPosition}${posNote}`;
    const orb = document.createElement('div');
    orb.className = 'big-digit-orb';
    orb.textContent = String(res.candidates[0]);
    el.revealVisual.appendChild(orb);
    el.revealTitle.textContent = `เลขที่หายไปคือ "${res.candidates[0]}" แน่นอน!`;
    el.revealDesc.textContent = 'AI คำนวณย้อนกลับจากเลขอีก 12 หลักแล้วได้คำตอบเดียวที่ตรงสูตรเป๊ะ 100%';
  } else if (res.status === 'ambiguous') {
    el.revealBadge.textContent = `🔮 ทายแคบเหลือ 2 ตัว จาก 10 ตัว! • หลักที่ ${res.maskedPosition}`;
    res.candidates.forEach((digit, idx) => {
      if (idx > 0) {
        const or = document.createElement('span');
        or.className = 'or-divider';
        or.textContent = 'หรือ';
        el.revealVisual.appendChild(or);
      }
      const orb = document.createElement('div');
      orb.className = 'big-digit-orb is-ambiguous';
      orb.textContent = String(digit);
      el.revealVisual.appendChild(orb);
    });
    el.revealTitle.textContent = `เป็นไปได้ 2 ตัว: ${res.candidates[0]} หรือ ${res.candidates[1]}`;
    el.revealDesc.textContent = 'เพราะเลขตรวจสอบ (หลักที่ 13) เป็นเลข 1 ซึ่งเกิดได้ทั้งจากเศษ 0 และเศษ 10 คณิตศาสตร์จึงตัดจาก 10 ตัวเหลือเพียง 2 ตัวนี้!';
  } else if (res.status === 'blind_spot') {
    el.revealBadge.textContent = '🎯 อีสเตอร์เอ็ก • หลักที่ 3';
    const grid = document.createElement('div');
    grid.className = 'blind-chip-grid';
    res.candidates.forEach((digit, idx) => {
      const chip = document.createElement('span');
      chip.className = 'blind-chip';
      chip.textContent = String(digit);
      chip.style.animationDelay = `${idx * 35}ms`;
      grid.appendChild(chip);
    });
    el.revealVisual.appendChild(grid);
    el.revealTitle.textContent = '🎯 คุณเจอจุดบอดของสูตรแล้ว!';
    el.revealDesc.textContent =
      'น้ำหนักของหลักที่ 3 คือ 11 ซึ่งหาร 11 ลงตัวพอดี (เศษ 0) สูตรเลยมองไม่เห็นเลขหลักนี้เลย — ตั้งแต่ 0 ถึง 9 ใส่ตัวไหนก็ผ่านหมด!';
  } else {
    el.revealBadge.textContent = '⚠️ ไม่พบคำตอบที่เข้าสูตร';
    const icon = document.createElement('div');
    icon.className = 'invalid-icon';
    icon.textContent = '🤔';
    el.revealVisual.appendChild(icon);
    el.revealTitle.textContent = 'เช็กเลขอีกทีนะครับ!';
    el.revealDesc.textContent =
      'ไม่มีเลข 0–9 ตัวไหนที่ทำให้ทั้ง 13 หลักสอดคล้องกับสูตรบัตรประชาชนไทยเลย อาจมีบางหลักพิมพ์ผิดหรือสลับตำแหน่งครับ';
  }

  if (state.feedback === 'hit') {
    el.feedbackResponse.textContent = '🤯 เย้! เวทมนตร์คณิตศาสตร์ทำงานได้เป๊ะ — กด "เปิดเผยความลับ (mod 11)" เพื่อดูว่าสูตรทำได้ยังไงกันครับ!';
  } else if (state.feedback === 'miss') {
    el.feedbackResponse.textContent =
      '😅 เอ๊ะ! ถ้าไม่ตรง อาจมีเลขหลักอื่นพิมพ์คลาดเคลื่อน หรือเป็นเลขที่ไม่ได้สร้างตามสูตรบัตรจริง ลองเช็กแต่ละหลักหรือกด "เปิดเผยความลับ" ดูสมการได้เลยครับ';
  }
}

/* -------------------------------------------------------------------------- */
/* Secret Modal (mod 11 Step-by-Step Breakdown)                               */
/* -------------------------------------------------------------------------- */
function openSecretModal() {
  const res = state.lastResult;
  if (!res) return;

  const container = el.secretDialogBody;
  container.innerHTML = '';

  // Top rule callout
  const callout = document.createElement('div');
  callout.className = 'formula-callout';
  if (res.status === 'blind_spot') {
    callout.classList.add('is-amber');
    callout.innerHTML =
      '<strong>ทำไมหลักที่ 3 ถึงเป็นจุดบอด?</strong><br>สูตรคูณหลักที่ 3 ด้วยน้ำหนัก <code>11</code> แต่เราสนใจแค่เศษจากการหารด้วย <code>11</code> เนื่องจาก <code>11 × เลขใดๆ</code> หาร 11 ลงตัวเสมอ เลขหลักที่ 3 จึงหายไปจากสมการทันที!';
  } else if (res.status === 'ambiguous') {
    callout.innerHTML =
      '<strong>ทำไมถึงเหลือ 2 คำตอบ?</strong><br>สูตรคำนวณหลักที่ 13 คือ <code>(11 - เศษ) mod 10</code> พอเศษเป็น <code>0</code> ได้ <code>11 mod 10 = 1</code> และพอเศษเป็น <code>10</code> ก็ได้ <code>1 mod 10 = 1</code> เหมือนกัน! เลยเกิด 2 กรณีที่เป็นไปได้';
  } else if (res.status === 'invalid') {
    callout.classList.add('is-coral');
    callout.innerHTML =
      '<strong>ไม่พบคำตอบ 0–9 ที่ทำให้สูตรเป็นจริง</strong><br>ลองเทียบเลขที่คุณกรอกกับสูตรด้านล่างครับ หากมีเพียง 1 หลักที่พิมพ์สลับหรือคลาดเคลื่อน สูตรจะไม่สามารถหาคำตอบที่ลงตัวได้';
  } else {
    callout.innerHTML =
      '<strong>กติกาเลขตรวจสอบ (Check Digit)</strong><br>นำหลักที่ 1–12 คูณน้ำหนัก <code>13, 12, 11, ..., 2</code> แล้วบวกกัน หาเศษจากการหารด้วย <code>11</code> จากนั้นนำ <code>(11 - เศษ) mod 10</code> จะต้องเท่ากับหลักที่ 13 เสมอ';
  }
  container.appendChild(callout);

  // Breakdown table (positions 1..13)
  const scrollWrap = document.createElement('div');
  scrollWrap.className = 'table-scroll';
  const table = document.createElement('table');
  table.className = 'breakdown-table';

  const makeRow = (label, cells) => {
    const tr = document.createElement('tr');
    const th = document.createElement('td');
    th.textContent = label;
    tr.appendChild(th);
    cells.forEach(({ text, cls }) => {
      const td = document.createElement('td');
      td.textContent = text;
      if (cls) td.className = cls;
      tr.appendChild(td);
    });
    return tr;
  };

  const colCls = (i) => {
    if (i !== res.maskedIndex) return '';
    return res.status === 'blind_spot' ? 'is-col-blind' : 'is-col-masked';
  };

  const tbody = document.createElement('tbody');
  tbody.appendChild(
    makeRow(
      'หลักที่',
      Array.from({ length: 13 }, (_, i) => ({ text: String(i + 1), cls: colCls(i) }))
    )
  );
  tbody.appendChild(
    makeRow(
      'ตัวเลข',
      Array.from({ length: 13 }, (_, i) => ({
        text: i === res.maskedIndex ? '?' : state.hideDigits ? '•' : String(state.slots[i]),
        cls: colCls(i),
      }))
    )
  );
  tbody.appendChild(
    makeRow(
      'น้ำหนัก',
      [
        ...WEIGHTS.map((w, i) => ({ text: String(w), cls: colCls(i) })),
        { text: 'Check', cls: colCls(12) },
      ]
    )
  );
  tbody.appendChild(
    makeRow(
      'ผลคูณ',
      [
        ...res.breakdown.map((b) => ({
          text: b.isMasked ? `?×${b.weight}` : state.hideDigits ? '••' : String(b.product),
          cls: colCls(b.index),
        })),
        {
          text: res.isCheckDigitMasked ? '?' : state.hideDigits ? '•' : String(res.checkDigit),
          cls: colCls(12),
        },
      ]
    )
  );

  table.appendChild(tbody);
  scrollWrap.appendChild(table);
  container.appendChild(scrollWrap);

  // Step-by-step arithmetic
  const stepList = document.createElement('div');
  stepList.className = 'step-list';

  let stepNo = 1;
  const addStep = (html) => {
    const card = document.createElement('div');
    card.className = 'step-card';
    card.innerHTML = `<span class="step-num">${stepNo++}</span>${html}`;
    stepList.appendChild(card);
  };

  if (res.isCheckDigitMasked) {
    addStep(
      `บวกผลคูณของหลักที่ 1–12 ได้ <code>${res.knownSum}</code> → หาร 11 เหลือเศษ <code>${res.knownSumMod11}</code>`
    );
    addStep(
      `คำนวณหลักที่ 13: <code>(11 - ${res.knownSumMod11}) mod 10 = ${11 - res.knownSumMod11} mod 10 = ${res.candidates[0]}</code>`
    );
  } else if (res.maskedIndex === BLIND_SPOT_INDEX) {
    addStep(
      `ผลรวมของหลักอื่นที่รู้ค่า = <code>${res.knownSum}</code> → หาร 11 เหลือเศษ <code>${res.knownSumMod11}</code>`
    );
    addStep(
      `เลขที่หลักที่ 13 คือ <code>${res.checkDigit}</code> ต้องการเศษ <code>${res.possibleRemainders.join(' หรือ ')}</code>`
    );
    if (res.status === 'blind_spot') {
      addStep(
        `เพราะหลักที่ 3 มีน้ำหนัก <code>11 ≡ 0 (mod 11)</code> จึงไม่เปลี่ยนเศษเลย — เลข <code>0, 1, 2, 3, 4, 5, 6, 7, 8, 9</code> ใช้ได้หมด!`
      );
    } else {
      addStep(
        `แม้หลักที่ 3 จะไม่เปลี่ยนเศษ แต่เศษ <code>${res.knownSumMod11}</code> ก็ยังไม่ตรงกับ <code>${res.possibleRemainders.join(' หรือ ')}</code> จึงมีเลขหลักอื่นพิมพ์ผิดครับ`
      );
    }
  } else {
    addStep(
      `ผลรวมผลคูณของ 11 หลักที่รู้ค่า = <code>${res.knownSum}</code> → หาร 11 เหลือเศษ <code>${res.knownSumMod11}</code>`
    );
    const remNote =
      res.possibleRemainders.length === 2
        ? `เศษ <code>0</code> หรือ <code>10</code> (เพราะทั้งคู่ให้ Check Digit = 1)`
        : `เศษ <code>${res.possibleRemainders[0]}</code>`;
    addStep(`หลักที่ 13 มีค่า <code>${res.checkDigit}</code> ดังนั้นผลรวมทั้งหมดเมื่อหาร 11 ต้องเหลือ ${remNote}`);

    res.derivation
      .filter((d) => d.kind === 'solve_congruence')
      .forEach((d) => {
        if (d.isValidDigit) {
          addStep(
            `กรณีเศษเป้าหมาย = <code>${d.targetRemainder}</code>: <code>? × ${d.weight} ≡ ${d.rhs} (mod 11)</code> → ได้ <code>? = ${d.valueMod11}</code> ✅`
          );
        } else {
          addStep(
            `กรณีเศษเป้าหมาย = <code>${d.targetRemainder}</code>: <code>? × ${d.weight} ≡ ${d.rhs} (mod 11)</code> → ได้ <code>${d.valueMod11}</code> ซึ่งไม่ใช่เลขหลักเดียว (0–9) ❌`
          );
        }
      });
  }

  container.appendChild(stepList);
  el.secretDialog.showModal();
}

/* -------------------------------------------------------------------------- */
/* Interactions                                                               */
/* -------------------------------------------------------------------------- */
function stopScanTimers() {
  clearTimeout(state.scanTimerId);
  clearInterval(state.scanIntervalId);
  state.scanTimerId = null;
  state.scanIntervalId = null;
  slotButtons.forEach((b) => b.classList.remove('is-scan-highlight'));
}

function returnToInput(focusIdx = state.focusedIndex) {
  stopScanTimers();
  state.phase = 'input';
  state.lastResult = null;
  state.feedback = null;
  state.focusedIndex = Math.max(0, Math.min(ID_LENGTH - 1, focusIdx));
  render();
}

function handleSlotClick(idx) {
  audio.unlock();
  if (state.phase === 'scanning') return;

  // If already revealed, tapping another slot swaps the masked position cleanly!
  if (state.phase === 'revealed') {
    const res = state.lastResult;
    if (res && idx !== res.maskedIndex && res.candidates.length === 1) {
      // Fill the just-revealed digit back in, and mask the newly tapped slot
      state.slots[res.maskedIndex] = res.candidates[0];
      state.slots[idx] = null;
      state.focusedIndex = idx;
      audio.playBlank();
      returnToInput(idx);
      resetIdleTimer();
      return;
    }
    returnToInput(idx);
    if (state.slots[idx] !== null && countFilled() === 13) {
      state.slots[idx] = null;
      audio.playBlank();
    } else {
      audio.playTap();
    }
    resetIdleTimer();
    return;
  }

  // In input phase: if all 13 digits are filled, tapping masks that digit directly
  if (countFilled() === 13) {
    state.slots[idx] = null;
    state.focusedIndex = idx;
    audio.playBlank();
    render();
    resetIdleTimer();
    return;
  }

  // Tapping the currently focused filled slot clears it to '?' for quick masking
  if (state.focusedIndex === idx && state.slots[idx] !== null) {
    state.slots[idx] = null;
    audio.playBlank();
  } else {
    state.focusedIndex = idx;
    audio.playTap();
  }
  render();
  resetIdleTimer();
}

function enterDigit(digit) {
  audio.unlock();
  if (state.phase !== 'input') {
    returnToInput(state.focusedIndex);
  }
  state.slots[state.focusedIndex] = digit;
  audio.playTap(digit);

  // Move focus to the next empty slot (or next index if nearly full)
  const blanks = getNullIndices();
  if (blanks.length > 0) {
    state.focusedIndex = findNextEmpty(state.focusedIndex);
  } else if (state.focusedIndex < ID_LENGTH - 1) {
    state.focusedIndex += 1;
  }

  render();
  resetIdleTimer();
}

function markFocusedBlank() {
  audio.unlock();
  if (state.phase !== 'input') {
    returnToInput(state.focusedIndex);
  }
  state.slots[state.focusedIndex] = null;
  audio.playBlank();
  if (state.focusedIndex < ID_LENGTH - 1) {
    state.focusedIndex += 1;
  }
  render();
  resetIdleTimer();
}

function handleBackspace() {
  audio.unlock();
  if (state.phase !== 'input') {
    returnToInput(state.focusedIndex);
  }
  if (state.slots[state.focusedIndex] !== null) {
    state.slots[state.focusedIndex] = null;
  } else if (state.focusedIndex > 0) {
    state.focusedIndex -= 1;
    state.slots[state.focusedIndex] = null;
  }
  audio.playDelete();
  render();
  resetIdleTimer();
}

function clearAll({ silent = false } = {}) {
  stopScanTimers();
  stopIdleTimers();
  state.slots = Array(ID_LENGTH).fill(null);
  state.focusedIndex = 0;
  state.isDemo = false;
  state.phase = 'input';
  state.lastResult = null;
  state.feedback = null;
  if (!silent) audio.playDelete();
  render();
}

function loadDemoId() {
  audio.unlock();
  stopScanTimers();
  stopIdleTimers();
  const { digits, maskedIndex } = generateDemoId();
  state.slots = digits.map((d, i) => (i === maskedIndex ? null : d));
  state.focusedIndex = maskedIndex;
  state.isDemo = true;
  state.phase = 'input';
  state.lastResult = null;
  state.feedback = null;
  audio.playShuffle();
  render();
}

function startPrediction() {
  audio.unlock();
  const blanks = getNullIndices();
  if (blanks.length !== 1) return;

  const result = solveMissingDigit(state.slots);
  state.lastResult = result;
  state.feedback = null;
  state.phase = 'scanning';
  render();

  if (reducedMotion) {
    finishPrediction(result);
    return;
  }

  const start = performance.now();
  let tick = 0;

  state.scanIntervalId = setInterval(() => {
    const elapsed = performance.now() - start;
    const progress = Math.min(1, elapsed / SCAN_DURATION_MS);
    el.scanProgressBar.style.width = `${Math.round(progress * 100)}%`;
    el.scanSpinnerDigit.textContent = String(Math.floor(Math.random() * 10));

    const msgIdx = Math.min(SCAN_MESSAGES.length - 1, Math.floor(progress * SCAN_MESSAGES.length));
    el.scanStatusText.textContent = SCAN_MESSAGES[msgIdx];

    slotButtons.forEach((b) => b.classList.remove('is-scan-highlight'));
    slotButtons[tick % ID_LENGTH].classList.add('is-scan-highlight');
    audio.playScanTick(tick);
    tick++;
  }, 85);

  state.scanTimerId = setTimeout(() => {
    finishPrediction(result);
  }, SCAN_DURATION_MS);
}

function finishPrediction(result) {
  stopScanTimers();
  state.phase = 'revealed';
  render();

  if (result.status === 'exact') {
    audio.playRevealExact();
    spawnSparks(['#34d399', '#38bdf8', '#818cf8']);
  } else if (result.status === 'ambiguous') {
    audio.playRevealAmbiguous();
  } else if (result.status === 'blind_spot') {
    audio.playRevealBlindSpot();
    spawnSparks(['#fbbf24', '#f59e0b', '#fb7185', '#fef3c7']);
  } else {
    audio.playRevealInvalid();
  }
}

function handlePaste(text) {
  const parsed = parsePastedInput(text);
  if (!parsed.ok) return;

  audio.unlock();
  stopScanTimers();
  state.slots = parsed.slots;
  state.isDemo = false;
  state.phase = 'input';
  state.lastResult = null;
  state.feedback = null;
  state.focusedIndex = parsed.maskedIndex >= 0 ? parsed.maskedIndex : 0;
  audio.playShuffle();
  render();
  resetIdleTimer();
}

/* -------------------------------------------------------------------------- */
/* Event bindings                                                             */
/* -------------------------------------------------------------------------- */
el.predictBtn.addEventListener('click', startPrediction);
el.demoBtn.addEventListener('click', loadDemoId);
el.clearBtn.addEventListener('click', () => clearAll());

el.eyeToggleBtn.addEventListener('click', () => {
  audio.unlock();
  state.hideDigits = !state.hideDigits;
  audio.playTap();
  render();
});

el.soundToggleBtn.addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  if (!audio.isMuted()) audio.playTap(5);
  render();
});

el.hitBtn.addEventListener('click', () => {
  audio.unlock();
  state.feedback = 'hit';
  audio.playCelebration();
  spawnSparks(['#34d399', '#38bdf8', '#fbbf24', '#ec4899']);
  render();
});

el.missBtn.addEventListener('click', () => {
  audio.unlock();
  state.feedback = 'miss';
  audio.playDelete();
  render();
});

el.openSecretBtn.addEventListener('click', () => {
  audio.unlock();
  audio.playTap(7);
  openSecretModal();
});

el.swapMaskBtn.addEventListener('click', () => {
  audio.unlock();
  const res = state.lastResult;
  if (res && res.candidates.length === 1) {
    state.slots[res.maskedIndex] = res.candidates[0];
    const nextIdx = (res.maskedIndex + 1) % ID_LENGTH;
    state.slots[nextIdx] = null;
    audio.playBlank();
    returnToInput(nextIdx);
  } else if (res) {
    audio.playTap();
    returnToInput(res.maskedIndex);
  } else {
    audio.playTap();
    returnToInput(0);
  }
  resetIdleTimer();
});

el.playAgainBtn.addEventListener('click', () => {
  clearAll();
});

el.idleKeepBtn.addEventListener('click', () => {
  audio.unlock();
  resetIdleTimer();
});

el.closeSecretBtn.addEventListener('click', () => el.secretDialog.close());
el.closeSecretFooterBtn.addEventListener('click', () => el.secretDialog.close());
el.secretDialog.addEventListener('click', (e) => {
  if (e.target === el.secretDialog) el.secretDialog.close();
});

el.keypadWrap.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const digit = btn.dataset.key;
  const action = btn.dataset.action;
  if (digit !== undefined) {
    enterDigit(Number(digit));
  } else if (action === 'blank') {
    markFocusedBlank();
  } else if (action === 'backspace') {
    handleBackspace();
  }
});

document.addEventListener('keydown', (e) => {
  if (el.secretDialog.open) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    enterDigit(Number(e.key));
  } else if (e.key === '?' || e.key === '_' || e.key === '*' || e.key.toLowerCase() === 'x') {
    e.preventDefault();
    markFocusedBlank();
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault();
    handleBackspace();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    state.focusedIndex = (state.focusedIndex - 1 + ID_LENGTH) % ID_LENGTH;
    render();
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    state.focusedIndex = (state.focusedIndex + 1) % ID_LENGTH;
    render();
  } else if (e.key === 'Enter' && state.phase === 'input' && getNullIndices().length === 1) {
    e.preventDefault();
    startPrediction();
  }
});

document.addEventListener('paste', (e) => {
  if (el.secretDialog.open) return;
  const text = e.clipboardData?.getData('text');
  if (text && parsePastedInput(text).ok) {
    e.preventDefault();
    handlePaste(text);
  }
});

// Init
buildBoard();
render();
