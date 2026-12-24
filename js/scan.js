"use strict";
// The camera. Calls onCode(text) once each time a QR code comes into view. The same code counts
// again only after it has been out of view for 1.5 seconds.

const Scanner = {
  stream: null, facing: "environment", onCode: null, timer: 0, last: "", lastSeen: 0,
  canvas: document.createElement("canvas"),

  async start() {
    this.stop();
    if (!navigator.mediaDevices) throw new Error("The camera needs the https address of this app.");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 960 } } });
    const v = $("video");
    v.srcObject = this.stream;
    v.classList.toggle("mirror", this.facing === "user");
    await v.play();
    $("camera").classList.add("on");
    this.look();
  },
  stop() {
    clearTimeout(this.timer);
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    $("video").srcObject = null;
    $("camera").classList.remove("on");
  },
  look() {
    const v = $("video"), side = Math.min(v.videoWidth, v.videoHeight);
    if (side) {
      const size = Math.min(side, 640), c = this.canvas;
      c.width = c.height = size;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, size, size);
      const found = jsQR(ctx.getImageData(0, 0, size, size).data, size, size, { inversionAttempts: "dontInvert" });
      if (found && found.data) this.seen(found.data.trim());
    }
    this.timer = setTimeout(() => this.look(), 110);
  },
  seen(text) {
    const now = Date.now(), again = text === this.last && now - this.lastSeen < 1500;
    this.last = text;
    this.lastSeen = now;
    if (again) return;
    $("camera").classList.add("hit");
    setTimeout(() => $("camera").classList.remove("hit"), 300);
    this.onCode(text);
  }
};

const Beep = {
  ctx: null,
  // Safari only allows sound that was first switched on by a tap, so Start camera calls this.
  unlock() { this.ctx = this.ctx || new AudioContext(); this.ctx.resume(); },
  play(ok) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime, long = ok ? 0.09 : 0.3;
    o.frequency.value = ok ? 1250 : 240;
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + long);
    o.connect(g).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + long);
  }
};
