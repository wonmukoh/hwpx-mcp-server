/**
 * **검산 — 날짜↔요일, 곱·합, 표 합계** (0.11.0, kordoc 참조).
 *
 * 틀린 것을 잡는 시험만큼 **말하지 않아야 할 때 조용한지**를 본다. 틀린 경고 하나가 맞는 경고 열을 못 믿게 만든다.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 요일, 적힌해들, 해후보, 날짜요일검산, 곱합검산 } from '../src/검산.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;

describe('요일 셈', () => {
  it('2026. 3. 5. 는 목요일, 2024. 2. 29. 는 목요일(윤년)', () => {
    expect(요일(2026, 3, 5)).toBe('목');
    expect(요일(2024, 2, 29)).toBe('목');
  });
  it('없는 날짜는 undefined — 2월 30일, 13월', () => {
    expect(요일(2026, 2, 30)).toBeUndefined();
    expect(요일(2026, 13, 1)).toBeUndefined();
  });
});

describe('날짜와 요일', () => {
  // 「올해」 를 2026 으로 못 박는다 — 해 없는 날짜는 요즘 해로만 짐작하므로, 시계에 맡기면 해가 바뀔 때 시험이 깨진다
  const 걸린 = (글: string, 문서글 = '', 올해 = 2026) => 날짜요일검산(글, 적힌해들(문서글), 올해).map((t) => `${t.글} → ${t.말}`);

  it('**틀린 요일을 잡고 맞는 요일을 말한다**', () => {
    expect(걸린('일시: 2026. 3. 5.(금) 14:00')).toEqual(['2026. 3. 5.(금) → 2026년 3월 5일은 목요일이다']);
  });

  it('맞으면 조용하다 — 표기 꼴이 달라도 (점·년월일·붙임표·요일 붙임)', () => {
    for (const 글 of ['2026. 3. 5.(목)', '2026.3.5(목)', '2026년 3월 5일(목요일)', '2026-03-05(목)', '2026. 3. 5. (목)']) {
      expect(걸린(글), 글).toEqual([]);
    }
  });

  it('**없는 날짜를 잡는다**', () => {
    expect(걸린('2026. 2. 30.(월)')).toEqual(['2026. 2. 30.(월) → 2026년 2월 30일은 없는 날짜다']);
  });

  it('**양식의 자리표시 날짜는 말하지 않는다** — 「2026. 00. 00.(월)」', () => {
    expect(걸린('일시: 2026. 00. 00.(월)')).toEqual([]);
    expect(걸린('일시: 2026. 0. 00.(목)')).toEqual([]);
  });

  it('해 든 날짜의 뒷부분을 해 없는 날짜로 또 세지 않는다', () => {
    expect(걸린('2026. 3. 5.(금)', '2025년 2026년')).toHaveLength(1);
  });

  describe('해가 없는 날짜 — 그럴 법한 해 가운데 하나라도 맞으면 말하지 않는다', () => {
    it('**문서에 적힌 해로 본다**', () => {
      expect(걸린('3. 5.(금)까지 제출', '2026학년도 계획')).toEqual(['3. 5.(금) → 2026년이면 목요일이다']);
      expect(걸린('3월 5일(목)까지 제출', '2026학년도 계획')).toEqual([]);
      expect(걸린('3/5(목)까지 납부', '시행일 2026. 2. 25.')).toEqual([]);
    });

    it('**학년도는 이듬해 2월까지다** — 2026학년도의 2. 10.(수) 는 2027년으로 맞는다', () => {
      expect(적힌해들('2026학년도 졸업식 안내')).toEqual([{ 해: 2026, 학년도: true }]);
      expect(해후보(적힌해들('2026학년도'), 2, 2026)).toEqual([2026, 2027]);
      expect(걸린('졸업식: 2. 10.(수)', '2026학년도 졸업식 안내')).toEqual([]);       // 2027-02-10 은 수요일
      expect(걸린('졸업식: 2. 10.(목)', '2026학년도 졸업식 안내')).toEqual(['2. 10.(목) → 2026년이면 화요일, 2027년이면 수요일이다']);
    });

    it('**학년도 문서의 3~8월 날짜는 그 해 하나로 본다** — 이듬해 달력으로 우연히 맞아도 봐주지 않는다', () => {
      // 2027-03-05 가 마침 금요일이다. 이듬해를 후보에 넣으면 이 틀림을 놓친다
      expect(요일(2027, 3, 5)).toBe('금');
      expect(해후보(적힌해들('2026학년도'), 3, 2026)).toEqual([2026]);
      expect(걸린('3. 5.(금) 입학식', '2026학년도 입학식')).toHaveLength(1);
    });

    it('**취학통지·예비소집은 전해 겨울에 낸다** — 2027학년도 문서의 12. 21.(월) 은 2026년이다', () => {
      expect(해후보(적힌해들('2027학년도'), 12, 2026)).toEqual([2026, 2027]);
      expect(걸린('예비소집: 12. 21.(월)', '2027학년도 취학통지')).toEqual([]);       // 2026-12-21 은 월요일
    });

    it('**연말에 낸 문서의 1~2월 날짜는 새해다**', () => {
      expect(걸린('1. 15.(금) 개학', '시행일 2026. 12. 20.', 2026)).toEqual([]);     // 2027-01-15 는 금요일
    });

    it('**올해도 후보다** — 작년 실적만 적힌 문서의 날짜는 올해 것이다', () => {
      expect(걸린('7월 12일(일) 행사', '2025년 실적 보고', 2026)).toEqual([]);         // 2026-07-12 는 일요일
    });

    it('**문서에 요즘 해가 없으면 말하지 않는다** — 「2010년」 한 줄로 2010년 달력을 대지 않는다', () => {
      expect(걸린('3. 5.(금)까지 제출', '')).toEqual([]);
      expect(걸린('3월 2일(목) 개학', '2010년 제정')).toEqual([]);
      expect(해후보(적힌해들('2010년 제정'), 3, 2026)).toEqual([]);
    });

    it('앞에 수가 더 붙은 것은 날짜인지 모른다 — 말하지 않는다 (항목 번호·판 번호)', () => {
      expect(걸린('제12. 3. 5.(금) 조항', '2026학년도')).toEqual([]);
    });
  });
});

describe('곱과 합', () => {
  const 걸린 = (글: string) => 곱합검산(글).map((t) => `${t.글} → ${t.말}`);

  it('**틀린 곱을 잡는다**', () => {
    expect(걸린('간식비: 30,000원 × 20명 = 500,000원')).toEqual(['30,000원 × 20명 = 500,000원 → 셈하면 600,000 이다']);
  });

  it('맞으면 조용하다 — 곱 기호가 달라도, 세 수여도, 합이 섞여도', () => {
    for (const 글 of [
      '30,000원 × 20명 = 600,000원', '30,000원x20명=600,000원', '30,000원*20명*2회=1,200,000원',
      '5,000원 × 20명 + 100,000원 = 200,000원', '600,000원 + 200,000원 = 800,000원', '@3,000 × 25명 = 75,000',
    ]) expect(걸린(글), 글).toEqual([]);
  });

  it('**글머리표·항목 번호 뒤의 식도 셈한다**', () => {
    expect(걸린('- 3,000원×20명=50,000원')).toHaveLength(1);
    expect(걸린('1. 3,000원×20명=50,000원')).toHaveLength(1);
    expect(걸린('- 3,000원×20명=60,000원')).toEqual([]);
  });

  it('단위를 한쪽만 줄여 적은 것은 틀린 것이 아니다 (천원)', () => {
    expect(걸린('30,000원 × 20명 = 600천원')).toEqual([]);
    expect(걸린('30천원 × 20명 = 600,000원')).toEqual([]);
  });

  it('**못 읽는 식은 말하지 않는다** — 괄호·뺄셈·나눗셈·퍼센트·범위', () => {
    for (const 글 of [
      '(30,000원 + 5,000원) × 20명 = 700,000원', '100,000원 - 30,000원 × 2 = 40,000원', '600,000원 ÷ 20명 × 2 = 60,000원',
      '30,000원 × 20명 × 50% = 300,000원', '3~5명 × 10,000원 = 40,000원', '30,000원 × 20명(4학급) = 1원',
    ]) expect(걸린(글), 글).toEqual([]);
  });

  it('식이 아닌 `=` 은 건너뛴다', () => {
    expect(걸린('합계 = 600,000원')).toEqual([]);
    expect(걸린('A = B')).toEqual([]);
  });
});

// ── 도구 표면 ──────────────────────────────────────────────────────────────

async function 지은문서(블록: Record<string, unknown>[]) {
  const 방 = new 문서방();
  const doc_id = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
  const c = await 도구부르기('compose', { doc_id, blocks: 블록 }, 방);
  expect(sc(c)['ok'], JSON.stringify(sc(c))).toBe(true);
  return { 방, doc_id };
}

describe('get_content(전체)·save_document 가 알린다', () => {
  it('**걸린 것이 없으면 `checks` 가 아예 없다** — 답이 안 커진다', async () => {
    const { 방, doc_id } = await 지은문서([{ kind: 'body', text: '일시: 2026. 3. 5.(목) 14:00' }, { kind: 'body', text: '30,000원 × 20명 = 600,000원' }]);
    const c = sc(await 도구부르기('get_content', { doc_id }, 방));
    expect('checks' in c).toBe(false);
  });

  it('**틀린 요일과 셈을 문단 ID 와 함께 준다**', async () => {
    const { 방, doc_id } = await 지은문서([{ kind: 'body', text: '일시: 2026. 3. 5.(금) 14:00' }, { kind: 'body', text: '간식비 30,000원 × 20명 = 500,000원' }]);
    const 검 = sc(await 도구부르기('get_content', { doc_id }, 방))['checks'] as string[];
    expect(검).toHaveLength(2);
    expect(검[0]).toMatch(/^p_\w+ 「2026\. 3\. 5\.\(금\)」 2026년 3월 5일은 목요일이다$/);
    expect(검[1]).toMatch(/^p_\w+ 「30,000원 × 20명 = 500,000원」 셈하면 600,000 이다$/);
    // 그 ID 로 바로 고친다
    const id = 검[0]!.split(' ')[0]!;
    const r = await 도구부르기('edit', { doc_id, edits: [{ op: 'replace', id, find: '(금)', replace: '(목)' }] }, 방);
    expect(sc(r)['ok'], JSON.stringify(sc(r))).toBe(true);
    expect(sc(await 도구부르기('get_content', { doc_id }, 방))['checks']).toHaveLength(1);
  });

  it('**저장할 때도 알린다** — 저장은 하고, 무엇이 걸렸는지 붙인다', async () => {
    const { 방, doc_id } = await 지은문서([{ kind: 'body', text: '제출: 2026. 3. 5.(금)' }]);
    const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), '검산-'));
    const r = sc(await 도구부르기('save_document', { doc_id, path: path.join(자리, 'a.hwpx') }, 방));
    expect(r['ok']).toBe(true);
    expect(r['checks']).toHaveLength(1);
    expect(fs.existsSync(path.join(자리, 'a.hwpx'))).toBe(true);
    fs.rmSync(자리, { recursive: true, force: true });
  });

  it('**표 합계가 위 줄들의 합과 다르면 그 칸을 짚는다**', async () => {
    const { 방, doc_id } = await 지은문서([{
      kind: 'table', headers: ['항목', '금액'], rows: [['간식비', '600,000원'], ['재료비', '200,000원'], ['계', '700,000원']],
    }]);
    const 검 = sc(await 도구부르기('get_content', { doc_id }, 방))['checks'] as string[];
    expect(검).toHaveLength(1);
    expect(검[0]).toMatch(/^cell_\w+_3_1 「700,000원」 위 2칸의 합은 800,000 이다$/);
  });

  it('**합계 줄 아래에 줄이 더 있으면 말하지 않는다** — 예시 줄·비고 줄까지 더하게 된다', async () => {
    const { 방, doc_id } = await 지은문서([{
      kind: 'table', headers: ['항목', '인원'], rows: [['1반', '20'], ['2반', '15'], ['계', '35'], ['예시', '35']],
    }]);
    expect('checks' in sc(await 도구부르기('get_content', { doc_id }, 방))).toBe(false);
  });

  it('표 합계가 맞으면 조용하다. 소계가 낀 표·합계 줄이 없는 표도 조용하다', async () => {
    for (const rows of [
      [['간식비', '600,000원'], ['재료비', '200,000원'], ['계', '800,000원']],
      [['간식비', '600,000원'], ['소계', '600,000원'], ['재료비', '200,000원'], ['계', '1원']],
      [['간식비', '600,000원'], ['재료비', '200,000원']],
    ]) {
      const { 방, doc_id } = await 지은문서([{ kind: 'table', headers: ['항목', '금액'], rows }]);
      expect('checks' in sc(await 도구부르기('get_content', { doc_id }, 방)), JSON.stringify(rows)).toBe(false);
    }
  });

  it('**열 방향 「계」도 본다** — 「구분|남|여|계」', async () => {
    const { 방, doc_id } = await 지은문서([{
      kind: 'table', headers: ['구분', '남', '여', '계'], rows: [['1학년', '10', '12', '22'], ['2학년', '9', '8', '18']],
    }]);
    const 검 = sc(await 도구부르기('get_content', { doc_id }, 방))['checks'] as string[];
    expect(검).toHaveLength(1);
    expect(검[0]).toMatch(/^cell_\w+_2_3 「18」 왼쪽 2칸의 합은 17 이다$/);
  });

  it('**줄·열 합계가 다 있는 표** — 맞으면 조용하고, 총계 칸이 틀리면 한 번만 짚는다', async () => {
    const 맞음 = await 지은문서([{
      kind: 'table', headers: ['구분', '남', '여', '계'], rows: [['1학년', '10', '12', '22'], ['2학년', '9', '8', '17'], ['계', '19', '20', '39']],
    }]);
    expect('checks' in sc(await 도구부르기('get_content', { doc_id: 맞음.doc_id }, 맞음.방))).toBe(false);
    const 틀림 = await 지은문서([{
      kind: 'table', headers: ['구분', '남', '여', '계'], rows: [['1학년', '10', '12', '22'], ['2학년', '9', '8', '17'], ['계', '19', '20', '40']],
    }]);
    const 검 = sc(await 도구부르기('get_content', { doc_id: 틀림.doc_id }, 틀림.방))['checks'] as string[];
    expect(검).toHaveLength(1);
    expect(검[0]).toMatch(/_3_3 「40」/);
  });

  it('**「계」를 머리 줄 바로 아래에 둔 표**도 본다 (아래 줄들의 합)', async () => {
    const { 방, doc_id } = await 지은문서([{
      kind: 'table', headers: ['항목', '인원'], rows: [['계', '30'], ['1반', '20'], ['2반', '15']],
    }]);
    const 검 = sc(await 도구부르기('get_content', { doc_id }, 방))['checks'] as string[];
    expect(검).toHaveLength(1);
    expect(검[0]).toMatch(/^cell_\w+_1_1 「30」 아래 2칸의 합은 35 이다$/);
  });

  it('공개 표본(교육부 문서 4편)에서 틀린 경고를 안 낸다 — 걸리면 하나하나 본 것만 남긴다', async () => {
    const 폴더 = path.resolve(__dirname, '../../../자료/표본/공개');
    const 걸린: string[] = [];
    for (const f of fs.readdirSync(폴더).filter((n) => n.endsWith('.hwpx'))) {
      const 방 = new 문서방();
      const doc_id = sc(await 도구부르기('open_document', { path: path.join(폴더, f), read_only: true }, 방))['doc_id'] as string;
      for (const c of (sc(await 도구부르기('get_content', { doc_id }, 방))['checks'] ?? []) as string[]) 걸린.push(`${f}: ${c}`);
    }
    expect(걸린).toEqual([]);
  });
});
