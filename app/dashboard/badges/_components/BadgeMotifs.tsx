import type { BadgeMotif } from "@/lib/badgesConstants";

type MotifProps = {
  motif: BadgeMotif;
  shadowId: string;
  locked?: boolean;
};

/** Hand-crafted multi-layer vector motifs so every badge has its own identity. */
export const BadgeMotifArt = ({ motif, shadowId, locked }: MotifProps) => {
  const g = locked ? undefined : `url(#${shadowId})`;

  switch (motif) {
    case "check":
      return (
        <g filter={g}>
          <path
            d="M43 56 L57 70 L84 39"
            fill="none"
            stroke="#000"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0 3)"
            opacity="0.22"
          />
          <path
            d="M43 56 L57 70 L84 39"
            fill="none"
            stroke="#ffffff"
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M43 54.5 L57 68.5 L84 37.5"
            fill="none"
            stroke="#fffde7"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </g>
      );

    case "doubleCheck":
      return (
        <g filter={g} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M35 55 L46 66 L68 41" stroke="#fff3e0" strokeWidth="8.5" />
          <path d="M51 55 L62 66 L87 38" stroke="#ffffff" strokeWidth="8.5" />
        </g>
      );

    case "target":
      return (
        <g filter={g}>
          <circle cx="63" cy="53" r="22" fill="#ffffff" />
          <circle cx="63" cy="53" r="15" fill="#e03131" />
          <circle cx="63" cy="53" r="8.5" fill="#ffffff" />
          <circle cx="63" cy="53" r="4" fill="#ffd43b" />
          <line
            x1="79"
            y1="37"
            x2="64"
            y2="52"
            stroke="#1e293b"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <polygon points="84,32 76,34 82,40" fill="#ffd43b" />
        </g>
      );

    case "dumbbell":
      return (
        <g filter={g} transform="rotate(-18 63 53)">
          <rect x="47" y="49" width="32" height="8" rx="3" fill="#e2e8f0" />
          <rect x="35" y="37" width="12" height="32" rx="4" fill="#1e293b" />
          <rect x="39" y="33" width="6" height="40" rx="3" fill="#334155" />
          <rect x="79" y="37" width="12" height="32" rx="4" fill="#1e293b" />
          <rect x="81" y="33" width="6" height="40" rx="3" fill="#334155" />
          <rect x="40" y="38" width="2.5" height="30" rx="1" fill="#64748b" opacity="0.6" />
          <rect x="82" y="38" width="2.5" height="30" rx="1" fill="#64748b" opacity="0.6" />
        </g>
      );

    case "trophy":
      return (
        <g filter={g}>
          <path
            d="M45 36 H37 C37 48 43 52 47 52 M81 36 H89 C89 48 83 52 79 52"
            fill="none"
            stroke="#fff3bf"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path d="M44 30 H82 V46 C82 57 73 63 63 63 C53 63 44 57 44 46 Z" fill="#fff3bf" />
          <path d="M48 33 H54 V46 C54 53 56 58 59 60 C52 59 48 53 48 46 Z" fill="#ffffff" opacity="0.7" />
          <rect x="59" y="61" width="8" height="9" fill="#ffe066" />
          <rect x="49" y="68" width="28" height="7" rx="3" fill="#ffffff" />
          <path
            d="M63 39 L65.3 43.8 L70.5 44.5 L66.7 48 L67.7 53 L63 50.5 L58.3 53 L59.3 48 L55.5 44.5 L60.7 43.8 Z"
            fill="#f59f00"
          />
        </g>
      );

    case "crown":
      return (
        <g filter={g}>
          <path
            d="M36 66 L31 39 L49 51 L63 30 L77 51 L95 39 L90 66 Z"
            fill="#ffd43b"
            stroke="#fff3bf"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="36" y="61" width="54" height="9" rx="3" fill="#e69500" />
          <circle cx="31" cy="36" r="4" fill="#fff3bf" />
          <circle cx="63" cy="27" r="5" fill="#fff3bf" />
          <circle cx="95" cy="36" r="4" fill="#fff3bf" />
          <polygon points="63,46 67,52 63,58 59,52" fill="#ff6b6b" />
          <circle cx="48" cy="65.5" r="2.2" fill="#fff3bf" />
          <circle cx="63" cy="65.5" r="2.4" fill="#74c0fc" />
          <circle cx="78" cy="65.5" r="2.2" fill="#fff3bf" />
        </g>
      );

    case "mirror":
      return (
        <g filter={g}>
          <circle cx="63" cy="52" r="19" fill="#ffffff" opacity="0.92" />
          <circle cx="63" cy="52" r="13" fill="#0d9488" />
          <path
            d="M57 52 L61 56 L70 46"
            fill="none"
            stroke="#fff3bf"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M52 38 A17 17 0 0 1 73 36"
            fill="none"
            stroke="#c3fae8"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      );

    case "hatTrick":
      return (
        <g filter={g}>
          <path
            d="M63 26 L68.5 39.5 L83 40.5 L72 49.5 L75.5 64 L63 56.5 L50.5 64 L54 49.5 L43 40.5 L57.5 39.5 Z"
            fill="#ffffff"
          />
          <circle cx="41" cy="63" r="6" fill="#fff3bf" />
          <circle cx="85" cy="63" r="6" fill="#fff3bf" />
          <circle cx="63" cy="46" r="4.5" fill="#f59f00" />
        </g>
      );

    case "rocket":
      return (
        <g filter={g} transform="rotate(30 63 53)">
          <path d="M56 66 L63 79 L70 66 Z" fill="#ffe066" />
          <path d="M59 66 L63 74 L67 66 Z" fill="#fff9db" />
          <path d="M47 64 L54 52 V64 Z" fill="#e03131" />
          <path d="M79 64 L72 52 V64 Z" fill="#e03131" />
          <path d="M63 24 C74 34, 74 52, 71 65 H55 C52 52, 52 34, 63 24 Z" fill="#ffffff" />
          <path d="M63 24 C68 29, 70 34, 71 38 H55 C56 34, 58 29, 63 24 Z" fill="#ff6b6b" />
          <circle cx="63" cy="47" r="6" fill="#339af0" stroke="#e7f5ff" strokeWidth="2.5" />
        </g>
      );

    case "spark":
      return (
        <g filter={g}>
          <path
            d="M63 23 L70 46 L93 53 L70 60 L63 83 L56 60 L33 53 L56 46 Z"
            fill="#ffffff"
          />
          <circle cx="63" cy="53" r="7" fill="#ffd43b" />
          <path d="M43 31 L45 36 L50 38 L45 40 L43 45 L41 40 L36 38 L41 36 Z" fill="#fff3bf" />
        </g>
      );

    case "note":
      return (
        <g filter={g}>
          <rect x="42" y="29" width="42" height="47" rx="6" fill="#ffffff" />
          <rect x="42" y="29" width="42" height="10" rx="5" fill="#74c0fc" />
          <g stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round">
            <line x1="50" y1="48" x2="76" y2="48" />
            <line x1="50" y1="57" x2="76" y2="57" />
            <line x1="50" y1="66" x2="66" y2="66" />
          </g>
        </g>
      );

    case "pencilNote":
      return (
        <g filter={g}>
          <rect
            x="40"
            y="30"
            width="38"
            height="44"
            rx="5"
            fill="#ffffff"
            transform="rotate(-6 59 52)"
          />
          <g transform="rotate(-6 59 52)" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round">
            <line x1="47" y1="41" x2="70" y2="41" />
            <line x1="47" y1="50" x2="71" y2="50" />
            <line x1="47" y1="59" x2="62" y2="59" />
          </g>
          <g transform="translate(76 52) rotate(36)">
            <rect x="-6" y="-20" width="12" height="28" rx="1.5" fill="#ffd43b" />
            <rect x="-6" y="-20" width="4" height="28" fill="#ffe885" />
            <rect x="-6" y="-26" width="12" height="7" rx="2.5" fill="#ff8787" />
            <rect x="-6" y="-20" width="12" height="3.5" fill="#adb5bd" />
            <polygon points="-6,8 6,8 0,19" fill="#f5d0a9" />
            <polygon points="-2.5,14.5 2.5,14.5 0,19" fill="#343a40" />
          </g>
        </g>
      );

    case "blueprint":
      return (
        <g filter={g}>
          <rect x="38" y="31" width="50" height="40" rx="5" fill="#e7f5ff" stroke="#ffffff" strokeWidth="2.5" />
          <g stroke="#74c0fc" strokeWidth="1.5">
            <line x1="50" y1="31" x2="50" y2="71" />
            <line x1="63" y1="31" x2="63" y2="71" />
            <line x1="76" y1="31" x2="76" y2="71" />
            <line x1="38" y1="44" x2="88" y2="44" />
            <line x1="38" y1="57" x2="88" y2="57" />
          </g>
          <rect x="44" y="38" width="14" height="12" rx="2" fill="#339af0" />
          <rect x="64" y="50" width="18" height="14" rx="2" fill="#ffd43b" />
        </g>
      );

    case "feather":
      return (
        <g filter={g} transform="rotate(28 63 52)">
          <path
            d="M63 22 C76 32, 77 53, 63 68 C49 53, 50 32, 63 22 Z"
            fill="#ffffff"
          />
          <path
            d="M63 26 V78"
            stroke="#7048e8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path d="M53 45 L63 40 M73 48 L63 43 M55 56 L63 52" stroke="#d0bfff" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    case "ribbonTag":
      return (
        <g filter={g} transform="rotate(-14 63 52)">
          <path d="M40 36 H68 L86 52 L68 68 H40 Z" fill="#ffffff" />
          <circle cx="50" cy="52" r="4.5" fill="#0ca678" />
          <line x1="59" y1="48" x2="73" y2="48" stroke="#63e6be" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="59" y1="56" x2="70" y2="56" stroke="#96f2d7" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );

    case "calendar":
      return (
        <g filter={g}>
          <rect x="40" y="31" width="46" height="40" rx="7" fill="#ffffff" />
          <rect x="40" y="31" width="46" height="14" rx="6" fill="#e03131" />
          <rect x="49" y="26" width="5" height="9" rx="2.5" fill="#6e3500" />
          <rect x="72" y="26" width="5" height="9" rx="2.5" fill="#6e3500" />
          <g fill="#f59f00">
            <rect x="48" y="51" width="7" height="6" rx="1.5" />
            <rect x="59.5" y="51" width="7" height="6" rx="1.5" />
            <rect x="71" y="51" width="7" height="6" rx="1.5" fill="#e2e8f0" />
            <rect x="48" y="60" width="7" height="6" rx="1.5" fill="#e2e8f0" />
            <rect x="59.5" y="60" width="7" height="6" rx="1.5" />
          </g>
        </g>
      );

    case "sliders":
      return (
        <g filter={g} strokeLinecap="round">
          <line x1="41" y1="40" x2="85" y2="40" stroke="#fff3bf" strokeWidth="5" />
          <line x1="41" y1="53" x2="85" y2="53" stroke="#fff3bf" strokeWidth="5" />
          <line x1="41" y1="66" x2="85" y2="66" stroke="#fff3bf" strokeWidth="5" />
          <circle cx="53" cy="40" r="6.5" fill="#ffffff" stroke="#d9480f" strokeWidth="2.5" />
          <circle cx="74" cy="53" r="6.5" fill="#ffffff" stroke="#d9480f" strokeWidth="2.5" />
          <circle cx="57" cy="66" r="6.5" fill="#ffffff" stroke="#d9480f" strokeWidth="2.5" />
        </g>
      );

    case "clock":
      return (
        <g filter={g}>
          <circle cx="63" cy="53" r="22" fill="#ffffff" />
          <circle cx="63" cy="53" r="17" fill="#e6fcf5" />
          <path d="M63 53 L63 40 M63 53 L73 58" stroke="#099268" strokeWidth="4" strokeLinecap="round" />
          <circle cx="63" cy="53" r="3" fill="#099268" />
        </g>
      );

    case "stopwatch":
      return (
        <g filter={g}>
          <rect x="57" y="21" width="12" height="6" rx="2.5" fill="#ffd43b" />
          <rect x="61" y="25" width="4" height="5" fill="#e69500" />
          <rect x="79" y="28" width="7" height="5" rx="2" fill="#ffd43b" transform="rotate(42 82 30)" />
          <circle cx="63" cy="53" r="24" fill="#ffd43b" />
          <circle cx="63" cy="53" r="19" fill="#f8fafc" />
          <path d="M63 53 L63 36 A17 17 0 0 1 78 61 Z" fill="#63e6be" opacity="0.6" />
          <g stroke="#0f766e" strokeWidth="2.2" strokeLinecap="round">
            <line x1="63" y1="37" x2="63" y2="40" />
            <line x1="63" y1="66" x2="63" y2="69" />
            <line x1="47" y1="53" x2="50" y2="53" />
            <line x1="76" y1="53" x2="79" y2="53" />
          </g>
          <line x1="63" y1="53" x2="63" y2="41" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
          <line x1="63" y1="53" x2="72" y2="58" stroke="#e03131" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="63" cy="53" r="3" fill="#0f172a" />
        </g>
      );

    case "fastBolt":
      return (
        <g filter={g}>
          <path
            d="M68 24 L43 56 H60 L54 81 L83 47 H65 Z"
            fill="#ffd43b"
            stroke="#fff9db"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    case "boltDouble":
      return (
        <g filter={g}>
          <path d="M57 27 L40 53 H52 L48 74 L67 47 H55 Z" fill="#ffd43b" />
          <path d="M77 31 L61 56 H72 L68 75 L86 49 H75 Z" fill="#ffffff" />
        </g>
      );

    case "momentum":
      return (
        <g filter={g} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M39 39 L53 53 L39 67" stroke="#fff3bf" strokeWidth="7" />
          <path d="M56 39 L70 53 L56 67" stroke="#ffffff" strokeWidth="7.5" />
          <path d="M73 39 L87 53 L73 67" stroke="#ffffff" strokeWidth="7.5" />
        </g>
      );

    case "cycle":
      return (
        <g filter={g} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M44 48 A20 20 0 0 1 78 39" stroke="#ffffff" strokeWidth="6" />
          <polygon points="82,42 78,28 69,39" fill="#ffffff" />
          <path d="M82 58 A20 20 0 0 1 48 67" stroke="#ffe066" strokeWidth="6" />
          <polygon points="44,64 48,78 57,67" fill="#ffe066" />
        </g>
      );

    case "flameSmall":
      return (
        <g filter={g}>
          <path
            d="M64 29 C70 39, 78 44, 77 56 C76 66, 70 72, 63 72 C55 72, 48 66, 49 55 C50 47, 54 44, 57 40 C57 46, 59 47, 60 47 C60 39, 61 34, 64 29 Z"
            fill="#fff3bf"
          />
          <path d="M63 48 C67 53, 69 57, 68 63 C67 67, 65 69, 63 69 C60 69, 58 67, 58 63 C58 58, 60 53, 63 48 Z" fill="#ff922b" />
        </g>
      );

    case "flame":
      return (
        <g filter={g}>
          <path
            d="M65 21 C72 34, 86 41, 84 58 C82 71, 73 79, 63 79 C51 79, 41 70, 42 56 C43 46, 49 41, 53 36 C52 43, 55 46, 57 46 C57 35, 60 28, 65 21 Z"
            fill="#ffb300"
          />
          <path
            d="M64 37 C70 46, 76 50, 75 61 C74 70, 69 75, 63 75 C56 75, 51 69, 51 61 C51 53, 58 47, 64 37 Z"
            fill="#ffe066"
          />
          <path
            d="M63 54 C67 59, 69 62, 68 68 C67 72, 65 74, 63 74 C60 74, 58 72, 58 68 C58 63, 60 59, 63 54 Z"
            fill="#fff9db"
          />
        </g>
      );

    case "extinguisher":
      return (
        <g filter={g}>
          <path d="M56 26 H70 L74 32 H52 Z" fill="#e2e8f0" />
          <path d="M68 29 C76 29, 80 35, 81 42" fill="none" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
          <rect x="49" y="34" width="28" height="39" rx="9" fill="#ffffff" />
          <rect x="49" y="47" width="28" height="12" fill="#ffd43b" />
          <rect x="54" y="38" width="5" height="24" rx="2.5" fill="#e2e8f0" opacity="0.7" />
        </g>
      );

    case "shieldStar":
      return (
        <g filter={g}>
          <path d="M63 26 L84 34 L82 56 L63 72 L44 56 L42 34 Z" fill="#ffffff" />
          <path d="M63 32 L78 38 L76.5 54 L63 66 L49.5 54 L48 38 Z" fill="#e03131" />
          <path
            d="M63 39 L65.5 45 L72 45.8 L67 50 L68.5 56 L63 53 L57.5 56 L59 50 L54 45.8 L60.5 45 Z"
            fill="#ffd43b"
          />
        </g>
      );

    case "broom":
      return (
        <g filter={g} transform="rotate(32 63 52)">
          <rect x="59.5" y="21" width="7" height="33" rx="3.5" fill="#d48850" />
          <rect x="53" y="51" width="20" height="6" rx="2.5" fill="#ffd43b" />
          <path d="M51 56 H75 L80 74 H46 Z" fill="#fff3bf" />
          <g stroke="#e69500" strokeWidth="2.2" strokeLinecap="round">
            <line x1="56" y1="59" x2="53" y2="71" />
            <line x1="63" y1="59" x2="63" y2="72" />
            <line x1="70" y1="59" x2="73" y2="71" />
          </g>
        </g>
      );

    case "bubble":
      return (
        <g filter={g}>
          <rect x="38" y="32" width="50" height="34" rx="12" fill="#ffffff" />
          <polygon points="49,64 58,64 47,75" fill="#ffffff" />
          <circle cx="52" cy="49" r="3.5" fill="#0ca678" />
          <circle cx="63" cy="49" r="3.5" fill="#20c997" />
          <circle cx="74" cy="49" r="3.5" fill="#63e6be" />
        </g>
      );

    case "bubbles":
      return (
        <g filter={g}>
          <rect x="49" y="28" width="38" height="26" rx="9" fill="#c3fae8" />
          <polygon points="75,52 68,52 78,60" fill="#c3fae8" />
          <rect x="36" y="42" width="40" height="26" rx="9" fill="#ffffff" />
          <polygon points="45,66 53,66 43,75" fill="#ffffff" />
          <line x1="46" y1="52" x2="66" y2="52" stroke="#0d9488" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="46" y1="60" x2="60" y2="60" stroke="#63e6be" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );

    case "mic":
      return (
        <g filter={g}>
          <rect x="53" y="25" width="20" height="31" rx="10" fill="#ffffff" />
          <g stroke="#0ca678" strokeWidth="2.5" strokeLinecap="round">
            <line x1="57" y1="36" x2="69" y2="36" />
            <line x1="57" y1="43" x2="69" y2="43" />
          </g>
          <path d="M46 49 A17 17 0 0 0 80 49" fill="none" stroke="#fff3bf" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="63" y1="66" x2="63" y2="74" stroke="#fff3bf" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="53" y1="74" x2="73" y2="74" stroke="#fff3bf" strokeWidth="4.5" strokeLinecap="round" />
        </g>
      );

    case "book":
      return (
        <g filter={g}>
          <path d="M63 36 C54 31, 43 32, 37 36 V69 C43 65, 54 64, 63 70 Z" fill="#f3f0ff" />
          <path d="M63 36 C72 31, 83 32, 89 36 V69 C83 65, 72 64, 63 70 Z" fill="#ffffff" />
          <line x1="63" y1="36" x2="63" y2="70" stroke="#7048e8" strokeWidth="2.5" />
          <g stroke="#b197fc" strokeWidth="2.5" strokeLinecap="round">
            <line x1="44" y1="45" x2="56" y2="45" />
            <line x1="44" y1="53" x2="56" y2="53" />
            <line x1="70" y1="45" x2="82" y2="45" />
            <line x1="70" y1="53" x2="82" y2="53" />
          </g>
        </g>
      );

    case "reply":
      return (
        <g filter={g} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M84 65 V56 C84 47, 76 42, 65 42 H44" stroke="#ffffff" strokeWidth="8.5" />
          <path d="M55 30 L41 42 L55 54" stroke="#ffffff" strokeWidth="8.5" />
        </g>
      );

    case "branch":
      return (
        <g filter={g} fill="none" strokeLinecap="round">
          <line x1="47" y1="30" x2="47" y2="71" stroke="#ffffff" strokeWidth="6" />
          <path d="M47 60 C60 60, 74 56, 76 40" stroke="#ffe066" strokeWidth="6" />
          <circle cx="47" cy="30" r="6" fill="#ffd43b" />
          <circle cx="47" cy="71" r="6" fill="#ffffff" />
          <circle cx="76" cy="36" r="6" fill="#ffd43b" />
        </g>
      );

    case "heart":
      return (
        <g filter={g}>
          <path
            d="M63 75 C44 62, 37 51, 37 42 C37 33, 44 27, 52 27 C57 27, 61 30, 63 34 C65 30, 69 27, 74 27 C82 27, 89 33, 89 42 C89 51, 82 62, 63 75 Z"
            fill="#ffffff"
          />
          <path d="M46 40 C46 35, 50 32, 54 33" fill="none" stroke="#ffc9db" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );

    case "heartStar":
      return (
        <g filter={g}>
          <path
            d="M63 75 C44 62, 37 51, 37 42 C37 33, 44 27, 52 27 C57 27, 61 30, 63 34 C65 30, 69 27, 74 27 C82 27, 89 33, 89 42 C89 51, 82 62, 63 75 Z"
            fill="#ffffff"
          />
          <path d="M46 40 C46 35, 50 32, 54 33" fill="none" stroke="#ffc9db" strokeWidth="3.5" strokeLinecap="round" />
          <path
            d="M63 44 L65.5 49.5 L71 50.5 L67 54.5 L68 60 L63 57 L58 60 L59 54.5 L55 50.5 L60.5 49.5 Z"
            fill="#ffd43b"
          />
        </g>
      );

    case "atSign":
      return (
        <g filter={g} fill="none" stroke="#ffffff" strokeLinecap="round">
          <circle cx="63" cy="52" r="10.5" strokeWidth="5.5" />
          <path d="M73.5 52 V56 A5.5 5.5 0 0 0 84 54 C84 39, 75 30, 63 30 C49 30, 41 40, 41 52 C41 65, 50 74, 63 74 C69 74, 74 72, 78 69" strokeWidth="5.5" />
        </g>
      );

    case "flag":
      return (
        <g filter={g}>
          <rect x="44" y="25" width="6" height="50" rx="3" fill="#fff3bf" />
          <path d="M49 27 H85 L77 41 L85 55 H49 Z" fill="#ffffff" />
          <path d="M62 35 L64 39 L68.5 39.5 L65 42.5 L66 47 L62 44.5 L58 47 L59 42.5 L55.5 39.5 L60 39 Z" fill="#f59f00" />
        </g>
      );

    case "layers":
      return (
        <g filter={g} strokeLinejoin="round">
          <polygon points="63,56 88,65 63,75 38,65" fill="#91a7ff" />
          <polygon points="63,43 88,52 63,62 38,52" fill="#dbe4ff" />
          <polygon points="63,30 88,39 63,49 38,39" fill="#ffffff" />
        </g>
      );

    case "ticket":
      return (
        <g filter={g} transform="rotate(-12 63 52)">
          <path
            d="M36 37 H90 V47 A5 5 0 0 0 90 57 V67 H36 V57 A5 5 0 0 0 36 47 Z"
            fill="#ffffff"
          />
          <line x1="53" y1="39" x2="53" y2="65" stroke="#b197fc" strokeWidth="2.5" strokeDasharray="3 3" />
          <path d="M71 45 L73 49 L77.5 49.5 L74 52.5 L75 57 L71 54.5 L67 57 L68 52.5 L64.5 49.5 L69 49 Z" fill="#f06595" />
        </g>
      );

    case "users":
      return (
        <g filter={g}>
          <circle cx="49" cy="42" r="7.5" fill="#e5dbff" />
          <path d="M37 64 C37 56, 42 52, 49 52 C56 52, 61 56, 61 64 Z" fill="#e5dbff" />
          <circle cx="77" cy="42" r="7.5" fill="#e5dbff" />
          <path d="M65 64 C65 56, 70 52, 77 52 C84 52, 89 56, 89 64 Z" fill="#e5dbff" />
          <circle cx="63" cy="39" r="9.5" fill="#ffffff" />
          <path d="M46 66 C46 56, 53 50, 63 50 C73 50, 80 56, 80 66 Z" fill="#ffffff" />
        </g>
      );

    case "compass":
      return (
        <g filter={g}>
          <circle cx="63" cy="52" r="22" fill="#ffffff" />
          <circle cx="63" cy="52" r="17" fill="#fff4e6" />
          <polygon points="63,34 69,52 63,56 57,52" fill="#e03131" />
          <polygon points="63,70 69,52 63,48 57,52" fill="#334155" />
          <circle cx="63" cy="52" r="3" fill="#ffd43b" />
        </g>
      );

    case "spotlight":
      return (
        <g filter={g}>
          <polygon points="63,24 38,72 88,72" fill="#fff9db" opacity="0.55" />
          <path
            d="M63 36 L67 45 L77 46 L69.5 52.5 L71.5 62 L63 57 L54.5 62 L56.5 52.5 L49 46 L59 45 Z"
            fill="#ffd43b"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    case "calendarBolt":
      return (
        <g filter={g}>
          <rect x="41" y="29" width="44" height="38" rx="7" fill="#ffffff" />
          <rect x="41" y="29" width="44" height="13" rx="6" fill="#ffd43b" />
          <rect x="49" y="24" width="5" height="9" rx="2.5" fill="#1864ab" />
          <rect x="72" y="24" width="5" height="9" rx="2.5" fill="#1864ab" />
          <path d="M66 44 L55 56 H62 L60 65 L72 52 H64 Z" fill="#f59f00" />
        </g>
      );

    case "medal":
      return (
        <g filter={g}>
          <polygon points="50,24 58,24 63,40 55,40" fill="#ffd43b" />
          <polygon points="76,24 68,24 63,40 71,40" fill="#ff922b" />
          <circle cx="63" cy="54" r="18" fill="#ffd43b" stroke="#fff9db" strokeWidth="2.5" />
          <path
            d="M63 44 L65.8 50 L72.5 50.8 L67.5 55 L69 61.5 L63 58 L57 61.5 L58.5 55 L53.5 50.8 L60.2 50 Z"
            fill="#ffffff"
          />
        </g>
      );

    case "gem":
      return (
        <g filter={g}>
          <polygon points="48,34 78,34 88,48 63,75 38,48" fill="#74c0fc" />
          <polygon points="48,34 63,48 38,48" fill="#d0ebff" />
          <polygon points="48,34 78,34 63,48" fill="#a5d8ff" />
          <polygon points="78,34 88,48 63,48" fill="#4dabf7" />
          <polygon points="38,48 63,48 63,75" fill="#339af0" />
          <polygon points="63,48 88,48 63,75" fill="#1864ab" />
        </g>
      );

    case "folderClip":
      return (
        <g filter={g}>
          <rect x="44" y="29" width="32" height="36" rx="4" fill="#d0ebff" transform="rotate(-6 60 47)" />
          <path d="M36 42 H54 L59 36 H90 V69 C90 72 88 74 85 74 H41 C38 74 36 72 36 69 Z" fill="#fff9db" />
          <path
            d="M72 47 V61 A6 6 0 0 1 60 61 V44 A4 4 0 0 1 68 44 V59 A2 2 0 0 1 64 59 V47"
            fill="none"
            stroke="#475569"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>
      );

    case "terminal":
      return (
        <g filter={g}>
          <rect x="36" y="32" width="54" height="40" rx="8" fill="#1e1b4b" stroke="#e5dbff" strokeWidth="2.5" />
          <circle cx="44" cy="39" r="1.8" fill="#ff8787" />
          <circle cx="50" cy="39" r="1.8" fill="#ffd43b" />
          <circle cx="56" cy="39" r="1.8" fill="#63e6be" />
          <path
            d="M46 50 L54 56 L46 62"
            fill="none"
            stroke="#ffd43b"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="59" y1="62" x2="72" y2="62" stroke="#d0bfff" strokeWidth="4" strokeLinecap="round" />
        </g>
      );

    case "moonMug":
      return (
        <g filter={g}>
          <path
            d="M58 24 C45 27, 36 39, 38 53 C40 67, 52 76, 66 74 C55 72, 48 63, 48 51 C48 40, 52 30, 58 24 Z"
            fill="#ffd43b"
          />
          <rect x="57" y="47" width="24" height="22" rx="4" fill="#fff9db" />
          <path d="M81 51 H85 A4 4 0 0 1 85 62 H81" fill="none" stroke="#fff9db" strokeWidth="3.2" />
          <rect x="59" y="49" width="20" height="4" rx="2" fill="#8b5e3c" />
          <path d="M64 43 C62 40, 66 38, 64 34" fill="none" stroke="#d0bfff" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M72 42 C70 39, 74 37, 72 33" fill="none" stroke="#d0bfff" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M81 26 L83 30.5 L87.5 32.5 L83 34.5 L81 39 L79 34.5 L74.5 32.5 L79 30.5 Z" fill="#ffd43b" />
        </g>
      );

    case "sunrise":
      return (
        <g filter={g}>
          <g stroke="#fff9db" strokeWidth="3.5" strokeLinecap="round">
            <line x1="63" y1="24" x2="63" y2="31" />
            <line x1="43" y1="34" x2="48" y2="39" />
            <line x1="83" y1="34" x2="78" y2="39" />
            <line x1="36" y1="53" x2="42" y2="53" />
            <line x1="84" y1="53" x2="90" y2="53" />
          </g>
          <path d="M44 59 A19 19 0 0 1 82 59 Z" fill="#ff922b" />
          <path d="M50 59 A13 13 0 0 1 76 59 Z" fill="#fff3bf" />
          <line x1="36" y1="60" x2="90" y2="60" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="44" y1="67" x2="82" y2="67" stroke="#ffe066" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );
  }
};
