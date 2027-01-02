// 把所有台词写成一个 lines.json，给配音用：node tools/lines.mjs 输出文件
// 有几个字的读音机器会念错，这里换成同音的字（只影响录音，屏幕上的字不变）
import fs from 'node:fs';
import { allLineKeys, lineText } from '../web/core/lines.js';

const SAY = [[/奸相/g, '奸象'], [/数到三/g, '鼠到三'], [/(?<!\d)1号/g, '衣号']];
const out = {};
for (const k of allLineKeys()) out[k] = SAY.reduce((t, [a, b]) => t.replace(a, b), lineText(k));
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, '句');
