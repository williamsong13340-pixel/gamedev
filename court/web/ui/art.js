// 临时的画（画风定下来以后换掉）
const box = (t, c) => `<svg viewBox="0 0 60 80"><rect x="2" y="2" width="56" height="76" fill="${c}"/><text x="30" y="46" font-size="18" text-anchor="middle" fill="#fff">${t}</text></svg>`;
export const figure = r => box({ zhong: '忠', chen: '奸', xiang: '相' }[r], { zhong: '#2f5d50', chen: '#7a3b2e', xiang: '#4b1f1a' }[r]);
export const cardBack = () => box('背', '#553');
export const memorial = k => box({ good: '良', bad: '奸', back: '折' }[k], { good: '#2f7d60', bad: '#7a2b2e', back: '#775' }[k]);
export const stamp = y => box(y ? '准' : '否', y ? '#a33' : '#333');
export const seal = () => box('印', '#a33');
export const hat = () => box('帽', '#333');
export const power = k => box({ peek: '看', check: '查', pass: '传', exile: '流', veto: '压', end: '终' }[k] || '?', '#665');
export const hero = () => box('画', '#a55');
