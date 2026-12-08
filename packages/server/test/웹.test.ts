/**
 * **웹 판 (문서누리)** — HTTP 로 MCP 를 부르고, 파일은 링크로 오간다.
 *
 * 보관소는 기억보관소다. 올리기·받기 링크도 진짜로 따라가 본다(`웹처리` 의 `/files/…`).
 * `기억비우기` 로 **다른 인스턴스가 다음 요청을 받은 것**처럼 만들어, 문서가 보관소에서 되살아나는지 본다.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { 웹처리, 웹이름 } from '../src/웹/http.js';
import { 기억보관소 } from '../src/웹/보관소.js';
import { 웹도구들, 기억비우기, type 웹설정 } from '../src/웹/웹방.js';
import { 스키마린트 } from '../src/스키마.js';
import { 문서 } from '@hwpx/doc';

const 밑 = 'https://nuri.test';
const 뿌리 = path.resolve(__dirname, '../../..');
const 기준 = (이름: string) => fs.readFileSync(path.join(뿌리, '자료', '기준파일', 이름));

let 설정: 웹설정;
let 번호 = 0;

beforeEach(() => {
  설정 = { 보관: new 기억보관소(밑), 밑주소: 밑, 비밀: '시험 비밀' };
  기억비우기();
});

async function rpc(method: string, params: Record<string, unknown> = {}) {
  const r = await 웹처리(new Request(`${밑}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++번호, method, params }),
  }), 설정);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await r.json()) as { result?: Record<string, unknown>; error?: unknown };
}

async function 도구(name: string, args: Record<string, unknown>) {
  const j = await rpc('tools/call', { name, arguments: args });
  return j.result as { content: { text: string }[]; structuredContent: Record<string, unknown>; isError?: boolean };
}

/** 링크를 따라간다 (기억보관소의 /files/…) */
async function 따라가기(주소: string, 방법 = 'GET', 몸?: Buffer) {
  return 웹처리(new Request(주소, { method: 방법, ...(몸 ? { body: new Uint8Array(몸) } : {}) }), 설정);
}

describe('웹 판 표면', () => {
  it('initialize 가 문서누리로 답한다', async () => {
    const j = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: '시험', version: '0' } });
    const info = j.result!['serverInfo'] as { name: string; title: string };
    expect(info.name).toBe(웹이름);
    expect(info.title).toBe('문서누리');
  });

  it('도구 목록: 경로 인자가 없고 list_documents 가 없고, 도구마다 title·readOnlyHint·destructiveHint 가 있다', async () => {
    const j = await rpc('tools/list');
    const tools = j.result!['tools'] as { name: string; inputSchema: unknown; annotations?: Record<string, unknown> }[];
    const 이름 = tools.map((t) => t.name);
    expect(이름).toContain('start_upload');
    expect(이름).not.toContain('list_documents');
    for (const t of tools) {
      expect(JSON.stringify(t.inputSchema), `${t.name} 에 path 인자가 남았다`).not.toMatch(/"path"/);
      expect(JSON.stringify(t.inputSchema), `${t.name} 에 한글 기능이 남았다`).not.toMatch(/hangul/);
      expect(typeof t.annotations?.['title'], t.name).toBe('string');
      expect(typeof t.annotations?.['readOnlyHint'], t.name).toBe('boolean');
      expect(typeof t.annotations?.['destructiveHint'], t.name).toBe('boolean');
      // url 로 바깥 웹 파일을 받는 것은 open_document 뿐이다
      expect(t.annotations?.['openWorldHint'], t.name).toBe(t.name === 'open_document');
    }
  });

  it('웹 도구 스키마도 린터를 지난다', () => {
    // 로컬 도구와 같은 규칙 — 중첩 예외(compose·edit)는 그 도구가 적어 둔 깊이까지 (도구표면.test.ts)
    for (const t of 웹도구들) {
      const 최대 = t.중첩예외?.최대 ?? 3;
      const 탈 = 스키마린트(t.inputSchema).filter((x) => {
        const m = /중첩이 (\d+)단계/.exec(x.무엇);
        return !m || Number(m[1]) > 최대;
      });
      expect(탈, t.name).toEqual([]);
    }
  });

  it('소개·개인정보 페이지가 뜬다', async () => {
    expect((await 웹처리(new Request(`${밑}/`), 설정)).status).toBe(200);
    const p = await 웹처리(new Request(`${밑}/privacy`), 설정);
    expect(await p.text()).toContain('하루');
  });

  it('아이콘을 낸다 (디렉터리·브라우저가 파비콘으로 가져간다)', async () => {
    const 소개 = await (await 웹처리(new Request(`${밑}/`), 설정)).text();
    expect(소개).toContain('rel="icon" href="/favicon.ico"');
    const 머리 = { '/favicon.ico': [0, 0, 1, 0], '/apple-touch-icon.png': [0x89, 0x50, 0x4e, 0x47], '/icon-512.png': [0x89, 0x50, 0x4e, 0x47] } as const;
    for (const [길, 앞] of Object.entries(머리)) {
      const r = await 웹처리(new Request(`${밑}${길}`), 설정);
      expect(r.status, 길).toBe(200);
      expect([...new Uint8Array(await r.arrayBuffer()).slice(0, 4)], 길).toEqual(앞);
    }
    const svg = await 웹처리(new Request(`${밑}/favicon.svg`), 설정);
    expect(svg.headers.get('content-type')).toBe('image/svg+xml');
    expect(await svg.text()).toMatch(/^<svg[^>]*viewBox="0 0 2048 2048"/);
  });
});

describe('진짜 HTTP 로 (공식 SDK 클라이언트)', () => {
  it('로컬 서버에 붙어 도구를 부르고, 받기 링크를 fetch 로 받는다', async () => {
    const { 로컬띄우기 } = await import('../src/웹/로컬.js');
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const 서버 = await 로컬띄우기(18787);
    try {
      const c = new Client({ name: '시험', version: '0' });
      await c.connect(new StreamableHTTPClientTransport(new URL(`${서버.주소}/mcp`)));
      expect(c.getServerVersion()?.name).toBe(웹이름);
      const 목록 = await c.listTools();
      expect(목록.tools.length).toBe(12);
      const 만듦 = await c.callTool({ name: 'create_document', arguments: {} });
      const id = String((만듦.structuredContent as Record<string, unknown>)['doc_id']);
      await c.callTool({ name: 'compose', arguments: { doc_id: id, blocks: [{ kind: 'body', text: 'HTTP 로 쓴 글' }] } });
      const 냄 = await c.callTool({ name: 'save_document', arguments: { doc_id: id } });
      const 링크 = String((냄.structuredContent as Record<string, unknown>)['download_url']);
      expect(링크.startsWith(서버.주소)).toBe(true);
      const 받 = await fetch(링크);
      expect(받.status).toBe(200);
      const d = 문서.열기(Buffer.from(await 받.arrayBuffer()));
      expect(d.구역들.flatMap((s) => [...s.모든문단들]).map((p) => p.글).join('')).toContain('HTTP 로 쓴 글');
      // **거절도 SDK 가 예외 없이 받는다** — 앞(주소 받기·올린 것 꺼내기)이 낸 거절도 outputSchema 의 required 를 채운다 (0.16.0)
      for (const 인자 of [{ url: 'http://example.com/a.hwpx' }, { upload_id: 'nope' }, {}]) {
        const 거절 = await c.callTool({ name: 'open_document', arguments: 인자 });
        expect(거절.isError, JSON.stringify(인자)).toBe(true);
        expect((거절.structuredContent as Record<string, unknown>)['ok']).toBe(false);
      }
      const 큰 = await c.callTool({ name: 'start_upload', arguments: { file_name: 'x.exe' } });
      expect(큰.isError).toBe(true);
      await c.close();
    } finally {
      await 서버.닫기();
    }
  });
});

describe('웹 판 흐름', () => {
  it('만들기 → 짜기 → (다른 인스턴스) 고치기 → 내보내기 → 받기 링크로 받은 파일이 그 글이다', async () => {
    const c = await 도구('create_document', {});
    const id = String(c.structuredContent['doc_id']);
    expect(id).toMatch(/^doc_[A-Za-z0-9_-]{16,}$/);

    const co = await 도구('compose', { doc_id: id, blocks: [{ kind: 'title', text: '웹 시험' }, { kind: 'body', text: '첫 글' }] });
    expect(co.isError, co.content[0]!.text).toBeFalsy();

    기억비우기();   // 다음 요청은 다른 인스턴스가 받는다
    const 찾 = await 도구('find', { doc_id: id, text: '첫 글' });
    expect(찾.isError, 찾.content[0]!.text).toBeFalsy();
    const 문단 = (찾.structuredContent['matches'] as { id: string }[])[0]!.id;

    기억비우기();
    const ed = await 도구('edit', { doc_id: id, edits: [{ op: 'set_text', id: 문단, text: '고친 글' }] });
    expect(ed.isError, ed.content[0]!.text).toBeFalsy();

    기억비우기();
    const sv = await 도구('save_document', { doc_id: id, file_name: '내 문서' });
    expect(sv.isError, sv.content[0]!.text).toBeFalsy();
    expect(sv.structuredContent['file_name']).toBe('내 문서.hwpx');
    expect(sv.structuredContent['path']).toBeUndefined();
    const 받 = await 따라가기(String(sv.structuredContent['download_url']));
    expect(받.status).toBe(200);
    const d = 문서.열기(Buffer.from(await 받.arrayBuffer()));
    const 글 = d.구역들.flatMap((s) => [...s.모든문단들]).map((p) => p.글).join('\n');
    expect(글).toContain('고친 글');
    expect(글).not.toContain('첫 글');
  });

  it('open_document 의 url — http·안쪽 주소는 거절, 아무것도 안 주면 무엇을 줄지 말한다 (0.16.0)', async () => {
    const http = await 도구('open_document', { url: 'http://example.kr/a.hwpx' });
    expect(http.isError).toBe(true);
    expect(http.content[0]!.text).toContain('https');
    const 안 = await 도구('open_document', { url: 'https://127.0.0.1/a.hwpx' });
    expect(안.isError).toBe(true);
    expect(안.content[0]!.text).toContain('사설');
    const 빈 = await 도구('open_document', {});
    expect(빈.isError).toBe(true);
    expect(빈.content[0]!.text).toContain('upload_id');
  });

  it('올리기 → 페이지 → PUT → 열기 → 칸 채우기 → (다른 인스턴스) 다시 읽기', async () => {
    const up = await 도구('start_upload', { file_name: '표.hwpx' });
    expect(up.isError, up.content[0]!.text).toBeFalsy();
    const uid = String(up.structuredContent['upload_id']);

    // 아직 안 올렸으면 열기를 거절하고 무엇을 할지 말한다
    const 일찍 = await 도구('open_document', { upload_id: uid });
    expect(일찍.isError).toBe(true);
    expect(일찍.content[0]!.text).toContain('upload_page_url');

    const 쪽 = await 따라가기(String(up.structuredContent['upload_page_url']));
    expect(쪽.status).toBe(200);
    expect(await 쪽.text()).toContain('표.hwpx');

    const 넣음 = await 따라가기(String(up.structuredContent['upload_url']), 'PUT', 기준('ref-table-basic.hwpx'));
    expect(넣음.status).toBe(200);

    const o = await 도구('open_document', { upload_id: uid });
    expect(o.isError, o.content[0]!.text).toBeFalsy();
    const id = String(o.structuredContent['doc_id']);
    expect(o.structuredContent['save_path']).toBeUndefined();

    const 뼈 = await 도구('get_outline', { doc_id: id });
    expect(뼈.isError, 뼈.content[0]!.text).toBeFalsy();
    const 표id = JSON.stringify(뼈.structuredContent).match(/tbl_[0-9a-z]+/)?.[0];
    expect(표id).toBeTruthy();

    // 줄을 넣어 짜임을 바꾼다 → 다른 인스턴스에서도 같은 표 ID 가 산다
    const 줄 = await 도구('edit', { doc_id: id, edits: [{ op: 'insert_row', id: 표id }] });
    expect(줄.isError, 줄.content[0]!.text).toBeFalsy();
    기억비우기();
    const 칸 = await 도구('get_content', { doc_id: id, id: 표id });
    expect(칸.isError, `짜임을 바꾼 뒤 다른 인스턴스에서 ${표id} 를 못 찾았다: ${칸.content[0]!.text}`).toBeFalsy();
  });

  it('닫으면 보관소에서 지워지고, 그 손잡이는 다른 손잡이를 드러내지 않고 거절한다', async () => {
    const 하나 = String((await 도구('create_document', {})).structuredContent['doc_id']);
    const 둘 = String((await 도구('create_document', {})).structuredContent['doc_id']);
    const 보관 = 설정.보관 as 기억보관소;
    expect([...보관.칸.keys()].some((k) => k.includes(하나))).toBe(true);
    const cl = await 도구('close_document', { doc_id: 하나 });
    expect(cl.isError, cl.content[0]!.text).toBeFalsy();
    expect([...보관.칸.keys()].some((k) => k.includes(하나)), '닫은 문서가 보관소에 남았다').toBe(false);
    기억비우기();
    const 없 = await 도구('get_outline', { doc_id: 하나 });
    expect(없.isError).toBe(true);
    expect(없.content[0]!.text, '다른 손잡이를 드러냈다').not.toContain(둘);
  });

  it('올릴 수 없는 꼴과 서명 없는 받기는 거절한다', async () => {
    const 나쁜 = await 도구('start_upload', { file_name: 'x.exe' });
    expect(나쁜.isError).toBe(true);
    const r = await 따라가기(`${밑}/download/out/AAAAAAAAAAAA/file.hwpx?until=99999999999999&sig=틀림`);
    expect(r.status).toBe(403);
  });

  it('**받기 주소에 파일 이름이 없다** — 받을 때 한글 이름을 붙이고, 서명·만료를 바꾸면 거절한다', async () => {
    const id = String((await 도구('create_document', {})).structuredContent['doc_id']);
    const sv = await 도구('save_document', { doc_id: id, file_name: '홍길동 가정통신문' });
    const 링크 = String(sv.structuredContent['download_url']);
    expect(링크).toMatch(/\/download\/out\/[A-Za-z0-9_-]+\/file\.hwpx\?until=\d+&sig=/);
    expect(decodeURIComponent(링크), '요청 기록에 남는 주소에 이름이 들어갔다').not.toContain('홍길동');
    const 받 = await 따라가기(링크);
    expect(받.status).toBe(200);
    expect(받.headers.get('content-disposition')).toContain(encodeURIComponent('홍길동 가정통신문.hwpx'));
    expect((await 따라가기(링크.replace(/until=\d+/, 'until=99999999999999'))).status).toBe(403);
    const 지난 = { ...설정, 지금: () => Date.now() + 2 * 60 * 60 * 1000 };
    expect((await 웹처리(new Request(링크), 지난)).status).toBe(403);
  });

  it('**열면 올린 원본을 지우고, 닫으면 낸 결과까지 지운다**', async () => {
    const 보관 = 설정.보관 as 기억보관소;
    const up = await 도구('start_upload', { file_name: '표.hwpx' });
    await 따라가기(String(up.structuredContent['upload_url']), 'PUT', 기준('ref-table-basic.hwpx'));
    const o = await 도구('open_document', { upload_id: up.structuredContent['upload_id'] });
    const id = String(o.structuredContent['doc_id']);
    expect([...보관.칸.keys()].filter((k) => k.startsWith('uploads/')), '연 뒤에도 원본이 남았다').toEqual([]);
    const sv = await 도구('save_document', { doc_id: id });
    await 도구('render_html', { doc_id: id });
    const 링크 = String(sv.structuredContent['download_url']);
    expect([...보관.칸.keys()].filter((k) => k.startsWith('out/')).length).toBe(4);
    기억비우기();   // 다른 인스턴스가 닫아도 낸 것을 안다
    expect((await 도구('close_document', { doc_id: id })).isError).toBeFalsy();
    expect([...보관.칸.keys()], '닫은 뒤 남은 것').toEqual([]);
    expect((await 따라가기(링크)).status).toBe(404);
  });

  it('**시간마다 치우기** — 열지 않은 올리기 30분, 결과 1시간, 안 고친 문서 2시간', async () => {
    let 지금 = Date.UTC(2026, 10, 30, 9);
    const 보관 = new 기억보관소(밑, 's', () => 지금);
    설정 = { ...설정, 보관, 지금: () => 지금 };
    const id = String((await 도구('create_document', {})).structuredContent['doc_id']);
    await 도구('save_document', { doc_id: id });
    await 도구('start_upload', { file_name: 'a.hwpx' });
    const 셈 = (갈래: string) => [...보관.칸.keys()].filter((k) => k.startsWith(`${갈래}/`)).length;
    const 치움 = async () => (await (await 웹처리(new Request(`${밑}/cron/cleanup`), 설정)).json()) as { deleted: Record<string, number> };
    지금 += 31 * 60 * 1000;
    expect((await 치움()).deleted).toEqual({ uploads: 1, out: 0, docs: 0 });
    지금 += 30 * 60 * 1000;
    expect((await 치움()).deleted).toEqual({ uploads: 0, out: 1, docs: 0 });
    expect(셈('docs')).toBe(2);
    지금 += 60 * 60 * 1000;
    expect((await 치움()).deleted).toEqual({ uploads: 0, out: 0, docs: 1 });
    expect([...보관.칸.keys()]).toEqual([]);
    // CRON_SECRET 이 있으면 그것 없이는 못 부른다
    const 잠금 = { ...설정, 크론비밀: 'k' };
    expect((await 웹처리(new Request(`${밑}/cron/cleanup`), 잠금)).status).toBe(401);
    expect((await 웹처리(new Request(`${밑}/cron/cleanup`, { headers: { authorization: 'Bearer k' } }), 잠금)).status).toBe(200);
  });

  it('HTML 은 받기 링크로 준다 (답에 싣지 않는다)', async () => {
    const id = String((await 도구('create_document', {})).structuredContent['doc_id']);
    await 도구('compose', { doc_id: id, blocks: [{ kind: 'body', text: '미리보기' }] });
    const h = await 도구('render_html', { doc_id: id });
    expect(h.isError, h.content[0]!.text).toBeFalsy();
    expect(h.structuredContent['html']).toBeUndefined();
    expect(h.content[0]!.text, '서버 임시 경로가 드러났다').not.toMatch(/munseo-|[\\/]tmp[\\/]|Temp/);
    const 받 = await 따라가기(String(h.structuredContent['download_url']));
    expect(await 받.text()).toContain('미리보기');
  });
});
