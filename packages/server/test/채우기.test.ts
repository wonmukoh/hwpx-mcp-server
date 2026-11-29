/**
 * **라벨로 채운다 — `edit` 의 `fill`** (0.11.0, kordoc 참조).
 *
 * 값 칸에는 ID 를 알려 줄 글이 없다. 라벨만 주면 옆 빈 칸에 넣는다 — **한 곳으로 정해질 때만.**
 */
import { describe, expect, it } from 'vitest';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 라벨꼴, 빈값인가 } from '../src/채우기.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

async function 표문서(표들: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks: 표들.map((t) => ({ kind: 'table', ...t })) }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  const 채우기 = async (edits: Record<string, unknown>[]) => sc(await 도구부르기('edit', { doc_id, edits }, 방));
  const 글 = async () => (sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string).split('\n');
  return { 방, doc_id, 채우기, 글 };
}

describe('라벨 견주기', () => {
  it('빈칸(전각 포함)과 끝의 쌍점을 안 가린다 — 「성  명 :」 = 「성명」', () => {
    expect(라벨꼴('성  명 :')).toBe('성명');
    expect(라벨꼴('성　명：')).toBe('성명');
    expect(라벨꼴('연락처(핸드폰)')).toBe('연락처(핸드폰)');
  });
  it('빈 값 — 빈칸·밑줄·괄호·자리표시 동그라미만 있으면 비었다', () => {
    for (const s of ['', '   ', '____', '(      )', '○○○', ' - ']) expect(빈값인가(s), s).toBe(true);
    for (const s of ['홍길동', '0', '□', 'O']) expect(빈값인가(s), s).toBe(false);
  });
});

describe('fill — 라벨 옆 빈 칸에 넣는다', () => {
  it('**오른쪽 칸에 넣고, 넣은 칸을 답한다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성명', '', '연락처', ''], rows: [['주소', '', '', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }, { op: 'fill', find: '연락처', text: '010-1234-5678' }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const 결과 = r['results'] as { id: string; note: string }[];
    // 답의 id 가 넣은 칸이고, note 가 어느 라벨의 어느 쪽인지다
    expect(결과[0]!.id).toMatch(/^cell_\w+_0_1$/);
    expect(결과[0]!.note).toMatch(/^cell_\w+_0_0 의 오른쪽$/);
    expect(await 글()).toContain('0|성명|홍길동|연락처|010-1234-5678');
  });

  it('**라벨의 빈칸·쌍점이 달라도 찾는다** — 양식은 「성  명」 으로 벌려 쓴다', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성  명 :', ''], rows: [['', '']] }]);
    expect((await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]))['ok']).toBe(true);
    expect(await 글()).toContain('0|성  명 :|홍길동');
  });

  it('**오른쪽이 없거나 차 있으면 아래 칸에** — 머리 줄 아래에 값을 쓰는 표', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['학년/반', '이름'], rows: [['', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '학년/반', text: '6-1' }, { op: 'fill', find: '이름', text: '홍길동' }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect((r['results'] as { note: string }[])[0]!.note).toMatch(/의 아래$/);
    expect(await 글()).toContain('1|6-1|홍길동');
  });

  it('**자리표시(○○○)가 든 칸은 빈 칸으로 본다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['담당', '○○○'], rows: [['', '']] }]);
    expect((await 채우기([{ op: 'fill', find: '담당', text: '김교사' }]))['ok']).toBe(true);
    expect(await 글()).toContain('0|담당|김교사');
  });

  it('**합친 라벨 칸 — 덮은 칸 다음에서 값 칸을 찾는다**', async () => {
    const { 채우기, 글 } = await 표문서([{
      headers: ['보호자', '', ''], rows: [['', '', '']], merges: [{ row: 0, col: 0, rowspan: 1, colspan: 2 }],
    }]);
    const r = await 채우기([{ op: 'fill', find: '보호자', text: '홍길동' }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect(await 글()).toContain('0|보호자|<|홍길동');
  });
});

describe('fill — 남의 칸을 덮지 않는다', () => {
  it('**라벨이 여러 곳이면 넣지 않고 후보 칸을 준다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성명', ''], rows: [['성명', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]);
    expect(r['ok']).toBe(false);
    expect(String(r['reason'])).toMatch(/2곳/);
    expect(String(r['how'])).toMatch(/cell_\w+_0_1 .*cell_\w+_1_1/);
    expect((await 글()).join('\n')).not.toContain('홍길동');
  });

  it('**id 로 표를 좁히면 그 표에서만 찾는다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성명', ''], rows: [['', '']] }, { headers: ['성명', ''], rows: [['', '']] }]);
    const 표들 = (await 글()).filter((l) => /^\[tbl_/.test(l)).map((l) => /^\[(tbl_\w+)/.exec(l)![1]!);
    expect(표들).toHaveLength(2);
    expect((await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]))['ok']).toBe(false);
    const r = await 채우기([{ op: 'fill', id: 표들[1], find: '성명', text: '홍길동' }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect((r['results'] as { id: string }[])[0]!.id).toBe(`cell_${표들[1]!.slice(4)}_0_1`);
  });

  it('**값 칸이 차 있으면 넣지 않고 무엇이 들었는지 말한다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성명', '김철수'], rows: [['비고', '없음']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]);
    expect(r['ok']).toBe(false);
    expect(String(r['how'])).toMatch(/오른쪽 cell_\w+_0_1 «김철수»/);
    expect((await 글()).join('\n')).toContain('김철수');
  });

  it('**라벨이 글 가운데 있으면 그 칸을 알려 준다** — 「이름 :      」 한 줄', async () => {
    const { 채우기 } = await 표문서([{ headers: ['학년   반   이름 :', ''], rows: [['', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '이름', text: '홍길동' }]);
    expect(r['ok']).toBe(false);
    expect(String(r['how'])).toMatch(/cell_\w+_0_0/);
  });

  it('없는 라벨은 못 찾았다고 한다. id 가 표가 아니면 거절한다', async () => {
    const { 채우기 } = await 표문서([{ headers: ['성명', ''], rows: [['', '']] }]);
    expect((await 채우기([{ op: 'fill', find: '없는말', text: 'x' }]))['ok']).toBe(false);
    const r = await 채우기([{ op: 'fill', id: 'p_abc', find: '성명', text: 'x' }]);
    expect(r['ok']).toBe(false);
    expect(String(r['reason'])).toMatch(/표 ID/);
  });

  it('**묶음 가운데서 못 넣으면 거기서 멈추고 앞의 것은 남는다** (edit 의 다른 op 과 같다)', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['성명', '', '연락처', ''], rows: [['', '', '', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }, { op: 'fill', find: '없는말', text: 'x' }, { op: 'fill', find: '연락처', text: '010' }]);
    expect(r['ok']).toBe(false);
    expect(r['done']).toBe(1);
    expect(await 글()).toContain('0|성명|홍길동|연락처|');
  });
});

describe('fill — down: 명부 한 열을 한 번에', () => {
  it('**라벨 아래 빈 칸에 줄마다 차례로 넣는다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['번호', '성명', '비고'], rows: [['1', '', ''], ['2', '', ''], ['3', '', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '김가\n이나\n박다', down: true }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect((r['results'] as { id: string; note: string }[])[0]!.note).toMatch(/아래 3칸/);
    const 줄 = await 글();
    expect(줄).toContain('1|1|김가|');
    expect(줄).toContain('3|3|박다|');
  });

  it('**빈 칸이 모자라면 하나도 안 넣는다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['번호', '성명'], rows: [['1', ''], ['2', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '가\n나\n다', down: true }]);
    expect(r['ok']).toBe(false);
    expect(String(r['reason'])).toMatch(/2개라 값 3개/);
    expect(await 글()).toContain('1|1|');
  });

  it('**이미 찬 칸은 건너뛰고 처음 빈 칸부터, 「계」 줄은 안 채운다**', async () => {
    const { 채우기, 글 } = await 표문서([{ headers: ['구분', '성명'], rows: [['1', '홍길동'], ['2', ''], ['3', ''], ['계', '']] }]);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '가\n나', down: true }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const 줄 = await 글();
    expect(줄).toContain('1|1|홍길동');
    expect(줄).toContain('2|2|가');
    expect(줄).toContain('3|3|나');
    const r2 = await 채우기([{ op: 'fill', find: '성명', text: '다', down: true }]);
    expect(r2['ok'], '「계」 줄에 넣으면 안 된다').toBe(false);
  });
});

async function 글문서(글들: string[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  await 도구부르기('compose', { doc_id, blocks: 글들.map((text) => ({ kind: 'body', text })) }, 방);
  const 채우기 = async (edits: Record<string, unknown>[]) => sc(await 도구부르기('edit', { doc_id, edits }, 방));
  const 글 = async () => (sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string).split('\n');
  return { 채우기, 글 };
}

describe('fill — 표가 아닌 양식의 「라벨 : ____」', () => {
  it('**글 가운데 라벨 뒤 빈자리에 넣는다** (뒤 글은 그대로)', async () => {
    const { 채우기, 글 } = await 글문서(['학년 반 번호   성명 :            보호자 확인 (인)']);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]);
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect((r['results'] as { id: string }[])[0]!.id).toMatch(/^p_/);
    expect((await 글()).join('\n')).toContain('성명 : 홍길동 보호자 확인 (인)');
  });

  it('**밑줄·빈 괄호 자리도 본다**', async () => {
    const { 채우기, 글 } = await 글문서(['연락처: ________', '학생 이름(        )']);
    expect((await 채우기([{ op: 'fill', find: '연락처', text: '010-1234-5678' }, { op: 'fill', find: '학생 이름', text: '김가' }]))['ok']).toBe(true);
    const 줄 = await 글();
    expect(줄.join('\n')).toContain('연락처: 010-1234-5678');
    expect(줄.join('\n')).toContain('학생 이름( 김가 )');
  });

  it('**같은 라벨 빈자리가 두 곳이면 안 넣고 문단을 알려 준다**', async () => {
    const { 채우기 } = await 글문서(['신청인 성명 :          ', '보호자 성명 :          ']);
    const r = await 채우기([{ op: 'fill', find: '성명', text: '홍길동' }]);
    expect(r['ok']).toBe(false);
    expect(String(r['reason'])).toMatch(/2곳/);
    expect(String(r['how'])).toMatch(/p_\w+, p_\w+/);
  });

  it('라벨이 낱말 가운데면 안 걸린다 (「대표성명」 은 「성명」 이 아니다)', async () => {
    const { 채우기 } = await 글문서(['대표성명 :          ']);
    expect((await 채우기([{ op: 'fill', find: '성명', text: '홍' }]))['ok']).toBe(false);
  });
});
