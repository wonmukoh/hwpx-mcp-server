/**
 * **.hwp(HWP 5.0 이진)를 열면 HWPX 로 바꿔서 연다.**
 *
 * 표본은 `자료/기준파일/hwp5/*.hwp` — 같은 이름의 `기준파일/*.hwpx` 를 한글 2024 가 HWP 로 다시 저장한 것이다
 * (2026-11-13). 그래서 **원본 HWPX 를 우리가 읽은 글**이 정답지다. 이 시험은 한글 없이 돈다
 * (한글로 바꾸는 길은 `HWPX_MCP_NO_HANGUL=1` 로 끄고, 한글 쪽은 `자료/실측.md` 에 잰 것을 적었다).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HWP읽기, HWP날글, 겉봉보기, readZip } from '@hwpx/container';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 한글있나잊기 } from '../src/한글변환.js';

const 뿌리 = path.resolve(__dirname, '../../..');
const 기준 = path.join(뿌리, '자료', '기준파일');
const 표본들 = fs.readdirSync(path.join(기준, 'hwp5')).filter((f) => f.endsWith('.hwp')).map((f) => f.slice(0, -4));
const 납작 = (s: string) => s.replace(/\s+/g, '');
const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hwp열기-'));

let 옛값: string | undefined;
beforeAll(() => { 옛값 = process.env.HWPX_MCP_NO_HANGUL; process.env.HWPX_MCP_NO_HANGUL = '1'; 한글있나잊기(); });
afterAll(() => { if (옛값 === undefined) delete process.env.HWPX_MCP_NO_HANGUL; else process.env.HWPX_MCP_NO_HANGUL = 옛값; 한글있나잊기(); });

async function 글(방: 문서방, 파일: string, 덧: Record<string, unknown> = {}) {
  const o = await 도구부르기('open_document', { path: 파일, read_only: true, ...덧 }, 방);
  expect(o.isError, o.content?.[0]?.text).toBeFalsy();
  const c = await 도구부르기('get_content', { doc_id: o.structuredContent!['doc_id'] }, 방);
  // 각주·미주 글은 notes 로 따로 온다
  const 주 = ((c.structuredContent!['notes'] ?? []) as { text?: string }[]).map((n) => n.text ?? '').join('\n');
  return { 열림: o.structuredContent!, 글: `${c.structuredContent!['text'] as string}\n${주}` };
}

describe('한글 없이 HWP 읽기 — 원본 HWPX 와 글이 같다', () => {
  it('표본이 10개 있다', () => expect(표본들.length).toBeGreaterThanOrEqual(10));

  for (const 이름 of 표본들) {
    it(`${이름}: 본문 글이 원본 HWPX 와 같다`, async () => {
      const 방 = new 문서방();
      const 원본 = await 글(방, path.join(기준, `${이름}.hwpx`));
      const 바꾼 = await 글(방, path.join(기준, 'hwp5', `${이름}.hwp`), { convert: 'builtin' });
      expect(바꾼.열림['converted_by']).toBe('builtin');
      // 각주는 옮긴 것에서 [주 n] 으로 끝에 붙고, 머리말은 get_content 에서 나오는 자리가 다르다.
      // 칸 안 표는 ` | ` 로 펴진다. 그래서 그 표시를 빼고 **글자 모음**으로 견준다 (순서는 위 짜임 시험이 본다)
      // 전체 글은 이제 표를 `[tbl_… 줄×칸]` 과 `줄번호|칸|칸` 으로 낸다 (0.11.0). 표 ID 는 문서마다 다르니
      // 표 표기(머리 줄·줄 번호·합친 자리 `<` `^`·아래로 뺀 칸 `>cell_…`·`<br>`)를 걷고 글자만 견준다.
      const 표걷기 = (s: string) => s.split('\n').map((줄) => {
        if (/^\[(tbl|cell)_[^\]]*\]$|^\[\/\]$/.test(줄)) return '';
        const m = /^\d+(?:~\d+)?\|(.*)$/.exec(줄);
        if (!m) return 줄;
        return m[1]!.split('|').filter((칸) => 칸 !== '<' && 칸 !== '^' && !/^>cell_/.test(칸)).join('').replace(/<br>/g, '');
      }).join('\n');
      const 본문만 = 표걷기(바꾼.글).replace(/\[주 \d+\] /g, '').replace(/\|/g, '');
      const 모음 = (s: string) => [...납작(s)].sort().join('');
      expect(모음(본문만)).toBe(모음(표걷기(원본.글).replace(/\|/g, '')));
    });
  }
});

describe('HWP읽기 — 짜임', () => {
  const 읽기 = (이름: string) => HWP읽기(fs.readFileSync(path.join(기준, 'hwp5', `${이름}.hwp`)));

  it('칸 합침을 읽는다 (ref-table-merge: 첫 줄 두 칸이 하나)', () => {
    const t = 읽기('ref-table-merge').구역들[0]!.요소들.find((e) => e.종류 === '표');
    expect(t && t.종류 === '표' && [t.줄수, t.칸수]).toEqual([3, 3]);
    const 첫칸 = t!.종류 === '표' ? t!.칸들.find((k) => k.줄 === 0 && k.칸 === 0) : undefined;
    expect(첫칸?.칸합).toBe(2);
  });

  it('칸마다 다른 테두리를 읽는다 (ref-table-border: 첫 칸은 선이 없다)', () => {
    const t = 읽기('ref-table-border').구역들[0]!.요소들.find((e) => e.종류 === '표');
    if (!t || t.종류 !== '표') throw new Error('표가 없다');
    const 칸 = (r: number, c: number) => t.칸들.find((k) => k.줄 === r && k.칸 === c)!;
    expect(칸(0, 0).테두리!.선들.every((s) => s.없음)).toBe(true);
    expect(칸(1, 1).테두리!.선들.every((s) => !s.없음)).toBe(true);
    expect(칸(1, 0).테두리!.선들[2].없음).toBe(true); // 위만 없다
  });

  it('굵게·기울임·밑줄을 읽는다 (ref-text-basic)', () => {
    const 런 = 읽기('ref-text-basic').구역들[0]!.요소들.flatMap((e) => (e.종류 === '문단' ? e.런들 : []));
    expect(런.find((r) => r.글 === '굵게')?.굵게).toBe(true);
    expect(런.find((r) => r.글 === '기울임')?.기울임).toBe(true);
    expect(런.find((r) => r.글 === '밑줄')?.밑줄).toBe(true);
    expect(런.find((r) => r.글 === '보통 글자')?.굵게).toBeUndefined();
  });

  it('내어쓰기를 HWPUNIT 그대로 읽는다 (HWPX hp:case -1292 의 두 배)', () => {
    const p = 읽기('ref-para-indent').구역들[0]!.요소들[0]!;
    expect(p.종류 === '문단' && p.여백?.들여).toBe(-2584);
  });

  it('머리말·각주·구역을 세고, 그림은 꺼낸다 (0.16.0 — 전에는 빠진 것으로 셌다)', () => {
    expect(읽기('ref-header-footer').머리말들.length).toBe(1);
    expect(읽기('ref-note').주석들.length).toBe(2);
    expect(읽기('ref-section-break').구역들.length).toBe(2);
    const h = 읽기('ref-image');
    expect(h.빠진것).toEqual({});
    const 그림 = h.구역들.flatMap((s) => s.요소들).flatMap((e) => (e.종류 === '문단' && e.그림 ? [e.그림] : []));
    expect(그림).toHaveLength(1);
    expect(그림[0]!.확장자).toBe('png');
    expect(그림[0]!.바이트.subarray(0, 4).toString('hex')).toBe('89504e47');
    expect([그림[0]!.너비, 그림[0]!.높이]).toEqual([9000, 6000]);
  });

  it('**한글 없이 연 .hwp 의 그림이 HWPX 에 들어간다** (ref-image)', async () => {
    const 곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-hwp그림-'));
    fs.copyFileSync(path.join(기준, 'hwp5', 'ref-image.hwp'), path.join(곳, 'a.hwp'));
    const 방 = new 문서방();
    const o = await 도구부르기('open_document', { path: path.join(곳, 'a.hwp'), convert: 'builtin' }, 방);
    expect(o.isError, o.content[0]!.text).toBeFalsy();
    expect(o.content[0]!.text).toContain('그림 1개를 옮겼다');
    const s = (await 도구부르기('save_document', { doc_id: (o.structuredContent as { doc_id: string }).doc_id }, 방)).structuredContent as { path: string };
    expect(readZip(fs.readFileSync(s.path)).entries.some((e) => /^BinData\/.+\.png$/.test(e.name))).toBe(true);
    fs.rmSync(곳, { recursive: true, force: true });
  });

  it('칸 안 표의 글도 건진다 (ref-table-nested)', () => {
    const h = 읽기('ref-table-nested');
    expect(납작(HWP날글(h)).length).toBeGreaterThan(200);
  });
});

describe('open_document — .hwp 를 바꿔 열기', () => {
  it('path 없이 저장하면 원본 옆 같은 이름 .hwpx 로 간다. 원본 .hwp 는 그대로다', async () => {
    const d = 임시();
    const 원본 = path.join(d, '계획.hwp');
    fs.copyFileSync(path.join(기준, 'hwp5', 'ref-text-basic.hwp'), 원본);
    const 전 = fs.readFileSync(원본);
    const 방 = new 문서방();
    const o = await 도구부르기('open_document', { path: 원본 }, 방);
    expect(o.structuredContent!['save_path']).toBe(path.join(d, '계획.hwpx'));
    expect(o.structuredContent!['converted_by']).toBe('builtin');
    const s = await 도구부르기('save_document', { doc_id: o.structuredContent!['doc_id'] }, 방);
    expect(s.isError, s.content?.[0]?.text).toBeFalsy();
    expect(fs.existsSync(path.join(d, '계획.hwpx'))).toBe(true);
    expect(fs.readFileSync(원본).equals(전)).toBe(true);
    // 다시 열면 HWPX 로 열린다
    const 다시 = await 도구부르기('open_document', { path: path.join(d, '계획.hwpx') }, new 문서방());
    expect(다시.structuredContent!['converted_by']).toBeUndefined();
  });

  it('옆에 같은 이름 .hwpx 가 이미 있으면 overwrite 없이는 안 덮는다', async () => {
    const d = 임시();
    fs.copyFileSync(path.join(기준, 'hwp5', 'ref-tab.hwp'), path.join(d, '가.hwp'));
    fs.writeFileSync(path.join(d, '가.hwpx'), '이미 있던 것');
    const 방 = new 문서방();
    const o = await 도구부르기('open_document', { path: path.join(d, '가.hwp') }, 방);
    const s = await 도구부르기('save_document', { doc_id: o.structuredContent!['doc_id'] }, 방);
    expect(s.isError).toBe(true);
    expect(fs.readFileSync(path.join(d, '가.hwpx'), 'utf8')).toBe('이미 있던 것');
  });

  it('이름만 .hwp 이고 속은 HWPX 면 그대로 HWPX 로 연다', async () => {
    const d = 임시();
    fs.copyFileSync(path.join(기준, 'ref-text-basic.hwpx'), path.join(d, '속은hwpx.hwp'));
    const o = await 도구부르기('open_document', { path: path.join(d, '속은hwpx.hwp') }, new 문서방());
    expect(o.isError).toBeFalsy();
    expect(o.structuredContent!['converted_by']).toBeUndefined();
  });

  it('문서보안(DRM)·웹 쪽·모르는 파일은 까닭을 말하고 안 연다', async () => {
    const d = 임시();
    const 들 = {
      'drm.hwp': Buffer.concat([Buffer.from('<DOCUMENTSAFER_0>\0'), Buffer.alloc(200, 7)]),
      'web.hwp': Buffer.from('<!DOCTYPE html>\r\n<html lang="ko"><body>오류</body></html>'),
      'junk.hwp': Buffer.alloc(600, 1),
    };
    const 말: Record<string, string> = {};
    for (const [이름, 바이트] of Object.entries(들)) {
      fs.writeFileSync(path.join(d, 이름), 바이트);
      const o = await 도구부르기('open_document', { path: path.join(d, 이름) }, new 문서방());
      expect(o.isError).toBe(true);
      말[이름] = o.content!.map((c) => (c as { text: string }).text).join(' ');
    }
    expect(겉봉보기(들['drm.hwp'])).toBe('drm');
    expect(말['drm.hwp']).toMatch(/DRM/);
    expect(말['web.hwp']).toMatch(/HTML/);
    expect(말['junk.hwp']).toMatch(/HWP 로도 HWPX 로도/);
  });

  it('한글이 없는 PC 에서 convert: "hangul" 은 까닭과 builtin 길을 말한다', async () => {
    const o = await 도구부르기('open_document', { path: path.join(기준, 'hwp5', 'ref-tab.hwp'), convert: 'hangul' }, new 문서방());
    expect(o.isError).toBe(true);
    expect(o.content!.map((c) => (c as { text: string }).text).join(' ')).toMatch(/builtin/);
  });

  it('auto 는 한글이 없으면 한글 없이 읽는다', async () => {
    const o = await 도구부르기('open_document', { path: path.join(기준, 'hwp5', 'ref-tab.hwp') }, new 문서방());
    expect(o.structuredContent!['converted_by']).toBe('builtin');
  });
});
