// Several customers at once: one after the other, then say how many it really worked for.
export async function forEachCustomer(ids: string[], act: (id: string) => Promise<boolean>): Promise<{ done: number; note: string }> {
  let done = 0;
  for (const id of ids) if (await act(id)) done += 1;
  const missed = ids.length - done;
  return { done, note: missed ? ` ${missed} did not work.` : "" };
}
