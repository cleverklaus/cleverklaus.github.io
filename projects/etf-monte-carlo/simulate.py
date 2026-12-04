"""Monte Carlo simulation of 12-month price paths for three ETF themes.

Each fund is simulated on its own with geometric Brownian motion, using daily
steps. Prices are indexed to 100 today, so the chart shows what 100 invested
today could become, not a quoted price.

Inputs (volatility, annualised, from published sources):
    S&P 500                         16.00%  standard deviation of annual returns, 1975-2024 (Motley Fool)
    Future of Defence UCITS (NATO)  19.42%  3-year annualised volatility (justETF)
    Automation & Robotics (RBOT)    24.19%  3-year standard deviation to 31 Oct 2026 (iShares)

Expected return: the S&P 500's long-run annualised total return since 1957
(10.3%, Yahoo Finance / Motley Fool) is applied to all three funds. NATO has
only three years of history, and its 3-year annualised return of roughly 38%
would be a poor guess for the next year. With the same median growth for every
fund, the chart isolates what differs between them: how wide the range of
outcomes is. Change MEDIAN_ANNUAL_RETURN to test another assumption.

This is an illustration of risk, not a forecast and not investment advice.

Run:  python3 simulate.py
Needs: numpy, matplotlib
"""

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

SEED = 42
N_PATHS = 10_000
TRADING_DAYS = 252
START_VALUE = 100.0
MEDIAN_ANNUAL_RETURN = 0.103  # applied to every fund, see module docstring

FUNDS = [
    # name, annualised volatility, line colour (validated categorical slots 1-3)
    ("S&P 500", 0.1600, "#257de0"),
    ("Future of Defence (NATO)", 0.1942, "#f47230"),
    ("Automation & Robotics (RBOT)", 0.2419, "#00b894"),
]

INK = "#191919"
MUTED = "#666666"
GRID = "#e3e6ea"


def simulate(volatility, rng):
    """Return an array of shape (N_PATHS, TRADING_DAYS + 1), starting at START_VALUE."""
    dt = 1.0 / TRADING_DAYS
    drift = np.log1p(MEDIAN_ANNUAL_RETURN)  # median path grows at the chosen annual return
    shocks = rng.standard_normal((N_PATHS, TRADING_DAYS))
    log_steps = drift * dt + volatility * np.sqrt(dt) * shocks
    log_paths = np.concatenate([np.zeros((N_PATHS, 1)), np.cumsum(log_steps, axis=1)], axis=1)
    return START_VALUE * np.exp(log_paths)


def main():
    rng = np.random.default_rng(SEED)
    days = np.arange(TRADING_DAYS + 1)
    results = []
    for name, vol, colour in FUNDS:
        paths = simulate(vol, rng)
        p5, p50, p95 = np.percentile(paths, [5, 50, 95], axis=0)
        final = paths[:, -1]
        results.append((name, vol, colour, p5, p50, p95, float((final < START_VALUE).mean())))

    print(f"{N_PATHS:,} paths per fund, {TRADING_DAYS} trading days, median return {MEDIAN_ANNUAL_RETURN:.1%}")
    print(f"{'Fund':32}{'Vol':>8}{'5th':>8}{'Median':>8}{'95th':>8}{'P(loss)':>10}")
    for name, vol, _, p5, p50, p95, p_loss in results:
        print(f"{name:32}{vol:>8.1%}{p5[-1]:>8.1f}{p50[-1]:>8.1f}{p95[-1]:>8.1f}{p_loss:>10.1%}")

    fig, ax = plt.subplots(figsize=(11, 6.1), dpi=200)
    fig.patch.set_facecolor("white")
    ax.set_facecolor("white")

    for name, vol, colour, p5, p50, p95, _ in results:
        ax.fill_between(days, p5, p95, color=colour, alpha=0.09, linewidth=0)
        ax.plot(days, p5, color=colour, linewidth=2, solid_capstyle="round")
        ax.plot(days, p95, color=colour, linewidth=2, solid_capstyle="round")

    # Every fund shares the same median path, so one reference line is enough.
    median = START_VALUE * (1 + MEDIAN_ANNUAL_RETURN) ** (days / TRADING_DAYS)
    ax.plot(days, median, color=INK, linewidth=2, linestyle=(0, (4, 3)))
    ax.axhline(START_VALUE, color=MUTED, linewidth=1, alpha=0.6)

    # Direct labels at the upper end of each fund's range, spaced to avoid collisions.
    end = TRADING_DAYS
    for name, vol, colour, p5, p50, p95, _ in results:
        ax.annotate(
            f"{name}\n{p5[-1]:.0f} to {p95[-1]:.0f}",
            xy=(end, p95[-1]), xytext=(8, 0), textcoords="offset points",
            color=INK, fontsize=10, va="center", ha="left", fontweight="bold",
            annotation_clip=False,
        )
        ax.plot([end], [p95[-1]], marker="o", markersize=8, color=colour,
                markeredgecolor="white", markeredgewidth=2, clip_on=False)
        ax.plot([end], [p5[-1]], marker="o", markersize=8, color=colour,
                markeredgecolor="white", markeredgewidth=2, clip_on=False)
    ax.annotate(f"Median, all three: {median[-1]:.0f}", xy=(end, median[-1]), xytext=(8, 0),
                textcoords="offset points", color=MUTED, fontsize=10, va="center",
                ha="left", annotation_clip=False)

    ticks = [0, 63, 126, 189, 252]
    ax.set_xticks(ticks)
    ax.set_xticklabels(["Today", "+3 months", "+6 months", "+9 months", "+12 months"])
    ax.set_xlim(0, TRADING_DAYS)
    ax.set_ylabel("Value of 100 invested today", color=MUTED, fontsize=10)
    ax.tick_params(colors=MUTED, labelsize=10, length=0)
    ax.grid(axis="y", color=GRID, linewidth=1)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(GRID)

    fig.suptitle("Simulated range of outcomes over the next 12 months", x=0.08, ha="left",
                 fontsize=14, fontweight="bold", color=INK, y=0.97)
    ax.set_title(f"Shaded band: 5th to 95th percentile of {N_PATHS:,} simulated paths per fund. "
                 "Illustration, not a forecast.", loc="left", fontsize=10, color=MUTED, pad=12)

    handles = [plt.Line2D([0], [0], color=c, linewidth=2.5) for _, _, c, *_ in results]
    fig.legend(handles, [r[0] for r in results], loc="lower left", bbox_to_anchor=(0.08, 0.005),
               ncol=3, frameon=False, fontsize=10, labelcolor=INK, handlelength=1.6)

    fig.subplots_adjust(left=0.08, right=0.74, top=0.84, bottom=0.17)
    fig.savefig("etf-monte-carlo.png", facecolor="white")
    print("saved etf-monte-carlo.png")


if __name__ == "__main__":
    main()
