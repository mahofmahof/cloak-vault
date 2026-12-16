export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_TESTNET_HEX = "0x61";
export const BSC_TESTNET_RPC = "https://bsc-testnet-rpc.publicnode.com";
export const BSC_TESTNET_EXPLORER = "https://testnet.bscscan.com";

// Live Zama Protocol FHEVM Infrastructure on BNB Smart Chain Testnet (Chain ID 97)
export const ZAMA_BSC_TESTNET = {
  protocolId: 10001,
  acl: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
  coprocessor: "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08",
  kmsVerifier: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
};

// Deployed CloakVault addresses on BNB Smart Chain Testnet (Chain ID 97)
export const DEPLOYED_ADDRESSES = {
  token: import.meta.env.VITE_TOKEN_ADDRESS || "0x6ca6a1A8DCc56d0420b756B134c8563C7449c3DF",
  vault: import.meta.env.VITE_VAULT_ADDRESS || "0x1F6C9e24cADAcce3955f7Bf28b601407b2849c42",
  desk: import.meta.env.VITE_DESK_ADDRESS || "0xd51f0ec55cbf5977E39e53Fd0acc47C07992F43D",
};

export const TOKEN_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function confidentialProtocolId() view returns (uint256)",
  "function totalMintedPublic() view returns (uint64)",
  "function faucetMint() external",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function grantAuditorView(address auditor) external",
  "function balanceAuditors(address account, address auditor) view returns (bool)",
  "event FaucetMinted(address indexed to, uint64 publicAmount)",
  "event ConfidentialTransfer(address indexed from, address indexed to)",
  "event AuditorViewGranted(address indexed account, address indexed auditor)",
];

export const VAULT_ABI = [
  "function setAgentBudgetPlain(address agent, uint64 budgetAmount, string label) external",
  "function agentPayPlain(address treasury, address recipient, uint64 amount) external",
  "function revokeAgent(address agent) external",
  "function grantBudgetAuditView(address agent, address auditor) external",
  "function getAgentMeta(address treasury, address agent) view returns (bool active, uint32 paymentCount, string label)",
  "function getAgentBudgetHandles(address treasury, address agent) view returns (bytes32 remainingBudget, bytes32 totalSpent)",
  "function getTreasuryAgents(address treasury) view returns (address[])",
  "event AgentBudgetSet(address indexed treasury, address indexed agent, string label)",
  "event AgentPaymentExecuted(address indexed treasury, address indexed agent, address indexed recipient, uint32 paymentIndex)",
];

export const DESK_ABI = [
  "function nextOfferId() view returns (uint256)",
  "function createOfferPlain(string assetSymbol, uint64 sizeAmount, uint64 reservePriceAmount) external returns (uint256)",
  "function submitSealedBidPlain(uint256 offerId, uint64 bidPriceAmount) external",
  "function closeOffer(uint256 offerId) external",
  "function getOfferMeta(uint256 offerId) view returns (address maker, string assetSymbol, address lastBidder, uint32 bidCount, bool open)",
  "function getOfferHandles(uint256 offerId) view returns (bytes32 encryptedSize, bytes32 encryptedReservePrice, bytes32 settled)",
  "event OfferCreated(uint256 indexed offerId, address indexed maker, string assetSymbol)",
  "event SealedBidEvaluated(uint256 indexed offerId, address indexed bidder, uint32 bidIndex)",
];
