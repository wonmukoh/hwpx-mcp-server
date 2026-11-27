/**
 * **문서 전체 글 — 표의 짜임을 살려서.**
 *
 * 전에는 `get_content`(id 없이)가 문단을 다 한 줄씩 냈다. 표도 칸마다 한 줄로 풀려,
 * 「참여 여부 / 연락처 / 참여 / 불참 / 부모님 / 본인」 처럼 **어느 칸이 어느 줄인지 사라졌다.**
 * 양식을 채우려면 표마다 `get_content` 를 다시 불러야 했다 (가정통신문 회신서: 표 3개, 3번 더).
 *
 * 이제 표는 이렇게 낸다:
 *
 *     [tbl_abc 3×4]
 *     0|구분|성명|<|비고
 *     1|^|||
 *     2|계|||
 *
 *   - `[표ID 줄×칸]` 다음에 줄마다 `줄번호|칸|칸|…`. 칸 번호는 0부터 센다. 칸 ID 는 `cell_표_줄_칸` 이라
 *     이것만 읽고 바로 고칠 수 있다 (표 ID 에서 `tbl_` 를 뗀 것이 「표」 다).
 *   - `<` 는 왼쪽 칸에, `^` 는 위 칸에 **합쳐진 자리**다. 거기에는 글을 못 쓴다.
 *   - 칸 안 줄 나눔은 `<br>`, 글자 `|` 는 `\|`. 칸의 글이 마침 `<`·`^` 한 글자면 `\<`·`\^` 로 적는다.
 *   - 합친 데 없이 다 빈 줄이 이어지면 `3~7|` 한 줄로 줄인다 — 명부 표의 빈 줄 서른 개를 다 찍지 않는다.
 *   - **글이 긴 칸(문단 여섯 이상)이나 표가 든 칸은 아래로 뺀다** — 칸에는 `>cell_…` 만 적고,
 *     표 다음에 `[cell_…]` … `[/]` 사이에 문단을 한 줄씩, 안의 표는 제자리에 낸다.
 *     가정통신문은 본문 전체가 한 칸에 들어 있다 — 그것을 `<br>` 로 이은 한 줄로 내면 못 읽는다.
 *   - 칸이 하나뿐인 표는 `[tbl_… 1×1]` … `[/]` 사이에 같은 꼴로 푼다 (칸 ID 는 `cell_표_0_0`).
 *
 * **촘촘하게 적는다** — 칸 사이에 빈칸을 안 두고, 합친 자리는 한 바이트로. 풀어 쓴 꼴(`0| 구분 | 성명 | ← |`)은
 * 표본 61편에서 전체 글이 11% 늘었다. 표 짜임을 얻는 값이 그만큼이면 비싸다.
 *
 * 문서를 Markdown 으로 읽어 표를 병합 칸까지 표로 내는 것은 kordoc(MIT, chrisryugj/kordoc)의 `parse_document` 에서
 * 본 생각이다. 코드는 옮기지 않았다 — 우리는 줄·칸 **번호**를 실어 칸 ID 로 곧장 이어지게 했다.
 */
import { 표, type 문서 } from '@hwpx/doc';
import { childrenNamed, getAttr, 런글읽기, type ElementNode } from '@hwpx/owpml';

/** 표·칸의 ID 를 내는 길 — 문서가 준다 */
interface 이름길 {
  표: (t: ElementNode) => string;
  칸: (t: ElementNode, 줄: number, 칸: number) => string;
}

/** 이만큼 문단이 든 칸은 줄 안에 안 싣고 아래로 뺀다 */
export const 긴칸문단 = 6;

const 런글 = (p: ElementNode) => childrenNamed(p, 'hp:run').map((r) => 런글읽기(r)).join('');

/**
 * 곁글(각주·미주·메모)의 뿌리인가 — 그 밑은 본문이 아니라 안 들어간다.
 * `곁글인가` 는 문단마다 조상을 끝까지 거슬러 오른다. 여기서는 **내려가면서** 가르니 한 번이면 된다
 * (교육부 기본계획 1,035문단에서 전체 읽기가 옛 판보다 느려져서 바꿨다).
 */
const 곁글뿌리 = (e: ElementNode) => e.name === 'hp:footNote' || e.name === 'hp:endNote'
  || (e.name === 'hp:fieldBegin' && getAttr(e, 'type') === 'MEMO');

/**
 * 칸 안의 글을 한 줄로 — **칸에 든 것을 다** (글상자 안 글까지).
 * 표가 들었거나 문단이 많으면 `undefined` — 그 칸은 아래로 뺀다.
 * `get_content(칸)` 은 칸의 제 문단만 준다 (되쓰기 꼴). 여기는 읽기용이라 빠뜨리지 않는 쪽을 고른다.
 */
function 칸속글(tc: ElementNode): string | undefined {
  const 줄들: string[] = [];
  const 걷기 = (el: ElementNode): boolean => {
    for (const c of el.children) {
      if (c.kind !== 'element' || 곁글뿌리(c)) continue;
      if (c.name === 'hp:tbl') return false;
      if (c.name === 'hp:p') 줄들.push(런글(c));
      if (!걷기(c)) return false;
    }
    return true;
  };
  if (!걷기(tc) || 줄들.length >= 긴칸문단) return undefined;
  const 글 = 줄들.join('\n').trim().replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  // 칸의 글이 마침 표시와 같은 한 글자면 합친 자리와 헷갈린다. `>` 로 시작하는 글도 「아래로 뺀 칸」과 가른다
  return 글 === '<' || 글 === '^' || 글.startsWith('>') ? `\\${글}` : 글;
}

/**
 * 표 하나를 줄 글로. 칸이 여럿인 표는 줄마다 한 줄, 그 뒤에 아래로 뺀 칸들을 차례로.
 * 칸이 하나뿐인 표는 푼다 — `[tbl_… 1×1]` 과 `[/]` 사이에 그 칸의 문단을 한 줄씩.
 */
export function 표줄글(t: ElementNode, 이름: 이름길): string[] {
  const tt = new 표(t);
  const 줄수 = tt.줄수;
  const 칸수 = tt.칸수;
  const 칸들 = tt.셀들;
  const 표ID = 이름.표(t);
  // **표 제목(캡션)도 글이다** — 칸만 보면 「< … 개요 >」 같은 제목이 사라진다 (읽기 회귀로 잡았다)
  const 제목줄: string[] = [];
  for (const c of childrenNamed(t, 'hp:caption')) 훑기(c, 제목줄, 이름);
  if (칸들.length === 1) {
    const 낸것: string[] = [`[${표ID} 1×1]`, ...제목줄];
    훑기(칸들[0]!.el, 낸것, 이름);
    낸것.push('[/]');
    return 낸것;
  }
  // 자리 지도를 한 번에 — `시작셀` 은 부를 때마다 칸을 다 훑는다 (3000줄 표에서 느리다)
  const 지도: (string | undefined)[][] = Array.from({ length: 줄수 }, () => new Array<string | undefined>(칸수).fill(undefined));
  const 홀로: boolean[] = new Array<boolean>(줄수).fill(true);
  const 뺀칸: { id: string; el: ElementNode }[] = [];
  for (const c of 칸들) {
    const a = c.자리;
    let 글 = 칸속글(c.el);
    if (글 === undefined) {
      const id = 이름.칸(t, a.row, a.col);
      뺀칸.push({ id, el: c.el });
      글 = `>${id}`;
    }
    for (let y = a.row; y < Math.min(a.row + a.rowSpan, 줄수); y++) {
      if (a.rowSpan > 1 || a.colSpan > 1) 홀로[y] = false;
      for (let x = a.col; x < Math.min(a.col + a.colSpan, 칸수); x++) {
        지도[y]![x] = y === a.row && x === a.col ? 글 : (y === a.row ? '<' : '^');
      }
    }
  }
  const 낸것: string[] = [`[${표ID} ${줄수}×${칸수}]`, ...제목줄];
  const 빈줄 = (y: number) => 홀로[y]! && 지도[y]!.every((v) => v === '');
  for (let y = 0; y < 줄수; y++) {
    if (빈줄(y)) {
      let 끝 = y;
      while (끝 + 1 < 줄수 && 빈줄(끝 + 1)) 끝++;
      if (끝 > y) { 낸것.push(`${y}~${끝}|`); y = 끝; continue; }
    }
    낸것.push(`${y}|${지도[y]!.map((v) => v ?? '').join('|')}`);
  }
  // 아래로 뺀 칸 — 문단을 한 줄씩, 안의 표는 제자리에
  for (const { id, el } of 뺀칸) {
    낸것.push(`[${id}]`);
    훑기(el, 낸것, 이름);
    낸것.push('[/]');
  }
  return 낸것;
}

/**
 * 요소 밑을 **문서 차례대로** 걸으며 문단은 한 줄씩, 표는 `표줄글` 로 낸다.
 * 문단 안의 글상자·머리말 문단도 제 차례에 나온다. 각주·메모(곁글)는 안 섞는다.
 */
function 훑기(el: ElementNode, 줄들: string[], 이름: 이름길): void {
  for (const c of el.children) {
    if (c.kind !== 'element' || 곁글뿌리(c)) continue;
    if (c.name === 'hp:tbl') { 줄들.push(...표줄글(c, 이름)); continue; }
    if (c.name === 'hp:p') 줄들.push(런글(c));
    훑기(c, 줄들, 이름);
  }
}

/**
 * 문서 전체 글. 표 밖 문단은 전과 같이 한 줄씩, 표는 그 표가 놓인 자리에 `표줄글` 로.
 * 각주·메모(곁글)는 전처럼 안 섞는다.
 */
export function 문서글(d: 문서): string {
  const 이름: 이름길 = {
    표: (t) => d.이름표.아이디(t),
    칸: (t, 줄, 칸) => d.셀아이디(d.이름표.아이디(t), 줄, 칸),
  };
  const 줄들: string[] = [];
  for (const s of d.구역들) 훑기(s.root, 줄들, 이름);
  return 줄들.join('\n');
}
