const { existsSync } = require('node:fs')
const { join } = require('node:path')
const {
  createPackagedRuntimeNodeModuleResources,
  prunePackagedRuntimeNodeModules,
  verifyPackagedMainRuntimeDeps
} = require('./packaged-runtime-node-modules.cjs')
const {
  verifyPackagedDaemonEntryBoots
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-daemon-entry.cjs')
const { bundledRipgrepExtraResources, finalizePackagedRipgrep } = require('./bundled-ripgrep-resources.cjs')

const rootDir = join(__dirname, '..')
const pkg = require('../package.json')
const MODELSEED_ORCA_VERSION = (process.env.MODELSEED_ORCA_VERSION || pkg.version || '1.4.322').replace(/^v/, '')

function existingResource(from, to, filter) {
  if (!existsSync(join(rootDir, from))) return []
  return [{ from, to, ...(filter ? { filter } : {}) }]
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'dev.modelseed.orca',
  productName: 'ModelSeed Orca',
  npmRebuild: false,
  buildDependenciesFromSource: false,
  extraMetadata: {
    version: MODELSEED_ORCA_VERSION
  },
  directories: {
    buildResources: 'resources/build',
    output: 'dist'
  },
  files: [
    'package.json',
    'out/**/*',
    '!out/**/*.map',
    '!out/**/*.test.js',
    '!out/renderer/.vite{,/**/*}',
    '!out/web{,/**/*}',
    '!out/electron-dev{,/**/*}',
    '!out/orcad{,/**/*}',
    '!out/runtimes{,/**/*}',
    '!out/node-runtime-cache{,/**/*}',
    '!out/relay{,/**/*}',
    'resources/**/*',
    '!resources/build{,/**/*}',
    '!resources/onboarding/feature-wall/**',
    '!resources/skills/**',
    '!resources/native-chat-visuals/**',
    '!resources/plugins/launch/**',
    '!resources/win32{,/**/*}',
    '!node_modules/{transcribe-cpp,@transcribe-cpp,koffi,@koromix}{,/**/*}'
  ],
  asarUnpack: [
    'out/package.json',
    'out/cli/**',
    'out/shared/**',
    'out/main/worker-threads/{worker-thread-entry-path,worker-thread-spawn,worker-send-ledger}.js',
    'out/main/agent-hooks/**',
    'out/main/antigravity/**',
    'out/main/claude/**',
    'out/main/codex/**',
    'out/main/daemon/endpoint/publication/daemon-{socket-endpoint-path,private-file-modes}.js',
    'out/main/copilot/**',
    'out/main/cursor/**',
    'out/main/droid/**',
    'out/main/gitlab/projects/project-ref-parser.js',
    'out/main/grok/**',
    'out/main/hermes/**',
    'out/main/filesystem/asar-transparent-fs.js',
    'out/main/orca-profiles/profile-index-store.js',
    'out/main/persistence/profile-state/**',
    'out/main/plugins/artifacts/plugin-artifact-validation.js',
    'out/main/plugins/artifacts/plugin-content-hash.js',
    'out/main/plugins/artifacts/plugin-host-call-validation.js',
    'out/main/plugins/catalog/plugin-catalog-release-entry.js',
    'out/main/environment-doctor/environment-doctor.js',
    'out/main/environment-doctor/environment-doctor-host.js',
    'resources/plugins/declarative/*.mjs',
    'out/main/skills/bundled-skill-install/bundled-skill-local-host.js',
    'out/main/skills/bundled-skill-install/bundled-skill-installation.js',
    'out/main/startup/network-compatibility/http1-compatibility-marker.js',
    'out/main/backend/node-service-environment.js',
    'out/main/mcp-servers/agent-files/mcp-connect-bridge.js',
    'out/main/daemon-entry.js',
    'out/main/session-scanner-service-entry.js',
    'out/main/wsl-transcript-fs-process-entry.js',
    'out/main/foreign-sqlite-reader-entry.js',
    'out/main/agent-identity-worker-entry.js',
    'out/main/bots-db-worker-entry.js',
    'out/main/orchestration-reader-entry.js',
    'out/main/session-search-worker-entry.js',
    'out/main/journal-sql-worker-entry.js',
    'out/main/journal-sql-reader-entry.js',
    'out/main/plugin-host-entry.js',
    'out/main/browser-extension-native-host-supervisor-entry.js',
    'out/main/computer-sidecar.js',
    'out/main/parcel-watcher-process-entry.js',
    'out/main/orcad/orcad-local-serve-selection-entry.js',
    'out/main/orcad/instance-lock/orcad-stale-lock-reclaim.js',
    'out/main/orcad/profile-state/orcad-host-identity-reset.js',
    'out/main/chunks/**',
    'out/renderer/**',
    'resources/**',
    'node_modules/ws/**',
    'node_modules/tweetnacl/**',
    'node_modules/zod/**',
    'node_modules/yaml/**'
  ],
  win: {
    executableName: 'ModelSeed Orca',
    icon: 'resources/build/icon.ico',
    target: [{ target: 'nsis', arch: ['x64'] }],
    verifyUpdateCodeSignature: false,
    extraResources: [
      ...createPackagedRuntimeNodeModuleResources('win32'),
      ...bundledRipgrepExtraResources,
      ...existingResource('resources/plugins/launch', 'plugins/launch'),
      ...existingResource('resources/plugins', 'plugins', ['declarative/*.d.ts', 'types/*.d.ts']),
      ...existingResource('resources/skills', 'skills'),
      ...existingResource('resources/native-chat-visuals', 'native-chat-visuals'),
      ...existingResource('resources/onboarding/feature-wall', 'onboarding/feature-wall'),
      ...existingResource(
        'node_modules/emojibase-data/en/shortcodes/emojibase.json',
        'node_modules/emojibase-data/en/shortcodes/emojibase.json'
      ),
      ...existingResource(
        'node_modules/@agent-browser/cli-win32-x64-msvc/bin/agent-browser.exe',
        'agent-browser-win32-x64.exe'
      ),
      ...existingResource('node_modules/agent-browser/skills/agent-browser', 'skills/agent-browser'),
      ...existingResource('node_modules/agent-browser/skill-data', 'skill-data'),
      ...existingResource('native/computer-use-windows/runtime.ps1', 'computer-use-windows/runtime.ps1')
    ]
  },
  nsis: {
    artifactName: `modelseed-orca-${MODELSEED_ORCA_VERSION}-windows-x64.exe`,
    oneClick: true,
    perMachine: false,
    shortcutName: 'ModelSeed Orca',
    uninstallDisplayName: 'ModelSeed Orca',
    createDesktopShortcut: 'always'
  },
  afterPack: async (context) => {
    const resourcesDir = join(context.appOutDir, 'resources')
    prunePackagedRuntimeNodeModules(resourcesDir, context.electronPlatformName, context.arch)
    verifyPackagedMainRuntimeDeps(resourcesDir)
    finalizePackagedRipgrep(resourcesDir)
    verifyPackagedDaemonEntryBoots(resourcesDir)
  }
}
