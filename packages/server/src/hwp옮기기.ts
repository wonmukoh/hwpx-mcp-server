/**
 * **한글 없이 읽은 HWP(`HWP읽기`)를 새 HWPX 문서로 옮긴다.** compose 블록으로 짜서 조판에 맡긴다.
 *
 * 옮기는 것: 문단 글·정렬·여백·내어쓰기·줄 간격(백분율), 글자 크기, 기울임·밑줄(문단 전체가 같을 때),
 * 굵은 조각(`**`), 표(칸 합침·너비·칸 안 글·칸 선·칸 면 색·칸 가로 정렬), 머리말·꼬리말 글,
 * 각주·미주 글(끝에 모아서), 쪽 여백.
 * 그림(PNG·JPG·GIF·BMP, 본문 자리)도 옮긴다 (0.16.0).
 * 안 옮기는 것: WMF·EMF 그림, 표 칸 안 그림, 도형 모양, 수식, 글꼴, 글자 색, 칸 안 여백·줄 높이, 개요 번호, 용지 크기·방향.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { 문서 } from '@hwpx/doc';
import { 조판, type 블록 } from '@hwpx/compose';
import { 표날글, type 읽은HWP, type HWP요소, type HWP문단, type HWP표, type HWP런, type HWP선 } from '@hwpx/container';

/** compose 꾸밈 표시(`**` `[[ ]]`)로 안 풀리게 — 글자 그대로 */
const 그대로 = (s: string) => s.replace(/[\\*[\]]/g, (c) => `\\${c}`);

/** 가장 많이 쓴 값 (글자 수로 잰다) */
function 많은것<T>(런들: HWP런[], 뽑기: (r: HWP런) => T): T | undefined {
  const 셈 = new Map<T, number>();
  for (const r of 런들) {
    const v = 뽑기(r);
    셈.set(v, (셈.get(v) ?? 0) + Math.max(1, r.글.length));
  }
  let 최고: T | undefined, n = -1;
  for (const [v, c] of 셈) if (c > n) { 최고 = v; n = c; }
  return 최고;
}

/** 런들을 compose 글로 — 굵은 조각을 `**` 로 감싼다 */
function 런글(런들: HWP런[]): string {
  return 런들.map((r) => {
    const 글 = 그대로(r.글);
    if (!r.굵게 || !글.trim()) return 글;
    // 줄바꿈을 넘는 ** 는 compose 가 못 푼다 — 줄마다, 앞뒤 빈칸은 밖으로 빼서 감싼다
    return 글.split('\n').map((줄) => {
      const m = /^(\s*)(.*?)(\s*)$/s.exec(줄)!;
      return m[2] ? `${m[1]}**${m[2]}**${m[3]}` : 줄;
    }).join('\n');
  }).join('');
}

const 반올림 = (v: number) => Math.round(v * 10) / 10;

/**
 * 문단 → body 블록. body 는 위 여백 10pt·첫 줄 공백 둘을 기본으로 넣으므로 다 끈다.
 * 여백 값은 HWPUNIT 이라 100 으로 나누면 pt 다.
 */
function 문단블록(p: HWP문단): 블록 {
  const 글있는 = p.런들.filter((r) => r.글.length > 0);
  const 볼것 = 글있는.length ? 글있는 : p.런들;
  const 크기 = 많은것(볼것, (r) => r.크기) ?? 10;
  const 다기울 = 글있는.length > 0 && 글있는.every((r) => r.기울임);
  const 다밑줄 = 글있는.length > 0 && 글있는.every((r) => r.밑줄);
  const 여 = p.여백;
  return {
    kind: 'body',
    text: 런글(p.런들),
    indent: false,
    size: 크기,
    ...(p.정렬 ? { align: p.정렬 } : {}),
    space_before: 여 ? 반올림(Math.max(0, 여.위) / 100) : 0,
    space_after: 여 ? 반올림(Math.max(0, 여.아래) / 100) : 0,
    ...(여 && 여.왼 ? { indent_left: 반올림(여.왼 / 100) } : {}),
    ...(여 && 여.들여 ? { hanging: 반올림(여.들여 / 100) } : {}),
    ...(여?.줄간격 ? { line_spacing: 여.줄간격 } : {}),
    ...(다기울 ? { italic: true } : {}),
    ...(다밑줄 ? { underline: true } : {}),
  } as 블록;
}

const 선글 = (s: HWP선) => (s.없음 ? 'none' : `${s.굵기mm} mm ${s.색}`);

/** 칸 안 요소들을 한 칸 글로 — 문단은 줄로, 칸 안 표는 평평하게 */
function 칸글(요소들: HWP요소[]): string {
  return 요소들.map((e) => (e.종류 === '문단'
    ? 런글(e.런들)
    : 그대로(표날글(e)))).join('\n');
}

function 표블록(t: HWP표): 블록 | undefined {
  if (t.줄수 === 0 || t.칸수 === 0) return undefined;
  const 줄들: string[][] = Array.from({ length: t.줄수 }, () => Array.from({ length: t.칸수 }, () => ''));
  const merges: { row: number; col: number; rowspan?: number; colspan?: number }[] = [];
  const 너비: (number | undefined)[] = Array.from({ length: t.칸수 }, () => undefined);
  const 크기들: HWP런[] = [];
  const cells: Record<string, unknown>[] = [];
  for (const k of t.칸들) {
    if (k.줄 >= t.줄수 || k.칸 >= t.칸수) continue;
    줄들[k.줄]![k.칸] = 칸글(k.요소들);
    // 칸 꾸밈 — 선·면·가로 정렬 (첫 문단의 정렬을 칸 정렬로 본다)
    const 첫문단 = k.요소들.find((e): e is HWP문단 => e.종류 === '문단');
    const 정렬 = 첫문단?.정렬 === 'center' || 첫문단?.정렬 === 'right' ? 첫문단.정렬 : undefined;
    const 꾸밈: Record<string, unknown> = {
      ...(k.테두리 ? {
        left: 선글(k.테두리.선들[0]), right: 선글(k.테두리.선들[1]),
        top: 선글(k.테두리.선들[2]), bottom: 선글(k.테두리.선들[3]),
        ...(k.테두리.배경 ? { background: k.테두리.배경 } : {}),
      } : {}),
      ...(정렬 ? { align: 정렬 } : {}),
    };
    if (Object.keys(꾸밈).length) cells.push({ row: k.줄, col: k.칸, ...꾸밈 });
    if (k.줄합 > 1 || k.칸합 > 1) {
      merges.push({
        row: k.줄, col: k.칸,
        ...(k.줄합 > 1 ? { rowspan: Math.min(k.줄합, t.줄수 - k.줄) } : {}),
        ...(k.칸합 > 1 ? { colspan: Math.min(k.칸합, t.칸수 - k.칸) } : {}),
      });
    }
    if (k.칸합 === 1 && k.너비 > 0 && 너비[k.칸] === undefined) 너비[k.칸] = k.너비 / 100;
    for (const e of k.요소들) if (e.종류 === '문단') 크기들.push(...e.런들.filter((r) => r.글));
  }
  // 늘 합쳐져 있던 열은 남은 너비를 나눈다
  const 아는합 = 너비.reduce<number>((a, w) => a + (w ?? 0), 0);
  const 모름 = 너비.filter((w) => w === undefined).length;
  const 전체 = t.칸들.filter((k) => k.줄 === 0).reduce((a, k) => a + k.너비 / 100, 0);
  const 나눌것 = 모름 > 0 ? Math.max(10, (전체 - 아는합) / 모름) : 0;
  const widths = 너비.map((w) => Math.max(5, Math.round((w ?? 나눌것) * 10) / 10));
  const 칸크기 = 많은것(크기들, (r) => r.크기) ?? 10;
  // **줄 전체가 빈 칸뿐인 줄(띠·색 막대)만** 그 높이에 들게 글자를 줄인다 — compose 로는 줄 높이를 못 준다.
  // 글이 있는 줄의 빈 칸까지 줄이면 한글이 그 줄을 낮게 잡아 글이 겹쳤다 (2026-11-13 s5 표본, 한글 2024 로 봄).
  // 칸 안 여백(cell_padding)을 원본대로 좁혀도 똑같이 겹쳐서 안 옮긴다.
  for (let r = 0; r < t.줄수; r++) {
    const 그줄 = t.칸들.filter((k) => k.줄 === r);
    if (!그줄.length || 그줄.some((k) => (줄들[k.줄]?.[k.칸] ?? '').trim() !== '' || k.줄합 > 1)) continue;
    for (const k of 그줄) {
      const 높이pt = (k.높이 - k.안여백[2] - k.안여백[3]) / 100;
      const 맞는크기 = Math.floor(높이pt / 1.6);
      if (높이pt > 0 && 맞는크기 < 칸크기) {
        const 있던 = cells.find((c) => c.row === k.줄 && c.col === k.칸);
        if (있던) 있던.size = Math.max(1, 맞는크기);
        else cells.push({ row: k.줄, col: k.칸, size: Math.max(1, 맞는크기) });
      }
    }
  }
  return {
    kind: 'table',
    rows: 줄들,
    ...(merges.length ? { merges } : {}),
    ...(cells.length ? { cells } : {}),
    ...(widths.every((w) => w > 0) ? { widths } : {}),
    cell_size: 칸크기,
    repeat_header: false,
  } as 블록;
}

export interface 옮긴것 {
  d: 문서;
  /** 사람이 읽을 알림 — 무엇을 빠뜨렸나 */
  알림: string[];
}

/** 읽은 HWP 를 새 문서로. 조판이 거절하면 그 까닭을 던진다 */
export function HWP를문서로(h: 읽은HWP, 소금: string): 옮긴것 {
  const 블록들: 블록[] = [];
  let 그림자리: string | undefined;
  let 그림수 = 0;
  /** 그림 문단(0.16.0) → image 블록. compose 가 경로로 받으므로 임시 폴더에 쓴다 */
  const 그림블록 = (p: HWP문단): 블록 => {
    const g = p.그림!;
    그림자리 ??= fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-mcp-hwpimg-'));
    const 곳 = path.join(그림자리, `${++그림수}.${g.확장자 === 'jpeg' ? 'jpg' : g.확장자}`);
    fs.writeFileSync(곳, g.바이트);
    const 폭 = g.너비 > 0 ? Math.min(480, Math.round(g.너비 / 100)) : 0;
    return { kind: 'image', path: 곳, ...(폭 > 0 ? { width: 폭 } : {}), ...(p.정렬 ? { align: p.정렬 === 'justify' ? 'left' : p.정렬 } : {}) } as 블록;
  };
  h.구역들.forEach((s, i) => {
    if (i > 0) 블록들.push({ kind: 'section_break' } as 블록);
    for (const e of s.요소들) {
      const b = e.종류 === '문단' ? (e.그림 ? 그림블록(e) : 문단블록(e)) : 표블록(e);
      if (b) 블록들.push(b);
    }
  });
  h.주석들.forEach((글, i) => {
    블록들.push({ kind: 'text', text: 그대로(`[주 ${i + 1}] ${글}`), size: 9 } as 블록);
  });

  const 쪽 = h.구역들[0]?.쪽;
  const pt = (v: number) => Math.round(v / 10) / 10;
  const d = 문서.새로();
  d.ID매기기(소금);
  const r = 조판(d, 블록들, {
    ...(쪽 ? {
      page: {
        margin_left: pt(쪽.왼), margin_right: pt(쪽.오른), margin_top: pt(쪽.위), margin_bottom: pt(쪽.아래),
        margin_header: pt(쪽.머리), margin_footer: pt(쪽.꼬리),
      },
    } : {}),
    ...(h.머리말들.length ? { header_text: h.머리말들[0]! } : {}),
    ...(h.꼬리말들.length ? { footer_text: h.꼬리말들[0]! } : {}),
  });
  if (!r.ok) throw new Error(`${r.이유} — ${r.어떻게}`);

  const 알림: string[] = [];
  const 빠진 = Object.entries(h.빠진것).map(([k, n]) => `${k} ${n}개`);
  if (빠진.length) 알림.push(`못 옮긴 것: ${빠진.join(', ')}`);
  if (그림수) 알림.push(`그림 ${그림수}개를 옮겼다 (표 칸 안 그림은 아직 안 옮긴다)`);
  if (h.주석들.length) 알림.push(`각주·미주 ${h.주석들.length}개는 문서 끝에 [주 n] 으로 모았다`);
  if (h.머리말들.length > 1 || h.꼬리말들.length > 1) 알림.push('머리말·꼬리말은 첫 것만 옮겼다');
  if (쪽 && (Math.abs(쪽.너비 - 59528) > 200 || Math.abs(쪽.높이 - 84188) > 200 || 쪽.가로)) {
    알림.push(`용지가 A4 세로가 아니다 (${pt(쪽.너비)}×${pt(쪽.높이)}pt${쪽.가로 ? ', 가로' : ''}) — A4 세로로 옮겼다`);
  }
  알림.push('글꼴·글자 색·개요 번호(1. 가. 따위 자동 번호)는 안 옮겼다. 한글이 깔린 PC 에서 convert: "hangul" 로 열면 그대로 옮긴다');
  return { d, 알림 };
}
