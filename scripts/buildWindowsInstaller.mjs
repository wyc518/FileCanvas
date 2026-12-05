import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cacheRoot = path.join(projectRoot, '.cache')
const tempDirectory = path.join(cacheRoot, 'tmp')
const electronCache = path.join(cacheRoot, 'electron')
const builderCache = path.join(cacheRoot, 'electron-builder')

for (const directory of [tempDirectory, electronCache, builderCache, path.join(cacheRoot, 'npm')]) {
  mkdirSync(directory, { recursive: true })
}

// Keep electron-builder's bundled CommonJS icon tool out of the project's ESM package scope.
writeFileSync(
  path.join(builderCache, 'package.json'),
  JSON.stringify({ type: 'commonjs' }),
  'utf8',
)

const env = {
  ...process.env,
  TEMP: tempDirectory,
  TMP: tempDirectory,
  npm_config_cache: path.join(cacheRoot, 'npm'),
  ELECTRON_CACHE: electronCache,
  ELECTRON_BUILDER_CACHE: builderCache,
}

const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('Run this script through npm so npm_execpath is available')

const build = spawnSync(process.execPath, [npmCli, 'run', 'build'], {
  cwd: projectRoot,
  env,
  stdio: 'inherit',
})

if (build.error) throw build.error
if (build.status !== 0) process.exit(build.status ?? 1)

const builder = spawnSync(
  process.execPath,
  [path.join(projectRoot, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'nsis', '--x64'],
  { cwd: projectRoot, env, stdio: 'inherit' },
)

if (builder.error) throw builder.error
if (builder.status !== 0) process.exit(builder.status ?? 1)
