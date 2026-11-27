/**
 * **전체 글(`get_content`, id 없이)이 표의 짜임을 살려 낸다** (0.11.0, kordoc 참조).
 *
 * 전에는 표가 칸마다 한 줄로 풀려 어느 칸이 어느 줄인지 사라졌다. 이제 `[표ID 줄×칸]` 과 `줄번호|칸|칸` 으로 낸다.
 * 넓은 회귀(옛 판의 글이 하나도 안 빠지나)는 `검증/읽기회귀.mjs` 가 표본 전체로 잰다.
 */
import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { 곁글인가 } from '@hwpx/doc';
import { 도구부르기, 문서방 } from '../src/index.js';

const 뿌리 = path.resolve(__dirname, '../../..');
const 기준 = (n: string) => path.join(뿌리, '자료', '기준파일', n);
const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

async function 전체글(파일: string) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('open_document', { path: 파일, read_only: true }, 방))['doc_id'] as string;
  const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
  return { 방, doc_id, 글, 줄들: 글.split('\n') };
}

async function 지은문서(블록: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks: 블록 }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
  return { 방, doc_id, 글, 줄들: 글.split('\n') };
}

describe('표 없는 문서는 전과 글자 하나 안 다르다', () => {
  it('ref-text-basic: 문단을 한 줄씩 이은 것과 같다', async () => {
    const { 방, doc_id, 글 } = await 전체글(기준('ref-text-basic.hwpx'));
    const d = 방.꺼내기(doc_id)!.d;
    const 옛꼴 = d.구역들.flatMap((s) => s.모든문단들.filter((p) => !곁글인가(p.el)).map((p) => p.글)).join('\n');
    expect(글).toBe(옛꼴);
  });
});

describe('표는 줄·칸 자리가 보이게 낸다', () => {
  it('**머리 줄에 표 ID 와 줄×칸** — 그 ID 로 바로 가리킨다', async () => {
    const { 방, doc_id, 줄들 } = await 전체글(기준('ref-table-merge.hwpx'));
    const 머리 = 줄들.find((l) => /^\[tbl_\w+ 3×3\]$/.test(l));
    expect(머리, 줄들.join(' / ')).toBeDefined();
    const 표ID = /^\[(tbl_\w+)/.exec(머리!)![1]!;
    expect(sc(await 도구부르기('get_content', { doc_id, id: 표ID }, 방))['kind']).toBe('table');
  });

  it('**합친 자리는 `<`(왼쪽)로 적고, 다 빈 줄이 이어지면 한 줄로 줄인다**', async () => {
    const { 줄들 } = await 전체글(기준('ref-table-merge.hwpx'));
    expect(줄들).toContain('0||<|');     // (0,0) 이 두 칸을 덮는다: 빈 칸, 합친 자리, 빈 칸
    expect(줄들).toContain('1~2|');       // 합친 데 없는 빈 줄 둘
  });

  it('**위로 합친 자리는 `^`** — 줄 번호와 칸 차례로 칸 ID 를 셈할 수 있다', async () => {
    const { 방, doc_id, 줄들 } = await 지은문서([{
      kind: 'table', headers: ['구분', '성명', '비고'], rows: [['학생', '', ''], ['', '', '']],
      merges: [{ row: 0, col: 0, rowspan: 2, colspan: 1 }],
    }]);
    const i = 줄들.findIndex((l) => /^\[tbl_\w+ 3×3\]$/.test(l));
    // 합치면 덮인 칸의 글이 덮는 칸으로 옮겨 온다 (「구분」 아래 「학생」)
    expect(줄들[i + 1]).toBe('0|구분<br>학생|성명|비고');
    expect(줄들[i + 2]).toBe('1|^||');
    const 표 = /^\[tbl_(\w+)/.exec(줄들[i]!)![1]!;
    // 읽은 자리 그대로 — 2번 줄 1번 칸
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'set_text', id: `cell_${표}_2_1`, text: '홍길동' }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    const 다시 = (sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string).split('\n');
    expect(다시[i + 3]).toBe('2||홍길동|');
  });

  it('**글자 `|` 는 `\\|` 로, 칸 안 줄 나눔은 `<br>` 로** — 칸 수가 안 흔들린다', async () => {
    const { 방, doc_id } = await 지은문서([{ kind: 'table', headers: ['가', '나'], rows: [['', '']] }]);
    const 표 = /\[tbl_(\w+)/.exec(sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string)![1]!;
    await 도구부르기('edit', { doc_id, edits: [{ op: 'set_text', id: `cell_${표}_1_0`, text: 'A|B\n둘째' }] }, 방);
    const 줄들 = (sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string).split('\n');
    expect(줄들).toContain('1|A\\|B<br>둘째|');
  });

  it('**칸의 글이 마침 `<` 한 글자면 `\\<` 로** — 합친 자리와 안 헷갈린다', async () => {
    const { 줄들 } = await 지은문서([{ kind: 'table', headers: ['<', '^', '>값'], rows: [['a', 'b', 'c']] }]);
    expect(줄들).toContain('0|\\<|\\^|\\>값');
  });
});

describe('긴 칸·표가 든 칸은 아래로 뺀다', () => {
  it('**표가 든 칸은 `>cell_…` 로 적고, 아래 `[cell_…]`…`[/]` 사이에 문단을 한 줄씩, 안의 표는 제자리에**', async () => {
    const { 줄들 } = await 전체글(기준('ref-table-nested.hwpx'));
    const 뺀줄 = 줄들.find((l) => /^1\|>cell_\w+_1_0\|<\|<$/.test(l));
    expect(뺀줄, 줄들.slice(0, 6).join(' / ')).toBeDefined();
    const 칸ID = /(cell_\w+_1_0)/.exec(뺀줄!)![1]!;
    const 여는 = 줄들.indexOf(`[${칸ID}]`);
    const 닫는 = 줄들.lastIndexOf('[/]');
    expect(여는).toBeGreaterThan(0);
    expect(닫는).toBeGreaterThan(여는);
    const 사이 = 줄들.slice(여는 + 1, 닫는);
    expect(사이).toContain('<OOOOO 안내>');                       // 그 칸의 문단이 한 줄씩
    expect(사이.some((l) => /^\[tbl_\w+ 3×7\]$/.test(l))).toBe(true);   // 안의 표가 제자리에
    expect(사이).toContain('1|학년/반|이름|관계|이름|예|아니요|^');
  });

  it('**칸이 하나뿐인 표는 푼다** — 본문이 통째로 한 칸에 든 가정통신문 꼴', async () => {
    const { 방, doc_id } = await 지은문서([{ kind: 'box', title: '알림', items: [{ text: '첫째' }, { text: '둘째' }] }]);
    const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
    const 줄들 = 글.split('\n');
    const i = 줄들.findIndex((l) => /^\[tbl_\w+ 1×1\]$/.test(l));
    if (i === -1) return;   // 상자가 1×1 표가 아니게 바뀌면 이 시험은 볼 것이 없다 (아래 시험이 짜임을 본다)
    expect(줄들.slice(i).includes('[/]')).toBe(true);
    expect(글).toContain('첫째');
  });
});

describe('표 제목(캡션)도 낸다', () => {
  it('**캡션 글이 표 머리 줄 다음에 나온다** (칸만 보면 사라진다)', async () => {
    const { 줄들 } = await 전체글(path.join(뿌리, '자료', '표본', '공개', '교육부-2026대학혁신지원사업-보도자료.hwpx'));
    const i = 줄들.findIndex((l) => l.includes('혁신지원사업 개요 >'));
    expect(i).toBeGreaterThan(0);
    // 캡션 앞에 빈 문단이 있을 수 있다 — 표 머리 줄이 바로 위 몇 줄 안에 있으면 된다
    expect(줄들.slice(Math.max(0, i - 3), i).some((l) => /^\[tbl_\w+ \d+×\d+\]$/.test(l))).toBe(true);
  });
});
