import { build } from 'esbuild'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const dist = join(root, 'dist')
const tmp = join(root, '.tmp')

await rm(dist, { recursive: true, force: true })
await rm(tmp, { recursive: true, force: true })
await mkdir(join(dist, 'host'), { recursive: true })
await mkdir(join(dist, 'client'), { recursive: true })
await mkdir(tmp, { recursive: true })

await build({
  absWorkingDir: root,
  entryPoints: ['src/host/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  outfile: join(dist, 'host', 'index.js'),
  external: ['cpu-features'],
  banner: {
    js: [
      "import { createRequire as __createRequire } from 'node:module';",
      "import { fileURLToPath as __fileURLToPath } from 'node:url';",
      "import { dirname as __dirnameOf } from 'node:path';",
      "const require = __createRequire(import.meta.url);",
      "const __filename = __fileURLToPath(import.meta.url);",
      "const __dirname = __dirnameOf(__filename);",
    ].join('\n'),
  },
  logLevel: 'info',
})

const clientBundle = join(tmp, 'client.bundle.cjs')
await build({
  absWorkingDir: root,
  entryPoints: ['src/client/index.tsx'],
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  jsx: 'automatic',
  outfile: clientBundle,
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  logLevel: 'info',
})

const code = await readFile(clientBundle, 'utf8')
const wrapped = `window.__ModuleLoader__.load({
  id: 'dsh-remote-cockpit',
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;
    (function(module, exports, require) {
${code}
    })(module, exports, require);
    return module.exports;
  },
});
`
await writeFile(join(dist, 'client', 'client.js'), wrapped)
await rm(tmp, { recursive: true, force: true })
console.log('built dist/host/index.js and dist/client/client.js')
