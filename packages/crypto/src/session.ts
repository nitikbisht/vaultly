import { bestEffortZeroize } from "./key-management.js";

/** In-memory only. Never serialize this object or place it in persistent state. */
export class VaultKeySession {
  #dek: Uint8Array | null = null;
  #locked = true;

  unlock(dek: Uint8Array): void {
    if (!(dek instanceof Uint8Array) || dek.byteLength !== 32) throw new TypeError("DEK must be 32 bytes.");
    this.lock();
    this.#dek = new Uint8Array(dek);
    this.#locked = false;
  }

  get isLocked(): boolean { return this.#locked; }

  withKey<T>(operation: (key: Uint8Array) => T): T {
    if (this.#locked || !this.#dek) throw new Error("Vault is locked.");
    return operation(this.#dek);
  }

  lock(): void {
    if (this.#dek) bestEffortZeroize(this.#dek);
    this.#dek = null;
    this.#locked = true;
  }
}
