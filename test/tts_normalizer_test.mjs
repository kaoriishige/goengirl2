import assert from "node:assert/strict";
import test from "node:test";
import {
  CARTESIA_VOICE_PRESETS,
  normalizeForTts,
  resolveVoicePresetForCharacter,
  splitTextForTts,
} from "../member_service/tts_normalizer.mjs";

test("金額・小数万・カンマ付き数値の正規化（不要な読点なし・半角スペース境界・漢字単位維持）", () => {
  assert.equal(normalizeForTts("1,000,000円"), "ひゃくまん円");
  assert.equal(normalizeForTts("82.5万円"), "はちじゅうにまん ごせん円");
  assert.equal(normalizeForTts("1.1万円"), "いちまん いっせん円");
  assert.equal(normalizeForTts("１，０００，０００円"), "ひゃくまん円");
  assert.doesNotMatch(normalizeForTts("82.5万円"), /、/);
});

test("時刻・助数詞・年の正規化", () => {
  assert.equal(normalizeForTts("1分"), "いっぷん");
  assert.equal(normalizeForTts("3本"), "さんぼん");
  assert.equal(normalizeForTts("2026年"), "にせんにじゅうろく年");
  assert.equal(normalizeForTts("100P"), "ひゃくポイント");
});

test("電話番号・郵便番号は1桁ずつ＋の区切りで変換", () => {
  const tel = normalizeForTts("お電話は 0287-67-2000 まで");
  assert.equal(tel, "お電話は ぜろにはちななの ろくななの にぜろぜろぜろ まで");
  assert.doesNotMatch(tel, /[0-9]/);

  const zip = normalizeForTts("〒329-2712 栃木県那須塩原市");
  assert.match(zip, /さんにきゅうの になないちに/);
  assert.doesNotMatch(zip, /[0-9]/);
});

test("英略語・固有名詞・送り仮名省略語の変換と漢字熟語の維持", () => {
  const res = normalizeForTts("LINEとWEBのAI案内のお見積りは那須塩原市で無料です");
  assert.match(res, /ライン/);
  assert.match(res, /ウェブ/);
  assert.match(res, /エーアイ/);
  assert.match(res, /おみつもり/);
  assert.match(res, /案内/);
  assert.match(res, /無料/);
});

test("URL・Markdown記号削除と変換後テキストの半角数字ゼロ確認", () => {
  const input = "**[公式ページ](https://goengirl.com/store?id=123)** の #最新情報 1,234円・82.5万円・0287-67-2000・1分・2026年";
  const out = normalizeForTts(input);
  assert.doesNotMatch(out, /https?:/);
  assert.doesNotMatch(out, /[\*#\[\]\(\)]/);
  assert.doesNotMatch(out, /[0-9]/);
});

test("1文分割（最大55文字程度）と4種類の女性音声プリセット・キャラ別割当", () => {
  const longText = "今日はとても良い天気ですね。お気に入りの商店街を歩いて、美味しいスイーツと素敵なご縁を見つけにいきましょう！応援しています。";
  const chunks = splitTextForTts(longText, 55);
  assert.ok(chunks.length >= 2);
  for (const ch of chunks) {
    assert.ok(ch.length <= 55);
  }

  assert.equal(CARTESIA_VOICE_PRESETS.suzuka.id, "156fdc17-0578-45d7-b0f4-94ec18d3e07c");
  assert.equal(CARTESIA_VOICE_PRESETS.rin.id, "7be83d14-4707-43ad-9774-e24eb38320f0");
  assert.equal(CARTESIA_VOICE_PRESETS.misaki.id, "c433cb19-7a58-47fa-8f86-49414a49e908");
  assert.equal(CARTESIA_VOICE_PRESETS.hina.id, "7f822e9a-d00c-45fe-84e4-d59a3ac664d4");

  assert.equal(resolveVoicePresetForCharacter("狩野みるく").key, "suzuka");
  assert.equal(resolveVoicePresetForCharacter("那須乃つつじ").key, "hina");
  assert.equal(resolveVoicePresetForCharacter("大俵ちか").key, "misaki");
});
