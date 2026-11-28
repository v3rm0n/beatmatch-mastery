import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

interface SliderProps
	extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
	accent?: "amber" | "ice" | "neutral";
	centerMark?: boolean;
}

const Slider = React.forwardRef<
	React.ElementRef<typeof SliderPrimitive.Root>,
	SliderProps
>(({ className, accent = "amber", centerMark = false, ...props }, ref) => (
	<SliderPrimitive.Root
		ref={ref}
		className={cn(
			"relative flex w-full touch-none select-none items-center py-2",
			className,
		)}
		{...props}
	>
		<SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-sm border border-white/[0.06] bg-[#0b0c0f] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]">
			{centerMark && (
				<div
					className="pointer-events-none absolute top-0 bottom-0 left-1/2 z-10 w-px -translate-x-1/2 bg-white/30"
					aria-hidden="true"
				/>
			)}
			<SliderPrimitive.Range
				className={cn(
					"absolute h-full",
					accent === "amber" && "bg-primary/75",
					accent === "ice" && "bg-accent/75",
					accent === "neutral" && "bg-transparent",
				)}
			/>
		</SliderPrimitive.Track>
		<SliderPrimitive.Thumb
			aria-label={props["aria-label"]}
			className={cn(
				"relative block h-6 w-3.5 rounded-[3px] border border-white/25 bg-gradient-to-b from-[#343842] via-[#262a33] to-[#1c1f26] shadow-[0_2px_5px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
				accent === "amber" && "hover:border-primary/70",
				accent === "ice" && "hover:border-accent/70",
				accent === "neutral" && "w-4 h-7 hover:border-white/50",
			)}
		>
			<span
				className={cn(
					"pointer-events-none absolute inset-y-1.5 left-1/2 w-[2px] -translate-x-1/2 rounded-full",
					accent === "amber" && "bg-primary/90",
					accent === "ice" && "bg-accent/90",
					accent === "neutral" && "bg-white/80",
				)}
			/>
		</SliderPrimitive.Thumb>
	</SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
