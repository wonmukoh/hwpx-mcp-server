/**
 * **save_document 의 format: hwp·pdf·png 를 한글로 실제로 내 본다.**
 *
 *   node 검증/한글내보내기.mjs [--켜둔한글괜찮음]
 *
 * 한글이 있어야 한다. 사용자가 한글을 쓰는 중이면 안 띄운다 (`한글지키기.mjs` 의 문턱).
 * 기준 HWPX 넷을 열어 셋으로 내고 본다:
 *   - hwp: 우리 `HWP읽기`(한글 없이)로 다시 읽어 글이 원본과 같은지
 *   - pdf: `%PDF` 로 시작하는지
 *   - png: 쪽 수만큼 나왔는지, PNG 머리가 맞는지
 *   - 원본 HWPX 바이트가 그대로인지, 끝나고 남은 자동화 한글이 없는지
 * 낸 파일은 임시 폴더에만 둔다.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 한글띄워도되나, 한글살피기 } from './한글지키기.mjs';

const 뿌리 = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const 막힘 = 한글띄워도되나({ 켜둔한글괜찮음: process.argv.includes('--켜둔한글괜찮음') });
if (막힘) { console.error(`✗ ${막힘}`); process.exit(2); }

const B = (p) => pathToFileURL(path.join(뿌리, '검증', '.빌드전체', 'packages', p, 'src', 'index.js')).href;
const { 문서방, 도구부르기 } = await import(B('server'));
const { HWP읽기, HWP날글 } = await import(B('hwpx'));
const { 곁글인가 } = await import(B('doc'));

const 표본들 = ['ref-text-basic', 'ref-table-merge', 'ref-section-break', 'ref-image'];
const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-내보내기-'));
const 납작 = (s) => s.replace(/\s+/g, '').replace(/\|/g, '');
const 해시 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const 전자동화 = 한글살피기().자동화.map((x) => x.pid);
let 탈 = 0;
const 보기 = (말, 됐나) => { console.log(`  ${됐나 ? '○' : '✗'} ${말}`); if (!됐나) 탈++; };

for (const 이름 of 표본들) {
  const 원본 = path.join(뿌리, '자료', '기준파일', `${이름}.hwpx`);
  const 전 = 해시(원본);
  const 방 = new 문서방();
  const o = await 도구부르기('open_document', { path: 원본, read_only: true }, 방);
  const doc_id = o.structuredContent.doc_id;
  // 글만 견준다 — `get_content` 의 전체 글은 0.11.0 부터 표 표기(`[tbl_… 3×3]` · `0||<|`)가 들어 있어
  // 한글이 낸 .hwp 의 날글과 글자가 안 맞는다. 문서 층에서 문단 글을 그대로 모은다 (전에 `get_content` 가 내던 꼴).
  const 원글 = 방.꺼내기(doc_id).d.구역들
    .flatMap((s) => s.모든문단들.filter((p) => !곁글인가(p.el)).map((p) => p.글)).join('\n');
  console.log(`${이름}`);

  const h = await 도구부르기('save_document', { doc_id, path: path.join(임시, `${이름}.hwp`), format: 'hwp' }, 방);
  if (h.isError) 보기(`hwp: ${h.content[0].text}`, false);
  else {
    const 다시 = HWP읽기(fs.readFileSync(h.structuredContent.path));
    보기(`hwp ${h.structuredContent.bytes}바이트, ${h.structuredContent.pages}쪽 — 한글 없이 다시 읽은 글이 원본과 같다`, 납작(HWP날글(다시)) === 납작(원글));
  }

  const p = await 도구부르기('save_document', { doc_id, path: path.join(임시, `${이름}.pdf`), format: 'pdf' }, 방);
  if (p.isError) 보기(`pdf: ${p.content[0].text}`, false);
  else 보기(`pdf ${p.structuredContent.bytes}바이트 — %PDF 로 시작한다`, fs.readFileSync(p.structuredContent.path).subarray(0, 4).toString('latin1') === '%PDF');

  const g = await 도구부르기('save_document', { doc_id, path: path.join(임시, `${이름}.png`), format: 'png' }, 방);
  if (g.isError) 보기(`png: ${g.content[0].text}`, false);
  else {
    const 들 = g.structuredContent.files;
    const 머리맞나 = 들.every((f) => fs.readFileSync(f).subarray(1, 4).toString('latin1') === 'PNG');
    보기(`png ${들.length}장 (${g.structuredContent.pages}쪽) — 쪽 수만큼, PNG 머리가 맞다`, 들.length === g.structuredContent.pages && 머리맞나);
    // **쪽 크기도 본다** — 2026-11-26 에 머리만 보다가 388×18 흰 그림을 「됐다」 로 넘겼다
    const 크기들 = 들.map((f) => { const b = fs.readFileSync(f); return `${b.readUInt32BE(16)}×${b.readUInt32BE(20)}`; });
    보기(`png 쪽 크기 ${크기들.join(', ')} — 쪽 크기와 맞다 (notes 없음)`, !g.structuredContent.notes);
  }
  보기('원본 HWPX 바이트가 그대로다', 해시(원본) === 전);
}

const 남은것 = 한글살피기().자동화.filter((x) => !전자동화.includes(x.pid));
보기(`남은 자동화 한글 없음 (${남은것.map((x) => x.pid).join(', ') || '0개'})`, 남은것.length === 0);
console.log(`낸 파일: ${임시}`);
process.exit(탈 ? 1 : 0);
