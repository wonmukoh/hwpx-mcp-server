/**
 * **save_document 의 format: hwp·pdf·png — 한글로 내보내기.**
 *
 * 한글로 실제로 내는 길은 한글이 있어야 해서 `검증/한글내보내기.mjs` 가 잰다 (`자료/실측.md` 42항).
 * 여기서는 한글 없이 볼 수 있는 것을 본다: 막는 말, 읽기만 연 문서, BMP → PNG.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { inflateSync } from 'node:zlib';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 한글있나잊기 } from '../src/한글변환.js';
import { BMP를PNG로 } from '../src/쪽그림.js';

const 뿌리 = path.resolve(__dirname, '../../..');
const 표본 = path.join(뿌리, '자료', '기준파일', 'ref-text-basic.hwpx');
const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), '내보내기-'));
const 글 = (r: { content?: unknown[] }) => (r.content ?? []).map((c) => (c as { text: string }).text).join(' ');

let 옛값: string | undefined;
beforeAll(() => { 옛값 = process.env.HWPX_MCP_NO_HANGUL; process.env.HWPX_MCP_NO_HANGUL = '1'; 한글있나잊기(); });
afterAll(() => { if (옛값 === undefined) delete process.env.HWPX_MCP_NO_HANGUL; else process.env.HWPX_MCP_NO_HANGUL = 옛값; 한글있나잊기(); });

async function 열기(읽기만 = false) {
  const 방 = new 문서방();
  const o = await 도구부르기('open_document', { path: 표본, read_only: 읽기만 }, 방);
  return { 방, doc_id: o.structuredContent!['doc_id'] as string };
}

describe('save_document format — 막는 말', () => {
  it('한글이 없으면 hwp·pdf·png 를 못 낸다고, HWPX 로 저장하라고 말한다', async () => {
    const { 방, doc_id } = await 열기();
    const d = 임시();
    for (const f of ['hwp', 'pdf', 'png'] as const) {
      const r = await 도구부르기('save_document', { doc_id, path: path.join(d, `x.${f}`), format: f }, 방);
      expect(r.isError).toBe(true);
      expect(글(r)).toMatch(/한글/);
      expect(fs.existsSync(path.join(d, `x.${f}`))).toBe(false);
    }
  });

  it('형식과 이름 끝이 다르면 거절한다', async () => {
    const { 방, doc_id } = await 열기();
    const r = await 도구부르기('save_document', { doc_id, path: path.join(임시(), 'x.hwp'), format: 'pdf' }, 방);
    expect(r.isError).toBe(true);
    expect(글(r)).toMatch(/\.pdf/);
  });

  it('내보내기는 path 가 있어야 한다', async () => {
    const { 방, doc_id } = await 열기();
    const r = await 도구부르기('save_document', { doc_id, format: 'pdf' }, 방);
    expect(r.isError).toBe(true);
    expect(글(r)).toMatch(/path/);
  });

  it('format 없이 .hwp 이름을 주면 format 을 쓰라고 일러 준다', async () => {
    const { 방, doc_id } = await 열기();
    const r = await 도구부르기('save_document', { doc_id, path: path.join(임시(), 'x.hwp') }, 방);
    expect(r.isError).toBe(true);
    expect(글(r)).toMatch(/format: "hwp"/);
  });

  it('읽기만 연 문서도 내보내기는 막지 않는다 (읽기만이라 막는 말이 아니라 한글 없음에서 멈춘다)', async () => {
    const { 방, doc_id } = await 열기(true);
    const r = await 도구부르기('save_document', { doc_id, path: path.join(임시(), 'x.pdf'), format: 'pdf' }, 방);
    expect(r.isError).toBe(true);
    expect(글(r)).not.toMatch(/읽기만/);
    expect(글(r)).toMatch(/한글/);
  });

  it('format: "hwpx" 는 전과 같이 저장한다', async () => {
    const { 방, doc_id } = await 열기();
    const 곳 = path.join(임시(), 'x.hwpx');
    const r = await 도구부르기('save_document', { doc_id, path: 곳, format: 'hwpx' }, 방);
    expect(r.isError, 글(r)).toBeFalsy();
    expect(fs.existsSync(곳)).toBe(true);
  });
});

/** PNG 를 풀어 너비·높이·RGB 줄들을 돌려준다 (거르개 0 만 — 우리가 쓰는 것) */
function PNG풀기(png: Buffer) {
  expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  let o = 8; let 너비 = 0, 높이 = 0; const 자료: Buffer[] = [];
  while (o < png.length) {
    const 길이 = png.readUInt32BE(o); const 종류 = png.toString('latin1', o + 4, o + 8);
    const 몸 = png.subarray(o + 8, o + 8 + 길이);
    if (종류 === 'IHDR') { 너비 = 몸.readUInt32BE(0); 높이 = 몸.readUInt32BE(4); expect([몸[8], 몸[9]]).toEqual([8, 2]); }
    if (종류 === 'IDAT') 자료.push(몸);
    o += 12 + 길이;
  }
  const 날 = inflateSync(Buffer.concat(자료));
  const 점 = (x: number, y: number) => [...날.subarray(y * (너비 * 3 + 1) + 1 + x * 3, y * (너비 * 3 + 1) + 4 + x * 3)];
  return { 너비, 높이, 점 };
}

/** 3×2 BMP. 위 줄: 빨강·초록·파랑, 아래 줄: 흰·검정·회색 */
function BMP만들기(비트: 24 | 32, 위부터: boolean): Buffer {
  const 너비 = 3, 높이 = 2, 낱 = 비트 / 8;
  const 줄 = Math.ceil((너비 * 낱) / 4) * 4;
  const b = Buffer.alloc(54 + 줄 * 높이);
  b.write('BM', 0, 'latin1'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(너비, 18); b.writeInt32LE(위부터 ? -높이 : 높이, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(비트, 28);
  const 색 = [[[255, 0, 0], [0, 255, 0], [0, 0, 255]], [[255, 255, 255], [0, 0, 0], [128, 128, 128]]];
  for (let y = 0; y < 높이; y++) {
    const 원줄 = 위부터 ? y : 높이 - 1 - y;
    for (let x = 0; x < 너비; x++) {
      const [r, g, bl] = 색[y]![x]!; const s = 54 + 원줄 * 줄 + x * 낱;
      b[s] = bl!; b[s + 1] = g!; b[s + 2] = r!;
    }
  }
  return b;
}

describe('쪽 그림 — BMP 를 PNG 로', () => {
  for (const [비트, 위부터] of [[24, false], [32, true]] as const) {
    it(`${비트}비트 ${위부터 ? '위부터' : '아래부터'} BMP 의 점이 그대로 간다`, () => {
      const p = PNG풀기(BMP를PNG로(BMP만들기(비트, 위부터)));
      expect([p.너비, p.높이]).toEqual([3, 2]);
      expect(p.점(0, 0)).toEqual([255, 0, 0]);
      expect(p.점(2, 0)).toEqual([0, 0, 255]);
      expect(p.점(1, 1)).toEqual([0, 0, 0]);
      expect(p.점(2, 1)).toEqual([128, 128, 128]);
    });
  }

  it('BMP 가 아니면 던진다', () => {
    expect(() => BMP를PNG로(Buffer.alloc(100))).toThrow(/BMP/);
  });
});

describe('쪽 그림 크기가 쪽과 다르면 알린다 (2026-11-26 388×18)', () => {
  const PNG크기 = (w: number, h: number) => {
    const b = Buffer.alloc(33);
    b.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1');
    b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };

  it('100dpi A4(827×1169) 는 알리지 않는다 — 가로 쪽(1169×827)도', async () => {
    const { 쪽그림크기살피기 } = await import('../src/도구.js');
    const { 방, doc_id } = await 열기(true);
    const d = 방.꺼내기(doc_id)!.d;
    expect(쪽그림크기살피기([PNG크기(827, 1169), PNG크기(1169, 827)], d)).toEqual([]);
  });

  it('**388×18 은 알린다** — 몇 쪽인지, 기대한 크기와 함께', async () => {
    const { 쪽그림크기살피기 } = await import('../src/도구.js');
    const { 방, doc_id } = await 열기(true);
    const d = 방.꺼내기(doc_id)!.d;
    const 알림 = 쪽그림크기살피기([PNG크기(827, 1169), PNG크기(388, 18)], d);
    expect(알림.length).toBe(1);
    expect(알림[0]).toMatch(/^2쪽 그림이 388×18 화소다/);
    expect(알림[0]).toMatch(/827×1169/);
  });
});
