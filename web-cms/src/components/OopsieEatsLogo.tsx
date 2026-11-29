import React from 'react';

interface OopsieEatsLogoProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Official OopsieEats Brand Logo Mark
 * Vector SVG identical to mobile app's OopsieEatsLogoMark
 * Featuring Neo-Brutalist nutrition Apple with thick ink borders,
 * vibrant lime body (#CCFF00), leaf green accent (#16A34A),
 * crisp offset drop shadow, and editorial highlight.
 */
export const OopsieEatsLogo: React.FC<OopsieEatsLogoProps> = ({
  size = 40,
  className = '',
  style = {},
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', ...style }}
      aria-label="OopsieEats Official Logo"
      role="img"
    >
      <rect width="512" height="512" rx="104" fill="#FBF9F4" />
      <g transform="translate(251, 271)">
        {/* Hard Offset Drop Shadow (+13, +13) */}
        <g transform="translate(13, 13)">
          <path
            d="M -2,-66 C -11,-101 -23,-122 -19,-132"
            fill="none"
            stroke="#111111"
            strokeWidth="20"
            strokeLinecap="round"
          />
          <path
            d="M 5,-76 C 17,-127 51,-146 83,-132 C 69,-95 34,-72 5,-76 Z"
            fill="#111111"
            stroke="#111111"
            strokeWidth="15"
            strokeLinejoin="round"
          />
          <path
            d="M 0,-69 C -21,-95 -48,-104 -64,-101 C -90,-95 -111,-64 -111,-16 C -111,26 -101,42 -90,64 C -80,87 -58,102 -37,102 C -21,102 -8,89 0,87 C 8,89 21,102 37,102 C 58,102 80,87 90,64 C 101,42 111,26 111,-16 C 111,-64 90,-95 64,-101 C 48,-104 21,-95 0,-69 Z"
            fill="#111111"
            stroke="#111111"
            strokeWidth="15"
            strokeLinejoin="round"
          />
        </g>

        {/* Stem */}
        <path
          d="M -2,-66 C -11,-101 -23,-122 -19,-132"
          fill="none"
          stroke="#111111"
          strokeWidth="20"
          strokeLinecap="round"
        />

        {/* Leaf */}
        <path
          d="M 5,-76 C 17,-127 51,-146 83,-132 C 69,-95 34,-72 5,-76 Z"
          fill="#16A34A"
          stroke="#111111"
          strokeWidth="15"
          strokeLinejoin="round"
        />

        {/* Apple Body */}
        <path
          d="M 0,-69 C -21,-95 -48,-104 -64,-101 C -90,-95 -111,-64 -111,-16 C -111,26 -101,42 -90,64 C -80,87 -58,102 -37,102 C -21,102 -8,89 0,87 C 8,89 21,102 37,102 C 58,102 80,87 90,64 C 101,42 111,26 111,-16 C 111,-64 90,-95 64,-101 C 48,-104 21,-95 0,-69 Z"
          fill="#CCFF00"
          stroke="#111111"
          strokeWidth="15"
          strokeLinejoin="round"
        />

        {/* Editorial Graphic Highlight */}
        <path
          d="M -58,-58 C -87,-30 -87,13 -64,42"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="13"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
};
