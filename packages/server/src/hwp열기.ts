/**
 * **`.hwp` 를 열 때 무엇으로 바꿀지 고르고, 바꾼 문서를 준다.** open_document 가 부른다.
 *
 *   auto    (기본) 한글이 깔린 PC 면 한글로, 실패하거나 없으면 한글 없이
 *   hangul  한글로만. 그림·도형·글꼴까지 그대로. 없거나 실패하면 그 까닭을 준다
 *   builtin 한글 없이만. 글·표·글자 크기·굵게 (`HWP읽기` → `HWP를문서로`)
 *
 * 원본 `.hwp` 는 안 건드린다. 바꾼 문서의 「온 곳」은 원본 옆 같은 이름의 `.hwpx` 로 잡는다 —
 * path 없이 저장하면 거기로 간다 (이미 있으면 overwrite 없이는 안 덮는다).
 */
import * as path from 'node:path';
import { 문서 } from '@hwpx/doc';
import { HWP읽기, HWP오류, 겉봉말, type 겉봉종류 } from '@hwpx/container';
import { 한글로HWPX, 한글있나 } from './한글변환.js';
import { HWP를문서로 } from './hwp옮기기.js';
import { 조판 } from '@hwpx/compose';
import { 남의문서블록, type 남의종류 } from './남의문서.js';

export interface 바꿔연것 {
  ok: true;
  d: 문서;
  바꿈: { 방법: 'hangul' | 'builtin'; 알림: string[]; 저장곳: string; 초: number; 무엇?: 남의종류 };
}
type 못함 = { ok: false; 이유: string; 어떻게: string; 보안창?: true };

/** 원본 옆 같은 이름의 .hwpx. 원본 이름이 이미 .hwpx 면(속은 HWP) 겹치지 않게 이름을 바꾼다 */
export function 바꾼저장곳(원본: string): string {
  const 바탕 = path.basename(원본, path.extname(원본));
  const 곳 = path.join(path.dirname(원본), `${바탕}.hwpx`);
  return 곳.toLowerCase() === 원본.toLowerCase() ? path.join(path.dirname(원본), `${바탕} (HWPX).hwpx`) : 곳;
}

function 한글없이(원본: string, 바이트: Buffer, 저장곳: string, 앞알림: string[] = []): 바꿔연것 | 못함 {
  const 시작 = Date.now();
  try {
    const h = HWP읽기(바이트);
    const { d, 알림 } = HWP를문서로(h, 저장곳.replace(/\//g, '\\').toLowerCase());
    return {
      ok: true, d,
      바꿈: {
        방법: 'builtin', 저장곳, 초: (Date.now() - 시작) / 1000,
        알림: [...앞알림, ...(h.배포용 ? ['배포용 문서다 — 읽을 수 있게만 풀었다'] : []), ...알림],
      },
    };
  } catch (e) {
    if (e instanceof HWP오류) return { ok: false, 이유: `${path.basename(원본)}: ${e.message}`, 어떻게: e.어떻게 };
    return { ok: false, 이유: `${path.basename(원본)} 을 한글 없이 읽다 오류: ${(e as Error).message.split('\n')[0]}`, 어떻게: '한글이 깔린 PC 에서 convert: "hangul" 로 열어 보라.' };
  }
}

async function 한글로(원본: string, 저장곳: string): Promise<바꿔연것 | 못함> {
  const r = await 한글로HWPX(원본);
  if (!r.ok) return { ok: false, 이유: r.이유, 어떻게: '', ...(r.보안창 ? { 보안창: true as const } : {}) };
  try {
    const d = 문서.열기(r.바이트);
    return {
      ok: true, d,
      바꿈: { 방법: 'hangul', 저장곳, 초: r.초, 알림: r.쪽수 !== undefined ? [`한글이 센 쪽 수: ${r.쪽수}`] : [] },
    };
  } catch (e) {
    return { ok: false, 이유: `한글이 만든 HWPX 를 못 열었다: ${(e as Error).message.split('\n')[0]}`, 어떻게: '' };
  }
}

export async function HWP바꿔열기(
  원본: string,
  바이트: Buffer,
  종류: 겉봉종류,
  방식: 'auto' | 'hangul' | 'builtin',
): Promise<바꿔연것 | 못함> {
  const 저장곳 = 바꾼저장곳(원본);
  const 겉봉 = 겉봉말(종류);
  const 이름 = path.basename(원본);

  // 내려받다 실패한 웹 쪽은 누구도 못 연다
  if (종류 === 'html') return { ok: false, 이유: `${이름}: ${겉봉!.이유}`, 어떻게: 겉봉!.어떻게 };

  if (방식 === 'builtin') {
    if (종류 !== 'hwp5') {
      return {
        ok: false, 이유: `${이름}: ${겉봉!.이유}`,
        어떻게: 한글있나() ? `한글 없이는 HWP 5.0 만 읽는다. convert: "hangul" 로 한글에게 맡겨 보라.` : 겉봉!.어떻게,
      };
    }
    return 한글없이(원본, 바이트, 저장곳);
  }

  if (방식 === 'hangul') {
    if (!한글있나()) {
      return {
        ok: false, 이유: '이 PC 에는 한글(자동화 개체)이 없다',
        어떻게: 종류 === 'hwp5' ? 'convert: "builtin" 으로 한글 없이 글·표를 읽을 수 있다.' : (겉봉?.어떻게 ?? ''),
      };
    }
    const r = await 한글로(원본, 저장곳);
    if (r.ok) return r;
    // 보안 창이면 다시 해 보면 될 수 있다 — 뜨는 때가 일정하지 않다 (2026-11-26)
    const 다시 = r.보안창 ? '잠시 뒤 다시 해 보라 (창이 뜨는 때가 일정하지 않고, 창 단추는 이 도구가 누르지 않는다). ' : '';
    return {
      ok: false, 이유: `${이름}: ${r.이유}`,
      어떻게: 다시 + (종류 === 'hwp5' ? 'convert: "builtin" 으로 한글 없이 글·표를 읽을 수는 있다.' : (겉봉?.어떻게 ?? '한글에서 직접 열어 보라.')),
    };
  }

  // auto
  if (한글있나()) {
    const r = await 한글로(원본, 저장곳);
    if (r.ok) return r;
    if (종류 === 'hwp5') return 한글없이(원본, 바이트, 저장곳, [`한글로 못 바꿔 한글 없이 읽었다 (${r.이유})`]);
    return { ok: false, 이유: `${이름}: ${겉봉?.이유 ?? 'HWP 5.0 이 아니다'} — 한글도 못 열었다 (${r.이유})`, 어떻게: 겉봉?.어떻게 ?? '' };
  }
  if (종류 === 'hwp5') return 한글없이(원본, 바이트, 저장곳);
  return { ok: false, 이유: `${이름}: ${겉봉?.이유 ?? 'HWP 5.0 이 아니다'}`, 어떻게: 겉봉?.어떻게 ?? '' };
}

/** DOCX·XLSX·PDF 를 읽어 새 HWPX 문서로 (`남의문서.ts`). 원본은 그대로, 온 곳은 원본 옆 .hwpx */
export function 남의문서로(원본: string, 바이트: Buffer, 종류: 남의종류): 바꿔연것 | 못함 {
  const 시작 = Date.now();
  const 저장곳 = 바꾼저장곳(원본);
  try {
    const { 블록들, 알림 } = 남의문서블록(종류, 바이트);
    if (!블록들.length) return { ok: false, 이유: `${path.basename(원본)}: 옮길 글이 없다`, 어떻게: '빈 문서인지 원래 프로그램에서 열어 보라.' };
    const d = 문서.새로();
    d.ID매기기(저장곳.replace(/\//g, '\\').toLowerCase());
    const r = 조판(d, 블록들, {});
    if (!r.ok) return { ok: false, 이유: `${path.basename(원본)} 을 옮기다 막혔다: ${r.이유}`, 어떻게: r.어떻게 };
    return { ok: true, d, 바꿈: { 방법: 'builtin', 무엇: 종류, 저장곳, 초: (Date.now() - 시작) / 1000, 알림 } };
  } catch (e) {
    return { ok: false, 이유: `${path.basename(원본)}: ${(e as Error).message.split('\n')[0]}`, 어떻게: '원래 프로그램에서 열어 HWPX 나 DOCX 로 다시 저장해 보라.' };
  }
}
