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
const SHEET_PACKS = 'QuestionPacks';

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
const PACK_HEADERS = [
  'id',
  'title',
  'subject',
  'gradeLevel',
  'timePerQuestion',
  'questionCount',
  'questionsJson',
  'status',
  'updatedAt',
];

const MAX_PACK_JSON_CHARS = 45000; // safe margin under Google Sheets 50,000 chars/cell limit
const MAX_LOGO_DATA_URL_CHARS = 45000;
const LOGO_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const VALID_PACK_STATUSES = ['active', 'hidden'];

const VALID_STATUSES = ['active', 'coming_soon', 'hidden'];
const TOKEN_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const DEFAULT_SETTINGS = {
  siteTitle: 'Open House • AI Game Hub',
  subtitle: 'ศูนย์รวมเกมและสื่อการเรียนรู้ยุค AI — เลือกเล่นได้ทั้งหน้าบูธและสแกนผ่านมือถือ',
  eventDate: 'งานเปิดบ้านวิชาการ • 2569',
  schoolName: 'โรงเรียนรัฐราษฎร์อุปถัมภ์ • กลุ่มสาระการเรียนรู้คณิตศาสตร์',
  badgeText: 'AI OPEN HOUSE',
  logoUrl: '',
  footerText: 'โรงเรียนรัฐราษฎร์อุปถัมภ์ • กลุ่มสาระการเรียนรู้คณิตศาสตร์ • พัฒนาระบบโดย ครูไตรรัตน์ จันทร์มาศ',
};

const SEED_GAMES = [
  {
    id: 'ar-math-motion',
    title: 'AR AI Battle Arena เปิดกล้อง 2 คน',
    url: './games/ar-math-battle/',
    description: 'เกมเปิดกล้องจับความเคลื่อนไหว 2 คน เลือกธีมแฟนตาซีได้ 4 แบบ (ศึกจอมเวทย์, มังกรธาตุ, เมคา AI, ผู้พิทักษ์ดวงดาว) และอัปโหลดโจทย์ JSON เพิ่มได้ไม่จำกัดชั้น',
    coverUrl: '',
    icon: '⚔️',
    categories: 'AR เปิดกล้อง, AI, เล่น 2 คน, แฟนตาซี',
    gradeLevel: 'ทุกระดับชั้น',
    status: 'active',
    featured: true,
    order: 1,
  },
  {
    id: 'id-mind-reader',
    title: 'AI ทายใจเลขบัตร 13 หลัก',
    url: './games/id-mind-reader/',
    description: 'กรอกเลขบัตร 12 หลัก เว้นว่างไว้ 1 ช่องไหนก็ได้ แล้วให้ AI ทายเลขที่หายไปพร้อมเปิดเผยความลับสูตรคณิต mod 11 (ประมวลผลในเครื่อง 100%)',
    coverUrl: '',
    icon: '🔮',
    categories: 'AI, คณิตศาสตร์, ตรรกะ, มือถือ',
    gradeLevel: 'ทุกระดับชั้น',
    status: 'active',
    featured: true,
    order: 2,
  },
  {
    id: 'markov-rps',
    title: 'AI เป่ายิ้งฉุบดักใจ (Markov Chain)',
    url: './games/markov-rps/',
    description: 'ดวลเป่ายิ้งฉุบกับ AI ที่จับแพตเทิร์นคุณด้วยความน่าจะเป็น Markov Chain เปิดกล้องจับท่ามือหรือกดเล่นได้ทันที พร้อมหลักฐาน SHA-256 ยืนยันว่า AI ไม่โกง',
    coverUrl: '',
    icon: '✊',
    categories: 'AI, AR เปิดกล้อง, คณิตศาสตร์, ตรรกะ, มือถือ',
    gradeLevel: 'ทุกระดับชั้น',
    status: 'active',
    featured: true,
    order: 3,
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
    order: 4,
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
    order: 5,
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
    order: 6,
  },
];

// Built Internal Games that should be auto-registered ONCE into the live Games sheet.
// Uses ScriptProperties ('REGISTERED_GAME_IDS') so games deleted/hidden by Admin never resurrect.
const AUTO_REGISTER_GAMES = [
  'ar-math-motion',
  'id-mind-reader',
  'markov-rps',
];

const SEED_PACKS = [
  {
    id: 'stats-m2',
    title: 'ค่าเฉลี่ย มัธยฐาน ฐานนิยม',
    subject: 'คณิตศาสตร์',
    gradeLevel: 'ม.2',
    timePerQuestion: 18,
    status: 'active',
    questions: [
      {
        prompt: 'จงหา ฐานนิยม (Mode)',
        data: [1, 6, 5, 6, 10],
        choices: ['10', '6', '2'],
        answerIndex: 1,
        explanation: 'เลข 6 ซ้ำมากที่สุด (2 ครั้ง)',
      },
      {
        prompt: 'จงหา ค่าเฉลี่ยเลขคณิต',
        data: [2, 4, 6, 8],
        choices: ['4', '5', '6'],
        answerIndex: 1,
        explanation: '(2+4+6+8) ÷ 4 = 20 ÷ 4 = 5',
      },
      {
        prompt: 'จงหา มัธยฐาน (Median)',
        data: [9, 3, 7, 1, 5],
        choices: ['3', '5', '7'],
        answerIndex: 1,
        explanation: 'เรียงข้อมูล 1, 3, 5, 7, 9 ค่าตรงกลางคือ 5',
      },
      {
        prompt: 'จงหา ค่าเฉลี่ยเลขคณิต',
        data: [10, 10, 20, 20],
        choices: ['15', '12', '20'],
        answerIndex: 0,
        explanation: 'ผลรวม 60 ÷ 4 = 15',
      },
      {
        prompt: 'จงหา ฐานนิยม (Mode)',
        data: [4, 8, 4, 2, 9, 4],
        choices: ['2', '8', '4'],
        answerIndex: 2,
        explanation: 'เลข 4 ปรากฏบ่อยที่สุด (3 ครั้ง)',
      },
      {
        prompt: 'จงหา มัธยฐาน (Median)',
        data: [2, 6, 8, 12],
        choices: ['7', '6', '8'],
        answerIndex: 0,
        explanation: 'ค่ากลาง 2 ตัวคือ 6 และ 8 → (6+8) ÷ 2 = 7',
      },
      {
        prompt: 'จงหา พิสัย (Max - Min)',
        data: [12, 5, 19, 8, 10],
        choices: ['12', '14', '15'],
        answerIndex: 1,
        explanation: 'ค่าสูงสุด 19 ลบค่าต่ำสุด 5 เท่ากับ 14',
      },
      {
        prompt: 'จงหา ค่าเฉลี่ยเลขคณิต',
        data: [3, 6, 9],
        choices: ['5', '6', '9'],
        answerIndex: 1,
        explanation: '(3+6+9) ÷ 3 = 18 ÷ 3 = 6',
      },
    ],
  },
  {
    id: 'angles-p4',
    title: 'ชนิดของมุมน่ารู้',
    subject: 'คณิตศาสตร์',
    gradeLevel: 'ป.4',
    timePerQuestion: 15,
    status: 'active',
    questions: [
      {
        prompt: 'มุมที่มีขนาด 90° เรียกว่ามุมอะไร?',
        data: ['90°'],
        choices: ['มุมแหลม', 'มุมฉาก', 'มุมป้าน'],
        answerIndex: 1,
        explanation: 'มุมขนาด 90 องศาพอดี เรียกว่า มุมฉาก',
      },
      {
        prompt: 'มุมขนาด 45° จัดเป็นมุมชนิดใด?',
        data: ['45°'],
        choices: ['มุมแหลม', 'มุมฉาก', 'มุมกลับ'],
        answerIndex: 0,
        explanation: 'มุมที่มีขนาดมากกว่า 0° แต่น้อยกว่า 90° คือ มุมแหลม',
      },
      {
        prompt: 'มุมขนาด 120° จัดเป็นมุมชนิดใด?',
        data: ['120°'],
        choices: ['มุมแหลม', 'มุมป้าน', 'มุมตรง'],
        answerIndex: 1,
        explanation: 'มุมที่มากกว่า 90° แต่น้อยกว่า 180° คือ มุมป้าน',
      },
      {
        prompt: 'มุมตรงมีขนาดกี่องศา?',
        data: ['∠ ตรง'],
        choices: ['90°', '180°', '360°'],
        answerIndex: 1,
        explanation: 'มุมตรงมีขนาด 180° (เท่ากับ 2 มุมฉาก)',
      },
      {
        prompt: 'มุมขนาด 250° จัดเป็นมุมชนิดใด?',
        data: ['250°'],
        choices: ['มุมป้าน', 'มุมตรง', 'มุมกลับ'],
        answerIndex: 2,
        explanation: 'มุมที่มากกว่า 180° แต่น้อยกว่า 360° คือ มุมกลับ',
      },
      {
        prompt: 'เข็มนาฬิกาเวลา 03:00 น. ทำมุมกันกี่องศา?',
        data: ['03:00'],
        choices: ['60°', '90°', '120°'],
        answerIndex: 1,
        explanation: 'เข็มสั้นชี้เลข 3 เข็มยาวชี้เลข 12 ทำมุมฉาก 90°',
      },
    ],
  },
  {
    id: 'ai-basics-all',
    title: 'พื้นฐาน AI & ความรู้รอบตัว',
    subject: 'วิทยาการคำนวณ / AI',
    gradeLevel: 'ทุกคน',
    timePerQuestion: 15,
    status: 'active',
    questions: [
      {
        prompt: 'AI ย่อมาจากคำว่าอะไร?',
        data: ['AI'],
        choices: ['Auto Internet', 'Artificial Intelligence', 'Active Information'],
        answerIndex: 1,
        explanation: 'AI = Artificial Intelligence หรือ ปัญญาประดิษฐ์',
      },
      {
        prompt: 'การเขียนคำสั่งเพื่อสื่อสารกับ AI เรียกว่าอะไร?',
        data: ['Chat', 'AI'],
        choices: ['Prompt', 'Scroll', 'Backup'],
        answerIndex: 0,
        explanation: 'Prompt คือคำสั่งหรือข้อความที่เราป้อนให้ AI ทำงานตามต้องการ',
      },
      {
        prompt: 'เกมเปิดกล้องนี้ใช้ AI ตรวจจับส่วนใด?',
        data: ['📷', 'AI'],
        choices: ['เสียงพูด', 'ท่าทาง/ข้อมือ', 'ชีพจร'],
        answerIndex: 1,
        explanation: 'ใช้ Pose Tracking ตรวจจับตำแหน่งข้อมือและลำตัวในเบราว์เซอร์',
      },
      {
        prompt: 'ข้อมูลที่ AI ตอบผิดแต่ฟังดูมั่นใจ เรียกว่าอะไร?',
        data: ['🤖'],
        choices: ['Hallucination', 'Encryption', 'Compilation'],
        answerIndex: 0,
        explanation: 'Hallucination คืออาการที่ AI แต่งข้อมูลขึ้นเองโดยไม่ตรงความจริง',
      },
      {
        prompt: 'ข้อใดเป็นตัวอย่างการใช้งาน Generative AI?',
        data: ['Gen AI'],
        choices: ['เปิดไฟฉาย', 'สร้างภาพจากข้อความ', 'คิดเลขด้วยลูกคิด'],
        answerIndex: 1,
        explanation: 'Generative AI สร้างเนื้อหาใหม่ได้ เช่น ข้อความ ภาพ เสียง วิดีโอ',
      },
      {
        prompt: 'เมื่อได้ข้อมูลสำคัญจาก AI ควรทำอย่างไร?',
        data: ['✓'],
        choices: ['เชื่อทันที 100%', 'ตรวจสอบแหล่งอ้างอิง', 'ลบอุปกรณ์ทิ้ง'],
        answerIndex: 1,
        explanation: 'ควรตรวจสอบความถูกต้องกับแหล่งข้อมูลที่น่าเชื่อถือเสมอ',
      },
    ],
  },
];

/**
 * รันครั้งเดียวเพื่อสร้างแท็บ Games / Settings / Admin / QuestionPacks + ข้อมูลตัวอย่าง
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

  // 4. QuestionPacks sheet (ชุดโจทย์ JSON สำหรับเกมเปิดกล้อง / เกมคำถาม)
  let packsSheet = ss.getSheetByName(SHEET_PACKS);
  if (!packsSheet) {
    packsSheet = ss.insertSheet(SHEET_PACKS);
  }
  if (packsSheet.getLastRow() === 0) {
    packsSheet.getRange(1, 1, 1, PACK_HEADERS.length).setValues([PACK_HEADERS]);
    packsSheet.setFrozenRows(1);
    const headerRange = packsSheet.getRange(1, 1, 1, PACK_HEADERS.length);
    headerRange.setFontWeight('bold').setBackground('#0f172a').setFontColor('#34d399');

    const packRows = SEED_PACKS.map((p) => [
      p.id,
      p.title,
      p.subject,
      p.gradeLevel,
      p.timePerQuestion,
      p.questions.length,
      JSON.stringify(p.questions),
      p.status,
      now,
    ]);
    packsSheet.getRange(2, 1, packRows.length, PACK_HEADERS.length).setValues(packRows);
    packsSheet.autoResizeColumns(1, PACK_HEADERS.length - 2);
  }

  // 5. Runtime HMAC secret (ไม่มีรหัสผ่านแอดมินในโค้ดหรือ Script Properties)
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) {
    props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  props.deleteProperty('ADMIN_PASSWORD');

  Logger.log('setupSheets เสร็จสมบูรณ์! แท็บทั้งหมดพร้อมใช้งาน (อย่าลืมตรวจรหัสผ่านในแท็บ Admin ช่อง B2)');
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
        version: '1.2.0',
        configured: hasPassword,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'packs') {
      const packs = readAllPacks().filter((p) => p.status !== 'hidden');
      return jsonResponse({
        ok: true,
        packs,
        serverTime: new Date().toISOString(),
      });
    }

    ensureAutoRegisteredGames();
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

    if (action === 'admin_list_packs') {
      return jsonResponse({
        ok: true,
        packs: readAllPacks(),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'save_pack') {
      const saved = handleSavePack(payload.pack);
      return jsonResponse({
        ok: true,
        pack: saved,
        packs: readAllPacks(),
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'delete_pack') {
      handleDeletePack(payload.id);
      return jsonResponse({
        ok: true,
        packs: readAllPacks(),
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

function normalizeGameUrlForCompare(url) {
  return String(url || '')
    .trim()
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

/**
 * Registers newly added Internal Games from AUTO_REGISTER_GAMES into the Games sheet ONCE.
 * - Fast-path skips lock completely when all IDs are already recorded in ScriptProperties.
 * - Deduplicates by both id and normalized url so existing manually-added entries are untouched.
 * - Records each ID once registered so Admin edits, hides, or deletions are never overwritten.
 */
function ensureAutoRegisteredGames() {
  const props = PropertiesService.getScriptProperties();
  let registered = [];
  try {
    const parsed = JSON.parse(props.getProperty('REGISTERED_GAME_IDS') || '[]');
    registered = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    registered = [];
  }

  const pendingIds = AUTO_REGISTER_GAMES.filter((id) => !registered.includes(id));
  if (pendingIds.length === 0) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    let current = [];
    try {
      const parsed = JSON.parse(props.getProperty('REGISTERED_GAME_IDS') || '[]');
      current = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      current = [];
    }
    const stillPending = AUTO_REGISTER_GAMES.filter((id) => !current.includes(id));
    if (stillPending.length === 0) return;

    const sheet = getSheetOrThrow(SHEET_GAMES);
    const values = sheet.getDataRange().getValues();
    const headers = values[0].map((h) => String(h).trim());
    const idCol = headers.indexOf('id');
    const urlCol = headers.indexOf('url');
    const orderCol = headers.indexOf('order');

    const existingIds = new Set();
    const existingUrls = new Set();
    let maxOrder = 0;

    for (let r = 1; r < values.length; r++) {
      const rowId = String(values[r][idCol] || '').trim();
      const rowUrl = normalizeGameUrlForCompare(values[r][urlCol]);
      const rowOrder = Number(values[r][orderCol]) || 0;
      if (rowId) existingIds.add(rowId);
      if (rowUrl) existingUrls.add(rowUrl);
      if (rowOrder > maxOrder) maxOrder = rowOrder;
    }

    const now = new Date().toISOString();
    const updatedSet = new Set(current);

    for (const targetId of stillPending) {
      const seed = SEED_GAMES.find((g) => g.id === targetId);
      if (!seed) continue;

      const seedUrlNorm = normalizeGameUrlForCompare(seed.url);
      if (!existingIds.has(seed.id) && !existingUrls.has(seedUrlNorm)) {
        maxOrder += 1;
        const record = {
          id: seed.id,
          title: sanitizeSheetText(seed.title),
          url: seed.url,
          description: sanitizeSheetText(seed.description),
          coverUrl: seed.coverUrl || '',
          icon: sanitizeSheetText(seed.icon || '🎮'),
          categories: sanitizeSheetText(seed.categories || ''),
          gradeLevel: sanitizeSheetText(seed.gradeLevel || 'ทุกคน'),
          status: seed.status || 'active',
          featured: Boolean(seed.featured),
          order: maxOrder,
          updatedAt: now,
        };
        const rowValues = headers.map((h) => (record[h] !== undefined ? record[h] : ''));
        sheet.appendRow(rowValues);
        existingIds.add(seed.id);
        existingUrls.add(seedUrlNorm);
      }

      updatedSet.add(targetId);
    }

    props.setProperty('REGISTERED_GAME_IDS', JSON.stringify(Array.from(updatedSet)));
  } finally {
    lock.releaseLock();
  }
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

  if (input.logoUrl && !isSafeLogoUrl(String(input.logoUrl).trim())) {
    throw new Error('โลโก้ไม่ถูกต้องหรือขนาดใหญ่เกิน 45,000 ตัวอักษร (รองรับ PNG/JPG/WebP หรือลิงก์ https://)');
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

/* -------------------------------------------------------------------------- */
/* QuestionPacks read / write helpers                                         */
/* -------------------------------------------------------------------------- */

function readAllPacks() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PACKS);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];

  const headers = values[0].map((h) => String(h).trim());
  const packs = [];

  for (let r = 1; r < values.length; r++) {
    const raw = values[r];
    if (raw.every((cell) => cell === '' || cell === null)) continue;

    const item = {};
    headers.forEach((key, idx) => { item[key] = raw[idx]; });

    let questions = [];
    try {
      const parsed = JSON.parse(String(item.questionsJson || '[]'));
      if (Array.isArray(parsed)) questions = parsed;
    } catch (err) {
      questions = [];
    }

    const status = VALID_PACK_STATUSES.includes(String(item.status || '').trim())
      ? String(item.status).trim()
      : 'active';

    packs.push({
      id: String(item.id || '').trim(),
      title: String(item.title || '').trim(),
      subject: String(item.subject || '').trim(),
      gradeLevel: String(item.gradeLevel || 'ทุกคน').trim(),
      timePerQuestion: Math.max(5, Math.min(120, Number(item.timePerQuestion) || 15)),
      questionCount: questions.length,
      questions,
      status,
      updatedAt: item.updatedAt ? String(item.updatedAt) : '',
    });
  }

  return packs;
}

function handleSavePack(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('ข้อมูลชุดโจทย์ไม่ถูกต้อง');
  }

  const title = String(input.title || '').trim();
  if (!title) throw new Error('กรุณาระบุชื่อชุดโจทย์ (title)');

  const rawQuestions = input.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw new Error('ชุดโจทย์ต้องมีคำถาม (questions) อย่างน้อย 1 ข้อ');
  }

  const questions = rawQuestions.map((q, idx) => {
    const n = idx + 1;
    if (!q || typeof q !== 'object') {
      throw new Error('ข้อที่ ' + n + ': รูปแบบข้อมูลไม่ถูกต้อง');
    }
    const prompt = String(q.prompt || '').trim();
    if (!prompt) throw new Error('ข้อที่ ' + n + ': กรุณาระบุคำถาม (prompt)');

    if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 4) {
      throw new Error('ข้อที่ ' + n + ': ตัวเลือก (choices) ต้องมี 2–4 ข้อ');
    }
    const choices = q.choices.map((c) => String(c !== undefined && c !== null ? c : '').trim());
    if (choices.some((c) => !c)) {
      throw new Error('ข้อที่ ' + n + ': ห้ามมีตัวเลือกว่าง');
    }

    const answerIndex = Number(q.answerIndex);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length) {
      throw new Error('ข้อที่ ' + n + ': answerIndex ต้องอยู่ระหว่าง 0 ถึง ' + (choices.length - 1));
    }

    const data = Array.isArray(q.data)
      ? q.data.slice(0, 12).map((d) => String(d).trim()).filter(Boolean)
      : [];

    const imageUrl = String(q.imageUrl || '').trim();
    if (imageUrl && !isSafeGameUrl(imageUrl)) {
      throw new Error('ข้อที่ ' + n + ': imageUrl ไม่ปลอดภัย (ใช้ https:// หรือ http://)');
    }

    const out = { prompt, choices, answerIndex };
    if (data.length > 0) out.data = data;
    if (imageUrl) out.imageUrl = imageUrl;
    const explanation = String(q.explanation || '').trim();
    if (explanation) out.explanation = explanation;
    return out;
  });

  const questionsJson = JSON.stringify(questions);
  if (questionsJson.length > MAX_PACK_JSON_CHARS) {
    throw new Error('ขนาดข้อมูลคำถามใหญ่เกินขีดจำกัด Google Sheets (' + questionsJson.length + ' / ' + MAX_PACK_JSON_CHARS + ' ตัวอักษร) กรุณาแบ่งเป็น 2 ชุดโจทย์');
  }

  let sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PACKS);
  if (!sheet) {
    sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet(SHEET_PACKS);
    sheet.getRange(1, 1, 1, PACK_HEADERS.length).setValues([PACK_HEADERS]);
    sheet.setFrozenRows(1);
  }

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const idCol = headers.indexOf('id');

  const id = String(input.id || '').trim() || slugifyId(title);
  const status = VALID_PACK_STATUSES.includes(String(input.status || '').trim())
    ? String(input.status).trim()
    : 'active';
  const subject = sanitizeSheetText(String(input.subject || 'ทั่วไป').trim());
  const gradeLevel = sanitizeSheetText(String(input.gradeLevel || 'ทุกคน').trim());
  const timePerQuestion = Math.max(5, Math.min(120, Number(input.timePerQuestion) || 15));
  const now = new Date().toISOString();

  const record = {
    id,
    title: sanitizeSheetText(title),
    subject,
    gradeLevel,
    timePerQuestion,
    questionCount: questions.length,
    questionsJson,
    status,
    updatedAt: now,
  };

  let targetRow = -1;
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idCol] || '').trim() === id) {
      targetRow = r + 1;
      break;
    }
  }

  const rowValues = headers.map((h) => (record[h] !== undefined ? record[h] : ''));
  if (targetRow > 0) {
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }

  return Object.assign({}, record, { questions });
}

function handleDeletePack(id) {
  const targetId = String(id || '').trim();
  if (!targetId) throw new Error('ไม่พบรหัสชุดโจทย์ที่ต้องการลบ');
  const sheet = getSheetOrThrow(SHEET_PACKS);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map((h) => String(h).trim());
  const idCol = headers.indexOf('id');

  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][idCol] || '').trim() === targetId) {
      sheet.deleteRow(r + 1);
      return true;
    }
  }
  throw new Error('ไม่พบชุดโจทย์รหัส "' + targetId + '"');
}

function isSafeGameUrl(url) {
  if (!url) return false;
  if (/^https?:\/\//i.test(url)) return true;
  if (/^\.{0,2}\//.test(url) && !url.startsWith('//')) return true;
  return false;
}

function isSafeLogoUrl(url) {
  if (!url) return false;
  if (isSafeGameUrl(url)) return true;
  if (url.length <= MAX_LOGO_DATA_URL_CHARS && LOGO_DATA_URL_REGEX.test(url)) return true;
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
