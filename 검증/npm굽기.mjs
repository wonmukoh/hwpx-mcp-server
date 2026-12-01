// npm 에 올릴 꾸러미를 굽는다 — **의존 없는 한 파일**.
//
//   node 검증/실행본굽기.mjs   (먼저)
//   node 검증/npm굽기.mjs      → 실행본/npm/hwpx-mcp/  (그 폴더에서 npm pack · npm publish)
//
// 2026-12-01 사용자 「배경이 되는 MCP 먼저 NPM으로 다시」. 레지스트리의 0.8.3 은 `@modelcontextprotocol/sdk` 에
// 기대는 꼴이라 받을 때 sdk 와 그 아래 꾸러미까지 내려받았다. 새 판은 실행본(SDK 까지 한 파일에 묶은 것)을
// 그대로 bin 으로 싣는다 — `npm install`·`npx` 가 tarball 하나만 받는다.
//
// npm 11 이후 설치 때 스크립트(postinstall 등)는 기본으로 안 돌고 git·원격 URL 의존은 막힌다
// (GitHub changelog 2026-07-08). 이 꾸러미는 **scripts 도 dependencies 도 없다** — 여기서 못 박는다.
//
// 저장소 뿌리의 package.json(옛 꼴, workspaces·sdk 의존)으로는 올리지 않는다. 늘 이 폴더에서 올린다.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 꾸러미 = JSON.parse(fs.readFileSync(path.join(뿌리, 'package.json'), 'utf8'));
const 실행본 = path.join(뿌리, '실행본', 'hwpx-mcp');
const 낼곳 = path.join(뿌리, '실행본', 'npm', 'hwpx-mcp');

const 묶음 = path.join(실행본, 'hwpx-mcp.mjs');
if (!fs.existsSync(묶음)) { console.error('실행본이 없다 — 먼저 node 검증/실행본굽기.mjs'); process.exit(1); }
const 실행본판 = JSON.parse(fs.readFileSync(path.join(실행본, 'package.json'), 'utf8')).version;
if (실행본판 !== 꾸러미.version) { console.error(`실행본 판 ${실행본판} 이 package.json ${꾸러미.version} 과 다르다 — 다시 구워라`); process.exit(1); }
const 글 = fs.readFileSync(묶음, 'utf8');
if (!글.startsWith('#!/usr/bin/env node')) { console.error('묶음 첫 줄이 #!/usr/bin/env node 가 아니다'); process.exit(1); }
if (/고치는 중/.test(글.slice(0, 400))) { console.error('트리가 깨끗하지 않을 때 구운 실행본이다 — 커밋하고 다시 구워라'); process.exit(1); }
// 바깥 import 는 node 내장만
const 바깥 = [...글.matchAll(/^import\s.*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]).filter((x) => !x.startsWith('node:'));
if (바깥.length) { console.error(`묶음에 node 내장이 아닌 import 가 있다: ${바깥.join(', ')}`); process.exit(1); }

fs.rmSync(낼곳, { recursive: true, force: true });
fs.mkdirSync(낼곳, { recursive: true });
for (const f of ['hwpx-mcp.mjs', 'LICENSE', 'THIRD_PARTY_LICENSES.txt']) fs.copyFileSync(path.join(실행본, f), path.join(낼곳, f));

const 내놓을 = {
  name: 꾸러미.name,
  version: 꾸러미.version,
  description: `${꾸러미.description} — 의존 없는 한 파일`,
  keywords: 꾸러미.keywords,
  license: 꾸러미.license,
  author: 꾸러미.author,
  repository: 꾸러미.repository,
  homepage: 꾸러미.homepage,
  bugs: 꾸러미.bugs,
  type: 'module',
  engines: 꾸러미.engines,
  bin: { 'hwpx-mcp': 'hwpx-mcp.mjs' },
  files: ['hwpx-mcp.mjs', 'LICENSE', 'THIRD_PARTY_LICENSES.txt', 'README.md'],
};
fs.writeFileSync(path.join(낼곳, 'package.json'), JSON.stringify(내놓을, null, 2) + '\n');

fs.writeFileSync(path.join(낼곳, 'README.md'), `# hwpx-mcp ${꾸러미.version}

한글 문서(HWPX)를 열고 읽고 고쳐 저장하는 MCP 서버입니다. 학교 계획서·가정통신문·양식 채우기에 맞춰 만들었습니다.

- **의존 없는 한 파일**입니다. 받을 때 이 꾸러미 하나만 내려받고, 설치 스크립트가 없습니다.
- Node.js 20 이상에서 돕니다. \`.hwp\` 는 한글 없이 글·표를 읽어 HWPX 로 엽니다. 한글이 깔린 Windows 에서는 한글로 바꿔 열고 \`.hwp\`·PDF 로도 냅니다.

## 등록

Claude Code:

\`\`\`
claude mcp add hwpx -- npx -y hwpx-mcp@${꾸러미.version}
\`\`\`

다른 클라이언트(\`mcpServers\`):

\`\`\`json
{ "hwpx": { "command": "npx", "args": ["-y", "hwpx-mcp@${꾸러미.version}"] } }
\`\`\`

도구 12개: \`create_document\` \`open_document\` \`save_document\` \`close_document\` \`list_documents\` \`get_outline\` \`get_content\` \`find\` \`get_styles\` \`render_html\` \`compose\` \`edit\`.

소스·바뀐 기록: ${꾸러미.homepage}
`);

// 못 박기 — 설치 때 도는 것과 의존이 없어야 한다
const 낸 = JSON.parse(fs.readFileSync(path.join(낼곳, 'package.json'), 'utf8'));
for (const k of ['dependencies', 'optionalDependencies', 'peerDependencies', 'scripts', 'bundleDependencies', 'private']) {
  if (낸[k] !== undefined) { console.error(`package.json 에 ${k} 가 있다`); process.exit(1); }
}
const 크기 = fs.readdirSync(낼곳).reduce((s, f) => s + fs.statSync(path.join(낼곳, f)).size, 0);
console.log(`npm 꾸러미 굽기 끝: ${path.relative(뿌리, 낼곳)} — ${낸.name}@${낸.version}, 파일 ${fs.readdirSync(낼곳).length}개 ${(크기 / 1024).toFixed(0)}KB, 의존·스크립트 없음`);
