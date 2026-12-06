/**
 * **도구 목록에 낼 때 군더더기를 걷는다** (0.11.0) — 배열 낱개의 짧은 설명과 빈 `required`.
 *
 * `fill` 과 표 표기 설명을 넣으면서 목록이 0.10.1 보다 커지지 않게 하려고 걷었다.
 * 소스 스키마는 그대로다 — 린터와 인자 검사가 그것을 본다.
 */
import { describe, expect, it } from 'vitest';
import { 차림표, 군더더기빼기, 낱개설명최소 } from '../src/서버.js';
import { 도구들 } from '../src/도구.js';
import { 스키마린트 } from '../src/스키마.js';

const 목록 = 차림표();
const 도구 = (이름: string) => 목록.find((t) => t.name === 이름)!;
type 틀 = { description?: string; properties?: Record<string, 틀>; items?: 틀; required?: string[] };

describe('배열 낱개의 짧은 설명', () => {
  it('**짧은 것은 빠진다** — 「table 의 줄들」 밑의 「한 줄」 「칸 글」', () => {
    const 블록 = (도구('compose').inputSchema as 틀).properties!['blocks']!.items!;
    const rows = 블록.properties!['rows']!;
    expect(rows.description).toBe('table 의 줄들');          // 배열 설명은 남는다
    expect(rows.items!.description).toBeUndefined();          // 「한 줄」
    expect(rows.items!.items!.description).toBeUndefined();   // 「칸 글」
  });

  it('**뜻이 실린 긴 것은 남는다** — 「한 점 [x, y]」', () => {
    const 블록 = (도구('compose').inputSchema as 틀).properties!['blocks']!.items!;
    expect(블록.properties!['points']!.items!.description).toBe('한 점 [x, y]');
    expect('한 점 [x, y]'.length).toBeGreaterThanOrEqual(낱개설명최소);
  });

  it('낱개가 아닌 속성의 설명은 짧아도 남는다', () => {
    const 블록 = (도구('compose').inputSchema as 틀).properties!['blocks']!.items!;
    expect(블록.properties!['bold']!.description).toBe('굵게 할까');
  });
});

describe('빈 required', () => {
  it('**빈 것은 빠지고 든 것은 남는다**', () => {
    expect('required' in 도구('create_document').inputSchema).toBe(false);
    expect((도구('open_document').inputSchema as 틀).required).toEqual(['path']);
  });
});

describe('소스 스키마는 그대로다', () => {
  it('**걷어도 원래 스키마가 안 바뀐다** — 린터는 낱개 설명을 여전히 본다', () => {
    const 원래 = 도구들.find((t) => t.name === 'compose')!.inputSchema as 틀;
    const 앞 = JSON.stringify(원래);
    군더더기빼기(원래 as never);
    expect(JSON.stringify(원래)).toBe(앞);
    expect(원래.properties!['blocks']!.items!.properties!['rows']!.items!.description).toBe('한 줄');
    // 린터의 「설명이 없다」 는 원래 스키마에서 하나도 안 걸린다 (중첩 깊이는 도구마다 예외가 있어 여기서 안 본다)
    for (const t of 도구들) {
      expect(스키마린트(t.inputSchema).filter((탈) => 탈.무엇.includes('설명')), t.name).toEqual([]);
    }
    // 걷어 낸 것에서는 걸린다 — 걷기가 정말 무엇을 뺐다는 뜻이다
    expect(스키마린트(군더더기빼기(원래 as never)).some((탈) => 탈.무엇.includes('설명'))).toBe(true);
  });
});

describe('목록이 커지지 않는다', () => {
  // 0.10.1 ~ 0.15.0 은 18,856자를 지켰다. 0.16.0 은 kordoc 비교의 보강 다섯(가리기·신구대조·마크다운·
  // DOCX/XLSX/PDF·.hwp 그림)을 도구를 안 늘리고 인자 셋·op 하나로 넣고 open_document 설명에 새 꼴을 적으면서 186자(1.0%)를 더 썼다 — 그만큼만 올렸다.
  // 굵게 표시(**)를 걷으면 맞출 수 있었으나 함정 문장의 강조가 빠져 그러지 않았다 (2026-12-06).
  it('**모델이 보는 것(도구 설명 + 입력 스키마)이 19,042자를 안 넘는다**', () => {
    const 합 = 목록.reduce((n, t) => n + t.description.length + JSON.stringify(t.inputSchema).length, 0);
    expect(합).toBeLessThanOrEqual(19_042);
  });
});
