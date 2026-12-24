declare module "alawmulaw/lib/mulaw.js" {
  export function encode(samples: Int16Array): Uint8Array;
  export function decode(samples: Uint8Array): Int16Array;
}
