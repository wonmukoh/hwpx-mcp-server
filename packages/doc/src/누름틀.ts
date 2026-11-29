/**
 * **누름틀(CLICK_HERE)** — 한글 양식에서 「여기를 누르세요」 자리.
 *
 * 실물 짜임 (드라이브 교무·학사 문서 3편, 2026-11-29 확인 — 글은 보지 않고 짜임만):
 *
 *     <hp:run>
 *       <hp:ctrl><hp:fieldBegin id="…" type="CLICK_HERE" name="이름" …>
 *         <hp:parameters>… <hp:stringParam name="Command">Clickhere:set:42:Direction:wstring:0: HelpState:…</hp:stringParam>
 *       </hp:fieldBegin></hp:ctrl>
 *       <hp:t>값</hp:t>
 *       <hp:ctrl><hp:fieldEnd beginIDRef="…"/></hp:ctrl>
 *       <hp:t>뒤 글</hp:t>
 *     </hp:run>
 *
 * 값은 시작 표시와 끝 표시 **사이의 글자 칸**이다. 셋이 한 런에 들어 있었지만, 런을 넘을 수도 있어
 * 문단 안의 런들을 차례로 이어 본다. 문단을 넘는 누름틀은 다루지 않는다(못 봤다).
 * `Direction:wstring:N:글` 의 글이 비었을 때 보이는 안내문이다.
 */

import {
  childrenNamed, findAll, getAttr, textOf, 글자칸읽기, 글자칸쓰기, createElement, insertAfter, 못쓰는제어문자,
  type ElementNode,
} from '@hwpx/owpml';
import { 됨, 안됨, type 결과 } from './결과.js';

export interface 누름틀 {
  이름: string;
  값: string;
  /** 비었을 때 한글이 보여 주는 안내문 (없으면 빈 글) */
  안내: string;
  /** 든 문단 */
  문단: ElementNode;
  시작: ElementNode;
  /** 시작 표시를 감싼 hp:ctrl */
  시작ctrl: ElementNode;
  /** 사이의 글자 칸들 */
  칸들: ElementNode[];
}

const 시작인가 = (c: ElementNode) => c.name === 'hp:ctrl' && findAll(c, 'hp:fieldBegin').some((f) => getAttr(f, 'type') === 'CLICK_HERE');

function 안내읽기(시작: ElementNode): string {
  for (const p of findAll(시작, 'hp:stringParam')) {
    const m = /Direction:wstring:(\d+):/.exec(textOf(p));
    if (m) return textOf(p).slice(m.index + m[0].length, m.index + m[0].length + Number(m[1])).trim();
  }
  return '';
}

/** 문단 하나의 누름틀들 */
function 문단의누름틀(p: ElementNode): 누름틀[] {
  const 줄: ElementNode[] = [];
  for (const r of childrenNamed(p, 'hp:run')) for (const c of r.children) if (c.kind === 'element') 줄.push(c);
  const 나온: 누름틀[] = [];
  for (let i = 0; i < 줄.length; i++) {
    const c = 줄[i]!;
    if (!시작인가(c)) continue;
    const 시작 = findAll(c, 'hp:fieldBegin').find((f) => getAttr(f, 'type') === 'CLICK_HERE')!;
    const id = getAttr(시작, 'id');
    const 칸들: ElementNode[] = [];
    let 닫힘 = false;
    for (let j = i + 1; j < 줄.length; j++) {
      const d = 줄[j]!;
      if (d.name === 'hp:ctrl' && findAll(d, 'hp:fieldEnd').some((e) => getAttr(e, 'beginIDRef') === id)) { 닫힘 = true; break; }
      if (d.name === 'hp:t') 칸들.push(d);
    }
    if (!닫힘) continue;          // 문단을 넘는 누름틀 — 다루지 않는다
    나온.push({
      이름: getAttr(시작, 'name') ?? '', 값: 칸들.map(글자칸읽기).join(''), 안내: 안내읽기(시작),
      문단: p, 시작, 시작ctrl: c, 칸들,
    });
  }
  return 나온;
}

/** 뿌리들 아래 모든 누름틀 (문서 차례) */
export function 누름틀찾기(뿌리들: ElementNode[]): 누름틀[] {
  return 뿌리들.flatMap((r) => findAll(r, 'hp:p').flatMap(문단의누름틀));
}

/** 누름틀 값을 바꾼다 — 첫 글자 칸에 넣고 나머지는 비운다. 칸이 없으면 시작 표시 뒤에 만든다 */
export function 누름틀쓰기(f: 누름틀, 값: string): 결과<{ 바뀐수: number }> {
  const 나쁜것 = 못쓰는제어문자(값);
  if (나쁜것) return 안됨(`값에 XML 이 못 쓰는 제어문자 ${나쁜것.글자} 가 있다`, '그 글자를 빼고 다시 줘라.');
  if (f.값 === 값) return 됨({ 바뀐수: 0 });
  if (f.칸들.length === 0) {
    const t = createElement('hp:t');
    글자칸쓰기(t, 값);
    if (!insertAfter(f.시작ctrl, t)) return 안됨('누름틀 자리에 글자 칸을 못 끼웠다', '이 MCP 의 버그다.');
    return 됨({ 바뀐수: 1 });
  }
  글자칸쓰기(f.칸들[0]!, 값);
  for (const t of f.칸들.slice(1)) 글자칸쓰기(t, '');
  return 됨({ 바뀐수: 1 });
}
