// The Go API serializes positive signed 64-bit Snowflakes as strings.
// Never convert an already rounded, unsafe JS number back into an ID.
export function publicId(value: unknown): string | null {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value
  if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id)) return null
  if (id.length === 19 && id > '9223372036854775807') return null
  return id
}
