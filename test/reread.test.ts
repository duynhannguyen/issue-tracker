import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { reread } from "@/app/_realtime/reread";

/** A query on screen, whose loads stay open until the test answers them. */
function watchActivity() {
  const client = new QueryClient();
  const answers: ((value: string) => void)[] = [];
  const observer = new QueryObserver<string>(client, {
    queryKey: ["activity", 1, 50],
    queryFn: () => new Promise<string>((resolve) => answers.push(resolve)),
  });
  observer.subscribe(() => {});
  const data = () => observer.getCurrentResult().data;
  const loads = (count: number) =>
    vi.waitFor(() => expect(answers).toHaveLength(count));
  return { client, answers, data, loads };
}

describe("reread", () => {
  it("starts a first load again, as its answer may be from before", async () => {
    const { client, answers, data, loads } = watchActivity();

    const done = reread(client, ["activity", 1]);
    await loads(2);
    answers[0]("before the change");
    answers[1]("after the change");
    await done;

    expect(data()).toBe("after the change");
  });

  it("keeps someone who waits for a reload waiting for the newer one", async () => {
    const { client, answers, data, loads } = watchActivity();
    answers[0]("first");
    await vi.waitFor(() => expect(data()).toBe("first"));
    // A save does this, and unlocks its form when it is done.
    let dataWhenSaveWentOn: string | undefined;
    const save = client
      .invalidateQueries({ queryKey: ["activity", 1] })
      .then(() => (dataWhenSaveWentOn = data()));
    await loads(2);

    const done = reread(client, ["activity", 1]);
    await loads(3);
    answers[2]("with the save and the signal");
    await Promise.all([save, done]);

    expect(dataWhenSaveWentOn).toBe("with the save and the signal");
  });
});
