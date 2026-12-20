/**
 * Pure Thai National ID (13-digit) Check Digit & Missing-Digit Solver
 * Zero DOM dependencies — 100% client-side math.
 *
 * Checksum rule:
 *   S = sum_{i=0..11} d[i] * (13 - i)
 *   r = S mod 11   (r in 0..10)
 *   d[12] = (11 - r) mod 10
 *
 * Subtle mathematical consequences:
 *   - Position 3 (index 2) has weight 11 ≡ 0 (mod 11), so it never affects r -> Blind Spot (all 0..9 valid).
 *   - Check digit d[12] === 1 maps from BOTH r = 0 and r = 10 -> up to 2 valid digits.
 *   - Any inconsistent 12 digits yield 0 valid digits.
 */

export const ID_LENGTH = 13;
export const WEIGHTS = Object.freeze([13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
export const BLIND_SPOT_INDEX = 2; // 3rd digit (1-based position 3), weight 11 ≡ 0 (mod 11)

const DIGIT_MOD11_INVERSE = Object.freeze({
  13: 6, // 2 * 6 = 12 ≡ 1 (mod 11)
  12: 1, // 1 * 1 = 1
  11: 0, // Blind spot
  10: 10, // (-1) * (-1) = 1
  9: 5, // 9 * 5 = 45 ≡ 1
  8: 7, // 8 * 7 = 56 ≡ 1
  7: 8,
  6: 2,
  5: 9,
  4: 3,
  3: 4,
  2: 6,
});

function isSingleDigit(value) {
  return Number.isInteger(value) && value >= 0 && value <= 9;
}

function mod11(n) {
  return ((n % 11) + 11) % 11;
}

/**
 * Compute Thai ID check digit (position 13) from the first 12 digits.
 * @param {number[]} first12 Array of 12 integers in 0..9.
 * @returns {number} Check digit in 0..9.
 */
export function computeCheckDigit(first12) {
  if (!Array.isArray(first12) || first12.length !== 12 || !first12.every(isSingleDigit)) {
    throw new Error('Expected exactly 12 integer digits (0-9).');
  }
  const sum = first12.reduce((acc, d, i) => acc + d * WEIGHTS[i], 0);
  const remainder = sum % 11;
  return (11 - remainder) % 10;
}

/**
 * Validate a complete 13-digit Thai ID against the mod 11 checksum.
 * @param {number[]} digits Array of 13 integers in 0..9.
 * @returns {boolean}
 */
export function isValidThaiId(digits) {
  if (!Array.isArray(digits) || digits.length !== ID_LENGTH || !digits.every(isSingleDigit)) {
    return false;
  }
  return computeCheckDigit(digits.slice(0, 12)) === digits[12];
}

/**
 * Map a check digit (0..9) back to all possible remainders r = S mod 11 (0..10).
 * @param {number} checkDigit
 * @returns {number[]}
 */
export function remaindersForCheckDigit(checkDigit) {
  if (!isSingleDigit(checkDigit)) {
    throw new Error('Check digit must be an integer 0-9.');
  }
  if (checkDigit === 0) return [1];
  if (checkDigit === 1) return [0, 10];
  return [11 - checkDigit];
}

/**
 * Solve for the missing digit given 13 slots with exactly one null entry.
 * @param {Array<number|null>} slots Length-13 array of digits (0..9) or null.
 */
export function solveMissingDigit(slots) {
  if (!Array.isArray(slots) || slots.length !== ID_LENGTH) {
    throw new Error('Expected an array of 13 slots.');
  }

  const nullIndices = [];
  for (let i = 0; i < ID_LENGTH; i++) {
    const val = slots[i];
    if (val === null || val === undefined) {
      nullIndices.push(i);
    } else if (!isSingleDigit(val)) {
      throw new Error(`Invalid digit at position ${i + 1}.`);
    }
  }

  if (nullIndices.length !== 1) {
    throw new Error('Expected exactly 1 masked position.');
  }

  const maskedIndex = nullIndices[0];
  const maskedPosition = maskedIndex + 1;
  const isCheckDigitMasked = maskedIndex === 12;
  const weight = isCheckDigitMasked ? null : WEIGHTS[maskedIndex];
  const weightMod11 = weight === null ? null : weight % 11;

  // Build weighted breakdown for positions 1..12
  let knownSum = 0;
  const breakdown = WEIGHTS.map((w, i) => {
    const digit = slots[i] ?? null;
    const product = digit === null ? null : digit * w;
    if (product !== null) knownSum += product;
    return {
      position: i + 1,
      index: i,
      digit,
      weight: w,
      weightMod11: w % 11,
      product,
      isMasked: i === maskedIndex,
    };
  });

  const knownSumMod11 = mod11(knownSum);

  // Case 1: Check Digit (position 13) is missing — always exact.
  if (isCheckDigitMasked) {
    const remainder = knownSumMod11;
    const candidate = (11 - remainder) % 10;
    return {
      status: 'exact',
      maskedIndex,
      maskedPosition,
      isCheckDigitMasked: true,
      weight: null,
      weightMod11: null,
      candidates: [candidate],
      knownSum,
      knownSumMod11,
      checkDigit: null,
      possibleRemainders: [remainder],
      breakdown,
      derivation: [
        {
          kind: 'sum',
          sum: knownSum,
          remainder,
        },
        {
          kind: 'check_digit',
          remainder,
          diff: 11 - remainder,
          result: candidate,
        },
      ],
    };
  }

  const checkDigit = slots[12];
  const possibleRemainders = remaindersForCheckDigit(checkDigit);

  // Case 2: Position 3 (weight 11 ≡ 0 mod 11) — Blind Spot!
  if (maskedIndex === BLIND_SPOT_INDEX) {
    const matchesChecksum = possibleRemainders.includes(knownSumMod11);
    return {
      status: matchesChecksum ? 'blind_spot' : 'invalid',
      maskedIndex,
      maskedPosition,
      isCheckDigitMasked: false,
      weight,
      weightMod11: 0,
      candidates: matchesChecksum ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [],
      knownSum,
      knownSumMod11,
      checkDigit,
      possibleRemainders,
      breakdown,
      derivation: [
        {
          kind: 'blind_spot',
          weight,
          sum: knownSum,
          remainder: knownSumMod11,
          checkDigit,
          possibleRemainders,
          matchesChecksum,
        },
      ],
    };
  }

  // Case 3: Any other position 1..12 with non-zero weight mod 11
  const inv = DIGIT_MOD11_INVERSE[weight];
  const candidateSet = new Set();
  const attempts = possibleRemainders.map((targetR) => {
    const rhs = mod11(targetR - knownSumMod11);
    const valueMod11 = mod11(rhs * inv);
    const isValidDigit = valueMod11 >= 0 && valueMod11 <= 9;
    if (isValidDigit) candidateSet.add(valueMod11);
    return {
      targetRemainder: targetR,
      rhs,
      inverse: inv,
      valueMod11,
      isValidDigit,
    };
  });

  const candidates = [...candidateSet].sort((a, b) => a - b);
  let status = 'invalid';
  if (candidates.length === 1) status = 'exact';
  else if (candidates.length > 1) status = 'ambiguous';

  return {
    status,
    maskedIndex,
    maskedPosition,
    isCheckDigitMasked: false,
    weight,
    weightMod11,
    candidates,
    knownSum,
    knownSumMod11,
    checkDigit,
    possibleRemainders,
    breakdown,
    derivation: [
      {
        kind: 'known_sum',
        sum: knownSum,
        remainder: knownSumMod11,
      },
      {
        kind: 'target_remainder',
        checkDigit,
        possibleRemainders,
      },
      ...attempts.map((attempt) => ({
        kind: 'solve_congruence',
        maskedPosition,
        weight,
        weightMod11,
        ...attempt,
      })),
    ],
  };
}

/**
 * Generate a realistic valid 13-digit Demo Number and mask 1 solvable position
 * (skipping the Blind Spot position 3 by default so a 1-click demo surprises immediately).
 * @param {() => number} rng Optional PRNG returning [0, 1).
 */
export function generateDemoId(rng = Math.random) {
  const first12 = [1 + Math.floor(rng() * 8)]; // 1..8 like typical Thai ID prefixes
  for (let i = 1; i < 12; i++) {
    first12.push(Math.floor(rng() * 10));
  }
  const check = computeCheckDigit(first12);
  const digits = [...first12, check];

  // Pick uniformly from all solvable positions (exclude index 2 = Blind Spot)
  const solvableIndices = [];
  for (let i = 0; i < ID_LENGTH; i++) {
    if (i !== BLIND_SPOT_INDEX) solvableIndices.push(i);
  }
  const maskedIndex = solvableIndices[Math.floor(rng() * solvableIndices.length)];
  return { digits, maskedIndex };
}

/**
 * Parse pasted text into a 13-slot array.
 * Supports hyphens/spaces and placeholder marks (?, _, *, x, X) for the missing digit.
 * Also supports pasting 12 digits (leaves position 13 blank as Check Digit).
 * @param {string} rawText
 */
export function parsePastedInput(rawText) {
  const cleaned = String(rawText ?? '')
    .replace(/[\s\-–—.]/g, '')
    .trim();

  if (!cleaned) {
    return { ok: false, reason: 'empty' };
  }

  // Only allow digits and placeholder symbols
  if (!/^[0-9?_*xX]+$/.test(cleaned)) {
    return { ok: false, reason: 'invalid_chars' };
  }

  if (cleaned.length === 12 && /^[0-9]{12}$/.test(cleaned)) {
    return {
      ok: true,
      slots: [...cleaned.split('').map(Number), null],
      maskedIndex: 12,
    };
  }

  if (cleaned.length !== ID_LENGTH) {
    return { ok: false, reason: 'wrong_length', length: cleaned.length };
  }

  const slots = cleaned.split('').map((ch) => (ch >= '0' && ch <= '9' ? Number(ch) : null));
  const nulls = slots.filter((s) => s === null).length;
  if (nulls > 1) {
    return { ok: false, reason: 'too_many_blanks', blanks: nulls };
  }

  return {
    ok: true,
    slots,
    maskedIndex: slots.indexOf(null),
  };
}

/**
 * Format 13 slots into standard Thai ID grouping: X-XXXX-XXXXX-XX-X
 * @param {Array<number|null>} slots
 * @param {object} [options]
 * @param {boolean} [options.hideDigits] Replace known digits with bullet dots.
 */
export function formatIdSlots(slots, { hideDigits = false } = {}) {
  const chars = slots.map((v) => {
    if (v === null || v === undefined) return '?';
    return hideDigits ? '•' : String(v);
  });
  return `${chars[0]}-${chars.slice(1, 5).join('')}-${chars.slice(5, 10).join('')}-${chars.slice(10, 12).join('')}-${chars[12]}`;
}
