// API 응답 상한(기본 1000)에 잘려 일부만 처리하지 않도록 나눠 읽는다.
const PAGE_SIZE = 500;

/** range 조회를 끝까지 반복한다. 한 번이라도 실패하면 message 로 throw 한다. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  message: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error || !data) throw new Error(message);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}
