/**
 * Open House • AI Game Hub — Client Configuration
 * ------------------------------------------------
 * เมื่อสร้างและ Deploy Google Apps Script (gas/Code.gs) เป็น Web App แล้ว
 * ให้นำ URL ที่ลงท้ายด้วย /exec มาวางแทนค่าว่างด้านล่าง
 */
export const CONFIG = {
  // ตัวอย่าง: 'https://script.google.com/macros/s/AKfycb.../exec'
  GAS_WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbzZg-yGvI1si1aBFBvNI5G0QbR-DYKNSECyFe7VH3OqC4JurNIIwYhJTZ2TfGYTw1Rc/exec',

  // คีย์สำหรับจัดเก็บข้อมูลแคชและธีมในเบราว์เซอร์
  CACHE_KEY: 'openhouse_ai_hub_cache_v1',
  THEME_KEY: 'openhouse_ai_hub_theme',
  TOKEN_KEY: 'openhouse_ai_hub_admin_token',
  TOKEN_EXP_KEY: 'openhouse_ai_hub_admin_exp',

  // Timeout เมื่อเรียก GAS (มิลลิวินาที)
  REQUEST_TIMEOUT_MS: 12000,
};
