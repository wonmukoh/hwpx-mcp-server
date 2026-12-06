/**
 * **개인정보 가리기(`edit` 의 `redact`)와 신구대조(`get_content` 의 `compare`)** — 0.16.0, kordoc 참조.
 * 시험 글의 번호·주소는 모두 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 가릴것찾기 } from '../src/가리기.js';
import { 견주기 } from '../src/견주기.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

async function 문서(방: 문서방, blocks: Record<string, unknown>[]) {
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  return doc_id;
}
const 전체글 = async (방: 문서방, doc_id: string) => sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;

describe('가릴 것 찾기', () => {
  it('주민등록번호·휴대전화·전자우편을 가린 꼴로', () => {
    const 들 = 가릴것찾기('주민 900101-1234567, 전화 010-1234-5678, 01098765432, 메일 kim.teacher@school.kr');
    expect(들.map((x) => x.가린)).toEqual(['900101-1******', '010-****-5678', '010****5432', 'ki***@school.kr']);
  });
  it('학교 대표 번호·날짜·가린 꼴은 건드리지 않는다 (두 번 해도 같다)', () => {
    expect(가릴것찾기('061-123-4567 · 2026. 3. 2. · 900101-1****** · 010-****-5678 · ki***@school.kr')).toEqual([]);
  });
});

describe('edit redact', () => {
  it('**본문·표 칸을 다 가리고, 서식 든 문단도 글자 칸 안에서 바꾼다**', async () => {
    const 방 = new 문서방();
    const doc_id = await 문서(방, [
      { kind: 'body', text: '담당: 김교사 (010-1234-5678, **kim@school.kr**)' },
      { kind: 'table', headers: ['성명', '주민등록번호'], rows: [['홍길동', '900101-1234567']] },
    ]);
    const r = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'redact' }] }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const 글 = await 전체글(방, doc_id);
    expect(글).toContain('010-****-5678');
    expect(글).toContain('ki***@school.kr');
    expect(글).toContain('900101-1******');
    expect(글).not.toMatch(/1234567|1234-5678|kim@/);
    // 한 번 더 해도 바뀌는 것이 없다
    const 또 = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'redact' }] }, 방));
    expect(JSON.stringify(또)).toMatch(/"changed":0/);
  });
});

describe('get_content compare', () => {
  it('줄 단위로 고침·들어옴·빠짐을 가른다 (표 칸 하나가 바뀐 것도)', () => {
    const { 바뀐 } = 견주기('하나\n둘\n셋\n넷', '하나\n둘둘\n셋\n다섯\n넷');
    expect(바뀐).toEqual([
      { kind: 'changed', old: '둘', new: '둘둘', line_old: 2, line_new: 2 },
      { kind: 'added', new: '다섯', line_new: 4 },
    ]);
  });

  it('**열린 두 문서를 견준다 — 표 ID 가 달라도 같은 표는 같다고 본다**', async () => {
    const 방 = new 문서방();
    const 옛 = await 문서(방, [
      { kind: 'body', text: '1. 목적: 안전 교육' },
      { kind: 'table', headers: ['항목', '금액'], rows: [['강사료', '300,000']] },
      { kind: 'body', text: '붙임  계획서 1부.  끝.' },
    ]);
    const 새 = await 문서(방, [
      { kind: 'body', text: '1. 목적: 안전 교육 강화' },
      { kind: 'table', headers: ['항목', '금액'], rows: [['강사료', '400,000']] },
      { kind: 'body', text: '붙임  계획서 1부.  끝.' },
    ]);
    const r = sc(await 도구부르기('get_content', { doc_id: 옛, compare: 새 }, 방));
    expect(r['kind']).toBe('compare');
    const 들 = r['changes'] as { kind: string; old?: string; new?: string }[];
    expect(들).toHaveLength(2);
    expect(들.every((x) => x.kind === 'changed')).toBe(true);
    expect(들[0]!.new).toContain('강화');
    expect(들[1]!.old).toContain('300,000');
    expect(들[1]!.new).toContain('400,000');
    // 같은 문서끼리는 바뀐 것이 없다
    expect(sc(await 도구부르기('get_content', { doc_id: 옛, compare: 옛 }, 방))['changes']).toEqual([]);
  });

  it('id·review 와 같이 주면 거절한다', async () => {
    const 방 = new 문서방();
    const d = await 문서(방, [{ kind: 'body', text: '글' }]);
    expect((await 도구부르기('get_content', { doc_id: d, compare: d, review: true }, 방)).isError).toBe(true);
  });
});
