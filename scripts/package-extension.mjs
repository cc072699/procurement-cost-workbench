import './build-quote-engine.mjs';
import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
const appUrl = process.argv[2];
if (!appUrl || new URL(appUrl).protocol !== 'https:') throw new Error('请提供已部署妙搭应用的 HTTPS 地址');
const manifest = JSON.parse(await readFile(resolve('extension', 'manifest.json'), 'utf8'));
const deliveryRoot = resolve('..', '交付包', '客户版-汇黎服饰WhatsApp飞书业务助手');
const output = resolve(deliveryRoot, `浏览器扩展-v${manifest.version}`);
if (!output.startsWith(`${deliveryRoot}${sep}`)) throw new Error('扩展输出目录越界');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
await writeFile(resolve(output, 'config.js'), `globalThis.WA_FEISHU_CONFIG = ${JSON.stringify({ appUrl })};\n`);
const files = new Set([
  manifest.background.service_worker, manifest.action.default_popup,
  'popup.css', 'popup.js',
  ...manifest.content_scripts.flatMap(script => script.js),
]);
for (const file of files) await copyFile(resolve('extension', file), resolve(output, file));
await writeFile(resolve(output, '使用说明.txt'), `${manifest.name} v${manifest.version}

首次安装
1. Edge 打开 edge://extensions/，Chrome 打开 chrome://extensions/。
2. 开启开发者模式，选择“加载已解压的扩展程序”，选中本文件所在文件夹。
3. 打开 WhatsApp 网页版并登录：https://web.whatsapp.com/
4. 打开妙搭管理后台并登录飞书：${appUrl}
5. 刷新上述页面，在 WhatsApp 中选择客户，点击扩展中的“打开 WhatsApp 侧栏”。
6. 在妙搭顶部打开“聊天档案”，点击“归档已有聊天”建立联系人档案。

日常使用
- 自动同步当前打开会话已加载的文本；在侧栏查看分析和回复草稿。
- 聊天档案按联系人保存已加载的文本和媒体占位标记，重复归档不会重复入库。
- 可按联系人搜索、按日期筛选，并导出 CSV 或 JSONL 备份。
- 检查回复后填入聊天框，手动发送。
- 需要检查新消息时点击“立即同步”。关闭“自动同步当前会话”可暂停采集。
- WhatsApp 与妙搭后台均需保持页面打开。
- 未加载到浏览器的更早历史不会自动出现；图片、语音和文件原件不会下载，只保留类型占位。

更新与迁移
- 扩展更新后，在扩展管理页点击“重新加载”，并刷新 WhatsApp 和妙搭后台。
- 迁移到客户飞书后，在弹窗“连接与归档设置”中填写客户应用地址，保存并登录。
`);
process.stdout.write(`扩展 v${manifest.version} 已生成：${output}\n`);
process.stdout.write(`压缩包目标目录：${deliveryRoot}\n`);
