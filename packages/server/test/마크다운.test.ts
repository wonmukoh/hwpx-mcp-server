/**
 * **마크다운으로 쓰기(`compose` 의 `markdown`)와 값 묶음으로 채우기(`edit` 의 fill 여러 개)** — 0.16.0, kordoc 참조.
 */
import { describe, expect, it } from 'vitest';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 마크다운블록 } from '../src/마크다운.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

describe('마크다운 → 블록', () => {
  it('제목·소제목·목록·번호·표·문단으로 가른다', () => {
    const { 블록들, 알림 } = 마크다운블록([
      '# 2026학년도 운동회 계획', '', '## 1. 목적', '학생의 체력을', '기른다.', '',
      '- 일시: 2026. 5. 1.(금)', '  - 우천 시 체육관', '1. 준비물 안내', '',
      '| 항목 | 금액 |', '|---|---:|', '| 간식비 | 300,000 |', '', '![사진](a.png)',
    ].join('\n'));
    expect(블록들.map((b) => b.kind)).toEqual(['title', 'heading', 'body', 'outline', 'body', 'table']);
    expect((블록들[2] as { text: string }).text).toBe('학생의 체력을 기른다.');
    expect((블록들[3] as { items: { level: number }[] }).items.map((x) => x.level)).toEqual([1, 2]);
    expect(블록들[5]).toMatchObject({ headers: ['항목', '금액'], rows: [['간식비', '300,000']] });
    expect(알림.join()).toContain('그림 1개');
  });
  it('*기울임*·`코드`·[링크](주소) 표시를 걷고 **굵게** 는 남긴다', () => {
    const { 블록들 } = 마크다운블록('*아주* **중요한** `일정`은 [누리집](https://example.kr)에.');
    expect((블록들[0] as { text: string }).text).toBe('아주 **중요한** 일정은 누리집(https://example.kr)에.');
  });
});

describe('compose markdown', () => {
  it('**blocks 없이 마크다운만 줘도 문서를 쓴다**', async () => {
    const 방 = new 문서방();
    const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
    const r = sc(await 도구부르기('compose', { doc_id, markdown: '# 안내\n\n본문 글\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |' }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
    expect(글).toContain('안내');
    expect(글).toContain('본문 글');
    expect(글).toMatch(/1\|1\|2/);
  });
  it('둘 다 없으면 거절한다', async () => {
    const 방 = new 문서방();
    const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
    expect((await 도구부르기('compose', { doc_id }, 방)).isError).toBe(true);
  });
});

describe('값 묶음으로 채우기 — fill 여러 개를 한 번에', () => {
  it('**라벨:값 열 개를 한 번에 채운다** (JSON 값 묶음과 같은 일)', async () => {
    const 방 = new 문서방();
    const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
    const 라벨 = ['성명', '학년', '반', '번호', '보호자', '연락처', '주소', '생년월일', '담임', '비고'];
    await 도구부르기('compose', { doc_id, blocks: [{ kind: 'table', rows: 라벨.map((l) => [l, '']) }] }, 방);
    const 값: Record<string, string> = Object.fromEntries(라벨.map((l, i) => [l, `값${i + 1}`]));
    const r = sc(await 도구부르기('edit', { doc_id, edits: Object.entries(값).map(([find, text]) => ({ op: 'fill', find, text })) }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
    for (const [l, v] of Object.entries(값)) expect(글).toContain(`${l}|${v}`);
  });
});
