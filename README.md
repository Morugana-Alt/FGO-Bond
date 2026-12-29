# 羁绊助手 · FGO 国服

适用于《Fate/Grand Order》中国大陆服务器的 Windows 和 Android 配队工具。可为现有队伍优化礼装，也可以指定主刷从者，结合持有情况、站位和 COST 上限推荐队友。导入结算截图即可估算升绊场次和苹果用量。

**[下载 Android v1.0.4 APK](https://github.com/Morugana-Alt/FGO-Bond/releases/download/v1.0.4-android/FGO-Bond-1.0.4-Android.apk)** · **[下载 Windows v1.0.0 x64 安装包](https://github.com/Morugana-Alt/FGO-Bond/releases/download/v1.0.0/FGO-Bond-Setup-1.0.0-x64.exe)** · [所有版本](https://github.com/Morugana-Alt/FGO-Bond/releases)

## 双端演示

https://github.com/user-attachments/assets/a86e0a1f-18a4-45cc-9ae7-a08420ad72cf

[下载 1080p 原片](https://github.com/Morugana-Alt/FGO-Bond/releases/download/v1.0.4-android/FGO-Bond-Windows-Android-16x9-1080p30.mp4)

## 功能

| 使用场景 | 操作 |
| --- | --- |
| 保留周回队 | 在「固定队伍」里锁定必带礼装，再点「优化礼装」 |
| 集中刷一名从者 | 在「自动组队」里指定主刷从者，选择单人优先、全队优先或兼顾收益 |
| 估算还要打多久 | 在「羁绊计算」里点「识别结算图」或在电脑上按 Ctrl+V，核对单场收益和 NEXT |
| 管理持有情况 | 按职阶和星级组合筛选，也可从自己的游戏数据导入 |

这是非官方玩家工具。推荐结果只计算羁绊收益，通关能力、活动限制和实际可选的助战需要自行核对。

## Android 版

安装已签名的 APK，适用于 Android 8.0 及以上的 arm64-v8a 手机和 x86_64 模拟器。请保持 Android 系统 WebView 为近期版本。首次查看卡面和职阶图标需联网，已缓存的图片、配队计算和截图识别可离线使用。

- 在「配队优化」中点「识别编队」选择横屏原图。点「换位」后依次选两名队员，礼装、冠位与锁定状态随队员交换。手机竖屏时，点「设置」调整副本、基础羁绊、COST 和优化目标，点底部按钮优化，点顶部方案切换预览。
- 在「羁绊计算」里选择结算截图，场次和苹果预算自动更新。手机竖屏时，点单场实得或 NEXT 校对数值，点场次切换预算对象。未勾选「截图已用茶壶」时，场次和预算均按图中实得计算。
- 从「我的从者」或「我的礼装」选择自己的 topLogin 文件，核对后再导入。可将有卡池记录的数据另存为 Chaldea 统计 JSON。雷电和 Reqable 自动读取仅用于 Windows。
- 两端各自保存进度。覆盖安装请使用同一签名，卸载 Android 版会移除应用内的存档和缓存。

### 构建 Android APK

使用 JDK 17、Gradle 8.11.1、Android SDK Platform 35、Build Tools 35.0.0、Python 3.14 和 Node.js 22.12+。将 `JAVA_HOME` 和 `ANDROID_HOME` 指向 JDK 和 SDK。首次构建会通过 npx 获取固定版本的 esbuild，用于将配队计算线程打包到 WebView 内。Python 依赖由 [Chaquopy](https://github.com/chaquo/chaquopy) 构建，OpenCV 的 Android 包来自 [Flet 软件源](https://pypi.flet.dev/opencv-python-headless/)。

在项目根目录运行以下 PowerShell 命令。已有完整识别索引时可跳过第三行。

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B build\index.py
$env:BOND_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
gradle -p android :app:assembleDebug
```

调试包生成在 `android/app/build/outputs/apk/debug/app-debug.apk`。用 `:app:assembleRelease :app:lintRelease` 构建和检查未签名发布包，再用 Android SDK 的 apksigner 签名。请勿提交密钥和密码文件。

## Windows 安装

适用于 Windows 10 / 11 x64。双击安装包，选择当前用户可写的独立目录，安装后从开始菜单打开「羁绊助手」。已包含 Python 和截图识别索引，无需手动安装依赖或构建图库。桌面窗口使用系统的 .NET Framework 4.8 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

首次查看卡图和职阶图标时会联网获取并缓存。离线仍可配队和识别截图，未缓存的图片需联网后重新打开页面才能显示。模拟器导入所需的 ADB 和 mitmdump 需另行准备。

更新前请退出助手。安装到原目录会保留存档。卸载可使用 Windows「已安装的应用」或程序目录下的 `Uninstall.exe`，`data` 目录将保留。

## 从源码运行 Windows 版

在 Windows x64 上安装 64 位 Python，建议使用 Python 3.12 或更新版本。桌面窗口需要 .NET Framework 4.8 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。下载源码后，在项目根目录用 PowerShell 执行以下命令。

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B build\index.py
.\.venv\Scripts\python.exe -B build\window.py
.\.venv\Scripts\python.exe -B server.py
```

首次构建需要联网。仓库不附带游戏卡图、运行环境、个人存档或已编译的程序。

- `build/index.py` 按随附的国服图鉴清单获取缩略图与职阶图标，在本机生成头像、礼装及队伍识别索引。首次需要获取约 3,900 个文件，中途断网后重新执行即可复用缓存。
- `build/window.py` 下载并校验固定版本的 WebView2 SDK，然后调用 Windows 自带的 .NET Framework 编译器。跳过此步时，程序会尝试在 Chrome 或 Edge 中打开。
- 完成后也可以双击 **启动羁绊助手.cmd**。日常配队和截图计算可离线使用。更新国服图鉴时需要联网。

如需自己构建安装包，先完成索引和窗口构建，再将 [NSIS 3.13](https://nsis.sourceforge.io/Download) 的 `Bin` 目录加入 PATH，运行 `.\.venv\Scripts\python.exe -B build\installer.py`。脚本会下载并校验嵌入式 Python、NumPy 和 OpenCV，生成的安装程序位于项目根目录。

## 使用说明

### 配队与礼装

首次启动展示示例队。请先在「我的从者」「我的礼装」中核对持有情况和满破数量。默认按图鉴中的从者均可用、每种常驻礼装各有一张满破估算。未持有项目显示为黑白。

职阶和星级都可以多选，同一组取并集，两组取交集。再次点击已选项可取消，点「全部」清除筛选。普通副本可在各栏位独立点亮冠位皇冠，冠位戴冠战按所选职阶筛选。冠位奖励位免 COST，与普通礼装位共用库存。

固定队伍会保留从者与站位。自动组队会保留锁定项，最多提供五种候选方案。助战不占己方礼装和 COST。点击单场收益查看加成明细，确认后再点「采用此方案」。

### 截图与预算

在「羁绊计算」中拖入、粘贴或选择横屏结算原图，等动画结束后截图。识别结果可手动修改。遇到遮挡、升级提示或 MAX 时，请先检查人数和数值。

未使用茶壶时，剩余场次等于 NEXT 除以单场实得后向上取整。例如每场 9,834 点，剩余 14,000 点，需要 2 场。勾选「截图已用茶壶」后，剩余茶壶用完才按半数收益估算。取消勾选会忽略已填写的后续茶壶数。

按实际情况填写每场 AP、体力上限、当前 AP 和可自回分钟。每种苹果的用量按单独使用该种苹果计算，四个数字无需相加。

### 可选的账号导入

可以仅使用手动维护和截图功能。需要同步持有情况时，在「我的从者」或「我的礼装」里打开「导入账号」，选择自己的完整导出文件。先核对数据时间、人数和礼装库存，再勾选需要覆盖的项目。导入前的存档会备份到 `data/profile.before-import.json`，只保留最近一次备份。

仓库保留了本地 Reqable 记录和自用模拟器的可选导入模块。模拟器集成依赖 PATH 中的 ADB 和另行准备的 `tools/mitmdump.exe`，不影响其他功能。调试证书会扩大模拟器的信任范围，勿在日常设备上使用或分享私钥。若连接异常，请停止导入并恢复原网络设置。已有的本机导出也可用于 [Chaldea 抽卡统计](https://docs.chaldea.center/zh/guide/import_https/gacha_stat)，统计文件不能替代完整账号备份。

### 数据与隐私

Windows 存档在 `data/profile.json`，迁移前先关闭窗口并备份该文件。国服资料更新失败时保留上次可用版本。

**请勿把登录响应、个人截图、调试证书、抓包记录或整个运行目录提交到仓库或 Issue。** 提交问题时可使用模拟数据，并说明软件版本与复现步骤。源码仓库的 `.gitignore` 已排除常见的本机数据目录。

## 测试

使用 Node.js 22.12+ 和上面的 Python 环境。前三项分别验证配队与预算、账号解析、模拟导入与异常清理，无需登录游戏或连接模拟器。

```powershell
node tests/engine.mjs
node tests/account.mjs
.\.venv\Scripts\python.exe -B tests\capture.py
```

构建索引后，可用自己的 1920×1080 结算截图测试不同分辨率与 JPEG 压缩下的识别一致性。请将文件放在本机 `tmp` 目录。

```powershell
.\.venv\Scripts\python.exe -B tests\recognition.py .\tmp\result.png
```

构建 Android 版后可测试 APK 资源、存档和导入备份。末尾可选填结算截图路径以测试识别接口。

```powershell
.\.venv\Scripts\python.exe -B tests\android.py android\app\build\outputs\apk\debug\app-debug.apk .\tmp\result.png
```

`tests/update.py` 是离线更新测试，另需与仓库快照匹配的 Atlas CN 原始导出。将 `basic_servant.json`、`nice_servant.json`、`nice_equip.json`、`nice_event.json` 分别存为 `tmp/basic.json`、`tmp/svt.json`、`tmp/ce.json`、`tmp/evt.json` 后运行。日常更新使用程序内的「更新数据」。

## 许可与来源

本项目代码按 [GNU AGPL v3.0 或更新版本](LICENSE)（`AGPL-3.0-or-later`）发布，使用和再发布时请保留相应版权与许可声明。

- 上游为 [zaweze/fgo-tools 1.2.0](https://github.com/zaweze/fgo-tools/tree/2619d7756567bcd4197f2775f52bb7fe25678a6b)，Copyright (C) 2026 zaweze。`web/core/` 保留上游计分、特性、职阶及互斥规则，`build/forms.mjs` 和 `web/account.js` 分别改编自上游的战斗形态与账号解析逻辑。
- 本项目于 2026-12-28 整理发布版，重做了桌面界面、队伍和礼装搜索、本地服务、截图识别与预算计算。源码版将游戏图片和索引改为本地构建。
- 国服图鉴和资源清单整理自 [Atlas Academy CN](https://api.atlasacademy.io/export/CN/)，感谢 [Atlas Academy](https://atlasacademy.io/about-us/) 提供数据，相关数据库依其声明适用 [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/)。职阶图标来源为 [Mooncell](https://fgo.wiki/w/游戏数据基础)。
- 游戏名称、角色、图像等第三方内容归各自权利人所有，代码许可不授予这些内容的使用权。Python、NumPy、OpenCV、WebView2 SDK 及 [mitmproxy](https://mitmproxy.org/) 等依赖各自适用其许可。
