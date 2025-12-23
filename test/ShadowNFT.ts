import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { ShadowNFT, ShadowNFT__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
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

async function deployFixture() {
  const factory = (await ethers.getContractFactory("ShadowNFT")) as ShadowNFT__factory;
  const shadowNFT = (await factory.deploy()) as ShadowNFT;
  const shadowNFTAddress = await shadowNFT.getAddress();

  return { shadowNFT, shadowNFTAddress };
}

describe("ShadowNFT", function () {
  let signers: Signers;
  let shadowNFT: ShadowNFT;
  let shadowNFTAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ shadowNFT, shadowNFTAddress } = await deployFixture());
  });

  it("creates an item and mints supply", async function () {
    const tx = await shadowNFT.connect(signers.alice).createItem("Nebula", 5);
    await tx.wait();

    const totalItems = await shadowNFT.totalItems();
    expect(totalItems).to.eq(1);

    const item = await shadowNFT.getItem(0);
    expect(item[0]).to.eq("Nebula");
    expect(item[1]).to.eq(5);
    expect(item[2]).to.eq(0);
    expect(item[3]).to.eq(signers.alice.address);
    expect(item[4]).to.eq(false);

    const mintTx = await shadowNFT.connect(signers.bob).mint(0, 2);
    await mintTx.wait();

    const updatedItem = await shadowNFT.getItem(0);
    expect(updatedItem[2]).to.eq(2);

    const balance = await shadowNFT.balanceOf(0, signers.bob.address);
    expect(balance).to.eq(2);
  });

  it("sets and decrypts the shadow owner", async function () {
    const tx = await shadowNFT.connect(signers.alice).createItem("Eclipse", 3);
    await tx.wait();

    const encryptedInput = await fhevm
      .createEncryptedInput(shadowNFTAddress, signers.deployer.address)
      .addAddress(signers.bob.address)
      .encrypt();

    const setTx = await shadowNFT
      .connect(signers.deployer)
      .setShadowOwner(0, encryptedInput.handles[0], encryptedInput.inputProof);
    await setTx.wait();

    const encryptedShadowOwner = await shadowNFT.getShadowOwner(0);
    const clear = await fhevm.userDecryptEuint(
      FhevmType.eaddress,
      encryptedShadowOwner,
      shadowNFTAddress,
      signers.deployer,
    );

    expect(normalizeAddress(clear)).to.eq(signers.bob.address);
  });

  it("rejects shadow owner updates from non-owners", async function () {
    const tx = await shadowNFT.connect(signers.alice).createItem("Comet", 2);
    await tx.wait();

    const encryptedInput = await fhevm
      .createEncryptedInput(shadowNFTAddress, signers.alice.address)
      .addAddress(signers.bob.address)
      .encrypt();

    await expect(
      shadowNFT
        .connect(signers.alice)
        .setShadowOwner(0, encryptedInput.handles[0], encryptedInput.inputProof),
    ).to.be.revertedWithCustomError(shadowNFT, "NotOwner");
  });
});
