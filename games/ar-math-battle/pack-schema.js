/**
 * Question Pack JSON Schema Validator & Template Builder
 * Supports 2–4 choices per question, optional `data` chips, `imageUrl`, `explanation`.
 */
export const MAX_PACK_JSON_CHARS = 45000;

export function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^\.{0,2}\//.test(trimmed) && !trimmed.startsWith('//')) return true;
  return false;
}

export function validateQuestionPack(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['ไฟล์ JSON ต้องเป็น Object ที่มีฟิลด์ title และ questions'] };
  }

  const title = String(raw.title || '').trim();
  if (!title) errors.push('กรุณาระบุชื่อชุดโจทย์ (title)');

  const subject = String(raw.subject || 'ทั่วไป').trim();
  const gradeLevel = String(raw.gradeLevel || 'ทุกคน').trim();
  const timePerQuestion = Math.max(5, Math.min(120, Number(raw.timePerQuestion) || 15));
  const status = raw.status === 'hidden' ? 'hidden' : 'active';
  const id = String(raw.id || '').trim();

  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    errors.push('ต้องมีรายการคำถาม (questions) เป็น Array อย่างน้อย 1 ข้อ');
    return { ok: false, errors };
  }

  const questions = [];
  raw.questions.forEach((q, idx) => {
    const n = idx + 1;
    if (!q || typeof q !== 'object') {
      errors.push(`ข้อที่ ${n}: ต้องเป็น Object`);
      return;
    }

    const prompt = String(q.prompt || '').trim();
    if (!prompt) errors.push(`ข้อที่ ${n}: ขาดข้อความคำถาม (prompt)`);

    if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 4) {
      errors.push(`ข้อที่ ${n}: choices ต้องมี 2–4 ตัวเลือก`);
      return;
    }
    const choices = q.choices.map((c) => String(c ?? '').trim());
    if (choices.some((c) => !c)) {
      errors.push(`ข้อที่ ${n}: ห้ามมีตัวเลือกที่เป็นข้อความว่าง`);
    }

    const answerIndex = Number(q.answerIndex);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length) {
      errors.push(`ข้อที่ ${n}: answerIndex ต้องเป็นเลขจำนวนเต็ม 0 ถึง ${choices.length - 1}`);
    }

    const data = Array.isArray(q.data)
      ? q.data.slice(0, 12).map((d) => String(d).trim()).filter(Boolean)
      : [];

    const imageUrl = String(q.imageUrl || '').trim();
    if (imageUrl && !isSafeHttpUrl(imageUrl)) {
      errors.push(`ข้อที่ ${n}: imageUrl ต้องขึ้นต้นด้วย https:// หรือ http://`);
    }

    const out = { prompt, choices, answerIndex };
    if (data.length > 0) out.data = data;
    if (imageUrl) out.imageUrl = imageUrl;
    const explanation = String(q.explanation || '').trim();
    if (explanation) out.explanation = explanation;
    questions.push(out);
  });

  const serializedLen = JSON.stringify(questions).length;
  if (serializedLen > MAX_PACK_JSON_CHARS) {
    errors.push(
      `ขนาดข้อมูลคำถาม (${serializedLen.toLocaleString()} ตัวอักษร) เกินขีดจำกัด Google Sheets (${MAX_PACK_JSON_CHARS.toLocaleString()} ตัวอักษร) กรุณาแบ่งเป็นหลายชุด`
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: [],
    charLength: serializedLen,
    pack: {
      id,
      title,
      subject,
      gradeLevel,
      timePerQuestion,
      status,
      questionCount: questions.length,
      questions,
    },
  };
}

export function buildTemplatePack() {
  return {
    id: 'my-custom-pack',
    title: 'ตัวอย่างชุดโจทย์ (แก้ชื่อได้)',
    subject: 'คณิตศาสตร์ / วิทยาศาสตร์ / ภาษาอังกฤษ',
    gradeLevel: 'ม.1 - ม.3',
    timePerQuestion: 15,
    status: 'active',
    questions: [
      {
        prompt: 'จงหา ค่าเฉลี่ยเลขคณิต',
        data: [2, 4, 6, 8],
        choices: ['4', '5', '6'],
        answerIndex: 1,
        explanation: '(2 + 4 + 6 + 8) ÷ 4 = 5',
      },
      {
        prompt: 'ดาวเคราะห์ดวงใดอยู่ใกล้ดวงอาทิตย์ที่สุด?',
        choices: ['ดาวพุธ', 'ดาวศุกร์', 'ดาวอังคาร'],
        answerIndex: 0,
        explanation: 'ดาวพุธอยู่ใกล้ดวงอาทิตย์ที่สุดในระบบสุริยะ',
      },
      {
        prompt: 'AI ย่อมาจากคำว่าอะไร?',
        data: ['AI'],
        choices: ['Auto Index', 'Artificial Intelligence', 'Active Input'],
        answerIndex: 1,
        explanation: 'Artificial Intelligence แปลว่า ปัญญาประดิษฐ์',
      },
    ],
  };
}
