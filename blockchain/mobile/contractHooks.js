/**
 * React Native + ethers.js v6 hooks for P2P Energy Trading contracts.
 *
 * Usage:
 *   import { useEnergyMarket } from './contractHooks';
 *   const { register, postOffer, acceptOffer, settle, offers } = useEnergyMarket();
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";

// ── Replace with your deployed addresses & ABIs after `npx hardhat deploy` ──
import EnergyTokenABI from "../artifacts/contracts/EnergyToken.sol/EnergyToken.json";
import EnergyMarketABI from "../artifacts/contracts/EnergyMarket.sol/EnergyMarket.json";
import DemandResponseABI from "../artifacts/contracts/DemandResponse.sol/DemandResponse.json";

const ADDRESSES = {
  token: "0xYOUR_TOKEN_ADDRESS",
  market: "0xYOUR_MARKET_ADDRESS",
  demandResponse: "0xYOUR_DR_ADDRESS",
};

// Ganache / local RPC — change for testnet
const RPC_URL = "http://10.0.2.2:7545"; // Android emulator → host

// ═══════════════════════════════════════════════════════════════════════
//  Provider & Signer
// ═══════════════════════════════════════════════════════════════════════

/**
 * Returns a JSON-RPC provider and a wallet signer.
 * In production, replace with WalletConnect or injected provider.
 */
export function useProvider(privateKey) {
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [address, setAddress] = useState(null);

  useEffect(() => {
    const p = new ethers.JsonRpcProvider(RPC_URL);
    setProvider(p);
    if (privateKey) {
      const s = new ethers.Wallet(privateKey, p);
      setSigner(s);
      setAddress(s.address);
    }
  }, [privateKey]);

  return { provider, signer, address };
}

// ═══════════════════════════════════════════════════════════════════════
//  EnergyToken hook
// ═══════════════════════════════════════════════════════════════════════

export function useEnergyToken(signer) {
  const contract = useRef(null);

  useEffect(() => {
    if (signer) {
      contract.current = new ethers.Contract(
        ADDRESSES.token,
        EnergyTokenABI.abi,
        signer
      );
    }
  }, [signer]);

  const balanceOf = useCallback(
    async (addr) => {
      if (!contract.current) return 0n;
      return contract.current.balanceOf(addr);
    },
    []
  );

  const approve = useCallback(
    async (spender, amount) => {
      const tx = await contract.current.approve(spender, amount);
      return tx.wait();
    },
    []
  );

  return { balanceOf, approve, contract: contract.current };
}

// ═══════════════════════════════════════════════════════════════════════
//  EnergyMarket hook
// ═══════════════════════════════════════════════════════════════════════

export function useEnergyMarket(signer) {
  const contract = useRef(null);
  const [offers, setOffers] = useState([]);
  const [trades, setTrades] = useState([]);

  useEffect(() => {
    if (signer) {
      contract.current = new ethers.Contract(
        ADDRESSES.market,
        EnergyMarketABI.abi,
        signer
      );
    }
  }, [signer]);

  // ── Registration ───────────────────────────────────────────────

  const register = useCallback(async (name, role, capacityKw) => {
    // role: 1=Prosumer, 2=Consumer
    const tx = await contract.current.register(name, role, capacityKw);
    return tx.wait();
  }, []);

  // ── Offers ─────────────────────────────────────────────────────

  const postOffer = useCallback(async (pricePerKw, totalKw) => {
    const tx = await contract.current.postOffer(
      ethers.parseEther(String(pricePerKw)),
      totalKw
    );
    return tx.wait();
  }, []);

  const refreshOffers = useCallback(async () => {
    if (!contract.current) return;
    const raw = await contract.current.getOpenOffers();
    setOffers(
      raw.map((o) => ({
        id: Number(o.id),
        seller: o.seller,
        pricePerKw: ethers.formatEther(o.pricePerKw),
        totalKw: Number(o.totalKw),
        remainingKw: Number(o.remainingKw),
      }))
    );
  }, []);

  // ── Accept ─────────────────────────────────────────────────────

  const acceptOffer = useCallback(async (offerId, quantityKw) => {
    const tx = await contract.current.acceptOffer(offerId, quantityKw);
    return tx.wait();
  }, []);

  // ── Settle ─────────────────────────────────────────────────────

  const settle = useCallback(async (tradeId) => {
    const tx = await contract.current.settle(tradeId);
    return tx.wait();
  }, []);

  // ── Cancel ─────────────────────────────────────────────────────

  const cancelOffer = useCallback(async (offerId) => {
    const tx = await contract.current.cancelOffer(offerId);
    return tx.wait();
  }, []);

  // ── Real-time events ───────────────────────────────────────────

  useEffect(() => {
    if (!contract.current) return;

    const onOfferPosted = (offerId, seller, price, qty) => {
      console.log(`[Event] OfferPosted #${offerId} by ${seller}`);
      refreshOffers();
    };
    const onAccepted = (offerId, tradeId, buyer, qty) => {
      console.log(`[Event] OfferAccepted #${offerId} → trade #${tradeId}`);
      refreshOffers();
    };
    const onSettled = (tradeId, buyer, seller, amount) => {
      console.log(`[Event] TradeSettled #${tradeId}`);
    };

    contract.current.on("OfferPosted", onOfferPosted);
    contract.current.on("OfferAccepted", onAccepted);
    contract.current.on("TradeSettled", onSettled);

    return () => {
      contract.current.off("OfferPosted", onOfferPosted);
      contract.current.off("OfferAccepted", onAccepted);
      contract.current.off("TradeSettled", onSettled);
    };
  }, [signer, refreshOffers]);

  return {
    register,
    postOffer,
    acceptOffer,
    settle,
    cancelOffer,
    refreshOffers,
    offers,
    trades,
  };
}

// ═══════════════════════════════════════════════════════════════════════
//  DemandResponse hook
// ═══════════════════════════════════════════════════════════════════════

export function useDemandResponse(signer) {
  const contract = useRef(null);

  useEffect(() => {
    if (signer) {
      contract.current = new ethers.Contract(
        ADDRESSES.demandResponse,
        DemandResponseABI.abi,
        signer
      );
    }
  }, [signer]);

  const getEvent = useCallback(async (eventId) => {
    const ev = await contract.current.getEvent(eventId);
    return {
      id: Number(ev.id),
      multiplier: Number(ev.multiplier),
      baseRewardPerKw: ethers.formatEther(ev.baseRewardPerKw),
      status: Number(ev.status),
    };
  }, []);

  const computeReward = useCallback(async (eventId, curtailmentKw) => {
    const reward = await contract.current.computeReward(eventId, curtailmentKw);
    return ethers.formatEther(reward);
  }, []);

  // ── Listen for DR events ───────────────────────────────────────

  useEffect(() => {
    if (!contract.current) return;

    const onCreated = (eventId, multiplier) => {
      console.log(
        `[DR] Event #${eventId} created, multiplier=${Number(multiplier) / 100}x`
      );
    };
    const onFinalized = (eventId, totalRewarded) => {
      console.log(
        `[DR] Event #${eventId} finalized, rewarded=${ethers.formatEther(totalRewarded)} ETK`
      );
    };

    contract.current.on("DREventCreated", onCreated);
    contract.current.on("DREventFinalized", onFinalized);

    return () => {
      contract.current.off("DREventCreated", onCreated);
      contract.current.off("DREventFinalized", onFinalized);
    };
  }, [signer]);

  return { getEvent, computeReward };
}
