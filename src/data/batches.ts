/** Bound the number of requests or serialized records in a group. */
export function* batches<T>(records: readonly T[], size: number): IterableIterator<T[]> {
  for (let start = 0; start < records.length; start += size) yield records.slice(start, start + size);
}
