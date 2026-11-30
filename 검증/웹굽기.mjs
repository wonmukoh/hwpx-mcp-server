// 웹 판(문서누리)을 Vercel 에 올릴 꼴로 굽는다.
//
//   node 검증/웹굽기.mjs
//
// `packages/server/src/웹/vercel.ts` 를 한 파일로 묶어 `deploy/web/api/index.mjs` 에 둔다.
// node_modules 없이 돈다 — @vercel/blob·MCP SDK 까지 다 묶는다. `deploy/web` 폴더째 Vercel 에 올린다.
// (로컬 판 실행본은 `검증/실행본굽기.mjs` 다. 둘은 따로 간다.)

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 꾸러미 = JSON.parse(fs.readFileSync(path.join(뿌리, 'package.json'), 'utf8'));
const 낼곳 = path.join(뿌리, 'deploy', 'web');
const 묶은것 = path.join(낼곳, 'api', 'index.mjs');

let 자국 = 'git 없음';
try {
  const 커밋 = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: 뿌리, encoding: 'utf8' }).trim();
  const 더러움 = execFileSync('git', ['status', '--porcelain', '--', 'packages'], { cwd: 뿌리, encoding: 'utf8' }).trim();
  자국 = 더러움 ? `${커밋}, 고치는 중` : 커밋;
} catch { /* git 이 없으면 자국 없이 */ }

const esbuild = createRequire(path.join(뿌리, 'package.json'))('esbuild');
fs.rmSync(path.join(낼곳, 'api'), { recursive: true, force: true });
fs.mkdirSync(path.join(낼곳, 'api'), { recursive: true });

const 결과 = await esbuild.build({
  entryPoints: [path.join(뿌리, 'packages', 'server', 'src', '웹', 'vercel.ts')],
  outfile: 묶은것,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  charset: 'utf8',
  legalComments: 'eof',
  metafile: true,
  logLevel: 'warning',
  define: { __문서누리판__: JSON.stringify(꾸러미.version), __HWPX_BUILD__: JSON.stringify(`${자국}, 웹`) },
  banner: {
    js: [
      `// 문서누리(munseo-nuri) ${꾸러미.version} (${자국}) — 웹 판. 검증/웹굽기.mjs 가 구웠다.`,
      "import { createRequire as __nuriCreateRequire } from 'node:module';",
      'const require = __nuriCreateRequire(import.meta.url);',
    ].join('\n'),
  },
});

// 바깥에 남은 import 가 node: 말고 있으면 Vercel 에서 못 뜬다
const { builtinModules } = await import('node:module');
const 기본 = new Set(builtinModules);
const 바깥 = new Set();
for (const 나온것 of Object.values(결과.metafile.outputs)) {
  for (const x of 나온것.imports) if (x.external && !x.path.startsWith('node:') && !기본.has(x.path)) 바깥.add(x.path);
}
// 무엇이 큰가 (위 다섯)
const 큰것 = Object.entries(결과.metafile.inputs)
  .map(([p, v]) => [p.replace(/^.*node_modules[\\/]/, ''), v.bytes]).sort((a, b) => b[1] - a[1]).slice(0, 5);
console.log('큰 것:', 큰것.map(([p, b]) => `${p} ${(b / 1024).toFixed(0)}KB`).join(' · '));
if (바깥.size) {
  console.error(`묶이지 않은 바깥 import: ${[...바깥].join(', ')}`);
  process.exit(1);
}

fs.writeFileSync(path.join(낼곳, 'package.json'), JSON.stringify({
  name: 'munseo-nuri-web',
  version: 꾸러미.version,
  private: true,
  type: 'module',
  description: '문서누리 — 한글(HWPX) 문서 MCP 서버, 웹 판',
  license: 꾸러미.license,
  engines: { node: '>=20' },
}, null, 2) + '\n');

fs.writeFileSync(path.join(낼곳, 'vercel.json'), JSON.stringify({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  // 길은 함수 하나가 다 받는다 (/mcp, /upload/…, /privacy, /)
  rewrites: [{ source: '/(.*)', destination: '/api/index' }],
  functions: { 'api/index.mjs': { maxDuration: 60, memory: 1024 } },
  // 함수도 저장소(Blob, icn1)와 같은 서울에 둔다 (개인정보 줄이기 4)
  regions: ['icn1'],
  // 오래된 것 지우기 — 시간마다 (치우기.ts)
  crons: [{ path: '/cron/cleanup', schedule: '0 * * * *' }],
}, null, 2) + '\n');

fs.copyFileSync(path.join(뿌리, 'LICENSE'), path.join(낼곳, 'LICENSE'));

const 크기 = fs.statSync(묶은것).size;
console.log(`굽기 끝: ${path.relative(뿌리, 묶은것)} ${(크기 / 1024).toFixed(0)}KB · 문서누리 ${꾸러미.version} (${자국})`);
