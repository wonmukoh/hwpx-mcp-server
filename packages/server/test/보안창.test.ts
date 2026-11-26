/**
 * **한글 보안 창 지킴이 — 한글 없이 볼 수 있는 것.**
 *
 * 창을 실제로 잡아 끄는 것은 화면에 가짜 창이 떠서 `검증/보안창지킴.mjs` 가 잰다 (사용자가 쉴 때만).
 * 여기서는 지킴이가 내는 말을 읽는 길, 스크립트가 PowerShell 로 그대로 넘어가는지, 도구 표면을 본다.
 */
import { describe, expect, it } from 'vitest';
import {
  지킴이스크립트, 인코딩명령, 창말읽기, 창말짧게, 보안창어떻게, 기다림제한ms,
} from '../src/한글변환.js';
import { 도구들 } from '../src/도구.js';

const 줄로 = (제목: string, 글: string) => `DIALOG ${Buffer.from(`${제목}\t${글}`, 'utf8').toString('base64')}`;

describe('지킴이가 내는 말', () => {
  it('**한국어 창 글을 깨뜨리지 않고 읽는다** (base64 로 넘긴다)', () => {
    const c = 창말읽기(줄로('한글', '한글을 이용하여 위 파일에 접근하려는 시도가 있습니다. | 접근 허용 | 허용 안 함'));
    expect(c).toEqual({ 제목: '한글', 글: '한글을 이용하여 위 파일에 접근하려는 시도가 있습니다. | 접근 허용 | 허용 안 함' });
  });

  it('DIALOG 가 아닌 줄은 안 읽는다', () => {
    expect(창말읽기('READY')).toBeUndefined();
    expect(창말읽기('KILLED')).toBeUndefined();
    expect(창말읽기('GONE')).toBeUndefined();
  });

  it('긴 창 글은 줄여서 모델에게 준다', () => {
    const 짧 = 창말짧게({ 제목: '한글', 글: '가'.repeat(300) });
    expect(짧.startsWith('「한글」 (')).toBe(true);
    expect(짧.length).toBeLessThan(100);
  });

  it('제목이 없으면 그렇다고 적는다', () => {
    expect(창말짧게({ 제목: '', 글: '' })).toBe('「제목 없음」');
  });
});

describe('지킴이 스크립트', () => {
  it('**-EncodedCommand 로 그대로 되돌아온다** (UTF-16LE base64)', () => {
    expect(Buffer.from(인코딩명령(지킴이스크립트), 'base64').toString('utf16le')).toBe(지킴이스크립트);
  });

  it('**단추를 누르는 코드가 없다** — 끄기(taskkill)만 한다', () => {
    expect(지킴이스크립트).not.toMatch(/SendMessage|PostMessage|BM_CLICK|SetForegroundWindow|keybd_event|SendKeys/i);
    expect(지킴이스크립트).toMatch(/taskkill/);
  });

  it('**기다리는 쪽에서는 끄지 않는다**', () => {
    expect(지킴이스크립트).toMatch(/HWPX_WATCH_MODE -ne 'wait'/);
  });

  it('제 PID 파일에 적힌 한글의 #32770 만 본다', () => {
    expect(지킴이스크립트).toMatch(/HWPX_HWP_PIDFILE/);
    expect(지킴이스크립트).toMatch(/#32770/);
  });
});

describe('도구 표면', () => {
  const 저장 = 도구들.find((t) => t.name === 'save_document')!;

  it('save_document 가 hangul_wait 를 받는다 (참거짓)', () => {
    expect(저장.inputSchema.properties!['hangul_wait']!.type).toBe('boolean');
  });

  it('**기다림은 사용자가 있을 때만이라고 말한다**', () => {
    expect(저장.inputSchema.properties!['hangul_wait']!.description).toMatch(/사용자가 자리에 있을 때만/);
  });

  it('보안 창 실패 때 할 수 있는 길에 「다시」·「hangul_wait」·「안 누른다」 가 든다', () => {
    expect(보안창어떻게).toMatch(/다시/);
    expect(보안창어떻게).toMatch(/hangul_wait: true/);
    expect(보안창어떻게).toMatch(/누르지 않는다/);
  });

  it('기다릴 때는 사용자가 읽고 누를 틈을 준다 (60초보다 길게)', () => {
    expect(기다림제한ms).toBeGreaterThan(60_000);
  });
});
