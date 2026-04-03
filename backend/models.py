"""Pydantic request / response models."""

from pydantic import BaseModel, Field
from typing import Literal


# ── Requests ──────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    name: str = Field(..., min_length=1, max_length=128)
    role: Literal["prosumer", "consumer"]
    capacity_kw: float = Field(0.0, ge=0)


class BidRequest(BaseModel):
    peer_id: str = Field(..., min_length=1)
    round: int = Field(..., ge=1)
    side: Literal["buy", "sell"]
    quantity_kw: float = Field(..., gt=0)
    price: float = Field(..., ge=0)


class ClearRequest(BaseModel):
    round: int = Field(..., ge=1)
    mechanism: Literal["double_auction", "mid_market_rate", "supply_demand_ratio"]


# ── Responses ─────────────────────────────────────────────────────────

class TradeOut(BaseModel):
    id: int
    round: int
    buyer_id: str
    seller_id: str
    quantity_kw: float
    price: float
    mechanism: str


class ClearingResultOut(BaseModel):
    round: int
    mechanism: str
    clearing_price: float | None
    total_traded_kw: float
    surplus_kw: float
    deficit_kw: float
    grid_feasible: bool
