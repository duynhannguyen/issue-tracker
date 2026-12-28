"use client";

import { useId } from "react";
import {
  BADGE_PALETTES,
  type BadgeDefinition,
  type BadgeShape,
} from "@/lib/badgesConstants";
import { BadgeMotifArt } from "./BadgeMotifs";

type Props = {
  badge: Pick<
    BadgeDefinition,
    "ribbon" | "shape" | "palette" | "motif" | "sparkles" | "secret"
  >;
  unlocked: boolean;
  size?: number;
  showcase?: boolean;
};

function getRibbonFontSize(text: string): number {
  if (text.length >= 11) return 8.9;
  if (text.length >= 10) return 9.6;
  return 10.2;
}

function renderOuterShape(
  shape: BadgeShape,
  fill: string,
  extra?: { stroke?: string; strokeWidth?: number; strokeDasharray?: string; opacity?: number; filter?: string },
) {
  const common = {
    fill,
    stroke: extra?.stroke,
    strokeWidth: extra?.strokeWidth,
    strokeDasharray: extra?.strokeDasharray,
    opacity: extra?.opacity,
    filter: extra?.filter,
  };
  switch (shape) {
    case "circle":
      return <circle cx="63" cy="54" r="42" {...common} />;
    case "rosette":
      return <circle cx="63" cy="48" r="40" {...common} />;
    case "diamond":
      return <polygon points="63,5 111,53 63,101 15,53" {...common} />;
    case "star8":
      return (
        <>
          <rect x="28" y="18" width="70" height="70" rx="11" {...common} />
          <polygon points="63,4 112,53 63,102 14,53" {...common} />
        </>
      );
    case "hexagon":
      return (
        <polygon
          points="63,4 106,27 106,77 63,100 20,77 20,27"
          {...common}
        />
      );
    case "shield":
      return (
        <path
          d="M63,5 L107,19 C108,58 95,84 63,101 C31,84 18,58 19,19 Z"
          {...common}
        />
      );
    case "crest":
      return (
        <path
          d="M63,5 C76,5 89,12 103,19 C106,56 97,83 63,100 C29,83 20,56 23,19 C37,12 50,5 63,5 Z"
          {...common}
        />
      );
    case "squircle":
      return <rect x="19" y="11" width="88" height="86" rx="26" {...common} />;
    case "octagon":
      return (
        <polygon
          points="63,4 99,19 114,54 99,89 63,104 27,89 12,54 27,19"
          {...common}
        />
      );
  }
}

function renderInnerShape(shape: BadgeShape, fill: string) {
  switch (shape) {
    case "circle":
      return <circle cx="63" cy="54" r="35" fill={fill} />;
    case "rosette":
      return <circle cx="63" cy="48" r="33" fill={fill} />;
    case "diamond":
    case "star8":
      return <polygon points="63,12 104,53 63,94 22,53" fill={fill} />;
    case "hexagon":
      return (
        <polygon points="63,11 99,30 99,74 63,93 27,74 27,30" fill={fill} />
      );
    case "shield":
      return (
        <path
          d="M63,12 L100,24 C101,57 90,79 63,93 C36,79 25,57 26,24 Z"
          fill={fill}
        />
      );
    case "crest":
      return (
        <path
          d="M63,13 C74,13 85,18 96,24 C99,55 91,78 63,92 C35,78 27,55 30,24 C41,18 52,13 63,13 Z"
          fill={fill}
        />
      );
    case "squircle":
      return <rect x="26" y="18" width="74" height="72" rx="22" fill={fill} />;
    case "octagon":
      return (
        <polygon
          points="63,11 94,24 106,54 94,84 63,97 32,84 20,54 32,24"
          fill={fill}
        />
      );
  }
}

function Sparkle({
  cx,
  cy,
  scale = 1,
  fill = "#ffffff",
  delay = 0,
}: {
  cx: number;
  cy: number;
  scale?: number;
  fill?: string;
  delay?: number;
}) {
  return (
    <g
      className="badge-sparkle"
      style={{ animationDelay: `${delay}s` }}
    >
      <g transform={`translate(${cx} ${cy}) scale(${scale})`}>
        <path
          d="M0 -8.5 L2.2 -2.2 L8.5 0 L2.2 2.2 L0 8.5 L-2.2 2.2 L-8.5 0 L-2.2 -2.2 Z"
          fill={fill}
        />
      </g>
    </g>
  );
}

/** Deterministic twinkle offset so neighboring badges sparkle out of sync. */
function twinkleOffset(label: string): number {
  let sum = 0;
  for (let i = 0; i < label.length; i++) sum += label.charCodeAt(i);
  return ((sum % 12) * 0.27);
}

/** Tactile vector achievement badge with unique shape, color palette, and motif. */
const BadgeArt = ({ badge, unlocked, size = 112, showcase = false }: Props) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const pal = BADGE_PALETTES[badge.palette];

  const frameGradId = `bf-${uid}`;
  const innerGradId = `bi-${uid}`;
  const ribbonGradId = `br-${uid}`;
  const sheenGradId = `bsh-${uid}`;
  const clipId = `bc-${uid}`;
  const shadowId = `bs-${uid}`;

  const centerY = badge.shape === "rosette" ? 48 : 53;
  const ribbonLabel = !unlocked && badge.secret ? "SECRET" : unlocked ? badge.ribbon : "LOCKED";
  const fontSize = getRibbonFontSize(ribbonLabel);
  const baseDelay = twinkleOffset(badge.ribbon);

  const stateClass = showcase
    ? unlocked
      ? "badge-art badge-art-showcase"
      : "badge-art"
    : unlocked
      ? "badge-art badge-art-earned"
      : "badge-art badge-art-locked";

  const height = Math.round((size * 124) / 126);

  return (
    <span
      className="badge-wrap"
      style={{ width: size, height }}
      aria-hidden
    >
      {unlocked && (
        <svg
          viewBox="0 0 126 124"
          width={size}
          height={height}
          aria-hidden
          className={`badge-aura ${
            showcase ? "badge-aura-showcase" : "badge-aura-earned"
          }`}
        >
          {badge.shape === "rosette" && (
            <polygon points="40,70 86,70 86,116 63,104 40,116" fill={pal.glow} />
          )}
          {renderOuterShape(badge.shape, pal.glow)}
          {badge.shape === "rosette" ? (
            <path d="M22 69 Q63 75 104 69 L102 88 Q63 94 24 88 Z" fill={pal.glow} />
          ) : (
            <path d="M21 77 Q63 85 105 77 L103 99 Q63 108 23 99 Z" fill={pal.glow} />
          )}
        </svg>
      )}
      <svg
        viewBox="0 0 126 124"
        width={size}
        height={height}
        aria-hidden
        className={`shrink-0 select-none ${stateClass}`}
      >
      <defs>
        <linearGradient id={frameGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pal.frameTop} />
          <stop offset="100%" stopColor={pal.frameBottom} />
        </linearGradient>
        <linearGradient id={innerGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pal.innerTop} />
          <stop offset="100%" stopColor={pal.innerBottom} />
        </linearGradient>
        <linearGradient id={ribbonGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pal.ribbonTop} />
          <stop offset="100%" stopColor={pal.ribbonBottom} />
        </linearGradient>
        <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipId}>{renderInnerShape(badge.shape, "#000")}</clipPath>
        <filter id={shadowId} x="-22%" y="-22%" width="144%" height="144%">
          <feDropShadow
            dx="0"
            dy="3"
            stdDeviation="2.1"
            floodColor="#000000"
            floodOpacity="0.28"
          />
        </filter>
      </defs>

      {unlocked ? (
        <>
          {badge.shape === "rosette" && (
            <g filter={`url(#${shadowId})`}>
              <polygon points="40,70 86,70 86,116 63,104 40,116" fill={pal.tail} />
              <rect x="55" y="70" width="16" height="40" fill="#ffffff" opacity="0.82" />
            </g>
          )}

          {renderOuterShape(badge.shape, `url(#${frameGradId})`, {
            filter: `url(#${shadowId})`,
          })}
          {renderInnerShape(badge.shape, `url(#${innerGradId})`)}

          {/* Radial sunburst rays clipped inside the inner face */}
          <g clipPath={`url(#${clipId})`} opacity={pal.rayOpacity}>
            <g
              className={
                showcase
                  ? badge.shape === "rosette"
                    ? "badge-rays-spin-rosette"
                    : "badge-rays-spin"
                  : undefined
              }
            >
              <polygon points={`63,${centerY} 45,-12 81,-12`} fill={pal.rayColor} />
              <polygon points={`63,${centerY} 118,2 132,36`} fill={pal.rayColor} />
              <polygon points={`63,${centerY} 130,74 96,116`} fill={pal.rayColor} />
              <polygon points={`63,${centerY} 80,124 44,124`} fill={pal.rayColor} />
              <polygon points={`63,${centerY} 16,114 -4,72`} fill={pal.rayColor} />
              <polygon points={`63,${centerY} -4,34 24,0`} fill={pal.rayColor} />
            </g>
          </g>

          <g transform={badge.shape === "rosette" ? "translate(0 -5)" : undefined}>
            <BadgeMotifArt motif={badge.motif} shadowId={shadowId} />
          </g>

          {/* Glossy foil shimmer sweep clipped to the inner face */}
          <g clipPath={`url(#${clipId})`}>
            <rect
              x="26"
              y="0"
              width="34"
              height="124"
              fill={`url(#${sheenGradId})`}
              className={showcase ? "badge-sheen-showcase" : "badge-sheen"}
            />
          </g>

          {/* 4-point sparkles */}
          <Sparkle cx={33} cy={27} scale={0.9} delay={baseDelay} />
          {badge.sparkles >= 2 && (
            <Sparkle cx={91} cy={23} scale={0.68} fill="#fff9db" delay={baseDelay + 0.9} />
          )}
          {badge.sparkles >= 3 && (
            <Sparkle cx={96} cy={55} scale={0.55} fill="#fff9db" delay={baseDelay + 1.8} />
          )}

          {/* Folded bottom banner ribbon */}
          {badge.shape === "rosette" ? (
            <g filter={`url(#${shadowId})`}>
              <path d="M22 69 Q63 75 104 69 L102 88 Q63 94 24 88 Z" fill={`url(#${ribbonGradId})`} />
              <text
                x="63"
                y="83"
                textAnchor="middle"
                fontSize={fontSize}
                fontWeight="800"
                fill={pal.ribbonText}
              >
                {ribbonLabel}
              </text>
            </g>
          ) : (
            <g>
              <polygon points="10,83 29,78 29,99 10,103 18,92" fill={pal.tail} />
              <polygon points="116,83 97,78 97,99 116,103 108,92" fill={pal.tail} />
              <path
                d="M21 77 Q63 85 105 77 L103 99 Q63 108 23 99 Z"
                fill={`url(#${ribbonGradId})`}
                filter={`url(#${shadowId})`}
              />
              <text
                x="63"
                y="94.5"
                textAnchor="middle"
                fontSize={fontSize}
                fontWeight="800"
                fill={pal.ribbonText}
              >
                {ribbonLabel}
              </text>
            </g>
          )}
        </>
      ) : (
        <g opacity="0.58">
          {renderOuterShape(badge.shape, "rgba(128, 136, 150, 0.08)", {
            stroke: "var(--gray-8)",
            strokeWidth: 2.5,
            strokeDasharray: "6 4",
          })}
          <g opacity="0.32" style={{ filter: "grayscale(1)" }}>
            {badge.secret ? (
              <text
                x="63"
                y="63"
                textAnchor="middle"
                fontSize="36"
                fontWeight="800"
                fill="var(--gray-10)"
              >
                ?
              </text>
            ) : (
              <BadgeMotifArt motif={badge.motif} shadowId={shadowId} locked />
            )}
          </g>
          <rect
            x="28"
            y="80"
            width="70"
            height="19"
            rx="6"
            fill="var(--gray-5)"
            stroke="var(--gray-7)"
            strokeWidth="1"
          />
          <text
            x="63"
            y="93"
            textAnchor="middle"
            fontSize="9.2"
            fontWeight="700"
            fill="var(--gray-11)"
          >
            {ribbonLabel}
          </text>
        </g>
      )}
      </svg>
    </span>
  );
};

export default BadgeArt;
