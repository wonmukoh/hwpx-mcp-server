/**
 * **한글이 낸 쪽 그림(BMP)을 PNG 로 바꾼다.** 남의 꾸러미 없이 — 실행본을 한 파일로 굽기 때문이다.
 *
 * 한글의 `CreatePageImage` 는 형식에 `png` 를 줘도 BMP 로 냈다 (2026-11-13 이 PC 에서 잼: 이름은 `.png` 로 줬는데
 * `.bmp` 파일이 생겼다). 그래서 BMP 로 받아 여기서 PNG 로 바꾼다. 24·32비트, 압축 없는(BI_RGB) BMP 만 받는다.
 */
import { deflateSync } from 'node:zlib';

let CRC표: Uint32Array | undefined;
function crc32(b: Buffer): number {
  if (!CRC표) {
    CRC표 = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC표[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC표[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function 덩이(종류: string, 몸: Buffer): Buffer {
  const 길이 = Buffer.alloc(4);
  길이.writeUInt32BE(몸.length);
  const 이름몸 = Buffer.concat([Buffer.from(종류, 'latin1'), 몸]);
  const 검 = Buffer.alloc(4);
  검.writeUInt32BE(crc32(이름몸));
  return Buffer.concat([길이, 이름몸, 검]);
}

/** BMP 바이트 → PNG 바이트 (RGB 8비트). 못 읽는 BMP 면 던진다 */
export function BMP를PNG로(bmp: Buffer): Buffer {
  if (bmp.length < 54 || bmp.toString('latin1', 0, 2) !== 'BM') throw new Error('BMP 가 아니다');
  const 자료자리 = bmp.readUInt32LE(10);
  const 너비 = bmp.readInt32LE(18);
  const 높이원 = bmp.readInt32LE(22);
  const 비트 = bmp.readUInt16LE(28);
  const 압축 = bmp.readUInt32LE(30);
  if ((비트 !== 24 && 비트 !== 32) || (압축 !== 0 && 압축 !== 3)) throw new Error(`이 BMP 는 못 읽는다 (${비트}비트, 압축 ${압축})`);
  if (너비 <= 0 || 높이원 === 0) throw new Error('BMP 크기가 이상하다');
  const 높이 = Math.abs(높이원);
  const 아래부터 = 높이원 > 0;
  const 낱 = 비트 / 8;
  const 줄크기 = Math.ceil((너비 * 낱) / 4) * 4;
  if (자료자리 + 줄크기 * 높이 > bmp.length) throw new Error('BMP 가 잘렸다');

  const 날 = Buffer.alloc((너비 * 3 + 1) * 높이);
  for (let y = 0; y < 높이; y++) {
    const 원줄 = 아래부터 ? 높이 - 1 - y : y;
    const 앞 = 자료자리 + 원줄 * 줄크기;
    const 뒤 = y * (너비 * 3 + 1);
    날[뒤] = 0; // 거르개 없음
    for (let x = 0; x < 너비; x++) {
      const s = 앞 + x * 낱;
      const d = 뒤 + 1 + x * 3;
      날[d] = bmp[s + 2]!; // R
      날[d + 1] = bmp[s + 1]!; // G
      날[d + 2] = bmp[s]!; // B
    }
  }
  const 머리 = Buffer.alloc(13);
  머리.writeUInt32BE(너비, 0);
  머리.writeUInt32BE(높이, 4);
  머리[8] = 8; // 깊이
  머리[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    덩이('IHDR', 머리),
    덩이('IDAT', deflateSync(날, { level: 6 })),
    덩이('IEND', Buffer.alloc(0)),
  ]);
}
