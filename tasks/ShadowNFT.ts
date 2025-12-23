import { FhevmType } from "@fhevm/hardhat-plugin";
import { getAddress, toBeHex } from "ethers";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

async function getShadowNFT(taskArguments: TaskArguments, hre: any) {
  const { deployments } = hre;
  const deployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("ShadowNFT");
  const shadowNFT = await hre.ethers.getContractAt("ShadowNFT", deployment.address);
  return { shadowNFT, address: deployment.address };
}

function formatDecryptedAddress(value: unknown): string {
  if (typeof value === "string") {
    return getAddress(value);
  }
  if (typeof value === "bigint") {
    return getAddress(toBeHex(value, 20));
  }
  throw new Error("Unsupported decrypted value type");
}

task("task:address", "Prints the ShadowNFT address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { address } = await getShadowNFT(_taskArguments, hre);
  console.log("ShadowNFT address is " + address);
});

task("task:create-item", "Creates a new NFT item")
  .addParam("name", "The NFT name")
  .addParam("supply", "The max supply")
  .addOptionalParam("address", "Optionally specify the ShadowNFT contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers } = hre;
    const { shadowNFT, address } = await getShadowNFT(taskArguments, hre);
    const maxSupply = BigInt(taskArguments.supply);

    const signers = await ethers.getSigners();
    const tx = await shadowNFT.connect(signers[0]).createItem(taskArguments.name, maxSupply);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);

    const totalItems = await shadowNFT.totalItems();
    console.log(`ShadowNFT ${address} totalItems=${totalItems.toString()}`);
  });

task("task:mint", "Mints an NFT item")
  .addParam("item", "The item id")
  .addOptionalParam("amount", "The amount to mint", "1")
  .addOptionalParam("address", "Optionally specify the ShadowNFT contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers } = hre;
    const { shadowNFT } = await getShadowNFT(taskArguments, hre);
    const itemId = BigInt(taskArguments.item);
    const amount = BigInt(taskArguments.amount);

    const signers = await ethers.getSigners();
    const tx = await shadowNFT.connect(signers[0]).mint(itemId, amount);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:set-shadow-owner", "Sets the encrypted shadow owner for an item")
  .addParam("item", "The item id")
  .addParam("shadow", "The shadow owner address")
  .addOptionalParam("address", "Optionally specify the ShadowNFT contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, fhevm } = hre;

    await fhevm.initializeCLIApi();
    const { shadowNFT, address } = await getShadowNFT(taskArguments, hre);

    const signers = await ethers.getSigners();
    const encryptedInput = await fhevm
      .createEncryptedInput(address, signers[0].address)
      .addAddress(taskArguments.shadow)
      .encrypt();

    const itemId = BigInt(taskArguments.item);
    const tx = await shadowNFT
      .connect(signers[0])
      .setShadowOwner(itemId, encryptedInput.handles[0], encryptedInput.inputProof);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:decrypt-shadow-owner", "Decrypts the shadow owner for an item (owner only)")
  .addParam("item", "The item id")
  .addOptionalParam("address", "Optionally specify the ShadowNFT contract address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, fhevm } = hre;

    await fhevm.initializeCLIApi();
    const { shadowNFT, address } = await getShadowNFT(taskArguments, hre);

    const signers = await ethers.getSigners();
    const itemId = BigInt(taskArguments.item);
    const encryptedShadowOwner = await shadowNFT.getShadowOwner(itemId);

    const clear = await fhevm.userDecryptEuint(
      FhevmType.eaddress,
      encryptedShadowOwner,
      address,
      signers[0],
    );

    console.log(`Shadow owner: ${formatDecryptedAddress(clear)}`);
  });
