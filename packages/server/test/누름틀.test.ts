/**
 * **누름틀(CLICK_HERE)** — 읽을 때 드러내고, `fill` 의 이름으로 채운다.
 *
 * 누름틀이 든 공개 표본이 없어, 빈 기준 파일에 실물 짜임(드라이브 교무·학사 문서 3편에서 본 꼴)을 그대로 끼워 만든다.
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HwpxContainer } from '@hwpx/container';
import { 문서 } from '@hwpx/doc';
import { 도구부르기, 문서방 } from '../src/index.js';

const sc = (r: { structuredContent?: Record<string, unknown> }) => r.structuredContent as Record<string, unknown>;
const 뿌리 = path.resolve(__dirname, '../../..');

const 틀 = (id: number, 이름: string, 안내: string, 값?: string) =>
  `<hp:ctrl><hp:fieldBegin id="${id}" type="CLICK_HERE" name="${이름}" editable="1" dirty="1" zorder="-1" fieldid="627272811">`
  + `<hp:parameters cnt="2" name=""><hp:integerParam name="Prop">9</hp:integerParam>`
  + `<hp:stringParam name="Command" xml:space="preserve">Clickhere:set:42:Direction:wstring:${안내.length}:${안내} HelpState:wstring:0:  </hp:stringParam>`
  + `</hp:parameters></hp:fieldBegin></hp:ctrl>${값 === undefined ? '' : `<hp:t>${값}</hp:t>`}`
  + `<hp:ctrl><hp:fieldEnd beginIDRef="${id}" fieldid="627272811"/></hp:ctrl>`;

function 누름틀문서(): string {
  const c = HwpxContainer.open(fs.readFileSync(path.join(뿌리, '자료', '기준파일', 'ref-blank.hwpx')));
  const xml = c.readText('Contents/section0.xml');
  const 빈런 = '<hp:run charPrIDRef="0"><hp:t/></hp:run>';
  expect(xml.lastIndexOf(빈런)).toBeGreaterThan(0);
  const 새런 = `<hp:run charPrIDRef="0"><hp:t>성명: </hp:t>${틀(100, 'NAME1', '이름 입력')}<hp:t> 학년: </hp:t>${틀(101, 'GRADE', '', '3')}`
    + `<hp:t> 확인: </hp:t>${틀(102, 'NAME1', '이름 입력')}<hp:t>(서명)</hp:t></hp:run>`;
  const i = xml.lastIndexOf(빈런);
  c.writeText('Contents/section0.xml', xml.slice(0, i) + 새런 + xml.slice(i + 빈런.length));
  const 곳 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), '누름틀-')), 'a.hwpx');
  fs.writeFileSync(곳, c.save());
  return 곳;
}

describe('누름틀', () => {
  it('**전체 읽기에 이름·값·안내를 싣는다** (없으면 안 싣는다)', async () => {
    const 방 = new 문서방();
    const doc_id = sc(await 도구부르기('open_document', { path: 누름틀문서() }, 방))['doc_id'] as string;
    const r = sc(await 도구부르기('get_content', { doc_id }, 방));
    const 틀들 = r['fields'] as { name: string; value: string; guide?: string; id: string }[];
    expect(틀들.map((f) => f.name)).toEqual(['NAME1', 'GRADE', 'NAME1']);
    expect(틀들[0]).toMatchObject({ value: '', guide: '이름 입력' });
    expect(틀들[1]).toMatchObject({ value: '3' });
    expect(틀들[1]!.guide).toBeUndefined();
    expect(틀들[0]!.id).toMatch(/^p_/);
    const 빈 = sc(await 도구부르기('create_document', {}, 방))['doc_id'] as string;
    expect('fields' in sc(await 도구부르기('get_content', { doc_id: 빈 }, 방))).toBe(false);
  });

  it('**fill 의 find 에 이름을 주면 채운다 — 같은 이름은 다, 빈 누름틀은 글자 칸을 만든다**', async () => {
    const 방 = new 문서방();
    const 곳 = 누름틀문서();
    const doc_id = sc(await 도구부르기('open_document', { path: 곳 }, 방))['doc_id'] as string;
    const r = sc(await 도구부르기('edit', { doc_id, edits: [
      { op: 'fill', find: 'NAME1', text: '홍길동' },
      { op: 'fill', find: 'GRADE', text: '6' },
    ] }, 방));
    expect(r['ok'], JSON.stringify(r)).toBe(true);
    expect((r['results'] as { note: string }[])[0]!.note).toMatch(/2곳/);
    const 글 = sc(await 도구부르기('get_content', { doc_id }, 방))['text'] as string;
    expect(글).toContain('성명: 홍길동 학년: 6 확인: 홍길동(서명)');
    // 저장하고 다시 열어도 누름틀 짜임(시작·끝 표시)이 남고 값이 그 사이에 있다
    const 낼곳 = path.join(path.dirname(곳), 'b.hwpx');
    expect(sc(await 도구부르기('save_document', { doc_id, path: 낼곳 }, 방))['ok']).toBe(true);
    const d = 문서.열기(fs.readFileSync(낼곳));
    expect(d.누름틀들.map((f) => [f.이름, f.값])).toEqual([['NAME1', '홍길동'], ['GRADE', '6'], ['NAME1', '홍길동']]);
  });

  it('누름틀 이름이 아니면 라벨로 찾는다 (전과 같다)', async () => {
    const 방 = new 문서방();
    const doc_id = sc(await 도구부르기('open_document', { path: 누름틀문서() }, 방))['doc_id'] as string;
    const r = sc(await 도구부르기('edit', { doc_id, edits: [{ op: 'fill', find: '없는이름', text: 'x' }] }, 방));
    expect(r['ok']).toBe(false);
  });
});
