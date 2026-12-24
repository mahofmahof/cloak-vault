import assert from "node:assert/strict";
import { test } from "node:test";
import { Interface } from "ethers";
import { CloakVaultClient, DEPLOYED_ADDRESSES, DESK_ABI, MAX_UINT64, TOKEN_ABI } from "../dist/index.js";

const caller = "0x0000000000000000000000000000000000000001";
const recipient = "0x0000000000000000000000000000000000000002";
const handle = `0x${"12".repeat(32)}`;
const otherHandle = `0x${"34".repeat(32)}`;
const token = new Interface(TOKEN_ABI);
const desk = new Interface(DESK_ABI);

function fixture({ chainId = 97n, protocolId = 10001n } = {}) {
  const writes = [];
  const provider = {
    getNetwork: async () => ({ chainId }),
    resolveName: async value => value,
    call: async ({ data }) => {
      const { name } = token.parseTransaction({ data });
      return token.encodeFunctionResult(name, name === "confidentialProtocolId" ? [protocolId] : [handle]);
    },
  };
  const signer = {
    provider,
    resolveName: provider.resolveName,
    getAddress: async () => caller,
    sendTransaction: async tx => { writes.push(tx); throw new Error("fixture broadcast stopped"); },
  };
  return { provider, signer, writes };
}

test("reader returns a raw balance handle without a signer", async () => {
  const { provider } = fixture();
  assert.equal(await (await CloakVaultClient.connect({ provider })).balanceHandle(caller), handle);
});

test("connection rejects wrong chain and protocol ID", async () => {
  await assert.rejects(CloakVaultClient.connect(fixture({ chainId: 56n })), /Expected BSC Testnet/);
  await assert.rejects(CloakVaultClient.connect(fixture({ protocolId: 1n })), /Unexpected Zama/);
});

test("offer submission sends one proof for an ordered, signer-bound batch", async () => {
  const f = fixture();
  const client = await CloakVaultClient.connect({ ...f, encrypt: async request => {
    assert.deepEqual(request, { chainId: 97n, protocolId: 10001n, contractAddress: DEPLOYED_ADDRESSES.desk,
      userAddress: caller, values: [123n, 456n] });
    return { handles: [handle, otherHandle], inputProof: "0xabcd" };
  } });
  await assert.rejects(client.createOffer("BNB/cUSDT", 123n, 456n), /fixture broadcast stopped/);
  const { to, data } = f.writes[0];
  assert.equal(to, DEPLOYED_ADDRESSES.desk);
  assert.deepEqual([...desk.decodeFunctionData("createOffer", data)], ["BNB/cUSDT", handle, otherHandle, "0xabcd"]);
});

test("encrypted writes fail closed for missing adapter, out-of-range amount and malformed batch", async () => {
  const f = fixture();
  const noEncryptor = await CloakVaultClient.connect(f);
  await assert.rejects(noEncryptor.transfer(recipient, 5n), /Configure a Zama/);
  await assert.rejects(noEncryptor.transfer(recipient, MAX_UINT64 + 1n), /Expected uint64/);
  const badEncryptor = await CloakVaultClient.connect({ ...f, encrypt: async () => ({ handles: ["0x12"], inputProof: "0xab" }) });
  await assert.rejects(badEncryptor.transfer(recipient, 5n), /bytes32/);
  assert.equal(f.writes.length, 0);
});
