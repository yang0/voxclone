"""
VoxCPM2 TTS Engine - Python 后端
基于 VoxCPM2 的语音克隆推理引擎

依赖:
    pip install voxcpm soundfile
    
或使用 uv:
    uv pip install voxcpm soundfile
"""
import sys
import os
import io

# ========== 0. 强制 UTF-8 输出（Windows 下避免 UnicodeEncodeError）==========
if sys.platform == "win32":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')
    os.environ['PYTHONIOENCODING'] = 'utf-8'

import argparse
import json
from pathlib import Path

import soundfile as sf
import numpy as np

# VoxCPM2 输出采样率
VOXCPM_SAMPLE_RATE = 48000


class VoxCPM2TTSEngine:
    def __init__(self, model_id: str = "openbmb/VoxCPM2", device: str = "cuda", load_denoiser: bool = False):
        self.model_id = model_id
        self.device = device
        self.load_denoiser = load_denoiser
        self.model = None

    def load_model(self):
        if self.model is not None:
            return
        
        print(f"Loading VoxCPM2 model from {self.model_id}...")
        try:
            from voxcpm import VoxCPM
            
            self.model = VoxCPM.from_pretrained(
                self.model_id,
                load_denoiser=self.load_denoiser,
                device=self.device,
            )
            print(f"[OK] Model loaded (device={self.device}, sample_rate={self.model.tts_model.sample_rate})")
        except ImportError as e:
            print(f"Error: voxcpm not found: {e}")
            print("请安装 voxcpm: pip install voxcpm")
            sys.exit(1)
        except Exception as e:
            print(f"Error: Failed to load model: {e}")
            import traceback
            traceback.print_exc()
            sys.exit(1)

    def synthesize(self, text: str, output_path: str,
                   reference_audio: str = None,
                   cfg_value: float = 2.0, inference_timesteps: int = 10,
                   denoise: bool = False, normalize: bool = False) -> str:
        """
        合成音频 - 支持两种模式:
        1. 语音克隆: 提供 reference_audio，克隆参考音色
        2. Voice Design: 不提供 reference_audio，纯文本合成（text 中需包含 voice style 描述）
        """
        self.load_model()

        print(f"Synthesizing: {text[:60]}...")
        
        # 构建生成参数
        gen_kwargs = {
            "text": text,
            "cfg_value": cfg_value,
            "inference_timesteps": inference_timesteps,
            "normalize": normalize,
            "retry_badcase": True,
        }
        
        # 语音克隆模式: 添加参考音频
        if reference_audio and os.path.exists(reference_audio):
            gen_kwargs["reference_wav_path"] = reference_audio
            if denoise:
                gen_kwargs["denoise"] = True
        
        # 生成音频
        wav = self.model.generate(**gen_kwargs)
        
        # 后处理: fade-in/out + RMS归一化
        sr = self.model.tts_model.sample_rate
        audio_np = np.array(wav, dtype=np.float32)
        
        # Fade-in/out 消除片段边界爆音
        FADE_MS = 50
        fade_len = min(int(sr * FADE_MS / 1000), len(audio_np) // 3)
        if fade_len > 0:
            fade_in = np.linspace(0, 1, fade_len, dtype=np.float32)
            fade_out = np.linspace(1, 0, fade_len, dtype=np.float32)
            audio_np[:fade_len] *= fade_in
            audio_np[-fade_len:] *= fade_out
        
        # RMS 归一化：让所有克隆片段保持一致的响度水平
        TARGET_RMS = 0.1
        rms = float(np.sqrt(np.mean(np.square(audio_np.astype(np.float64)))))
        if rms > 1e-6:
            gain = TARGET_RMS / rms
            audio_np = (audio_np * gain).clip(-1.0, 1.0)
        
        # 保存
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        sf.write(output_path, audio_np, sr)
        
        duration = len(wav) / self.model.tts_model.sample_rate
        print(f"  [OK] Saved: {output_path} ({duration:.2f}s)")
        return output_path

    def batch_synthesize(self, tasks: list, **kwargs):
        total = len(tasks)
        outputs = []
        for i, task in enumerate(tasks):
            print(f"[{i+1}/{total}] Processing...")
            output = self.synthesize(
                text=task['text'],
                reference_audio=task.get('reference_audio'),
                output_path=task['output'],
                **kwargs
            )
            outputs.append(output)
        print(f"Batch complete: {len(outputs)} files")
        return outputs


def main():
    parser = argparse.ArgumentParser(description='VoxCPM2 TTS Engine')
    parser.add_argument('--batch-file', required=True, help='JSON batch task file')
    parser.add_argument('--model', default='openbmb/VoxCPM2', help='VoxCPM2 model ID')
    parser.add_argument('--device', default='cuda', help='计算设备')
    parser.add_argument('--steps', type=int, default=10, help='推理步数')
    parser.add_argument('--guidance-scale', type=float, default=2.0, help='引导强度')
    parser.add_argument('--speed', type=float, default=1.0, help='语速（VoxCPM2 通过 text 中的 control instruction 控制）')
    parser.add_argument('--denoise', action='store_true', help='对参考音频降噪')
    parser.add_argument('--normalize', action='store_true', help='进行文本归一化')
    args = parser.parse_args()

    # Load tasks
    with open(args.batch_file, 'r', encoding='utf-8') as f:
        tasks = json.load(f)

    # Run
    engine = VoxCPM2TTSEngine(model_id=args.model, device=args.device)
    engine.batch_synthesize(
        tasks,
        cfg_value=args.guidance_scale,
        inference_timesteps=args.steps,
        denoise=args.denoise,
        normalize=args.normalize,
    )

    print("All done")


if __name__ == '__main__':
    main()
