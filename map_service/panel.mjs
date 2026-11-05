import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hash } from "./repository.mjs";
export function createPanelVerifier({
  bucket = process.env.GOEN_PANEL_PRIVATE_BUCKET,
  fetcher = fetch,
} = {}) {
  return async (image, store) => {
    if (!bucket || bucket === "goengirl-95ce6.firebasestorage.app")
      throw Object.assign(Error("専用非公開パネル保管先の設定が必要です"), {
        status: 503,
      });
    const m = await fetcher(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!m.ok) throw Error("Identity unavailable");
    const { access_token } = await m.json(),
      r = await fetcher(
        "https://storage.googleapis.com/storage/v1/b/" +
          encodeURIComponent(bucket) +
          "/o/" +
          encodeURIComponent(store.panelObject) +
          "?alt=media",
        {
          headers: { Authorization: "Bearer " + access_token },
          signal: AbortSignal.timeout(10000),
        },
      );
    if (!r.ok) throw Error("Reference unavailable");
    if (Number(r.headers.get("content-length")) > 8000000)
      throw Error("Reference too large");
    const reader = r.body.getReader(),
      chunks = [];
    let length = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 8000000) {
        await reader.cancel();
        throw Error("Reference too large");
      }
      chunks.push(Buffer.from(value));
    }
    const reference = Buffer.concat(chunks);
    if (hash(reference) !== store.panelHash)
      throw Error("Reference integrity failure");
    return new Promise((resolve, reject) => {
      const p = spawn(
        process.env.GOEN_PYTHON || "python3",
        [fileURLToPath(new URL("./panel_match.py", import.meta.url))],
        { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
      );
      let output = "";
      const timeout = setTimeout(() => {
        p.kill();
        reject(Error("Recognition timed out"));
      }, 15000);
      p.on("error", (e) => {
        clearTimeout(timeout);
        reject(e);
      });
      p.stdout.on("data", (d) => {
        output += d;
        if (output.length > 10000) p.kill();
      });
      p.on("close", () => {
        clearTimeout(timeout);
        try {
          resolve(JSON.parse(output));
        } catch {
          reject(Error("Recognition unavailable"));
        }
      });
      p.stdin.on("error", () => {});
      p.stdin.end(
        JSON.stringify({
          reference: reference.toString("base64"),
          capture: image.replace(/^data:image\/(?:jpeg|png|webp);base64,/, ""),
          logoRegions: store.logoRegions,
        }),
      );
    });
  };
}
