declare module "aterriza-zk/lib" {
  export const DEPTH: number;
  export function hash(...inputs: bigint[]): bigint;
  export function randomSecret(): bigint;
  export function addressField(scValXdr: Uint8Array): Promise<bigint>;
  export function merkle(leaves: bigint[], index?: number): { root: bigint; siblings: bigint[] };
  export function be32(n: bigint | string): string;
  export function proofHex(proof: unknown): { a: string; b: string; c: string };
}

declare module "snarkjs" {
  export const groth16: {
    fullProve(
      input: Record<string, unknown>,
      wasm: string,
      zkey: string,
    ): Promise<{ proof: unknown; publicSignals: string[] }>;
  };
}
