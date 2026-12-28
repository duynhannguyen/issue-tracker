import type { BadgeShowcaseItem } from "@/lib/badges";
import { BADGE_PALETTES, type BadgeShape } from "@/lib/badgesConstants";

type Props = {
  badges: BadgeShowcaseItem[];
  size?: number;
};

function renderMiniShape(shape: BadgeShape, fill: string) {
  switch (shape) {
    case "circle":
    case "rosette":
      return <circle cx="12" cy="12" r="9.5" fill={fill} />;
    case "diamond":
      return <polygon points="12,1.5 22.5,12 12,22.5 1.5,12" fill={fill} />;
    case "star8":
      return (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" fill={fill} />
          <polygon points="12,1.5 22.5,12 12,22.5 1.5,12" fill={fill} />
        </>
      );
    case "hexagon":
      return (
        <polygon points="12,1.5 21,6.5 21,17.5 12,22.5 3,17.5 3,6.5" fill={fill} />
      );
    case "shield":
    case "crest":
      return (
        <path
          d="M12,2 L21,5.5 C21.2,13.5 18.5,19 12,22.5 C5.5,19 2.8,13.5 3,5.5 Z"
          fill={fill}
        />
      );
    case "squircle":
      return <rect x="2.5" y="2.5" width="19" height="19" rx="6" fill={fill} />;
    case "octagon":
      return (
        <polygon
          points="12,1.5 19.5,4.5 22.5,12 19.5,19.5 12,22.5 4.5,19.5 1.5,12 4.5,4.5"
          fill={fill}
        />
      );
  }
}

/** Compact colored badge silhouettes displayed inline next to a member's name. */
const BadgeMiniIcons = ({ badges, size = 16 }: Props) => {
  if (badges.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {badges.map((badge) => {
        const pal = BADGE_PALETTES[badge.palette];
        return (
          <svg
            key={badge.id}
            viewBox="0 0 24 24"
            width={size}
            height={size}
            role="img"
            aria-label={badge.title}
            className="shrink-0"
          >
            <title>{badge.title}</title>
            {renderMiniShape(badge.shape, pal.frameBottom)}
            <g transform="translate(12 12) scale(0.78) translate(-12 -12)">
              {renderMiniShape(badge.shape, pal.innerTop)}
            </g>
            <path
              d="M12 6.5 L13.4 10.4 L17.3 11.8 L13.4 13.2 L12 17.1 L10.6 13.2 L6.7 11.8 L10.6 10.4 Z"
              fill="#fff9db"
            />
          </svg>
        );
      })}
    </span>
  );
};

export default BadgeMiniIcons;
