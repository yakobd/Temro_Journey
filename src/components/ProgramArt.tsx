/**
 * Each program's illustration, in the map's flat style: simple shapes in cream, gold and soft
 * shadows, drawn on the program's accent colour (src/lib/program-look.ts). Decorative only.
 * No faces, no photos, nothing depicting the Holy Trinity or saints: people appear only as
 * plain silhouettes.
 */

import type { ReactNode } from "react";
import type { ArtKind } from "@/lib/program-look";

const CREAM = "#FBF6EA";
const GOLD = "#C8962E";
const GOLD_LIGHT = "#E9C46A";
const MAROON = "#5A1A14";
const SHADE = "rgba(0,0,0,0.22)";
const MIST = "rgba(255,255,255,0.14)";

/** Rolling ground along the bottom, as on every illustration. */
function Ground() {
  return (
    <>
      <path d="M0 168 Q90 150 180 164 T360 158 V200 H0Z" fill={MIST} />
      <path d="M0 184 Q120 170 240 182 T360 178 V200 H0Z" fill={MIST} />
    </>
  );
}

/** A soft glow behind the subject. */
function Halo({ x = 180, y = 92, r = 74 }: { x?: number; y?: number; r?: number }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill={GOLD_LIGHT} opacity={0.14} />
      <circle cx={x} cy={y} r={r * 0.68} fill={GOLD_LIGHT} opacity={0.12} />
    </>
  );
}

/** A simple cross with rounded arms, in the spirit of the Ethiopian hand cross. */
function Cross({ x, y, s = 1, fill = GOLD_LIGHT }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
      <rect x={-3} y={-16} width={6} height={32} rx={3} />
      <rect x={-12} y={-7} width={24} height={6} rx={3} />
      <circle cx={0} cy={-17} r={4} />
      <circle cx={-13} cy={-4} r={4} />
      <circle cx={13} cy={-4} r={4} />
      <circle cx={0} cy={17} r={4} />
    </g>
  );
}

/** A plain standing silhouette (no face). */
function Figure({ x, y, h = 60, fill = SHADE }: { x: number; y: number; h?: number; fill?: string }) {
  const r = h * 0.13;
  return (
    <g fill={fill}>
      <circle cx={x} cy={y - h + r} r={r} />
      <path d={`M${x - h * 0.2} ${y} Q${x - h * 0.22} ${y - h * 0.62} ${x} ${y - h * 0.7} Q${x + h * 0.22} ${y - h * 0.62} ${x + h * 0.2} ${y}Z`} />
    </g>
  );
}

const ART: Record<ArtKind, () => ReactNode> = {
  // ምስጋና: candles of thanksgiving
  candle: () => (
    <>
      <Halo y={88} r={80} />
      <Ground />
      {[
        { x: 130, h: 62 },
        { x: 180, h: 92 },
        { x: 230, h: 62 },
      ].map(({ x, h }) => (
        <g key={x}>
          <circle cx={x} cy={150 - h - 16} r={18} fill={GOLD_LIGHT} opacity={0.25} />
          <path d={`M${x} ${150 - h - 30} Q${x + 9} ${150 - h - 14} ${x} ${150 - h - 4} Q${x - 9} ${150 - h - 14} ${x} ${150 - h - 30}Z`} fill={GOLD_LIGHT} />
          <path d={`M${x} ${150 - h - 20} Q${x + 4} ${150 - h - 11} ${x} ${150 - h - 6} Q${x - 4} ${150 - h - 11} ${x} ${150 - h - 20}Z`} fill={CREAM} />
          <rect x={x - 1} y={150 - h - 6} width={2} height={6} fill={MAROON} />
          <rect x={x - 11} y={150 - h} width={22} height={h} rx={4} fill={CREAM} />
          <rect x={x + 3} y={150 - h} width={8} height={h} rx={3} fill="rgba(0,0,0,0.08)" />
        </g>
      ))}
      <rect x={100} y={150} width={160} height={12} rx={6} fill={GOLD} />
      <rect x={168} y={162} width={24} height={10} fill={GOLD} />
      <rect x={140} y={170} width={80} height={8} rx={4} fill={GOLD} />
    </>
  ),

  // ጥናታዊ ጽሑፍ: an open book
  book: () => (
    <>
      <Halo y={96} />
      <Ground />
      <path d="M60 150 Q120 128 180 146 Q240 128 300 150 L300 160 Q240 140 180 158 Q120 140 60 160Z" fill={SHADE} />
      <path d="M70 52 Q125 38 180 58 V150 Q125 130 70 146Z" fill={CREAM} />
      <path d="M290 52 Q235 38 180 58 V150 Q235 130 290 146Z" fill="#F1E8D4" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i} stroke={MAROON} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round">
          <path d={`M86 ${70 + i * 12} Q125 ${60 + i * 12} 166 ${76 + i * 12}`} fill="none" />
          <path d={`M194 ${76 + i * 12} Q235 ${60 + i * 12} 274 ${70 + i * 12}`} fill="none" />
        </g>
      ))}
      <rect x={178} y={58} width={4} height={92} fill={GOLD} />
      <path d="M222 44 h14 v38 l-7 -7 l-7 7Z" fill={MAROON} />
    </>
  ),

  // ያሬዳዊ ዜማ: a chant manuscript with neume marks, and a ጸናጽል
  chant: () => (
    <>
      <Halo x={160} y={96} />
      <Ground />
      <rect x={70} y={40} width={150} height={118} rx={8} fill={CREAM} transform="rotate(-4 145 99)" />
      <g transform="rotate(-4 145 99)">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path d={`M86 ${68 + i * 20} q10 -7 20 0 t20 0 t20 0 t20 0 t20 0 t20 0`} stroke={MAROON} strokeOpacity={0.4} strokeWidth={3} fill="none" />
            <circle cx={96 + ((i * 37) % 90)} cy={58 + i * 20} r={3} fill="#B23A2E" />
            <circle cx={140 + ((i * 23) % 60)} cy={58 + i * 20} r={3} fill="#B23A2E" />
          </g>
        ))}
        <rect x={84} y={46} width={30} height={7} rx={3} fill="#B23A2E" />
      </g>
      {/* ጸናጽል: handle, frame and the rods with their discs */}
      <g transform="rotate(14 262 110)">
        <rect x={256} y={112} width={12} height={62} rx={6} fill={GOLD} />
        <path d="M238 116 V66 Q238 40 262 40 Q286 40 286 66 V116" stroke={GOLD_LIGHT} strokeWidth={8} fill="none" strokeLinecap="round" />
        {[66, 86].map((y) => (
          <g key={y}>
            <rect x={236} y={y - 2} width={52} height={4} rx={2} fill={CREAM} />
            <circle cx={252} cy={y} r={6} fill={GOLD} />
            <circle cx={272} cy={y} r={6} fill={GOLD} />
          </g>
        ))}
      </g>
    </>
  ),

  // ሩጫ እና እርምጃ: a winding road to a finish flag
  road: () => (
    <>
      <circle cx={268} cy={50} r={22} fill={GOLD_LIGHT} opacity={0.8} />
      <path d="M0 120 Q80 92 170 112 T360 100 V200 H0Z" fill={MIST} />
      <Ground />
      <path d="M150 200 Q120 170 170 150 Q230 128 190 112 Q160 100 206 92 L214 92 Q176 102 204 114 Q248 132 182 154 Q140 172 196 200Z" fill={CREAM} />
      <path d="M173 198 Q148 172 180 158 Q226 136 197 114 Q180 104 209 93" stroke={GOLD} strokeWidth={3} strokeDasharray="8 8" fill="none" />
      <rect x={210} y={58} width={3} height={36} fill={CREAM} />
      <path d="M213 58 h24 l-6 7 l6 7 h-24Z" fill={GOLD_LIGHT} />
      {[
        [70, 132, 16],
        [96, 140, 11],
        [286, 128, 14],
        [310, 138, 10],
      ].map(([x, y, r]) => (
        <g key={x}>
          <rect x={x - 2} y={y} width={4} height={r} fill={SHADE} />
          <circle cx={x} cy={y} r={r} fill="rgba(255,255,255,0.28)" />
        </g>
      ))}
    </>
  ),

  // ጥምቀት: water, and a procession carrying the ታቦት under umbrellas (silhouettes)
  timket: () => (
    <>
      <circle cx={70} cy={46} r={20} fill={GOLD_LIGHT} opacity={0.75} />
      {[150, 166, 182].map((y, i) => (
        <path key={y} d={`M0 ${y} q22 -8 45 0 t45 0 t45 0 t45 0 t45 0 t45 0 t45 0 t45 0 V200 H0Z`} fill={`rgba(167,209,239,${0.3 + i * 0.15})`} />
      ))}
      {[
        { x: 112, umbrella: "#B23A2E" },
        { x: 180, umbrella: GOLD_LIGHT, tabot: true },
        { x: 248, umbrella: MAROON },
      ].map(({ x, umbrella, tabot }) => (
        <g key={x}>
          <rect x={x - 1.5} y={tabot ? 60 : 72} width={3} height={tabot ? 46 : 38} fill="rgba(0,0,0,0.3)" />
          <path d={`M${x - (tabot ? 40 : 30)} ${tabot ? 64 : 76} Q${x} ${tabot ? 20 : 40} ${x + (tabot ? 40 : 30)} ${tabot ? 64 : 76}Z`} fill={umbrella} />
          {Array.from({ length: tabot ? 9 : 7 }, (_, i) => (
            <circle key={i} cx={x - (tabot ? 36 : 27) + i * 9} cy={tabot ? 66 : 78} r={3} fill={GOLD} />
          ))}
          {tabot && <rect x={x - 12} y={86} width={24} height={14} rx={2} fill={GOLD} />}
          {tabot && <rect x={x - 14} y={84} width={28} height={5} rx={2} fill="#B23A2E" />}
          <Figure x={x} y={152} h={tabot ? 60 : 52} fill="rgba(0,0,0,0.38)" />
        </g>
      ))}
      <Figure x={70} y={150} h={40} fill="rgba(0,0,0,0.25)" />
      <Figure x={292} y={150} h={42} fill="rgba(0,0,0,0.25)" />
    </>
  ),

  // የውይይት መድረክ: speech bubbles around a table
  talk: () => (
    <>
      <Halo y={100} r={70} />
      <Ground />
      <ellipse cx={180} cy={140} rx={96} ry={18} fill={SHADE} />
      <ellipse cx={180} cy={134} rx={96} ry={18} fill={GOLD} />
      <rect x={174} y={140} width={12} height={26} fill={GOLD} />
      <rect x={178} y={112} width={4} height={22} fill={CREAM} />
      <rect x={174} y={104} width={12} height={12} rx={6} fill={CREAM} />
      {[
        { x: 82, y: 48, w: 74, flip: false },
        { x: 204, y: 34, w: 84, flip: true },
        { x: 142, y: 70, w: 70, flip: false },
      ].map(({ x, y, w, flip }) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height={34} rx={17} fill={CREAM} />
          <path d={flip ? `M${x + 16} ${y + 30} l-8 14 l20 -10Z` : `M${x + w - 16} ${y + 30} l8 14 l-20 -10Z`} fill={CREAM} />
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={x + w / 2 - 12 + i * 12} cy={y + 17} r={4} fill={MAROON} opacity={0.55} />
          ))}
        </g>
      ))}
      <Figure x={88} y={160} h={46} />
      <Figure x={272} y={160} h={46} />
    </>
  ),

  // ቴክኖሎጂ: a phone with a cross on its screen
  phone: () => (
    <>
      <Halo y={96} />
      <Ground />
      {[34, 50, 66].map((r) => (
        <path key={r} d={`M${236 + r * 0.2} ${70 - r * 0.6} a${r} ${r} 0 0 1 ${r * 0.5} ${r * 0.9}`} stroke={GOLD_LIGHT} strokeWidth={5} fill="none" strokeLinecap="round" opacity={0.8} />
      ))}
      <rect x={140} y={30} width={80} height={140} rx={14} fill="rgba(0,0,0,0.35)" />
      <rect x={136} y={26} width={80} height={140} rx={14} fill="#2A2522" />
      <rect x={143} y={40} width={66} height={110} rx={6} fill={CREAM} />
      <rect x={166} y={32} width={20} height={4} rx={2} fill="#5B5450" />
      <Cross x={176} y={92} s={1.5} fill={GOLD} />
      <circle cx={176} cy={158} r={4} fill="#5B5450" />
    </>
  ),

  // ሕፃናት እና ወላጆች: a family holding hands (silhouettes)
  family: () => (
    <>
      <circle cx={180} cy={62} r={28} fill={GOLD_LIGHT} opacity={0.75} />
      <Halo y={96} r={86} />
      <Ground />
      <path d="M104 118 L134 124 L158 132 L186 132 L206 124 L232 116" stroke={CREAM} strokeWidth={5} fill="none" strokeLinecap="round" />
      <Figure x={98} y={164} h={84} fill={CREAM} />
      <Figure x={152} y={164} h={50} fill="rgba(251,246,234,0.85)" />
      <Figure x={196} y={164} h={44} fill="rgba(251,246,234,0.85)" />
      <Figure x={248} y={164} h={80} fill={CREAM} />
    </>
  ),

  // ገቢ ማሰባሰቢያ: a church dome being built, with scaffolding
  dome: () => (
    <>
      <Halo y={92} />
      <Ground />
      <rect x={110} y={108} width={140} height={58} fill={CREAM} />
      <path d="M126 108 Q126 54 180 54 Q234 54 234 108Z" fill={GOLD} />
      <path d="M126 108 Q126 54 180 54 V108Z" fill="rgba(255,255,255,0.18)" />
      <Cross x={180} y={36} s={0.9} />
      <rect x={168} y={130} width={24} height={36} rx={12} fill={MAROON} opacity={0.75} />
      {/* scaffolding on the unfinished side */}
      <g stroke="rgba(0,0,0,0.35)" strokeWidth={3}>
        {[206, 228, 250].map((x) => (
          <line key={x} x1={x} y1={70} x2={x} y2={166} />
        ))}
        {[86, 112, 138].map((y) => (
          <line key={y} x1={200} y1={y} x2={258} y2={y} />
        ))}
        <line x1={206} y1={138} x2={250} y2={86} />
      </g>
      {/* crane */}
      <rect x={292} y={40} width={6} height={126} fill={GOLD_LIGHT} />
      <rect x={238} y={40} width={80} height={6} fill={GOLD_LIGHT} />
      <line x1={250} y1={46} x2={250} y2={74} stroke={CREAM} strokeWidth={2} />
      <rect x={242} y={74} width={16} height={10} fill={MAROON} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={60 + i * 8} y={150 - i * 10} width={30} height={10} rx={2} fill="#B23A2E" opacity={0.85} />
      ))}
    </>
  ),

  // መስማት የተሳናቸው: signing hands
  signing: () => (
    <>
      <Halo y={96} r={80} />
      <Ground />
      {[
        { x: 128, rot: -14 },
        { x: 232, rot: 14 },
      ].map(({ x, rot }) => (
        <g key={x} transform={`rotate(${rot} ${x} 120)`}>
          <rect x={x - 26} y={92} width={52} height={56} rx={20} fill={CREAM} />
          {[-18, -6, 6, 18].map((dx, i) => (
            <rect key={dx} x={x + dx - 5} y={56 + [6, 0, 2, 10][i]} width={10} height={48} rx={5} fill={CREAM} />
          ))}
          <rect x={rot < 0 ? x + 18 : x - 44} y={104} width={26} height={11} rx={5.5} fill={CREAM} transform={`rotate(${rot < 0 ? -30 : 30} ${x} 110)`} />
          <rect x={x - 22} y={146} width={44} height={22} rx={6} fill={GOLD} />
        </g>
      ))}
      {[38, 52].map((r) => (
        <g key={r} stroke={GOLD_LIGHT} strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.85}>
          <path d={`M${180 - r * 0.3} ${70 - r * 0.5} q${r * 0.3} -${r * 0.25} ${r * 0.6} 0`} />
        </g>
      ))}
    </>
  ),

  // ዐውደ ርእይ: framed pictures on a wall
  frames: () => (
    <>
      <rect x={0} y={0} width={360} height={150} fill={MIST} />
      <Ground />
      {[
        { x: 52, y: 52, w: 76, h: 64, scene: "hills" },
        { x: 142, y: 34, w: 76, h: 96, scene: "church" },
        { x: 232, y: 52, w: 76, h: 64, scene: "sun" },
      ].map(({ x, y, w, h, scene }) => (
        <g key={x}>
          <path d={`M${x + w / 2 - 10} ${y - 10} L${x + w / 2} ${y - 20} L${x + w / 2 + 10} ${y - 10}`} stroke={GOLD_LIGHT} strokeWidth={2} fill="none" />
          <rect x={x} y={y} width={w} height={h} rx={3} fill={GOLD} />
          <rect x={x + 7} y={y + 7} width={w - 14} height={h - 14} fill={CREAM} />
          {scene === "hills" && <path d={`M${x + 7} ${y + h - 7} l18 -22 l12 12 l14 -18 l18 28Z`} fill="#6B8F5E" />}
          {scene === "sun" && (
            <>
              <circle cx={x + w / 2} cy={y + h / 2 - 4} r={12} fill={GOLD} />
              <rect x={x + 7} y={y + h - 19} width={w - 14} height={12} fill="#7FB0D6" />
            </>
          )}
          {scene === "church" && (
            <>
              <rect x={x + 24} y={y + 50} width={28} height={39} fill={MAROON} opacity={0.75} />
              <path d={`M${x + 22} ${y + 52} Q${x + 38} ${y + 30} ${x + 54} ${y + 52}Z`} fill={MAROON} opacity={0.75} />
              <Cross x={x + 38} y={y + 24} s={0.45} fill={GOLD} />
            </>
          )}
        </g>
      ))}
      <path d="M100 0 L60 52 H128Z" fill={GOLD_LIGHT} opacity={0.12} />
    </>
  ),

  // ኪነ ጥበብ: drama masks
  masks: () => (
    <>
      <Halo y={96} />
      <Ground />
      <path d="M100 150 Q132 176 170 150" stroke={GOLD} strokeWidth={6} fill="none" strokeLinecap="round" />
      <path d="M190 150 Q228 176 260 150" stroke={GOLD} strokeWidth={6} fill="none" strokeLinecap="round" />
      <g transform="rotate(-12 140 96)">
        <path d="M100 56 Q140 44 180 56 Q184 120 140 146 Q96 120 100 56Z" fill={CREAM} />
        <path d="M116 82 q10 -8 20 0 q-10 4 -20 0Z M146 82 q10 -8 20 0 q-10 4 -20 0Z" fill={MAROON} />
        <path d="M122 110 Q141 128 160 110 Q141 118 122 110Z" fill={MAROON} />
      </g>
      <g transform="rotate(12 222 96)">
        <path d="M182 56 Q222 44 262 56 Q266 120 222 146 Q178 120 182 56Z" fill={GOLD_LIGHT} />
        <path d="M198 86 q10 6 20 0 q-10 -4 -20 0Z M228 86 q10 6 20 0 q-10 -4 -20 0Z" fill={MAROON} />
        <path d="M204 122 Q223 106 242 122 Q223 114 204 122Z" fill={MAROON} />
      </g>
    </>
  ),

  // አብነት: a manuscript and a ብራና scroll, with a quill
  scroll: () => (
    <>
      <Halo y={96} />
      <Ground />
      {/* codex */}
      <rect x={62} y={58} width={96} height={104} rx={6} fill="#6B3A22" />
      <rect x={70} y={64} width={84} height={92} rx={4} fill={CREAM} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={80} y={76 + i * 14} width={i === 0 ? 30 : 64} height={5} rx={2.5} fill={i === 0 ? "#B23A2E" : MAROON} opacity={i === 0 ? 0.9 : 0.4} />
      ))}
      {/* ብራና scroll */}
      <rect x={172} y={74} width={128} height={70} fill="#F1E3C4" />
      <rect x={164} y={66} width={14} height={86} rx={7} fill={GOLD} />
      <rect x={294} y={66} width={14} height={86} rx={7} fill={GOLD} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={188} y={86 + i * 13} width={i === 3 ? 60 : 96} height={4} rx={2} fill={MAROON} opacity={0.4} />
      ))}
      {/* quill */}
      <path d="M262 30 Q300 26 296 60 Q280 46 252 70 Q250 44 262 30Z" fill={CREAM} />
      <line x1={252} y1={70} x2={238} y2={92} stroke={CREAM} strokeWidth={3} strokeLinecap="round" />
    </>
  ),

  // መዝጊያ: the 80th jubilee crest with a crown
  crest: () => (
    <>
      <Halo y={100} r={84} />
      <Ground />
      {[-1, 1].map((side) => (
        <g key={side} fill={GOLD_LIGHT}>
          {[0, 1, 2, 3, 4].map((i) => (
            <ellipse
              key={i}
              cx={180 + side * (62 + Math.sin(i * 0.5) * 8)}
              cy={150 - i * 18}
              rx={7}
              ry={14}
              transform={`rotate(${side * (30 + i * 8)} ${180 + side * (62 + Math.sin(i * 0.5) * 8)} ${150 - i * 18})`}
            />
          ))}
        </g>
      ))}
      <circle cx={180} cy={110} r={50} fill={GOLD} />
      <circle cx={180} cy={110} r={41} fill={MAROON} />
      <circle cx={180} cy={110} r={41} fill="none" stroke={GOLD_LIGHT} strokeWidth={2} strokeDasharray="3 5" />
      <text x={180} y={126} textAnchor="middle" fontFamily="Georgia, serif" fontWeight={700} fontSize={44} fill={GOLD_LIGHT}>
        80
      </text>
      {/* crown */}
      <path d="M146 64 L150 34 L164 50 L180 26 L196 50 L210 34 L214 64Z" fill={GOLD_LIGHT} />
      <rect x={144} y={60} width={72} height={10} rx={3} fill={GOLD} />
      {[150, 180, 210].map((x, i) => (
        <circle key={x} cx={x} cy={[34, 26, 34][i]} r={4} fill={CREAM} />
      ))}
      <Cross x={180} y={12} s={0.45} />
    </>
  ),

  // A program added later: the church
  church: () => (
    <>
      <Halo y={92} />
      <Ground />
      <rect x={124} y={100} width={112} height={66} fill={CREAM} />
      <path d="M134 100 Q134 52 180 52 Q226 52 226 100Z" fill={GOLD} />
      <Cross x={180} y={34} s={0.9} />
      <rect x={168} y={128} width={24} height={38} rx={12} fill={MAROON} opacity={0.75} />
      <rect x={140} y={116} width={14} height={20} rx={7} fill={MAROON} opacity={0.4} />
      <rect x={206} y={116} width={14} height={20} rx={7} fill={MAROON} opacity={0.4} />
    </>
  ),
};

interface Props {
  art: ArtKind;
  className?: string;
}

export function ProgramArt({ art, className }: Props) {
  return (
    <svg viewBox="0 0 360 200" className={className} aria-hidden="true" focusable="false">
      {ART[art]()}
    </svg>
  );
}
