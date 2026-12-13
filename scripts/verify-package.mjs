import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
let passed = 0
let failed = 0
const check = (name, condition) => {
  if (condition) {
    passed += 1
    console.log(`PASS ${name}`)
  } else {
    failed += 1
    console.error(`FAIL ${name}`)
  }
}
const exists = async (path) => {
  try {
    return (await stat(join(root, path))).isFile()
  } catch {
    return false
  }
}

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const client = await readFile(join(root, 'dist/client/client.js'), 'utf8').catch(() => '')
const host = await readFile(join(root, 'dist/host/index.js'), 'utf8').catch(() => '')
const icon = await readFile(join(root, 'icon.svg')).catch(() => Buffer.alloc(0))

check('package name', pkg.name === 'dsh-remote-cockpit')
check('engines.dsh present', typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh.includes('0.3.0-rc.1'))
check('bundle patch declared', pkg.dsh?.bundle?.patch === './cordis.patch.yml')
check('client face declared', pkg.dsh?.client?.platform === 'web')
check('host export', pkg.exports?.['.'] === './dist/host/index.js')
check('client export', pkg.exports?.['./client'] === './dist/client/client.js')
check('files include dist', pkg.files?.includes('dist'))
check('no runtime ssh2 dependency', pkg.dependencies?.ssh2 === undefined)
check('host bundle exists', host.length > 0)
check('client bundle exists', client.includes('__ModuleLoader__'))
check('client bundle id', client.includes('dsh-remote-cockpit'))
check('client react external', client.includes('require("react")'))
check('host exports apply', /export\s*\{[^}]*\bapply\b/.test(host))
check('icon is svg', icon.subarray(0, 4).toString() === '<svg')
check('icon under 256 KiB', icon.length <= 256 * 1024)
check('patch file exists', await exists('cordis.patch.yml'))
check('en locale exists', await exists('locale/en.json'))
check('zh locale exists', await exists('locale/zh.json'))
check('detail page exists', await exists('docs/DETAIL.md'))
check('readme exists', await exists('README.md'))
check('zh readme exists', await exists('README.zh.md'))
check('license exists', await exists('LICENSE'))
check('security policy exists', await exists('SECURITY.md'))
check('third-party notices exist', await exists('THIRD_PARTY_NOTICES.md'))

const en = JSON.parse(await readFile(join(root, 'locale/en.json'), 'utf8').catch(() => '{}'))
const zh = JSON.parse(await readFile(join(root, 'locale/zh.json'), 'utf8').catch(() => '{}'))
check('en meta title', typeof en.meta?.title === 'string' && en.meta.title.length > 0)
check('en meta description', typeof en.meta?.description === 'string' && en.meta.description.length > 0)
check('en meta detail', en.meta?.detail === 'docs/DETAIL.md')
check('zh meta title', typeof zh.meta?.title === 'string' && zh.meta.title.length > 0)
check('zh meta description', typeof zh.meta?.description === 'string' && zh.meta.description.length > 0)

console.log(`\n${passed} passed, ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
