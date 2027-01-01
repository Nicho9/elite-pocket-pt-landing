/* global AudioWorkletProcessor, registerProcessor, sampleRate */
// The device chooses the hardware sample rate. Average each interval into a
// mono sample, including intervals spanning two render blocks.
class DiaryMicrophone extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.rate = options?.processorOptions?.rate === 24000 ? 24000 : 16000;
    this.frame = new Int16Array(this.rate / 20);
    this.index = this.phase = this.sum = this.count = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const value of channel) {
      this.sum += value;
      this.count++;
      this.phase += this.rate;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      this.frame[this.index++] = Math.max(-32768, Math.min(32767, Math.round(32768 * this.sum / this.count)));
      this.sum = this.count = 0;
      if (this.index === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Int16Array(this.rate / 20);
        this.index = 0;
      }
    }
    return true;
  }
}
registerProcessor("diary-microphone", DiaryMicrophone);
