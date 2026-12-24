import { Contract, getAddress, getBytes, hexlify, JsonRpcProvider, ZeroAddress } from "ethers";
import type { ContractTransactionResponse, Provider, Signer } from "ethers";
import { TOKEN_ABI, VAULT_ABI, DESK_ABI } from "./abis.js";
import { BSC_TESTNET_CHAIN_ID, BSC_TESTNET_RPC, DEPLOYED_ADDRESSES, MAX_UINT64, ZAMA_BSC_TESTNET } from "./constants.js";
import type { ClientOptions, Deployment, EncryptUint64, Handle } from "./types.js";

function address(value: string): string {
  const result = getAddress(value);
  if (result === ZeroAddress) throw new RangeError("Zero address is not supported");
  return result;
}
function offerId(value: bigint): bigint {
  if (typeof value !== "bigint" || value < 1n || value >= 1n << 256n) throw new RangeError("Invalid offer ID");
  return value;
}
async function assertNetwork(provider: Provider): Promise<void> {
  const { chainId } = await provider.getNetwork();
  if (chainId !== BSC_TESTNET_CHAIN_ID) throw new Error(`Expected BSC Testnet (97), got ${chainId}`);
}

export class CloakVaultClient {
  readonly addresses: Deployment;
  private readonly provider: Provider;
  private readonly signer?: Signer;
  private readonly encrypt?: EncryptUint64;
  private readonly contracts: Record<keyof Deployment, Contract>;

  private constructor(options: ClientOptions) {
    if (options.signer && !options.signer.provider) throw new Error("Signer must be connected to a provider");
    this.provider = options.provider ?? options.signer?.provider ?? new JsonRpcProvider(BSC_TESTNET_RPC);
    this.signer = options.signer;
    this.encrypt = options.encrypt;
    const a = options.addresses ?? DEPLOYED_ADDRESSES;
    this.addresses = Object.freeze({ token: address(a.token), vault: address(a.vault), desk: address(a.desk) });
    this.contracts = {
      token: new Contract(this.addresses.token, TOKEN_ABI, this.provider),
      vault: new Contract(this.addresses.vault, VAULT_ABI, this.provider),
      desk: new Contract(this.addresses.desk, DESK_ABI, this.provider),
    };
  }

  static async connect(options: ClientOptions = {}): Promise<CloakVaultClient> {
    const client = new CloakVaultClient(options);
    await assertNetwork(client.provider);
    if (client.signer) await assertNetwork(client.signer.provider!);
    const ids = await Promise.all(Object.values(client.contracts).map(c => c.confidentialProtocolId() as Promise<bigint>));
    if (ids.some(id => id !== ZAMA_BSC_TESTNET.protocolId)) throw new Error("Unexpected Zama protocol ID");
    return client;
  }

  private async read(key: keyof Deployment): Promise<Contract> {
    await assertNetwork(this.provider);
    return this.contracts[key];
  }

  private async writer(): Promise<Signer> {
    if (!this.signer?.provider) throw new Error("This operation requires a connected signer");
    await assertNetwork(this.signer.provider);
    return this.signer;
  }

  private async send(key: keyof Deployment, method: string, args: unknown[]): Promise<ContractTransactionResponse> {
    const signer = await this.writer();
    return this.contracts[key].connect(signer).getFunction(method)(...args);
  }

  private async sendEncrypted(
    key: keyof Deployment, method: string, values: readonly bigint[],
    args: (handles: readonly Handle[], proof: string) => unknown[],
  ): Promise<ContractTransactionResponse> {
    if (values.some(v => typeof v !== "bigint" || v < 0n || v > MAX_UINT64)) throw new RangeError("Expected uint64 base units as bigint");
    if (!this.encrypt) throw new Error("Configure a Zama uint64 encryptor for confidential writes");
    const signer = await this.writer();
    const userAddress = address(await signer.getAddress());
    const result = await this.encrypt({ chainId: BSC_TESTNET_CHAIN_ID, protocolId: ZAMA_BSC_TESTNET.protocolId,
      contractAddress: this.addresses[key], userAddress, values });
    if (result.handles.length !== values.length || !getBytes(result.inputProof).length) throw new Error("Invalid encrypted input batch");
    const handles = result.handles.map(handle => {
      if (getBytes(handle).length !== 32) throw new Error("Expected a bytes32 encrypted input handle");
      return hexlify(handle) as Handle;
    });
    await assertNetwork(signer.provider!);
    if (address(await signer.getAddress()) !== userAddress) throw new Error("Signer changed during encryption");
    return this.contracts[key].connect(signer).getFunction(method)(...args(handles, hexlify(result.inputProof)));
  }

  async balanceHandle(account: string): Promise<Handle> {
    return (await this.read("token")).confidentialBalanceOf(address(account));
  }
  grantAuditorView(auditor: string) { return this.send("token", "grantAuditorView", [address(auditor)]); }
  transfer(to: string, amount: bigint) {
    const recipient = address(to);
    return this.sendEncrypted("token", "confidentialTransfer", [amount], ([h], p) => [recipient, h, p]);
  }
  async budgetHandles(treasury: string, agent: string): Promise<{ remaining: Handle; spent: Handle }> {
    const [remaining, spent] = await (await this.read("vault")).getAgentBudgetHandles(address(treasury), address(agent));
    return { remaining, spent };
  }
  setAgentBudget(agent: string, cap: bigint, label: string) {
    const target = address(agent);
    return this.sendEncrypted("vault", "setAgentBudget", [cap], ([h], p) => [target, h, p, label]);
  }
  agentPay(treasury: string, recipient: string, amount: bigint) {
    const accounts = [address(treasury), address(recipient)];
    return this.sendEncrypted("vault", "agentPay", [amount], ([h], p) => [...accounts, h, p]);
  }
  grantBudgetAuditView(agent: string, auditor: string) { return this.send("vault", "grantBudgetAuditView", [address(agent), address(auditor)]); }
  revokeAgent(agent: string) { return this.send("vault", "revokeAgent", [address(agent)]); }
  async offerHandles(id: bigint): Promise<{ size: Handle; reserve: Handle; settled: Handle }> {
    const [size, reserve, settled] = await (await this.read("desk")).getOfferHandles(offerId(id));
    return { size, reserve, settled };
  }
  createOffer(symbol: string, size: bigint, reserve: bigint) {
    return this.sendEncrypted("desk", "createOffer", [size, reserve], ([s, r], p) => [symbol, s, r, p]);
  }
  submitSealedBid(id: bigint, price: bigint) {
    const key = offerId(id);
    return this.sendEncrypted("desk", "submitSealedBid", [price], ([h], p) => [key, h, p]);
  }
  closeOffer(id: bigint) { return this.send("desk", "closeOffer", [offerId(id)]); }
}
