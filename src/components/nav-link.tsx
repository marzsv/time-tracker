"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Header link that highlights when its section is the one on screen. The
 * active style is an underline, not a weight change, so the row never shifts
 * width when navigating. `activePrefix` covers sections whose pages live
 * under a dynamic segment: "Hoy" points at today's date but owns every
 * /day/... page.
 */
export function NavLink({
  href,
  activePrefix,
  children,
}: {
  href: string;
  activePrefix?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const prefix = activePrefix ?? href;
  const isActive = pathname === prefix || pathname.startsWith(`${prefix}/`);

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={
        isActive
          ? "underline underline-offset-4"
          : "opacity-70 transition hover:opacity-100 hover:underline"
      }
    >
      {children}
    </Link>
  );
}
