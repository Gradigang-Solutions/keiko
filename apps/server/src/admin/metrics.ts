export interface MetricFigures {
  accounts: number
  syncedToday: number
  devices: number
  overLimit: number
  storage: { files: number | null; libraries: number; mcpCache: number }
  disk: { total: number; free: number }
  services: { files: 'up' | 'down' | 'off'; lastCollect: number | null }
  version: string | null
}

const line = (name: string, help: string, type: 'gauge', samples: [string, number][]) => [
  `# HELP ${name} ${help}`,
  `# TYPE ${name} ${type}`,
  ...samples.map(([labels, value]) => `${name}${labels} ${value}`),
]

export function prometheus(figures: MetricFigures): string {
  const { storage, disk, services } = figures
  return [
    ...line('keiko_accounts', 'Accounts on the server.', 'gauge', [['', figures.accounts]]),
    ...line('keiko_accounts_synced_today', 'Accounts that synced in the last day.', 'gauge', [
      ['', figures.syncedToday],
    ]),
    ...line('keiko_accounts_over_limit', 'Accounts over their storage limit.', 'gauge', [
      ['', figures.overLimit],
    ]),
    ...line('keiko_devices', 'Registered devices.', 'gauge', [['', figures.devices]]),
    ...line('keiko_storage_bytes', 'Bytes stored, by kind.', 'gauge', [
      ['{kind="libraries"}', storage.libraries],
      ...(storage.files === null ? [] : [['{kind="files"}', storage.files] as [string, number]]),
      ['{kind="mcp_cache"}', storage.mcpCache],
    ]),
    ...line('keiko_disk_bytes', 'The data directory’s disk.', 'gauge', [
      ['{state="total"}', disk.total],
      ['{state="free"}', disk.free],
    ]),
    ...(services.files === 'off'
      ? []
      : line('keiko_files_up', 'Whether the file store answers (1) or not (0).', 'gauge', [
          ['', services.files === 'up' ? 1 : 0],
        ])),
    ...(services.lastCollect === null
      ? []
      : line('keiko_last_collect_seconds', 'When files were last cleaned up.', 'gauge', [
          ['', Math.round(services.lastCollect / 1000)],
        ])),
    ...line('keiko_info', 'The server’s version.', 'gauge', [
      [`{version="${figures.version ?? 'unknown'}"}`, 1],
    ]),
    '',
  ].join('\n')
}
