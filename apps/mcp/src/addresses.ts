import { Resolver } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP, isIPv6 } from 'node:net'

const inside = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  inside.addSubnet(address, prefix)
for (const [address, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  inside.addSubnet(address, prefix, 'ipv6')

const global6 = new BlockList()
global6.addSubnet('2000::', 3, 'ipv6')

const isPublic = (address: string) =>
  isIPv6(address)
    ? global6.check(address, 'ipv6') && !inside.check(address, 'ipv6')
    : isIP(address) === 4 && !inside.check(address)

export interface ImageNet {
  resolve(host: string): Promise<string[]>
  get(
    url: URL,
    address: string,
    signal: AbortSignal,
  ): Promise<{
    status: number
    location: string | null
    body: AsyncIterable<Uint8Array>
    close(): void
  }>
}

export const internet: ImageNet = {
  async resolve(host) {
    const resolver = new Resolver({ timeout: 3000, tries: 2 })
    const found = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)])
    return found.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
  },
  get: (url, address, signal) =>
    new Promise((resolve, reject) => {
      const family = isIPv6(address) ? 6 : 4
      request(
        url,
        {
          agent: false,
          signal,
          headers: { accept: 'image/*', 'user-agent': 'Keiko' },
          lookup: (_host, options, done) =>
            options.all ? done(null, [{ address, family }]) : done(null, address, family),
        },
        (response) =>
          resolve({
            status: response.statusCode ?? 0,
            location: response.headers.location ?? null,
            body: response,
            close: () => response.destroy(),
          }),
      )
        .on('error', reject)
        .end()
    }),
}

export class AddressError extends Error {}

const REDIRECTS = 3
const unreachable = () => new AddressError("couldn't be fetched")

function checkedUrl(written: string, base?: URL): URL {
  const url = URL.canParse(written, base) ? new URL(written, base) : null
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password)
    throw new AddressError('give an https address, on the usual port and without a user name')
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')))
    throw new AddressError('give an address by name, not by number')
  return url
}

const orAborted = <T>(work: Promise<T>, signal: AbortSignal): Promise<T> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(unreachable())
    signal.addEventListener('abort', () => reject(unreachable()), { once: true })
    work.then(resolve, reject)
  })

export async function fetchAddress(
  net: ImageNet,
  written: string,
  {
    maxBytes,
    signal,
    received,
  }: { maxBytes: number; signal: AbortSignal; received(size: number): void },
): Promise<Uint8Array> {
  let url = checkedUrl(written)
  try {
    for (let hop = 0; hop <= REDIRECTS; hop++) {
      if (signal.aborted) throw unreachable()
      const addresses = await orAborted(net.resolve(url.hostname), signal)
      const [address] = addresses
      if (!address || !addresses.every(isPublic)) throw unreachable()
      const answer = await orAborted(net.get(url, address, signal), signal)
      try {
        if (answer.status >= 300 && answer.status < 400 && answer.location) {
          url = checkedUrl(answer.location, url)
          continue
        }
        if (answer.status !== 200) throw unreachable()
        const parts: Uint8Array[] = []
        let size = 0
        for await (const part of answer.body) {
          size += part.length
          received(part.length)
          if (signal.aborted) throw unreachable()
          if (size > maxBytes) throw new AddressError(`is larger than ${maxBytes / 1024 ** 2} MB`)
          parts.push(part)
        }
        return new Uint8Array(Buffer.concat(parts))
      } finally {
        answer.close()
      }
    }
  } catch (error) {
    throw error instanceof AddressError ? error : unreachable()
  }
  throw unreachable()
}
