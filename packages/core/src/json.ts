/** Plain serializable data: what params, results, event data and rows are made of. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
