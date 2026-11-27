/**
 * **읽기 회귀 — 전체 글(`get_content`, id 없이)을 두 판으로 내어 견준다.**
 *
 *   node 검증/읽기회귀.mjs <옛 서버.mjs> <새 서버.mjs> [파일·폴더 …]
 *
 * 문서마다 셋 가운데 하나로 센다 (kordoc 의 「오름/내림/하락 0」 보고를 본떴다):
 *
 *   - **나아짐**: 옛 글의 줄이 다 새 글에 있고, 글이 달라졌다 (표 짜임이 생겼다)
 *   - **그대로**: 두 글이 바이트까지 같다 (표 없는 문서는 이래야 한다)
 *   - **나빠짐**: 옛 글에 있던 줄이 새 글에 없다 — **0 이어야 한다**
 *
 * 견줄 때 새 글의 표 표기(`줄번호|칸|칸`, `<br>`, `|`, `<`·`^`)는 풀어서 본다. 빈칸은 하나로 친다.\|`, `←`·`↑`)는 풀어서 본다. 빈칸은 하나로 친다.
 * 파일을 안 주면 저장소의 기준 파일·공개 표본·(있으면) 로컬 표본을 본다. 글은 화면에 안 찍는다 — 수만 찍는다.
 * 끝 코드: 나빠짐이 있으면 1.
 */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const 뿌리 = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [옛, 새, ...준것] = process.argv.slice(2);
if (!옛 || !새) { console.log('쓰는 법: node 검증/읽기회귀.mjs <옛 서버.mjs> <새 서버.mjs> [파일·폴더 …]'); process.exit(2); }

function 모으기(길) {
  if (!fs.existsSync(길)) return [];
  if (fs.statSync(길).isDirectory()) return fs.readdirSync(길).sort().flatMap((n) => 모으기(path.join(길, n)));
  return /\.(hwpx|hwp)$/i.test(길) ? [길] : [];
}
const 파일들 = (준것.length ? 준것 : ['자료/기준파일', '자료/표본/공개', '자료/표본/로컬'].map((d) => path.join(뿌리, d))).flatMap(모으기);

function 띄우기(exe) {
  const p = spawn(process.execPath, [exe], { stdio: ['pipe', 'pipe', 'ignore'] });
  let 남은 = ''; const 기다림 = new Map(); let n = 0;
  p.stdout.setEncoding('utf8');   // 조각 경계에서 한글 한 글자가 깨지지 않게 (안 하면 「빠졌다」 로 잘못 센다)
  p.stdout.on('data', (d) => {
    남은 += d; let i;
    while ((i = 남은.indexOf('\n')) >= 0) {
      const 줄 = 남은.slice(0, i); 남은 = 남은.slice(i + 1);
      if (!줄.trim()) continue;
      const m = JSON.parse(줄); 기다림.get(m.id)?.(m); 기다림.delete(m.id);
    }
  });
  const 부르기 = (method, params) => new Promise((r) => { const id = ++n; 기다림.set(id, r); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const 도구 = async (name, args) => (await 부르기('tools/call', { name, arguments: args })).result.structuredContent ?? {};
  return { 부르기, 도구, 끄기: () => p.kill() };
}
async function 전체글들(exe) {
  const s = 띄우기(exe);
  await s.부르기('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: '읽기회귀', version: '0' } });
  const 글 = new Map();
  for (const f of 파일들) {
    const o = await s.도구('open_document', { path: f, read_only: true, ...(/\.hwp$/i.test(f) ? { convert: 'builtin' } : {}) });
    if (!o.doc_id) { 글.set(f, undefined); continue; }
    const t0 = performance.now();
    const c = await s.도구('get_content', { doc_id: o.doc_id });
    글.set(f, { text: c.text ?? '', 바이트: Buffer.byteLength(JSON.stringify(c)), ms: performance.now() - t0 });
    await s.도구('close_document', { doc_id: o.doc_id });
  }
  s.끄기();
  return 글;
}

const 한칸 = (s) => s.replace(/[\s 　]+/g, ' ').trim();
/** 새 글의 표 표기를 푼다 — 줄 번호·칸 가름·합친 자리 표시를 걷고 칸마다 한 줄로 */
function 풀기(글) {
  return 글.split('\n').flatMap((줄) => {
    const m = /^(\d+)(?:~\d+)?\|(.*)$/.exec(줄);
    if (!m) return [줄];
    // `\|` 는 글자 | 다 — 칸 가름이 아니다. 잠깐 딴 글자로 바꿔 놓고 가른다
    const 칸들 = m[2].split('\\|').join('\u0001').split('|').map((칸) => 칸.split('\u0001').join('|'));
    return 칸들.flatMap((칸) => (칸 === '<' || 칸 === '^' ? [] : (/^\\[<^>]/.test(칸) ? 칸.slice(1) : 칸).split('<br>')));
  }).map(한칸).join('\n');
}

const 옛글 = await 전체글들(옛);
const 새글 = await 전체글들(새);
let 나아짐 = 0, 그대로 = 0, 나빠짐 = 0, 못엶 = 0, 옛합 = 0, 새합 = 0, 옛ms = 0, 새ms = 0;
for (const f of 파일들) {
  const a = 옛글.get(f), b = 새글.get(f);
  if (!a || !b) { 못엶++; if (!!a !== !!b) { 나빠짐++; console.log(`  ✗ ${path.basename(f)}: 한쪽만 열었다 (옛 ${!!a} · 새 ${!!b})`); } continue; }
  옛합 += a.바이트; 새합 += b.바이트; 옛ms += a.ms; 새ms += b.ms;
  if (a.text === b.text) { 그대로++; continue; }
  const 풀린 = `\n${풀기(b.text)}\n`;
  const 빠진 = a.text.split('\n').map(한칸).filter((줄) => 줄 && !풀린.includes(줄));
  if (빠진.length) { 나빠짐++; console.log(`  ✗ ${path.basename(f)}: 옛 글의 ${빠진.length}줄이 새 글에 없다 (첫 줄 ${빠진[0].length}자)`); }
  else 나아짐++;
}
console.log(`문서 ${파일들.length}편 — 나아짐 ${나아짐} · 그대로 ${그대로} · 나빠짐 ${나빠짐}${못엶 ? ` · 둘 다 못 엶 ${못엶 - 나빠짐}` : ''}`);
console.log(`전체 글 답 크기 합: 옛 ${옛합.toLocaleString()}바이트 → 새 ${새합.toLocaleString()}바이트 (${옛합 ? ((새합 - 옛합) / 옛합 * 100).toFixed(1) : 0}%) · 걸린 때 옛 ${옛ms.toFixed(0)}ms → 새 ${새ms.toFixed(0)}ms`);
process.exit(나빠짐 ? 1 : 0);
