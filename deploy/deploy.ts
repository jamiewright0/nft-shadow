import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedShadowNFT = await deploy("ShadowNFT", {
    from: deployer,
    log: true,
  });

  console.log(`ShadowNFT contract: `, deployedShadowNFT.address);
};
export default func;
func.id = "deploy_shadowNFT"; // id required to prevent reexecution
func.tags = ["ShadowNFT"];
