# Panoptes

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [**Русский**](README.ru.md)

> Panoptes — закрытое развёртывание с доступом только по приглашению, основанное на
> [World Monitor](https://github.com/koala73/worldmonitor) автора Elie Habib.
> Based on World Monitor (AGPL-3.0). Исходный код Panoptes со всеми изменениями доступен в
> [github.com/Eneja/panoptes](https://github.com/Eneja/panoptes) под той же лицензией.
> Panoptes не связан с World Monitor и не поддерживается им.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

Panoptes — панель глобальной разведки в реальном времени. Она объединяет на одной живой карте новости, геополитику, военную активность, рынки, климат, киберугрозы, морской трафик и авиацию. Индекс нестабильности стран использует оценки CII v14 для 31 страны первого уровня.

## Доступ

Размещённое приложение на [app.panoptes.space](https://app.panoptes.space) закрыто и доступно только по приглашению. Посетители без доступа перенаправляются на [страницу доступа](https://app.panoptes.space/access).

- Приглашённые пользователи входят по приглашению и активируют код доступа к учётной записи. Такой код открывает все функции, включая оповещения, сводки и сохранённые панели.
- Гостевой ключ открывает панели Pro и AI в одном браузере без учётной записи.
- Суперадминистратор выдаёт и отзывает коды доступа и гостевые ключи на странице администрирования.

В Panoptes нет платных тарифов и оплаты.

## Настольные приложения

Настольные приложения Panoptes для macOS, Windows и Linux публикуются в [релизах GitHub репозитория Eneja/panoptes](https://github.com/Eneja/panoptes/releases/latest).

- [Windows (.exe)](https://app.panoptes.space/api/download?platform=windows-exe)
- [macOS, Apple Silicon](https://app.panoptes.space/api/download?platform=macos-arm64)
- [macOS, Intel](https://app.panoptes.space/api/download?platform=macos-x64)
- [Linux (.AppImage)](https://app.panoptes.space/api/download?platform=linux-appimage)

## Локальная разработка

Требуется Node.js 24.

```bash
git clone https://github.com/Eneja/panoptes.git
cd panoptes
npm install
npm run dev
```

Самостоятельное размещение всего стека с помощью Docker:

```bash
curl -fsSL https://app.panoptes.space/install.sh | bash
```

Сервер MCP: `https://panoptes.space/mcp`.

## Лицензия

Исходный код распространяется по лицензии **AGPL-3.0-only**. См. [LICENSE](LICENSE).

Copyright (C) 2026 Elie Habib. All rights reserved.
