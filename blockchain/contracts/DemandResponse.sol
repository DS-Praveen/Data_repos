// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "./EnergyToken.sol";

/**
 * @title DemandResponse
 * @notice Incentive layer for demand-response events.
 *
 *  The grid operator (owner) can:
 *   - Declare a DR event with a reward multiplier (e.g., 2× during peak).
 *   - Record each peer's curtailment (kW reduced).
 *   - Finalize the event → mint bonus ETK = curtailment × baseReward × multiplier.
 *
 *  Multiplier is stored as fixed-point with 2 decimals (150 = 1.50×).
 */
contract DemandResponse is Ownable {
    // ── Types ────────────────────────────────────────────────────────

    enum EventStatus { Active, Finalized, Cancelled }

    struct DREvent {
        uint256     id;
        uint256     multiplier;     // 100 = 1.00×
        uint256     baseRewardPerKw; // ETK wei per kW curtailed
        EventStatus status;
        uint256     startTime;
        uint256     endTime;
    }

    struct Participation {
        address peer;
        uint256 curtailmentKw;
        bool    rewarded;
    }

    // ── State ────────────────────────────────────────────────────────

    EnergyToken public token;

    DREvent[] public events;
    uint256   public eventCount;

    // eventId → list of participations
    mapping(uint256 => Participation[]) public participations;
    mapping(uint256 => uint256)         public participationCount;

    // eventId → peer → already recorded?
    mapping(uint256 => mapping(address => bool)) public hasParticipated;

    // ── Events ───────────────────────────────────────────────────────

    event DREventCreated(uint256 indexed eventId, uint256 multiplier, uint256 baseRewardPerKw);
    event CurtailmentRecorded(uint256 indexed eventId, address indexed peer, uint256 curtailmentKw);
    event DREventFinalized(uint256 indexed eventId, uint256 totalRewarded);
    event DREventCancelled(uint256 indexed eventId);

    // ── Constructor ──────────────────────────────────────────────────

    constructor(address _token) Ownable(msg.sender) {
        token = EnergyToken(_token);
    }

    // ── Create a DR event ────────────────────────────────────────────

    function createEvent(
        uint256 multiplier,
        uint256 baseRewardPerKw,
        uint256 durationSeconds
    ) external onlyOwner {
        require(multiplier >= 100, "Multiplier must be >= 100 (1.00x)");
        require(baseRewardPerKw > 0, "Base reward must be > 0");
        require(durationSeconds > 0, "Duration must be > 0");

        uint256 id = eventCount++;
        events.push(DREvent({
            id:              id,
            multiplier:      multiplier,
            baseRewardPerKw: baseRewardPerKw,
            status:          EventStatus.Active,
            startTime:       block.timestamp,
            endTime:         block.timestamp + durationSeconds
        }));

        emit DREventCreated(id, multiplier, baseRewardPerKw);
    }

    // ── Record curtailment ───────────────────────────────────────────

    function recordCurtailment(
        uint256 eventId,
        address peer,
        uint256 curtailmentKw
    ) external onlyOwner {
        require(eventId < eventCount, "Event does not exist");
        DREvent storage e = events[eventId];
        require(e.status == EventStatus.Active, "Event not active");
        require(block.timestamp <= e.endTime, "Event has ended");
        require(!hasParticipated[eventId][peer], "Already recorded for this event");
        require(curtailmentKw > 0, "Curtailment must be > 0");

        hasParticipated[eventId][peer] = true;
        participations[eventId].push(Participation({
            peer:           peer,
            curtailmentKw:  curtailmentKw,
            rewarded:       false
        }));
        participationCount[eventId]++;

        emit CurtailmentRecorded(eventId, peer, curtailmentKw);
    }

    // ── Finalize: compute & mint rewards ─────────────────────────────

    function finalizeEvent(uint256 eventId) external onlyOwner {
        require(eventId < eventCount, "Event does not exist");
        DREvent storage e = events[eventId];
        require(e.status == EventStatus.Active, "Event not active");

        e.status = EventStatus.Finalized;
        uint256 totalRewarded = 0;

        Participation[] storage parts = participations[eventId];
        for (uint256 i = 0; i < parts.length; i++) {
            if (!parts[i].rewarded) {
                // reward = curtailment × baseReward × (multiplier / 100)
                uint256 reward = (parts[i].curtailmentKw * e.baseRewardPerKw * e.multiplier) / 100;
                parts[i].rewarded = true;
                token.mint(parts[i].peer, reward);
                totalRewarded += reward;
            }
        }

        emit DREventFinalized(eventId, totalRewarded);
    }

    // ── Cancel ───────────────────────────────────────────────────────

    function cancelEvent(uint256 eventId) external onlyOwner {
        require(eventId < eventCount, "Event does not exist");
        DREvent storage e = events[eventId];
        require(e.status == EventStatus.Active, "Event not active");
        e.status = EventStatus.Cancelled;
        emit DREventCancelled(eventId);
    }

    // ── View helpers ─────────────────────────────────────────────────

    function getEvent(uint256 eventId) external view returns (DREvent memory) {
        require(eventId < eventCount, "Event does not exist");
        return events[eventId];
    }

    function getParticipations(uint256 eventId) external view returns (Participation[] memory) {
        require(eventId < eventCount, "Event does not exist");
        return participations[eventId];
    }

    function computeReward(uint256 eventId, uint256 curtailmentKw) external view returns (uint256) {
        require(eventId < eventCount, "Event does not exist");
        DREvent storage e = events[eventId];
        return (curtailmentKw * e.baseRewardPerKw * e.multiplier) / 100;
    }
}
