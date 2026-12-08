/**
 * 웹 판의 도구 — 로컬 도구를 **그대로 쓰고** 바깥만 바꾼다.
 *
 * 로컬 도구(`도구.ts`)는 PC 의 파일 경로로 열고 저장한다. 웹 서버는 사용자 PC 를 못 본다.
 * 도구 속(검사·조판·고치기)은 그대로 두고, 웹 층이 네 가지만 한다.
 *
 *   1. **올린 파일 → 임시 경로.** `open_document` 의 `upload_id`, 그림의 `upload_id` 를 보관소에서
 *      꺼내 이 인스턴스의 임시 폴더에 쓰고 그 경로를 로컬 도구에 넘긴다.
 *   2. **결과 파일 → 받기 링크.** `save_document`·`render_html` 이 임시 경로에 쓴 것을 보관소에 올리고
 *      경로 대신 링크를 돌려준다.
 *   3. **문서를 요청 사이에 잇는다.** 요청이 끝나면 `문서.스냅샷` 으로 굳혀 보관소에 두고, 다음 요청이
 *      (다른 인스턴스라도) `문서.되살리기` 로 같은 ID 그대로 되살린다.
 *   4. **남의 문서가 보이는 길을 막는다.** 로그인이 없어 손잡이가 열쇠다. `list_documents` 는 빼고,
 *      못 찾았을 때 다른 손잡이를 늘어놓지 않는다.
 *
 * 한글을 띄우는 기능(`.hwp` 를 한글로 바꾸기, `.hwp`·PDF·PNG 내보내기)은 서버에 한글이 없어 뺀다.
 * `.hwp` 는 한글 없이 읽는 길(`builtin`)로만 연다.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { 문서, type 문서스냅샷 } from '@hwpx/doc';

import { 도구들, type 도구, type 도구주석 } from '../도구.js';
import { 문서방, type 열린문서 } from '../문서방.js';
import { 인자검사, 탈말 } from '../인자검사.js';
import { 못함, 잘됨, type 도구결과 } from '../결과내기.js';
import { 글자, 정수, 참거짓, 목록, 묶음, doc_id, type 스키마 } from '../스키마.js';
import { type 보관소, 무작위, 열쇠검사, 받기주소 } from './보관소.js';
import { type 크레딧길, 크레딧보기, 닫혀도되는도구, 쉬는말 } from './크레딧.js';
import { 주소받기, 주소오류 } from './주소받기.js';
import { 실패도약속지키기 } from '../서버.js';

export interface 웹설정 {
  보관: 보관소;
  /** 이 서버의 바깥 주소 (`https://….vercel.app`) — 올리기 페이지 링크에 쓴다 */
  밑주소: string;
  /** 받기 링크를 서명할 비밀 — 인스턴스가 달라도 같아야 한다 (vercel.ts 가 환경에서 정한다) */
  비밀: string;
  /** 기본 제공량을 다 쓰면 쉰다 (`크레딧.ts`). 없으면 늘 연다 */
  크레딧?: 크레딧길;
  /** `/cron/cleanup` 을 부를 때 볼 비밀 (Vercel 의 CRON_SECRET). 없으면 안 본다 */
  크론비밀?: string;
  /** 지금 (시험에서 바꾼다) */
  지금?: () => number;
}

/** 올리기 주소가 살아 있는 시간 */
export const 올리기만료밀리초 = 30 * 60 * 1000;
/** 받기 링크가 살아 있는 시간 */
export const 받기만료밀리초 = 60 * 60 * 1000;
/** 올릴 수 있는 크기 */
export const 문서한도 = 30 * 1024 * 1024;
export const 그림한도 = 15 * 1024 * 1024;

const 문서꼴 = /\.(hwpx|hwp|docx|xlsx|pdf)$/i;
const 그림꼴 = /\.(png|jpe?g|gif|bmp)$/i;

// ── 인스턴스 하나의 기억 ─────────────────────────────────────────────────

/** 한 인스턴스가 들고 있는 방. 문서는 보관소에 있고 이것은 기억 칸이다 */
export const 웹문서방 = new 문서방(() => Date.now(), {
  손잡이만들기: () => `doc_${무작위(16)}`,
  숨김: true,
  기억만: true,
});

/** 기억에 든 문서가 보관소의 몇 번째 판인가 — 다르면 다시 읽는다 */
const 기억판 = new Map<string, number>();

interface 문서기록 {
  v: 1;
  판: number;
  /** 사람이 붙인 이름 (올린 파일 이름, 확장자 빼고) — 저장할 때 기본 이름 */
  이름: string;
  읽기만: boolean;
  구조바꿈?: boolean;
  안저장?: boolean;
  연때: number;
  장부: 문서스냅샷['장부'];
  다음번호: number;
  처음탈: string[];
  고쳤나: boolean;
  /** 이 문서가 낸 결과의 열쇠 (out/…) — 닫으면 같이 지운다 */
  낸것?: string[];
}

interface 올린것기록 {
  v: 1;
  이름: string;
  갈래: '문서' | '그림';
  때: number;
}

const 문서열쇠 = (id: string) => ({ 바이트: `docs/${id}/doc.hwpx`, 기록: `docs/${id}/state.json` });
const 올린열쇠 = (id: string) => ({ 파일: `uploads/${id}/file`, 기록: `uploads/${id}/meta.json` });

/** 이 도구가 쓰는 이름 (기록에 없으면 「문서」) */
const 이름들 = new Map<string, string>();
/** 문서마다 낸 결과 열쇠 */
const 낸것들 = new Map<string, string[]>();

async function 기록읽기<T>(보관: 보관소, 열쇠: string): Promise<T | undefined> {
  if (!열쇠검사(열쇠)) return undefined;
  const b = await 보관.읽기(열쇠);
  if (!b) return undefined;
  try { return JSON.parse(b.toString('utf8')) as T; } catch { return undefined; }
}

/** 손잡이가 가리키는 문서를 기억에 들여놓는다 (보관소의 판이 더 새것이면 다시 읽는다) */
async function 들여오기(설정: 웹설정, id: string): Promise<void> {
  if (!/^doc_[A-Za-z0-9_-]{8,64}$/.test(id)) { 웹문서방.잊기(id); return; }
  const k = 문서열쇠(id);
  const 기록 = await 기록읽기<문서기록>(설정.보관, k.기록);
  if (!기록) { 웹문서방.잊기(id); 기억판.delete(id); return; }
  if (기억판.get(id) === 기록.판 && 웹문서방.꺼내기(id)) return;
  const 바이트 = await 설정.보관.읽기(k.바이트);
  if (!바이트) { 웹문서방.잊기(id); return; }
  const { d } = 문서.되살리기({
    바이트, 장부: 기록.장부, 다음번호: 기록.다음번호, 처음탈: 기록.처음탈, 고쳤나: 기록.고쳤나,
  });
  웹문서방.되들이기(id, d, {
    읽기만: 기록.읽기만, 연때: 기록.연때,
    ...(기록.구조바꿈 ? { 구조바꿈: true } : {}),
    ...(기록.안저장 ? { 안저장: true } : {}),
  });
  이름들.set(id, 기록.이름);
  낸것들.set(id, 기록.낸것 ?? []);
  기억판.set(id, 기록.판);
}

/** 기억에 든 문서를 굳혀 보관소에 둔다 */
async function 굳혀두기(설정: 웹설정, it: 열린문서): Promise<void> {
  const s = it.d.스냅샷();
  const 판 = (기억판.get(it.id) ?? 0) + 1;
  const 기록: 문서기록 = {
    v: 1, 판, 이름: 이름들.get(it.id) ?? '문서', 읽기만: it.읽기만,
    ...(it.구조바꿈 ? { 구조바꿈: true } : {}),
    ...(it.안저장 ? { 안저장: true } : {}),
    연때: it.연때, 장부: s.장부, 다음번호: s.다음번호, 처음탈: s.처음탈, 고쳤나: s.고쳤나,
    ...(낸것들.get(it.id)?.length ? { 낸것: 낸것들.get(it.id) } : {}),
  };
  const k = 문서열쇠(it.id);
  await 설정.보관.쓰기(k.바이트, s.바이트, 'application/hwp+zip');
  await 설정.보관.쓰기(k.기록, Buffer.from(JSON.stringify(기록)), 'application/json');
  기억판.set(it.id, 판);
}

/** 파일 이름에서 쓸 수 없는 것을 걷는다 — 임시 경로와 받기 링크에 그대로 쓰인다 */
export function 이름다듬기(이름: string, 기본 = '문서'): string {
  const 깎은 = path.basename(이름.replace(/\\/g, '/')).replace(/[\u0000-\u001f:*?"<>|/\\#%]/g, '').trim().slice(0, 100);
  return 깎은 && 깎은 !== '.' && 깎은 !== '..' ? 깎은 : 기본;
}

// ── 웹 도구 ──────────────────────────────────────────────────────────────

/** 한 요청 안의 일거리 — 임시 폴더와 그 요청에서 굳힐 손잡이 */
interface 일판 {
  설정: 웹설정;
  임시: string;
  /** 이 요청이 다루는 문서 손잡이 (결과를 그 문서에 묶어 닫을 때 같이 지운다) */
  문서?: string;
}

interface 웹도구 extends 도구 {
  /** 인자를 로컬 도구에 맞게 바꾼다. 못하면 그 까닭을 결과로 */
  앞?: (인자: Record<string, unknown>, 판: 일판) => Promise<Record<string, unknown> | 도구결과>;
  /** 결과를 웹에 맞게 바꾼다 */
  뒤?: (결과: 도구결과, 인자: Record<string, unknown>, 판: 일판) => Promise<도구결과>;
  /** 로컬 도구 없이 웹 층이 다 한다 */
  홀로?: (인자: Record<string, unknown>, 판: 일판) => Promise<도구결과>;
}

function 원래(이름: string): 도구 {
  const t = 도구들.find((x) => x.name === 이름);
  if (!t) throw new Error(`로컬 도구 ${이름} 이 없다`);
  return t;
}

const 깊은복사 = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** 목록 심사(디렉터리)는 도구마다 title 과 readOnlyHint 또는 destructiveHint 를 본다 — 다 적는다 */
function 주석(title: string, 읽기만: boolean, 지움: boolean, 같은값: boolean, 바깥 = false): 도구주석 {
  return { title, readOnlyHint: 읽기만, destructiveHint: 지움, idempotentHint: 같은값, openWorldHint: 바깥 };
}

const upload_id설명 = 'start_upload 가 준 upload_id (사용자가 올리기 페이지에서 파일을 올린 뒤)';

/** 결과의 structuredContent 를 바꾼다 */
function 내용고치기(
  r: 도구결과, f: (s: Record<string, unknown>) => Record<string, unknown>,
  덧글?: string, 글고치기?: (글: string) => string,
): 도구결과 {
  const s = r.structuredContent ? f({ ...r.structuredContent }) : undefined;
  // content[1] 은 structuredContent 의 JSON 사본이다 (결과내기.ts 세 겹) — 같이 바꾼다
  const content = r.content.map((c, i) => {
    if (i === 0) return { ...c, text: (글고치기 ? 글고치기(c.text) : c.text) + (덧글 ?? '') };
    if (i === 1 && s) return { ...c, text: JSON.stringify(s) };
    return c;
  });
  return { ...r, content, ...(s ? { structuredContent: s } : {}) };
}

/** 로컬 경로 이야기를 걷는다 — 웹에서는 「path 없이 저장하면 …」 이 틀린 말이다 */
const 경로말빼기 = (글: string) => 글
  .replace(/원본 \.\w+ 는 그대로다\. path 없이 저장하면 [^\n]*?로 간다( \([^)]*\))?\./g, '원본은 그대로다.')
  .replace(/\n\n\*\*같은 파일이 이미[\s\S]*$/, '');

/** 올린 파일을 임시 경로로 꺼낸다 */
async function 올린것꺼내기(판: 일판, upload_id: unknown, 갈래: '문서' | '그림'):
  Promise<{ ok: true; 경로: string; 이름: string } | { ok: false; 결과: 도구결과 }> {
  if (typeof upload_id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(upload_id)) {
    return { ok: false, 결과: 못함('upload_id 꼴이 아니다', 'start_upload 가 준 값을 그대로 줘라.') };
  }
  const k = 올린열쇠(upload_id);
  const 기록 = await 기록읽기<올린것기록>(판.설정.보관, k.기록);
  if (!기록) {
    return { ok: false, 결과: 못함(`${upload_id} 라는 올리기가 없다`, 'start_upload 로 새로 받아라 (올리기는 하루 뒤 지워진다).') };
  }
  if (기록.갈래 !== 갈래) {
    return { ok: false, 결과: 못함(`${upload_id} 는 ${기록.갈래} 올리기다`, `${갈래} 파일을 start_upload 로 따로 올려라.`) };
  }
  const 바이트 = await 판.설정.보관.읽기(k.파일);
  if (!바이트 || 바이트.length === 0) {
    return {
      ok: false,
      결과: 못함(
        `${기록.이름} 이 아직 안 올라왔다`,
        '사용자에게 upload_page_url 을 주고, 올렸다고 하면 그때 다시 불러라.',
      ),
    };
  }
  const 폴더 = fs.mkdtempSync(path.join(판.임시, 'u-'));
  const 경로 = path.join(폴더, 이름다듬기(기록.이름, 갈래 === '문서' ? '문서.hwpx' : '그림.png'));
  fs.writeFileSync(경로, 바이트);
  return { ok: true, 경로, 이름: 기록.이름 };
}

/** 임시 경로에 쓴 결과를 올리고 받기 링크를 준다 */
async function 링크내기(판: 일판, 경로: string, 이름: string, 갈래: string) {
  const 바이트 = fs.readFileSync(경로);
  // 열쇠는 영문만 (보관소.ts 열쇠검사) — 한글 이름은 받기 링크가 붙인다
  const 끝 = (path.extname(이름).toLowerCase().match(/^\.[a-z]{1,8}$/) ?? [''])[0];
  const 자리 = `out/${무작위(16)}`;
  const 열쇠 = `${자리}/file${끝}`;
  await 판.설정.보관.쓰기(열쇠, 바이트, 갈래);
  // 사람이 볼 이름은 주소가 아니라 옆에 둔다 — 주소는 요청 기록에 남는다
  await 판.설정.보관.쓰기(`${자리}/name.txt`, Buffer.from(이름, 'utf8'), 'text/plain; charset=utf-8');
  if (판.문서) 낸것들.set(판.문서, [...(낸것들.get(판.문서) ?? []), 열쇠, `${자리}/name.txt`]);
  const 만료 = (판.설정.지금?.() ?? Date.now()) + 받기만료밀리초;
  return { 주소: 받기주소(판.설정.밑주소, 판.설정.비밀, 열쇠, 만료), 만료: new Date(만료).toISOString(), 크기: 바이트.length };
}

function 고침스키마바꾸기(s: 스키마, 목록이름: string, 무엇: string): 스키마 {
  const 새것 = 깊은복사(s);
  const 낱개 = 새것.properties?.[목록이름]?.items;
  if (낱개?.properties?.['path']) {
    delete 낱개.properties['path'];
    낱개.properties['upload_id'] = 글자(`${무엇} — 그림을 start_upload 로 올리고 받은 upload_id (png·jpg·gif·bmp)`);
  }
  return 새것;
}

/** edits·blocks 의 upload_id 를 임시 경로로 바꾼다 */
async function 그림경로로(판: 일판, 낱개들: unknown): Promise<unknown[] | 도구결과> {
  if (!Array.isArray(낱개들)) return [];
  const 바꾼 = [];
  for (const x of 낱개들) {
    if (x && typeof x === 'object' && 'upload_id' in x) {
      const { upload_id, ...나머지 } = x as Record<string, unknown>;
      const r = await 올린것꺼내기(판, upload_id, '그림');
      if (!r.ok) return r.결과;
      바꾼.push({ ...나머지, path: r.경로 });
    } else 바꾼.push(x);
  }
  return 바꾼;
}

const 저장스키마웹 = 묶음('문서를 HWPX 로 내보낸다', {
  doc_id,
  file_name: 글자('받을 파일 이름 (.hwpx). 안 주면 연 파일 이름'),
}, ['doc_id']);

const 엮기스키마웹 = 묶음('문서를 HTML 한 장으로 엮는다', {
  doc_id,
  images: 참거짓('그림을 파일 안에 박을까 (기본 true). false 면 자리만 잡아 가볍게 만든다'),
  title: 글자('<title>. 안 주면 첫 글줄을 쓴다'),
}, ['doc_id']);

const 열기스키마웹 = 묶음('올린 파일이나 주소의 파일을 연다', {
  upload_id: 글자(upload_id설명),
  url: 글자('https 공개 주소 — 올리기 없이 바로 연다 (구글 드라이브 공유 링크도). upload_id 대신'),
  read_only: 참거짓('읽기만 할 건가. 기본 false'),
});

const 올리기스키마 = 묶음('파일을 올릴 자리를 받는다', {
  file_name: 글자('올릴 파일 이름 (예: 가정통신문.hwpx). .hwpx·.hwp·.docx·.xlsx·.pdf 는 문서, .png·.jpg·.gif·.bmp 는 그림'),
  size_bytes: 정수('파일 크기 바이트 (알면). 문서 30MB·그림 15MB 까지'),
}, ['file_name']);

const 받기결과 = {
  ok: 참거짓('됐나'),
  download_url: 글자('받기 링크 (한 시간 산다). 사용자에게 그대로 준다'),
  file_name: 글자('받을 파일 이름'),
  expires_at: 글자('링크가 죽는 때 (ISO)'),
  bytes: 정수('파일 크기'),
};

export const 웹도구들: 웹도구[] = [
  { ...원래('create_document'), annotations: 주석('빈 문서 만들기', false, false, false) },

  {
    name: 'start_upload',
    description:
      '사용자의 파일(양식 .hwpx·.hwp, 넣을 그림)을 이 서버에 올릴 자리를 받는다. **문서를 열거나 그림을 넣기 전에 먼저 부른다.** '
      + '답의 upload_page_url 을 사용자에게 주고 그 페이지에서 파일을 고르게 한 뒤, 올렸다고 하면 open_document 에 upload_id 를 준다. '
      + '셸이 있으면 `curl -T 파일 "<upload_url>"` 로 바로 올려도 된다. 올린 파일은 하루 뒤 지워진다.',
    inputSchema: 올리기스키마,
    outputSchema: 묶음('올릴 자리', {
      ok: 참거짓('됐나'),
      upload_id: 글자('open_document·그림 넣기에 줄 값'),
      upload_page_url: 글자('사용자가 브라우저로 열어 파일을 고르는 페이지'),
      upload_url: 글자('파일 바이트를 그대로 PUT 할 주소 (셸이 있을 때)'),
      expires_at: 글자('올리기 자리가 죽는 때 (ISO)'),
      max_bytes: 정수('올릴 수 있는 크기'),
    }, ['ok']),
    annotations: 주석('파일 올릴 자리 받기', false, false, false),
    처리: () => 못함('웹 층에서만 부른다', ''),
    홀로: async (인자, 판) => {
      const 이름 = 이름다듬기(String(인자['file_name'] ?? ''), '');
      const 갈래 = 문서꼴.test(이름) ? '문서' : 그림꼴.test(이름) ? '그림' : undefined;
      if (!갈래) {
        return 못함(`「${이름 || String(인자['file_name'])}」 은 올릴 수 없는 꼴이다`, '.hwpx·.hwp·.docx·.xlsx·.pdf 문서나 .png·.jpg·.gif·.bmp 그림만 받는다.');
      }
      const 한도 = 갈래 === '문서' ? 문서한도 : 그림한도;
      const 크기 = 인자['size_bytes'];
      if (typeof 크기 === 'number' && 크기 > 한도) {
        return 못함(`${Math.round(크기 / 1048576)}MB 라 너무 크다`, `${갈래}는 ${한도 / 1048576}MB 까지 받는다.`);
      }
      const id = 무작위(16);
      const 지금 = 판.설정.지금?.() ?? Date.now();
      const 만료 = 지금 + 올리기만료밀리초;
      const k = 올린열쇠(id);
      const 기록: 올린것기록 = { v: 1, 이름, 갈래, 때: 지금 };
      await 판.설정.보관.쓰기(k.기록, Buffer.from(JSON.stringify(기록)), 'application/json');
      const upload_url = await 판.설정.보관.올릴주소(k.파일, 한도, 만료);
      const 페이지 = `${판.설정.밑주소}/upload/${id}`;
      return 잘됨(
        `올릴 자리를 만들었다 — 사용자에게 이 링크를 주고 「${이름}」 을 올리게 하라: ${페이지}\n`
        + '올렸다고 하면 open_document 에 upload_id 를 준다 (30분 안에 올려야 한다).',
        { ok: true, upload_id: id, upload_page_url: 페이지, upload_url, expires_at: new Date(만료).toISOString(), max_bytes: 한도 },
      );
    },
  },

  {
    ...원래('open_document'),
    description:
      '올린 HWPX(.hwpx) 파일을 열고 손잡이(doc_id)를 준다. **남의 문서·양식을 고칠 때 여기서 시작한다** — 먼저 start_upload 로 올린다 '
      + '(웹에 공개된 파일이면 url 로 바로). '
      + '손대지 않은 부분은 바이트 그대로라 한 글자만 고쳐도 나머지가 안 바뀐다. 연 다음 get_outline 으로 본다. '
      + '**.hwp·.docx·.xlsx·.pdf 도 연다** — 읽어 HWPX 로 옮긴다 (글·표·그림. 서식·도형은 빠지고 PDF 는 글만).',
    inputSchema: 열기스키마웹,
    outputSchema: (() => {
      const s = 깊은복사(원래('open_document').outputSchema!);
      delete s.properties!['save_path'];
      delete s.properties!['also_open_as'];
      return s;
    })(),
    annotations: 주석('문서 열기', true, false, false, true), // url 로 바깥 웹 파일을 받는다
    앞: async (인자, 판) => {
      if (typeof 인자['url'] === 'string' && 인자['upload_id'] === undefined) {
        // 주소로 바로 (`주소받기.ts`) — 올리기 페이지를 거치지 않는다
        try {
          const 받은 = await 주소받기(인자['url'], 문서한도);
          const 폴더 = fs.mkdtempSync(path.join(판.임시, 'url-'));
          const 이름 = 이름다듬기(받은.이름, '문서.hwpx');
          const 경로 = path.join(폴더, 이름);
          fs.writeFileSync(경로, 받은.바이트);
          return { path: 경로, read_only: 인자['read_only'] === true, convert: 'builtin', _이름: 이름 };
        } catch (e) {
          if (e instanceof 주소오류) return 못함(e.message, e.어떻게);
          throw e;
        }
      }
      if (인자['upload_id'] === undefined) return 못함('열 것이 없다', 'start_upload 로 올려 받은 upload_id 나, 공개된 파일의 url 을 줘라.');
      const r = await 올린것꺼내기(판, 인자['upload_id'], '문서');
      if (!r.ok) return r.결과;
      return { path: r.경로, read_only: 인자['read_only'] === true, convert: 'builtin', _이름: r.이름 };
    },
    뒤: async (r, 인자, 판) => {
      // **열었으면 올린 원본은 지운다** — 그 뒤로는 고치는 문서(docs/)만 남는다 (개인정보 줄이기 1)
      if (!r.isError && typeof 인자['upload_id'] === 'string') {
        const k = 올린열쇠(인자['upload_id']);
        await 판.설정.보관.지우기([k.파일, k.기록]);
      }
      return 내용고치기(r, (s) => { delete s['save_path']; delete s['also_open_as']; return s; }, undefined, 경로말빼기);
    },
  },

  {
    ...원래('save_document'),
    description:
      '문서를 HWPX 파일로 내보내고 **받기 링크**를 준다 (한 시간 산다). 링크를 사용자에게 그대로 준다. '
      + '저장 전 규격 검사로, 한글이 못 읽을 파일이면 안 내고 까닭을 말한다. '
      + '올린 원본은 바뀌지 않는다 — 사용자가 받은 파일을 쓴다. .hwp·PDF 로는 못 낸다 (한글에서 다른 이름으로 저장).',
    inputSchema: 저장스키마웹,
    outputSchema: 묶음('내보낸 것', {
      ...받기결과,
      ids_stale: 원래('save_document').outputSchema!.properties!['ids_stale']!,
      lineseg_cleared: 원래('save_document').outputSchema!.properties!['lineseg_cleared']!,
      checks: 목록('검산에 걸린 것 (있을 때만)', 글자('걸린 것')),
    }, ['ok']),
    annotations: 주석('HWPX 로 내보내기', false, false, true),
    앞: async (인자, 판) => {
      const id = String(인자['doc_id']);
      const 이름 = 이름다듬기(String(인자['file_name'] ?? 이름들.get(id) ?? '문서')).replace(/\.(hwpx|hwp|docx|xlsx|pdf)$/i, '') + '.hwpx';
      const 폴더 = fs.mkdtempSync(path.join(판.임시, 's-'));
      return { doc_id: id, path: path.join(폴더, 이름), overwrite: true, force: true, format: 'hwpx' };
    },
    뒤: async (r, 인자, 판) => {
      if (r.isError || r.structuredContent?.['ok'] !== true) return r;
      const 경로 = String(r.structuredContent['path']);
      const 링크 = await 링크내기(판, 경로, path.basename(경로), 'application/hwp+zip');
      return 내용고치기(r, (s) => {
        delete s['path'];
        return { ...s, download_url: 링크.주소, file_name: path.basename(경로), expires_at: 링크.만료, bytes: 링크.크기 };
      }, `\n\n받기 링크 (한 시간): ${링크.주소}`);
    },
  },

  {
    ...원래('close_document'),
    description: '문서를 닫고 이 서버에서 지운다. **내보내지 않은 고침은 사라진다** — 먼저 save_document. 안 닫아도 하루 뒤 지워진다.',
    annotations: 주석('문서 닫기', false, true, true),
  },

  { ...원래('get_outline'), annotations: 주석('문서 뼈대 보기', true, false, true) },
  { ...원래('get_content'), annotations: 주석('요소 내용 보기', true, false, true) },
  { ...원래('find'), annotations: 주석('요소 찾기', true, false, true) },
  { ...원래('get_styles'), annotations: 주석('문서 서식 보기', true, false, true) },

  {
    ...원래('render_html'),
    description:
      '문서를 **HTML 한 장**으로 엮어 받기 링크를 준다 — 그림까지 안에 박는다. '
      + '**미리보기 · PDF(브라우저 인쇄, 한글 없이) · 워드 붙여넣기**용이다. 쪽 넘김은 한글과 다를 수 있다 — 검토용이다.',
    inputSchema: 엮기스키마웹,
    outputSchema: (() => {
      const s = 깊은복사(원래('render_html').outputSchema!);
      delete s.properties!['html'];
      delete s.properties!['path'];
      Object.assign(s.properties!, 받기결과);
      return s;
    })(),
    annotations: 주석('HTML 로 엮기', true, false, true),
    앞: async (인자, 판) => {
      const 폴더 = fs.mkdtempSync(path.join(판.임시, 'h-'));
      const 이름 = `${(이름들.get(String(인자['doc_id'])) ?? '문서')}.html`;
      return { ...인자, path: path.join(폴더, 이름다듬기(이름, '문서.html')), overwrite: true };
    },
    뒤: async (r, _인자, 판) => {
      if (r.isError || r.structuredContent?.['ok'] !== true) return r;
      const 경로 = String(r.structuredContent['path']);
      const 링크 = await 링크내기(판, 경로, path.basename(경로), 'text/html; charset=utf-8');
      return 내용고치기(r, (s) => {
        delete s['path'];
        return { ...s, download_url: 링크.주소, file_name: path.basename(경로), expires_at: 링크.만료 };
      }, `\n\n받기 링크 (한 시간): ${링크.주소}`,
      // 「/tmp/…/x.html 에 썼다」 — 서버 임시 경로를 드러내지 않는다
      (글) => 글.replace(/^\S.*? 에 썼다 — /, 'HTML 로 엮었다 — '));
    },
  },

  {
    ...원래('compose'),
    inputSchema: 고침스키마바꾸기(원래('compose').inputSchema, 'blocks', 'image 블록의 그림'),
    annotations: 주석('문서 조판', false, false, false),
    앞: async (인자, 판) => {
      const 블록 = await 그림경로로(판, 인자['blocks']);
      return Array.isArray(블록) ? { ...인자, blocks: 블록 } : 블록;
    },
  },

  {
    ...원래('edit'),
    inputSchema: 고침스키마바꾸기(원래('edit').inputSchema, 'edits', 'insert_image'),
    annotations: 주석('문서 고치기', false, true, false),
    앞: async (인자, 판) => {
      const 고침 = await 그림경로로(판, 인자['edits']);
      return Array.isArray(고침) ? { ...인자, edits: 고침 } : 고침;
    },
  },
];

// ── 부르기 ───────────────────────────────────────────────────────────────

const 결과인가 = (x: unknown): x is 도구결과 => !!x && typeof x === 'object' && Array.isArray((x as 도구결과).content);

/**
 * 웹 도구 하나를 부른다. **무슨 일이 나든 결과로 돌려준다** (`서버.ts` 의 도구부르기와 같다).
 */
export async function 웹도구부르기(이름: string, 인자: Record<string, unknown> | undefined, 설정: 웹설정): Promise<도구결과> {
  // **실패도 outputSchema 의 required 를 지킨다** — 앞(올린 것 꺼내기·주소 받기)·홀로(start_upload)가 낸 거절까지.
  // 안 지키면 공식 SDK 클라이언트가 우리 거절 까닭 대신 「structured content does not match」 예외를 던진다 (2026-12-06 정식 주소에서 봄)
  const r = await 웹도구부르기안(이름, 인자, 설정);
  const t = 웹도구들.find((x) => x.name === 이름);
  return t ? 실패도약속지키기(r, t) : r;
}

async function 웹도구부르기안(이름: string, 인자: Record<string, unknown> | undefined, 설정: 웹설정): Promise<도구결과> {
  const t = 웹도구들.find((x) => x.name === 이름);
  if (!t) return 못함(`${이름} 이라는 도구가 없다`, `있는 도구: ${웹도구들.map((x) => x.name).join(', ')}`);
  const 받은 = 인자 ?? {};
  // 기본 제공량을 다 썼으면 쉰다 — 열어 둔 문서를 받아 가고 닫는 것만 둔다 (사용자 「기본제공량 떨어지면 로컬 사용」)
  if (설정.크레딧 && !닫혀도되는도구.has(이름)) {
    const 크레딧 = await 크레딧보기(설정.크레딧);
    if (크레딧.닫힘) {
      const 말 = 쉬는말(크레딧);
      return 못함(말.이유, 말.어떻게, { paused: true });
    }
  }
  const 탈 = 인자검사(받은, t.inputSchema);
  if (탈.length) return 못함(`인자가 ${탈.length}군데 맞지 않는다`, `아래를 고쳐서 다시 불러라:\n${탈말(탈)}`);

  const 판: 일판 = { 설정, 임시: fs.mkdtempSync(path.join(os.tmpdir(), 'munseo-')) };
  try {
    if (t.홀로) return await t.홀로(받은, 판);

    const 손잡이 = typeof 받은['doc_id'] === 'string' ? 받은['doc_id'] : undefined;
    if (손잡이) 판.문서 = 손잡이;
    if (손잡이) await 들여오기(설정, 손잡이);
    const 앞ID수 = 손잡이 ? 웹문서방.꺼내기(손잡이)?.d.이름표.개수 : undefined;

    let 넘길 = 받은;
    let 원이름: string | undefined;
    if (t.앞) {
      const r = await t.앞(받은, 판);
      if (결과인가(r)) return r;
      const { _이름, ...나머지 } = r;
      넘길 = 나머지;
      if (typeof _이름 === 'string') 원이름 = _이름;
    }

    let r = await t.처리(넘길, 웹문서방);
    // 결과를 링크로 바꾸는 일(뒤)을 **굳히기 전에** 한다 — 낸 결과 열쇠도 문서 기록에 같이 적어야 닫을 때 지운다
    const 앞낸수 = 손잡이 ? (낸것들.get(손잡이)?.length ?? 0) : 0;
    if (t.뒤) r = await t.뒤(r, 받은, 판);

    // 굳혀 둘 손잡이: 새로 생긴 것(만들기·열기) 또는 받은 것
    const 새손잡이 = typeof r.structuredContent?.['doc_id'] === 'string' ? String(r.structuredContent['doc_id']) : undefined;
    const 굳힐 = 새손잡이 ?? 손잡이;
    if (새손잡이 && !r.isError) 이름들.set(새손잡이, (원이름 ?? '문서').replace(/\.(hwpx|hwp|docx|xlsx|pdf)$/i, ''));
    if (t.name === 'close_document' && 손잡이 && !r.isError) {
      // 닫으면 문서와 **그 문서가 낸 결과까지** 바로 지운다 (받기 링크도 그때 죽는다)
      const k = 문서열쇠(손잡이);
      await 설정.보관.지우기([k.바이트, k.기록, ...(낸것들.get(손잡이) ?? [])]);
      기억판.delete(손잡이);
      이름들.delete(손잡이);
      낸것들.delete(손잡이);
    } else if (굳힐) {
      const it = 웹문서방.꺼내기(굳힐);
      const ID늘었나 = it !== undefined && 앞ID수 !== undefined && it.d.이름표.개수 !== 앞ID수;
      const 냈나 = (낸것들.get(굳힐)?.length ?? 0) !== 앞낸수;
      if (it && (t.annotations?.readOnlyHint !== true || ID늘었나 || 새손잡이 || 냈나)) await 굳혀두기(설정, it);
    }
    return r;
  } catch (e) {
    const 말 = e instanceof Error ? e.message : String(e);
    return 못함(`${이름} 이 터졌다: ${말.split('\n')[0]}`, '잠시 뒤 다시 해 보라. 그래도 터지면 이 서버의 버그다.');
  } finally {
    try { fs.rmSync(판.임시, { recursive: true, force: true }); } catch { /* 임시 폴더는 인스턴스가 끝나면 사라진다 */ }
  }
}

/** 올리기 페이지가 쓰는 것 — 그 upload_id 의 이름과 올릴 주소 */
export async function 올리기정보(설정: 웹설정, id: string): Promise<{ 이름: string; 갈래: string; 주소: string; 한도: number; 올렸나: boolean } | undefined> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return undefined;
  const k = 올린열쇠(id);
  const 기록 = await 기록읽기<올린것기록>(설정.보관, k.기록);
  if (!기록) return undefined;
  const 지금 = 설정.지금?.() ?? Date.now();
  if (지금 - 기록.때 > 올리기만료밀리초) return undefined;
  const 한도 = 기록.갈래 === '문서' ? 문서한도 : 그림한도;
  const 있는것 = await 설정.보관.읽기(k.파일);
  return {
    이름: 기록.이름, 갈래: 기록.갈래, 한도,
    주소: await 설정.보관.올릴주소(k.파일, 한도, 기록.때 + 올리기만료밀리초),
    올렸나: !!있는것 && 있는것.length > 0,
  };
}

/** 시험용: 기억을 비운다 (다른 인스턴스가 받은 것처럼) */
export function 기억비우기(): void {
  웹문서방.비우기();
  기억판.clear();
  이름들.clear();
}
