import { Github } from "lucide-react";

export const Footer = () => {
	return (
		<footer className="mt-10 border-t border-white/[0.06] py-5">
			<div className="flex items-center justify-between text-xs text-muted-foreground">
				<span className="font-mono tracking-wide text-muted-foreground/70">
					BEATMATCH MASTERY
				</span>
				<a
					aria-label="Beatmatch Mastery on GitHub"
					href="https://github.com/v3rm0n/beatmatch-mastery"
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
				>
					<Github className="h-3.5 w-3.5" />
					<span>Source</span>
				</a>
			</div>
		</footer>
	);
};
