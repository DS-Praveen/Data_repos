// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./EnergyToken.sol";

/**
 * @title EnergyMarket
 * @notice On-chain P2P energy marketplace.
 *
 *  Lifecycle:  register → postOffer → acceptOffer → settle
 *
 *  Double-sell prevention: each offer is a unique struct with a finite
 *  `remainingKw`.  acceptOffer atomically decrements that value, so the
 *  same kWh can never be sold twice.
 */
contract EnergyMarket is ReentrancyGuard {
    // ── Types ────────────────────────────────────────────────────────

    enum Role { None, Prosumer, Consumer }
    enum OfferStatus { Open, Filled, Cancelled }
    enum TradeStatus { Pending, Settled, Disputed }

    struct Peer {
        address addr;
        Role    role;
        string  name;
        uint256 capacityKw;       // max generation capacity (prosumers)
        bool    registered;
    }

    struct Offer {
        uint256     id;
        address     seller;
        uint256     pricePerKw;   // ETK wei per kW
        uint256     totalKw;
        uint256     remainingKw;  // ← prevents double-sell
        OfferStatus status;
        uint256     createdAt;
    }

    struct Trade {
        uint256     id;
        uint256     offerId;
        address     buyer;
        address     seller;
        uint256     quantityKw;
        uint256     pricePerKw;
        TradeStatus status;
        uint256     createdAt;
        uint256     settledAt;
    }

    // ── State ────────────────────────────────────────────────────────

    EnergyToken public token;

    mapping(address => Peer)  public peers;
    address[] public peerList;

    Offer[] public offers;
    Trade[] public trades;

    uint256 public offerCount;
    uint256 public tradeCount;

    // ── Events ───────────────────────────────────────────────────────

    event PeerRegistered(address indexed peer, Role role, string name);
    event OfferPosted(uint256 indexed offerId, address indexed seller, uint256 pricePerKw, uint256 totalKw);
    event OfferAccepted(uint256 indexed offerId, uint256 indexed tradeId, address indexed buyer, uint256 quantityKw);
    event OfferCancelled(uint256 indexed offerId);
    event TradeSettled(uint256 indexed tradeId, address indexed buyer, address indexed seller, uint256 amount);
    event TradeDisputed(uint256 indexed tradeId, address indexed reporter);

    // ── Constructor ──────────────────────────────────────────────────

    constructor(address _token) {
        token = EnergyToken(_token);
    }

    // ── Registration ─────────────────────────────────────────────────

    function register(string calldata name, Role role, uint256 capacityKw) external {
        require(role == Role.Prosumer || role == Role.Consumer, "Invalid role");
        require(!peers[msg.sender].registered, "Already registered");

        peers[msg.sender] = Peer({
            addr:       msg.sender,
            role:       role,
            name:       name,
            capacityKw: capacityKw,
            registered: true
        });
        peerList.push(msg.sender);

        emit PeerRegistered(msg.sender, role, name);
    }

    // ── Post offer (sell side) ───────────────────────────────────────

    function postOffer(uint256 pricePerKw, uint256 totalKw) external {
        Peer storage p = peers[msg.sender];
        require(p.registered, "Not registered");
        require(p.role == Role.Prosumer, "Only prosumers can sell");
        require(totalKw > 0, "Quantity must be > 0");
        require(totalKw <= p.capacityKw, "Exceeds capacity");

        uint256 id = offerCount++;
        offers.push(Offer({
            id:          id,
            seller:      msg.sender,
            pricePerKw:  pricePerKw,
            totalKw:     totalKw,
            remainingKw: totalKw,
            status:      OfferStatus.Open,
            createdAt:   block.timestamp
        }));

        emit OfferPosted(id, msg.sender, pricePerKw, totalKw);
    }

    // ── Accept offer (buy side) — double-sell prevention ─────────────

    function acceptOffer(uint256 offerId, uint256 quantityKw) external nonReentrant {
        require(offerId < offerCount, "Offer does not exist");
        Offer storage o = offers[offerId];
        require(o.status == OfferStatus.Open, "Offer not open");
        require(quantityKw > 0, "Quantity must be > 0");
        require(quantityKw <= o.remainingKw, "Insufficient remaining quantity");

        Peer storage buyer = peers[msg.sender];
        require(buyer.registered, "Not registered");
        require(msg.sender != o.seller, "Cannot buy own offer");

        // Transfer tokens from buyer to contract (escrow)
        uint256 totalCost = quantityKw * o.pricePerKw;
        require(token.transferFrom(msg.sender, address(this), totalCost), "Token transfer failed");

        // Atomically decrement remaining — prevents double-sell
        o.remainingKw -= quantityKw;
        if (o.remainingKw == 0) {
            o.status = OfferStatus.Filled;
        }

        uint256 tradeId = tradeCount++;
        trades.push(Trade({
            id:         tradeId,
            offerId:    offerId,
            buyer:      msg.sender,
            seller:     o.seller,
            quantityKw: quantityKw,
            pricePerKw: o.pricePerKw,
            status:     TradeStatus.Pending,
            createdAt:  block.timestamp,
            settledAt:  0
        }));

        emit OfferAccepted(offerId, tradeId, msg.sender, quantityKw);
    }

    // ── Settle trade — release escrow to seller ──────────────────────

    function settle(uint256 tradeId) external nonReentrant {
        require(tradeId < tradeCount, "Trade does not exist");
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Pending, "Trade not pending");
        require(msg.sender == t.buyer || msg.sender == t.seller, "Not a party to this trade");

        uint256 payout = t.quantityKw * t.pricePerKw;
        t.status    = TradeStatus.Settled;
        t.settledAt = block.timestamp;

        require(token.transfer(t.seller, payout), "Payout transfer failed");

        emit TradeSettled(tradeId, t.buyer, t.seller, payout);
    }

    // ── Cancel offer ─────────────────────────────────────────────────

    function cancelOffer(uint256 offerId) external {
        require(offerId < offerCount, "Offer does not exist");
        Offer storage o = offers[offerId];
        require(o.seller == msg.sender, "Not offer owner");
        require(o.status == OfferStatus.Open, "Offer not open");
        o.status = OfferStatus.Cancelled;
        emit OfferCancelled(offerId);
    }

    // ── Dispute (flags for off-chain resolution) ─────────────────────

    function dispute(uint256 tradeId) external {
        require(tradeId < tradeCount, "Trade does not exist");
        Trade storage t = trades[tradeId];
        require(t.status == TradeStatus.Pending, "Trade not pending");
        require(msg.sender == t.buyer || msg.sender == t.seller, "Not a party");
        t.status = TradeStatus.Disputed;
        emit TradeDisputed(tradeId, msg.sender);
    }

    // ── View helpers ─────────────────────────────────────────────────

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        require(offerId < offerCount, "Offer does not exist");
        return offers[offerId];
    }

    function getTrade(uint256 tradeId) external view returns (Trade memory) {
        require(tradeId < tradeCount, "Trade does not exist");
        return trades[tradeId];
    }

    function getOpenOffers() external view returns (Offer[] memory) {
        uint256 count = 0;
        for (uint256 i = 0; i < offerCount; i++) {
            if (offers[i].status == OfferStatus.Open) count++;
        }
        Offer[] memory result = new Offer[](count);
        uint256 j = 0;
        for (uint256 i = 0; i < offerCount; i++) {
            if (offers[i].status == OfferStatus.Open) {
                result[j++] = offers[i];
            }
        }
        return result;
    }

    function getPeerCount() external view returns (uint256) {
        return peerList.length;
    }
}
