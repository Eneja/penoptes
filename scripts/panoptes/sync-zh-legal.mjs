#!/usr/bin/env node
// Rebuilds docs/zh/{terms,eula,privacy,dpa}.mdx from the English documents.
// The Chinese translation is not maintained: each page carries the governing
// English text under a short Chinese notice. Re-run after any legal edit.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const PAGES = {
  terms: ['Panoptes 服务条款与可接受使用政策', 'Panoptes 服务条款（英文原文具有约束力）：私密邀请制访问、可接受使用、情报数据免责声明、API 与 MCP 使用、责任限制及尼日利亚管辖法律。'],
  eula: ['Panoptes 最终用户许可协议', 'Panoptes 最终用户许可协议（英文原文具有约束力）：您的访问权限在仪表盘、桌面应用、API、MCP 服务器、SDK、嵌入和提醒中允许的用途。'],
  privacy: ['Panoptes 隐私政策与数据处理', 'Panoptes 隐私政策（英文原文具有约束力）：我们收集哪些信息、处理数据的服务提供商、AI 查询处理、Cookie、保留期限以及您的权利。'],
  dpa: ['Panoptes 数据处理附录', 'Panoptes 数据处理附录（英文原文具有约束力）：在您通过本服务处理个人数据时自动适用，无需签署。'],
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

for (const [name, [title, description]] of Object.entries(PAGES)) {
  const source = readFileSync(join(ROOT, 'docs', `${name}.mdx`), 'utf8');
  let body = source.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/\{\/\*[\s\S]*?\*\/\}\n\n/, '');
  const dated = body.match(/^_Last updated: (\d{1,2}) ([A-Z][a-z]+) (\d{4})_$/m);
  if (!dated) throw new Error(`docs/${name}.mdx has no "_Last updated:" line`);
  const [line, day, month, year] = dated;
  body = body.replace(line, '').replace(/^\n+/, '');
  body = body.replace(/\]\(\/(terms|eula|privacy|dpa|license)(#[^)]*)?\)/g, (_m, page, hash = '') => `](/zh/${page}${hash})`);

  writeFileSync(join(ROOT, 'docs', 'zh', `${name}.mdx`), `---
title: "${title}"
description: "${description}"
---

{/* REVIEW — The Chinese translation is no longer maintained; this page carries the governing English text under a Chinese notice. Regenerate with scripts/panoptes/sync-zh-legal.mjs. */}

_最后更新：${year} 年 ${MONTHS.indexOf(month) + 1} 月 ${Number(day)} 日_

<Note>
本页面的中文翻译已停止维护。以下为英文原文，具有约束力。如有疑问，请联系 [legal@panoptes.space](mailto:legal@panoptes.space)。
</Note>

${body}`);
}
console.log('Synced docs/zh legal pages from English.');
