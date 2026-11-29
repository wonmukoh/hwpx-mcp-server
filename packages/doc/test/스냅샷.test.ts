/**
 * **웹 판: 요청 사이에 문서를 잇는다.**
 *
 * 웹 판은 요청마다 다른 인스턴스가 받을 수 있어, 문서를 저장소에서 다시 연다.
 * `식별자.test.ts` 가 못 박듯 그냥 다시 열면 짜임을 고친 문서는 ID 가 밀린다.
 * `스냅샷` → `되살리기` 를 거치면 **안 밀려야 한다** — 모델은 앞 요청에서 받은 ID 로 다음 요청을 한다.
 */

import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { 문서, 표 } from '../src/index.js';

const 뿌리 = path.resolve(__dirname, '../../..');
const 기준파일 = path.join(뿌리, '자료', '기준파일');
const 열기 = (이름 = 'ref-table-basic.hwpx') => fs.readFileSync(path.join(기준파일, 이름));

function 표꺼내기(d: 문서, id: string): 표 {
  const 찾 = d.찾기(id);
  if (!찾.ok || 찾.value.갈래 !== '표') throw new Error(`${id} 표를 못 찾았다`);
  // 줄을 복제하려면 그 구역의 글(source)을 물려야 한다 (식별자.test.ts 의 첫표와 같다)
  return new 표(찾.value.표.el, 찾.value.구역.source);
}

/** 문서의 모든 표·문단 ID (훑는 차례) */
function 아이디들(d: 문서) {
  return {
    표: d.구역들.flatMap((s) => s.표들).map((t) => d.이름표.매긴것(t)),
    문단: d.구역들.flatMap((s) => [...s.모든문단들]).map((p) => d.이름표.매긴것(p.el)),
  };
}

describe('스냅샷 → 되살리기', () => {
  it('손대지 않은 문서는 바이트도 ID 도 그대로다', () => {
    const 원본 = 열기();
    const d = 문서.열기(원본);
    d.ID매기기('소금');
    const 앞 = 아이디들(d);
    const s = d.스냅샷();
    expect(s.고쳤나).toBe(false);
    expect(Buffer.compare(s.바이트, 원본), '안 고쳤으면 원본 바이트 그대로').toBe(0);
    const { d: 뒤, 잃은ID } = 문서.되살리기(s);
    expect(잃은ID).toBe(0);
    expect(아이디들(뒤)).toEqual(앞);
  });

  it('**줄을 넣어 짜임을 바꿔도 되살린 문서의 ID 가 그대로다**', () => {
    const d = 문서.열기(열기());
    d.ID매기기('소금');
    const 표아이디 = d.이름표.매긴것(d.구역들[0]!.표들[0]!)!;
    const t = 표꺼내기(d, 표아이디);
    const r = t.줄넣기(t.줄수);
    expect(r.ok, r.ok ? '' : r.이유).toBe(true);
    // 새로 생긴 문단에도 ID 를 매긴다 (모델이 get_outline 으로 받았다고 치고)
    const 앞 = { 표: [표아이디], 문단: d.구역들.flatMap((s) => [...s.모든문단들]).map((p) => d.이름표.아이디(p.el)) };

    const { d: 뒤, 잃은ID } = 문서.되살리기(d.스냅샷());
    expect(잃은ID).toBe(0);
    expect(뒤.찾기(표아이디).ok, '앞 요청의 표 ID 로 찾아져야 한다').toBe(true);
    expect(아이디들(뒤).문단, '문단 ID 가 하나도 안 밀린다').toEqual(앞.문단);
    expect(표꺼내기(뒤, 표아이디).줄수).toBe(t.줄수);
  });

  it('되살린 뒤 새로 매기는 ID 는 앞 것과 겹치지 않는다', () => {
    const d = 문서.열기(열기());
    d.ID매기기('소금');
    const 있던것 = new Set(아이디들(d).문단);
    const { d: 뒤 } = 문서.되살리기(d.스냅샷());
    const t = 표꺼내기(뒤, 뒤.이름표.매긴것(뒤.구역들[0]!.표들[0]!)!);
    expect(t.줄넣기(t.줄수).ok).toBe(true);
    const 새것 = 뒤.구역들.flatMap((s) => [...s.모든문단들]).filter((p) => 뒤.이름표.매긴것(p.el) === undefined)
      .map((p) => 뒤.이름표.아이디(p.el));
    expect(새것.length).toBeGreaterThan(0);
    for (const id of 새것) expect(있던것.has(id), `${id} 가 앞 ID 와 겹친다`).toBe(false);
  });

  it('고친 것은 되살린 뒤에도 「고쳤다」 로 남고, 저장하면 고친 글이 나온다', () => {
    const d = 문서.열기(열기());
    d.ID매기기('소금');
    const 첫문단 = d.이름표.매긴것(d.구역들[0]!.모든문단들[0]!.el)!;
    expect(d.글바꾸기(첫문단, '웹에서 바꾼 글').ok).toBe(true);
    const { d: 뒤 } = 문서.되살리기(d.스냅샷());
    expect(뒤.dirty, '앞 요청에서 고쳤으면 dirty').toBe(true);
    const 다시 = 문서.열기(뒤.저장());
    expect(다시.구역들[0]!.모든문단들[0]!.글).toBe('웹에서 바꾼 글');
  });

  it('두 번 되살려도 ID 가 그대로다 (요청이 이어질 때)', () => {
    const d = 문서.열기(열기());
    d.ID매기기('소금');
    const 앞 = 아이디들(d);
    const 하나 = 문서.되살리기(d.스냅샷()).d;
    const 둘 = 문서.되살리기(하나.스냅샷()).d;
    expect(아이디들(둘)).toEqual(앞);
  });
});
