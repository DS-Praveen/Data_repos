"""
Three market-clearing mechanisms for P2P energy trading.

Each function receives sorted buy/sell bid lists and returns
(trades, clearing_price, total_kw, surplus_kw, deficit_kw).
"""

from __future__ import annotations
from dataclasses import dataclass


@dataclass
class Bid:
    peer_id: str
    side: str          # "buy" | "sell"
    quantity_kw: float
    price: float


@dataclass
class Trade:
    buyer_id: str
    seller_id: str
    quantity_kw: float
    price: float


# ─────────────────────────────────────────────────────────────────────
#  1. Double Auction
#     Classic: sort buys descending, sells ascending, match while
#     buy_price >= sell_price.  Trade price = midpoint of marginal pair.
# ─────────────────────────────────────────────────────────────────────

def double_auction(buys: list[Bid], sells: list[Bid]) -> tuple[list[Trade], float | None]:
    buys  = sorted(buys,  key=lambda b: b.price, reverse=True)
    sells = sorted(sells, key=lambda b: b.price)

    trades: list[Trade] = []
    bi, si = 0, 0

    while bi < len(buys) and si < len(sells):
        buy, sell = buys[bi], sells[si]
        if buy.price < sell.price:
            break
        qty = min(buy.quantity_kw, sell.quantity_kw)
        price = (buy.price + sell.price) / 2.0
        trades.append(Trade(buy.peer_id, sell.peer_id, qty, round(price, 4)))

        buy.quantity_kw  -= qty
        sell.quantity_kw -= qty
        if buy.quantity_kw  <= 1e-9: bi += 1
        if sell.quantity_kw <= 1e-9: si += 1

    clearing_price = trades[-1].price if trades else None
    return trades, clearing_price


# ─────────────────────────────────────────────────────────────────────
#  2. Mid-Market Rate (MMR)
#     Clearing price = average of highest buy and lowest sell.
#     All feasible pairs trade at that single price.
# ─────────────────────────────────────────────────────────────────────

def mid_market_rate(buys: list[Bid], sells: list[Bid]) -> tuple[list[Trade], float | None]:
    if not buys or not sells:
        return [], None

    buys  = sorted(buys,  key=lambda b: b.price, reverse=True)
    sells = sorted(sells, key=lambda b: b.price)

    best_buy  = buys[0].price
    best_sell = sells[0].price
    if best_buy < best_sell:
        return [], None

    mmr = round((best_buy + best_sell) / 2.0, 4)

    eligible_buys  = [b for b in buys  if b.price >= mmr]
    eligible_sells = [s for s in sells if s.price <= mmr]

    trades: list[Trade] = []
    bi, si = 0, 0
    while bi < len(eligible_buys) and si < len(eligible_sells):
        buy, sell = eligible_buys[bi], eligible_sells[si]
        qty = min(buy.quantity_kw, sell.quantity_kw)
        trades.append(Trade(buy.peer_id, sell.peer_id, qty, mmr))

        buy.quantity_kw  -= qty
        sell.quantity_kw -= qty
        if buy.quantity_kw  <= 1e-9: bi += 1
        if sell.quantity_kw <= 1e-9: si += 1

    return trades, mmr


# ─────────────────────────────────────────────────────────────────────
#  3. Supply-Demand Ratio (SDR)
#     Price = base_sell * (1 + demand/supply ratio modifier).
#     Tighter supply → higher price; oversupply → lower price.
# ─────────────────────────────────────────────────────────────────────

def supply_demand_ratio(buys: list[Bid], sells: list[Bid]) -> tuple[list[Trade], float | None]:
    total_demand = sum(b.quantity_kw for b in buys)
    total_supply = sum(s.quantity_kw for s in sells)

    if total_supply <= 1e-9 or not buys or not sells:
        return [], None

    ratio = total_demand / total_supply
    avg_sell = sum(s.price for s in sells) / len(sells)

    # Price scales linearly with demand/supply ratio, clamped [0.5x, 2x]
    scale = max(0.5, min(2.0, ratio))
    sdr_price = round(avg_sell * scale, 4)

    buys  = sorted(buys,  key=lambda b: b.price, reverse=True)
    sells = sorted(sells, key=lambda b: b.price)

    trades: list[Trade] = []
    bi, si = 0, 0
    while bi < len(buys) and si < len(sells):
        buy, sell = buys[bi], sells[si]
        if buy.price < sdr_price or sell.price > sdr_price:
            break
        qty = min(buy.quantity_kw, sell.quantity_kw)
        trades.append(Trade(buy.peer_id, sell.peer_id, qty, sdr_price))

        buy.quantity_kw  -= qty
        sell.quantity_kw -= qty
        if buy.quantity_kw  <= 1e-9: bi += 1
        if sell.quantity_kw <= 1e-9: si += 1

    return trades, sdr_price


# ─────────────────────────────────────────────────────────────────────
#  Dispatcher
# ─────────────────────────────────────────────────────────────────────

MECHANISMS = {
    "double_auction":       double_auction,
    "mid_market_rate":      mid_market_rate,
    "supply_demand_ratio":  supply_demand_ratio,
}


def clear_market(
    mechanism: str,
    buys: list[Bid],
    sells: list[Bid],
) -> dict:
    fn = MECHANISMS[mechanism]
    trades, clearing_price = fn(buys, sells)

    total_traded = sum(t.quantity_kw for t in trades)
    total_demand = sum(b.quantity_kw for b in buys)
    total_supply = sum(s.quantity_kw for s in sells)
    surplus = max(0.0, total_supply - total_demand)
    deficit = max(0.0, total_demand - total_supply)

    return {
        "trades":         trades,
        "clearing_price": clearing_price,
        "total_traded_kw": round(total_traded, 4),
        "surplus_kw":     round(surplus, 4),
        "deficit_kw":     round(deficit, 4),
    }
