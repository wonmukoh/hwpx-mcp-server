/**
 * **기본 제공량을 다 쓰면 웹 판이 쉰다** (사용자 「기본제공량 떨어지면 로컬 사용하는걸로 하자」).
 *
 * Vercel API 는 부르지 않는다 — `가져오기` 를 갈아 끼워 남은 크레딧을 꾸민다.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { 웹처리 } from '../src/웹/http.js';
import { 기억보관소 } from '../src/웹/보관소.js';
import { 기억비우기, type 웹설정 } from '../src/웹/웹방.js';
import { 크레딧기억비우기, 크레딧보기, 묻는사이밀리초 } from '../src/웹/크레딧.js';

const 밑 = 'https://nuri.test';
let 남은 = 8.77;
let 부른수 = 0;
let 틀림: number | undefined;
let 지금 = Date.UTC(2026, 10, 29);

const 가짜: typeof fetch = async (주소) => {
  부른수++;
  expect(String(주소)).toContain('/v1/invoices/pre-commitment-usage?teamId=team_x');
  if (틀림) return new Response('nope', { status: 틀림 });
  return Response.json({ creditLedgers: [{ currency: 'USD', total: 20, remaining: 남은, periodEnd: '2026-12-06T08:00:00.000Z' }], cadence: 'monthly' });
};

let 설정: 웹설정;
let 번호 = 0;

beforeEach(() => {
  남은 = 8.77; 부른수 = 0; 틀림 = undefined; 지금 = Date.UTC(2026, 10, 29);
  크레딧기억비우기();
  기억비우기();
  설정 = { 보관: new 기억보관소(밑), 밑주소: 밑, 비밀: 's', 지금: () => 지금, 크레딧: { 열쇠: 'tok', 팀: 'team_x', 가져오기: 가짜, 지금: () => 지금 } };
});

async function 도구(name: string, args: Record<string, unknown>) {
  const r = await 웹처리(new Request(`${밑}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++번호, method: 'tools/call', params: { name, arguments: args } }),
  }), 설정);
  return ((await r.json()) as { result: { content: { text: string }[]; structuredContent: Record<string, unknown>; isError?: boolean } }).result;
}

describe('기본 제공량', () => {
  it('남아 있으면 연다', async () => {
    const r = await 도구('create_document', {});
    expect(r.isError).toBeFalsy();
  });

  it('**$1 아래면 쉬고, 로컬 판이 있다고 알린다 (쓰라고 시키지는 않는다)**', async () => {
    남은 = 0.4;
    const r = await 도구('create_document', {});
    expect(r.isError).toBe(true);
    expect(r.structuredContent['paused']).toBe(true);
    expect(r.content[0]!.text).toContain('로컬 판');
    expect(r.content[0]!.text, '다른 도구를 쓰라고 시키면 목록 심사에 걸린다').not.toMatch(/하라|써라/);
    expect(r.content[0]!.text).toContain('2026. 12. 6.');
    const 상태 = await (await 웹처리(new Request(`${밑}/status`), 설정)).json() as Record<string, unknown>;
    expect(상태['open']).toBe(false);
    expect(JSON.stringify(상태), '남은 돈을 드러내면 안 된다').not.toContain('0.4');
  });

  it('쉬는 동안에도 열어 둔 문서는 받아 가고 닫을 수 있다', async () => {
    const id = String((await 도구('create_document', {})).structuredContent['doc_id']);
    남은 = 0; 지금 += 묻는사이밀리초 + 1;
    expect((await 도구('get_outline', { doc_id: id })).isError).toBe(true);
    const sv = await 도구('save_document', { doc_id: id });
    expect(sv.isError, sv.content[0]!.text).toBeFalsy();
    expect((await 도구('close_document', { doc_id: id })).isError).toBeFalsy();
  });

  it('15분에 한 번만 묻는다', async () => {
    await 도구('create_document', {});
    await 도구('create_document', {});
    expect(부른수).toBe(1);
    지금 += 묻는사이밀리초 + 1;
    await 도구('create_document', {});
    expect(부른수).toBe(2);
  });

  it('묻다 실패하면 앞 값을 쓰고, 앞 값이 없으면 안 닫는다', async () => {
    틀림 = 500;
    expect((await 도구('create_document', {})).isError).toBeFalsy();
    틀림 = undefined; 남은 = 0.1; 지금 += 묻는사이밀리초 + 1;
    expect((await 도구('create_document', {})).isError).toBe(true);
    틀림 = 403; 지금 += 묻는사이밀리초 + 1;
    expect((await 도구('create_document', {})).isError, '실패하면 앞 값(닫힘)을 그대로').toBe(true);
  });

  it('다음 달에 크레딧이 다시 차면 저절로 연다', async () => {
    남은 = 0.2;
    expect((await 도구('create_document', {})).isError).toBe(true);
    남은 = 20; 지금 += 묻는사이밀리초 + 1;
    expect((await 도구('create_document', {})).isError).toBeFalsy();
  });

  it('열쇠가 없으면 확인하지 않고 연다', async () => {
    const s = await 크레딧보기({});
    expect(s.확인).toBe(false);
    expect(s.닫힘).toBe(false);
  });
});
