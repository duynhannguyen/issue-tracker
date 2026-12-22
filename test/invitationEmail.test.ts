import nodemailer from "nodemailer";
import { beforeEach, expect, it, vi } from "vitest";
import { sendInvitationEmail } from "@/lib/invitationEmail";

vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));

const sendMail = vi.fn();
beforeEach(() => {
  sendMail.mockReset();
  vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);
});

const invite = {
  to: "hoa@test.dev",
  groupName: "Mobile <b>App</b>",
  inviterName: "Lan",
  url: "http://localhost:3000/invite/abc",
};

it("names the inviter and the group, links to the invite, and escapes names", async () => {
  await sendInvitationEmail(invite);
  const { to, subject, html } = sendMail.mock.calls[0][0];
  expect(to).toBe("hoa@test.dev");
  expect(subject).toBe(
    "Lan invited you to Mobile <b>App</b> on Issue Tracker"
  );
  expect(html).toContain('href="http://localhost:3000/invite/abc"');
  expect(html).toContain("Mobile &lt;b&gt;App&lt;/b&gt;");
});

it("reports a failed delivery to the caller", async () => {
  sendMail.mockRejectedValue(new Error("SMTP down"));
  await expect(sendInvitationEmail(invite)).rejects.toThrow("SMTP down");
});
