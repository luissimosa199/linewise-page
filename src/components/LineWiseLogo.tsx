import * as React from "react";

interface LineWiseLogoProps {
  variant?: "icon" | "horizontal" | "stacked";
  className?: string;
}

export function LineWiseLogo({ variant = "horizontal", className = "h-8 w-auto" }: LineWiseLogoProps) {
  const mark = (
    <g>
      <path d="M 98.53 53.00 L 115.33 88.00 L 115.45 88.00 L 140.42 12.00 L 146.10 12.00 L 121.13 88.00 L 109.34 88.00 L 93.66 55.33 Z" fill="#10B981" />
      <path d="M 107.54 48.67 L 113.66 61.41 L 129.90 12.00 L 135.58 12.00 L 114.60 75.85 L 102.67 51.00 Z" fill="#10B981" />
      <path d="M 41.58 12.00 L 66.55 88.00 L 66.67 88.00 L 91.00 37.32 L 98.66 53.27 L 93.79 55.60 L 91.00 49.79 L 72.66 88.00 L 60.87 88.00 L 35.90 12.00 Z" className="fill-[#1D4ED8] dark:fill-[#2563EB]" />
      <path d="M 52.10 12.00 L 68.34 61.41 L 91.00 14.21 L 107.67 48.94 L 102.80 51.28 L 91.00 26.68 L 67.40 75.85 L 46.42 12.00 Z" className="fill-[#1D4ED8] dark:fill-[#2563EB]" />
      <path d="M 10.00 12.00 L 15.40 12.00 L 15.40 80.00 Q 15.40 82.60 18.00 82.60 L 51.20 82.60 L 52.97 88.00 L 18.00 88.00 Q 10.00 88.00 10.00 80.00 Z" className="fill-[#1D4ED8] dark:fill-[#2563EB]" />
      <path d="M 20.00 12.00 L 25.40 12.00 L 25.40 72.60 L 47.91 72.60 L 49.69 78.00 L 23.00 78.00 Q 20.00 78.00 20.00 75.00 Z" className="fill-[#1D4ED8] dark:fill-[#2563EB]" />
    </g>
  );

  if (variant === "icon") {
    return (
      <svg viewBox="0 0 160 160" fill="none" className={className} aria-label="LineWise">
        <g transform="translate(1.75, 30)">{mark}</g>
      </svg>
    );
  }

  if (variant === "stacked") {
    return (
      <svg viewBox="0 0 280 200" fill="none" className={className} aria-label="LineWise">
        <g transform="translate(50, 14) scale(1.15)">{mark}</g>
        <text
          x="140"
          y="172"
          textAnchor="middle"
          className="fill-[#0F172A] dark:fill-[#F8FAFC]"
          fontFamily="var(--font-sans, Inter, sans-serif)"
          fontSize="44"
          fontWeight="700"
          letterSpacing="-1.3"
        >
          LineWise
        </text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 430 100" fill="none" className={className} aria-label="LineWise">
      {mark}
      <text
        x="164"
        y="69"
        className="fill-[#0F172A] dark:fill-[#F8FAFC]"
        fontFamily="var(--font-sans, Inter, sans-serif)"
        fontSize="54"
        fontWeight="700"
        letterSpacing="-1.6"
      >
        LineWise
      </text>
    </svg>
  );
}
