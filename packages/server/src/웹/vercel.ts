/**
 * Vercel 함수 진입점 — `검증/웹굽기.mjs` 가 이것을 한 파일로 묶어 `deploy/web/api/index.mjs` 에 둔다.
 *
 * 보관소는 Vercel Blob(비공개)이다. 프로젝트에 Blob 저장소를 이으면 Vercel 이 `BLOB_READ_WRITE_TOKEN` 을 넣어 준다.
 * 바깥 주소는 `MUNSEO_BASE_URL`(있으면) 또는 요청 주소의 origin 이다 — 올리기 페이지 링크에 쓴다.
 */

import * as crypto from 'node:crypto';

import { 웹처리 } from './http.js';
import { 블롭보관소 } from './보관소.js';

const 보관 = new 블롭보관소();

/**
 * 받기 링크 서명 비밀. **인스턴스가 달라도 같아야 한다** — 한 인스턴스가 낸 링크를 다른 인스턴스가 받는다.
 * `MUNSEO_SECRET` 을 두면 그것을, 없으면 Blob 열쇠에서 끌어낸다(Blob 열쇠를 아는 사람만 알 수 있다).
 */
function 비밀정하기(): string {
  const 따로 = process.env['MUNSEO_SECRET'];
  if (따로) return 따로;
  const 블롭 = process.env['BLOB_READ_WRITE_TOKEN'];
  if (!블롭) throw new Error('MUNSEO_SECRET 도 BLOB_READ_WRITE_TOKEN 도 없다 — 프로젝트에 Blob 저장소를 이어라');
  return crypto.createHmac('sha256', 블롭).update('munseo-nuri 받기 링크').digest('base64url');
}

export default {
  async fetch(요청: Request): Promise<Response> {
    const 밑주소 = (process.env['MUNSEO_BASE_URL'] ?? new URL(요청.url).origin).replace(/\/+$/, '');
    return 웹처리(요청, {
      보관, 밑주소, 비밀: 비밀정하기(),
      ...(process.env['CRON_SECRET'] ? { 크론비밀: process.env['CRON_SECRET'] } : {}),
      // 기본 제공량을 다 쓰면 쉰다 (크레딧.ts). 토큰은 사용자가 Secret 으로 넣었다 (2026-11-29)
      크레딧: {
        ...(process.env['VERCEL_BILLING_TOKEN'] ? { 열쇠: process.env['VERCEL_BILLING_TOKEN'] } : {}),
        ...(process.env['VERCEL_TEAM_ID'] ? { 팀: process.env['VERCEL_TEAM_ID'] } : {}),
      },
    });
  },
};
