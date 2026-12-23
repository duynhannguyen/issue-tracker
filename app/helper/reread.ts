import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Loads queries again after a change, so that no older answer can win. */
export async function reread(queryClient: QueryClient, queryKey: QueryKey) {
  // `invalidateQueries` restarts a running load only if the query has data. It
  // would keep a first load (also "Show older activity"), whose answer may be
  // from before the change, so those are cancelled here. Only those: cancelling
  // a reload would let a save that waits for it go on with the old data.
  await queryClient.cancelQueries({
    queryKey,
    predicate: (query) => query.state.data === undefined,
  });
  await queryClient.invalidateQueries({ queryKey });
}
