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
import { 표, type 문서, 됨, 안됨, type 결과 } from '@hwpx/doc';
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
