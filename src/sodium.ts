// Adapt noise-handshake's output-buffer API to the official libsodium JS bindings.
import sodium from "libsodium-wrappers";
type B = Uint8Array;
export const crypto_scalarmult_BYTES = 32,
  crypto_scalarmult_SCALARBYTES = 32,
  crypto_kx_SEEDBYTES = 32;
export const crypto_aead_chacha20poly1305_ietf_NPUBBYTES = 12,
  crypto_aead_chacha20poly1305_ietf_ABYTES = 16;
export function sodium_memzero(x: B) {
  sodium.memzero(x);
}
export function crypto_scalarmult(out: B, sk: B, pk: B) {
  out.set(sodium.crypto_scalarmult(sk, pk));
}
export function crypto_scalarmult_base(out: B, sk: B) {
  out.set(sodium.crypto_scalarmult_base(sk));
}
export function crypto_kx_keypair(pk: B, sk: B) {
  const k = sodium.crypto_kx_keypair();
  pk.set(k.publicKey);
  sk.set(k.privateKey);
  sodium.memzero(k.privateKey);
}
export function crypto_generichash(out: B, input: B) {
  out.set(sodium.crypto_generichash(out.length, input, null));
}
export function crypto_generichash_batch(out: B, parts: B[]) {
  const all = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let i = 0;
  for (const p of parts) {
    all.set(p, i);
    i += p.length;
  }
  crypto_generichash(out, all);
  sodium.memzero(all);
}
export function crypto_aead_chacha20poly1305_ietf_encrypt(
  out: B,
  m: B,
  ad: B,
  n: null,
  nonce: B,
  key: B,
) {
  out.set(
    sodium.crypto_aead_chacha20poly1305_ietf_encrypt(m, ad, n, nonce, key),
  );
}
export function crypto_aead_chacha20poly1305_ietf_decrypt(
  out: B,
  n: null,
  c: B,
  ad: B,
  nonce: B,
  key: B,
) {
  out.set(
    sodium.crypto_aead_chacha20poly1305_ietf_decrypt(n, c, ad, nonce, key),
  );
}
