import { Avatar } from "@radix-ui/themes";

type Props = {
  name?: string | null;
  image?: string | null;
  size?: "1" | "2";
};

/** The person's picture, or the first letter of their name. */
const UserAvatar = ({ name, image, size = "1" }: Props) => (
  <Avatar
    src={image ?? undefined}
    fallback={name?.[0]?.toUpperCase() ?? "?"}
    size={size}
    radius="full"
  />
);

export default UserAvatar;
