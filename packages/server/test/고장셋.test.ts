/**
 * **고장 3건 (2026-11-25, 바이브 코딩 연수 세션이 찾음) — 재현 시험부터.**
 *
 *   1. 그림이 든 문단이 안 지워진다 — force 로도. 그림만 지울 다른 길도 없었다.
 *   2. 링크를 지울 길이 없다 — `url: "none"` 을 주면 오히려 「none」 으로 가는 링크가 하나 더 걸렸다.
 *   3. 이미 링크가 걸린 글에 다시 걸면 새 링크가 옛 링크 안에 겹쳐 들어갔다 (fieldBegin 셋이 안쪽으로).
 *
 * 재현은 가정통신문 양식 5편(그 세션 자료) 사본으로 했다 (`01-2 hwpx-mcp\기록\2026-11-25 고장 3건 재현.md`).
 * 여기서는 같은 꼴을 저장소의 기준 파일로 만든다 — 학교 양식은 저장소에 안 넣는다.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { findAll, getAttr, parseXml, type ElementNode } from '@hwpx/owpml';
import { HwpxContainer, 부품 } from '@hwpx/container';
import { 도구부르기, 문서방 } from '../src/index.js';

const 뿌리 = path.resolve(__dirname, '../../..');
const 기준 = (n: string) => path.join(뿌리, '자료', '기준파일', n);
const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

async function 열기(파일: string) {
  const 방 = new 문서방();
  const o = await 도구부르기('open_document', { path: 기준(파일) }, 방);
  const doc_id = sc(o)['doc_id'] as string;
  return { 방, doc_id, d: 방.꺼내기(doc_id)!.d };
}

/** 그 문서에서 조건에 맞는 첫 문단의 ID */
function 문단ID(d: ReturnType<문서방['꺼내기']> extends infer T ? (T extends { d: infer D } ? D : never) : never, 맞나: (p: ElementNode) => boolean): string {
  for (const s of d.구역들) for (const p of s.모든문단들) if (맞나(p.el)) return d.이름표.아이디(p.el);
  throw new Error('맞는 문단이 없다');
}

async function 저장해읽기(방: 문서방, doc_id: string) {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), '고장셋-'));
  const 곳 = path.join(자리, 'out.hwpx');
  const r = await 도구부르기('save_document', { doc_id, path: 곳 }, 방);
  expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
  const 통 = HwpxContainer.open(fs.readFileSync(곳));
  fs.rmSync(자리, { recursive: true, force: true });
  return 통;
}

// ── 1. 그림 문단 ───────────────────────────────────────────────────────────

/** 그림만 든 문단이 있는 새 문서 — compose 의 image 블록은 제 문단을 짓는다. 같은 그림을 두 번 넣을 수도 있다 */
async function 그림든문서(몇번 = 1) {
  const 통 = HwpxContainer.open(fs.readFileSync(기준('ref-image.hwpx')));
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), '고장셋-그림-'));
  const 그림곳 = path.join(자리, 'pic.png');
  fs.writeFileSync(그림곳, 통.read(통.binDataNames()[0]!));
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const 블록 = [{ kind: 'body', text: '앞 글' }, ...Array.from({ length: 몇번 }, () => ({ kind: 'image', path: 그림곳, width: 60 })), { kind: 'body', text: '뒤 글' }];
  const c = await 도구부르기('compose', { doc_id, blocks: 블록 }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  fs.rmSync(자리, { recursive: true, force: true });
  return { 방, doc_id, d: 방.꺼내기(doc_id)!.d };
}
/** 앞뒤에 글을 둔 새 문서 — 블록마다 제 문단이 생긴다 */
async function 블록문서(블록: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks: [{ kind: 'body', text: '앞 글' }, ...블록, { kind: 'body', text: '뒤 글' }] }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  return { 방, doc_id, d: 방.꺼내기(doc_id)!.d };
}
const 그림문단 = (p: ElementNode) => findAll(p, 'hp:pic').length > 0 && findAll(p, 'hp:secPr').length === 0;
const 쪽설정없음 = (p: ElementNode) => findAll(p, 'hp:secPr').length === 0;

describe('1. 그림만 든 문단을 지운다 (force)', () => {
  it('**force 면 지우고, 지운 그림 수를 답에 적는다**', async () => {
    const { 방, doc_id, d } = await 그림든문서();
    const id = 문단ID(d, 그림문단);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id, force: true }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    const 결과 = (sc(r)['results'] as { pictures_removed?: number }[])[0]!;
    expect(결과.pictures_removed).toBe(1);
  });

  it('**force 없이는 막는다** — 그림이 같이 사라진다고 말한다', async () => {
    const { 방, doc_id, d } = await 그림든문서();
    const id = 문단ID(d, 그림문단);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id }] }, 방);
    expect(sc(r)['ok']).toBe(false);
    expect(String(sc(r)['reason'])).toMatch(/그림/);
    expect(String(sc(r)['how'])).toMatch(/force/);
  });

  it('**안 쓰게 된 그림 파일(BinData)과 manifest 항목을 치운다** — 저장한 파일에 안 남는다', async () => {
    const { 방, doc_id, d } = await 그림든문서();
    expect(d.컨테이너.binDataNames().length).toBe(1);
    const id = 문단ID(d, 그림문단);
    await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id, force: true }] }, 방);
    const 통 = await 저장해읽기(방, doc_id);
    expect(통.binDataNames()).toEqual([]);
    expect(통.readText(부품.manifest)).not.toMatch(/BinData\//);
    expect(통.검사()).toEqual([]);
  });

  it('**다른 데서 같은 그림을 쓰면 그림 파일은 남긴다**', async () => {
    const { 방, doc_id, d } = await 그림든문서(2);
    expect(d.컨테이너.binDataNames().length).toBe(1);
    const id = 문단ID(d, 그림문단);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id, force: true }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    const 통 = await 저장해읽기(방, doc_id);
    expect(통.binDataNames().length).toBe(1);
    expect(통.검사()).toEqual([]);
  });

  it('**표가 든 문단은 force 로도 지금처럼 막는다**', async () => {
    const { 방, doc_id, d } = await 블록문서([{ kind: 'table', headers: ['가', '나'], rows: [['1', '2']] }]);
    const id = 문단ID(d, (p) => findAll(p, 'hp:tbl').length > 0 && 쪽설정없음(p));
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id, force: true }] }, 방);
    expect(sc(r)['ok']).toBe(false);
    expect(String(sc(r)['reason'])).toMatch(/hp:tbl/);
  });

  it('**도형(글상자)이 든 문단은 force 로도 지금처럼 막는다**', async () => {
    const { 방, doc_id, d } = await 블록문서([{ kind: 'shape', text: '글상자' }]);
    const id = 문단ID(d, (p) => (findAll(p, 'hp:rect').length > 0 || findAll(p, 'hp:ellipse').length > 0) && 쪽설정없음(p));
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'delete_paragraph', id, force: true }] }, 방);
    expect(sc(r)['ok']).toBe(false);
  });
});

// ── 2·3. 링크 ──────────────────────────────────────────────────────────────

function 링크들(통: HwpxContainer): { 시작: number; 끝: number; 주소: string[] } {
  const xml = 통.sectionNames().map((n) => 통.readText(n)).join('');
  const doc = parseXml(xml.replace(/<\?xml[^>]*\?>/g, '').replace(/^/, '<r>').concat('</r>'));
  const 시작들 = findAll(doc.root, 'hp:fieldBegin').filter((e) => getAttr(e, 'type') === 'HYPERLINK');
  const 주소 = 시작들.map((e) => {
    const c = findAll(e, 'hp:stringParam').find((x) => getAttr(x, 'name') === 'Command');
    return c ? c.children.map((t) => (t as { raw?: string }).raw ?? '').join('') : '';
  });
  return { 시작: 시작들.length, 끝: findAll(doc.root, 'hp:fieldEnd').length, 주소 };
}

async function 링크건문서() {
  const { 방, doc_id, d } = await 열기('ref-text-basic.hwpx');
  const 글 = (p: ElementNode) => findAll(p, 'hp:t').some((t) => t.children.length > 0) && findAll(p, 'hp:secPr').length === 0;
  const id = 문단ID(d, 글);
  const 본글 = (sc(await 도구부르기('get_content', { doc_id, id }, 방))['text'] as string);
  const 어구 = 본글.trim().slice(0, 3);
  return { 방, doc_id, id, 어구, 본글 };
}

describe('2. 링크를 푼다 (url: "none")', () => {
  it('**url: "none" 이면 그 어구의 링크를 풀고 글은 남긴다**', async () => {
    const { 방, doc_id, id, 어구, 본글 } = await 링크건문서();
    await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 어구, url: 'https://a.example/' }] }, 방);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 어구, url: 'none' }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    const 통 = await 저장해읽기(방, doc_id);
    expect(링크들(통)).toEqual({ 시작: 0, 끝: 0, 주소: [] });
    const 다시 = sc(await 도구부르기('get_content', { doc_id, id }, 방))['text'];
    expect(다시).toBe(본글);
  });

  it('**「none」 으로 가는 링크를 새로 걸지 않는다** — 링크가 없는 어구면 까닭을 말한다', async () => {
    const { 방, doc_id, id, 어구 } = await 링크건문서();
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 어구, url: 'none' }] }, 방);
    expect(sc(r)['ok']).toBe(false);
    expect(String(sc(r)['reason'])).toMatch(/링크가 없/);
    const 통 = await 저장해읽기(방, doc_id).catch(() => undefined);
    if (통) expect(링크들(통).주소).not.toContain('none');
  });
});

describe('3. 걸린 링크에 다시 걸어도 겹치지 않는다', () => {
  it('**같은 어구를 덮는 링크면 주소만 바꾼다** — 시작·끝 표시는 하나씩', async () => {
    const { 방, doc_id, id, 어구 } = await 링크건문서();
    await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 어구, url: 'https://a.example/' }] }, 방);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 어구, url: 'https://b.example/' }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    const 통 = await 저장해읽기(방, doc_id);
    expect(링크들(통)).toEqual({ 시작: 1, 끝: 1, 주소: ['https://b.example/'] });
  });

  it('**더 넓게 걸친 링크 안의 일부에 걸면 까닭을 말하고 거절한다**', async () => {
    const { 방, doc_id, id, 본글 } = await 링크건문서();
    const 넓게 = 본글.trim().slice(0, 6);
    const 좁게 = 넓게.slice(1, 3);
    await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 넓게, url: 'https://a.example/' }] }, 방);
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'set_link', id, find: 좁게, url: 'https://b.example/' }] }, 방);
    expect(sc(r)['ok']).toBe(false);
    expect(String(sc(r)['reason'])).toMatch(/이미 링크/);
    const 통 = await 저장해읽기(방, doc_id);
    expect(링크들(통)).toEqual({ 시작: 1, 끝: 1, 주소: ['https://a.example/'] });
  });
});
