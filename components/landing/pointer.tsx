// The drawn mouse pointer of a scene. It shows where to look; it is never a control.
export function Pointer({ className = "" }: { className?: string }) {
  return (
    <svg className={`ld-pointer ${className}`} viewBox="0 0 20 22" aria-hidden="true" focusable="false">
      <path d="M3 2l13 10.2-6 .8 3.4 6.4-2.7 1.4-3.3-6.5L3 18.5z" />
    </svg>
  );
}
