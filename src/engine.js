/**
 * VoxClone 引擎
 * 负责调用 Python TTS 脚本进行批量配音（基于 VoxCPM2）
 * 
 * 支持两种模式:
 * 1. 语音克隆: 提供参考音频，克隆原声音色
 * 2. Voice Design: 不提供参考音频，通过文本描述生成音色
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ora from 'ora';

export class VoxCloneEngine {
  constructor(options = {}) {
    this.model = options.model || 'openbmb/VoxCPM2';
    this.device = options.device || 'cuda';
    this.pythonEnv = options.pythonEnv || 'python';
    this.outputDir = options.outputDir || 'output_dubbed';
    this.customEnv = options.customEnv || {};
    
    // Python 脚本路径（兼容 npm 全局安装和本地运行）
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    this.pythonScript = path.resolve(__dirname, '..', 'python', 'tts_engine.py');
  }

  async run(params) {
    const { subtitles, audioFiles, voiceStyle, steps, guidanceScale, speed, denoise, normalize } = params;

    // 创建输出目录
    fs.mkdirSync(this.outputDir, { recursive: true });

    // 准备批量任务 JSON
    const batchFile = path.join(this.outputDir, '.batch.json');
    const tasks = subtitles.map((sub, i) => {
      const task = {
        text: voiceStyle ? `(${voiceStyle})${sub.text}` : sub.text,
        output: path.join(this.outputDir, `${String(i + 1).padStart(4, '0')}.wav`),
        index: sub.index,
      };
      
      // 语音克隆模式: 添加参考音频
      if (audioFiles && audioFiles[i]) {
        task.reference_audio = audioFiles[i];
      }
      
      return task;
    });

    fs.writeFileSync(batchFile, JSON.stringify(tasks, null, 2));

    // 调用 Python TTS 引擎
    const spinner = ora('🔄  正在合成音频...').start();
    
    // 优先检测项目自带的 uv 虚拟环境
    const projectVenv = path.join(process.cwd(), '.venv', 'Scripts', 'python.exe');
    const pythonToUse = fs.existsSync(projectVenv) ? projectVenv : this.pythonEnv;
    
    try {
      await this._runPythonTTS({
        batchFile,
        steps,
        guidanceScale,
        speed,
        denoise,
        normalize,
        pythonEnv: pythonToUse,
      }, (msg) => {
        spinner.text = `🔄  ${msg}`;
      });
      
      spinner.succeed('音频合成完成');
    } catch (err) {
      spinner.fail(`音频合成失败: ${err.message}`);
      throw err;
    } finally {
      // 清理临时文件
      if (fs.existsSync(batchFile)) {
        fs.unlinkSync(batchFile);
      }
    }

    // 验证输出
    const outputFiles = tasks.map(t => t.output);
    const allExist = outputFiles.every(f => fs.existsSync(f));
    if (!allExist) {
      const missing = outputFiles.filter(f => !fs.existsSync(f));
      throw new Error(`部分输出文件未生成: ${missing.join(', ')}`);
    }

    return outputFiles;
  }

  _runPythonTTS(params, onProgress) {
    return new Promise((resolve, reject) => {
      const args = [
        this.pythonScript,
        '--batch-file', params.batchFile,
        '--model', this.model,
        '--device', this.device,
        '--steps', String(params.steps),
        '--guidance-scale', String(params.guidanceScale),
        '--speed', String(params.speed),
      ];

      if (params.denoise) {
        args.push('--denoise');
      }
      if (params.normalize) {
        args.push('--normalize');
      }

      const pythonEnv = params.pythonEnv || this.pythonEnv;
      
      // 如果使用的是虚拟环境的 python，自动推断 VIRTUAL_ENV
      const venvPath = this._detectVenv(pythonEnv);
      const newEnv = {
        ...process.env,
        ...this.customEnv,
      };
      
      if (venvPath) {
        newEnv.VIRTUAL_ENV = venvPath;
        delete newEnv.PYTHONHOME;
        
        const scriptsPath = path.join(venvPath, 'Scripts');
        if (!newEnv.PATH || !newEnv.PATH.includes(scriptsPath)) {
          newEnv.PATH = scriptsPath + path.delimiter + (newEnv.PATH || '');
        }
      }
      
      const proc = spawn(pythonEnv, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: newEnv,
      });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
        const lines = data.toString().trim().split('\n');
        const lastLine = lines[lines.length - 1];
        if (lastLine && onProgress) {
          onProgress(lastLine.trim());
        }
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Python 进程退出码 ${code}: ${stderr || stdout}`));
        } else {
          resolve(stdout);
        }
      });

      proc.on('error', (err) => {
        reject(new Error(`无法启动 Python: ${err.message}`));
      });
    });
  }

  /**
   * 检测虚拟环境路径
   */
  _detectVenv(pythonPath) {
    // 标准 venv/uv 虚拟环境: .venv/Scripts/python.exe -> .venv
    const scriptsDir = path.dirname(pythonPath);
    const venvDir = path.dirname(scriptsDir);
    if (path.basename(scriptsDir) === 'Scripts' && fs.existsSync(path.join(venvDir, 'pyvenv.cfg'))) {
      return venvDir;
    }
    
    // conda 虚拟环境: envs/name/python.exe -> envs/name
    const envsDir = path.dirname(path.dirname(pythonPath));
    if (path.basename(envsDir) === 'envs') {
      return path.dirname(pythonPath);
    }
    
    return null;
  }
}
