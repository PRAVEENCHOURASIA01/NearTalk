class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(1024);
    this.i = this.sum = this.samples = this.phase = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel)
      for (const sample of channel) {
        this.sum += sample;
        this.samples++;
        this.phase += 16000;
        if (this.phase < sampleRate) continue;
        this.phase -= sampleRate;
        this.frame[this.i++] = Math.max(
          -32768,
          Math.min(32767, (this.sum * 32767) / this.samples),
        );
        this.samples = this.sum = 0;
        if (this.i === this.frame.length) {
          this.port.postMessage(this.frame);
          this.i = 0;
        }
      }
    return true;
  }
}
registerProcessor("capture", Capture);
