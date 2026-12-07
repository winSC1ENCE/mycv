/** Minimal WebAudio surface used by the noise engine (keeps tests free of DOM types). */
export interface ParamLike {
  value: number;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}

export interface NodeLike {
  connect(destination: unknown): unknown;
}

export interface GainLike extends NodeLike {
  gain: ParamLike;
}

export interface FilterLike extends NodeLike {
  type: string;
  frequency: ParamLike;
}

export interface OscillatorLike extends NodeLike {
  type: string;
  frequency: ParamLike;
  start(): void;
}

export interface BufferSourceLike extends NodeLike {
  buffer: unknown;
  loop: boolean;
  start(): void;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioContextLike {
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly destination: unknown;
  createGain(): GainLike;
  createBiquadFilter(): FilterLike;
  createOscillator(): OscillatorLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): BufferSourceLike;
  /** "suspended" until a user gesture activates the context (autoplay policy, Safari). */
  readonly state?: string;
  resume?(): Promise<void>;
}
