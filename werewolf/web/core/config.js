// 房间设置：几个人、哪副板子、哪些规则。房间和一部手机玩共用
import { RULES, GameError } from './engine.js';
import { BOARDS, OTHER_COUNTS, sortDeck } from './boards.js';

const ENUM = { win: ['city', 'edge'], witchSelf: ['first', 'never', 'always'], talk: ['turns', 'free'], pace: ['voice', 'fast'] };

export const firstConfig = () => ({ n: 6, board: 'classic', roles: BOARDS[0].roles, rules: { ...RULES } });

// 在 cfg 上改动，返回新的设置
export function configure(cfg, b) {
  const n = b.n === undefined ? cfg.n : +b.n;
  if (!(Number.isInteger(n) && n >= 5 && n <= 10)) throw new GameError('人数要在 5 到 10 之间');
  const rules = { ...cfg.rules };
  let { board, roles } = cfg;
  if (b.board !== undefined || n !== cfg.n) {
    const own = b.board === 'custom' || b.board === 'random';
    const preset = !own && n === 6 ? BOARDS.find(x => x.id === b.board) || BOARDS[0] : null;
    board = own ? b.board : preset ? preset.id : 'std';
    roles = b.board === 'custom' ? sortDeck((Array.isArray(b.roles) ? b.roles : []).map(String).slice(0, 14)) : b.board === 'random' ? [] : preset ? preset.roles : OTHER_COUNTS[n];
    const was = BOARDS.find(x => x.id === cfg.board);
    for (const k in was && was.rules) if (rules[k] === was.rules[k]) rules[k] = RULES[k]; // 只收回上一副板子自己带的规则，法官改过的留着
    Object.assign(rules, preset && preset.rules);
  }
  for (const k in b.rules || {}) {
    const v = b.rules[k];
    if (k === 'solo' || !Object.prototype.hasOwnProperty.call(RULES, k) || typeof v !== typeof RULES[k]) continue;
    if (ENUM[k] ? !ENUM[k].includes(v) : typeof v === 'number' && !(v >= 0 && v <= 1800)) continue;
    rules[k] = typeof v === 'number' ? Math.round(v) : v;
  }
  return { n, board, roles, rules };
}
