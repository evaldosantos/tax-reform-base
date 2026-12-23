import iconv from "iconv-lite";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function decode(bytes, contentType = "") {
  const charset = /charset\s*=\s*["']?([\w-]+)/i;
  const declared = charset.exec(contentType)?.[1] ?? charset.exec(bytes.subarray(0, 4096).toString("latin1"))?.[1];
  if (declared && iconv.encodingExists(declared)) return iconv.decode(bytes, declared);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return iconv.decode(bytes, "win1252");
  }
}

export async function downloadBytes(url, { attempts = 4, delay = 5000 } = {}) {
  let lastError;
  for (let i = 1; i <= attempts; i++) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (tax-reform-base; legislation lookup)" },
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { bytes: Buffer.from(await r.arrayBuffer()), type: r.headers.get("content-type") ?? "" };
    } catch (error) {
      lastError = error;
      if (i < attempts) await sleep(delay * i);
    }
  }
  throw new Error(`could not download ${url}: ${lastError.message}`);
}

export async function download(url, options) {
  const { bytes, type } = await downloadBytes(url, options);
  return decode(bytes, type);
}

export const isPdf = (bytes) => bytes.subarray(0, 1024).includes("%PDF-");
