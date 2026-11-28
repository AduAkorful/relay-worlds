import { useId, useMemo } from "react";
import type { CSSProperties } from "react";
import { bodyPath, flameShape, tonguePaths } from "./seed";
import "./flame.css";

export type FlameState = "yours" | "partner" | "pending" | "rejected" | "sealed" | "idle";

type Props = {
  seed: string;
  size?: number;
  state?: FlameState;
  label?: string;
  className?: string;
};

/** The run's flame: one shape per run ID, behaviour per state. */
export function RunFlame({ seed, size = 80, state = "idle", label, className = "" }: Props) {
  const shape = useMemo(() => flameShape(seed), [seed]);
  const id = useId().replace(/:/g, "");
  const body = bodyPath(shape.height, shape.width, shape.lean);
  const tongues = tonguePaths(shape);
  const style = {
    "--flicker": `${shape.flickerMs}ms`,
    "--core-shift": `${shape.coreShift}deg`,
    width: size,
    height: size * 1.5,
  } as CSSProperties;

  return (
    <span className={`run-flame flame--${state} ${className}`} style={style} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <span className="run-flame__glow" />
      <svg viewBox="0 0 100 150" className="run-flame__svg">
        <defs>
          <linearGradient id={`outer-${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="var(--turn)" stopOpacity="0.95" />
            <stop offset="0.65" stopColor="var(--turn)" stopOpacity="0.75" />
            <stop offset="1" stopColor="var(--turn)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`mid-${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="var(--turn-hot)" />
            <stop offset="1" stopColor="var(--turn)" stopOpacity="0.2" />
          </linearGradient>
          <radialGradient id={`core-${id}`} cx="0.5" cy="0.78" r="0.6">
            <stop offset="0" stopColor="#fffaf0" />
            <stop offset="0.55" stopColor="#ffe6b3" />
            <stop offset="1" stopColor="var(--turn-hot)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g className="run-flame__tongues">
          {tongues.map((path, index) => (
            <path key={index} d={path} fill={`url(#outer-${id})`} style={{ animationDelay: `${index * -173}ms` }} />
          ))}
        </g>
        <path className="run-flame__outer" d={body} fill={`url(#outer-${id})`} />
        <path className="run-flame__mid" d={body} fill={`url(#mid-${id})`} />
        <path className="run-flame__core" d={body} fill={`url(#core-${id})`} />
      </svg>
    </span>
  );
}
