/**
 * **가로 쪽** — `edit` 의 `set_page` + `landscape`.
 *
 * 한글은 가로를 `landscape="NARROWLY"` 로 적고 너비·높이는 세로 치수 그대로 둔다(표본 AI교과서 선정 매뉴얼의
 * 가로 구역, 드라이브 가로 대본). 그래서 치수는 안 바꾸고, 글 너비·미리보기는 바꿔서 본다.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { 문서 } from '@hwpx/doc';
import { getAttr, findAll } from '@hwpx/owpml';
import { 도구부르기, 문서방 } from '../src/index.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

async function 만들기(블록: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = sc(await 도구부르기('compose', { doc_id, blocks: 블록 }, 방));
  expect(c['ok'], JSON.stringify(c)).toBe(true);
  const 저장 = async () => {
    const 곳 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), '가로-')), 'a.hwpx');
    expect(sc(await 도구부르기('save_document', { doc_id, path: 곳 }, 방))['ok']).toBe(true);
    return 문서.열기(fs.readFileSync(곳));
  };
  return { 방, doc_id, 저장, c };
}

const 쪽들 = (d: 문서) => d.구역들.map((s) => {
  const pp = findAll(s.root, 'hp:pagePr')[0]!;
  return [getAttr(pp, 'landscape'), getAttr(pp, 'width'), getAttr(pp, 'height')];
});

describe('가로 쪽', () => {
  it('**landscape: true 면 NARROWLY, 치수는 세로 그대로** — 저장하고 다시 열어도', async () => {
    const { 방, doc_id, 저장 } = await 만들기([{ kind: 'body', text: '가로 대본' }]);
    const r = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'set_page', landscape: true }] }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const d = await 저장();
    expect(쪽들(d)).toEqual([['NARROWLY', '59528', '84186']]);
    expect(d.구역들[0]!.가로).toBe(true);
    expect(d.구역들[0]!.보이는크기).toEqual({ 너비: 84186, 높이: 59528 });
    // 다시 세로로, 이미 그러면 0
    expect((sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'set_page', landscape: false }] }, 방))['results'] as { changed: number }[])[0]!.changed).toBe(1);
    expect((sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'set_page', landscape: false }] }, 방))['results'] as { changed: number }[])[0]!.changed).toBe(0);
  });

  it('**id 를 주면 그 문단이 든 구역만** — 세로 표지 + 가로 본문', async () => {
    const { 방, doc_id, 저장, c } = await 만들기([
      { kind: 'title', text: '표지' }, { kind: 'section_break' }, { kind: 'body', text: '가로로 볼 본문' },
    ]);
    const 만든 = c['created'] as { kind: string; ids: string[] }[];
    const 본문 = 만든.find((x) => x.kind === 'body')!.ids[0]!;
    const r = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'set_page', landscape: true, id: 본문 }] }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect(쪽들(await 저장()).map((x) => x[0])).toEqual(['WIDELY', 'NARROWLY']);
  });

  it('**미리보기(HTML)도 가로로 잡는다** — @page 가 297mm × 210mm', async () => {
    const { 방, doc_id } = await 만들기([{ kind: 'body', text: '가로' }]);
    await 도구부르기('edit', { doc_id, edits: [{ op: 'set_page', landscape: true }] }, 방);
    const h = sc(await 도구부르기('render_html', { doc_id }, 방))['html'] as string;
    const m = /@page \{ size: ([\d.]+)mm ([\d.]+)mm/.exec(h)!;
    expect(Number(m[1])).toBeCloseTo(297, 0);
    expect(Number(m[2])).toBeCloseTo(210, 0);
  });

  it('**가로 구역에서는 표가 넓게 잡힌다** (글 너비가 넓다)', async () => {
    const 표 = { kind: 'table', headers: ['가', '나'], rows: [['1', '2']] };
    const 세로 = await 만들기([표]);
    const 가로 = await 만들기([{ kind: 'body', text: '앞' }]);
    await 도구부르기('edit', { doc_id: 가로.doc_id, edits: [{ op: 'set_page', landscape: true }] }, 가로.방);
    await 도구부르기('compose', { doc_id: 가로.doc_id, blocks: [표] }, 가로.방);
    const 폭 = async (d: 문서) => Number(getAttr(findAll(d.구역들[0]!.root, 'hp:sz').find((x) => x.parent?.kind === 'element' && (x.parent as { name: string }).name === 'hp:tbl')!, 'width'));
    expect(await 폭(await 가로.저장())).toBeGreaterThan(await 폭(await 세로.저장()));
  });
});
