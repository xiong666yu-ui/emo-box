# EMO-BOX — Multi-Sensory 3D AI Desktop Pet (`我的电子宠物奶龙`)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live_Demo-Play_in_Browser_(No_Hardware_Needed)-38bdf8?logo=googlechrome&logoColor=white)](https://xiong666yu-ui.github.io/emo-box/web/)
[![Hardware](https://img.shields.io/badge/Hardware-Wio_Terminal_%2B_Grove_Beginner_Kit-10b981)](./firmware/)
[![3D Engine](https://img.shields.io/badge/3D_Engine-Three.js_%2B_Custom_3--View_Mesh-f472b6)](./tools/reconstruct_1to1_3d.py)
[![X (@yuxiongbuilds)](https://img.shields.io/badge/Build_in_Public-%40yuxiongbuilds-000000?logo=x)](https://x.com/yuxiongbuilds)

**[English Overview](#english-overview) · [中文说明](#中文说明) · [Live Browser Demo (免硬件在线试玩)](https://xiong666yu-ui.github.io/emo-box/web/)**

> Built in one day at the **Xingque Super-Individual Incubator × Chaihuo Makers (Seeed Studio Community) AI + Hardware Hackathon** (Nov 28, 2026 · Team #11).  
> Synchronizes a **Seeed Wio Terminal**, a **Grove Beginner Kit for Arduino**, and a **Three.js 3D Web World** into a physical AI pet with 5 real-world senses, belly lip-sync voice, and a joystick-driven 3D Vice City open world.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/02_dual_board_wio_grove_sync_closeup.jpg" alt="Three-Endpoint Live Sync on Stage" />
      <br />
      <sub><b>Live 3-Endpoint Hardware Sync</b>: Big screen Web 3D pet + handheld Wio Terminal 2.4&quot; LCD + desktop Grove sensor nest reacting simultaneously</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/03_roadshow_stage_wide_chaihuo.jpg" alt="Hackathon Roadshow Stage Pitch" />
      <br />
      <sub><b>Hackathon Roadshow Pitch</b>: Live demo at Xingque × Chaihuo Makers (2026-11-28)</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/04_1to1_3view_3d_reconstruction.png" alt="1:1 Orthographic 3-View to 3D Mesh Reconstruction" width="96%" />
  <br />
  <sub><b>Custom 1:1 Orthographic 3-View Reconstruction</b>: Front / Side / Back turnaround sheet → articulated Three.js 3D mesh + 360° unified UV texture + RLE-compressed RGB565 sprites for Wio Terminal</sub>
</p>

---

## English Overview

### What is EMO-BOX?

Most microcontroller demos just print numbers on an LCD. **EMO-BOX** combines two Seeed Studio development boards with a browser-based 3D engine and neural TTS/LLM pipeline to create an embodied desktop creature that **sees light, hears shouts, feels shakes, eats rotary-metered cookies, remembers how you treat it, and drives a pink convertible in a 3D Vice City open world**.

Even **without physical dev boards**, the entire web console and 3D Vice City mode run **100% standalone in any browser** using built-in sensory simulation triggers, `WASD` keyboard controls, and 126 pre-cached neural voice clips.

### System Architecture

```mermaid
flowchart LR
  subgraph Hardware["Physical Desktop Hardware (115200 Baud USB Serial)"]
    WIO["Wio Terminal (SAMD51)<br/>• 2.4-inch 320×240 Double-Buffered LCD<br/>• 9 3D Poses + 4-Dir 3D Walk Mode<br/>• LIS3DHTR IMU + Mic + Light + 5-Way Joystick"]
    GROVE["Grove Beginner Kit (ATmega328P)<br/>• 0.96-inch SSD1306 OLED Cookie Bowl<br/>• Rotary Knob + Feed Button<br/>• Light + Sound + Temp/Humi + Accel + LED/Buzzer"]
  end

  subgraph PC["PC Master Console (Python + Three.js)"]
    BRIDGE["web/server.py<br/>• Zero-Click Dual-Serial Auto-Scanner<br/>• SSE Real-Time Event Stream<br/>• Edge-TTS / Fish Audio MP3 Cache"]
    WEB["Browser UI & 3D World<br/>• 1.5s Compound Sensory Aggregator<br/>• Real-Time WebAudio Belly Lip-Sync<br/>• Three.js 3D Vice City Open World<br/>• Optional DeepSeek / OpenAI LLM"]
  end

  WIO <-->|"WIO,ax,ay,az,mic,light,key,joy<br/>FACE:0..8 / SFX:1..4"| BRIDGE
  GROVE <-->|"GROVE,pot,sound,light,btn,temp,humi,acc<br/>LED:0..2 / BEEP:1..2 / OLED:text"| BRIDGE
  BRIDGE <-->|"SSE /api/events + /api/tts"| WEB
```

### Key Features

1. **5 Physical Senses + 1.5s Compound Sensory Aggregator**
   - **Gentle Pat (Cover Light Sensor)**: Blushes shyly, plays soft dual-tone chime, increases Bond.
   - **Flashlight Beam (Strong Light Spike)**: Instantly puts on cool sunglasses and strobes the Grove LED.
   - **Shake / Desk Tap (`LIS3DHTR` IMU Delta)**: Triggers dizzy eyes, screen shake, and nausea protest.
   - **Loud Shout (20ms Peak-to-Peak Mic Sampling)**: Startles into tears or breathes angry fire depending on persona (`Tsundere`, `Feisty Foodie`, or `Crybaby`).
   - **Rotary Cookie Feeder**: Dial `0%–100%` portion size on the Grove potentiometer (shown live on the `0.96"` OLED) and press `D6` to feed; force-feeding above `88%` triggers an overfed belly protest.
   - **Compound Action Detection**: Covering the light sensor *while* shaking and shouting within a `1.5s` window triggers a special "dark ambush" meltdown and unlocks hidden badges in the **8-Easter-Egg Achievement Codex**.
2. **Orthographic 3-View → Articulated 3D Mesh & Embedded Sprite Pipeline (`tools/reconstruct_1to1_3d.py`)**
   - Segments an orthographic `Front | Side | Back` turnaround sheet via HSV + flood-fill masking (preserving narrow armpit & crotch contours).
   - Reconstructs an S-curve pot-belly torso, 3-toed legs, and A-pose arms (`web/nailong_3d_model.js`), baking a unified `512×512` 360° UV texture (`web/assets/nailong_3view_uv.png`) with smoothstep hemisphere blending (`0%` back-of-head eye ghosting).
   - Rasterizes 12 multi-angle 3D walk-cycle frames into 7-bit RLE-compressed `RGB565` C headers (`walk3d_sprites.h`, `50.6 KB` Flash) for 30+ FPS flicker-free rendering on the Wio Terminal.
3. **Joystick-Driven 3D "Vice City" Open World (`web/world3d.js`)**
   - Switch to **3D Open World Mode** in the top bar (or press the Wio 5-way joystick center button to enter local 3D Walk Mode on the 2.4" LCD).
   - Drive the 3D character with the **Wio joystick** or **`WASD`**, press **Top Key C / `E`** to hop into a pink convertible sports car, **Shout / Key B / `F`** for a flamethrower burst, cover the light sensor to toggle Sunset vs. Neon Night, and press the **Grove button** to airdrop giant wanted-level-clearing cookies.
4. **Zero-Click Serial Auto-Bridge & Conflict-Free Firmware Flashing**
   - `web/server.py` continuously scans all USB serial ports in the background, automatically identifying and binding `WIO,` and `GROVE,` streams with zero manual COM port selection.
   - One-click **`⏸ Release Serial`** button (`/api/release`) cleanly frees Windows COM port locks so `arduino-cli upload` never hits `Access is denied`.

### Quick Start

#### 1. Play Instantly in Browser (Zero Hardware & Zero Install)

Open the static **GitHub Pages Live Demo**:  
👉 **[https://xiong666yu-ui.github.io/emo-box/web/](https://xiong666yu-ui.github.io/emo-box/web/)**

- Click any of the **9 3D Poses** or **7 Sensory Simulation Buttons** on the right panel (pre-cached neural voice + WebAudio belly lip-sync work out of the box!).
- Click **`🌴 进入 3D 开放世界 (GTA模式)`** in the top bar and use **`W A S D`** (move), **`E`** (drive convertible), and **`F`** (fire breath).

#### 2. Run Locally (Full Dual-Board Serial Auto-Bridge + Live Neural TTS)

```bash
git clone https://github.com/xiong666yu-ui/emo-box.git
cd emo-box
pip install -r requirements.txt
python web/server.py
```

Then open **`http://localhost:8000`** in Chrome/Edge.  
*(Optional)* Click **`🐉 奶龙原声 & AI 设置`** in the top-right corner to enter your own **Fish Audio API Key** or **DeepSeek / OpenAI-compatible API Key** (stored purely in your browser's `localStorage`).

#### 3. Flash Hardware Firmware (Optional)

Requires [`arduino-cli`](https://arduino.github.io/arduino-cli/) or Arduino IDE:

- **Wio Terminal (`Seeeduino:samd:seeed_wio_terminal`)** — Libraries: `Seeed_Arduino_LCD`, `Seeed_Arduino_LIS3DHTR`
  ```bash
  arduino-cli compile --fqbn Seeeduino:samd:seeed_wio_terminal firmware/wio_terminal/emo_wio
  python tools/flash_wio.py --port COM5
  ```
- **Grove Beginner Kit for Arduino (`arduino:avr:uno`)** — Libraries: `U8g2`, `SPL07-003`
  ```bash
  arduino-cli compile --fqbn arduino:avr:uno firmware/grove_beginner_kit/emo_box_grove
  arduino-cli upload -p COM6 --fqbn arduino:avr:uno firmware/grove_beginner_kit/emo_box_grove
  ```

---

## 中文说明

### 项目简介

**《我的电子宠物奶龙 / EMO-BOX》** 诞生于 **2026-11-28 星阙超级个体孵化器 × 柴火创客（Seeed Studio 社区）AI + 硬件黑客松**（第 11 组作品）。

项目将 **Wio Terminal 手持终端**、**Grove Beginner Kit 多传感器底座** 与 **Three.js 网页 3D 世界** 实时打通，把冷冰冰的传感器开发板变成一只有视觉、听觉、触觉、平衡感与食欲的 3D 电子生命体：

- **没有硬件也能完整试玩**：直接打开 **[GitHub Pages 在线试玩版](https://xiong666yu-ui.github.io/emo-box/web/)**，内置 9 种 1:1 3D 姿态、7 项五感模拟按钮、126 条预缓存软糯小奶音（带 WebAudio 实时肚皮口型抖动）以及键盘 `WASD` 操控的 **3D 迈阿密海滨开放世界（GTA 模式）**。
- **双板零点击自动直连**：本地运行 `python web/server.py` 后插上 USB 线，后台根据 `WIO,` / `GROVE,` 串口协议前缀在 1.5 秒内自动识别并绑定双开发板，无需手动区分 COM 口；支持一键释放串口锁用于固件热烧录。

### 五感硬件交互映射

| 玩家物理动作 | 触发传感器 | 硬件端即时反馈 | Web 大屏 & AI 语音反馈 |
| :--- | :--- | :--- | :--- |
| **手掌遮挡摸头** | Grove 朝上光敏 / Wio 背部光敏低于环境基准 | Wio 切换欢呼/害羞态 + 柔和双短鸣 | 亲密度上升，软糯小奶音傲娇回应 |
| **手机手电筒强光** | 光敏读数高于环境基准阈值 | Wio 秒戴炫酷墨镜 + Grove LED 爆闪 | 解锁【亮晶晶墨镜】成就，大屏戴墨镜 |
| **捧起摇晃 / 拍桌** | Wio / Grove 板载 `LIS3DHTR` 三轴加速度突变 | Wio 切换飙泪/眩晕态 + 滑音警报 | 大屏震动特效，眩晕值拉满并喊停 |
| **对着麦克风大吼** | Wio 麦克风 / Grove 声感 20ms 峰峰值超标 | Grove 红灯闪烁 + Wio 切换喷火怒视或哭包 | 按当前性格（奶凶傲娇 / 护食 / 哭包）喷火回怼或求哄 |
| **拧旋钮定量喂食** | Grove `A0` 旋钮选食量（`0~100%`）+ `D6` 按键确认 | Grove `0.96"` OLED 食盆动画 + Wio 啃饼干音效 | 恢复饱食度；饱食 `>88%` 强行投喂触发【肚肚撑圆】抗议 |
| **复合动作暴击** | `1.5s` 窗口内同时检测到「遮黑 + 摇晃 / 大吼」 | 双板声光同步报警 | 触发专属「趁黑欺负龙」崩溃台词与隐藏图鉴 |
| **摇杆漫游 3D 世界** | 推 Wio 五向摇杆 + 顶部 C/B/A 三键 | 按摇杆中键可切换 Wio 本地伪 3D 网格漫游 | 同步操控大屏 Three.js 开放世界奔跑、开敞篷跑车与喷火 |

### 目录结构 (`Repository Structure`)

```text
emo-box/
├── index.html                        # GitHub Pages 根路径自动跳转入口 (→ ./web/)
├── web/                              # PC 大屏主控端 + Three.js 3D 开放世界 + 双串口桥接服务
│   ├── index.html                    # 主控台与 GTA 3D 模式前端界面
│   ├── style.css                     # 赛博生物监护舱深色高对比样式
│   ├── app.js                        # 1.5s 复合感官聚合器、8 彩蛋图鉴、小奶音口型同步与串口通信
│   ├── character.js                  # 2.5D/3D 姿态渲染与加速度计重力眼珠实时追踪引擎
│   ├── world3d.js                    # Three.js 海滨开放世界引擎（跑车驾驶 / 喷火 / 日夜切换 / 小地图）
│   ├── nailong_3d_model.js           # 由正交三视图 1:1 重建导出的 Three.js 关节网格数据
│   ├── server.py                     # 双栈 (IPv4/IPv6) 零点击双串口自动扫描 + Edge/Fish TTS 缓存服务
│   ├── 启动大屏主控台.bat             # Windows 一键启动脚本
│   ├── vendor/three.min.js           # Three.js 本地依赖（离线断网可用）
│   └── assets/                       # 9 姿态贴图、512×512 360° UV 贴图与 126 条预缓存小奶音 MP3
├── firmware/
│   ├── wio_terminal/emo_wio/         # Wio Terminal 双模固件（3D 宠物模式 + 四向 3D 摇杆漫游模式）
│   └── grove_beginner_kit/           # Grove Beginner Kit 传感器猫窝底座固件与 I2C 扫描工具
├── tools/
│   ├── reconstruct_1to1_3d.py        # 正交三视图 (Front/Side/Back) → 3D 网格 + UV 烘焙 + RGB565 RLE 精灵生成器
│   └── flash_wio.py                  # 自动协调 server.py 释放串口并烧录 Wio 固件脚本
├── docs/
│   ├── hackathon_architecture_spec.md # 黑客松三端并行开发架构与 115200 纯文本串口协议规范
│   └── media/                        # 路演舞台三端同框实拍图与 1:1 三视图三维重建验证对比图
├── requirements.txt                  # Python 依赖清单 (pyserial, edge-tts)
└── LICENSE                           # MIT 开源许可证
```

---

## License & Disclaimer (`开源协议与免责声明`)

- **Open-Source Code License**: All source code, 3D reconstruction algorithms, firmware, and serial protocol specifications in this repository are released under the **[MIT License](./LICENSE)**.
- **Non-Commercial Hackathon Fan-Project Notice**: This project was created in 24 hours as a non-commercial maker hackathon prototype and educational showcase. The character inspiration ("Nailong / 奶龙") and any associated character trademarks belong to their respective copyright holders (Seventh Impression Culture Media / 第七印象). No commercial distribution or official affiliation is claimed.
