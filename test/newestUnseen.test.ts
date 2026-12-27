import { describe, expect, it } from "vitest";
import { newestUnseen } from "@/app/_notifications/newestUnseen";
import type { NotificationDto } from "@/lib/notifications";

const notification = (id: number, read = false): NotificationDto => ({
  id,
  issueId: 1,
  issueTitle: "T",
  actorName: "Ben",
  read,
  createdAt: "2026-12-22T00:00:00.000Z",
  kind: "COMMENT",
  reason: "ACTIVITY",
});

describe("newestUnseen", () => {
  const old = [notification(2), notification(1, true)];

  it("finds nothing when there is no earlier list to compare with", () => {
    expect(newestUnseen(undefined, old)).toBeNull();
  });

  it("finds a new unread notification", () => {
    const added = notification(3);
    expect(newestUnseen(old, [added, ...old])).toBe(added);
  });

  it("finds the first notification after an empty list", () => {
    const added = notification(1);
    expect(newestUnseen([], [added])).toBe(added);
  });

  it("ignores a new notification that is already read", () => {
    expect(newestUnseen(old, [notification(3, true), ...old])).toBeNull();
  });

  it("ignores unread notifications that were listed before", () => {
    expect(newestUnseen(old, old)).toBeNull();
  });

  it("takes the one with the largest id out of two new ones", () => {
    const newer = notification(4);
    // The list is sorted by time, which may not be the order of the ids.
    expect(newestUnseen(old, [notification(3), newer, ...old])).toBe(newer);
  });
});
