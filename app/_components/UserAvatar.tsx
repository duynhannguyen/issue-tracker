import { Avatar } from "@radix-ui/themes";
import type { AvatarFrameTierId } from "@/lib/badgesConstants";
import { firstLetter } from "../helper/firstLetter";

type Props = {
  name?: string | null;
  image?: string | null;
  size?: "1" | "2" | "3";
  frameTier?: AvatarFrameTierId;
};

/**
 * The person's picture, or the first letter of their name. Always next to the
 * name in words, so screen readers skip it.
 */
const UserAvatar = ({
  name,
  image,
  size = "1",
  frameTier = "starter",
}: Props) => {
  const avatar = (
    <Avatar
      src={image ?? undefined}
      alt=""
      fallback={firstLetter(name)}
      size={size}
      radius="full"
    />
  );

  if (frameTier === "starter") {
    return (
      <span aria-hidden className="flex shrink-0">
        {avatar}
      </span>
    );
  }

  if (frameTier === "legend") {
    return (
      <span aria-hidden className="avatar-frame">
        <span className="avatar-frame-legend-ring" />
        <span className="avatar-frame-inner">{avatar}</span>
      </span>
    );
  }

  return (
    <span aria-hidden className={`avatar-frame avatar-frame-${frameTier}`}>
      <span className="avatar-frame-inner">{avatar}</span>
    </span>
  );
};

export default UserAvatar;
