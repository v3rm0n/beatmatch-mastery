import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { MixxxControllerMapping } from "@/djcontroller/mixxx";

const directory = "public/controllers";
const load = (file: string) => readFile(join(directory, file), "utf8");
const midi = { sendShortMsg() {}, send() {}, sendSysexMsg() {} };

it.skipIf(!existsSync(join(directory, "manifest.json")))(
	"initializes the bundled mappings in the picker with stubbed MIDI output",
	async () => {
		vi.spyOn(console, "log").mockImplementation(() => {});
		vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.spyOn(console, "error").mockImplementation(() => {});
		const manifest: { filename: string }[] = JSON.parse(
			await load("manifest.json"),
		);
		expect(manifest.length).toBeGreaterThan(0);
		const failures: string[] = [];
		for (const { filename } of manifest) {
			let mapping: MixxxControllerMapping | undefined;
			try {
				mapping = await MixxxControllerMapping.parse(
					await load(filename),
					midi,
					load,
					true,
				);
				mapping.init();
			} catch (error) {
				failures.push(`${filename}: ${String(error)}`);
			} finally {
				mapping?.dispose();
			}
		}
		expect(failures).toEqual([]);
	},
);

it.skipIf(!existsSync(join(directory, "manifest.json")))(
	"translates DDJ-400 play and tempo messages",
	async () => {
		const mapping = await MixxxControllerMapping.parse(
			await load("Pioneer-DDJ-400.midi.xml"),
			midi,
			load,
			true,
		);
		try {
			mapping.init();
			expect(
				mapping.handleIncoming({ status: 0x90, data: [0x0b, 127] }),
			).toContainEqual({
				type: "press",
				control: { type: "play" },
				deck: 1,
				down: true,
			});
			mapping.handleIncoming({ status: 0xb0, data: [0, 0] });
			expect(
				mapping.handleIncoming({ status: 0xb0, data: [0x20, 0] }),
			).toContainEqual(
				expect.objectContaining({
					type: "value",
					control: { type: "rate" },
					deck: 1,
				}),
			);
		} finally {
			mapping.dispose();
		}
	},
);
