# 那須塩原市・大田原市・那須町 一般施設データ

施設位置・名称は OpenFreeMap が配信する OpenStreetMap 由来のベクトルタイルから抽出。取得日は landmarks.geojson の metadata.retrievedAt を参照。ODbL 1.0: https://www.openstreetmap.org/copyright 。データの再配布・利用時にも同ライセンスと帰属表示を維持すること。

区域参考データ: Geoshape / CODH https://geoshape.ex.nii.ac.jp/city/ （国土数値情報に基づく）。各区域の取得元は municipalities.geojson の properties.source。現行の厳密な行政境界の保証ではない。

一般施設は公開案内のための独立した静的データ。紹介先台帳、提携店舗、ポイント・チェックイン対象には登録しない。施設の網羅性、営業・開館状況は保証せず、公式案内で確認する。イラストは施設の種類を示し、建物の実際の外観を再現しない。更新: npm install --prefix map_service/tools --ignore-scripts 後 node scripts/refresh_goen_landmarks.mjs 。再取得時は scratch/map-sources のキャッシュ利用方針を確認し、新旧件数・位置を比較する。

市町村選択の一覧: 国土地理院 地理院地図 https://maps.gsi.go.jp/js/muni.js (2026-11-06取得)。住所検索: https://msearch.gsi.go.jp/address-search/AddressSearch 。検索ボタンまたは市町村選択時のみ入力文字列を送信する。候補は住所代表位置であり、正確な建物入口を保証しない。建物の立体高さは配信データを利用し、欠落・ゼロの場合は表示用の4〜6mを用いる。全建物の実測高・外観の再現ではない。


## 公式公共施設の補完（2026-11-07）

`public-facilities.geojson` は3市町共同の [OpenData 那須](https://opendata-nasu.opendatastack.jp/) のGeoJSON全108分類を照合した補完データ。バス停・民間加盟店・宿泊施設などを除き、対象1,407行を読み込み、補助設備一覧の民間施設等64行を除外。現行公式ページによる補正と重複整理後1,076施設（那須塩原市308、大田原市702、那須町66）。従来のOSMデータと併せた実表示対象は1,480件。

市役所・支所、公民館・文化施設、図書館、学校・子育て施設、公園・スポーツ施設、保健・福祉施設、警察・消防、生活・環境施設、観光施設などを収録。自治体掲載は公有・提携・チェックイン対象・災害時利用可能を意味しない。文化財や民間の医療施設等も一般施設として含む。避難所一覧は位置の補完に使用し、避難先案内としては提供しない。

各施設に名称、座標、市町、出典URLを保存。詳細な分類・取得日・元行数・対象外理由は `public-facilities-sources.json`、現行施設ページによる補正は `public-facility-overrides.json`。ライセンスは共同カタログのCC BY、元のOSM位置を使う補完はODbLを維持。施設ページの写真・本文・Google Mapsの地図画像やAPIは取得・再配布しない。

照合した現行資料：

- [那須塩原市の施設案内・施設予約](https://www.city.nasushiobara.tochigi.jp/shisetsuannai_shisetsuyoyaku/index.html) の分類ページ・施設ページ（取得できた144ページ）
- [くるる](https://www.city.nasushiobara.tochigi.jp/shisetsuannai_shisetsuyoyaku/sangyoshisetsu/12265.html)：正式名と通称、共同カタログ「赤ちゃんの駅」の施設座標を照合
- [那須塩原市の図書館一覧](https://www.city.nasushiobara.tochigi.jp/soshikikarasagasu/shogaigakushuka_nasushiobaralibrary/15309.html)：みるるの現位置を市公式のマーカー付き地図リンクで確認し、旧黒磯図書館位置を非表示
- [大田原市内主要施設一覧](https://www.city.ohtawara.tochigi.jp/docs/2013082774873/)（249行。投票区・民間宿泊施設・同一施設の重複も含む）と共同カタログを照合。黒羽体育館の位置を現行公式施設ページから補完
- [那須町の施設紹介](https://www.town.nasu.lg.jp/0227/genre2-1-001.html) 全3ページ・28項目。役場・支所・文化センター・図書館・公園等を補完。[那須いこいの家](https://www.town.nasu.lg.jp/0227/info-0000000581-1.html) は2024年廃止の公式告知に従い非表示

### 更新と検証

```
node scripts/refresh_public_facilities.mjs
node --test test/public_facilities_test.mjs
node test/goen_map_browser_test.mjs
```

カタログ取得に失敗した場合は公開データを書き換えない。取得済みローカル原典での再生成は `--cached`。現行ページ由来の補正は出典と位置を再確認して `public-facility-overrides.json` を更新する。

### 網羅範囲の限界・確認残件

共同カタログの対象位置データは全件処理したが、現存する全施設・全部局の完全な台帳ではない。自治体の元データには古い名称・更新遅れもある。大田原市の高年齢者職業相談室・学校給食センター等は現行一覧に名称がある一方、確認できた位置データとの照合が未完了。町の施設紹介一覧にも学校・保育園の総覧や貸館申請案内を含むため、記事数と施設数は一致しない。位置未確認の施設を推測の座標で追加しない。閉鎖・移転を含む現地確認や自治体台帳との最終照合は別途必要。


## 公共施設以外の名称補完（2026-11-07）

`notable-facilities.geojson` に那須ミッドシティホテルを収録。名称・住所は [ホテル公式アクセス](https://www.nasu-midcity.com/access)、座標 `[140.0177304, 36.93320696]` は [那須塩原市観光局の公式掲載](https://nasushiobara-kanko.jp/accommodations/1666/) の経路案内リンクで確認。ホテルは公共施設ではなく一般の宿泊施設。掲載は提携・チェックイン権限を付与せず、紹介先台帳も変更しない。日本語・英語名で検索できる。全一般施設の実表示対象は1,481件。

元ベクトルタイルが複数棟を1つのMultiPolygonにまとめているため、表示範囲の建物を棟ごとのPolygonに分割し、実際の形状から色を固定して8色で描画する。元の高さを維持し、欠落時の表示用高さの扱いも維持する。表示範囲ごとに最大5,000棟。道路・建物形状・位置・既存の高さの扱いを変更しない。建物色はイラスト表現であり、実際の外壁色や施設区分を示すものではない。
