// 공개(깃허브)되는 파일에 실제 매장 메뉴·가격·연락처가 들어가지 않았는지 검사한다.
// 찾을 낱말은 private/public-check.txt (깃허브에 올리지 않음). 그 파일이 없으면 건너뜀.
// 사용: node tools/check-public.mjs [추가로 볼 파일...]
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const LIST = 'private/public-check.txt'
if (!existsSync(LIST)) {
  console.log('- 공개 검사: 낱말 목록이 없어 건너뜀')
  process.exit(0)
}
const words = readFileSync(LIST, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean)
const files = [...tracked.filter((f) => existsSync(f)), ...process.argv.slice(2)]

// zip 안의 파일 이름·내용도 본다 (배포 zip 은 압축된 채 올라감)
function zipTexts(buf) {
  const out = []
  let i = 0
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i)) !== -1) {
    const method = buf.readUInt16LE(i + 8), size = buf.readUInt32LE(i + 18), nameLen = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28)
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8')
    const data = buf.subarray(i + 30 + nameLen + extra, i + 30 + nameLen + extra + size)
    let text = ''
    try { text = (method === 8 ? inflateRawSync(data) : data).toString('utf8') } catch { /* 건너뜀 */ }
    out.push([name, name + '\n' + text])
    i += 30 + nameLen + extra + size
  }
  return out
}

let bad = 0
for (const f of files) {
  if (f.startsWith('private/')) continue
  const buf = readFileSync(f)
  const parts = f.endsWith('.zip') ? zipTexts(buf).map(([n, t]) => [`${f}:${n}`, t]) : [[f, buf.toString('utf8')]]
  for (const [where, text] of parts) {
    const hit = words.filter((w) => text.includes(w))
    if (hit.length) {
      bad++
      console.log(`✗ 공개 파일에 실제 매장 정보: ${where} — ${hit.slice(0, 5).join(', ')}${hit.length > 5 ? ' …' : ''}`)
    }
  }
}
if (bad) process.exit(1)
console.log(`✓ 공개 검사: 파일 ${files.length}개에 실제 매장 메뉴·연락처 없음`)
