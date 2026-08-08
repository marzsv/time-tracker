import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { formatCalendarDate, todayCalendarDate } from "@/lib/calendar";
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

const NAV_LINKS = [
  { href: "/tickets", label: "Tickets" },
  { href: "/import", label: "Importar" },
  { href: "/invoices", label: "Invoices" },
  { href: "/forecast", label: "Pronóstico" },
  { href: "/issuer", label: "Emisor" },
  { href: "/settings", label: "Configuración" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  const today = formatCalendarDate(todayCalendarDate());

  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <header className="border-b border-black/10 dark:border-white/15">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
            <Link href="/" className="font-semibold tracking-tight">
              Time Tracker
            </Link>
            <div className="flex gap-4 text-sm">
              <Link href={`/day/${today}`} className="hover:underline">
                Hoy
              </Link>
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="hover:underline"
                >
                  {link.label}
                </Link>
              ))}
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
