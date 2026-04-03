"""
IEEE 33-Bus AC power-flow simulation using OpenDSS (opendssdirect.py).

Responsibilities
----------------
1. Load the IEEE 33-bus .dss model.
2. Map registered prosumers / consumers to buses.
3. After market clearing, overlay trade results as load deltas on mapped buses.
4. Solve AC power flow — return per-bus V(p.u.), total losses(kW),
   per-line loading(%), and network-use charges for voltage violations.
5. Append every run to a CSV log.
6. Generate a matplotlib voltage-profile bar chart saved to disk.
"""

from __future__ import annotations

import csv
import os
import math
from datetime import datetime
from pathlib import Path

import opendssdirect as dss
import matplotlib
matplotlib.use("Agg")                       # headless backend
import matplotlib.pyplot as plt
import numpy as np

# ── Paths ─────────────────────────────────────────────────────────────
_HERE        = Path(__file__).resolve().parent
DSS_FILE     = _HERE / "network" / "IEEE_33bus.dss"
LOG_DIR      = _HERE / "logs"
PLOT_DIR     = _HERE / "plots"
CSV_LOG_FILE = LOG_DIR / "powerflow_log.csv"

# ── Grid constraint thresholds ────────────────────────────────────────
V_UPPER_PU   = 1.05
V_LOWER_PU   = 0.95
CHARGE_RATE_PER_KW = 0.02        # $/kW network-use charge per violation

# ── Default peer → bus mapping ────────────────────────────────────────
# Buyers (consumers) on tail-end buses, sellers (prosumers) on mid-feeder
# buses.  Peers not in this map are assigned round-robin starting at bus 10.
DEFAULT_BUS_MAP: dict[str, int] = {}
_ASSIGNABLE_BUSES = list(range(2, 34))       # buses 2–33 (bus 1 = substation)
_next_rr_idx = 0


def _ensure_dirs():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    PLOT_DIR.mkdir(parents=True, exist_ok=True)


def _get_bus_for_peer(peer_id: str) -> int:
    """Return a bus number for a peer, assigning round-robin if unknown."""
    global _next_rr_idx
    if peer_id in DEFAULT_BUS_MAP:
        return DEFAULT_BUS_MAP[peer_id]
    # Assign and remember
    bus = _ASSIGNABLE_BUSES[_next_rr_idx % len(_ASSIGNABLE_BUSES)]
    DEFAULT_BUS_MAP[peer_id] = bus
    _next_rr_idx += 1
    return bus


# ══════════════════════════════════════════════════════════════════════
#  Core: load DSS, overlay trades, solve, extract results
# ══════════════════════════════════════════════════════════════════════

def _load_base_network():
    """Compile the IEEE 33-bus DSS file from scratch."""
    dss.Basic.ClearAll()
    dss.Text.Command(f'Redirect "{DSS_FILE}"')


def _apply_trade_loads(trades: list[dict]):
    """
    For each trade, add a temporary load (buyer draws) and generator
    (seller injects) on their mapped buses so the power flow reflects
    the P2P energy exchange.

    Expected trade dict keys: buyer_id, seller_id, quantity_kw.
    """
    for idx, t in enumerate(trades):
        qty = t["quantity_kw"]

        # Buyer side — additional load at buyer's bus
        buyer_bus = _get_bus_for_peer(t["buyer_id"])
        dss.Text.Command(
            f"New Load.P2P_Buy_{idx}  Bus1={buyer_bus}  "
            f"Phases=3  kV=12.66  kW={qty}  kvar={qty * 0.4}  Model=1"
        )

        # Seller side — negative load (generation) at seller's bus
        seller_bus = _get_bus_for_peer(t["seller_id"])
        dss.Text.Command(
            f"New Generator.P2P_Sell_{idx}  Bus1={seller_bus}  "
            f"Phases=3  kV=12.66  kW={qty}  kvar=0  Model=1"
        )


def _solve():
    """Solve AC power flow and return convergence status."""
    dss.Solution.Solve()
    return dss.Solution.Converged()


def _extract_bus_voltages() -> dict[str, float]:
    """Return {bus_name: min V(p.u.)} for every bus."""
    voltages: dict[str, float] = {}
    bus_names = dss.Circuit.AllBusNames()
    for name in bus_names:
        dss.Circuit.SetActiveBus(name)
        pu_vals = dss.Bus.puVmagAngle()
        # puVmagAngle returns [mag1, ang1, mag2, ang2, ...] — take magnitudes
        mags = [pu_vals[i] for i in range(0, len(pu_vals), 2)]
        voltages[name] = round(min(mags), 5) if mags else 1.0
    return voltages


def _extract_line_loadings() -> list[dict]:
    """Return per-line loading as % of normal rating."""
    loadings: list[dict] = []
    flag = dss.Lines.First()
    while flag > 0:
        name = dss.Lines.Name()
        norm_amps = dss.Lines.NormAmps()

        # Get actual current via CktElement
        dss.Circuit.SetActiveElement(f"Line.{name}")
        currents = dss.CktElement.CurrentsMagAng()
        # CurrentsMagAng: [mag1, ang1, mag2, ang2, ...] for each terminal
        mags = [currents[i] for i in range(0, len(currents), 2)]
        max_current = max(mags) if mags else 0.0

        loading_pct = (max_current / norm_amps * 100.0) if norm_amps > 0 else 0.0
        loadings.append({
            "line":        name,
            "max_amps":    round(max_current, 2),
            "norm_amps":   round(norm_amps, 2),
            "loading_pct": round(loading_pct, 2),
        })
        flag = dss.Lines.Next()
    return loadings


def _extract_losses() -> dict[str, float]:
    """Total real and reactive losses for the circuit."""
    losses = dss.Circuit.Losses()      # returns [W, VAr]
    return {
        "total_loss_kw":   round(losses[0] / 1000.0, 4),
        "total_loss_kvar": round(losses[1] / 1000.0, 4),
    }


# ══════════════════════════════════════════════════════════════════════
#  Voltage-violation network charges
# ══════════════════════════════════════════════════════════════════════

def _compute_network_charges(
    trades: list[dict],
    bus_voltages: dict[str, float],
) -> list[dict]:
    """
    If a trade's buyer or seller bus has V > 1.05 or V < 0.95,
    assess a network-use charge proportional to the traded quantity.
    """
    charges: list[dict] = []
    for idx, t in enumerate(trades):
        buyer_bus  = str(_get_bus_for_peer(t["buyer_id"]))
        seller_bus = str(_get_bus_for_peer(t["seller_id"]))
        qty = t["quantity_kw"]

        for role, bus_name, peer_id in [
            ("buyer",  buyer_bus,  t["buyer_id"]),
            ("seller", seller_bus, t["seller_id"]),
        ]:
            v = bus_voltages.get(bus_name, 1.0)
            if v > V_UPPER_PU or v < V_LOWER_PU:
                charge = round(qty * CHARGE_RATE_PER_KW, 4)
                charges.append({
                    "trade_idx":  idx,
                    "peer_id":    peer_id,
                    "role":       role,
                    "bus":        bus_name,
                    "voltage_pu": v,
                    "violation":  "overvoltage" if v > V_UPPER_PU else "undervoltage",
                    "charge_usd": charge,
                })
    return charges


# ══════════════════════════════════════════════════════════════════════
#  CSV logging
# ══════════════════════════════════════════════════════════════════════

def _log_to_csv(round_num: int, bus_voltages: dict[str, float], losses: dict, feasible: bool):
    _ensure_dirs()
    file_exists = CSV_LOG_FILE.exists()
    with open(CSV_LOG_FILE, "a", newline="") as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow([
                "timestamp", "round", "feasible",
                "loss_kw", "loss_kvar",
                "v_min_pu", "v_min_bus", "v_max_pu", "v_max_bus",
                "buses_under_0.95", "buses_over_1.05",
            ])

        v_min_bus = min(bus_voltages, key=bus_voltages.get)
        v_max_bus = max(bus_voltages, key=bus_voltages.get)
        under = sum(1 for v in bus_voltages.values() if v < V_LOWER_PU)
        over  = sum(1 for v in bus_voltages.values() if v > V_UPPER_PU)

        writer.writerow([
            datetime.utcnow().isoformat(), round_num, feasible,
            losses["total_loss_kw"], losses["total_loss_kvar"],
            bus_voltages[v_min_bus], v_min_bus,
            bus_voltages[v_max_bus], v_max_bus,
            under, over,
        ])


# ══════════════════════════════════════════════════════════════════════
#  Matplotlib voltage-profile plot
# ══════════════════════════════════════════════════════════════════════

def _plot_voltage_profile(round_num: int, bus_voltages: dict[str, float]) -> str:
    _ensure_dirs()

    # Sort buses numerically where possible
    def _sort_key(name: str):
        try:
            return int(name)
        except ValueError:
            return float("inf")

    sorted_buses = sorted(bus_voltages.keys(), key=_sort_key)
    voltages = [bus_voltages[b] for b in sorted_buses]

    fig, ax = plt.subplots(figsize=(14, 5))
    x = np.arange(len(sorted_buses))

    colors = []
    for v in voltages:
        if v > V_UPPER_PU:
            colors.append("#e74c3c")       # red — overvoltage
        elif v < V_LOWER_PU:
            colors.append("#e67e22")       # orange — undervoltage
        else:
            colors.append("#2ecc71")       # green — normal

    ax.bar(x, voltages, color=colors, edgecolor="black", linewidth=0.4)
    ax.axhline(y=V_UPPER_PU, color="red",    linestyle="--", linewidth=0.8, label=f"Upper limit ({V_UPPER_PU} pu)")
    ax.axhline(y=V_LOWER_PU, color="orange", linestyle="--", linewidth=0.8, label=f"Lower limit ({V_LOWER_PU} pu)")
    ax.axhline(y=1.0,        color="gray",   linestyle=":",  linewidth=0.6, label="Nominal (1.0 pu)")

    ax.set_xticks(x)
    ax.set_xticklabels(sorted_buses, rotation=45, ha="right", fontsize=7)
    ax.set_xlabel("Bus")
    ax.set_ylabel("Voltage (p.u.)")
    ax.set_title(f"IEEE 33-Bus Voltage Profile — Round {round_num}")
    ax.legend(loc="lower left", fontsize=8)
    ax.set_ylim(0.88, 1.08)
    ax.grid(axis="y", alpha=0.3)

    fig.tight_layout()
    plot_path = PLOT_DIR / f"voltage_profile_round_{round_num}.png"
    fig.savefig(plot_path, dpi=150)
    plt.close(fig)

    return str(plot_path)


# ══════════════════════════════════════════════════════════════════════
#  Public API — called from main.py
# ══════════════════════════════════════════════════════════════════════

def run_power_flow(
    trades: list[dict],
    *,
    round_num: int = 0,
) -> dict:
    """
    Run full AC power flow on IEEE 33-bus with P2P trade overlays.

    Parameters
    ----------
    trades : list[dict]
        Each dict must have: buyer_id, seller_id, quantity_kw.
    round_num : int
        Market round number (for logging / plot filenames).

    Returns
    -------
    dict with keys:
        feasible          bool
        converged         bool
        total_flow_kw     float   – aggregate traded power
        losses            dict    – {total_loss_kw, total_loss_kvar}
        bus_voltages      dict    – {bus_name: V(p.u.)}
        v_min             float
        v_max             float
        line_loadings     list[dict]
        max_loading_pct   float
        violations        list[str]
        network_charges   list[dict]
        total_charges_usd float
        plot_path         str | None
    """
    # 1. Load base network
    _load_base_network()

    # 2. Overlay trade-driven loads / generation
    _apply_trade_loads(trades)

    # 3. Solve AC power flow
    converged = _solve()

    total_flow = sum(t["quantity_kw"] for t in trades) if trades else 0.0

    if not converged:
        return {
            "feasible":          False,
            "converged":         False,
            "total_flow_kw":     round(total_flow, 4),
            "losses":            {"total_loss_kw": 0.0, "total_loss_kvar": 0.0},
            "bus_voltages":      {},
            "v_min":             0.0,
            "v_max":             0.0,
            "line_loadings":     [],
            "max_loading_pct":   0.0,
            "violations":        ["Power flow did not converge"],
            "network_charges":   [],
            "total_charges_usd": 0.0,
            "plot_path":         None,
        }

    # 4. Extract results
    bus_voltages  = _extract_bus_voltages()
    line_loadings = _extract_line_loadings()
    losses        = _extract_losses()

    v_min = min(bus_voltages.values()) if bus_voltages else 1.0
    v_max = max(bus_voltages.values()) if bus_voltages else 1.0
    max_loading = max((l["loading_pct"] for l in line_loadings), default=0.0)

    # 5. Check violations
    violations: list[str] = []
    under_buses = [b for b, v in bus_voltages.items() if v < V_LOWER_PU]
    over_buses  = [b for b, v in bus_voltages.items() if v > V_UPPER_PU]

    if under_buses:
        violations.append(
            f"Undervoltage (<{V_LOWER_PU} pu) at buses: {', '.join(under_buses)}"
        )
    if over_buses:
        violations.append(
            f"Overvoltage (>{V_UPPER_PU} pu) at buses: {', '.join(over_buses)}"
        )
    if max_loading > 100.0:
        overloaded = [l["line"] for l in line_loadings if l["loading_pct"] > 100.0]
        violations.append(
            f"Thermal overload on lines: {', '.join(overloaded)}"
        )

    feasible = len(violations) == 0

    # 6. Compute network charges for voltage violations
    network_charges = _compute_network_charges(trades, bus_voltages)
    total_charges   = round(sum(c["charge_usd"] for c in network_charges), 4)

    # 7. CSV log
    _log_to_csv(round_num, bus_voltages, losses, feasible)

    # 8. Voltage plot
    plot_path = _plot_voltage_profile(round_num, bus_voltages)

    return {
        "feasible":          feasible,
        "converged":         True,
        "total_flow_kw":     round(total_flow, 4),
        "losses":            losses,
        "bus_voltages":      bus_voltages,
        "v_min":             round(v_min, 5),
        "v_max":             round(v_max, 5),
        "line_loadings":     line_loadings,
        "max_loading_pct":   round(max_loading, 2),
        "violations":        violations,
        "network_charges":   network_charges,
        "total_charges_usd": total_charges,
        "plot_path":         plot_path,
    }
