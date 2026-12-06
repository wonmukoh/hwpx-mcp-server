/**
 * **신구대조 — 두 문서의 글을 줄 단위로 견준다** (`get_content` 의 `compare`, 0.16.0).
 * kordoc 의 diff 에서 본 생각이다. 코드는 옮기지 않았다.
 *
 * 견주는 글은 `get_content`(id 없이)가 주는 전체 글이다 — 표는 `줄번호|칸|칸` 꼴이라 칸 하나가 바뀐 것도 줄로 잡힌다.
 * 표 머리 `[tbl_… 줄×칸]` 과 `>cell_…` 은 문서마다 ID 가 달라 빼고 견준다.
 * 빠진 줄 바로 뒤에 들어온 줄이 있으면 「고침」 하나로 묶는다 (옛 글 → 새 글).
 */

export interface 바뀐곳 { kind: 'added' | 'removed' | 'changed'; old?: string; new?: string; line_old?: number; line_new?: number }

/** 견줄 줄들 — 빈 줄은 빼고, 문서마다 다른 ID 는 지운다 */
export function 견줄줄들(글: string): { 글: string; 줄: number }[] {
  return 글.split('\n')
    .map((g, i) => ({ 글: g.replace(/\[(?:tbl|cell)_[^\]\s]*/g, '[').replace(/>cell_[0-9a-z_]+/g, '>').trimEnd(), 줄: i + 1 }))
    .filter((x) => x.글.trim() !== '');
}

/** 줄 최장 공통 부분열로 견준다. 줄이 너무 많으면 앞뒤 같은 줄을 먼저 덜어 낸다 */
export function 견주기(옛글: string, 새글: string, 최대 = 4000): { 바뀐: 바뀐곳[]; 잘림: boolean } {
  const a = 견줄줄들(옛글);
  const b = 견줄줄들(새글);
  let 앞 = 0;
  while (앞 < a.length && 앞 < b.length && a[앞]!.글 === b[앞]!.글) 앞++;
  let 뒤 = 0;
  while (뒤 < a.length - 앞 && 뒤 < b.length - 앞 && a[a.length - 1 - 뒤]!.글 === b[b.length - 1 - 뒤]!.글) 뒤++;
  let A = a.slice(앞, a.length - 뒤);
  let B = b.slice(앞, b.length - 뒤);
  const 잘림 = A.length > 최대 || B.length > 최대;
  A = A.slice(0, 최대);
  B = B.slice(0, 최대);
  const n = A.length, m = B.length;
  // 길이표 (뒤에서부터)
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i]![j] = A[i]!.글 === B[j]!.글 ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
    }
  }
  const 날것: 바뀐곳[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i]!.글 === B[j]!.글) { i++; j++; continue; }
    // 빠짐을 먼저 낸다 — 그래야 바로 뒤의 들어옴과 「고침」 으로 짝지어진다
    if (i < n && (j >= m || L[i + 1]![j]! >= L[i]![j + 1]!)) { 날것.push({ kind: 'removed', old: A[i]!.글, line_old: A[i]!.줄 }); i++; } else { 날것.push({ kind: 'added', new: B[j]!.글, line_new: B[j]!.줄 }); j++; }
  }
  // 빠진 줄들 뒤에 바로 들어온 줄들 → 차례대로 짝지어 「고침」
  const 바뀐: 바뀐곳[] = [];
  for (let k = 0; k < 날것.length;) {
    const 빠 = [];
    while (k < 날것.length && 날것[k]!.kind === 'removed') 빠.push(날것[k++]!);
    const 들 = [];
    while (k < 날것.length && 날것[k]!.kind === 'added') 들.push(날것[k++]!);
    const 짝 = Math.min(빠.length, 들.length);
    for (let x = 0; x < 짝; x++) {
      바뀐.push({ kind: 'changed', old: 빠[x]!.old, new: 들[x]!.new, line_old: 빠[x]!.line_old, line_new: 들[x]!.line_new });
    }
    바뀐.push(...빠.slice(짝), ...들.slice(짝));
    if (!빠.length && !들.length) k++;
  }
  return { 바뀐, 잘림 };
}
