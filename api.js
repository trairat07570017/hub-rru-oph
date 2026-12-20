import { CONFIG } from './config.js';
import {
  DEFAULT_SCHOOL_LABEL,
  DEFAULT_FOOTER_TEXT,
  isSafeLogoUrl,
} from './shared/branding.js';

export function isBackendConfigured() {
  return Boolean(CONFIG.GAS_WEB_APP_URL && CONFIG.GAS_WEB_APP_URL.trim().startsWith('https://'));
}

export function isSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^\.{0,2}\//.test(trimmed) && !trimmed.startsWith('//')) return true;
  return false;
}

export function resolveAbsoluteUrl(rawUrl) {
  if (!isSafeUrl(rawUrl)) return '';
  try {
    return new URL(rawUrl.trim(), window.location.href).href;
  } catch {
    return '';
  }
}

export function isInternalGameUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (/^\.{0,2}\//.test(trimmed) && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed, window.location.href);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

export function normalizeData(raw) {
  const games = Array.isArray(raw?.games) ? raw.games.map(normalizeGame).filter((g) => g.id && g.title) : [];
  games.sort((a, b) => a.order - b.order);

  const settings = {
    siteTitle: String(raw?.settings?.siteTitle || 'Open House • AI Game Hub'),
    subtitle: String(raw?.settings?.subtitle || 'ศูนย์รวมเกมและสื่อการเรียนรู้ยุค AI'),
    eventDate: String(raw?.settings?.eventDate || ''),
    schoolName: String(raw?.settings?.schoolName || DEFAULT_SCHOOL_LABEL),
    badgeText: String(raw?.settings?.badgeText || 'AI OPEN HOUSE'),
    logoUrl: isSafeLogoUrl(raw?.settings?.logoUrl) ? raw.settings.logoUrl.trim() : '',
    footerText: String(raw?.settings?.footerText || DEFAULT_FOOTER_TEXT),
  };

  return {
    games,
    settings,
    cachedAt: raw?.cachedAt || null,
  };
}

function normalizeGame(g, index) {
  const status = ['active', 'coming_soon', 'hidden'].includes(g?.status) ? g.status : 'active';
  const categories = Array.isArray(g?.categories)
    ? g.categories.map((c) => String(c).trim()).filter(Boolean)
    : String(g?.categories || '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

  return {
    id: String(g?.id || `game-${index + 1}`).trim(),
    title: String(g?.title || '').trim(),
    url: String(g?.url || '').trim(),
    description: String(g?.description || '').trim(),
    coverUrl: isSafeUrl(g?.coverUrl) ? g.coverUrl.trim() : '',
    icon: String(g?.icon || '🎮').trim(),
    categories,
    gradeLevel: String(g?.gradeLevel || 'ทุกคน').trim(),
    status,
    featured: g?.featured === true || String(g?.featured).toLowerCase() === 'true',
    order: Number(g?.order) > 0 ? Number(g.order) : index + 1,
    updatedAt: String(g?.updatedAt || ''),
  };
}

export function readCache() {
  try {
    const raw = localStorage.getItem(CONFIG.CACHE_KEY);
    if (!raw) return null;
    return normalizeData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeCache(data) {
  try {
    const payload = {
      games: (data.games || []).filter((g) => g.status !== 'hidden'),
      settings: data.settings || {},
      cachedAt: new Date().toISOString(),
    };
    localStorage.setItem(CONFIG.CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export async function loadSeedData() {
  const res = await fetch('./seed-data.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error('ไม่สามารถโหลดไฟล์ seed-data.json ได้');
  }
  return normalizeData(await res.json());
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('คำตอบจากเซิร์ฟเวอร์ไม่ใช่ JSON (ตรวจสอบสิทธิ์ Deploy ของ GAS เป็น Anyone)');
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublicData() {
  if (!isBackendConfigured()) {
    return { mode: 'demo', data: await loadSeedData() };
  }
  const url = `${CONFIG.GAS_WEB_APP_URL.trim()}?action=public&_t=${Date.now()}`;
  const json = await fetchWithTimeout(url, { method: 'GET' });
  if (!json.ok) {
    throw new Error(json.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ');
  }
  const data = normalizeData(json);
  writeCache(data);
  return { mode: 'live', data };
}

async function postGas(payload) {
  if (!isBackendConfigured()) {
    throw new Error('ยังไม่ได้ตั้งค่า GAS_WEB_APP_URL ในไฟล์ config.js');
  }
  // Use text/plain to avoid CORS preflight with Google Apps Script Web App
  const json = await fetchWithTimeout(CONFIG.GAS_WEB_APP_URL.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!json.ok) {
    const err = new Error(json.error || 'คำสั่งไม่สำเร็จ');
    err.code = json.code;
    throw err;
  }
  return json;
}

/* -------------------------------------------------------------------------- */
/* Admin token storage (sessionStorage)                                       */
/* -------------------------------------------------------------------------- */

export function getStoredToken() {
  try {
    const token = sessionStorage.getItem(CONFIG.TOKEN_KEY);
    const exp = sessionStorage.getItem(CONFIG.TOKEN_EXP_KEY);
    if (!token || !exp) return null;
    if (Date.parse(exp) <= Date.now()) {
      clearStoredToken();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function setStoredToken(token, expiresAt) {
  try {
    sessionStorage.setItem(CONFIG.TOKEN_KEY, token);
    sessionStorage.setItem(CONFIG.TOKEN_EXP_KEY, expiresAt);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken() {
  try {
    sessionStorage.removeItem(CONFIG.TOKEN_KEY);
    sessionStorage.removeItem(CONFIG.TOKEN_EXP_KEY);
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/* Admin API actions                                                          */
/* -------------------------------------------------------------------------- */

export async function adminLogin(password) {
  const res = await postGas({ action: 'login', password });
  setStoredToken(res.token, res.expiresAt);
  return res;
}

export async function adminList(token) {
  const res = await postGas({ action: 'admin_list', token });
  const data = normalizeData(res);
  writeCache(data);
  return data;
}

export async function adminSaveGame(token, game) {
  const res = await postGas({ action: 'save_game', token, game });
  return {
    game: normalizeGame(res.game, 0),
    games: Array.isArray(res.games) ? res.games.map(normalizeGame) : [],
  };
}

export async function adminDeleteGame(token, id) {
  const res = await postGas({ action: 'delete_game', token, id });
  return Array.isArray(res.games) ? res.games.map(normalizeGame) : [];
}

export async function adminReorderGames(token, orderedIds) {
  const res = await postGas({ action: 'reorder_games', token, orderedIds });
  return Array.isArray(res.games) ? res.games.map(normalizeGame) : [];
}

export async function adminSaveSettings(token, settings) {
  const res = await postGas({ action: 'save_settings', token, settings });
  return normalizeData({ settings: res.settings }).settings;
}
