/**
 * **HWP 5.0(이진) 문서를 한글 없이 읽는다 — 글과 표의 짜임까지.**
 *
 * 한글이 없는 PC 에서도 `.hwp` 를 읽으려고 짰다. 한글이 있으면 한글로 바꾸는 쪽이 훨씬 충실하다
 * (서버의 `한글변환`). 여기서는 **읽을 거리**를 건진다:
 *
 *   - 문단 글 (탭·줄바꿈 포함), 글자 크기·굵게·기울임, 문단 정렬
 *   - 표 (칸 합침, 칸 너비, 칸 안의 문단·표)
 *   - 글상자 안 글, 머리말·꼬리말, 각주·미주 글
 *   - 쪽 크기와 여백
 *
 * 그림·도형 모양·글꼴·문단 여백·개요 번호는 안 옮긴다. 무엇을 빠뜨렸는지는 `빠진것` 에 센다.
 *
 * 규격: 한글과컴퓨터 「한글 문서 파일 형식 5.0」 (공개 문서). 레코드 꼬리표 번호는 거기를 따랐다.
 */
import { inflateRawSync } from 'node:zlib';
import { createDecipheriv } from 'node:crypto';
import { CFB열기, CFB인가, CFB오류 } from './cfb.js';

// ── 레코드 꼬리표 (HWPTAG_BEGIN = 0x10) ──────────────────────────────────
const 꼬리표 = {
  그림자료: 0x10 + 2, // BIN_DATA
  테두리배경: 0x10 + 4, // BORDER_FILL
  글자모양: 0x10 + 5, // CHAR_SHAPE
  문단모양: 0x10 + 9, // PARA_SHAPE
  배포용자료: 0x10 + 12, // DISTRIBUTE_DOC_DATA
  문단머리: 0x10 + 50, // PARA_HEADER
  문단글: 0x10 + 51, // PARA_TEXT
  문단글자모양: 0x10 + 52, // PARA_CHAR_SHAPE
  개체머리: 0x10 + 55, // CTRL_HEADER
  목록머리: 0x10 + 56, // LIST_HEADER
  쪽정의: 0x10 + 57, // PAGE_DEF
  표: 0x10 + 61, // TABLE
  그림: 0x10 + 69, // SHAPE_COMPONENT_PICTURE
  OLE: 0x10 + 68, // SHAPE_COMPONENT_OLE
  수식: 0x10 + 72, // EQEDIT
} as const;

export class HWP오류 extends Error {
  constructor(message: string, readonly 어떻게: string) { super(message); }
}

export interface HWP런 {
  글: string;
  /** pt */
  크기?: number;
  굵게?: boolean;
  기울임?: boolean;
  밑줄?: boolean;
  /** #RRGGBB, 검정이면 안 둔다 */
  색?: string;
}

/**
 * 문단 여백 — **HWPUNIT 그대로** (100 = 1pt). HWP 5.0 이진은 한글 API 가 말하는 값(실제 길이)을 적는다.
 * HWPX 의 `hp:case` 는 이것의 반이다 (`자료/실측.md` 1항, s1 표본으로 2026-11-13 견줘 봄).
 */
export interface HWP문단여백 {
  왼: number;
  오른: number;
  /** 첫 줄. 음수면 내어쓰기 */
  들여: number;
  위: number;
  아래: number;
  /** 줄 간격 % — 백분율 줄 간격일 때만 */
  줄간격?: number;
}

export interface HWP문단 {
  종류: '문단';
  런들: HWP런[];
  정렬?: 'left' | 'center' | 'right' | 'justify';
  여백?: HWP문단여백;
  /** 이 문단 자리에 든 그림 하나 (0.16.0). 있으면 런들은 빈 글 하나다 — 그림을 모르는 쪽은 빈 문단으로 본다 */
  그림?: HWP그림;
}

/** BinData 에서 꺼낸 그림 */
export interface HWP그림 {
  바이트: Buffer;
  /** 소문자, 점 없이 (png·jpg·bmp·gif·wmf …) */
  확장자: string;
  /** 개체의 너비·높이 (HWPUNIT). 모르면 0 */
  너비: number;
  높이: number;
}

/** 테두리 선 하나. 종류 0 은 선 없음 */
export interface HWP선 { 없음: boolean; 굵기mm: number; 색: string }

export interface HWP테두리 {
  /** 왼·오른·위·아래 */
  선들: [HWP선, HWP선, HWP선, HWP선];
  /** 면 색 #RRGGBB. 없으면 안 칠한다 */
  배경?: string;
}

export interface HWP칸 {
  줄: number;
  칸: number;
  줄합: number;
  칸합: number;
  /** HWPUNIT (1/7200 인치) */
  너비: number;
  /** HWPUNIT */
  높이: number;
  /** 칸 안 여백 왼·오른·위·아래 (HWPUNIT) */
  안여백: [number, number, number, number];
  요소들: HWP요소[];
  테두리?: HWP테두리;
}

export interface HWP표 {
  종류: '표';
  줄수: number;
  칸수: number;
  칸들: HWP칸[];
}

export type HWP요소 = HWP문단 | HWP표;

export interface HWP쪽 {
  /** 모두 HWPUNIT */
  너비: number; 높이: number;
  왼: number; 오른: number; 위: number; 아래: number;
  머리: number; 꼬리: number;
  /** 한글의 「가로」 용지 방향 */
  가로: boolean;
}

export interface HWP구역 {
  쪽?: HWP쪽;
  요소들: HWP요소[];
}

export interface 읽은HWP {
  /** 예: 5.0.3.4 */
  판: string;
  배포용: boolean;
  구역들: HWP구역[];
  머리말들: string[];
  꼬리말들: string[];
  /** 각주·미주 글 (나온 차례) */
  주석들: string[];
  /** 못 옮긴 것과 그 수 — 그림, 수식, OLE, 도형(글 없는 것), 숨은 설명 */
  빠진것: Record<string, number>;
}

/**
 * 이름이 `.hwp` 인 파일이 실제로 무엇인가. 드라이브 727편을 훑으니 9편이 HWP 5.0 이 아니었다 —
 * 8편은 문서보안(DRM)이 통째로 감싼 것, 1편은 내려받다 실패한 웹 쪽(HTML)이었다.
 */
export type 겉봉종류 = 'hwp5' | 'hwpx' | 'drm' | 'html' | 'hwp3' | 'hwpml' | '모름';

export function 겉봉보기(바이트: Uint8Array): 겉봉종류 {
  const b = Buffer.from(바이트.buffer, 바이트.byteOffset, Math.min(바이트.byteLength, 512));
  if (CFB인가(바이트)) return 'hwp5';
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4) return 'hwpx';
  const 앞 = b.toString('latin1', 0, Math.min(b.length, 256));
  if (앞.startsWith('<DOCUMENTSAFER') || /^<\w*(DRM|SAFER|FASOO|MARKANY)/i.test(앞)) return 'drm';
  if (앞.startsWith('HWP Document File V')) return 'hwp3';
  const 글앞 = 앞.replace(/^﻿|^\xEF\xBB\xBF/, '').trimStart().toLowerCase();
  if (글앞.startsWith('<!doctype html') || 글앞.startsWith('<html')) return 'html';
  if (글앞.startsWith('<?xml') && /<hwpml/i.test(앞)) return 'hwpml';
  return '모름';
}

/** 겉봉이 HWP 5.0 이 아닐 때 할 말 */
export function 겉봉말(종류: 겉봉종류): { 이유: string; 어떻게: string } | undefined {
  switch (종류) {
    case 'drm': return { 이유: '문서보안(DRM)이 걸린 파일이다 — 내용이 통째로 암호화돼 있다', 어떻게: '학교 PC 처럼 문서보안 프로그램이 깔린 곳의 한글에서만 열린다. 거기서 열어 HWPX 로 저장해 달라고 하라.' };
    case 'html': return { 이유: '이름만 .hwp 이고 실제로는 웹 쪽(HTML)이다', 어떻게: '내려받기가 실패해 오류 쪽이 저장된 것이다. 원래 자리에서 다시 내려받아라.' };
    case 'hwp3': return { 이유: 'HWP 3.0 이하의 옛 형식이다', 어떻게: '한글로 열어 HWPX 로 저장해야 한다 (한글이 깔린 PC 면 convert: "hangul").' };
    case 'hwpml': return { 이유: 'HWPML(.hml, XML) 문서다', 어떻게: '한글로 열어 HWPX 로 저장해야 한다 (한글이 깔린 PC 면 convert: "hangul").' };
    case '모름': return { 이유: 'HWP 로도 HWPX 로도 안 보이는 파일이다', 어떻게: '한글에서 열리는지 보라. 열리면 HWPX 로 저장해서 다시 열어라.' };
    default: return undefined;
  }
}

/** HWP 5.0 이진 파일인가 (CFB 이고 FileHeader 서명이 맞나) */
export function HWP인가(바이트: Uint8Array): boolean {
  if (!CFB인가(바이트)) return false;
  try {
    const 머리 = CFB열기(바이트).스트림('FileHeader');
    return !!머리 && 머리.toString('latin1', 0, 17) === 'HWP Document File';
  } catch { return false; }
}

// ── 레코드 ────────────────────────────────────────────────────────────────
interface 레코드 { 꼬리표: number; 깊이: number; 몸: Buffer; 아이들: 레코드[] }

function 레코드들(b: Buffer): 레코드[] {
  const 들: 레코드[] = [];
  let o = 0;
  while (o + 4 <= b.length) {
    const h = b.readUInt32LE(o);
    o += 4;
    let 크기 = h >>> 20;
    if (크기 === 0xfff) {
      if (o + 4 > b.length) break;
      크기 = b.readUInt32LE(o);
      o += 4;
    }
    if (o + 크기 > b.length) break; // 잘린 꼬리는 버린다
    들.push({ 꼬리표: h & 0x3ff, 깊이: (h >>> 10) & 0x3ff, 몸: b.subarray(o, o + 크기), 아이들: [] });
    o += 크기;
  }
  return 들;
}

/** 깊이로 나무를 엮는다. 자식은 저보다 깊은 레코드, 형제는 같은 깊이 */
function 나무(들: 레코드[]): 레코드[] {
  const 뿌리들: 레코드[] = [];
  const 줄: 레코드[] = [];
  for (const r of 들) {
    while (줄.length && 줄[줄.length - 1]!.깊이 >= r.깊이) 줄.pop();
    (줄.length ? 줄[줄.length - 1]!.아이들 : 뿌리들).push(r);
    줄.push(r);
  }
  return 뿌리들;
}

const 풀기 = (b: Buffer, 압축: boolean): Buffer => {
  if (!압축) return b;
  try { return inflateRawSync(b); } catch (e) {
    throw new HWP오류(`압축을 못 풀었다: ${(e as Error).message}`, '파일이 깨졌을 수 있다. 한글로 열어 다른 이름으로 저장해 보라.');
  }
};

/**
 * 배포용 문서의 본문(ViewText)을 푼다.
 * 첫 레코드(DISTRIBUTE_DOC_DATA, 256 바이트)를 MSVC rand 로 섞어 둔 열쇠로 AES-128-ECB 를 푼다.
 * 푸는 법은 공개 구현(pyhwp `distdoc`)과 같다. **편집·인쇄 막기만 푸는 것이 아니라 읽기만 한다.**
 */
function 배포용풀기(b: Buffer, 압축: boolean): Buffer {
  const h = b.readUInt32LE(0);
  const 크기 = h >>> 20;
  if ((h & 0x3ff) !== 꼬리표.배포용자료 || 크기 !== 256) {
    throw new HWP오류('배포용 문서의 열쇠 레코드가 없다', '한글로 열어 보라.');
  }
  const 자료 = Buffer.from(b.subarray(4, 4 + 256));
  let 씨 = 자료.readUInt32LE(0);
  const 난수 = () => { 씨 = (Math.imul(씨, 214013) + 2531011) >>> 0; return (씨 >>> 16) & 0x7fff; };
  for (let i = 0; i < 256;) {
    const a = 난수() & 0xff;
    const n = (난수() & 0x0f) + 1;
    for (let j = 0; j < n && i < 256; j++, i++) 자료[i]! ^= a;
  }
  const 자리 = 4 + (자료.readUInt32LE(0) & 0x0f);
  const 열쇠 = 자료.subarray(자리, 자리 + 16);
  const 몸 = b.subarray(4 + 256);
  const 맞춤 = 몸.subarray(0, 몸.length - (몸.length % 16));
  const d = createDecipheriv('aes-128-ecb', 열쇠, null);
  d.setAutoPadding(false);
  return 풀기(Buffer.concat([d.update(맞춤), d.final()]), 압축);
}

// ── 문서 정보(DocInfo) ────────────────────────────────────────────────────
interface 글자모양 { 크기: number; 굵게: boolean; 기울임: boolean; 밑줄: boolean; 색: string | undefined }

function 색(v: number): string | undefined {
  const r = v & 0xff, g = (v >>> 8) & 0xff, bl = (v >>> 16) & 0xff;
  if (r === 0 && g === 0 && bl === 0) return undefined;
  return `#${[r, g, bl].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** 테두리 굵기 번호 → mm (규격의 「테두리선 굵기」 표) */
const 굵기들 = [0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0];

function 테두리읽기(b: Buffer): HWP테두리 | undefined {
  if (b.length < 32) return undefined;
  // 속성(2) 뒤에 왼·오른·위·아래·대각선이 { 종류 u8, 굵기 u8, 색 u32 } 씩
  const 선 = (k: number): HWP선 => ({
    없음: b[2 + k * 6] === 0,
    굵기mm: 굵기들[b[3 + k * 6]!] ?? 0.12,
    색: 색(b.readUInt32LE(4 + k * 6)) ?? '#000000',
  });
  let 배경: string | undefined;
  if (b.length >= 40 && (b.readUInt32LE(32) & 1)) {
    const v = b.readUInt32LE(36);
    // 0xFFFFFFFF 는 「색 없음」. 흰 면은 칠하지 않은 것과 같게 본다
    if (v !== 0xffffffff && (v & 0xffffff) !== 0xffffff) 배경 = 색(v) ?? '#000000';
  }
  return { 선들: [선(0), 선(1), 선(2), 선(3)], ...(배경 ? { 배경 } : {}) };
}

function 문서정보(b: Buffer) {
  const 글자들: 글자모양[] = [];
  const 정렬들: (HWP문단['정렬'])[] = [];
  const 여백들: (HWP문단여백 | undefined)[] = [];
  /** 1 부터 센다 — 칸이 가리키는 번호가 1 부터다 */
  const 테두리들: (HWP테두리 | undefined)[] = [undefined];
  /** 그림 자료 차례(1부터) → BinData 스트림 이름·압축 — 그림 개체가 이 차례로 가리킨다 */
  const 그림자료들: ({ 이름: string; 확장자: string; 압축: 0 | 1 | 2 } | undefined)[] = [undefined];
  for (const r of 레코드들(b)) {
    if (r.꼬리표 === 꼬리표.그림자료) {
      const 속성 = r.몸.length >= 2 ? r.몸.readUInt16LE(0) : 0;
      // 0 연결(바깥 파일) · 1 품음(BinData 스트림) · 2 저장소(OLE)
      if ((속성 & 0xf) === 1 && r.몸.length >= 6) {
        const id = r.몸.readUInt16LE(2);
        const 길이 = r.몸.readUInt16LE(4);
        // 스트림 이름은 적힌 대로의 대소문자다 (`BIN0001.PNG`)
        const 적힌 = r.몸.subarray(6, 6 + 길이 * 2).toString('utf16le');
        그림자료들.push({ 이름: `BinData/BIN${id.toString(16).toUpperCase().padStart(4, '0')}.${적힌}`, 확장자: 적힌.toLowerCase(), 압축: ((속성 >>> 4) & 3) as 0 | 1 | 2 });
      } else 그림자료들.push(undefined);
    } else if (r.꼬리표 === 꼬리표.테두리배경) {
      테두리들.push(테두리읽기(r.몸));
    } else if (r.꼬리표 === 꼬리표.글자모양 && r.몸.length >= 56) {
      const 속성 = r.몸.readUInt32LE(46);
      글자들.push({
        크기: r.몸.readInt32LE(42) / 100,
        기울임: (속성 & 1) !== 0,
        굵게: (속성 & 2) !== 0,
        밑줄: ((속성 >>> 2) & 3) === 1,
        색: 색(r.몸.readUInt32LE(52)),
      });
    } else if (r.꼬리표 === 꼬리표.문단모양 && r.몸.length >= 4) {
      const 속성 = r.몸.readUInt32LE(0);
      const 정렬 = (속성 >>> 2) & 7;
      정렬들.push(정렬 === 1 ? 'left' : 정렬 === 2 ? 'right' : 정렬 === 3 ? 'center' : 'justify');
      if (r.몸.length >= 28) {
        const m = r.몸;
        // 줄 간격: 5.0.2.5 부터는 54 바이트 끝(속성3 의 0~4 비트 + u32), 그 전은 24 의 옛 자리(속성1 0~1 비트)
        const 새것 = m.length >= 54;
        const 줄종류 = 새것 ? m.readUInt32LE(46) & 0x1f : 속성 & 3;
        const 줄값 = 새것 ? m.readUInt32LE(50) : m.readInt32LE(24);
        여백들.push({
          왼: m.readInt32LE(4), 오른: m.readInt32LE(8), 들여: m.readInt32LE(12),
          위: m.readInt32LE(16), 아래: m.readInt32LE(20),
          ...(줄종류 === 0 && 줄값 > 0 && 줄값 <= 1000 ? { 줄간격: 줄값 } : {}),
        });
      } else 여백들.push(undefined);
    }
  }
  return { 글자들, 정렬들, 여백들, 테두리들, 그림자료들 };
}

// ── 본문 ──────────────────────────────────────────────────────────────────
const 같은꼴 = (a: Omit<HWP런, '글'>, b: Omit<HWP런, '글'>) =>
  a.크기 === b.크기 && !!a.굵게 === !!b.굵게 && !!a.기울임 === !!b.기울임 && !!a.밑줄 === !!b.밑줄 && a.색 === b.색;

/** 글 안 제어 글자 — 한 글자짜리(char)와 여덟 글자짜리(inline·extended) */
const 한글자제어 = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);
const 확장제어 = new Set([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23]);

const 아이디 = (r: 레코드) => (r.몸.length >= 4
  ? String.fromCharCode(r.몸[3]!, r.몸[2]!, r.몸[1]!, r.몸[0]!)
  : '');

class 본문읽기 {
  readonly 머리말들: string[] = [];
  readonly 꼬리말들: string[] = [];
  readonly 주석들: string[] = [];
  readonly 빠진것: Record<string, number> = {};
  쪽: HWP쪽 | undefined;

  constructor(
    private readonly 정보: ReturnType<typeof 문서정보>,
    /** 그림 자료 차례로 그 바이트를 꺼낸다 (없으면 undefined) */
    private readonly 그림꺼내기: (차례: number) => { 바이트: Buffer; 확장자: string } | undefined = () => undefined,
  ) {}

  private 셈(무엇: string, n = 1) { this.빠진것[무엇] = (this.빠진것[무엇] ?? 0) + n; }

  /** 형제 레코드들 가운데 문단들을 요소로 */
  문단들(형제: 레코드[]): HWP요소[] {
    return 형제.filter((r) => r.꼬리표 === 꼬리표.문단머리).flatMap((p) => this.문단(p));
  }

  /** 목록 머리(LIST_HEADER) 뒤에 오는 문단들을 묶음마다 */
  private 목록들(형제: 레코드[]): { 머리: 레코드; 문단들: 레코드[] }[] {
    const 묶음: { 머리: 레코드; 문단들: 레코드[] }[] = [];
    for (const r of 형제) {
      if (r.꼬리표 === 꼬리표.목록머리) 묶음.push({ 머리: r, 문단들: [] });
      else if (r.꼬리표 === 꼬리표.문단머리 && 묶음.length) 묶음[묶음.length - 1]!.문단들.push(r);
    }
    return 묶음;
  }

  private 날글(요소들: HWP요소[]): string {
    return 요소들.map((e) => (e.종류 === '문단'
      ? e.런들.map((x) => x.글).join('')
      : 표날글(e))).join('\n');
  }

  문단(p: 레코드): HWP요소[] {
    const 문단모양 = p.몸.length >= 10 ? p.몸.readUInt16LE(8) : 0;
    const 정렬 = this.정보.정렬들[문단모양];
    const 여백 = this.정보.여백들[문단모양];
    const 글r = p.아이들.find((r) => r.꼬리표 === 꼬리표.문단글);
    const 모양r = p.아이들.find((r) => r.꼬리표 === 꼬리표.문단글자모양);
    const 개체들 = p.아이들.filter((r) => r.꼬리표 === 꼬리표.개체머리);

    // 글자 자리 → 글자 모양 번호
    const 바뀜: [number, number][] = [];
    if (모양r) for (let o = 0; o + 8 <= 모양r.몸.length; o += 8) 바뀜.push([모양r.몸.readUInt32LE(o), 모양r.몸.readUInt32LE(o + 4)]);
    const 모양at = (i: number) => {
      let id = 바뀜[0]?.[1] ?? 0;
      for (const [자리, m] of 바뀜) { if (자리 <= i) id = m; else break; }
      return id;
    };

    const 나온것: HWP요소[] = [];
    let 런들: HWP런[] = [];
    const 붙이기 = (글: string, i: number) => {
      const m = this.정보.글자들[모양at(i)];
      const 꼴 = m ? {
        ...(m.크기 > 0 ? { 크기: m.크기 } : {}),
        ...(m.굵게 ? { 굵게: true } : {}),
        ...(m.기울임 ? { 기울임: true } : {}),
        ...(m.밑줄 ? { 밑줄: true } : {}),
        ...(m.색 ? { 색: m.색 } : {}),
      } : {};
      const 끝런 = 런들[런들.length - 1];
      if (끝런 && 같은꼴(끝런, 꼴)) 끝런.글 += 글;
      else 런들.push({ 글, ...꼴 });
    };
    const 문단내기 = (끝까지: boolean) => {
      const 글있나 = 런들.some((x) => x.글.length > 0);
      if (글있나 || 끝까지) {
        if (!런들.length) {
          // 빈 문단도 글자 크기는 줄 높이를 정한다
          const m = this.정보.글자들[모양at(0)];
          런들.push({ 글: '', ...(m && m.크기 > 0 ? { 크기: m.크기 } : {}) });
        }
        나온것.push({ 종류: '문단', 런들, ...(정렬 ? { 정렬 } : {}), ...(여백 ? { 여백 } : {}) });
      }
      런들 = [];
    };

    let 개체차례 = 0;
    let 개체만 = false;
    if (글r) {
      const b = 글r.몸;
      const n = Math.floor(b.length / 2);
      for (let i = 0; i < n;) {
        const c = b.readUInt16LE(i * 2);
        if (c >= 32) { 붙이기(String.fromCharCode(c), i); i++; continue; }
        if (한글자제어.has(c)) {
          // 10 줄바꿈, 24 하이픈, 30 묶음 빈칸, 31 고정폭 빈칸. 13 은 문단 끝
          const 글 = c === 10 ? '\n' : c === 24 ? '-' : c === 30 || c === 31 ? ' ' : '';
          if (글) 붙이기(글, i);
          i++;
          continue;
        }
        if (c === 9) { 붙이기('\t', i); i += 8; continue; }
        if (확장제어.has(c)) {
          const 개체 = 개체들[개체차례++];
          if (개체) {
            const 끼울것 = this.개체(개체);
            if (끼울것.length) {
              문단내기(false);
              나온것.push(...끼울것);
              개체만 = true;
            }
          }
          i += 8;
          continue;
        }
        i += 8; // 나머지 inline 제어 (필드 끝 따위)
      }
    }
    // 개체 뒤에 글이 없으면 빈 문단을 또 만들지 않는다 (표만 든 문단)
    if (런들.some((x) => x.글.length > 0) || !개체만) 문단내기(true);
    // 글에 자리가 안 잡힌 개체 (드물다) — 뒤에 붙인다
    for (const 남은 of 개체들.slice(개체차례)) 나온것.push(...this.개체(남은));
    return 나온것;
  }

  /** 개체 하나를 요소로. 본문에 안 들어가는 것(머리말·각주…)은 따로 모으고 빈 배열 */
  개체(c: 레코드): HWP요소[] {
    const id = 아이디(c);
    switch (id) {
      case 'tbl ': return [this.표(c)];
      case 'secd': {
        const 쪽r = c.아이들.find((r) => r.꼬리표 === 꼬리표.쪽정의);
        if (쪽r && 쪽r.몸.length >= 40 && !this.쪽) {
          const v = (k: number) => 쪽r.몸.readUInt32LE(k * 4);
          this.쪽 = { 너비: v(0), 높이: v(1), 왼: v(2), 오른: v(3), 위: v(4), 아래: v(5), 머리: v(6), 꼬리: v(7), 가로: (v(9) & 1) !== 0 };
        }
        return [];
      }
      case 'head': case 'foot': {
        const 글 = this.날글(this.목록들(c.아이들).flatMap((m) => this.문단들(m.문단들))).trim();
        if (글) (id === 'head' ? this.머리말들 : this.꼬리말들).push(글);
        return [];
      }
      case 'fn  ': case 'en  ': {
        const 글 = this.날글(this.목록들(c.아이들).flatMap((m) => this.문단들(m.문단들))).trim();
        if (글) this.주석들.push(글);
        return [];
      }
      case 'tcmt': this.셈('숨은 설명'); return [];
      case 'eqed': this.셈('수식'); return [];
      case 'gso ': return this.그리기(c);
      default: return [];
    }
  }

  /** 그리기 개체 — 글상자 글은 건지고, 그림은 꺼내고(0.16.0), 못 꺼낸 그림·도형은 센다 */
  private 그리기(c: 레코드): HWP요소[] {
    const 나온것: HWP요소[] = [];
    let 그림 = 0, OLE = 0;
    // 개체 공통 속성: id(4)·속성(4)·세로(4)·가로(4)·너비(4)·높이(4) — HWPUNIT
    const 너비 = c.몸.length >= 24 ? c.몸.readUInt32LE(16) : 0;
    const 높이 = c.몸.length >= 24 ? c.몸.readUInt32LE(20) : 0;
    const 걷기 = (형제: 레코드[]) => {
      for (const m of this.목록들(형제)) 나온것.push(...this.문단들(m.문단들));
      for (const r of 형제) {
        if (r.꼬리표 === 꼬리표.그림) {
          // 그림 정보: 테두리(12)·자리 사각형(32)·자르기(16)·안 여백(8) 뒤에 밝기·명암·효과(각 1) 그리고 그림 자료 차례(u16)
          const 차례 = r.몸.length >= 73 ? r.몸.readUInt16LE(71) : 0;
          const 그 = 차례 ? this.그림꺼내기(차례) : undefined;
          if (그 && /^(png|jpe?g|gif|bmp)$/.test(그.확장자)) {
            나온것.push({ 종류: '문단', 런들: [{ 글: '' }], 그림: { ...그, 너비, 높이 } });
            continue;
          }
          그림++;
        }
        if (r.꼬리표 === 꼬리표.OLE) OLE++;
        if (r.꼬리표 === 꼬리표.개체머리) 나온것.push(...this.개체(r));
        else if (r.아이들.length && r.꼬리표 !== 꼬리표.문단머리) 걷기(r.아이들);
      }
    };
    걷기(c.아이들);
    if (그림) this.셈('그림(못 꺼냄·WMF 따위)', 그림);
    if (OLE) this.셈('OLE 개체', OLE);
    if (!그림 && !OLE && !나온것.length) this.셈('도형');
    return 나온것;
  }

  private 표(c: 레코드): HWP표 {
    const t = c.아이들.find((r) => r.꼬리표 === 꼬리표.표);
    let 줄수 = t && t.몸.length >= 8 ? t.몸.readUInt16LE(4) : 0;
    let 칸수 = t && t.몸.length >= 8 ? t.몸.readUInt16LE(6) : 0;
    const 칸들: HWP칸[] = [];
    for (const m of this.목록들(c.아이들)) {
      const h = m.머리.몸;
      if (h.length < 24) continue;
      // 문단 목록 머리 8 바이트 뒤에 칸 속성: 열·줄·열합·줄합(각 u16), 너비·높이(u32)
      칸들.push({
        칸: h.readUInt16LE(8), 줄: h.readUInt16LE(10),
        칸합: Math.max(1, h.readUInt16LE(12)), 줄합: Math.max(1, h.readUInt16LE(14)),
        너비: h.readUInt32LE(16),
        높이: h.readUInt32LE(20),
        안여백: h.length >= 32
          ? [h.readUInt16LE(24), h.readUInt16LE(26), h.readUInt16LE(28), h.readUInt16LE(30)]
          : [141, 141, 141, 141],
        요소들: this.문단들(m.문단들),
        ...(h.length >= 34 && this.정보.테두리들[h.readUInt16LE(32)]
          ? { 테두리: this.정보.테두리들[h.readUInt16LE(32)]! } : {}),
      });
    }
    for (const k of 칸들) { 줄수 = Math.max(줄수, k.줄 + k.줄합); 칸수 = Math.max(칸수, k.칸 + k.칸합); }
    return { 종류: '표', 줄수, 칸수, 칸들 };
  }
}

/** 표 안 글을 줄은 줄바꿈, 칸은 ` | ` 로 — 칸 안 표를 평평하게 펼 때 */
export function 표날글(t: HWP표): string {
  const 줄들: string[] = [];
  for (let r = 0; r < t.줄수; r++) {
    const 칸글 = t.칸들.filter((k) => k.줄 === r).sort((a, b) => a.칸 - b.칸)
      .map((k) => k.요소들.map((e) => (e.종류 === '문단' ? e.런들.map((x) => x.글).join('') : 표날글(e))).join(' ').trim());
    if (칸글.some((x) => x)) 줄들.push(칸글.join(' | '));
  }
  return 줄들.join('\n');
}

/**
 * `.hwp` 바이트를 읽는다. 못 읽으면 `HWP오류` (무엇이 왜, 어떻게 할지).
 */
export function HWP읽기(바이트: Uint8Array): 읽은HWP {
  const 종류 = 겉봉보기(바이트);
  const 말 = 겉봉말(종류);
  if (종류 === 'hwpx') throw new HWP오류('이름만 .hwp 이고 실제로는 HWPX(zip)다', 'HWPX 로 그대로 열면 된다.');
  if (말) throw new HWP오류(말.이유, 말.어떻게);
  let cfb;
  try { cfb = CFB열기(바이트); } catch (e) {
    if (e instanceof CFB오류) throw new HWP오류(`HWP 겉봉(복합 문서)을 못 읽었다: ${e.message}`, '파일이 깨졌거나 HWP 가 아니다.');
    throw e;
  }
  const 머리 = cfb.스트림('FileHeader');
  if (!머리 || 머리.length < 40 || 머리.toString('latin1', 0, 17) !== 'HWP Document File') {
    throw new HWP오류('HWP 5.0 문서가 아니다', 'HWP 3.0 이하의 옛 파일이거나 다른 프로그램의 복합 문서(.doc 따위)다. 한글로 열어 HWPX 로 저장하라.');
  }
  const 판값 = 머리.readUInt32LE(32);
  const 판 = [판값 >>> 24, (판값 >>> 16) & 0xff, (판값 >>> 8) & 0xff, 판값 & 0xff].join('.');
  const 속성 = 머리.readUInt32LE(36);
  const 압축 = (속성 & 1) !== 0;
  if (속성 & 2) throw new HWP오류('암호가 걸린 문서다', '한글에서 암호를 풀고 저장한 뒤 다시 열어라. 암호를 대신 풀지는 않는다.');
  if (속성 & 0x10) throw new HWP오류('DRM 이 걸린 문서다', '보안 프로그램이 잠근 파일은 한글에서만 열린다.');
  const 배포용 = (속성 & 4) !== 0;

  const 정보바이트 = cfb.스트림('DocInfo');
  if (!정보바이트) throw new HWP오류('DocInfo 스트림이 없다', '파일이 깨졌다.');
  const 정보 = 문서정보(풀기(정보바이트, 압축));
  const 읽개 = new 본문읽기(정보, (차례) => {
    const 자료 = 정보.그림자료들[차례];
    const s = 자료 ? cfb.스트림(자료.이름) : undefined;
    if (!자료 || !s) return undefined;
    // 압축 0 은 문서 설정을 따른다, 1 압축, 2 안 압축. 풀다 실패하면 날것 그대로
    const 눌림 = 자료.압축 === 1 || (자료.압축 === 0 && 압축);
    try { return { 바이트: 눌림 ? 풀기(s, true) : s, 확장자: 자료.확장자 }; } catch { return { 바이트: s, 확장자: 자료.확장자 }; }
  });

  const 구역들: HWP구역[] = [];
  const 폴더 = 배포용 ? 'ViewText' : 'BodyText';
  for (let i = 0; ; i++) {
    const s = cfb.스트림(`${폴더}/Section${i}`);
    if (!s) break;
    const 몸 = 배포용 ? 배포용풀기(s, 압축) : 풀기(s, 압축);
    읽개.쪽 = undefined;
    const 뿌리들 = 나무(레코드들(몸));
    const 요소들 = 읽개.문단들(뿌리들);
    구역들.push({ ...(읽개.쪽 ? { 쪽: 읽개.쪽 } : {}), 요소들 });
  }
  if (구역들.length === 0) throw new HWP오류(`본문(${폴더}/Section0)이 없다`, '파일이 깨졌다.');

  return {
    판, 배포용, 구역들,
    머리말들: 읽개.머리말들, 꼬리말들: 읽개.꼬리말들, 주석들: 읽개.주석들,
    빠진것: 읽개.빠진것,
  };
}

/** 문서 전체의 날 글 — 시험·대조용 */
export function HWP날글(h: 읽은HWP): string {
  const 요소글 = (e: HWP요소): string => (e.종류 === '문단' ? e.런들.map((x) => x.글).join('') : 표날글(e));
  return h.구역들.flatMap((s) => s.요소들.map(요소글)).join('\n');
}
