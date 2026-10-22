import { useSetting } from './useSetting'
import { useServiceQuery } from './useServiceQuery'

export function useAiService() {
  const [chosen] = useSetting('ai.model')
  const providers = useServiceQuery('ai.provider.list', undefined)
  const models = useServiceQuery('ai.model.list', undefined, [JSON.stringify(chosen ?? null)])
  const usage = useServiceQuery('ai.usage.get', { days: 30 })
  return {
    connections: providers.data,
    models: models.data,
    usage: usage.data,
    reload: () => {
      providers.reload()
      models.reload()
      usage.reload()
    },
  }
}
