export const TOKEN_ABI = [
  "function confidentialProtocolId() view returns (uint256)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function grantAuditorView(address auditor)",
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
] as const;
export const VAULT_ABI = [
  "function confidentialProtocolId() view returns (uint256)",
  "function getAgentBudgetHandles(address treasury, address agent) view returns (bytes32 remainingBudget, bytes32 totalSpent)",
  "function setAgentBudget(address agent, bytes32 encryptedBudget, bytes inputProof, string label)",
  "function agentPay(address treasury, address recipient, bytes32 encryptedAmount, bytes inputProof)",
  "function grantBudgetAuditView(address agent, address auditor)",
  "function revokeAgent(address agent)",
] as const;
export const DESK_ABI = [
  "function confidentialProtocolId() view returns (uint256)",
  "function getOfferHandles(uint256 offerId) view returns (bytes32 encryptedSize, bytes32 encryptedReservePrice, bytes32 settled)",
  "function createOffer(string assetSymbol, bytes32 encryptedSize, bytes32 encryptedReservePrice, bytes inputProof) returns (uint256)",
  "function submitSealedBid(uint256 offerId, bytes32 encryptedBidPrice, bytes inputProof)",
  "function closeOffer(uint256 offerId)",
  "event OfferCreated(uint256 indexed offerId, address indexed maker, string assetSymbol)",
] as const;
