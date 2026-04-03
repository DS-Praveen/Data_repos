"""
P2P Energy Trading – FastAPI backend.

Endpoints
---------
POST /api/register          Register a peer (prosumer / consumer)
POST /api/bid               Submit a buy or sell bid for a round
POST /api/clear             Clear a round with a chosen mechanism
GET  /api/results/{round}   Fetch clearing result for a round
GET  /api/trades             List trades (optional ?round= filter)
WS   /ws/prices             Stream clearing prices in real time
"""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, Query
from fastapi.middleware.cors import CORSMiddleware

from database import get_db, init_db
from models import (
    RegisterRequest, BidRequest, ClearRequest,
    TradeOut, ClearingResultOut,
)
from clearing import Bid, clear_market
import grid_sim


# ═══════════════════════════════════════════════════════════════════════
#  WebSocket connection manager
# ═══════════════════════════════════════════════════════════════════════

class Pricebroadcaster:
    def __init__(self):
        self._clients: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self._clients.append(ws)

    def disconnect(self, ws: WebSocket):
        self._clients.remove(ws)

    async def broadcast(self, data: dict):
        payload = json.dumps(data)
        stale: list[WebSocket] = []
        for ws in self._clients:
            try:
                await ws.send_text(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self._clients.remove(ws)


broadcaster = Pricebroadcaster()


# ═══════════════════════════════════════════════════════════════════════
#  App lifecycle
# ═══════════════════════════════════════════════════════════════════════

@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    await init_db()
    yield


app = FastAPI(
    title="P2P Energy Trading API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ═══════════════════════════════════════════════════════════════════════
#  POST /api/register
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/register", status_code=201)
async def register_peer(req: RegisterRequest):
    db = await get_db()
    try:
        await db.execute(
            "INSERT INTO peers (id, name, role, capacity_kw) VALUES (?, ?, ?, ?)",
            (req.id, req.name, req.role, req.capacity_kw),
        )
        await db.commit()
    except Exception as exc:
        await db.close()
        if "UNIQUE" in str(exc):
            raise HTTPException(409, f"Peer '{req.id}' already registered")
        raise HTTPException(400, str(exc))
    await db.close()
    return {"status": "registered", "peer_id": req.id}


# ═══════════════════════════════════════════════════════════════════════
#  POST /api/bid
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/bid", status_code=201)
async def submit_bid(req: BidRequest):
    db = await get_db()
    # Verify peer exists
    row = await db.execute_fetchall(
        "SELECT id FROM peers WHERE id = ?", (req.peer_id,)
    )
    if not row:
        await db.close()
        raise HTTPException(404, f"Peer '{req.peer_id}' not found – register first")

    # Verify round not already cleared
    cleared = await db.execute_fetchall(
        "SELECT id FROM clearing_results WHERE round = ?", (req.round,)
    )
    if cleared:
        await db.close()
        raise HTTPException(409, f"Round {req.round} already cleared")

    await db.execute(
        "INSERT INTO bids (peer_id, round, side, quantity_kw, price) VALUES (?, ?, ?, ?, ?)",
        (req.peer_id, req.round, req.side, req.quantity_kw, req.price),
    )
    await db.commit()
    await db.close()
    return {"status": "accepted", "round": req.round, "side": req.side}


# ═══════════════════════════════════════════════════════════════════════
#  POST /api/clear
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/clear")
async def clear_round(req: ClearRequest):
    db = await get_db()

    # Guard: already cleared?
    existing = await db.execute_fetchall(
        "SELECT id FROM clearing_results WHERE round = ?", (req.round,)
    )
    if existing:
        await db.close()
        raise HTTPException(409, f"Round {req.round} already cleared")

    # Fetch bids
    rows = await db.execute_fetchall(
        "SELECT peer_id, side, quantity_kw, price FROM bids WHERE round = ?",
        (req.round,),
    )
    if not rows:
        await db.close()
        raise HTTPException(404, f"No bids for round {req.round}")

    buys  = [Bid(r[0], r[1], r[2], r[3]) for r in rows if r[1] == "buy"]
    sells = [Bid(r[0], r[1], r[2], r[3]) for r in rows if r[1] == "sell"]

    # Run clearing engine
    result = clear_market(req.mechanism, buys, sells)

    # Run grid power-flow feasibility check
    trade_dicts = [
        {"buyer_id": t.buyer_id, "seller_id": t.seller_id, "quantity_kw": t.quantity_kw}
        for t in result["trades"]
    ]
    pf = grid_sim.run_power_flow(trade_dicts, round_num=req.round)

    # Persist trades
    for t in result["trades"]:
        await db.execute(
            "INSERT INTO trades (round, buyer_id, seller_id, quantity_kw, price, mechanism) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (req.round, t.buyer_id, t.seller_id, t.quantity_kw, t.price, req.mechanism),
        )

    # Persist clearing result
    await db.execute(
        "INSERT INTO clearing_results "
        "(round, mechanism, clearing_price, total_traded_kw, surplus_kw, deficit_kw, grid_feasible) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            req.round, req.mechanism, result["clearing_price"],
            result["total_traded_kw"], result["surplus_kw"], result["deficit_kw"],
            1 if pf["feasible"] else 0,
        ),
    )
    await db.commit()
    await db.close()

    # Broadcast to WebSocket subscribers
    ws_payload = {
        "event":          "clearing",
        "round":          req.round,
        "mechanism":      req.mechanism,
        "clearing_price": result["clearing_price"],
        "total_traded_kw": result["total_traded_kw"],
        "grid": pf,
    }
    asyncio.create_task(broadcaster.broadcast(ws_payload))

    return {
        "round":           req.round,
        "mechanism":       req.mechanism,
        "clearing_price":  result["clearing_price"],
        "total_traded_kw": result["total_traded_kw"],
        "surplus_kw":      result["surplus_kw"],
        "deficit_kw":      result["deficit_kw"],
        "trades_count":    len(result["trades"]),
        "grid":            pf,
    }


# ═══════════════════════════════════════════════════════════════════════
#  GET /api/results/{round}
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/results/{round_num}", response_model=ClearingResultOut)
async def get_results(round_num: int):
    db = await get_db()
    rows = await db.execute_fetchall(
        "SELECT round, mechanism, clearing_price, total_traded_kw, "
        "surplus_kw, deficit_kw, grid_feasible FROM clearing_results WHERE round = ?",
        (round_num,),
    )
    await db.close()
    if not rows:
        raise HTTPException(404, f"No results for round {round_num}")
    r = rows[0]
    return ClearingResultOut(
        round=r[0], mechanism=r[1], clearing_price=r[2],
        total_traded_kw=r[3], surplus_kw=r[4], deficit_kw=r[5],
        grid_feasible=bool(r[6]),
    )


# ═══════════════════════════════════════════════════════════════════════
#  GET /api/trades
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/trades", response_model=list[TradeOut])
async def list_trades(round: int | None = Query(None)):
    db = await get_db()
    if round is not None:
        rows = await db.execute_fetchall(
            "SELECT id, round, buyer_id, seller_id, quantity_kw, price, mechanism "
            "FROM trades WHERE round = ? ORDER BY id", (round,),
        )
    else:
        rows = await db.execute_fetchall(
            "SELECT id, round, buyer_id, seller_id, quantity_kw, price, mechanism "
            "FROM trades ORDER BY id",
        )
    await db.close()
    return [
        TradeOut(id=r[0], round=r[1], buyer_id=r[2], seller_id=r[3],
                 quantity_kw=r[4], price=r[5], mechanism=r[6])
        for r in rows
    ]


# ═══════════════════════════════════════════════════════════════════════
#  WS /ws/prices
# ═══════════════════════════════════════════════════════════════════════

@app.websocket("/ws/prices")
async def ws_prices(ws: WebSocket):
    await broadcaster.connect(ws)
    try:
        while True:
            # Keep connection alive; client can send pings
            await ws.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect(ws)
