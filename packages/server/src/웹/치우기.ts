/**
 * **오래된 것을 지운다** — 개인정보 줄이기 3 (2026-11-30). 학교 문서에는 학생 이름이 든다.
 *
 * Blob 의 `ttlDays` 는 하루가 가장 짧다. 그보다 일찍 지우려고 Vercel Cron 이 시간마다 `/cron/cleanup` 을 부른다.
 *
 * | 자리 | 무엇 | 지우는 때 |
 * |---|---|---|
 * | `uploads/<id>/` | 올렸는데 안 연 파일 (열면 그 자리에서 지운다) | 올린 뒤 30분 |
 * | `out/<id>/` | 내보낸 결과·이름 | 낸 뒤 한 시간 (받기 링크 수명과 같다) |
 * | `docs/<id>/` | 고치는 중인 문서 | 마지막으로 고친 뒤 두 시간 |
 *
 * 묶음(같은 `<id>`)의 가장 늦은 때로 가른다 — 반만 지워 문서가 깨지지 않게.
 */

import type { 보관소 } from './보관소.js';

export const 수명밀리초 = {
  uploads: 30 * 60 * 1000,
  out: 60 * 60 * 1000,
  docs: 2 * 60 * 60 * 1000,
} as const;

export async function 치우기(보관: 보관소, 지금 = Date.now()): Promise<{ 지운묶음: Record<keyof typeof 수명밀리초, number>; 지운파일: number }> {
  const 지운묶음 = { uploads: 0, out: 0, docs: 0 };
  let 지운파일 = 0;
  for (const 갈래 of Object.keys(수명밀리초) as (keyof typeof 수명밀리초)[]) {
    const 묶음 = new Map<string, { 열쇠들: string[]; 때: number }>();
    for (const { 열쇠, 때 } of await 보관.목록(`${갈래}/`)) {
      const id = 열쇠.split('/')[1] ?? '';
      const 것 = 묶음.get(id) ?? { 열쇠들: [], 때: 0 };
      것.열쇠들.push(열쇠);
      것.때 = Math.max(것.때, 때);
      묶음.set(id, 것);
    }
    const 지울: string[] = [];
    for (const 것 of 묶음.values()) {
      if (지금 - 것.때 > 수명밀리초[갈래]) { 지울.push(...것.열쇠들); 지운묶음[갈래]++; }
    }
    for (let i = 0; i < 지울.length; i += 500) await 보관.지우기(지울.slice(i, i + 500));
    지운파일 += 지울.length;
  }
  return { 지운묶음, 지운파일 };
}
