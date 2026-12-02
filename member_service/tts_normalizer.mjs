// 日本語TTS読み上げ用テキスト正規化・文分割モジュール（Cartesia sonic-latest 向け）

export const CARTESIA_VOICE_PRESETS = {
  suzuka: {
    id: "156fdc17-0578-45d7-b0f4-94ec18d3e07c",
    key: "suzuka",
    label: "明るく弾む受付風（Suzuka）",
  },
  rin: {
    id: "7be83d14-4707-43ad-9774-e24eb38320f0",
    key: "rin",
    label: "親しみやすい明るい女性（Rin）",
  },
  misaki: {
    id: "c433cb19-7a58-47fa-8f86-49414a49e908",
    key: "misaki",
    label: "ハキハキ明るくクリア（Misaki）",
  },
  hina: {
    id: "7f822e9a-d00c-45fe-84e4-d59a3ac664d4",
    key: "hina",
    label: "優しく丁寧で明るい女性（Hina）",
  },
};

export function resolveVoicePresetForCharacter(characterName = "") {
  const name = String(characterName || "");
  if (name.includes("みるく")) return CARTESIA_VOICE_PRESETS.suzuka;
  if (name.includes("つつじ")) return CARTESIA_VOICE_PRESETS.hina;
  if (name.includes("ちか")) return CARTESIA_VOICE_PRESETS.misaki;
  return CARTESIA_VOICE_PRESETS.suzuka;
}

const DIGIT_READINGS = ["ぜろ", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"];

function digitsOneByOne(str) {
  return String(str).replace(/\d/g, (d) => DIGIT_READINGS[Number(d)] || "");
}

// 0〜9999 を自然な日本語読みへ変換（万・千の境界に半角スペースを付与可能）
function under10000ToJa(num, { forManSenBoundary = false, senPrefixIchi = false } = {}) {
  const n = Math.floor(Number(num));
  if (!Number.isFinite(n) || n <= 0) return "";
  const thousands = Math.floor(n / 1000);
  const hundreds = Math.floor((n % 1000) / 100);
  const tens = Math.floor((n % 100) / 10);
  const ones = n % 10;

  const parts = [];
  if (thousands > 0) {
    if (thousands === 1) parts.push(senPrefixIchi ? "いっせん" : "せん");
    else if (thousands === 3) parts.push("さんぜん");
    else if (thousands === 8) parts.push("はっせん");
    else parts.push(`${DIGIT_READINGS[thousands]}せん`);
  }

  const subParts = [];
  if (hundreds > 0) {
    if (hundreds === 1) subParts.push("ひゃく");
    else if (hundreds === 3) subParts.push("さんびゃく");
    else if (hundreds === 6) subParts.push("ろっぴゃく");
    else if (hundreds === 8) subParts.push("はっぴゃく");
    else subParts.push(`${DIGIT_READINGS[hundreds]}ひゃく`);
  }
  if (tens > 0) {
    if (tens === 1) subParts.push("じゅう");
    else subParts.push(`${DIGIT_READINGS[tens]}じゅう`);
  }
  if (ones > 0) {
    subParts.push(DIGIT_READINGS[ones]);
  }

  if (parts.length && subParts.length && forManSenBoundary) {
    return `${parts[0]} ${subParts.join("")}`;
  }
  return [...parts, ...subParts].join("");
}

export function integerToJa(num, { spaceBoundary = true } = {}) {
  const n = Math.floor(Number(num));
  if (!Number.isFinite(n)) return "";
  if (n === 0) return "ぜろ";
  if (n < 0) return `まいなす${integerToJa(-n, { spaceBoundary })}`;

  const oku = Math.floor(n / 100000000);
  const man = Math.floor((n % 100000000) / 10000);
  const rem = n % 10000;

  const chunks = [];
  if (oku > 0) {
    chunks.push(`${under10000ToJa(oku)}おく`);
  }
  if (man > 0) {
    const manStr = under10000ToJa(man, { forManSenBoundary: false, senPrefixIchi: false });
    chunks.push(`${manStr}まん`);
  }
  if (rem > 0) {
    // 1万以上で千の位がある場合は「いっせん」になりやすい（例: 11000→いちまん いっせん）
    const hasUpper = oku > 0 || man > 0;
    const remStr = under10000ToJa(rem, {
      forManSenBoundary: spaceBoundary,
      senPrefixIchi: hasUpper && rem >= 1000 && rem < 2000,
    });
    chunks.push(remStr);
  }

  return chunks.join(spaceBoundary ? " " : "");
}

function convertCounterWithNumber(numStr, unit, table) {
  const n = Number(numStr);
  if (!Number.isFinite(n)) return `${numStr}${unit}`;
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (table.special && table.special[n]) return table.special[n];
  if (table.onbin && table.onbin[lastDigit] && (n < 10 || lastTwo !== 0)) {
    const prefix = n >= 10 ? integerToJa(Math.floor(n / 10) * 10, { spaceBoundary: false }) : "";
    return `${prefix}${table.onbin[lastDigit]}`;
  }
  return `${integerToJa(n, { spaceBoundary: true })}${table.defaultUnit || unit}`;
}

const COUNTER_RULES = [
  {
    regex: /(\d+)分/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "分", {
        defaultUnit: "ふん",
        onbin: { 1: "いっぷん", 3: "さんぷん", 4: "よんぷん", 6: "ろっぷん", 8: "はっぷん", 0: "じゅっぷん" },
        special: { 10: "じゅっぷん", 20: "にじゅっぷん", 30: "さんじゅっぷん", 40: "よんじゅっぷん", 50: "ごじゅっぷん" },
      }),
  },
  {
    regex: /(\d+)時/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "時", {
        defaultUnit: "じ",
        onbin: { 4: "よじ", 7: "しちじ", 9: "くじ" },
        special: { 14: "じゅうよじ", 17: "じゅうしちじ", 19: "じゅうくじ", 24: "にじゅうよじ" },
      }),
  },
  {
    regex: /(\d+)回/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "回", {
        defaultUnit: "かい",
        onbin: { 1: "いっかい", 6: "ろっかい", 8: "はっかい", 0: "じゅっかい" },
        special: { 10: "じゅっかい" },
      }),
  },
  {
    regex: /(\d+)本/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "本", {
        defaultUnit: "ほん",
        onbin: { 1: "いっぽん", 3: "さんぼん", 6: "ろっぽん", 8: "はっぽん", 0: "じゅっぽん" },
        special: { 10: "じゅっぽん" },
      }),
  },
  {
    regex: /(\d+)個/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "個", {
        defaultUnit: "こ",
        onbin: { 1: "いっこ", 6: "ろっこ", 8: "はっこ", 0: "じゅっこ" },
        special: { 10: "じゅっこ" },
      }),
  },
  {
    regex: /(\d+)件/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "件", {
        defaultUnit: "けん",
        onbin: { 1: "いっけん", 6: "ろっけん", 8: "はっけん", 0: "じゅっけん" },
        special: { 10: "じゅっけん" },
      }),
  },
  {
    regex: /(\d+)(?:歳|才)/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "歳", {
        defaultUnit: "さい",
        onbin: { 1: "いっさい", 8: "はっさい", 0: "じゅっさい" },
        special: { 20: "はたち" },
      }),
  },
  {
    regex: /(\d+)(?:ヶ月|か月|カ月|ヵ月)/g,
    handler: (_, d) =>
      convertCounterWithNumber(d, "か月", {
        defaultUnit: "かげつ",
        onbin: { 1: "いっかげつ", 6: "ろっかげつ", 8: "はっかげつ", 0: "じゅっかげつ" },
        special: { 10: "じゅっかげつ" },
      }),
  },
];

const DICTIONARY_REPLACEMENTS = [
  [/GO!!\s*縁マップ/gi, "ごーえんまっぷ"],
  [/GO!!/gi, "ごー"],
  [/縁\s*musubi/gi, "えんむすび"],
  [/\bLINE\b/gi, "ライン"],
  [/\bWEB\b/gi, "ウェブ"],
  [/\bAI\b/gi, "エーアイ"],
  [/\bSNS\b/gi, "エスエヌエス"],
  [/\bURL\b/gi, "ユーアールエル"],
  [/\bQR\b/gi, "キューアール"],
  [/\bGPS\b/gi, "ジーピーエス"],
  [/\bPR\b/gi, "ピーアール"],
  [/\bLP\b/gi, "エルピー"],
  [/\bOK\b/gi, "オーケー"],
  [/お見積もり|お見積り/g, "おみつもり"],
  [/お問い合わせ|お問合せ/g, "おといあわせ"],
  [/狩野みるく/g, "かりのみるく"],
  [/那須乃つつじ/g, "なすのつつじ"],
  [/大俵ちか/g, "おおたわらちか"],
  [/那須塩原/g, "なすしおばら"],
  [/大田原/g, "おおたわら"],
  [/高福寺/g, "こうふくじ"],
  [/光丸山/g, "こうまるやま"],
  [/法輪寺/g, "ほうりんじ"],
  [/大吉/g, "だいきち"],
  [/中吉/g, "ちゅうきち"],
  [/小吉/g, "しょうきち"],
  [/末吉/g, "すえきち"],
];

export function normalizeForTts(input) {
  let text = String(input || "");

  // 1. URL・Markdown記号を削除
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1");
  text = text.replace(/https?:\/\/[^\s\])>」』]+/gi, "");
  text = text.replace(/www\.[^\s\])>」』]+/gi, "");
  text = text.replace(/[*_`~#>]+/g, "");
  text = text.replace(/^\s*[-+•・]\s+/gm, "");
  // 絵文字など読み上げ不要な装飾記号を整理
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");

  // 2. 全角英数字・一部記号の半角化
  text = text.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  text = text
    .replace(/．/g, ".")
    .replace(/，/g, ",")
    .replace(/[－−―]/g, "-")
    .replace(/：/g, ":")
    .replace(/％/g, "%")
    .replace(/〜/g, "から");

  // 3. 複数カンマ付き数値のカンマ一括除去（例: 1,000,000円 -> 1000000円）
  while (/(\d),(\d{3})/.test(text)) {
    text = text.replace(/(\d),(\d{3})/g, "$1$2");
  }

  // 4. 英略語・固有名詞・送り仮名省略語を辞書変換
  for (const [pattern, replacement] of DICTIONARY_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // 5. 郵便番号・電話番号を「1桁ずつ＋の区切り」で汎用変換
  text = text.replace(/〒?\s*(\d{3})-(\d{4})/g, (_, a, b) => `${digitsOneByOne(a)}の ${digitsOneByOne(b)}`);
  text = text.replace(/\b(0\d{1,4})-(\d{1,4})-(\d{3,4})\b/g, (_, a, b, c) =>
    `${digitsOneByOne(a)}の ${digitsOneByOne(b)}の ${digitsOneByOne(c)}`
  );
  text = text.replace(/\b0\d{9,10}\b/g, (m) => digitsOneByOne(m));

  // 6. 小数付き「万」「億」単位の変換（例: 82.5万円 -> はちじゅうにまん ごせん円, 1.1万円 -> いちまん いっせん円）
  text = text.replace(/(\d+)\.(\d+)万(円)?/g, (_, intPart, decPart, yen) => {
    const manVal = Number(intPart);
    const subVal = Math.round(Number(`0.${decPart}`) * 10000);
    const manStr = manVal > 0 ? `${integerToJa(manVal, { spaceBoundary: false })}まん` : "";
    const subStr = subVal > 0
      ? under10000ToJa(subVal, {
          forManSenBoundary: true,
          senPrefixIchi: manVal > 0 && subVal >= 1000 && subVal < 2000,
        })
      : "";
    const joined = [manStr, subStr].filter(Boolean).join(" ");
    return `${joined}${yen || ""}`;
  });
  text = text.replace(/(\d+)\.(\d+)億(円)?/g, (_, intPart, decPart, yen) => {
    const okuVal = Number(intPart);
    const manVal = Math.round(Number(`0.${decPart}`) * 10000);
    const okuStr = okuVal > 0 ? `${integerToJa(okuVal, { spaceBoundary: false })}おく` : "";
    const manStr = manVal > 0 ? `${integerToJa(manVal, { spaceBoundary: false })}まん` : "";
    const joined = [okuStr, manStr].filter(Boolean).join(" ");
    return `${joined}${yen || ""}`;
  });

  // 7. 時刻 (HH:MM)
  text = text.replace(/(\d{1,2}):(\d{2})/g, (_, h, m) => {
    const hStr = convertCounterWithNumber(h, "時", {
      defaultUnit: "じ",
      onbin: { 4: "よじ", 7: "しちじ", 9: "くじ" },
      special: { 14: "じゅうよじ", 17: "じゅうしちじ", 19: "じゅうくじ", 24: "にじゅうよじ" },
    });
    const mNum = Number(m);
    if (mNum === 0) return hStr;
    const mStr = convertCounterWithNumber(String(mNum), "分", {
      defaultUnit: "ふん",
      onbin: { 1: "いっぷん", 3: "さんぷん", 4: "よんぷん", 6: "ろっぷん", 8: "はっぷん", 0: "じゅっぷん" },
      special: { 10: "じゅっぷん", 20: "にじゅっぷん", 30: "さんじゅっぷん", 40: "よんじゅっぷん", 50: "ごじゅっぷん" },
    });
    return `${hStr}${mStr}`;
  });

  // 8. 助数詞変換
  for (const rule of COUNTER_RULES) {
    text = text.replace(rule.regex, rule.handler);
  }

  // 9. 距離・割合・ポイント・金額（万/億を漢字単位「まん円」「円」「年」で自然に読む）
  text = text.replace(/(\d+(?:\.\d+)?)\s*(?:km|ｋｍ)/gi, (_, n) => `${normalizeDecimalOrInt(n)}キロメートル`);
  text = text.replace(/(\d+(?:\.\d+)?)\s*(?:m|ｍ)/gi, (_, n) => `${normalizeDecimalOrInt(n)}メートル`);
  text = text.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, n) => `${normalizeDecimalOrInt(n)}パーセント`);
  text = text.replace(/(\d+(?:\.\d+)?)\s*(?:Pt|pt|P)\b/g, (_, n) => `${normalizeDecimalOrInt(n)}ポイント`);
  text = text.replace(/(\d+)万円/g, (_, n) => `${integerToJa(Number(n), { spaceBoundary: true })}まん円`);
  text = text.replace(/(\d+)億円/g, (_, n) => `${integerToJa(Number(n), { spaceBoundary: true })}おく円`);
  text = text.replace(/(\d+)円/g, (_, n) => `${integerToJa(Number(n), { spaceBoundary: true })}円`);
  text = text.replace(/(\d+)年/g, (_, n) => `${integerToJa(Number(n), { spaceBoundary: false })}年`);

  // 10. 残った小数・整数をすべて日本語読みへ変換（半角数字 0-9 をゼロにする）
  text = text.replace(/(\d+)\.(\d+)/g, (_, a, b) => `${integerToJa(Number(a), { spaceBoundary: false })}てん${digitsOneByOne(b)}`);
  text = text.replace(/\d+/g, (m) => integerToJa(Number(m), { spaceBoundary: true }));

  // 数字前後の不要な読点「、」でブツ切りになるのを防止し、空白を整形
  text = text.replace(/、+/g, "、").replace(/\s*、\s*/g, "、").replace(/[ \t]{2,}/g, " ").trim();
  return text;
}

function normalizeDecimalOrInt(numStr) {
  if (String(numStr).includes(".")) {
    const [a, b] = String(numStr).split(".");
    return `${integerToJa(Number(a), { spaceBoundary: false })}てん${digitsOneByOne(b)}`;
  }
  return integerToJa(Number(numStr), { spaceBoundary: true });
}

export function splitTextForTts(text, maxLen = 55) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return [];
  const rawSentences = (cleaned.match(/[^。！？\n]+[。！？\n]*/g) || [cleaned])
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= maxLen) {
      chunks.push(sentence);
      continue;
    }
    // 55文字超の長文は読点・スペースで分割
    let rest = sentence;
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf("、", maxLen);
      if (cut < 12) cut = rest.lastIndexOf(" ", maxLen);
      if (cut < 12) cut = maxLen;
      else cut += 1;
      chunks.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
  }
  return chunks;
}
