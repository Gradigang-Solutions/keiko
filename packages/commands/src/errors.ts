export type CommandErrorCode =
  /** No command or query with that id. */
  | 'unknownCommand'
  /** A card, deck, topic… the params name doesn't exist (or is deleted). */
  | 'notFound'
  /** Params failed the schema. */
  | 'invalidParams'
  /** `isEnabled` returned false. */
  | 'unavailable'
  /** The actor may not call it (hidden from AI/MCP). */
  | 'forbidden'
  /** AI/MCP called a command whose changes must be proposed to the user. */
  | 'proposalRequired'
  /** Destructive command without the user's confirmation. */
  | 'confirmationRequired'
  /** The account asks for a sign-in from the last few minutes first (deleting the account). */
  | 'freshSignInRequired'
  /** The caller cancelled it while it ran (`signal`): nothing it did was kept. */
  | 'cancelled'
  /** The command ran and refused (a name clash, an invalid state…). */
  | 'failed'

/** Every refusal from the bus or a command. Serializable: `code`, `message`, optional `issues`. */
export class CommandError extends Error {
  override name = 'CommandError'
  readonly code: CommandErrorCode
  readonly issues: readonly string[]
  /** Structured detail for callers, e.g. `{ conflictWith }` when a shortcut is taken. */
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
