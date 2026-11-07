import { createHash } from "node:crypto";
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export function decode(fields = {}) {
  const v = (x) =>
    x.stringValue ??
    x.booleanValue ??
    (x.integerValue !== undefined
      ? Number(x.integerValue)
      : (x.doubleValue ??
        (x.mapValue
          ? decode(x.mapValue.fields)
          : x.arrayValue
            ? (x.arrayValue.values || []).map(v)
            : null)));
  return Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, v(x)]));
}
function encode(obj) {
  const v = (x) =>
    x === null
      ? { nullValue: null }
      : typeof x === "string"
        ? { stringValue: x }
        : typeof x === "boolean"
          ? { booleanValue: x }
          : typeof x === "number"
            ? Number.isInteger(x)
              ? { integerValue: String(x) }
              : { doubleValue: x }
            : Array.isArray(x)
              ? { arrayValue: { values: x.map(v) } }
              : { mapValue: { fields: encode(x) } };
  return Object.fromEntries(
    Object.entries(obj)
      .filter(([, x]) => x !== undefined)
      .map(([k, x]) => [k, v(x)]),
  );
}
export class MemoryRepository {
  constructor(seed = {}) {
    this.docs = new Map(Object.entries(structuredClone(seed)));
    this.tail = Promise.resolve();
  }
  async get(path) {
    return structuredClone(this.docs.get(path) || null);
  }
  async list(collection, { limit = 50, after = "", order = "id" } = {}) {
    const rows = [...this.docs]
      .filter(
        ([p]) =>
          p.startsWith(collection + "/") &&
          !p.slice(collection.length + 1).includes("/"),
      )
      .map(([path, data]) => ({
        id: path.split("/").at(-1),
        ...structuredClone(data),
      }));
    const field =
      order === "new"
        ? "publishedAt"
        : order === "order"
          ? "displayOrder"
          : null;
    const compare = (a, b) => {
      const x = field ? a[field] : a.id,
        y = field ? b[field] : b.id;
      return (
        (x < y ? -1 : x > y ? 1 : 0) * (order === "new" ? -1 : 1) ||
        a.id.localeCompare(b.id)
      );
    };
    rows.sort(compare);
    const cursor = after ? rows.find((r) => r.id === after) : null;
    return rows
      .filter((r) => !after || (cursor ? compare(r, cursor) > 0 : r.id > after))
      .slice(0, limit);
  }

  async atomic(fn) {
    const previous = this.tail;
    let release;
    this.tail = new Promise((r) => (release = r));
    await previous;
    const changes = new Map();
    try {
      const result = await fn({
        get: (p) => this.get(p),
        set: (p, d) => changes.set(p, structuredClone(d)),
        patch: (p, d) =>
          changes.set(p, {
            ...structuredClone(changes.get(p) || this.docs.get(p) || {}),
            ...structuredClone(d),
          }),
      });
      for (const [p, d] of changes) this.docs.set(p, d);
      return result;
    } finally {
      release();
    }
  }
}
export class FirestoreRepository {
  constructor({ project = "goengirl-95ce6", fetcher = fetch } = {}) {
    if (project !== "goengirl-95ce6") throw Error("Unexpected project");
    this.base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
    this.fetcher = fetcher;
  }
  async request(url, body) {
    const tokenResponse = await this.fetcher(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!tokenResponse.ok) throw Error("Workload identity unavailable");
    const { access_token } = await tokenResponse.json();
    const r = await this.fetcher(url, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + access_token,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 404) return null;
    if (!r.ok)
      throw Object.assign(Error("Firestore unavailable"), {
        status: r.status === 409 ? 409 : 503,
      });
    return r.json();
  }
  async companyStores() {
    if (!this.companyStoresRequest || Date.now() >= this.companyStoresUntil) {
      this.companyStoresUntil = Date.now() + 60000;
      this.companyStoresRequest = (async () => {
        const response = await this.fetcher("https://goengirl.com/data/companies.json", {
          redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw Error("店舗台帳を取得できません");
        const rows = await response.json();
        if (!Array.isArray(rows)) throw Error("店舗台帳の形式を確認してください");
        return rows.filter(row => /^C[0-9]+$/.test(row?.id) && row.name).map(row => ({
          id: row.id, name: row.name, address: row.address || "",
          category: row.industry || row.category || "",
          official_url: row.hp_url || row.official_url || "",
          characterIconUrl: row.characterImg || "", characterName: row.character || "",
        }));
      })().catch(error => {
        this.companyStoresUntil = 0;
        throw Object.assign(error, { status: 503 });
      });
    }
    return this.companyStoresRequest;
  }
  async get(path, transaction) {
    const record = await this.getDocument(path, transaction);
    if (record || !/^stores\/C[0-9]+$/.test(path)) return record;
    return (await this.companyStores()).find(row => "stores/" + row.id === path) || null;
  }
  async getDocument(path, transaction) {
    if (transaction) {
      const name =
        this.base.replace("https://firestore.googleapis.com/v1/", "") +
        "/" +
        path;
      const rows = await this.request(this.base + ":batchGet", {
        documents: [name],
        transaction,
      });
      const found = (rows || []).find((row) => row.found)?.found;
      return found ? decode(found.fields) : null;
    }
    const document = await this.request(this.base + "/" + path);
    return document ? decode(document.fields) : null;
  }
  async list(collection, { limit = 50, after = "", order = "id" } = {}) {
    const parent = collection.includes("/")
        ? collection.slice(0, collection.lastIndexOf("/"))
        : "",
      id = collection.split("/").at(-1),
      name =
        this.base.replace("https://firestore.googleapis.com/v1/", "") +
        "/" +
        collection +
        "/" +
        after,
      field =
        order === "new"
          ? "publishedAt"
          : order === "order"
            ? "displayOrder"
            : null;
    let values = [{ referenceValue: name }];
    if (after && field) {
      const row = await this.get(collection + "/" + after);
      if (!row)
        throw Object.assign(Error("ページを最初から読み直してください"), {
          status: 409,
        });
      values = [encode({ v: row[field] }).v, { referenceValue: name }];
    }
    const query = {
      from: [{ collectionId: id }],
      orderBy: [
        ...(field
          ? [
              {
                field: { fieldPath: field },
                direction: order === "new" ? "DESCENDING" : "ASCENDING",
              },
            ]
          : []),
        { field: { fieldPath: "__name__" }, direction: "ASCENDING" },
      ],
      limit,
      ...(after ? { startAt: { values, before: false } } : {}),
    };
    const rows = await this.request(
      this.base + (parent ? "/" + parent : "") + ":runQuery",
      { structuredQuery: query },
    );
    return (rows || [])
      .filter((x) => x.document)
      .map(({ document: d }) => ({
        id: d.name.split("/").at(-1),
        ...decode(d.fields),
      }));
  }

  async atomic(fn) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const { transaction } = await this.request(
        this.base + ":beginTransaction",
        {},
      );
      const writes = [];
      let writing = false;
      try {
        const value = await fn({
          get: async (path) => {
            if (writing) throw Error("Read after write");
            return this.get(path, transaction);
          },
          set: (path, data) => {
            writing = true;
            writes.push({
              update: {
                name:
                  this.base.replace(
                    "https://firestore.googleapis.com/v1/",
                    "",
                  ) +
                  "/" +
                  path,
                fields: encode(data),
              },
            });
          },
          patch: (path, data) => {
            writing = true;
            writes.push({
              update: {
                name:
                  this.base.replace(
                    "https://firestore.googleapis.com/v1/",
                    "",
                  ) +
                  "/" +
                  path,
                fields: encode(data),
              },
              updateMask: { fieldPaths: Object.keys(data) },
            });
          },
        });
        await this.request(this.base + ":commit", { transaction, writes });
        return value;
      } catch (e) {
        await this.request(this.base + ":rollback", { transaction }).catch(
          () => {},
        );
        if (e.status !== 409 || attempt === 5) throw e;
        await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
      }
    }
  }
}
