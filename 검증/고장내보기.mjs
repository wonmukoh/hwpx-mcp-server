/**
 * **검사식도 의심한다** (작성지침 9항).
 *
 * 시험이 첫 시도에 다 통과하면 그럴수록 의심해야 한다.
 * 아무것도 안 보고 통과하는 시험은 없는 것만 못하다 —
 * 있으면 "확인했다" 는 착각까지 준다.
 *
 * 여기서는 소스를 **일부러 고장 내고** 시험이 실제로 실패하는지 본다.
 * 고장 냈는데 통과하면, 그 시험은 그것을 안 보고 있다는 뜻이다.
 *
 *   node 검증/고장내보기.mjs
 *
 * 소스는 반드시 되돌린다 (끝에서도, 도중에 죽어도).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 뿌리 = path.dirname(여기);
process.chdir(뿌리);

/**
 * 고장 목록 — `[이름, 파일, 원래글, 고장난글, 이걸 잡아야 하는 시험]`
 *
 * **원래글이 소스에 두 군데 있으면 안 된다.** `replace` 는 첫 자리만 갈아 끼우니,
 * 겨눈 곳이 아닌 데가 고장 나고도 시험은 빨개진다 — 초록이 아니라 **거짓 빨강**
 * 이고, 「이걸 잡는다」고 적어 둔 말이 거짓이 된다. 아래에서 자리 수를 세어
 * 여럿이면 멈춘다 (2026-09-10 에 넣었더니 그 자리에서 열 가지가 걸렸다).
 *
 * 줄 하나로 못 좁히면 **줄 배열**로 준다 — 여러 줄을 이어 붙여 겨눈다.
 * 표에서 줄을 넣는 자리와 빼는 자리처럼, 앞뒤가 글자까지 같은 곳이 있다.
 */
const 줄잇기 = (v) => (Array.isArray(v) ? v.join(String.fromCharCode(10)) : v);
const 고장들 = [
  [
    'edit 이 insert_col 을 받고도 아무것도 안 한다 (조용한 무동작)',
    'packages/server/src/도구.ts',
    '      const 넣기 = t.value.칸넣기(e.at ?? t.value.칸수, e.count ?? 1);',
    '      const 넣기 = { ok: true, value: { 넣은수: 0 } } as const;',
    'packages/server',
  ],
  [
    'merge_cells 가 colspan·rowspan 을 무시한다 (합쳤다면서 안 합친다)',
    'packages/server/src/도구.ts',
    '      const 합 = t.value.합치기(자리.value.row, 자리.value.col, e.rowspan ?? 1, e.colspan ?? 1);',
    '      const 합 = t.value.합치기(자리.value.row, 자리.value.col, 1, 1);',
    'packages/server',
  ],
  [
    'split_table 이 at 을 무시한다 (엉뚱한 자리에서 가른다)',
    'packages/server/src/도구.ts',
    '      const 뗀것 = t.value.줄떼어내기(e.at);',
    '      const 뗀것 = t.value.줄떼어내기(1);',
    'packages/server',
  ],
  [
    'join_tables 가 아무것도 안 붙인다 (붙였다면서 표가 둘로 남는다)',
    'packages/server/src/도구.ts',
    '      const 붙임 = 위.value.이어붙이기(아래.value);',
    '      const 붙임 = { ok: true, value: { 붙인줄: 0 } } as const;',
    'packages/server',
  ],
  [
    '링크에 fieldEnd 를 안 붙인다 (링크가 문서 끝까지 이어진다)',
    'packages/doc/src/본문.ts',
    '      insertAfter(가운데, 끝런);',
    '      void 끝런;',
    'packages/doc',
  ],
  [
    'fieldEnd 가 딴 id 를 가리킨다 (한글이 짝을 못 맺는다)',
    'packages/doc/src/본문.ts',
    "      appendChild(끝틀, createElement('hp:fieldEnd', { beginIDRef: 시작id, fieldid: 밭id }));",
    "      appendChild(끝틀, createElement('hp:fieldEnd', { beginIDRef: '1', fieldid: '2' }));",
    'packages/doc',
  ],
  [
    '주소를 Command 에만 넣는다 (링크는 남고 주소가 사라진다)',
    'packages/doc/src/본문.ts',
    "      셈('hp:stringParam', 'Path', 주소);",
    "      셈('hp:stringParam', 'Path', '');",
    'packages/doc',
  ],
  [
    '밭 id 를 쓰인 것과 무관하게 정한다 (이미 있는 것과 겹친다)',
    'packages/doc/src/문서.ts',
    '      if (Number.isFinite(n) && n >= 다음) 다음 = n + 1;',
    '      void n;',
    'packages/doc',
  ],
  [
    '책갈피 이름이 겹쳐도 그냥 단다 (앞엣것을 가리키던 링크가 딴 데로 간다)',
    'packages/doc/src/문서.ts',
    '    if (this.책갈피들.includes(다듬)) {',
    '    if (false) {',
    'packages/doc',
  ],
  // ── 남은 일곱 (2026-09-10) ──────────────────────────────────────────────
  [
    '각주에 hp:autoNum 을 안 넣는다 (주는 달리고 번호가 안 보인다)',
    'packages/doc/src/본문.ts',
    '    appendChild(번호틀, 자동번호);',
    '    void 자동번호;',
    'packages/doc',
  ],
  [
    '미주도 hp:footNote 로 낸다 (문서 끝에 안 모이고 쪽 아래로 간다)',
    'packages/doc/src/본문.ts',
    "    const 갈래이름 = 설정.갈래 === '각주' ? 'hp:footNote' : 'hp:endNote';",
    "    const 갈래이름 = 'hp:footNote';",
    'packages/doc',
  ],
  [
    '주 스타일을 안 찾고 0번으로 둔다 (한글이 만든 것과 다른 값이 된다)',
    'packages/doc/src/문서.ts',
    "    const 서식 = this.머리.스타일찾기(갈래, 갈래 === '각주' ? 'Footnote' : 'Endnote');",
    '    const 서식 = {};',
    'packages/doc',
  ],
  [
    '주를 달 때 어구 뒤에 남은 글을 버린다 (본문 글이 조용히 사라진다)',
    'packages/doc/src/본문.ts',
    '        뒤글 = 글.slice(끝);',
    "        뒤글 = '';",
    'packages/doc',
  ],
  [
    '메모 몸통(subList)을 밭에 안 붙인다 (메모는 달리고 글이 없다)',
    'packages/doc/src/본문.ts',
    '      appendChild(밭, 목록);',
    '      void 목록;',
    'packages/doc',
  ],
  [
    '메모의 fieldEnd 가 딴 id 를 가리킨다 (한글이 메모를 문서 끝까지 이어 버린다)',
    'packages/doc/src/본문.ts',
    '        beginIDRef: 설정.시작id, fieldid: 설정.밭id,',
    "        beginIDRef: '1', fieldid: '2',",
    'packages/doc',
  ],
  [
    '메모 지은이 기본값을 사람 이름으로 둔다 (문서를 보내면 이름이 같이 간다)',
    'packages/doc/src/문서.ts',
    "  메모달기(id: string, 찾을글: string, 내용: string, 지은이 = 'hwpx-mcp'):",
    "  메모달기(id: string, 찾을글: string, 내용: string, 지은이 = '홍길동'):",
    'packages/doc',
  ],
  [
    '수식에 hp:script 를 안 넣는다 (개체는 생기고 식이 없다)',
    'packages/doc/src/본문.ts',
    '    appendChild(식, 본문);',
    '    void 본문;',
    'packages/doc',
  ],
  [
    '수식 높이를 0 으로 둔다 (한글이 식을 안 그린다)',
    'packages/doc/src/본문.ts',
    '    const 높이 = 1163;',
    '    const 높이 = 0;',
    'packages/doc',
  ],
  [
    '다단이 colCount 를 안 바꾼다 (나눴다면서 한 단이다)',
    'packages/doc/src/본문.ts',
    "    setAttr(c, 'colCount', String(단수));",
    "    setAttr(c, 'colCount', '1');",
    'packages/doc',
  ],
  [
    '다단 간격을 늘 0 으로 둔다 (두 단이 붙어 한 덩이로 보인다)',
    'packages/doc/src/본문.ts',
    "    setAttr(c, 'sameGap', String(새간격));",
    "    setAttr(c, 'sameGap', '0');",
    'packages/doc',
  ],
  [
    '개요를 켜도 type 을 NONE 으로 둔다 (수준만 적히고 번호가 안 붙는다)',
    'packages/doc/src/머리글.ts',
    "        const 종류 = 켬 ? 'OUTLINE' : 'NONE';",
    "        const 종류 = 'NONE';",
    'packages/doc',
  ],
  [
    '개요 수준을 1부터 적는다 (한글은 0부터 세니 한 칸씩 밀린다)',
    'packages/doc/src/머리글.ts',
    '        const 수준 = String(켬 ? 패치.개요수준 - 1 : 0);',
    '        const 수준 = String(패치.개요수준);',
    'packages/doc',
  ],
  [
    '타원의 중심을 (0,0) 에 둔다 (타원이 왼쪽 위로 쏠린다)',
    'packages/compose/src/조판.ts',
    "    끼우기('hc:center', w / 2, h / 2);",
    "    끼우기('hc:center', 0, 0);",
    'packages/compose',
  ],
  [
    '다각형을 첫 점으로 안 닫는다 (한 변이 뚫린 도형이 된다)',
    'packages/compose/src/조판.ts',
    "  끼우기('hc:pt', 첫[0], 첫[1]);",
    '  void 첫;',
    'packages/compose',
  ],
  [
    '다각형인데 이름을 안 바꾼다 (꼭짓점만 든 사각형이 된다)',
    'packages/compose/src/조판.ts',
    "  이름바꾸기(도형, 'hp:polygon');",
    "  이름바꾸기(도형, 'hp:rect');",
    'packages/compose',
  ],
  [
    '엮을 때 hp:ctrl 을 그냥 지나친다 (각주 글이 HTML 에서 통째로 사라진다)',
    'packages/render/src/엮기.ts',
    ["    case 'hp:ctrl':", '      return 조종엮기(것, c);'],
    ["    case 'hp:ctrl':", "      return '';"],
    'packages/render',
  ],
  [
    '수식을 글로도 안 남긴다 (못 그리는 김에 글까지 잃는다)',
    'packages/render/src/엮기.ts',
    "      return 식 === undefined ? '' : `<span class=\"수식\">${감싸기(textOf(식))}</span>`;",
    "      return '';",
    'packages/render',
  ],
  [
    '바탕쪽이 있는데 엮을 때 아무 말도 안 한다 (있던 글이 없어진 줄도 모른다)',
    'packages/render/src/엮기.ts',
    "  if (d.컨테이너.바탕쪽이름들().length > 0) c.못옮긴것.add('바탕쪽');",
    '  void d;',
    'packages/render',
  ],
  [
    '구역 둘이 바탕쪽 부품을 나눠 쓰게 한다 (**한글이 죽는다** — 못 여는 것보다 나쁘다)',
    'packages/doc/src/문서.ts',
    '      const 낸것 = this.통.바탕쪽더하기(xml, s.이름);',
    "      const 낸것 = 첫id === undefined ? this.통.바탕쪽더하기(xml, s.이름) "
      + ": { 이름: '', id: 첫id };",
    'packages/doc',
  ],
  [
    '바탕쪽 부품을 늘 첫 구역 앞에 둔다 (한글이 놓는 차례와 어긋난다)',
    'packages/doc/src/문서.ts',
    '      const 낸것 = this.통.바탕쪽더하기(xml, s.이름);',
    '      const 낸것 = this.통.바탕쪽더하기(xml, this.구역이름들[0] ?? s.이름);',
    'packages/doc',
  ],
  [
    '바탕쪽을 내고 masterPageCnt 를 안 세운다 (요소는 있는데 한글이 안 읽는다)',
    'packages/doc/src/본문.ts',
    "    setAttr(sp, 'masterPageCnt', String(childrenNamed(sp, 'hp:masterPage').length));",
    "    setAttr(sp, 'masterPageCnt', '0');",
    'packages/doc',
  ],
  [
    '바탕쪽 부품을 manifest 에 안 적는다 (한글이 부품을 못 찾는다)',
    'packages/hwpx/src/container.ts',
    ['      const 항목 = `<opf:item id="${id}" href="${이름}" media-type="application/xml"/>`;',
      '      hpf = hpf.replace(\'</opf:manifest>\', `${항목}</opf:manifest>`);',
      '      // **spine 에는 안 넣는다.** 넣으면 한글이 바탕쪽을 본문 차례에 끼워 읽는다.'],
    ['      const 항목 = `<opf:item id="${id}" href="${이름}" media-type="application/xml"/>`;',
      '      void 항목;',
      '      // **spine 에는 안 넣는다.** 넣으면 한글이 바탕쪽을 본문 차례에 끼워 읽는다.'],
    'packages/doc',
  ],
  [
    '바탕쪽을 spine 에도 넣는다 (한글이 본문 차례에 끼워 읽는다)',
    'packages/hwpx/src/container.ts',
    '      // **spine 에는 안 넣는다.** 넣으면 한글이 바탕쪽을 본문 차례에 끼워 읽는다.',
    '      hpf = hpf.replace(\'</opf:spine>\', `<opf:itemref idref="${id}" linear="yes"/></opf:spine>`);',
    'packages/doc',
  ],
  [
    '바탕쪽 글 자리를 0 으로 둔다 (한글이 넣는 값과 달라진다)',
    'packages/doc/src/문서.ts',
    '    textHeight: String(Math.max(0, Math.round(글높이))),',
    "    textHeight: '0',",
    'packages/doc',
  ],
  [
    '바탕쪽에 쪽 설정이 든 런도 넣는다 (쪽 설정이 둘인 문서가 된다)',
    'packages/doc/src/본문.ts',
    "      if (아이들.some((c) => c.name !== 'hp:t')) { removeNode(r); continue; }",
    "      if (아이들.some((c) => c.name !== 'hp:t')) { continue; }",
    'packages/doc',
  ],
  [
    '뼈대가 글상자 안 글을 안 준다 (절 제목이 통째로 안 보인다)',
    'packages/server/src/도구.ts',
    "        for (const dt of findAll(p.el, 'hp:drawText')) {",
    '        for (const dt of []) {',
    'packages/server',
  ],
  [
    '뼈대가 글상자 글을 어디서 온 것인지 안 밝힌다 (본문과 뒤섞여 보인다)',
    'packages/server/src/도구.ts',
    "              preview: 미리보기(new 문단(q, s.source).글.trim()), in_shape: true,",
    "              preview: 미리보기(new 문단(q, s.source).글.trim()),",
    'packages/server',
  ],
  [
    '「이미 같은 글」을 실패로 되돌린다 (고침 묶음이 거기서 죽는다)',
    'packages/doc/src/문서.ts',
    "    return this.남기기('글바꾸기', id, p.value.글바꾸기(새글));",
    ["    const r0 = p.value.글바꾸기(새글);",
      "    if (r0.ok && r0.value.바뀐수 === 0) return this.남기기('글바꾸기', id, 안됨('없다', 'x'));",
      "    return this.남기기('글바꾸기', id, r0);"],
    'packages/doc',
  ],
  [
    '각주·메모 글을 본문 글에 섞어 준다 (읽는 쪽이 본문인 줄 안다)',
    // 0.11.0 에서 전체 글을 `표글.ts` 가 낸다 — 곁글은 내려가면서 가른다
    'packages/server/src/표글.ts',
    "const 곁글뿌리 = (e: ElementNode) => e.name === 'hp:footNote' || e.name === 'hp:endNote'",
    "const 곁글뿌리 = (e: ElementNode) => e.name === 'hp:안걸림' || e.name === 'hp:안걸림2'",
    'packages/server',
  ],
  [
    'get_content 가 주를 안 준다 (넣어 놓고 되읽을 길이 없다)',
    'packages/server/src/도구.ts',
    '        const 주들 = 것.it.d.주들;',
    '        const 주들 = [];',
    'packages/server',
  ],
  [
    'get_content 가 메모를 안 준다 (넣어 놓고 되읽을 길이 없다)',
    'packages/server/src/도구.ts',
    '        const 메모들 = 것.it.d.메모들;',
    '        const 메모들 = [];',
    'packages/server',
  ],
  [
    '쪽 설정이 든 문단도 지운다 (용지 크기·여백이 통째로 날아간다)',
    'packages/doc/src/문서.ts',
    "    if (findAll(p.el, 'hp:secPr').length > 0) {",
    '    if (false) {',
    'packages/doc',
  ],
  [
    '쪽 설정이 없어도 탈이 아니라 한다 (지워 놓고 성하다고 답한다)',
    'packages/doc/src/문서.ts',
    '      if (쪽설정수 === 0) {',
    '      if (false) {',
    'packages/doc',
  ],
  [
    '표 옆의 빈 hp:t 를 글로 친다 (문단을 영영 안 걷는다 — 271개 중 262개)',
    'packages/doc/src/문서.ts',
    "    return textOf(c as ElementNode).trim() === '';",
    '    return false;',
    'packages/doc',
  ],
  [
    '빈 hp:t 가 아닌 것도 비었다고 친다 (hp:ctrl 이 든 런까지 걷는다)',
    'packages/doc/src/문서.ts',
    "    if (이름 !== 'hp:t') return false;                 // hp:ctrl · hp:line 따위",
    "    if (이름 !== 'hp:t') return true;",
    'packages/doc',
  ],
  [
    '옛 방식으로 굽는다 — dist 를 먼저 지우고 그 자리에 (굽는 내내 빈 자리다)',
    '검증/빌드.mjs',
    'const 굽는곳 = `${낼곳}.굽는중.${process.pid}`;',
    'const 굽는곳 = 낼곳;',
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '표가 든 문단도 지운다 (표가 통째로 날아간다)',
    'packages/doc/src/문서.ts',
    // 0.10.1 에서 그림만은 force 로 지우게 되어 「안것」 이 그림들·나머지로 갈렸다
    '    if (나머지.length > 0) {',
    '    if (false) {',
    'packages/doc',
  ],
  // ── 2026-11-26 고장 3건 (0.10.1) — 그림 문단·링크 풀기·링크 겹침 ──
  [
    '그림 든 문단을 force 없이도 지운다 (그림이 말없이 사라진다)',
    'packages/doc/src/문서.ts',
    '    if (그림들.length > 0 && 비어야만) {',
    '    if (false) {',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    '그림 문단을 지우고 그림 파일을 안 치운다 (안 보이는 그림이 파일에 남는다)',
    'packages/doc/src/문서.ts',
    '    const 치운그림 = this.안쓰는그림치우기(그림항목들);',
    '    const 치운그림 = 0;',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    '다른 데서 쓰는 그림 파일도 치운다 (남은 그림이 깨진다)',
    'packages/doc/src/문서.ts',
    '      if (구역에서) continue;',
    '      void 구역에서;',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    'url: "none" 이 「none」 으로 가는 링크를 건다 (풀라는데 하나 더 건다)',
    'packages/doc/src/본문.ts',
    "    if (주소.trim().toLowerCase() === 'none') return this.링크풀기(찾을글);",
    '',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    '더 넓은 링크 안에 겹쳐 건다 (시작 표시가 안쪽으로 쌓인다)',
    'packages/doc/src/본문.ts',
    '      if (링크 && 링크.글 !== 찾을글) {',
    '      if (false) {',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    '같은 어구의 링크에 주소를 안 바꾸고 또 건다 (링크가 두 겹이 된다)',
    'packages/doc/src/본문.ts',
    '      if (이미) {',
    '      if (false) {',
    'packages/server/test/고장셋.test.ts',
  ],
  [
    '지킴이가 기다리라는데도 한글을 끈다 (사용자가 누를 틈이 없다)',
    'packages/server/src/한글변환.ts',
    "      if ($env:HWPX_WATCH_MODE -ne 'wait') { foreach",
    '      if ($true) { foreach',
    'packages/server/test/보안창.test.ts',
  ],
  [
    '쪽 그림 크기가 달라도 안 알린다 (388×18 흰 띠를 됐다고 한다)',
    'packages/server/src/도구.ts',
    '    if ((가깝나(pw, w) && 가깝나(ph, h)) || (가깝나(pw, h) && 가깝나(ph, w))) return;',
    '    return;',
    'packages/server/test/내보내기.test.ts',
  ],
  // ── 2026-11-27 kordoc 참조 (0.11.0) — 표 짜임 읽기·검산·라벨 채우기·목록 다듬기 ──
  [
    '전체 글에서 표 제목(캡션)을 빠뜨린다 (「< … 개요 >」 가 사라진다)',
    'packages/server/src/표글.ts',
    "  for (const c of childrenNamed(t, 'hp:caption')) 훑기(c, 제목줄, 이름);",
    '',
    'packages/server/test/표짜임.test.ts',
  ],
  [
    '합친 자리를 빈 칸처럼 낸다 (칸 번호를 셈하면 딴 칸을 고친다)',
    'packages/server/src/표글.ts',
    "        지도[y]![x] = y === a.row && x === a.col ? 글 : (y === a.row ? '<' : '^');",
    "        지도[y]![x] = y === a.row && x === a.col ? 글 : '';",
    'packages/server/test/표짜임.test.ts',
  ],
  [
    '틀린 요일을 보고도 말하지 않는다',
    'packages/server/src/검산.ts',
    '    else if (맞는 !== m[4]) 탈.push(',
    '    else if (false) 탈.push(',
    'packages/server/test/검산.test.ts',
  ],
  [
    '양식의 자리표시 날짜를 틀린 날짜라 한다 (「2026. 00. 00.(월)」)',
    'packages/server/src/검산.ts',
    '    if (달 === 0 || 날 === 0) continue;',
    '',
    'packages/server/test/검산.test.ts',
  ],
  [
    '합계 줄 아래 줄까지 더해 합계가 틀렸다 한다 (예시 줄이 낀 표)',
    'packages/server/src/검산.ts',
    '  else return [];',
    '  else { 더할 = [...Array(줄수).keys()].filter((y) => y !== 합줄); 말 = 앞말; }',
    'packages/server/test/검산.test.ts',
  ],
  [
    '라벨이 여러 곳인데 첫 곳에 넣는다 (남의 칸을 채운다)',
    'packages/server/src/채우기.ts',
    '  if (맞은.length > 1) {',
    '  if (false) {',
    'packages/server/test/채우기.test.ts',
  ],
  [
    '값이 든 칸도 빈 칸으로 보고 덮는다 (적힌 값이 사라진다)',
    'packages/server/src/채우기.ts',
    '          if (빈값인가(옆.글)) { 것.넣을칸 = id; 것.어디 = 어디; break; }',
    '          if (true) { 것.넣을칸 = id; 것.어디 = 어디; break; }',
    'packages/server/test/채우기.test.ts',
  ],
  [
    '목록에서 낱개 설명을 길이 안 보고 다 뺀다 (「한 점 [x, y]」 가 사라진다)',
    'packages/server/src/서버.ts',
    "  if (낱개인가 && typeof s.description === 'string' && s.description.length < 낱개설명최소) delete 낸것['description'];",
    "  if (낱개인가 && typeof s.description === 'string') delete 낸것['description'];",
    'packages/server/test/목록다듬기.test.ts',
  ],
  // ── 2026-09-27 전면 검토 — 조용한 손실·거짓 성공 ──
  [
    "set_text 가 통째로 간다 (링크·메모 사이 글이 빠지고 굵은 낱말이 사라진다)",
    "packages/doc/src/본문.ts",
    "    const 곳들 = 고친곳들(옛글, 새글);",
    "    const 곳들 = [{ 앞: 0, 옛끝: 옛글.length, 넣을것: 새글 }];",
    "packages/server",
  ],
  [
    "칸 쓰기가 안쪽 표 문단까지 센다 (안쪽 표의 글을 비운다)",
    "packages/doc/src/문서.ts",
    "    const 것들 = childrenNamed(r.value.셀.subList, 'hp:p')",
    "    const 것들 = findAll(r.value.셀.subList, 'hp:p')",
    "packages/server",
  ],
  [
    "칸을 합칠 때 덮이는 칸의 글을 버린다 (날짜가 사라진다)",
    "packages/doc/src/표.ts",
    [
      "        removeNode(p);",
      "        appendChild(시작.subList, p);"],
    [
      "        void p;",
      "        void 시작;"],
    "packages/server",
  ],
  [
    "줄을 넣을 때 덮인 칸을 빼먹는다 (세로 합침 아래에서 표가 깨진다)",
    "packages/doc/src/표.ts",
    "      const 덮는것 = this.시작셀(본번호, c) ?? this.셀(본번호, c);",
    "      const 덮는것 = this.시작셀(본번호, c);",
    "packages/server",
  ],
  [
    "본뜬 칸의 필드를 남긴다 (같은 id 의 필드가 여럿 생긴다)",
    "packages/doc/src/표.ts",
    "        for (const c of run.children.filter((x): x is ElementNode => x.kind === 'element' && x.name === 'hp:ctrl')) {",
    "        for (const c of [] as ElementNode[]) {",
    "packages/server",
  ],
  [
    "조종만 든 문단을 빈 문단으로 본다 (머리말이 지워진다)",
    "packages/doc/src/문서.ts",
    "        .filter((x) => !(x.name === 'hp:fieldEnd'",
    "        .filter((x) => false && !(x.name === 'hp:fieldEnd'",
    "packages/doc",
  ],
  [
    "앞에 있는 표를 아래로 붙인다 (저장이 막힌다)",
    "packages/server/src/도구.ts",
    "      if (차례.indexOf(아래.value.el) < 차례.indexOf(위.value.el)) {",
    "      if (false) {",
    "packages/server",
  ],
  [
    "캡션 단 표를 붙인다 (캡션이 사라진다)",
    "packages/server/src/도구.ts",
    "      if (childrenNamed(아래.value.el, 'hp:caption').length > 0) {",
    "      if (false) {",
    "packages/server",
  ],
  [
    "떼어낸 표가 캡션을 진다 (같은 캡션이 둘)",
    "packages/server/src/도구.ts",
    "      for (const 캡션 of childrenNamed(뗀것.value.새표, 'hp:caption')) removeNode(캡션);",
    "      /* 캡션을 둔다 */",
    "packages/server",
  ],
  [
    "replace 가 빈칸 종류를 가린다 (find 는 찾는데 replace 는 못 찾는다)",
    "packages/doc/src/본문.ts",
    "  return [...찾을글].map((c) => (가로빈칸.test(c) ? 빈칸 : 막기(c))).join('');",
    "  return [...찾을글].map((c) => 막기(c)).join('');",
    "packages/server",
  ],
  [
    "replace 한도를 안 지킨다 (limit: 1 에 셋이 바뀐다)",
    "packages/doc/src/본문.ts",
    "          if (바뀐수 >= 한도) return m;",
    "          void 한도;",
    "packages/server",
  ],
  [
    "이미 그 단이면 실패로 멈춘다 (묶음 뒤 고침이 안 들어간다)",
    "packages/doc/src/본문.ts",
    "      return 됨({ 단수, 간격: 새간격, 바뀜: false });",
    "      return 안됨('이미 그 단이다', '');",
    "packages/doc",
  ],
  [
    "틀린 서식 값을 그대로 넣는다 (height=\"-300\" · 색 이름에 터짐)",
    "packages/server/src/도구.ts",
    [
      "      const 값탈 = 서식값검사(e);",
      "      if (값탈) return 값탈;"],
    [
      "      const 값탈 = 서식값검사(e);",
      "      void 값탈;"],
    "packages/server",
  ],
  [
    "실패 결과가 required 를 어긴다 (SDK 가 거절해 reason 이 사라진다)",
    "packages/server/src/서버.ts",
    "  if (!틀?.required) return r;",
    "  if (!틀?.required || 틀) return r;",
    "packages/server",
  ],
  [
    "render_html 이 있는 파일을 덮는다 (원본을 HTML 로 덮는다)",
    "packages/server/src/도구.ts",
    "          if (fs.existsSync(인자.path) && 인자.overwrite !== true) {",
    "          if (false) {",
    "packages/server",
  ],
  [
    "compose 블록이 반쯤 남는다 (다시 보내면 두 번 들어간다)",
    "packages/compose/src/조판.ts",
    "        for (const c of [...s.root.children]) if (!전.has(c)) removeNode(c);",
    "        void 전;",
    "packages/server",
  ],
  [
    "주·메모를 깊이 센다 (칸 안 각주가 두 번 나온다)",
    "packages/doc/src/본문.ts",
    "    return 위 === this.el;",
    "    return 위 !== undefined;",
    "packages/server",
  ],
  [
    "주 번호를 넣은 차례로 둔다 (앞쪽 각주가 2번)",
    "packages/doc/src/문서.ts",
    "        if (getAttr(e, 'number') !== String(새번호)) setAttr(e, 'number', String(새번호));",
    "        void 0;",
    "packages/server",
  ],
  [
    "문단 끝을 마지막 글자 칸으로 본다 (둘째 주가 첫째 주 앞에 붙는다)",
    "packages/doc/src/본문.ts",
    "        if (c.kind === 'element' && (c.name === 'hp:t' || c.name === 'hp:ctrl')) 끝 = c;",
    "        if (c.kind === 'element' && c.name === 'hp:t') 끝 = c;",
    "packages/server",
  ],
  [
    "뺀 노드가 부모를 기억한다 (흡수된 표의 옛 ID 가 살아 있다)",
    "packages/owpml/src/xml/edit.ts",
    "  node.parent = undefined;",
    "  void 0;",
    "packages/server",
  ],
  [
    ".hwpx 가 아닌 이름으로 저장한다 (이름만 hwp 인 파일)",
    "packages/server/src/도구.ts",
    "      if (!/\\.hwpx$/i.test(낼곳)) {",
    "      if (false) {",
    "packages/server",
  ],
  [
    "render 가 못 그린 링크·메모를 말 안 한다 (not_rendered 가 빈다)",
    "packages/render/src/엮기.ts",
    "    if (못그린것) c.못옮긴것.add(못그린것);",
    "    void 못그린것;",
    "packages/server",
  ],
  [
    "모르는 요소가 든 글자 칸을 고친다 (형광펜이 사라진다)",
    "packages/doc/src/본문.ts",
    "    const 모르는것 = [...new Set(걸친.flatMap((i) => 글자칸의모르는것(조각[i]!.t!)))];",
    "    const 모르는것: string[] = [];",
    "packages/doc",
  ],
  [
    "빈 것 판정이 그림을 못 본다 (사진 든 줄이 지워진다)",
    "packages/doc/src/표.ts",
    "  const 개체 = 든개체이름.filter((n) => findAll(el, n).length > 0);",
    "  const 개체: string[] = [];",
    "packages/server",
  ],
  [
    "compose 그림에 상대 경로를 받는다 (서버 자리에 따라 딴 파일)",
    "packages/server/src/도구.ts",
    [
      "        const 검 = 절대경로검사(그림.path);",
      "        if (!검.ok) return 못함(`${i + 1}번째 블록(image, blocks[${i}]): ${검.이유}`, 검.어떻게);"],
    [
      "        const 검 = 절대경로검사(그림.path);",
      "        void 검;"],
    "packages/server",
  ],
  // ── 글자 칸 안 개체 넷 (실측 35항, 2026-09-27) ──
  [
    '글자 칸을 읽을 때 개체를 버린다 (「담당자2. 교육부」로 붙는다)',
    'packages/owpml/src/xml/edit.ts',
    "    else if (c.kind === 'element') out.push(글자개체[c.name] ?? textOf(c));",
    "    else if (c.kind === 'element') out.push(textOf(c));",
    'packages/doc',
  ],
  [
    '글자 칸을 쓸 때 개체를 안 만든다 (고치면 줄 나눔·탭이 사라진다)',
    'packages/owpml/src/xml/edit.ts',
    '    const 이름 = 글자에서개체[쪽];',
    '    const 이름 = undefined as string | undefined; void 글자에서개체;',
    'packages/doc',
  ],
  [
    '있던 탭을 버리고 새로 만든다 (목차의 채움 점선이 사라진다)',
    'packages/owpml/src/xml/edit.ts',
    "    새자식.push(있던것.get(이름)?.shift() ?? createElement(이름, 이름 === 'hp:tab' ? 새탭속성 : {}));",
    "    새자식.push(createElement(이름, 이름 === 'hp:tab' ? 새탭속성 : {}));",
    'packages/doc',
  ],
  [
    '칸 미리보기가 글자 칸의 첫 자식 날 글만 읽는다 (줄 나눔 뒤가 빠지고 &amp; 가 나온다)',
    'packages/server/src/도구.ts',
    "  return findAll(el as never, 'hp:run').map((r) => 런글읽기(r)).join('');",
    "  return findAll(el as never, 'hp:t').map((t) => ((t.children[0] as { raw?: string } | undefined)?.raw ?? '')).join('') + String(런글읽기).slice(0, 0);",
    'packages/server',
  ],
  [
    'find 가 빈칸 종류를 가린다 (전각 빈칸 문서에서 보통 빈칸으로 못 찾는다)',
    'packages/server/src/도구.ts',
    "  return 글.replace(/[\\s\\u00a0\\u2000-\\u200a\\u202f\\u3000]/g, ' ');",
    '  return 글;',
    'packages/server',
  ],
  [
    '미리보기가 글자 칸 안 줄 나눔을 안 그린다 (PDF 에서 두 줄이 한 줄)',
    'packages/render/src/엮기.ts',
    "      const 안 = 감싸기(글).replace(/\\n/g, '<br>').replace(/\\t/g, '<span class=\"tab\"></span>');",
    "      const 안 = 감싸기(글).replace(/\\t/g, '<span class=\"tab\"></span>');",
    'packages/server',
  ],
  [
    '칸에 넘치는 줄을 버린다 (줄이 말없이 사라진다)',
    'packages/doc/src/문서.ts',
    "      나눔 = [...앞, 줄들.slice(문단들.length - 1).join('\\n')];",
    '      나눔 = 앞;',
    'packages/doc',
  ],
  [
    '칸을 되쓸 때 지금 모양을 안 본다 (줄 나눔이 문단 가름으로 바뀐다)',
    'packages/doc/src/문서.ts',
    '    } else if (줄들.length === 지금줄수) {',
    '    } else if (false) {',
    'packages/doc',
  ],
  [
    'compose 가 전각·묶음 빈칸을 글자로 둔다 (한글이 쓰는 꼴과 다르다)',
    'packages/compose/src/조판.ts',
    '        if (/[\\n\\u3000\\u00a0]/.test(글)) 글자칸쓰기(글칸, 글);',
    '        if (false) 글자칸쓰기(글칸, 글);',
    'packages/compose',
  ],
  [
    // Draftsmith 가 재다가 찾은 구멍 (2026-09-17). 이 줄이 없던 동안 이랬다.
    '런 밑 도형을 안 본다 (글상자를 붙든 빈 문단이 지워져 절 제목이 같이 날아간다)',
    'packages/doc/src/문서.ts',
    "        .filter((c): c is ElementNode => c.kind === 'element' && !런의글갈래.has(c.name))",
    '        .filter((c): c is ElementNode => false)',
    'packages/server',
  ],
  [
    '도형을 글로 친다 (글상자·타원을 붙든 문단이 force 로 지워진다)',
    'packages/doc/src/문서.ts',
    "const 런의글갈래 = new Set(['hp:t', 'hp:ctrl', 'hp:secPr', 'hp:compose', 'hp:dutmal']);",
    "const 런의글갈래 = new Set(['hp:t', 'hp:ctrl', 'hp:secPr', 'hp:compose', 'hp:dutmal', 'hp:rect', 'hp:ellipse']);",
    'packages/server',
  ],
  [
    // Draftsmith 가 기대는 응답 필드 이름 (2026-09-23). 그쪽엔 검사가 없다.
    '뼈대의 in_shape 필드 이름을 바꾼다 (Draftsmith 의 글상자 시험이 조용히 깨진다)',
    'packages/server/src/도구.ts',
    "        in_shape: 참거짓('글상자(도형) 안에 든 문단일 때 켜진다'),",
    "        in_box: 참거짓('글상자(도형) 안에 든 문단일 때 켜진다'),",
    'packages/server',
  ],
  [
    '미리보기 폭을 바꾼다 (Draftsmith 의 검토가 60자 자름에 기댄다)',
    'packages/server/src/도구.ts',
    'function 미리보기(글: string, 폭 = 60): string {',
    'function 미리보기(글: string, 폭 = 80): string {',
    'packages/server',
  ],
  [
    '링크 자리표까지 막는다 (링크 걸린 문단이 force 로도 영영 안 지워진다)',
    'packages/doc/src/문서.ts',
    "const 런의글갈래 = new Set(['hp:t', 'hp:ctrl', 'hp:secPr', 'hp:compose', 'hp:dutmal']);",
    "const 런의글갈래 = new Set(['hp:t', 'hp:secPr', 'hp:compose', 'hp:dutmal']);",
    'packages/server',
  ],
  [
    '구역·칸의 마지막 문단도 지운다 (문단 없는 칸은 한글이 표를 못 그린다)',
    'packages/doc/src/문서.ts',
    "    if (childrenNamed(부모, 'hp:p').length <= 1) {",
    '    if (false) {',
    'packages/doc',
  ],
  [
    "글이 든 표도 그냥 지운다 (되돌릴 길이 없다)",
    "packages/doc/src/문서.ts",
    [
      "      if (든것.글 !== '' || 든것.개체.length > 0) {",
      "        return this.남기기('표지우기', id, 안됨("],
    [
      "      if (false) {",
      "        return this.남기기('표지우기', id, 안됨("],
    "packages/doc",
  ],
  [
    "빈 것 판정이 글을 못 본다 (글 든 줄·칸·표가 force 없이 지워진다)",
    "packages/doc/src/표.ts",
    "  const 글 = findAll(el, 'hp:t').map((t) => 글자칸읽기(t)).join('').trim();",
    "  const 글 = findAll(el, 'hp:t').map(() => '').join('').trim();",
    "packages/doc",
  ],
  [
    '표를 빼고 빈 문단을 안 걷는다 (문서에 빈 줄이 남는다)',
    'packages/doc/src/문서.ts',
    '        removeNode(문단el);',
    '        void 문단el;',
    'packages/server',
  ],
  [
    '문단을 지우고 ID 장부에서 안 뺀다 (없는 것을 고치고도 됐다고 한다)',
    'packages/doc/src/문서.ts',
    ['    removeNode(p.el);', '    this.이름표.버리기(id);'],
    ['    removeNode(p.el);', '    void id;'],
    'packages/doc',
  ],
  [
    '뒷정리가 진짜 dist 도 고른다 (고장이 굽을곳을 바꾸면 통째로 사라진다)',
    'packages/server/test/굽는동안.test.ts',
    "    if (n === 'dist') return false;                       // 진짜 dist 는 절대 안 고른다",
    '    if (false) return false;',
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '뒷정리가 이름 앞부분만 본다 (dist.시험.7 이 dist.시험.77 을 문다)',
    'packages/server/test/굽는동안.test.ts',
    '    return n === 내이름 || n.startsWith(`${내이름}.`);     // 정확한 이름이거나 그 아래만',
    '    return n.startsWith(내이름);',
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '굽는동안 시험이 진짜 dist 를 굽는다 (고장이 심긴 채 구워져 남는다)',
    'packages/server/test/굽는동안.test.ts',
    'const 굽을곳 = path.join(뿌리, `dist.시험.${process.pid}`);',
    "const 굽을곳 = path.join(뿌리, 'dist');",
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '빈 자리를 만들어 두지 않고 잰다 (없는 것과 비는 것을 구별 못 한다)',
    'packages/server/test/굽는동안.test.ts',
    '  beforeAll(미리굽기, 180_000);',
    '  beforeAll(() => {}, 180_000);',
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '고장을 심고 나서 자국을 남긴다 (그 사이에 죽으면 못 되돌린다)',
    '검증/고장내보기.mjs',
    ['  되돌릴것.set(파일, 원본);',
      '  자국남기기(파일, 원본);   // **고장을 심기 전에** 남긴다. 뒤에 남기면 그 사이에 죽는다'],
    ['  되돌릴것.set(파일, 원본);', '  void 자국남기기;'],
    '검증',
  ],
  [
    'get_content 가 표의 page_break 를 안 낸다 (써 놓고 확인할 길이 없다)',
    'packages/server/src/도구.ts',
    '          page_break: 쪽넘김밖이름[t.쪽넘김], repeat_header: t.머리행반복,',
    '          repeat_header: t.머리행반복,',
    'packages/server',
  ],
  [
    '안팎 이름을 거꾸로 짝지어 놓는다 (none 을 줬는데 split 이라 답한다)',
    'packages/server/src/도구.ts',
    "export const 쪽넘김밖이름 = { 나눔: 'split', 셀단위: 'cell', 안나눔: 'none' } as const;",
    "export const 쪽넘김밖이름 = { 나눔: 'none', 셀단위: 'cell', 안나눔: 'split' } as const;",
    'packages/server',
  ],
  [
    'get_content 가 머리 줄 되풀이를 안 낸다',
    'packages/server/src/도구.ts',
    '          page_break: 쪽넘김밖이름[t.쪽넘김], repeat_header: t.머리행반복,',
    '          page_break: 쪽넘김밖이름[t.쪽넘김],',
    'packages/server',
  ],
  [
    '구조를 고쳐도 저장할 때 ID 가 죽는다고 안 알린다 (다시 열면 못 찾는다)',
    'packages/server/src/도구.ts',
    '        if (구조를바꾸나.has(e.op)) 것.it.구조바꿈 = true;',
    '        void 구조를바꾸나;',
    'packages/server',
  ],
  [
    '글만 고쳐도 ID 가 죽었다고 한다 (쓸데없이 다시 받게 만든다)',
    'packages/server/src/도구.ts',
    '        if (구조를바꾸나.has(e.op)) 것.it.구조바꿈 = true;',
    '        것.it.구조바꿈 = true;',
    'packages/server',
  ],
  [
    '저장 답에 ids_stale 을 안 싣는다 (말로만 적으면 기계가 못 읽는다)',
    'packages/server/src/도구.ts',
    '          ok: true, path: 낼곳, bytes: 바이트.length, ids_stale: 밀렸다,',
    '          ok: true, path: 낼곳, bytes: 바이트.length,',
    'packages/server',
  ],
  [
    '표 ID 를 문단보다 먼저 매긴다 (줄을 넣어도 안 밀리는 척이 된다)',
    'packages/doc/src/문서.ts',
    '      for (const p of s.모든문단들) { this.이름표.아이디(p.el); 문단수++; }',
    '      for (const t of s.표들) { this.이름표.아이디(t); 표수++; } for (const p of s.모든문단들) { this.이름표.아이디(p.el); 문단수++; }',
    'packages/doc',
  ],
  [
    '칸꾸밈을 덮을 때 빈 자리까지 덮는다 (열 꾸밈이 줄 꾸밈을 지운다)',
    'packages/compose/src/조판.ts',
    '  for (const [k, v] of Object.entries(o)) if (v !== undefined) 낸것[k] = v;',
    '  for (const [k, v] of Object.entries(o)) 낸것[k] = v;',
    'packages/compose',
  ],
  [
    '굵기 0 은 선 없음으로 안 친다 (한글이 0.1mm 로 올려 그린다)',
    'packages/compose/src/조판.ts',
    "  return t === 'none' || t === '0' || parseFloat(t) === 0;",
    "  return t === 'none';",
    'packages/compose',
  ],
  [
    '선 없음인데 종류를 SOLID 로 둔다 (굵기만 0 이라 격자가 남는다)',
    'packages/compose/src/조판.ts',
    "    return { 종류: 'NONE', 굵기: '0.1 mm', 색 };",
    "    return { 종류: 'SOLID', 굵기: '0.1 mm', 색 };",
    'packages/compose',
  ],
  [
    '칸꾸밈 캐시가 배경을 안 보고 되쓴다 (배경 다른 칸이 같은 테두리를 문다)',
    'packages/compose/src/조판.ts',
    "      + `|${꾸밈.right ?? ''}|${꾸밈.background ?? ''}`;",
    "      + `|${꾸밈.right ?? ''}`;",
    'packages/compose',
  ],
  [
    '칸 하나 꾸밈이 줄·열 꾸밈보다 먼저 깔린다 (좁은 것이 넓은 것에 덮인다)',
    'packages/compose/src/조판.ts',
    '        if (k.row !== undefined && k.row !== r) continue;',
    '        if (k.row !== undefined && k.row === r) continue;',
    'packages/compose',
  ],
  [
    '표를 가를 때 위아래 어느 쪽이 비어도 둔다 (줄 없는 표는 한글이 안 연다)',
    'packages/doc/src/표.ts',
    '    if (자리 < 1 || 자리 >= this.줄수) {',
    '    if (false) {',
    'packages/doc',
  ],
  [
    '표를 가르고 위쪽에서 아래 줄을 안 걷어낸다 (같은 줄이 두 표에 있다)',
    'packages/doc/src/표.ts',
    '    for (let r = 원본줄.length - 1; r >= 자리; r--) removeNode(원본줄[r]!);',
    '    void 원본줄;',
    'packages/doc',
  ],
  [
    '칸 수가 달라도 표를 붙인다 (격자가 어긋나 한글이 잘못 그린다)',
    'packages/doc/src/표.ts',
    '    if (아래.칸수 !== this.칸수) {',
    '    if (false) {',
    'packages/doc',
  ],
  [
    '셀을 나눈 뒤 다른 줄을 도로 안 합친다 (표 전체가 갈라진다)',
    'packages/doc/src/표.ts',
    '        const 합 = this.합치기(r, col, 시작.자리.rowSpan, 시작.자리.colSpan + (칸수 - 1));',
    '        const 합 = { ok: true };',
    'packages/doc',
  ],
  [
    '세로로 나눌 때 가로로 나눈 짝을 남의 칸으로 본다 (오른쪽 반이 덮인다)',
    'packages/doc/src/표.ts',
    '        if (c >= col && c < col + 칸수) continue;',
    '        if (c === col) continue;',
    'packages/doc',
  ],
  [
    '나눈 칸의 폭을 안 쪼갠다 (표가 넓어져 쪽 밖으로 나간다)',
    'packages/doc/src/표.ts',
    '        새폭[col + 칸수 - 1] = 내폭 - 몫 * (칸수 - 1);',
    '        새폭[col + 칸수 - 1] = 내폭;',
    'packages/doc',
  ],
  [
    'pageBreak 이 안 적혀 있으면 셀 단위로 친다 (규격 기본 Cell 은 「나눔」이다)',
    'packages/doc/src/표.ts',
    "      default: return '나눔';   // 규격 기본값이 Cell 이다 — 「나눔」",
    "      default: return '셀단위';",
    'packages/doc',
  ],
  [
    '칸 주소를 0,1,2… 로 다시 매긴다 (세로로 덮인 줄이 왼쪽으로 밀린다)',
    'packages/doc/src/표.ts',
    '        while (덮임[r]?.[c]) c++;',
    '        void 덮임;',
    'packages/doc',
  ],
  [
    'colCnt 를 칸수로 넣는다 (칸수가 colCnt 를 읽어 제자리를 맴돈다)',
    'packages/doc/src/표.ts',
    "    setAttr(this.el, 'colCnt', String(넓이));",
    "    setAttr(this.el, 'colCnt', String(this.칸수));",
    'packages/doc',
  ],
  [
    "있던 칸이 자리를 안 내준다 (새 칸이 0 폭이 되거나 표가 넓어진다)",
    "packages/doc/src/표.ts",
    "      const 남는폭 = 총폭 - 새칸폭 * 몇칸;",
    "      const 남는폭 = 총폭;",
    "packages/server",
  ],
  [
    '합친 칸을 가로지르는 자리에도 칸을 넣는다 (격자가 무너진다)',
    'packages/doc/src/표.ts',
    '      if (a.colSpan > 1 && a.col < 자리 && 자리 < a.col + a.colSpan) {',
    '      if (false) {',
    'packages/doc',
  ],
  [
    '합친 칸을 반만 지우게 둔다 (덮는 수가 어긋난다)',
    'packages/doc/src/표.ts',
    '      if (겹침 && !다덮임) {',
    '      if (false) {',
    'packages/doc',
  ],
  [
    '합침을 풀 때 colSpan 을 안 되돌린다 (푼 척만 한다)',
    'packages/doc/src/표.ts',
    "    setAttr(span, 'colSpan', '1');",
    '    void span;',
    'packages/doc',
  ],
  [
    '칸 채우기를 hc:solidFill 에서 찾는다 (실제 문서에 없는 이름 — 배경이 통째로 빠진다)',
    'packages/render/src/서식읽기.ts',
    "  const 통 = firstChildNamed(borderFill, 'hc:fillBrush');",
    "  const 통 = firstChildNamed(borderFill, 'hc:solidFill');",
    'packages/render',
  ],
  [
    'faceColor=none 을 색으로 친다 (안 칠한 칸까지 칠해진다)',
    'packages/render/src/서식읽기.ts',
    "    if (v !== undefined && v !== 'none' && /^#[0-9a-fA-F]{6}$/.test(v)) return v;",
    '    if (v !== undefined) return v;',
    'packages/render',
  ],
  [
    '그러데이션을 첫 색 하나로 뭉갠다 (띠가 단색이 된다)',
    'packages/render/src/서식읽기.ts',
    '  if (색들.length < 2) return 색들[0];',
    '  return 색들[0];',
    'packages/render',
  ],
  [
    '취소선을 「있으면 켜진 것」 으로 읽는다 (문서 전체에 줄이 그어진다)',
    'packages/render/src/서식읽기.ts',
    "  return 꼴 !== 'NONE' && 꼴 !== '3D';",
    '  return true;',
    'packages/render',
  ],
  [
    '취소선 shape=3D 를 진짜 취소선으로 친다 (업무계획 charPr 124/125 가 그것이다)',
    'packages/render/src/서식읽기.ts',
    "  return 꼴 !== 'NONE' && 꼴 !== '3D';",
    "  return 꼴 !== 'NONE';",
    'packages/render',
  ],
  [
    '문단 여백을 hp:case 에서 읽는다 (값이 절반이 된다)',
    'packages/render/src/서식읽기.ts',
    "  return firstChildNamed(sw, 'hp:default') ?? firstChildNamed(sw, 'hp:case');",
    "  return firstChildNamed(sw, 'hp:case') ?? firstChildNamed(sw, 'hp:default');",
    'packages/render',
  ],
  [
    'landscape=WIDELY 를 가로로 읽어 용지를 뒤집는다 (A4 세로가 가로로 나온다)',
    'packages/render/src/엮기.ts',
    '  return `@page { size: ${mm(크기.너비)} ${mm(크기.높이)}; margin: 0 }`;',
    '  return `@page { size: ${mm(크기.높이)} ${mm(크기.너비)}; margin: 0 }`;',
    'packages/render',
  ],
  [
    '묶은 개체를 건너뛴다 (제목 띠 안의 절 제목이 통째로 사라진다)',
    'packages/render/src/엮기.ts',
    '      return 떠있으면감싸기(것, 묶음엮기(것, c));',
    "      return '';",
    'packages/render',
  ],
  [
    '뜬 개체를 줄 안에 그냥 둔다 (문단 내어쓰기를 따라가 쪽 밖으로 밀린다)',
    'packages/render/src/엮기.ts',
    '  return `<div class="뜬것">${속}</div>`;',
    '  return 속;',
    'packages/render',
  ],
  [
    '표 제목(hp:caption)을 안 낸다 (그림·표 설명이 사라진다)',
    'packages/render/src/엮기.ts',
    '    + `${표제목(el, c)}<colgroup>${열}</colgroup><tbody>${줄들}</tbody></table>`;',
    '    + `<colgroup>${열}</colgroup><tbody>${줄들}</tbody></table>`;',
    'packages/render',
  ],
  [
    '문단을 <div> 가 아니라 <p> 로 낸다 (문단 안의 표가 밖으로 끌려 나간다)',
    'packages/render/src/엮기.ts',
    '  return `<div class="p"${문단스타일(모양, p)}>${알맹이}</div>`;',
    '  return `<p class="p"${문단스타일(모양, p)}>${알맹이}</p>`;',
    'packages/render',
  ],
  [
    "본뜬 칸에서 안쪽 표를 안 빼낸다 (겹친 표가 복제되고 무너진다)",
    "packages/doc/src/표.ts",
    "        if (개체) { removeNode(run); continue; }",
    "        if (개체) { continue; }",
    "packages/doc",
  ],
  [
    'get_outline 이 셀 안에 든 표를 안 낸다 (회신서를 못 가리킨다)',
    'packages/server/src/도구.ts',
    "              for (const 안표 of findAll(셀.subList, 'hp:tbl')) {",
    '              for (const 안표 of []) {',
    'packages/server',
  ],
  [
    "칸 경계를 넘는 어구를 그냥 못 찾았다고만 한다 (무엇을 하면 되는지 안 알려 준다)",
    "packages/doc/src/본문.ts",
    "    const 못찾음 = 찾은수 === 0 && new RegExp(틀).test(this.글);",
    "    const 못찾음 = false;",
    "packages/doc",
  ],
  [
    'edit 이 그림을 넣고도 안 넣은 척한다 (조용한 무동작)',
    'packages/server/src/도구.ts',
    '      appendChild(담을것.value, 런);',
    '      /* 안 붙인다 */',
    'packages/server',
  ],
  [
    '줄을 넣으면서 줄 주소를 다시 안 매긴다 (표 검사에 걸린다)',
    'packages/doc/src/표.ts',
    ['    // 안쪽 표까지 훑으면 그 표의 주소를 바깥 표 기준으로 덮어써 버린다.',
      "    for (const [r, tr] of childrenNamed(this.el, 'hp:tr').entries()) {",
      "      for (const tc of childrenNamed(tr, 'hp:tc')) {",
      "        const addr = firstChildNamed(tc, 'hp:cellAddr');",
      "        if (addr) setAttr(addr, 'rowAddr', String(r));"],
    ['    // 안쪽 표까지 훑으면 그 표의 주소를 바깥 표 기준으로 덮어써 버린다.',
      "    for (const [r, tr] of childrenNamed(this.el, 'hp:tr').entries()) {",
      "      for (const tc of childrenNamed(tr, 'hp:tc')) {",
      "        const addr = firstChildNamed(tc, 'hp:cellAddr');",
      '        /* 주소를 안 매긴다 */'],
    'packages/doc',
  ],
  [
    "넣은 줄의 글을 안 비운다 (본뜬 줄의 글이 딸려 온다)",
    "packages/doc/src/표.ts",
    "    for (const t of findAll(새칸, 'hp:t')) setText(t, '');",
    "    /* 글을 안 비운다 */",
    "packages/doc",
  ],
  [
    '줄을 넣으면서 rowCnt 를 안 올린다',
    'packages/doc/src/표.ts',
    ['    // 안쪽 표까지 훑으면 그 표의 주소를 바깥 표 기준으로 덮어써 버린다.',
      "    for (const [r, tr] of childrenNamed(this.el, 'hp:tr').entries()) {",
      "      for (const tc of childrenNamed(tr, 'hp:tc')) {",
      "        const addr = firstChildNamed(tc, 'hp:cellAddr');",
      "        if (addr) setAttr(addr, 'rowAddr', String(r));",
      '      }',
      '    }',
      "    setAttr(this.el, 'rowCnt', String(childrenNamed(this.el, 'hp:tr').length));"],
    ['    // 안쪽 표까지 훑으면 그 표의 주소를 바깥 표 기준으로 덮어써 버린다.',
      "    for (const [r, tr] of childrenNamed(this.el, 'hp:tr').entries()) {",
      "      for (const tc of childrenNamed(tr, 'hp:tc')) {",
      "        const addr = firstChildNamed(tc, 'hp:cellAddr');",
      "        if (addr) setAttr(addr, 'rowAddr', String(r));",
      '      }',
      '    }',
      '    /* rowCnt 를 안 올린다 */'],
    'packages/doc',
  ],
  [
    'edit 이 아무것도 안 하고 됐다고 한다 (조용한 무동작)',
    'packages/server/src/도구.ts',
    '          r = 고침하나(d, e);',
    '          r = 됨(1);',
    'packages/server',
  ],
  [
    'edit 이 중간에 실패해도 그냥 이어 간다 (반쯤 고치고 됐다고 한다)',
    'packages/server/src/도구.ts',
    '          r = 고침하나(d, e);',
    '          r = e.op === "set_text" ? 안됨("일부러", "고장") : 고침하나(d, e);',
    'packages/server',
  ],
  [
    '구역을 더하면서 머리글의 secCnt 를 안 올린다 (한글이 새 구역을 통째로 버린다)',
    'packages/doc/src/문서.ts',
    '    this.머리.구역수적기(this.통.sectionNames().length);',
    '    // secCnt 를 안 올린다',
    'packages/doc',
  ],
  [
    '새 구역에 남의 글을 그대로 둔다',
    'packages/doc/src/문서.ts',
    "      for (const t of childrenNamed(r, 'hp:t')) setText(t, '');",
    '      /* 글을 안 비운다 */',
    'packages/doc',
  ],
  [
    'manifest 항목을 목록 밖에 붙인다 (구역을 더할 때)',
    'packages/hwpx/src/container.ts',
    // 바탕쪽 부품도 같은 줄을 쓴다 — 앞 줄까지 겨눠 구역 쪽만 고른다
    ["      hpf = hpf.replace('</opf:manifest>', `${항목}</opf:manifest>`);",
      '',
      '      const 차례 = `<opf:itemref idref="${id}" linear="yes"/>`;'],
    ["      hpf = hpf.replace('<opf:spine>', `${항목}<opf:spine>`);",
      '',
      '      const 차례 = `<opf:itemref idref="${id}" linear="yes"/>`;'],
    'packages/doc',
  ],
  [
    "머리말 조각에 남의 글을 그대로 둔다",
    "packages/compose/src/조판.ts",
    "      글자칸쓰기(글칸, 글);   // 머리말·꼬리말 — 탭·줄 나눔을 개체로",
    "      /* 글을 안 넣는다 */",
    "packages/compose",
  ],
  [
    '탭을 글자 그대로 둔다 (한글이 안 읽는다)',
    'packages/compose/src/조판.ts',
    "      if (!글.includes('\t')) continue;",
    '      continue;',
    'packages/compose',
  ],
  [
    '도형 글을 상자 안이 아니라 뒤에 붙인다 (빈 상자가 나온다)',
    'packages/compose/src/조판.ts',
    'appendChild(rect, 글자리);',
    '// 상자 안에 안 넣는다',
    'packages/compose',
  ],
  [
    '도형 크기를 한 곳만 맞춘다 (한글이 딴 크기로 그린다)',
    'packages/compose/src/조판.ts',
    "      ['hp:sz', { width: w, height: h }],",
    '',
    'packages/compose',
  ],
  [
    "칸을 합치면서 덮인 셀을 안 지운다 (같은 칸을 둘이 덮는다)",
    "packages/doc/src/표.ts",
    [
      "        옮긴문단++;",
      "      }",
      "      removeNode(it.el);"],
    [
      "        옮긴문단++;",
      "      }",
      "      // 안 지운다"],
    "packages/doc",
  ],
  [
    "합친 셀 크기를 덮는 폭·높이의 합으로 안 맞춘다 (표 밖으로 나간다)",
    "packages/doc/src/표.ts",
    "    if (너비합 !== undefined || 높이합 !== undefined) 시작.크기주기(너비합, 높이합);",
    "    // 크기를 안 맞춘다",
    "packages/doc",
  ],
  [
    '저장 길목의 규격 검사를 뺀다 (흠을 내놓고도 저장된다)',
    'packages/doc/src/문서.ts',
    'const 새로난탈 = this.검사().filter((t) => !this.처음탈.has(t));',
    'const 새로난탈 = [];',
    'packages/doc',
  ],
  [
    '저장 길목에서 원래 있던 흠까지 막는다 (남의 문서를 못 연다)',
    'packages/doc/src/문서.ts',
    'const 새로난탈 = this.검사().filter((t) => !this.처음탈.has(t));',
    'const 새로난탈 = this.검사();',
    'packages/doc',
  ],
  [
    'hp:case 에 절반이 아니라 온값을 쓴다 (옛 MCP 가 그랬다)',
    'packages/doc/src/머리글.ts',
    'return Math.floor(v / 2);',
    'return v;',
    'packages/doc',
  ],
  [
    '지문을 안 보고 늘 새로 만든다 (header 가 부푼다)',
    'packages/doc/src/머리글.ts',
    'if (이미있는것 !== undefined) return 됨({ id: 이미있는것, 새로만듦: false });',
    'if (false) return 됨({ id: 이미있는것 ?? "0", 새로만듦: false });',
    'packages/doc',
  ],
  [
    'itemCnt 를 안 올린다 (한글이 목록을 잘라 읽는다)',
    'packages/doc/src/머리글.ts',
    "setAttr(목, 'itemCnt', String(이미.length + 1));",
    '// itemCnt 안 올림',
    'packages/doc',
  ],
  [
    '글꼴을 HANGUL 에만 넣는다',
    'packages/doc/src/머리글.ts',
    'for (const 언어 of 언어들) {\n      let 무리 = childrenNamed(목',
    "for (const 언어 of ['HANGUL'] as const) {\n      let 무리 = childrenNamed(목",
    'packages/doc',
  ],
  [
    '굵게를 자식이 아니라 속성으로 쓴다',
    'packages/doc/src/머리글.ts',
    "if (패치.굵게 !== undefined) 자식있고없고('hh:bold', 패치.굵게);",
    "if (패치.굵게 !== undefined) 속성('bold', String(패치.굵게));",
    'packages/doc',
  ],
  [
    '못 하는 것을 조용히 넘긴다 (무동작)',
    'packages/doc/src/머리글.ts',
    '      return 안됨(\n        `${목록이름} 에 id=${바탕id} 이 없다`,',
    '      return 됨({ id: 바탕id, 새로만듦: false });\n      return 안됨(\n        `${목록이름} 에 id=${바탕id} 이 없다`,',
    'packages/doc',
  ],
  [
    // 늘 새로 짜는 것 자체는 고장이 아니다 — 손으로 다시 써도 바이트가 같음을 2단계에서 확인했다.
    // 진짜 고장은 **원본 공백을 안 지키는 것**이다.
    '속성 앞 공백을 원본대로 안 지킨다 (왕복 무손실이 깨진다)',
    'packages/owpml/src/xml/serialize.ts',
    'return `${a.beforeName}${a.name}${a.aroundEq[0]}=',
    'return ` ${a.name}${a.aroundEq[0]}=',
    'packages/owpml',
  ],
  [
    '셀 여백을 주면서 hasMargin 을 안 켠다 (써 놓고도 표 여백이 쓰인다)',
    'packages/doc/src/표.ts',
    "    setAttr(this.el, 'hasMargin', '1');",
    "    // hasMargin 안 켬",
    'packages/doc',
  ],
  [
    '합친 셀 폭을 열 폭의 합으로 안 맞춘다 (표 밖으로 삐져나온다)',
    'packages/doc/src/표.ts',
    "      for (let i = a.col; i < a.col + a.colSpan; i++) 합 += 폭들[i] ?? 0;",
    "      합 = 폭들[a.col] ?? 0;",
    'packages/doc',
  ],
  [
    '세로 정렬을 subList 가 아니라 hp:tc 에 쓴다',
    'packages/doc/src/표.ts',
    "    setAttr(this.subList, 'vertAlign', 값);",
    "    setAttr(this.el, 'vertAlign', 값);",
    'packages/doc',
  ],
  [
    '캡션을 규격 자리가 아니라 맨 뒤에 붙인다 (한글이 못 읽는다)',
    'packages/doc/src/표.ts',
    "  if (내자리 === -1) { appendChild(표el, 새것); return; }",
    "  if (true) { appendChild(표el, 새것); return; }",
    'packages/doc',
  ],
  [
    "글을 바꾸면서 글 아닌 런까지 지운다 (표·그림이 사라진다)",
    "packages/doc/src/본문.ts",
    "    for (const t of 비운것) {",
    "    for (const r of 런들.slice(1)) removeNode(r);\n    for (const t of 비운것) {",
    "packages/doc",
  ],
  [
    "강조할 때 표가 든 런도 쪼갠다 (표가 복제된다)",
    "packages/doc/src/본문.ts",
    [
      "      const 아이들 = 런.children.filter((c) => c.kind === 'element');",
      "      if (아이들.length !== 1) continue;",
      "      const 글 = 글자칸읽기(글들[0]!);"],
    [
      "      const 아이들 = 런.children.filter((c) => c.kind === 'element');",
      "      // 섞인 런도 쪼갠다",
      "      const 글 = 글자칸읽기(글들[0]!);"],
    "packages/doc",
  ],
  [
    '읽기만 해도 고쳤다고 한다 (안 고쳤는데 파일이 바뀐다)',
    'packages/doc/src/문서.ts',
    "    for (const doc of this.구역doc.values()) if (doc.root.dirty) return true;",
    "    if (this.구역doc.size > 0) return true;",
    'packages/doc',
  ],
  [
    // 이 고장이 실제로 있었다. 시험도 검사도 다 통과했고 **렌더를 보고서야** 알았다.
    '표 셀이 조각이 들고 온 테두리 번호를 그대로 쓴다 (딴 문서에선 딴 것을 가리킨다)',
    'packages/compose/src/조판.ts',
    "        cell.테두리주기(칸번호.value);",
    "        void 칸번호;",
    'packages/compose',
  ],
  [
    '상자를 줄마다 네 면 다 두른다 (상자가 아니라 표처럼 보인다)',
    'packages/compose/src/조판.ts',
    "      const 쓸것 = 첫줄 ? 테두리.첫줄 : 끝줄 ? 테두리.끝줄 : 테두리.가운데;",
    "      const 쓸것 = 테두리.첫줄;",
    'packages/compose',
  ],
  [
    "조판이 중간에 실패해도 그냥 이어 간다 (반쯤 쓰고 됐다고 한다)",
    "packages/compose/src/조판.ts",
    [
      "      if (!r.ok) {",
      "        for (const c of [...s.root.children]) if (!전.has(c)) removeNode(c);"],
    [
      "      if (!r.ok) { continue; }",
      "      if (false) {",
      "        for (const c of [...s.root.children]) if (!전.has(c)) removeNode(c);"],
    "packages/compose",
  ],
  [
    '띠에 테두리를 그린다 (배경만 깔아야 한다)',
    'packages/compose/src/조판.ts',
    "    const bf = this.d.머리.borderFill확보(바탕.value, { 채움: 배경, 종류: 'NONE' });",
    "    const bf = this.d.머리.borderFill확보(바탕.value, { 채움: 배경, 종류: 'SOLID' });",
    'packages/compose',
  ],
  [
    '안 닫힌 표시를 조용히 넘긴다 (문서가 통째로 굵어진다)',
    'packages/compose/src/꾸밈.ts',
    "  if (굵게) {",
    "  if (false) {",
    'packages/compose',
  ],
  [
    '[[…]] 가 색만이 아니라 굵기까지 건다 (실측: 파란 글자의 3분의 2는 안 굵다)',
    'packages/compose/src/꾸밈.ts',
    "    조각들.push(색깊이 > 0 ? { 글: 담을것, 굵게, 색: 강조색 } : { 글: 담을것, 굵게 });",
    "    조각들.push(색깊이 > 0 ? { 글: 담을것, 굵게: true, 색: 강조색 } : { 글: 담을것, 굵게 });",
    'packages/compose',
  ],
  [
    '자간을 한 언어에만 건다 (그 언어 글자만 좁아진다)',
    'packages/doc/src/머리글.ts',
    ['        if (!e) return;', '        for (const 언어 of 언어들) {'],
    ['        if (!e) return;', "        for (const 언어 of ['HANGUL'] as const) {"],
    'packages/doc',
  ],
  [
    '표 폭을 구역에서 안 재고 못 박은 값을 쓴다 (여백이 다른 문서에서 삐져나온다)',
    'packages/compose/src/조판.ts',
    "        : (s.본문너비 ?? 기본본문너비);",
    "        : 기본본문너비;",
    'packages/compose',
  ],
  [
    '쪽 번호를 두 번 넣는다',
    'packages/compose/src/조판.ts',
    "    if (s.쪽번호있나) return 됨(false);",
    "    // 이미 있어도 또 넣음",
    'packages/compose',
  ],
  [
    '그림을 BinData 에만 넣고 manifest 에는 안 적는다 (한글이 파일을 거부한다)',
    'packages/doc/src/그림.ts',
    "  통.writeText(부품.manifest, 적기.value);",
    "  // manifest 안 적음",
    'packages/doc',
  ],
  [
    '그림 크기를 한 곳에만 맞춘다 (한글이 잘라 그리거나 비율이 뭉개진다)',
    'packages/compose/src/조판.ts',
    "  손대기('hp:imgClip', { left: '0', right: w, top: '0', bottom: h });",
    "  // imgClip 안 맞춤",
    'packages/compose',
  ],
  [
    '같은 그림을 넣을 때마다 파일을 새로 넣는다 (문서가 부푼다)',
    'packages/doc/src/그림.ts',
    "    if (통.read(n).equals(바이트)) {",
    "    if (false) {",
    'packages/doc',
  ],
  [
    '그림 크기를 못 읽으면 짐작해서 넣는다',
    'packages/doc/src/그림.ts',
    "export function 그림크기(바이트: Buffer): 결과<그림잰것> {",
    "export function 그림크기(바이트: Buffer): 결과<그림잰것> { return 됨({ 너비px: 100, 높이px: 100 });",
    'packages/compose',
  ],
  [
    '빈 값 속성을 값 없는 속성으로 쓴다 (한글이 파일을 거부한다)',
    'packages/owpml/src/xml/serialize.ts',
    '  if (!a.hasValue) {',
    "  if (a.raw === '') {",
    'packages/owpml',
  ],
  [
    '묶음이 반쯤 됐을 때 몇 개가 됐는지 안 알려 준다 (부르는 쪽이 두 번 쓴다)',
    'packages/server/src/도구.ts',
    "            { done: i, failed_at: i, failed_op: e.op, results: 낸것 },",
    "            {},",
    'packages/server',
  ],
  [
    'replace 길목이 제어문자를 그냥 받는다 (딴 길로 새어 들어간다)',
    'packages/doc/src/본문.ts',
    ['    // 막는 자리는 글이 들어오는 길목마다 있어야 한다.',
      '    const 나쁜것 = 못쓰는제어문자(새글);'],
    ['    // 막는 자리는 글이 들어오는 길목마다 있어야 한다.',
      '    const 나쁜것 = undefined; const _쓴다 = 못쓰는제어문자;'],
    'packages/server',
  ],
  [
    'compose 가 제어문자를 앞에서 안 막는다 (어느 블록인지 모른다)',
    'packages/compose/src/조판.ts',
    "  const 나쁜것 = 블록속나쁜글자(블록들)",
    "  const 나쁜것 = undefined && 블록속나쁜글자(블록들)",
    'packages/server',
  ],
  [
    'XML 이 못 쓰는 제어문자를 그냥 받는다 (한글이 그 파일을 못 연다)',
    'packages/doc/src/본문.ts',
    ['    // 말없이 빼 버리면 글이 조용히 달라지니, 어디에 있는지 짚어 주고 멈춘다.',
      '    const 나쁜것 = 못쓰는제어문자(새글);'],
    ['    // 말없이 빼 버리면 글이 조용히 달라지니, 어디에 있는지 짚어 주고 멈춘다.',
      '    const 나쁜것 = undefined;'],
    'packages/server',
  ],
  [
    '줄바꿈·탭까지 못 쓰는 글자로 잡는다 (멀쩡한 글이 막힌다)',
    'packages/owpml/src/xml/edit.ts',
    "    if (n < 0x20 && n !== 0x09 && n !== 0x0a && n !== 0x0d) {",
    "    if (n < 0x20) {",
    'packages/server',
  ],
  [
    '덮인 자리를 딴 칸처럼 돌려준다 (같은 글이 두 번 나오고 쓰면 알 수 없는 말이 난다)',
    'packages/doc/src/문서.ts',
    "      if (자리.row !== 셀주소.row || 자리.col !== 셀주소.col) {",
    "      if (false) {",
    'packages/server',
  ],
  [
    'get_content 가 합침을 안 드러낸다 (모델이 두 칸인 줄 안다)',
    'packages/server/src/도구.ts',
    "            ...(자리.rowSpan > 1 ? { rowspan: 자리.rowSpan } : {}),",
    "            ...({}),",
    'packages/server',
  ],
  [
    'find 가 덮인 자리도 칸으로 낸다 (같은 칸이 두 번 나온다)',
    'packages/server/src/도구.ts',
    "                  const 시작 = tt.시작셀(y, x);",
    "                  const 시작 = tt.셀(y, x);",
    'packages/server',
  ],
  [
    'delete_row 가 글 든 줄도 그냥 지운다 (내용이 말없이 날아간다)',
    'packages/server/src/도구.ts',
    "      const 지우기 = t.줄지우기(e.at, e.count ?? 1, e.force !== true);",
    "      const 지우기 = t.줄지우기(e.at, e.count ?? 1, false);",
    'packages/server',
  ],
  [
    'delete_row 가 at 없이도 지운다 (엉뚱한 줄이 날아간다)',
    'packages/server/src/도구.ts',
    ['      // 지우기에서 그런 기본값을 두면 **엉뚱한 줄을 말없이 지운다.**',
      '      if (e.at === undefined) {'],
    ['      // 지우기에서 그런 기본값을 두면 **엉뚱한 줄을 말없이 지운다.**',
      '      if (false) {'],
    'packages/server',
  ],
  [
    '마지막 줄까지 지운다 (줄 없는 표는 한글이 안 연다)',
    'packages/doc/src/표.ts',
    "    if (끝 - 자리 >= this.줄수) {",
    "    if (false) {",
    'packages/server',
  ],
  [
    '굽는 자리를 .gitignore 에서 뺀다 (dirty 가 늘 켜져 쓸모없어진다)',
    '.gitignore',
    "dist.굽는중.*/",
    "# (뺐다)",
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '굽고도 자국을 안 남긴다 (어느 소스에서 구웠는지 모른다)',
    '검증/빌드.mjs',
    "  fs.writeFileSync(path.join(굽는곳, '구운것.json'), `${JSON.stringify({",
    "  if (false) fs.writeFileSync(path.join(굽는곳, '구운것.json'), `${JSON.stringify({",
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '안 올린 변경이 있어도 dirty 를 안 켠다 (자국이 거짓말한다)',
    '검증/빌드.mjs',
    "    ...(안올린것 !== undefined ? { dirty: 안올린것.length > 0 } : {}),",
    "    ...({}),",
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    '옛 방식대로 dist 를 지우고 그 자리에 굽는다 (굽는 내내 밖에서 못 읽는다)',
    '검증/빌드.mjs',
    "const 굽는곳 = `${낼곳}.굽는중.${process.pid}`;",
    "const 굽는곳 = 낼곳;",
    'packages/server/test/굽는동안.test.ts',
  ],
  [
    'CJS 로 묶였을 때 자리를 못 찾게 한다 (번들에서 판이 0.0.0 이 된다)',
    'packages/server/src/서버.ts',
    "  if (typeof __dirname === 'string' && __dirname) return __dirname;",
    "  if (false) return '';",
    'packages/server',
  ],
  [
    '이름이 다른 package.json 도 읽는다 (남의 판을 제 판이라 말한다)',
    'packages/server/src/서버.ts',
    "        if (j.name === 서버이름 && typeof j.version === 'string') return j.version;",
    "        if (typeof j.version === 'string') return j.version;",
    'packages/server',
  ],
  [
    '못 찾았을 때 그럴듯한 수를 지어낸다 (갈라진 것을 못 알아본다)',
    'packages/server/src/서버.ts',
    "  if (시작 === undefined) return '0.0.0';",
    "  if (시작 === undefined) return '0.4.1';",
    'packages/server',
  ],
  [
    '서버 판을 package.json 이 아니라 못 박은 수로 말한다 (판이 갈라진다)',
    'packages/server/src/서버.ts',
    "      if (j.name === 서버이름 && typeof j.version === 'string') return j.version;",
    "      if (j.name === 서버이름 && typeof j.version === 'string') return '0.1.0';",
    'packages/server',
  ],
  [
    'get_content 가 필수라 적어 놓은 id 를 안 낸다 (엄격한 클라이언트가 답을 거절한다)',
    'packages/server/src/도구.ts',
    "          ok: true, id: 인자.doc_id, kind: 'document', text: 온글,",
    "          ok: true, kind: 'document', text: 온글,",
    'packages/server',
  ],
  [
    'set_text 가 칸의 첫 문단만 간다 (둘째 줄에 옛 글이 남는다)',
    'packages/server/src/도구.ts',
    "      const r = e.id.startsWith('cell_') ? d.칸글바꾸기(e.id, e.text) : d.글바꾸기(e.id, e.text);",
    "      const r = d.글바꾸기(e.id, e.text);",
    'packages/server',
  ],
  [
    '칸 글을 문단마다 안 가르고 이어 붙인다 (두 줄인 줄 모른다)',
    'packages/server/src/도구.ts',
    "        const 글 = 줄들.map((x) => x.text).join('\\n');",
    "        const 글 = 줄들.map((x) => x.text).join('');",
    'packages/server',
  ],
  [
    "칸에 넣을 때 남는 문단을 안 비운다 (옛 글이 뒤에 붙는다)",
    "packages/doc/src/문서.ts",
    "      나눔 = 문단들.map((_, i) => 줄들[i] ?? '');",
    "      나눔 = 문단들.map((p, i) => 줄들[i] ?? p.글);",
    "packages/doc",
  ],
  [
    '훑기 기본 한도를 50으로 되돌린다 (계획서 뒷절이 통째로 안 보인다)',
    'packages/server/src/도구.ts',
    "      const 한도 = 인자.limit ?? (인자.text === undefined ? 500 : 50);",
    "      const 한도 = 인자.limit ?? 50;",
    'packages/server',
  ],
  [
    '잘려 놓고 안 잘렸다고 한다 (못 본 줄도 모른다)',
    'packages/server/src/도구.ts',
    "      const 잘림 = 나온것.length > 자른것.length;",
    "      const 잘림 = false;",
    'packages/server',
  ],
  [
    'get_outline 이 잘려 놓고 안 잘렸다고 한다',
    'packages/server/src/도구.ts',
    "      const 잘림 = 것들.length > 자른것.length;",
    "      const 잘림 = false;",
    'packages/server',
  ],
  [
    'find 가 문단에 in_cell 을 안 붙인다 (빈 자리가 어느 칸인지 모른다)',
    'packages/server/src/도구.ts',
    "              ...(칸 !== undefined ? { in_cell: 칸 } : {}),",
    "              ...(false ? { in_cell: 칸 } : {}),",
    'packages/server',
  ],
  [
    'in_cell 이 안쪽 칸이 아니라 바깥 칸을 가리킨다 (회신서 안을 못 집는다)',
    'packages/server/src/도구.ts',
    "                for (const q of findAll(셀.subList, 'hp:p')) 칸속.set(q, 칸아이디);",
    "                for (const q of findAll(셀.subList, 'hp:p')) if (!칸속.has(q)) 칸속.set(q, 칸아이디);",
    'packages/server',
  ],
  [
    'get_content 가 칸 id 없이 글만 준다 (그 칸을 가리킬 길이 없어진다)',
    'packages/server/src/도구.ts',
    "            id: 아이디, text: 칸줄글(시작.el), row: y, col: x,",
    "            id: '', text: 칸줄글(시작.el), row: y, col: x,",
    'packages/server',
  ],
  [
    'get_content 가 id 없이 부르면 빈 글을 낸다 (전체 흐름을 못 읽는다)',
    'packages/server/src/도구.ts',
    '        const 온글 = 문서글(것.it.d);',
    "        const 온글 = 문서글(것.it.d) && '';",
    'packages/server',
  ],
  [
    'find 가 안 빈 표도 비었다고 한다 (빈 표 고르기가 어긋난다)',
    'packages/server/src/도구.ts',
    "                  rows: tt.줄수, cols: tt.칸수, empty: 온글.trim() === '',",
    "                  rows: tt.줄수, cols: tt.칸수, empty: true,",
    'packages/server',
  ],
  [
    'get_content 가 안 빈 표도 비었다고 한다 (빈 표 고르기가 어긋난다)',
    'packages/server/src/도구.ts',
    "      const 다빔 = 칸들.every((c) => String(c['text'] ?? '').trim() === '');",
    '      const 다빔 = true;',
    'packages/server',
  ],

  // ── 2026-10-07 한글 글 내보내기와 대 보고 고친 것 ──────────────────────────
  [
    '덧말을 안 읽는다 (덧말 단 낱말이 본문에서 빠진다)',
    'packages/owpml/src/xml/edit.ts',
    "  if (c.name === 'hp:dutmal') {",
    "  if (c.name === 'hp:dutmal-안읽음') {",
    'packages/server',
  ],
  [
    'set_text 가 덧말을 글 조각으로 안 센다 (덧말 앞에 넣은 글이 덧말 뒤로 간다)',
    'packages/doc/src/본문.ts',
    '        return 고정 === undefined ? [] : [{ 고정: c, 글: 고정 }];',
    '        return [];',
    'packages/server',
  ],
  [
    '번호를 셀 때 깊은 수준을 처음으로 안 돌린다 (「가. 나.」 다음 「2.」 아래가 「다.」)',
    'packages/doc/src/번호.ts',
    '      for (const k of [...셈.keys()]) if (k > 수준) 셈.delete(k);',
    '      void 0;',
    'packages/doc',
  ],
  [
    '번호틀 글의 윗수준(^1)을 지금 셈이 아니라 시작 값으로 쓴다',
    'packages/doc/src/번호.ts',
    '        const 값 = 셈.get(k) ?? 틀.get(k)?.시작 ?? 1;',
    '        const 값 = 틀.get(k)?.시작 ?? 1;',
    'packages/doc',
  ],
  [
    '번호 정의를 읽다가 머리글을 더럽힌다 (안 고친 문서가 바이트째 달라진다)',
    'packages/doc/src/머리글.ts',
    "      const l = firstChildNamed(this.refList, 이름);",
    "      const l = this.목록(이름);",
    'packages/doc',
  ],
  [
    '번호가 붙는 문단에 번호를 또 써도 말이 없다 (「1. 1. 목적」)',
    'packages/server/src/도구.ts',
    "          if (말) { x['note'] = x['note'] ? `${x['note'] as string} / ${말}` : 말; 알림들.push(`${x['id'] as string}: ${말}`); }",
    '          void 말;',
    'packages/server',
  ],
  [
    '번호 겹침을 「목 적」 같은 글에도 말한다 (문장부호 없는 한 글자를 번호로 친다)',
    'packages/server/src/도구.ts',
    '[.)）](?![0-9])|^[①-⑳㉠-㉭㉮-㉻]/.test(글)',
    '[.)）]?(?![0-9])|^[①-⑳㉠-㉭㉮-㉻]/.test(글)',
    'packages/server',
  ],
  [
    '사용자 영역 글머리표를 그대로 낸다 (U+F0FC — 모델에게는 뜻 없는 글자)',
    'packages/doc/src/번호.ts',
    'if (자) 지도.set(p, 읽을글머리(자));',
    'if (자) 지도.set(p, 자);',
    'packages/doc',
  ],
  [
    '보통 글머리표까지 「●」로 바꾼다 (「-」「∘」를 잃는다)',
    'packages/doc/src/번호.ts',
    "? '●' : 자;",
    "? '●' : '●';",
    'packages/doc',
  ],
  [
    '위쪽 사용자 영역 글머리표를 그대로 낸다 (U+F0000~)',
    'packages/doc/src/번호.ts',
    "p{Co}$/u.test(자) ?",
    "p{Co}$/u.test(자) && 자.length === 1 ?",
    'packages/doc',
  ],
  [
    '칸 읽기가 줄마다 붙는 번호·글머리표를 안 준다',
    'packages/server/src/도구.ts',
    '            ...(표지.has(p.el) ? { numbering: 표지.get(p.el)! } : {}),',
    '',
    'packages/server',
  ],
  [
    '뼈대의 칸이 번호 붙는 줄 수를 안 준다',
    'packages/server/src/도구.ts',
    '                ...(번호줄 ? { numbered_lines: 번호줄 } : {}),',
    '',
    'packages/server',
  ],
  [
    '문단 읽기가 번호를 안 준다',
    'packages/server/src/도구.ts',
    "          { ok: true, id: 인자.id, kind: 'paragraph', text: r.value.문단.글, ...(표지 ? { numbering: 표지 } : {}) });",
    "          { ok: true, id: 인자.id, kind: 'paragraph', text: r.value.문단.글 });",
    'packages/server',
  ],
  // ── 2026-10-07 두 검토(실사용·견딤성)에서 고친 것 ────────────────────────────
  [
    'replace 가 빈칸 개수를 안 가린다 (두 칸 → 한 칸이 모든 빈칸 덩이를 간다)',
    'packages/doc/src/본문.ts',
    "  return [...찾을글].map((c) => (가로빈칸.test(c) ? 빈칸 : 막기(c))).join('');",
    "  return 찾을글.split(/\\s+/).map(막기).join('\\\\s+');",
    'packages/server',
  ],
  [
    'find 가 빈칸 개수를 안 가린다 (「(지 면)」이 「(지  면)」에 걸린다)',
    'packages/server/src/도구.ts',
    "  return 글.replace(/[\\s\\u00a0\\u2000-\\u200a\\u202f\\u3000]/g, ' ');",
    "  return 글.replace(/\\s+/g, ' ');",
    'packages/server',
  ],
  [
    '이미 같은 글로 바꾼 것도 바뀐 것으로 센다 (597곳이 바뀌었다고 한다)',
    'packages/doc/src/본문.ts',
    '          if (m === 새글) return m;',
    '          if (m === 새글 && 바뀐수 < 0) return m;',
    'packages/server',
  ],
  [
    'set_text 가 가운데를 한 덩이로 고친다 (두 곳 사이 각주가 낱말 한가운데로)',
    'packages/doc/src/본문.ts',
    '  if (같은수 * 2 < n) return 통째();',
    '  return 통째();',
    'packages/doc',
  ],
  [
    'set_text 가 고칠 수 있는지 다 보지 않고 고친다 (반쯤 고치고 거절)',
    'packages/doc/src/본문.ts',
    '      if (!봄.ok) return 봄;',
    '      void 봄;',
    'packages/server',
  ],
  [
    '잃은 서식을 세고도 말하지 않는다',
    'packages/server/src/도구.ts',
    '      if (r.value.잃은서식 > 0) {',
    '      if (r.value.잃은서식 < 0) {',
    'packages/server',
  ],
  [
    '바로 덮어쓴다 (쓰다 실패하면 원본이 0바이트)',
    'packages/server/src/도구.ts',
    '        fs.writeFileSync(임시, 바이트);\n        fs.renameSync(임시, 낼곳);',
    '        fs.writeFileSync(낼곳, 바이트); void 임시;',
    'packages/server',
  ],
  [
    '연 뒤 밖에서 바뀐 파일을 말없이 덮는다',
    'packages/server/src/도구.ts',
    '        && 것.it.파일표 !== undefined && 파일표(낼곳) !== 것.it.파일표 && !인자.force) {',
    '        && 것.it.파일표 !== undefined && 파일표(낼곳) !== 것.it.파일표 && !인자.force && false) {',
    'packages/server',
  ],
  [
    '고친 문서의 미리보기에 옛 글이 남는다 (지운 이름이 zip 에 남는다)',
    'packages/doc/src/문서.ts',
    '    if (고쳤나) this.통.미리보기갈기(this.미리보기글());',
    '    void this.미리보기글;',
    'packages/server',
  ],
  [
    '한 시간 안 쓰면 저장 안 한 고침도 버린다',
    'packages/server/src/문서방.ts',
    '      if (때 - it.마지막으로쓴때 > 수명밀리초 && !it.안저장) this.방.delete(id);',
    '      if (때 - it.마지막으로쓴때 > 수명밀리초) this.방.delete(id);',
    'packages/server',
  ],
  [
    '속성으로 들어가는 제어문자를 입구에서 안 막는다 (글꼴·링크·책갈피)',
    'packages/server/src/인자검사.ts',
    '      const 나쁜것 = 못쓸글자(값);',
    '      const 나쁜것 = undefined as ReturnType<typeof 못쓸글자>;',
    'packages/server',
  ],
  [
    '저장 길목이 속성 속 제어문자를 놓친다 (깨진 XML 을 저장했다고 한다)',
    'packages/doc/src/문서.ts',
    '      const 나쁜것 = 못쓰는제어문자(xml);',
    '      const 나쁜것 = undefined as ReturnType<typeof 못쓰는제어문자>;',
    'packages/doc',
  ],
  [
    '인자 이름이 원형 이름이면 터진다 (constructor·__proto__)',
    'packages/server/src/인자검사.ts',
    '        s.properties && Object.prototype.hasOwnProperty.call(s.properties, k) ? s.properties[k] : undefined;',
    '        s.properties?.[k];',
    'packages/server',
  ],
  [
    '끝없는 수를 받는다 (Infinity)',
    'packages/server/src/인자검사.ts',
    '      if (!Number.isFinite(값)) {',
    '      if (false) {',
    'packages/server',
  ],
  [
    'compose 블록 가운데서 던지면 앞 블록을 안 알린다',
    'packages/compose/src/조판.ts',
    '        r = this.블록쓰기(s, b, i);\n      } catch (e) {\n        r = 안됨((e as Error).message ?? String(e), \'그 값을 고쳐라.\');\n      }',
    '        r = this.블록쓰기(s, b, i);\n      } finally { /* 받지 않는다 */ }',
    'packages/compose',
  ],
  [
    'compose 의 색 이름을 짜기 전에 안 본다 (shape 테두리 blue 가 그대로)',
    'packages/server/src/도구.ts',
    '      if (값탈) return 못함(값탈,',
    '      if (값탈 && false) return 못함(값탈,',
    'packages/server',
  ],
  [
    'ID 에 문서마다 소금을 안 친다 (딴 문서의 ID 로 엉뚱한 문단을 고친다)',
    'packages/doc/src/식별자.ts',
    '    if (this.아이디에서.size === 0) this.다음번호 = Math.abs(Math.trunc(소금)) % 자리;',
    '    void 소금;',
    'packages/server',
  ],
  [
    '표 검사가 칸 지도에 안 센다 (겹친 셀을 못 잡는다)',
    'packages/doc/src/표.ts',
    '          if (셈[k]! < 65535) 셈[k]!++;',
    '          셈[k] = 1;',
    'packages/doc',
  ],
  [
    '너무 큰 요청 줄을 버리지 않는다 (서버가 닫힌다)',
    'packages/server/src/서버.ts',
    '    if (쌓인 > 한도) {',
    '    if (쌓인 > 한도 && false) {',
    'packages/server',
  ],
  [
    'find 가 머리말 안 문단이라고 안 한다',
    'packages/server/src/도구.ts',
    "              ...(closestNamed(p.el, 'hp:header') ? { in_header: 'header' } : closestNamed(p.el, 'hp:footer') ? { in_header: 'footer' } : {}),",
    '',
    'packages/server',
  ],
  [
    '크기 0 인 그림을 받는다 (NaN 이 들어간다)',
    'packages/doc/src/그림.ts',
    '  if (!(잰것.value.너비px > 0) || !(잰것.value.높이px > 0)) {',
    '  if (false) {',
    'packages/server',
  ],
  [
    '같은 이름 부품이 둘인 zip 을 연다 (구역 2개로 읽고 둘 다 저장)',
    'packages/hwpx/src/container.ts',
    '      if (본것.has(e.name)) {',
    '      if (본것.has(e.name) && false) {',
    'packages/server',
  ],
  [
    '깨진 manifest 를 연다 (그대로 옮겨 저장)',
    'packages/hwpx/src/container.ts',
    '        parseXml(c.readText(부품.manifest));',
    '        void parseXml;',
    'packages/server',
  ],
  [
    '깨진 부품을 열면 어느 부품인지 안 말한다',
    'packages/doc/src/문서.ts',
    '      doc = 부품읽기(이름, () => parseXml(this.통.readText(이름)));',
    '      doc = parseXml(this.통.readText(이름)); void 부품읽기;',
    'packages/server',
  ],
  [
    'manifest 이름의 틀린 퍼센트 꼴에 터진다 (URI malformed)',
    'packages/hwpx/src/container.ts',
    '      try { 이름 = decodeURIComponent(이름); } catch { /* 그대로 */ }',
    '      이름 = decodeURIComponent(이름);',
    'packages/server',
  ],
  // ── 학교 양식 함정 넷 (2026-10-22 가산점 신청서) ─────────────────────────
  // 한글로 그려 재는 쪽은 `검증/양식함정.mjs`(--한글)다. 여기 것은 시험이 잡는지 본다.
  [
    '빈 문단에 글을 넣고 줄 정보를 안 지운다 (한글이 여러 줄 글을 한 줄에 겹쳐 그린다)',
    'packages/doc/src/본문.ts',
    '      줄정보지우기(this.el);',
    '      void 줄정보지우기;',
    'packages/doc',
  ],
  [
    '빈 문단에 글을 넣을 때 빈 런을 두고 charPr 0 런을 새로 낸다 (12pt 양식에 10pt 로 찍힌다)',
    'packages/doc/src/본문.ts',
    [
      '      const 빈런 = 런들[0];',
      '      if (빈런) appendChild(빈런, 새칸);',
      '      else {',
      "        const 런 = createElement('hp:run', { charPrIDRef: 앞런서식(this.el) }, [새칸]);",
    ],
    [
      '      const 빈런 = undefined as ElementNode | undefined;',
      '      if (빈런) appendChild(빈런, 새칸);',
      '      else {',
      "        const 런 = createElement('hp:run', { charPrIDRef: '0' }, [새칸]);",
    ],
    'packages/doc',
  ],
  [
    '쪽 넘김 짝을 거꾸로 넣는다 (나눔을 TABLE 로 — 한글은 셀 단위로 나눔으로 읽는다)',
    'packages/doc/src/표.ts',
    "    const 표기 = { 나눔: 'CELL', 셀단위: 'TABLE', 안나눔: 'NONE' } as const;",
    "    const 표기 = { 나눔: 'TABLE', 셀단위: 'CELL', 안나눔: 'NONE' } as const;",
    'packages/doc',
  ],
  [
    '칸 ID 에 서식을 주면 첫 문단에만 준다 (조용한 반쪽)',
    'packages/doc/src/문서.ts',
    "    if (r.ok && r.value.갈래 === '셀') return this.칸문단들(id);",
    "    if (r.ok && r.value.갈래 === '셀' && false) return this.칸문단들(id);",
    'packages/doc',
  ],
  [
    '글자 서식을 런마다가 아니라 첫 런 서식으로 덮는다 (「○」 런까지 글 런 모양이 된다)',
    'packages/doc/src/문서.ts',
    '        const 새 = 얹기(옛);',
    "        const 새 = 얹기(getAttr(p.런들[0]!, 'charPrIDRef') ?? '0');",
    'packages/doc',
  ],
  [
    '칸 ID 에 정렬을 주면 첫 문단에만 준다',
    'packages/doc/src/문서.ts',
    '      if (확보.value.id === p.문단모양) continue;',
    '      if (확보.value.id === p.문단모양) continue; else { p.문단모양주기(확보.value.id); 바뀐수++; break; }',
    'packages/doc',
  ],
  [
    '글자처럼 취급을 끄고 표를 붙든 문단의 줄 정보를 안 지운다',
    'packages/doc/src/표.ts',
    "    if (위 !== undefined) for (const 배치 of childrenNamed(위, 'hp:linesegarray')) removeNode(배치);",
    '    void 위;',
    'packages/doc',
  ],
  [
    'set_table 이 treat_as_char 를 받고도 안 듣는다 (조용한 무동작)',
    'packages/server/src/도구.ts',
    '        const r = t.value.글자처럼주기(e.treat_as_char);',
    '        const r = t.value.글자처럼주기(true);',
    'packages/server',
  ],
  [
    'get_content 가 표의 treat_as_char 를 안 낸다 (써 놓고 확인할 길이 없다)',
    'packages/server/src/도구.ts',
    '          treat_as_char: t.글자처럼,',
    '',
    'packages/server',
  ],
  // ── 글보다 뒤를 가리키는 넘친 줄 정보 (2026-11-05) ──────────────────────────
  [
    '저장할 때 넘친 줄 정보를 안 지운다 (넘친 줄 정보가 그대로 나간다)',
    'packages/doc/src/문서.ts',
    '    for (const doc of this.구역doc.values()) this.지운넘친줄정보 += 넘친줄정보지우기(doc.root);',
    '    void 넘친줄정보지우기;',
    'packages/doc',
  ],
  [
    '한 칸 넘는 줄 정보까지 지운다 (한글이 여는 멀쩡한 파일의 바이트가 바뀐다)',
    'packages/doc/src/본문.ts',
    '    if (끝 > 문단글위길이(p) + 1) {',
    '    if (끝 > 문단글위길이(p)) {',
    'packages/doc',
  ],
  [
    '표 칸 안 문단은 안 본다 (가장 바깥 문단만 훑는다)',
    'packages/doc/src/본문.ts',
    [
      "  for (const p of findAll(뿌리, 'hp:p')) {",
      "    const 배치들 = childrenNamed(p, 'hp:linesegarray');",
    ],
    [
      "  for (const p of childrenNamed(뿌리, 'hp:p')) {",
      "    const 배치들 = childrenNamed(p, 'hp:linesegarray');",
    ],
    'packages/doc',
  ],
  [
    'save_document 가 넘친 줄 정보를 지운 것을 말하지 않는다 (조용한 고침)',
    'packages/server/src/도구.ts',
    '      const 지운줄 = 것.it.d.지운넘친줄정보;',
    '      const 지운줄 = 0;',
    'packages/server',
  ],
];
/** 찾을 글의 줄끝을 파일에 맞춘다. 파일마다 LF 이기도 CRLF 이기도 하다 */
function 줄끝맞추기(파일글, 찾을글) {
  const CRLF = String.fromCharCode(13, 10);
  const LF = String.fromCharCode(10);
  const 벗긴것 = 찾을글.split(CRLF).join(LF);
  return 파일글.includes(CRLF) ? 벗긴것.split(LF).join(CRLF) : 벗긴것;
}

const 되돌릴것 = new Map();   // 파일 → 원래 내용

/**
 * **강제로 죽으면 고장이 나무에 남는다.**
 *
 * 아래 `process.on('exit')` 과 SIGINT·SIGTERM 은 얌전히 죽을 때만 돈다.
 * `Stop-Process -Force`(윈도우) · `SIGKILL` 로 죽으면 **셋 다 안 돈다.**
 * 2026-09-04 에 실제로 겪었다 — 배경으로 넘어간 이 스크립트를 죽였더니
 * 손댄 적 없는 `packages/server/src/서버.ts` 에 고장이 남아 있었다.
 * git 이 보는 파일이라 `git status` 로 잡긴 했지만, 못 보고 커밋했으면
 * 「남의 package.json 판을 제 판이라 한다」 는 고장이 그대로 나갈 뻔했다.
 *
 * 그래서 고장을 심기 **전에** 원본을 딴 자리에 떨어뜨려 둔다. 죽어도 파일은
 * 남으므로, **다음 실행이 그걸 보고 먼저 되돌린다.**
 */
const 자국칸 = path.join(os.tmpdir(), 'hwpx-고장자국');

function 자국남기기(파일, 원본) {
  fs.mkdirSync(자국칸, { recursive: true });
  fs.writeFileSync(path.join(자국칸, `${process.pid}.json`),
    JSON.stringify({ 파일, 원본 }), 'utf8');
}
function 자국지우기() {
  fs.rmSync(path.join(자국칸, `${process.pid}.json`), { force: true });
}

/** 지난번에 죽으며 두고 간 고장을 되돌린다. **돌리기 전에 먼저 한다.** */
function 두고간것되돌리기() {
  if (!fs.existsSync(자국칸)) return;
  for (const 이름 of fs.readdirSync(자국칸)) {
    const 길 = path.join(자국칸, 이름);
    const 쥔이 = Number(이름.replace(/\.json$/, ''));
    // 아직 살아 있는 프로세스의 자국이면 남의 일이다 — 건드리지 않는다
    if (Number.isFinite(쥔이) && 쥔이 !== process.pid) {
      try { process.kill(쥔이, 0); continue; } catch { /* 죽었다 */ }
    }
    try {
      const { 파일, 원본 } = JSON.parse(fs.readFileSync(길, 'utf8'));
      if (fs.readFileSync(파일, 'utf8') !== 원본) {
        fs.writeFileSync(파일, 원본, 'utf8');
        console.log(`※ 지난번에 죽으며 두고 간 고장을 되돌렸다: ${파일}`);
      }
    } catch { /* 자국이 깨졌으면 지우기만 한다 */ }
    fs.rmSync(길, { force: true });
  }
}
두고간것되돌리기();

function 되돌리기() {
  for (const [f, 글] of 되돌릴것) fs.writeFileSync(f, 글, 'utf8');
  되돌릴것.clear();
  자국지우기();
}
process.on('exit', 되돌리기);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { 되돌리기(); process.exit(130); });

// **자리만 세어 보고 끝낸다** (`--자리만`).
//
// 한 바퀴 도는 데 스무 분이 넘는다. 앵커가 겹쳤는지만 보려고 스무 분을 기다리면
// 고치는 사람이 안 본다 — 안 보는 막이는 없는 것과 같다. 몇 초에 끝낸다.
// **이름에 그 말이 든 것만 돈다** (`--골라 각주`).
// 한 바퀴가 스무 분이 넘는다. 방금 더한 것 하나를 보려고 스무 분을 기다리면
// 고치는 사람이 안 돌린다 — 안 돌리는 막이는 없는 것과 같다.
const 고른말 = process.argv.includes('--골라')
  ? process.argv[process.argv.indexOf('--골라') + 1] : undefined;
const 돌릴것 = 고른말 === undefined
  ? 고장들 : 고장들.filter(([이름]) => 이름.includes(고른말));
if (고른말 !== undefined) {
  console.log(`「${고른말}」 이 든 고장 ${돌릴것.length}가지만 돈다 (전체 ${고장들.length})`);
}

if (process.argv.includes('--자리만')) {
  const 탈 = [];
  for (const [이름, 파일, 원래글] of 돌릴것) {
    let 원본;
    try { 원본 = fs.readFileSync(파일, 'utf8'); }
    catch { 탈.push([이름, `${파일} 파일이 없다`]); continue; }
    const 찾을글 = 줄끝맞추기(원본, 줄잇기(원래글));
    const 몇 = 원본.split(찾을글).length - 1;
    if (몇 !== 1) 탈.push([이름, 몇 === 0 ? '자리를 못 찾았다' : `자리가 ${몇}군데다`]);
  }
  console.log(`고장 ${돌릴것.length}가지의 자리를 셌다 — 탈 ${탈.length}개`);
  for (const [이름, 왜] of 탈) console.log(`  ✗ ${이름}: ${왜}`);
  process.exit(탈.length ? 1 : 0);
}

let 잡음 = 0;
const 못잡음 = [];

for (const [이름, 파일, 원래글, 고장난글, 어디] of 돌릴것) {
  const 원본 = fs.readFileSync(파일, 'utf8');
  const 찾을글 = 줄끝맞추기(원본, 줄잇기(원래글));
  const 넣을글 = 줄끝맞추기(원본, 줄잇기(고장난글));
  if (!원본.includes(찾을글)) {
    못잡음.push([이름, '고장 낼 자리를 못 찾았다 — 소스가 바뀌었나']);
    continue;
  }
  // **자리가 여럿이면 고장이 딴 데 난다.** `replace` 는 첫 자리만 갈아 끼우니,
  // 내가 겨눈 곳이 아닌 데가 고장 나고도 시험은 빨개진다 — 초록이 아니라
  // **거짓 빨강**이다. 「이걸 잡는다」고 적어 둔 말이 거짓이 된다.
  if (원본.split(찾을글).length - 1 !== 1) {
    못잡음.push([이름, `고장 낼 자리가 ${원본.split(찾을글).length - 1}군데다 — 앵커를 더 좁혀라`]);
    continue;
  }
  되돌릴것.set(파일, 원본);
  자국남기기(파일, 원본);   // **고장을 심기 전에** 남긴다. 뒤에 남기면 그 사이에 죽는다
  fs.writeFileSync(파일, 원본.replace(찾을글, 넣을글), 'utf8');

  const r = spawnSync(process.execPath, [
    path.join('node_modules', 'vitest', 'vitest.mjs'), 'run', 어디, '--reporter=dot',
  ], { encoding: 'utf8' });

  fs.writeFileSync(파일, 원본, 'utf8');
  되돌릴것.delete(파일);

  if (r.status === 0) {
    못잡음.push([이름, '고장 냈는데 시험이 **통과**했다']);
    console.log(`  ✗ ${이름}`);
  } else {
    잡음++;
    const 몇개 = /(\d+) failed/.exec((r.stdout ?? '') + (r.stderr ?? ''));
    console.log(`  ○ ${이름}  → ${몇개 ? 몇개[1] + '개 실패' : '실패'}`);
  }
}

console.log();
console.log(`고장 ${돌릴것.length}가지 — 시험이 잡은 것 ${잡음} / 못 잡은 것 ${못잡음.length}`);
for (const [이름, 왜] of 못잡음) console.log(`  ✗ ${이름}: ${왜}`);
process.exit(못잡음.length ? 1 : 0);
