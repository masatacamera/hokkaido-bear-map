# ヒグマ接近ナビ 北海道（PWAプロトタイプ）

北海道のヒグマ出没・目撃・痕跡・被害情報を過去5年分マップ表示し、出没ポイントに接近した際に **「ここは出没ポイントの近くです」** と **女性音声** でアナウンスするモバイル対応Webアプリ（PWA）です。

## 主な機能
- **過去5年マップ表示**（Leaflet + OpenStreetMap + マーカークラスタリング + ヒートマップ切替）
- **接近検知 & 女性音声アナウンス**
  - GPS（`Geolocation API`）で現在地を監視し、指定半径（200m / 500m / 1km / 2km）内に入ると自動で **「ここは出没ポイントの近くです」** と日本語女性ボイスでアナウンス
  - 警告バナー表示・バイブレーション・クールダウン制御に対応
  - 任意の録音音声／TTS音声ファイル（MP3/WAV）をアップロードして最優先再生することも可能
- **絞り込みフィルタ**: 期間（24時間 / 1週間 / 1か月 / 1年 / 過去5年）、エリア、種別（目撃・痕跡・被害）、年別スライダー
- **目撃情報の即時投稿**: 現在地またはマップ中心へ新規登録（ローカル永続化）
- **接近デモモード**: 「接近デモ」ボタンまたは「マップタップで移動」ONで、屋内からでも音声アナウンスを即テスト可能

## ローカル起動方法
```powershell
cd C:\Users\秋山将貴\.gemini\antigravity\scratch\hokkaido-bear-map
npx --yes serve .
```
または Python がある場合:
```powershell
python -m http.server 8080
```
ブラウザで `http://localhost:8080` を開いてください。

## リアルタイムデータ収集スクリプト（札幌市オープンデータ）
`scripts/collect-hokkaido-bears.mjs` を実行すると、札幌市オープンデータ（CKAN API）からヒグマ出没情報CSVを取得・正規化・重複排除して `data/collected-bears.json` に保存します。

```powershell
node scripts/collect-hokkaido-bears.mjs
```
アプリは起動時・更新ボタン押下時に `data/collected-bears.json` を自動的に読み込み、初期データおよびユーザー投稿とマージして表示します。

## 今後の実運用拡張ポイント
- バックエンド（Cloudflare Workers + Cron Triggers + D1 / Firebase Firestore）へ収集スクリプトを移行し、他自治体・ニュースRSS・ひぐまっぷ公開情報を定期収集
- ジオコーディングによる住所→緯度経度変換
- ネイティブアプリ化（React Native / Expo 等）によるバックグラウンドGPS監視・ローカル通知・プッシュ通知対応
