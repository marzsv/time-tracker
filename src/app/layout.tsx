import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { MoneyVisibilityToggle } from "@/components/money-visibility-toggle";
import { NavLink } from "@/components/nav-link";
import { formatCalendarDate, todayCalendarDate } from "@/lib/calendar";
import { MONEY_VISIBILITY_STORAGE_KEY } from "@/lib/constants";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Time Tracker",
    template: "%s · Time Tracker",
  },
  description: "Registro de horas e invoices",
};

/**
 * Restores the hidden-money choice before the body paints, so a reload never
 * flashes the amounts the eye toggle is meant to hide. After this runs, the
 * attribute belongs to MoneyVisibilityToggle.
 */
const MONEY_VISIBILITY_INIT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(MONEY_VISIBILITY_STORAGE_KEY)})==="1")document.documentElement.dataset.hideMoney=""}catch(e){}`;

const NAV_LINKS = [
  { href: "/tickets", label: "Tickets" },
  { href: "/import", label: "Importar" },
  { href: "/invoices", label: "Invoices" },
  { href: "/forecast", label: "Pronóstico" },
  { href: "/client", label: "Cliente" },
  { href: "/issuer", label: "Emisor" },
  { href: "/settings", label: "Configuración" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  const today = formatCalendarDate(todayCalendarDate());

  return (
    // suppressHydrationWarning: the init script may add data-hide-money to
    // <html> before React hydrates, and that difference is deliberate.
    <html
      lang="es"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <script
          dangerouslySetInnerHTML={{ __html: MONEY_VISIBILITY_INIT_SCRIPT }}
        />
        <header className="border-b border-black/10 dark:border-white/15">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
            <Link
              href="/"
              className="whitespace-nowrap font-semibold tracking-tight"
            >
              Time Tracker
            </Link>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <NavLink href={`/day/${today}`} activePrefix="/day">
                Hoy
              </NavLink>
              {NAV_LINKS.map((link) => (
                <NavLink key={link.href} href={link.href}>
                  {link.label}
                </NavLink>
              ))}
            </div>
            <div className="ml-auto">
              <MoneyVisibilityToggle />
            </div>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
