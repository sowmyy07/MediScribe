"use client";
// Next.js Link that loads the page ahead of time only when the user is about to open it (pointer over
// it, finger down, or keyboard focus). The default loads every link on screen, and again after every
// save; on a small server those background loads made each save wait. Use this instead of next/link.
import NextLink from "next/link";
import { type ComponentProps, useState } from "react";

export default function Link({ onMouseEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [wanted, setWanted] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={wanted ? null : false}
      onMouseEnter={(e) => {
        setWanted(true);
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        setWanted(true);
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setWanted(true);
        onFocus?.(e);
      }}
    />
  );
}
