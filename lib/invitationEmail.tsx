import { render } from "@react-email/render";
import EmailTemplate from "@/app/_components/EmailTemplate";
import { sendMail } from "./mail";

/** Rejects when the email can't be sent, so the caller can tell the owner. */
export async function sendInvitationEmail({
  to,
  groupName,
  inviterName,
  url,
}: {
  to: string;
  groupName: string;
  inviterName: string;
  url: string;
}): Promise<void> {
  await sendMail({
    to,
    subject: `${inviterName} invited you to ${groupName} on Issue Tracker`,
    body: await render(
      <EmailTemplate groupName={groupName} inviterName={inviterName} url={url} />
    ),
  });
}
