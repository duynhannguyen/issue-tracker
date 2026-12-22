import { vi } from "vitest";

vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => null) }));

// `after` only works inside a real request. `runAfter` runs what it was given.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: vi.fn(),
}));
