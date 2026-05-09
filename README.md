# voxclone

基于 **VoxCPM2** 的音频克隆配音 CLI 工具。输入字幕文件和可选的参考音频，批量输出配音音频。

## 功能

- **批量配音**：根据字幕文件（.srt）逐条生成配音
- **语音克隆**：提供参考音频片段，克隆原声音色
- **Voice Design**：不提供参考音频，通过文本描述生成全新音色
- **VoxCPM2 全参数支持**：推理步数、引导强度、语速均可调节
- **Node.js CLI + Python 后端**：前端负责流程编排，后端负责 GPU 推理
- **内置验证**：一键验证字幕与音频片段的匹配完整性
- **uv 虚拟环境支持**：一键配置 Python 依赖环境

## 快速开始

### 1. 安装

```bash
# 全局安装（需要 Node.js >= 18）
npm install -g voxclone
```

### 2. Python 环境配置（使用 uv）

本项目 Python 后端依赖 `voxcpm` 库。推荐使用 [uv](https://github.com/astral-sh/uv) 管理虚拟环境：

```bash
# 进入项目目录
cd voxclone

# 使用 uv 创建虚拟环境并安装依赖
uv venv .venv
uv pip install -r requirements.txt
```

或手动安装：

```bash
uv pip install voxcpm soundfile
```

**首次运行说明**：VoxCPM2 模型首次加载时会从 HuggingFace 下载约 **4.4GB** 的模型文件，请确保网络畅通和磁盘空间充足。模型会自动缓存到本地，后续运行无需重复下载。

### 3. 使用

#### 模式 1: 语音克隆（提供参考音频）

```bash
# 执行配音
voxclone dub -s test/test2_en.srt -a test/output -o output_dubbed
```

#### 模式 2: Voice Design（纯文本合成）

```bash
# 不提供参考音频，使用 --voice-style 描述音色
voxclone dub -s test/test2_en.srt -o output_dubbed --voice-style "warm female voice"
```

#### 验证输入文件

```bash
voxclone verify -s test/test2_en.srt -a test/output
```

## 命令参数

### `voxclone dub` — 执行配音

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `-s, --subtitles` | **必填** | 字幕文件路径 (.srt) |
| `-a, --audio-dir` | 可选 | 参考音频片段目录（不提供则使用 Voice Design 模式） |
| `--voice-style` | `''` | Voice Design 音色描述（如 `"warm female voice"`，不与 `-a` 同时使用） |
| `-o, --output` | `output_dubbed` | 输出目录 |
| `--model` | `openbmb/VoxCPM2` | VoxCPM2 模型 ID |
| `--device` | `cuda` | 计算设备 (`cuda`/`cpu`) |
| `--steps` | `10` | 推理步数（4-30） |
| `--guidance-scale` | `2.0` | 引导强度（1.0-3.0） |
| `--speed` | `1.0` | 语速（0.5-2.0） |
| `--python-env` | 自动检测 | Python 解释器路径 |
| `--denoise` | `false` | 是否对参考音频降噪 |
| `--normalize` | `false` | 是否进行文本归一化 |

### `voxclone verify` — 验证输入文件

```bash
voxclone verify -s test/test2_en.srt -a test/output
```

验证字幕条目数是否与音频片段数量一致。

## 输入文件格式

### 字幕文件 (.srt)

支持含说话人标记的标准 SRT 格式：

```
1
00:00:01,790 --> 00:00:03,950
[Speaker 1] Welcome to the podcast.

2
00:00:07,140 --> 00:00:08,820
[Speaker 2] Hello everyone.
```

### 音频片段（语音克隆模式）

按字幕顺序编号，格式：

```
test/output/
  0001.wav   ← 对应字幕 #1
  0002.wav   ← 对应字幕 #2
  ...
```

要求：
- 文件名必须是 4 位数字编号（0001, 0002, ...）
- 格式为 WAV（16-bit PCM）
- 数量必须与字幕条目完全一致

## Voice Design 风格描述示例

```bash
# 温暖女声
voxclone dub -s subs.srt -o out --voice-style "A warm female voice, gentle and friendly"

# 年轻男性
voxclone dub -s subs.srt -o out --voice-style "A young man, energetic and enthusiastic"

# 专业播音员
voxclone dub -s subs.srt -o out --voice-style "Professional news anchor, calm and authoritative"
```

## 技术架构

```
字幕文件 (.srt)    原音频片段 (0001.wav, ...) [可选]
        ↓                    ↓
        └────────┬───────────┘
                 ↓
         Node.js CLI
    （参数解析、流程编排、进度显示）
                 ↓
         Python TTS Engine
    （VoxCPM2 语音克隆/Voice Design 推理）
                 ↓
         输出配音音频 (output/0001.wav, ...)
```

## 开发

```bash
git clone <repo>
cd voxclone
npm install
```

本地测试：

```bash
# 语音克隆模式
node bin/voxclone.js dub -s test/test2_en.srt -a test/output -o output_dubbed

# Voice Design 模式
node bin/voxclone.js dub -s test/test2_en.srt -o output_dubbed --voice-style "warm female voice"
```

## License

MIT
