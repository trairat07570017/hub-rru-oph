/**
 * Markov Chain RPS Engine & Cryptographic Commitment (Sealed Prediction)
 * Pure ES module — zero DOM dependencies, runs 100% client-side.
 * Matches terminology in CONTEXT.md (Match, Round, Sealed Prediction,
 * Transition Matrix, AI Strategy, Memory Scope, Prediction Accuracy).
 */

export const MOVES = ['rock', 'paper', 'scissors'];

export const MOVE_META = {
  rock: {
    id: 'rock',
    label: 'ค้อน',
    emoji: '✊',
    beats: 'scissors',
    beatenBy: 'paper',
    key: '1',
  },
  paper: {
    id: 'paper',
    label: 'กระดาษ',
    emoji: '✋',
    beats: 'rock',
    beatenBy: 'scissors',
    key: '2',
  },
  scissors: {
    id: 'scissors',
    label: 'กรรไกร',
    emoji: '✌️',
    beats: 'paper',
    beatenBy: 'rock',
    key: '3',
  },
};

export const OUTCOMES = ['win', 'loss', 'tie'];
export const OUTCOME_LABEL = {
  win: 'ชนะ',
  loss: 'แพ้',
  tie: 'เสมอ',
};

const SHIFT_NAMES = {
  0: 'ออกซ้ำมือเดิม',
  1: 'เปลี่ยนเป็นมือที่ชนะมือเดิม',
  2: 'เปลี่ยนเป็นมือที่แพ้มือเดิม',
};

/**
 * Returns the move that beats the given move.
 */
export function counterMove(move) {
  return MOVE_META[move]?.beatenBy || 'rock';
}

/**
 * Returns cyclic shift from `from` to `to` in Z_3:
 * 0 = stay, 1 = +1 (rock->paper->scissors->rock), 2 = -1/mod3
 */
export function moveShift(from, to) {
  const i = MOVES.indexOf(from);
  const j = MOVES.indexOf(to);
  if (i === -1 || j === -1) return 0;
  return (j - i + 3) % 3;
}

export function applyShift(from, shift) {
  const i = MOVES.indexOf(from);
  if (i === -1) return MOVES[0];
  return MOVES[(i + ((shift % 3) + 3) % 3) % 3];
}

/**
 * Judges a round from the player's perspective.
 * @returns {'player' | 'ai' | 'tie'}
 */
export function judgeRound(playerMove, aiMove) {
  if (playerMove === aiMove) return 'tie';
  return MOVE_META[playerMove].beats === aiMove ? 'player' : 'ai';
}

function emptyCounts() {
  return { rock: 0, paper: 0, scissors: 0 };
}

/**
 * Creates a fresh memory structure storing raw transition counts across:
 * - order1: prevPlayerMove -> nextPlayerMove
 * - order2: "prev2|prev1" -> nextPlayerMove
 * - wsls: lastPlayerOutcome ('win'|'loss'|'tie') -> cyclic shift [0, 1, 2]
 */
export function createEmptyMemory() {
  const order1 = {};
  const order2 = {};
  for (const a of MOVES) {
    order1[a] = emptyCounts();
    for (const b of MOVES) {
      order2[`${a}|${b}`] = emptyCounts();
    }
  }
  const wsls = {
    win: [0, 0, 0],
    loss: [0, 0, 0],
    tie: [0, 0, 0],
  };
  return {
    version: 1,
    order1,
    order2,
    wsls,
    totalRounds: 0,
    totalTransitions: 0,
  };
}

function sanitizeCount(n) {
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/**
 * Validates and hydrates persisted Booth Memory from localStorage JSON.
 */
export function hydrateMemory(raw) {
  const mem = createEmptyMemory();
  if (!raw || typeof raw !== 'object') return mem;

  for (const a of MOVES) {
    const srcRow = raw.order1?.[a];
    if (srcRow && typeof srcRow === 'object') {
      for (const b of MOVES) {
        mem.order1[a][b] = sanitizeCount(srcRow[b]);
      }
    }
    for (const b of MOVES) {
      const key = `${a}|${b}`;
      const src2 = raw.order2?.[key];
      if (src2 && typeof src2 === 'object') {
        for (const c of MOVES) {
          mem.order2[key][c] = sanitizeCount(src2[c]);
        }
      }
    }
  }

  for (const outcome of OUTCOMES) {
    const arr = raw.wsls?.[outcome];
    if (Array.isArray(arr) && arr.length === 3) {
      mem.wsls[outcome] = [
        sanitizeCount(arr[0]),
        sanitizeCount(arr[1]),
        sanitizeCount(arr[2]),
      ];
    }
  }

  let computedTransitions = 0;
  for (const a of MOVES) {
    for (const b of MOVES) {
      computedTransitions += mem.order1[a][b];
    }
  }
  mem.totalTransitions = computedTransitions;
  mem.totalRounds = Math.max(sanitizeCount(raw.totalRounds), computedTransitions);
  return mem;
}

export function cloneMemory(mem) {
  return hydrateMemory(JSON.parse(JSON.stringify(mem)));
}

/**
 * Computes normalized distribution from a { rock, paper, scissors } count row.
 * When total === 0, returns uniform 1/3 with isUniform = true.
 */
export function countsToDistribution(counts) {
  const r = sanitizeCount(counts?.rock);
  const p = sanitizeCount(counts?.paper);
  const s = sanitizeCount(counts?.scissors);
  const total = r + p + s;
  if (total === 0) {
    return {
      counts: { rock: 0, paper: 0, scissors: 0 },
      probs: { rock: 1 / 3, paper: 1 / 3, scissors: 1 / 3 },
      total: 0,
      isUniform: true,
    };
  }
  return {
    counts: { rock: r, paper: p, scissors: s },
    probs: {
      rock: r / total,
      paper: p / total,
      scissors: s / total,
    },
    total,
    isUniform: false,
  };
}

/**
 * Picks the highest-probability move; breaks ties uniformly with `rng`.
 */
function pickMoveFromProbs(probs, rng = Math.random) {
  let maxVal = -1;
  let tied = [];
  for (const m of MOVES) {
    const v = probs[m];
    if (v > maxVal + 1e-9) {
      maxVal = v;
      tied = [m];
    } else if (Math.abs(v - maxVal) <= 1e-9) {
      tied.push(m);
    }
  }
  const idx = Math.min(tied.length - 1, Math.floor(rng() * tied.length));
  return {
    move: tied[idx],
    confidence: maxVal,
    isTie: tied.length > 1,
    tiedCount: tied.length,
  };
}

function predictWithOrder1(memory, lastMove, rng) {
  if (!lastMove || !memory.order1[lastMove]) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: { rock: 1 / 3, paper: 1 / 3, scissors: 1 / 3 },
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: 'ยังไม่มีตาที่แล้ว',
      reason: 'ข้อมูลยังไม่พอ • สุ่ม 1/3',
    };
  }

  const dist = countsToDistribution(memory.order1[lastMove]);
  if (dist.total === 0) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: dist.probs,
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: `หลังออก ${MOVE_META[lastMove].label}`,
      reason: `ยังไม่เคยเห็นสถิติหลังออก${MOVE_META[lastMove].label} • สุ่ม 1/3`,
    };
  }

  const picked = pickMoveFromProbs(dist.probs, rng);
  return {
    predicted: picked.move,
    confidence: picked.confidence,
    probs: dist.probs,
    total: dist.total,
    isUniform: picked.tiedCount === 3,
    hasData: true,
    contextLabel: `หลังออก ${MOVE_META[lastMove].emoji} ${MOVE_META[lastMove].label}`,
    reason:
      picked.tiedCount === 3
        ? `สถิติหลังออก${MOVE_META[lastMove].label}เท่ากันทุกมือ • สุ่ม 1/3`
        : picked.isTie
        ? `สถิติหลังออก${MOVE_META[lastMove].label}เสมอกัน ${picked.tiedCount} มือ • สุ่มระหว่างตัวนำ`
        : `หลังออก${MOVE_META[lastMove].label} คุณชอบออก${MOVE_META[picked.move].label} (${Math.round(picked.confidence * 100)}%)`,
  };
}

function predictWithOrder2(memory, prev2, prev1, rng) {
  if (!prev2 || !prev1) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: { rock: 1 / 3, paper: 1 / 3, scissors: 1 / 3 },
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: 'ต้องมีอย่างน้อย 2 ตา',
      reason: 'ข้อมูลยังไม่ครบ 2 ตา • สุ่ม 1/3',
    };
  }
  const key = `${prev2}|${prev1}`;
  const dist = countsToDistribution(memory.order2[key]);
  const label = `${MOVE_META[prev2].emoji}${MOVE_META[prev2].label} → ${MOVE_META[prev1].emoji}${MOVE_META[prev1].label}`;
  if (dist.total === 0) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: dist.probs,
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: label,
      reason: `ยังไม่เคยเห็นคู่ ${MOVE_META[prev2].label}→${MOVE_META[prev1].label} • สุ่ม 1/3`,
    };
  }

  const picked = pickMoveFromProbs(dist.probs, rng);
  return {
    predicted: picked.move,
    confidence: picked.confidence,
    probs: dist.probs,
    total: dist.total,
    isUniform: picked.tiedCount === 3,
    hasData: true,
    contextLabel: label,
    reason:
      picked.tiedCount === 3
        ? `สถิติคู่ ${MOVE_META[prev2].label}→${MOVE_META[prev1].label} เท่ากัน • สุ่ม 1/3`
        : `หลังคู่ ${MOVE_META[prev2].label}→${MOVE_META[prev1].label} คุณชอบออก${MOVE_META[picked.move].label} (${Math.round(picked.confidence * 100)}%)`,
  };
}

function predictWithWsls(memory, lastMove, lastOutcome, rng) {
  if (!lastMove || !lastOutcome || !memory.wsls[lastOutcome]) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: { rock: 1 / 3, paper: 1 / 3, scissors: 1 / 3 },
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: 'ยังไม่มีผลแพ้/ชนะตาที่แล้ว',
      reason: 'ข้อมูลยังไม่พอ • สุ่ม 1/3',
    };
  }

  const shiftCounts = memory.wsls[lastOutcome];
  const countsByMove = { rock: 0, paper: 0, scissors: 0 };
  for (let shift = 0; shift < 3; shift++) {
    const targetMove = applyShift(lastMove, shift);
    countsByMove[targetMove] = sanitizeCount(shiftCounts[shift]);
  }
  const dist = countsToDistribution(countsByMove);
  const outLabel = OUTCOME_LABEL[lastOutcome];

  if (dist.total === 0) {
    return {
      predicted: MOVES[Math.min(2, Math.floor(rng() * 3))],
      confidence: 1 / 3,
      probs: dist.probs,
      total: 0,
      isUniform: true,
      hasData: false,
      contextLabel: `หลังคุณ${outLabel}ตาที่แล้ว`,
      reason: `ยังไม่เห็นแนวโน้มหลังคุณ${outLabel} • สุ่ม 1/3`,
    };
  }

  const picked = pickMoveFromProbs(dist.probs, rng);
  const topShift = moveShift(lastMove, picked.move);
  return {
    predicted: picked.move,
    confidence: picked.confidence,
    probs: dist.probs,
    total: dist.total,
    isUniform: picked.tiedCount === 3,
    hasData: true,
    contextLabel: `หลังคุณ${outLabel} (${MOVE_META[lastMove].emoji})`,
    reason:
      picked.tiedCount === 3
        ? `หลังคุณ${outLabel} พฤติกรรมยังไม่ชัดเจน • สุ่ม 1/3`
        : `หลังคุณ${outLabel} คุณมัก${SHIFT_NAMES[topShift]} → ${MOVE_META[picked.move].label} (${Math.round(picked.confidence * 100)}%)`,
  };
}

export const PREDICTOR_META = {
  order1: { id: 'order1', label: 'Markov Order-1', short: 'Order-1' },
  order2: { id: 'order2', label: 'Markov Order-2', short: 'Order-2' },
  wsls: { id: 'wsls', label: 'จิตวิทยา Win-Stay/Lose-Shift', short: 'WSLS' },
};

/**
 * Cryptographic Commitment helpers (Web Crypto API — works in browser & Node 20+)
 */
export function createNonce(bytes = 8) {
  const arr = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatCommitmentPayload(predictedPlayerMove, aiMove, nonce, roundIndex) {
  return `R${roundIndex}|PRED:${predictedPlayerMove}|AI:${aiMove}|NONCE:${nonce}`;
}

export async function sha256Hex(text) {
  const encoded = new TextEncoder().encode(text);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createSealedPrediction(prediction, roundIndex) {
  const nonce = createNonce(8);
  const payload = formatCommitmentPayload(
    prediction.predictedPlayerMove,
    prediction.aiMove,
    nonce,
    roundIndex
  );
  const hash = await sha256Hex(payload);
  return {
    ...prediction,
    roundIndex,
    nonce,
    payload,
    hash,
    shortHash: hash.slice(0, 10).toUpperCase(),
    sealedAt: Date.now(),
  };
}

export async function verifySealedPrediction(sealed) {
  if (!sealed || !sealed.hash || !sealed.nonce) return false;
  const expectedPayload = formatCommitmentPayload(
    sealed.predictedPlayerMove,
    sealed.aiMove,
    sealed.nonce,
    sealed.roundIndex
  );
  if (expectedPayload !== sealed.payload) return false;
  const computed = await sha256Hex(expectedPayload);
  return computed === sealed.hash;
}

/**
 * Main stateful match engine.
 * Tracks Match history, online predictor scores (for Mind Reader Pro),
 * and updates the underlying Memory object (fresh or shared Booth Memory).
 */
export class MarkovRpsEngine {
  constructor({ strategy = 'order1', memory = null, targetRounds = 15 } = {}) {
    this.strategy = strategy === 'pro' ? 'pro' : 'order1';
    this.memory = memory ? memory : createEmptyMemory();
    this.targetRounds = Number.isFinite(targetRounds) ? targetRounds : 15; // 0 = endless
    this.resetMatchState();
  }

  resetMatchState() {
    this.history = [];
    this.predictorScores = {
      order1: 0,
      order2: 0,
      wsls: 0,
    };
    this.predictorHits = {
      order1: 0,
      order2: 0,
      wsls: 0,
    };
    this.predictorTrials = {
      order1: 0,
      order2: 0,
      wsls: 0,
    };
    this.lastActiveSource = 'order1';
  }

  getLastMoves() {
    const n = this.history.length;
    return {
      prev1: n >= 1 ? this.history[n - 1].playerMove : null,
      prev2: n >= 2 ? this.history[n - 2].playerMove : null,
      lastOutcome: n >= 1 ? this.history[n - 1].playerOutcome : null,
    };
  }

  isMatchComplete() {
    return this.targetRounds > 0 && this.history.length >= this.targetRounds;
  }

  /**
   * Computes the AI's next prediction BEFORE the player throws.
   * Includes full candidate predictions from each sub-model so `recordRound`
   * can score all predictors fairly without leakage.
   */
  predictNext(rng = Math.random) {
    const { prev1, prev2, lastOutcome } = this.getLastMoves();
    const candidates = {
      order1: predictWithOrder1(this.memory, prev1, rng),
      order2: predictWithOrder2(this.memory, prev2, prev1, rng),
      wsls: predictWithWsls(this.memory, prev1, lastOutcome, rng),
    };

    let chosenSource = 'order1';

    if (this.strategy === 'pro') {
      // Among predictors that actually have data, pick highest exponentially-weighted score.
      // Tie-break preference: order2 (specific) > wsls (behavioral) > order1 (broad).
      const priority = ['order2', 'wsls', 'order1'];
      const withData = priority.filter((id) => candidates[id].hasData && !candidates[id].isUniform);
      if (withData.length > 0) {
        chosenSource = withData.reduce((best, id) => {
          const scoreBest = this.predictorScores[best] + candidates[best].confidence * 0.15;
          const scoreCurr = this.predictorScores[id] + candidates[id].confidence * 0.15;
          return scoreCurr > scoreBest ? id : best;
        }, withData[0]);
      } else {
        const anyData = priority.filter((id) => candidates[id].hasData);
        chosenSource = anyData[0] || 'order1';
      }
    }

    const chosen = candidates[chosenSource];
    this.lastActiveSource = chosenSource;

    return {
      strategy: this.strategy,
      source: chosenSource,
      sourceLabel: PREDICTOR_META[chosenSource].label,
      predictedPlayerMove: chosen.predicted,
      aiMove: counterMove(chosen.predicted),
      confidence: chosen.confidence,
      probs: chosen.probs,
      sampleCount: chosen.total,
      isUniform: chosen.isUniform,
      hasData: chosen.hasData,
      contextLabel: chosen.contextLabel,
      reason: chosen.reason,
      candidates,
      predictorScores: { ...this.predictorScores },
      predictorStats: {
        order1: { hits: this.predictorHits.order1, trials: this.predictorTrials.order1, score: this.predictorScores.order1 },
        order2: { hits: this.predictorHits.order2, trials: this.predictorTrials.order2, score: this.predictorScores.order2 },
        wsls: { hits: this.predictorHits.wsls, trials: this.predictorTrials.wsls, score: this.predictorScores.wsls },
      },
    };
  }

  /**
   * Resolves a round, updates predictor scores FIRST (no leakage),
   * then updates transition memory and match history.
   */
  recordRound(playerMove, sealedPrediction) {
    if (!MOVES.includes(playerMove)) {
      throw new Error(`Invalid player move: ${playerMove}`);
    }
    const { prev1, prev2, lastOutcome } = this.getLastMoves();
    const winner = judgeRound(playerMove, sealedPrediction.aiMove);
    const playerOutcome = winner === 'player' ? 'win' : winner === 'ai' ? 'loss' : 'tie';
    const aiPredictedCorrectly = sealedPrediction.predictedPlayerMove === playerMove;

    // 1. Score each sub-predictor that had usable data BEFORE updating memory
    const decay = 0.85;
    for (const id of ['order1', 'order2', 'wsls']) {
      const cand = sealedPrediction.candidates?.[id];
      if (!cand) continue;
      if (cand.hasData && !cand.isUniform) {
        this.predictorTrials[id] += 1;
        const hit = cand.predicted === playerMove ? 1 : 0;
        this.predictorHits[id] += hit;
        this.predictorScores[id] = this.predictorScores[id] * decay + (hit ? 1 : -0.2);
      }
    }

    // 2. Update transition memory (raw counts)
    this.memory.totalRounds += 1;
    if (prev1) {
      this.memory.order1[prev1][playerMove] += 1;
      this.memory.totalTransitions += 1;
    }
    if (prev2 && prev1) {
      this.memory.order2[`${prev2}|${prev1}`][playerMove] += 1;
    }
    if (prev1 && lastOutcome) {
      const shift = moveShift(prev1, playerMove);
      this.memory.wsls[lastOutcome][shift] += 1;
    }

    const roundEntry = {
      roundIndex: this.history.length + 1,
      playerMove,
      aiMove: sealedPrediction.aiMove,
      predictedPlayerMove: sealedPrediction.predictedPlayerMove,
      winner,
      playerOutcome,
      aiPredictedCorrectly,
      confidence: sealedPrediction.confidence,
      source: sealedPrediction.source,
      sourceLabel: sealedPrediction.sourceLabel,
      reason: sealedPrediction.reason,
      isUniform: sealedPrediction.isUniform,
      sealed: sealedPrediction,
    };

    this.history.push(roundEntry);
    return roundEntry;
  }

  /**
   * Returns 3x3 Order-1 Transition Matrix for X-Ray Brain visualization.
   */
  getTransitionMatrix() {
    const { prev1 } = this.getLastMoves();
    return MOVES.map((fromMove) => {
      const dist = countsToDistribution(this.memory.order1[fromMove]);
      return {
        from: fromMove,
        isActiveRow: prev1 === fromMove,
        total: dist.total,
        isUniform: dist.isUniform,
        cells: MOVES.map((toMove) => ({
          to: toMove,
          count: dist.counts[toMove],
          prob: dist.probs[toMove],
          pct: Math.round(dist.probs[toMove] * 100),
        })),
      };
    });
  }

  /**
   * Returns cumulative match statistics, separating Prediction Accuracy from Win/Loss/Tie.
   */
  getStats() {
    let playerWins = 0;
    let aiWins = 0;
    let ties = 0;
    let predictionHits = 0;
    const accuracySeries = [];

    for (let i = 0; i < this.history.length; i++) {
      const r = this.history[i];
      if (r.winner === 'player') playerWins += 1;
      else if (r.winner === 'ai') aiWins += 1;
      else ties += 1;
      if (r.aiPredictedCorrectly) predictionHits += 1;
      accuracySeries.push({
        round: i + 1,
        accuracy: Math.round((predictionHits / (i + 1)) * 1000) / 10,
        hit: r.aiPredictedCorrectly,
      });
    }

    const rounds = this.history.length;
    const predictionAccuracy = rounds > 0 ? Math.round((predictionHits / rounds) * 1000) / 10 : 0;
    const matchWinner =
      playerWins > aiWins ? 'player' : aiWins > playerWins ? 'ai' : 'tie';

    return {
      rounds,
      targetRounds: this.targetRounds,
      playerWins,
      aiWins,
      ties,
      predictionHits,
      predictionAccuracy,
      baselineAccuracy: 33.3,
      accuracyDelta: Math.round((predictionAccuracy - 33.3) * 10) / 10,
      matchWinner,
      accuracySeries,
      memoryTotalRounds: this.memory.totalRounds,
      memoryTotalTransitions: this.memory.totalTransitions,
    };
  }

  /**
   * Generates a Thai insight summary explaining what patterns the AI spotted.
   */
  getInsightSummary() {
    const stats = this.getStats();
    let strongestHabit = null;

    for (const from of MOVES) {
      const dist = countsToDistribution(this.memory.order1[from]);
      if (dist.total < 2) continue;
      for (const to of MOVES) {
        const prob = dist.probs[to];
        if (!strongestHabit || prob > strongestHabit.prob || (prob === strongestHabit.prob && dist.total > strongestHabit.total)) {
          strongestHabit = {
            from,
            to,
            count: dist.counts[to],
            total: dist.total,
            prob,
            pct: Math.round(prob * 100),
          };
        }
      }
    }

    let strongestWsls = null;
    for (const outcome of OUTCOMES) {
      const arr = this.memory.wsls[outcome];
      const total = arr[0] + arr[1] + arr[2];
      if (total < 2) continue;
      for (let shift = 0; shift < 3; shift++) {
        const prob = arr[shift] / total;
        if (!strongestWsls || prob > strongestWsls.prob || (prob === strongestWsls.prob && total > strongestWsls.total)) {
          strongestWsls = {
            outcome,
            outcomeLabel: OUTCOME_LABEL[outcome],
            shift,
            shiftLabel: SHIFT_NAMES[shift],
            count: arr[shift],
            total,
            prob,
            pct: Math.round(prob * 100),
          };
        }
      }
    }

    let verdict;
    if (stats.rounds < 4) {
      verdict = 'ลองเล่นให้มากขึ้นอีกหน่อยเพื่อให้ตาราง Markov Chain เก็บสถิติได้ชัดขึ้น';
    } else if (stats.predictionAccuracy >= 50) {
      verdict = `AI อ่านใจคุณได้แม่นมาก! ทายถูก ${stats.predictionAccuracy}% สูงกว่าการเดาสุ่ม (33.3%) ถึง +${stats.accuracyDelta}%`;
    } else if (stats.predictionAccuracy > 35) {
      verdict = `AI เริ่มจับจังหวะคุณได้บ้างแล้ว ทายถูก ${stats.predictionAccuracy}% (เหนือกว่าการเดาสุ่ม 33.3%)`;
    } else {
      verdict = `คุณออกมือได้คาดเดายากมาก! AI ทายถูกแค่ ${stats.predictionAccuracy}% ใกล้เคียงหรือต่ำกว่าการเดาสุ่ม (33.3%)`;
    }

    return {
      verdict,
      strongestHabit,
      strongestWsls,
      predictorStats: {
        order1: { ...PREDICTOR_META.order1, hits: this.predictorHits.order1, trials: this.predictorTrials.order1, score: this.predictorScores.order1 },
        order2: { ...PREDICTOR_META.order2, hits: this.predictorHits.order2, trials: this.predictorTrials.order2, score: this.predictorScores.order2 },
        wsls: { ...PREDICTOR_META.wsls, hits: this.predictorHits.wsls, trials: this.predictorTrials.wsls, score: this.predictorScores.wsls },
      },
    };
  }
}
