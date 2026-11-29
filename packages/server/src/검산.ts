/**
 * **검산 — 틀림이 분명한 것만 알린다.**
 *
 * 학교 문서에서 모델이 가장 잘 틀리는 것이 둘이다: 날짜에 붙은 **요일**, 그리고 예산의 **셈**.
 * 스킬은 「요일을 검산하라」 고 모델에게 시키지만, 달력 셈과 곱셈은 코드가 틀리지 않는 일이다.
 *
 *   - 날짜↔요일: 「2026. 3. 5.(금)」 — 그날은 목요일이다
 *   - 곱·합: 「30,000원 × 20명 = 500,000원」 — 600,000 이다
 *   - 표 합계: 합계 줄의 수가 위 줄들의 합과 다르다
 *
 * **표기법은 안 본다** (「2026.3.5」 를 「2026. 3. 5.」 로 따위). 그것은 스킬과 업무 규칙의 일이고,
 * 가정통신문은 「3월 5일」 로 써도 된다 — 도구가 말하면 규칙이 두 군데가 된다.
 * **헷갈리면 말하지 않는다.** 괄호·뺄셈·퍼센트가 낀 셈, 해를 알 수 없는 날짜, 소계가 낀 표는 건너뛴다.
 * 틀린 경고 하나가 맞는 경고 열을 못 믿게 만든다.
 *
 * 인자를 늘리지 않는다 — `get_content`(전체)와 `save_document` 가 걸린 것이 있을 때만 `checks` 를 붙인다.
 *
 * 예산 산출근거 검산·표 합계 재계산은 kordoc(MIT, chrisryugj/kordoc)의 `lint_document`(budget)에서 본 생각이다.
 * 코드는 옮기지 않았다.
 */
import { 표, 곁글인가, type 문서 } from '@hwpx/doc';

const 요일들 = ['일', '월', '화', '수', '목', '금', '토'];

/** 그날의 요일. 없는 날짜(2월 30일)면 undefined */
export function 요일(해: number, 달: number, 날: number): string | undefined {
  const d = new Date(Date.UTC(해, 달 - 1, 날));
  if (d.getUTCFullYear() !== 해 || d.getUTCMonth() !== 달 - 1 || d.getUTCDate() !== 날) return undefined;
  return 요일들[d.getUTCDay()];
}

// 「2026. 3. 5.(목)」 「2026.3.5(목)」 「2026년 3월 5일(목요일)」 「2026-03-05(목)」
const 해든날짜 = /((?:19|20)\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[.일]?\s*\(\s*([월화수목금토일])(?:요일)?\s*\)/g;
// 「3. 5.(목)」 「3월 5일(목)」 「3/5(목)」 — 해는 문서의 다른 날짜에서 짐작한다
const 해없는날짜 = /(\d{1,2})\s*[./월]\s*(\d{1,2})\s*[.일]?\s*\(\s*([월화수목금토일])(?:요일)?\s*\)/g;

/** 문서에 적힌 해 — 「2026학년도」 로 적혔나, 그냥 「2026년」·「2026. 3. 5.」 로 적혔나를 가른다 */
export interface 적힌해 { 해: number; 학년도: boolean }

export function 적힌해들(글: string): 적힌해[] {
  const 본것 = new Map<string, 적힌해>();
  for (const m of 글.matchAll(/((?:19|20)\d{2})\s*(학년도|년|\.\s*\d{1,2}\s*\.)/g)) {
    const 것 = { 해: Number(m[1]), 학년도: m[2] === '학년도' };
    본것.set(`${것.해}${것.학년도}`, 것);
  }
  return [...본것.values()].sort((a, b) => a.해 - b.해 || Number(a.학년도) - Number(b.학년도));
}

/**
 * 해 없는 날짜(「3. 5.(목)」)가 **어느 해일 수 있나.** 하나로 못 정하니 그럴 법한 해를 다 꼽고,
 * 그 가운데 **하나라도 요일이 맞으면 말하지 않는다.**
 *
 *   - 문서에 요즘 해(올해 − 1 이후)가 하나도 안 적혔으면 **안 본다** — 묵은 문서를 지금 해로 따지면 다 틀리게 나온다.
 *     「2010년 제정」 한 줄로 2010년 달력을 대면 안 된다 (실제로 그랬다).
 *   - 「Y학년도」: Y 년. 1~2월이면 Y+1 도 (학년도는 이듬해 2월까지). 9~12월이면 Y−1 도 (취학통지·예비소집은 전해 겨울에 낸다).
 *   - 「Y년」·「Y. m. d.」: Y 년. 1~2월이면 Y+1 도 (연말에 낸 문서의 새해 날짜).
 *   - **올해** 도 후보다 — 문서에 작년 실적만 적혀 있어도 지금 쓰는 문서의 날짜는 올해 것이다.
 */
export function 해후보(해들: 적힌해[], 달: number, 올해: number): number[] {
  const 요즘 = 해들.filter((x) => x.해 >= 올해 - 1);
  if (요즘.length === 0) return [];
  const 후보 = new Set<number>([올해]);
  for (const { 해, 학년도 } of 요즘) {
    후보.add(해);
    if (달 <= 2) 후보.add(해 + 1);
    if (학년도 && 달 >= 9) 후보.add(해 - 1);
  }
  return [...후보].sort((a, b) => a - b);
}

/** 한 덩이 글에서 날짜와 요일이 안 맞는 곳 */
export function 날짜요일검산(글: string, 해들: 적힌해[], 올해 = new Date().getFullYear()): { 글: string; 말: string }[] {
  const 탈: { 글: string; 말: string }[] = [];
  const 본자리: [number, number][] = [];
  for (const m of 글.matchAll(해든날짜)) {
    본자리.push([m.index!, m.index! + m[0].length]);
    const [해, 달, 날] = [Number(m[1]), Number(m[2]), Number(m[3])];
    // 「2026. 00. 00.(월)」 은 양식의 자리표시다 — 틀린 날짜가 아니다 (드라이브 문서 220편에서 셋이 이랬다)
    if (달 === 0 || 날 === 0) continue;
    const 맞는 = 요일(해, 달, 날);
    if (맞는 === undefined) 탈.push({ 글: m[0], 말: `${해}년 ${달}월 ${날}일은 없는 날짜다` });
    else if (맞는 !== m[4]) 탈.push({ 글: m[0], 말: `${해}년 ${달}월 ${날}일은 ${맞는}요일이다` });
  }
  if (해들.length === 0) return 탈;
  for (const m of 글.matchAll(해없는날짜)) {
    const 자리 = m.index!;
    if (본자리.some(([a, b]) => 자리 >= a && 자리 < b)) continue;   // 해 든 날짜의 뒷부분이다
    // 「12. 3. 5.(목)」 처럼 앞에 수가 더 붙어 있으면 무엇인지 모른다 (번호·판 번호) — 건너뛴다
    if (/[\d.\-/]\s*$/.test(글.slice(Math.max(0, 자리 - 3), 자리))) continue;
    const [달, 날] = [Number(m[1]), Number(m[2])];
    if (달 < 1 || 달 > 12 || 날 < 1 || 날 > 31) continue;
    const 후보 = 해후보(해들, 달, 올해).map((해) => ({ 해, 맞는: 요일(해, 달, 날) })).filter((x) => x.맞는 !== undefined);
    if (후보.length === 0 || 후보.some((x) => x.맞는 === m[3])) continue;   // 어느 해로든 맞으면 말하지 않는다
    탈.push({ 글: m[0], 말: 후보.map((x) => `${x.해}년이면 ${x.맞는}요일`).join(', ') + '이다' });
  }
  return 탈;
}

// ── 곱·합 ──────────────────────────────────────────────────────────────────

const 단위배 = new Map<string, number>([['천원', 1e3], ['만원', 1e4], ['백만원', 1e6], ['억원', 1e8]]);
// 수 하나 + (있으면) 단위. 단위는 한글·영문 몇 글자까지 — 「명」 「회」 「개월」 「km」
const 수하나 = /^\s*@?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(천원|만원|백만원|억원|[가-힣a-zA-Z]{1,3})?/;
const 수끝 = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(천원|만원|백만원|억원|[가-힣a-zA-Z]{1,3})?\s*$/;

function 값(정수: string, 소수: string | undefined, 단위: string | undefined): number {
  return Number(정수.replace(/,/g, '') + (소수 ?? '')) * (단위배.get(단위 ?? '') ?? 1);
}

/**
 * `=` 왼쪽이 「수 (× 수 | + 수)…」 이고 오른쪽이 수 하나일 때만 셈한다.
 * 괄호·뺄셈·나눗셈·퍼센트·물결(범위)이 붙어 있으면 건너뛴다 — 반만 읽고 틀렸다고 하면 안 된다.
 */
export function 곱합검산(글: string): { 글: string; 말: string }[] {
  const 탈: { 글: string; 말: string }[] = [];
  for (let 자리 = 글.indexOf('='); 자리 !== -1; 자리 = 글.indexOf('=', 자리 + 1)) {
    // 오른쪽: 수 하나
    const 오 = 수하나.exec(글.slice(자리 + 1));
    if (!오 || 오[3] === '%' || /^\s*[×xX*＊+\-÷/~%]/.test(글.slice(자리 + 1 + 오[0].length))) continue;
    // 왼쪽: 뒤에서부터 「수 단위?」 와 연산자를 번갈아 읽는다
    let 남은 = 글.slice(0, 자리);
    const 항: number[] = [];
    const 연산: string[] = [];
    let 처음 = 자리;
    for (;;) {
      const m = 수끝.exec(남은);
      if (!m) break;
      항.unshift(값(m[1]!, m[2], m[3]));
      처음 = m.index;
      남은 = 남은.slice(0, m.index);
      const 앞 = /([×xX*＊+])\s*$/.exec(남은);
      if (!앞) break;
      연산.unshift(앞[1] === '+' ? '+' : '×');
      남은 = 남은.slice(0, 앞.index);
    }
    if (항.length < 2 || 항.length !== 연산.length + 1) continue;
    // 왼쪽 식 앞에 **수 다음의** 뺄셈·나눗셈·범위 표시나 닫는 괄호가 있으면 식이 더 길다 — 못 읽는 식이다.
    // 글머리 「- 」 나 항목 번호 「1. 」 은 식이 아니다: 「- 30,000원×20명=600,000원」 은 셈한다.
    if (/\d[가-힣a-zA-Z%]{0,3}\s*[\-÷/~∼]\s*$/.test(남은) || /\)\s*[×xX*＊+\-÷/]?\s*$/.test(남은) || /[\d,.]$/.test(남은)) continue;
    // 곱 먼저, 그다음 합
    const 묶음: number[] = [항[0]!];
    연산.forEach((op, i) => { if (op === '×') 묶음[묶음.length - 1]! *= 항[i + 1]!; else 묶음.push(항[i + 1]!); });
    const 셈 = 묶음.reduce((a, b) => a + b, 0);
    const 적힌 = 값(오[1]!, 오[2], 오[3]);
    if (Math.abs(셈 - 적힌) < 1e-6) continue;
    // 단위를 한쪽만 적은 것(왼쪽은 원, 오른쪽은 천원으로 「600」)은 틀린 것이 아니다
    if ([1e3, 1e4, 1e6, 1e8].some((배) => Math.abs(셈 - 적힌 * 배) < 1e-6 || Math.abs(셈 * 배 - 적힌) < 1e-6)) continue;
    const 식 = 글.slice(처음, 자리 + 1 + 오[0].length).trim();
    탈.push({ 글: 식, 말: `셈하면 ${셈.toLocaleString('ko-KR')} 이다` });
  }
  return 탈;
}

// ── 표 합계 ────────────────────────────────────────────────────────────────

const 합계말 = new Set(['계', '합계', '총계', '합', '총합계', '총액']);
const 소계말 = /소계|중계|누계/;
const 수칸 = /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(천원|만원|백만원|억원|원|명|개|회|건|권|대)?$/;

type 칸값 = { 글: string; 홀로: boolean } | undefined;

/**
 * 표의 합계를 셈한다 — **줄 방향과 열 방향 둘 다.**
 *
 *   - 줄 방향: 첫 칸이 「계」인 줄이 하나. 그 줄의 수가 같은 열의 다른 줄들의 합과 다른 곳.
 *   - 열 방향: 첫 칸(머리)이 「계」인 열이 하나 (「구분|남|여|계」). 그 열의 수가 같은 줄의 다른 칸들의 합과 다른 곳.
 *
 * 합계 줄(열)은 **표의 맨 끝**이거나, **수가 나오기 전**(머리 줄 바로 다음 — 「계」를 위에 두는 표)이어야 한다.
 * 합계 아래에 예시 줄·비고 줄이 더 있는 표에서 그 줄까지 더해 「35 인데 합은 70」 이라고 틀리게 말했다
 * (드라이브 문서 220편에서 하나). 소계가 낀 표, 합친 칸이 낀 줄·열, 수와 글이 섞인 줄·열은 건너뛴다.
 */
export function 표합계검산(t: 표, 칸글: (el: unknown) => string, 칸ID: (줄: number, 칸: number) => string): { id: string; 글: string; 말: string }[] {
  const 줄수 = t.줄수;
  const 칸수 = t.칸수;
  const 격자: 칸값[][] = Array.from({ length: 줄수 }, () => new Array<칸값>(칸수).fill(undefined));
  for (const c of t.셀들) {
    const a = c.자리;
    if (a.row < 줄수 && a.col < 칸수) 격자[a.row]![a.col] = { 글: 칸글(c.el).replace(/\s+/g, ''), 홀로: a.rowSpan === 1 && a.colSpan === 1 };
  }
  if (격자.some((줄) => 줄.some((c) => c !== undefined && 소계말.test(c.글)))) return [];
  const 뒤집은: 칸값[][] = Array.from({ length: 칸수 }, (_, x) => 격자.map((줄) => 줄[x]));
  const 탈 = [
    ...한방향(격자, (y, x) => 칸ID(y, x), ['위', '아래']),
    ...한방향(뒤집은, (x, y) => 칸ID(y, x), ['왼쪽', '오른쪽']),
  ];
  // 두 방향이 만나는 칸(총계)이 둘 다 걸리면 하나만
  const 본 = new Set<string>();
  return 탈.filter((x) => !본.has(x.id) && 본.add(x.id));
}

/** 「줄」 방향 하나. 열 방향은 뒤집은 격자로 부른다 — 말만 「왼쪽·오른쪽」 */
function 한방향(
  격자: 칸값[][], 칸ID: (줄: number, 칸: number) => string, [앞말, 뒷말]: [string, string],
): { id: string; 글: string; 말: string }[] {
  const 줄수 = 격자.length;
  const 칸수 = 격자[0]?.length ?? 0;
  const 첫글 = (y: number) => 격자[y]!.find((c) => c !== undefined && c.글 !== '')?.글 ?? '';
  const 합계줄: number[] = [];
  for (let y = 0; y < 줄수; y++) if (합계말.has(첫글(y))) 합계줄.push(y);
  if (합계줄.length !== 1) return [];
  const 합줄 = 합계줄[0]!;
  const 수있나 = (y: number) => 격자[y]!.some((c, x) => x > 0 && c?.홀로 === true && 수칸.test(c.글));
  // 맨 끝이면 앞 줄들을, 수가 나오기 전이면 뒤 줄들을 더한다. 그 밖(가운데)은 무엇의 합인지 모른다
  let 더할: number[];
  let 말: string;
  if (합줄 === 줄수 - 1) { 더할 = [...Array(합줄).keys()]; 말 = 앞말; }
  else if ([...Array(합줄).keys()].every((y) => !수있나(y))) { 더할 = Array.from({ length: 줄수 - 합줄 - 1 }, (_, i) => 합줄 + 1 + i); 말 = 뒷말; }
  else return [];

  const 탈: { id: string; 글: string; 말: string }[] = [];
  for (let x = 0; x < 칸수; x++) {
    const 합칸 = 격자[합줄]![x];
    const 합m = 합칸?.홀로 ? 수칸.exec(합칸.글) : null;
    if (!합m) continue;
    let 합 = 0, 더한수 = 0, 못셈 = false, 수본뒤 = false;
    for (const y of 더할) {
      const c = 격자[y]![x];
      if (!c) { 못셈 = true; break; }            // 합친 칸이 덮은 자리 — 무엇의 합인지 모른다
      if (c.글 === '' || c.글 === '-') continue;
      const m = c.홀로 ? 수칸.exec(c.글) : null;
      if (!m) { if (수본뒤) { 못셈 = true; break; } continue; }   // 수가 나온 뒤의 글은 머리 줄이 아니다
      if ((m[3] ?? '') !== (합m[3] ?? '') && m[3] !== undefined && 합m[3] !== undefined) { 못셈 = true; break; }
      수본뒤 = true;
      합 += 값(m[1]!, m[2], m[3]);
      더한수++;
    }
    if (못셈 || 더한수 < 2) continue;
    const 적힌 = 값(합m[1]!, 합m[2], 합m[3]);
    if (Math.abs(합 - 적힌) < 1e-6) continue;
    탈.push({ id: 칸ID(합줄, x), 글: 합칸!.글, 말: `${말} ${더한수}칸의 합은 ${합.toLocaleString('ko-KR')} 이다` });
  }
  return 탈;
}

// ── 문서 ───────────────────────────────────────────────────────────────────

/** 답에 실을 건수 — 넘으면 「외 n건」 */
export const 검산최대 = 20;

/**
 * 문서를 검산해 한 줄씩 낸다: `p_xxxx 「2026. 3. 5.(금)」 2026년 3월 5일은 목요일이다`.
 * 각주·메모는 안 본다. 걸린 것이 없으면 빈 목록.
 */
export function 문서검산(d: 문서, 칸글: (el: unknown) => string): string[] {
  const 줄들: string[] = [];
  const 문단들 = d.구역들.flatMap((s) => s.모든문단들.filter((p) => !곁글인가(p.el)));
  const 해들 = 적힌해들(문단들.map((p) => p.글).join('\n'));
  for (const p of 문단들) {
    const 글 = p.글;
    if (!/\d/.test(글)) continue;
    const 탈 = [...(글.includes('(') ? 날짜요일검산(글, 해들) : []), ...(글.includes('=') ? 곱합검산(글) : [])];
    if (탈.length === 0) continue;
    const id = d.이름표.아이디(p.el);
    for (const t of 탈) 줄들.push(`${id} 「${t.글}」 ${t.말}`);
  }
  for (const s of d.구역들) {
    for (const 표el of s.표들) {
      const t = new 표(표el);
      if (t.셀들.length < 4) continue;
      const 표ID = d.이름표.아이디(표el);
      for (const 탈 of 표합계검산(t, 칸글, (줄, 칸) => d.셀아이디(표ID, 줄, 칸))) 줄들.push(`${탈.id} 「${탈.글}」 ${탈.말}`);
    }
  }
  if (줄들.length <= 검산최대) return 줄들;
  return [...줄들.slice(0, 검산최대), `… 외 ${줄들.length - 검산최대}건`];
}
