/**
 * **주소로 바로 연다** (웹 `open_document` 의 `url`, 0.16.0). 올리기 페이지를 거치지 않고 한 번에 연다.
 * kordoc 과 견준 「올리기 절차 줄이기」 다 — 이미 웹에 있는 파일(학교 누리집 첨부, 구글 드라이브 공유 링크)은 바로 연다.
 *
 * 서버가 남의 주소를 대신 받으므로 막을 것:
 *   - https 만. 사설·되돌이·링크 로컬·메타데이터 주소(10.*, 127.*, 169.254.*, 192.168.*, ::1 …)는 거절 — 이름을 풀어 IP 로 본다
 *   - 넘겨주기(redirect)는 3번까지, 매번 같은 검사
 *   - 크기는 문서 한도까지, 20초 안에
 * 구글 드라이브 보기 링크(`/file/d/<id>/view`)는 받기 링크로 바꾼다.
 */
import * as dns from 'node:dns/promises';
import * as net from 'node:net';

export class 주소오류 extends Error {
  constructor(message: string, readonly 어떻게: string) { super(message); }
}

/** 사설·특수 IP 인가 */
export function 막을IP(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return 막을IP(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('ff');
}

/** 구글 드라이브 보기 링크 → 받기 링크 */
export function 받기주소로(주소: string): string {
  const m = /^https:\/\/drive\.google\.com\/(?:file\/d\/([\w-]{10,})|open\?id=([\w-]{10,}))/.exec(주소);
  return m ? `https://drive.google.com/uc?export=download&id=${m[1] ?? m[2]}` : 주소;
}

type 찾기 = (호스트: string) => Promise<{ address: string }[]>;
const 기본찾기: 찾기 = (호스트) => dns.lookup(호스트, { all: true });

async function 검사(주소: string, 찾: 찾기): Promise<URL> {
  let u: URL;
  try { u = new URL(주소); } catch { throw new 주소오류('주소 꼴이 아니다', 'https:// 로 시작하는 주소를 줘라.'); }
  if (u.protocol !== 'https:') throw new 주소오류('https 주소만 연다', '파일을 https 로 받을 수 있는 곳에 두거나 start_upload 로 올려라.');
  if (u.username || u.password) throw new 주소오류('주소에 아이디·암호를 넣을 수 없다', '공개 링크를 줘라.');
  const 호스트 = u.hostname.replace(/^\[|\]$/g, '');
  const 들 = net.isIP(호스트) ? [{ address: 호스트 }] : await 찾(호스트).catch(() => []);
  if (!들.length) throw new 주소오류(`${호스트} 를 찾을 수 없다`, '주소를 다시 보라.');
  if (들.some((x) => 막을IP(x.address))) throw new 주소오류('안쪽(사설) 주소라 열지 않는다', '공개된 주소를 주거나 start_upload 로 올려라.');
  return u;
}

/** 주소에서 바이트와 이름을 받는다. 못 받으면 `주소오류` */
export async function 주소받기(
  주소: string, 한도: number, 제한ms = 20_000,
  길: { 찾기?: 찾기; 받기?: typeof fetch } = {},
): Promise<{ 바이트: Buffer; 이름: string }> {
  const 찾 = 길.찾기 ?? 기본찾기;
  const 받 = 길.받기 ?? fetch;
  let 지금 = 받기주소로(주소.trim());
  const 끊기 = new AbortController();
  const t = setTimeout(() => 끊기.abort(), 제한ms);
  try {
    for (let 번 = 0; 번 <= 3; 번++) {
      const u = await 검사(지금, 찾);
      const r = await 받(u, { redirect: 'manual', signal: 끊기.signal, headers: { 'user-agent': 'munseo-nuri' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { 지금 = new URL(r.headers.get('location')!, u).toString(); continue; }
      if (!r.ok) throw new 주소오류(`그 주소가 ${r.status} 로 답했다`, '로그인이 필요한 링크인지 보라 (공유 설정을 「링크가 있는 모든 사용자」로).');
      const 길이 = Number(r.headers.get('content-length') ?? 0);
      if (길이 > 한도) throw new 주소오류(`${Math.round(길이 / 1048576)}MB 라 너무 크다`, `${한도 / 1048576}MB 까지 연다.`);
      const 조각들: Buffer[] = [];
      let 합 = 0;
      for await (const 조각 of r.body as unknown as AsyncIterable<Uint8Array>) {
        합 += 조각.length;
        if (합 > 한도) throw new 주소오류('파일이 너무 크다', `${한도 / 1048576}MB 까지 연다.`);
        조각들.push(Buffer.from(조각));
      }
      const 바이트 = Buffer.concat(조각들);
      const cd = r.headers.get('content-disposition') ?? '';
      const 이름 = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1] ?? '')
        || /filename="?([^";]+)"?/i.exec(cd)?.[1]
        || decodeURIComponent(u.pathname.split('/').pop() ?? '') || '문서';
      if (/^\s*<(!doctype|html)/i.test(바이트.subarray(0, 64).toString('latin1'))) {
        throw new 주소오류('파일이 아니라 웹 쪽이 왔다', '공유 링크가 로그인·확인 쪽으로 넘어간다. 「링크가 있는 모든 사용자」로 공유했는지 보거나 start_upload 로 올려라.');
      }
      return { 바이트, 이름 };
    }
    throw new 주소오류('넘겨주기가 너무 많다', '파일을 바로 받는 주소를 줘라.');
  } catch (e) {
    if (e instanceof 주소오류) throw e;
    if ((e as Error).name === 'AbortError') throw new 주소오류(`${제한ms / 1000}초 안에 못 받았다`, '더 가벼운 곳에 두거나 start_upload 로 올려라.');
    throw new 주소오류(`받다 오류: ${(e as Error).message.split('\n')[0]}`, '주소를 다시 보라.');
  } finally { clearTimeout(t); }
}
