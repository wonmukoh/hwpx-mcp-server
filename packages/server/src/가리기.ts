/**
 * **개인정보 가리기** — `edit` 의 `redact` (0.16.0, kordoc 의 `redact` 에서 본 생각. 코드는 옮기지 않았다).
 *
 * 표기 검토(`표기검토.ts` 의 개인정보)는 **짚기만** 한다. 이것은 문서에서 실제로 가린다.
 *
 *     주민등록번호·외국인등록번호  900101-1234567 → 900101-1******
 *     휴대전화                    010-1234-5678  → 010-****-5678   (빈칸·하이픈 없는 꼴도)
 *     전자우편                    kim.teacher@school.kr → ki***@school.kr
 *
 * 학교 대표 번호(061-…)·팩스는 가리지 않는다 — 공문에 넣는 번호다. 가린 꼴은 다시 걸리지 않는다(멱등).
 */

export interface 가릴것 { 원래: string; 가린: string; 종류: '주민등록번호' | '휴대전화' | '전자우편' }

const 주민 = /(?<!\d)(\d{6})(\s*-\s*)([1-8])\d{6}(?!\d)/g;
const 휴대 = /(?<!\d)(01[016789])(\s*-?\s*)(\d{3,4})(\s*-?\s*)(\d{4})(?!\d)/g;
const 메일 = /(?<![\w.+-])([A-Za-z0-9._%+-]{1,64})@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;

/** 글 하나에서 가릴 것을 차례대로 (겹치지 않게) 찾는다 */
export function 가릴것찾기(글: string): 가릴것[] {
  const 들: (가릴것 & { 자리: number })[] = [];
  for (const m of 글.matchAll(주민)) {
    들.push({ 자리: m.index!, 원래: m[0], 가린: `${m[1]}${m[2]}${m[3]}******`, 종류: '주민등록번호' });
  }
  for (const m of 글.matchAll(휴대)) {
    들.push({ 자리: m.index!, 원래: m[0], 가린: `${m[1]}${m[2]}${'*'.repeat(m[3]!.length)}${m[4]}${m[5]}`, 종류: '휴대전화' });
  }
  for (const m of 글.matchAll(메일)) {
    const 앞 = m[1]!;
    const 남길 = Math.min(2, Math.max(1, 앞.length - 1));
    if (/^\*+$/.test(앞.slice(남길))) continue;   // 이미 가린 것
    들.push({ 자리: m.index!, 원래: m[0], 가린: `${앞.slice(0, 남길)}***@${m[2]}`, 종류: '전자우편' });
  }
  들.sort((a, b) => a.자리 - b.자리);
  const 고른: 가릴것[] = [];
  let 끝 = -1;
  for (const x of 들) {
    if (x.자리 < 끝) continue;
    끝 = x.자리 + x.원래.length;
    if (x.원래 !== x.가린) 고른.push({ 원래: x.원래, 가린: x.가린, 종류: x.종류 });
  }
  return 고른;
}
