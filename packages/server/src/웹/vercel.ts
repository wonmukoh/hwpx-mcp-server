/**
 * Vercel 함수 진입점 — `검증/웹굽기.mjs` 가 이것을 한 파일로 묶어 `deploy/web/api/index.mjs` 에 둔다.
 *
 * 보관소는 Vercel Blob(비공개)이다. 프로젝트에 Blob 저장소를 이으면 Vercel 이 `BLOB_READ_WRITE_TOKEN` 을 넣어 준다.
 * 바깥 주소는 `MUNSEO_BASE_URL`(있으면) 또는 요청 주소의 origin 이다 — 올리기 페이지 링크에 쓴다.
 */

import { 웹처리 } from './http.js';
import { 블롭보관소 } from './보관소.js';

const 보관 = new 블롭보관소();

export default {
  async fetch(요청: Request): Promise<Response> {
    const 밑주소 = (process.env['MUNSEO_BASE_URL'] ?? new URL(요청.url).origin).replace(/\/+$/, '');
    return 웹처리(요청, { 보관, 밑주소 });
  },
};
