import { Award, BookOpen, CalendarCheck, Compass, Crown, Dumbbell, type LucideIcon, PencilLine, Repeat, Rocket, Star, TrendingUp } from "lucide-react";
import { type BadgeId, BADGES, type Rewards } from "@/lib/rewards";

const ICONS: Record<BadgeId, LucideIcon> = {
  first_lesson: BookOpen,
  first_test: PencilLine,
  five_tests: Compass,
  high_flyer: Rocket,
  improver: TrendingUp,
  chapter: Crown,
  fixer: Dumbbell,
  on_time: CalendarCheck,
  regular: Repeat,
};

/** Only the student sees their own stars. There is no ranking on purpose. */
export function Stars({ rewards: r }: { rewards: Rewards }) {
  const left = r.goal - r.stars;
  return (
    <section className="card p-4 sm:p-5" aria-label="Stars and badges">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h2 className="text-lg font-extrabold">Your stars this week</h2>
        <p className="flex items-center gap-1" role="img" aria-label={`${r.stars} stars, the goal is ${r.goal}`}>
          {Array.from({ length: r.goal }, (_, i) => (
            <Star key={i} className={`size-7 ${i < r.stars ? "fill-sun text-[#c77700]" : "text-[#b9a9dc]"}`} />
          ))}
          {left < 0 && <strong className="ml-1 text-lg">+{-left}</strong>}
        </p>
        <p className="text-soft">
          {left > 0 ? `${left} more ${left === 1 ? "star" : "stars"} to reach this week's goal.` : "Goal reached. Great week!"}
          {r.best > r.stars && ` Your best week: ${r.best}.`}
        </p>
      </div>
      <details className="group mt-2">
        <summary className="link">
          <Award aria-hidden className="size-5" /> Badges: {r.badges.length} of {Object.keys(BADGES).length}. How to get stars
        </summary>
        <p className="mt-1">
          A finished lesson gives 2 stars. A whole test gives 1 star, or 2 with 75% or more the first time. Homework on time gives 1, and every 5 mistakes you put right give 1.
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(BADGES) as BadgeId[]).map((id) => {
            const Icon = ICONS[id];
            const on = r.badges.includes(id);
            return (
              <li key={id} className={`flex items-center gap-3 rounded-xl border p-3 ${on ? "border-sun bg-amber-wash" : "border-line bg-page text-soft"}`}>
                <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-full ${on ? "bg-linear-to-br from-[#ffb02e] to-[#f0621a] text-white" : "bg-wash"}`}>
                  <Icon className="size-5" />
                </span>
                <span className="leading-tight">
                  <strong className="block">
                    {BADGES[id][0]}
                    {on && <span className="sr-only"> (earned)</span>}
                  </strong>
                  <span className="text-sm">{BADGES[id][1]}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
