import type { ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import "./globals.css";

export const metadata = {
  title: "TailGuard — Policy-Guarded Solana Token Agent",
  description:
    "An autonomous monitoring agent for long-tail Solana tokens: CoinGecko-powered risk scoring, hard spending policy with diagnostic bits, and devnet-attested decisions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="site-header-inner">
            <Link href="/" className="logo">
              <ShieldCheck size={26} color="#2dd4bf" />
              <span>
                TailGuard
                <span className="tag">policy-guarded token agent</span>
              </span>
            </Link>
            <nav className="site-nav">
              <Link href="/">Agent dashboard</Link>
              <a
                href="https://github.com/eddiedat111/tailguard"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span className="attribution">Data by Coingecko API</span>
            <span>Solana mint data via public RPC (read-only).</span>
            <span>Agent attestations on Solana devnet. Paper positions only — not financial advice.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
