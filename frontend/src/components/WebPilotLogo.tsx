"use client";

import React, { useId } from "react";

interface WebPilotLogoProps {
  size?: number;
  variant?: "raw" | "badge" | "darkBadge";
  className?: string;
}

export function WebPilotLogo({
  size = 44,
  variant = "badge",
  className = "",
}: WebPilotLogoProps) {
  const uid = useId().replace(/:/g, "");
  const dotGradientId = `wp-dot-${uid}`;
  const brownRingGradientId = `wp-ring-${uid}`;
  const brownCursorGradientId = `wp-cursor-${uid}`;

  const logoContent = (
    <span className="relative inline-flex h-full w-full items-center justify-center">
      {/* Continuously orbiting outer segmented ring + caramel dot */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="wp-logo-orbit animate-[spin_7.5s_linear_infinite] absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient
            id={brownRingGradientId}
            x1="15"
            y1="15"
            x2="85"
            y2="85"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#5C3118" />
            <stop offset="100%" stopColor="#3B1D0D" />
          </linearGradient>
          <linearGradient
            id={dotGradientId}
            x1="68"
            y1="14"
            x2="86"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#D67C35" />
            <stop offset="100%" stopColor="#B35C1E" />
          </linearGradient>
        </defs>

        <path
          d="M 20.1 73.4 A 38 38 0 0 1 63.0 14.3"
          stroke={`url(#${brownRingGradientId})`}
          strokeWidth="7.5"
          strokeLinecap="round"
        />
        <path
          d="M 85.7 37.0 A 38 38 0 0 1 32.2 83.6"
          stroke={`url(#${brownRingGradientId})`}
          strokeWidth="7.5"
          strokeLinecap="round"
        />
        <circle cx="76.9" cy="23.1" r="8.2" fill={`url(#${dotGradientId})`} />
      </svg>

      {/* Upright rounded brown pointer arrow inside the ring */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="wp-logo-cursor relative h-full w-full"
      >
        <defs>
          <linearGradient
            id={brownCursorGradientId}
            x1="30"
            y1="30"
            x2="70"
            y2="70"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#5C3118" />
            <stop offset="100%" stopColor="#3B1D0D" />
          </linearGradient>
        </defs>
        <path
          d="M 0 -20 L 14.5 10.5 L 4.5 7.5 L 4.5 20 L -4.5 20 L -4.5 7.5 L -14.5 10.5 Z"
          transform="translate(50 51) rotate(-32)"
          fill={`url(#${brownCursorGradientId})`}
          stroke={`url(#${brownCursorGradientId})`}
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );

  if (variant === "raw") {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
      >
        {logoContent}
      </span>
    );
  }

  const containerStyle =
    variant === "darkBadge"
      ? "bg-gradient-to-br from-[#F7ECDE] to-[#EBD5BC] border border-[#D4B08A] shadow-md shadow-[#1C0F08]/35"
      : "bg-gradient-to-br from-[#FDFBF8] to-[#F3E5D4] border border-[#E2CBB0] shadow-sm";

  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl p-1.5 ${containerStyle} ${className}`}
    >
      {logoContent}
    </div>
  );
}

export default WebPilotLogo;
