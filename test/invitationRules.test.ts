import { describe, expect, it } from "vitest";
import {
  getInvitationView,
  maskEmail,
  normalizeEmail,
} from "@/lib/invitations";

it("normalizes emails so that case and spaces never matter", () => {
  expect(normalizeEmail("  Hoa@Gmail.COM ")).toBe("hoa@gmail.com");
});

it("masks emails but keeps them recognizable", () => {
  expect(maskEmail("nhan@gmail.com")).toBe("n***@gmail.com");
  expect(maskEmail("a@b.co")).toBe("a***@b.co");
});

describe("getInvitationView", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const later = new Date("2026-12-23T10:00:00Z");
  const earlier = new Date("2026-12-21T10:00:00Z");
  const view = ({
    status = "PENDING",
    expiresAt = later,
    userEmail = "hoa@gmail.com",
    isMember = false,
  }: {
    status?: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELED";
    expiresAt?: Date;
    userEmail?: string | null;
    isMember?: boolean;
  }) =>
    getInvitationView({
      invitation: { status, expiresAt, email: "hoa@gmail.com" },
      userEmail,
      isMember,
      now,
    });

  it.each([
    ["the invited person can answer", {}, "PENDING"],
    ["email case does not matter", { userEmail: "HOA@gmail.com" }, "PENDING"],
    ["signed-out visitors sign in first", { userEmail: null }, "SIGNED_OUT"],
    ["another account can't answer", { userEmail: "ben@gmail.com" }, "WRONG_ACCOUNT"],
    ["it has expired", { expiresAt: earlier }, "UNAVAILABLE"],
    ["it expires at this very moment", { expiresAt: now }, "UNAVAILABLE"],
    ["expired wins over signed out", { expiresAt: earlier, userEmail: null }, "UNAVAILABLE"],
    ["it was declined", { status: "DECLINED" }, "UNAVAILABLE"],
    ["it was canceled", { status: "CANCELED" }, "UNAVAILABLE"],
    ["it was accepted", { status: "ACCEPTED", expiresAt: earlier, isMember: true }, "ACCEPTED"],
    ["it was accepted, then they left", { status: "ACCEPTED", isMember: false }, "UNAVAILABLE"],
  ] as const)("%s", (_, input, expected) => {
    expect(view(input)).toBe(expected);
  });
});
