#include <Arduino.h>
#include <Wire.h>
#include <avr/pgmspace.h>
#include <U8g2lib.h>
#include <SPL07-003.h>

// ================= PIN & I2C DEFINITIONS =================
#define PIN_LED    4
#define PIN_BUZZER 5
#define PIN_BTN    6
#define PIN_POT    A0
#define PIN_SOUND  A2
#define PIN_LIGHT  A6

#define ADDR_LIS3DHTR 0x19
#define ADDR_DHT20    0x38
#define ADDR_OLED     0x3C
#define ADDR_BARO     0x77

// 1-page buffer (128 bytes RAM) + ASCII restricted font = crisp graphics with >850B free RAM!
U8G2_SSD1306_128X64_NONAME_1_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);
SPL07_003 baro;

// ================= PET EXPRESSIONS =================
enum FaceState : uint8_t {
  FACE_IDLE = 0,
  FACE_HAPPY,
  FACE_ANGRY,
  FACE_DIZZY,
  FACE_PAT,
  FACE_COOL,
  FACE_SLEEP,
  FACE_EAT,
  FACE_PLAY,
  FACE_SHOCK,
  FACE_BREEZE,
  FACE_SING
};

// ================= 8-BIT MELODY SEQUENCER =================
struct Note {
  uint16_t freq;
  uint16_t dur;
};

const Note MEL_BOOT[] PROGMEM    = {{523,70},{659,70},{784,70},{1047,140},{0,0}};
const Note MEL_PAT[] PROGMEM     = {{440,55},{523,55},{587,65},{659,90},{0,0}};
const Note MEL_COOL[] PROGMEM    = {{784,55},{988,55},{1175,55},{1568,130},{0,0}};
const Note MEL_FEED[] PROGMEM    = {{587,50},{0,30},{659,50},{0,30},{880,110},{0,0}};
const Note MEL_PLAY[] PROGMEM    = {{880,60},{1175,60},{988,60},{1319,120},{0,0}};
const Note MEL_DIZZY[] PROGMEM   = {{880,50},{740,50},{622,50},{494,90},{0,0}};
const Note MEL_ANGRY[] PROGMEM   = {{262,90},{0,30},{247,130},{0,0}};
const Note MEL_BREEZE[] PROGMEM  = {{1047,45},{1319,45},{1568,75},{0,0}};

const Note* currentMelody = nullptr;
uint8_t melodyIdx = 0;
unsigned long noteStartMs = 0;
uint16_t currentNoteDur = 0;
bool isMuted = false;

void playMelodyP(const Note* mel) {
  if (isMuted) return;
  currentMelody = mel;
  melodyIdx = 0;
  Note n;
  memcpy_P(&n, &currentMelody[0], sizeof(Note));
  if (n.dur == 0) {
    currentMelody = nullptr;
    noTone(PIN_BUZZER);
    return;
  }
  if (n.freq > 0) tone(PIN_BUZZER, n.freq, n.dur);
  else noTone(PIN_BUZZER);
  noteStartMs = millis();
  currentNoteDur = n.dur;
}

void updateMelody(unsigned long now) {
  if (!currentMelody) return;
  if (now - noteStartMs >= currentNoteDur + 12) {
    melodyIdx++;
    Note n;
    memcpy_P(&n, &currentMelody[melodyIdx], sizeof(Note));
    if (n.dur == 0) {
      currentMelody = nullptr;
      noTone(PIN_BUZZER);
      return;
    }
    if (n.freq > 0 && !isMuted) tone(PIN_BUZZER, n.freq, n.dur);
    else noTone(PIN_BUZZER);
    noteStartMs = now;
    currentNoteDur = n.dur;
  }
}

// ================= LED STATE MACHINE =================
uint8_t ledMode = 0;
uint8_t ledBlinkRem = 0;
unsigned long ledTickMs = 0;
bool ledPinState = false;

void triggerLedBlink(uint8_t flashes) {
  if (ledMode == 1) return;
  ledMode = 2;
  ledBlinkRem = flashes * 2;
  ledTickMs = millis();
  ledPinState = true;
  digitalWrite(PIN_LED, HIGH);
}

void triggerLedPulse(uint16_t ms) {
  if (ledMode == 1 || ledMode == 2) return;
  ledMode = 3;
  ledTickMs = millis() + ms;
  digitalWrite(PIN_LED, HIGH);
}

void updateLed(unsigned long now) {
  if (ledMode == 2) {
    if (now - ledTickMs >= 70) {
      ledTickMs = now;
      ledPinState = !ledPinState;
      digitalWrite(PIN_LED, ledPinState ? HIGH : LOW);
      if (ledBlinkRem > 0) ledBlinkRem--;
      if (ledBlinkRem == 0) {
        ledMode = 0;
        digitalWrite(PIN_LED, LOW);
      }
    }
  } else if (ledMode == 3) {
    if ((long)(now - ledTickMs) >= 0) {
      ledMode = 0;
      digitalWrite(PIN_LED, LOW);
    }
  }
}

// ================= CLAP / TAP ECHO RHYTHM ENGINE =================
unsigned long tapTimes[5];
uint8_t tapCount = 0;
bool echoPlaying = false;
uint8_t echoIdx = 0;
unsigned long echoNextMs = 0;
const uint16_t ECHO_NOTES[5] PROGMEM = {523, 659, 784, 1047, 880};

// ================= SENSOR & UI GLOBALS =================
int potPct = 50;
int soundPP = 0;
int lightVal = 500;
int baseLight = 600;
int baseSound = 120;

float tempC = 25.0f;
float humiPct = 50.0f;
float pressHpa = 955.0f;
float basePress = 955.0f;
bool baroOk = false;

float ax = 0.0f, ay = 0.0f, az = 1.0f;
float baseAccMag = 1.0f;
float accDelta = 0.0f;
bool lisOk = false;

uint8_t latchedBtnCode = 0;

bool btnLastRaw = false;
bool btnStable = false;
unsigned long btnDebounceMs = 0;
unsigned long btnPressStartMs = 0;
bool btnLongHandled = false;
uint8_t clickPending = 0;
unsigned long firstClickReleaseMs = 0;

uint8_t oledPage = 0;
FaceState currentFace = FACE_IDLE;
unsigned long faceExpireMs = 0;
unsigned long lastInteractMs = 0;
unsigned long lastLocalTrigMs = 0;
uint8_t animFrame = 0;

char moodBanner[19] = "MOOD: READY!";
char eventToast[19] = "";
unsigned long toastExpireMs = 0;

uint8_t waveBuf[34];
uint8_t waveHead = 0;

char rxBuf[36];
uint8_t rxLen = 0;

unsigned long lastSerialMs = 0;
unsigned long lastOledMs = 0;
unsigned long lastBaroMs = 0;
unsigned long dhtTrigMs = 0;
bool dhtWaiting = false;

// ================= LOW-LEVEL I2C DRIVERS =================
bool initLIS3DHTR() {
  Wire.beginTransmission(ADDR_LIS3DHTR);
  if (Wire.endTransmission() != 0) return false;
  Wire.beginTransmission(ADDR_LIS3DHTR);
  Wire.write(0x20);
  Wire.write(0x57);
  Wire.endTransmission();
  Wire.beginTransmission(ADDR_LIS3DHTR);
  Wire.write(0x23);
  Wire.write(0x88);
  Wire.endTransmission();
  delay(15);
  return true;
}

void readLIS3DHTR() {
  if (!lisOk) return;
  Wire.beginTransmission(ADDR_LIS3DHTR);
  Wire.write(0x28 | 0x80);
  if (Wire.endTransmission(false) != 0) return;
  if (Wire.requestFrom((uint8_t)ADDR_LIS3DHTR, (uint8_t)6) == 6) {
    int16_t rx = (int16_t)(Wire.read() | ((uint16_t)Wire.read() << 8));
    int16_t ry = (int16_t)(Wire.read() | ((uint16_t)Wire.read() << 8));
    int16_t rz = (int16_t)(Wire.read() | ((uint16_t)Wire.read() << 8));
    ax = rx / 16384.0f;
    ay = ry / 16384.0f;
    az = rz / 16384.0f;
    float mag = sqrt(ax * ax + ay * ay + az * az);
    if (baseAccMag > 0.1f) {
      accDelta = fabs(mag / baseAccMag - 1.0f);
    }
  }
}

void updateDHT20(unsigned long now) {
  if (!dhtWaiting) {
    if (now - dhtTrigMs >= 2000) {
      Wire.beginTransmission(ADDR_DHT20);
      Wire.write(0xAC);
      Wire.write(0x33);
      Wire.write(0x00);
      Wire.endTransmission();
      dhtWaiting = true;
      dhtTrigMs = now;
    }
  } else if (now - dhtTrigMs >= 85) {
    dhtWaiting = false;
    if (Wire.requestFrom((uint8_t)ADDR_DHT20, (uint8_t)6) == 6) {
      uint8_t st = Wire.read();
      uint8_t h1 = Wire.read();
      uint8_t h2 = Wire.read();
      uint8_t hm = Wire.read();
      uint8_t t1 = Wire.read();
      uint8_t t2 = Wire.read();
      if ((st & 0x80) == 0) {
        uint32_t rawH = ((uint32_t)h1 << 12) | ((uint32_t)h2 << 4) | (hm >> 4);
        uint32_t rawT = (((uint32_t)(hm & 0x0F)) << 16) | ((uint32_t)t1 << 8) | t2;
        humiPct = (float)rawH * 100.0f / 1048576.0f;
        tempC = ((float)rawT * 200.0f / 1048576.0f) - 50.0f;
      }
    }
  }
}

bool initBarometer() {
  Wire.beginTransmission(ADDR_BARO);
  Wire.write(0x0D);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)ADDR_BARO, (uint8_t)1) != 1) return false;
  uint8_t chipId = Wire.read();
  if (!baro.begin(ADDR_BARO, &Wire, chipId)) return false;
  baro.setPressureConfig(SPL07_16HZ, SPL07_8SAMPLES);
  baro.setTemperatureConfig(SPL07_4HZ, SPL07_1SAMPLE);
  baro.setMode(SPL07_CONT_PRES_TEMP);
  return true;
}

void setFaceP(FaceState f, uint16_t holdMs, PGM_P toastP) {
  currentFace = f;
  faceExpireMs = millis() + holdMs;
  lastInteractMs = millis();
  if (toastP) {
    strncpy_P(eventToast, toastP, 18);
    eventToast[18] = '\0';
    toastExpireMs = millis() + holdMs;
  }
}

void calibrateBaseline() {
  long lSum = 0, sSum = 0;
  float mSum = 0.0f;
  for (uint8_t i = 0; i < 8; i++) {
    lSum += analogRead(PIN_LIGHT);
    int sMin = 1023, sMax = 0;
    for (uint8_t j = 0; j < 25; j++) {
      int v = analogRead(PIN_SOUND);
      if (v < sMin) sMin = v;
      if (v > sMax) sMax = v;
    }
    sSum += (sMax - sMin);
    if (lisOk) {
      readLIS3DHTR();
      mSum += sqrt(ax * ax + ay * ay + az * az);
    }
    delay(15);
  }
  baseLight = lSum / 8;
  baseSound = sSum / 8;
  if (lisOk && mSum > 0.5f) baseAccMag = mSum / 8.0f;
  if (baroOk) {
    double p = baro.readPressure();
    if (p > 2000.0) p /= 100.0;
    if (p > 300.0 && p < 1200.0) {
      pressHpa = (float)p;
      basePress = pressHpa;
    }
  }
}

// ================= BUTTON & RHYTHM PROCESSING =================
void updateButton(unsigned long now) {
  bool raw = (digitalRead(PIN_BTN) == HIGH);
  if (raw != btnLastRaw) {
    btnDebounceMs = now;
    btnLastRaw = raw;
  }
  if (now - btnDebounceMs >= 25) {
    if (raw != btnStable) {
      btnStable = raw;
      if (btnStable) {
        btnPressStartMs = now;
        btnLongHandled = false;
      } else if (!btnLongHandled) {
        clickPending++;
        firstClickReleaseMs = now;
      }
    }
  }

  if (btnStable && !btnLongHandled && (now - btnPressStartMs >= 1000)) {
    btnLongHandled = true;
    clickPending = 0;
    if (potPct <= 3) {
      isMuted = !isMuted;
      if (!isMuted) playMelodyP(MEL_PAT);
      setFaceP(FACE_HAPPY, 1800, isMuted ? PSTR(">> MUTED ON [M]") : PSTR(">> SOUND ON!"));
    } else {
      oledPage = (oledPage == 0) ? 1 : 0;
      calibrateBaseline();
      latchedBtnCode = 3;
      playMelodyP(MEL_BREEZE);
      triggerLedBlink(2);
      setFaceP(FACE_HAPPY, 1800, PSTR(">> RECALIBRATED!"));
    }
  }

  if (clickPending > 0 && !btnStable) {
    if (clickPending >= 2) {
      clickPending = 0;
      latchedBtnCode = 2;
      playMelodyP(MEL_PLAY);
      triggerLedBlink(3);
      setFaceP(FACE_PLAY, 2600, PSTR(">> PLAY CALL! *"));
    } else if (now - firstClickReleaseMs >= 290) {
      clickPending = 0;
      latchedBtnCode = 1;
      playMelodyP(MEL_FEED);
      triggerLedPulse(450);
      strcpy_P(eventToast, PSTR(">> FED "));
      itoa(potPct, eventToast + 7, 10);
      strcat_P(eventToast, PSTR("% YUM!"));
      currentFace = FACE_EAT;
      faceExpireMs = now + 2600;
      toastExpireMs = now + 2600;
      lastInteractMs = now;
    }
  }
}

void updateReactiveSenses(unsigned long now) {
  if (echoPlaying) {
    if ((long)(now - echoNextMs) >= 0) {
      uint16_t f = pgm_read_word(&ECHO_NOTES[echoIdx % 5]);
      if (!isMuted) tone(PIN_BUZZER, f, 95);
      triggerLedPulse(85);
      echoIdx++;
      if (echoIdx >= tapCount) {
        echoPlaying = false;
        tapCount = 0;
      } else {
        unsigned long gap = tapTimes[echoIdx] - tapTimes[echoIdx - 1];
        if (gap < 130) gap = 130;
        if (gap > 800) gap = 800;
        echoNextMs = now + gap;
      }
    }
    return;
  }

  int soundThresh = baseSound + 210;
  if (soundThresh < 300) soundThresh = 300;
  bool isSharpBeat = (soundPP > soundThresh && soundPP < 820) || (accDelta > 0.16f && accDelta < 0.36f);
  if (isSharpBeat) {
    if (tapCount == 0 || (now - tapTimes[tapCount - 1] >= 160 && now - tapTimes[tapCount - 1] <= 720)) {
      if (tapCount < 5) {
        tapTimes[tapCount++] = now;
        triggerLedPulse(45);
      }
    }
  }
  if (tapCount > 0 && (now - tapTimes[tapCount - 1] > 740)) {
    if (tapCount >= 2) {
      echoPlaying = true;
      echoIdx = 0;
      echoNextMs = now + 80;
      setFaceP(FACE_SING, 2800, PSTR(">> ECHO RHYTHM ~"));
      return;
    } else {
      tapCount = 0;
    }
  }

  if (now - lastLocalTrigMs < 1600) return;

  if (accDelta >= 0.36f) {
    lastLocalTrigMs = now;
    tapCount = 0;
    playMelodyP(MEL_DIZZY);
    triggerLedBlink(4);
    setFaceP(FACE_DIZZY, 2600, PSTR(">> DIZZY SHAKE!!"));
    return;
  }
  if (soundPP >= 820 || soundPP > baseSound + 480) {
    lastLocalTrigMs = now;
    tapCount = 0;
    playMelodyP(MEL_ANGRY);
    triggerLedBlink(3);
    setFaceP(FACE_SHOCK, 2200, PSTR(">> TOO LOUD! >_<"));
    return;
  }
  int sunThresh = baseLight + 115;
  if (sunThresh > 975) sunThresh = 975;
  if (lightVal >= sunThresh) {
    lastLocalTrigMs = now;
    playMelodyP(MEL_COOL);
    triggerLedPulse(300);
    setFaceP(FACE_COOL, 2500, PSTR(">> SUNBATH COOL!"));
    return;
  }
  int patThresh = (baseLight * 52) / 100;
  if (patThresh < 80) patThresh = 80;
  if (lightVal <= patThresh) {
    lastLocalTrigMs = now;
    playMelodyP(MEL_PAT);
    triggerLedPulse(300);
    setFaceP(FACE_PAT, 2400, PSTR(">> PAT HEAD PURR~"));
    return;
  }
}

// ================= SERIAL COMMAND PARSER =================
void handleSerialCommand(char* line) {
  if (strncmp_P(line, PSTR("LED:"), 4) == 0) {
    int v = atoi(line + 4);
    if (v == 0) { ledMode = 0; digitalWrite(PIN_LED, LOW); }
    else if (v == 1) { ledMode = 1; digitalWrite(PIN_LED, HIGH); }
    else if (v == 2) { ledMode = 0; triggerLedBlink(5); }
  } else if (strncmp_P(line, PSTR("BEEP:"), 5) == 0) {
    int v = atoi(line + 5);
    if (v == 1) playMelodyP(MEL_PAT);
    else if (v == 2) playMelodyP(MEL_ANGRY);
  } else if (strncmp_P(line, PSTR("OLED:"), 5) == 0) {
    strncpy(moodBanner, line + 5, 18);
    moodBanner[18] = '\0';
    lastInteractMs = millis();
    if (strstr_P(moodBanner, PSTR("ANGRY")) || strstr_P(moodBanner, PSTR("MAD"))) setFaceP(FACE_ANGRY, 3000, nullptr);
    else if (strstr_P(moodBanner, PSTR("DIZZY"))) setFaceP(FACE_DIZZY, 3000, nullptr);
    else if (strstr_P(moodBanner, PSTR("COOL")) || strstr_P(moodBanner, PSTR("SUN"))) setFaceP(FACE_COOL, 3000, nullptr);
    else if (strstr_P(moodBanner, PSTR("HAPPY")) || strstr_P(moodBanner, PSTR("LOVE"))) setFaceP(FACE_HAPPY, 3000, nullptr);
  }
}

void pollSerialRx() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (rxLen > 0) {
        rxBuf[rxLen] = '\0';
        handleSerialCommand(rxBuf);
        rxLen = 0;
      }
    } else if (rxLen < sizeof(rxBuf) - 1) {
      rxBuf[rxLen++] = c;
    }
  }
}

// ================= OLED PIXEL PET RENDERER =================
void drawCyberPetAvatar(FaceState face, uint8_t frame) {
  int earBounce = (frame & 1) ? 0 : 1;
  u8g2.drawTriangle(6, 20 + earBounce, 13, 11 + earBounce, 19, 20 + earBounce);
  u8g2.drawTriangle(31, 20 + earBounce, 37, 11 + earBounce, 44, 20 + earBounce);
  u8g2.drawRFrame(4, 19, 42, 32, 6);

  int px = constrain((int)(ax * 4.0f), -2, 2);
  int py = constrain((int)(ay * 4.0f), -2, 2);

  switch (face) {
    case FACE_IDLE: {
      if ((frame % 16) == 0) {
        u8g2.drawHLine(11, 33, 9);
        u8g2.drawHLine(30, 33, 9);
      } else {
        u8g2.drawRBox(11 + px, 28 + py, 9, 10, 2);
        u8g2.drawRBox(30 + px, 28 + py, 9, 10, 2);
        u8g2.setDrawColor(0);
        u8g2.drawBox(13 + px, 30 + py, 2, 2);
        u8g2.drawBox(32 + px, 30 + py, 2, 2);
        u8g2.setDrawColor(1);
      }
      u8g2.drawLine(21, 43, 25, 45);
      u8g2.drawLine(25, 45, 29, 43);
      break;
    }
    case FACE_PAT:
    case FACE_HAPPY: {
      u8g2.drawLine(11, 34, 15, 29); u8g2.drawLine(15, 29, 19, 34);
      u8g2.drawLine(30, 34, 34, 29); u8g2.drawLine(34, 29, 38, 34);
      u8g2.drawHLine(8, 39, 4);
      u8g2.drawHLine(38, 39, 4);
      u8g2.drawLine(20, 42, 25, 46); u8g2.drawLine(25, 46, 30, 42);
      int hy = (frame & 1) ? 12 : 14;
      u8g2.drawBox(45, hy, 2, 2); u8g2.drawBox(48, hy, 2, 2);
      u8g2.drawBox(45, hy + 2, 5, 2); u8g2.drawPixel(47, hy + 4);
      break;
    }
    case FACE_COOL: {
      u8g2.drawHLine(6, 29, 38);
      u8g2.drawBox(9, 30, 13, 8);
      u8g2.drawBox(28, 30, 13, 8);
      u8g2.setDrawColor(0);
      u8g2.drawLine(11, 36, 16, 31);
      u8g2.drawLine(30, 36, 35, 31);
      u8g2.setDrawColor(1);
      u8g2.drawLine(20, 44, 29, 42);
      break;
    }
    case FACE_PLAY: {
      u8g2.drawHLine(11, 32, 9); u8g2.drawVLine(15, 28, 9);
      u8g2.drawHLine(30, 32, 9); u8g2.drawVLine(34, 28, 9);
      u8g2.drawDisc(25, 43, (frame & 1) ? 4 : 3);
      break;
    }
    case FACE_EAT: {
      u8g2.drawRBox(12, 27, 7, 7, 1);
      u8g2.drawRBox(31, 27, 7, 7, 1);
      if (frame & 1) u8g2.drawDisc(25, 42, 5);
      else u8g2.drawHLine(20, 42, 10);
      break;
    }
    case FACE_DIZZY: {
      u8g2.drawLine(11, 28, 19, 36); u8g2.drawLine(19, 28, 11, 36);
      u8g2.drawLine(30, 28, 38, 36); u8g2.drawLine(38, 28, 30, 36);
      u8g2.drawLine(18, 44, 22, 41); u8g2.drawLine(22, 41, 27, 45); u8g2.drawLine(27, 45, 31, 42);
      break;
    }
    case FACE_ANGRY:
    case FACE_SHOCK: {
      u8g2.drawLine(10, 26, 20, 30);
      u8g2.drawLine(40, 26, 30, 30);
      u8g2.drawFrame(12, 30, 8, 7);
      u8g2.drawFrame(30, 30, 8, 7);
      u8g2.drawFrame(21, 41, 8, 5);
      break;
    }
    case FACE_BREEZE: {
      u8g2.drawHLine(11, 32, 8); u8g2.drawPixel(19, 31);
      u8g2.drawHLine(30, 32, 8); u8g2.drawPixel(38, 31);
      u8g2.drawCircle(25, 43, 2);
      int wx = (frame * 4) % 10;
      u8g2.drawHLine(1 + wx, 25, 5);
      u8g2.drawHLine(3 + wx, 37, 6);
      break;
    }
    case FACE_SING: {
      u8g2.drawRBox(12, 28, 7, 8, 2);
      u8g2.drawRBox(31, 28, 7, 8, 2);
      u8g2.drawCircle(25, 43, (frame & 1) ? 4 : 2);
      int ny = (frame & 1) ? 13 : 16;
      u8g2.drawBox(46, ny + 4, 3, 2);
      u8g2.drawVLine(48, ny, 5);
      u8g2.drawHLine(48, ny, 3);
      break;
    }
    case FACE_SLEEP:
    default: {
      u8g2.drawHLine(11, 34, 8);
      u8g2.drawHLine(30, 34, 8);
      u8g2.drawPixel(25, 43);
      u8g2.setCursor(43, (frame & 1) ? 16 : 14);
      u8g2.print('z');
      break;
    }
  }
}

void renderOled(unsigned long now) {
  FaceState activeFace = currentFace;
  if (activeFace != FACE_IDLE && (long)(now - faceExpireMs) >= 0) {
    currentFace = FACE_IDLE;
    activeFace = FACE_IDLE;
  }
  if (activeFace == FACE_IDLE && (now - lastInteractMs > 20000)) {
    activeFace = FACE_SLEEP;
  }

  u8g2.firstPage();
  do {
    u8g2.setFont(u8g2_font_6x10_tr);
    if (oledPage == 0) {
      u8g2.drawBox(0, 0, 128, 10);
      u8g2.setDrawColor(0);
      u8g2.setCursor(2, 8);
      u8g2.print(F("EMO-NEST "));
      u8g2.print(tempC, 1);
      u8g2.print(F("C "));
      u8g2.print((int)humiPct);
      u8g2.print('%');
      if (isMuted) u8g2.print(F(" M"));
      u8g2.setDrawColor(1);

      drawCyberPetAvatar(activeFace, animFrame);

      u8g2.setCursor(52, 21);
      u8g2.print(F("FOOD: "));
      u8g2.print(potPct);
      u8g2.print('%');
      u8g2.drawFrame(52, 23, 72, 8);
      int barW = (potPct * 68) / 100;
      if (barW > 0) u8g2.drawBox(54, 25, barW, 4);

      u8g2.drawFrame(52, 33, 72, 18);
      for (uint8_t i = 0; i < 33; i++) {
        uint8_t idx1 = (waveHead + i) % 34;
        uint8_t idx2 = (waveHead + i + 1) % 34;
        u8g2.drawLine(54 + i * 2, 49 - waveBuf[idx1], 56 + i * 2, 49 - waveBuf[idx2]);
      }

      u8g2.drawHLine(0, 53, 128);
      const char* btm = ((long)(now - toastExpireMs) < 0 && eventToast[0]) ? eventToast : moodBanner;
      u8g2.drawStr(2, 63, btm);
    } else {
      u8g2.drawBox(0, 0, 128, 10);
      u8g2.setDrawColor(0);
      u8g2.setCursor(2, 8);
      u8g2.print(F("10-MOD HW INSPECTOR"));
      u8g2.setDrawColor(1);

      u8g2.setCursor(0, 21);
      u8g2.print(F("POT:")); u8g2.print(potPct);
      u8g2.print(F("%  LGT:")); u8g2.print(lightVal);

      u8g2.setCursor(0, 31);
      u8g2.print(F("SND:")); u8g2.print(soundPP);
      u8g2.print(F(" BTN:")); u8g2.print(btnStable ? 1 : 0);
      u8g2.print(isMuted ? F(" MUTE") : F(" SND"));

      u8g2.setCursor(0, 41);
      u8g2.print(F("TMP:")); u8g2.print(tempC, 1);
      u8g2.print(F("C HUM:")); u8g2.print(humiPct, 0); u8g2.print('%');

      u8g2.setCursor(0, 51);
      u8g2.print(F("PRS:")); u8g2.print(pressHpa, 1); u8g2.print(F(" hPa"));

      u8g2.setCursor(0, 62);
      u8g2.print(F("ACC:")); u8g2.print(accDelta, 2); u8g2.print(F("g [HOLD=BACK]"));
    }
  } while (u8g2.nextPage());
}

// ================= SETUP & MAIN LOOP =================
void setup() {
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_BTN, INPUT);

  Serial.begin(115200);
  Wire.begin();

  u8g2.setBusClock(200000UL);
  u8g2.begin();

  lisOk = initLIS3DHTR();
  baroOk = initBarometer();

  for (uint8_t i = 0; i < 34; i++) waveBuf[i] = 3;

  calibrateBaseline();
  lastInteractMs = millis();
  dhtTrigMs = millis() - 1900;

  triggerLedBlink(2);
  playMelodyP(MEL_BOOT);
  setFaceP(FACE_HAPPY, 2200, PSTR(">> EMO-NEST ONLINE!"));
}

void loop() {
  unsigned long now = millis();

  pollSerialRx();
  updateMelody(now);
  updateLed(now);

  int sMin = 1023, sMax = 0;
  for (uint8_t i = 0; i < 32; i++) {
    int v = analogRead(PIN_SOUND);
    if (v < sMin) sMin = v;
    if (v > sMax) sMax = v;
  }
  soundPP = sMax - sMin;

  potPct = map(analogRead(PIN_POT), 0, 1023, 0, 100);
  lightVal = analogRead(PIN_LIGHT);

  readLIS3DHTR();
  updateDHT20(now);

  if (baroOk && (now - lastBaroMs >= 180)) {
    lastBaroMs = now;
    double p = baro.readPressure();
    if (p > 2000.0) p /= 100.0;
    if (p > 300.0 && p < 1200.0) {
      pressHpa = (float)p;
      float diff = pressHpa - basePress;
      if (diff > 0.24f && (now - lastLocalTrigMs > 1800)) {
        lastLocalTrigMs = now;
        playMelodyP(MEL_BREEZE);
        triggerLedPulse(250);
        setFaceP(FACE_BREEZE, 2400, PSTR(">> GENTLE BREEZE ~"));
      } else {
        basePress = basePress * 0.92f + pressHpa * 0.08f;
      }
    }
  }

  updateButton(now);
  updateReactiveSenses(now);

  if (now - lastSerialMs >= 100) {
    lastSerialMs = now;

    int pulse = (soundPP / 45) + (int)(accDelta * 22.0f);
    if (pulse < 2) pulse = (animFrame & 1) ? 3 : 2;
    if (pulse > 14) pulse = 14;
    waveBuf[waveHead] = (uint8_t)pulse;
    waveHead = (waveHead + 1) % 34;

    uint8_t outBtn = latchedBtnCode;
    latchedBtnCode = 0;

    Serial.print(F("GROVE,"));
    Serial.print(potPct);
    Serial.print(',');
    Serial.print(soundPP);
    Serial.print(',');
    Serial.print(lightVal);
    Serial.print(',');
    Serial.print(outBtn);
    Serial.print(',');
    Serial.print(tempC, 1);
    Serial.print(',');
    Serial.print(humiPct, 1);
    Serial.print(',');
    Serial.println(accDelta, 2);
  }

  if (now - lastOledMs >= 145) {
    lastOledMs = now;
    animFrame++;
    renderOled(now);
  }
}
