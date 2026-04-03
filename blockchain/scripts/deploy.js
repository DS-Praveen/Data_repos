const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log(
    "Balance:",
    hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address)),
    "ETH"
  );

  // 1. EnergyToken — 1 000 000 initial supply
  const EnergyToken = await hre.ethers.getContractFactory("EnergyToken");
  const token = await EnergyToken.deploy(1_000_000n);
  await token.waitForDeployment();
  const tokenAddr = await token.getAddress();
  console.log("EnergyToken deployed to:", tokenAddr);

  // 2. EnergyMarket
  const EnergyMarket = await hre.ethers.getContractFactory("EnergyMarket");
  const market = await EnergyMarket.deploy(tokenAddr);
  await market.waitForDeployment();
  const marketAddr = await market.getAddress();
  console.log("EnergyMarket deployed to:", marketAddr);

  // 3. DemandResponse
  const DemandResponse = await hre.ethers.getContractFactory("DemandResponse");
  const dr = await DemandResponse.deploy(tokenAddr);
  await dr.waitForDeployment();
  const drAddr = await dr.getAddress();
  console.log("DemandResponse deployed to:", drAddr);

  // 4. Grant minter role to DemandResponse so it can mint rewards
  await token.addMinter(drAddr);
  console.log("DemandResponse added as minter");

  // Summary
  console.log("\n--- Deployment Summary ---");
  console.log("EnergyToken:    ", tokenAddr);
  console.log("EnergyMarket:   ", marketAddr);
  console.log("DemandResponse: ", drAddr);
  console.log("--------------------------");

  return { tokenAddr, marketAddr, drAddr };
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
