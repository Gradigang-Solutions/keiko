import type { ServerNotice } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'

export function NoticeGroup({
  notice,
  onChange,
}: {
  notice: ServerNotice | null
  onChange: () => void
}) {
  const t = useT()
  const run = useAdminRun(onChange)
  const [draft, setDraft] = useState(notice?.text ?? '')
  const text = draft.trim()
  return (
    <SettingsGroup title={t('admin.notice')} caption={t('admin.noticeInfo')}>
      <SettingRow label={t('admin.noticeText')} htmlFor="server-notice" stacked>
        <textarea
          id="server-notice"
          dir="auto"
          rows={2}
          maxLength={500}
          value={draft}
          className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-body"
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={text === '' || text === notice?.text}
            onClick={() => run('admin.notice.set', { text })}
          >
            {t('admin.noticePublish')}
          </Button>
          {notice && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft('')
                run('admin.notice.set', { text: null })
              }}
            >
              {t('admin.noticeClear')}
            </Button>
          )}
        </div>
      </SettingRow>
    </SettingsGroup>
  )
}
