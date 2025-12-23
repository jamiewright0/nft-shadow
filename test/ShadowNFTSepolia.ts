import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { deployments, ethers, fhevm } from "hardhat";
import { ShadowNFT } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  owner: HardhatEthersSigner;
};

function normalizeAddress(value: unknown): string {
  if (typeof value === "bigint") {
    return ethers.getAddress(ethers.toBeHex(value, 20));
  }
  if (typeof value === "string") {
    return ethers.getAddress(value);
  }
  throw new Error("Unsupported decrypted value type");
}

describe("ShadowNFTSepolia", function () {
  let signers: Signers;
  let shadowNFT: ShadowNFT;
  let shadowNFTAddress: string;
  let step: number;
  let steps: number;

  function progress(message: string) {
    console.log(`${++step}/${steps} ${message}`);
  }

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("ShadowNFT");
      shadowNFTAddress = deployment.address;
      shadowNFT = await ethers.getContractAt("ShadowNFT", deployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { owner: ethSigners[0] };
  });

  beforeEach(async () => {
    step = 0;
    steps = 0;
  });

  it("creates an item and decrypts its shadow owner", async function () {
    steps = 8;
    this.timeout(4 * 40000);

    progress("Fetching total items...");
    const totalBefore = await shadowNFT.totalItems();

    progress("Creating item...");
    const createTx = await shadowNFT.connect(signers.owner).createItem("Sepolia Shadow", 3);
    await createTx.wait();
    const itemId = totalBefore;

    progress("Encrypting shadow owner...");
    const encryptedInput = await fhevm
      .createEncryptedInput(shadowNFTAddress, signers.owner.address)
      .addAddress(signers.owner.address)
      .encrypt();

    progress("Setting shadow owner...");
    const setTx = await shadowNFT
      .connect(signers.owner)
      .setShadowOwner(itemId, encryptedInput.handles[0], encryptedInput.inputProof);
    await setTx.wait();

    progress("Fetching encrypted shadow owner...");
    const encryptedShadowOwner = await shadowNFT.getShadowOwner(itemId);

    progress("Decrypting shadow owner...");
    const clear = await fhevm.userDecryptEuint(
      FhevmType.eaddress,
      encryptedShadowOwner,
      shadowNFTAddress,
      signers.owner,
    );

    expect(normalizeAddress(clear)).to.eq(signers.owner.address);
  });
});
