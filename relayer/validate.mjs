import { StrKey } from "@stellar/stellar-sdk";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Accepts only what `claim(id, to, signature)` needs; everything else is rejected. */
export function parseClaimBody(body) {
  if (!body || typeof body !== "object") throw new HttpError(400, "body must be a JSON object");
  const { id, to, signature } = body;

  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) {
    throw new HttpError(400, "id must be a u32");
  }
  if (
    typeof to !== "string" ||
    !(StrKey.isValidEd25519PublicKey(to) || StrKey.isValidContract(to))
  ) {
    throw new HttpError(400, "to must be a G or C address");
  }
  if (typeof signature !== "string" || !/^[0-9a-fA-F]{128}$/.test(signature)) {
    throw new HttpError(400, "signature must be 64 bytes of hex");
  }
  return { id, to, signature: signature.toLowerCase() };
}

/** Sliding-window limiter, in memory. Good enough for one small instance. */
export class RateLimiter {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  allow(key, now = Date.now()) {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  /** Drop idle keys so the map cannot grow without bound. */
  sweep(now = Date.now()) {
    for (const [key, times] of this.hits) {
      if (times.every((t) => now - t >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/** Runs async jobs one at a time so the relayer account's sequence never collides. */
export class Queue {
  constructor() {
    this.tail = Promise.resolve();
  }
  run(job) {
    const next = this.tail.then(job, job);
    this.tail = next.catch(() => {});
    return next;
  }
}
