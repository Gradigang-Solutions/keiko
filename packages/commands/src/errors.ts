export type CommandErrorCode =
  | 'unknownCommand'
  /** Deleted counts as not found. */
  | 'notFound'
  | 'invalidParams'
  | 'unavailable'
  | 'forbidden'
  | 'proposalRequired'
  | 'confirmationRequired'
  | 'freshSignInRequired'
  | 'cancelled'
  | 'newerVersion'
  /** The command ran and refused (a name clash, an invalid state…). */
  | 'failed'

export class CommandError extends Error {
  override name = 'CommandError'
  readonly code: CommandErrorCode
  readonly issues: readonly string[]
  /** E.g. `{ conflictWith }` when a shortcut is taken. */
  readonly data: Readonly<Record<string, string>> | undefined

  constructor(
    code: CommandErrorCode,
    message: string,
    issues: readonly string[] = [],
    data?: Readonly<Record<string, string>>,
  ) {
    super(message)
    this.code = code
    this.issues = issues
    this.data = data
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      issues: this.issues,
      ...(this.data ? { data: this.data } : {}),
    }
  }
}
