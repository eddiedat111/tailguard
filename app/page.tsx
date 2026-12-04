import Dashboard from "./Dashboard";

export default function HomePage() {
  return (
    <>
      <h1>TailGuard agent dashboard</h1>
      <p className="subtitle">
        An autonomous agent that watches long-tail Solana tokens, scores
        their risk from CoinGecko market data, and may only act inside a
        hard policy: per-action cap, daily cap, cooldown, allow/deny
        lists, max risk score, max slippage. Every decision — including
        rejections — is logged; executed actions are attested on Solana
        devnet by the agent wallet.
      </p>
      <Dashboard />
    </>
  );
}
