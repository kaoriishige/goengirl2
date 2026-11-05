# 那須塩原市・大田原市・那須町 一般施設データ

施設位置・名称は OpenFreeMap が配信する OpenStreetMap 由来のベクトルタイルから抽出。取得日は landmarks.geojson の metadata.retrievedAt を参照。ODbL 1.0: https://www.openstreetmap.org/copyright 。データの再配布・利用時にも同ライセンスと帰属表示を維持すること。

区域参考データ: Geoshape / CODH https://geoshape.ex.nii.ac.jp/city/ （国土数値情報に基づく）。各区域の取得元は municipalities.geojson の properties.source。現行の厳密な行政境界の保証ではない。

一般施設は公開案内のための独立した静的データ。紹介先台帳、提携店舗、ポイント・チェックイン対象には登録しない。施設の網羅性、営業・開館状況は保証せず、公式案内で確認する。イラストは施設の種類を示し、建物の実際の外観を再現しない。更新: npm install --prefix map_service/tools --ignore-scripts 後 node scripts/refresh_goen_landmarks.mjs 。再取得時は scratch/map-sources のキャッシュ利用方針を確認し、新旧件数・位置を比較する。
