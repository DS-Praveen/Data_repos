"""SQLite database layer using aiosqlite."""

import aiosqlite
import os

DB_PATH = os.getenv("P2P_DB_PATH", "p2p_market.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS peers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL CHECK(role IN ('prosumer','consumer')),
    capacity_kw REAL NOT NULL DEFAULT 0.0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bids (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    peer_id     TEXT NOT NULL REFERENCES peers(id),
    round       INTEGER NOT NULL,
    side        TEXT NOT NULL CHECK(side IN ('buy','sell')),
    quantity_kw REAL NOT NULL CHECK(quantity_kw > 0),
    price       REAL NOT NULL CHECK(price >= 0),
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trades (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    round           INTEGER NOT NULL,
    buyer_id        TEXT NOT NULL REFERENCES peers(id),
    seller_id       TEXT NOT NULL REFERENCES peers(id),
    quantity_kw     REAL NOT NULL,
    price           REAL NOT NULL,
    mechanism       TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clearing_results (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    round           INTEGER NOT NULL UNIQUE,
    mechanism       TEXT NOT NULL,
    clearing_price  REAL,
    total_traded_kw REAL NOT NULL DEFAULT 0.0,
    surplus_kw      REAL NOT NULL DEFAULT 0.0,
    deficit_kw      REAL NOT NULL DEFAULT 0.0,
    grid_feasible   INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bids_round ON bids(round);
CREATE INDEX IF NOT EXISTS idx_trades_round ON trades(round);
"""


async def get_db() -> aiosqlite.Connection:
    db = await aiosqlite.connect(DB_PATH)
    db.row_factory = aiosqlite.Row
    await db.execute("PRAGMA journal_mode=WAL")
    await db.execute("PRAGMA foreign_keys=ON")
    return db


async def init_db():
    db = await get_db()
    await db.executescript(SCHEMA)
    await db.commit()
    await db.close()
