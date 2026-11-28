/**
 * **표기 검토 — 공문서 표기 규정에 어긋난 곳을 짚는다.** 고치지 않는다.
 *
 * Draftsmith(`gemini-studio` `src/main/review-rules.js`, 2026-11-28 `fd1350c`)의 「검토 · 점검」 규칙을
 * **그대로 옮겼다** (Draftsmith 를 해체하며 hwpx-mcp 로 넘김, 사용자 결정 2026-11-28).
 * 규칙·잣대·헛짚기 사례는 옮기며 바꾸지 않았다 — 같은 87건 시험(`test/표기검토.test.ts`)이 그대로 통과한다.
 * 고친 것은 JS → TS 꼴과 이름 내보내기뿐이다.
 *
 * 이 파일은 순수 함수다. 문서에서 조각·표를 모으는 것은 `도구.ts` 의 `표기검토모으기` 가 한다.
 * `get_content` 의 `review: true` 가 부른다.
 *
 * ## 잣대
 *
 * 학교 공문서 기본 규칙(`korean-plan-writer` 스킬의 format-rules 와 같은 내용). 만들 때 잣대와 볼 때
 * 잣대가 다르면 만든 것을 스스로 틀렸다고 한다. 규정을 바꾸면 여기도 같이 본다.
 *
 * ## 기계로 **확실히** 가릴 수 있는 것만 · **헛짚기가 제일 해롭다**
 *
 *     「하기」     「하기 위해」에 늘 나온다 → 「하기와 같이」만 짚는다
 *     「N시」      「3시간」 「시작」 → 「14시 00분」 「오후 2시」 꼴만 짚는다
 *     「끝」       「끝나다」 「끝까지」 → 문단 맨 끝의 「끝」만 본다
 *     「오후 2시」  「14:00(오후 2시)」는 안내문에서 허용 → 괄호로 풀어 준 것은 안 짚는다
 *     요일          해를 모르면 안 따진다 — 짐작으로 틀렸다고 하지 않는다
 *
 * ## 얼마나 틀렸나 — 셋으로 가른다
 *
 *     틀림     규정에 어긋난다. 반려 사유가 된다   (요일이 틀림, 날짜에 온점 빠짐 …)
 *     확인     틀렸을 수 있다. 사람이 봐야 한다    (주민등록번호처럼 보이는 것 …)
 *     다듬기   규정의 「자주 틀리는 표기」         (금번 → 이번 …)
 *
 * ## `검산.ts` 와의 관계
 *
 * `검산.ts`(저장·전체 읽기 때 저절로 붙는 `checks`)는 「틀림이 분명한 것」만, 표기법은 안 본다.
 * 표기 검토는 사람이 **부를 때만** 돈다. 요일·표 합계는 두 곳에 다 있으나 잣대가 다르다
 * (검산: 여러 해를 후보로 놓고 하나라도 맞으면 말 안 함 / 검토: 학년도가 하나뿐일 때 그 해로 셈함).
 * 검토 답에는 검산의 **곱·합**(산출근거 `30,000원 × 20명 = …`)을 더해 넣는다 — 검토에는 없던 것이다.
 */

export type 정도 = '틀림' | '확인' | '다듬기';
export interface 지적 {
  id?: string;
  어디?: string;
  규칙: string;
  정도: 정도;
  무엇: string;
  왜: string;
  이렇게?: string;
}
export interface 조각 { id: string; 어디?: string; 종류?: 'paragraph' | 'cell'; text: string; numbering?: string }
export interface 검토표 {
  어디?: string;
  rows: number;
  cols: number;
  cells: { id: string; text: string; row: number; col: number; covered_by?: string }[];
}

const 요일글 = ['일', '월', '화', '수', '목', '금', '토'];

/** 그 날이 참말로 있는 날인가 — 2월 30일 같은 것을 거른다 */
export function 있는날(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
export function 요일(y: number, m: number, d: number): string {
  return 요일글[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** 보통 빈칸 하나와 같은 띄움인가 — 묶음 빈칸(U+00A0)도 같은 것으로 본다 */
function 한칸(s: string): boolean {
  return s === ' ' || s === ' ';
}

/** 띄움의 폭을 반 글자 단위로 센다. ' '·U+00A0 → 1, U+3000 → 2. 폭을 모르는 글자(탭 등)가 섞이면 null */
function 띄움폭(s: string): number | null {
  let n = 0;
  for (const ch of String(s || '')) {
    if (ch === ' ' || ch === ' ') n += 1;
    else if (ch === '　') n += 2;
    else return null;
  }
  return n;
}

/** 한글 글자의 받침 번호 (없으면 0, ㄴ=4, ㄹ=8). 한글이 아니면 -1 */
export function 받침(ch: string): number {
  const c = ch.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return -1;
  return c % 28;
}

type 규칙함수 = (text: string, 옵션: { 학년도: number | null }) => 지적[];

/* ------------------------------------------------------------------ 규칙들 */

/**
 * **요일 검산** — 「가장 흔한 반려 사유」.
 * 해가 없는 날짜는 (1) 같은 조각 안 앞에 나온 해, (2) 문서에 학년도가 하나뿐이면 그것(3~12월은 그 해, 1~2월은 다음 해),
 * (3) 둘 다 없으면 따지지 않는다.
 */
const 요일검산: 규칙함수 = (text, 옵션) => {
  const 지적: 지적[] = [];
  const 학년도 = 옵션 && Number.isInteger(옵션.학년도) ? 옵션.학년도 : null;
  // 해는 네 자리이거나 따옴표로 줄인 두 자리(`’25.`). 줄인 꼴도 해는 분명하니 요일은 검산한다
  const 날짜 = /(?:(\d{4})\.\s*|[’'‘]\s?(\d{2})\.\s*)?(\d{1,2})\.\s*(\d{1,2})\.\s*\(\s*([월화수목금토일])\s*\)/g;
  let 해: number | null = null;
  let m: RegExpExecArray | null;
  while ((m = 날짜.exec(text))) {
    const [전체, 네자리, 두자리, 월글, 일글, 적힌] = m as unknown as string[];
    if (네자리) 해 = Number(네자리);
    else if (두자리) 해 = 2000 + Number(두자리);
    // 해 없이 시작하는 것이 앞 글자의 꼬리일 수 있다 — 「1.5.(월)」 같은 것은 날짜가 아니다
    if (!네자리 && !두자리 && m.index > 0 && /[\d.]/.test(text[m.index - 1]!)) continue;
    const mo = Number(월글);
    const d = Number(일글);
    let y = 해;
    let 셈한해 = false;
    if (!y && 학년도) {
      y = mo >= 3 ? 학년도 : 학년도 + 1;
      셈한해 = true;
    }
    if (!y) continue;
    if (!있는날(y, mo, d)) {
      지적.push({ 규칙: '없는 날짜', 정도: '틀림', 무엇: 전체!, 왜: `${y}년 ${mo}월에는 ${d}일이 없습니다.` });
      continue;
    }
    const 참 = 요일(y, mo, d);
    if (참 !== 적힌) {
      지적.push({
        규칙: '요일',
        정도: '틀림',
        무엇: 전체!,
        왜: `${y}. ${mo}. ${d}. 은 ${참}요일입니다(${적힌}요일로 적혀 있습니다).`
          + (셈한해 ? ` 해는 문서의 ${학년도}학년도로 셈했습니다.` : ''),
        이렇게: 전체!.replace(/\(\s*[월화수목금토일]\s*\)/, `(${참})`),
      });
    }
  }
  return 지적;
};

/** 문서 전체 글에서 **학년도가 하나뿐일 때만** 그 해. 둘 이상이면 null — 짐작하지 않는다 */
export function 한학년도(전체글: string): number | null {
  const 모두 = new Set<number>();
  const re = /(\d{4})\s*학년도/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(전체글 || '')))) 모두.add(Number(m[1]));
  return 모두.size === 1 ? [...모두][0]! : null;
}

/**
 * **날짜 모양** — 규정 1. `2026. 3. 2` · `2026. 03. 02.` · `2026.3.2.` · `2026-03-02` · `2026년 3월 2일` → `2026. 3. 2.`
 * 해(네 자리)가 앞에 있는 것만 본다 (「3.5점」 「1.2배」 같은 소수를 날짜로 읽지 않게).
 */
const 날짜모양: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  const 바른꼴 = (y: string | number, mo: string, d: string) => `${y}. ${Number(mo)}. ${Number(d)}.`;
  let m: RegExpExecArray | null;

  const 하이픈 = /(?<!\d)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/g;
  while ((m = 하이픈.exec(text))) {
    if (!있는날(+m[1]!, +m[2]!, +m[3]!)) continue;
    지적.push({ 규칙: '날짜 모양', 정도: '틀림', 무엇: m[0], 왜: '날짜는 온점으로 씁니다.', 이렇게: 바른꼴(m[1]!, m[2]!, m[3]!) });
  }

  const 글자 = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/g;
  while ((m = 글자.exec(text))) {
    // 가정통신문의 **발신 날짜**(그 줄에 날짜 하나뿐)는 `2026년 10월 6일` 꼴이 관행이다 — 줄 전체가 날짜뿐이면 안 짚는다
    const 줄머리 = text.lastIndexOf('\n', m.index) + 1;
    const 줄끝 = text.indexOf('\n', m.index + m[0].length);
    if (text.slice(줄머리, 줄끝 < 0 ? text.length : 줄끝).trim() === m[0]) continue;
    지적.push({ 규칙: '날짜 모양', 정도: '틀림', 무엇: m[0], 왜: '연·월·일 글자를 빼고 그 자리에 온점을 찍습니다.', 이렇게: 바른꼴(m[1]!, m[2]!, m[3]!) });
  }

  // 온점 꼴 — 한 번에 잡고 무엇이 어긋났는지 가른다. 앞에 수·온점·라틴 글자가 붙으면 날짜가 아니다 (「v2026.3.20」)
  const 온점 = /(?<![\d.A-Za-z])(\d{4})\.(\s*)(\d{1,2})\.(\s*)(\d{1,2})(\.?)(?![\d])/g;
  while ((m = 온점.exec(text))) {
    const [, y, 틈1, mo, 틈2, d, 끝점] = m as unknown as string[];
    if (!있는날(+y!, +mo!, +d!)) continue;
    const 탈: string[] = [];
    if (!끝점) 탈.push('마지막 온점이 빠졌습니다');
    if (/^0\d/.test(mo!) || /^0\d/.test(d!)) 탈.push('월·일 앞에 0을 붙이지 않습니다');
    if (!한칸(틈1!) || !한칸(틈2!)) 탈.push('온점 뒤에는 한 칸 띄웁니다');
    if (!탈.length) continue;
    지적.push({ 규칙: '날짜 모양', 정도: '틀림', 무엇: m[0], 왜: `${탈.join(' · ')}.`, 이렇게: 바른꼴(y!, mo!, d!) });
  }

  // **두 자리로 줄인 해** — `’25.9.29.`. 「다듬기」로 둔다 (실제 문서 한 편에서 23건이 쏟아져 진짜 반려 사유를 묻었다)
  const 줄인해 = /[’'‘]\s?(\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})(\.?)(?!\d)/g;
  while ((m = 줄인해.exec(text))) {
    const y = 2000 + Number(m[1]);
    if (!있는날(y, +m[2]!, +m[3]!)) continue;
    지적.push({ 규칙: '날짜 모양', 정도: '다듬기', 무엇: m[0], 왜: '해는 네 자리로 씁니다.', 이렇게: 바른꼴(y, m[2]!, m[3]!) });
  }

  // **해 없는 짧은 날짜** — `9.29.(월)`. 소수와 헷갈리지 않게 뒤에 요일 괄호가 붙은 것만 본다
  const 짧은 = /(?<![\d.A-Za-z])(\d{1,2})\.(\s*)(\d{1,2})\.(\s*)\(\s*([월화수목금토일])\s*\)/g;
  while ((m = 짧은.exec(text))) {
    const [, mo, 틈1, d, , 요] = m as unknown as string[];
    // 앞에 해가 붙은 것은 위에서 이미 봤다 — 「2026. 9.29.(월)」 의 꼬리가 아닌지
    if (/\d{4}\.\s*$/.test(text.slice(Math.max(0, m.index - 7), m.index))) continue;
    if (+mo! < 1 || +mo! > 12 || +d! < 1 || +d! > 31) continue;
    if (한칸(틈1!)) continue;
    지적.push({ 규칙: '날짜 모양', 정도: '틀림', 무엇: m[0], 왜: '온점 뒤에는 한 칸 띄웁니다.', 이렇게: `${Number(mo)}. ${Number(d)}.(${요})` });
  }
  return 지적;
};

/**
 * **시각** — 규정 2. 24시각제, 쌍점. `오후 2시` → `14:00`, `14시 00분` → `14:00`.
 * 안 짚는 것: `14:00(오후 2시)`(괄호로 풀어 줌), `N시` 하나만(「3시간」 「시작」).
 */
const 시각: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  let m: RegExpExecArray | null;
  const 오전오후 = /(오전|오후)\s*(\d{1,2})\s*(?:시(?:\s*(\d{1,2})\s*분)?|:(\d{2}))/g;
  while ((m = 오전오후.exec(text))) {
    const 앞 = text.slice(Math.max(0, m.index - 8), m.index);
    if (/\d{1,2}:\d{2}\s*\(\s*$/.test(앞)) continue; // 14:00(오후 2시) — 허용
    let h = Number(m[2]);
    const 분 = m[3] || m[4] || '00';
    if (m[1] === '오후' && h < 12) h += 12;
    if (m[1] === '오전' && h === 12) h = 0;
    지적.push({
      규칙: '시각', 정도: '틀림', 무엇: m[0], 왜: '24시각제로 쓰고 시·분 사이에 쌍점을 찍습니다.',
      이렇게: `${String(h).padStart(2, '0')}:${String(분).padStart(2, '0')}`,
    });
  }
  const 시분 = /(?<!오전\s*|오후\s*)(?<!\d)(\d{1,2})\s*시\s*(\d{1,2})\s*분/g;
  while ((m = 시분.exec(text))) {
    지적.push({
      규칙: '시각', 정도: '틀림', 무엇: m[0], 왜: '시·분 글자를 빼고 쌍점을 찍습니다.',
      이렇게: `${String(m[1]).padStart(2, '0')}:${String(m[2]).padStart(2, '0')}`,
    });
  }
  // 시간 범위를 하이픈으로 이은 것 — 물결표로 잇는다
  const 하이픈범위 = /(?<!\d)(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})(?!\d)/g;
  while ((m = 하이픈범위.exec(text))) {
    지적.push({ 규칙: '시각', 정도: '다듬기', 무엇: m[0], 왜: '시간 범위는 물결표(~)로 잇습니다.', 이렇게: `${m[1]}~${m[2]}` });
  }
  // 쌍점 앞뒤를 띄운 시각 — `09 : 00`. 비율(「1 : 30」)과 헷갈릴 수 있어 **확인**. 시 0~24, 분 두 자리 00~59 만
  const 띈쌍점 = /(?<![\d:])(\d{1,2})(\s+:\s*|\s*:\s+)(\d{2})(?![\d:])/g;
  while ((m = 띈쌍점.exec(text))) {
    if (+m[1]! > 24 || +m[3]! > 59) continue;
    지적.push({ 규칙: '시각', 정도: '확인', 무엇: m[0], 왜: '시각이면 쌍점 앞뒤를 붙여 씁니다.', 이렇게: `${String(m[1]).padStart(2, '0')}:${m[3]}` });
  }
  return 지적;
};

/** **금액 쉼표** — 규정 3. `1250000원` → `1,250,000원`. 「원」이 바로 붙은 네 자리 넘는 수만 본다 */
const 금액: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  const 쉼표없음 = /(?<![\d,])(\d{4,})(\s*원)/g;
  let m: RegExpExecArray | null;
  while ((m = 쉼표없음.exec(text))) {
    const 바른 = Number(m[1]).toLocaleString('en-US');
    지적.push({ 규칙: '금액', 정도: '틀림', 무엇: m[0], 왜: '금액은 세 자리마다 쉼표를 찍습니다.', 이렇게: `${바른}원` });
  }
  return 지적;
};

/**
 * **끝 표시** — 규정 8. 마지막 글자에서 띄우고 `끝.`. **모양만 본다** (없다고 짚지 않는다 — 계획서에는 흔히 없다).
 * 한 칸(반 글자)도 두 칸(한 글자, 규정집 붙임 예시)도 받는다. 전각 빈칸 하나는 한 글자 폭이다.
 * 줄 나눔(Shift+Enter) 뒤 「끝.」은 띄우지 않는 것이 규정이다.
 */
const 끝표시: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  const t = text.replace(/\s+$/, '');
  if (/(^|\s)끝$/.test(t)) {
    지적.push({ 규칙: '끝 표시', 정도: '틀림', 무엇: '끝', 왜: '「끝」 뒤에 온점을 찍습니다.', 이렇게: '끝.' });
    return 지적;
  }
  const m = /(\S)(\s*)끝\.$/.exec(t);
  if (!m) return 지적;
  // 「맨끝.」 처럼 낱말의 일부면 끝 표시가 아니다
  if (m[2] === '' && /[가-힣]/.test(m[1]!)) return 지적;
  if (m[2]!.includes('\n')) {
    const 뒤 = m[2]!.slice(m[2]!.lastIndexOf('\n') + 1);
    if (뒤 !== '') {
      지적.push({ 규칙: '끝 표시', 정도: '틀림', 무엇: m[0].replace(/\n/g, '⏎'), 왜: '다음 줄로 넘긴 「끝.」은 띄우지 않고 씁니다.', 이렇게: '⏎끝.' });
    }
    return 지적;
  }
  const 폭 = 띄움폭(m[2]!);
  if (m[2] === '') {
    지적.push({ 규칙: '끝 표시', 정도: '틀림', 무엇: `${m[1]}끝.`, 왜: '마지막 글자에서 띄우고 「끝.」을 씁니다.', 이렇게: `${m[1]}  끝.` });
  } else if (폭 === null || 폭 > 2) {
    지적.push({ 규칙: '끝 표시', 정도: '틀림', 무엇: m[0], 왜: '「끝.」 앞은 한 글자(두 칸)만 띄웁니다.', 이렇게: `${m[1]}  끝.` });
  }
  return 지적;
};

/**
 * **자주 틀리는 표기** — 규정 7. 헛짚을 일이 없는 것만.
 * 뺌: 실시하다·개최하다(권하는 말이라 거의 모든 계획서가 빨개진다), 「하기」·「상기」 홀로(「하기 위해」 「상기하다」).
 */
const 표기표: [RegExp, string][] = [
  [/금번/g, '이번'],
  [/익일/g, '다음 날'],
  [/명일/g, '내일'],
  [/필히/g, '반드시'],
  [/소기의/g, '바라던'],
  [/징구/g, '받음'],
  [/시달/g, '알림'],
  [/상기와\s*같이/g, '위와 같이'],
  [/하기와\s*같이/g, '아래와 같이'],
  [/되어지/g, '되'],
  [/보여지/g, '보이'],
  [/안내\s+드립니다/g, '안내드립니다'],
  [/참석\s+하시/g, '참석하시'],
  [/붙임과같이/g, '붙임과 같이'],
];

const 표기: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  for (const [꼴, 바른] of 표기표) {
    꼴.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = 꼴.exec(text))) {
      지적.push({ 규칙: '표기', 정도: '다듬기', 무엇: m[0], 왜: '공문에서 권하지 않는 표기입니다.', 이렇게: 바른 });
    }
  }
  // 「할수 있다」 — ㄹ 받침 뒤에 붙은 「수 있/없」만 (「이수」 「교수」에 안 걸린다)
  let m: RegExpExecArray | null;
  const 수 = /([가-힣])수(\s*)(있|없)/g;
  while ((m = 수.exec(text))) {
    if (받침(m[1]!) !== 8) continue;
    지적.push({ 규칙: '띄어쓰기', 정도: '다듬기', 무엇: m[0], 왜: '의존명사 「수」는 띄어 씁니다.', 이렇게: `${m[1]} 수 ${m[3]}` });
  }
  // 「하는것」 — ㄴ·ㄹ 받침 관형형 뒤 「것」. 그것·이것은 받침이 없어 안 걸린다
  const 것 = /([가-힣])것/g;
  while ((m = 것.exec(text))) {
    const b = 받침(m[1]!);
    if (b !== 4 && b !== 8) continue;
    지적.push({ 규칙: '띄어쓰기', 정도: '다듬기', 무엇: m[0], 왜: '의존명사 「것」은 띄어 씁니다.', 이렇게: `${m[1]} 것` });
  }
  return 지적;
};

/** **개인정보처럼 보이는 것.** 주민등록번호 꼴은 「틀림」, 휴대전화 번호는 「확인」. 짚을 때 번호를 가려서 적는다 */
const 개인정보: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  let m: RegExpExecArray | null;
  const 주민 = /(?<!\d)(\d{6})\s*-\s*([1-4]\d{6})(?!\d)/g;
  while ((m = 주민.exec(text))) {
    지적.push({ 규칙: '개인정보', 정도: '틀림', 무엇: `${m[1]}-${m[2]![0]}******`, 왜: '주민등록번호처럼 보입니다. 문서에 넣지 않습니다.' });
  }
  const 휴대 = /(?<!\d)(01[016789])\s*-?\s*(\d{3,4})\s*-?\s*(\d{4})(?!\d)/g;
  while ((m = 휴대.exec(text))) {
    지적.push({ 규칙: '개인정보', 정도: '확인', 무엇: `${m[1]}-****-${m[3]}`, 왜: '휴대전화 번호처럼 보입니다. 들은 번호인지 확인하세요.' });
  }
  return 지적;
};

/** **붙임 쌍점 · 깨진 계산식.** `붙임: …` → `붙임  …`. 「잘못된 계산식」은 한글이 계 칸 수식을 못 셀 때 찍는 글 */
const 붙임과수식: 규칙함수 = (text) => {
  const 지적: 지적[] = [];
  let m: RegExpExecArray | null;
  const 붙임쌍점 = /(?:^|\n)\s*(붙임\s*:)\s*/g;
  while ((m = 붙임쌍점.exec(text))) {
    지적.push({ 규칙: '붙임', 정도: '틀림', 무엇: m[1]!, 왜: '「붙임」 뒤에는 쌍점을 쓰지 않고 두 칸 띄웁니다.', 이렇게: '붙임  ' });
  }
  if (/잘못된\s*계산식/.test(text)) {
    지적.push({
      규칙: '계산식', 정도: '틀림', 무엇: '잘못된 계산식',
      왜: '한글이 계 칸의 수식을 셀 수 없다는 표시입니다. 금액이 미정이면 수식을 지우고 「미정」이나 (   )로 둡니다.',
    });
  }
  return 지적;
};

export const 규칙들: Record<string, 규칙함수> = { 요일검산, 날짜모양, 시각, 금액, 끝표시, 표기, 개인정보, 붙임과수식 };

/* ------------------------------------------------------------------ 합계 */

const 합계말 = /^(합\s*계|총\s*계|총\s*합\s*계|계)$/;
const 소계말 = /^소\s*계$/;
/** 더하는 수가 아닌 열 — 가로 합계를 셀 때 더할 칸 사이에 끼어 있으면 그 표의 가로는 안 본다 */
const 안더하는열 = /(연번|번호|순번|단가|수량|비율|%|율)/;

/** 칸 글자에서 수를 읽는다. 쉼표는 세 자리마다 바르게 찍힌 것만 받는다 (「12,34」는 수가 아니다) */
export function 수읽기(text: string): number | null {
  const t = String(text || '')
    .replace(/\s+/g, '')
    .replace(/^금(?=\d)/, '')
    .replace(/(원|₩)$/, '')
    .replace(/^₩/, '');
  if (!t) return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^-?\d+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  return null;
}
const 같은수 = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const 쉼표 = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : String(n));

/**
 * **합계 검산** — 세로(「합계」 줄 = 세부 줄의 합, 「소계」가 있으면 구간마다)와 가로(「합계」 열 = 그 줄 더할 칸의 합).
 * 합계는 합계로 셈하지 않는다 — **늘 맨 밑 수(원자 칸)로만** 센다. 그래야 틀린 칸 하나만 짚힌다.
 * 합계 칸이 비었거나, 더할 수가 두 칸이 안 되거나, 단가·수량·비율·연번 열이 끼었거나, 생략 표시(⋮)가 있으면 안 본다.
 * 표 모양이 제각각이라 「확인」으로 두고 셈을 보여 준다.
 */
export function 합계검산(표: 검토표): 지적[] {
  const 지적: 지적[] = [];
  if (!표 || !Array.isArray(표.cells) || !표.rows || !표.cols) return 지적;
  const R = 표.rows;
  const C = 표.cols;
  const 칸: (검토표['cells'][number] | null)[][] = Array.from({ length: R }, () => Array(C).fill(null));
  for (const c of 표.cells) {
    if (c.row < R && c.col < C) 칸[c.row]![c.col] = c;
  }
  const 글 = (r: number, c: number) => {
    const x = 칸[r]![c];
    return x && !x.covered_by ? String(x.text || '').trim() : '';
  };
  const 값 = (r: number, c: number) => 수읽기(글(r, c));
  const 자리글 = (r: number, c: number) => `${표.어디 || '표'} ${r + 1}행 ${c + 1}열`;
  const 원붙임 = (r: number, c: number) => /원\s*$/.test(글(r, c));
  const 지적하기 = (r: number, c: number, 셈한것: number, 몇칸: number, 방향: string) => {
    const 적힌 = 글(r, c);
    지적.push({
      ...(칸[r]![c]?.id ? { id: 칸[r]![c]!.id } : {}),
      어디: 자리글(r, c),
      규칙: '합계',
      정도: '확인',
      무엇: 적힌,
      왜: `${방향} ${몇칸}칸을 더하면 ${쉼표(셈한것)} 입니다(합계 칸에는 ${적힌}).`,
      이렇게: 쉼표(셈한것) + (원붙임(r, c) ? '원' : ''),
    });
  };

  // 어느 줄이 합계·소계인가 — 수가 아닌 첫 칸의 이름으로
  const 줄이름 = (r: number) => {
    for (let c = 0; c < C; c += 1) {
      const t = 글(r, c);
      if (t && 수읽기(t) === null) return t.replace(/\s+/g, '');
    }
    return '';
  };
  const 합계줄: boolean[] = [];
  const 소계줄: boolean[] = [];
  for (let r = 0; r < R; r += 1) {
    const n = 줄이름(r);
    합계줄.push(합계말.test(n));
    소계줄.push(소계말.test(n));
  }
  const 세부줄 = (r: number) => r > 0 && !합계줄[r] && !소계줄[r];

  // 생략 표시가 있으면 세로는 안 본다 (배점표 `10 · 20 · ⋮ · 합계 100`)
  const 생략말 = /^([⋮…︙]+|\.{2,}|·{2,}|중략|생략|이하생략)$/;
  let 생략있음 = false;
  for (let r = 0; r < R && !생략있음; r += 1) {
    for (let c = 0; c < C; c += 1) {
      if (생략말.test(글(r, c).replace(/\s+/g, ''))) {
        생략있음 = true;
        break;
      }
    }
  }

  // 합계 열이 있나, 있으면 무엇을 더하나. 이름 열은 머리글이 아니라 칸 내용으로 가린다 (「학년 | 남 | 여 | 계」)
  const 머리 = Array.from({ length: C }, (_, c) => 글(0, c).replace(/\s+/g, ''));
  let 합계열 = 머리.findIndex((h) => 합계말.test(h));
  let 더할열: number[] = [];
  if (합계열 > 0) {
    const 수칸비율 = (c: number) => {
      let 찬 = 0;
      let 수 = 0;
      for (let r = 0; r < R; r += 1) {
        if (!세부줄(r)) continue;
        const t = 글(r, c);
        if (!t) continue;
        찬 += 1;
        if (수읽기(t) !== null) 수 += 1;
      }
      return 찬 ? 수 / 찬 : 0;
    };
    let 이름열 = -1;
    for (let c = 0; c < 합계열; c += 1) if (수칸비율(c) < 0.5) 이름열 = c;
    const 후보: number[] = [];
    for (let c = 이름열 + 1; c < 합계열; c += 1) 후보.push(c);
    const 모호함 = 후보.some((c) => 안더하는열.test(머리[c]!));
    if (모호함 || 후보.length < 2) 합계열 = -1;
    else 더할열 = 후보;
  }

  /** 세부 줄 하나의 원자 합 — 합계 열이 있을 때만 쓴다 */
  const 줄합 = (r: number) => {
    let 합 = 0;
    let 수 = 0;
    for (const c of 더할열) {
      const x = 값(r, c);
      if (x === null) continue;
      합 += x;
      수 += 1;
    }
    return { 합, 수 };
  };

  // 가로: 세부 줄의 합계 칸
  if (합계열 > 0) {
    for (let r = 0; r < R; r += 1) {
      if (!세부줄(r)) continue;
      const v = 값(r, 합계열);
      if (v === null) continue;
      const { 합, 수 } = 줄합(r);
      if (수 >= 2 && !같은수(v, 합)) 지적하기(r, 합계열, 합, 수, '왼쪽');
    }
  }

  // 세로: 열마다. 합계 열은 원자(줄합)로, 나머지 열은 세부 칸 그대로
  for (let c = 0; c < C && !생략있음; c += 1) {
    const 원자 = (r: number) => {
      if (c === 합계열) {
        const { 합, 수 } = 줄합(r);
        return 수 ? 합 : null;
      }
      return 값(r, c);
    };
    let 구간 = 0;
    let 구간수 = 0;
    let 전체 = 0;
    let 전체수 = 0;
    for (let r = 0; r < R; r += 1) {
      if (소계줄[r]) {
        const v = 값(r, c);
        if (v !== null && 구간수 >= 2 && !같은수(v, 구간)) 지적하기(r, c, 구간, 구간수, '위');
        구간 = 0;
        구간수 = 0;
        continue;
      }
      if (!세부줄(r)) continue;
      const x = 원자(r);
      if (x === null) continue;
      구간 += x;
      구간수 += 1;
      전체 += x;
      전체수 += 1;
    }
    // 합계 줄은 세부 줄을 다 센 뒤에 본다 — 표 위에 있든 아래에 있든
    for (let r = 0; r < R; r += 1) {
      if (!합계줄[r]) continue;
      const v = 값(r, c);
      if (v !== null && 전체수 >= 2 && !같은수(v, 전체)) 지적하기(r, c, 전체, 전체수, '세부 줄');
    }
  }
  return 지적;
}

/* ================================================================ 항목 기호 */

/*
 * 1.  →  가.  →  1)  →  가)  →  (1)  →  (가)  →  ①  →  ㉮   (맨 위에 Ⅰ. 를 흔히 얹는다)
 * 기호와 내용 사이는 한 칸 · 하위 항목이 하나뿐이면 번호를 안 붙인다 · 같은 단계에서 기호를 안 바꾼다.
 * □ ○ - ※ 같은 글머리표는 번호 체계 밖이라 차례를 안 본다.
 * 띄움·번호 겹침은 **틀림**, 차례는 **확인**, 하위 항목 하나는 **다듬기** (실제 문서 36편·문단 1,190개로 먼저 쟀다).
 */
const 가나다 = '가나다라마바사아자차카타파하';
const 로마 = 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ';
interface 항목꼴 { 단계: number; 이름: string; re: RegExp; 값: (m: RegExpExecArray) => number }
const 항목꼴들: 항목꼴[] = [
  { 단계: 0, 이름: 'Ⅰ.', re: /^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])\./, 값: (m) => 로마.indexOf(m[1]!) + 1 },
  { 단계: 1, 이름: '1.', re: /^(\d{1,2})\.(?!\d)/, 값: (m) => Number(m[1]) },
  { 단계: 2, 이름: '가.', re: /^([가나다라마바사아자차카타파하])\./, 값: (m) => 가나다.indexOf(m[1]!) + 1 },
  { 단계: 3, 이름: '1)', re: /^(\d{1,2})\)/, 값: (m) => Number(m[1]) },
  { 단계: 4, 이름: '가)', re: /^([가나다라마바사아자차카타파하])\)/, 값: (m) => 가나다.indexOf(m[1]!) + 1 },
  { 단계: 5, 이름: '(1)', re: /^\((\d{1,2})\)/, 값: (m) => Number(m[1]) },
  { 단계: 6, 이름: '(가)', re: /^\(([가나다라마바사아자차카타파하])\)/, 값: (m) => 가나다.indexOf(m[1]!) + 1 },
  { 단계: 7, 이름: '①', re: /^([①-⑳])/, 값: (m) => m[1]!.charCodeAt(0) - 0x2460 + 1 },
  { 단계: 8, 이름: '㉮', re: /^([㉮-㉻])/, 값: (m) => m[1]!.charCodeAt(0) - 0x326e + 1 },
];
const 단계이름 = 항목꼴들.map((x) => x.이름);
const 글머리 = /^([□■○◦∘●•▪※])/;
const 글머리붙임 = '기호와 내용 사이는 한 칸 띄웁니다.';
/* 문단 머리의 빈칸(전각 · 묶음 · 탭 포함) — 들여 쓴 것이다 */
const 머리빈칸 = /^[\s　 ]+/;

interface 읽은기호 { 단계: number; 이름: string; 값: number; 기호: string; 뒤: string; 글: string }

/** 글의 맨 앞(들여쓰기 뒤)에서 번호 기호를 읽는다. 「10. 24.(금) 운동회」 같은 날짜는 번호가 아니다 */
export function 기호읽기(글: string): 읽은기호 | null {
  const s = String(글 || '').replace(머리빈칸, '');
  if (/^\d{1,2}\.\s*\d{1,2}\.\s*(\(|$|\s)/.test(s)) return null;
  for (const 꼴 of 항목꼴들) {
    const m = 꼴.re.exec(s);
    if (m) return { 단계: 꼴.단계, 이름: 꼴.이름, 값: 꼴.값(m), 기호: m[0], 뒤: s.slice(m[0].length), 글: s };
  }
  return null;
}

/** 한 문단의 기호 뒤 띄움 · 한글 자동 번호와 겹침 */
export function 기호띄움(문단: { text: string; numbering?: string }): 지적[] {
  const 지적: 지적[] = [];
  const 기 = 기호읽기(문단.text);
  if (문단.numbering) {
    // 한글이 「1.」을 그려 주는데 글에도 「1.」을 썼다 → 「1. 1. 목적」
    const 저절로 = 기호읽기(문단.numbering);
    if (저절로 && 기) {
      지적.push({
        규칙: '항목 기호',
        정도: '틀림',
        무엇: `${문단.numbering} ${기.글.slice(0, 16)}`,
        왜: `한글이 이 문단에 「${문단.numbering}」 번호를 저절로 붙입니다. 글에도 번호를 써서 두 번 보입니다.`,
        이렇게: `${문단.numbering} ${기.뒤.replace(머리빈칸, '').slice(0, 14)}`,
      });
    }
    return 지적;
  }
  if (기) {
    const 뒤 = 기.뒤;
    if (뒤 && !/^[\s　 ]/.test(뒤) && !/^[.)\]…]/.test(뒤)) {
      지적.push({ 규칙: '항목 기호', 정도: '틀림', 무엇: 기.글.slice(0, 14), 왜: '항목 기호와 내용 사이는 한 칸 띄웁니다.', 이렇게: `${기.기호} ${뒤.slice(0, 12)}` });
    } else if (/^ {2,}\S/.test(뒤)) {
      지적.push({ 규칙: '항목 기호', 정도: '다듬기', 무엇: 기.글.slice(0, 14), 왜: '항목 기호와 내용 사이는 한 칸만 띄웁니다.', 이렇게: `${기.기호} ${뒤.trimStart().slice(0, 12)}` });
    }
    return 지적;
  }
  const s = String(문단.text || '').replace(머리빈칸, '');
  const g = 글머리.exec(s);
  if (g && s.length > 1 && !/^[\s　 ]/.test(s.slice(1))) {
    지적.push({ 규칙: '항목 기호', 정도: '다듬기', 무엇: s.slice(0, 14), 왜: 글머리붙임, 이렇게: `${g[1]} ${s.slice(1, 13)}` });
  }
  return 지적;
}

type 차례문단 = 조각 & { 기: 읽은기호 };
interface 쌓인단계 { 단계: number; 값: number; 수: number; 첫: 차례문단 }

/**
 * 문서 전체의 항목 차례 — 문단을 **차례대로** 받아야 본다.
 * 단계 건너뜀(사이에 글머리표가 끼면 안 봄) · 번호 빠짐 · 새 단계가 1부터인가 · 하위 항목 하나뿐.
 * 같은 단계에서 다시 1 은 번호 없는 소제목 아래 새 목록으로 본다.
 */
export function 항목차례(문단들: 조각[]): 지적[] {
  const 지적: 지적[] = [];
  const 쌓임: 쌓인단계[] = [];
  const 짚기 = (문단: 차례문단, 정도: 정도, 왜: string, 이렇게?: string) =>
    지적.push({
      id: 문단.id, ...(문단.어디 ? { 어디: 문단.어디 } : {}), 규칙: '항목 차례', 정도,
      무엇: String(문단.기.글 || '').slice(0, 16), 왜, ...(이렇게 ? { 이렇게 } : {}),
    });
  const 하나뿐 = (칸: 쌓인단계) => {
    if (칸.수 === 1 && 쌓임.length) {
      짚기(칸.첫, '다듬기', `「${칸.첫.기.이름}」 단계의 항목이 하나뿐입니다. 하나뿐이면 번호를 붙이지 않습니다.`);
    }
  };
  let 글머리사이 = false;
  for (const 문단 of 문단들 || []) {
    const 기 = 문단.numbering ? 기호읽기(문단.numbering) : 기호읽기(문단.text);
    if (!기) {
      const 머리글 = 문단.numbering || String(문단.text || '').replace(머리빈칸, '');
      if (글머리.test(머리글) || /^-\s/.test(머리글)) 글머리사이 = true;
      continue;
    }
    const 사이 = 글머리사이;
    글머리사이 = false;
    const 이것: 차례문단 = {
      ...문단,
      기: 문단.numbering ? { ...기, 글: `${문단.numbering} ${String(문단.text || '').replace(머리빈칸, '')}` } : 기,
    };
    while (쌓임.length && 쌓임[쌓임.length - 1]!.단계 > 기.단계) 하나뿐(쌓임.pop()!);
    let 위 = 쌓임[쌓임.length - 1];
    if (위 && 위.단계 === 기.단계) {
      if (기.값 !== 1) {
        if (기.값 === 위.값) 짚기(이것, '확인', `「${위.첫.기.기호}」와 같은 단계에 같은 번호가 또 나옵니다.`);
        else if (기.값 !== 위.값 + 1) 짚기(이것, '확인', '바로 앞 번호 다음이 아닙니다 — 빠진 항목이 있는지 보세요.');
        위.값 = 기.값;
        위.수 += 1;
        continue;
      }
      하나뿐(쌓임.pop()!);
      위 = 쌓임[쌓임.length - 1];
    }
    if (위) {
      const 바란 = 위.단계 + 1;
      if (기.단계 !== 바란 && 바란 < 항목꼴들.length && !사이) {
        짚기(이것, '확인', `「${단계이름[위.단계]}」 아래 단계는 「${단계이름[바란]}」 차례입니다.`, `${단계이름[바란]} …`);
      } else if (기.값 !== 1) {
        짚기(이것, '확인', '새 단계는 첫 번호부터 시작합니다.');
      }
    }
    쌓임.push({ 단계: 기.단계, 값: 기.값, 수: 1, 첫: 이것 });
  }
  while (쌓임.length > 1) 하나뿐(쌓임.pop()!);
  return 지적;
}

/**
 * 문서 조각들을 모두 본다. 학년도는 문서 전체를 봐야 알 수 있어서 여기서 한 번 훑어 정한다.
 * 항목 기호는 문단(본문·글상자)만 — 표 칸은 칸마다 따로 번호를 매기는 일이 흔하다.
 * 같은 글머리표를 셋 넘게 붙여 쓴 것은 문서의 버릇이라 한 건으로 묶는다.
 * 돌려주는 차례: 틀림 → 확인 → 다듬기.
 */
export function 검토(조각들: 조각[], 표들?: 검토표[]): 지적[] {
  const 모두: 지적[] = [];
  const 옵션 = { 학년도: 한학년도((조각들 || []).map((x) => (x && x.text) || '').join('\n')) };
  const 자리 = (x: 조각) => ({ id: x.id, ...(x.어디 ? { 어디: x.어디 } : {}) });
  for (const 조각 of 조각들 || []) {
    const text = String((조각 && 조각.text) || '');
    if (!text.trim()) continue;
    for (const 규칙 of Object.values(규칙들)) {
      for (const 지 of 규칙(text, 옵션)) 모두.push({ ...자리(조각), ...지 });
    }
  }
  const 문단들 = (조각들 || []).filter((x) => x && x.종류 === 'paragraph' && String(x.text || '').trim());
  const 붙임 = new Map<string, 지적[]>();
  for (const x of 문단들) {
    for (const 지 of 기호띄움(x)) {
      const 기호 = 지.규칙 === '항목 기호' && 지.정도 === '다듬기' && 지.왜 === 글머리붙임 ? 지.이렇게![0]! : null;
      if (!기호) {
        모두.push({ ...자리(x), ...지 });
        continue;
      }
      if (!붙임.has(기호)) 붙임.set(기호, []);
      붙임.get(기호)!.push({ ...자리(x), ...지 });
    }
  }
  for (const [기호, 들] of 붙임) {
    if (들.length < 3) {
      모두.push(...들);
      continue;
    }
    모두.push({ ...들[0]!, 왜: `이 문서는 「${기호}」 뒤를 ${들.length}곳에서 붙여 썼습니다. ${글머리붙임}` });
  }
  모두.push(...항목차례(문단들));
  for (const 표 of 표들 || []) 모두.push(...합계검산(표));
  const 순서: Record<정도, number> = { 틀림: 0, 확인: 1, 다듬기: 2 };
  return 모두.sort((a, b) => 순서[a.정도] - 순서[b.정도]);
}
