import { z } from 'zod'
import { CommandError } from './errors.ts'

/** The schema inside wrappers that don't change an object's keys (optional, nullable, default…). */
function unwrap(schema: z.ZodType): z.ZodType {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodReadonly
  ) {
    return unwrap(schema.def.innerType as z.ZodType)
  }
  if (schema instanceof z.ZodPipe) return unwrap(schema.def.in as z.ZodType)
  return schema
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The options of a union that `value` may be meant for: the one its discriminator names, or
 * those that accept it. Keys are checked against these only: another option's keys must not
 * make a stray key look fine (zod would then parse the value as that option and drop the key).
 */
function candidates(union: z.ZodUnion, value: unknown): z.ZodType[] {
  const options = union.options as z.ZodType[]
  const discriminator = (union.def as { discriminator?: string }).discriminator
  if (discriminator !== undefined && isRecord(value)) {
    return options.filter((option) => {
      const inner = unwrap(option)
      const field =
        inner instanceof z.ZodObject
          ? (inner.shape as Record<string, z.ZodType>)[discriminator]
          : undefined
      return field?.safeParse(value[discriminator]).success === true
    })
  }
  const accepting = options.filter((option) => option.safeParse(value).success)
  return accepting.length > 0 ? accepting : options
}

/**
 * Keys no object schema declares, at any depth (as `path.to.key`). Refused rather than dropped:
 * a misspelt param would otherwise do nothing, silently, and be stored that way in the outbox.
 */
function unknownKeys(schema: z.ZodType, value: unknown, path = ''): string[] {
  const inner = unwrap(schema)
  if (inner instanceof z.ZodArray && Array.isArray(value)) {
    return value.flatMap((item, i) => unknownKeys(inner.element as z.ZodType, item, `${path}${i}.`))
  }
  if (inner instanceof z.ZodUnion) {
    // Fine when an option it's meant for takes it as it is; otherwise the closest one's keys.
    const reports = candidates(inner, value).map((option) => unknownKeys(option, value, path))
    return (
      reports.find((keys) => keys.length === 0) ??
      reports.toSorted((a, b) => a.length - b.length)[0] ??
      []
    )
  }
  if (!(inner instanceof z.ZodObject) || !isRecord(value)) return []
  const shape = inner.shape as Record<string, z.ZodType>
  return Object.entries(value).flatMap(([key, item]) =>
    Object.hasOwn(shape, key)
      ? unknownKeys(shape[key]!, item, `${path}${key}.`)
      : [`${path}${key}`],
  )
}

/**
 * Params checked as the bus checks them: no keys the schema doesn't declare, then the schema.
 * Returns the parsed params; throws `invalidParams`.
 */
export function validateParams(
  def: { id: string; schema?: z.ZodType | undefined },
  params: unknown,
): unknown {
  if (!def.schema) {
    if (params !== undefined) throw new CommandError('invalidParams', `${def.id} takes no params`)
    return undefined
  }
  const unknown = unknownKeys(def.schema, params)
  if (unknown.length > 0) {
    throw new CommandError(
      'invalidParams',
      `Invalid params for ${def.id}`,
      unknown.map((key) => `${key}: not a param of ${def.id}`),
    )
  }
  const parsed = def.schema.safeParse(params)
  if (!parsed.success) {
    throw new CommandError(
      'invalidParams',
      `Invalid params for ${def.id}`,
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(params)'}: ${issue.message}`),
    )
  }
  return parsed.data
}
