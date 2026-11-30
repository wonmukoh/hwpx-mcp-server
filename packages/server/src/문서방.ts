/**
 * 열린 문서를 보관한다.
 *
 * ## 왜 이게 있어야 하나
 *
 * 이번 MCP 규격에는 **프로토콜 수준의 세션이 없다.**
 * 그러니 "지금 다루는 문서" 같은 숨은 상태를 두면 안 된다 —
 * 클라이언트가 다시 붙거나 병렬로 부르면 엉뚱한 문서를 고친다.
 *
 * 그래서 **손잡이(doc_id)를 명시적으로** 주고받는다.
 * 도구를 부를 때마다 어느 문서인지 말해야 한다.
 *
 * ## 손잡이는 불투명하다
 *
 * `doc_1` `doc_2` 로 매기면 모델이 "다음은 doc_3 이겠지" 하고 셈을 한다.
 * 그래서 섞은 값을 쓴다. 더하고 빼는 것이 아니다.
 *
 * ## 오래된 것은 닫는다
 *
 * 안 닫고 두면 메모리가 는다. 한 시간 안 쓴 것은 치운다.
 * 치운 손잡이로 부르면 **"다시 여세요" 까지 말한다** — 그냥 "없다" 만 하면
 * 모델이 무엇을 해야 할지 모른다.
 */

import type { 문서 } from '@hwpx/doc';

export interface 열린문서 {
  id: string;
  d: 문서;
  /** 어디서 왔나. 새로 만든 것이면 undefined */
  경로?: string;
  /** 읽기만 하려고 열었나 */
  읽기만: boolean;
  /**
   * 이 문서를 연 뒤 **구조**를 고쳤나 (줄·칸 넣기·지우기, 표 가르기·붙이기).
   *
   * ID 는 문서를 훑는 차례로 매긴다. 구조가 바뀌면 그 차례가 달라져서
   * **저장하고 다시 열면 ID 가 딴 것이 된다.** 연 채로는 그대로다.
   * 저장할 때 이 표시를 보고 「ID 를 다시 받아라」 고 알린다.
   */
  구조바꿈?: boolean;
  /**
   * 연(또는 마지막으로 저장한) 때 그 파일의 크기·고친 때. 저장할 때 견줘 **밖에서 바뀌었으면**
   * 덮지 않는다 — 한글에서 고쳤거나 같은 파일을 다른 손잡이로 저장한 것이다.
   */
  파일표?: string;
  /** 고치고 아직 저장 안 했나 — 오래 안 써도 이것은 안 치운다 */
  안저장?: boolean;
  연때: number;
  마지막으로쓴때: number;
}

/** 한 시간 안 쓰면 닫는다 — **고치고 저장 안 한 것은 빼고** */
export const 수명밀리초 = 60 * 60 * 1000;

/**
 * 한꺼번에 열어 둘 수 있는 문서 수. 한 편에 수십 MB 를 먹는다 — 460KB 표본 60편에 1GB
 * (2026-10-07 검토). 넘으면 새로 열지 않고 닫으라고 말한다.
 */
export const 최대열린수 = 40;

const 자리 = 36 ** 6;
const 섞는수 = 1_010_101_01;   // 36^6 과 서로소
// 0 부터 시작하면 첫 손잡이가 `doc_000000` 이 되어 번호처럼 보인다
const 밀기 = 104_729;

/**
 * 웹 판의 방 꾸밈. 웹은 **로그인이 없어** 손잡이 자체가 열쇠다(2026-11-29 사용자 「로그인 없이 시작」).
 *
 *   - `손잡이만들기`: 추측할 수 없는 긴 값을 쓴다. 차례로 매기면 남의 문서 손잡이를 셈해 낼 수 있다.
 *   - `숨김`: 못 찾았을 때 **다른 열린 손잡이를 늘어놓지 않는다.** 한 인스턴스가 여러 사람의 요청을 받는다.
 */
export interface 방꾸밈 {
  손잡이만들기?: () => string;
  숨김?: boolean;
  /**
   * 방이 **기억 칸일 뿐**이다 — 문서는 저장소에 있다. 오래 안 쓴 것(10분)과 넘친 것(오래된 차례)은
   * 고치고 저장 안 했어도 치운다. 다음 요청이 저장소에서 되살린다.
   */
  기억만?: boolean;
}

/** 웹 판: 기억에 둘 문서 수와 시간 — 넘으면 저장소에서 다시 읽는다 */
export const 기억칸수 = 24;
export const 기억밀리초 = 10 * 60 * 1000;

export class 문서방 {
  private readonly 방 = new Map<string, 열린문서>();
  private 다음번호 = 0;

  constructor(private readonly 지금 = () => Date.now(), private readonly 꾸밈: 방꾸밈 = {}) {}

  /**
   * 웹 판: 저장소에서 되살린 문서를 **앞 요청의 손잡이 그대로** 들여놓는다. 이미 있으면 갈아 끼운다.
   */
  되들이기(id: string, d: 문서, 덧: Omit<열린문서, 'id' | 'd' | '마지막으로쓴때'>): 열린문서 {
    this.방.delete(id);
    this.오래된것치우기();
    const it: 열린문서 = { ...덧, id, d, 마지막으로쓴때: this.지금() };
    this.방.set(id, it);
    return it;
  }

  /** 기억에서만 뺀다 (웹 판: 저장소에 없어진 손잡이) */
  잊기(id: string): void {
    this.방.delete(id);
  }

  /** 열린 문서 수 */
  get 개수(): number {
    this.오래된것치우기();
    return this.방.size;
  }

  /** 문서를 들여놓고 손잡이를 준다 */
  들이기(d: 문서, 어디서?: { 경로?: string; 읽기만?: boolean }): string {
    this.오래된것치우기();
    const 때 = this.지금();
    let id: string;
    do {
      id = this.꾸밈.손잡이만들기?.()
        ?? `doc_${(((this.다음번호++ + 밀기) * 섞는수) % 자리).toString(36).padStart(6, '0')}`;
    } while (this.방.has(id));

    this.방.set(id, {
      id,
      d,
      ...(어디서?.경로 !== undefined ? { 경로: 어디서.경로 } : {}),
      읽기만: 어디서?.읽기만 ?? false,
      연때: 때,
      마지막으로쓴때: 때,
    });
    return id;
  }

  /** 손잡이로 꺼낸다. 없으면 undefined */
  꺼내기(id: string): 열린문서 | undefined {
    this.오래된것치우기();
    const it = this.방.get(id);
    if (!it) return undefined;
    it.마지막으로쓴때 = this.지금();
    return it;
  }

  /** 못 찾았을 때 뭐라고 할지 — **다음에 무엇을 할지까지** 말한다 */
  못찾음말(id: string): { 이유: string; 어떻게: string } {
    if (this.꾸밈.숨김) {
      return {
        이유: `${id} 라는 문서가 없다`,
        어떻게: '손잡이를 그대로 옮겼는지 보라. 닫았거나 하루가 지나 지워졌으면 start_upload 로 파일을 다시 올려 '
          + 'open_document 하거나 create_document 로 새로 만든다.',
      };
    }
    const 열린것 = [...this.방.keys()];
    return {
      이유: `${id} 라는 문서가 없다`,
      어떻게: 열린것.length
        ? `지금 열려 있는 것: ${열린것.join(', ')}. 이 가운데 하나를 쓰거나 open_document 로 다시 열어라.`
        : '열려 있는 문서가 하나도 없다. open_document 나 create_document 를 먼저 불러라.'
        + ' (손잡이는 한 시간 안 쓰면 닫힌다 — 고치고 저장 안 한 것은 안 닫는다)',
    };
  }

  닫기(id: string): boolean {
    return this.방.delete(id);
  }

  /** 열린 것들 (사람이 볼 꼴로) */
  목록(): { doc_id: string; path?: string; read_only: boolean; opened_ago_sec: number }[] {
    this.오래된것치우기();
    const 때 = this.지금();
    return [...this.방.values()].map((it) => ({
      doc_id: it.id,
      ...(it.경로 !== undefined ? { path: it.경로 } : {}),
      read_only: it.읽기만,
      opened_ago_sec: Math.round((때 - it.연때) / 1000),
    }));
  }

  /** 전부 닫는다 (시험과 끝낼 때) */
  비우기(): void {
    this.방.clear();
  }

  /** 두 경로가 같은 파일인가 — 윈도우는 대소문자와 `/`·`\` 를 안 가린다 */
  같은자리(가: string, 나: string): boolean {
    const 꼴 = (p: string) => p.replace(/\//g, '\\').toLowerCase();
    return 꼴(가) === 꼴(나);
  }

  /** 같은 파일을 연 다른 손잡이들 */
  같은파일(경로: string, 빼고?: string): string[] {
    return [...this.방.values()]
      .filter((it) => it.id !== 빼고 && it.경로 !== undefined && this.같은자리(it.경로, 경로))
      .map((it) => it.id);
  }

  /**
   * 오래 안 쓴 것을 치운다. **고치고 저장 안 한 것은 안 치운다** — 점심 먹고 돌아오면 고친 것이
   * 말없이 사라져 있었다 (2026-10-07 검토). 그런 것은 닫을 때까지 둔다.
   */
  private 오래된것치우기(): void {
    const 때 = this.지금();
    if (this.꾸밈.기억만) {
      for (const [id, it] of this.방) if (때 - it.마지막으로쓴때 > 기억밀리초) this.방.delete(id);
      const 차례 = [...this.방.values()].sort((a, b) => a.마지막으로쓴때 - b.마지막으로쓴때);
      while (차례.length >= 기억칸수) this.방.delete(차례.shift()!.id);
      return;
    }
    for (const [id, it] of this.방) {
      if (때 - it.마지막으로쓴때 > 수명밀리초 && !it.안저장) this.방.delete(id);
    }
  }
}
