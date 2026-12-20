import { CONFIG } from './config.js';
import {
  isBackendConfigured,
  isSafeUrl,
  isInternalGameUrl,
  resolveAbsoluteUrl,
  readCache,
  loadSeedData,
  fetchPublicData,
  getStoredToken,
  clearStoredToken,
  adminLogin,
  adminList,
  adminSaveGame,
  adminDeleteGame,
  adminReorderGames,
  adminSaveSettings,
} from './api.js';
import { renderQrToCanvas } from './qr.js';
import {
  SCHOOL_NAME,
  DEFAULT_SCHOOL_LABEL,
  DEFAULT_FOOTER_TEXT,
  isSafeLogoUrl,
  applyFavicon,
  compressLogoFile,
} from './shared/branding.js';

const STATUS_LABELS = {
  active: 'เปิดให้เล่น',
  coming_soon: 'เร็วๆ นี้',
  hidden: 'ซ่อนไว้',
};

const state = {
  games: [],
  adminGames: [],
  settings: {},
  selectedCategory: 'all',
  selectedGrade: 'all',
  searchQuery: '',
  token: getStoredToken(),
  currentQrUrl: '',
  currentQrFilename: 'openhouse-qr.png',
  mode: 'loading', // 'live' | 'demo' | 'offline' | 'loading'
};

const els = {};

document.addEventListener('DOMContentLoaded', () => {
  cacheElements();
  setupDialogFallbacks();
  setupThemeToggle();
  bindEvents();
  initData();

  if (window.location.hash === '#admin') {
    openAdminDialog();
  }
});

function cacheElements() {
  const ids = [
    'brandMark', 'navTitle', 'navSub', 'hubQrBtn', 'themeToggleBtn', 'openAdminBtn',
    'heroBadge', 'heroDate', 'syncIndicator', 'syncText', 'heroTitle', 'heroSubtitle',
    'statTotal', 'statActive', 'statSoon', 'heroSchool',
    'searchInput', 'gradeFilter', 'refreshBtn', 'categoryChips',
    'noticeBanner', 'noticeText', 'featuredSection', 'featuredGrid',
    'gamesGrid', 'resultCount', 'emptyState', 'resetFilterBtn',
    'footerLogo', 'footerText', 'footerAdminLink',
    'qrDialog', 'qrDialogTitle', 'qrDialogSubtitle', 'qrCanvas', 'qrError', 'qrUrlText',
    'qrMeta', 'copyQrUrlBtn', 'downloadQrBtn', 'qrLaunchBtn',
    'adminDialog', 'adminStatusPill', 'adminLoginView', 'adminSetupHint',
    'adminLoginForm', 'adminPasswordInput', 'loginError', 'loginSubmitBtn',
    'adminWorkspaceView', 'adminRefreshBtn', 'adminLogoutBtn',
    'adminTabGames', 'adminTabSettings', 'adminGamesCount', 'addGameBtn', 'adminGameList',
    'settingsForm', 'settingsError', 'saveSettingsBtn',
    'logoPreviewBox', 'logoFileInput', 'clearLogoBtn', 'logoUploadMeta', 'logoUrlInput',
    'gameFormDialog', 'gameFormTitle', 'gameForm', 'gameFormError', 'saveGameBtn',
    'toastRegion',
  ];
  ids.forEach((id) => { els[id] = document.getElementById(id); });
}

/* -------------------------------------------------------------------------- */
/* Dialog Utilities & Safari Fallback for closedby="any"                      */
/* -------------------------------------------------------------------------- */
function setupDialogFallbacks() {
  // Close buttons
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      if (target?.open) target.close();
    });
  });

  // Reset returnValue on close per modern-web-guidance
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  });

  // Light-dismiss fallback when <dialog closedby> is unsupported (e.g. Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Theme Toggle (Dark default + Light override via <meta name="color-scheme">) */
/* -------------------------------------------------------------------------- */
function applyTheme(theme) {
  const value = theme === 'light' ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = value;
  els.themeToggleBtn?.setAttribute(
    'aria-label',
    value === 'dark' ? 'สลับเป็นโหมดสว่าง (Light Mode)' : 'สลับเป็นโหมดมืด (Dark Mode)'
  );
}

function setupThemeToggle() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const initial = meta?.content === 'light' ? 'light' : 'dark';
  applyTheme(initial);

  els.themeToggleBtn.addEventListener('click', () => {
    const current = meta?.content === 'light' ? 'light' : 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(CONFIG.THEME_KEY, next);
    } catch {
      // ignore storage failure
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === CONFIG.THEME_KEY) {
      applyTheme(e.newValue === 'light' ? 'light' : 'dark');
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Event Bindings                                                             */
/* -------------------------------------------------------------------------- */
function bindEvents() {
  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderHub();
  });

  els.gradeFilter.addEventListener('change', (e) => {
    state.selectedGrade = e.target.value;
    renderHub();
  });

  els.resetFilterBtn.addEventListener('click', () => {
    state.searchQuery = '';
    state.selectedCategory = 'all';
    state.selectedGrade = 'all';
    els.searchInput.value = '';
    els.gradeFilter.value = 'all';
    renderFilters();
    renderHub();
  });

  els.refreshBtn.addEventListener('click', async () => {
    els.refreshBtn.disabled = true;
    await refreshFromRemote(true);
    els.refreshBtn.disabled = false;
  });

  els.hubQrBtn.addEventListener('click', openHubQr);
  els.copyQrUrlBtn.addEventListener('click', copyCurrentQrUrl);
  els.downloadQrBtn.addEventListener('click', downloadCurrentQrPng);

  els.openAdminBtn.addEventListener('click', openAdminDialog);
  els.footerAdminLink.addEventListener('click', openAdminDialog);

  els.adminDialog.addEventListener('close', () => {
    if (window.location.hash === '#admin') {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  });

  els.adminLoginForm.addEventListener('submit', handleAdminLogin);
  els.adminLogoutBtn.addEventListener('click', handleAdminLogout);
  els.adminRefreshBtn.addEventListener('click', () => loadAdminWorkspace(true));

  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  els.addGameBtn.addEventListener('click', () => openGameForm(null));
  els.gameForm.addEventListener('submit', handleSaveGameSubmit);
  els.settingsForm.addEventListener('submit', handleSaveSettingsSubmit);
  els.logoFileInput.addEventListener('change', handleLogoFileSelect);
  els.clearLogoBtn.addEventListener('click', handleClearLogo);
  els.logoUrlInput.addEventListener('input', () => {
    renderLogoPreview(els.logoUrlInput.value.trim());
    setLogoMeta('กำลังใช้ลิงก์ URL / ค่าที่กรอก (อย่าลืมกดบันทึกการตั้งค่าลงชีท)', false);
  });
}

/* -------------------------------------------------------------------------- */
/* Data Loading (Stale-While-Revalidate)                                      */
/* -------------------------------------------------------------------------- */
async function initData() {
  renderSkeletons();

  // 1. Show cache immediately if present
  const cached = readCache();
  if (cached && cached.games.length > 0) {
    applyPublicData(cached, 'loading');
  } else {
    try {
      const seed = await loadSeedData();
      applyPublicData(seed, isBackendConfigured() ? 'loading' : 'demo');
    } catch {
      // ignore if seed fails when offline
    }
  }

  // 2. Refresh in background
  await refreshFromRemote(false);
}

async function refreshFromRemote(showSuccessToast) {
  setSyncStatus('loading', isBackendConfigured() ? 'กำลังซิงก์ชีท…' : 'โหมดตัวอย่าง');
  try {
    const { mode, data } = await fetchPublicData();
    applyPublicData(data, mode);
    if (mode === 'demo') {
      setSyncStatus('demo', 'โหมดตัวอย่าง (ยังไม่ต่อ GAS)');
      showNotice('ตอนนี้แสดงข้อมูลตัวอย่างจาก seed-data.json — เมื่อตั้งค่า GAS_WEB_APP_URL ใน config.js แล้วจะซิงก์กับ Google Sheets อัตโนมัติ');
    } else {
      setSyncStatus('live', 'ซิงก์ Google Sheets แล้ว');
      hideNotice();
      if (showSuccessToast) showToast('รีเฟรชข้อมูลล่าสุดจาก Google Sheets แล้ว');
    }
  } catch (err) {
    setSyncStatus('offline', 'ใช้ข้อมูลแคชชั่วคราว');
    showNotice(`เชื่อมต่อ Google Sheets ไม่ได้ (${err.message}) — แสดงข้อมูลล่าสุดที่เก็บไว้ชั่วคราว`);
    if (showSuccessToast) showToast(err.message, true);
  }
}

function applyPublicData(data, mode) {
  state.games = (data.games || []).filter((g) => g.status !== 'hidden');
  state.settings = data.settings || {};
  state.mode = mode;

  renderSettings();
  renderFilters();
  renderHub();
}

function setSyncStatus(stateName, text) {
  els.syncIndicator.dataset.state = stateName;
  els.syncText.textContent = text;
}

function showNotice(text) {
  els.noticeText.textContent = text;
  els.noticeBanner.hidden = false;
}

function hideNotice() {
  els.noticeBanner.hidden = true;
}

/* -------------------------------------------------------------------------- */
/* Rendering — Public Hub                                                     */
/* -------------------------------------------------------------------------- */
function renderSkeletons() {
  els.gamesGrid.replaceChildren();
  for (let i = 0; i < 4; i++) {
    const sk = document.createElement('div');
    sk.className = 'skeleton-card';
    els.gamesGrid.appendChild(sk);
  }
}

function renderSettings() {
  const s = state.settings;
  const title = s.siteTitle || 'Open House • AI Game Hub';
  const schoolLabel = s.schoolName || DEFAULT_SCHOOL_LABEL;
  const footerText = s.footerText || DEFAULT_FOOTER_TEXT;
  document.title = title;
  els.navTitle.textContent = title;
  els.navSub.textContent = schoolLabel;
  els.heroTitle.textContent = title;
  els.heroSubtitle.textContent = s.subtitle || '';
  els.heroBadge.textContent = s.badgeText || 'AI OPEN HOUSE';
  els.heroDate.textContent = s.eventDate || '';
  els.heroDate.hidden = !s.eventDate;
  els.heroSchool.textContent = schoolLabel;
  els.heroSchool.closest('.stat-chip').hidden = !schoolLabel;
  els.footerText.textContent = footerText;

  // School logo (supports uploaded base64 Data URL or external URL) + browser favicon
  const safeLogo = s.logoUrl && isSafeLogoUrl(s.logoUrl) ? s.logoUrl.trim() : '';
  applyFavicon(safeLogo);

  if (safeLogo) {
    const img = document.createElement('img');
    img.src = safeLogo;
    img.alt = `โลโก้${SCHOOL_NAME}`;
    img.onerror = () => {
      renderDefaultBrandIcon();
      renderFooterLogo('');
      applyFavicon('');
    };
    els.brandMark.replaceChildren(img);
    renderFooterLogo(safeLogo);
  } else {
    renderDefaultBrandIcon();
    renderFooterLogo('');
  }
}

function renderFooterLogo(logoUrl) {
  if (!els.footerLogo) return;
  if (logoUrl && isSafeLogoUrl(logoUrl)) {
    const img = document.createElement('img');
    img.src = logoUrl;
    img.alt = `โลโก้${SCHOOL_NAME}`;
    img.onerror = () => {
      els.footerLogo.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/></svg>`;
    };
    els.footerLogo.replaceChildren(img);
  } else {
    els.footerLogo.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/></svg>`;
  }
}

function renderDefaultBrandIcon() {
  els.brandMark.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/></svg>`;
}

function renderFilters() {
  const categories = new Set();
  const grades = new Set();
  state.games.forEach((g) => {
    g.categories.forEach((c) => categories.add(c));
    if (g.gradeLevel) grades.add(g.gradeLevel);
  });

  if (state.selectedCategory !== 'all' && !categories.has(state.selectedCategory)) {
    state.selectedCategory = 'all';
  }
  if (state.selectedGrade !== 'all' && !grades.has(state.selectedGrade)) {
    state.selectedGrade = 'all';
  }

  // Category chips
  els.categoryChips.replaceChildren();
  const allChip = createChip('all', 'ทั้งหมด', state.selectedCategory === 'all');
  els.categoryChips.appendChild(allChip);
  [...categories].sort((a, b) => a.localeCompare(b, 'th')).forEach((cat) => {
    els.categoryChips.appendChild(createChip(cat, cat, state.selectedCategory === cat));
  });

  // Grade select
  els.gradeFilter.replaceChildren();
  const defaultOpt = document.createElement('option');
  defaultOpt.value = 'all';
  defaultOpt.textContent = 'ทุกระดับชั้น';
  els.gradeFilter.appendChild(defaultOpt);
  [...grades].sort((a, b) => a.localeCompare(b, 'th')).forEach((grade) => {
    const opt = document.createElement('option');
    opt.value = grade;
    opt.textContent = grade;
    if (grade === state.selectedGrade) opt.selected = true;
    els.gradeFilter.appendChild(opt);
  });
}

function createChip(value, label, isActive) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `chip${isActive ? ' active' : ''}`;
  btn.textContent = label;
  btn.setAttribute('aria-pressed', String(isActive));
  btn.addEventListener('click', () => {
    state.selectedCategory = value;
    renderFilters();
    renderHub();
  });
  return btn;
}

function getFilteredGames() {
  return state.games.filter((g) => {
    if (state.selectedCategory !== 'all' && !g.categories.includes(state.selectedCategory)) {
      return false;
    }
    if (state.selectedGrade !== 'all' && g.gradeLevel !== state.selectedGrade) {
      return false;
    }
    if (state.searchQuery) {
      const haystack = `${g.title} ${g.description} ${g.categories.join(' ')} ${g.gradeLevel}`.toLowerCase();
      if (!haystack.includes(state.searchQuery)) return false;
    }
    return true;
  });
}

function renderHub() {
  // Stats from full public list
  const total = state.games.length;
  const activeCount = state.games.filter((g) => g.status === 'active').length;
  const soonCount = state.games.filter((g) => g.status === 'coming_soon').length;
  els.statTotal.textContent = String(total);
  els.statActive.textContent = String(activeCount);
  els.statSoon.textContent = String(soonCount);

  const isFiltered =
    Boolean(state.searchQuery) ||
    state.selectedCategory !== 'all' ||
    state.selectedGrade !== 'all';

  const filtered = getFilteredGames();
  els.resultCount.textContent = `${filtered.length} รายการ`;

  // Featured section (only shown when not actively filtering)
  const featured = isFiltered ? [] : filtered.filter((g) => g.featured);
  if (featured.length > 0) {
    els.featuredSection.hidden = false;
    els.featuredGrid.replaceChildren(...featured.map((g) => buildGameCard(g, true)));
  } else {
    els.featuredSection.hidden = true;
    els.featuredGrid.replaceChildren();
  }

  // All games grid
  if (filtered.length === 0) {
    els.gamesGrid.replaceChildren();
    els.emptyState.hidden = false;
  } else {
    els.emptyState.hidden = true;
    els.gamesGrid.replaceChildren(...filtered.map((g) => buildGameCard(g, false)));
  }
}

function buildGameCard(game, isFeaturedSection) {
  const card = document.createElement('article');
  card.className = `game-card${game.featured ? ' is-featured' : ''}${game.status === 'coming_soon' ? ' is-soon' : ''}`;

  const canLaunch = game.status === 'active' && isSafeUrl(game.url);
  const isInternal = isInternalGameUrl(game.url);

  // Cover wrapper (link if active, div if coming soon)
  const coverEl = canLaunch ? document.createElement('a') : document.createElement('div');
  coverEl.className = 'card-cover-link';
  if (canLaunch) {
    coverEl.href = game.url;
    if (!isInternal) {
      coverEl.target = '_blank';
      coverEl.rel = 'noopener noreferrer';
    }
    coverEl.setAttribute('aria-label', `เปิดเล่นเกม ${game.title}`);
  }

  if (game.coverUrl && isSafeUrl(game.coverUrl)) {
    const img = document.createElement('img');
    img.className = 'card-cover-img';
    img.src = game.coverUrl;
    img.alt = game.title;
    img.loading = isFeaturedSection ? 'eager' : 'lazy';
    img.onerror = () => {
      img.replaceWith(createFallbackCover(game.icon));
    };
    coverEl.appendChild(img);
  } else {
    coverEl.appendChild(createFallbackCover(game.icon));
  }

  const badges = document.createElement('div');
  badges.className = 'card-top-badges';

  const statusBadge = document.createElement('span');
  statusBadge.className = `status-badge status-${game.status}`;
  statusBadge.textContent = game.status === 'active' ? '● เปิดให้เล่น' : '◷ เร็วๆ นี้';
  badges.appendChild(statusBadge);

  if (game.featured) {
    const feat = document.createElement('span');
    feat.className = 'featured-badge';
    feat.textContent = '★ แนะนำ';
    badges.appendChild(feat);
  }
  coverEl.appendChild(badges);
  card.appendChild(coverEl);

  // Body
  const body = document.createElement('div');
  body.className = 'card-body';

  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = game.title;
  body.appendChild(title);

  if (game.description) {
    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = game.description;
    body.appendChild(desc);
  }

  const tags = document.createElement('div');
  tags.className = 'card-tags';
  if (game.gradeLevel) {
    const gradeTag = document.createElement('span');
    gradeTag.className = 'tag tag-grade';
    gradeTag.textContent = game.gradeLevel;
    tags.appendChild(gradeTag);
  }
  game.categories.slice(0, 4).forEach((cat) => {
    const t = document.createElement('span');
    t.className = 'tag';
    t.textContent = cat;
    tags.appendChild(t);
  });
  body.appendChild(tags);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'card-footer';

  if (canLaunch) {
    const playLink = document.createElement('a');
    playLink.className = 'card-play-btn is-active';
    playLink.href = game.url;
    if (!isInternal) {
      playLink.target = '_blank';
      playLink.rel = 'noopener noreferrer';
    }
    playLink.textContent = isInternal ? 'เข้าเล่นเลย →' : 'เปิดเกม ↗';
    footer.appendChild(playLink);
  } else {
    const soonBtn = document.createElement('button');
    soonBtn.type = 'button';
    soonBtn.className = 'card-play-btn is-soon';
    soonBtn.textContent = 'กำลังพัฒนา • เร็วๆ นี้';
    soonBtn.addEventListener('click', () => openGameQr(game));
    footer.appendChild(soonBtn);
  }

  const qrBtn = document.createElement('button');
  qrBtn.type = 'button';
  qrBtn.className = 'card-qr-btn';
  qrBtn.title = 'ดูรายละเอียดและ QR Code';
  qrBtn.setAttribute('aria-label', `ดู QR Code ของเกม ${game.title}`);
  qrBtn.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6"/></svg>`;
  qrBtn.addEventListener('click', () => openGameQr(game));
  footer.appendChild(qrBtn);

  body.appendChild(footer);
  card.appendChild(body);
  return card;
}

function createFallbackCover(icon) {
  const wrap = document.createElement('div');
  wrap.className = 'card-cover-fallback';
  const em = document.createElement('span');
  em.className = 'card-emoji';
  em.textContent = icon || '🎮';
  wrap.appendChild(em);
  return wrap;
}

/* -------------------------------------------------------------------------- */
/* QR Code Modal                                                              */
/* -------------------------------------------------------------------------- */
function openHubQr() {
  const url = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  showQrModal({
    title: 'สแกนเข้าหน้าฮับเกม',
    subtitle: state.settings.siteTitle || 'Open House • AI Game Hub',
    url,
    filename: 'openhouse-hub-qr.png',
    metaTags: [state.settings.eventDate, 'หน้าหลัก'].filter(Boolean),
    canLaunch: false,
  });
}

function openGameQr(game) {
  const absUrl = resolveAbsoluteUrl(game.url);
  showQrModal({
    title: game.title,
    subtitle: game.description || '',
    url: absUrl || game.url,
    filename: `qr-${game.id}.png`,
    metaTags: [STATUS_LABELS[game.status], game.gradeLevel, ...game.categories].filter(Boolean),
    canLaunch: game.status === 'active' && Boolean(absUrl),
    isInternal: isInternalGameUrl(game.url),
  });
}

function showQrModal({ title, subtitle, url, filename, metaTags, canLaunch, isInternal }) {
  state.currentQrUrl = url;
  state.currentQrFilename = filename;

  els.qrDialogTitle.textContent = title;
  els.qrDialogSubtitle.textContent = subtitle;
  els.qrUrlText.textContent = url;

  els.qrMeta.replaceChildren();
  (metaTags || []).forEach((tag) => {
    const span = document.createElement('span');
    span.className = 'tag';
    span.textContent = tag;
    els.qrMeta.appendChild(span);
  });

  if (canLaunch) {
    els.qrLaunchBtn.hidden = false;
    els.qrLaunchBtn.href = url;
    if (isInternal) {
      els.qrLaunchBtn.removeAttribute('target');
      els.qrLaunchBtn.removeAttribute('rel');
      els.qrLaunchBtn.textContent = 'เปิดเล่นเลย →';
    } else {
      els.qrLaunchBtn.target = '_blank';
      els.qrLaunchBtn.rel = 'noopener noreferrer';
      els.qrLaunchBtn.textContent = 'เปิดเกม ↗';
    }
  } else {
    els.qrLaunchBtn.hidden = true;
  }

  try {
    renderQrToCanvas(els.qrCanvas, url, { pixelSize: 320, quietZone: 4 });
    els.qrCanvas.hidden = false;
    els.qrError.hidden = true;
    els.downloadQrBtn.disabled = false;
  } catch (err) {
    els.qrCanvas.hidden = true;
    els.qrError.hidden = false;
    els.qrError.textContent = err.message;
    els.downloadQrBtn.disabled = true;
  }

  els.qrDialog.showModal();
}

async function copyCurrentQrUrl() {
  if (!state.currentQrUrl) return;
  try {
    await navigator.clipboard.writeText(state.currentQrUrl);
    showToast('คัดลอกลิงก์แล้ว');
  } catch {
    showToast('คัดลอกไม่สำเร็จ กรุณาคัดลอกจากกล่องลิงก์', true);
  }
}

function downloadCurrentQrPng() {
  try {
    const dataUrl = els.qrCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = state.currentQrFilename || 'qr-code.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('ดาวน์โหลดรูป QR PNG แล้ว');
  } catch {
    showToast('ไม่สามารถดาวน์โหลดรูป QR ได้', true);
  }
}

/* -------------------------------------------------------------------------- */
/* Admin Panel                                                                */
/* -------------------------------------------------------------------------- */
function openAdminDialog() {
  els.loginError.hidden = true;
  const configured = isBackendConfigured();
  els.adminStatusPill.textContent = configured ? 'Google Sheets Backend' : 'ยังไม่ตั้งค่า GAS URL';
  els.loginSubmitBtn.disabled = !configured;
  if (!configured) {
    els.adminSetupHint.textContent =
      'ยังไม่ได้เชื่อมต่อ Google Apps Script กรุณาตั้งค่า GAS_WEB_APP_URL ในไฟล์ config.js (ดูขั้นตอนใน README.md) ก่อนเข้าสู่ระบบแอดมิน';
  }

  if (configured && state.token) {
    showAdminWorkspace();
    loadAdminWorkspace(false);
  } else {
    showAdminLogin();
  }

  if (!els.adminDialog.open) {
    els.adminDialog.showModal();
  }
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

function switchAdminTab(tabName) {
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const active = btn.dataset.adminTab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  els.adminTabGames.hidden = tabName !== 'games';
  els.adminTabSettings.hidden = tabName !== 'settings';
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const password = els.adminPasswordInput.value;
  if (!password) return;

  els.loginError.hidden = true;
  els.loginSubmitBtn.disabled = true;
  els.loginSubmitBtn.textContent = 'กำลังตรวจสอบ…';

  try {
    const res = await adminLogin(password);
    state.token = res.token;
    showAdminWorkspace();
    await loadAdminWorkspace(false);
    showToast('เข้าสู่ระบบแอดมินสำเร็จ');
  } catch (err) {
    els.loginError.textContent = err.message;
    els.loginError.hidden = false;
  } finally {
    els.loginSubmitBtn.disabled = false;
    els.loginSubmitBtn.textContent = 'เข้าสู่ระบบแอดมิน';
  }
}

function handleAdminLogout() {
  clearStoredToken();
  state.token = null;
  showAdminLogin();
  showToast('ออกจากระบบแอดมินแล้ว');
}

function handleUnauthorized(err) {
  if (err?.code === 'UNAUTHORIZED') {
    clearStoredToken();
    state.token = null;
    showAdminLogin();
    els.loginError.textContent = err.message;
    els.loginError.hidden = false;
    return true;
  }
  return false;
}

async function loadAdminWorkspace(showToastAfter) {
  if (!state.token) return;
  try {
    const data = await adminList(state.token);
    state.adminGames = data.games;
    state.settings = data.settings;
    applyPublicData(data, 'live');
    renderAdminGames();
    fillSettingsForm();
    if (showToastAfter) showToast('ซิงก์ข้อมูลแอดมินล่าสุดแล้ว');
  } catch (err) {
    if (!handleUnauthorized(err)) {
      showToast(err.message, true);
    }
  }
}

function renderAdminGames() {
  els.adminGamesCount.textContent = `ทั้งหมด ${state.adminGames.length} รายการ (รวมรายการที่ซ่อนไว้)`;
  els.adminGameList.replaceChildren();

  if (state.adminGames.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'ยังไม่มีเกมในชีท กด "+ เพิ่มเกมใหม่" เพื่อเริ่มต้น';
    els.adminGameList.appendChild(empty);
    return;
  }

  state.adminGames.forEach((game, idx) => {
    const row = document.createElement('div');
    row.className = 'admin-row';

    const icon = document.createElement('div');
    icon.className = 'admin-row-icon';
    icon.textContent = game.icon || '🎮';
    row.appendChild(icon);

    const info = document.createElement('div');
    info.className = 'admin-row-info';

    const titleLine = document.createElement('div');
    titleLine.className = 'admin-row-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = game.title;
    titleLine.appendChild(titleSpan);

    const badge = document.createElement('span');
    badge.className = `status-badge status-${game.status}`;
    badge.textContent = STATUS_LABELS[game.status];
    titleLine.appendChild(badge);

    if (game.featured) {
      const star = document.createElement('span');
      star.className = 'featured-badge';
      star.textContent = '★';
      titleLine.appendChild(star);
    }

    const urlLine = document.createElement('div');
    urlLine.className = 'admin-row-url';
    urlLine.textContent = game.url;

    info.appendChild(titleLine);
    info.appendChild(urlLine);
    row.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'admin-row-actions';

    const upBtn = makeRowBtn('↑', 'เลื่อนขึ้น', idx === 0, () => moveAdminGame(idx, -1));
    const downBtn = makeRowBtn('↓', 'เลื่อนลง', idx === state.adminGames.length - 1, () => moveAdminGame(idx, 1));
    const cycleBtn = makeRowBtn('สลับสถานะ', 'สลับ Active / เร็วๆ นี้ / ซ่อน', false, () => cycleGameStatus(game));
    const featBtn = makeRowBtn(game.featured ? '★' : '☆', 'สลับปักหมุดเกมแนะนำ', false, () => toggleFeatured(game));
    const editBtn = makeRowBtn('แก้ไข', 'แก้ไขรายละเอียดเกม', false, () => openGameForm(game));
    const delBtn = makeRowBtn('ลบ', 'ลบเกมออกจากชีท', false, () => confirmDeleteGame(game), true);

    actions.append(upBtn, downBtn, cycleBtn, featBtn, editBtn, delBtn);
    row.appendChild(actions);
    els.adminGameList.appendChild(row);
  });
}

function makeRowBtn(text, title, disabled, onClick, isDanger = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `row-btn${isDanger ? ' is-danger' : ''}`;
  btn.textContent = text;
  btn.title = title;
  btn.disabled = disabled;
  btn.addEventListener('click', onClick);
  return btn;
}

async function moveAdminGame(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= state.adminGames.length) return;

  const list = [...state.adminGames];
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  const orderedIds = list.map((g) => g.id);

  try {
    const games = await adminReorderGames(state.token, orderedIds);
    syncAdminAndPublicGames(games);
    showToast('บันทึกลำดับเกมใหม่แล้ว');
  } catch (err) {
    if (!handleUnauthorized(err)) showToast(err.message, true);
  }
}

async function cycleGameStatus(game) {
  const order = ['active', 'coming_soon', 'hidden'];
  const nextStatus = order[(order.indexOf(game.status) + 1) % order.length];
  try {
    const { games } = await adminSaveGame(state.token, { ...game, status: nextStatus });
    syncAdminAndPublicGames(games);
    showToast(`เปลี่ยนสถานะ "${game.title}" เป็น ${STATUS_LABELS[nextStatus]}`);
  } catch (err) {
    if (!handleUnauthorized(err)) showToast(err.message, true);
  }
}

async function toggleFeatured(game) {
  try {
    const { games } = await adminSaveGame(state.token, { ...game, featured: !game.featured });
    syncAdminAndPublicGames(games);
    showToast(!game.featured ? `ปักหมุด "${game.title}" แล้ว` : `ยกเลิกปักหมุด "${game.title}" แล้ว`);
  } catch (err) {
    if (!handleUnauthorized(err)) showToast(err.message, true);
  }
}

async function confirmDeleteGame(game) {
  if (!window.confirm(`ต้องการลบเกม "${game.title}" ออกจาก Google Sheets ใช่ไหม?`)) return;
  try {
    const games = await adminDeleteGame(state.token, game.id);
    syncAdminAndPublicGames(games);
    showToast(`ลบ "${game.title}" แล้ว`);
  } catch (err) {
    if (!handleUnauthorized(err)) showToast(err.message, true);
  }
}

function syncAdminAndPublicGames(games) {
  state.adminGames = games;
  applyPublicData({ games, settings: state.settings }, 'live');
  renderAdminGames();
}

/* -------------------------------------------------------------------------- */
/* Add / Edit Game Dialog                                                     */
/* -------------------------------------------------------------------------- */
function openGameForm(game) {
  els.gameFormError.hidden = true;
  els.gameForm.reset();

  if (game) {
    els.gameFormTitle.textContent = 'แก้ไขเกม';
    els.gameForm.elements.id.value = game.id;
    els.gameForm.elements.order.value = game.order;
    els.gameForm.elements.icon.value = game.icon || '🎮';
    els.gameForm.elements.title.value = game.title;
    els.gameForm.elements.url.value = game.url;
    els.gameForm.elements.description.value = game.description;
    els.gameForm.elements.categories.value = game.categories.join(', ');
    els.gameForm.elements.gradeLevel.value = game.gradeLevel;
    els.gameForm.elements.coverUrl.value = game.coverUrl;
    els.gameForm.elements.status.value = game.status;
    els.gameForm.elements.featured.checked = game.featured;
  } else {
    els.gameFormTitle.textContent = 'เพิ่มเกมใหม่';
    els.gameForm.elements.id.value = '';
    els.gameForm.elements.order.value = String(state.adminGames.length + 1);
    els.gameForm.elements.icon.value = '🎮';
    els.gameForm.elements.gradeLevel.value = 'ทุกคน';
    els.gameForm.elements.status.value = 'active';
    els.gameForm.elements.featured.checked = false;
  }

  els.gameFormDialog.showModal();
}

async function handleSaveGameSubmit(e) {
  e.preventDefault();
  const f = els.gameForm.elements;
  const payload = {
    id: f.id.value.trim(),
    order: Number(f.order.value) || state.adminGames.length + 1,
    icon: f.icon.value.trim() || '🎮',
    title: f.title.value.trim(),
    url: f.url.value.trim(),
    description: f.description.value.trim(),
    categories: f.categories.value.trim(),
    gradeLevel: f.gradeLevel.value.trim() || 'ทุกคน',
    coverUrl: f.coverUrl.value.trim(),
    status: f.status.value,
    featured: f.featured.checked,
  };

  if (!isSafeUrl(payload.url)) {
    els.gameFormError.textContent = 'กรุณาใส่ URL ที่ถูกต้อง เช่น ./games/my-game/ หรือ https://...';
    els.gameFormError.hidden = false;
    return;
  }
  if (payload.coverUrl && !isSafeUrl(payload.coverUrl)) {
    els.gameFormError.textContent = 'ลิงก์รูปปกต้องขึ้นต้นด้วย https://, http:// หรือ path สัมพัทธ์';
    els.gameFormError.hidden = false;
    return;
  }

  els.gameFormError.hidden = true;
  els.saveGameBtn.disabled = true;
  els.saveGameBtn.textContent = 'กำลังบันทึก…';

  try {
    const { games } = await adminSaveGame(state.token, payload);
    syncAdminAndPublicGames(games);
    els.gameFormDialog.close();
    showToast(payload.id ? 'บันทึกการแก้ไขเกมแล้ว' : 'เพิ่มเกมใหม่ลง Google Sheets แล้ว');
  } catch (err) {
    if (handleUnauthorized(err)) {
      els.gameFormDialog.close();
    } else {
      els.gameFormError.textContent = err.message;
      els.gameFormError.hidden = false;
    }
  } finally {
    els.saveGameBtn.disabled = false;
    els.saveGameBtn.textContent = 'บันทึกเกม';
  }
}

/* -------------------------------------------------------------------------- */
/* Hub Settings Form                                                          */
/* -------------------------------------------------------------------------- */
function fillSettingsForm() {
  const f = els.settingsForm.elements;
  const s = state.settings;
  f.siteTitle.value = s.siteTitle || '';
  f.badgeText.value = s.badgeText || '';
  f.subtitle.value = s.subtitle || '';
  f.eventDate.value = s.eventDate || '';
  f.schoolName.value = s.schoolName || DEFAULT_SCHOOL_LABEL;
  f.logoUrl.value = s.logoUrl || '';
  f.footerText.value = s.footerText || DEFAULT_FOOTER_TEXT;
  renderLogoPreview(s.logoUrl || '');
  setLogoMeta(
    s.logoUrl
      ? 'มีโลโก้ที่บันทึกไว้อยู่แล้ว — อัปโหลดใหม่หรือกดลบโลโก้ได้'
      : 'ระบบจะย่อขนาดอัตโนมัติ (ไม่เกิน 192px) เพื่อให้เก็บใน Google Sheets ได้ทันที',
    false
  );
}

function renderLogoPreview(url) {
  if (!els.logoPreviewBox) return;
  if (url && isSafeLogoUrl(url)) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = 'ตัวอย่างโลโก้โรงเรียน';
    img.onerror = () => {
      els.logoPreviewBox.innerHTML = '<span class="logo-preview-empty">โหลดรูปไม่ได้</span>';
    };
    els.logoPreviewBox.replaceChildren(img);
  } else {
    els.logoPreviewBox.innerHTML = '<span class="logo-preview-empty">ไม่มีโลโก้</span>';
  }
}

function setLogoMeta(text, isError) {
  if (!els.logoUploadMeta) return;
  els.logoUploadMeta.textContent = text;
  els.logoUploadMeta.classList.toggle('is-error', Boolean(isError));
}

async function handleLogoFileSelect(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  setLogoMeta('กำลังย่อขนาดและเตรียมโลโก้…', false);
  try {
    const result = await compressLogoFile(file);
    els.logoUrlInput.value = result.dataUrl;
    renderLogoPreview(result.dataUrl);
    setLogoMeta(
      `พร้อมบันทึก! (${result.width}×${result.height}px • ${Math.round(result.length / 1000)} KB text) — กดปุ่ม "บันทึกการตั้งค่าลงชีท" ด้านล่าง`,
      false
    );
  } catch (err) {
    setLogoMeta(err.message, true);
  }
}

function handleClearLogo() {
  els.logoUrlInput.value = '';
  renderLogoPreview('');
  setLogoMeta('ลบโลโก้ออกแล้ว — กด "บันทึกการตั้งค่าลงชีท" เพื่อยืนยัน', false);
}

async function handleSaveSettingsSubmit(e) {
  e.preventDefault();
  const f = els.settingsForm.elements;
  const logoUrl = f.logoUrl.value.trim();

  if (logoUrl && !isSafeLogoUrl(logoUrl)) {
    els.settingsError.textContent = 'โลโก้ไม่ถูกต้องหรือขนาดใหญ่เกินไป กรุณาอัปโหลดไฟล์ PNG/JPG/WebP หรือใส่ลิงก์ https://';
    els.settingsError.hidden = false;
    return;
  }

  const settings = {
    siteTitle: f.siteTitle.value.trim(),
    badgeText: f.badgeText.value.trim(),
    subtitle: f.subtitle.value.trim(),
    eventDate: f.eventDate.value.trim(),
    schoolName: f.schoolName.value.trim(),
    logoUrl,
    footerText: f.footerText.value.trim(),
  };

  els.settingsError.hidden = true;
  els.saveSettingsBtn.disabled = true;
  els.saveSettingsBtn.textContent = 'กำลังบันทึก…';

  try {
    const saved = await adminSaveSettings(state.token, settings);
    state.settings = saved;
    applyPublicData({ games: state.adminGames, settings: saved }, 'live');
    showToast('บันทึกการตั้งค่าหน้าฮับลง Google Sheets แล้ว');
  } catch (err) {
    if (!handleUnauthorized(err)) {
      els.settingsError.textContent = err.message;
      els.settingsError.hidden = false;
    }
  } finally {
    els.saveSettingsBtn.disabled = false;
    els.saveSettingsBtn.textContent = 'บันทึกการตั้งค่าลงชีท';
  }
}

/* -------------------------------------------------------------------------- */
/* Toast                                                                      */
/* -------------------------------------------------------------------------- */
function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = message;
  els.toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}
