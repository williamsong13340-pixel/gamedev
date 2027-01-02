// 房间设置：只有几条规则可以改。房间和一部手机玩共用
import { RULES } from './engine.js';

export const TIMES = { nameSec: [0, 120, 180, 300], voteSec: [0, 30, 60], pickSec: [0, 30, 60] };

// 在 rules 上改动，返回新的规则；乱写的不理
export function configure(rules, patch) {
  const out = { ...RULES, ...rules };
  for (const k in patch || {}) {
    const v = patch[k];
    if (k === 'solo' || !Object.prototype.hasOwnProperty.call(RULES, k) || typeof v !== typeof RULES[k]) continue;
    if (TIMES[k] && !TIMES[k].includes(v)) continue;
    out[k] = v;
  }
  return out;
}
