const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("P2P Energy Trading – Full Suite", function () {
  let token, market, dr;
  let owner, seller1, seller2, buyer1, buyer2, outsider;

  const ETK = (n) => ethers.parseEther(String(n));

  beforeEach(async function () {
    [owner, seller1, seller2, buyer1, buyer2, outsider] =
      await ethers.getSigners();

    // Deploy token with 1M supply to owner
    const Token = await ethers.getContractFactory("EnergyToken");
    token = await Token.deploy(1_000_000n);
    await token.waitForDeployment();

    // Deploy market
    const Market = await ethers.getContractFactory("EnergyMarket");
    market = await Market.deploy(await token.getAddress());
    await market.waitForDeployment();

    // Deploy demand-response and grant it minter role
    const DR = await ethers.getContractFactory("DemandResponse");
    dr = await DR.deploy(await token.getAddress());
    await dr.waitForDeployment();
    await token.addMinter(await dr.getAddress());

    // Fund buyers with ETK for trades
    await token.transfer(buyer1.address, ETK(10_000));
    await token.transfer(buyer2.address, ETK(10_000));

    // Buyers approve market to spend their tokens
    const marketAddr = await market.getAddress();
    await token.connect(buyer1).approve(marketAddr, ETK(100_000));
    await token.connect(buyer2).approve(marketAddr, ETK(100_000));
  });

  // ══════════════════════════════════════════════════════════════════
  //  EnergyToken tests
  // ══════════════════════════════════════════════════════════════════

  describe("EnergyToken", function () {
    it("1. should have correct name, symbol and initial supply", async function () {
      expect(await token.name()).to.equal("EnergyToken");
      expect(await token.symbol()).to.equal("ETK");
      expect(await token.totalSupply()).to.equal(ETK(1_000_000));
    });

    it("2. should allow minter to mint tokens", async function () {
      await token.mint(outsider.address, ETK(500));
      expect(await token.balanceOf(outsider.address)).to.equal(ETK(500));
    });

    it("3. should reject mint from non-minter", async function () {
      await expect(
        token.connect(outsider).mint(outsider.address, ETK(1))
      ).to.be.revertedWith("EnergyToken: caller is not a minter");
    });

    it("4. should allow holders to burn their own tokens", async function () {
      await token.transfer(outsider.address, ETK(100));
      await token.connect(outsider).burn(ETK(40));
      expect(await token.balanceOf(outsider.address)).to.equal(ETK(60));
    });
  });

  // ══════════════════════════════════════════════════════════════════
  //  EnergyMarket tests
  // ══════════════════════════════════════════════════════════════════

  describe("EnergyMarket", function () {
    it("5. should register peers and emit PeerRegistered", async function () {
      await expect(market.connect(seller1).register("Solar Farm A", 1, 500))
        .to.emit(market, "PeerRegistered")
        .withArgs(seller1.address, 1, "Solar Farm A");

      await market.connect(buyer1).register("House B", 2, 0);
      expect(await market.getPeerCount()).to.equal(2);
    });

    it("6. should reject duplicate registration", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await expect(
        market.connect(seller1).register("S1 again", 1, 100)
      ).to.be.revertedWith("Already registered");
    });

    it("7. should post offer and emit OfferPosted", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await expect(market.connect(seller1).postOffer(ETK(5), 50))
        .to.emit(market, "OfferPosted")
        .withArgs(0, seller1.address, ETK(5), 50);

      const offer = await market.getOffer(0);
      expect(offer.remainingKw).to.equal(50);
      expect(offer.status).to.equal(0); // Open
    });

    it("8. should accept offer, escrow tokens, emit OfferAccepted", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(buyer1).register("B1", 2, 0);
      await market.connect(seller1).postOffer(ETK(5), 50);

      const balBefore = await token.balanceOf(buyer1.address);
      await expect(market.connect(buyer1).acceptOffer(0, 20))
        .to.emit(market, "OfferAccepted")
        .withArgs(0, 0, buyer1.address, 20);

      // Buyer paid 20 * 5 ETK = 100 ETK into escrow
      const balAfter = await token.balanceOf(buyer1.address);
      expect(balBefore - balAfter).to.equal(ETK(100));

      // Remaining decreased
      const offer = await market.getOffer(0);
      expect(offer.remainingKw).to.equal(30);
    });

    it("9. should prevent double-sell beyond remaining quantity", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(buyer1).register("B1", 2, 0);
      await market.connect(buyer2).register("B2", 2, 0);
      await market.connect(seller1).postOffer(ETK(5), 30);

      // Buyer1 takes 20 of 30
      await market.connect(buyer1).acceptOffer(0, 20);

      // Buyer2 tries to take 20 but only 10 remain → revert
      await expect(
        market.connect(buyer2).acceptOffer(0, 20)
      ).to.be.revertedWith("Insufficient remaining quantity");

      // Buyer2 can take exactly 10
      await market.connect(buyer2).acceptOffer(0, 10);
      const offer = await market.getOffer(0);
      expect(offer.status).to.equal(1); // Filled
    });

    it("10. should settle trade and release escrow to seller", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(buyer1).register("B1", 2, 0);
      await market.connect(seller1).postOffer(ETK(5), 10);
      await market.connect(buyer1).acceptOffer(0, 10);

      const sellerBal0 = await token.balanceOf(seller1.address);

      await expect(market.connect(buyer1).settle(0))
        .to.emit(market, "TradeSettled")
        .withArgs(0, buyer1.address, seller1.address, ETK(50));

      const sellerBal1 = await token.balanceOf(seller1.address);
      expect(sellerBal1 - sellerBal0).to.equal(ETK(50));
    });

    it("11. should prevent settling an already-settled trade", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(buyer1).register("B1", 2, 0);
      await market.connect(seller1).postOffer(ETK(5), 10);
      await market.connect(buyer1).acceptOffer(0, 10);
      await market.connect(buyer1).settle(0);

      await expect(
        market.connect(buyer1).settle(0)
      ).to.be.revertedWith("Trade not pending");
    });

    it("12. should cancel offer and reject further accepts", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(buyer1).register("B1", 2, 0);
      await market.connect(seller1).postOffer(ETK(5), 50);

      await market.connect(seller1).cancelOffer(0);
      const offer = await market.getOffer(0);
      expect(offer.status).to.equal(2); // Cancelled

      await expect(
        market.connect(buyer1).acceptOffer(0, 10)
      ).to.be.revertedWith("Offer not open");
    });

    it("13. should prevent a buyer from buying their own offer", async function () {
      await market.connect(seller1).register("S1", 1, 100);
      await market.connect(seller1).postOffer(ETK(5), 10);
      await expect(
        market.connect(seller1).acceptOffer(0, 5)
      ).to.be.revertedWith("Cannot buy own offer");
    });

    it("14. should return open offers correctly", async function () {
      await market.connect(seller1).register("S1", 1, 200);
      await market.connect(seller2).register("S2", 1, 200);
      await market.connect(seller1).postOffer(ETK(3), 50);
      await market.connect(seller2).postOffer(ETK(4), 80);
      await market.connect(seller1).postOffer(ETK(6), 30);

      // Cancel the second offer
      await market.connect(seller2).cancelOffer(1);

      const open = await market.getOpenOffers();
      expect(open.length).to.equal(2);
      expect(open[0].id).to.equal(0);
      expect(open[1].id).to.equal(2);
    });
  });

  // ══════════════════════════════════════════════════════════════════
  //  DemandResponse tests
  // ══════════════════════════════════════════════════════════════════

  describe("DemandResponse", function () {
    it("15. should create DR event with multiplier and emit event", async function () {
      await expect(dr.createEvent(200, ETK(10), 3600))
        .to.emit(dr, "DREventCreated")
        .withArgs(0, 200, ETK(10));

      const ev = await dr.getEvent(0);
      expect(ev.multiplier).to.equal(200);
      expect(ev.status).to.equal(0); // Active
    });

    it("16. should record curtailment and prevent duplicates", async function () {
      await dr.createEvent(150, ETK(10), 3600);
      await dr.recordCurtailment(0, buyer1.address, 25);

      await expect(
        dr.recordCurtailment(0, buyer1.address, 10)
      ).to.be.revertedWith("Already recorded for this event");
    });

    it("17. should finalize event and mint correct reward with multiplier", async function () {
      // 150 = 1.50× multiplier, base = 10 ETK/kW, curtailment = 20 kW
      // reward = 20 * 10 ETK * 150 / 100 = 300 ETK
      await dr.createEvent(150, ETK(10), 3600);
      await dr.recordCurtailment(0, buyer1.address, 20);

      const balBefore = await token.balanceOf(buyer1.address);
      await dr.finalizeEvent(0);
      const balAfter = await token.balanceOf(buyer1.address);

      expect(balAfter - balBefore).to.equal(ETK(300));
    });

    it("18. should reject non-owner from creating events", async function () {
      await expect(
        dr.connect(outsider).createEvent(200, ETK(10), 3600)
      ).to.be.revertedWithCustomError(dr, "OwnableUnauthorizedAccount");
    });
  });
});
