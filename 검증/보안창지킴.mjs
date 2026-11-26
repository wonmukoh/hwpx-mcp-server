// 한글 보안 창 지킴이를 **한글 없이** 잰다.
//
// 한글 대신 「제 PID 를 pid 파일에 적고 대화상자(#32770)를 띄우는 PowerShell」 을 돌린다.
//   1. 끄는 쪽(기본): 한글로바꾸기 가 곧바로 실패하고(보안창: true), 그 가짜 한글이 꺼져야 한다. 몇 초 안에.
//   2. 기다리는 쪽: 지킴이가 창을 알리기만 하고 **끄지 않아야 한다.**
//
// 가짜 창이 사용자 화면에 잠깐 뜬다 — 그래서 **사용자가 2분 넘게 손을 안 댔을 때만** 돈다 (--지금 이면 그냥 돈다).
// 실제 한글로 창이 뜰 때의 시험은 창이 다시 뜨는 날에만 할 수 있다 (2026-11-26 기록).
//
// 사용: node 검증/빌드.mjs 다음에 node 검증/보안창지킴.mjs [--지금]
import { execFileSync } from 'node:child_process';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { pathToFileURL } from 'node:url';

const 뿌리 = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const 모듈 = path.join(뿌리, '검증', '.빌드전체', 'packages', 'server', 'src', '한글변환.js');
if (!fs.existsSync(모듈)) { console.log(`✗ ${모듈} 이 없다 — node 검증/빌드.mjs 를 먼저`); process.exit(1); }
const 한 = await import(pathToFileURL(모듈).href);

if (process.platform !== 'win32') { console.log('○ 윈도우가 아니라 건너뜀'); process.exit(0); }

const 유휴초 = () => Number(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', 한.인코딩명령([
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class HwpxIdle { [StructLayout(LayoutKind.Sequential)] struct L { public uint s; public uint t; } [DllImport(\"user32.dll\")] static extern bool GetLastInputInfo(ref L l); public static uint Secs() { var l = new L(); l.s = 8; GetLastInputInfo(ref l); return ((uint)Environment.TickCount - l.t) / 1000; } }'",
  '[HwpxIdle]::Secs()',
].join('\n'))], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim());

if (!process.argv.includes('--지금')) {
  const 초 = 유휴초();
  if (초 < 120) {
    console.log(`✗ 사용자가 ${초}초 전에 PC 를 썼다 — 가짜 창이 화면에 뜨므로 2분 넘게 쉴 때 다시 돌려라 (--지금 이면 그냥 돈다)`);
    process.exit(2);
  }
}

// 가짜 한글 — 큰따옴표 없이, ASCII 만 (-Command 로 넘긴다)
const 가짜 = [
  'Add-Content -LiteralPath $env:HWPX_HWP_PIDFILE -Value $PID -Encoding Ascii',
  'Add-Type -AssemblyName System.Windows.Forms',
  "[System.Windows.Forms.MessageBox]::Show('hwpx-mcp watch test - this closes itself', 'hwpx test') | Out-Null",
  "'OPENFAIL'",
].join('\n');

const 살았나 = (pid) => { try { return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).includes(`"${pid}"`); } catch { return false; } };
let 탈 = 0;

// 1. 끄는 쪽
{
  한.시험고리.주스크립트 = 가짜;
  const 시작 = Date.now();
  const r = await 한.한글로바꾸기({ 바이트: Buffer.from('x'), 확장자: '.hwpx' }, 'PDF', 30_000);
  const 초 = (Date.now() - 시작) / 1000;
  한.시험고리.주스크립트 = undefined;
  const 맞음 = !r.ok && r.보안창 === true && /hwpx test/.test(r.이유) && 초 < 15;
  console.log(`${맞음 ? '○' : '✗'} 끄는 쪽: ${초.toFixed(1)}초, ok=${r.ok}, 보안창=${r.보안창}, 이유: ${r.이유}`);
  if (!맞음) 탈++;
}

// 2. 기다리는 쪽 — 지킴이만 띄워, 창을 알리고 안 끄는지
{
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'hwpx-watch-test-'));
  const pid파일 = path.join(자리, 'hwp.pid');
  fs.writeFileSync(pid파일, '');
  let 본창;
  const w = 한.지킴이띄우기(pid파일, 'wait', (c) => { 본창 = c; });
  await w.준비됨;
  const { spawn } = await import('node:child_process');
  const 가 = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', 가짜], { windowsHide: true, env: { ...process.env, HWPX_HWP_PIDFILE: pid파일 } });
  for (let i = 0; i < 60 && !본창; i++) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 1500));
  const 아직 = 살았나(가.pid);
  const 맞음 = 본창 !== undefined && 아직;
  console.log(`${맞음 ? '○' : '✗'} 기다리는 쪽: 창 ${본창 ? 한.창말짧게(본창) : '못 봄'}, 1.5초 뒤 가짜 한글 ${아직 ? '살아 있음 (맞다)' : '꺼짐'}`);
  if (!맞음) 탈++;
  w.끄기();
  try { execFileSync('taskkill', ['/PID', String(가.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* 이미 */ }
  fs.rmSync(자리, { recursive: true, force: true });
}

console.log(탈 ? `✗ ${탈}개 어긋남` : '○ 지킴이가 창을 잡는다 (끄는 쪽·기다리는 쪽)');
process.exit(탈 ? 1 : 0);
