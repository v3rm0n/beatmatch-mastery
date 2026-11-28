import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

interface OffsetSliderProps
	extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
	value?: number[];
	defaultValue?: number[];
	min?: number;
	max?: number;
	accent?: "amber" | "ice";
}

const OffsetSlider = React.forwardRef<
	React.ElementRef<typeof SliderPrimitive.Root>,
	OffsetSliderProps
>(
	(
		{
			className,
			value,
			defaultValue,
			onValueChange,
			min = -100,
			max = 100,
			accent = "amber",
			...props
		},
		ref,
	) => {
		const centerValue = (min + max) / 2;
		const range = max - min || 1;
		const centerPercentage = ((centerValue - min) / range) * 100;

		const [internalValue, setInternalValue] = React.useState(
			defaultValue ?? [centerValue],
		);
		const currentValue = (value ?? internalValue)[0];
		const currentPercentage = ((currentValue - min) / range) * 100;

		const rangeLeft = Math.min(centerPercentage, currentPercentage);
		const rangeWidth = Math.abs(currentPercentage - centerPercentage);
		const isCentered = Math.abs(currentValue - centerValue) < 0.01;

		return (
			<SliderPrimitive.Root
				ref={ref}
				className={cn(
					"relative flex w-full touch-none select-none items-center py-2",
					className,
				)}
				value={value ?? internalValue}
				onValueChange={(next) => {
					if (value === undefined) setInternalValue(next);
					onValueChange?.(next);
				}}
				min={min}
				max={max}
				{...props}
			>
				<SliderPrimitive.Track className="relative h-2.5 w-full grow overflow-hidden rounded-sm border border-white/[0.06] bg-[#0b0c0f] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]">
					{/* Hide default range */}
					<SliderPrimitive.Range className="absolute h-full bg-transparent" />

					{/* Center zero detent notch */}
					<div
						className="pointer-events-none absolute top-0 bottom-0 left-1/2 z-10 w-px -translate-x-1/2 bg-white/30"
						aria-hidden="true"
					/>

					{/* Center-out active fill */}
					<div
						className={cn(
							"absolute top-0 bottom-0 transition-[background-color]",
							accent === "amber" ? "bg-primary/80" : "bg-accent/80",
						)}
						style={{
							left: `${rangeLeft}%`,
							width: `${rangeWidth}%`,
						}}
					/>
				</SliderPrimitive.Track>

				{/* Machined hardware fader cap */}
				<SliderPrimitive.Thumb
					aria-label={props["aria-label"]}
					className={cn(
						"relative block h-7 w-4 rounded-[3px] border bg-gradient-to-b from-[#343842] via-[#262a33] to-[#1c1f26] shadow-[0_2px_6px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
						isCentered
							? "border-white/30"
							: accent === "amber"
								? "border-primary/80"
								: "border-accent/80",
					)}
				>
					<span
						className={cn(
							"pointer-events-none absolute inset-y-1.5 left-1/2 w-[2px] -translate-x-1/2 rounded-full",
							isCentered
								? "bg-white/75"
								: accent === "amber"
									? "bg-primary"
									: "bg-accent",
						)}
					/>
				</SliderPrimitive.Thumb>
			</SliderPrimitive.Root>
		);
	},
);

OffsetSlider.displayName = SliderPrimitive.Root.displayName;

export { OffsetSlider };
