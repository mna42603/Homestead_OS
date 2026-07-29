type CryptoLike = {
  getRandomValues?: (values: Uint8Array) => Uint8Array;
  randomUUID?: () => string;
};

function fallbackRandomUuid(cryptoRef: CryptoLike): string {
  const bytes = new Uint8Array(16);
  if (typeof cryptoRef.getRandomValues === "function") cryptoRef.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function installRandomUuidCompatibility(cryptoRef: CryptoLike | undefined = globalThis.crypto as unknown as CryptoLike): boolean {
  if (!cryptoRef || typeof cryptoRef.randomUUID === "function") return Boolean(cryptoRef);
  try {
    Object.defineProperty(cryptoRef, "randomUUID", {
      configurable: true,
      value: () => fallbackRandomUuid(cryptoRef),
    });
  } catch {
    return false;
  }
  return typeof cryptoRef.randomUUID === "function";
}