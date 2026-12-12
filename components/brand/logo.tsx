import type { SVGProps } from "react";

// The Coppice mark: the coppice stool drawn solid so it holds up at favicon size. A low cut stump
// with one drying crack across its face and three pointed shoots rising from the back rim. The face
// is cut out of the stump, so whatever sits behind the mark (paper, a moss tile) shows through, and
// the whole mark takes the current text colour. The same drawing is the favicon and app icon (app/
// icon.svg). The big engraved version is the Stool in stool.tsx.

type MarkProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number; title?: string };

const SHOOTS = [
  "M202 292 L195 282 L189 271 L184 260 L178 250 L173 239 L169 229 L165 218 L161 208 L158 198 L154 188 L151 179 L149 169 L128 140 L119 175 L120 184 L121 195 L122 206 L124 217 L126 229 L129 241 L132 253 L135 266 L139 279 L144 292 L149 305 L154 317 Z",
  "M281 301 L282 281 L283 260 L283 239 L283 219 L283 198 L282 178 L281 159 L280 140 L278 121 L277 103 L275 86 L273 69 L256 37 L243 71 L243 87 L242 104 L241 122 L240 140 L239 159 L238 178 L236 197 L234 216 L232 236 L230 256 L227 275 L223 295 Z",
  "M352 318 L358 307 L363 296 L368 285 L372 274 L375 263 L378 252 L381 242 L383 232 L385 222 L387 212 L388 204 L389 195 L381 160 L359 189 L357 197 L354 204 L351 212 L348 221 L344 229 L340 238 L336 247 L331 256 L326 264 L320 273 L314 281 L308 290 Z",
];
const STUMP = "M92 330 C92 299 165 274 256 274 C347 274 420 299 420 330 C422 362 436 378 436 388 C436 419 355 444 256 444 C157 444 76 419 76 388 C76 378 90 362 92 330 Z M390 336 L387 343 L380 349 L367 355 L351 360 L330 364 L307 367 L282 369 L256 370 L230 369 L205 367 L182 364 L161 360 L145 355 L132 349 L125 343 L122 336 L125 329 L132 323 L145 317 L161 312 L182 308 L205 305 L230 303 L256 302 L282 303 L307 305 L330 308 L351 312 L367 317 L380 323 L387 329 Z";
const CRACK = "M282 332 L307 385 L333 363 Z";

export function LogoMark({ size = 40, title, ...rest }: MarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="40 30 432 432"
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...rest}
    >
      {SHOOTS.map((d) => (
        <path key={d} d={d} />
      ))}
      <path d={STUMP} fillRule="evenodd" />
      <path d={CRACK} />
    </svg>
  );
}

type WordmarkProps = { className?: string };

// "Coppice" in Libre Caslon Text bold, slightly tracked.
function Wordmark({ className = "" }: WordmarkProps) {
  return <span className={`font-display font-bold tracking-[0.01em] ${className}`}>Coppice</span>;
}

// The mark and the word together, for the landing nav and the sign-in page.
export function Logo({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-moss ${className}`}>
      <LogoMark size={size} />
      <Wordmark className="text-[1.35rem] leading-none text-ink" />
    </span>
  );
}
