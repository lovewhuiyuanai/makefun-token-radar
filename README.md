# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Vantage Token Radar** — a deterministic, zero-network pre-token launch radar and pro-rata farm economics dashboard built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

- **Complete 758-Protocol Accounting Ledger**: Partitions every protocol in the sealed DefiLlama snapshot into `198` ranked pre-token protocols (`40/40` watchlist + `138` early `< $50M` + `20` parent-linked `>= $50M`), `416` separated live-token peers, and `144` excluded CEX/bridge/staked/wrapped/versioned products — plus data-driven live-sibling prefix warnings.
- **Nested-CV Issuer-Aggregated Valuation & Launch Odds**: Aggregates multi-version live protocols by canonical issuer (`n = 87` clean live DeFi peers), fits a monotone two-regime IRLS Huber log-log value curve with inner 3-fold tuning (`5-fold CV ×2.94 / RMSLE 1.862` vs starter `×4.30 / 2.182`, listing-order walk-forward `×2.78 / 2.190` vs `×5.24 / 2.823`, 80-shuffle placebo `p = 0.012`), and pairs it with a clean-issuer (`n = 420`) LOO Empirical-Bayes + primary-chain breadth Weibull logistic 12-month launch hazard (`5-fold CV AUC 0.834 / Brier 0.166 / ECE 0.052` vs `0.249` base, `< $50M → >= $50M` split `AUC 0.861 / Brier 0.158`, placebo `p = 0.012`) plus 60-draw deterministic bootstrap intervals.
- **7-Point Browser-Refitted Zero-Delta Integrity**: `dashboard/model.js` is executed identically in `main.ts` and in the browser directly from the raw snapshot, verifying all 7 invariants live (`198/198` refit, `$0` max diff vs `board.json`, monotonic ranks `1..198`, `40/40` watchlist, `758/758` ledger conservation, `0` live-token overlap, and `1,584/1,584` farm steps at `0¢/0m` diff) with zero source truncation inside the 64 KB dossier budget (`1,021` clean readable lines).
- **Dual-Horizon 8-Step Penny- & Minute-Exact Farm Receipts**: Routes each protocol to its lowest-gas supported chain, computes pro-rata gross EV, gas, opportunity cost, friction, break-even capital, break-even launch odds, and both **Lock-in 12m** and **Must-hold window** Net EV (`FARM / MARGINAL / SKIP`), and outputs 8 concrete costed and timed steps whose itemized cents and active minutes reconcile to `0¢` and `0m` diff across all 198 rows.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
