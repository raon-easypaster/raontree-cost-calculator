import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// 기본 메뉴 묶음: 공개판은 가상 메뉴, RAONTREE_PROFILE=private 이면 private/profile.ts (깃허브에 올리지 않는 실제 메뉴판)
const PRIVATE = process.env.RAONTREE_PROFILE === 'private'
const PROFILE = fileURLToPath(new URL(PRIVATE ? './private/profile.ts' : './src/lib/profile.public.ts', import.meta.url))
if (PRIVATE && !existsSync(PROFILE)) throw new Error('private/profile.ts 가 없어요')

const VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version

// 실행기(맥 앱·Start.bat)가 HTML 파일만 보고 버전을 알 수 있게 <meta name="app-version"> 를 넣는다
const versionMeta = (): Plugin => ({
  name: 'raontree-version-meta',
  transformIndexHtml: (html) => html.replace('</head>', `  <meta name="app-version" content="${VERSION}" />\n  </head>`),
})

// 맥·윈도우판은 파일 하나(HTML)로 묶어 두 번 눌러 열 수 있게 한다 (tools/single-file.mjs).
// 그래서 상대 경로를 쓰고, 로고 같은 작은 파일은 HTML 안에 넣는다.
export default defineConfig({
  base: './',
  plugins: [react(), versionMeta()],
  resolve: { alias: { '@profile': PROFILE } },
  define: { __APP_VERSION__: JSON.stringify(VERSION), __PRIVATE_BUILD__: JSON.stringify(PRIVATE) },
  build: { assetsInlineLimit: 100_000, cssCodeSplit: false, modulePreload: false },
})
