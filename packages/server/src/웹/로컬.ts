/**
 * 웹 판을 이 PC 에서 띄운다 (시험·개발). Vercel 에 올리기 전에 같은 길(`웹처리`)을 node http 로 돌린다.
 *
 * 보관소는 기억이다 — 끄면 다 사라진다. Blob 을 쓰려면 Vercel 에서 돌린다.
 */

import * as http from 'node:http';

import { 웹처리 } from './http.js';
import { 기억보관소, 무작위 } from './보관소.js';
import type { 웹설정 } from './웹방.js';

/** node 요청을 웹 표준 Request 로 */
async function 요청바꾸기(req: http.IncomingMessage, 밑주소: string): Promise<Request> {
  const 조각: Buffer[] = [];
  for await (const c of req) 조각.push(c as Buffer);
  const 몸 = Buffer.concat(조각);
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) for (const x of v) h.append(k, x);
    else if (v !== undefined) h.set(k, v);
  }
  const 있나 = req.method !== 'GET' && req.method !== 'HEAD' && 몸.length > 0;
  return new Request(new URL(req.url ?? '/', 밑주소), { method: req.method ?? 'GET', headers: h, ...(있나 ? { body: 몸 } : {}) });
}

export async function 로컬띄우기(포트 = 8787): Promise<{ 주소: string; 설정: 웹설정; 닫기: () => Promise<void> }> {
  const 밑주소 = `http://127.0.0.1:${포트}`;
  const 설정: 웹설정 = { 보관: new 기억보관소(밑주소), 밑주소, 비밀: 무작위(32) };
  const 서버 = http.createServer(async (req, res) => {
    try {
      const r = await 웹처리(await 요청바꾸기(req, 밑주소), 설정);
      res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`터졌다: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  await new Promise<void>((ok) => 서버.listen(포트, '127.0.0.1', ok));
  return { 주소: 밑주소, 설정, 닫기: () => new Promise((ok) => 서버.close(() => ok())) };
}
