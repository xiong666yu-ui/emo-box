#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000);
  pinMode(4, OUTPUT);
  pinMode(5, OUTPUT);
  // Short chirp + blink so user sees upload succeeded immediately
  digitalWrite(4, HIGH);
  tone(5, 1319, 80);
  delay(100);
  tone(5, 1568, 100);
  digitalWrite(4, LOW);
}

void loop() {
  Serial.print("SCAN_I2C:");
  for (byte addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.print(" 0x");
      if (addr < 16) Serial.print("0");
      Serial.print(addr, HEX);
    }
  }
  Serial.print(" | A0=");
  Serial.print(analogRead(A0));
  Serial.print(" A2=");
  Serial.print(analogRead(A2));
  Serial.print(" A6=");
  Serial.print(analogRead(A6));
  Serial.print(" D6=");
  Serial.println(digitalRead(6));
  delay(400);
}
