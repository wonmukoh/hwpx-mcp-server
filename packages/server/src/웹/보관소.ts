/**
 * 웹 판의 보관소 — 올린 파일, 고치는 중인 문서, 내려받을 결과를 둔다.
 *
 * Vercel 함수는 요청마다 다른 인스턴스가 받을 수 있어 기억에 둔 것이 다음 요청에 없을 수 있다.
 * 그래서 문서는 보관소에 두고 부를 때마다 꺼낸다 (`웹방.ts`).
 *
 * 두 가지다.
 *   - `블롭보관소`: Vercel Blob(비공개). 올리기·받기는 **서명한 주소**로 브라우저가 Blob 에 곧장 한다
 *     — 함수 본문 크기 한도를 안 거친다.
 *   - `기억보관소`: 기억(시험·로컬). 올리기·받기는 우리 HTTP 길(`/files/…`)이 HMAC 서명을 보고 받는다.
 *
 * **모든 것에 수명을 둔다.** 학교 문서에는 학생 이름이 든다. Blob 은 `ttlDays`(1일부터)로 지우고,
 * 닫은 문서는 바로 지운다.
 */

import * as crypto from 'node:crypto';

export interface 보관소 {
  쓰기(열쇠: string, 바이트: Buffer, 갈래?: string): Promise<void>;
  읽기(열쇠: string): Promise<Buffer | undefined>;
  지우기(열쇠들: string[]): Promise<void>;
  /** 이 열쇠에 **바로 PUT** 할 주소 (브라우저·curl). 한도 바이트와 만료(ms). 받기는 `받기주소` 가 한다 */
  올릴주소(열쇠: string, 한도: number, 만료: number): Promise<string>;
  /** 접두로 시작하는 열쇠들과 마지막으로 쓴 때(ms) — 치우기(`치우기.ts`)가 쓴다 */
  목록(접두: string): Promise<{ 열쇠: string; 때: number }[]>;
}

/**
 * 열쇠는 우리가 만든 것만 — 바깥 글이 열쇠에 섞이면 남의 자리를 가리킬 수 있다.
 *
 * **영문만 쓴다.** Vercel Blob 의 서명 토큰이 경로의 한글을 깨뜨려(`시험` → `ìí`) 서명이 늘 안 맞았다
 * (2026-11-29 실측, @vercel/blob 2.9.0). 사람이 볼 한글 이름은 받기 길(`/download`)이 붙인다.
 */
export function 열쇠검사(열쇠: string): boolean {
  return /^[a-z]+\/[A-Za-z0-9_-]{8,64}\/[A-Za-z0-9_-]{1,40}(\.[a-z]{1,8})?$/.test(열쇠);
}

/**
 * 받기 링크 — `밑주소/download/<열쇠>?until=…&sig=…`. 보관소가 무엇이든 우리 함수가 받아 서명을 보고 내려준다.
 *
 * **파일 이름을 주소에 안 싣는다.** 주소는 요청 기록(Vercel 로그)에 남는다 — 학생 이름이 든 파일 이름이
 * 거기 남지 않게, 이름은 결과 옆 `name.txt` 에 두고 받을 때 붙인다 (개인정보 줄이기 2, 2026-11-30).
 */
export function 받기서명(비밀: string, 열쇠: string, until: string): string {
  return crypto.createHmac('sha256', 비밀).update(['download', 열쇠, until].join('\n')).digest('base64url');
}

export function 받기주소(밑주소: string, 비밀: string, 열쇠: string, 만료: number): string {
  const until = String(만료);
  const q = new URLSearchParams({ until, sig: 받기서명(비밀, 열쇠, until) });
  return `${밑주소}/download/${열쇠}?${q.toString()}`;
}

/** 받기 요청의 서명이 맞나 */
export function 받기확인(비밀: string, 열쇠: string, q: URLSearchParams, 지금 = Date.now()): boolean {
  const until = q.get('until') ?? '', sig = q.get('sig') ?? '';
  if (!열쇠검사(열쇠) || !until || !(Number(until) >= 지금)) return false;
  const a = Buffer.from(sig), b = Buffer.from(받기서명(비밀, 열쇠, until));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** 추측할 수 없는 값 (URL 에 그대로 쓴다) */
export function 무작위(바이트 = 18): string {
  return crypto.randomBytes(바이트).toString('base64url');
}

// ── 기억 (시험·로컬) ──────────────────────────────────────────────────────

/**
 * 기억에 둔다. 올리기·받기 주소는 `밑주소/files/<열쇠>?until=…&sig=…` 이고
 * 우리 HTTP 길이 `서명맞나` 로 확인한다.
 */
export class 기억보관소 implements 보관소 {
  readonly 칸 = new Map<string, { 바이트: Buffer; 갈래?: string; 때: number }>();
  constructor(private readonly 밑주소: string, private readonly 비밀: string = 무작위(32), private readonly 지금 = () => Date.now()) {}

  async 쓰기(열쇠: string, 바이트: Buffer, 갈래?: string) {
    this.칸.set(열쇠, { 바이트: Buffer.from(바이트), ...(갈래 ? { 갈래 } : {}), 때: this.지금() });
  }
  async 목록(접두: string) {
    return [...this.칸.entries()].filter(([k]) => k.startsWith(접두)).map(([열쇠, v]) => ({ 열쇠, 때: v.때 }));
  }
  async 읽기(열쇠: string) {
    return this.칸.get(열쇠)?.바이트;
  }
  async 지우기(열쇠들: string[]) {
    for (const k of 열쇠들) this.칸.delete(k);
  }
  async 올릴주소(열쇠: string, 한도: number, 만료: number) {
    return this.주소(열쇠, 'put', 만료, { max: String(한도) });
  }

  private 주소(열쇠: string, 일: 'get' | 'put', 만료: number, 덧: Record<string, string>): string {
    const q = new URLSearchParams({ op: 일, until: String(만료), ...덧 });
    q.set('sig', this.서명(열쇠, q));
    return `${this.밑주소}/files/${열쇠}?${q.toString()}`;
  }

  private 서명(열쇠: string, q: URLSearchParams): string {
    const 글 = [열쇠, q.get('op'), q.get('until'), q.get('max') ?? '', q.get('name') ?? ''].join('\n');
    return crypto.createHmac('sha256', this.비밀).update(글).digest('base64url');
  }

  /** `/files/…` 요청이 우리가 서명한 것인가. 맞으면 일과 한도·이름을 준다 */
  서명맞나(열쇠: string, q: URLSearchParams, 지금 = Date.now()):
    { 일: 'get' | 'put'; 한도?: number; 이름?: string } | undefined {
    const sig = q.get('sig');
    const 일 = q.get('op');
    const until = Number(q.get('until'));
    if (!sig || (일 !== 'get' && 일 !== 'put') || !Number.isFinite(until) || until < 지금) return undefined;
    const 바른 = this.서명(열쇠, q);
    const a = Buffer.from(sig), b = Buffer.from(바른);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return undefined;
    return {
      일,
      ...(q.get('max') ? { 한도: Number(q.get('max')) } : {}),
      ...(q.get('name') ? { 이름: q.get('name')! } : {}),
    };
  }
}

// ── Vercel Blob ───────────────────────────────────────────────────────────

/** 모든 블롭의 수명 (일). Blob 의 ttlDays 는 1 부터다 */
export const 블롭수명일 = 1;

/**
 * Vercel Blob(비공개 저장소). 연결은 Vercel 이 넣어 주는 환경 변수(`BLOB_READ_WRITE_TOKEN` 또는 OIDC)로 한다.
 * `@vercel/blob` 은 웹 판에서만 부른다 — 시험·로컬은 안 읽는다(필요할 때 불러온다).
 */
export class 블롭보관소 implements 보관소 {
  private 모듈?: Promise<typeof import('@vercel/blob')>;
  private blob() {
    this.모듈 ??= import('@vercel/blob');
    return this.모듈;
  }

  async 쓰기(열쇠: string, 바이트: Buffer, 갈래?: string) {
    const { put } = await this.blob();
    await put(열쇠, 바이트, {
      access: 'private', addRandomSuffix: false, allowOverwrite: true, ttlDays: 블롭수명일,
      ...(갈래 ? { contentType: 갈래 } : {}),
    });
  }

  async 읽기(열쇠: string) {
    const { get } = await this.blob();
    const r = await get(열쇠, { access: 'private', useCache: false } as never);
    if (!r) return undefined;
    const 몸 = (r as { stream?: ReadableStream<Uint8Array> }).stream;
    if (!몸) return undefined;
    return Buffer.from(await new Response(몸).arrayBuffer());
  }

  async 지우기(열쇠들: string[]) {
    if (!열쇠들.length) return;
    const { del } = await this.blob();
    await del(열쇠들);
  }

  async 목록(접두: string) {
    const { list } = await this.blob();
    const 나온: { 열쇠: string; 때: number }[] = [];
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: 접두, limit: 1000, ...(cursor ? { cursor } : {}) });
      for (const b of r.blobs) 나온.push({ 열쇠: b.pathname, 때: new Date(b.uploadedAt).getTime() });
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return 나온;
  }

  async 올릴주소(열쇠: string, 한도: number, 만료: number) {
    const { issueSignedToken, presignUrl } = await this.blob();
    const 패 = await issueSignedToken({ pathname: 열쇠, operations: ['put'], validUntil: 만료, maximumSizeInBytes: 한도 });
    const { presignedUrl } = await presignUrl(패, {
      operation: 'put', pathname: 열쇠, access: 'private', validUntil: 만료, maximumSizeInBytes: 한도,
      addRandomSuffix: false, allowOverwrite: true, ttlDays: 블롭수명일,
    } as never);
    return presignedUrl;
  }
}
