import { Avatar } from "@radix-ui/themes";
import { firstLetter } from "../helper/firstLetter";

type Props = {
  name?: string | null;
  image?: string | null;
  size?: "1" | "2";
};

/**
 * The person's picture, or the first letter of their name. Always next to the
 * name in words, so screen readers skip it.
 */
const UserAvatar = ({ name, image, size = "1" }: Props) => (
  <span aria-hidden className="flex shrink-0">
    <Avatar
      src={image ?? undefined}
      alt=""
      fallback={firstLetter(name)}
      size={size}
      radius="full"
    />
  </span>
);

export default UserAvatar;
