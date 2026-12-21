# Panoptes

[English](README.md) | [日本語](README.ja-JP.md) | [Русский](README.ru.md)

> Panoptes 是一个私有、仅限邀请的部署，基于 Elie Habib 的 [World Monitor](https://github.com/koala73/worldmonitor)。
> Based on World Monitor (AGPL-3.0)。Panoptes 的源代码（包括所有修改）发布在
> [github.com/Eneja/panoptes](https://github.com/Eneja/panoptes)，采用相同许可证。
> Panoptes 与 World Monitor 没有关联，也未获得其认可。

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

Panoptes 是一个实时全球情报仪表盘，在一张实时地图上汇集新闻、地缘政治、军事活动、市场、气候、网络威胁、海运和航空信息。国家不稳定指数为 31 个一级国家提供 CII v14 评分。

## 访问

[app.panoptes.space](https://app.panoptes.space) 上的托管应用是私有的，仅限受邀用户。没有访问权限的访客会被转到[访问页面](https://app.panoptes.space/access)。

- 受邀账户通过邀请登录，并兑换账户访问码。账户访问码可解锁全部功能，包括提醒、摘要和已保存的仪表盘。
- 访客密钥可在一个浏览器中解锁 Pro 面板和 AI，无需账户。
- 超级管理员在管理页面签发和撤销访问码与访客密钥。

Panoptes 没有付费方案，也没有结账流程。

## 桌面应用

适用于 macOS、Windows 和 Linux 的 Panoptes 桌面应用发布在 [Eneja/panoptes 的 GitHub 发布页](https://github.com/Eneja/panoptes/releases/latest)。

- [Windows (.exe)](https://app.panoptes.space/api/download?platform=windows-exe)
- [macOS，Apple Silicon](https://app.panoptes.space/api/download?platform=macos-arm64)
- [macOS，Intel](https://app.panoptes.space/api/download?platform=macos-x64)
- [Linux (.AppImage)](https://app.panoptes.space/api/download?platform=linux-appimage)

## 本地开发

需要 Node.js 24。

```bash
git clone https://github.com/Eneja/panoptes.git
cd panoptes
npm install
npm run dev
```

使用 Docker 自行托管完整服务：

```bash
curl -fsSL https://app.panoptes.space/install.sh | bash
```

MCP 服务器地址：`https://panoptes.space/mcp`。

## 许可证

源代码采用 **AGPL-3.0-only** 许可证。详见 [LICENSE](LICENSE)。

Copyright (C) 2026 Elie Habib. All rights reserved.
