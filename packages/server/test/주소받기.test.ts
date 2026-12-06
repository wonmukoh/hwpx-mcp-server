/**
 * **웹 open_document 의 url — 주소로 바로 연다** (0.16.0, 올리기 절차 줄이기).
 * 바깥 그물에 안 나가도록 이름 풀기·받기를 갈아 끼워 잰다. 실제 주소로 여는 것은 배포 뒤 정식 주소에서 본다.
 */
import { describe, expect, it } from 'vitest';
import { 주소받기, 막을IP, 받기주소로, 주소오류 } from '../src/웹/주소받기.js';

const 공개 = async () => [{ address: '203.0.113.10' }];
const 답 = (몸: Buffer | string, 머리: Record<string, string> = {}, status = 200) =>
  new Response(typeof 몸 === 'string' ? 몸 : new Uint8Array(몸), { status, headers: 머리 });

describe('막을 주소', () => {
  it('사설·되돌이·링크 로컬·메타데이터는 막고 공개 주소는 둔다', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.5', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(막을IP(ip), ip).toBe(true);
    }
    for (const ip of ['203.0.113.10', '8.8.8.8', '2001:4860::8888']) expect(막을IP(ip), ip).toBe(false);
  });
  it('구글 드라이브 보기 링크를 받기 링크로', () => {
    expect(받기주소로('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing')).toBe('https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMn');
    expect(받기주소로('https://example.kr/a.hwpx')).toBe('https://example.kr/a.hwpx');
  });
});

describe('주소받기', () => {
  it('**https 공개 주소에서 바이트와 이름을 받는다** (넘겨주기 따라감, 이름은 Content-Disposition)', async () => {
    let 번 = 0;
    const r = await 주소받기('https://example.kr/a', 1000, 5000, {
      찾기: 공개,
      받기: (async () => (번++ === 0
        ? 답('', { location: 'https://cdn.example.kr/b' }, 302)
        : 답(Buffer.from('PK\u0003\u0004abc'), { 'content-disposition': "attachment; filename*=UTF-8''%EA%B3%84%ED%9A%8D%EC%84%9C.hwpx" }))) as typeof fetch,
    });
    expect(r.이름).toBe('계획서.hwpx');
    expect(r.바이트.subarray(0, 2).toString()).toBe('PK');
  });
  it('http·사설 주소·큰 파일·웹 쪽은 거절하고 무엇을 할지 말한다', async () => {
    const 늘 = (async () => 답(Buffer.alloc(10))) as typeof fetch;
    await expect(주소받기('http://example.kr/a', 1000, 5000, { 찾기: 공개, 받기: 늘 })).rejects.toThrow(/https/);
    await expect(주소받기('https://inside.local/a', 1000, 5000, { 찾기: async () => [{ address: '192.168.0.2' }], 받기: 늘 })).rejects.toThrow(/사설/);
    await expect(주소받기('https://example.kr/a', 5, 5000, { 찾기: 공개, 받기: 늘 })).rejects.toBeInstanceOf(주소오류);
    await expect(주소받기('https://example.kr/a', 1000, 5000, { 찾기: 공개, 받기: (async () => 답('<!DOCTYPE html><html>로그인</html>')) as typeof fetch })).rejects.toThrow(/웹 쪽/);
    // 넘겨준 곳이 사설이면 거기서 막는다
    await expect(주소받기('https://example.kr/a', 1000, 5000, {
      찾기: async (h) => (h === 'example.kr' ? [{ address: '203.0.113.10' }] : [{ address: '127.0.0.1' }]),
      받기: (async () => 답('', { location: 'https://evil.example/x' }, 302)) as typeof fetch,
    })).rejects.toThrow(/사설/);
  });
});
