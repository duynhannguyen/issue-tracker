import axios from "axios";

/** Invites someone, or sends their invite again. */
export async function sendInvite(
  groupId: number,
  email: string
): Promise<{ url: string; emailSent: boolean }> {
  const { data } = await axios.post(`/api/groups/${groupId}/invitations`, {
    email,
  });
  return data;
}
