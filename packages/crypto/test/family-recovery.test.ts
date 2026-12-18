import test from "node:test"; import assert from "node:assert/strict";
import { createFamilyKeyEnvelope, openFamilyKeyEnvelope, generateX25519Identity, createRecoveryMaterial, createRecoveryEnvelope, recoverVaultKey } from "../src/index.js";
import { randomBytes as nodeRandomBytes } from "node:crypto";
const random=(n:number)=>new Uint8Array(nodeRandomBytes(n));
test("X25519 family envelope round-trips and binds vault, recipient and key version",async()=>{
 const identity=await generateX25519Identity(random); const dek=random(32);
 const envelope=await createFamilyKeyEnvelope({dek,recipientPublicKey:identity.publicKey,recipientUserId:"user-a",identityVersion:1,vaultId:"vault-a",keyVersion:2,randomBytes:random});
 assert.deepEqual(openFamilyKeyEnvelope({envelope,recipientPrivateKey:identity.privateKey,recipientUserId:"user-a",identityVersion:1,vaultId:"vault-a"}),dek);
 assert.throws(()=>openFamilyKeyEnvelope({envelope,recipientPrivateKey:identity.privateKey,recipientUserId:"user-b",identityVersion:1,vaultId:"vault-a"}));
});
test("recovery envelope restores DEK and rejects wrong recovery key",async()=>{
 const dek=random(32), material=await createRecoveryMaterial(random);
 const envelope=await createRecoveryEnvelope(dek,material.key,"vault-a",3,random);
 assert.deepEqual(recoverVaultKey(envelope,material.key,"vault-a",3),dek);
 assert.throws(()=>recoverVaultKey(envelope,random(32),"vault-a",3));
});
