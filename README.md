# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lovewhuiyuanai/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Vantage Token Radar** — a deterministic, zero-network pre-token launch radar and pro-rata farm economics dashboard built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

- **Complete 758-Protocol Accounting Ledger**: Partitions every protocol in the sealed DefiLlama snapshot into `198` ranked pre-token protocols (`40/40` watchlist + `138` early `< $50M` + `20` parent-linked `>= $50M`), `416` separated live-token peers, and `144` excluded CEX/bridge/staked/wrapped/versioned products — plus data-driven live-sibling prefix warnings.
- **Out-of-Sample Validated Valuation & Launch Odds**: Fits an IRLS Huber log-log size curve (`5-fold CV ×3.41` vs starter `×5.24`, chronological walk-forward `×2.65` vs `×5.29`, placebo `p = 0.016`) paired with a Weibull-saturated survival logistic 12-month launch hazard (`5-fold CV AUC 0.773`, `>= $50M` split `AUC 0.774`, placebo `p = 0.016`) and 60-draw deterministic bootstrap rank & value intervals.
- **Browser-Refitted Zero-Delta Integrity**: `dashboard/model.js` is executed identically in `main.ts` and in the browser directly from the raw snapshot, verifying `198/198` rows at `$0 max diff` against `board.json`, with zero source truncation inside the 64 KB dossier budget.
- **Concrete Costed & Timed Farm Playbooks**: Routes each protocol to its lowest-gas supported chain, computes pro-rata gross EV, gas, opportunity cost, friction, net EV, net `$/hr`, break-even capital, and `FARM / MARGINAL / SKIP` verdicts, and outputs 6 concrete costed and timed steps per protocol.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
