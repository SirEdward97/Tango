"use client";

import React from "react";

/**
 * Signature grainy monochrome diagonal studio light (je.md):
 * Three broad white-to-transparent SVG ribbons rotated ~-30 deg over true #000000,
 * softened with 24px Gaussian blur, overlaid with low-opacity monochrome feTurbulence
 * noise and a vertical fade to black.
 */
export default function GrainyMonochromeLight({ idPrefix = "atmo", className = "" }) {
  const blurId = `${idPrefix}-blur24`;
  const grainId = `${idPrefix}-grain`;
  const gradA = `${idPrefix}-bandA`;
  const gradB = `${idPrefix}-bandB`;
  const gradC = `${idPrefix}-bandC`;
  const fadeBlack = `${idPrefix}-fadeBlack`;

  return (
    <div className={`grainy-light-wrap ${className}`} aria-hidden="true">
      <svg
        className="grainy-light-svg"
        viewBox="0 0 1728 360"
        preserveAspectRatio="none"
      >
        <defs>
          <filter id={blurId} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="24" />
          </filter>

          <filter id={grainId} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.78"
              numOctaves="3"
              seed="11"
              stitchTiles="stitch"
              result="noise"
            />
            <feColorMatrix type="saturate" values="0" in="noise" result="monoNoise" />
            <feComponentTransfer in="monoNoise">
              <feFuncA type="linear" slope="0.14" />
            </feComponentTransfer>
          </filter>

          <linearGradient id={gradA} x1="0%" y1="0%" x2="100%" y2="90%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.44" />
            <stop offset="52%" stopColor="#ffffff" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={gradB} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.26" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={gradC} x1="15%" y1="0%" x2="95%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={fadeBlack} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.04" />
            <stop offset="62%" stopColor="#000000" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#000000" stopOpacity="1" />
          </linearGradient>
        </defs>

        <rect width="1728" height="360" fill="#000000" />

        <g filter={`url(#${blurId})`}>
          <rect
            x="-120"
            y="-140"
            width="1360"
            height="175"
            fill={`url(#${gradA})`}
            transform="rotate(-30 400 80)"
          />
          <rect
            x="260"
            y="-110"
            width="1440"
            height="140"
            fill={`url(#${gradB})`}
            transform="rotate(-30 780 100)"
          />
          <rect
            x="660"
            y="-70"
            width="1320"
            height="115"
            fill={`url(#${gradC})`}
            transform="rotate(-30 1120 130)"
          />
        </g>

        <rect width="1728" height="360" filter={`url(#${grainId})`} opacity="0.82" />
        <rect width="1728" height="360" fill={`url(#${fadeBlack})`} />
      </svg>
    </div>
  );
}
