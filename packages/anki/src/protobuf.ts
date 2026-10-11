import { strFromU8 } from 'fflate'

/**
 * A protobuf message read field by field: just what Anki's messages need (varints, floats,
 * strings, nested and packed fields). Field numbers come from Anki's `.proto` files.
 */
export class ProtoMessage {
  readonly #fields = new Map<number, (bigint | Uint8Array)[]>()

  constructor(bytes: Uint8Array) {
    let at = 0
    const varint = () => {
      let value = 0n
      for (let shift = 0n; ; shift += 7n) {
        if (at >= bytes.length) throw new ProtoError('Truncated varint')
        const byte = bytes[at++]!
        value |= BigInt(byte & 0x7f) << shift
        if (byte < 0x80) return value
      }
    }
    const take = (length: number) => {
      if (at + length > bytes.length) throw new ProtoError('Truncated field')
      const value = bytes.subarray(at, at + length)
      at += length
      return value
    }
    while (at < bytes.length) {
      const key = Number(varint())
      const field = key >>> 3
      const wire = key & 7
      const value =
        wire === 0
          ? varint()
          : wire === 1
            ? take(8)
            : wire === 2
              ? take(Number(varint()))
              : wire === 5
                ? take(4)
                : null
      if (value === null) throw new ProtoError(`Unsupported wire type ${wire}`)
      const list = this.#fields.get(field)
      if (list) list.push(value)
      else this.#fields.set(field, [value])
    }
  }

  has(field: number): boolean {
    return this.#fields.has(field)
  }

  /** The last value of a varint field (int32, int64, uint32, enum), 0 when absent. */
  int(field: number): number {
    const value = this.#fields.get(field)?.at(-1)
    return typeof value === 'bigint' ? Number(BigInt.asIntN(64, value)) : 0
  }

  bool(field: number): boolean {
    return this.int(field) !== 0
  }

  string(field: number): string {
    const value = this.#fields.get(field)?.at(-1)
    return value instanceof Uint8Array ? strFromU8(value) : ''
  }

  bytes(field: number): Uint8Array | null {
    const value = this.#fields.get(field)?.at(-1)
    return value instanceof Uint8Array ? value : null
  }

  message(field: number): ProtoMessage | null {
    const value = this.bytes(field)
    return value ? new ProtoMessage(value) : null
  }

  messages(field: number): ProtoMessage[] {
    return (this.#fields.get(field) ?? []).flatMap((value) =>
      value instanceof Uint8Array ? [new ProtoMessage(value)] : [],
    )
  }

  /** A float field, 0 when absent. */
  float(field: number): number {
    const value = this.bytes(field)
    return value && value.length === 4 ? readFloats(value)[0]! : 0
  }

  /** A repeated float field, packed or not. */
  floats(field: number): number[] {
    return (this.#fields.get(field) ?? []).flatMap((value) =>
      value instanceof Uint8Array ? readFloats(value) : [],
    )
  }
}

/** Little-endian float32s, rounded to the precision they were written with. */
function readFloats(bytes: Uint8Array): number[] {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const values: number[] = []
  for (let at = 0; at + 4 <= bytes.length; at += 4) {
    values.push(Number(data.getFloat32(at, true).toPrecision(7)))
  }
  return values
}

export class ProtoError extends Error {
  override name = 'ProtoError'
}
