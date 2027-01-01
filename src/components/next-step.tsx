import { ArrowRight, Dumbbell, GraduationCap, PencilLine } from "lucide-react";
import Link from "next/link";
import type { Step } from "@/lib/next-step";

const ICONS = { lesson: GraduationCap, test: PencilLine, mistakes: Dumbbell };

/** The one thing to do now, big enough that nobody has to search for it. */
export function NextStep({ step }: { step: Step }) {
  const Icon = ICONS[step.kind];
  return (
    <Link
      href={step.href}
      prefetch={false}
      data-testid="next-step"
      className="mt-5 flex items-center gap-4 rounded-2xl bg-white p-4 text-ink shadow-lift hover:bg-violet-wash sm:max-w-xl"
    >
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-violet text-white">
        <Icon className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-brand">Do this next. {step.why}</span>
        <span className="block truncate text-lg leading-tight font-extrabold">{step.title}</span>
        <span className="block truncate text-sm text-soft">{step.detail}</span>
      </span>
      <ArrowRight aria-hidden className="size-6 shrink-0 text-violet" />
    </Link>
  );
}
