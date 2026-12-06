/**
 * **DOCX·XLSX·PDF 를 열어 HWPX 로 옮긴다** (`open_document`, 0.16.0, kordoc 참조).
 * DOCX·XLSX 는 시험 안에서 zip 을 짓는다. PDF 는 Edge 로 인쇄한 `자료/기준파일/ref-print.pdf`(한국어 2쪽).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createEntry, writeZip } from '@hwpx/container';
import { 도구부르기, 문서방 } from '../src/index.js';
import { 남의문서종류, 남의문서블록 } from '../src/남의문서.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;
const zip = (파일: Record<string, string | Buffer>) => {
  const entries = Object.entries(파일).map(([n, d]) => createEntry(n, Buffer.isBuffer(d) ? d : Buffer.from(d, 'utf8')));
  return writeZip({ entries, byName: new Map(entries.map((e) => [e.name, e])), comment: Buffer.alloc(0) });
};

/** 1×1 PNG */
function 점PNG(): Buffer {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const 덩 = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(1, 0); ih.writeUInt32BE(1, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 덩('IHDR', ih), 덩('IDAT', zlib.deflateSync(Buffer.from([0, 255, 0, 0]))), 덩('IEND', Buffer.alloc(0))]);
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="r" xmlns:wp="wp" xmlns:a="a"';
const 워드 = () => zip({
  'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>`
    + '<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>운동회 계획</w:t></w:r></w:p>'
    + '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>1. 목적</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t xml:space="preserve">학생 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>체력</w:t></w:r><w:r><w:t>을 기른다 &amp; 즐긴다.</w:t></w:r></w:p>'
    + '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>일시: 2026. 5. 1.(금)</w:t></w:r></w:p>'
    + '<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>우천 시 체육관</w:t></w:r></w:p>'
    + '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>예산</w:t></w:r></w:p></w:tc></w:tr>'
    + '<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>간식</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>300,000</w:t></w:r></w:p></w:tc></w:tr>'
    + '<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p><w:r><w:t>100,000</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
    + '<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1270000" cy="1270000"/><a:graphic><a:blip r:embed="rId9"/></a:graphic></wp:inline></w:drawing></w:r></w:p>'
    + '</w:body></w:document>',
  'word/_rels/document.xml.rels': '<?xml version="1.0"?><Relationships><Relationship Id="rId9" Target="media/image1.png"/></Relationships>',
  'word/media/image1.png': 점PNG(),
});
const 엑셀 = () => zip({
  'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns:r="r"><sheets><sheet name="학생 명부" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<?xml version="1.0"?><sst><si><t>이름</t></si><si><t>생일</t></si><si><r><t>김</t></r><r><t>교사</t></r></si><si><t>합계</t></si></sst>',
  'xl/styles.xml': '<?xml version="1.0"?><styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>46082</v></c></row>'
    + '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3"><f>1+1</f><v>2</v></c></row>'
    + '</sheetData><mergeCells><mergeCell ref="A3:B3"/></mergeCells></worksheet>',
});

describe('어떤 문서인가', () => {
  it('zip 속 이름과 앞 바이트로 가른다 (HWPX 는 아니다)', () => {
    expect(남의문서종류(워드())).toBe('docx');
    expect(남의문서종류(엑셀())).toBe('xlsx');
    expect(남의문서종류(fs.readFileSync(path.resolve(__dirname, '../../../자료/기준파일/ref-print.pdf')))).toBe('pdf');
    expect(남의문서종류(fs.readFileSync(path.resolve(__dirname, '../../../자료/기준파일/ref-blank.hwpx')))).toBeUndefined();
  });
});

describe('블록으로', () => {
  it('DOCX — 제목·소제목·굵은 조각·목록 단계·합친 표·그림', () => {
    const { 블록들, 알림 } = 남의문서블록('docx', 워드());
    expect(블록들.map((b) => b.kind)).toEqual(['title', 'heading', 'body', 'outline', 'table', 'image']);
    expect((블록들[2] as { text: string }).text).toBe('학생 **체력**을 기른다 & 즐긴다.');
    expect((블록들[3] as { items: { level: number }[] }).items.map((x) => x.level)).toEqual([1, 2]);
    const 표 = 블록들[4] as { rows: string[][]; merges: object[] };
    expect(표.rows).toEqual([['예산', ''], ['간식', '300,000'], ['', '100,000']]);
    expect(표.merges).toEqual(expect.arrayContaining([{ row: 0, col: 0, colspan: 2 }, { row: 1, col: 0, rowspan: 2 }]));
    expect((블록들[5] as { width: number }).width).toBe(100);
    expect(알림.join()).toContain('그림 1개를 옮겼다');
  });
  it('XLSX — 시트 이름 소제목, 공유 글·날짜 서식·수식 값·합친 칸', () => {
    const { 블록들 } = 남의문서블록('xlsx', 엑셀());
    expect(블록들[0]).toMatchObject({ kind: 'heading', text: '학생 명부' });
    expect(블록들[1]).toMatchObject({ kind: 'table', rows: [['이름', '생일', ''], ['김교사', '2026. 3. 1.', ''], ['합계', '', '2']], merges: [{ row: 2, col: 0, colspan: 2 }] });
  });
  it('PDF — 한국어 글을 줄마다, 쪽은 나눔으로', () => {
    const { 블록들 } = 남의문서블록('pdf', fs.readFileSync(path.resolve(__dirname, '../../../자료/기준파일/ref-print.pdf')));
    const 글 = 블록들.map((b) => (b.kind === 'body' ? (b as { text: string }).text : `[${b.kind}]`));
    expect(글).toEqual(['2026학년도 안전 교육 계획', '1. 목적: 학생의 안전 의식을 높인다.', '2. 일시: 2026. 3. 2.(월) 09:00~12:00', 'Page two follows.', '[page_break]', '둘째 쪽 글입니다.']);
  });
  it('글 없는 PDF 는 OCR 을 안 한다고 말한다', () => {
    const 빈 = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R>>endobj\n%%EOF', 'latin1');
    expect(() => 남의문서블록('pdf', 빈)).toThrow(/OCR/);
  });
});

describe('open_document 로 연다', () => {
  for (const [이름, 바] of [['계획.docx', 워드], ['명부.xlsx', 엑셀], ['인쇄.pdf', () => fs.readFileSync(path.resolve(__dirname, '../../../자료/기준파일/ref-print.pdf'))]] as const) {
    it(`${이름} → HWPX 로 열고, 원본 옆 .hwpx 로 저장한다`, async () => {
      const 곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-남의-'));
      const 원본 = path.join(곳, 이름);
      fs.writeFileSync(원본, 바());
      const 방 = new 문서방();
      const o = await 도구부르기('open_document', { path: 원본 }, 방);
      expect(o.isError, o.content[0]!.text).toBeFalsy();
      expect(o.content[0]!.text).toContain('HWPX 로 옮겼다');
      const doc_id = sc(o)['doc_id'] as string;
      const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
      expect(글.length).toBeGreaterThan(5);
      const s = sc(await 도구부르기('save_document', { doc_id }, 방));
      expect(s['ok'], JSON.stringify(s)).toBe(true);
      expect(String(s['path'])).toMatch(/\.hwpx$/);
      expect(fs.existsSync(원본)).toBe(true);
      fs.rmSync(곳, { recursive: true, force: true });
    });
  }
});
