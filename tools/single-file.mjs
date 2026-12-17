// dist/index.html 에 JS·CSS 를 모두 넣어 파일 하나로 만든다 (인터넷·서버 없이 두 번 눌러 열기).
// 사용: node tools/single-file.mjs <dist 폴더> <출력 HTML>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dist, out] = process.argv.slice(2)
if (!dist || !out) {
  console.error('사용: node tools/single-file.mjs <dist 폴더> <출력 HTML>')
  process.exit(1)
}
let html = readFileSync(join(dist, 'index.html'), 'utf8')
const read = (href) => readFileSync(join(dist, href.replace(/^\.\//, '')), 'utf8')

// 그림 파일(./assets/*.svg 등)은 data: 주소로 바꿔 넣는다 (HTML·CSS·JS 어디에 있든)
const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' }
const inlineAssets = (text) =>
  text.replace(/\.?\/?assets\/[\w.-]+\.(svg|png|jpg|webp|woff2)/g, (path, ext) => {
    const buf = readFileSync(join(dist, path.replace(/^\.?\//, '')))
    return `data:${MIME[ext]};base64,${buf.toString('base64')}`
  })

html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>\n${inlineAssets(read(href))}\n</style>`)
html = inlineAssets(html)
// 스크립트를 넣기 전에, 남은 바깥 파일 참조가 있는지 본다 (있으면 파일 하나로 안 열림)
const leftovers = [...html.replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/g, '').matchAll(/(?:src|href)="(?!data:|#|https?:)([^"]+)"/g)].map((m) => m[1])
if (leftovers.length) {
  console.error('✗ 파일 하나에 넣지 못한 참조가 있어요:', leftovers.join(', '))
  process.exit(1)
}
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
  // </script> 가 코드 안에 있으면 HTML 이 끊기므로 나눠 쓴다. 함수 치환으로 $ 기호 보존
  const js = inlineAssets(read(src)).replace(/<\/script/gi, '<\\/script')
  return `<script type="module">\n${js}\n</script>`
})
// assets 폴더의 파일 이름이 남아 있으면 그 파일을 못 찾아 깨진다 (예: new URL('logo.svg', import.meta.url))
const missed = readdirSync(join(dist, 'assets')).filter((f) => html.includes(f))
if (missed.length) {
  console.error('✗ 파일 하나에 넣지 못한 그림·파일 참조가 있어요:', missed.join(', '))
  process.exit(1)
}
writeFileSync(out, html)
console.log(`✓ ${out} (${Math.round(html.length / 1024)} KB)`)
