/**
 * MCP 서버 — 도구를 프로토콜에 물린다.
 *
 * ## 저수준 `Server` 를 쓰는 까닭
 *
 * SDK 의 `McpServer.registerTool` 은 Zod 를 받아 JSON Schema 로 바꿔 준다. 편하다.
 * 하지만 **무엇이 나갈지 우리가 모른다** — 선택 인자 하나가 `anyOf` 로 나가도 알 길이 없다.
 *
 * 클라이언트마다 JSON Schema 를 받아들이는 범위가 다르고,
 * 넓게 쓰면 어떤 클라이언트에서는 도구가 아예 안 보인다.
 * 그래서 스키마를 손으로 쓰고([`스키마.ts`](스키마.ts)) 린터로 지킨다.
 *
 * ## 도구 목록은 캐시해도 된다고 말한다
 *
 * 우리 도구 목록은 안 바뀐다. `ttlMs` 를 붙여 두면 클라이언트가 매번 안 물어본다.
 * 그리고 **늘 같은 순서로** 준다 — 순서가 흔들리면 캐시가 계속 깨진다.
 *
 * ## 예외를 밖으로 던지지 않는다
 *
 * 도구가 터지면 프로토콜 오류가 되어 모델이 고쳐 볼 기회를 못 얻는다.
 * 무슨 일이 나든 `isError: true` 인 **결과**로 바꿔 돌려준다.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { 도구들, type 도구 } from './도구.js';
import { 문서방 } from './문서방.js';
import { 못함, type 도구결과 } from './결과내기.js';

export const 서버이름 = 'hwpx-mcp';

/**
 * **이 파일이 어디 놓여 있나.** 거기서부터 위로 걸어 `package.json` 을 찾는다.
 *
 * 두 갈래를 다 본다. **하나만 보면 묶는 방식에 따라 죽는다** —
 *
 *   - ESM 으로 돌 때는 `import.meta.url` 이 있다.
 *   - **CJS 로 묶으면 없다.** esbuild 는 `import.meta` 를 빈 객체로 바꿔 놓는다.
 *     그러면 `fileURLToPath(undefined)` 가 던지고 걷기가 시작도 못 한다.
 *     그때는 `__dirname` 이 살아 있다.
 *
 * 실제로 겪었다. 앱에 번들해 넣은 쪽에서 **바로 옆에 `package.json` 이 있는데도**
 * 서버가 자기를 `0.0.0` 이라 말했다.
 */
export function 놓인자리(): string | undefined {
  try {
    const url = (import.meta as { url?: string }).url;
    if (typeof url === 'string' && url) return path.dirname(fileURLToPath(url));
  } catch { /* 아래로 */ }
  // CJS 로 묶였을 때
  if (typeof __dirname === 'string' && __dirname) return __dirname;
  return undefined;
}

/**
 * **판 번호는 `package.json` 에서 읽는다.**
 *
 * 여기에 따로 적어 두면 갈라진다 — 실제로 갈라졌다.
 * `package.json` 은 0.4.0 인데 서버는 클라이언트에게 **0.1.0 이라고 말하고 있었다.**
 * 짜서 깔아 보는 갈래가 「서버 판 0.1.0」 을 찍어 줘서 알았다.
 *
 * **이름이 맞는 `package.json` 만 읽는다.** 아무거나 읽으면 남의 판을 제 판이라 말한다.
 *
 * 못 찾으면 `0.0.0` 이다 — 그럴듯한 수를 지어내면 갈라진 것을 못 알아본다.
 * 이 대체값 덕에 번들에서 죽은 것을 **알아챌 수 있었다.**
 */
// 기본값을 두지 않는다. JS 는 `판읽기(undefined)` 에도 기본값을 켜서,
// **「자리를 못 찾았다」 를 뜻하는 값이 못 찾은 것으로 안 읽힌다.**
export function 판읽기(시작: string | undefined): string {
  if (시작 === undefined) return '0.0.0';
  try {
    // dist/packages/server/src → 뿌리. 소스에서 돌 때도 같은 깊이다.
    for (let d = 시작, i = 0; i < 8; i++) {
      const p = path.join(d, 'package.json');
      if (fs.existsSync(p)) {
        const j = JSON.parse(fs.readFileSync(p, 'utf8')) as { name?: string; version?: string };
        if (j.name === 서버이름 && typeof j.version === 'string') return j.version;
      }
      const 위 = path.dirname(d);
      if (위 === d) break;   // 뿌리에 닿았다
      d = 위;
    }
  } catch { /* 못 읽으면 아래로 */ }
  return '0.0.0';
}

export const 서버판: string = 판읽기(놓인자리());

/** 도구 목록을 얼마나 캐시해도 되나 */
export const 목록캐시밀리초 = 60 * 60 * 1000;

/**
 * 입력 스키마 맨 위의 설명은 **내보내지 않는다.** 도구 설명(`description`)과 같은 말이라
 * 모델이 같은 것을 두 번 읽는다(「파일을 연다」 · 「문서 뼈대를 본다」 따위, 도구 12개).
 * 소스에는 남긴다 — 인자 검사와 린터는 그대로 이것을 본다.
 */
function 맨위설명빼기(s: 도구['inputSchema']): 도구['inputSchema'] {
  if (s.description === undefined) return s;
  const { description: _뺌, ...나머지 } = s;
  return 나머지;
}

/** 이보다 짧은 낱개 설명은 목록에 안 낸다 — 「칸 글」 「한 줄」 「항목」 「블록 하나」 */
export const 낱개설명최소 = 9;

/**
 * 목록에 낼 때 **말이 안 되는 군더더기**를 걷는다 (0.11.0). 소스·린터·인자 검사는 원래 스키마를 본다.
 *
 *   - 배열 낱개(`items`)의 짧은 설명 — 바로 위 배열 설명이 이미 무엇인지 말한다 (「table 의 줄들」 밑의 「한 줄」).
 *     뜻이 실린 긴 설명(「한 점 [x, y]」)은 남긴다.
 *   - 빈 `required: []` — 없는 것과 뜻이 같다.
 *
 * `fill` 과 표 표기 설명을 넣으면서 목록이 0.10.1 보다 커지지 않게 하려고 걷었다.
 */
export function 군더더기빼기(s: 도구['inputSchema'], 낱개인가 = false): 도구['inputSchema'] {
  const 낸것 = { ...s } as Record<string, unknown>;
  if (낱개인가 && typeof s.description === 'string' && s.description.length < 낱개설명최소) delete 낸것['description'];
  if (Array.isArray(s.required) && s.required.length === 0) delete 낸것['required'];
  if (s.properties) {
    낸것['properties'] = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, 군더더기빼기(v)]));
  }
  if (s.items) 낸것['items'] = 군더더기빼기(s.items, true);
  return 낸것 as unknown as 도구['inputSchema'];
}

/** 도구를 **늘 같은 순서로.** 순서가 흔들리면 클라이언트 캐시가 계속 깨진다 */
export function 차림표(목록: 도구[] = 도구들) {
  return [...목록]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: 군더더기빼기(맨위설명빼기(t.inputSchema)),
      ...(t.outputSchema ? { outputSchema: 군더더기빼기(t.outputSchema) } : {}),
      ...(t.annotations ? { annotations: t.annotations } : {}),
    }));
}

/**
 * 도구 하나를 부른다. **무슨 일이 나든 결과로 돌려준다.**
 *
 * 시험에서도 이걸 부른다 — 프로토콜을 안 태우고 도구만 볼 수 있어야 한다.
 */
export async function 도구부르기(
  이름: string,
  인자: Record<string, unknown> | undefined,
  방: 문서방,
  목록: 도구[] = 도구들,
) {
  const t = 목록.find((x) => x.name === 이름);
  if (!t) {
    return 못함(
      `${이름} 이라는 도구가 없다`,
      `있는 도구: ${목록.map((x) => x.name).join(', ')}`,
    );
  }
  try {
    return 실패도약속지키기(await t.처리(인자 ?? {}, 방), t);
  } catch (e) {
    const 말 = e instanceof Error ? e.message : String(e);
    return 실패도약속지키기(못함(
      `${이름} 이 터졌다: ${말.split('\n')[0]}`,
      '인자를 줄여 다시 해 보라. 그래도 터지면 이 MCP 의 버그다.',
    ), t);
  }
}

/**
 * **실패 결과도 outputSchema 의 required 를 지킨다.**
 *
 * 공식 SDK 의 `Client.callTool` 은 `isError` 인 결과라도 `structuredContent` 가 있으면
 * outputSchema 로 검증하고, 안 맞으면 **예외를 던진다.** 그러면 우리가 적어 둔 거절
 * 까닭(`reason`)과 다음 할 일(`how`)이 통째로 사라진다. 실패는 `{ ok, reason, how }` 만
 * 내고 있었으니 `find` 의 `count` 같은 필수 필드가 늘 빠졌다 (2026-09-27 검토에서 잼).
 *
 * `structuredContent` 를 아예 빼면 검증은 피하지만 Draftsmith 가 `reason` 을 읽는다.
 * 그래서 빠진 필수 필드를 **빈 값**으로 채운다 — `ok: false` 가 함께 가니 뜻을 헷갈릴 일은 없다.
 */
export function 실패도약속지키기(r: 도구결과, t: 도구): 도구결과 {
  if (!r.isError || r.structuredContent === undefined) return r;
  const 틀 = t.outputSchema as { required?: string[]; properties?: Record<string, { type?: string }> } | undefined;
  if (!틀?.required) return r;
  const 값: Record<string, unknown> = { ...r.structuredContent };
  for (const k of 틀.required) {
    if (k in 값) continue;
    const 갈래 = 틀.properties?.[k]?.type;
    값[k] = 갈래 === 'integer' || 갈래 === 'number' ? 0
      : 갈래 === 'boolean' ? false
        : 갈래 === 'array' ? []
          : 갈래 === 'object' ? {}
            : '';
  }
  return { ...r, structuredContent: 값 };
}

/** 서버를 조립한다 (아직 붙이지는 않는다) */
export function 서버만들기(방: 문서방 = new 문서방(), 목록: 도구[] = 도구들): Server {
  const s = new Server(
    { name: 서버이름, version: 서버판 },
    { capabilities: { tools: { listChanged: false } } },
  );

  s.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: 차림표(목록),
    _meta: { 'io.modelcontextprotocol/tool-list-cache': { ttlMs: 목록캐시밀리초, cacheScope: 'server' } },
  }));

  s.setRequestHandler(CallToolRequestSchema, async (요청) => {
    const 이름 = 요청.params.name;
    const 인자 = 요청.params.arguments as Record<string, unknown> | undefined;
    // SDK 의 결과 형은 Tasks 확장까지 아우르느라 넓다.
    // 우리는 그 가운데 CallToolResult 하나만 쓴다.
    return (await 도구부르기(이름, 인자, 방, 목록)) as unknown as Record<string, unknown>;
  });

  return s;
}

/** 요청 하나가 이보다 크면 그 요청만 버린다 (SDK 기본은 10MB 에서 서버째 닫는다) */
export const 요청최대바이트 = 64 * 1024 * 1024;

/**
 * **너무 큰 요청 하나에 서버가 죽지 않게** 읽기 버퍼를 감싼다.
 *
 * SDK 는 요청 한 줄이 10MB 를 넘으면 transport 를 닫는다 — 서버가 code 0 으로 말없이
 * 끝나고 **열어 둔 문서와 저장 안 한 고침이 다 사라졌다** (2026-10-07 견딤성 검토: 20MB 짜리
 * find 하나). 한글은 한 글자가 3바이트라 350만 자면 닿는다.
 *
 * 한도를 64MB 로 올리고, 넘으면 **그 줄만 버리고** 다음 줄부터 다시 읽는다. 버린 것은
 * stderr 에 남긴다(클라이언트는 그 요청의 답을 못 받아 시간 초과로 안다).
 */
export function 큰요청견디기(t: StdioServerTransport, 한도 = 요청최대바이트): boolean {
  const 버퍼 = (t as unknown as { _readBuffer?: { append(c: Buffer): void; clear(): void } })._readBuffer;
  if (!버퍼 || typeof 버퍼.append !== 'function') return false;   // SDK 속이 바뀌었다 — 서버시험이 잡는다
  const 원래 = 버퍼.append.bind(버퍼);
  let 쌓인 = 0;
  let 버리는중 = false;
  버퍼.append = (조각: Buffer) => {
    if (버리는중) {
      const 끝 = 조각.indexOf(0x0a);
      if (끝 === -1) return;
      버리는중 = false;
      조각 = 조각.subarray(끝 + 1);
      쌓인 = 0;
      if (조각.length === 0) return;
    }
    const 줄끝 = 조각.lastIndexOf(0x0a);
    쌓인 = 줄끝 === -1 ? 쌓인 + 조각.length : 조각.length - 줄끝 - 1;
    if (쌓인 > 한도) {
      process.stderr.write(`hwpx-mcp: 요청 한 줄이 ${Math.round(한도 / 1048576)}MB 를 넘어 그 요청만 버렸다 — 서버는 계속 돈다\n`);
      버퍼.clear();
      버리는중 = true;
      쌓인 = 0;
      return;
    }
    원래(조각);
  };
  return true;
}

/** stdio 로 붙인다. 진입점이 부른다 */
export async function 붙이기(방: 문서방 = new 문서방()): Promise<void> {
  const s = 서버만들기(방);
  const t = new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: 요청최대바이트 * 2 });
  큰요청견디기(t);
  await s.connect(t);
  // 닫히면 까닭을 남긴다 — 전에는 말없이 code 0 으로 끝나 무엇이 일어났는지 몰랐다.
  // (connect 가 onclose 를 제 것으로 거니, 그 뒤에 감싼다)
  const 원래닫힘 = t.onclose;
  t.onclose = () => { process.stderr.write('hwpx-mcp: 연결이 닫혀 끝낸다\n'); 원래닫힘?.(); };
}
