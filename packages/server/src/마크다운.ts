/**
 * **마크다운 → compose 블록** (`compose` 의 `markdown`, 0.16.0). kordoc 의 `generate`(마크다운 → HWPX)에서 본 생각이다.
 *
 *     # 제목            첫 것은 title, 그 뒤는 heading (크기 16)
 *     ## · ###          heading (14 · 12)
 *     - · * · +         outline (들여쓴 칸 2개마다 한 단계 아래, 최대 3단계)
 *     1. · 가.          body (번호 그대로, 첫 줄 안 들여씀)
 *     | a | b |         table (둘째 줄이 |---| 면 첫 줄은 머리)
 *     > 글              body
 *     빈 줄             문단 나눔. 붙은 줄은 한 문단으로 잇는다
 *
 * 글 안: `**굵게**` 는 그대로(compose 가 푼다), `*기울임*`·`_…_`·`` `코드` `` 는 표시만 걷는다,
 * `[글](주소)` 는 「글(주소)」, 그림 `![..](..)` 은 빼고 알린다.
 */
import type { 블록 } from '@hwpx/compose';

function 안글(s: string): string {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1($2)')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1$2')
    .replace(/(^|\W)_([^_\s][^_]*?)_(?=\W|$)/g, '$1$2')
    .trim();
}

const 표줄 = (s: string) => /^\s*\|.*\|\s*$/.test(s);
const 가름줄 = (s: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(s);
const 칸들 = (s: string) => s.trim().replace(/^\||\|$/g, '').split('|').map((c) => 안글(c));

export function 마크다운블록(md: string): { 블록들: 블록[]; 알림: string[] } {
  const 줄들 = md.replace(/\r\n?/g, '\n').split('\n');
  const 블록들: 블록[] = [];
  const 알림: string[] = [];
  let 제목있음 = false;
  let 그림 = 0;
  let 문단: string[] = [];
  let 목록: { level: number; text: string }[] = [];
  const 문단끝 = () => {
    const 글 = 안글(문단.join(' '));
    if (글) 블록들.push({ kind: 'body', text: 글 } as 블록);   // 그림만 있던 줄은 비어 남는다 — 빼다
    문단 = [];
  };
  const 목록끝 = () => {
    if (목록.length) 블록들.push({ kind: 'outline', items: 목록 } as 블록);
    목록 = [];
  };
  for (let i = 0; i < 줄들.length; i++) {
    const 줄 = 줄들[i]!;
    그림 += (줄.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
    if (!줄.trim()) { 문단끝(); 목록끝(); continue; }
    const 머리 = /^(#{1,6})\s+(.*)$/.exec(줄);
    if (머리) {
      문단끝(); 목록끝();
      const n = 머리[1]!.length;
      if (n === 1 && !제목있음) { 블록들.push({ kind: 'title', text: 안글(머리[2]!) } as 블록); 제목있음 = true; } else {
        블록들.push({ kind: 'heading', text: 안글(머리[2]!), size: n <= 1 ? 16 : n === 2 ? 14 : 12 } as 블록);
      }
      continue;
    }
    if (표줄(줄)) {
      문단끝(); 목록끝();
      const 표: string[] = [];
      while (i < 줄들.length && 표줄(줄들[i]!)) 표.push(줄들[i++]!);
      i--;
      const 머리있음 = 표.length > 1 && 가름줄(표[1]!);
      const 몸 = (머리있음 ? 표.slice(2) : 표).filter((x) => !가름줄(x)).map(칸들);
      const 폭 = Math.max(...[머리있음 ? 칸들(표[0]!).length : 0, ...몸.map((r) => r.length)]);
      const 맞춤 = (r: string[]) => [...r, ...Array(Math.max(0, 폭 - r.length)).fill('')].slice(0, 폭);
      블록들.push({
        kind: 'table',
        ...(머리있음 ? { headers: 맞춤(칸들(표[0]!)) } : {}),
        rows: (몸.length ? 몸 : [Array(폭).fill('')]).map(맞춤),
      } as 블록);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(줄)) { 문단끝(); 목록끝(); continue; }
    const 글머리 = /^(\s*)[-*+]\s+(.*)$/.exec(줄);
    if (글머리) {
      문단끝();
      const 단 = Math.min(3, Math.floor(글머리[1]!.replace(/\t/g, '  ').length / 2) + 1);
      목록.push({ level: 단, text: 안글(글머리[2]!) });
      continue;
    }
    if (/^\s*(\d{1,3}|[가-하])[.)]\s+/.test(줄)) {
      문단끝(); 목록끝();
      블록들.push({ kind: 'body', text: 안글(줄), indent: false } as 블록);
      continue;
    }
    목록끝();
    문단.push(줄.replace(/^\s*>\s?/, ''));
  }
  문단끝(); 목록끝();
  if (그림) 알림.push(`마크다운 그림 ${그림}개는 뺐다 — insert_image 로 넣어라`);
  return { 블록들, 알림 };
}
