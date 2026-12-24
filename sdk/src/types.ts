import type { BytesLike, Provider, Signer } from "ethers";

export type Handle = `0x${string}`;
export interface EncryptedInput {
  readonly handles: readonly BytesLike[];
  readonly inputProof: BytesLike;
}
export interface EncryptUint64Request {
  readonly chainId: bigint;
  readonly protocolId: bigint;
  readonly contractAddress: string;
  readonly userAddress: string;
  readonly values: readonly bigint[];
}
/** Must produce a single proof bound to this contract, caller and ordered batch. */
export type EncryptUint64 = (request: EncryptUint64Request) => Promise<EncryptedInput>;
export interface Deployment { readonly token: string; readonly vault: string; readonly desk: string }
export interface ClientOptions {
  readonly provider?: Provider;
  readonly signer?: Signer;
  readonly encrypt?: EncryptUint64;
  readonly addresses?: Deployment;
}
