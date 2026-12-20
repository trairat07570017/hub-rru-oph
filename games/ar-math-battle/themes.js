/**
 * Fantasy Arena Theme Registry
 * Each theme defines fighters (transparent AI sprites), colors, projectile VFX,
 * ambient atmosphere particles, and Web Audio SFX flavor.
 */
export const ARENA_THEMES = {
  mages: {
    id: 'mages',
    name: 'ศึกจอมเวทย์',
    icon: '⚡',
    subtitle: 'สายฟ้าอาร์เคน vs เพลิงเนบิวลา',
    p1Name: 'จอมเวทย์วารี-สายฟ้า',
    p2Name: 'จอมเวทย์เพลิงม่วง',
    p1Sprite: './assets/mages_p1.png',
    p2Sprite: './assets/mages_p2.png',
    p1Color: '#38bdf8',
    p2Color: '#c084fc',
    p1Glow: 'rgba(56, 189, 248, 0.55)',
    p2Glow: 'rgba(192, 132, 252, 0.55)',
    projectile: 'lightning',
    ambient: 'runes',
    dividerColor: 'rgba(167, 139, 250, 0.58)',
    bgTint: 'radial-gradient(circle at 15% 25%, rgba(56,189,248,0.24), transparent 44%), radial-gradient(circle at 85% 75%, rgba(192,132,252,0.26), transparent 44%)',
    critLabel: 'ARCANE STRIKE!',
  },
  dragons: {
    id: 'dragons',
    name: 'มังกรธาตุ',
    icon: '🐉',
    subtitle: 'มังกรน้ำแข็ง vs มังกรเพลิง',
    p1Name: 'มังกรน้ำแข็ง',
    p2Name: 'มังกรเพลิง',
    p1Sprite: './assets/dragons_p1.png',
    p2Sprite: './assets/dragons_p2.png',
    p1Color: '#22d3ee',
    p2Color: '#fb923c',
    p1Glow: 'rgba(34, 211, 238, 0.55)',
    p2Glow: 'rgba(251, 146, 60, 0.58)',
    projectile: 'breath',
    ambient: 'embers',
    dividerColor: 'rgba(251, 146, 60, 0.55)',
    bgTint: 'radial-gradient(circle at 15% 25%, rgba(34,211,238,0.24), transparent 44%), radial-gradient(circle at 85% 75%, rgba(251,146,60,0.28), transparent 44%)',
    critLabel: 'DRAGON BREATH!',
  },
  mecha: {
    id: 'mecha',
    name: 'เมคา AI',
    icon: '🤖',
    subtitle: 'พลาสมาฟ้า vs วาลคิรีม่วง',
    p1Name: 'เมคา ไททัน AI',
    p2Name: 'เมคา วาลคิรี',
    p1Sprite: './assets/mecha_p1.png',
    p2Sprite: './assets/mecha_p2.png',
    p1Color: '#38bdf8',
    p2Color: '#f472b6',
    p1Glow: 'rgba(56, 189, 248, 0.55)',
    p2Glow: 'rgba(244, 114, 182, 0.55)',
    projectile: 'laser',
    ambient: 'sparks',
    dividerColor: 'rgba(56, 189, 248, 0.52)',
    bgTint: 'radial-gradient(circle at 15% 25%, rgba(56,189,248,0.22), transparent 42%), radial-gradient(circle at 85% 75%, rgba(244,114,182,0.24), transparent 44%)',
    critLabel: 'HYPER BEAM!',
  },
  celestial: {
    id: 'celestial',
    name: 'ผู้พิทักษ์ดวงดาว',
    icon: '✨',
    subtitle: 'แสงดาวทอง vs ซากุระเนบิวลา',
    p1Name: 'ผู้พิทักษ์ดาวตก',
    p2Name: 'ภูตซากุระเวทย์',
    p1Sprite: './assets/celestial_p1.png',
    p2Sprite: './assets/celestial_p2.png',
    p1Color: '#fde047',
    p2Color: '#f9a8d4',
    p1Glow: 'rgba(253, 224, 71, 0.55)',
    p2Glow: 'rgba(249, 168, 212, 0.58)',
    projectile: 'starlight',
    ambient: 'petals',
    dividerColor: 'rgba(253, 224, 71, 0.52)',
    bgTint: 'radial-gradient(circle at 15% 25%, rgba(253,224,71,0.22), transparent 44%), radial-gradient(circle at 85% 75%, rgba(249,168,212,0.28), transparent 44%)',
    critLabel: 'STARLIGHT NOVA!',
  },
};

export const THEME_ORDER = ['mages', 'dragons', 'mecha', 'celestial'];

export function resolveTheme(idOrRandom) {
  if (idOrRandom === 'random') {
    const pick = THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];
    return ARENA_THEMES[pick];
  }
  return ARENA_THEMES[idOrRandom] || ARENA_THEMES.mages;
}
