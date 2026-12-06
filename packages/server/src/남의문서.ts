/**
 * **DOCX·XLSX·PDF 를 HWPX 로 옮겨 연다** (`open_document`, 0.16.0). kordoc 이 여러 형식을 읽는 데서 본 생각이다.
 * 코드는 옮기지 않았고 바깥 꾸러미도 안 쓴다 — zip·deflate·XML 은 이미 있는 것으로 읽는다.
 *
 *     DOCX  문단(제목 스타일 → 소제목, 목록 → 개조식, 굵은 조각), 표(가로·세로 합침), 그림
 *     XLSX  시트마다 「시트 이름」 소제목 + 표 (합친 칸, 날짜 서식은 날짜로). 시트마다 200줄 × 30칸까지
 *     PDF   글만 — 쪽마다 줄을 문단으로. 글이 없는 스캔본은 OCR 이 없어 못 읽는다고 말한다
 *
 * 원본은 안 건드린다. 서식(글꼴·색·줄 간격·쪽 모양)은 옮기지 않는다 — 읽고 HWPX 로 다시 쓰는 길이다.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { readZip, entryData } from '@hwpx/container';
import { parseXml, childrenNamed, findAll, getAttr, firstChildNamed, type ElementNode } from '@hwpx/owpml';
import type { 블록 } from '@hwpx/compose';

export type 남의종류 = 'docx' | 'xlsx' | 'pdf';
export interface 옮긴블록 { 블록들: 블록[]; 알림: string[] }

/** compose 꾸밈 표시(`**` `[[ ]]`)로 안 풀리게 — 글자 그대로 */
const 그대로 = (s: string) => s.replace(/[\\*[\]]/g, (c) => `\\${c}`);

/** 앞 바이트와 zip 속 이름으로 가른다 — 이름이 아니라 속으로 */
export function 남의문서종류(바이트: Buffer): 남의종류 | undefined {
  if (바이트.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (바이트.length < 4 || 바이트[0] !== 0x50 || 바이트[1] !== 0x4b) return undefined;
  try {
    const 이름들 = readZip(바이트).entries.map((e) => e.name);
    if (이름들.includes('word/document.xml')) return 'docx';
    if (이름들.includes('xl/workbook.xml')) return 'xlsx';
  } catch { /* zip 이 아니면 그만 */ }
  return undefined;
}

export function 남의문서블록(종류: 남의종류, 바이트: Buffer): 옮긴블록 {
  if (종류 === 'docx') return DOCX블록(바이트);
  if (종류 === 'xlsx') return XLSX블록(바이트);
  return PDF블록(바이트);
}

// ── zip 도우미 ──────────────────────────────────────────────────────────────

function zip읽기(바이트: Buffer) {
  const z = readZip(바이트);
  const 찾기 = (이름: string) => z.entries.find((e) => e.name === 이름);
  const 글 = (이름: string) => { const e = 찾기(이름); return e ? entryData(e).toString('utf8') : undefined; };
  const 바 = (이름: string) => { const e = 찾기(이름); return e ? entryData(e) : undefined; };
  return { 글, 바 };
}
/** rels 파일 → Id: Target */
function 관계(xml: string | undefined, 기준: string): Map<string, string> {
  const m = new Map<string, string>();
  if (!xml) return m;
  for (const r of findAll(parseXml(xml).root, 'Relationship')) {
    const id = getAttr(r, 'Id'), t = getAttr(r, 'Target');
    if (id && t) m.set(id, t.startsWith('/') ? t.slice(1) : path.posix.normalize(path.posix.join(기준, t)));
  }
  return m;
}

// ── DOCX ───────────────────────────────────────────────────────────────────

function DOCX블록(바이트: Buffer): 옮긴블록 {
  const z = zip읽기(바이트);
  const 본 = parseXml(z.글('word/document.xml')!).root;
  const 몸 = findAll(본, 'w:body')[0];
  const rels = 관계(z.글('word/_rels/document.xml.rels'), 'word');
  const 블록들: 블록[] = [];
  const 알림: string[] = [];
  let 그림수 = 0, 못넣은그림 = 0, 목록: { level: number; text: string }[] = [];
  let 그림자리: string | undefined;
  const 목록끝 = () => { if (목록.length) 블록들.push({ kind: 'outline', items: 목록 } as 블록); 목록 = []; };

  /** 문단 하나의 글 — 굵은 조각은 ** 로 */
  const 문단글 = (p: ElementNode, 굵게표시 = true): string => {
    let 글 = '';
    for (const r of findAll(p, 'w:r')) {
      if (r.parent && (r.parent as ElementNode).name === 'w:del') continue;
      let 조각 = '';
      for (const c of r.children) {
        if (c.kind !== 'element') continue;
        if (c.name === 'w:t') 조각 += c.children.map((x) => (x.kind === 'text' ? x.raw : '')).join('')
          .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
        else if (c.name === 'w:tab') 조각 += '\t';
        else if (c.name === 'w:br' || c.name === 'w:cr') 조각 += '\n';
      }
      if (!조각) continue;
      const rPr = firstChildNamed(r, 'w:rPr');
      const b = rPr && firstChildNamed(rPr, 'w:b');
      const 굵 = !!b && !/^(0|false)$/.test(getAttr(b, 'w:val') ?? '');
      글 += 굵 && 굵게표시 && 조각.trim() ? `**${그대로(조각.trim())}**${/\s$/.test(조각) ? ' ' : ''}` : 그대로(조각);
    }
    return 글;
  };
  const 그림들 = (el: ElementNode) => {
    for (const 그 of findAll(el, 'w:drawing')) {
      그림수++;
      const 끌 = findAll(그, 'a:blip')[0];
      const 대상 = 끌 && rels.get(getAttr(끌, 'r:embed') ?? '');
      const 데 = 대상 ? z.바(대상) : undefined;
      if (!데 || !/\.(png|jpe?g|gif|bmp)$/i.test(대상!)) { 못넣은그림++; continue; }
      그림자리 ??= fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-mcp-img-'));
      const 곳 = path.join(그림자리, `${그림수}${path.extname(대상!).toLowerCase()}`);
      fs.writeFileSync(곳, 데);
      const 폭 = Number(getAttr(findAll(그, 'wp:extent')[0] ?? 그, 'cx') ?? 0) / 12700;
      블록들.push({ kind: 'image', path: 곳, ...(폭 > 0 ? { width: Math.min(450, Math.round(폭)) } : {}) } as 블록);
    }
  };

  for (const el of 몸?.children ?? []) {
    if (el.kind !== 'element') continue;
    if (el.name === 'w:p') {
      const pPr = firstChildNamed(el, 'w:pPr');
      const 스타일 = (pPr && getAttr(firstChildNamed(pPr, 'w:pStyle') ?? pPr, 'w:val')) ?? '';
      const 번호 = pPr && firstChildNamed(pPr, 'w:numPr');
      const 글 = 문단글(el);
      const 맨글 = 문단글(el, false).trim();
      if (번호 && 맨글) {
        const 단 = Number(getAttr(firstChildNamed(번호, 'w:ilvl') ?? 번호, 'w:val') ?? 0);
        목록.push({ level: Math.min(3, 단 + 1), text: 맨글 });
        그림들(el);
        continue;
      }
      목록끝();
      const 제목 = /^(Title|제목)$/i.test(스타일) ? 'title' : /^(Heading|제목\s*)?\d$|^Heading\s*\d$/i.test(스타일) ? 'heading' : undefined;
      if (맨글) {
        if (제목 === 'title') 블록들.push({ kind: 'title', text: 맨글 } as 블록);
        else if (제목 === 'heading') {
          const n = Number(/\d/.exec(스타일)?.[0] ?? 2);
          블록들.push({ kind: 'heading', text: 맨글, size: n <= 1 ? 16 : n === 2 ? 14 : 12 } as 블록);
        } else 블록들.push({ kind: 'body', text: 글, indent: false } as 블록);
      }
      그림들(el);
    } else if (el.name === 'w:tbl') {
      목록끝();
      const t = DOCX표(el, 문단글);
      if (t) 블록들.push(t);
    }
  }
  목록끝();
  if (못넣은그림) 알림.push(`그림 ${못넣은그림}개는 못 옮겼다 (EMF·WMF·SVG 따위)`);
  if (그림수 - 못넣은그림 > 0) 알림.push(`그림 ${그림수 - 못넣은그림}개를 옮겼다 (자리는 문단 사이)`);
  return { 블록들, 알림 };
}

function DOCX표(tbl: ElementNode, 문단글: (p: ElementNode, b?: boolean) => string): 블록 | undefined {
  const 줄들: string[][] = [];
  const merges: { row: number; col: number; rowspan?: number; colspan?: number }[] = [];
  const 세로시작 = new Map<number, { row: number; col: number; 수: number }>();   // 열 → 세로 합침 시작
  for (const [y, tr] of childrenNamed(tbl, 'w:tr').entries()) {
    const 줄: string[] = [];
    let x = 0;
    for (const tc of childrenNamed(tr, 'w:tc')) {
      const tcPr = firstChildNamed(tc, 'w:tcPr');
      const 가로 = Number((tcPr && getAttr(firstChildNamed(tcPr, 'w:gridSpan') ?? tcPr, 'w:val')) ?? 1) || 1;
      const vm = tcPr && firstChildNamed(tcPr, 'w:vMerge');
      const 이어짐 = !!vm && (getAttr(vm, 'w:val') ?? 'continue') === 'continue';
      줄[x] = 이어짐 ? '' : childrenNamed(tc, 'w:p').map((p) => 문단글(p, false)).join('\n').trim();
      if (vm && !이어짐) 세로시작.set(x, { row: y, col: x, 수: 1 });
      else if (이어짐 && 세로시작.has(x)) 세로시작.get(x)!.수++;
      else if (!vm) {
        const 끝 = 세로시작.get(x);
        if (끝) { if (끝.수 > 1) merges.push({ row: 끝.row, col: 끝.col, rowspan: 끝.수, ...(가로 > 1 ? {} : {}) }); 세로시작.delete(x); }
      }
      if (가로 > 1) {
        merges.push({ row: y, col: x, colspan: 가로 });
        for (let k = 1; k < 가로; k++) 줄[x + k] = '';
      }
      x += 가로;
    }
    줄들.push(줄);
  }
  for (const 끝 of 세로시작.values()) if (끝.수 > 1) merges.push({ row: 끝.row, col: 끝.col, rowspan: 끝.수 });
  const 폭 = Math.max(0, ...줄들.map((r) => r.length));
  if (!줄들.length || !폭) return undefined;
  const rows = 줄들.map((r) => Array.from({ length: 폭 }, (_, i) => r[i] ?? ''));
  // 가로·세로가 겹친 합침은 한 칸으로 합쳐 둔다
  const 합 = new Map<string, { row: number; col: number; rowspan?: number; colspan?: number }>();
  for (const m of merges) {
    const k = `${m.row},${m.col}`;
    합.set(k, { ...합.get(k), ...m });
  }
  return { kind: 'table', rows, ...(합.size ? { merges: [...합.values()] } : {}), repeat_header: false } as 블록;
}

// ── XLSX ───────────────────────────────────────────────────────────────────

const 최대줄 = 200, 최대칸 = 30;
const 열번호 = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
function 자리(ref: string): { r: number; c: number } | undefined {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  return m ? { r: Number(m[2]) - 1, c: 열번호(m[1]!) } : undefined;
}

function XLSX블록(바이트: Buffer): 옮긴블록 {
  const z = zip읽기(바이트);
  const 책 = parseXml(z.글('xl/workbook.xml')!).root;
  const rels = 관계(z.글('xl/_rels/workbook.xml.rels'), 'xl');
  const 나눔글 = z.글('xl/sharedStrings.xml');
  const 나눔: string[] = 나눔글
    ? findAll(parseXml(나눔글).root, 'si').map((si) => findAll(si, 't').map((t) => 맨글(t)).join(''))
    : [];
  // 날짜 서식 (기본 14~22, 사용자 서식에 y·m·d)
  const 날짜서식 = new Set<number>();
  const 꼴글 = z.글('xl/styles.xml');
  if (꼴글) {
    const 꼴 = parseXml(꼴글).root;
    const 사용자 = new Map(findAll(꼴, 'numFmt').map((n) => [Number(getAttr(n, 'numFmtId')), getAttr(n, 'formatCode') ?? '']));
    const xfs = findAll(꼴, 'cellXfs')[0];
    childrenNamed(xfs ?? 꼴, 'xf').forEach((xf, i) => {
      const id = Number(getAttr(xf, 'numFmtId') ?? 0);
      if ((id >= 14 && id <= 22) || /[yd]|m{1,2}[^a-z]*d/i.test((사용자.get(id) ?? '').replace(/\[[^\]]*\]|"[^"]*"/g, ''))) 날짜서식.add(i);
    });
  }
  const 날짜 = (n: number) => {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
    return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`;
  };
  const 블록들: 블록[] = [];
  const 알림: string[] = [];
  for (const 시트 of findAll(책, 'sheet')) {
    const 이름 = getAttr(시트, 'name') ?? '시트';
    const 곳 = rels.get(getAttr(시트, 'r:id') ?? '');
    const xml = 곳 ? z.글(곳) : undefined;
    if (!xml) continue;
    const 뿌리 = parseXml(xml).root;
    const 칸: Map<string, string> = new Map();
    let 끝줄 = -1, 끝칸 = -1, 잘림 = false;
    for (const c of findAll(뿌리, 'c')) {
      const 곳 = 자리(getAttr(c, 'r') ?? '');
      if (!곳) continue;
      if (곳.r >= 최대줄 || 곳.c >= 최대칸) { 잘림 = true; continue; }
      const t = getAttr(c, 't');
      const v = firstChildNamed(c, 'v');
      let 값 = '';
      if (t === 's') 값 = 나눔[Number(v ? 맨글(v) : -1)] ?? '';
      else if (t === 'inlineStr') 값 = findAll(c, 't').map((x) => 맨글(x)).join('');
      else if (t === 'b') 값 = v && 맨글(v) === '1' ? 'TRUE' : 'FALSE';
      else if (v) {
        const 수 = 맨글(v);
        값 = t !== 'str' && t !== 'e' && 날짜서식.has(Number(getAttr(c, 's') ?? -1)) && /^\d+(\.\d+)?$/.test(수) ? 날짜(Number(수)) : 수;
      }
      if (!값) continue;
      칸.set(`${곳.r},${곳.c}`, 값);
      끝줄 = Math.max(끝줄, 곳.r); 끝칸 = Math.max(끝칸, 곳.c);
    }
    if (끝줄 < 0) continue;
    const rows = Array.from({ length: 끝줄 + 1 }, (_, r) => Array.from({ length: 끝칸 + 1 }, (_, c) => 칸.get(`${r},${c}`) ?? ''));
    const merges = findAll(뿌리, 'mergeCell').flatMap((m) => {
      const [a, b] = (getAttr(m, 'ref') ?? '').split(':');
      const p = 자리(a ?? ''), q = 자리(b ?? '');
      if (!p || !q || q.r > 끝줄 || q.c > 끝칸) return [];
      return [{ row: p.r, col: p.c, ...(q.r > p.r ? { rowspan: q.r - p.r + 1 } : {}), ...(q.c > p.c ? { colspan: q.c - p.c + 1 } : {}) }];
    });
    블록들.push({ kind: 'heading', text: 그대로(이름), size: 13 } as 블록);
    블록들.push({ kind: 'table', rows: rows.map((r) => r.map(그대로)), ...(merges.length ? { merges } : {}), repeat_header: false, cell_size: 9 } as 블록);
    if (잘림) 알림.push(`「${이름}」 시트는 ${최대줄}줄 × ${최대칸}칸까지만 옮겼다`);
  }
  알림.push('셀 수식은 계산된 값만 옮겼다. 숫자 서식(쉼표·%)은 안 옮겼다');
  return { 블록들, 알림 };
}

/** 요소 안 글 (XML 이스케이프를 푼다) */
function 맨글(el: ElementNode): string {
  return el.children.map((x) => (x.kind === 'text' ? x.raw : x.kind === 'element' ? 맨글(x) : ''))
    .join('').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

// ── PDF ────────────────────────────────────────────────────────────────────

interface PDF객체 { 사전: string; 몸?: Buffer }

/** 객체를 다 모은다 — 객체 묶음(ObjStm) 안의 것까지 */
function PDF객체들(b: Buffer): Map<number, PDF객체> {
  const 글 = b.toString('latin1');
  const 들 = new Map<number, PDF객체>();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(글))) {
    const 시작 = m.index + m[0].length;
    const 끝 = 글.indexOf('endobj', 시작);
    if (끝 < 0) break;
    const 속 = 글.slice(시작, 끝);
    const s = 속.search(/\bstream\r?\n/);
    if (s >= 0) {
      const 사전 = 속.slice(0, s);
      const 몸시작 = 시작 + s + (속[s + 6] === '\r' ? 8 : 7);
      const 길이 = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(사전)?.[1] ?? NaN);
      const 몸끝 = Number.isFinite(길이) ? 몸시작 + 길이 : 시작 + 속.lastIndexOf('endstream');
      들.set(Number(m[1]), { 사전, 몸: b.subarray(몸시작, 몸끝) });
    } else 들.set(Number(m[1]), { 사전: 속 });
    re.lastIndex = 끝;
  }
  // /Length 가 간접 참조면 endstream 으로 다시 자른다
  for (const [, o] of 들) {
    if (o.몸 && /\/Length\s+\d+\s+\d+\s+R/.test(o.사전)) {
      const i = o.몸.indexOf('endstream');
      if (i >= 0) o.몸 = o.몸.subarray(0, i);
    }
  }
  for (const [, o] of [...들]) {
    if (!/\/Type\s*\/ObjStm/.test(o.사전) || !o.몸) continue;
    const 풀린 = 흐름풀기(o).toString('latin1');
    const n = Number(/\/N\s+(\d+)/.exec(o.사전)?.[1] ?? 0);
    const 처음 = Number(/\/First\s+(\d+)/.exec(o.사전)?.[1] ?? 0);
    const 수들 = 풀린.slice(0, 처음).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const 번 = 수들[2 * i]!, 자 = 처음 + 수들[2 * i + 1]!;
      const 다음 = i + 1 < n ? 처음 + 수들[2 * i + 3]! : 풀린.length;
      if (!들.has(번)) 들.set(번, { 사전: 풀린.slice(자, 다음) });
    }
  }
  return 들;
}

function 흐름풀기(o: PDF객체): Buffer {
  if (!o.몸) return Buffer.alloc(0);
  if (!/\/Filter\s*(\[\s*)?\/FlateDecode/.test(o.사전)) return o.몸;
  try { return zlib.inflateSync(o.몸); } catch { try { return zlib.inflateSync(o.몸, { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch { return Buffer.alloc(0); } }
}

const 참조 = (s: string, 열쇠: string) => {
  const m = new RegExp(`/${열쇠}\\s+(\\d+)\\s+\\d+\\s+R`).exec(s);
  return m ? Number(m[1]) : undefined;
};
/** `/열쇠 << … >>` 의 안 (괄호 짝을 맞춰) 또는 간접 참조면 그 객체 사전 */
function 안사전(들: Map<number, PDF객체>, s: string, 열쇠: string): string | undefined {
  const i = s.search(new RegExp(`/${열쇠}\\s*(<<|\\d+\\s+\\d+\\s+R)`));
  if (i < 0) return undefined;
  const 뒤 = s.slice(i + 열쇠.length + 1).trimStart();
  if (!뒤.startsWith('<<')) { const r = /^(\d+)\s+\d+\s+R/.exec(뒤); return r ? 들.get(Number(r[1]))?.사전 : undefined; }
  let 깊이 = 0;
  for (let k = 0; k < 뒤.length - 1; k++) {
    if (뒤[k] === '<' && 뒤[k + 1] === '<') { 깊이++; k++; } else if (뒤[k] === '>' && 뒤[k + 1] === '>') { 깊이--; k++; if (깊이 === 0) return 뒤.slice(2, k - 1); }
  }
  return undefined;
}

/** ToUnicode CMap → 코드 → 글. 코드 길이(바이트)도 */
function CMap읽기(글: string): { 표: Map<number, string>; 폭: number } {
  const 표 = new Map<number, string>();
  let 폭 = 1;
  const 범 = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(글);
  if (범) { const h = /<([0-9a-fA-F]+)>/.exec(범[1]!); if (h) 폭 = h[1]!.length / 2; }
  const 유 = (h: string) => { let s = ''; for (let i = 0; i + 4 <= h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };
  for (const 덩 of 글.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of 덩[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) 표.set(parseInt(m[1]!, 16), 유(m[2]!));
  }
  for (const 덩 of 글.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of 덩[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const a = parseInt(m[1]!, 16), z = parseInt(m[2]!, 16);
      if (z - a > 65535) continue;
      if (m[4] !== undefined) {
        const 시작 = parseInt(m[4], 16);
        const 길 = m[4].length;
        for (let c = a; c <= z; c++) 표.set(c, 유((시작 + c - a).toString(16).padStart(길, '0')));
      } else {
        const 들 = [...m[5]!.matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => 유(x[1]!));
        들.forEach((s, k) => 표.set(a + k, s));
      }
    }
  }
  return { 표, 폭 };
}

/** 내용 흐름 낱말 쪼개기 */
function* 낱말들(s: string): Generator<{ 갈래: 'op' | 'num' | 'str' | 'name' | 'arr' | 'other'; 값: string | Buffer | (string | Buffer | number)[] }> {
  let i = 0;
  const 문자열 = (): Buffer => {
    let 깊이 = 1; const 바: number[] = []; i++;
    while (i < s.length && 깊이 > 0) {
      const c = s[i]!;
      if (c === '\\') {
        const n = s[i + 1]!;
        const 바꿈: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
        if (n in 바꿈) { 바.push(바꿈[n]!); i += 2; continue; }
        if (/[0-7]/.test(n)) { const m = /^[0-7]{1,3}/.exec(s.slice(i + 1))![0]; 바.push(parseInt(m, 8) & 255); i += 1 + m.length; continue; }
        if (n === '\r' || n === '\n') { i += n === '\r' && s[i + 2] === '\n' ? 3 : 2; continue; }
        바.push(n.charCodeAt(0)); i += 2; continue;
      }
      if (c === '(') 깊이++;
      if (c === ')') { 깊이--; if (깊이 === 0) { i++; break; } }
      바.push(c.charCodeAt(0) & 255); i++;
    }
    return Buffer.from(바);
  };
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c === '(') { yield { 갈래: 'str', 값: 문자열() }; continue; }
    if (c === '<' && s[i + 1] !== '<') {
      const j = s.indexOf('>', i);
      const h = s.slice(i + 1, j).replace(/\s/g, '');
      yield { 갈래: 'str', 값: Buffer.from(h.length % 2 ? `${h}0` : h, 'hex') }; i = j + 1; continue;
    }
    if (c === '[') {
      const 배: (string | Buffer | number)[] = []; i++;
      while (i < s.length && s[i] !== ']') {
        const d = s[i]!;
        if (/\s/.test(d)) { i++; continue; }
        if (d === '(') { 배.push(문자열()); continue; }
        if (d === '<') { const j = s.indexOf('>', i); const h = s.slice(i + 1, j).replace(/\s/g, ''); 배.push(Buffer.from(h.length % 2 ? `${h}0` : h, 'hex')); i = j + 1; continue; }
        const m = /^[-+]?\d*\.?\d+/.exec(s.slice(i, i + 32));
        if (m) { 배.push(Number(m[0])); i += m[0].length; continue; }
        i++;
      }
      i++; yield { 갈래: 'arr', 값: 배 }; continue;
    }
    if (c === '/') { const m = /^\/[^\s/<>[\]()%{}]*/.exec(s.slice(i, i + 128))!; yield { 갈래: 'name', 값: m[0].slice(1) }; i += m[0].length; continue; }
    if (c === '<' || c === '>') { i += 2; yield { 갈래: 'other', 값: c }; continue; }
    const 수 = /^[-+]?\d*\.?\d+/.exec(s.slice(i, i + 32));
    if (수) { yield { 갈래: 'num', 값: 수[0] }; i += 수[0].length; continue; }
    const 말 = /^[A-Za-z'"*]+[0-9]?\*?/.exec(s.slice(i, i + 16));
    if (말) {
      if (말[0] === 'BI') { const e = s.indexOf('EI', i); i = e < 0 ? s.length : e + 2; continue; }   // 안에 박힌 그림은 건너뛴다
      yield { 갈래: 'op', 값: 말[0] }; i += 말[0].length; continue;
    }
    i++;
  }
}

function PDF블록(b: Buffer): 옮긴블록 {
  const 알림: string[] = [];
  const 들 = PDF객체들(b);
  if ([...들.values()].some((o) => /\/Filter\s*\/Standard/.test(o.사전)) || /\/Encrypt\s+\d+\s+\d+\s+R/.test(b.toString('latin1', Math.max(0, b.length - 4096)))) {
    throw new Error('암호가 걸린 PDF 다 — 풀어서 다시 저장한 뒤 열어라');
  }
  // 쪽 차례 — 뿌리의 Pages 나무를 따라간다
  const 쪽들: number[] = [];
  const 뿌리 = [...들.entries()].find(([, o]) => /\/Type\s*\/Catalog/.test(o.사전));
  const 내려가기 = (n: number, 본 = new Set<number>()) => {
    if (본.has(n)) return; 본.add(n);
    const o = 들.get(n);
    if (!o) return;
    if (/\/Type\s*\/Page\b/.test(o.사전)) { 쪽들.push(n); return; }
    const 아이 = /\/Kids\s*\[([^\]]*)\]/.exec(o.사전);
    for (const m of 아이?.[1]?.matchAll(/(\d+)\s+\d+\s+R/g) ?? []) 내려가기(Number(m[1]), 본);
  };
  const 쪽뿌리 = 뿌리 ? 참조(뿌리[1].사전, 'Pages') : undefined;
  if (쪽뿌리 !== undefined) 내려가기(쪽뿌리);
  if (!쪽들.length) for (const [n, o] of 들) if (/\/Type\s*\/Page\b/.test(o.사전)) 쪽들.push(n);

  type 글꼴뜻 = { 표: Map<number, string>; 폭: number } | null;
  const 글꼴표 = new Map<number, 글꼴뜻>();
  const 글꼴 = (n: number): 글꼴뜻 => {
    if (!글꼴표.has(n)) {
      const o = 들.get(n);
      const tu = o ? 참조(o.사전, 'ToUnicode') : undefined;
      const 흐름 = tu !== undefined ? 들.get(tu) : undefined;
      글꼴표.set(n, 흐름 ? CMap읽기(흐름풀기(흐름).toString('latin1')) : null);
    }
    return 글꼴표.get(n)!;
  };
  const 블록들: 블록[] = [];
  let 글자수 = 0;
  쪽들.forEach((쪽, 몇) => {
    const o = 들.get(쪽)!;
    // 자원은 쪽에 없으면 위(부모)에서 물려받는다
    let 자원: string | undefined;
    for (let p: number | undefined = 쪽, k = 0; p !== undefined && !자원 && k < 20; p = 참조(들.get(p)?.사전 ?? '', 'Parent'), k++) {
      자원 = 안사전(들, 들.get(p)?.사전 ?? '', 'Resources');
    }
    const 글꼴사전 = 자원 ? 안사전(들, 자원, 'Font') ?? '' : '';
    const 이름글꼴 = new Map([...글꼴사전.matchAll(/\/([^\s/]+)\s+(\d+)\s+\d+\s+R/g)].map((m) => [m[1]!, Number(m[2])]));
    const 내용들 = /\/Contents\s*\[([^\]]*)\]/.exec(o.사전)?.[1]?.match(/\d+(?=\s+\d+\s+R)/g)?.map(Number)
      ?? (참조(o.사전, 'Contents') !== undefined ? [참조(o.사전, 'Contents')!] : []);
    const 흐름 = 내용들.map((n) => (들.get(n) ? 흐름풀기(들.get(n)!).toString('latin1') : '')).join('\n');
    const 줄들: string[] = [];
    let 줄 = '';
    let 지금글꼴: 글꼴뜻 = null;
    let y: number | undefined;
    const 쌓기: (string | number)[] = [];
    const 풀기 = (바: Buffer): string => {
      if (!지금글꼴) return 바.toString('latin1');
      let s = '';
      for (let i = 0; i + 지금글꼴.폭 <= 바.length; i += 지금글꼴.폭) {
        const 코드 = 지금글꼴.폭 === 2 ? 바.readUInt16BE(i) : 바[i]!;
        s += 지금글꼴.표.get(코드) ?? (지금글꼴.폭 === 1 ? String.fromCharCode(코드) : '');
      }
      return s;
    };
    const 새줄 = () => { if (줄.trim()) 줄들.push(줄.replace(/\s+$/, '')); 줄 = ''; };
    const 자리옮김 = (새y: number | undefined) => {
      if (새y !== undefined && y !== undefined && Math.abs(새y - y) > 1) 새줄();
      if (새y !== undefined) y = 새y;
    };
    let 쌓인수: number[] = [];
    for (const t of 낱말들(흐름)) {
      if (t.갈래 === 'num') { 쌓인수.push(Number(t.값)); continue; }
      if (t.갈래 === 'name') { 쌓기.push(t.값 as string); continue; }
      if (t.갈래 === 'str' || t.갈래 === 'arr') { 쌓기.push(t.갈래 === 'str' ? '\u0000STR' : '\u0000ARR'); (쌓기 as unknown[]).push(t.값); continue; }
      if (t.갈래 !== 'op') continue;
      const op = t.값 as string;
      if (op === 'Tf') { const 이름 = [...쌓기].reverse().find((x) => typeof x === 'string' && !x.startsWith('\u0000')) as string | undefined; const n = 이름 ? 이름글꼴.get(이름) : undefined; 지금글꼴 = n !== undefined ? 글꼴(n) : null; }
      else if (op === 'Tm' && 쌓인수.length >= 6) 자리옮김(쌓인수[쌓인수.length - 1]);
      else if ((op === 'Td' || op === 'TD') && 쌓인수.length >= 2) { const dy = 쌓인수[쌓인수.length - 1]!; if (Math.abs(dy) > 1) 새줄(); if (y !== undefined) y += dy; }
      else if (op === 'T*' || op === "'" || op === '"') 새줄();
      else if (op === 'ET') { /* 줄은 자리로 가른다 */ }
      if (op === 'Tj' || op === "'" || op === '"') {
        const i = (쌓기 as unknown[]).lastIndexOf('\u0000STR');
        if (i >= 0) 줄 += 풀기((쌓기 as unknown[])[i + 1] as Buffer);
      } else if (op === 'TJ') {
        const i = (쌓기 as unknown[]).lastIndexOf('\u0000ARR');
        if (i >= 0) for (const x of (쌓기 as unknown[])[i + 1] as (Buffer | number)[]) {
          if (typeof x === 'number') { if (x < -250 && !/\s$/.test(줄)) 줄 += ' '; } else 줄 += 풀기(x);
        }
      }
      쌓기.length = 0; 쌓인수 = [];
    }
    새줄();
    if (몇 > 0 && 블록들.length) 블록들.push({ kind: 'page_break' } as 블록);
    for (const l of 줄들) { 블록들.push({ kind: 'body', text: 그대로(l), indent: false } as 블록); 글자수 += l.length; }
  });
  if (글자수 === 0) {
    throw new Error(`PDF 에서 글을 하나도 못 뽑았다 (${쪽들.length}쪽) — 스캔한 그림 PDF 로 보인다. 이 도구는 OCR(그림 속 글 읽기)을 하지 않는다`);
  }
  알림.push(`PDF ${쪽들.length}쪽의 글만 옮겼다 — 줄 하나가 문단 하나다. 표·그림·글꼴은 안 옮겼다`);
  return { 블록들, 알림 };
}
