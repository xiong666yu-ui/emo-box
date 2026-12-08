#include <Arduino.h>
#include <SPI.h>
#include <Wire.h>
#include <TFT_eSPI.h>
#include <LIS3DHTR.h>
#include "poses_3d.h"
#include "walk3d_sprites.h"

// ================= HARDWARE OBJECTS =================
TFT_eSPI tft = TFT_eSPI();
TFT_eSprite spr = TFT_eSprite(&tft);
LIS3DHTR<TwoWire> lis;

static inline uint16_t rgb565(uint8_t r, uint8_t g, uint8_t b) {
  return ((uint16_t)(r & 0xF8) << 8) | ((uint16_t)(g & 0xFC) << 3) | (b >> 3);
}

const uint16_t COL_STAGE_SHADOW = rgb565(24, 34, 58);
const uint16_t COL_EYELID       = rgb565(246, 212, 68);
const uint16_t COL_LASH         = rgb565(76, 44, 18);
const uint16_t COL_STAR         = rgb565(255, 214, 52);
const uint16_t COL_TEAR         = rgb565(92, 198, 255);
const uint16_t COL_FLAME_SPARK  = rgb565(255, 132, 42);
const uint16_t COL_GLEAM        = rgb565(255, 240, 150);
const uint16_t COL_GRID_PINK    = rgb565(135, 38, 110);
const uint16_t COL_GRID_CYAN    = rgb565(28, 92, 128);
const uint16_t COL_SHADOW_3D    = rgb565(18, 22, 32);

// ================= OPERATING MODES =================
// 0 = 1:1 3D Pet Companion Mode | 1 = True-3D Walk & GTA Control Mode
uint8_t appMode = 0;

// Pet Mode state
uint8_t currentFace = 0;
bool webFaceOverride = false;
unsigned long faceUntilMs = 0;
unsigned long lastActiveMs = 0;
unsigned long lastLocalTrigMs = 0;
unsigned long darkStartMs = 0;

// 3D Walk Mode state
uint8_t walkDir = 0;     // 0=Front(Down), 1=Back(Up), 2=Left, 3=Right
float wio3dX = 160.0f;   // Screen X center (60..260)
float wio3dScale = 1.0f; // Depth scale (0.62 far .. 1.38 near)
float gridScrollX = 0.0f;
float gridScrollZ = 0.0f;
bool isWalkingNow = false;
unsigned long fireUntilMs = 0;

// ================= MICROSECOND BUZZER SFX ENGINE =================
struct ToneStep {
  uint16_t freq;
  uint16_t durMs;
};

const ToneStep SFX_HAPPY[] = {{587,55},{784,55},{988,65},{1175,110},{0,0}};
const ToneStep SFX_ANGRY[] = {{240,85},{0,25},{210,120},{0,0}};
const ToneStep SFX_SHOCK[] = {{920,45},{680,45},{520,45},{390,95},{0,0}};
const ToneStep SFX_EAT[]   = {{523,45},{0,25},{659,45},{0,25},{880,90},{0,0}};

const ToneStep* activeSfx = nullptr;
uint8_t sfxStepIdx = 0;
unsigned long sfxStepStartMs = 0;
unsigned long sfxLastToggleUs = 0;
bool sfxLevel = false;

void sfxPlay(uint8_t id) {
  if (id == 1) activeSfx = SFX_HAPPY;
  else if (id == 2) activeSfx = SFX_ANGRY;
  else if (id == 3) activeSfx = SFX_SHOCK;
  else if (id == 4) activeSfx = SFX_EAT;
  else return;
  sfxStepIdx = 0;
  sfxStepStartMs = millis();
  sfxLastToggleUs = micros();
  sfxLevel = false;
  digitalWrite(WIO_BUZZER, LOW);
}

void sfxUpdate() {
  if (!activeSfx) return;
  unsigned long nowMs = millis();
  uint16_t dur = activeSfx[sfxStepIdx].durMs;
  if (dur == 0) {
    activeSfx = nullptr;
    digitalWrite(WIO_BUZZER, LOW);
    return;
  }
  if (nowMs - sfxStepStartMs >= dur) {
    sfxStepIdx++;
    sfxStepStartMs = nowMs;
    if (activeSfx[sfxStepIdx].durMs == 0) {
      activeSfx = nullptr;
      digitalWrite(WIO_BUZZER, LOW);
      return;
    }
  }
  uint16_t f = activeSfx[sfxStepIdx].freq;
  if (f == 0) {
    digitalWrite(WIO_BUZZER, LOW);
  } else {
    unsigned long halfPeriodUs = 500000UL / f;
    unsigned long nowUs = micros();
    if (nowUs - sfxLastToggleUs >= halfPeriodUs) {
      sfxLastToggleUs = nowUs;
      sfxLevel = !sfxLevel;
      digitalWrite(WIO_BUZZER, sfxLevel ? HIGH : LOW);
    }
  }
}

// ================= SENSOR & INPUT STATE =================
bool imuReady = false;
float ax = 0.0f, ay = 0.0f, az = -1.0f;
int micPP = 0;
int lightVal = 200;
int baseLight = 200;
int baseMic = 35;

uint8_t latchedKey = 0;
uint8_t latchedJoy = 0;
uint8_t prevKey = 0;
uint8_t prevJoy = 0;
unsigned long joyPressStartMs = 0;
bool joyLongHandled = false;

float gazeX = 0.0f, gazeY = 0.0f;
unsigned long nextBlinkMs = 2600;
unsigned long blinkStartMs = 0;
bool blinking = false;

char rxBuf[32];
uint8_t rxLen = 0;
unsigned long lastSerialMs = 0;
unsigned long lastFrameMs = 0;

// ================= PET MODE 1:1 3D SPRITE RENDERER =================
void drawPose3D(uint8_t poseId, int dstX, int dstY) {
  if (poseId > 8) poseId = 0;
  const uint16_t* pal = POSES_3D[poseId].palette;
  const uint8_t* rle  = POSES_3D[poseId].rle;
  uint32_t len        = POSES_3D[poseId].rleLen;

  int x = 0, y = 0;
  for (uint32_t i = 0; i < len; i += 2) {
    uint8_t run = rle[i];
    uint8_t cIdx = rle[i + 1];
    uint16_t col = pal[cIdx];

    while (run > 0) {
      int remInRow = POSE_3D_W - x;
      int span = (run < remInRow) ? run : remInRow;
      if (cIdx != 0) {
        int sy = dstY + y;
        if (sy >= 0 && sy < 240) {
          spr.drawFastHLine(dstX + x, sy, span, col);
        }
      }
      x += span;
      run -= span;
      if (x >= POSE_3D_W) {
        x = 0;
        y++;
      }
    }
  }
}

void drawTinyStar(int cx, int cy, int r, uint16_t col) {
  spr.fillTriangle(cx, cy - r, cx - r / 2, cy + r / 3, cx + r / 2, cy + r / 3, col);
  spr.fillTriangle(cx, cy + r, cx - r / 2, cy - r / 3, cx + r / 2, cy - r / 3, col);
}

void renderPetScene(float t) {
  spr.fillSprite(POSE_BG_565);
  spr.fillEllipse(160, 228, 66, 8, COL_STAGE_SHADOW);

  float spd = (currentFace == 1) ? 7.5f : (currentFace == 2 ? 12.0f : (currentFace == 6 ? 1.5f : 2.6f));
  float amp = (currentFace == 1) ? 7.0f : (currentFace == 7 ? 4.5f : 2.8f);
  int by = (int)(-fabs(sin(t * spd)) * amp);
  int sx = 0;
  if (currentFace == 2 || currentFace == 3) sx = (int)(sin(t * 46.0f) * 3.0f);
  else if (currentFace == 4) sx = (int)(sin(t * 4.0f) * 3.0f);
  else if (currentFace == 0) sx = (int)(gazeX * 4.0f);

  int baseX = 60 + sx;
  int baseY = 22 + by;

  drawPose3D(currentFace, baseX, baseY);

  if (currentFace == 0) {
    if (blinking) {
      spr.fillEllipse(baseX + 75, baseY + 74, 11, 10, COL_EYELID);
      spr.fillEllipse(baseX + 120, baseY + 75, 11, 10, COL_EYELID);
      spr.drawFastHLine(baseX + 65, baseY + 75, 20, COL_LASH);
      spr.drawFastHLine(baseX + 110, baseY + 76, 20, COL_LASH);
    } else {
      int gx = (int)(gazeX * 3.0f);
      int gy = (int)(gazeY * 2.5f);
      spr.fillCircle(baseX + 72 + gx, baseY + 70 + gy, 2, 0xFFFF);
      spr.fillCircle(baseX + 117 + gx, baseY + 71 + gy, 2, 0xFFFF);
    }
  } else if (currentFace == 1) {
    int bob = (int)(sin(t * 7.0f) * 4.0f);
    drawTinyStar(36, 56 + bob, 7, COL_STAR);
    drawTinyStar(284, 62 - bob, 8, COL_STAR);
  } else if (currentFace == 2) {
    int rise = (int)(t * 45.0f) % 24;
    spr.fillCircle(baseX + 132, baseY + 18 - rise, 2, COL_FLAME_SPARK);
    spr.fillCircle(baseX + 142, baseY + 24 - ((rise + 12) % 24), 2, COL_STAR);
  } else if (currentFace == 5) {
    int sweep = ((int)(t * 36.0f) % 26) - 10;
    spr.drawLine(baseX + 68 + sweep, baseY + 80, baseX + 76 + sweep, baseY + 64, COL_GLEAM);
    spr.drawLine(baseX + 114 + sweep, baseY + 80, baseX + 122 + sweep, baseY + 64, COL_GLEAM);
  } else if (currentFace == 6) {
    int zf = (int)(t * 18.0f) % 22;
    spr.setTextColor(COL_STAR);
    spr.setTextSize(2);
    spr.setCursor(baseX + 146, baseY + 34 - zf / 2);
    spr.print("z");
    spr.setCursor(baseX + 166, baseY + 16 - zf);
    spr.print("Z");
  } else if (currentFace == 8) {
    int drop = (int)(t * 50.0f) % 36;
    spr.fillCircle(baseX + 46, baseY + 106 + drop, 3, COL_TEAR);
    spr.fillCircle(baseX + 138, baseY + 98 + ((drop + 18) % 36), 3, COL_TEAR);
  }

  spr.pushSprite(0, 0);
}

// ================= ZERO-RAM SCALED 3D WALK RENDERER (MODE:3D) =================
void drawWalk3DScaled(uint8_t frameId, int centerX, int footY, float scale) {
  if (frameId >= 12) frameId = 0;
  const uint16_t* pal = WALK_3D_FRAMES[frameId].palette;
  const uint8_t* rle  = WALK_3D_FRAMES[frameId].rle;
  uint32_t len        = WALK_3D_FRAMES[frameId].rleLen;

  int dstW = (int)(WALK3D_W * scale);
  int dstH = (int)(WALK3D_H * scale);
  int startX = centerX - dstW / 2;
  int startY = footY - dstH;

  int srcX = 0, srcY = 0;
  for (uint32_t i = 0; i < len; i += 2) {
    uint8_t run = rle[i];
    uint8_t cIdx = rle[i + 1];
    uint16_t col = pal[cIdx];

    while (run > 0) {
      int rem = WALK3D_W - srcX;
      int span = (run < rem) ? run : rem;
      if (cIdx != 0) {
        int dy0 = startY + (srcY * dstH) / WALK3D_H;
        int dy1 = startY + ((srcY + 1) * dstH) / WALK3D_H;
        if (dy1 <= dy0) dy1 = dy0 + 1;
        int dx0 = startX + (srcX * dstW) / WALK3D_W;
        int dx1 = startX + ((srcX + span) * dstW) / WALK3D_W;
        int wSpan = dx1 - dx0;
        if (wSpan < 1) wSpan = 1;

        for (int py = dy0; py < dy1; py++) {
          if (py >= 0 && py < 240) {
            spr.drawFastHLine(dx0, py, wSpan, col);
          }
        }
      }
      srcX += span;
      run -= span;
      if (srcX >= WALK3D_W) {
        srcX = 0;
        srcY++;
      }
    }
  }
}

void render3DWalkScene(float t, unsigned long now) {
  // Pure pitch-black 3D void + minimalist Vice-City 3D perspective floor lines!
  spr.fillSprite(0x0000);

  const int horizonY = 138;
  spr.drawFastHLine(0, horizonY, 320, COL_GRID_PINK);

  // Perspective rays from vanishing point (160, horizonY) shifting with gridScrollX
  float gxMod = fmod(gridScrollX, 40.0f);
  for (int i = -6; i <= 6; i++) {
    int bx = 160 + i * 48 - (int)gxMod;
    spr.drawLine(160, horizonY, bx, 239, COL_GRID_CYAN);
  }

  // Perspective horizontal depth lines scrolling with forward/backward movement!
  float gzPhase = fmod(gridScrollZ, 1.0f);
  if (gzPhase < 0) gzPhase += 1.0f;
  for (int k = 0; k < 6; k++) {
    float normZ = ((float)k + gzPhase) / 6.0f; // 0 (horizon) -> 1 (foreground)
    int ly = horizonY + (int)(normZ * normZ * 101.0f);
    if (ly > horizonY && ly < 240) {
      spr.drawFastHLine(0, ly, 320, (k >= 4) ? COL_GRID_PINK : COL_GRID_CYAN);
    }
  }

  // Select 3D walk cycle frame (0=idle, 1=left step, 2=right step)
  uint8_t stepIdx = 0;
  int hopY = 0;
  if (isWalkingNow) {
    uint8_t cyc = ((uint32_t)(t * 9.5f)) % 4;
    if (cyc == 1) stepIdx = 1;
    else if (cyc == 3) stepIdx = 2;
    else stepIdx = 0;
    hopY = (stepIdx != 0) ? -4 : 0;
  } else {
    hopY = (int)(sin(t * 3.5f) * 2.0f);
  }

  int footY = 148 + (int)((wio3dScale - 0.62f) * 108.0f);
  footY = constrain(footY, 152, 234);
  int cx = (int)wio3dX;

  // Ground contact shadow scaled by 3D depth
  int shRx = (int)(32.0f * wio3dScale);
  int shRy = max(3, (int)(6.0f * wio3dScale));
  spr.fillEllipse(cx, footY - 2, shRx, shRy, COL_SHADOW_3D);

  uint8_t frameId = walkDir * 3 + stepIdx;
  drawWalk3DScaled(frameId, cx, footY + hopY, wio3dScale);

  // Dragon Firebreath 3D Particle Stream if shouting / pressing B / Web FIRE:1!
  if ((long)(now - fireUntilMs) < 0) {
    int dirSign = (walkDir == 2) ? -1 : (walkDir == 3 ? 1 : 0);
    int mouthY = footY - (int)(58.0f * wio3dScale) + hopY;
    for (int p = 0; p < 5; p++) {
      float prog = fmod(t * 5.0f + p * 0.2f, 1.0f);
      int fx = cx + dirSign * (int)((22.0f + prog * 75.0f) * wio3dScale);
      int fy = mouthY + (walkDir == 0 ? (int)(prog * 35.0f) : (walkDir == 1 ? -(int)(prog * 35.0f) : (int)(sin(prog * 9.0f) * 6.0f)));
      int fr = max(3, (int)((6.0f + prog * 10.0f) * wio3dScale));
      spr.fillCircle(fx, fy, fr, (p & 1) ? COL_FLAME_SPARK : COL_STAR);
    }
  }

  // Minimal HUD tag in top-left corner
  spr.setTextColor(COL_STAR);
  spr.setTextSize(1);
  spr.setCursor(8, 6);
  spr.print("3D WALK [JOY:MOVE | C:CAR | B:FIRE]");

  spr.pushSprite(0, 0);
}

// ================= CALIBRATION & SERIAL =================
void calibrateBaseline() {
  long lSum = 0, mSum = 0;
  for (int i = 0; i < 10; i++) {
    lSum += analogRead(WIO_LIGHT);
    int mn = 1023, mx = 0;
    for (int j = 0; j < 32; j++) {
      int v = analogRead(WIO_MIC);
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    mSum += (mx - mn);
    delay(15);
  }
  baseLight = lSum / 10;
  baseMic = mSum / 10;
}

void triggerLocalFace(uint8_t face, uint16_t holdMs, uint8_t sfx) {
  if (webFaceOverride) return;
  currentFace = face;
  faceUntilMs = millis() + holdMs;
  lastActiveMs = millis();
  lastLocalTrigMs = millis();
  if (sfx > 0) sfxPlay(sfx);
}

void pollSerialCommands() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (rxLen > 0) {
        rxBuf[rxLen] = '\0';
        if (strncmp(rxBuf, "MODE:3D", 7) == 0) {
          appMode = 1;
          sfxPlay(1);
        } else if (strncmp(rxBuf, "MODE:PET", 8) == 0) {
          appMode = 0;
          sfxPlay(1);
        } else if (strncmp(rxBuf, "FIRE:", 5) == 0) {
          fireUntilMs = millis() + 1400;
          sfxPlay(2);
        } else if (strncmp(rxBuf, "FACE:", 5) == 0) {
          int f = atoi(rxBuf + 5);
          if (f >= 0 && f <= 8) {
            currentFace = (uint8_t)f;
            lastActiveMs = millis();
            if (f == 0) {
              webFaceOverride = false;
              faceUntilMs = 0;
            } else {
              webFaceOverride = true;
              faceUntilMs = millis() + 4200;
            }
          }
        } else if (strncmp(rxBuf, "SFX:", 4) == 0) {
          int s = atoi(rxBuf + 4);
          if (s >= 1 && s <= 4) sfxPlay((uint8_t)s);
        }
        rxLen = 0;
      }
    } else if (rxLen < sizeof(rxBuf) - 1) {
      rxBuf[rxLen++] = c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  // Wait 600ms for Windows USB CDC descriptor enumeration to complete cleanly
  // before turning on high-current LCD backlight, SPI DMA, and buzzer!
  delay(600);

  pinMode(WIO_MIC, INPUT);
  pinMode(WIO_LIGHT, INPUT);
  pinMode(WIO_BUZZER, OUTPUT);
  digitalWrite(WIO_BUZZER, LOW);

  pinMode(WIO_KEY_A, INPUT_PULLUP);
  pinMode(WIO_KEY_B, INPUT_PULLUP);
  pinMode(WIO_KEY_C, INPUT_PULLUP);
  pinMode(WIO_5S_UP, INPUT_PULLUP);
  pinMode(WIO_5S_DOWN, INPUT_PULLUP);
  pinMode(WIO_5S_LEFT, INPUT_PULLUP);
  pinMode(WIO_5S_RIGHT, INPUT_PULLUP);
  pinMode(WIO_5S_PRESS, INPUT_PULLUP);

  tft.begin();
  tft.setRotation(3);
  spr.setColorDepth(16);
  spr.createSprite(320, 240);

  Wire1.begin();
  lis.begin(Wire1);
  if (lis) {
    imuReady = true;
    lis.setOutputDataRate(LIS3DHTR_DATARATE_50HZ);
    lis.setFullScaleRange(LIS3DHTR_RANGE_2G);
  }

  renderPetScene(0.0f);
  calibrateBaseline();

  lastActiveMs = millis();
  sfxPlay(1);
}

void loop() {
  unsigned long now = millis();

  pollSerialCommands();
  sfxUpdate();

  if (imuReady) {
    ax = lis.getAccelerationX();
    ay = lis.getAccelerationY();
    az = lis.getAccelerationZ();
  }
  float accMag = sqrt(ax * ax + ay * ay + az * az);
  float shakeDelta = fabs(accMag - 1.0f);

  int mn = 1023, mx = 0;
  for (int i = 0; i < 32; i++) {
    int v = analogRead(WIO_MIC);
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  micPP = mx - mn;
  lightVal = analogRead(WIO_LIGHT);

  uint8_t curKey = 0;
  if (digitalRead(WIO_KEY_C) == LOW) curKey = 1;
  else if (digitalRead(WIO_KEY_B) == LOW) curKey = 2;
  else if (digitalRead(WIO_KEY_A) == LOW) curKey = 3;

  uint8_t curJoy = 0;
  if (digitalRead(WIO_5S_UP) == LOW) curJoy = 1;
  else if (digitalRead(WIO_5S_DOWN) == LOW) curJoy = 2;
  else if (digitalRead(WIO_5S_LEFT) == LOW) curJoy = 3;
  else if (digitalRead(WIO_5S_RIGHT) == LOW) curJoy = 4;
  else if (digitalRead(WIO_5S_PRESS) == LOW) curJoy = 5;

  if (curKey != 0 && prevKey == 0) {
    latchedKey = curKey;
    lastActiveMs = now;
    if (appMode == 1) {
      if (curKey == 2) { fireUntilMs = now + 1400; sfxPlay(2); }
      else sfxPlay(1);
    } else if (!webFaceOverride) {
      if (curKey == 1) triggerLocalFace(4, 2800, 1);
      else if (curKey == 2) triggerLocalFace(2, 2800, 2);
      else if (curKey == 3) triggerLocalFace(8, 2800, 3);
    }
  }
  prevKey = curKey;

  if (curJoy != 0 && prevJoy == 0) {
    latchedJoy = curJoy;
    lastActiveMs = now;
    if (curJoy == 5) {
      joyPressStartMs = now;
      joyLongHandled = false;
      if (appMode == 0 && !webFaceOverride) triggerLocalFace(1, 2600, 1);
      else if (appMode == 1) sfxPlay(1);
    }
  }
  if (curJoy == 5 && !joyLongHandled && (now - joyPressStartMs >= 1200)) {
    joyLongHandled = true;
    calibrateBaseline();
    sfxPlay(1);
  }
  prevJoy = curJoy;

  if (appMode == 1) {
    // Update 3D Walking Physics on Wio Screen!
    isWalkingNow = false;
    if (curJoy == 3) { // LEFT
      walkDir = 2;
      wio3dX = max(54.0f, wio3dX - 4.2f);
      gridScrollX -= 4.5f;
      isWalkingNow = true;
    } else if (curJoy == 4) { // RIGHT
      walkDir = 3;
      wio3dX = min(266.0f, wio3dX + 4.2f);
      gridScrollX += 4.5f;
      isWalkingNow = true;
    } else if (curJoy == 1) { // UP (Walk deeper into 3D space -> smaller!)
      walkDir = 1;
      wio3dScale = max(0.62f, wio3dScale - 0.022f);
      gridScrollZ += 0.07f;
      isWalkingNow = true;
    } else if (curJoy == 2) { // DOWN (Walk toward camera -> bigger!)
      walkDir = 0;
      wio3dScale = min(1.36f, wio3dScale + 0.022f);
      gridScrollZ -= 0.07f;
      isWalkingNow = true;
    }

    if (micPP > max(150, baseMic + 125)) {
      fireUntilMs = now + 1200;
    }
  } else {
    // Pet Mode Logic
    if (currentFace != 0 && currentFace != 6 && faceUntilMs > 0 && (long)(now - faceUntilMs) >= 0) {
      currentFace = 0;
      webFaceOverride = false;
      faceUntilMs = 0;
    }

    float targetGX = constrain(-ay * 1.6f, -1.0f, 1.0f);
    float targetGY = constrain(ax * 1.6f, -1.0f, 1.0f);
    if (curJoy == 3) targetGX = -1.0f;
    else if (curJoy == 4) targetGX = 1.0f;
    else if (curJoy == 1) targetGY = -1.0f;
    else if (curJoy == 2) targetGY = 1.0f;
    gazeX += (targetGX - gazeX) * 0.22f;
    gazeY += (targetGY - gazeY) * 0.22f;

    if (!webFaceOverride && (now - lastLocalTrigMs >= 1600)) {
      if (shakeDelta > 0.55f) triggerLocalFace(3, 2500, 3);
      else if (micPP > max(150, baseMic + 125)) triggerLocalFace(2, 2500, 2);
      else if (lightVal > min(960, baseLight + 145)) triggerLocalFace(5, 2500, 1);
      else if (lightVal < (baseLight * 55) / 100 && baseLight > 45) {
        if (darkStartMs == 0) darkStartMs = now;
        else if (now - darkStartMs >= 260) {
          darkStartMs = 0;
          triggerLocalFace(4, 2500, 1);
        }
      } else {
        darkStartMs = 0;
      }
    }

    if (shakeDelta > 0.18f || micPP > baseMic + 60) {
      lastActiveMs = now;
      if (currentFace == 6 && !webFaceOverride) currentFace = 0;
    }
    if (!webFaceOverride && currentFace == 0 && (now - lastActiveMs > 20000)) {
      currentFace = 6;
    }

    if (!blinking && now >= nextBlinkMs) {
      blinking = true;
      blinkStartMs = now;
      nextBlinkMs = now + random(2400, 5200);
    }
    if (blinking && (now - blinkStartMs >= 135)) {
      blinking = false;
    }
  }

  // Serial rate: 50ms (20Hz) in 3D Mode for ultra-snappy GTA control, 100ms in Pet Mode!
  uint16_t serialInterval = (appMode == 1) ? 50 : 100;
  if (now - lastSerialMs >= serialInterval) {
    lastSerialMs = now;
    uint8_t outKey = (latchedKey != 0) ? latchedKey : curKey;
    uint8_t outJoy = (latchedJoy != 0) ? latchedJoy : curJoy;
    latchedKey = 0;
    latchedJoy = 0;

    Serial.print("WIO,");
    Serial.print(ax, 2); Serial.print(',');
    Serial.print(ay, 2); Serial.print(',');
    Serial.print(az, 2); Serial.print(',');
    Serial.print(micPP); Serial.print(',');
    Serial.print(lightVal); Serial.print(',');
    Serial.print(outKey); Serial.print(',');
    Serial.println(outJoy);
  }

  if (now - lastFrameMs >= 33) {
    lastFrameMs = now;
    if (appMode == 1) render3DWalkScene(now * 0.001f, now);
    else renderPetScene(now * 0.001f);
  }
}
