/**
 * **기본 제공량을 다 쓰면 웹 판을 쉰다** (2026-11-29 사용자 「기본제공량 떨어지면 로컬 사용하는걸로 하자」).
 *
 * Vercel Pro 는 달마다 사용 크레딧 $20 을 준다. 크레딧이 떨어지면 그때부터 쓴 만큼 카드로 나간다.
 * 그래서 남은 크레딧이 `문턱` 아래면 웹 판을 닫고, 도구를 부르면 **로컬 판(hwpx, stdio)** 을 쓰라고 답한다.
 *
 * - 남은 크레딧은 Vercel API `GET /v1/invoices/pre-commitment-usage` 의 `creditLedgers[].remaining` 이다
 *   (`vercel billing usage` 가 읽는 곳. 2026-11-29 `vercel api` 로 꼴을 봤다).
 * - 부를 열쇠는 `VERCEL_BILLING_TOKEN`(사용자가 만들어 프로젝트 환경 변수에 넣는다)과 `VERCEL_TEAM_ID`.
 *   **열쇠가 없으면 안 닫는다** — 무엇을 근거로 닫을지 모른다. 상태 페이지(`/status`)가 「확인 못 함」으로 알린다.
 * - 15분마다 한 번만 묻는다. 인스턴스 기억에 두고, 묻다 실패하면 앞 값을 쓴다(없으면 안 닫는다).
 * - Vercel 팀 예산의 「멈춤」은 **팀의 모든 프로젝트**를 멈춘다(사용자의 다른 사이트까지). 그래서 그것을 쓰지 않고 여기서 닫는다.
 * - 다음 결제 기간에 크레딧이 다시 차면 저절로 다시 연다.
 */

export interface 크레딧상태 {
  /** 확인했나. false 면 열쇠가 없거나 아직 한 번도 못 물었다 */
  확인: boolean;
  남은?: number;
  전체?: number;
  기간끝?: string;
  /** 쉬는 중인가 */
  닫힘: boolean;
  때: number;
  까닭?: string;
}

/** 남은 크레딧이 이 아래면 닫는다 (달러). 한 번 묻는 사이(15분)에 쓰는 양보다 넉넉히 */
export const 문턱 = 1;
export const 묻는사이밀리초 = 15 * 60 * 1000;

export interface 크레딧길 {
  열쇠?: string;
  팀?: string;
  /** 시험에서 바꾼다 */
  가져오기?: typeof fetch;
  지금?: () => number;
}

let 기억: 크레딧상태 | undefined;

export function 크레딧기억비우기(): void { 기억 = undefined; }

export async function 크레딧보기(길: 크레딧길): Promise<크레딧상태> {
  const 지금 = 길.지금?.() ?? Date.now();
  if (!길.열쇠 || !길.팀) return { 확인: false, 닫힘: false, 때: 지금, 까닭: '열쇠(VERCEL_BILLING_TOKEN·VERCEL_TEAM_ID)가 없다' };
  if (기억 && 지금 - 기억.때 < 묻는사이밀리초) return 기억;
  try {
    const r = await (길.가져오기 ?? fetch)(`https://api.vercel.com/v1/invoices/pre-commitment-usage?teamId=${encodeURIComponent(길.팀)}`, {
      headers: { authorization: `Bearer ${길.열쇠}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`Vercel 이 ${r.status} 로 답했다`);
    const j = (await r.json()) as { creditLedgers?: { currency?: string; total?: number; remaining?: number; periodEnd?: string }[] };
    const 장부 = (j.creditLedgers ?? []).find((x) => x.currency === 'USD') ?? j.creditLedgers?.[0];
    if (!장부 || typeof 장부.remaining !== 'number') throw new Error('creditLedgers 에 remaining 이 없다');
    기억 = {
      확인: true, 남은: 장부.remaining, 닫힘: 장부.remaining < 문턱, 때: 지금,
      ...(typeof 장부.total === 'number' ? { 전체: 장부.total } : {}),
      ...(장부.periodEnd ? { 기간끝: 장부.periodEnd } : {}),
    };
    return 기억;
  } catch (e) {
    const 까닭 = e instanceof Error ? e.message : String(e);
    // 묻다 실패하면 앞 값을 그대로 (때는 갱신해 15분 뒤 다시 묻는다). 앞 값이 없으면 안 닫는다
    기억 = 기억 ? { ...기억, 때: 지금, 까닭 } : { 확인: false, 닫힘: false, 때: 지금, 까닭 };
    return 기억;
  }
}

/** 닫혀 있어도 부를 수 있는 도구 — 고치던 문서를 받아 가고 닫을 수 있게 */
export const 닫혀도되는도구 = new Set(['save_document', 'close_document']);

export function 쉬는말(s: 크레딧상태): { 이유: string; 어떻게: string } {
  const 언제 = s.기간끝 ? new Date(s.기간끝) : undefined;
  const 날 = 언제 ? `${언제.getFullYear()}. ${언제.getMonth() + 1}. ${언제.getDate()}.` : '다음 결제일';
  return {
    이유: `문서누리 웹 판은 이번 달 기본 제공량을 다 써서 ${날}까지 쉰다`,
    // 목록 심사: 사용자가 안 부른 다른 도구를 쓰라고 시키지 않는다 — 사실만 알린다
    어떻게: '이미 열어 둔 문서는 save_document 로 받아 갈 수 있다. '
      + 'PC 에 설치하는 로컬 판(hwpx MCP)은 같은 기능을 이 서버 없이 한다.',
  };
}
