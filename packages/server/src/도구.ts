/**
 * 도구 표면 — 4단계 최소 세트 **10개.**
 *
 * ## 도구 설명은 모델이 읽는 글이다
 *
 * 사람 문서가 아니다. 모델이 이걸 읽고 **부를지 말지**를 정한다.
 * 그래서 무엇을 하는지보다 **언제 쓰는지**를 먼저 적는다.
 *
 * ## 주석(annotations)이 왜 붙나
 *
 * `readOnlyHint: true` 인 도구는 호스트가 확인 없이 통과시킬 수 있다.
 * 읽기 도구 넷에 이걸 달아 두면 **탐색이 가벼워진다** —
 * 문서를 훑어보는 데 사람이 매번 허락하지 않아도 된다.
 *
 * `destructiveHint: true` 는 반대다. 덮어쓸 수 있는 것에만 단다.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  문서, 표, 문단, 됨, 안됨, 셀아이디풀기, 곁글인가, 든것보기,
  type 결과, type 글자모양패치, 그림들이기,
} from '@hwpx/doc';
import { 조판, 블록종류, type 블록, 정렬맞추기, 크기맞추기, 뜨기, 조각, 면풀기 }
  from '@hwpx/compose';
import { 엮기 } from '@hwpx/render';
import {
  childrenNamed, findAll, getAttr, setAttr, firstChildNamed, parseXml, pt, ptToHwp,
  appendChild, insertAfter, removeNode, closestNamed, textOf, 런글읽기, type ElementNode,
} from '@hwpx/owpml';

import {
  글자, 숫자, 정수, 참거짓, 범위, 목록, 고름, 묶음, doc_id, 절대경로,
  type 스키마,
} from './스키마.js';
import { 인자검사, 탈말, 절대경로검사 } from './인자검사.js';
import { 잘됨, 못함, type 도구결과 } from './결과내기.js';
import { 문서방, 최대열린수 } from './문서방.js';
import { HWP바꿔열기, 남의문서로, type 바꿔연것 } from './hwp열기.js';
import { 남의문서종류 } from './남의문서.js';
import { 한글로바꾸기, 한글있나, 보안창어떻게 } from './한글변환.js';
import { 겉봉보기 } from '@hwpx/container';
import { 문서글 } from './표글.js';
import { 문서검산, 곱합검산 } from './검산.js';
import { 검토 as 표기검토, type 조각 as 검토조각, type 검토표, type 지적 as 표기지적 } from './표기검토.js';
import { 채울칸, 라벨찾기, 아래칸들, 글속빈자리 } from './채우기.js';
import { 가릴것찾기 } from './가리기.js';
import { 견주기 } from './견주기.js';
import { 마크다운블록 } from './마크다운.js';

/** 파일의 크기·고친 때 — 연 뒤 밖에서 바뀌었나 견줄 때 쓴다. 없으면 빈 글 */
function 파일표(p: string): string {
  try {
    const s = fs.statSync(p);
    return `${s.size}:${s.mtimeMs}`;
  } catch {
    return '';
  }
}

/**
 * 경로의 **파일 이름**이 쓸 만한가. 윈도우에서 이름에 `:` 가 들면 대체 데이터 스트림
 * (`a.hwpx:숨은.hwpx`)이 되어, 「저장했다」는데 보이는 파일은 0바이트였다 (2026-10-07 검토).
 */
function 파일이름검사(p: string): { 이유: string; 어떻게: string } | undefined {
  const 이름 = path.basename(p);
  if (/[:*?"<>|]/.test(이름)) {
    return {
      이유: `파일 이름 「${이름}」 에 쓸 수 없는 글자(: * ? " < > |)가 있다`,
      어떻게: '윈도우는 이 글자를 파일 이름에 못 쓴다. 빼고 다시 줘라.',
    };
  }
  return undefined;
}

/**
 * 파일을 읽고 쓰다 난 오류를 **사람이 할 일**로 옮긴다. 전에는 「save_document 이 터졌다 …
 * 그래도 터지면 이 MCP 의 버그다」로 나왔다 — 가장 흔한 까닭은 한글이 그 파일을 열어 둔 것이다.
 */
function 파일오류말(e: unknown, 무엇: '읽' | '쓰'): { 이유: string; 어떻게: string } {
  const 코드 = (e as { code?: string }).code ?? '';
  const 원말 = String((e as Error).message ?? e).split('\n')[0];
  switch (코드) {
    case 'EBUSY':
      return {
        이유: `다른 프로그램이 그 파일을 잡고 있어 ${무엇}지 못했다`,
        어떻게: '한글 같은 프로그램에서 그 파일을 열어 두었으면 닫고 다시 하거나, 다른 이름으로 저장하라.',
      };
    case 'EPERM':
    case 'EACCES':
      return {
        이유: `그 파일(또는 폴더)에 ${무엇}기 권한이 없다`,
        어떻게: '읽기 전용 파일이거나 다른 프로그램이 잡고 있거나 권한이 없는 폴더다. '
          + '다른 폴더·이름으로 저장하거나, 한글에서 열어 둔 것이면 닫아라.',
      };
    case 'EISDIR':
      return { 이유: '그 경로는 파일이 아니라 폴더다', 어떻게: '폴더 안의 파일 경로를 .hwpx 까지 적어라.' };
    case 'ENOENT':
      return { 이유: `그 경로를 찾지 못했다 (${원말})`, 어떻게: '폴더가 있는지, 이름에 쓸 수 없는 글자가 없는지 보라.' };
    case 'ENOSPC':
      return { 이유: '디스크에 자리가 없다', 어떻게: '자리를 비우거나 다른 드라이브에 저장하라.' };
    default:
      return { 이유: `파일을 ${무엇}지 못했다: ${원말}`, 어떻게: '경로와 권한을 보고 다시 해라.' };
  }
}

export interface 도구주석 {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface 도구 {
  name: string;
  description: string;
  inputSchema: 스키마;
  outputSchema?: 스키마;
  annotations?: 도구주석;
  /**
   * 스키마 중첩이 3단계를 넘어야만 하는 도구는 여기에 **왜인지 적는다.**
   * 적지 않으면 린터가 깬다 — 슬그머니 깊어지는 것을 막는다.
   */
  중첩예외?: { 최대: number; 왜: string };
  처리: (인자: Record<string, unknown>, 방: 문서방) => Promise<도구결과> | 도구결과;
}

/** 인자를 검사하고, 통과하면 처리기를 부른다 */
function 검사하고<T extends Record<string, unknown>>(
  s: 스키마,
  처리: (인자: T, 방: 문서방) => Promise<도구결과> | 도구결과,
): (인자: Record<string, unknown>, 방: 문서방) => Promise<도구결과> | 도구결과 {
  return (인자, 방) => {
    const 탈 = 인자검사(인자 ?? {}, s);
    if (탈.length) {
      return 못함(
        `인자가 ${탈.length}군데 맞지 않는다`,
        `아래를 고쳐서 다시 불러라:\n${탈말(탈)}`,
      );
    }
    return 처리(인자 as T, 방);
  };
}

/** 문서를 꺼내거나, 못 꺼내면 그 까닭을 준다 */
function 문서꺼내기(방: 문서방, id: string) {
  const it = 방.꺼내기(id);
  if (it) return { ok: true as const, it };
  const { 이유, 어떻게 } = 방.못찾음말(id);
  return { ok: false as const, 결과: 못함(이유, 어떻게) };
}

// ── 문서 (5) ───────────────────────────────────────────────────────────────

const 만들기스키마 = 묶음('빈 문서를 만든다', {});

const 열기스키마 = 묶음('파일을 연다', {
  path: 절대경로('열 HWPX 파일. **.hwp(한글 옛 형식)도 받는다** — HWPX 로 바꿔서 연다'),
  read_only: 참거짓('읽기만 할 건가. 기본 false'),
  convert: 고름(
    '.hwp 를 무엇으로 바꾸나. auto(기본): 한글이 깔린 PC 면 한글로, 아니면 한글 없이. '
    + 'hangul: 한글로만 — 그림·도형·글꼴까지 (몇 초). builtin: 한글 없이 — 글·표·글자 크기·굵게만 (빠름)',
    ['auto', 'hangul', 'builtin'],
  ),
}, ['path']);

const 저장스키마 = 묶음('문서를 저장한다', {
  doc_id,
  path: 절대경로('저장할 곳. 안 주면 연 곳에 덮어쓴다'),
  overwrite: 참거짓('이미 있는 파일을 덮어쓸 건가. 기본 false — 켜지 않으면 거절한다'),
  force: 참거짓('연 뒤 밖에서(한글·다른 손잡이) 바뀐 파일이라도 덮어쓴다 — 그 고침은 사라진다. 기본 false'),
  format: 고름(
    'hwpx(기본)는 직접 쓴다. hwp·pdf·png 는 **한글이 깔린 PC 에서** 숨은 한글이 내는 내보내기 — '
    + 'path 가 꼭 있고 저장 자리는 그대로. png 는 쪽마다 x-1.png, x-2.png …',
    ['hwpx', 'hwp', 'pdf', 'png'],
  ),
  // 이 PC 에는 한글 보안 승인 모듈이 없어 「파일에 접근하려는 시도」 창이 때때로 뜬다 (2026-11-26).
  // 기본은 뜨면 곧바로 제 한글만 끈다. 사용자가 자리에서 허용을 누를 수 있을 때만 이것을 켠다.
  hangul_wait: 참거짓(
    'hwp·pdf·png 때 한글 보안 창이 뜨면 안 닫고 120초 기다린다 (기본: 곧바로 닫고 까닭을 준다). '
    + '**사용자가 자리에 있을 때만**, 창이 뜰 수 있다고 먼저 말하고 켜라',
  ),
}, ['doc_id']);

const 닫기스키마 = 묶음('문서를 닫는다', { doc_id }, ['doc_id']);

const 목록스키마 = 묶음('열려 있는 문서들', {});

// ── 읽기 (4) ───────────────────────────────────────────────────────────────

const 뼈대스키마 = 묶음('문서 뼈대를 본다', {
  doc_id,
  section: 정수('구역 번호. 기본 0'),
  limit: 범위(정수('몇 개까지 볼까. 기본 200. 잘리면 답의 truncated 가 true 다'), 1),
  // 양식은 글이 거의 다 표 안에 있다. 맨 위만 보면 아무것도 안 보인다 —
  // 학교 가정통신문은 문서 전체가 **문단 하나에 든 표 둘**이라 뼈대가 1개로 나왔다.
  in_tables: 참거짓('표 **안**의 셀까지 볼까. 양식을 채울 때 켠다. **글이 든 칸만** 나온다 — 채울 빈 칸은 find 의 kind: "cell" 로 찾는다'),
}, ['doc_id']);

const 내용스키마 = 묶음('요소 하나의 내용을 본다 (id 를 안 주면 문서 전체 글)', {
  doc_id,
  // **id 는 안 줘도 된다.** 안 주면 문서를 처음부터 끝까지 글로 낸다.
  // 고치기 전에 「전체 흐름을 먼저 읽는다」 를 하려면 이 길이 있어야 한다.
  id: 글자('요소 ID. 안 주면 문서 전체 글. get_outline 이나 find 가 준 값 (p_3f2a, tbl_9c1, cell_9c1_0_2)'),
  // **표기 검토는 도구를 늘리지 않고 여기 둔다** (Draftsmith 해체, 2026-11-28). 글 대신 지적 목록을 준다.
  review: 참거짓('켜면 글 대신 공문서 표기 검토(요일·날짜·시각·금액·항목 기호·합계…). id 없이'),
  compare: 글자('다른 열린 문서의 doc_id — 글 대신 신구대조(줄 단위 바뀐 곳). id 없이'),
}, ['doc_id']);

const 찾기스키마 = 묶음('글이나 종류로 요소를 찾는다', {
  doc_id,
  text: 글자('찾을 글. 이 글이 든 문단·셀을 찾는다'),
  kind: 고름('찾을 종류', ['paragraph', 'table', 'cell']),
  // 훑을 때(text 없이 kind 만)와 찾을 때의 기본이 다르다.
  // **훑기는 본디 전수다** — 50 으로 자르면 뒷절이 통째로 안 보인다.
  // 실제로 계획서 84문단 가운데 「4. 예산사용계획」이 51번째 뒤에 있었다.
  limit: 범위(정수('몇 개까지. 훑을 때(kind 만) 기본 500, 글로 찾을 때 기본 50'), 1),
}, ['doc_id']);

const 서식스키마 = 묶음('문서에 정의된 서식을 본다', { doc_id }, ['doc_id']);

const 엮기스키마 = 묶음('문서를 HTML 한 장으로 엮는다', {
  doc_id,
  // **큰 문서는 글자로 돌려주면 안 된다.** 그림을 박으면 3MB 가 넘는 것이 있다.
  // 그런 것을 답에 실으면 부르는 쪽 컨텍스트가 통째로 먹힌다.
  path: 절대경로(
    'HTML 을 저장할 곳 (.html). 주면 파일로 쓰고 경로만 준다 (폴더는 만든다). **있는 파일은 overwrite 없이 안 덮는다**',
  ),
  overwrite: 참거짓('path 에 이미 파일이 있으면 덮어쓸까 (기본 false)'),
  images: 참거짓('그림을 파일 안에 박을까 (기본 true). false 면 자리만 잡아 가볍게 만든다'),
  title: 글자('<title>. 안 주면 첫 글줄을 쓴다'),
}, ['doc_id']);

// ── 조판 (1) ───────────────────────────────────────────────────────────────

const 블록스키마: 스키마 = 묶음('블록 하나', {
  kind: 고름('블록 종류', [...블록종류]),
  text: 글자(
    '글. `**굵게**` 와 `[[강조]]` 를 섞어 쓸 수 있다 (겹쳐도 된다: `**[[둘 다]]**`, shape 블록은 안 푼다). '
    + '별표를 글자 그대로 쓰려면 `\\*\\*` 로 적는다.',
  ),
  date: 글자('title 블록의 날짜 (예: 2026. 3.)'),
  org: 글자('title 블록의 기관 이름 (예: 교 육 부)'),
  background: 글자('band·box 의 배경색 #RRGGBB'),
  color: 글자('band 의 글자색 #RRGGBB'),
  title: 글자('box 의 머리 줄'),
  items: 목록('box 의 항목들, 또는 outline 의 항목들', 묶음('항목', {
    level: 범위(정수('개조식 단계 1~4. 깊을수록 들여쓴다'), 1, 4),
    text: 글자('항목 글'),
    bold: 참거짓('굵게 할까'),
  })),
  headers: 목록('table 의 머리 줄', 글자('칸 글')),
  rows: 목록('table 의 줄들', 목록('한 줄', 글자('칸 글'))),
  widths: 목록('table 의 열 폭 (pt). 안 주면 고르게 나눈다', 숫자('폭 pt')),
  repeat_header: 참거짓('머리 줄을 쪽마다 되풀이할까. 기본 true'),
  // 표 서식은 **열 단위**로 받는다. 칸마다 객체로 받으면 중첩이 한 겹 깊어지고
  // (rows[][].text), 정부 문서 표는 실제로 칸이 아니라 열마다 정렬이 다르다.
  col_align: 목록('table 의 열마다 정렬. 열 수만큼 준다',
    고름('정렬', ['left', 'center', 'right'])),
  cell_size: 범위(숫자('table 안 글자 크기 pt. 기본 10'), 1, 4096),
  cell_padding: 범위(숫자('셀 안쪽 여백 pt'), 0, 200),
  header_background: 글자('table 머리 줄 배경색 #RRGGBB. 기본 #E8EEF7'),
  border_width: 글자(
    "table 테두리 굵기 (예: '0.12 mm', '0.4 mm'). "
    + "'none' 이면 격자를 아예 안 그린다 — 그러고 cells 로 그을 선만 긋는다",
  ),
  // 표 하나에 테두리 하나만 걸면 **격자**가 된다. 격자를 걷어내고 가로선·배경으로
  // 가르는 표는 칸마다 borderFill 이 달라야 나온다. 그게 없어 사례집 양식을 못 만들었다.
  cells: 목록(
    'table 에서 칸마다 다르게 줄 것. row 만 주면 그 줄 전체, col 만 주면 그 열 전체, '
    + '둘 다 주면 그 칸 하나. 적은 차례대로 덮어쓴다 (넓은 것 먼저, 좁은 것 나중에)',
    묶음('칸 꾸밈', {
      row: 정수('몇 번째 줄 (0부터). headers 를 줬으면 머리 줄이 0번. 빼면 모든 줄'),
      col: 정수('몇 번째 칸 (0부터). 빼면 모든 칸'),
      background: 글자("칸 배경색 #RRGGBB. 'none' 이면 안 채운다"),
      top: 글자("위 선. \"0.4 mm #2A5DA8\" 처럼 굵기와 색. 지우려면 \"none\""),
      bottom: 글자('아래 선'),
      left: 글자('왼쪽 선'),
      right: 글자('오른쪽 선'),
      align: 고름('이 칸만 가로 정렬', ['left', 'center', 'right']),
      valign: 고름('세로 정렬', ['top', 'center', 'bottom']),
      bold: 참거짓('굵게'),
      color: 글자('글자색 #RRGGBB'),
      size: 범위(숫자('글자 크기 pt'), 1, 4096),
    }),
  ),
  // 실측: 문서 161편 가운데 122편(76%)이 셀을 합친다. 이게 없으면 정부 문서 표를 못 만든다.
  caption_side: 고름('table 캡션 자리. 기본 top', ['top', 'bottom', 'left', 'right']),
  merges: 목록('table 에서 합칠 칸들', 묶음('합칠 칸', {
    row: 정수('시작 줄 (0부터)'),
    col: 정수('시작 칸 (0부터)'),
    rowspan: 정수('몇 줄을 덮을까. 기본 1'),
    colspan: 정수('몇 칸을 덮을까. 기본 1'),
  })),
  size: 범위(숫자('글자 크기 pt'), 1, 4096),
  // 줄 높이가 글꼴마다 다르다 — 같은 180% 라도 휴먼명조 24pt, 함초롬바탕 27pt.
  // 안 맞추면 쪽에 들어가는 줄 수가 달라져 세로로 넘친다.
  font: 글자("이 블록의 글꼴 이름 (예: '휴먼명조'). 안 주면 body_font 를 따른다"),
  align: 고름('정렬', ['left', 'center', 'right', 'justify']),
  bold: 참거짓('굵게 할까'),
  // 문서 층에는 있었는데 **입구가 없어 못 쓰던 것들.** 기능표가 잡아 줬다.
  italic: 참거짓('기울임'),
  underline: 참거짓('밑줄'),
  shade: 글자('글자 배경(음영) 색 #RRGGBB'),
  width_ratio: 범위(숫자('장평 — 글자 너비 %. 100 이 보통'), 50, 200),
  strike: 참거짓('취소선'),
  script: 고름('첨자. super 위, sub 아래, none 없앰', ['super', 'sub', 'none']),
  // edit 의 set_style 처럼 모르는 이름은 받지 않는다 — 전에는 symMark="WHATEVER" 가 그대로 들어갔다
  emphasis: 고름('강조점 종류. NONE 이면 없앤다', ['NONE', 'DOT_ABOVE', 'RING_ABOVE', 'TILDE', 'CARON', 'SIDE',
    'COLON', 'GRAVE_ACCENT', 'ACUTE_ACCENT', 'CIRCUMFLEX', 'MACRON', 'HOOK_ABOVE', 'DOT_BELOW']),
  outer_margin: 범위(숫자('table 바깥 여백 pt'), 0, 500),
  // shape 블록. 실측: 도형 쓰는 34편 가운데 33편이 hp:rect 다 (254개).
  border_color: 글자('shape 테두리 색 · table 테두리 색 #RRGGBB'),
  line_width: 범위(숫자('shape 테두리 굵기 pt'), 0, 50),
  shape: 고름(
    'shape 의 모양. 안 주면 rect. **셋은 뼈대가 같고 가운데 기하만 다르다**',
    ['rect', 'ellipse', 'polygon']),
  points: 목록(
    'shape 가 polygon 일 때 꼭짓점. 상자 왼쪽 위가 (0,0) 인 pt 자리다. '
    + '안 주면 이등변 삼각형. 셋보다 적으면 거절한다',
    목록('한 점 [x, y]', 숫자('좌표 pt'))),
  indent: 참거짓('body 의 첫 줄 들여쓰기. 기본 true'),
  line_spacing: 범위(숫자('줄 간격 %. 기본 160'), 1, 1000),
  letter_spacing: 범위(숫자('자간 %. 음수면 좁아진다'), -50, 50),
  emphasize: 목록('outline 에서 굵게 할 어구들', 글자('어구')),

  // image 블록. 이 넷이 없어서 **모델이 그림을 아예 못 넣었다** —
  // compose 는 image 를 다 만들어 놓았는데 스키마에 자리가 없어 인자 검사가 막았다.
  // 조판 층에 있는 것과 도구 표면에 뚫린 것이 어긋나면, 있는 기능이 없는 것이 된다.
  // 그래서 `블록표면.test.ts` 가 그 어긋남을 지킨다.
  path: 글자('image 블록의 그림 파일 **절대 경로** (png·jpg·gif·bmp)'),
  width: 범위(숫자('image 의 너비 pt. 높이만 주면 비율대로 맞춘다'), 1, 2000),
  height: 범위(숫자('image 의 높이 pt. 너비만 주면 비율대로 맞춘다'), 1, 2000),
  caption: 글자('image 아래에 붙일 설명 (예: 〈그림 1〉 …)'),

  // 문단 사이 간격과 개조식 내어쓰기.
  // 정부 문서의 `○ (참여 대상) …` 같은 줄은 내어쓰기로 둘째 줄을 글머리 아래 넣는다.
  // 이게 없으면 둘째 줄이 왼쪽 끝까지 나가 모양이 통째로 달라진다.
  space_before: 범위(숫자('문단 위 여백 pt'), 0, 500),
  space_after: 범위(숫자('문단 아래 여백 pt'), 0, 500),
  indent_left: 범위(숫자('왼쪽 여백 pt. 개조식 단계마다 들여쓰는 그것'), -500, 500),
  hanging: 숫자('첫 줄 내어쓰기 pt. **음수면 둘째 줄부터 들여간다**'),
}, ['kind']);

/**
 * 고치는 일 하나.
 *
 * **도구를 늘리지 않고 `op` 로 가른다.** 옛 MCP 는 이걸 열한 개 도구로 쪼갰다
 * (`update_table_cell` `batch_fill_table` `replace_text` `batch_replace`
 * `insert_table_row` `delete_paragraph` `update_paragraph_text_preserve_styles` …).
 * 그러면 `tools/list` 가 먼저 컨텍스트를 먹고, 모델은 어느 것을 쓸지 헷갈린다.
 *
 * 묶어서 받는 것도 뜻이 있다. 한 칸씩 여러 번 부르면 그 사이에 줄이 밀린다 —
 * Draftsmith 지침도 "한 칸씩보다 묶어서" 를 못박아 두고 있다.
 */
const 고침스키마: 스키마 = 묶음('고칠 것 하나', {
  op: 고름('무엇을 할까',
    ['set_text', 'replace', 'fill', 'redact', 'set_style', 'insert_row', 'delete_row',
      'insert_col', 'delete_col', 'merge_cells', 'split_cell', 'set_table',
      'split_table', 'join_tables', 'insert_image',
      'delete_paragraph', 'delete_table', 'set_page',
      'set_link', 'set_bookmark',
      'insert_note', 'insert_memo', 'insert_equation',
      'set_columns', 'set_outline', 'set_master_page']),
  id: 글자(
    '가리킬 것의 ID (p_… tbl_… cell_…). '
    + 'set_page·set_columns·set_master_page·redact(주민번호·휴대전화·메일 가리기) 는 id 없이 **모든 구역**에 준다. fill 은 안 줘도 된다 (주면 그 표 안에서만)',
  ),
  text: 글자(
    // 0.10.0 에서 596자 → 줄임. 규칙(글자 그대로·표시 안 풂·빈칸 글자·칸 나눠 넣기)은 다 남겼다.
    'set_text·fill 의 새 글 · insert_note 주석 글 · insert_memo 메모 글 · insert_equation 수식 '
    + '스크립트 · set_master_page 바탕쪽 글. set_text 는 **글자 그대로** 넣는다 — `**굵게**` `[[강조]]` 는 '
    + '안 풀리고 별표째 찍힌다 (compose 에서만 푼다). '
    + '`\\n` 줄 나눔(Shift+Enter), `\\t` 탭, U+3000 전각 빈칸, U+00A0 묶음 빈칸 — '
    + 'get_content 가 주는 꼴과 같아 읽은 글을 고쳐 되쓰면 된다. 문단(p_…)은 줄이 늘어도 한 문단으로 남는다. '
    + '칸(cell_…)은 지금 모양대로 나눠 넣는다: 문단이 하나면 통째로, 줄 수가 같으면 문단마다 '
    + '제 줄대로, 모자라면 문단마다 한 줄씩 넣고 남는 문단은 비우고, 넘치면 넘친 줄을 '
    + '마지막 문단 안 줄 나눔으로 — 줄은 안 사라진다. 줄 수가 달라도 **고친 곳이 다 한 문단 안이면** '
    + '그 문단만 고친다',
  ),
  find: 글자(
    'replace 로 찾을 글 (빈칸 종류는 안 가리고 개수는 가린다. 탭·줄 나눔은 제 글자로) · fill 의 라벨 (값 칸 옆 칸의 글) · '
    + 'set_link·insert_memo 가 걸 어구(**꼭**) · insert_note·insert_equation 이 붙을 어구(안 주면 문단 끝)',
  ),
  replace: 글자('replace 로 바꿀 글'),
  down: 참거짓('fill — 줄마다 라벨 아래 빈 칸에 (명부 한 열)'),
  landscape: 참거짓('set_page — true 가로, false 세로 (id 주면 그 구역만)'),
  limit: 범위(정수('replace 로 어구를 몇 개까지 바꿀까 (나온 어구 하나가 하나). 안 주면 다'), 1),
  bold: 참거짓('set_style — 굵게'),
  italic: 참거짓('set_style — 기울임'),
  underline: 참거짓('set_style — 밑줄'),
  strike: 참거짓('set_style — 취소선'),
  script: 고름('set_style — 첨자. super 위, sub 아래, none 없앰',
    ['super', 'sub', 'none']),
  emphasis: 글자(
    // 표본 2564개가 다 NONE 이라 실제로 쓰는 문서를 못 봤다 — 그래서 「넣고 확인하라」 를 남긴다
    'set_style — 강조점 종류 (예: DOT_ABOVE). none 이면 없앤다',
  ),
  border: 글자(
    "set_style·set_page — 테두리. \"0.4 mm #2A5DA8\" 처럼 굵기와 색. "
    + '지우려면 "none". set_page 면 쪽 테두리',
  ),
  background: 글자('set_style·set_page — 배경색 #RRGGBB. none 이면 안 채운다'),
  url: 글자('set_link — 갈 곳 (웹 주소·책갈피 이름). "none" 이면 그 어구의 링크를 푼다. 이미 걸린 어구면 주소만 바꾼다'),
  name: 글자(
    'set_bookmark — 책갈피 이름 (문서 안에서 겹치면 안 된다). '
    + 'insert_memo — 메모를 단 사람. 안 주면 hwpx-mcp',
  ),
  note: 고름('insert_note — 각주(footnote)냐 미주(endnote)냐. 기본 footnote',
    ['footnote', 'endnote']),
  level: 정수(
    'set_outline — 개요 수준 1~10. **0 이면 개요를 끈다.** '
    + '번호 모양은 한글이 만든 문서에 이미 다 들어 있어 가리키기만 한다',
  ),
  gap: 범위(숫자('set_columns — 단 사이 간격 HWPUNIT. 안 주면 2268 (8mm)'), 0, 56693),
  size: 범위(숫자('set_style — 글자 크기 pt'), 1, 4096),
  color: 글자('set_style — 글자색 #RRGGBB'),
  font: 글자('set_style — 글꼴 이름'),
  align: 고름('set_style — 정렬', ['left', 'center', 'right', 'justify']),
  at: 정수('0부터 센 자리. insert_row·insert_col — 넣을 자리 (안 주면 맨 뒤). delete_row·delete_col — 지울 첫 자리. '
    + 'split_table — 떼어낼 첫 줄. **지우기·가르기는 꼭 줘야 한다**'),
  count: 범위(정수('insert_row·delete_row 는 줄 수, insert_col·delete_col 은 칸 수. 기본 1. '
    + 'set_columns 는 **단 수** (1이면 안 나눈다). 한 번에 1000 까지'), 1, 1000),
  // **지우는 것은 되돌릴 수 없다.** 그래서 기본은 빈 것만 지운다.
  force: 참거짓(
    'delete_row·delete_col·delete_paragraph·delete_table — 글·그림이 든 것도 지울까. '
    + '기본 false (빈 것만 지운다). **지운 것은 못 되돌린다**',
  ),
  // 합치기·풀기는 **칸 ID** 로 가리킨다. 합친 칸은 늘 왼쪽 위가 대표다.
  rowspan: 정수('merge_cells — 세로로 몇 줄을 합칠까. 기본 1'),
  colspan: 정수('merge_cells — 가로로 몇 칸을 합칠까. 기본 1'),
  // split_cell 은 **안 주면 합침 풀기**, 주면 성한 칸에 금을 긋는다.
  // 한 칸을 500×500 으로 나누면 1분이 걸렸다 — 쓸 일이 없는 크기는 입구에서 막는다
  rows: 범위(정수('split_cell — 세로로 몇 줄로 나눌까. 안 주면 합침을 푼다'), 1, 100),
  cols: 범위(정수('split_cell — 가로로 몇 칸으로 나눌까. 안 주면 합침을 푼다'), 1, 100),
  page_break: 고름(
    'set_table — 쪽 경계에서 표를 어떻게 나눌까. split 「나눔」(칸 안 글도 두 쪽에 걸친다) · '
    + 'cell 「셀 단위로 나눔」(줄 경계에서만) · none 「나누지 않음」. '
    + '**글자처럼 취급하는 표는 무엇을 줘도 안 나뉜다** — treat_as_char: false 를 같이 준다',
    ['split', 'cell', 'none']),
  repeat_header: 참거짓('set_table — 머리 줄을 쪽마다 되풀이할까'),
  // 학교 양식 표는 거의 다 글자처럼 취급이 켜져 있다. 켜진 표는 쪽을 못 넘겨, 칸에 긴 글을
  // 넣으면 표가 통째로 다음 쪽으로 밀리고 잘렸다 (2026-10-22 가산점 양식). 끌 길이 없었다.
  treat_as_char: 참거짓(
    'set_table — 글자처럼 취급. 켜진 표는 글자 하나처럼 줄 안에 들어 '
    + '**쪽을 못 넘긴다** — 칸에 긴 글을 넣어 표가 한 쪽보다 길어지면 false 로 끄고 page_break: split 을 같이 준다. '
    + 'get_content 의 treat_as_char 로 지금 값을 본다',
  ),
  with_id: 글자(
    'join_tables — 아래에 이어 붙일 표 ID (tbl_…). id 표보다 문서에서 뒤에 있어야 하고, '
    + '캡션이 있으면 거절한다 (붙이면 캡션이 사라진다)',
  ),
  path: 글자('insert_image — 그림 파일 **절대 경로** (png·jpg·gif·bmp)'),
  // **하나만 주는 것이 낫다.** 하나만 주면 비율을 지켜 나머지를 잡는다.
  // 둘 다 주면 그대로 늘려서 찌그러진다 — 그럴 뜻이 있을 때만 둘을 줘라.
  width: 범위(숫자('insert_image — 너비 pt. **보통 이것만 준다** (높이는 비율대로 잡힌다)'), 1, 2000),
  height: 범위(숫자('insert_image — 높이 pt. width 와 같이 주면 비율을 안 지켜 찌그러진다'), 1, 2000),
}, ['op']);

const 고치기스키마 = 묶음('열어 놓은 문서를 고친다', {
  doc_id: 글자('문서 손잡이'),
  edits: 목록('고칠 것들. 적은 차례대로 한다', 고침스키마),
}, ['doc_id', 'edits']);

const 조판스키마 = 묶음('블록 목록으로 문서를 쓴다', {
  doc_id,
  blocks: 목록(
    '쓸 블록들. **순서대로 앉는다** — 위치 번호를 주지 않는다. '
    + '뒤에 손볼 것이 있으면 돌려주는 ID 로 가리켜라.',
    블록스키마,
  ),
  markdown: 글자('마크다운 글 (# 제목 · - 목록 · | 표 |) — 블록으로 바꿔 blocks 뒤에 쓴다. blocks 없이 이것만 줘도 된다'),
  body_font: 글자('본문 글꼴 이름 (예: 함초롬바탕)'),
  title_font: 글자('제목 글꼴 이름'),
  highlight_color: 글자('`[[…]]` 에 쓸 색 #RRGGBB. 기본 #0000FF'),
  line_spacing: 범위(숫자('본문 줄 간격 %. 기본 160'), 1, 1000),
  letter_spacing: 범위(숫자('본문 자간 %. 음수면 좁아진다'), -50, 50),
  margin_left: 범위(숫자('쪽 왼쪽 여백 pt (20mm = 56.7pt)'), 0, 500),
  margin_right: 범위(숫자('쪽 오른쪽 여백 pt'), 0, 500),
  margin_top: 범위(숫자('쪽 위 여백 pt'), 0, 500),
  margin_bottom: 범위(숫자('쪽 아래 여백 pt'), 0, 500),
  // 머리말·꼬리말 자리의 높이. 이게 다르면 **쪽에 들어가는 줄 수가 달라진다** —
  // 본문 높이가 `쪽높이 - 위 - 아래 - 머리말 - 꼬리말` 이기 때문이다.
  margin_header: 범위(숫자('머리말 자리 높이 pt. 정부 문서는 보통 10mm(28.35pt)'), 0, 500),
  margin_footer: 범위(숫자('꼬리말 자리 높이 pt'), 0, 500),
  // 실측: 문서 161편 가운데 12편(7%)이 머리말·꼬리말에 글을 넣는다.
  header_text: 글자('머리말에 넣을 글'),
  footer_text: 글자('꼬리말에 넣을 글'),
  page_number: 고름('쪽 번호 자리', ['bottom-center', 'bottom-left', 'bottom-right']),
}, ['doc_id']);

// ── 도구들 ─────────────────────────────────────────────────────────────────

export const 도구들: 도구[] = [
  {
    name: 'create_document',
    description:
      '빈 HWPX 문서를 만들고 손잡이(doc_id)를 준다. '
      + '**맨바닥에서 쓸 때만** 부른다 — 채울 양식 파일이 있으면 open_document 를 써라. '
      + '만든 뒤 compose 로 내용을 넣고 save_document 로 저장한다.',
    inputSchema: 만들기스키마,
    outputSchema: 묶음('만든 문서', {
      ok: 참거짓('됐나'),
      doc_id: 글자('문서 손잡이'),
    }, ['ok', 'doc_id']),
    annotations: { title: '빈 문서 만들기', idempotentHint: false },
    처리: 검사하고(만들기스키마, (_인자, 방) => {
      const d = 문서.새로();
      // 새 문서는 경로가 없다 — 만들 때마다 다른 소금 (빈 문서끼리 ID 가 겹치지 않게)
      d.ID매기기(`새문서:${Date.now()}:${Math.random()}`);
      const id = 방.들이기(d);
      return 잘됨(`빈 문서를 만들었다 (${id})`, { ok: true, doc_id: id });
    }),
  },

  {
    name: 'open_document',
    description:
      '있는 HWPX 파일을 열고 손잡이(doc_id)를 준다. '
      + '**남의 문서를 고칠 때 여기서 시작한다.** 손대지 않은 부분은 바이트 그대로라 '
      + '한 글자만 고쳐도 나머지가 안 바뀐다. 연 다음 get_outline 으로 본다. '
      + '**.hwp 도 연다** — HWPX 로 바꿔서 (원본 .hwp 는 그대로). '
      + 'path 없이 저장하면 원본 옆 같은 이름 .hwpx 로 가니, 바꾸기만 하려면 열고 바로 save_document 하면 된다.',
    inputSchema: 열기스키마,
    outputSchema: 묶음('연 문서', {
      ok: 참거짓('됐나'),
      doc_id: 글자('문서 손잡이'),
      sections: 정수('구역 수'),
      paragraphs: 정수('문단 수'),
      tables: 정수('표 수'),
      also_open_as: 목록('같은 파일이 이미 열려 있는 손잡이들 — 있으면 하나만 써라', 글자('손잡이')),
      converted_by: 고름('.hwp 를 무엇으로 바꿨나. hangul 은 한글로(충실), builtin 은 한글 없이(글·표만)', ['hangul', 'builtin']),
      save_path: 글자('path 없이 save_document 하면 저장될 곳 (.hwp 를 바꿔 연 때)'),
      notes: 목록('바꾸며 빠뜨린 것·알릴 것', 글자('알림')),
    }, ['ok', 'doc_id']),
    annotations: { title: '문서 열기', readOnlyHint: true },
    처리: 검사하고<{ path: string; read_only?: boolean; convert?: 'auto' | 'hangul' | 'builtin' }>(열기스키마, async (인자, 방) => {
      const 절대 = 절대경로검사(인자.path);
      if (!절대.ok) return 못함(절대.이유, 절대.어떻게);
      const 이름탈 = 파일이름검사(인자.path);
      if (이름탈) return 못함(이름탈.이유, 이름탈.어떻게);
      if (방.개수 >= 최대열린수) {
        return 못함(
          `이미 문서 ${방.개수}개가 열려 있다 (한도 ${최대열린수})`,
          'list_documents 로 보고 다 쓴 것을 close_document 로 닫아라. 한 편에 수십 MB 를 먹는다.',
        );
      }
      if (!fs.existsSync(인자.path)) {
        const 폴더 = path.dirname(인자.path);
        const 있는것 = fs.existsSync(폴더)
          ? fs.readdirSync(폴더).filter((f) => /\.hwpx?$/i.test(f)).slice(0, 8)
          : [];
        return 못함(
          `${인자.path} 파일이 없다`,
          있는것.length
            ? `그 폴더에 있는 한글 문서: ${있는것.join(', ')}`
            : `${폴더} 폴더에 HWPX·HWP 가 없다. 경로를 다시 보라.`,
        );
      }

      // **파일을 못 읽은 것과 HWPX 가 아닌 것은 다르다.** 전에는 둘 다 「.hwp 를 잘못
      // 부른 건 아닌지」라 했다 — 한글이 잡고 있거나 폴더인데도 (2026-10-07 검토)
      let 바이트: Buffer;
      try {
        if (fs.statSync(인자.path).isDirectory()) {
          return 못함(`${인자.path} 는 파일이 아니라 폴더다`, '그 안의 .hwpx 파일 경로를 줘라.');
        }
        바이트 = fs.readFileSync(인자.path);
      } catch (e) {
        const 말 = 파일오류말(e, '읽');
        return 못함(말.이유, 말.어떻게);
      }
      let d: 문서;
      // **HWPX 가 아니면 바꿔서 연다.** 이름이 아니라 겉봉(앞 바이트)으로 가른다 — 이름이 .hwp 인데
      // 속은 HWPX 인 것도, 그 거꾸로도 있다.
      const 종류 = 겉봉보기(바이트);
      const 남 = 남의문서종류(바이트);
      let 바꿈: 바꿔연것['바꿈'] | undefined;
      if (남) {
        // DOCX·XLSX·PDF — 읽어서 새 HWPX 로 옮긴다 (`남의문서.ts`)
        const r = 남의문서로(인자.path, 바이트, 남);
        if (!r.ok) return 못함(r.이유, r.어떻게);
        d = r.d;
        바꿈 = r.바꿈;
      } else if (종류 !== 'hwpx') {
        const r = await HWP바꿔열기(인자.path, 바이트, 종류, 인자.convert ?? 'auto');
        if (!r.ok) return 못함(r.이유, r.어떻게);
        d = r.d;
        바꿈 = r.바꿈;
      } else {
        try {
          d = 문서.열기(바이트);
        } catch (e) {
          return 못함(
            `열 수 없다: ${(e as Error).message.split('\n')[0]}`,
            'HWPX(zip)는 맞는데 속이 깨졌다. 한글로 열어 다시 저장해 보라.',
          );
        }
      }
      // 경로로 소금을 친다 — 같은 파일을 다시 열면 같은 ID, 딴 파일이면 딴 ID
      const 자리 = 바꿈?.저장곳 ?? 인자.path;
      d.ID매기기(자리.replace(/\//g, '\\').toLowerCase());
      const 이미 = 방.같은파일(자리);
      const id = 방.들이기(d, { 경로: 자리, 읽기만: 인자.read_only ?? false });
      const 열린것 = 방.꺼내기(id)!;
      // 바꿔 연 것은 저장곳에 아직 파일이 없는 것이 보통이다. 이미 있으면 그 상태를 적어 둔다
      // (overwrite 없이는 어차피 안 덮는다)
      if (!바꿈) 열린것.파일표 = 파일표(인자.path);
      else if (fs.existsSync(자리)) 열린것.파일표 = 파일표(자리);
      const 문단수 = d.구역들.reduce((n, s) => n + s.모든문단들.length, 0);
      const 표수 = d.구역들.reduce((n, s) => n + s.표들.length, 0);
      const 바꾼말 = 바꿈
        ? `\n\n**${바꿈.방법 === 'hangul'
          ? `한글로 HWPX 로 바꿔 열었다 (${바꿈.초.toFixed(1)}초)`
          : 바꿈.무엇 ? `${바꿈.무엇.toUpperCase()} 를 읽어 HWPX 로 옮겼다 — 서식은 안 옮겼다`
            : '한글 없이 HWP 를 읽어 HWPX 로 옮겼다 — 글·표 짜임만 옮겼다'}.** `
          + `원본 ${바꿈.무엇 ? `.${바꿈.무엇}` : '.hwp'} 는 그대로다. path 없이 저장하면 ${path.basename(바꿈.저장곳)} 로 간다`
          + `${fs.existsSync(바꿈.저장곳) ? ' (이미 있는 파일이라 overwrite: true 가 있어야 덮는다)' : ''}.`
          + (바꿈.알림.length ? `\n- ${바꿈.알림.join('\n- ')}` : '')
        : '';
      return 잘됨(
        `${path.basename(인자.path)} 를 열었다 — 구역 ${d.구역들.length}개 · 문단 ${문단수}개 · 표 ${표수}개 (${id})`
        + 바꾼말
        + (이미.length
          ? `\n\n**같은 파일이 이미 ${이미.join(', ')} 로 열려 있다.** 둘 다 고쳐 저장하면 나중 것이 앞 것을 `
            + '지운다 — 하나만 쓰고 나머지는 close_document 로 닫아라 (나중에 저장하는 쪽은 「밖에서 바뀌었다」로 막힌다).'
          : ''),
        {
          ok: true, doc_id: id, sections: d.구역들.length, paragraphs: 문단수, tables: 표수,
          ...(이미.length ? { also_open_as: 이미 } : {}),
          ...(바꿈 ? { converted_by: 바꿈.방법, save_path: 바꿈.저장곳, notes: 바꿈.알림 } : {}),
        },
      );
    }),
  },

  {
    name: 'save_document',
    description:
      '문서를 파일로 저장한다. `path` 를 안 주면 연 곳에 덮어쓴다. '
      + '**이미 있는 파일은 `overwrite: true` 없이 안 덮는다.** '
      + '저장 전 규격 검사로, 한글이 못 읽을 파일이면 안 쓰고 까닭을 말한다. '
      + '`format` 으로 **.hwp·PDF·쪽 그림(PNG)도 낸다** (한글이 깔린 PC) — 한글 COM 스크립트를 직접 짜지 마라.',
    inputSchema: 저장스키마,
    outputSchema: 묶음('저장 결과', {
      ok: 참거짓('됐나'),
      path: 글자('저장한 곳 (png 면 첫 쪽)'),
      bytes: 정수('파일 크기 (png 면 다 더한 것)'),
      format: 고름('낸 형식', ['hwpx', 'hwp', 'pdf', 'png']),
      files: 목록('png 로 낸 쪽 그림들 (차례대로)', 글자('파일 경로')),
      notes: 목록('알아 둘 것 (쪽 그림 크기가 쪽과 다를 때)', 글자('알림')),
      pages: 정수('한글이 센 쪽 수 (hwp·pdf·png 일 때)'),
      security_dialog: 참거짓('못 냈을 때 — 한글 보안 창 때문이었다'),
      // **저장했다고 ID 가 사는 것이 아니다.** 이걸 안 알려 줘서, 부르는 쪽이
      // 저장 전에 받아 둔 표 ID 로 다시 연 문서를 가리키다 「못 찾았다」 로 자빠졌다.
      ids_stale: 참거짓(
        '**연 뒤 짜임을 고쳤나** (줄·칸·문단 넣고 빼기, compose). true 면 다시 열 때 ID 가 달라질 수 있어 '
        + 'get_outline·find 로 다시 받는다. 연 채로 이어 쓰는 동안은 옛 ID 그대로',
      ),
      lineseg_cleared: 정수(
        '글보다 뒤를 가리키는 줄 정보(lineseg)를 지운 문단 수 — 한글 2024 가 못 연 일이 있어 지운다. 글·서식은 그대로',
      ),
    }, ['ok']),
    annotations: { title: '문서 저장', destructiveHint: true, idempotentHint: true },
    처리: 검사하고<{ doc_id: string; path?: string; overwrite?: boolean; force?: boolean; format?: 'hwpx' | 내보낼형식; hangul_wait?: boolean }>(저장스키마, async (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      // **hwp·pdf·png 는 내보내기다.** 연 문서의 저장 자리·저장 표시는 안 건드리고, 읽기만 연 문서에서도 낸다
      if (인자.format !== undefined && 인자.format !== 'hwpx') {
        return 한글로내보내기(것.it, 인자 as { path?: string; overwrite?: boolean; format: 내보낼형식; hangul_wait?: boolean });
      }
      if (것.it.읽기만) {
        return 못함(
          '읽기만 하려고 연 문서다',
          'read_only 없이 다시 열어라. 읽기만 연 문서는 어디에도 저장하지 않는다.',
        );
      }

      const 낼곳 = 인자.path ?? 것.it.경로;
      if (!낼곳) {
        return 못함(
          '어디에 저장할지 모른다',
          '새로 만든 문서라 온 곳이 없다. path 에 절대 경로를 적어라.',
        );
      }
      const 절대 = 절대경로검사(낼곳);
      if (!절대.ok) return 못함(절대.이유, 절대.어떻게);
      const 이름탈 = 파일이름검사(낼곳);
      if (이름탈) return 못함(이름탈.이유, 이름탈.어떻게);
      // **.hwpx 로만 쓴다.** 전에는 x.hwp 나 확장자 없는 이름에도 HWPX(zip)를 그대로 써서,
      // 이름만 hwp 인 파일이 생겼다 — 한글은 이름을 보고 HWP 로 열려다 못 연다.
      if (!/\.hwpx$/i.test(낼곳)) {
        return 못함(
          `${낼곳} 은 .hwpx 가 아니다`,
          /\.(hwp|pdf|png)$/i.test(낼곳)
            ? `${path.extname(낼곳).slice(1).toLowerCase()} 로 내려면 format: "${path.extname(낼곳).slice(1).toLowerCase()}" 를 같이 줘라 (한글이 깔린 PC 에서만 된다).`
            : '이름 끝을 .hwpx 로 줘라. .hwp·PDF·PNG 로 내려면 format 을 같이 줘라.',
        );
      }

      if (fs.existsSync(낼곳) && !인자.overwrite) {
        return 못함(
          `${낼곳} 가 이미 있다`,
          '덮어쓰려면 overwrite: true 를 같이 주거나, 다른 path 를 적어라.',
        );
      }
      // **연 뒤에 밖에서 바뀌었으면 덮지 않는다.** 한글에서 고쳐 저장했거나, 같은 파일을
      // 다른 손잡이로 저장한 것이다. 덮으면 그 고침이 말없이 사라진다 (2026-10-07 검토 둘이 잼).
      if (fs.existsSync(낼곳) && 것.it.경로 !== undefined && 방.같은자리(것.it.경로, 낼곳)
        && 것.it.파일표 !== undefined && 파일표(낼곳) !== 것.it.파일표 && !인자.force) {
        return 못함(
          `${path.basename(낼곳)} 이 연 뒤에 밖에서 바뀌었다 — 덮으면 그 고침이 사라진다`,
          '한글에서 고쳤거나 같은 파일을 다른 doc_id 로 저장한 것이다. 다른 path 로 저장해 두 판을 견주거나, '
          + '밖의 고침을 버려도 되면 force: true 를 같이 줘라.',
        );
      }

      const 탈 = 것.it.d.검사();
      if (탈.length) {
        return 못함(
          `이대로 쓰면 한글이 못 읽는다 (${탈.length}건)`,
          `고칠 것:\n${탈.map((t) => `  - ${t}`).join('\n')}`,
        );
      }

      let 바이트: Buffer;
      try {
        바이트 = 것.it.d.저장();
      } catch (e) {
        return 못함(`저장을 막았다: ${(e as Error).message.split('\n')[0]}`, '위 문제를 고치고 다시 저장하라.');
      }

      const 폴더 = path.dirname(낼곳);
      if (!fs.existsSync(폴더)) {
        return 못함(`${폴더} 폴더가 없다`, '있는 폴더에 저장하거나 폴더를 먼저 만들어라.');
      }
      // **원자적으로 쓴다** — 같은 폴더의 임시 파일에 다 쓴 뒤 이름을 바꾼다.
      // 전에는 바로 덮어써서, 쓰다가 실패하면(잠김·디스크 가득·OneDrive 끊김) 원본이 0바이트가
      // 됐다 (2026-10-07 검토). 이름 바꾸기는 다 되거나 안 되거나다 — 원본이 반쯤 남지 않는다.
      const 임시 = path.join(폴더, `.${path.basename(낼곳)}.${process.pid}.${Date.now()}.tmp`);
      try {
        fs.writeFileSync(임시, 바이트);
        fs.renameSync(임시, 낼곳);
      } catch (e) {
        try { fs.rmSync(임시, { force: true }); } catch { /* 못 지워도 원본은 그대로다 */ }
        const 말 = 파일오류말(e, '쓰');
        return 못함(말.이유, `${말.어떻게} (원본 파일은 그대로다)`);
      }
      것.it.경로 = 낼곳;
      것.it.파일표 = 파일표(낼곳);
      것.it.안저장 = false;
      const 밀렸다 = 것.it.구조바꿈 === true;
      const 지운줄 = 것.it.d.지운넘친줄정보;
      // **저장은 결재로 가는 길목이다** — 요일·셈이 틀린 채 나가기 전에 알린다 (걸린 것이 있을 때만 붙는다)
      const 검산 = 문서검산(것.it.d, 칸줄글);
      return 잘됨(
        `${path.basename(낼곳)} 로 저장했다 (${바이트.length.toLocaleString()}바이트)`
        + (검산.length ? `\n\n검산 — 저장은 했다. 고칠 것이 맞는지 보라:\n${검산.map((c) => `  ${c}`).join('\n')}` : '')
        + (밀렸다
          ? [
            '',
            '',
            '짜임을 고쳤다 — **이 파일을 다시 열면 표·문단·칸 ID 가 지금 것과 다를 수 있다.**',
            '지금 연 문서(doc_id)로는 그대로 쓸 수 있다. 다시 열어 쓸 것이면 '
            + 'get_outline·find 로 ID 를 새로 받아라.',
          ].join('\n')
          : '')
        + (지운줄 > 0
          ? [
            '',
            '',
            `글보다 뒤를 가리키는 줄 정보가 ${지운줄}문단에 있어 지우고 저장했다. 한글 2024 가 이런 파일을 못 연 일이 있다 (늘 재현되지는 않는다).`,
            '글·서식은 그대로이고, 한글이 열 때 줄을 다시 잰다.',
          ].join('\n')
          : ''),
        {
          ok: true, path: 낼곳, bytes: 바이트.length, ids_stale: 밀렸다,
          ...(지운줄 > 0 ? { lineseg_cleared: 지운줄 } : {}),
          ...(검산.length ? { checks: 검산 } : {}),
        },
      );
    }),
  },

  {
    name: 'close_document',
    description:
      '문서를 닫고 손잡이를 버린다. **저장하지 않은 것은 사라진다** — 먼저 save_document. '
      + '안 닫아도 한 시간 안 쓰면 저절로 닫힌다.',
    inputSchema: 닫기스키마,
    outputSchema: 묶음('닫기 결과', {
      ok: 참거짓('됐나'),
      closed: 참거짓('닫았나'),
    }, ['ok']),
    annotations: { title: '문서 닫기', idempotentHint: true },
    처리: 검사하고<{ doc_id: string }>(닫기스키마, (인자, 방) => {
      const 닫았나 = 방.닫기(인자.doc_id);
      if (!닫았나) {
        const { 이유, 어떻게 } = 방.못찾음말(인자.doc_id);
        return 못함(이유, 어떻게);
      }
      return 잘됨(`${인자.doc_id} 를 닫았다`, { ok: true, closed: true });
    }),
  },

  {
    name: 'list_documents',
    description:
      '지금 열려 있는 문서들을 본다. **어떤 손잡이가 살아 있는지 모를 때** 부른다 (한 시간 안 쓰면 닫힌다).',
    inputSchema: 목록스키마,
    outputSchema: 묶음('열린 문서들', {
      ok: 참거짓('됐나'),
      count: 정수('몇 개'),
      documents: 목록('열린 문서들', 묶음('문서 하나', {
        doc_id: 글자('손잡이'),
        path: 글자('파일 경로. 새로 만든 것이면 없다'),
        read_only: 참거짓('읽기만 하려고 열었나'),
        opened_ago_sec: 정수('연 지 몇 초'),
      })),
    }, ['ok', 'count']),
    annotations: { title: '열린 문서 보기', readOnlyHint: true, idempotentHint: true },
    처리: 검사하고(목록스키마, (_인자, 방) => {
      const 목 = 방.목록();
      return 잘됨(
        목.length ? `열린 문서 ${목.length}개: ${목.map((x) => x.doc_id).join(', ')}` : '열린 문서가 없다',
        { ok: true, count: 목.length, documents: 목 },
      );
    }),
  },

  {
    name: 'get_outline',
    description:
      '문서 뼈대를 본다 — 요소마다 **ID·종류·글 미리보기.** '
      + '**남의 문서를 다룰 때 여기서 시작한다.** 여기서 얻은 ID 로 get_content·edit 을 부른다.',
    inputSchema: 뼈대스키마,
    outputSchema: 묶음('문서 뼈대', {
      ok: 참거짓('됐나'),
      section: 정수('본 구역 번호'),
      sections: 정수('문서의 구역 수. 1 보다 크면 다른 구역은 section 을 주고 따로 본다'),
      total: 정수('그 구역의 요소 수'),
      items: 목록('요소들', 묶음('요소 하나', {
        id: 글자('요소 ID'),
        kind: 글자('paragraph · table · cell'),
        // 글상자 안 글은 **쪽에 보이는 본문인데 문단 밑이 아니다.** 어디서 온
        // 것인지 밝혀 준다 — 안 밝히면 같은 글이 두 군데 있는 것처럼 보인다.
        in_shape: 참거짓('글상자(도형) 안에 든 문단일 때 켜진다'),
        preview: 글자('글 미리보기'),
        numbering: 글자(
          '문단일 때 — 한글이 앞에 **저절로 붙이는** 번호·글머리표(「1.」「가.」「∘」, 글꼴 기호는 「●」). '
          + 'preview·text 에 안 든다. 있으면 글에 번호를 또 쓰지 마라 — 「1. 1. 목적」이 된다',
        ),
        rows: 정수('표일 때 줄 수'),
        cols: 정수('표일 때 칸 수'),
        in_cell: 글자('in_tables 일 때 — 이 표·칸이 든 바깥 칸 ID'),
        row: 정수('in_tables 일 때 — 칸의 줄 (0부터)'),
        col: 정수('in_tables 일 때 — 칸의 칸 (0부터)'),
        numbered_lines: 정수('칸일 때 — 칸 안에서 번호·글머리표가 저절로 붙는 줄 수. 무엇이 붙는지는 get_content(칸) 의 paragraphs[].numbering'),
      })),
      truncated: 참거짓('한도에 걸려 잘렸나. true 면 limit 을 키워 다시 불러라'),
    }, ['ok', 'items', 'truncated']),
    annotations: { title: '문서 뼈대 보기', readOnlyHint: true, idempotentHint: true },
    처리: 검사하고<{ doc_id: string; section?: number; limit?: number; in_tables?: boolean }>(뼈대스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      const d = 것.it.d;
      const 번호 = 인자.section ?? 0;
      const s = d.구역들[번호];
      if (!s) {
        return 못함(
          `${번호}번 구역이 없다`,
          `이 문서에는 구역이 ${d.구역들.length}개 있다 (0~${d.구역들.length - 1}).`,
        );
      }

      const 한도 = 인자.limit ?? 200;
      const 것들: Record<string, unknown>[] = [];
      const 표지 = d.번호표지들();
      const 번호칸 = (el: ElementNode) => (표지.has(el) ? { numbering: 표지.get(el)! } : {});
      for (const p of s.문단들) {
        // 표가 든 문단은 표로 적는다 — 그게 모델이 찾는 것이다
        const 표들 = childrenNamed(p.el, 'hp:run').flatMap((r) => childrenNamed(r, 'hp:tbl'));
        if (표들.length) {
          for (const t of 표들) {
            const tt = new 표(t);
            것들.push({
              id: d.이름표.아이디(t), kind: 'table',
              preview: 미리보기(tt.셀들.slice(0, 4).map((c) => 셀글(c.el)).join(' | ')),
              rows: tt.줄수, cols: tt.칸수,
            });
          }
          continue;
        }
        const 글 = p.글.trim();
        것들.push({ id: d.이름표.아이디(p.el), kind: 'paragraph', preview: 미리보기(글), ...번호칸(p.el) });

        // **글상자 안 글은 뼈대에 안 나오고 있었다.**
        //
        // 도형 안 글은 `hp:drawText > hp:subList > hp:p` 에 있다. 문단 밑이
        // 아니라서 위 줄이 집는 `p.글` 에 안 잡힌다 — 도형이 든 문단은
        // **빈 문단으로만 보인다.**
        //
        // 학교·정부 양식은 **절 제목을 글상자에 넣는다** (실측: 글상자 90개가
        // 8편에). 그래서 뼈대만 믿고 채우면 「추진 개요」 같은 큰 제목에 옛
        // 사업명이 그대로 남는다. 실제로 그럴 뻔했다.
        //
        // 셀과 달리 `in_tables` 뒤에 숨기지 않는다 — 글상자 글은 쪽에 그대로
        // 보이는 **본문**이지, 파고들어야 나오는 속살이 아니다. 대신 어디서
        // 온 것인지 `in_shape` 로 밝힌다.
        for (const dt of findAll(p.el, 'hp:drawText')) {
          for (const q of findAll(dt, 'hp:p')) {
            것들.push({
              id: d.이름표.아이디(q), kind: 'paragraph',
              preview: 미리보기(new 문단(q, s.source).글.trim()), in_shape: true, ...번호칸(q),
            });
          }
        }
      }

      // 표 안까지 본다. 양식은 글이 거의 다 셀에 있다.
      //
      // **셀 안에 든 표까지 내려간다.** 학교 가정통신문의 회신서가 그 꼴이다 —
      // 바깥 표(2x3) 의 한 칸에 회신서(3x7) 가 들어 있다.
      // 안 내려가면 그 표를 가리킬 길이 없어, 줄을 넣으려다 **바깥 표**에 넣는다.
      // 실제로 그래서 1쪽짜리가 3쪽이 됐다.
      if (인자.in_tables) {
        const 볼표 = 것들.filter((x) => x['kind'] === 'table').map((x) => x['id'] as string);
        while (볼표.length > 0) {
          const 표아이디 = 볼표.shift()!;
          const 찾은것 = d.찾기(표아이디);
          if (!찾은것.ok || 찾은것.value.갈래 !== '표') continue;
          const tt = 찾은것.value.표;
          for (let y = 0; y < tt.줄수; y++) {
            for (let x = 0; x < tt.칸수; x++) {
              // 합쳐진 칸은 시작 자리에서만 낸다 — 같은 셀을 여러 번 내면 헷갈린다
              const 셀 = tt.시작셀(y, x);
              if (!셀) continue;

              // 이 칸 안에 표가 또 있나
              for (const 안표 of findAll(셀.subList, 'hp:tbl')) {
                const 안것 = new 표(안표);
                const 안아이디 = d.이름표.아이디(안표);
                것들.push({
                  id: 안아이디, kind: 'table',
                  preview: 미리보기(안것.셀들.slice(0, 4).map((c) => 셀글(c.el)).join(' | ')),
                  rows: 안것.줄수, cols: 안것.칸수, in_cell: d.셀아이디(표아이디, y, x),
                });
                볼표.push(안아이디);
              }

              const 글 = 셀글(셀.el).trim();
              if (!글) continue;   // 빈 칸은 뼈대를 어지럽힌다. 채울 자리는 find 로 찾는다
              const 번호줄 = childrenNamed(셀.subList, 'hp:p').filter((q) => 표지.has(q)).length;
              것들.push({
                id: d.셀아이디(표아이디, y, x), kind: 'cell',
                preview: 미리보기(글), row: y, col: x,
                ...(번호줄 ? { numbered_lines: 번호줄 } : {}),
              });
            }
          }
        }
      }

      const 자른것 = 것들.slice(0, 한도);
      // `find` 와 같은 흠이 여기에도 있었다 — 잘린 것을 사람 말로만 알려 주면
      // 아무도 안 본다. **답에 담아야 안다.**
      const 잘림 = 것들.length > 자른것.length;
      // **구역이 여럿이면 말한다.** section 을 안 주면 0번 구역만 보여 주는데, 전에는
      // 그 말이 없어서 뒤 구역을 통째로 못 본 채 채웠다 (2026-09-27 검토에서 잼).
      const 구역수 = d.구역들.length;
      return 잘됨(
        `${번호}번 구역에 요소 ${것들.length}개`
        + (잘림 ? ` — **앞 ${자른것.length}개만 준다. limit 을 키워 다시 불러라.**` : '')
        + (구역수 > 1 ? ` · 이 문서는 구역이 ${구역수}개다 — 다른 구역은 section 을 주고 따로 불러라` : ''),
        { ok: true, section: 번호, sections: 구역수, total: 것들.length, items: 자른것, truncated: 잘림 },
      );
    }),
  },

  {
    name: 'get_content',
    description:
      '요소 하나의 글을 본다 — 표면 칸별 값과 합침, 칸이면 문단별 ID 까지 (서식은 get_styles). '
      + '고치기 전에 무엇이 들었는지 볼 때 쓴다. id 를 안 주면 문서 전체 글 — '
      + '표는 `[표ID 줄×칸]` 다음에 `줄번호|칸|칸` 으로 낸다 (`<`·`^` 는 합친 자리, `>cell_…` 은 아래 `[cell_…]` 에 푼 칸). '
      + '칸 ID 는 cell_표_줄_칸 (표 ID 에서 tbl_ 를 뗀다, 0부터).',
    inputSchema: 내용스키마,
    outputSchema: 묶음('요소 내용', {
      ok: 참거짓('됐나'),
      // **id 는 늘 낸다.** 필수라고 적어 놓고 안 내면 엄격한 클라이언트가 답을 거절한다.
      // 전체를 본 때는 doc_id 를 낸다 — 무엇을 읽은 것인지는 그때도 있어야 한다.
      id: 글자('요소 ID. 전체를 봤으면 doc_id'),
      kind: 글자('paragraph · table · cell · document'),
      text: 글자('글'),
      rows: 정수('표일 때 줄 수'),
      cols: 정수('표일 때 칸 수'),
      // **칸마다 id 를 같이 준다.** 글만 주면 그 칸을 가리킬 길이 없어,
      // 줄을 넣은 뒤 새 칸을 채우려면 뼈대를 통째로 다시 받아야 했다.
      cells: 목록('표일 때 칸들 (줄 순서로)', 묶음('칸 하나', {
        id: 글자('칸 ID. 이걸로 edit 을 부른다'),
        text: 글자('칸 글'),
        row: 정수('몇 째 줄 (0부터)'),
        col: 정수('몇 째 칸 (0부터)'),
        // **합침을 드러낸다.** 안 드러내면 덮인 자리가 딴 칸처럼 보이고,
        // 같은 글이 두 번 나와 **모델이 두 칸인 줄 안다.**
        // 거기 글을 쓰면 「이미 같은 글이라 바뀐 것이 없다」 는 알 수 없는 말이 났다.
        rowspan: 정수('세로로 몇 줄을 덮나. 1 이면 안 합친 것'),
        colspan: 정수('가로로 몇 칸을 덮나. 1 이면 안 합친 것'),
        covered_by: 글자('**덮인 자리**일 때 — 이 자리를 덮는 칸의 ID. 여긴 글을 못 쓴다'),
      })),
      empty: 참거짓('표일 때 — 칸이 다 비었나'),
      // 문서를 통째로 읽을 때만. **본문 글에 안 섞이는 것들**이라 따로 준다.
      notes: 목록('문서일 때 — 각주·미주', 묶음('주 하나', {
        kind: 글자('footnote 각주 · endnote 미주'),
        number: 글자('보이는 번호'),
        text: 글자('주석 칸에 든 글'),
      })),
      memos: 목록('문서일 때 — 메모 (본문에 안 찍힌다)', 묶음('메모 하나', {
        text: 글자('메모 글'),
        author: 글자('단 사람'),
      })),
      equations: 목록('문서일 때 — 수식 스크립트', 글자('한글 수식 스크립트')),
      fields: 목록('문서일 때 — 누름틀 (있을 때만). fill 의 find 에 name 을 주면 채운다', 묶음('누름틀 하나', {
        name: 글자('누름틀 이름'),
        value: 글자('지금 든 값'),
        id: 글자('든 문단 ID'),
        guide: 글자('비었을 때 보이는 안내문'),
      })),
      master_pages: 목록('문서일 때 — 바탕쪽 글 (모든 쪽 뒤에 깔린다)', 글자('바탕쪽 글')),
      columns: 정수('문서일 때 — 첫 구역이 몇 단인가. 1 이면 안 나눈 것'),
      // **써 놓고 확인할 길이 없으면 안 쓴 것과 같다.** set_table 로 넣고 저장한 뒤
      // 다시 열어도 돌아오는 것이 없어, 부르는 쪽이 「됐다」 는 말만 믿어야 했다.
      page_break: 글자(
        '표일 때 — 쪽 경계에서 나누는 방식. split(나눔) · cell(셀 단위로 나눔) · none(나누지 않음). 안 적혔으면 split',
      ),
      repeat_header: 참거짓('표일 때 — 머리 줄을 쪽마다 되풀이하나'),
      treat_as_char: 참거짓('표일 때 — 글자처럼 취급하나. true 면 표가 쪽을 못 넘긴다 (set_table 로 끈다)'),
      // 칸일 때만. **문단마다 ID 를 준다** — 줄마다 따로 채우려면 이게 있어야 한다.
      paragraphs: 목록('칸일 때 — 그 안의 문단들 (줄 차례로)', 묶음('문단 하나', {
        id: 글자('문단 ID'),
        text: 글자('그 줄의 글'),
        numbering: 글자('한글이 이 줄 앞에 저절로 붙이는 번호·글머리표. 글이 아니다'),
      })),
      numbering: 글자(
        '문단일 때 — 한글이 앞에 **저절로 붙이는** 번호·글머리표(「1.」「∘」, 글꼴 기호는 「●」). text 에 안 든다. '
        + '있으면 set_text 에 번호를 또 쓰지 마라',
      ),
      numbered_paragraphs: 정수(
        '문서일 때 — 저절로 번호·글머리표가 붙는 문단 수 (text 에 안 든다. 어느 문단인지는 get_outline 의 numbering)',
      ),
      findings: 목록('review 일 때 — 짚은 곳 (틀림 → 확인 → 다듬기 차례)', 묶음('지적 하나', {
        id: 글자('문단·칸 ID. edit 에 그대로 쓴다'),
        where: 글자('사람이 찾을 자리 (본문 · 글상자 · 「2번째 표 3행 2열」)'),
        rule: 글자('규칙 이름 (요일 · 날짜 모양 · 시각 · 금액 · 끝 표시 · 표기 · 띄어쓰기 · 개인정보 · 붙임 · 계산식 · 항목 기호 · 항목 차례 · 합계 · 셈)'),
        severity: 고름('틀림: 규정 위반 · 확인: 사람이 볼 것 · 다듬기: 권하는 표기', ['틀림', '확인', '다듬기']),
        found: 글자('걸린 글'),
        why: 글자('왜'),
        fix: 글자('이렇게 고치면 된다 (있을 때)'),
      }, ['rule', 'severity', 'found', 'why'])),
      counts: 묶음('review 일 때 — 정도별 수', { 틀림: 정수('틀림'), 확인: 정수('확인'), 다듬기: 정수('다듬기') }),
      seen: 정수('review 일 때 — 본 문단·칸 수'),
      changes: 목록('compare 일 때 — 바뀐 곳 (옛 문서 = doc_id, 새 문서 = compare)', 묶음('바뀐 곳', {
        kind: 고름('added 들어옴 · removed 빠짐 · changed 고침', ['added', 'removed', 'changed']),
        old: 글자('옛 줄'), new: 글자('새 줄'), line_old: 정수('옛 글의 줄 번호'), line_new: 정수('새 글의 줄 번호'),
      }, ['kind'])),
      truncated: 참거짓('compare 일 때 — 바뀐 곳이 많아 앞 200곳만 줬거나 줄이 너무 많아 앞부분만 견줬다'),
    }, ['ok', 'id', 'kind']),
    annotations: { title: '요소 내용 보기', readOnlyHint: true, idempotentHint: true },
    처리: 검사하고<{ doc_id: string; id?: string; review?: boolean; compare?: string }>(내용스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;

      if (인자.compare !== undefined) {
        if (인자.id !== undefined || 인자.review) return 못함('compare 는 id·review 와 같이 못 쓴다', '문서 둘을 통째로 견준다. id·review 를 빼라.');
        const 새 = 문서꺼내기(방, 인자.compare);
        if (!새.ok) return 새.결과;
        const { 바뀐, 잘림 } = 견주기(문서글(것.it.d), 문서글(새.it.d));
        const 수 = (k: string) => 바뀐.filter((x) => x.kind === k).length;
        const 보일것 = 바뀐.slice(0, 200);
        const 줄 = (x: (typeof 바뀐)[number]) => (x.kind === 'changed'
          ? `  ~ ${x.old}\n    → ${x.new}` : x.kind === 'added' ? `  + ${x.new}` : `  - ${x.old}`);
        return 잘됨(
          `신구대조 — 고침 ${수('changed')} · 들어옴 ${수('added')} · 빠짐 ${수('removed')}`
          + (바뀐.length ? `\n${보일것.map(줄).join('\n')}` : ' — 글이 같다 (서식은 안 견준다)')
          + (바뀐.length > 보일것.length ? `\n… 외 ${바뀐.length - 보일것.length}곳` : '')
          + (잘림 ? '\n줄이 4,000 을 넘어 앞부분만 견줬다' : ''),
          { ok: true, id: 인자.doc_id, kind: 'compare', changes: 보일것, ...(잘림 || 바뀐.length > 보일것.length ? { truncated: true } : {}) },
        );
      }

      if (인자.review) {
        if (인자.id !== undefined) {
          return 못함('review 는 문서 전체만 본다', 'id 를 빼고 다시 불러라 — 학년도·항목 차례는 문서 전체를 봐야 셈할 수 있다.');
        }
        const { 조각들, 표들 } = 표기검토모으기(것.it.d);
        const 지적들 = 표기검토(조각들, 표들);
        // 검산의 곱·합(산출근거)은 표기 검토에 없던 것이라 더한다. 요일·표 합계는 검토 쪽 것을 쓴다 (`표기검토.ts` 머리말)
        for (const c of 조각들) {
          if (!c.text.includes('=')) continue;
          for (const t of 곱합검산(c.text)) {
            지적들.push({ id: c.id, ...(c.어디 ? { 어디: c.어디 } : {}), 규칙: '셈', 정도: '틀림', 무엇: t.글, 왜: `${t.말}.` });
          }
        }
        const 순서 = { 틀림: 0, 확인: 1, 다듬기: 2 } as const;
        지적들.sort((a, b) => 순서[a.정도] - 순서[b.정도]);
        const 셈 = { 틀림: 0, 확인: 0, 다듬기: 0 };
        for (const x of 지적들) 셈[x.정도] += 1;
        const 줄 = (x: 표기지적) => `  [${x.정도}] ${x.id ?? ''}${x.어디 ? ` (${x.어디})` : ''} ${x.규칙}: 「${x.무엇}」 ${x.왜}${x.이렇게 ? ` → ${x.이렇게}` : ''}`;
        return 잘됨(
          `표기 검토 — 문단·칸 ${조각들.length}개를 봤다. 틀림 ${셈.틀림} · 확인 ${셈.확인} · 다듬기 ${셈.다듬기}`
          + (지적들.length ? `\n${지적들.map(줄).join('\n')}\n고칠지는 사람이 정한다. 고치려면 edit 로 그 id 의 글을 바꿔라.` : ' — 걸린 것이 없다.'),
          {
            ok: true, id: 인자.doc_id, kind: 'review', seen: 조각들.length, counts: 셈,
            findings: 지적들.map((x) => ({
              ...(x.id ? { id: x.id } : {}), ...(x.어디 ? { where: x.어디 } : {}),
              rule: x.규칙, severity: x.정도, found: x.무엇, why: x.왜, ...(x.이렇게 ? { fix: x.이렇게 } : {}),
            })),
          },
        );
      }

      // id 가 없다 = 문서를 통째로 읽겠다는 뜻.
      if (인자.id === undefined) {
        // **곁글은 본문에 안 섞는다.** 각주·메모도 XML 로는 다 `hp:p` 라
        // 통째로 훑으면 본문 글로 딸려 나온다 — 읽는 쪽은 그것이 본문인 줄 안다.
        // 아래 `notes`·`memos` 로 따로 준다.
        // **표는 짜임을 살려 낸다** (`표글.ts`) — 전에는 칸마다 한 줄로 풀려 어느 칸인지 사라졌다.
        // ID 는 열 때 이미 매겼다. 그 뒤 생긴 표는 `get_outline` 과 같이 여기서 처음 불릴 때 매겨진다
        // (여기서 문서를 통째로 다시 매기면 큰 문서에서 읽기가 옛 판보다 느려진다 — 재 봤다).
        const 온글 = 문서글(것.it.d);
        // **써 놓고 확인할 길이 없으면 안 쓴 것과 같다.**
        //
        // 주·메모·수식은 본문 글에 안 섞인다 — 주는 주석 칸에, 메모는 화면에만,
        // 수식은 개체 안에 있다. 그래서 `text` 만 주면 넣어 놓고도 **되읽을 길이
        // 없다.** 「됐다」 는 말만 믿어야 하는 것은 표 쪽넘김에서 이미 겪었다.
        const 주들 = 것.it.d.주들;
        const 메모들 = 것.it.d.메모들;
        const 수식들 = 것.it.d.수식들;
        const 덧 = [
          주들.length ? `주 ${주들.length}` : '',
          메모들.length ? `메모 ${메모들.length}` : '',
          수식들.length ? `수식 ${수식들.length}` : '',
        ].filter(Boolean).join(' · ');
        // **번호·글머리표는 글이 아니다** — 한글이 그려 준다. text 에 섞으면 find·set_text 에
        // 그대로 넣어 못 찾거나 두 번 붙는다. 대신 있다는 것만은 꼭 말한다.
        const 번호수 = 것.it.d.번호표지들().size;
        const 검산 = 문서검산(것.it.d, 칸줄글);
        // 누름틀은 글에 값만 섞여 있다 — 이름이 있어야 fill 로 채운다. 있을 때만 싣는다
        const 틀들 = 것.it.d.누름틀들;
        return 잘됨(`문서 전체 글 (${온글.length}자)${덧 ? ` — ${덧}` : ''}`
          + (번호수 ? ` · 자동 번호·글머리표가 붙는 문단 ${번호수}개 (글에는 안 든다 — get_outline 의 numbering)` : '')
          + (틀들.length ? ` · 누름틀 ${틀들.length}개 (fields — fill 의 find 에 이름을 주면 채운다)` : '')
          + (검산.length ? `\n검산:\n${검산.map((c) => `  ${c}`).join('\n')}` : ''), {
          ok: true, id: 인자.doc_id, kind: 'document', text: 온글,
          ...(검산.length ? { checks: 검산 } : {}),
          ...(틀들.length ? { fields: 틀들.map((f) => ({ name: f.이름, value: f.값, id: f.문단ID, ...(f.안내 ? { guide: f.안내 } : {}) })) } : {}),
          ...(번호수 ? { numbered_paragraphs: 번호수 } : {}),
          notes: 주들.map((n) => ({
            kind: n.갈래 === '각주' ? 'footnote' : 'endnote', number: n.번호, text: n.글,
          })),
          memos: 메모들.map((m) => ({ text: m.글, author: m.지은이 })),
          equations: 수식들,
          columns: 것.it.d.구역들[0]?.단수 ?? 1,
          master_pages: 것.it.d.바탕쪽들,
        });
      }

      const r = 것.it.d.찾기(인자.id);
      if (!r.ok) return 못함(r.이유, r.어떻게);

      if (r.value.갈래 === '문단') {
        const 표지 = 것.it.d.번호표지들().get(r.value.문단.el);
        return 잘됨(`${인자.id}: ${표지 ? `(${표지}) ` : ''}«${미리보기(r.value.문단.글)}»`,
          { ok: true, id: 인자.id, kind: 'paragraph', text: r.value.문단.글, ...(표지 ? { numbering: 표지 } : {}) });
      }
      if (r.value.갈래 === '셀') {
        // **한 칸에 문단이 여럿일 수 있다.** 이어 붙여서만 주면
        // "첫 줄 글둘째 줄 글" 이 되어 두 줄인 줄도 모른다.
        // 실제 계획서 양식에 그런 칸이 4개 있었다.
        const 문단들 = 것.it.d.칸문단들(인자.id);
        const 표지 = 것.it.d.번호표지들();
        const 줄들 = 문단들.ok
          ? 문단들.value.map((p) => ({
            id: 것.it.d.이름표.아이디(p.el), text: p.글,
            ...(표지.has(p.el) ? { numbering: 표지.get(p.el)! } : {}),
          }))
          : [];
        const 글 = 줄들.map((x) => x.text).join('\n');
        return 잘됨(
          `${인자.id}: «${미리보기(글)}»`
          + (줄들.length > 1 ? ` (문단 ${줄들.length}개)` : ''),
          { ok: true, id: 인자.id, kind: 'cell', text: 글, paragraphs: 줄들 });
      }
      const t = r.value.표;
      const 칸들: Record<string, unknown>[] = [];
      for (let y = 0; y < t.줄수; y++) {
        for (let x = 0; x < t.칸수; x++) {
          const 아이디 = 것.it.d.셀아이디(인자.id, y, x);
          // **여기서 시작하는 칸인가, 남에게 덮인 자리인가.**
          // 덮인 자리에 덮는 칸의 글을 그대로 넣으면 같은 글이 두 번 나오고,
          // 모델은 두 칸인 줄 안다. 실제로 그래서 「이미 같은 글이라」 가 났다.
          const 시작 = t.시작셀(y, x);
          if (!시작) {
            const 덮는것 = t.셀(y, x);
            const a = 덮는것?.자리;
            칸들.push({
              id: 아이디, text: '', row: y, col: x,
              ...(a ? { covered_by: 것.it.d.셀아이디(인자.id, a.row, a.col) } : {}),
            });
            continue;
          }
          const 자리 = 시작.자리;
          칸들.push({
            id: 아이디, text: 칸줄글(시작.el), row: y, col: x,
            ...(자리.rowSpan > 1 ? { rowspan: 자리.rowSpan } : {}),
            ...(자리.colSpan > 1 ? { colspan: 자리.colSpan } : {}),
          });
        }
      }
      const 다빔 = 칸들.every((c) => String(c['text'] ?? '').trim() === '');
      return 잘됨(
        `${인자.id}: ${t.줄수}줄 ${t.칸수}칸 표${다빔 ? ' (다 비었다)' : ''}`,
        {
          ok: true, id: 인자.id, kind: 'table',
          rows: t.줄수, cols: t.칸수, cells: 칸들, empty: 다빔,
          page_break: 쪽넘김밖이름[t.쪽넘김], repeat_header: t.머리행반복,
          treat_as_char: t.글자처럼,
        });
    }),
  },

  {
    name: 'find',
    description:
      // 0.10.0 에서 502자 → 줄임. 빈 자리 찾는 길·truncated·겹쳐 나옴·빈칸 규칙은 다 남겼다.
      '글이나 종류로 요소를 찾아 **ID 목록**을 준다. '
      + '**양식을 채울 때** 쓴다 — 바꿀 자리의 글로 부르면 그 자리 ID 가 나온다. '
      + 'text 없이 kind 만 주면 그 종류를 전부 **문서 차례대로** 준다. '
      + '**빈 자리는 이 길로 찾는다** — kind:"paragraph" 로 훑어 preview 가 빈 것이 '
      + '채울 자리다 (빈 문단은 text 로 못 찾는다). '
      + '**truncated 가 true 면 limit 을 키워 다시 불러라** — 잘린 채로 채우면 뒷절을 빼먹는다. '
      + 'kind 없이 text 로 찾으면 칸 안 글이 그 문단(in_cell)·칸·표로 겹쳐 나온다 — 칸만 보려면 kind: "cell". '
      + 'kind 를 주면 항목마다 kind 를 안 붙인다 (답의 kind 가 그것이다). '
      + '빈칸 종류(보통·전각·묶음)는 안 가리되 **개수는 가린다**. 글자는 같아야 한다.',
    inputSchema: 찾기스키마,
    outputSchema: 묶음('찾은 것', {
      ok: 참거짓('됐나'),
      count: 정수('몇 개'),
      // kind 를 주고 부르면 항목이 다 그 종류다 — 항목마다 되풀이하지 않고 여기 한 번 적는다
      kind: 고름('부를 때 준 kind — 이때 항목에는 kind 가 없다', ['paragraph', 'table', 'cell']),
      matches: 목록('찾은 것들', 묶음('하나', {
        id: 글자('요소 ID'),
        kind: 글자('paragraph · table · cell (kind 를 주고 부르면 없다)'),
        preview: 글자('글 미리보기'),
        // 표일 때만 붙는다. **빈 표를 고르려면 이게 있어야 한다** —
        // preview 만 보고는 '칸이 다 비었다' 와 '글이 짧다' 를 못 가른다.
        rows: 정수('표일 때 — 줄 수'),
        cols: 정수('표일 때 — 칸 수'),
        empty: 참거짓('표일 때 — 칸이 다 비었나'),
        in_cell: 글자('칸 안에 든 문단일 때 — 그 칸 ID'),
        // **본문에서 찾은 것과 곁글에서 찾은 것은 다르다.** 안 갈라 주면
        // 각주·메모에서 걸린 것을 본문인 줄 알고 고치러 간다.
        in_note: 참거짓('각주·미주·메모 **안**에서 찾았다 — 본문 글이 아니다'),
        // get_outline 은 붙이는데 find 는 안 붙여, 같은 문단이 어디 있는지 두 도구가 달리 말했다
        in_shape: 참거짓('글상자(도형) 안 문단이다'),
        in_header: 고름('머리말·꼬리말 안 문단이다 — 쪽마다 되풀이되는 글', ['header', 'footer']),
      })),
      // **잘렸다는 것을 답에 담는다.** count 와 matches.length 를 견주라고
      // 맡겨 두면 아무도 안 견준다 — 그러면 못 본 것을 못 봤는지도 모른다.
      truncated: 참거짓('한도에 걸려 잘렸나. true 면 limit 을 키워 다시 불러라'),
    }, ['ok', 'count', 'truncated']),
    annotations: { title: '요소 찾기', readOnlyHint: true, idempotentHint: true },
    처리: 검사하고<{ doc_id: string; text?: string; kind?: string; limit?: number }>(찾기스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      if (인자.text === undefined && 인자.kind === undefined) {
        return 못함(
          '무엇을 찾을지 안 줬다',
          'text(찾을 글) 나 kind(paragraph · table · cell) 가운데 하나는 줘야 한다.',
        );
      }
      // 빈 글은 모든 것에 걸린다 — 전에는 말없이 다 훑어 한도에서 잘라 줬다 (2026-10-07 검토)
      if (인자.text === '') {
        return 못함('찾을 글이 비었다', '찾을 글을 적거나, 전부 훑으려면 text 를 빼고 kind 만 줘라.');
      }
      const d = 것.it.d;
      // 훑기(kind 만)는 본디 전수다. 50 으로 자르면 뒷절이 통째로 안 보인다 —
      // 계획서 84문단 가운데 「4. 예산사용계획」이 51번째 뒤에 있었다.
      const 한도 = 인자.limit ?? (인자.text === undefined ? 500 : 50);
      const 나온것: Record<string, unknown>[] = [];

      for (const s of d.구역들) {
        if (인자.kind === undefined || 인자.kind === 'paragraph') {
          // **빈 문단은 낱말로 못 찾는다.** 인사말 자리가 빈 문단이면
          // `find(text:…)` 로는 채울 자리가 있는 줄도 모르고 지나간다.
          // 그래서 `kind:"paragraph"` 로 훑어 `preview` 가 빈 것을 고르게 되는데,
          // 그때 **그게 어느 칸 안인지**를 알아야 곧바로 집는다.
          // 표에는 이미 `in_cell` 이 붙는다 — 문단에도 붙인다.
          const 칸속: Map<ElementNode, string> = new Map();
          for (const t of s.표들) {
            const tt = new 표(t);
            const 표아이디 = d.이름표.아이디(t);
            for (let y = 0; y < tt.줄수; y++) {
              for (let x = 0; x < tt.칸수; x++) {
                const 셀 = tt.시작셀(y, x);
                if (!셀) continue;
                const 칸아이디 = d.셀아이디(표아이디, y, x);
                // 표들은 문서 차례라 **안쪽 표가 뒤에 온다.** 덮어쓰면 가장 안쪽 칸이 남는다.
                for (const q of findAll(셀.subList, 'hp:p')) 칸속.set(q, 칸아이디);
              }
            }
          }
          for (const p of s.모든문단들) {
            if (인자.text !== undefined && !들었나(p.글, 인자.text)) continue;
            const 칸 = 칸속.get(p.el);
            나온것.push({
              id: d.이름표.아이디(p.el), kind: 'paragraph', preview: 미리보기(p.글),
              ...(칸 !== undefined ? { in_cell: 칸 } : {}),
              ...(곁글인가(p.el) ? { in_note: true } : {}),
              ...(closestNamed(p.el, 'hp:drawText') ? { in_shape: true } : {}),
              ...(closestNamed(p.el, 'hp:header') ? { in_header: 'header' } : closestNamed(p.el, 'hp:footer') ? { in_header: 'footer' } : {}),
            });
          }
        }
        if (인자.kind === undefined || 인자.kind === 'table' || 인자.kind === 'cell') {
          for (const t of s.표들) {
            const tt = new 표(t);
            const 표아이디 = d.이름표.아이디(t);
            if (인자.kind !== 'cell') {
              const 온글 = tt.셀들.map((c) => 셀글(c.el)).join(' ');
              if (인자.text === undefined || 들었나(온글, 인자.text)) {
                나온것.push({
                  id: 표아이디, kind: 'table', preview: 미리보기(온글),
                  rows: tt.줄수, cols: tt.칸수, empty: 온글.trim() === '',
                });
              }
            }
            if (인자.kind === 'cell' || (인자.text !== undefined && 인자.kind === undefined)) {
              for (let y = 0; y < tt.줄수; y++) {
                for (let x = 0; x < tt.칸수; x++) {
                  // **덮인 자리는 안 낸다.** 합친 칸 아래 자리를 따로 내면
                  // 같은 글이 두 번 나오고, 그 ID 로는 아무것도 못 한다.
                  const 시작 = tt.시작셀(y, x);
                  if (!시작) continue;
                  const 글 = 셀글(시작.el);
                  if (인자.text !== undefined && !들었나(글, 인자.text)) continue;
                  나온것.push({ id: d.셀아이디(표아이디, y, x), kind: 'cell', preview: 미리보기(글) });
                }
              }
            }
          }
        }
      }

      const 자른것 = 나온것.slice(0, 한도);
      if (나온것.length === 0) {
        return 못함(
          인자.text !== undefined ? `'${인자.text}' 가 든 것을 못 찾았다` : `${인자.kind} 를 못 찾았다`,
          'get_outline 으로 문서에 무엇이 있는지 먼저 보라. 빈칸 종류(보통·전각·탭·줄 나눔)는 가리지 않고 찾는다 — 글자가 다른지 보라.',
        );
      }
      const 잘림 = 나온것.length > 자른것.length;
      // **kind 를 주고 불렀으면 항목의 kind 는 다 같다.** 훑기(kind:"paragraph" 500개)에서
      // 항목마다 `"kind":"paragraph"` 가 붙어 답의 1/5 가량이 같은 말이었다 (0.10.0, 교육부 기본계획 실측).
      // 답 맨 위에 한 번만 적는다. kind 없이 찾을 때는 여러 종류가 섞이니 그대로 붙인다.
      const 낼것 = 인자.kind === undefined
        ? 자른것
        : 자른것.map(({ kind: _같음, ...나머지 }) => 나머지);
      return 잘됨(
        `${나온것.length}개 찾았다`
        + (잘림 ? ` — **앞 ${자른것.length}개만 준다. limit 을 키워 다시 불러라.**` : ''),
        {
          ok: true, count: 나온것.length,
          ...(인자.kind !== undefined ? { kind: 인자.kind } : {}),
          matches: 낼것, truncated: 잘림,
        },
      );
    }),
  },

  {
    name: 'get_styles',
    description:
      '문서에 정의된 서식을 본다 — 글꼴 · 글자 모양 · 문단 모양 · 테두리 수. '
      + '**남의 문서 서식에 맞춰 쓸 때** 부른다 (글꼴을 compose 에 넘긴다).',
    inputSchema: 서식스키마,
    outputSchema: 묶음('문서 서식', {
      ok: 참거짓('됐나'),
      fonts: 목록('한글 글꼴 이름들', 글자('글꼴 이름')),
      char_shapes: 정수('글자 모양 수'),
      para_shapes: 정수('문단 모양 수'),
      border_fills: 정수('테두리·배경 수'),
      sizes_pt: 목록('쓰이는 글자 크기 (pt)', 숫자('크기')),
    }, ['ok']),
    annotations: { title: '문서 서식 보기', readOnlyHint: true, idempotentHint: true },
    처리: 검사하고<{ doc_id: string }>(서식스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      const 머리 = parseXml(것.it.d.머리.toXml()).root;

      const 글꼴들: string[] = [];
      const ff = findAll(머리, 'hh:fontface').find((f) => getAttr(f, 'lang') === 'HANGUL');
      if (ff) for (const f of childrenNamed(ff, 'hh:font')) {
        const 이름 = getAttr(f, 'face');
        if (이름) 글꼴들.push(이름);
      }

      const 글자모양 = findAll(머리, 'hh:charPr');
      const 크기들 = [...new Set(글자모양.map((c) => Number(getAttr(c, 'height') ?? 0) / 100))]
        .filter((x) => x > 0).sort((a, b) => a - b);

      return 잘됨(
        `글꼴 ${글꼴들.length}벌 · 글자모양 ${글자모양.length}개 · 문단모양 ${findAll(머리, 'hh:paraPr').length}개`,
        {
          ok: true,
          fonts: 글꼴들,
          char_shapes: 글자모양.length,
          para_shapes: findAll(머리, 'hh:paraPr').length,
          border_fills: findAll(머리, 'hh:borderFill').length,
          sizes_pt: 크기들,
        },
      );
    }),
  },

  {
    name: 'render_html',
    description:
      '문서를 **HTML 한 장**으로 엮는다 — 그림까지 안에 박는다. '
      + '**미리보기 · PDF(브라우저 인쇄, 한글 없이) · 워드 붙여넣기**용이다. '
      + '**쪽 넘김은 한글과 다를 수 있다** — 검토용이다. '
      + '큰 문서는 `path` 를 줘라 — 안 주면 HTML 을 답에 그대로 싣는데 몇 MB 가 될 수 있다.',
    inputSchema: 엮기스키마,
    outputSchema: 묶음('엮은 것', {
      ok: 참거짓('됐나'),
      html: 글자('HTML 전체. path 를 줬으면 없다'),
      path: 글자('저장한 곳. path 를 줬을 때만'),
      bytes: 정수('HTML 크기'),
      sections: 정수('구역 수'),
      paragraphs: 정수('문단 수'),
      tables: 정수('표 수'),
      images: 정수('그림 수'),
      chars: 정수('글자 수'),
      not_rendered: 목록('못 옮긴 것들. 비어 있으면 다 옮겼다', 글자('무엇')),
    }, ['ok']),
    // **읽기만 하는 도구가 아니다.** `path` 를 주면 파일을 쓴다. 전에는 readOnlyHint 를
    // 달고 있었고, 있는 파일을 묻지 않고 덮어써서 **원본 .hwpx 를 HTML 로 덮어 버릴 수
    // 있었다** (2026-09-27 검토에서 실제로 그랬다). 호스트가 읽기 도구라 믿고 안 물으면
    // 사람이 막을 틈도 없다.
    annotations: { title: 'HTML 로 엮기', readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    처리: 검사하고<{ doc_id: string; path?: string; images?: boolean; title?: string; overwrite?: boolean }>(
      엮기스키마, (인자, 방) => {
        const 것 = 문서꺼내기(방, 인자.doc_id);
        if (!것.ok) return 것.결과;

        if (인자.path !== undefined) {
          const 검 = 절대경로검사(인자.path);
          if (!검.ok) return 못함(검.이유, 검.어떻게);
          if (!/\.html?$/i.test(인자.path)) {
            return 못함(
              `${인자.path} 는 .html 이 아니다`,
              'HTML 은 .html 로 끝나는 자리에 쓴다 — 원본 문서를 덮어쓰는 일을 막으려는 것이다.',
            );
          }
          if (fs.existsSync(인자.path) && 인자.overwrite !== true) {
            return 못함(
              `${인자.path} 가 이미 있다`,
              '덮어쓰려면 overwrite: true 를 줘라. 아니면 딴 이름을 써라.',
            );
          }
        }

        const r = 엮기(것.it.d, {
          ...(인자.title !== undefined ? { 제목: 인자.title } : {}),
          ...(인자.images !== undefined ? { 그림: 인자.images } : {}),
        });
        const 크기 = Buffer.byteLength(r.html, 'utf8');
        const 잰것 = {
          bytes: 크기,
          sections: r.구역수,
          paragraphs: r.문단수,
          tables: r.표수,
          images: r.그림수,
          chars: r.글자수,
          not_rendered: r.못옮긴것,
        };
        const 덧 = r.못옮긴것.length === 0 ? '' : ` · 못 옮긴 것: ${r.못옮긴것.join(', ')}`;

        if (인자.path !== undefined) {
          try {
            fs.mkdirSync(path.dirname(인자.path), { recursive: true });
            fs.writeFileSync(인자.path, r.html, 'utf8');
          } catch (e) {
            return 못함(
              `HTML 을 못 썼다: ${e instanceof Error ? e.message : String(e)}`,
              '폴더가 있는지, 쓸 수 있는 자리인지 봐라.',
            );
          }
          return 잘됨(
            `${인자.path} 에 썼다 — 문단 ${r.문단수}개 · 표 ${r.표수}개 · 그림 ${r.그림수}개`
            + ` · ${Math.round(크기 / 1024)}KB${덧}`,
            { ok: true, path: 인자.path, ...잰것 },
          );
        }

        // **글자로 돌려줄 때는 한도를 둔다.** 답이 몇 MB 면 부르는 쪽이 감당 못 한다.
        const 한도 = 2 * 1024 * 1024;
        if (크기 > 한도) {
          return 못함(
            `엮은 HTML 이 ${Math.round(크기 / 1024 / 1024 * 10) / 10}MB 라 답에 못 싣는다`,
            'path 에 절대 경로를 줘서 파일로 받아라. '
            + '그림이 커서 그런 것이면 images: false 로도 줄어든다.',
            잰것,
          );
        }

        return 잘됨(
          `HTML 로 엮었다 — 문단 ${r.문단수}개 · 표 ${r.표수}개 · 그림 ${r.그림수}개`
          + ` · ${Math.round(크기 / 1024)}KB${덧}`,
          { ok: true, html: r.html, ...잰것 },
        );
      }),
  },

  {
    name: 'compose',
    description:
      '블록 목록으로 **맨바닥에서** 문서를 한 번에 쓴다 (제목·띠·개조식·상자·표·본문·주석·쪽나눔을 차례대로). '
      + '**블록 하나는 다 들어가거나 하나도 안 들어간다** — 중간에 멈추면 앞 블록은 들어가 있으니 '
      + '답의 done 다음 블록부터 다시 보낸다. '
      // 실측: 한 엔진이 열어 둔 양식을 놔두고 이걸로 새 문서를 지어 딴 폴더에 저장했다.
      // 「새로 쓸 때는 이걸 쓴다」 만 적혀 있으면 모델이 그리로 간다.
      + '**채울 양식이 이미 열려 있으면 쓰지 마라** — edit 으로 그 문서를 채운다 '
      + '(여기서 지으면 양식의 표·서식·머리말이 없는 딴 문서가 된다). '
      + '글에 `**굵게**` `[[강조]]` 를 섞어 쓴다 (shape 글은 안 푼다). '
      + 'size·bold·color·align·line_spacing 은 text·shape 블록이 다 받고, 제목·띠·개조식·'
      + '본문은 제 꼴이 있어 무시하는 것이 있다 (본문 굵게는 `**…**`). '
      + '만든 것의 ID 를 돌려준다 — image 는 그림 ID(pic_…, edit 으로는 못 가리킨다), shape 는 '
      + '도형을 붙든 문단 ID 라 도형 안 글은 get_outline(in_shape) 로 받는다.',
    inputSchema: 조판스키마,
    outputSchema: 묶음('조판 결과', {
      ok: 참거짓('됐나'),
      blocks: 정수('쓴 블록 수'),
      elements: 정수('만든 요소 수'),
      done: 정수('실패했을 때 — 앞에서 이미 들어간 블록 수. 그 다음 블록부터 다시 보낸다'),
      created: 목록('만든 것들', 묶음('블록 하나', {
        kind: 글자('블록 종류'),
        ids: 목록('만든 요소 ID 들', 글자('ID')),
      })),
    }, ['ok', 'blocks']),
    annotations: { title: '문서 조판', idempotentHint: false },
    // 블록 목록은 본질적으로 배열이라 깊어진다: $ → blocks → blocks[] → items → items[]
    중첩예외: {
      // 실제로 재 보면 6단계다: $ → blocks → blocks[] → rows → rows[] → rows[][]
      // 짐작으로 5라고 적었다가 린터에 걸렸다. 예외는 **실제 값**으로 적는다.
      최대: 6,
      왜: 'compose 의 블록 목록은 본질적으로 배열이다. 이걸 평평하게 펴면 '
        + '도구를 열 개로 쪼개야 하고, 그러면 호출 횟수를 줄이려던 목적이 사라진다.',
    },
    처리: 검사하고<{
      doc_id: string; blocks?: 블록[]; markdown?: string;
      body_font?: string; title_font?: string; highlight_color?: string;
      line_spacing?: number; letter_spacing?: number;
      margin_left?: number; margin_right?: number; margin_top?: number; margin_bottom?: number;
      margin_header?: number; margin_footer?: number;
      header_text?: string; footer_text?: string;
      page_number?: 'bottom-center' | 'bottom-left' | 'bottom-right';
    }>(조판스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      // 고치려 든 순간부터 「저장 안 한 고침」이 있다고 친다 — 오래 안 써도 안 치운다
      if (!것.it.읽기만) 것.it.안저장 = true;
      if (것.it.읽기만) {
        return 못함('읽기만 하려고 연 문서다', 'read_only 없이 다시 열어라.');
      }
      // 마크다운은 블록으로 바꿔 뒤에 붙인다 (`마크다운.ts`)
      const 마크 = 인자.markdown !== undefined ? 마크다운블록(인자.markdown) : undefined;
      인자.blocks = [...(인자.blocks ?? []), ...(마크?.블록들 ?? [])];
      if (인자.blocks.length === 0) return 못함('쓸 것이 없다', 'blocks 나 markdown 을 줘라.');
      // **그림 경로는 절대 경로만.** 상대 경로는 서버가 어느 폴더에서 도느냐에 따라 딴 파일을
      // 가리켰다 — 되는 자리와 안 되는 자리가 갈렸다 (2026-09-27 검토에서 잼).
      for (const [i, b] of 인자.blocks.entries()) {
        const 그림 = b as { kind?: string; path?: string };
        if (그림.kind !== 'image' || 그림.path === undefined) continue;
        const 검 = 절대경로검사(그림.path);
        if (!검.ok) return 못함(`${i + 1}번째 블록(image, blocks[${i}]): ${검.이유}`, 검.어떻게);
      }
      // **값을 먼저 본다** — edit 의 set_style 처럼. 전에는 shape 의 border_color:"blue"·
      // background:"yellow" 가 그대로 XML 에 들어갔고(한글은 검정으로 그리거나 버린다),
      // 표 밖 칸 꾸밈(row 9)은 말없이 버려졌다 (2026-10-07 검토).
      const 값탈 = 조판값검사(인자.blocks as unknown as Record<string, unknown>[], 인자.highlight_color);
      if (값탈) return 못함(값탈, '값을 고쳐 다시 보내라. 아무 블록도 안 들어갔다.', { done: 0, created: [] });

      const 여백 = {
        ...(인자.margin_left !== undefined ? { margin_left: 인자.margin_left } : {}),
        ...(인자.margin_right !== undefined ? { margin_right: 인자.margin_right } : {}),
        ...(인자.margin_top !== undefined ? { margin_top: 인자.margin_top } : {}),
        ...(인자.margin_bottom !== undefined ? { margin_bottom: 인자.margin_bottom } : {}),
        ...(인자.margin_header !== undefined ? { margin_header: 인자.margin_header } : {}),
        ...(인자.margin_footer !== undefined ? { margin_footer: 인자.margin_footer } : {}),
      };

      const r = 조판(것.it.d, 인자.blocks, {
        ...(인자.body_font !== undefined ? { body_font: 인자.body_font } : {}),
        ...(인자.title_font !== undefined ? { title_font: 인자.title_font } : {}),
        ...(인자.highlight_color !== undefined ? { highlight_color: 인자.highlight_color } : {}),
        ...(인자.line_spacing !== undefined ? { line_spacing: 인자.line_spacing } : {}),
        ...(인자.letter_spacing !== undefined ? { letter_spacing: 인자.letter_spacing } : {}),
        ...(Object.keys(여백).length ? { page: 여백 } : {}),
        // 머리말·꼬리말 **글**은 여백이 아니다 — 조판 설정 맨 위에서 찾는다
        ...(인자.header_text !== undefined ? { header_text: 인자.header_text } : {}),
        ...(인자.footer_text !== undefined ? { footer_text: 인자.footer_text } : {}),
        ...(인자.page_number !== undefined ? { page_number: 인자.page_number } : {}),
      });
      // **compose 도 짜임을 바꾼다.** 문단·표를 새로 넣으니 저장했다 다시 열면 ID 가
      // 달라진다 — 옛 ID 가 딴 표를 가리킨 것을 검토에서 쟀다. 중간에 실패해도 앞 블록은
      // 이미 들어갔으니 성패와 상관없이 켠다.
      것.it.구조바꿈 = true;
      if (!r.ok) {
        // 앞 블록들은 들어갔다 — 몇 개인지와 그 ID 를 싣는다 (edit 의 done 과 같은 자리)
        const 앞것 = ((r as { 만든것?: { kind: string; ids: string[] }[] }).만든것 ?? [])
          .map((m) => ({ kind: m.kind, ids: m.ids }));
        return 못함(r.이유, r.어떻게, { done: 앞것.length, created: 앞것 });
      }

      const 만든것 = r.value.만든것.map((m) => ({ kind: m.kind, ids: m.ids }));
      return 잘됨(
        `블록 ${인자.blocks.length}개로 요소 ${r.value.문단수}개를 썼다`
          + (마크?.알림.length ? ` · ${마크.알림.join(' · ')}` : ''),
        { ok: true, blocks: 인자.blocks.length, elements: r.value.문단수, created: 만든것 },
      );
    }),
  },

  {
    name: 'edit',
    description:
      // 0.10.0 에서 820자 → 줄임. 함정(한 번에 주기·바뀐 곳만·빈 것만 지움·force 로도 거절·
      // 글상자 빈 줄·칸 ID 가 자리값·멈춘 데서 잇기)은 하나도 안 뺐다. 겹치는 말만 걷었다.
      '**열어 놓은 문서를 고친다** (양식 채우기). '
      + '`find`·`get_outline` 이 준 ID(`p_…` `tbl_…` `cell_…`)로 가리킨다. '
      + '`fill` 은 ID 없이 **라벨(find) 옆 빈 칸**에 text 를 넣는다 (글 속 「라벨: ___」·누름틀 이름도. 여러 곳이면 후보만 준다). '
      + '**여러 개를 한 번에 준다** — 한 칸씩 여러 번 부르면 그 사이에 줄이 밀린다. '
      + '`set_text` 는 옛 글과 견줘 **바뀐 곳만 간다** — 링크·메모·각주와 가운데 굵은 낱말이 남는다. '
      + '통째로 딴 글을 주면 서식이 첫 서식으로 합쳐진다. '
      + '같은 글·서식이면 실패가 아니라 changed: 0 이고 묶음은 잇는다. '
      + '`delete_row`·`delete_col`·`delete_paragraph`·`delete_table` 은 **빈 것만** 지운다 — '
      + '글·그림·도형이 들었으면 force 를 켜야 하고 **못 되돌린다.** '
      + '`delete_paragraph` 는 **표·도형·머리말·쪽 설정이 든 문단은 force 로도 거절한다** (그림은 force 면 같이 지운다) — '
      + '표는 `delete_table` 로 먼저 지워라. '
      + '**글상자를 붙든 문단은 뼈대에서 빈 줄이다** (뒤에 `in_shape` 글이 온다). '
      + '**줄·칸을 넣고 뺀 뒤에는 같은 묶음 안에서도 칸 ID(cell_표_줄_칸, 자리값)가 새 자리를 가리킨다.** '
      + '**하나가 어긋나면 거기서 멈추고 앞의 것은 남는다** — done 이 들어간 수니 그 뒤부터 이어라.',
    inputSchema: 고치기스키마,
    outputSchema: 묶음('고친 것', {
      ok: 참거짓('됐나'),
      done: 정수('해낸 것 수'),
      results: 목록('하나씩', 묶음('결과', {
        op: 글자('무엇을 했나'),
        id: 글자('무엇을 (fill 은 넣은 칸)'),
        changed: 정수('몇 개가 바뀌었나'),
        note: 글자('알아 둘 것 — 고치긴 했는데 보이는 모양이 기대와 다를 때 (예: 번호가 두 번 붙는다)'),
        pictures_removed: 정수('delete_paragraph 가 같이 지운 그림 수'),
      })),
    }, ['ok', 'done']),
    annotations: { title: '문서 고치기', idempotentHint: false },
    // 고칠 것 목록은 본질적으로 배열이다: $ → edits → edits[] → op
    중첩예외: {
      // 실제로 재 보면 4단계다. 짐작으로 적지 않는다.
      최대: 4,
      왜: '고치는 일을 묶어서 받는 것이 이 도구의 뜻이다. 평평하게 펴려면 '
        + '`update_table_cell` `batch_fill_table` `replace_text` `insert_table_row` … '
        + '열한 개로 쪼개야 하고, 그러면 tools/list 가 먼저 컨텍스트를 먹는다. '
        + '한 칸씩 여러 번 부르면 그 사이에 줄이 밀리는 문제도 실제로 있었다.',
    },
    처리: 검사하고<{ doc_id: string; edits: 고침[] }>(고치기스키마, (인자, 방) => {
      const 것 = 문서꺼내기(방, 인자.doc_id);
      if (!것.ok) return 것.결과;
      if (것.it.읽기만) {
        return 못함('읽기만 하려고 연 문서다', 'read_only 없이 다시 열어라.');
      }
      if (인자.edits.length === 0) {
        return 못함('고칠 것이 하나도 없다', 'edits 에 적어도 하나를 적어라.');
      }

      것.it.안저장 = true;   // 오래 안 써도 안 치운다 (저장하면 풀린다)
      const d = 것.it.d;
      d.ID매기기();
      const 낸것: Record<string, unknown>[] = [];

      for (const [i, e] of 인자.edits.entries()) {
        // **던져도 여기서 받는다.** 받지 않으면 바깥 그물(「edit 이 터졌다」)까지 가서 done: 0 이
        // 되는데, 앞 고침은 이미 들어가 있다 — 안내대로 다시 보내면 두 번 들어갔다 (2026-10-07 검토)
        let r: ReturnType<typeof 고침하나>;
        try {
          r = 고침하나(d, e);
        } catch (오류) {
          r = 안됨(
            `${(오류 as Error).message ?? String(오류)}`,
            '값을 고쳐 이 고침부터 다시 해라.',
          );
        }
        if (!r.ok) {
          // **중간에 멈추면 어디까지 됐는지 말한다.** 반쯤 하고 됐다고 하면 안 된다.
          //
          // **앞의 것은 안 물린다(rollback 이 아니다).** 그대로 문서에 남는다.
          // 이걸 말로만 적어 뒀더니 부르는 쪽이 거꾸로 읽고 **다시 넣어 두 번 쓸** 뻔했다.
          // 그래서 답에 수로도 담는다 — 글을 파싱하지 않아도 알 수 있게.
          // 사람이 읽는 말은 1부터 센다 (done·failed_at 은 0부터인 자리값 그대로).
          return 못함(
            `${i + 1}번째 고침(${e.op})에서 멈췄다: ${r.이유}`,
            (i === 0 ? '아무것도 안 들어갔다. ' : `앞의 ${i}개는 **이미 문서에 들어갔다** (안 물린다). `
              + `다시 넣지 말고 ${i + 1}번째부터 이어서 해라. `) + r.어떻게,
            { done: i, failed_at: i, failed_op: e.op, results: 낸것 },
          );
        }
        const 값 = r.value;
        낸것.push(typeof 값 === 'number'
          ? { op: e.op, id: e.id ?? '', changed: 값 }
          : { op: e.op, id: e.id ?? '', changed: 값.수, ...(값.말 !== undefined ? { note: 값.말 } : {}), ...(값.덧 ?? {}) });
        if (구조를바꾸나.has(e.op)) 것.it.구조바꿈 = true;
      }

      const 합 = 낸것.reduce((a, x) => a + (x['changed'] as number), 0);
      // **번호가 두 번 붙나.** 한글이 「1.」을 저절로 붙이는 문단에 「1. 목적」을 쓰면
      // 쪽에는 「1. 1. 목적」이 보인다. 도구는 시킨 대로 했으니 실패는 아니다 — 알린다.
      const 쓴곳 = 낸것.filter((x) => x['op'] === 'set_text' && x['changed'] !== 0);
      const 알림들: string[] = 낸것.filter((x) => x['note']).map((x) => `${x['id'] as string}: ${x['note'] as string}`);
      if (쓴곳.length > 0) {
        const 표지 = d.번호표지들();
        for (const x of 쓴곳) {
          const 말 = 번호겹침(d, 표지, x['id'] as string);
          if (말) { x['note'] = x['note'] ? `${x['note'] as string} / ${말}` : 말; 알림들.push(`${x['id'] as string}: ${말}`); }
        }
      }
      return 잘됨(
        `${인자.edits.length}가지를 고쳐 ${합}곳이 바뀌었다`
        + (알림들.length ? `\n\n**알아 둘 것**\n${알림들.join('\n')}` : ''),
        { ok: true, done: 인자.edits.length, results: 낸것 },
      );
    }),
  },
];

/**
 * 한글이 저절로 붙이는 번호·글머리표를 글에 **또 쓴 줄**이 있나. 있으면 알릴 말.
 *
 * 번호 꼴(「3.」「나)」「(2)」「①」)로 시작하면 숫자가 달라도 겹친 것으로 친다 —
 * 표지가 「3.」인데 「1. 목적」이라 쓰면 「3. 1. 목적」이 된다.
 */
function 번호겹침(d: 문서, 표지: Map<ElementNode, string>, id: string): string | undefined {
  const 찾은것 = d.찾기(id);
  if (!찾은것.ok) return undefined;
  const 문단들 = 찾은것.value.갈래 === '문단'
    ? [찾은것.value.문단]
    : 찾은것.value.갈래 === '셀' && d.칸문단들(id).ok ? (d.칸문단들(id) as { value: 문단[] }).value : [];
  for (const p of 문단들) {
    const 붙는것 = 표지.get(p.el);
    if (!붙는것) continue;
    const 글 = p.글.trimStart();
    // 「가.」「3)」「(2)」「①」 — 문장부호까지 있어야 번호다(「목 적」·「3.1절」은 아니다)
    const 번호꼴로 = /^[(（]?(?:[0-9]{1,3}|[가나다라마바사아자차카타파하]|[ㄱ-ㅎ]|[ivxIVX]{1,4}|[A-Za-z])[.)）](?![0-9])|^[①-⑳㉠-㉭㉮-㉻]/.test(글)
      && /[0-9가-힣ㄱ-ㅎA-Za-z①-⑳㉠-㉻ⅰ-ⅹⅠ-Ⅹ]/.test(붙는것);
    if (글.startsWith(붙는것.trim()) || 번호꼴로) {
      return `이 줄 앞에는 한글이 「${붙는것}」를 저절로 붙인다 — 글이 「${글.slice(0, 12)}」로 시작해 `
        + `쪽에는 「${붙는것} ${글.slice(0, 12)}」로 보인다. 번호를 빼고 다시 set_text 하라.`;
    }
  }
  return undefined;
}

/** #RRGGBB 인가 */
const 색꼴 = /^#[0-9A-Fa-f]{6}$/;

/**
 * compose 블록들의 값을 짜기 **전에** 본다. 틀린 것이 있으면 어디가 왜인지 말, 없으면 undefined.
 *
 *   색        color · background · border_color · shade · header_background (배경은 none 도)
 *   선        cells 의 top·bottom·left·right — 「0.4 mm #2A5DA8」 꼴이나 none
 *   표 칸     cells·merges 의 row·col 이 표 안에 드나
 */
function 조판값검사(블록들: Record<string, unknown>[], 강조색?: string): string | undefined {
  if (강조색 !== undefined && !색꼴.test(강조색)) return `highlight_color 「${강조색}」 는 #RRGGBB 가 아니다`;
  const 색이름 = ['color', 'shade', 'border_color'];
  const 배경이름 = ['background', 'header_background'];
  const 색보기 = (o: Record<string, unknown>, 자리: string): string | undefined => {
    for (const k of 색이름) {
      const v = o[k];
      if (typeof v === 'string' && !색꼴.test(v)) return `${자리}.${k} 「${v}」 는 #RRGGBB 가 아니다 (색 이름은 안 받는다)`;
    }
    for (const k of 배경이름) {
      const v = o[k];
      if (typeof v === 'string' && v !== 'none' && !색꼴.test(v)) return `${자리}.${k} 「${v}」 는 #RRGGBB 나 none 이 아니다`;
    }
    for (const k of ['top', 'bottom', 'left', 'right']) {
      const v = o[k];
      if (typeof v === 'string' && !테두리글맞나(v)) return `${자리}.${k} 「${v}」 는 「0.4 mm #2A5DA8」 꼴이나 none 이 아니다`;
    }
    return undefined;
  };
  for (const [i, b] of 블록들.entries()) {
    const 자리 = `blocks[${i}]`;
    const 탈 = 색보기(b, 자리);
    if (탈) return 탈;
    if (b['kind'] === 'table') {
      const 머리 = Array.isArray(b['headers']) ? 1 : 0;
      const 줄수 = 머리 + (Array.isArray(b['rows']) ? (b['rows'] as unknown[]).length : 0);
      const 칸수 = Math.max(0, ...[b['headers'], ...((b['rows'] as unknown[]) ?? [])]
        .filter(Array.isArray).map((r) => (r as unknown[]).length));
      for (const [j, c] of ((b['cells'] as Record<string, unknown>[] | undefined) ?? []).entries()) {
        const 칸탈 = 색보기(c, `${자리}.cells[${j}]`);
        if (칸탈) return 칸탈;
        const r = c['row'] as number | undefined;
        const k = c['col'] as number | undefined;
        if (r !== undefined && (r < 0 || r >= 줄수)) return `${자리}.cells[${j}].row ${r} 는 표 밖이다 (줄 0~${줄수 - 1}${머리 ? ', 머리 줄이 0' : ''})`;
        if (k !== undefined && (k < 0 || k >= 칸수)) return `${자리}.cells[${j}].col ${k} 는 표 밖이다 (칸 0~${칸수 - 1})`;
      }
    }
    if (Array.isArray(b['items'])) {
      for (const [j, it] of (b['items'] as Record<string, unknown>[]).entries()) {
        if (it && typeof it === 'object') {
          const 탈2 = 색보기(it, `${자리}.items[${j}]`);
          if (탈2) return 탈2;
        }
      }
    }
  }
  return undefined;
}

/** 고침 하나의 꼴 */
interface 고침 {
  op: 'set_text' | 'replace' | 'fill' | 'redact' | 'set_style' | 'insert_row' | 'delete_row'
  | 'delete_paragraph' | 'delete_table' | 'set_page'
  | 'set_link' | 'set_bookmark'
  | 'insert_note' | 'insert_memo' | 'insert_equation'
  | 'set_columns' | 'set_outline' | 'set_master_page'
  | 'insert_col' | 'delete_col' | 'merge_cells' | 'split_cell'
  | 'set_table' | 'split_table' | 'join_tables' | 'insert_image';
  id?: string;
  text?: string;
  find?: string;
  replace?: string;
  limit?: number;
  bold?: boolean; italic?: boolean; underline?: boolean;
  size?: number; color?: string; font?: string; align?: string;
  at?: number; count?: number; force?: boolean;
  strike?: boolean; script?: 'super' | 'sub' | 'none'; emphasis?: string;
  border?: string; background?: string;
  url?: string; name?: string;
  note?: 'footnote' | 'endnote'; level?: number; gap?: number;
  rowspan?: number; colspan?: number;
  rows?: number; cols?: number;
  page_break?: string; repeat_header?: boolean; treat_as_char?: boolean;
  with_id?: string;
  path?: string; width?: number; height?: number;
  down?: boolean;
  landscape?: boolean;
}

/**
 * 고침 하나를 한다. **몇 곳이 바뀌었는지** 돌려준다.
 *
 * 0 을 돌려주는 것과 실패하는 것은 다르다 — 0 은 "찾았는데 이미 그랬다" 이고,
 * 실패는 "못 찾았거나 못 한다" 이다. 둘을 섞으면 조용한 실패가 된다.
 */
function 고침하나(d: 문서, e: 고침): 결과<number | { 수: number; 말?: string; 덧?: Record<string, unknown> }> {
  switch (e.op) {
    case 'set_text': {
      if (!e.id) return 안됨('set_text 에 id 가 없다', 'find 나 get_outline 이 준 ID 를 줘라.');
      if (e.text === undefined) return 안됨('set_text 에 text 가 없다', '넣을 글을 적어라.');
      // **칸이면 칸 전체를 간다.** 칸 안에 문단이 둘일 수 있는데,
      // 첫 문단만 갈고 "1곳이 바뀌었다" 고 말하면 옛 글이 뒤에 남는다.
      const r = e.id.startsWith('cell_') ? d.칸글바꾸기(e.id, e.text) : d.글바꾸기(e.id, e.text);
      if (!r.ok) return r;
      // **잃은 서식은 센 것을 버리지 말고 말한다.** 문서 층은 전부터 셌는데 여기서 버려서,
      // 「통째로 딴 글을 주면 서식이 합쳐진다」는 일을 부르는 쪽이 볼 길이 없었다 (2026-10-07 검토)
      if (r.value.잃은서식 > 0) {
        return 됨({
          수: r.value.바뀐수,
          말: `서식 ${r.value.잃은서식}가지(굵기·색 따위)가 앞 글의 서식으로 합쳐졌다 — 고친 곳이 `
            + '서식이 다른 낱말들에 걸쳤다. 서식을 지키려면 그 낱말을 남기고 둘레만 고치거나, 고친 뒤 set_style 로 다시 걸어라.',
        });
      }
      return 됨(r.value.바뀐수);
    }

    // 개인정보 가리기 (`가리기.ts`) — 주민등록번호·휴대전화·전자우편. 글자 칸 안에서 바꿔 서식을 지킨다.
    case 'redact': {
      const 볼것 = e.id ? 한곳의문단들(d, e.id) : 됨(d.구역들.flatMap((s) => s.모든문단들));
      if (!볼것.ok) return 볼것;
      const 셈 = new Map<string, number>();
      let 바꾼수 = 0;
      let 못함 = 0;
      for (const p of 볼것.value) {
        if (!/\d|@/.test(p.글)) continue;
        for (const x of 가릴것찾기(p.글)) {
          const r = p.어구바꾸기(x.원래, x.가린, Number.MAX_SAFE_INTEGER);
          if (!r.ok) return r;
          if (r.value.바뀐수 > 0) { 바꾼수 += r.value.바뀐수; 셈.set(x.종류, (셈.get(x.종류) ?? 0) + r.value.바뀐수); } else if (r.value.못찾음) 못함++;
        }
      }
      const 말 = [...셈].map(([k, n]) => `${k} ${n}`).join(' · ');
      return 됨({
        수: 바꾼수,
        말: (말 ? `가렸다: ${말}` : '가릴 것이 없었다')
          + (못함 ? `. ${못함}곳은 글자 칸 경계에 걸쳐 못 가렸다 — get_content 로 읽어 set_text 로 가려라` : ''),
        ...(못함 ? { 덧: { not_redacted: 못함 } } : {}),
      });
    }

    // 라벨로 채운다 (`채우기.ts`) — 값 칸의 ID 를 모델이 셈하지 않는다. 넣을 칸이 한 곳으로 정해질 때만 넣는다.
    case 'fill': {
      if (!e.find) return 안됨('fill 에 find 가 없다', '값 칸 옆 칸에 적힌 글(「성명」 「연락처」)을 find 에 줘라.');
      if (e.text === undefined) return 안됨('fill 에 text 가 없다', '넣을 값을 적어라.');
      if (e.id !== undefined && !e.id.startsWith('tbl_')) {
        return 안됨(`fill 의 id 는 표 ID 다 (${e.id})`, '표를 좁히려면 tbl_… 를 주고, 칸을 바로 짚을 것이면 set_text 를 써라.');
      }
      // **누름틀 이름이 맞으면 누름틀에 넣는다** (같은 이름은 다 — 한글에서도 같은 값을 받는 자리다)
      if (!e.down && e.id === undefined && d.누름틀들.some((f) => f.이름 === e.find)) {
        const r = d.누름틀채우기(e.find, e.text);
        if (!r.ok) return r;
        return 됨({ 수: r.value.바뀐수, 덧: { id: r.value.곳[0]! }, 말: `누름틀 '${e.find}' ${r.value.곳.length}곳` });
      }
      // 명부 한 열 — text 의 줄마다 라벨 아래 빈 칸에 차례로. 모자라면 하나도 안 넣는다
      if (e.down) {
        const 값들 = e.text.split('\n');
        const 곳들 = 아래칸들(d, e.find, 칸줄글, 값들.length, e.id);
        if (!곳들.ok) return 곳들;
        let 수 = 0;
        for (const [i, id] of 곳들.value.칸들.entries()) {
          const r = d.칸글바꾸기(id, 값들[i]!);
          if (!r.ok) return r;
          수 += r.value.바뀐수;
        }
        const 칸 = 곳들.value.칸들;
        return 됨({ 수, 덧: { id: 칸[0]! }, 말: `${곳들.value.라벨칸} 아래 ${칸.length}칸 (${칸[0]} ~ ${칸[칸.length - 1]})` });
      }
      const 곳 = 채울칸(d, e.find, 칸줄글, e.id);
      if (!곳.ok) {
        // 라벨 칸이 아예 없으면 **글 가운데** 「라벨 : ____」 를 본다 (표가 아닌 양식, 한 줄에 라벨이 늘어선 칸)
        if (e.id === undefined && 라벨찾기(d, e.find, 칸줄글).맞은.length === 0) {
          const 글속 = 글속빈자리(d, e.find);
          if (글속.ok) {
            const r = 글속.value.p.어구바꾸기(글속.value.찾을, 글속.value.새글(e.text), 1);
            if (!r.ok) return r;
            if (r.value.바뀐수 === 0) {
              return 안됨(
                `'${e.find}' 뒤 빈자리가 글자 칸 경계를 넘는다 (${글속.value.문단ID})`,
                'get_content 로 그 문단을 읽고 빈자리만 값으로 고친 글을 set_text 로 되써라.',
              );
            }
            return 됨({ 수: r.value.바뀐수, 덧: { id: 글속.value.문단ID }, 말: `${글속.value.문단ID} 글 가운데 '${e.find}' 뒤 빈자리` });
          }
          if (!('없음' in 글속)) return 글속;
        }
        return 곳;
      }
      const r = d.칸글바꾸기(곳.value.넣을칸, e.text);
      if (!r.ok) return r;
      // 답의 id 가 **넣은 칸**이다 (부를 때 id 를 안 줬으니 빈 글이 될 자리다) — 같은 말을 두 번 싣지 않는다
      return 됨({ 수: r.value.바뀐수, 덧: { id: 곳.value.넣을칸 }, 말: `${곳.value.라벨칸} 의 ${곳.value.어디}` });
    }

    case 'replace': {
      if (!e.find) return 안됨('replace 에 find 가 없다', '찾을 글을 적어라.');
      if (e.replace === undefined) return 안됨('replace 에 replace 가 없다', '바꿀 글을 적어라.');
      const 한도 = e.limit ?? Number.MAX_SAFE_INTEGER;
      let 바꾼수 = 0;

      // id 를 주면 그 안에서만, 안 주면 문서 전체에서
      const 볼것 = e.id
        ? 한곳의문단들(d, e.id)
        : 됨(d.구역들.flatMap((s) => s.모든문단들));
      if (!볼것.ok) return 볼것;

      // **글자 칸 안에서** 바꾼다 — 문단을 통째로 갈면 런이 합쳐져 서식이 날아간다.
      // 문장 가운데 굵은 낱말이 있는 문서에서 실제로 그랬다.
      let 칸을넘는것 = 0;
      let 찾은수 = 0;
      let 탭줄자리 = 0;
      for (const p of 볼것.value) {
        if (바꾼수 >= 한도) break;
        const r = p.어구바꾸기(e.find, e.replace, 한도 - 바꾼수);
        if (!r.ok) return r;
        바꾼수 += r.value.바뀐수;
        찾은수 += r.value.찾은수;
        if (r.value.못찾음) 칸을넘는것++;
        if (r.value.탭줄자리) 탭줄자리++;
      }
      // 찾았는데 이미 그 글이다 — 실패가 아니라 0 이다 (서식 op 과 같은 잣대)
      if (바꾼수 === 0 && 찾은수 > 0) return 됨(0);
      if (바꾼수 === 0 && 탭줄자리 > 0) {
        return 안됨(
          `'${e.find}' 의 빈칸 자리가 문서에서는 탭이나 줄 나눔이다 (${탭줄자리}곳)`,
          'replace 는 빈칸으로 탭·줄 나눔을 안 바꾼다(빈칸 하나 지우기가 줄 나눔까지 지우면 안 된다). '
          + '그 자리를 \\t(탭)·\\n(줄 나눔)으로 적어 다시 해라 — get_content 가 주는 글에 그대로 나온다.',
        );
      }
      if (바꾼수 === 0) {
        if (칸을넘는것 > 0) {
          // **찾은 척하고 서식을 부수지 않는다.** 무엇을 하면 되는지까지 말한다.
          return 안됨(
            `'${e.find}' 가 ${칸을넘는것}곳에 있지만 **글자 칸 경계를 넘는다** `
            + '(가운데 낱말만 굵은 줄 같은 것)',
            'get_content 로 그 문단을 읽어 그 어구만 고친 글을 set_text 로 되써라 — '
            + 'set_text 는 바뀐 곳만 가서 굵기·색·링크가 남는다.',
          );
        }
        return 안됨(
          `'${e.find}' 를 찾지 못했다`,
          'find 도구로 먼저 있는지 보라. 빈칸 종류는 가리지 않지만 개수와 글자는 같아야 한다.',
        );
      }
      return 됨(바꾼수);
    }

    case 'set_style': {
      if (!e.id) return 안됨('set_style 에 id 가 없다', 'find 나 get_outline 이 준 ID 를 줘라.');
      let 바꾼수 = 0;
      let 줬나 = false;
      // **값을 먼저 본다.** 전에는 size:-3 이 height="-300" 으로, emphasis:'WHATEVER' 가 그대로
      // 들어갔고, color:'red' 는 한가운데서 터져 몇 개가 들어갔는지(done)도 잃었다
      // (2026-09-27 검토에서 잼).
      const 값탈 = 서식값검사(e);
      if (값탈) return 값탈;
      const 글자패치 = {
        ...(e.bold !== undefined ? { 굵게: e.bold } : {}),
        ...(e.italic !== undefined ? { 기울임: e.italic } : {}),
        ...(e.underline !== undefined ? { 밑줄: e.underline ? 'BOTTOM' : 'NONE' } : {}),
        ...(e.strike !== undefined ? { 취소선: e.strike } : {}),
        ...(e.script !== undefined ? { 첨자: e.script } : {}),
        ...(e.emphasis !== undefined ? { 강조점: e.emphasis } : {}),
        ...(e.size !== undefined ? { 크기: pt(e.size) } : {}),
        ...(e.color !== undefined ? { 색: e.color } : {}),
        ...(e.font !== undefined ? { 글꼴: e.font } : {}),
      };
      if (Object.keys(글자패치).length > 0) {
        const r = d.글자서식주기(e.id, 글자패치);
        if (!r.ok) return r;
        바꾼수 += r.value.바뀐수;
        줬나 = true;
      }
      // 문단 테두리·배경 — `hh:paraPr > hh:border/@borderFillIDRef` 다.
      // 없어서 box 블록으로 흉내 내고 있었다.
      if (e.border !== undefined || e.background !== undefined) {
        const { 종류, 굵기, 색 } = 면풀기(e.border ?? 'none');
        const r = d.문단서식주기(e.id, {
          테두리: {
            면: ['all'],
            ...(e.border !== undefined ? { 종류, 굵기, 색 } : {}),
            ...(e.background !== undefined ? { 채움: e.background } : {}),
          },
        });
        if (!r.ok) return r;
        바꾼수 += r.value.바뀐수;
        줬나 = true;
      }
      if (e.align !== undefined) {
        const 맞춘것 = 정렬맞추기(e.align);
        if (!맞춘것) {
          return 안됨(`모르는 정렬: ${e.align}`, 'left · center · right · justify 가운데 하나여야 한다.');
        }
        const r = d.문단서식주기(e.id, { 정렬: 맞춘것 });
        if (!r.ok) return r;
        바꾼수 += r.value.바뀐수;
        줬나 = true;
      }
      if (!줬나) {
        return 안됨(
          '바꿀 서식을 하나도 안 줬다',
          'bold · italic · underline · strike · script · emphasis · size · color · font · '
          + 'align · border · background 가운데 하나는 줘라.',
        );
      }
      return 됨(바꾼수);
    }

    case 'insert_row': {
      if (!e.id) return 안됨('insert_row 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      const r = d.찾기(e.id);
      if (!r.ok) return r;
      if (r.value.갈래 !== '표') {
        return 안됨(`${e.id} 는 표가 아니다 (${r.value.갈래})`, 'tbl_ 로 시작하는 ID 를 줘라.');
      }
      // 표에 source 를 물려준다 — 없으면 복제본이 빈 채로 나온다
      const t = new 표(r.value.표.el, r.value.구역.source);
      const 넣기 = t.줄넣기(e.at ?? t.줄수, e.count ?? 1);
      if (!넣기.ok) return 넣기;
      if (t.탈만.length) {
        return 안됨(
          `줄을 넣었더니 표가 어긋났다: ${t.탈만[0]}`,
          '이건 우리 잘못이다. 되돌리고 다시 열어라.',
        );
      }
      return 됨(넣기.value.넣은수);
    }

    case 'delete_row': {
      if (!e.id) return 안됨('delete_row 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      // **자리를 꼭 받는다.** insert_row 는 안 주면 맨 뒤에 붙이지만,
      // 지우기에서 그런 기본값을 두면 **엉뚱한 줄을 말없이 지운다.**
      if (e.at === undefined) {
        return 안됨(
          'delete_row 에 at 이 없다',
          '몇 번째 줄부터 지울지 꼭 줘라 (0부터). '
          + 'get_content(id: 표ID) 로 줄·칸을 먼저 보라.',
        );
      }
      const r = d.찾기(e.id);
      if (!r.ok) return r;
      if (r.value.갈래 !== '표') {
        return 안됨(`${e.id} 는 표가 아니다 (${r.value.갈래})`, 'tbl_ 로 시작하는 ID 를 줘라.');
      }
      const t = new 표(r.value.표.el, r.value.구역.source);
      const 지우기 = t.줄지우기(e.at, e.count ?? 1, e.force !== true);
      if (!지우기.ok) return 지우기;
      if (t.탈만.length) {
        return 안됨(
          `줄을 지웠더니 표가 어긋났다: ${t.탈만[0]}`,
          '이건 우리 잘못이다. 되돌리고 다시 열어라.',
        );
      }
      return 됨(지우기.value.지운수);
    }

    case 'insert_col': {
      if (!e.id) return 안됨('insert_col 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      const t = 표꺼내기(d, e.id, 'insert_col');
      if (!t.ok) return t;
      const 넣기 = t.value.칸넣기(e.at ?? t.value.칸수, e.count ?? 1);
      if (!넣기.ok) return 넣기;
      const 탈 = 표어긋남(t.value, '칸을 넣었더니');
      if (탈) return 탈;
      return 됨(넣기.value.넣은수);
    }

    case 'delete_col': {
      if (!e.id) return 안됨('delete_col 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      // **자리를 꼭 받는다.** `delete_row` 와 같은 까닭이다 —
      // 기본값을 두면 엉뚱한 칸이 말없이 날아간다.
      if (e.at === undefined) {
        return 안됨(
          'delete_col 에 at 이 없다',
          '몇 번째 칸부터 지울지 꼭 줘라 (0부터). '
          + 'get_content(id: 표ID) 로 줄·칸을 먼저 보라.',
        );
      }
      const t = 표꺼내기(d, e.id, 'delete_col');
      if (!t.ok) return t;
      const 지우기 = t.value.칸지우기(e.at, e.count ?? 1, e.force !== true);
      if (!지우기.ok) return 지우기;
      const 탈 = 표어긋남(t.value, '칸을 지웠더니');
      if (탈) return 탈;
      return 됨(지우기.value.지운수);
    }

    case 'merge_cells': {
      const 자리 = 칸자리(e.id, 'merge_cells');
      if (!자리.ok) return 자리;
      const t = 표꺼내기(d, 자리.value.표아이디, 'merge_cells');
      if (!t.ok) return t;
      const 합 = t.value.합치기(자리.value.row, 자리.value.col, e.rowspan ?? 1, e.colspan ?? 1);
      if (!합.ok) return 합;
      const 탈 = 표어긋남(t.value, '칸을 합쳤더니');
      if (탈) return 탈;
      return 됨(합.value.지운수);
    }

    case 'split_cell': {
      const 자리 = 칸자리(e.id, 'split_cell');
      if (!자리.ok) return 자리;
      const t = 표꺼내기(d, 자리.value.표아이디, 'split_cell');
      if (!t.ok) return t;

      // **한 op 로 둘을 받는다.** 사람 눈에는 「셀 나누기」 하나인데,
      // 합친 것을 도로 푸는 것과 성한 칸에 금을 긋는 것은 서로 다른 일이다.
      // `rows`·`cols` 를 안 주면 합침을 푼다.
      if (e.rows === undefined && e.cols === undefined) {
        const 풀기 = t.value.합침풀기(자리.value.row, 자리.value.col);
        if (!풀기.ok) return 풀기;
        const 탈 = 표어긋남(t.value, '합침을 풀었더니');
        if (탈) return 탈;
        return 됨(풀기.value.세운수);
      }

      const 나누기 = t.value.셀나누기(자리.value.row, 자리.value.col, e.rows ?? 1, e.cols ?? 1);
      if (!나누기.ok) return 나누기;
      const 탈 = 표어긋남(t.value, '셀을 나눴더니');
      if (탈) return 탈;
      return 됨(나누기.value.늘린칸 + 나누기.value.늘린줄);
    }

    case 'split_table': {
      if (!e.id) return 안됨('split_table 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      if (e.at === undefined) {
        return 안됨(
          'split_table 에 at 이 없다',
          '몇 번째 줄부터 떼어낼지 꼭 줘라 (0부터). '
          + 'get_content(id: 표ID) 로 줄을 먼저 보라.',
        );
      }
      const t = 표꺼내기(d, e.id, 'split_table');
      if (!t.ok) return t;

      // **표가 든 문단을 먼저 찾는다.** 떼어낸 표를 놓을 자리가 그 뒤다.
      const 담긴문단 = closestNamed(t.value.el, 'hp:p');
      if (!담긴문단) {
        return 안됨('이 표가 어느 문단에 든 것인지 못 찾았다', '깨진 문서다. 다시 열어라.');
      }

      const 뗀것 = t.value.줄떼어내기(e.at);
      if (!뗀것.ok) return 뗀것;
      // 떼어낸 표는 윗표를 통째로 본뜬 것이라 **캡션과 id 까지 딸려 왔다** — 같은 캡션이
      // 둘, 같은 hp:tbl/@id 가 둘이 됐다 (2026-09-27 검토에서 잼). 캡션은 윗표에만 둔다.
      for (const 캡션 of childrenNamed(뗀것.value.새표, 'hp:caption')) removeNode(캡션);
      setAttr(뗀것.value.새표, 'id', d.새아이디());

      const 새문단 = 뜨기(조각.문단);
      const 런 = 뜨기(조각.표런);
      appendChild(런, 뗀것.value.새표);
      appendChild(새문단, 런);
      insertAfter(담긴문단, 새문단);

      const 탈 = 표어긋남(t.value, '표를 갈랐더니');
      if (탈) return 탈;
      const 아래탈 = 표어긋남(new 표(뗀것.value.새표), '떼어낸 표가');
      if (아래탈) return 아래탈;
      return 됨(뗀것.value.옮긴줄);
    }

    case 'join_tables': {
      if (!e.id || !e.with_id) {
        return 안됨(
          'join_tables 에는 id 와 with_id 가 다 있어야 한다',
          '위 표와 아래 표의 ID(tbl_…)를 둘 다 줘라.',
        );
      }
      const 위 = 표꺼내기(d, e.id, 'join_tables');
      if (!위.ok) return 위;
      const 아래 = 표꺼내기(d, e.with_id, 'join_tables');
      if (!아래.ok) return 아래;

      // **문서 차례를 본다.** 아래 표가 위 표보다 앞에 있으면 붙이고 나서 저장이 막혔다
      // — edit 는 「됐다」고 했는데 물릴 길이 없었다 (2026-09-27 검토에서 잼).
      const 차례 = d.구역들.flatMap((s) => findAll(s.root, 'hp:tbl'));
      if (차례.indexOf(아래.value.el) < 차례.indexOf(위.value.el)) {
        return 안됨(
          `${e.with_id} 가 ${e.id} 보다 문서에서 앞에 있다`,
          'id 에 위 표, with_id 에 그 아래 표를 줘라.',
        );
      }
      // **아래 표의 캡션은 붙이면 사라진다.** 말없이 버리지 않는다.
      if (childrenNamed(아래.value.el, 'hp:caption').length > 0) {
        return 안됨(
          `${e.with_id} 에 캡션이 있다 — 붙이면 그 캡션이 사라진다`,
          '캡션 글을 먼저 옮겨 적거나, 표를 붙이지 말고 두어라.',
        );
      }

      const 아래문단 = closestNamed(아래.value.el, 'hp:p');
      const 붙임 = 위.value.이어붙이기(아래.value);
      if (!붙임.ok) return 붙임;

      // **껍데기가 된 표는 없앤다.** 줄 없는 표는 한글이 안 연다.
      // 그 표만 들어 있던 문단이면 문단째로 걷어낸다 — 다만 **쪽 설정·조종이 든 문단은
      // 남긴다.** 전에는 글·표·그림만 보고 걷어서, 구역의 쪽 설정(hp:secPr)을 진
      // 문단이 사라져 용지 크기가 통째로 없어졌다 (2026-09-27 검토에서 잼).
      removeNode(아래.value.el);
      if (아래문단) {
        const 든것 = 든것보기(아래문단);
        const 조종 = findAll(아래문단, 'hp:ctrl').length + findAll(아래문단, 'hp:secPr').length;
        if (든것.글 === '' && 든것.개체.length === 0 && 조종 === 0) removeNode(아래문단);
      }

      const 탈 = 표어긋남(위.value, '표를 붙였더니');
      if (탈) return 탈;
      return 됨(붙임.value.붙인줄);
    }

    case 'set_table': {
      if (!e.id) return 안됨('set_table 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      const t = 표꺼내기(d, e.id, 'set_table');
      if (!t.ok) return t;
      let 바뀐수 = 0;
      if (e.page_break !== undefined) {
        const 값 = 쪽넘김안이름[e.page_break];
        if (값 === undefined) {
          return 안됨(
            `모르는 page_break: ${e.page_break}`,
            'split(나눔) · cell(셀 단위로 나눔) · none(나누지 않음) 가운데 하나여야 한다.',
          );
        }
        t.value.쪽넘김주기(값);
        바뀐수++;
      }
      if (e.repeat_header !== undefined) {
        t.value.머리행반복주기(e.repeat_header);
        바뀐수++;
      }
      if (e.treat_as_char !== undefined) {
        const r = t.value.글자처럼주기(e.treat_as_char);
        if (!r.ok) return r;
        if (r.value.바뀜) 바뀐수++;
      }
      if (e.page_break === undefined && e.repeat_header === undefined && e.treat_as_char === undefined) {
        return 안됨(
          'set_table 에 바꿀 것이 없다',
          'page_break · repeat_header · treat_as_char 가운데 하나는 줘라.',
        );
      }
      // **나누랬는데 못 나뉘는 짝을 말한다.** 글자처럼 취급하는 표는 쪽 넘김을 무엇으로 줘도
      // 쪽을 못 넘긴다 — 가산점 양식에서 page_break 를 줬는데도 표가 통째로 밀려 잘렸다.
      if (t.value.글자처럼 && t.value.쪽넘김 !== '안나눔' && e.page_break !== undefined) {
        return 됨({
          수: 바뀐수,
          말: '이 표는 글자처럼 취급이 켜져 있어 쪽을 못 넘긴다 — page_break 가 먹으려면 treat_as_char: false 를 같이 줘라.',
        });
      }
      if (!t.value.글자처럼 && t.value.쪽넘김 === '안나눔' && e.treat_as_char === false) {
        return 됨({
          수: 바뀐수,
          말: '글자처럼 취급은 껐지만 쪽 넘김이 none 이라 표가 여전히 안 나뉜다 — page_break: split 을 같이 줘라.',
        });
      }
      return 됨(바뀐수);
    }

    // **넣는 길만 있고 빼는 길이 없었다.** 양식에 안 쓰는 항목이 남아도
    // 지울 수가 없어 문서를 통째로 다시 짜야 했다. 줄·칸에서 겪은 것과 같은 짝 안 맞음이다.
    // 쪽 테두리·배경. `hp:secPr > hp:pageBorderFill` 이고 구역마다 **셋**이 있다
    // (BOTH·EVEN·ODD). 실측 108개가 전부 borderFillIDRef=1 을 가리키니,
    // 만드는 것이 아니라 **가리키는 곳을 바꾸는** 일이다.
    case 'set_page': {
      if (e.border === undefined && e.background === undefined && e.landscape === undefined) {
        return 안됨('set_page 에 border·background·landscape 가 다 없다',
          '셋 가운데 적어도 하나를 줘라.');
      }
      // **가로·세로** — id(문단)를 주면 그 문단이 든 구역만, 안 주면 모든 구역 (`구역.방향주기`)
      if (e.landscape !== undefined) {
        let 구역들 = d.구역들;
        if (e.id !== undefined) {
          const p = d.찾기(e.id);
          if (!p.ok) return p;
          구역들 = [p.value.구역];
        }
        let 수 = 0;
        for (const s of 구역들) {
          const r = s.방향주기(e.landscape);
          if (!r.ok) return r;
          수 += r.value.바뀐수;
        }
        if (e.border === undefined && e.background === undefined) return 됨(수);
      }
      // 「1 mm red」 가 검정 테두리로, 「abc」 가 0.12mm 실선으로 조용히 들어갔다
      const 값탈 = 서식값검사({ ...(e.border !== undefined ? { border: e.border } : {}) });
      if (값탈) return 값탈;
      const 구역들 = d.구역들;
      const 첫구역 = 구역들[0];
      if (첫구역 === undefined) return 안됨('구역이 하나도 없다', '빈 문서라도 구역 하나는 있어야 한다.');

      // 바탕은 **지금 가리키는 것**에서 뜬다 — 맨땅에서 만들면 안 준 면이
      // 규격 기본으로 돌아가 엉뚱한 선이 생긴다.
      const 지금 = 첫구역.쪽테두리들[0];
      const { 종류, 굵기, 색 } = 면풀기(e.border ?? 'none');
      const bf = d.머리.borderFill확보(지금?.번호 ?? '0', {
        면: ['all'],
        ...(e.border !== undefined ? { 종류, 굵기, 색 } : {}),
        ...(e.background !== undefined ? { 채움: e.background } : {}),
      });
      if (!bf.ok) return bf;

      let 바뀐수 = 0;
      for (const s2 of 구역들) {
        const r = s2.쪽테두리주기(bf.value.id);
        if (r.ok) 바뀐수 += r.value.바뀐수;
      }
      // 이미 그랬으면 0 — 실패가 아니다
      return 됨(바뀐수);
    }

    // 하이퍼링크·책갈피. 둘 다 `hp:ctrl` 안에 들어가는데 생김새가 아주 다르다 —
    // 링크는 fieldBegin~fieldEnd **쌍**이고 id 로 짝을 맺는다.
    // 책갈피는 요소 **하나**다 (`자료/실측.md` 31항).
    case 'set_link': {
      if (!e.id) return 안됨('set_link 에 id 가 없다', '링크를 걸 문단 ID(p_…)를 줘라.');
      if (!e.find) {
        return 안됨('set_link 에 find 가 없다',
          '문단의 어느 글에 걸지 적어라 — 문단 전체가 아니라 그 어구에만 걸린다.');
      }
      if (!e.url) return 안됨('set_link 에 url 이 없다', '링크가 갈 곳을 적어라.');
      const r = d.링크걸기(e.id, e.find, e.url);
      if (!r.ok) return r;
      return 됨(r.value.바뀐수);
    }

    case 'set_bookmark': {
      if (!e.id) return 안됨('set_bookmark 에 id 가 없다', '책갈피를 달 문단 ID(p_…)를 줘라.');
      if (!e.name) return 안됨('set_bookmark 에 name 이 없다', '책갈피 이름을 적어라.');
      const r = d.책갈피달기(e.id, e.name);
      if (!r.ok) return r;
      return 됨(1);
    }

    // 각주·미주·메모. 셋 다 **본문에 안 찍히는 글**을 다는 일인데 짜임이 다르다 —
    // 주는 `hp:footNote`/`hp:endNote` 요소고, 메모는 `type="MEMO"` 인 밭이다
    // (`자료/실측.md` 32항).
    case 'insert_note': {
      if (!e.id) return 안됨('insert_note 에 id 가 없다', '주를 달 문단 ID(p_…)를 줘라.');
      if (!e.text) return 안됨('insert_note 에 text 가 없다', '주석 칸에 넣을 글을 적어라.');
      const 갈래 = e.note === 'endnote' ? '미주' : '각주';
      const r = d.주달기(e.id, e.text, 갈래, e.find);
      if (!r.ok) return r;
      return 됨(1);
    }

    case 'insert_memo': {
      if (!e.id) return 안됨('insert_memo 에 id 가 없다', '메모를 달 문단 ID(p_…)를 줘라.');
      if (!e.find) {
        return 안됨('insert_memo 에 find 가 없다',
          '문단의 어느 어구에 달지 적어라 — 메모는 고른 글에 걸린다.');
      }
      if (!e.text) return 안됨('insert_memo 에 text 가 없다', '메모에 적을 글을 줘라.');
      const r = d.메모달기(e.id, e.find, e.text, e.name);
      if (!r.ok) return r;
      return 됨(r.value.바뀐수);
    }

    // 수식. 개체인데 `hp:script` 한 줄이 전부다. 빈칸은 `` 두 개로 쓴다.
    case 'insert_equation': {
      if (!e.id) return 안됨('insert_equation 에 id 가 없다', '수식을 넣을 문단 ID(p_…)를 줘라.');
      if (!e.text) {
        return 안됨('insert_equation 에 text 가 없다',
          "한글 수식 스크립트를 줘라 (예: `{a} over {b}`, `x^2`, `sqrt{2}`).");
      }
      const r = d.수식넣기(e.id, e.text, e.find);
      if (!r.ok) return r;
      return 됨(r.value.바뀐수);
    }

    // 다단. `hp:colPr/@colCount` 다. 실측 60개 가운데 59개가 colCount="1" —
    // 요소는 늘 있으니 **만드는 일이 아니라 세는 값을 바꾸는 일**이다.
    case 'set_columns': {
      if (e.count === undefined) {
        return 안됨('set_columns 에 count 가 없다', '몇 단으로 나눌지 줘라. 1이면 안 나눈다.');
      }
      const r = d.단주기(e.count, e.gap);
      if (!r.ok) return r;
      return 됨(r.value.구역수);
    }

    // 개요 수준. `hh:paraPr > hh:heading/@type` 한 글자가 스위치다.
    case 'set_outline': {
      if (!e.id) return 안됨('set_outline 에 id 가 없다', '개요를 줄 문단 ID(p_…)를 줘라.');
      if (e.level === undefined) {
        return 안됨('set_outline 에 level 이 없다', '1~10 을 주거나, 0 으로 개요를 끈다.');
      }
      const r = d.개요수준주기(e.id, e.level);
      if (!r.ok) return r;
      return 됨(1);
    }

    // 바탕쪽. **`hp:secPr` 안이 아니라 딴 부품**이다 — 규격만 보고 짰다가
    // 한글이 파일을 아예 못 여는 것을 보고서야 알았다 (자료/실측.md 32항).
    case 'set_master_page': {
      if (!e.text) return 안됨('set_master_page 에 text 가 없다', '바탕쪽에 놓을 글을 줘라.');
      const r = d.바탕쪽주기(e.text);
      if (!r.ok) return r;
      return 됨(r.value.구역수);
    }

    case 'delete_paragraph': {
      if (!e.id) return 안됨('delete_paragraph 에 id 가 없다', 'get_outline 이 준 문단 ID(p_…)를 줘라.');
      const r = d.문단지우기(e.id, e.force !== true);
      if (!r.ok) return r;
      if (r.value.지운그림 === 0) return 됨(1);
      return 됨({
        수: 1, 덧: { pictures_removed: r.value.지운그림 },
        말: `그림 ${r.value.지운그림}개도 같이 지웠다${r.value.치운그림 ? ` (안 쓰게 된 그림 파일 ${r.value.치운그림}개도 치웠다)` : ''}`,
      });
    }

    case 'delete_table': {
      if (!e.id) return 안됨('delete_table 에 id 가 없다', 'get_outline 이 준 표 ID(tbl_…)를 줘라.');
      const r = d.표지우기(e.id, e.force !== true);
      if (!r.ok) return r;
      return 됨(1);
    }

    case 'insert_image': {
      if (!e.id) return 안됨('insert_image 에 id 가 없다', '그림을 넣을 셀·문단 ID 를 줘라.');
      if (!e.path) return 안됨('insert_image 에 path 가 없다', '그림 파일 절대 경로를 줘라.');
      const 절대 = 절대경로검사(e.path);
      if (!절대.ok) return 안됨(절대.이유, 절대.어떻게);
      if (!fs.existsSync(e.path)) {
        return 안됨(`${e.path} 파일이 없다`, '경로를 다시 보라.');
      }

      const 담을것 = 그림담을곳(d, e.id);
      if (!담을것.ok) return 담을것;

      let 바이트: Buffer;
      try { 바이트 = fs.readFileSync(e.path); }
      catch (x) { return 안됨(`${e.path} 를 못 읽었다: ${(x as Error).message}`, '읽을 수 있는 파일인지 보라.'); }

      const 들임 = 그림들이기(d.컨테이너, 바이트, path.basename(e.path));
      if (!들임.ok) return 들임;

      // 크기 — 안 주면 그림 크기대로. 하나만 주면 비율을 지킨다.
      const 본디 = { w: 들임.value.너비px * 75, h: 들임.value.높이px * 75 };   // 1px = 0.75pt = 75 HWPUNIT
      let 너비 = e.width !== undefined ? ptToHwp(pt(e.width)) : 본디.w;
      let 높이 = e.height !== undefined ? ptToHwp(pt(e.height)) : 본디.h;
      if (e.width !== undefined && e.height === undefined) 높이 = Math.round(너비 * (본디.h / 본디.w));
      if (e.height !== undefined && e.width === undefined) 너비 = Math.round(높이 * (본디.w / 본디.h));

      const pic = 뜨기(조각.그림);
      크기맞추기(pic, 너비, 높이, 들임.value.항목id);

      const 런 = 뜨기(조각.표런);
      appendChild(런, pic);
      appendChild(담을것.value, 런);
      return 됨(1);
    }

    default:
      return 안됨(
        `모르는 op: ${(e as { op?: string }).op}`,
        'set_text · replace · set_style · insert_row · delete_row · insert_col · delete_col'
        + ' · merge_cells · split_cell · set_table · split_table · join_tables'
        + ' · insert_image 가운데 하나여야 한다.',
      );
  }
}

/**
 * 표 ID 로 `표` 를 꺼낸다.
 *
 * **`source` 를 꼭 물려준다** — 없으면 복제한 줄·칸이 빈 채로 나온다.
 * 줄·칸을 넣는 자리마다 이걸 되풀이하고 있어서 한곳에 모았다.
 */
/**
 * 쪽 경계에서 나누는 방식 — 안 이름과 밖 이름.
 *
 * **한 곳에만 적어 둔다.** set_table 은 밖→안, get_content 는 안→밖 으로 쓰는데
 * 따로 적어 두면 한쪽만 고쳐 놓고 다른 쪽이 딴 말을 하게 된다.
 */
/**
 * **ID 를 밀어내는 고침들.**
 *
 * ID 는 문서를 훑는 차례로 매기고, 표는 문단 **다음에** 매긴다.
 * 그래서 줄을 하나 넣어 문단이 늘면 그 문서의 **표 ID 가 전부** 밀린다.
 * 구역이 여럿이면 뒤 구역의 문단 ID 까지 밀린다.
 *
 * 실측(자료/실측.md 27항): 줄 하나를 넣고 저장했다 다시 열었을 때
 * 대학혁신지원사업 기본계획 표 65개 전부, 업무계획 13개 전부가 달라졌다.
 * 글만 고치는 것(set_text·replace·set_style)은 아무것도 안 밀린다.
 */
const 구조를바꾸나 = new Set([
  'insert_row', 'delete_row', 'insert_col', 'delete_col',
  'merge_cells', 'split_cell', 'split_table', 'join_tables', 'insert_image',
  'delete_paragraph', 'delete_table',
  // 링크는 런을 셋으로 쪼갠다 — 문단 수는 그대로지만 안쪽 짜임이 달라진다.
  // 책갈피도 런을 하나 더 낸다.
  'set_link', 'set_bookmark',
  // 주·메모·수식은 런 안에 요소를 하나 더 낸다. 바탕쪽은 **구역 안에 문단을**
  // 하나 더 내니 문단 ID 가 통째로 밀린다.
  'insert_note', 'insert_memo', 'insert_equation', 'set_columns',
  // 바탕쪽은 **부품을 하나 더 낸다.** 문단 ID 는 안 밀리지만 부품 차례가 달라진다.
  'set_master_page',
]);

export const 쪽넘김밖이름 = { 나눔: 'split', 셀단위: 'cell', 안나눔: 'none' } as const;
export const 쪽넘김안이름: Record<string, '나눔' | '셀단위' | '안나눔'> = {
  split: '나눔', cell: '셀단위', none: '안나눔',
};

function 표꺼내기(d: 문서, id: string, op: string): 결과<표> {
  const r = d.찾기(id);
  if (!r.ok) return r;
  if (r.value.갈래 !== '표') {
    return 안됨(`${id} 는 표가 아니다 (${r.value.갈래})`,
      `${op} 에는 tbl_ 로 시작하는 ID 를 줘라.`);
  }
  return 됨(new 표(r.value.표.el, r.value.구역.source));
}

/** 칸 ID(`cell_…`) 를 줄·칸 자리로 푼다 */
function 칸자리(id: string | undefined, op: string):
결과<{ 표아이디: string; row: number; col: number }> {
  if (!id) {
    return 안됨(`${op} 에 id 가 없다`,
      '가리킬 칸 ID(cell_…)를 줘라. 합친 칸은 **왼쪽 위**를 가리킨다.');
  }
  const 자리 = 셀아이디풀기(id);
  if (!자리) {
    return 안됨(`${id} 는 칸 ID 가 아니다`,
      'cell_표ID_줄_칸 꼴이어야 한다. get_content(id: 표ID) 가 준 값을 그대로 써라.');
  }
  return 됨(자리);
}

/**
 * 고친 뒤 표가 어긋났나 본다. 어긋났으면 **우리 잘못**이라고 말한다.
 *
 * 격자가 무너진 표를 저장하면 한글이 못 연다. 여기서 잡아 되돌리게 한다.
 */
/** 강조점 종류 (OWPML symMark). 모르는 이름은 한글이 어떻게 읽을지 몰라 거절한다 */
const 강조점들 = ['NONE', 'DOT_ABOVE', 'RING_ABOVE', 'TILDE', 'CARON', 'SIDE', 'COLON',
  'GRAVE_ACCENT', 'ACUTE_ACCENT', 'CIRCUMFLEX', 'MACRON', 'HOOK_ABOVE', 'DOT_BELOW'];

/** 테두리 글 — `none` 이거나 `0.4 mm #2A5DA8` 꼴 (색은 빼도 된다) */
export function 테두리글맞나(v: string): boolean {
  return /^\s*(none|\d+(\.\d+)?\s*mm(\s+#?[0-9a-fA-F]{6})?)\s*$/i.test(v);
}

function 서식값검사(e: { size?: number; color?: string; emphasis?: string; border?: string }): 결과<number> | undefined {
  if (e.size !== undefined && !(e.size > 0 && e.size <= 4096)) {
    return 안됨(`글자 크기는 0 보다 크고 4096 pt 이하여야 한다: ${e.size}`, '보통 본문은 10~15 pt 다.');
  }
  if (e.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(e.color)) {
    return 안됨(`색은 #RRGGBB 꼴이어야 한다: ${e.color}`, '예: 빨강은 #FF0000.');
  }
  if (e.emphasis !== undefined && !강조점들.includes(e.emphasis.toUpperCase())) {
    return 안됨(`모르는 강조점: ${e.emphasis}`, `${강조점들.join(' · ')} 가운데 하나다.`);
  }
  if (e.border !== undefined && !테두리글맞나(e.border)) {
    return 안됨(`테두리 꼴이 틀렸다: ${e.border}`, '"0.4 mm #2A5DA8" 처럼 굵기(mm)와 색(#RRGGBB)을 준다. 지우려면 "none".');
  }
  return undefined;
}

function 표어긋남(t: 표, 무엇: string): 결과<number> | undefined {
  if (t.탈만.length === 0) return undefined;
  return 안됨(
    `${무엇} 표가 어긋났다: ${t.탈만[0]}`,
    '이건 우리 잘못이다. 되돌리고 다시 열어라.',
  );
}

/**
 * 그림을 담을 문단을 고른다.
 *
 * 셀을 주면 **그 안 첫 문단**에, 문단을 주면 그 문단에 넣는다.
 * 표를 주면 거절한다 — 표 어디에 넣을지 모르기 때문이다.
 */
function 그림담을곳(d: 문서, id: string): 결과<ElementNode> {
  const r = d.찾기(id);
  if (!r.ok) return r;
  if (r.value.갈래 === '문단') return 됨(r.value.문단.el);
  if (r.value.갈래 === '셀') {
    const p = childrenNamed(r.value.셀.subList, 'hp:p')[0];
    if (!p) return 안됨(`${id} 셀 안에 문단이 없다`, '깨진 셀이다.');
    return 됨(p);
  }
  return 안됨(
    `${id} 는 표다 — 표 어디에 넣을지 모른다`,
    '셀 ID(cell_…)를 줘라. find 가 셀 ID 를 준다.',
  );
}

/** id 가 가리키는 곳의 문단들 (표면 그 안의 셀 문단 다) */
function 한곳의문단들(d: 문서, id: string): 결과<문단[]> {
  const r = d.찾기(id);
  if (!r.ok) return r;
  if (r.value.갈래 === '문단') return 됨([r.value.문단]);
  if (r.value.갈래 === '셀') {
    return 됨(findAll(r.value.셀.subList, 'hp:p').map((p) => new 문단(p, r.value.구역.source)));
  }
  return 됨(findAll(r.value.표.el, 'hp:p').map((p) => new 문단(p, r.value.구역.source)));
}

// ── 거들기 ─────────────────────────────────────────────────────────────────

function 미리보기(글: string, 폭 = 60): string {
  const 한줄 = 글.replace(/\s+/g, ' ').trim();
  return 한줄.length > 폭 ? `${한줄.slice(0, 폭)}…` : 한줄;
}

/**
 * 칸(또는 문단) 안 글을 이어 붙인다.
 *
 * 전에는 글자 칸의 **첫 자식 하나의 날 글**만 읽었다. 그래서 줄 나눔이 든 칸은
 * 「담당자<hp:lineBreak/>2. 교육부」가 「담당자」에서 끊겼고, `&` 는 `&amp;` 로 나왔다.
 * 글자 칸은 `글자칸읽기` 로만 읽는다 (실측 35항). 그리고 **런 단위로** 읽는다 —
 * 덧말·글자 겹침도 글이라, 글자 칸만 모으면 덧말 단 낱말이 빠진다 (`런글읽기`).
 */
function 셀글(el: unknown): string {
  if (!el) return '';
  return findAll(el as never, 'hp:run').map((r) => 런글읽기(r)).join('');
}

/**
 * `find` 가 견줄 때 쓰는 꼴 — **빈칸 종류를 가리지 않는다.**
 *
 * 한글 문서는 전각 빈칸·묶음 빈칸·탭·줄 나눔을 섞어 쓴다(표본 46편에 400개 남짓).
 * 모델은 보통 빈칸으로 친다. 「교육 · 연구」를 쳤는데 문서가 전각 빈칸이라 못 찾으면
 * 「띄어쓰기까지 똑같아야 한다」는 말만 듣고 헤맨다.
 */
function 견줄꼴(글: string): string {
  // 빈칸 **종류**만 맞춘다 — 빈칸 하나는 빈칸·탭·줄 나눔 하나에 걸린다(칸 안 「담당자⏎2.」를
  // 「담당자 2.」로 친다). **개수는 안 뭉갠다** — 뭉개면 「(지 면)」이 「(지  면)」에 걸리고,
  // 같은 잣대를 쓰던 replace 가 모든 빈칸 덩이를 갈아 버렸다 (2026-10-07 검토)
  return 글.replace(/[\s\u00a0\u2000-\u200a\u202f\u3000]/g, ' ');
}

function 들었나(글: string, 찾을것: string): boolean {
  return 견줄꼴(글).includes(견줄꼴(찾을것));
}

/**
 * 칸 글을 **문단마다 줄을 갈라서** 준다.
 *
 * `셀글` 은 다 이어 붙인다 — 미리보기에는 그게 맞다.
 * 그런데 **값으로 줄 때 이어 붙이면 "첫 줄 글둘째 줄 글" 이 된다.**
 * 두 줄인 줄도 모르고, 그대로 다시 넣으면 한 줄이 된다.
 */
function 칸줄글(el: unknown): string {
  if (!el) return '';
  // **칸의 제 문단만** — get_content(칸) 과 같은 꼴이어야 읽은 글을 그대로 되쓸 수 있다.
  // 깊이 훑으면 안쪽 표의 글이 줄로 섞여, 되쓸 때 줄 수가 안 맞는다.
  const 목록 = firstChildNamed(el as ElementNode, 'hp:subList');
  if (!목록) return '';
  return childrenNamed(목록, 'hp:p')
    .map((p) => childrenNamed(p, 'hp:run').map((r) => 런글읽기(r)).join(''))
    .join('\n');
}

/**
 * **표기 검토에 넘길 조각·표를 문서에서 모은다** (`get_content` 의 `review`).
 *
 * Draftsmith 는 뼈대(`get_outline`)를 받아 조각마다 `get_content` 를 불렀다 — 0번 구역만, 그리고 뼈대가 잘리면 뒤를 못 봤다.
 * 여기서는 문서 모델을 바로 훑어 **모든 구역**을 다 본다.
 *
 *     문단     본문·글상자 안 문단 (각주·메모는 뺀다, 표가 든 문단은 표로 본다) — 차례대로, 자동 번호와 함께
 *     칸       표 칸(안에 든 표까지)의 제 문단 글. 항목 기호·차례는 안 본다 (칸마다 따로 번호를 매기는 일이 흔하다)
 *     표       합계 검산용 — 덮인 자리는 covered_by 로
 */
function 표기검토모으기(d: 문서): { 조각들: 검토조각[]; 표들: 검토표[] } {
  const 조각들: 검토조각[] = [];
  const 칸조각: 검토조각[] = [];
  const 표들: 검토표[] = [];
  const 표지 = d.번호표지들();
  let 표차례 = 0;
  for (const s of d.구역들) {
    for (const p of s.모든문단들) {
      if (곁글인가(p.el) || closestNamed(p.el, 'hp:tc')) continue;
      const 표든 = childrenNamed(p.el, 'hp:run').some((r) => childrenNamed(r, 'hp:tbl').length > 0);
      if (표든 || !p.글.trim()) continue;   // 빈 문단은 볼 것이 없다 (Draftsmith 도 건너뛰었다)
      const 번호 = 표지.get(p.el);
      조각들.push({
        id: d.이름표.아이디(p.el), 어디: closestNamed(p.el, 'hp:drawText') ? '글상자' : '본문',
        종류: 'paragraph', text: p.글, ...(번호 ? { numbering: 번호 } : {}),
      });
    }
    for (const 표el of s.표들) {
      if (closestNamed(표el, 'hp:footNote') || closestNamed(표el, 'hp:endNote')) continue;
      표차례 += 1;
      const t = new 표(표el);
      const 표ID = d.이름표.아이디(표el);
      const 이름 = `${표차례}번째 표`;
      const cells: 검토표['cells'] = [];
      for (let y = 0; y < t.줄수; y++) {
        for (let x = 0; x < t.칸수; x++) {
          const id = d.셀아이디(표ID, y, x);
          const 시작 = t.시작셀(y, x);
          if (!시작) {
            const a = t.셀(y, x)?.자리;
            cells.push({ id, text: '', row: y, col: x, ...(a ? { covered_by: d.셀아이디(표ID, a.row, a.col) } : {}) });
            continue;
          }
          const 글 = 칸줄글(시작.el);
          cells.push({ id, text: 글, row: y, col: x });
          if (글.trim()) 칸조각.push({ id, 어디: `${이름} ${y + 1}행 ${x + 1}열`, 종류: 'cell', text: 글 });
        }
      }
      표들.push({ 어디: 이름, rows: t.줄수, cols: t.칸수, cells });
    }
  }
  return { 조각들: [...조각들, ...칸조각], 표들 };
}

// ── 한글로 내보내기 (save_document 의 format: hwp·pdf·png) ─────────────────────

type 내보낼형식 = 'hwp' | 'pdf' | 'png';

/**
 * 연 문서를 HWPX 바이트로 구워 **숨은 한글에 임시 사본으로** 열게 하고, HWP·PDF·쪽 그림으로 받는다.
 * `.hwp` 를 열 때와 같은 길(`한글로바꾸기`) — 임시 폴더, ASCII 이름, 제가 띄운 한글만 닫기.
 * 세션이 한글 COM 을 그때그때 짜서 드라이브 파일을 그 자리에서 열면 보안 창이 떴다 (2026-11-20). 그 일을 이것이 맡는다.
 *
 * 내보내기다: 연 문서의 저장 자리(`경로`)·저장 표시는 안 바꾼다. 읽기만 연 문서에서도 낸다.
 */
async function 한글로내보내기(
  it: { d: 문서; 안저장?: boolean },
  인자: { path?: string; overwrite?: boolean; format: 내보낼형식; hangul_wait?: boolean },
): Promise<도구결과> {
  const 형식 = 인자.format;
  if (!인자.path) {
    return 못함(`format: "${형식}" 는 path 가 있어야 한다`, `낼 곳을 절대 경로로 줘라 (끝은 .${형식}).`);
  }
  const 낼곳 = 인자.path;
  const 절대 = 절대경로검사(낼곳);
  if (!절대.ok) return 못함(절대.이유, 절대.어떻게);
  const 이름탈 = 파일이름검사(낼곳);
  if (이름탈) return 못함(이름탈.이유, 이름탈.어떻게);
  if (path.extname(낼곳).toLowerCase() !== `.${형식}`) {
    return 못함(`${path.basename(낼곳)} 은 .${형식} 가 아니다`, `format: "${형식}" 이면 이름 끝을 .${형식} 로 줘라.`);
  }
  const 폴더 = path.dirname(낼곳);
  if (!fs.existsSync(폴더)) return 못함(`${폴더} 폴더가 없다`, '있는 폴더를 주거나 폴더를 먼저 만들어라.');
  if (!한글있나()) {
    return 못함(
      `이 PC 에는 한글(자동화 개체)이 없어 ${형식.toUpperCase()} 로 못 낸다`,
      'HWPX(format 없이)로 저장해서 한글이 깔린 PC 에서 열어 내라. 미리보기만이면 render_html 을 써라.',
    );
  }
  // png 는 쪽마다 x-1.png, x-2.png … 쪽 수를 모르니 이름이 겹칠 만한 것이 있으면 먼저 막는다
  const 바탕 = 낼곳.slice(0, -4);
  const 쪽이름 = (n: number) => `${바탕}-${n}.png`;
  if (!인자.overwrite) {
    const 겹침 = 형식 === 'png'
      ? fs.readdirSync(폴더).filter((f) => {
        const 앞 = `${path.basename(바탕)}-`.toLowerCase();
        const 이름 = f.toLowerCase();
        return 이름.startsWith(앞) && /^\d+\.png$/.test(이름.slice(앞.length));
      })
      : (fs.existsSync(낼곳) ? [path.basename(낼곳)] : []);
    if (겹침.length) {
      return 못함(`이미 있다: ${겹침.slice(0, 5).join(', ')}`, '덮어쓰려면 overwrite: true 를 같이 주거나, 다른 path 를 적어라.');
    }
  }

  const 탈 = it.d.검사();
  if (탈.length) {
    return 못함(`이대로는 한글이 못 읽는다 (${탈.length}건)`, `고칠 것:\n${탈.map((t) => `  - ${t}`).join('\n')}`);
  }
  let 바이트: Buffer;
  try {
    바이트 = it.d.저장();
  } catch (e) {
    return 못함(`내보내기 전 굽기를 막았다: ${(e as Error).message.split('\n')[0]}`, '위 문제를 고치고 다시 하라.');
  }

  const r = await 한글로바꾸기(
    { 바이트, 확장자: '.hwpx' }, 형식.toUpperCase() as 'HWP' | 'PDF' | 'PNG', undefined, undefined, 인자.hangul_wait === true,
  );
  if (!r.ok) {
    return 못함(
      `한글로 ${형식.toUpperCase()} 를 못 냈다: ${r.이유}`,
      r.보안창
        ? (인자.hangul_wait ? '사용자에게 창의 「허용」을 누르게 하거나, HWPX 로 저장해 사용자가 한글에서 직접 내게 하라. 창 단추는 이 도구가 누르지 않는다.' : 보안창어떻게)
        : 'HWPX 로 저장해 한글에서 직접 내도 된다. 미리보기만이면 render_html 을 써라.',
      r.보안창 ? { security_dialog: true } : undefined,
    );
  }

  const 낸것 = 형식 === 'png' ? r.파일들.map((_, i) => 쪽이름(i + 1)) : [낼곳];
  try {
    for (const [i, f] of 낸것.entries()) {
      const 임시 = path.join(폴더, `.${path.basename(f)}.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(임시, r.파일들[i]!);
      fs.renameSync(임시, f);
    }
  } catch (e) {
    const 말 = 파일오류말(e, '쓰');
    return 못함(말.이유, 말.어떻게);
  }
  const 합 = r.파일들.reduce((n, b) => n + b.length, 0);
  const 알림 = 형식 === 'png' ? 쪽그림크기살피기(r.파일들, it.d) : [];
  return 잘됨(
    `${형식 === 'png' ? `쪽 그림 ${낸것.length}장 (${path.basename(낸것[0]!)} …)` : path.basename(낼곳)} 로 냈다 — 한글로 (${r.초.toFixed(1)}초`
    + `${r.쪽수 !== undefined ? `, ${r.쪽수}쪽` : ''}, ${합.toLocaleString()}바이트)`
    + (알림.length ? `\n\n${알림.join('\n')}` : '')
    + (it.안저장 ? '\n\n내보내기만 했다. **HWPX 는 아직 저장하지 않았다** — 고친 것을 남기려면 format 없이 save_document 를 부르라.' : ''),
    {
      ok: true, path: 낸것[0]!, bytes: 합, format: 형식,
      ...(형식 === 'png' ? { files: 낸것 } : {}),
      ...(r.쪽수 !== undefined ? { pages: r.쪽수 } : {}),
      ...(알림.length ? { notes: 알림 } : {}),
    },
  );
}

/**
 * **쪽 그림 크기가 쪽 크기와 맞나.** 2026-11-26 실측에서 빈 칸만 든 표 문서의 쪽 그림이 388×18 화소로 나왔다
 * (다른 것은 100dpi A4 827×1169). 우리 BMP→PNG 는 BMP 머리의 크기를 그대로 쓰므로 한글이 낸 그림 크기로 보이나,
 * 까닭은 아직 모른다. **조용히 넘기지 않고 알린다** — 「쪽 그림을 냈다」 만 믿고 쓰면 빈 띠 그림을 붙이게 된다.
 * 가로·세로가 바뀐 것(가로 쪽)과 ±2% 는 맞다고 본다.
 */
export function 쪽그림크기살피기(그림들: Buffer[], d: 문서, dpi = 100): string[] {
  const 크기 = d.구역들[0]?.용지크기;
  if (!크기) return [];
  const w = Math.round((크기.너비 / 7200) * dpi);
  const h = Math.round((크기.높이 / 7200) * dpi);
  const 가깝나 = (a: number, b: number) => Math.abs(a - b) <= Math.max(3, b * 0.02);
  const 알림: string[] = [];
  그림들.forEach((b, i) => {
    if (b.length < 24) return;
    const pw = b.readUInt32BE(16);
    const ph = b.readUInt32BE(20);
    if ((가깝나(pw, w) && 가깝나(ph, h)) || (가깝나(pw, h) && 가깝나(ph, w))) return;
    알림.push(`${i + 1}쪽 그림이 ${pw}×${ph} 화소다 — 쪽 크기(${dpi}dpi ${w}×${h})와 다르다. 한글이 낸 그림 크기다 (까닭 모름). 쓰기 전에 열어 보라`);
  });
  return 알림;
}
