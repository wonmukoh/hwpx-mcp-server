/**
 * **라벨로 채운다 — `edit` 의 `fill`.**
 *
 * 양식의 값 칸에는 ID 를 알려 줄 글이 없다. 그래서 「성명」 칸을 `find` 로 찾고, 그 **옆 칸**의 ID 를
 * 모델이 셈해서 `set_text` 했다. 합친 칸이 끼면 그 셈이 잘 틀린다 (칸 번호는 덮인 자리까지 센다).
 *
 * `fill` 은 라벨만 받는다: `{ op: "fill", find: "성명", text: "홍길동" }`.
 * 라벨 칸을 찾아 **오른쪽 칸**(없거나 차 있으면 **아래 칸**)이 비었으면 거기에 넣고, 넣은 칸을 답한다.
 *
 * **남의 칸을 덮지 않는다.** 이럴 때는 넣지 않고 후보 칸 ID 를 준다 — 모델이 `set_text` 로 골라 넣는다:
 *
 *   - 라벨이 여러 곳이다 (신청인 「성명」 과 보호자 「성명」)
 *   - 옆·아래 칸이 둘 다 차 있다
 *   - 라벨이 칸 전체가 아니라 글 가운데 있다 (「이름 :      」 한 줄)
 *
 * 라벨 → 값으로 서식을 채우는 것은 kordoc(MIT, chrisryugj/kordoc)의 `fill_form` 에서 본 생각이다.
 * 코드는 옮기지 않았다. kordoc 은 같은 라벨의 모든 자리에 넣지만, 우리는 한 곳으로 정해질 때만 넣는다.
 */
import { 표, type 문서, type 문단, 됨, 안됨, type 결과, 셀아이디풀기, 곁글인가 } from '@hwpx/doc';
import type { ElementNode } from '@hwpx/owpml';

/** 견줄 때의 꼴 — 빈칸(전각 포함)을 다 빼고, 끝의 쌍점을 뗀다. 「성  명 :」 = 「성명」 */
export const 라벨꼴 = (s: string) => s.replace(/[\s 　]/g, '').replace(/[:：]+$/, '');

/** 값 칸이 비었나 — 빈칸·밑줄·괄호·줄표·자리표시 동그라미(○)만 있으면 빈 것으로 본다 */
export const 빈값인가 = (s: string) => /^[\s 　_()（）\-—–~.·,○〇]*$/.test(s);

interface 찾은라벨 { 라벨칸: string; 넣을칸?: string; 어디?: '오른쪽' | '아래'; 찬칸: string[] }

/**
 * 라벨 칸들과 그 값 칸을 찾는다. `표ID` 를 주면 그 표 안에서만.
 * 자리 지도를 표마다 한 번 짓는다 — `시작셀` 을 칸마다 부르면 큰 표에서 느리다.
 */
export function 라벨찾기(
  d: 문서, 라벨: string, 칸글: (el: unknown) => string, 표ID?: string,
): { 맞은: 찾은라벨[]; 글속: string[] } {
  const 찾을 = 라벨꼴(라벨);
  const 맞은: 찾은라벨[] = [];
  const 글속: string[] = [];
  for (const s of d.구역들) {
    for (const 표el of s.표들 as ElementNode[]) {
      const 이표 = d.이름표.아이디(표el);
      if (표ID !== undefined && 이표 !== 표ID) continue;
      const t = new 표(표el);
      const 지도 = new Map<string, { 글: string; 줄: number; 칸: number; 줄폭: number; 칸폭: number }>();
      for (const c of t.셀들) {
        const a = c.자리;
        지도.set(`${a.row},${a.col}`, { 글: 칸글(c.el), 줄: a.row, 칸: a.col, 줄폭: a.rowSpan, 칸폭: a.colSpan });
      }
      for (const c of 지도.values()) {
        const 꼴 = 라벨꼴(c.글);
        if (꼴 !== 찾을) {
          if (꼴.includes(찾을) && 글속.length < 3) 글속.push(d.셀아이디(이표, c.줄, c.칸));
          continue;
        }
        const 것: 찾은라벨 = { 라벨칸: d.셀아이디(이표, c.줄, c.칸), 찬칸: [] };
        // 오른쪽 먼저 — 라벨이 덮은 칸 바로 다음에서 **시작하는** 칸 (위에서 내려온 합친 칸이면 값 칸이 아니다)
        for (const [어디, 줄, 칸] of [['오른쪽', c.줄, c.칸 + c.칸폭], ['아래', c.줄 + c.줄폭, c.칸]] as const) {
          const 옆 = 지도.get(`${줄},${칸}`);
          if (!옆) continue;
          const id = d.셀아이디(이표, 줄, 칸);
          if (빈값인가(옆.글)) { 것.넣을칸 = id; 것.어디 = 어디; break; }
          것.찬칸.push(`${어디} ${id} «${옆.글.replace(/\s+/g, ' ').trim().slice(0, 20)}»`);
        }
        맞은.push(것);
      }
    }
  }
  return { 맞은, 글속 };
}

/** `fill` 하나 — 넣을 칸이 한 곳으로 정해질 때만 그 칸 ID 를 준다 */
export function 채울칸(
  d: 문서, 라벨: string, 칸글: (el: unknown) => string, 표ID?: string,
): 결과<{ 넣을칸: string; 라벨칸: string; 어디: '오른쪽' | '아래' }> {
  if (라벨꼴(라벨) === '') return 안됨('fill 의 find(라벨)가 비었다', '값 칸 옆에 적힌 글(「성명」 「연락처」)을 줘라.');
  const { 맞은, 글속 } = 라벨찾기(d, 라벨, 칸글, 표ID);
  const 어느표 = 표ID !== undefined ? `${표ID} 에서 ` : '';
  if (맞은.length === 0) {
    return 안됨(
      `${어느표}'${라벨}' 만 든 라벨 칸을 못 찾았다`,
      글속.length
        ? `그 글은 칸의 글 가운데에 있다 (${글속.join(', ')}) — 그 칸을 get_content 로 읽고 set_text 로 고쳐라.`
        : '문서 전체 글(get_content)에서 표를 보고 값 칸을 cell_표_줄_칸 으로 짚어 set_text 하라. 표 밖 글이면 replace 를 써라.',
    );
  }
  const 넣을수있는 = 맞은.filter((m) => m.넣을칸 !== undefined);
  if (맞은.length > 1) {
    return 안됨(
      `${어느표}'${라벨}' 라벨이 ${맞은.length}곳이다 — 어느 것인지 모른다`,
      `넣을 칸을 골라 set_text 하라: ${맞은.map((m) => (m.넣을칸 ? `${m.넣을칸} (${m.라벨칸} 의 ${m.어디})` : `${m.라벨칸} 옆은 차 있다`)).join(', ')}.`
      + (표ID === undefined ? ' 표가 다르면 id 에 표 ID(tbl_…)를 줘도 된다.' : ''),
    );
  }
  if (넣을수있는.length === 0) {
    return 안됨(
      `'${라벨}' (${맞은[0]!.라벨칸}) 옆에 빈 칸이 없다`,
      맞은[0]!.찬칸.length
        ? `이미 차 있다: ${맞은[0]!.찬칸.join(', ')}. 덮어쓰려면 그 칸에 set_text 하라.`
        : '오른쪽·아래에 칸이 없다. 문서 전체 글에서 표를 보고 값 칸을 짚어 set_text 하라.',
    );
  }
  const m = 넣을수있는[0]!;
  return 됨({ 넣을칸: m.넣을칸!, 라벨칸: m.라벨칸, 어디: m.어디! });
}

// ── 명부 한 열 (`fill` 의 `down`) ──────────────────────────────────────────

const 합계말 = new Set(['계', '합계', '총계', '합', '총합계']);

/**
 * 라벨(머리 칸) **아래** 빈 칸들에 값 여러 개를 차례로 — 명부 표의 「성명」 열을 한 번에 채운다.
 *
 * 라벨 아래로 내려가 **처음 빈 칸부터 값 수만큼 이어진 빈 칸**을 준다. 사이에 찬 칸·합친 칸이 끼거나
 * 「계」 줄에 닿아 모자라면 **하나도 안 넣는다** — 반만 넣고 멈추면 어디까지 넣었는지 헷갈린다.
 */
export function 아래칸들(
  d: 문서, 라벨: string, 칸글: (el: unknown) => string, 개수: number, 표ID?: string,
): 결과<{ 칸들: string[]; 라벨칸: string }> {
  if (라벨꼴(라벨) === '') return 안됨('fill 의 find(라벨)가 비었다', '열 머리 칸의 글(「성명」)을 줘라.');
  const { 맞은 } = 라벨찾기(d, 라벨, 칸글, 표ID);
  if (맞은.length === 0) return 안됨(`'${라벨}' 만 든 머리 칸을 못 찾았다`, '문서 전체 글에서 표를 보고 머리 칸의 글을 그대로 줘라.');
  if (맞은.length >= 2) {
    return 안됨(`'${라벨}' 머리 칸이 ${맞은.length}곳이다`, `id 에 표 ID(tbl_…)를 줘 좁혀라: ${맞은.map((m) => m.라벨칸).join(', ')}.`);
  }
  const 라벨칸 = 맞은[0]!.라벨칸;
  const 자리 = 셀아이디풀기(라벨칸)!;
  const 찾 = d.찾기(자리.표아이디);
  if (!찾.ok || 찾.value.갈래 !== '표') return 안됨(`${자리.표아이디} 를 못 찾았다`, 'get_outline 으로 표 ID 를 다시 받아라.');
  const t = 찾.value.표;
  const 라벨셀 = t.셀(자리.row, 자리.col)!;
  const 칸들: string[] = [];
  for (let y = 자리.row + 라벨셀.자리.rowSpan; y < t.줄수 && 칸들.length < 개수; y++) {
    const 첫 = t.셀(y, 0);
    if (첫 && 합계말.has(칸글(첫.el).replace(/[\s 　]/g, ''))) break;     // 「계」 줄은 이름 칸이 아니다
    const c = t.셀(y, 자리.col);
    const 시작인가 = c !== undefined && c.자리.row === y && c.자리.col === 자리.col;
    const 빈가 = 시작인가 && 빈값인가(칸글(c!.el));
    if (빈가) { 칸들.push(d.셀아이디(자리.표아이디, y, 자리.col)); continue; }
    if (칸들.length > 0) break;                                           // 이어진 빈 칸이 끊겼다
  }
  if (칸들.length < 개수) {
    return 안됨(
      `${라벨칸} 아래 이어진 빈 칸이 ${칸들.length}개라 값 ${개수}개를 못 넣는다 — 하나도 안 넣었다`,
      '줄이 모자라면 insert_row 로 늘리고 다시 하라. 사이에 찬 칸이 있으면 값을 나눠 주거나 set_text 로 칸을 짚어라.',
    );
  }
  return 됨({ 칸들, 라벨칸 });
}

// ── 글 가운데 라벨 (「이름 :          」) ────────────────────────────────────

const 막기 = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 라벨 칸이 없을 때 — **글 가운데** 「라벨 :」 뒤의 빈자리(빈칸·밑줄 둘 이상, 또는 빈 괄호)를 찾는다.
 * 문서 전체에서 **한 곳뿐**일 때만 준다. 「성  명 :」 처럼 라벨 글자 사이의 빈칸은 가리지 않는다.
 */
export function 글속빈자리(d: 문서, 라벨: string):
  결과<{ p: 문단; 문단ID: string; 찾을: string; 새글: (값: string) => string }> | { ok: false; 없음: true; 이유: string; 어떻게: string } {
  const 꼴 = 라벨꼴(라벨);
  if (꼴 === '') return 안됨('fill 의 find(라벨)가 비었다', '라벨 글을 줘라.');
  const 라벨식 = [...꼴].map(막기).join('[ \\u3000]*');
  const 식 = new RegExp(`(?<![가-힣A-Za-z0-9])(${라벨식}[ \\u3000]*[:：]?[ \\u3000]*)([ \\u3000_]{2,}|\\([ \\u3000]{2,}\\))`, 'g');
  const 걸린: { p: 문단; 앞: string; 빈: string; 뒤있나: boolean }[] = [];
  for (const s of d.구역들) {
    for (const p of s.모든문단들) {
      if (곁글인가(p.el)) continue;
      const 글 = p.글;
      for (const m of 글.matchAll(식)) {
        const 끝 = m.index! + m[0].length;
        걸린.push({ p, 앞: m[1]!, 빈: m[2]!, 뒤있나: /\S/.test(글.slice(끝, 끝 + 1)) });
      }
    }
  }
  if (걸린.length === 0) return { ok: false, 없음: true, 이유: `'${라벨}' 뒤 빈자리를 못 찾았다`, 어떻게: '' };
  if (걸린.length > 1) {
    return 안됨(
      `'${라벨}' 뒤 빈자리가 ${걸린.length}곳이다 — 어느 것인지 모른다`,
      `그 문단을 골라 replace 로 고쳐라: ${걸린.map((x) => d.이름표.아이디(x.p.el)).join(', ')}.`,
    );
  }
  const x = 걸린[0]!;
  // 빈 괄호면 괄호 안에, 빈칸·밑줄이면 그 자리에. 뒤에 글이 이어지면 한 칸 띄운다
  const 새글 = (값: string) => x.빈.startsWith('(')
    ? `${x.앞}( ${값} )`
    : `${x.앞.replace(/[ 　]+$/, '')} ${값}${x.뒤있나 ? ' ' : ''}`;
  return 됨({ p: x.p, 문단ID: d.이름표.아이디(x.p.el), 찾을: x.앞 + x.빈, 새글 });
}
