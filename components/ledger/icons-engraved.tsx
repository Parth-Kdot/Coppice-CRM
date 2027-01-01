import { useId, type ReactNode, type SVGProps } from "react";

// ----- Engraved variants: 48 px and up, with fine parallel hatching -----

type EngravedProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

// Diagonal hatching lines across the 48 x 48 box, clipped by the caller to the shape they shade.
function hatchLines(spacing = 3, from = -48, to = 96): ReactNode {
  const lines: ReactNode[] = [];
  for (let x = from; x <= to; x += spacing) {
    lines.push(<path key={x} d={`M${x} 48 L${x + 48} 0`} />);
  }
  return lines;
}

function Engraved({ size = 48, shape, shade, detail, ...rest }: EngravedProps & { shape: ReactNode; shade?: ReactNode; detail?: ReactNode }) {
  const id = useId();
  const clip = `eng-${id.replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <defs>
        <clipPath id={clip}>{shade}</clipPath>
      </defs>
      <g className="lg-eng-hatch" clipPath={`url(#${clip})`} strokeWidth={0.7}>
        {hatchLines()}
      </g>
      <g strokeWidth={1.6}>{shape}</g>
      <g strokeWidth={0.8}>{detail}</g>
    </svg>
  );
}

export function EngravedClaim(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={<path d="M13 5h22v38l-11-9-11 9z" />}
      shade={<path d="M13 5h11v29l-11 9z" />}
      detail={<path d="M17.5 5v31M30.5 9v22" />}
    />
  );
}

export function EngravedQueue(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <rect x="7" y="8" width="34" height="8" rx="1.4" />
          <rect x="7" y="20" width="34" height="8" rx="1.4" />
          <rect x="7" y="32" width="22" height="8" rx="1.4" />
        </>
      }
      shade={
        <>
          <rect x="7" y="8" width="9" height="8" />
          <rect x="7" y="20" width="9" height="8" />
          <rect x="7" y="32" width="9" height="8" />
        </>
      }
      detail={<path d="M21 12h14M21 24h14M21 36h4" />}
    />
  );
}

export function EngravedBoard(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <rect x="6" y="7" width="10" height="34" rx="1.4" />
          <rect x="19" y="7" width="10" height="22" rx="1.4" />
          <rect x="32" y="7" width="10" height="28" rx="1.4" />
        </>
      }
      shade={
        <>
          <rect x="6" y="7" width="5" height="34" />
          <rect x="19" y="7" width="5" height="22" />
          <rect x="32" y="7" width="5" height="28" />
        </>
      }
      detail={<path d="M9 13h4M22 13h4M35 13h4M9 18h4M22 18h4M35 18h4" />}
    />
  );
}

export function EngravedLog(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={<path d="M40 7C28.6 6.8 19.6 13.4 16.4 24.6l-2.3 7.5 7.5-2.2C32.8 26.700 39.800 19 40 7z" />}
      shade={<path d="M40 7C28.6 6.8 19.6 13.4 16.4 24.6l7.2.6C31 22 37 16 40 7z" />}
      detail={<path d="M11.700 36.300 28 20M10 40l-3 3" />}
    />
  );
}

export function EngravedImport(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M24 6v20M16 18l8 8 8-8" />
          <path d="M7 29v8a3 3 0 0 0 3 3h28a3 3 0 0 0 3-3v-8z" />
        </>
      }
      shade={<path d="M7 29v8a3 3 0 0 0 3 3h12V29z" />}
      detail={<path d="M13 34h22" />}
    />
  );
}

export function EngravedDraft(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M33 17C23.500 16.800 16.400 22 13.800 30.800l-1.900 6 6-1.800C26.700 32.300 32.600 26 33 17z" />
          <path d="M38 5v9M33.500 9.500h9" />
        </>
      }
      shade={<path d="M33 17C23.500 16.800 16.400 22 13.800 30.800l5.600.4C26 28 31 23 33 17z" />}
      detail={<path d="M10.500 38.500 24 25M9 42l-3 3" />}
    />
  );
}

// The fact sheet: a packet page with its lines and a check beside the one that was verified.
export function EngravedFacts(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M12 5h17l9 9v29H12z" />
          <path d="M29 5v9h9" />
        </>
      }
      shade={<path d="M12 5h8v38h-8z" />}
      detail={
        <>
          <path d="M18 21h16M18 27h16M18 33h9" />
          <path d="M28.500 35.500l3 3 5-6" strokeWidth={1.6} />
        </>
      }
    />
  );
}

// Template stats: three bars on a baseline, each with the tick of its likely range above it.
export function EngravedStats(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M6 42h36" />
          <rect x="10" y="27" width="7" height="15" />
          <rect x="21" y="18" width="7" height="24" />
          <rect x="32" y="11" width="7" height="31" />
        </>
      }
      shade={
        <>
          <rect x="10" y="27" width="3.5" height="15" />
          <rect x="21" y="18" width="3.5" height="24" />
          <rect x="32" y="11" width="3.5" height="31" />
        </>
      }
      detail={<path d="M13.5 20v4M24.5 11v4M35.5 4v4M12 20h3M23 11h3M34 4h3" />}
    />
  );
}

// Smart import: a sheet of cells with a small spark beside it, for the notes it reads.
export function EngravedSheet(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <rect x="6" y="11" width="30" height="30" rx="1.4" />
          <path d="M41 4v8M37 8h8" />
        </>
      }
      shade={<rect x="6" y="11" width="10" height="30" />}
      detail={<path d="M6 21h30M6 31h30M16 11v30M26 11v30" />}
    />
  );
}

// Research briefs: a reading glass over two lines of a page.
export function EngravedBrief(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <circle cx="20" cy="20" r="12" />
          <path d="M28.500 28.500 41 41" />
        </>
      }
      shade={<path d="M8 20a12 12 0 0 0 12 12V8A12 12 0 0 0 8 20z" />}
      detail={<path d="M14 17h12M14 22h8" />}
    />
  );
}

// Your own AI assistant: a plug on its cord, for an assistant you connect.
export function EngravedPlug(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M18 5v10M30 5v10" />
          <path d="M12 15h24v7a12 12 0 0 1-24 0z" />
          <path d="M24 34v9" />
        </>
      }
      shade={<path d="M12 15h7v18.900A12 12 0 0 1 12 22z" />}
      detail={<path d="M18 21h12" />}
    />
  );
}

// Ask Coppice: a speech balloon with a question in it.
export function EngravedAsk(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={<path d="M9 8h30a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H23l-9 8v-8H9a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3z" />}
      shade={<path d="M6 8h8v25H6z" />}
      detail={
        <>
          <path d="M20 16.500a4 4 0 1 1 5.600 3.700c-1 .4-1.600 1.200-1.600 2.300v1" strokeWidth={1.6} />
          <path d="M24 27.500v.1" strokeWidth={2} />
        </>
      }
    />
  );
}

// Time Capsule: the board's seal, a ring with a sprout in the middle.
export function EngravedSeal(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <circle cx="24" cy="24" r="17" />
          <circle cx="24" cy="24" r="11.500" />
        </>
      }
      shade={<path d="M24 7a17 17 0 0 0 0 34v-5.500a11.500 11.500 0 0 1 0-23z" />}
      detail={<path d="M24 31v-8M24 25c-3.500 0-5.500-2-6-5 3.500 0 5.500 2 6 5zM24 23c.5-3 2.500-5 6-5-.5 3-2.500 5-6 5z" />}
    />
  );
}

// Agent mode: a dark screen with a prompt on it.
export function EngravedPrompt(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M8 9h32a2 2 0 0 1 2 2v22a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z" />
          <path d="M18 41h12M24 35v6" />
        </>
      }
      shade={<path d="M6 9h9v26H6z" />}
      detail={
        <>
          <path d="M18 18l5 4-5 4" strokeWidth={1.6} />
          <path d="M26 27h7" strokeWidth={1.6} />
        </>
      }
    />
  );
}

// Agent skills: a page with a folded corner and lines of instructions.
export function EngravedSkill(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <path d="M12 5h17l9 9v27a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
          <path d="M29 5v9h9" />
        </>
      }
      shade={<path d="M10 5h8v38h-8z" />}
      detail={<path d="M16 21h16M16 26h16M16 31h11M16 36h13" />}
    />
  );
}

// Code Mode: a lens over a pair of braces, finding the one tool to call.
export function EngravedFind(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <circle cx="21" cy="21" r="13" />
          <path d="M30.500 30.500L42 42" />
        </>
      }
      shade={<path d="M21 8a13 13 0 0 0 0 26z" />}
      detail={
        <>
          <path d="M18 15c-2 0-2.500 1-2.500 2.500v1.500c0 1-.5 2-2 2 1.500 0 2 1 2 2v1.500c0 1.500.5 2.500 2.500 2.500" strokeWidth={1.4} />
          <path d="M24 15c2 0 2.500 1 2.500 2.500v1.500c0 1 .5 2 2 2-1.500 0-2 1-2 2v1.500c0 1.500-.5 2.500-2.500 2.500" strokeWidth={1.4} />
        </>
      }
    />
  );
}

// The Monday brief: a calendar page with its first row marked.
export function EngravedWeek(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <rect x="7" y="9" width="34" height="32" rx="1.6" />
          <path d="M7 18h34M16 5v8M32 5v8" />
        </>
      }
      shade={<rect x="7" y="9" width="34" height="9" />}
      detail={<path d="M13 25h6M24 25h11M13 31h22M13 36h14" />}
    />
  );
}

// Prospect Scout: a compass, for finding companies nobody has approached yet.
export function EngravedScout(props: EngravedProps) {
  return (
    <Engraved
      {...props}
      shape={
        <>
          <circle cx="24" cy="24" r="17" />
          <path d="M31 17l-4 10-10 4 4-10z" />
        </>
      }
      shade={<path d="M31 17l-4 10-6-6z" />}
      detail={<path d="M24 9.500v3M24 35.500v3M9.500 24h3M35.500 24h3" />}
    />
  );
}
