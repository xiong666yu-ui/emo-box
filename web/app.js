// ============================================================================
// EMO-BOX v3: Milky Nailong Neural Voice + Real-Time Belly Lip-Sync + Dual Bridge
// Completely replaces robotic browser speechSynthesis with Neural / Fish Nailong TTS!
// ============================================================================

(function () {
  const stage = window.createPetStage(document.getElementById('petCanvas'));
  const DEFAULT_FISH_NAILONG_ID = '3d1cb00d75184099992ddbaf0fdd7387';

  // ---------------- 8 Interactive Achievements ----------------
  const ACHIEVEMENTS = [
    { id: 'pat',      icon: '👋', name: '摸头杀',     hint: '手掌盖住光线传感器' },
    { id: 'sun',      icon: '🕶️', name: '亮晶晶墨镜', hint: '手机手电筒照光感' },
    { id: 'shake',    icon: '🫨', name: '摇成奶昔',   hint: '摇晃 Wio 或拍桌子' },
    { id: 'shout',    icon: '📢', name: '凶本奶龙',   hint: '对着麦克风大吼一声' },
    { id: 'feed',     icon: '🍪', name: '喂饱小肚肚', hint: '拧旋钮+单击按键喂食' },
    { id: 'overfeed', icon: '🫃', name: '肚肚撑圆啦', hint: '饱食>88%仍强行喂食' },
    { id: 'combo',    icon: '⚡', name: '趁黑欺负龙', hint: '捂黑同时摇晃或大吼' },
    { id: 'soul',     icon: '🎮', name: '陪奶龙玩耍', hint: '按Wio顶键/摇杆或双击键' }
  ];
  const unlocked = new Set();

  function renderAchievements() {
    const grid = document.getElementById('achGrid');
    grid.innerHTML = ACHIEVEMENTS.map(a => `
      <div class="ach-card ${unlocked.has(a.id) ? 'unlocked' : ''}" id="ach_${a.id}">
        <div class="ach-icon">${a.icon}</div>
        <div class="ach-name">${a.name}</div>
        <div class="ach-hint">${unlocked.has(a.id) ? '✅ 已解锁!' : a.hint}</div>
      </div>
    `).join('');
    document.getElementById('achCount').textContent = unlocked.size;
  }
  renderAchievements();

  function unlockAchievement(id) {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      renderAchievements();
      playWebChime('unlock');
      stage.spawnBurst('🎉', undefined, undefined, 5);
    }
  }

  document.getElementById('btnResetAch').addEventListener('click', () => {
    unlocked.clear();
    vitals.mood = 78; vitals.hunger = 55; vitals.bond = 40; vitals.dizzy = 0;
    updateVitalsUI();
    renderAchievements();
    addLog('系统', '已重置试玩图鉴与肚肚状态，欢迎下一位玩家来逗奶龙！');
  });

  // ---------------- Milky Nailong Personas & Authentic Catchphrases ----------------
  const PERSONAS = {
    tsundere: {
      name: '奶凶傲娇',
      prompt: '你是圆滚滚、软乎乎的黄色小胖龙“奶龙”！说话必须充满奶味和童趣（常用“哼哼~”、“本奶龙”、“圆滚滚的小肚肚”、“肚肚打雷啦”、“香香的小饼干”），性格奶凶傲娇、嘴硬贪吃，绝不用成人网络黑话或机械用语。'
    },
    roast: {
      name: '气鼓鼓护食',
      prompt: '你是气鼓鼓叉腰护食的黄色小胖龙“奶龙”！说话奶凶奶凶、憨萌带劲，喜欢插着小短腰教育人类不许抢你零食、不许乱摇你胖肚肚，像个古灵精怪的小活宝。'
    },
    crybaby: {
      name: '软糯哭包',
      prompt: '你是软糯爱撒娇、眼泪汪汪的小胖龙“奶龙”！说话奶声奶气、委屈巴巴（常用“呜哇~”、“肚肚好饿呀”、“抱抱本奶龙嘛”），一被凶就要小饼干哄。'
    }
  };

  let currentPersona = 'tsundere';
  const vitals = { mood: 78, hunger: 55, bond: 40, dizzy: 0 };
  const memoryList = [];
  let voiceEnabled = true;

  // Authentic Milky Nailong Lines (Zero adult tech slang, 100% chubby baby dragon flavor!)
  const LINES = {
    tsundere: {
      pat: [
        '哼哼，谁准你随便摸本奶龙软乎乎的大脑袋啦……再摸两下也不是不行哦！',
        '哇手心暖暖的耶！别误会哦，本奶龙只是刚好头顶有点痒痒啦！',
        '揉得我呆毛都乱翘啦！看在你这么温柔的份上，分你半块空气饼干！'
      ],
      sun: [
        '哇啊好亮晶晶呀！还好本奶龙偷偷藏了一副大墨镜，帅不帅呀？',
        '暖洋洋的手电筒光！晒得我圆滚滚的小肚肚都像刚出炉的蛋挞啦！',
        '墨镜一戴，零食拿来！这波日光浴本奶龙给你打一百分哦！'
      ],
      shake: [
        '呜哇停手呀！本奶龙软乎乎的小肚肚都要被你摇成香蕉奶昔啦！',
        '天旋地转啦！别晃了别晃了，刚才吃的小饼干都要转晕出来咯！',
        '救命呀地震啦！本奶龙的小短腿都要站不稳摔屁股墩儿啦！'
      ],
      shout: [
        '干嘛突然这么大声凶本奶龙嘛！吓得我小耳朵都缩回去啦！',
        '哼哼，比嗓门大是不是？本奶龙生气可是会头顶喷小火苗的哦！',
        '哇你声音好响呀！肚肚都被震得一颤一颤的，快赔我一块曲奇！'
      ],
      feed: [
        '啊呜啊呜……哇是香香脆脆的巧克力曲奇！肚肚瞬间不打雷啦！',
        '吧唧吧唧……好好吃哦！你拧旋钮的手艺简直是米其林大厨耶！',
        '哼哼，看在你这么懂事喂饱本奶龙的份上，今天允许你捏一下我脸蛋！'
      ],
      overfeed: [
        '嗝——救命别喂啦！本奶龙的小肚肚已经撑成大皮球，弯不下腰啦！',
        '塞不下啦塞不下啦！再吃一口肚皮真的要啵的一声弹开咯！'
      ],
      combo: [
        '呜哇啊啊！怎么关了灯黑乎乎的还又摇我又吓唬我！坏蛋大坏蛋！',
        '救命呀趁黑偷袭小奶龙！又黑又晕又吵，我要告诉评委哥哥去啦！'
      ],
      soul: [
        '嘿嘿，我是超级无敌可爱的奶龙！陪我玩了就要投我一票拉钩钩哦！',
        '戳我小开关干嘛呀？是不是被本奶龙圆滚滚的身材迷住啦？'
      ],
      idle: [
        '咕噜噜……本奶龙的肚肚又打雷啦，路过的哥哥姐姐快喂我吃小饼干嘛！',
        '呼噜呼噜……吹个大大的鼻涕泡，怎么还没人来摸摸我软乎乎的脑袋呀？'
      ]
    },
    roast: {
      pat: [
        '哼！摸一下脑袋收费两块小饼干，不许白嫖本奶龙的手感哦！',
        '手法还算轻柔嘛！本奶龙今天就大发慈悲让你rua一会儿！'
      ],
      sun: [
        '哇塞闪光弹偷袭！幸好本奶龙反应快戴上了黑超墨镜，酷毙了吧！',
        '拿手电筒照我干嘛呀，本奶龙浑身金灿灿的还不够发光吗？'
      ],
      shake: [
        '大胆！敢把本奶龙当拨浪鼓摇，等我站稳了非得叉腰凶你不可！',
        '停下停下！本奶龙一身珍贵的肉肉都要给你晃瘦二两啦！'
      ],
      shout: [
        '吼啥呀吼！本奶龙叉起小短腰比你还凶，嗷呜——怕不怕！',
        '嗓门这么大，是不是没抢到零食呀？来跟本奶龙一起嗷呜叫！'
      ],
      feed: [
        '啊呜一口吞掉！唔~味道不错嘛，再来十盘本奶龙也炫得下！',
        '算你有眼光，知道本奶龙最爱吃香香脆脆的曲奇饼干啦！'
      ],
      overfeed: [
        '停停停！你看看我肚肚都圆成西瓜了还喂，想让我滚着下台吗！',
        '嗝——真吃不动啦！本奶龙第一次向食物举白旗投降！'
      ],
      combo: [
        '哇呀呀不讲武德！居然蒙住本奶龙眼睛搞连环偷袭，气得我头顶冒火啦！',
        '谁在摸黑摇晃本大王！等天亮了罚你进贡一百包薯片！'
      ],
      soul: [
        '看我看我！全场最胖最萌最有肉感的电子奶龙就是我啦，快投我一票！',
        '按我头顶干嘛呀，想看本奶龙给你表演一个叉腰喷火吗？'
      ],
      idle: [
        '喂喂，走过路过别错过，快掏出手机手电筒照照本奶龙呀！',
        '困死本奶龙啦，再不拿小饼干引诱我，我就吹着鼻涕泡睡着咯！'
      ]
    },
    crybaby: {
      pat: [
        '呜呜终于有人来摸摸小奶龙的头了……你的手暖暖的好舒服呀！',
        '蹭蹭你的手心……多陪小奶龙待一会儿，不要走好不好嘛？'
      ],
      sun: [
        '呀！突然好亮呀……戴上小墨镜就不怕刺眼啦，暖洋洋的好开心！',
        '哇是小太阳的味道耶，把小奶龙眼角的泪珠都晒干啦！'
      ],
      shake: [
        '呜哇——好晕好晕呀！小奶龙要站不稳摔倒啦，轻一点抱抱嘛！',
        '眼冒金星啦呜呜……小肚肚晃得好难受，要揉揉才能好起来……'
      ],
      shout: [
        '哇啊啊你干嘛凶小奶龙！眼泪真的啪嗒啪嗒掉下来了，哄不好啦！',
        '呜呜好可怕的大声音……小奶龙害怕，快喂块甜饼干压压惊嘛！'
      ],
      feed: [
        '哇是香香甜甜的小饼干！啊呜啊呜……眼泪一下子就憋回去啦，最喜欢你了！',
        '肚肚暖暖的好幸福呀，谢谢你喂饱贪吃的小奶龙！'
      ],
      overfeed: [
        '呜呜小肚肚真的装不下啦……撑得走不动路了，要你抱我回家了啦！',
        '嗝……虽然小饼干超好吃，但再塞肚脐眼都要鼓出来啦呜呜！'
      ],
      combo: [
        '呜哇啊啊又黑又晃又大声！谁在欺负小奶龙呀，我要哭湿整张桌子啦！',
        '救命呀好黑好晕呜呜……快摸摸我脑袋抱抱我嘛！'
      ],
      soul: [
        '你在跟小奶龙招手手吗？嘿嘿，拉钩钩要把票投给最乖的奶龙哦！',
        '陪小奶龙玩一下嘛，我会眨眼睛吐小舌头逗你开心哦！'
      ],
      idle: [
        '呼噜……呼噜……吹个大鼻涕泡，怎么还没有人来喂小奶龙吃饼干呀……',
        '乖乖坐着托腮等投喂，小肚肚饿得咕噜咕噜唱歌啦……'
      ]
    }
  };
  const lineCursor = {};

  function pickLocalLine(type) {
    const bank = (LINES[currentPersona] && LINES[currentPersona][type]) || LINES.tsundere.soul;
    const key = `${currentPersona}_${type}`;
    const idx = (lineCursor[key] || 0) % bank.length;
    lineCursor[key] = idx + 1;
    return bank[idx];
  }

  // ---------------- Neural / Fish Nailong Audio Player + Belly Lip-Sync ----------------
  let audioCtx = null;
  let currentAudio = null;
  let analyser = null;
  let lipSyncRaf = null;
  let ttsReqCounter = 0;

  function ensureAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function playWebChime(kind) {
    try {
      const ctx = ensureAudioCtx();
      const now = ctx.currentTime;
      const notes = kind === 'unlock' ? [523, 659, 784, 1047]
                  : kind === 'angry'  ? [240, 196]
                  : kind === 'shock'  ? [880, 622, 440]
                  : [587, 784];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'angry' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.08, now + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.13);
      });
    } catch (_) {}
  }

  function stopCurrentSpeech() {
    if (lipSyncRaf) { cancelAnimationFrame(lipSyncRaf); lipSyncRaf = null; }
    stage.setVoiceLevel(0);
    if (currentAudio) {
      try { currentAudio.pause(); currentAudio.src = ''; } catch (_) {}
      currentAudio = null;
    }
  }

  function updateVoiceBadgeLabel(engineHeader) {
    const fishKey = (localStorage.getItem('emo_fish_key') || '').trim();
    const preset = localStorage.getItem('emo_voice_preset') || 'nailong_milky';
    const badge = document.getElementById('voiceBadge');
    if (engineHeader && engineHeader.startsWith('FISH-NAILONG')) {
      badge.textContent = '当前声线：🐉 Fish Audio 1:1 奶龙原声模型';
    } else if (fishKey) {
      badge.textContent = '当前声线：🐉 奶龙原声 API (已连接)';
    } else if (preset === 'singer_tw') {
      badge.textContent = '当前声线：🎵 甜美台湾女歌手声线';
    } else if (preset === 'singer_sweet') {
      badge.textContent = '当前声线：✨ 元气清亮少女声优';
    } else {
      badge.textContent = '当前声线：🍼 云端高拟真奶凶小奶音';
    }
  }
  updateVoiceBadgeLabel();

  async function speakMilkyVoice(text) {
    if (!voiceEnabled || !text) return;
    const reqId = ++ttsReqCounter;
    stopCurrentSpeech();

    const fishKey = (localStorage.getItem('emo_fish_key') || '').trim();
    const fishRef = (localStorage.getItem('emo_fish_ref') || DEFAULT_FISH_NAILONG_ID).trim();
    const voicePreset = localStorage.getItem('emo_voice_preset') || 'nailong_milky';

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          persona: currentPersona,
          voicePreset,
          fishKey,
          fishRef
        })
      });
      if (reqId !== ttsReqCounter) return;
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);

      const engineTag = res.headers.get('X-Voice-Engine') || '';
      updateVoiceBadgeLabel(engineTag);

      const blob = await res.blob();
      if (reqId !== ttsReqCounter) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudio = audio;

      // Connect Web Audio AnalyserNode so chubby yellow body jiggles with every milky syllable!
      try {
        const ctx = ensureAudioCtx();
        const srcNode = ctx.createMediaElementSource(audio);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        srcNode.connect(analyser);
        analyser.connect(ctx.destination);
        const dataArr = new Uint8Array(analyser.frequencyBinCount);

        function pumpLipSync() {
          if (currentAudio !== audio || audio.paused || audio.ended) {
            stage.setVoiceLevel(0);
            return;
          }
          analyser.getByteFrequencyData(dataArr);
          let sum = 0;
          for (let i = 1; i < 24; i++) sum += dataArr[i];
          const norm = Math.min(1, (sum / 23) / 115);
          stage.setVoiceLevel(norm);
          lipSyncRaf = requestAnimationFrame(pumpLipSync);
        }
        audio.addEventListener('play', () => { pumpLipSync(); });
      } catch (_) {}

      audio.addEventListener('ended', () => {
        stage.setVoiceLevel(0);
        URL.revokeObjectURL(url);
      });
      await audio.play();
    } catch (err) {
      // Static hosting fallback (e.g. GitHub Pages without server.py): play pre-cached Milky Nailong MP3
      try {
        if (!window.__emoTtsManifest) {
          const mRes = await fetch('assets/tts_cache/manifest.json');
          window.__emoTtsManifest = mRes.ok ? await mRes.json() : {};
        }
        const clean = text.trim();
        const mp3File = window.__emoTtsManifest[`${currentPersona}|${clean}`] || window.__emoTtsManifest[clean];
        if (mp3File && reqId === ttsReqCounter) {
          const audio = new Audio(`assets/tts_cache/${mp3File}`);
          currentAudio = audio;
          try {
            const ctx = ensureAudioCtx();
            const srcNode = ctx.createMediaElementSource(audio);
            analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            srcNode.connect(analyser);
            analyser.connect(ctx.destination);
            const dataArr = new Uint8Array(analyser.frequencyBinCount);
            const pumpStatic = () => {
              if (currentAudio !== audio || audio.paused || audio.ended) { stage.setVoiceLevel(0); return; }
              analyser.getByteFrequencyData(dataArr);
              let sum = 0;
              for (let i = 1; i < 24; i++) sum += dataArr[i];
              stage.setVoiceLevel(Math.min(1, (sum / 23) / 115));
              lipSyncRaf = requestAnimationFrame(pumpStatic);
            };
            audio.addEventListener('play', pumpStatic);
          } catch (_) {}
          audio.addEventListener('ended', () => { stage.setVoiceLevel(0); });
          await audio.play();
          return;
        }
      } catch (_) {}
      console.warn('Neural TTS unavailable:', err);
    }
  }

  // Unlock browser AudioContext autoplay on first click anywhere
  document.addEventListener('pointerdown', () => { ensureAudioCtx(); }, { once: true });

  // ---------------- UI Helpers ----------------
  function addLog(tag, msg) {
    const box = document.getElementById('logBox');
    const t = new Date().toTimeString().slice(0, 8);
    const row = document.createElement('div');
    row.className = 'log-row';
    row.innerHTML = `<span class="log-time">[${t}]</span><span class="log-hl">[${tag}]</span> ${msg}`;
    box.prepend(row);
    while (box.children.length > 35) box.removeChild(box.lastChild);
  }

  function updateVitalsUI() {
    const clamp = v => Math.max(0, Math.min(100, Math.round(v)));
    vitals.mood = clamp(vitals.mood);
    vitals.hunger = clamp(vitals.hunger);
    vitals.bond = clamp(vitals.bond);
    vitals.dizzy = clamp(vitals.dizzy);

    document.getElementById('valMood').textContent = `${vitals.mood}%`;
    document.getElementById('barMood').style.width = `${vitals.mood}%`;
    document.getElementById('valHunger').textContent = `${vitals.hunger}%`;
    document.getElementById('barHunger').style.width = `${vitals.hunger}%`;
    document.getElementById('valBond').textContent = `${vitals.bond}%`;
    document.getElementById('barBond').style.width = `${vitals.bond}%`;
    document.getElementById('valDizzy').textContent = `${vitals.dizzy}%`;
    document.getElementById('barDizzy').style.width = `${vitals.dizzy}%`;
  }

  function setActiveMoodUI(moodKey, opts = {}) {
    const info = stage.setMood(moodKey, opts);
    document.getElementById('moodChip').textContent = info.label;
    document.querySelectorAll('.m-btn[data-mood]').forEach(b => {
      b.classList.toggle('active', b.dataset.mood === moodKey);
    });
    sendToBoard('wio', `FACE:${info.faceCode}\n`);
    sendToBoard('grove', `OLED:${info.oledTag}\n`);
  }

  function setPersona(pKey, announce = false) {
    if (!PERSONAS[pKey]) return;
    currentPersona = pKey;
    document.querySelectorAll('.persona-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.persona === pKey);
    });
    if (announce) {
      const moodMap = { tsundere: 'playful', roast: 'angry', crybaby: 'sad' };
      setActiveMoodUI(moodMap[pKey]);
      sendToBoard('wio', `SFX:${pKey === 'roast' ? 2 : 1}\n`);
      const intro = pKey === 'tsundere' ? '哼哼，本奶龙切换到奶凶傲娇模式啦，不拿小饼干可哄不好我哦！'
                  : pKey === 'roast'    ? '嗷呜！气鼓鼓护食模式启动，谁敢乱摇我肚肚我就喷小火苗啦！'
                  : '呜哇……软糯哭包模式，你要轻轻摸我脑袋温柔一点嘛……';
      showSpeech(`【性格切换 · ${PERSONAS[pKey].name}】`, intro, 'PERSONA');
      unlockAchievement('soul');
    }
  }

  document.querySelectorAll('.persona-btn').forEach(btn => {
    btn.addEventListener('click', () => setPersona(btn.dataset.persona, true));
  });

  let typeTimer = null;
  function showSpeech(tagText, message, srcLabel) {
    document.getElementById('eventTag').textContent = tagText;
    document.getElementById('aiSourceTag').textContent = srcLabel;
    const el = document.getElementById('speechText');
    if (typeTimer) clearInterval(typeTimer);
    el.textContent = '';
    let idx = 0;
    typeTimer = setInterval(() => {
      idx += 2;
      el.textContent = message.slice(0, idx);
      if (idx >= message.length) clearInterval(typeTimer);
    }, 24);
    speakMilkyVoice(message);
  }

  // ---------------- DeepSeek API + Milky Nailong Brain ----------------
  async function generateAIReply(eventDesc, fallbackType, tagLabel) {
    const apiKey = (localStorage.getItem('emo_api_key') || '').trim();
    const apiUrl = (localStorage.getItem('emo_api_url') || 'https://api.deepseek.com/chat/completions').trim();
    const apiModel = (localStorage.getItem('emo_api_model') || 'deepseek-chat').trim();

    memoryList.push(eventDesc);
    if (memoryList.length > 3) memoryList.shift();
    document.getElementById('memoryHint').textContent = `最近记忆：${memoryList.join(' → ')}`;

    if (!apiKey) {
      const localLine = pickLocalLine(fallbackType);
      showSpeech(tagLabel, localLine, `NAILONG · ${PERSONAS[currentPersona].name}`);
      return;
    }

    document.getElementById('aiSourceTag').textContent = 'AI THINKING...';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);

    try {
      const sys = `${PERSONAS[currentPersona].prompt}
当前肚肚状态：心情${vitals.mood}%，饱食度${vitals.hunger}%，亲密度${vitals.bond}%，眩晕${vitals.dizzy}%。
过去互动记忆：${memoryList.join('；')}。
规则：只输出奶龙当场奶声奶气说的一句口语台词（严格控制在20到40个汉字内），软萌生动，绝不加引号或动作括号说明。`;

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: apiModel,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: `玩家刚刚对你做了：${eventDesc}。请用奶龙的口吻立即回应！` }
          ],
          max_tokens: 80,
          temperature: 0.9
        }),
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = (data.choices?.[0]?.message?.content || '').trim().replace(/^["“]|["”]$/g, '');
      if (!text) throw new Error('Empty');
      showSpeech(tagLabel, text, `AI · ${apiModel}`);
    } catch (_) {
      clearTimeout(timer);
      const localLine = pickLocalLine(fallbackType);
      showSpeech(tagLabel, localLine, 'NAILONG · 零延迟台词');
    }
  }

  // ---------------- 1.0s Multi-Sensory Fusion Engine ----------------
  let pendingActions = new Set();
  let pendingFeedPct = null;
  let fusionTimer = null;
  let cooldownUntil = 0;
  let lastHumanTime = Date.now();
  let revertMoodTimer = null;

  function scheduleMoodRevert(ms = 4200) {
    if (revertMoodTimer) clearTimeout(revertMoodTimer);
    revertMoodTimer = setTimeout(() => {
      if (Date.now() - lastHumanTime < 19000) {
        stage.setMood('grumpy');
        document.getElementById('moodChip').textContent = stage.MOODS.grumpy.label;
      }
    }, ms);
  }

  function queueSensoryAction(type, metaVal) {
    const now = Date.now();
    lastHumanTime = now;
    if (type !== 'feed' && type !== 'overfeed' && now < cooldownUntil && !fusionTimer) return;

    pendingActions.add(type);
    if (type === 'feed') pendingFeedPct = metaVal;

    if (pendingActions.size === 1) {
      if (type === 'shake') {
        stage.triggerShake(0.6);
        setActiveMoodUI('surprised');
        sendToBoard('wio', 'SFX:3\n');
        sendToBoard('grove', 'LED:2\n');
        playWebChime('shock');
      } else if (type === 'shout') {
        setActiveMoodUI(currentPersona === 'crybaby' ? 'sad' : 'angry');
        sendToBoard('wio', 'SFX:2\n');
        sendToBoard('grove', 'LED:2\n');
        playWebChime('angry');
      } else if (type === 'sun') {
        setActiveMoodUI('cool');
        sendToBoard('wio', 'SFX:1\n');
        sendToBoard('grove', 'LED:1\n');
        setTimeout(() => sendToBoard('grove', 'LED:0\n'), 800);
        playWebChime('happy');
      } else if (type === 'pat') {
        setActiveMoodUI('playful', { dark: true });
        sendToBoard('wio', 'SFX:1\n');
        playWebChime('happy');
      }
    }

    if (!fusionTimer) {
      const waitMs = (type === 'feed' || type === 'overfeed' || type === 'soul') ? 120 : 850;
      fusionTimer = setTimeout(flushSensoryFusion, waitMs);
    }
  }

  function flushSensoryFusion() {
    fusionTimer = null;
    cooldownUntil = Date.now() + 3200;

    const acts = Array.from(pendingActions);
    const feedAmt = pendingFeedPct ?? groveState.pot;
    pendingActions.clear();
    pendingFeedPct = null;

    if (acts.includes('pat') && (acts.includes('shake') || acts.includes('shout'))) {
      vitals.mood -= 15; vitals.dizzy += 35;
      updateVitalsUI();
      unlockAchievement('combo');
      setActiveMoodUI('surprised', { dark: true });
      stage.triggerShake(0.8);
      sendToBoard('wio', 'SFX:3\n');
      sendToBoard('grove', 'LED:2\nBEEP:2\n');
      addLog('复合暴击', '同时检测到【遮黑 + 摇晃/大吼】-> 触发隐藏彩蛋 #7 趁黑欺负龙！');
      generateAIReply('趁着天黑蒙住你的眼睛同时剧烈摇晃和大声吓唬你', 'combo', '⚡【复合感官暴击 · 趁黑欺负龙】');
      scheduleMoodRevert(4800);
      return;
    }

    if (acts.includes('overfeed') || (acts.includes('feed') && vitals.hunger >= 88 && feedAmt >= 25)) {
      vitals.mood -= 8; vitals.hunger = 100;
      updateVitalsUI();
      unlockAchievement('overfeed');
      setActiveMoodUI(currentPersona === 'crybaby' ? 'sad' : 'angry');
      sendToBoard('wio', 'SFX:2\n');
      sendToBoard('grove', 'BEEP:2\nLED:2\n');
      addLog('肚肚撑圆', `饱食度已满仍强行投喂 ${feedAmt}% -> 解锁 #6 肚肚撑圆啦`);
      generateAIReply(`在你的圆肚肚已经吃得饱饱的时候还强行塞了${feedAmt}%的饼干`, 'overfeed', '🫃【肚肚撑圆啦 · 塞不下咯】');
      scheduleMoodRevert(4500);
      return;
    }

    if (acts.includes('feed')) {
      const gain = Math.max(12, Math.round(feedAmt * 0.55));
      vitals.hunger += gain; vitals.mood += 10; vitals.bond += 8; vitals.dizzy = Math.max(0, vitals.dizzy - 15);
      updateVitalsUI();
      unlockAchievement('feed');
      setActiveMoodUI('eating');
      sendToBoard('wio', 'SFX:4\n');
      sendToBoard('grove', 'BEEP:1\n');
      addLog('定量投喂', `旋钮投喂 ${feedAmt}% 巧克力曲奇，肚肚饱食度 +${gain}%`);
      generateAIReply(`拧动食盆旋钮给你喂了${feedAmt}%香香脆脆的巧克力曲奇饼干`, 'feed', `🍪【喂饱小肚肚 · 分量 ${feedAmt}%】`);
      scheduleMoodRevert(4000);
      return;
    }

    if (acts.includes('shake')) {
      vitals.dizzy += 28; vitals.mood -= 6;
      updateVitalsUI();
      unlockAchievement('shake');
      addLog('体感震动', '检测到剧烈摇晃 / 拍击桌面 -> 肚肚摇成奶昔');
      generateAIReply('抓起你圆滚滚的身体剧烈摇晃', 'shake', '😳【摇成奶昔 · 瞳孔地震】');
      scheduleMoodRevert(4200);
      return;
    }

    if (acts.includes('shout')) {
      vitals.mood -= 8;
      updateVitalsUI();
      unlockAchievement('shout');
      addLog('声浪冲击', '检测到高分贝呼喊 -> 奶凶喷火反馈');
      generateAIReply('对着你的耳朵大声吼叫凶你', 'shout', '💢【凶本奶龙 · 奶凶喷火】');
      scheduleMoodRevert(4200);
      return;
    }

    if (acts.includes('sun')) {
      vitals.mood += 10; vitals.bond += 5;
      updateVitalsUI();
      unlockAchievement('sun');
      addLog('强光照射', '检测到手机手电筒强光 -> 戴上帅气墨镜');
      generateAIReply('打开手机手电筒给你暖洋洋地晒太阳', 'sun', '😎【亮晶晶墨镜 · 晒暖肚肚】');
      scheduleMoodRevert(4200);
      return;
    }

    if (acts.includes('pat')) {
      vitals.mood += 9; vitals.bond += 10; vitals.dizzy = Math.max(0, vitals.dizzy - 10);
      updateVitalsUI();
      unlockAchievement('pat');
      addLog('温柔摸头', '检测到手掌遮光抚摸脑袋 -> 亲密度上升');
      generateAIReply('伸出温暖的手掌轻轻摸了摸你软乎乎的大脑袋', 'pat', '😜【摸头安抚 · 软糯撒娇】');
      scheduleMoodRevert(4200);
      return;
    }

    if (acts.includes('soul')) {
      vitals.bond += 7; vitals.mood += 6;
      updateVitalsUI();
      unlockAchievement('soul');
      setActiveMoodUI('happy');
      sendToBoard('wio', 'SFX:1\n');
      addLog('按键逗弄', '玩家通过实体摇杆/双击按钮陪奶龙玩耍');
      generateAIReply('按下互动按钮主动逗你开心陪你玩', 'soul', '😆【陪奶龙玩耍 · 欢呼雀跃】');
      scheduleMoodRevert(4000);
    }
  }

  setInterval(() => {
    const idleMs = Date.now() - lastHumanTime;
    if (idleMs > 25000 && stage.getMood() !== 'sleepy') {
      setActiveMoodUI('sleepy');
      const line = pickLocalLine('idle');
      showSpeech('😪【肚肚打雷 · 吹鼻涕泡呼唤路人】', line, 'AUTO IDLE');
      lastHumanTime = Date.now() - 8000;
    }
    vitals.hunger = Math.max(10, vitals.hunger - 1);
    vitals.dizzy = Math.max(0, vitals.dizzy - 3);
    updateVitalsUI();
  }, 5000);

  // ---------------- GTA6 3D Open World Mode Integration ----------------
  let gtaMode = false;
  let gtaWorld = null;
  let lastGtaShoutMs = 0;

  const GTA_VOICE_LINES = {
    enter:        '哇塞！迈阿密海滩耶！快推摇杆带本奶龙去兜风抢跑车玩呀！',
    fire:         '嗷呜——喷火大招！看本奶龙把整条街的路障全轰上天！',
    car:          '嘿嘿，敞篷小跑车归本奶龙啦！坐稳咯，一脚油门冲呀！',
    police:       '哇啊警灯亮起来啦！快拧旋钮空投大曲奇帮本奶龙消掉通缉星嘛！',
    night:        '天黑请亮灯！罪恶都市霓虹夜景也太酷炫了吧！',
    sunny:        '墨镜一戴，零食拿来！这波日光浴本奶龙给你打一百分哦！',
    cookie_clear: '啊呜一口吃掉空投大曲奇！通缉清零，本奶龙又是守法好宝宝啦！'
  };

  function showGtaToast(msg, voiceKey) {
    const el = document.getElementById('gtaToast');
    if (el) el.textContent = msg;
    if (voiceKey && GTA_VOICE_LINES[voiceKey]) {
      speakMilkyVoice(GTA_VOICE_LINES[voiceKey]);
    }
  }

  function ensureGtaWorld() {
    if (gtaWorld) return gtaWorld;
    gtaWorld = window.createGTAWorld(
      document.getElementById('gtaViewport'),
      document.getElementById('gtaRadar'),
      {
        onHUD(hud) {
          const starsEl = document.getElementById('gtaStars');
          starsEl.textContent = '★'.repeat(hud.wanted) + '☆'.repeat(5 - hud.wanted);
          starsEl.classList.toggle('wanted', hud.wanted > 0);
          document.getElementById('gtaCash').textContent = `$ ${hud.score}`;

          const wBadge = document.getElementById('gtaWeatherBadge');
          wBadge.textContent = hud.weather === 'night'
            ? '🌃 VICE CITY · 罪恶都市霓虹夜'
            : (hud.weather === 'sunny' ? '🕶️ VICE CITY · 烈日墨镜加速模式' : '🌅 VICE CITY · 迈阿密粉紫落日');

          const hint = document.getElementById('gtaActionHint');
          if (hud.inCar) {
            hint.textContent = '🏎️ 驾驶敞篷跑车飙车中！Wio摇杆转向加速 ｜ C键/E: 下车 ｜ 大吼/B键: 车载喷火 ｜ Grove键: 空投消星曲奇';
          } else if (hud.nearCar) {
            hint.textContent = '✨ 已靠近粉色敞篷跑车！立即按【Wio 顶部 C 键】或键盘【E】跳进驾驶座飙车！';
          } else {
            hint.textContent = '🕹️ Wio摇杆/WASD: 3D奶龙奔跑 ｜ 靠近跑车按C键/E上车 ｜ 大吼/B键/F: 喷火轰飞全场 ｜ 遮光: 切霓虹夜景';
          }
        },
        onEvent(evType) {
          if (evType === 'car') {
            sendToBoard('wio', 'SFX:1\n');
            sendToBoard('grove', 'OLED:DRIVING V8 CAR!\nBEEP:1\n');
            showGtaToast('🏎️ 嘿嘿，粉色敞篷跑车归本奶龙啦！推摇杆全速狂飙！', 'car');
          } else if (evType === 'fire') {
            sendToBoard('wio', 'FIRE:1\n');
            sendToBoard('grove', 'LED:2\nOLED:DRAGON FIRE!!\n');
            showGtaToast('🔥 嗷呜——烈焰咆哮！周围路障全轰飞啦！', 'fire');
          } else if (evType === 'police') {
            sendToBoard('wio', 'FIRE:1\n');
            sendToBoard('grove', 'LED:2\nBEEP:2\nOLED:WANTED! COPS!!\n');
            showGtaToast('🚨 警星飙升！快拧 Grove 旋钮并单击按键空投大曲奇消星！', 'police');
          } else if (evType === 'night') {
            sendToBoard('grove', 'OLED:NEON NIGHT ON!\n');
            showGtaToast('🌃 光感遮暗触发：全城霓虹酒店夜景已点亮！', 'night');
          } else if (evType === 'sunny') {
            sendToBoard('grove', 'OLED:SUNNY TURBO!\n');
            showGtaToast('🕶️ 强光照射触发：3D 奶龙戴上黑金墨镜，移速提升 145%！', 'sunny');
          } else if (evType === 'cookie_clear') {
            sendToBoard('wio', 'SFX:4\n');
            sendToBoard('grove', 'BEEP:1\nOLED:WANTED CLEARED!\n');
            showGtaToast('🍪 吃掉空投巨型曲奇！通缉清零 + 巨大化变身 6 秒！', 'cookie_clear');
          }
        }
      }
    );
    return gtaWorld;
  }

  document.getElementById('btnToggle3D').addEventListener('click', e => {
    ensureAudioCtx();
    gtaMode = !gtaMode;
    document.querySelector('.main-grid').style.display = gtaMode ? 'none' : '';
    document.querySelector('.achieve-dock').style.display = gtaMode ? 'none' : '';
    document.getElementById('gtaSection').classList.toggle('open', gtaMode);

    if (gtaMode) {
      e.currentTarget.textContent = '🐾 返回电子宠物监护台';
      const gw = ensureGtaWorld();
      gw.start();
      sendToBoard('wio', 'MODE:3D\n');
      sendToBoard('grove', 'OLED:GTA6 VICE CITY!\n');
      showGtaToast('🌴 已进入 GTA6 迈阿密海滨大道！Wio 小屏已同步切换为 3D 奶龙行走视窗！', 'enter');
    } else {
      e.currentTarget.textContent = '🌴 进入 3D 开放世界 (GTA模式)';
      if (gtaWorld) gtaWorld.stop();
      sendToBoard('wio', 'MODE:PET\n');
      sendToBoard('grove', 'OLED:MOOD: READY!\n');
    }
  });

  document.getElementById('btnGtaCar').addEventListener('click', () => {
    ensureAudioCtx();
    if (gtaWorld) gtaWorld.toggleVehicleOrJump();
  });
  document.getElementById('btnGtaFire').addEventListener('click', () => {
    ensureAudioCtx();
    if (gtaWorld) gtaWorld.triggerFirebreath();
  });
  document.getElementById('btnGtaCookie').addEventListener('click', () => {
    ensureAudioCtx();
    if (gtaWorld) gtaWorld.airdropCookie(groveState.pot || 80);
  });
  document.getElementById('btnGtaNight').addEventListener('click', () => {
    ensureAudioCtx();
    if (!gtaWorld) return;
    const badge = document.getElementById('gtaWeatherBadge').textContent;
    if (badge.includes('落日')) gtaWorld.setWeather('night');
    else if (badge.includes('霓虹夜')) gtaWorld.setWeather('sunny');
    else gtaWorld.setWeather('sunset');
  });

  // ---------------- Zero-Click Backend SSE Bridge ----------------
  let sseActive = false;
  let serverRoles = { wio: null, grove: null, paused: false };

  const calib = {
    wioSamples: [], wioLight: null, wioMic: null,
    groveSamples: [], groveLight: null, groveSound: null
  };

  const wioState = { ax: 0, ay: 0, az: -1, mic: 0, light: 200, darkSince: 0 };
  const groveState = { pot: 50, sound: 0, light: 700, temp: 24, humi: 46, acc: 0, darkSince: 0 };

  function resetCalibration() {
    calib.wioSamples = []; calib.wioLight = null; calib.wioMic = null;
    calib.groveSamples = []; calib.groveLight = null; calib.groveSound = null;
    addLog('环境校准', '正在重新采集 1.2 秒现场灯光与底噪独立基准...');
  }

  function sendToBoard(target, cmdStr) {
    if (sseActive) {
      fetch('/api/cmd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, cmd: cmdStr })
      }).catch(() => {});
    }
  }

  function updatePortPills() {
    const pw = document.getElementById('pillWio');
    const pg = document.getElementById('pillGrove');
    pw.classList.toggle('online', !!serverRoles.wio);
    pg.classList.toggle('online', !!serverRoles.grove);
    document.getElementById('lblWio').textContent = serverRoles.wio
      ? `头部 Wio: 已在线 (${serverRoles.wio})`
      : (serverRoles.paused ? '头部 Wio: 已释放' : '头部 Wio: 扫描中...');
    document.getElementById('lblGrove').textContent = serverRoles.grove
      ? `猫窝 Grove: 已在线 (${serverRoles.grove})`
      : (serverRoles.paused ? '猫窝 Grove: 已释放' : '猫窝 Grove: 扫描中...');

    if (!serverRoles.wio) {
      stage.setHardwareGaze(0, 0, false);
    }
  }

  function handleWioLine(parts) {
    if (parts.length < 8) return;
    const ax = parseFloat(parts[1]) || 0;
    const ay = parseFloat(parts[2]) || 0;
    const az = parseFloat(parts[3]) || 0;
    const mic = parseInt(parts[4], 10) || 0;
    const light = parseInt(parts[5], 10) || 0;
    const key = parseInt(parts[6], 10) || 0;
    const joy = parseInt(parts[7], 10) || 0;

    wioState.ax = ax; wioState.ay = ay; wioState.az = az;
    wioState.mic = mic; wioState.light = light;

    let gx = Math.max(-1, Math.min(1, -ay * 1.6));
    let gy = Math.max(-1, Math.min(1, ax * 1.6));
    if (joy === 3) gx = -1; else if (joy === 4) gx = 1;
    if (joy === 1) gy = -1; else if (joy === 2) gy = 1;
    const isTiltedOrJoy = (Math.abs(gx) > 0.14 || Math.abs(gy) > 0.35 || joy !== 0);
    stage.setHardwareGaze(gx, gy, isTiltedOrJoy);

    if (calib.wioLight === null) {
      calib.wioSamples.push({ light, mic });
      if (calib.wioSamples.length >= 10) {
        calib.wioLight = Math.round(calib.wioSamples.reduce((s, x) => s + x.light, 0) / calib.wioSamples.length);
        calib.wioMic = Math.round(calib.wioSamples.reduce((s, x) => s + x.mic, 0) / calib.wioSamples.length);
        addLog('Wio校准完成', `Wio 独立基准 -> 背光=${calib.wioLight}, 麦峰=${calib.wioMic}`);
      }
      return;
    }

    document.getElementById('senWioLight').textContent = `${light} / ${calib.wioLight}`;
    document.getElementById('senWioMic').textContent = `${mic} / ${calib.wioMic}`;

    if (gtaMode && gtaWorld) {
      gtaWorld.setHardwareInput(joy, -ay, ax);
      if (joy === 5) gtaWorld.toggleVehicleOrJump();
      if (key !== 0) gtaWorld.handleHardwareKey(key);
      if (mic > Math.max(150, calib.wioMic + 125) && Date.now() - lastGtaShoutMs > 2200) {
        lastGtaShoutMs = Date.now();
        gtaWorld.triggerFirebreath();
      }
      if (light > Math.min(960, calib.wioLight + 145)) gtaWorld.setWeather('sunny');
      else if (calib.wioLight > 45 && light < calib.wioLight * 0.55) gtaWorld.setWeather('night');
      return;
    }

    if (key === 1) setPersona('tsundere', true);
    else if (key === 2) setPersona('roast', true);
    else if (key === 3) setPersona('crybaby', true);

    if (joy === 5) queueSensoryAction('soul');

    const mag = Math.sqrt(ax * ax + ay * ay + az * az);
    const shake = Math.abs(mag - 1.0);
    if (shake > 0.52) queueSensoryAction('shake');
    if (mic > Math.max(150, calib.wioMic + 125)) queueSensoryAction('shout');
    if (light > Math.min(960, calib.wioLight + 145)) queueSensoryAction('sun');

    if (calib.wioLight > 45 && light < calib.wioLight * 0.55) {
      if (!wioState.darkSince) wioState.darkSince = Date.now();
      else if (Date.now() - wioState.darkSince > 260) {
        wioState.darkSince = Date.now() + 1500;
        queueSensoryAction('pat');
      }
    } else {
      wioState.darkSince = 0;
    }
  }

  function handleGroveLine(parts) {
    if (parts.length < 8) return;
    const pot = parseInt(parts[1], 10) || 0;
    const sound = parseInt(parts[2], 10) || 0;
    const light = parseInt(parts[3], 10) || 0;
    const btn = parseInt(parts[4], 10) || 0;
    const temp = parseFloat(parts[5]) || 24.0;
    const humi = parseFloat(parts[6]) || 46.0;
    const acc = parseFloat(parts[7]) || 0.0;

    groveState.pot = pot; groveState.sound = sound; groveState.light = light;
    groveState.temp = temp; groveState.humi = humi; groveState.acc = acc;

    document.getElementById('senPot').textContent = `${pot}%`;
    document.getElementById('senEnv').textContent = `${temp.toFixed(1)}°C · ${acc.toFixed(2)}g`;

    if (calib.groveLight === null) {
      calib.groveSamples.push({ light, sound });
      if (calib.groveSamples.length >= 10) {
        calib.groveLight = Math.round(calib.groveSamples.reduce((s, x) => s + x.light, 0) / calib.groveSamples.length);
        calib.groveSound = Math.round(calib.groveSamples.reduce((s, x) => s + x.sound, 0) / calib.groveSamples.length);
        addLog('Grove校准完成', `Grove 独立基准 -> 顶光=${calib.groveLight}, 声浪=${calib.groveSound}`);
      }
      return;
    }

    document.getElementById('senGroveLight').textContent = `${light} / ${calib.groveLight}`;
    document.getElementById('senGroveSound').textContent = `${sound} / ${calib.groveSound}`;

    if (gtaMode && gtaWorld) {
      if (btn === 1) gtaWorld.airdropCookie(pot);
      else if (btn === 2) gtaWorld.toggleVehicleOrJump();
      else if (btn === 3) resetCalibration();

      if ((acc >= 0.35 || sound >= Math.max(780, calib.groveSound + 440)) && Date.now() - lastGtaShoutMs > 2200) {
        lastGtaShoutMs = Date.now();
        gtaWorld.triggerFirebreath();
      }
      if (light >= Math.min(975, calib.groveLight + 115)) gtaWorld.setWeather('sunny');
      else if (light <= calib.groveLight * 0.52) gtaWorld.setWeather('night');
      return;
    }

    if (btn === 1) queueSensoryAction('feed', pot);
    else if (btn === 2) queueSensoryAction('soul');
    else if (btn === 3) resetCalibration();

    if (acc >= 0.35) queueSensoryAction('shake');
    if (sound >= Math.max(780, calib.groveSound + 440)) queueSensoryAction('shout');
    if (light >= Math.min(975, calib.groveLight + 115)) queueSensoryAction('sun');

    if (light <= calib.groveLight * 0.52) {
      if (!groveState.darkSince) groveState.darkSince = Date.now();
      else if (Date.now() - groveState.darkSince > 260) {
        groveState.darkSince = Date.now() + 1500;
        queueSensoryAction('pat');
      }
    } else {
      groveState.darkSince = 0;
    }
  }

  function connectAutoBridge() {
    try {
      const es = new EventSource('/api/events');
      es.onopen = () => { sseActive = true; };
      es.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'status') {
            const prevW = serverRoles.wio;
            const prevG = serverRoles.grove;
            serverRoles = { wio: msg.wio, grove: msg.grove, paused: msg.paused };
            updatePortPills();
            if (!prevW && msg.wio) addLog('双板直连', `🟢 已自动连接【头部 Wio Terminal】(${msg.wio})`);
            if (!prevG && msg.grove) addLog('双板直连', `🟢 已自动连接【猫窝 Grove 底座】(${msg.grove})`);
          } else if (msg.type === 'line') {
            if (msg.role === 'wio') handleWioLine(msg.line.split(','));
            else if (msg.role === 'grove') handleGroveLine(msg.line.split(','));
          }
        } catch (_) {}
      };
    } catch (_) {}
  }
  connectAutoBridge();

  document.getElementById('btnConnect').addEventListener('click', () => {
    fetch('/api/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: false })
    }).then(() => {
      resetCalibration();
      addLog('自动重连', '已唤醒后台双串口扫描器，1.5 秒内自动绑定 COM 口...');
    });
  });

  document.getElementById('btnDisconnect').addEventListener('click', () => {
    fetch('/api/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: true })
    }).then(() => {
      addLog('串口已释放', '已暂停后台串口占用，现在可安全执行固件烧录。');
    });
  });

  // ---------------- Buttons & Modal Wiring ----------------
  document.getElementById('btnRecal').addEventListener('click', resetCalibration);

  document.getElementById('btnVoice').addEventListener('click', e => {
    voiceEnabled = !voiceEnabled;
    e.currentTarget.textContent = voiceEnabled ? '🔊 奶音: 开' : '🔇 奶音: 关';
    if (!voiceEnabled) stopCurrentSpeech();
  });

  document.querySelectorAll('.m-btn[data-mood]').forEach(btn => {
    btn.addEventListener('click', () => {
      lastHumanTime = Date.now();
      setActiveMoodUI(btn.dataset.mood);
    });
  });

  document.querySelectorAll('.m-btn[data-sim]').forEach(btn => {
    btn.addEventListener('click', () => {
      ensureAudioCtx();
      const s = btn.dataset.sim;
      if (s === 'combo') {
        pendingActions.add('pat');
        queueSensoryAction('shake');
      } else if (s === 'feed') {
        queueSensoryAction('feed', groveState.pot || 65);
      } else {
        queueSensoryAction(s);
      }
    });
  });

  stage.onPoke(() => {
    ensureAudioCtx();
    lastHumanTime = Date.now();
    queueSensoryAction('soul');
  });

  let tourTimer = null;
  const tourOrder = ['grumpy', 'happy', 'sad', 'angry', 'surprised', 'sleepy', 'playful', 'cool', 'eating'];
  let tourIdx = 0;
  document.getElementById('btnTour').addEventListener('click', e => {
    if (tourTimer) {
      clearInterval(tourTimer);
      tourTimer = null;
      e.currentTarget.textContent = '▶ 自动巡演';
    } else {
      e.currentTarget.textContent = '⏸ 停止巡演';
      tourTimer = setInterval(() => {
        tourIdx = (tourIdx + 1) % tourOrder.length;
        setActiveMoodUI(tourOrder[tourIdx]);
      }, 2200);
    }
  });

  document.getElementById('btnClearLog').addEventListener('click', () => {
    document.getElementById('logBox').innerHTML = '';
  });

  const modal = document.getElementById('modalSettings');
  document.getElementById('btnSettings').addEventListener('click', () => {
    document.getElementById('inpFishKey').value = localStorage.getItem('emo_fish_key') || '';
    document.getElementById('inpFishRef').value = localStorage.getItem('emo_fish_ref') || DEFAULT_FISH_NAILONG_ID;
    document.getElementById('selVoicePreset').value = localStorage.getItem('emo_voice_preset') || 'nailong_milky';
    document.getElementById('inpApiUrl').value = localStorage.getItem('emo_api_url') || 'https://api.deepseek.com/chat/completions';
    document.getElementById('inpApiModel').value = localStorage.getItem('emo_api_model') || 'deepseek-chat';
    document.getElementById('inpApiKey').value = localStorage.getItem('emo_api_key') || '';
    modal.classList.add('open');
  });

  document.getElementById('btnTestVoice').addEventListener('click', () => {
    // Temporarily save voice fields to audition right inside modal!
    localStorage.setItem('emo_fish_key', document.getElementById('inpFishKey').value.trim());
    localStorage.setItem('emo_fish_ref', document.getElementById('inpFishRef').value.trim() || DEFAULT_FISH_NAILONG_ID);
    localStorage.setItem('emo_voice_preset', document.getElementById('selVoicePreset').value);
    updateVoiceBadgeLabel();
    ensureAudioCtx();
    speakMilkyVoice('哼哼，我是超级无敌可爱的奶龙！圆滚滚的小肚肚打雷啦，快喂我吃香香的小饼干嘛！');
  });

  document.getElementById('btnCloseModal').addEventListener('click', () => modal.classList.remove('open'));
  document.getElementById('btnSaveModal').addEventListener('click', () => {
    localStorage.setItem('emo_fish_key', document.getElementById('inpFishKey').value.trim());
    localStorage.setItem('emo_fish_ref', document.getElementById('inpFishRef').value.trim() || DEFAULT_FISH_NAILONG_ID);
    localStorage.setItem('emo_voice_preset', document.getElementById('selVoicePreset').value);
    localStorage.setItem('emo_api_url', document.getElementById('inpApiUrl').value.trim());
    localStorage.setItem('emo_api_model', document.getElementById('inpApiModel').value.trim());
    localStorage.setItem('emo_api_key', document.getElementById('inpApiKey').value.trim());
    updateVoiceBadgeLabel();
    modal.classList.remove('open');
    addLog('配置已生效', localStorage.getItem('emo_fish_key') ? '🐉 已启用 Fish Audio 1:1 奶龙原声模型' : '🍼 已启用云端高拟真萌娃小奶音');
  });

  addLog('系统启动', 'EMO-BOX 3D 奶龙主控台已上线！彻底告别机械音，说话时小肚肚还会随语音节奏软萌Q弹！');
})();
