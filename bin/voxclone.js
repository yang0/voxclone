#!/usr/bin/env node
/**
 * voxclone - CLI entry point
 * 
 * Usage:
 *   # 语音克隆模式（提供参考音频）
 *   voxclone -s test/test2_en.srt -a test/output -o output_dubbed
 *   
 *   # Voice Design 模式（纯文本合成，无参考音频）
 *   voxclone -s test/test2_en.srt -o output_dubbed --voice-style "warm female voice"
 */

import { program } from 'commander';
import chalk from 'chalk';
import { VoxCloneEngine } from '../src/engine.js';
import { parseSRT } from '../src/srt-parser.js';
import fs from 'fs';
import path from 'path';

program
  .name('voxclone')
  .description('使用 VoxCPM2 克隆音频配音')
  .version('1.0.0')
  .addHelpText('after', `
示例:
  # 查看配音命令帮助
  $ voxclone help dub

  # 语音克隆模式（提供参考音频）
  $ voxclone dub -s test/test2_en.srt -a test/output -o output_dubbed

  # Voice Design 模式（纯文本合成，无参考音频）
  $ voxclone dub -s test/test2_en.srt -o output_dubbed --voice-style "warm female voice"

  # 验证字幕与音频片段是否匹配
  $ voxclone verify -s test/test2_en.srt -a test/output
`);

program
  .command('dub')
  .description('配音：根据字幕文件生成克隆配音')
  .requiredOption('-s, --subtitles <path>', '字幕文件路径 (.srt)')
  .option('-a, --audio-dir <dir>', '参考音频片段目录 (包含 0001.wav, 0002.wav, ...)')
  .option('--voice-style <style>', 'Voice Design 风格描述（不与 --audio-dir 同时使用）', '')
  .option('-o, --output <dir>', '输出目录', 'output_dubbed')
  .option('--model <id>', 'VoxCPM2 模型 ID', 'openbmb/VoxCPM2')
  .option('--device <device>', '计算设备 (cuda/cpu)', 'cuda')
  .option('--steps <n>', '推理步数', '10')
  .option('--guidance-scale <n>', '引导强度', '2.0')
  .option('--speed <n>', '语速', '1.0')
  .option('--denoise', '对参考音频降噪')
  .option('--normalize', '进行文本归一化')
  .option('--python-env <path>', 'Python 解释器路径', 'python')
  .addHelpText('after', `
模式说明:
  1. 语音克隆模式: 提供 -a 参考音频目录，克隆原声音色
  2. Voice Design 模式: 不提供 -a，使用 --voice-style 描述目标音色

示例:
  # 语音克隆模式
  $ voxclone dub -s test/test2_en.srt -a test/output -o output_dubbed

  # Voice Design 模式
  $ voxclone dub -s test/test2_en.srt -o output_dubbed --voice-style "warm female voice"

  # 使用 CPU 推理
  $ voxclone dub -s subs.srt -a audio_dir -o out --device cpu

  # 调节语音参数
  $ voxclone dub -s subs.srt -a audio_dir -o out --speed 1.2 --steps 20

  # 开启降噪和文本归一化
  $ voxclone dub -s subs.srt -a audio_dir -o out --denoise --normalize
`)
  .action(async (options) => {
    try {
      console.log(chalk.bold.green('🎙️  VoxClone - VoxCPM2 配音引擎'));
      console.log('');

      // Validate inputs
      if (!fs.existsSync(options.subtitles)) {
        console.error(chalk.red(`❌ 字幕文件不存在: ${options.subtitles}`));
        process.exit(1);
      }

      // Parse SRT
      console.log(chalk.cyan('📄 解析字幕文件...'));
      const srtContent = fs.readFileSync(options.subtitles, 'utf-8');
      const subtitles = parseSRT(srtContent);
      console.log(chalk.dim(`   共 ${subtitles.length} 条字幕`));

      // 模式判断
      const isCloneMode = !!options.audioDir;
      const isDesignMode = !isCloneMode && !!options.voiceStyle;
      
      if (!isCloneMode && !isDesignMode) {
        console.error(chalk.red(`❌ 必须提供 -a 参考音频目录或 --voice-style 音色描述`));
        console.error(chalk.yellow(`   语音克隆: -a <音频目录>`));
        console.error(chalk.yellow(`   Voice Design: --voice-style "<描述>"`));
        process.exit(1);
      }

      let audioFiles = [];
      
      if (isCloneMode) {
        if (!fs.existsSync(options.audioDir)) {
          console.error(chalk.red(`❌ 音频目录不存在: ${options.audioDir}`));
          process.exit(1);
        }

        // Validate audio segments
        audioFiles = subtitles.map((_, i) => {
          const num = String(i + 1).padStart(4, '0');
          return path.join(options.audioDir, `${num}.wav`);
        });
        
        const missing = audioFiles.filter(f => !fs.existsSync(f));
        if (missing.length > 0) {
          console.error(chalk.red(`❌ 缺少参考音频文件:`));
          missing.forEach(f => console.error(chalk.red(`   - ${f}`)));
          process.exit(1);
        }
        
        console.log(chalk.cyan(`🎵 语音克隆模式: 使用 ${audioFiles.length} 个参考音频片段`));
      } else {
        console.log(chalk.cyan(`🎨 Voice Design 模式: ${options.voiceStyle}`));
      }

      // Run engine
      const engine = new VoxCloneEngine({
        model: options.model,
        device: options.device,
        pythonEnv: options.pythonEnv,
        outputDir: options.output,
        customEnv: { HF_HOME: 'D:\\OpenCode\\cache\\huggingface' },
      });

      await engine.run({
        subtitles,
        audioFiles,
        voiceStyle: options.voiceStyle,
        steps: parseInt(options.steps),
        guidanceScale: parseFloat(options.guidanceScale),
        speed: parseFloat(options.speed),
        denoise: options.denoise,
        normalize: options.normalize,
      });

      console.log('');
      console.log(chalk.bold.green('✅ 配音完成！'));
      console.log(chalk.dim(`   输出目录: ${path.resolve(options.output)}`));

    } catch (err) {
      console.error(chalk.red(`❌ 错误: ${err.message}`));
      if (process.env.DEBUG) console.error(err);
      process.exit(1);
    }
  });

program
  .command('verify')
  .description('验证输入文件完整性')
  .requiredOption('-s, --subtitles <path>', '字幕文件路径')
  .requiredOption('-a, --audio-dir <dir>', '参考音频目录')
  .addHelpText('after', `
示例:
  # 验证字幕与音频片段是否匹配
  $ voxclone verify -s test/test2_en.srt -a test/output
`)
  .action((options) => {
    console.log(chalk.bold.green('🔍 验证输入文件'));
    console.log('');

    if (!fs.existsSync(options.subtitles)) {
      console.error(chalk.red(`❌ 字幕文件不存在: ${options.subtitles}`));
      process.exit(1);
    }

    const srtContent = fs.readFileSync(options.subtitles, 'utf-8');
    const subtitles = parseSRT(srtContent);
    console.log(chalk.cyan(`📄 字幕条目: ${subtitles.length}`));

    if (!fs.existsSync(options.audioDir)) {
      console.error(chalk.red(`❌ 音频目录不存在: ${options.audioDir}`));
      process.exit(1);
    }

    let found = 0;
    let missing = 0;
    for (let i = 0; i < subtitles.length; i++) {
      const num = String(i + 1).padStart(4, '0');
      const audioPath = path.join(options.audioDir, `${num}.wav`);
      if (fs.existsSync(audioPath)) {
        found++;
      } else {
        missing++;
        console.log(chalk.yellow(`   ⚠️  缺失: ${num}.wav`));
      }
    }

    console.log('');
    console.log(chalk.green(`✅ 找到: ${found} 个音频片段`));
    if (missing > 0) {
      console.log(chalk.red(`❌ 缺失: ${missing} 个音频片段`));
      process.exit(1);
    }
  });

program.parse();
