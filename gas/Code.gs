/**
 * Open House • AI Game Hub — Google Apps Script Backend
 * ----------------------------------------------------
 * วิธีตั้งค่า:
 * 1. สร้าง Google Sheets ใหม่ → Extensions → Apps Script
 * 2. วางโค้ดไฟล์นี้ลงใน Code.gs แล้วกด Save
 * 3. เลือกฟังก์ชัน setupSheets แล้วกด Run ครั้งแรก (อนุญาตสิทธิ์)
 *    - ระบบจะสร้างแท็บ Games, Settings และ Admin
 *    - เปิดแท็บ "Admin" ใน Google Sheets แล้วกรอกรหัสผ่านของคุณในช่อง value ของแถว ADMIN_PASSWORD
 *    - รหัสผ่านถูกอ่านจากชีทเท่านั้น ไม่มีรหัสผ่านอยู่ในโค้ด
 * 4. กด Deploy → New deployment → Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. คัดลอก Web app URL ไปวางในไฟล์ config.js ที่ตัวแปร GAS_WEB_APP_URL
 */

const SHEET_GAMES = 'Games';
const SHEET_SETTINGS = 'Settings';
const SHEET_ADMIN = 'Admin';

const GAME_HEADERS = [
  'id',
  'title',
  'url',
  'description',
  'coverUrl',
  'icon',
  'categories',
  'gradeLevel',
  'status',
  'featured',
  'order',
  'updatedAt',
];

const SETTINGS_HEADERS = ['key', 'value', 'updatedAt'];
const ADMIN_HEADERS = ['key', 'value', 'note'];

const VALID_STATUSES = ['active', 'coming_soon', 'hidden'];
const TOKEN_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const DEFAULT_SETTINGS = {
  siteTitle: 'Open House • AI Game Hub',
  subtitle: 'ศูนย์รวมเกมและสื่อการเรียนรู้ยุค AI — เลือกเล่นได้ทั้งหน้าบูธและสแกนผ่านมือถือ',
  eventDate: 'งานเปิดบ้านวิชาการ • 2569',
  schoolName: 'กลุ่มสาระฯ และชมรมนวัตกรรม AI',
  badgeText: 'AI OPEN HOUSE',
  logoUrl: '',
  footerText: 'สร้างสรรค์สื่อการเรียนรู้เพื่ออนาคต • Open House AI Game Hub',
};

const SEED_GAMES = [
  {
    id: 'ar-math-motion',
    title: 'AR Math Battle เปิดกล้อง 2 คน',
    url: './games/ar-math-battle/',
    description: 'เกมคณิตศาสตร์จับความเคลื่อนไหวผ่านเว็บแคม ยืนแข่งกัน 2 คนซ้าย-ขวา เอื้อมมือแตะคำตอบเพื่อยิงพลังใส่คู่ต่อสู้',
    coverUrl: '',
    icon: '🎥',
    categories: 'AR เปิดกล้อง, คณิตศาสตร์, เล่น 2 คน',
    gradeLevel: 'ป.4 - ม.2',
    status: 'coming_soon',
    featured: true,
    order: 1,
  },
  {
    id: 'ai-prompt-quest',
    title: 'AI Prompt Quest ภารกิจสั่งงานเอไอ',
    url: './games/ai-prompt-quest/',
    description: 'ฝึกคิดและเขียนคำสั่ง (Prompt) ให้ AI ทำงานได้ตรงโจทย์ แข่งเก็บคะแนนความแม่นยำภายในเวลาที่กำหนด',
    coverUrl: '',
    icon: '✨',
    categories: 'AI, ตรรกะ, เล่นคนเดียว',
    gradeLevel: 'ม.1 - ม.6',
    status: 'coming_soon',
    featured: true,
    order: 2,
  },
  {
    id: 'math-quiz-arena',
    title: 'คลังเกมคณิตคิดไว (ตัวอย่างลิงก์ภายนอก)',
    url: 'https://wordwall.net/th',
    description: 'ตัวอย่าง External Game ที่เชื่อมต่อไปยังแพลตฟอร์มสื่อการสอนภายนอก สามารถแก้ URL และข้อมูลได้จากหน้าแอดมิน',
    coverUrl: '',
    icon: '🧮',
    categories: 'คณิตศาสตร์, มือถือ',
    gradeLevel: 'ทุกคน',
    status: 'active',
    featured: false,
    order: 3,
  },
  {
    id: 'ai-image-detect',
    title: 'AI vs Human ทายภาพจริงหรือเอไอสร้าง',
    url: './games/ai-vs-human/',
    description: 'ทดสอบสายตาแยกแยะภาพถ่ายจริงกับภาพที่สร้างจาก Generative AI พร้อมเกร็ดความรู้การรู้เท่าทันสื่อดิจิทัล',
    coverUrl: '',
    icon: '🤖',
    categories: 'AI, มือถือ, ช่วยกันเป็นทีม',
    gradeLevel: 'ทุกคน',
    status: 'coming_soon',
    featured: false,
    order: 4,
  },
];

/**
 * รันครั้งเดียวเพื่อสร้างแท็บ Games / Settings + ข้อมูลตัวอย่าง + Secret Properties
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const now = new Date().toISOString();

  // 1. Games sheet
  let gamesSheet = ss.getSheetByName(SHEET_GAMES);
  if (!gamesSheet) {
    gamesSheet = ss.insertSheet(SHEET_GAMES);
  }
  if (gamesSheet.getLastRow() === 0) {
    gamesSheet.getRange(1, 1, 1, GAME_HEADERS.length).setValues([GAME_HEADERS]);
    gamesSheet.setFrozenRows(1);
    const headerRange = gamesSheet.getRange(1, 1, 1, GAME_HEADERS.length);
    headerRange.setFontWeight('bold').setBackground('#0f172a').setFontColor('#38bdf8');

    const seedRows = SEED_GAMES.map((g) => [
      g.id,
      g.title,
      g.url,
      g.description,
      g.coverUrl,
      g.icon,
      g.categories,
      g.gradeLevel,
      g.status,
      g.featured,
      g.order,
      now,
    ]);
    gamesSheet.getRange(2, 1, seedRows.length, GAME_HEADERS.length).setValues(seedRows);
    gamesSheet.autoResizeColumns(1, GAME_HEADERS.length);
  }

  // 2. Settings sheet
  let settingsSheet = ss.getSheetByName(SHEET_SETTINGS);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SHEET_SETTINGS);
  }
  if (settingsSheet.getLastRow() === 0) {
    settingsSheet.getRange(1, 1, 1, SETTINGS_HEADERS.length).setValues([SETTINGS_HEADERS]);
    settingsSheet.setFrozenRows(1);
    const headerRange = settingsSheet.getRange(1, 1, 1, SETTINGS_HEADERS.length);
    headerRange.setFontWeight('bold').setBackground('#0f172a').setFontColor('#a78bfa');

    const settingRows = Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [key, value, now]);
    settingsSheet.getRange(2, 1, settingRows.length, SETTINGS_HEADERS.length).setValues(settingRows);
    settingsSheet.autoResizeColumns(1, SETTINGS_HEADERS.length);
  }

  // 3. Admin sheet (เก็บรหัสผ่านแอดมินไว้ในชีทเท่านั้น ไม่เก็บในโค้ด)
  let adminSheet = ss.getSheetByName(SHEET_ADMIN);
  if (!adminSheet) {
    adminSheet = ss.insertSheet(SHEET_ADMIN);
  }
  if (adminSheet.getLastRow() === 0) {
    adminSheet.getRange(1, 1, 1, ADMIN_HEADERS.length).setValues([ADMIN_HEADERS]);
    adminSheet.setFrozenRows(1);
    const headerRange = adminSheet.getRange(1, 1, 1, ADMIN_HEADERS.length);
    headerRange.setFontWeight('bold').setBackground('#0f172a').setFontColor('#f87171');
    adminSheet.getRange(2, 1, 1, ADMIN_HEADERS.length).setValues([[
      'ADMIN_PASSWORD',
      '',
      'กรอกรหัสผ่านแอดมินในช่อง B2 (ห้ามแชร์ไฟล์ Google Sheets นี้เป็นสาธารณะ)',
    ]]);
    adminSheet.autoResizeColumns(1, ADMIN_HEADERS.length);
  }

  // 4. Runtime HMAC secret (ไม่มีรหัสผ่านแอดมินในโค้ดหรือ Script Properties)
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) {
    props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  props.deleteProperty('ADMIN_PASSWORD');

  Logger.log('setupSheets เสร็จสมบูรณ์! กรุณากรอก ADMIN_PASSWORD ในแท็บ "Admin" (ช่อง B2) ของ Google Sheets');
}

/**
 * HTTP GET handler
 * - ?action=public (default): ข้อมูลเกมที่แสดงให้ Visitor + settings
 * - ?action=health: เช็กสถานะ API
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'public';

    if (action === 'health') {
      const hasPassword = Boolean(readAdminPassword());
      return jsonResponse({
        ok: true,
        service: 'Open House AI Game Hub',
        version: '1.1.0',
        configured: hasPassword,
        serverTime: new Date().toISOString(),
      });
    }

    const games = readAllGames().filter((g) => g.status !== 'hidden');
    const settings = readSettings();

    return jsonResponse({
      ok: true,
      games,
      settings,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || 'เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์' });
  }
}

/**
 * HTTP POST handler
 * รับ JSON body ผ่าน Content-Type: text/plain เพื่อเลี่ยง CORS preflight
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'ไม่มีข้อมูลส่งเข้ามา' });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = String(payload.action || '').trim();

    if (action === 'login') {
      return handleLogin(payload.password);
    }

    // All actions below require valid admin session token
    verifyToken(payload.token);

    if (action === 'admin_list') {
      return jsonResponse({
        ok: true,
        games: readAllGames(),
        settings: readSettings(),
        serverTime: new Date().toISOString(),
      });
    }

    hasLock = lock.tryLock(10000);
    if (!hasLock) {
      return jsonResponse({ ok: false, error: 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง' });
    }

    if (action === 'save_game') {
      const saved = handleSaveGame(payload.game);
      return jsonResponse({
        ok: true,
        game: saved,
        games: readAllGames(),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'delete_game') {
      handleDeleteGame(payload.id);
      return jsonResponse({
        ok: true,
        games: readAllGames(),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'reorder_games') {
      handleReorderGames(payload.orderedIds);
      return jsonResponse({
        ok: true,
        games: readAllGames(),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'save_settings') {
      const settings = handleSaveSettings(payload.settings);
      return jsonResponse({
        ok: true,
        settings,
        serverTime: new Date().toISOString(),
      });
    }

    return jsonResponse({ ok: false, error: 'ไม่รู้จักคำสั่ง: ' + action });
  } catch (err) {
    const code = err.code || (err.message === 'UNAUTHORIZED' ? 'UNAUTHORIZED' : 'SERVER_ERROR');
    const message = code === 'UNAUTHORIZED' ? 'เซสชันหมดอายุหรือรหัสไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' : (err.message || 'เกิดข้อผิดพลาด');
    return jsonResponse({ ok: false, code, error: message });
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Auth helpers                                                               */
/* -------------------------------------------------------------------------- */

function readAdminPassword() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ADMIN);
  if (!sheet) return '';
  const values = sheet.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    const key = String(values[r][0] || '').trim();
    if (key === 'ADMIN_PASSWORD') {
      return String(values[r][1] !== undefined && values[r][1] !== null ? values[r][1] : '').trim();
    }
  }
  return '';
}

function handleLogin(inputPassword) {
  const expected = readAdminPassword();
  if (!expected) {
    return jsonResponse({
      ok: false,
      error: 'ยังไม่ได้ตั้งค่า ADMIN_PASSWORD ในแท็บ "Admin" (ช่อง B2) ของ Google Sheets',
    });
  }

  const candidate = String(inputPassword || '');
  if (!constantTimeEquals(candidate, expected)) {
    Utilities.sleep(450); // slow down brute force attempts
    return jsonResponse({ ok: false, code: 'INVALID_PASSWORD', error: 'รหัสผ่านแอดมินไม่ถูกต้อง' });
  }

  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const token = signToken({ role: 'admin', exp: expiresAt });
  return jsonResponse({
    ok: true,
    token,
    expiresAt: new Date(expiresAt).toISOString(),
  });
}

function getTokenSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('TOKEN_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', secret);
  }
  return secret;
}

function signToken(payloadObj) {
  const payloadB64 = toBase64Url(JSON.stringify(payloadObj));
  const sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getTokenSecret());
  const sigB64 = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
  return payloadB64 + '.' + sigB64;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('UNAUTHORIZED');
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('UNAUTHORIZED');
  }
  const [payloadB64, sigB64] = parts;
  const expectedBytes = Utilities.computeHmacSha256Signature(payloadB64, getTokenSecret());
  const expectedSig = Utilities.base64EncodeWebSafe(expectedBytes).replace(/=+$/, '');
  if (!constantTimeEquals(sigB64, expectedSig)) {
    throw new Error('UNAUTHORIZED');
  }
  const payloadJson = Utilities.newBlob(fromBase64Url(payloadB64)).getDataAsString('UTF-8');
  const payload = JSON.parse(payloadJson);
  if (!payload || payload.role !== 'admin' || Number(payload.exp) < Date.now()) {
    throw new Error('UNAUTHORIZED');
  }
  return payload;
}

function constantTimeEquals(a, b) {
  const strA = String(a);
  const strB = String(b);
  const len = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < len; i++) {
    diff |= (strA.charCodeAt(i) || 0) ^ (strB.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function toBase64Url(str) {
  return Utilities.base64EncodeWebSafe(Utilities.newBlob(str, 'text/plain').getBytes()).replace(/=+$/, '');
}

function fromBase64Url(b64) {
  let padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4) padded += '=';
  return Utilities.base64Decode(padded);
}

/* -------------------------------------------------------------------------- */
/* Sheet read / write helpers                                                 */
/* -------------------------------------------------------------------------- */

function getSheetOrThrow(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) {
    throw new Error('ไม่พบแท็บ "' + name + '" กรุณารันฟังก์ชัน setupSheets() ก่อนใช้งาน');
  }
  return sheet;
}

function readAllGames() {
  const sheet = getSheetOrThrow(SHEET_GAMES);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];

  const headers = values[0].map((h) => String(h).trim());
  const rows = [];

  for (let r = 1; r < values.length; r++) {
    const raw = values[r];
    if (raw.every((cell) => cell === '' || cell === null)) continue;

    const item = {};
    headers.forEach((key, idx) => {
      item[key] = raw[idx];
    });

    const categoriesArr = String(item.categories || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const status = VALID_STATUSES.includes(String(item.status).trim())
      ? String(item.status).trim()
      : 'active';

    rows.push({
      id: String(item.id || '').trim(),
      title: String(item.title || '').trim(),
      url: String(item.url || '').trim(),
      description: String(item.description || '').trim(),
      coverUrl: String(item.coverUrl || '').trim(),
      icon: String(item.icon || '🎮').trim(),
      categories: categoriesArr,
      gradeLevel: String(item.gradeLevel || 'ทุกคน').trim(),
      status,
      featured: item.featured === true || String(item.featured).toLowerCase() === 'true',
      order: Number(item.order) || r,
      updatedAt: item.updatedAt ? String(item.updatedAt) : '',
    });
  }

  rows.sort((a, b) => a.order - b.order);
  return rows;
}

function readSettings() {
  const sheet = getSheetOrThrow(SHEET_SETTINGS);
  const values = sheet.getDataRange().getValues();
  const result = Object.assign({}, DEFAULT_SETTINGS);

  for (let r = 1; r < values.length; r++) {
    const key = String(values[r][0] || '').trim();
    if (!key) continue;
    result[key] = String(values[r][1] !== undefined && values[r][1] !== null ? values[r][1] : '');
  }
  return result;
}

function handleSaveGame(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('ข้อมูลเกมไม่ถูกต้อง');
  }
  const title = String(input.title || '').trim();
  const url = String(input.url || '').trim();

  if (!title) throw new Error('กรุณากรอกชื่อเกม');
  if (!isSafeGameUrl(url)) {
    throw new Error('ลิงก์ URL ไม่ปลอดภัยหรือรูปแบบไม่ถูกต้อง (ใช้ https://, http://, หรือ ./games/...)');
  }

  const coverUrl = String(input.coverUrl || '').trim();
  if (coverUrl && !isSafeGameUrl(coverUrl)) {
    throw new Error('ลิงก์รูปปกไม่ถูกต้อง (ใช้ https://, http://, หรือ path สัมพัทธ์)');
  }

  const status = VALID_STATUSES.includes(String(input.status || '').trim())
    ? String(input.status).trim()
    : 'active';

  const categories = Array.isArray(input.categories)
    ? input.categories.map((s) => String(s).trim()).filter(Boolean).join(', ')
    : String(input.categories || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');

  const sheet = getSheetOrThrow(SHEET_GAMES);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const idCol = headers.indexOf('id');

  const id = String(input.id || '').trim() || slugifyId(title);
  const now = new Date().toISOString();

  let targetRowIndex = -1; // 1-based sheet row
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idCol] || '').trim() === id) {
      targetRowIndex = r + 1;
      break;
    }
  }

  const defaultOrder = targetRowIndex === -1 ? Math.max(1, values.length) : Number(input.order) || 1;
  const record = {
    id,
    title: sanitizeSheetText(title),
    url: url,
    description: sanitizeSheetText(String(input.description || '').trim()),
    coverUrl: coverUrl,
    icon: sanitizeSheetText(String(input.icon || '🎮').trim()),
    categories: sanitizeSheetText(categories),
    gradeLevel: sanitizeSheetText(String(input.gradeLevel || 'ทุกคน').trim()),
    status,
    featured: Boolean(input.featured),
    order: Number(input.order) > 0 ? Number(input.order) : defaultOrder,
    updatedAt: now,
  };

  const rowValues = headers.map((h) => (record[h] !== undefined ? record[h] : ''));
  if (targetRowIndex > 0) {
    sheet.getRange(targetRowIndex, 1, 1, headers.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }

  return Object.assign({}, record, {
    categories: categories ? categories.split(',').map((s) => s.trim()).filter(Boolean) : [],
  });
}

function handleDeleteGame(id) {
  const targetId = String(id || '').trim();
  if (!targetId) throw new Error('ไม่พบรหัสเกมที่ต้องการลบ');

  const sheet = getSheetOrThrow(SHEET_GAMES);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const idCol = headers.indexOf('id');

  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][idCol] || '').trim() === targetId) {
      sheet.deleteRow(r + 1);
      return true;
    }
  }
  throw new Error('ไม่พบเกมรหัส "' + targetId + '"');
}

function handleReorderGames(orderedIds) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw new Error('รายการลำดับไม่ถูกต้อง');
  }
  const sheet = getSheetOrThrow(SHEET_GAMES);
  const range = sheet.getDataRange();
  const values = range.getValues();
  if (values.length <= 1) return;

  const headers = values[0].map((h) => String(h).trim());
  const idCol = headers.indexOf('id');
  const orderCol = headers.indexOf('order');
  const updatedCol = headers.indexOf('updatedAt');
  const now = new Date().toISOString();

  const orderMap = {};
  orderedIds.forEach((id, idx) => {
    orderMap[String(id).trim()] = idx + 1;
  });

  let nextOrder = orderedIds.length + 1;
  for (let r = 1; r < values.length; r++) {
    const rowId = String(values[r][idCol] || '').trim();
    if (!rowId) continue;
    values[r][orderCol] = orderMap[rowId] !== undefined ? orderMap[rowId] : nextOrder++;
    values[r][updatedCol] = now;
  }

  range.setValues(values);
}

function handleSaveSettings(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('ข้อมูลการตั้งค่าไม่ถูกต้อง');
  }

  if (input.logoUrl && !isSafeGameUrl(String(input.logoUrl).trim())) {
    throw new Error('ลิงก์โลโก้ไม่ถูกต้อง');
  }

  const allowedKeys = Object.keys(DEFAULT_SETTINGS);
  const sheet = getSheetOrThrow(SHEET_SETTINGS);
  const values = sheet.getDataRange().getValues();
  const now = new Date().toISOString();

  const rowMap = {};
  for (let r = 1; r < values.length; r++) {
    const k = String(values[r][0] || '').trim();
    if (k) rowMap[k] = r + 1;
  }

  allowedKeys.forEach((key) => {
    if (input[key] === undefined) return;
    const val = key === 'logoUrl' ? String(input[key] || '').trim() : sanitizeSheetText(String(input[key] || '').trim());
    if (rowMap[key]) {
      sheet.getRange(rowMap[key], 2, 1, 2).setValues([[val, now]]);
    } else {
      sheet.appendRow([key, val, now]);
    }
  });

  return readSettings();
}

function isSafeGameUrl(url) {
  if (!url) return false;
  if (/^https?:\/\//i.test(url)) return true;
  if (/^\.{0,2}\//.test(url) && !url.startsWith('//')) return true;
  return false;
}

function sanitizeSheetText(text) {
  if (!text) return '';
  // Guard against Google Sheets formula injection when rendered in sheets
  if (/^[=+@]/.test(text)) {
    return "'" + text;
  }
  return text;
}

function slugifyId(title) {
  const cleaned = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 7);
  return (cleaned || 'game') + '-' + suffix;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
