# Panoptes

[English](README.md) | [Русский](README.ru.md) | [简体中文](README.zh-CN.md)

> Panoptes は、Elie Habib による [World Monitor](https://github.com/koala73/worldmonitor) を基にした、招待制の非公開デプロイです。
> Based on World Monitor (AGPL-3.0)。すべての変更を含む Panoptes のソースコードは
> [github.com/Eneja/panoptes](https://github.com/Eneja/panoptes) で同じライセンスのもと公開されています。
> Panoptes は World Monitor と提携しておらず、その承認も受けていません。

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

Panoptes はリアルタイムのグローバルインテリジェンスダッシュボードです。ニュース、地政学、軍事活動、市場、気候、サイバー脅威、海上交通、航空の情報を 1 つのライブマップにまとめます。国家不安定指数は、Tier-1 の 31 か国について CII v14 のスコアを提供します。

## アクセス

[app.panoptes.space](https://app.panoptes.space) のホスト版は非公開で、招待制です。アクセス権のない訪問者は[アクセスページ](https://app.panoptes.space/access)に移動します。

- 招待されたアカウントは招待を通じてサインインし、アカウントアクセスコードを引き換えます。アカウントアクセスコードにより、アラート、ダイジェスト、保存済みダッシュボードを含むすべての機能が使えます。
- ゲストキーを使うと、アカウントなしで 1 つのブラウザ内の Pro パネルと AI が使えます。
- スーパー管理者が管理ページでアクセスコードとゲストキーを発行し、取り消します。

Panoptes には有料プランも決済もありません。

## デスクトップアプリ

macOS、Windows、Linux 向けの Panoptes デスクトップアプリは、[Eneja/panoptes の GitHub リリース](https://github.com/Eneja/panoptes/releases/latest)で公開されます。

- [Windows (.exe)](https://app.panoptes.space/api/download?platform=windows-exe)
- [macOS（Apple Silicon）](https://app.panoptes.space/api/download?platform=macos-arm64)
- [macOS（Intel）](https://app.panoptes.space/api/download?platform=macos-x64)
- [Linux (.AppImage)](https://app.panoptes.space/api/download?platform=linux-appimage)

## ローカル開発

Node.js 24 が必要です。

```bash
git clone https://github.com/Eneja/panoptes.git
cd panoptes
npm install
npm run dev
```

Docker でスタック全体をセルフホストする場合：

```bash
curl -fsSL https://app.panoptes.space/install.sh | bash
```

MCP サーバー: `https://panoptes.space/mcp`

## ライセンス

ソースコードは **AGPL-3.0-only** でライセンスされています。[LICENSE](LICENSE) を参照してください。

Copyright (C) 2026 Elie Habib. All rights reserved.
