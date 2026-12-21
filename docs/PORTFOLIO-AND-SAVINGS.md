# Portfolio returns and subscription savings

## Reading your performance

The brokerage total includes uninvested cash. Each account uses its configured cash source, either the ledger balance or the cash positions. Allocation uses the same source. A missing price or negative combined cash balance prevents a meaningful allocation pie.

- **Value vs contributions** compares the current account total with a dated reference amount. Deposits and withdrawals after that date affect this difference.
- **Unrealized gain or loss** compares the shares you still own with their recorded cost. The chart groups identical symbols across the selected accounts and divides the combined gain by combined cost. Missing prices or a missing positive cost basis exclude that symbol from the percentage chart.
- **Money-weighted return** measures how your money performed during a period. Open Investments and choose **Calculate my return**. Use the opening value of all included accounts, including cash, in the selected currency. Enter each external deposit and withdrawal at its value on the transaction date. If starting from zero, include the first deposit. Internal transfers, purchases, sales and dividends kept in the portfolio stay inside the total. Include dividends paid out as withdrawals. Entries are temporary.
- **Sale tax** is separate. The return uses the current portfolio value before estimated taxes on a hypothetical sale. A broker's cost in USD and a Canadian tax cost base can differ.

The return calculation nets same-day cash flows and compounds them to the current valuation date. With an opening value of 100, a deposit of 100 exactly one year later and an ending value of 231 after two 365-day years, the gain is 31, the cumulative return is 21% and the annualized return is 10%. The calculator skips annualization for periods shorter than 365 days. It declines cash flows with multiple sign changes because there may be multiple solutions.

## Reviewing subscriptions

Open Subscriptions and choose **Explore subscription savings**. Select active subscriptions to model a full year without them. The preview uses 52 weekly, 26 biweekly, 12 monthly or one annual payment at current exchange rates. It assumes unchanged prices and excludes cancellation fees, refunds and remaining prepaid terms. No plan is modified. Past-due dates are counted separately from renewals due today through seven days ahead.

## Performance check

Local production builds of the demo overview, before and after changing link prefetching. Each row uses the median of five fresh Chromium contexts with fixed market responses. Timing is in milliseconds. Script size is the total decoded size of JavaScript resources loaded 600 ms after the first visible trend line, including prefetches.

| Width | First trend line | Click to first expense row | Decoded JavaScript |
| --- | ---: | ---: | ---: |
| 390 px | 908 → 879 | 188 → 158 | 2,768,206 → 1,757,777 bytes |
| 1440 px | 1,100 → 1,095 | 186 → 190 | 2,993,743 → 1,791,491 bytes |

The clearest difference is less background loading. The timing sample is small, especially relative to desktop run-to-run variation. Deferred routes may take longer on their first visit. These measurements exclude real account data, network latency and live market service performance.
