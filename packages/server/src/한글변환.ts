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
 * 그러나 2026-11-26 같은 조건에서 창이 뜬 날이 있었다 — 그래서 `지킴이` 가 지켜본다 (아래).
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

/**
 * **지킴이 — 제가 띄운 한글이 보이는 대화상자(`#32770`)를 띄우나 지켜본다.**
 *
 * 이 PC 에는 한글 보안 승인 모듈이 없어, 자동화 한글이 파일을 열 때 「파일에 접근하려는 시도」 창이
 * **때때로** 뜬다. 임시 폴더 ASCII 사본이어도 뜬 날이 있다 (2026-11-26, 같은 조건으로 다섯 번 뜨고
 * 19번 안 떴다). 숨은 한글이라도 창은 사용자 화면에 뜨고, `Open` 은 누가 누를 때까지 멈춘다.
 *
 *   - `kill`(기본): 뜨면 곧바로 **그 한글만** 끈다. 단추는 **누르지 않는다** — 끄는 것은 「허용 안 함」과
 *     같은 결과다. 사용자 화면에 창이 떠 있는 때가 60초에서 0.2초 안쪽으로 준다.
 *   - `wait`: 끄지 않고 적기만 한다. 사용자가 자리에서 허용을 누르게 할 때 (`save_document` 의 `hangul_wait`).
 *
 * 창 글은 UTF-8 base64 로 낸다 — PowerShell 의 표준 출력은 이 PC 의 옛 코드 페이지라 한국어가 깨진다.
 * `-EncodedCommand` 로 넘긴다 (C# 조각에 큰따옴표가 있어 `-Command` 로는 따옴표가 깨진다).
 */
export const 지킴이스크립트 = [
  "$ErrorActionPreference = 'Continue'",
  "Add-Type -TypeDefinition @'",
  'using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;',
  'public static class HwpxWatch {',
  ' public delegate bool EP(IntPtr h, IntPtr l);',
  ' [DllImport("user32.dll")] static extern bool EnumWindows(EP f, IntPtr l);',
  ' [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EP f, IntPtr l);',
  ' [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
  ' [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
  ' [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
  ' [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);',
  ' public static string Dlg(uint[] pids) {',
  '  var set = new HashSet<uint>(pids); string r = null;',
  '  EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p);',
  '   if (!set.Contains(p) || !IsWindowVisible(h)) return true;',
  '   var c = new StringBuilder(256); GetClassName(h, c, 256); if (c.ToString() != "#32770") return true;',
  '   var sb = new StringBuilder(512); GetWindowText(h, sb, 512); var t = new List<string>();',
  '   EnumChildWindows(h, (k, l2) => { var s2 = new StringBuilder(1024); GetWindowText(k, s2, 1024); if (s2.Length > 0) t.Add(s2.ToString()); return true; }, IntPtr.Zero);',
  '   r = sb + "\\t" + String.Join(" | ", t); return false; }, IntPtr.Zero);',
  '  return r; } }',
  "'@",
  "'READY'",
  '$seen = $false',
  'while ($true) {',
  "  $ids = @(Get-Content -LiteralPath $env:HWPX_HWP_PIDFILE -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\\d+$' } | ForEach-Object { [uint32]$_ })",
  '  if ($ids.Count) {',
  '    $d = [HwpxWatch]::Dlg($ids)',
  '    if ($d -and -not $seen) {',
  '      $seen = $true',
  "      'DIALOG ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($d))",
  "      if ($env:HWPX_WATCH_MODE -ne 'wait') { foreach ($i in $ids) { & taskkill /PID $i /F | Out-Null }; 'KILLED'; exit 0 }",
  "    } elseif ((-not $d) -and $seen) { 'GONE'; $seen = $false }",
  '  }',
  '  Start-Sleep -Milliseconds 150',
  '}',
].join('\n');

/**
 * **시험에서만 쓴다.** 한글 대신 돌릴 PowerShell — 지킴이를 한글 없이 재려고 둔다
 * (`검증/보안창지킴.mjs`: 제 PID 를 적고 대화상자를 띄우는 가짜 「한글」). 서버는 이것을 안 건드린다.
 */
export const 시험고리: { 주스크립트?: string } = {};

/** `-EncodedCommand` 는 UTF-16LE 의 base64 를 받는다 */
export const 인코딩명령 = (스크립트: string) => Buffer.from(스크립트, 'utf16le').toString('base64');

/** 지킴이가 낸 `DIALOG …` 한 줄을 읽는다 — 창 제목과 창 안 글 */
export function 창말읽기(줄: string): { 제목: string; 글: string } | undefined {
  const m = /^DIALOG (\S+)/.exec(줄.trim());
  if (!m) return undefined;
  const 풀린 = Buffer.from(m[1]!, 'base64').toString('utf8');
  const [제목 = '', 글 = ''] = 풀린.split('\t');
  return { 제목: 제목.trim(), 글: 글.trim() };
}

/** 창 말을 모델에게 줄 한 줄로 — 길면 자른다 */
export function 창말짧게(창: { 제목: string; 글: string }): string {
  const 글 = 창.글.replace(/\s+/g, ' ');
  return `「${창.제목 || '제목 없음'}」${글 ? ` (${글.length > 80 ? `${글.slice(0, 80)}…` : 글})` : ''}`;
}

/** 지킴이를 띄운다. 창이 뜨면 `창뜸` 을 부른다. 다 쓰면 `끄기` */
export function 지킴이띄우기(pid파일: string, 방식: 'kill' | 'wait', 창뜸: (창: { 제목: string; 글: string }) => void) {
  const w = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', 인코딩명령(지킴이스크립트)], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, HWPX_HWP_PIDFILE: pid파일, HWPX_WATCH_MODE: 방식 },
  });
  let 남은 = '';
  let 준비 = false;
  const 준비됨 = new Promise<boolean>((풀기) => {
    const t = setTimeout(() => 풀기(false), 5_000);
    w.stdout.on('data', (d: Buffer) => {
      남은 += d.toString('latin1');
      let i: number;
      while ((i = 남은.indexOf('\n')) >= 0) {
        const 줄 = 남은.slice(0, i); 남은 = 남은.slice(i + 1);
        if (!준비 && /READY/.test(줄)) { 준비 = true; clearTimeout(t); 풀기(true); }
        const 창 = 창말읽기(줄);
        if (창) 창뜸(창);
      }
    });
    w.on('close', () => { clearTimeout(t); 풀기(준비); });
    w.on('error', () => { clearTimeout(t); 풀기(false); });
  });
  return { 준비됨, 끄기: () => { try { w.kill(); } catch { /* 이미 끝났다 */ } } };
}

/** 보안 창 때문에 못 했을 때 모델이 할 수 있는 길 — save_document·open_document 가 같이 쓴다 */
export const 보안창어떻게 =
  '잠시 뒤 다시 해 보라 (뜨는 때가 일정하지 않다). 사용자가 자리에 있으면 창이 뜬다고 먼저 말하고 '
  + 'hangul_wait: true 로 다시 불러 사용자가 허용을 누르게 하라. 아니면 HWPX 로 저장해 사용자가 한글에서 직접 내게 하라. '
  + '창 단추는 이 도구가 누르지 않는다.';

const 잠깐 = (ms: number) => new Promise((r) => setTimeout(r, ms));

function 살았나(pid: number): boolean {
  try {
    const 말 = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 });
    return /hwp\.exe/i.test(말);
  } catch { return false; }
}

/** 실패의 `보안창` 은 「파일에 접근하려는 시도」 같은 대화상자 때문에 못 했을 때만 붙는다 */
export type 한글변환결과 =
  | { ok: true; 바이트: Buffer; 쪽수: number | undefined; 초: number }
  | { ok: false; 이유: string; 보안창?: true };

export type 한글내보낸결과 =
  | { ok: true; 파일들: Buffer[]; 쪽수: number | undefined; 초: number }
  | { ok: false; 이유: string; 보안창?: true };

/** 기다릴 때(hangul_wait) 사용자가 창을 읽고 누를 틈 — 그냥 갈 때는 60초 */
export const 기다림제한ms = 120_000;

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
  기다림 = false,
): Promise<한글내보낸결과> {
  if (!한글있나() && 시험고리.주스크립트 === undefined) return { ok: false, 이유: '이 PC 에 한글(자동화 개체)이 없다' };
  if (기다림 && 제한ms < 기다림제한ms) 제한ms = 기다림제한ms;
  const 시작 = Date.now();
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-mcp-hwp-'));
  // 이름은 ASCII 로 — 한글 경로에서 한글이 멈춘 일이 있다
  const 넣을것 = path.join(자리, `in${입력.확장자.startsWith('.') ? 입력.확장자 : `.${입력.확장자}`}`);
  const 낼것 = path.join(자리, `out.${형식 === 'PNG' ? 'png' : 형식.toLowerCase()}`);
  const 쪽자리 = path.join(자리, 'pages');
  const pid파일 = path.join(자리, 'hwp.pid');
  fs.writeFileSync(pid파일, '');
  let 지킴이: ReturnType<typeof 지킴이띄우기> | undefined;
  try {
    if (입력.바이트) fs.writeFileSync(넣을것, 입력.바이트);
    else if (입력.경로) fs.copyFileSync(입력.경로, 넣을것);
    else return { ok: false, 이유: '열 것이 없다' };
    if (형식 === 'PNG') fs.mkdirSync(쪽자리);

    // 지킴이를 먼저 세운다 — 창은 Open 에서 뜨고, 한글이 뜨는 데 1~2초 걸리니 그 안에 준비된다
    let 창: { 제목: string; 글: string } | undefined;
    let 본것: (() => void) | undefined;
    지킴이 = 지킴이띄우기(pid파일, 기다림 ? 'wait' : 'kill', (c) => { 창 ??= c; 본것?.(); });
    await 지킴이.준비됨;

    const 말 = await new Promise<{ 코드: number | null; 나온말: string; 시간넘음: boolean }>((풀기) => {
      const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 시험고리.주스크립트 ?? 스크립트], {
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
      // 끄는 쪽이면 지킴이가 한글을 껐다 — 멈춘 COM 을 더 기다리지 않는다
      if (!기다림) 본것 = () => { try { p.kill(); } catch { /* 이미 끝났다 */ } };
      p.on('close', (코드) => { clearTimeout(t); 풀기({ 코드, 나온말, 시간넘음 }); });
      p.on('error', (e) => { clearTimeout(t); 풀기({ 코드: -1, 나온말: String(e), 시간넘음: false }); });
    });

    if (창 && !기다림) {
      return {
        ok: false, 보안창: true,
        이유: `한글이 ${창말짧게(창)} 창을 띄워 그 한글을 바로 닫았다 — 이 PC 에 한글 보안 승인 모듈이 없어 생기고, 뜨는 때가 일정하지 않다`,
      };
    }
    if (말.시간넘음) {
      return 창
        ? { ok: false, 보안창: true, 이유: `한글이 ${창말짧게(창)} 창을 띄웠는데 ${Math.round(제한ms / 1000)}초 안에 아무도 누르지 않았다` }
        : { ok: false, 이유: `한글이 ${Math.round(제한ms / 1000)}초 안에 못 끝냈다 (창은 안 보였다)` };
    }
    if (/OPENFAIL/.test(말.나온말)) {
      return 창
        ? { ok: false, 보안창: true, 이유: `한글이 ${창말짧게(창)} 창을 띄웠고, 허용하지 않아 파일을 못 열었다` }
        : { ok: false, 이유: '한글이 이 파일을 못 열었다' };
    }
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
    지킴이?.끄기();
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
