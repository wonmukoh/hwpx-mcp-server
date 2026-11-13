/**
 * **HWP 5.0 의 겉봉 — 마이크로소프트 복합 문서(CFB, Compound File Binary)를 읽는다.**
 *
 * `.hwp` 는 zip 이 아니라 CFB 다. 그 안에 `FileHeader` `DocInfo` `BodyText/Section0` …
 * 스트림이 폴더처럼 들어 있다. 남의 꾸러미를 안 쓰고 규격([MS-CFB])대로 짠다 —
 * 실행본을 한 파일로 굽기 때문이다.
 *
 * 읽기만 한다. 쓰는 길은 없다 (`.hwp` 로는 저장하지 않는다).
 */

const 서명 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const 끝 = 0xfffffffe;
const 빈칸 = 0xffffffff;
const 없음 = 0xffffffff;

/** CFB 서명으로 시작하나. `.hwp`(5.0)·옛 `.doc` 이 다 이렇다 */
export function CFB인가(바이트: Uint8Array): boolean {
  return 바이트.length >= 512 && Buffer.from(바이트.subarray(0, 8)).equals(서명);
}

interface 항목 {
  이름: string;
  종류: number; // 1 저장소(폴더) 2 스트림 5 뿌리
  왼: number;
  오른: number;
  아이: number;
  첫칸: number;
  크기: number;
}

export interface CFB {
  /** `BodyText/Section0` 처럼 `/` 로 이은 경로 → 바이트. 없으면 undefined */
  스트림(경로: string): Buffer | undefined;
  /** 든 스트림 경로들 */
  경로들(): string[];
}

export class CFB오류 extends Error {}

export function CFB열기(입력: Uint8Array): CFB {
  const b = Buffer.from(입력.buffer, 입력.byteOffset, 입력.byteLength);
  if (!CFB인가(b)) throw new CFB오류('복합 문서(CFB) 서명이 아니다');

  const 칸자리수 = b.readUInt16LE(0x1e);
  const 작은칸자리수 = b.readUInt16LE(0x20);
  if (칸자리수 !== 9 && 칸자리수 !== 12) throw new CFB오류(`칸 크기가 이상하다 (2^${칸자리수})`);
  const 칸크기 = 1 << 칸자리수;
  const 작은칸크기 = 1 << 작은칸자리수;
  const 표칸수 = b.readUInt32LE(0x2c);
  const 목록첫칸 = b.readUInt32LE(0x30);
  const 작은기준 = b.readUInt32LE(0x38);
  const 작은표첫칸 = b.readUInt32LE(0x3c);
  const 작은표칸수 = b.readUInt32LE(0x40);
  let 덧표칸 = b.readUInt32LE(0x44);
  const 덧표칸수 = b.readUInt32LE(0x48);

  const 칸수 = Math.max(0, Math.floor((b.length - 칸크기) / 칸크기) + 1);
  const 칸 = (n: number): Buffer => {
    const 시작 = (n + 1) * 칸크기;
    if (n >= 칸수 || 시작 >= b.length) throw new CFB오류(`칸 ${n} 이 파일 밖이다`);
    return b.subarray(시작, Math.min(시작 + 칸크기, b.length));
  };

  // ── 할당표(FAT) — 머리의 109개 + 덧표(DIFAT) 사슬 ──────────────────────
  const 표칸들: number[] = [];
  for (let i = 0; i < 109 && 표칸들.length < 표칸수; i++) {
    const v = b.readUInt32LE(0x4c + i * 4);
    if (v !== 빈칸) 표칸들.push(v);
  }
  for (let k = 0; k < 덧표칸수 && 덧표칸 !== 끝 && 덧표칸 !== 빈칸 && 표칸들.length < 표칸수; k++) {
    const s = 칸(덧표칸);
    const 한칸에 = 칸크기 / 4 - 1;
    for (let i = 0; i < 한칸에 && 표칸들.length < 표칸수; i++) {
      const v = s.readUInt32LE(i * 4);
      if (v !== 빈칸) 표칸들.push(v);
    }
    덧표칸 = s.readUInt32LE(한칸에 * 4);
  }
  const 표 = new Uint32Array(표칸들.length * (칸크기 / 4));
  표칸들.forEach((n, i) => {
    const s = 칸(n);
    for (let j = 0; j < 칸크기 / 4; j++) 표[i * (칸크기 / 4) + j] = s.readUInt32LE(j * 4);
  });

  /** 사슬을 따라 칸 번호들을 모은다 — 돌고 도는 사슬은 끊는다 */
  const 사슬 = (첫: number, 다음: (n: number) => number, 한도: number): number[] => {
    const 들 = [];
    const 본 = new Set<number>();
    for (let n = 첫; n !== 끝 && n !== 빈칸; n = 다음(n)) {
      if (본.has(n) || 들.length > 한도) throw new CFB오류('칸 사슬이 돈다 — 파일이 깨졌다');
      본.add(n);
      들.push(n);
    }
    return 들;
  };
  const 큰사슬 = (첫: number) => 사슬(첫, (n) => {
    if (n >= 표.length) throw new CFB오류(`할당표 밖의 칸 ${n}`);
    return 표[n]!;
  }, 칸수 + 1);
  const 큰읽기 = (첫: number, 크기?: number): Buffer => {
    const 붙인것 = Buffer.concat(큰사슬(첫).map(칸));
    return 크기 === undefined ? 붙인것 : 붙인것.subarray(0, 크기);
  };

  // ── 목록(디렉터리) ───────────────────────────────────────────────────
  const 목록 = 큰읽기(목록첫칸);
  const 항목들: 항목[] = [];
  for (let o = 0; o + 128 <= 목록.length; o += 128) {
    const 이름길이 = Math.min(목록.readUInt16LE(o + 0x40), 64);
    항목들.push({
      이름: 목록.toString('utf16le', o, o + Math.max(0, 이름길이 - 2)),
      종류: 목록[o + 0x42]!,
      왼: 목록.readUInt32LE(o + 0x44),
      오른: 목록.readUInt32LE(o + 0x48),
      아이: 목록.readUInt32LE(o + 0x4c),
      첫칸: 목록.readUInt32LE(o + 0x74),
      // 4GB 넘는 스트림은 HWP 에 없다 — 윗 32비트는 v3 에서 쓰레기일 수 있어 안 본다
      크기: 목록.readUInt32LE(o + 0x78),
    });
  }
  const 뿌리 = 항목들[0];
  if (!뿌리 || 뿌리.종류 !== 5) throw new CFB오류('뿌리 항목이 없다');

  // ── 작은 스트림 (4096 바이트 아래는 64 바이트 칸에 모아 둔다) ─────────────
  let 작은묶음: Buffer | undefined;
  let 작은표: Uint32Array | undefined;
  const 작은것들 = () => {
    if (!작은묶음) {
      작은묶음 = 뿌리.첫칸 === 끝 ? Buffer.alloc(0) : 큰읽기(뿌리.첫칸, 뿌리.크기);
      const 작은표바이트 = 작은표칸수 > 0 && 작은표첫칸 !== 끝 ? 큰읽기(작은표첫칸) : Buffer.alloc(0);
      작은표 = new Uint32Array(작은표바이트.length / 4);
      for (let i = 0; i < 작은표.length; i++) 작은표[i] = 작은표바이트.readUInt32LE(i * 4);
    }
    return { 묶음: 작은묶음, 표: 작은표! };
  };
  const 작은읽기 = (첫: number, 크기: number): Buffer => {
    const { 묶음, 표: t } = 작은것들();
    const 들 = 사슬(첫, (n) => {
      if (n >= t.length) throw new CFB오류(`작은 할당표 밖의 칸 ${n}`);
      return t[n]!;
    }, 묶음.length / 작은칸크기 + 1);
    return Buffer.concat(들.map((n) => 묶음.subarray(n * 작은칸크기, (n + 1) * 작은칸크기))).subarray(0, 크기);
  };

  // ── 나무를 펴서 경로 → 항목 ─────────────────────────────────────────
  const 길: Map<string, 항목> = new Map();
  const 걷기 = (i: number, 앞: string, 본: Set<number>) => {
    if (i === 없음 || i >= 항목들.length || 본.has(i)) return;
    본.add(i);
    const e = 항목들[i]!;
    걷기(e.왼, 앞, 본);
    const 여기 = 앞 ? `${앞}/${e.이름}` : e.이름;
    if (e.종류 === 2) 길.set(여기, e);
    if (e.종류 === 1) 걷기(e.아이, 여기, 본);
    걷기(e.오른, 앞, 본);
  };
  걷기(뿌리.아이, '', new Set());

  return {
    경로들: () => [...길.keys()],
    스트림(경로: string) {
      const e = 길.get(경로);
      if (!e) return undefined;
      if (e.크기 === 0) return Buffer.alloc(0);
      return e.크기 < 작은기준 ? 작은읽기(e.첫칸, e.크기) : 큰읽기(e.첫칸, e.크기);
    },
  };
}
