# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Vantage Token Radar** — a deterministic, zero-network pre-token launch radar and pro-rata farm economics dashboard built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

- **Complete 758-Protocol Accounting Ledger**: Partitions every protocol in the sealed DefiLlama snapshot into `198` ranked pre-token protocols (`40/40` watchlist + `138` early `< $50M` + `20` parent-linked `>= $50M`), `416` separated live-token peers, and `144` excluded CEX/bridge/staked/wrapped/versioned products — plus data-driven live-sibling prefix warnings.
- **Out-of-Sample Validated Issuer-Aggregated Valuation & Launch Odds**: Aggregates multi-version live protocols by canonical issuer (`n = 87` clean live DeFi peers), fits a two-regime monotone IRLS Huber log-log value curve (`5-fold CV ×2.99 / RMSLE 1.864` vs starter `×4.30 / 2.182`, listing-order walk-forward `×3.22 / 2.222` vs `×5.24 / 2.823`, 80-shuffle placebo `p = 0.012`), and pairs it with a clean-issuer (`n = 420`) LOO Empirical-Bayes Weibull-saturated logistic 12-month launch hazard (`5-fold CV AUC 0.821 / Brier 0.171` vs `0.249` base, `< $50M → >= $50M` split `AUC 0.836 / Brier 0.171`, placebo `p = 0.012`) plus 60-draw deterministic bootstrap intervals.
- **Browser-Refitted Zero-Delta Integrity**: `dashboard/model.js` is executed identically in `main.ts` and in the browser directly from the raw snapshot, verifying `198/198` rows at `$0 max diff` against `board.json`, with zero source truncation inside the 64 KB dossier budget.
- **Dual-Horizon Penny-Exact Costed & Timed Farm Playbooks**: Routes each protocol to its lowest-gas supported chain, computes pro-rata gross EV, gas, opportunity cost, friction, break-even capital, break-even launch odds, and both **Lock-in 12m** and **Must-hold window** Net EV (`FARM / MARGINAL / SKIP`), and outputs 6 concrete costed and timed steps whose itemized costs sum penny-for-penny to total cost across all 198 rows.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
