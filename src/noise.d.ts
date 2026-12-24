declare module "noise-handshake" {
  export default class Noise {
    constructor(
      pattern: string,
      initiator: boolean,
      keys: { publicKey: Uint8Array; secretKey: Uint8Array },
    );
    initialise(prologue: Uint8Array): void;
    recv(data: Uint8Array): Uint8Array;
    send(): Uint8Array;
    complete: boolean;
    rs: Uint8Array;
    hash: Uint8Array;
    tx: Uint8Array;
    rx: Uint8Array;
  }
}
declare module "noise-handshake/dh" {
  export function generateKeyPair(secret?: Uint8Array): {
    secretKey: Uint8Array;
    publicKey: Uint8Array;
  };
}
declare module "noise-handshake/cipher" {
  export default class Cipher {
    constructor(key: Uint8Array);
    encrypt(data: Uint8Array): Uint8Array;
    decrypt(data: Uint8Array): Uint8Array;
    nonce: number;
  }
}
