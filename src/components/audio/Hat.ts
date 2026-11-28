import type { Instrument } from "@/components/audio/Instrument";

export class Hat implements Instrument {
	private ctx: AudioContext;
	private ratios: number[];
	public tone: number;
	public decay: number;
	private oscEnvelope: GainNode;
	private bndPass: BiquadFilterNode;
	private hipass: BiquadFilterNode;
	public volume: number;
	public fxAmount: number;
	private panner: StereoPannerNode;

	constructor(
		ctx: AudioContext,
		private readonly destination: AudioNode = ctx.destination,
	) {
		this.ctx = ctx;
		this.ratios = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523];
		this.tone = 280;
		this.decay = 0.09;
		this.volume = 0.45;
		this.fxAmount = 0;
	}

	setup() {
		this.oscEnvelope = this.ctx.createGain();
		this.bndPass = this.ctx.createBiquadFilter();
		this.bndPass.type = "bandpass";
		this.bndPass.frequency.value = 10000;
		this.bndPass.Q.value = 0.4;
		this.hipass = this.ctx.createBiquadFilter();
		this.hipass.type = "highpass";
		this.hipass.frequency.value = 6500;
		this.panner = this.ctx.createStereoPanner();

		this.bndPass.connect(this.hipass);
		this.hipass.connect(this.oscEnvelope);
		this.oscEnvelope.connect(this.panner);
		this.panner.connect(this.destination);
	}

	trigger(time: number) {
		if (this.volume === 0) {
			return;
		}
		this.setup();
		this.panner.pan.value = (Math.cos(time * 4) * this.fxAmount) / 100;
		const nodes = [this.bndPass, this.hipass, this.oscEnvelope, this.panner];
		let remaining = this.ratios.length;
		this.ratios.forEach((ratio) => {
			const osc = this.ctx.createOscillator();
			osc.type = "square";
			osc.frequency.value = this.tone * ratio;
			osc.connect(this.bndPass);
			osc.onended = () => {
				osc.disconnect();
				if (--remaining === 0) for (const node of nodes) node.disconnect();
			};
			osc.start(time);
			osc.stop(time + this.decay);
		});
		this.oscEnvelope.gain.setValueAtTime(0.00001 * this.volume, time);
		this.oscEnvelope.gain.exponentialRampToValueAtTime(
			1 * this.volume,
			time + 0.002,
		);
		this.oscEnvelope.gain.exponentialRampToValueAtTime(
			0.25 * this.volume,
			time + 0.35 * this.decay,
		);
		this.oscEnvelope.gain.exponentialRampToValueAtTime(
			0.00001 * this.volume,
			time + this.decay,
		);
	}

	setVolume = (vol: number) => {
		this.volume = vol;
	};
}
