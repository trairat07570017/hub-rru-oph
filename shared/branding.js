/**
 * Shared School Branding Module — Open House • AI Game Hub
 * ใช้ร่วมกันระหว่างหน้าฮับ และทุก Internal Game (ทั้งเดิมและในอนาคต)
 * Read-only: อ่านเฉพาะข้อมูลโลโก้/เครดิตโรงเรียน ไม่เคยส่งข้อมูลผู้เล่นออกไป
 */
import { CONFIG } from '../config.js';

export const SCHOOL_NAME = 'โรงเรียนรัฐราษฎร์อุปถัมภ์';
export const DEPARTMENT_NAME = 'กลุ่มสาระการเรียนรู้คณิตศาสตร์';
export const DEVELOPER_CREDIT = 'พัฒนาระบบโดย ครูไตรรัตน์ จันทร์มาศ';
export const DEFAULT_SCHOOL_LABEL = `${SCHOOL_NAME} • ${DEPARTMENT_NAME}`;
export const DEFAULT_FOOTER_TEXT = `${SCHOOL_NAME} • ${DEPARTMENT_NAME} • ${DEVELOPER_CREDIT}`;

export const MAX_LOGO_DATA_URL_CHARS = 45000; // safe margin under Google Sheets 50,000 chars/cell limit

const LOGO_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;

export const DEFAULT_FAVICON_DATA_URL =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="55%" stop-color="#818cf8"/>
          <stop offset="100%" stop-color="#c084fc"/>
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b1224"/>
      <path d="M32 10L38.2 25.8L54 32L38.2 38.2L32 54L25.8 38.2L10 32L25.8 25.8Z" fill="url(#g)"/>
    </svg>`
  );

/**
 * Validate a school logo URL: http(s), safe relative path, or bounded raster Data URL.
 * Rejects SVG Data URLs to avoid embedded-script XSS vectors.
 */
export function isSafeLogoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^\.{0,2}\//.test(trimmed) && !trimmed.startsWith('//')) return true;
  if (trimmed.length <= MAX_LOGO_DATA_URL_CHARS && LOGO_DATA_URL_REGEX.test(trimmed)) return true;
  return false;
}

/**
 * Update browser tab favicon to the school logo (or default sparkle SVG).
 */
export function applyFavicon(logoUrl = '') {
  const safeHref = isSafeLogoUrl(logoUrl) ? logoUrl.trim() : DEFAULT_FAVICON_DATA_URL;
  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = safeHref;
}

/**
 * Read cached Hub Settings from localStorage (read-only, zero network).
 */
export function readCachedBrandingSettings() {
  try {
    const raw = localStorage.getItem(CONFIG.CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const s = parsed.settings || {};
    return {
      logoUrl: isSafeLogoUrl(s.logoUrl) ? s.logoUrl.trim() : '',
      schoolName: typeof s.schoolName === 'string' ? s.schoolName.trim() : '',
      footerText: typeof s.footerText === 'string' ? s.footerText.trim() : '',
    };
  } catch {
    return null;
  }
}

/**
 * Fetch only the public Hub Settings read-only (never sends any user/game data).
 */
async function fetchPublicBrandingSettings() {
  const baseUrl = (CONFIG.GAS_WEB_APP_URL || '').trim();
  if (!baseUrl.startsWith('https://')) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}action=public`;
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok || !data?.settings) return null;
    const s = data.settings;
    return {
      logoUrl: isSafeLogoUrl(s.logoUrl) ? s.logoUrl.trim() : '',
      schoolName: typeof s.schoolName === 'string' ? s.schoolName.trim() : '',
      footerText: typeof s.footerText === 'string' ? s.footerText.trim() : '',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function createDefaultCrestSvg() {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/>
  </svg>`;
}

/**
 * Render a consistent school branding bar into a container element and keep its logo + favicon synced.
 * @param {string|HTMLElement} target Selector or element.
 * @param {object} [options]
 * @param {boolean} [options.syncRemote=true] Read-only sync from GAS_WEB_APP_URL for latest logo.
 */
export function mountSchoolBranding(target, { syncRemote = true } = {}) {
  const container = typeof target === 'string' ? document.querySelector(target) : target;
  const cached = readCachedBrandingSettings();

  const renderInto = (settings) => {
    const logoUrl = settings?.logoUrl && isSafeLogoUrl(settings.logoUrl) ? settings.logoUrl.trim() : '';
    applyFavicon(logoUrl);
    if (!container) return;

    container.classList.add('school-branding-bar');
    container.replaceChildren();

    const logoWrap = document.createElement('span');
    logoWrap.className = 'school-branding-logo';
    if (logoUrl) {
      const img = document.createElement('img');
      img.src = logoUrl;
      img.alt = `โลโก้${SCHOOL_NAME}`;
      img.onerror = () => {
        logoWrap.innerHTML = createDefaultCrestSvg();
        applyFavicon('');
      };
      logoWrap.appendChild(img);
    } else {
      logoWrap.innerHTML = createDefaultCrestSvg();
    }

    const textWrap = document.createElement('span');
    textWrap.className = 'school-branding-text';

    const orgLine = document.createElement('span');
    orgLine.className = 'school-branding-org';
    orgLine.textContent = `${SCHOOL_NAME} • ${DEPARTMENT_NAME}`;

    const devLine = document.createElement('span');
    devLine.className = 'school-branding-dev';
    devLine.textContent = DEVELOPER_CREDIT;

    textWrap.append(orgLine, devLine);
    container.append(logoWrap, textWrap);
  };

  // Immediate render from cache (or default attribution)
  renderInto(cached || { logoUrl: '' });

  // Background read-only refresh so direct QR visitors also see the latest uploaded logo
  if (syncRemote) {
    fetchPublicBrandingSettings().then((remote) => {
      if (!remote) return;
      renderInto(remote);
    });
  }
}

/**
 * Resize and compress an uploaded logo image file in the browser into a raster Data URL
 * that fits safely inside a Google Sheets cell (< 45,000 characters).
 * @param {File} file
 * @returns {Promise<{ dataUrl: string, width: number, height: number, length: number, mime: string }>}
 */
export function compressLogoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG หรือ WebP)'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        reject(new Error('ไม่สามารถอ่านขนาดรูปภาพได้'));
        return;
      }

      const maxSizes = [192, 160, 128, 96];
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('เบราว์เซอร์ไม่รองรับการย่อรูปภาพ'));
        return;
      }

      const attempts = [];
      for (const maxSide of maxSizes) {
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
        attempts.push({ w, h, mime: 'image/webp', quality: 0.88 });
        attempts.push({ w, h, mime: 'image/png', quality: undefined });
        attempts.push({ w, h, mime: 'image/webp', quality: 0.72 });
        attempts.push({ w, h, mime: 'image/jpeg', quality: 0.82 });
        attempts.push({ w, h, mime: 'image/webp', quality: 0.56 });
        attempts.push({ w, h, mime: 'image/jpeg', quality: 0.65 });
      }

      for (const a of attempts) {
        canvas.width = a.w;
        canvas.height = a.h;
        ctx.clearRect(0, 0, a.w, a.h);
        if (a.mime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, a.w, a.h);
        }
        ctx.drawImage(img, 0, 0, a.w, a.h);

        let dataUrl = '';
        try {
          dataUrl = canvas.toDataURL(a.mime, a.quality);
        } catch {
          continue;
        }
        if (
          LOGO_DATA_URL_REGEX.test(dataUrl) &&
          dataUrl.length <= MAX_LOGO_DATA_URL_CHARS
        ) {
          resolve({
            dataUrl,
            width: a.w,
            height: a.h,
            length: dataUrl.length,
            mime: dataUrl.slice(5, dataUrl.indexOf(';')),
          });
          return;
        }
      }

      reject(
        new Error('ไฟล์รูปมีรายละเอียดสูงเกินไปจนย่อไม่ทันขนาดที่ Google Sheets รองรับ กรุณาใช้รูปที่เรียบง่ายหรือวางลิงก์ URL แทน')
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพนี้ได้ กรุณาลองไฟล์ PNG, JPG หรือ WebP'));
    };

    img.src = objectUrl;
  });
}
