/**
 * **`get_content` 의 `review` — 열린 문서를 표기 검토한다** (0.12.0, Draftsmith 에서 옮김).
 *
 * 규칙 자체는 `표기검토.test.ts`(87건)가 잰다. 여기서는 문서에서 조각을 바르게 모으나,
 * 짚은 곳의 id 로 `edit` 해서 고쳐지나, 검산의 곱·합이 같이 나오나를 본다.
 */
import { describe, expect, it } from 'vitest';
import { 도구부르기, 문서방, 도구들 } from '../src/index.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;
type 지적 = { id?: string; where?: string; rule: string; severity: string; found: string; why: string; fix?: string };

async function 문서(blocks: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  const 검토 = async () => sc(await 도구부르기('get_content', { doc_id, review: true }, 방));
  return { 방, doc_id, 검토 };
}

describe('get_content review', () => {
  it('**본문 문단과 표 칸을 다 보고, 정도 차례로 낸다**', async () => {
    const { 검토 } = await 문서([
      { kind: 'text', text: '2026학년도 운동회 계획' },
      { kind: 'text', text: '1.목적' },
      { kind: 'text', text: '일시: 2026. 3. 3.(월) 오후 2시' },
      { kind: 'text', text: '금번 행사는 붙임과같이 운영합니다.' },
      { kind: 'table', headers: ['항목', '금액'], rows: [['강사료', '300,000'], ['재료비', '150,000'], ['합계', '500,000']] },
    ]);
    const r = await 검토();
    expect(r['ok']).toBe(true);
    expect(r['kind']).toBe('review');
    const 들 = r['findings'] as 지적[];
    const 규칙 = (n: string) => 들.filter((x) => x.rule === n);
    expect(규칙('요일')[0]?.fix).toContain('2026. 3. 3.(화)');
    expect(규칙('시각')[0]?.fix).toBe('14:00');
    expect(규칙('항목 기호')[0]?.severity).toBe('틀림');
    expect(규칙('표기').map((x) => x.fix)).toEqual(expect.arrayContaining(['이번', '붙임과 같이']));
    const 합 = 규칙('합계')[0]!;
    expect(합.severity).toBe('확인');
    expect(합.id).toMatch(/^cell_/);
    expect(합.where).toBe('1번째 표 4행 2열');
    expect(합.fix).toBe('450,000');
    // 정도 차례: 틀림 → 확인 → 다듬기
    const 차례 = 들.map((x) => ({ 틀림: 0, 확인: 1, 다듬기: 2 })[x.severity as '틀림']);
    expect([...차례].sort((a, b) => a - b)).toEqual(차례);
    const 셈 = r['counts'] as Record<string, number>;
    expect(셈['틀림'] + 셈['확인'] + 셈['다듬기']).toBe(들.length);
    expect(r['text']).toBeUndefined();   // 글은 안 준다 — 지적만
  });

  it('**짚은 id 로 edit 하면 다시 볼 때 사라진다**', async () => {
    const { 방, doc_id, 검토 } = await 문서([{ kind: 'text', text: '2026. 3. 3.(월) 개학' }]);
    const 첫 = (await 검토())['findings'] as 지적[];
    const 요 = 첫.find((x) => x.rule === '요일')!;
    expect(요.id).toMatch(/^p_/);
    const e = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'set_text', id: 요.id, text: '2026. 3. 3.(화) 개학' }] }, 방));
    expect(e['ok'], JSON.stringify(e)).toBe(true);
    expect(((await 검토())['findings'] as 지적[]).filter((x) => x.rule === '요일')).toEqual([]);
  });

  it('**검산의 곱·합(산출근거)도 같이 낸다**', async () => {
    const { 검토 } = await 문서([{ kind: 'text', text: '- 강사료: 30,000원 × 20명 = 500,000원' }]);
    const 셈 = ((await 검토())['findings'] as 지적[]).filter((x) => x.rule === '셈');
    expect(셈).toHaveLength(1);
    expect(셈[0]!.why).toContain('600,000');
  });

  it('바른 문서는 걸린 것이 없다', async () => {
    const { 검토 } = await 문서([
      { kind: 'text', text: '1. 목적' },
      { kind: 'text', text: '2. 일시: 2026. 3. 2.(월) 09:00~12:00' },
      { kind: 'text', text: '붙임  참가 신청서 1부.  끝.' },
    ]);
    const r = await 검토();
    expect(r['findings']).toEqual([]);
    expect(String((r as { seen?: number })['seen'])).toBe('3');
  });

  it('id 와 같이 주면 거절한다 — 학년도·차례는 문서 전체를 봐야 셈한다', async () => {
    const { 방, doc_id } = await 문서([{ kind: 'text', text: '글' }]);
    const r = await 도구부르기('get_content', { doc_id, id: 'p_0', review: true }, 방);
    expect(r.isError).toBe(true);
  });

  it('도구를 늘리지 않았다 — get_content 의 인자 (review·compare)', () => {
    const g = 도구들.find((t) => t.name === 'get_content')!;
    expect(Object.keys((g.inputSchema as { properties: object }).properties)).toEqual(['doc_id', 'id', 'review', 'compare']);
  });
});
