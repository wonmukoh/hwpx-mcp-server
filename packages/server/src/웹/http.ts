/**
 * 웹 판의 HTTP 길 — Vercel 함수 하나가 다 받는다 (`api/index.mjs` → `웹처리`).
 *
 * | 길 | 무엇 |
 * |---|---|
 * | `POST /mcp` | MCP (Streamable HTTP, 세션 없음 — 상태는 보관소에 있다) |
 * | `GET /upload/<id>` | 사용자가 파일을 고르는 올리기 페이지 |
 * | `PUT·GET /files/<열쇠>` | 기억보관소일 때만(시험·로컬): 서명한 올리기·받기 |
 * | `GET /` · `GET /privacy` | 소개·개인정보 처리방침 |
 * | `GET /favicon.ico` · `/favicon.svg` · `/apple-touch-icon.png` · `/icon-512.png` | 아이콘 (디렉터리가 파비콘을 가져간다) |
 *
 * **세션을 두지 않는다**(`sessionIdGenerator: undefined`). 요청마다 다른 인스턴스가 받을 수 있어
 * 세션을 기억에 두면 다음 요청이 못 찾는다. 문서 손잡이(doc_id)가 상태를 나른다.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

import { 차림표, 서버판 } from '../서버.js';
import { 웹도구들, 웹도구부르기, 올리기정보, type 웹설정 } from './웹방.js';
import { 기억보관소, 열쇠검사, 받기확인 } from './보관소.js';
import { 크레딧보기 } from './크레딧.js';
import { 치우기 } from './치우기.js';
import { 아이콘들 } from './아이콘.js';

export const 웹이름 = 'munseo-nuri';
export const 웹제목 = '문서누리';

/** 판 번호 — 묶을 때 넣는다(`웹굽기.mjs`). 소스에서 돌 때는 package.json */
declare const __문서누리판__: string | undefined;
export const 웹판: string = typeof __문서누리판__ === 'string' ? __문서누리판__ : 서버판;

const 안내 =
  '한글(HWPX) 문서를 열고 읽고 고쳐 내보낸다. 사용자 파일은 start_upload → 사용자가 올리기 페이지에서 올림 → '
  + 'open_document(upload_id) 로 연다. 다 고치면 save_document 가 받기 링크를 준다 — 사용자에게 그대로 준다. '
  + '문서는 이 서버에 하루까지만 있고 close_document 하면 바로 지워진다.';

export function 웹서버만들기(설정: 웹설정): Server {
  const s = new Server(
    { name: 웹이름, title: 웹제목, version: 웹판, websiteUrl: 설정.밑주소 },
    { capabilities: { tools: { listChanged: false } }, instructions: 안내 },
  );
  s.setRequestHandler(ListToolsRequestSchema, () => ({ tools: 차림표(웹도구들) }));
  s.setRequestHandler(CallToolRequestSchema, async (요청) => {
    const r = await 웹도구부르기(요청.params.name, 요청.params.arguments as Record<string, unknown> | undefined, 설정);
    return r as unknown as Record<string, unknown>;
  });
  return s;
}

const 겉머리 = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, mcp-session-id, mcp-protocol-version, authorization, last-event-id',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};

function 붙이기(r: Response, 덧: Record<string, string> = 겉머리): Response {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(덧)) h.set(k, v);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

const 쪽머리 = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

/** 요청 하나를 받는다 */
export async function 웹처리(요청: Request, 설정: 웹설정): Promise<Response> {
  const url = new URL(요청.url);
  const p = url.pathname.replace(/\/+$/, '') || '/';

  if (요청.method === 'OPTIONS') return new Response(null, { status: 204, headers: 겉머리 });

  if (p === '/mcp' || p === '/api/mcp') {
    const t = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    const s = 웹서버만들기(설정);
    await s.connect(t);
    try {
      return 붙이기(await t.handleRequest(요청));
    } finally {
      void s.close().catch(() => undefined);
    }
  }

  const 올리기 = /^\/upload\/([A-Za-z0-9_-]{8,64})$/.exec(p);
  if (올리기 && 요청.method === 'GET') {
    const 정보 = await 올리기정보(설정, 올리기[1]!);
    if (!정보) return new Response(쪽('올리기 자리가 없다', '<p>이 링크는 없거나 30분이 지나 닫혔습니다. 대화로 돌아가 다시 올릴 자리를 달라고 하세요.</p>'), { status: 404, headers: 쪽머리 });
    return new Response(올리기쪽(정보), { headers: 쪽머리 });
  }

  const 받기 = /^\/download\/(.+)$/.exec(p);
  if (받기 && (요청.method === 'GET' || 요청.method === 'HEAD')) {
    const 열쇠 = decodeURIComponent(받기[1]!);
    if (!받기확인(설정.비밀, 열쇠, url.searchParams, 설정.지금?.() ?? Date.now())) {
      return new Response(쪽('받기 링크가 닫혔다', '<p>이 링크는 틀렸거나 한 시간이 지나 닫혔습니다. 대화로 돌아가 다시 내보내 달라고 하세요.</p>'), { status: 403, headers: 쪽머리 });
    }
    const 바이트 = await 설정.보관.읽기(열쇠);
    if (!바이트) return new Response(쪽('파일이 없다', '<p>파일이 지워졌습니다(한 시간이 지났거나 문서를 닫았습니다).</p>'), { status: 404, headers: 쪽머리 });
    // 이름은 주소가 아니라 옆의 name.txt 에 있다 (보관소.ts 받기주소)
    const 이름 = (await 설정.보관.읽기(열쇠.replace(/[^/]+$/, 'name.txt')))?.toString('utf8') || 열쇠.split('/').pop()!;
    const 갈래 = /\.html?$/i.test(이름) ? 'text/html; charset=utf-8' : /\.hwpx$/i.test(이름) ? 'application/hwp+zip' : 'application/octet-stream';
    // 한글 이름은 RFC 5987 꼴로. 옛 꼴(filename=)에는 영문 대신 이름을 붙인다
    const 영문 = 이름.replace(/[^A-Za-z0-9._-]/g, '_');
    const 허락 = { 이름 };
    return new Response(요청.method === 'HEAD' ? null : new Uint8Array(바이트), {
      headers: {
        'content-type': 갈래,
        'content-length': String(바이트.length),
        'content-disposition': `attachment; filename="${영문}"; filename*=UTF-8''${encodeURIComponent(허락.이름)}`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        ...겉머리,
      },
    });
  }

  const 파일 = /^\/files\/(.+)$/.exec(p);
  if (파일 && 설정.보관 instanceof 기억보관소) return 기억파일(요청, 설정.보관, decodeURIComponent(파일[1]!), url.searchParams);

  if (p === '/cron/cleanup') {
    // Vercel Cron 이 시간마다 부른다. CRON_SECRET 이 있으면 그것을 본다. 없어도 지나간 것만 지우니 누가 불러도 탈이 없다
    const 비밀 = 설정.크론비밀;
    if (비밀 && 요청.headers.get('authorization') !== `Bearer ${비밀}`) return new Response('허락 없음', { status: 401 });
    const r = await 치우기(설정.보관, 설정.지금?.() ?? Date.now());
    return Response.json({ ok: true, deleted: r.지운묶음, files: r.지운파일 }, { headers: { 'cache-control': 'no-store' } });
  }

  if (p === '/status') {
    // 열렸나 쉬나만 낸다 — 남은 돈은 안 낸다 (누구나 볼 수 있는 주소다)
    const s = 설정.크레딧 ? await 크레딧보기(설정.크레딧) : undefined;
    return Response.json({
      name: 웹이름, version: 웹판,
      open: !(s?.닫힘 ?? false),
      credit_check: s === undefined ? 'off' : s.확인 ? 'ok' : 'unknown',
      ...(s?.닫힘 && s.기간끝 ? { reopens_after: s.기간끝 } : {}),
    }, { headers: { 'cache-control': 'no-store', ...겉머리 } });
  }

  const 아이콘 = 아이콘들[p];
  if (아이콘 && (요청.method === 'GET' || 요청.method === 'HEAD')) {
    const 바이트 = Buffer.from(아이콘.바이트, 'base64');
    return new Response(요청.method === 'HEAD' ? null : new Uint8Array(바이트), {
      headers: { 'content-type': 아이콘.갈래, 'content-length': String(바이트.length), 'cache-control': 'public, max-age=86400', ...겉머리 },
    });
  }

  if (p === '/privacy') return new Response(개인정보쪽(설정.밑주소), { headers: 쪽머리 });
  if (p === '/' || p === '/index.html') return new Response(소개쪽(설정.밑주소), { headers: 쪽머리 });
  return new Response('없는 길이다', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/** 기억보관소의 서명한 올리기·받기 (시험·로컬) */
async function 기억파일(요청: Request, 보관: 기억보관소, 열쇠: string, q: URLSearchParams): Promise<Response> {
  const 글 = (t: string, status: number) => new Response(t, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...겉머리 } });
  if (!열쇠검사(열쇠)) return 글('열쇠 꼴이 아니다', 400);
  const 허락 = 보관.서명맞나(열쇠, q);
  if (!허락) return 글('서명이 맞지 않거나 시간이 지났다', 403);
  if (요청.method === 'PUT' && 허락.일 === 'put') {
    const 바이트 = Buffer.from(await 요청.arrayBuffer());
    if (허락.한도 !== undefined && 바이트.length > 허락.한도) return 글('너무 크다', 413);
    await 보관.쓰기(열쇠, 바이트);
    return 글('올렸다', 200);
  }
  return 글('그 일은 이 서명으로 못 한다', 405);
}

// ── 페이지 ───────────────────────────────────────────────────────────────

const 막기 = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function 쪽(제목: string, 몸: string): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${막기(제목)} · ${웹제목}</title>
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
:root{--bg:#f7f7f5;--fg:#1d1d1b;--sub:#5c5c57;--line:#d9d9d3;--card:#fff;--accent:#1f5fbf;--ok:#1d7a3a;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--fg:#ececea;--sub:#a9a9a3;--line:#3a3a37;--card:#1f1f1d;--accent:#7fb0ff;--ok:#6fcf8e;--bad:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif}
main{max-width:640px;margin:0 auto;padding:32px 16px}h1{font-size:24px;margin:0 0 8px}h2{font-size:18px;margin:28px 0 8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:20px;margin:16px 0}
.sub{color:var(--sub)}a{color:var(--accent)}button{font:inherit;padding:10px 18px;border-radius:8px;border:0;background:var(--accent);color:#fff;cursor:pointer}
button:disabled{opacity:.5;cursor:default}input[type=file]{font:inherit;max-width:100%}.ok{color:var(--ok)}.bad{color:var(--bad)}
code{background:var(--line);padding:1px 5px;border-radius:4px}ul{padding-left:20px}
</style></head><body><main>${몸}</main></body></html>`;
}

function 올리기쪽(정보: { 이름: string; 갈래: string; 주소: string; 한도: number; 올렸나: boolean }): string {
  const 받는꼴 = 정보.갈래 === '문서' ? '.hwpx,.hwp,.docx,.xlsx,.pdf' : '.png,.jpg,.jpeg,.gif,.bmp';
  return 쪽('파일 올리기', `
<h1>파일 올리기</h1>
<p class="sub">대화에서 부탁한 파일: <strong>${막기(정보.이름)}</strong> (${정보.갈래}, ${정보.한도 / 1048576}MB까지)</p>
<div class="card">
  <p><input id="f" type="file" accept="${받는꼴}"></p>
  <p><button id="b" disabled>올리기</button></p>
  <p id="m" class="sub">${정보.올렸나 ? '이미 올린 파일이 있습니다. 다시 올리면 바뀝니다.' : '파일을 고르세요.'}</p>
</div>
<p class="sub">올린 파일은 이 서버에 하루까지만 있습니다. 학생 이름·연락처가 든 문서는 학교 지침을 먼저 확인하세요. <a href="/privacy">개인정보 처리방침</a></p>
<script>
const f=document.getElementById('f'),b=document.getElementById('b'),m=document.getElementById('m');
const 주소=${JSON.stringify(정보.주소)},한도=${정보.한도};
f.addEventListener('change',()=>{b.disabled=!f.files.length;m.className='sub';m.textContent=f.files.length?f.files[0].name+' ('+Math.ceil(f.files[0].size/1024)+'KB)':'파일을 고르세요.';});
b.addEventListener('click',async()=>{
  const x=f.files[0];if(!x)return;
  if(x.size>한도){m.className='bad';m.textContent='파일이 너무 큽니다.';return;}
  b.disabled=true;m.className='sub';m.textContent='올리는 중…';
  try{const r=await fetch(주소,{method:'PUT',body:x});
    if(!r.ok)throw new Error(r.status+' '+(await r.text()).slice(0,200));
    m.className='ok';m.textContent='올렸습니다. 대화로 돌아가 「올렸어」라고 말하세요. 이 창은 닫아도 됩니다.';
  }catch(e){m.className='bad';m.textContent='올리지 못했습니다: '+e.message;b.disabled=false;}
});
</script>`);
}

function 소개쪽(밑: string): string {
  return 쪽('소개', `
<h1>${웹제목}</h1>
<p>Claude 같은 AI가 한글(HWPX) 문서를 열고 읽고 고쳐서 내보내게 하는 MCP 서버입니다. 학교 계획서·가정통신문·양식 채우기에 맞춰 만들었습니다.</p>
<p>휴대폰에서는 한글 문서를 고칠 방법이 마땅치 않았습니다. 그래서 PC에 아무것도 설치하지 않고 Claude에 주소만 붙여 쓰는 웹 커넥터로 만들었습니다.</p>
<div class="card">
  <p><strong>MCP 주소</strong><br><code>${막기(밑)}/mcp</code></p>
  <p class="sub">로그인이 없습니다. 문서는 대화마다 받는 손잡이로만 찾을 수 있습니다.</p>
</div>
<h2>할 수 있는 것</h2>
<ul><li>양식 파일(.hwpx, .hwp)을 올려 표 칸 채우기, 글 고치기 — .docx·.xlsx·.pdf 는 HWPX 로 옮겨 연다</li><li>계획서처럼 처음부터 문서 짜기</li><li>날짜·요일·금액 검산과 공문서 표기 검토</li><li>HWPX 파일과 미리보기 HTML 내려받기</li></ul>
<h2>못 하는 것</h2>
<ul><li>.hwp·PDF로 내보내기 (받은 HWPX를 한글에서 다른 이름으로 저장)</li><li>.hwp의 그림·도형 옮기기 (글과 표만 옮깁니다)</li></ul>
<h2>쉬는 때</h2>
<p>이 서버는 한 달 무료 사용량 안에서만 돕니다. 다 쓰면 다음 달까지 쉬고, 그동안은 PC에 설치하는 로컬 판(hwpx MCP)을 씁니다. 지금 상태: <a href="/status">/status</a></p>
<p><a href="/privacy">개인정보 처리방침</a> · <a href="https://github.com/wonmukoh/munseo-nuri">소스</a></p>`);
}

function 개인정보쪽(밑: string): string {
  return 쪽('개인정보 처리방침', `
<h1>개인정보 처리방침</h1>
<p class="sub">${웹제목} (${막기(밑)}) · 판 ${막기(웹판)}</p>
<h2>받는 것</h2>
<ul>
<li>사용자가 올린 파일(.hwpx, .hwp, .docx, .xlsx, .pdf, 그림)이나 사용자가 준 공개 주소(url)에서 받은 파일과, 고치는 동안의 문서</li>
<li>내보낸 결과 파일(HWPX, HTML)</li>
</ul>
<p>계정·이름·이메일은 받지 않습니다. 로그인이 없습니다. 광고·분석 도구를 쓰지 않습니다.</p>
<h2>두는 곳과 기간</h2>
<ul>
<li>Vercel Blob 비공개 저장소에 둡니다. 이 저장소는 서명한 링크로만 열립니다.</li>
<li>올린 파일은 문서를 열면 바로 지웁니다. 열지 않으면 30분 뒤 지웁니다.</li>
<li>고치는 중인 문서는 닫으면(close_document) 바로 지웁니다. 닫지 않으면 마지막으로 고친 때부터 두 시간 뒤 지웁니다.</li>
<li>내보낸 결과 파일은 한 시간 뒤 지웁니다. 문서를 닫으면 그때 같이 지웁니다.</li>
<li>지우기는 한 시간마다 돕니다. 그래서 위 시간보다 한 시간까지 늦을 수 있습니다. 어떤 경우에도 하루를 넘기지 않습니다.</li>
<li>서버 운영사(Vercel)는 요청 기록(시각, 주소, 응답 코드)을 남길 수 있습니다. 주소에는 파일 이름을 넣지 않고, 문서 내용은 기록에 넣지 않습니다.</li>
<li>서버와 저장소는 서울 지역에 둡니다.</li>
</ul>
<h2>쓰는 곳</h2>
<p>올린 파일은 AI가 요청한 문서 작업에만 씁니다. 다른 곳에 넘기거나 학습에 쓰지 않습니다.</p>
<h2>학교에서 쓸 때</h2>
<p>학생 이름·연락처 같은 개인정보가 든 문서는 소속 기관의 개인정보·클라우드 이용 지침을 먼저 확인하세요.</p>
<h2>문의</h2>
<p><a href="https://github.com/wonmukoh/munseo-nuri/issues">GitHub 이슈</a></p>`);
}
