export type CommandErrorCode =
  /** No command or query with that id. */
  | 'notFound'
  /** Params failed the schema. */
  | 'invalidParams'
  /** `isEnabled` returned false. */
  | 'unavailable'
  /** The actor may not call it (hidden from AI/MCP). */
  | 'forbidden'
  /** AI/MCP called a command whose changes must be proposed to the user. */
  | 'proposalRequired'
  /** A sync rebase is in progress; data-changing commands wait. */
  | 'syncLocked'
  /** Destructive command without the user's confirmation. */
  | 'confirmationRequired'
  /** The command ran and refused (target missing, invalid state…). */
  | 'failed'

/** Every refusal from the bus or a command. Serializable: `code`, `message`, optional `issues`. */
export class CommandError extends Error {
  override name = 'CommandError'
  readonly code: CommandErrorCode
  readonly issues: readonly string[]

  constructor(code: CommandErrorCode, message: string, issues: readonly string[] = []) {
    super(message)
    this.code = code
    this.issues = issues
  }

  toJSON() {
    return { code: this.code, message: this.message, issues: this.issues }
  }
}
