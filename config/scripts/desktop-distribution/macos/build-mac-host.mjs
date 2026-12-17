// Current-CPU DMG. `pnpm build:mac` also links x86_64, which fails when the Swift SDK has no Intel slice.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { getLocalBuildIdentity } from './build-mac-local.mjs'

const nativeDir = resolve(import.meta.dirname, '../../native-build/macos')
const nativeScripts = [
  'build-notification-status-macos.mjs',
  'build-keyboard-layout-macos.mjs',
  'build-process-footprint-macos.mjs',
  'build-socket-owner-macos.mjs',
  'build-menu-bar-macos.mjs',
  'build-computer-macos.mjs'
]

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  if (process.platform !== 'darwin') {
    console.error('[build:mac:host] macOS only')
    process.exit(1)
  }
  if (process.arch !== 'arm64' && process.arch !== 'x64') {
    console.error(`[build:mac:host] unsupported arch ${process.arch}`)
    process.exit(1)
  }

  for (const script of nativeScripts) {
    execFileSync(process.execPath, [resolve(nativeDir, script), '--single-arch'], {
      stdio: 'inherit'
    })
  }

  const identity = getLocalBuildIdentity()
  console.log(`[build:mac:host] ${process.arch} ${identity.version}`)
  execFileSync(
    'pnpm',
    [
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      `dmg:${process.arch}`,
      '--publish',
      'never'
    ],
    {
      env: {
        ...process.env,
        ORCA_BUILD_COMMIT: identity.commit,
        ORCA_LOCAL_BUILD_VERSION: identity.version
      },
      stdio: 'inherit'
    }
  )
}
