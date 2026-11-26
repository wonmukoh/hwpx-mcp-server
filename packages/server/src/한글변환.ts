/**
 * **한글이 깔린 PC 에서는 한글에게 `.hwp` → `.hwpx` 를 시킨다.** 그림·도형·글꼴까지 그대로 옮긴다.
 *
 * 서버의 다른 기능은 한글 없이 돈다. 이것만 한글을 쓴다 — 없으면 `HWP읽기` (한글 없이 글·표만) 로 간다.
 *
 * 2026-11-06 의 사고(`자료/실측.md` 40항)를 되풀이하지 않으려고 `검증/한글지키기.mjs` 와 같은 길을 쓴다:
 *
 *   - 숨은 한글을 **새로** 띄운다. 사용자가 켜 둔 한글은 쓰지도 닫지도 않는다.
 *   - 띄우기 전후를 견줘 **제가 띄운 PID 만** 적는다 (부모가 svchost 인 새 Hwp).
 *   - 끝나면, 시간 제한에 걸리면, 실패하면 — 그 PID 가 남았을 때만 닫는다.
 *   - 원본은 임시 폴더에 **베껴서** 연다. 한글이 원본 옆에 무엇을 쓰거나 잠그지 않게.
 *
 * 2026-11-13 실측 (한글 2024, 이 PC): 드라이브의 .hwp 6편(1~34쪽)을 4~6초에 바꿨다. 보안 승인 창은
 * 안 떴다 (`RegisterModule` 은 False 였다 — 승인 모듈이 안 깔려 있어도 `forceopen` 으로 열린다).
 */
import { spawn, execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BMP를PNG로 } from './쪽그림.js';

let 있나기억: boolean | undefined;

/** 이 PC 에 한글 자동화(HWPFrame.HwpObject)가 등록돼 있나. 한 번 보고 기억한다 */
export function 한글있나(): boolean {
  if (있나기억 !== undefined) return 있나기억;
  if (process.platform !== 'win32' || process.env.HWPX_MCP_NO_HANGUL === '1') return (있나기억 = false);
  try {
    execFileSync('reg', ['query', 'HKCR\\HWPFrame.HwpObject\\CLSID'], { stdio: 'ignore', windowsHide: true, timeout: 10_000 });
    있나기억 = true;
  } catch { 있나기억 = false; }
  return 있나기억;
}

/** 시험에서 「한글이 없는 PC」 를 흉내 낼 때 */
export function 한글있나잊기(): void { 있나기억 = undefined; }

// `-Command` 로 넘긴다 — 큰따옴표 없이, ASCII 만 (실측 16항: 스크립트 인코딩이 틀리면 한글이 「못 연다」 한다)
/** 한글이 내는 형식 — SaveAs 형식 이름. PNG 는 SaveAs 가 아니라 쪽마다 CreatePageImage(BMP)다 */
export type 한글형식 = 'HWPX' | 'HWP' | 'PDF' | 'PNG';

const 스크립트 = [
  "$ErrorActionPreference = 'Stop'",
  '$before = @(Get-Process Hwp -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })',
  '$hwp = New-Object -ComObject HWPFrame.HwpObject',
  "Get-CimInstance Win32_Process -Filter 'Name=''Hwp.exe''' | Where-Object { ($before -notcontains $_.ProcessId) -and ((Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue).ProcessName -eq 'svchost') } | ForEach-Object { Add-Content -LiteralPath $env:HWPX_HWP_PIDFILE -Value $_.ProcessId -Encoding Ascii }",
  'try { $hwp.XHwpWindows.Item(0).Visible = $false } catch {}',
  'try { $hwp.SetMessageBoxMode(0x20000) | Out-Null } catch {}',
  "try { $hwp.RegisterModule('FilePathCheckDLL','FilePathCheckerModule') | Out-Null } catch {}",
  "$ok = $hwp.Open($env:HWPX_IN, '', 'forceopen:true')",
  "if (-not $ok) { 'OPENFAIL'; try { $hwp.Clear(1) | Out-Null } catch {}; $hwp.Quit(); exit 3 }",
  '$pages = $hwp.PageCount',
  "if ($env:HWPX_FMT -eq 'PNG') {",
  "  $saved = $true",
  "  for ($i = 0; $i -lt $pages; $i++) { $r = $hwp.CreatePageImage((Join-Path $env:HWPX_OUTDIR ('p' + ($i + 1) + '.bmp')), $i, [int]$env:HWPX_DPI, 24, 'bmp'); if (-not $r) { $saved = $false } }",
  "} else { $saved = $hwp.SaveAs($env:HWPX_OUT, $env:HWPX_FMT, '') }",
  "'DONE saved=' + $saved + ' pages=' + $pages",
  'try { $hwp.Clear(1) | Out-Null } catch {}',
  '$hwp.Quit()',
].join('\n');

const 잠깐 = (ms: number) => new Promise((r) => setTimeout(r, ms));

function 살았나(pid: number): boolean {
  try {
    const 말 = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 });
    return /hwp\.exe/i.test(말);
  } catch { return false; }
}

export type 한글변환결과 =
  | { ok: true; 바이트: Buffer; 쪽수: number | undefined; 초: number }
  | { ok: false; 이유: string };

export type 한글내보낸결과 =
  | { ok: true; 파일들: Buffer[]; 쪽수: number | undefined; 초: number }
  | { ok: false; 이유: string };

/**
 * `.hwp`(또는 한글이 여는 다른 형식) 파일을 한글로 열어 HWPX 바이트로 돌려준다.
 * 원본은 건드리지 않는다. 실패하면 이유를 준다 (던지지 않는다).
 */
export async function 한글로HWPX(원본: string, 제한ms = 60_000): Promise<한글변환결과> {
  const r = await 한글로바꾸기({ 경로: 원본, 확장자: path.extname(원본) || '.hwp' }, 'HWPX', 제한ms);
  return r.ok ? { ok: true, 바이트: r.파일들[0]!, 쪽수: r.쪽수, 초: r.초 } : r;
}

/**
 * 한글로 열어 다른 형식으로 낸다. 입력은 파일 경로나 바이트. **언제나 임시 폴더에 ASCII 이름으로 베껴서 연다** —
 * 드라이브 같은 자리의 파일을 그 자리에서 열면 한글이 「파일에 접근하려는 시도」 보안 창을 띄웠다
 * (2026-11-20, `자료/실측.md` 42항). PNG 는 쪽마다 한 장이고 차례대로 돌려준다.
 */
export async function 한글로바꾸기(
  입력: { 경로?: string; 바이트?: Buffer; 확장자: string },
  형식: 한글형식,
  제한ms = 60_000,
  dpi = 100,
): Promise<한글내보낸결과> {
  if (!한글있나()) return { ok: false, 이유: '이 PC 에 한글(자동화 개체)이 없다' };
  const 시작 = Date.now();
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-mcp-hwp-'));
  // 이름은 ASCII 로 — 한글 경로에서 한글이 멈춘 일이 있다
  const 넣을것 = path.join(자리, `in${입력.확장자.startsWith('.') ? 입력.확장자 : `.${입력.확장자}`}`);
  const 낼것 = path.join(자리, `out.${형식 === 'PNG' ? 'png' : 형식.toLowerCase()}`);
  const 쪽자리 = path.join(자리, 'pages');
  const pid파일 = path.join(자리, 'hwp.pid');
  fs.writeFileSync(pid파일, '');
  try {
    if (입력.바이트) fs.writeFileSync(넣을것, 입력.바이트);
    else if (입력.경로) fs.copyFileSync(입력.경로, 넣을것);
    else return { ok: false, 이유: '열 것이 없다' };
    if (형식 === 'PNG') fs.mkdirSync(쪽자리);
    const 말 = await new Promise<{ 코드: number | null; 나온말: string; 시간넘음: boolean }>((풀기) => {
      const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 스크립트], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env, HWPX_IN: 넣을것, HWPX_OUT: 낼것, HWPX_OUTDIR: 쪽자리, HWPX_FMT: 형식,
          HWPX_DPI: String(Math.round(dpi)), HWPX_HWP_PIDFILE: pid파일,
        },
      });
      let 나온말 = '';
      p.stdout.on('data', (d) => { 나온말 += d; });
      p.stderr.on('data', (d) => { 나온말 += d; });
      let 시간넘음 = false;
      const t = setTimeout(() => { 시간넘음 = true; p.kill(); }, 제한ms);
      p.on('close', (코드) => { clearTimeout(t); 풀기({ 코드, 나온말, 시간넘음 }); });
      p.on('error', (e) => { clearTimeout(t); 풀기({ 코드: -1, 나온말: String(e), 시간넘음: false }); });
    });
    if (말.시간넘음) return { ok: false, 이유: `한글이 ${Math.round(제한ms / 1000)}초 안에 못 끝냈다 (보안 승인 창이나 오류 창에 걸렸을 수 있다)` };
    if (/OPENFAIL/.test(말.나온말)) return { ok: false, 이유: '한글이 이 파일을 못 열었다' };
    const 쪽 = /pages=(\d+)/.exec(말.나온말);
    const 쪽수 = 쪽 ? Number(쪽[1]) : undefined;
    if (!/DONE saved=True/i.test(말.나온말)) {
      return { ok: false, 이유: `한글이 ${형식} 로 내지 못했다: ${말.나온말.trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 200) || `종료 코드 ${말.코드}`}` };
    }
    let 파일들: Buffer[];
    if (형식 === 'PNG') {
      파일들 = [];
      for (let i = 1; i <= (쪽수 ?? 0); i++) {
        const f = path.join(쪽자리, `p${i}.bmp`);
        if (!fs.existsSync(f)) return { ok: false, 이유: `한글이 ${i}쪽 그림을 안 만들었다` };
        파일들.push(BMP를PNG로(fs.readFileSync(f)));
      }
      if (!파일들.length) return { ok: false, 이유: '한글이 쪽 그림을 하나도 안 만들었다' };
    } else {
      if (!fs.existsSync(낼것)) return { ok: false, 이유: `한글이 ${형식} 파일을 안 만들었다` };
      파일들 = [fs.readFileSync(낼것)];
    }
    return { ok: true, 파일들, 쪽수, 초: (Date.now() - 시작) / 1000 };
  } catch (e) {
    return { ok: false, 이유: `한글로 바꾸다 오류: ${(e as Error).message.split('\n')[0]}` };
  } finally {
    // 제가 띄운 한글만 — Quit 이 늦게 끝나는 것을 조금 기다려 주고, 그래도 있으면 닫는다
    const 들 = fs.existsSync(pid파일)
      ? fs.readFileSync(pid파일, 'ascii').split(/\r?\n/).filter((x) => /^\d+$/.test(x)).map(Number)
      : [];
    for (const id of 들) {
      for (let i = 0; i < 10 && 살았나(id); i++) await 잠깐(500);
      if (살았나(id)) {
        try { execFileSync('taskkill', ['/PID', String(id), '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10_000 }); } catch { /* 이미 닫혔다 */ }
      }
    }
    fs.rmSync(자리, { recursive: true, force: true });
  }
}
