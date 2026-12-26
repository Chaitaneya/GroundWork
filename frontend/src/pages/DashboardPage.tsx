import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchDashboard, type Dashboard, type TopicStat } from "../api";
import { useAuth } from "../auth";
import { getCached } from "../cache";
import Button from "../components/Button";
import { PlusIcon } from "../components/icons";
import { useQuickAdd } from "../components/QuickAdd";
import Skeleton from "../components/Skeleton";

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" role="status" aria-label="Loading">
      <div className="sheet p-7 sm:p-10">
        <Skeleton className="h-10 w-3/5" />
        <Skeleton className="mt-4 h-4 w-2/5" />
        <Skeleton className="mt-24 h-14 w-44" />
      </div>
      <div className="sheet p-7">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="mt-20 h-24 w-full !rounded-box" />
      </div>
    </div>
  );
}

function SlippingTopic({ t }: { t: TopicStat }) {
  const reasons = [
    t.quiz_accuracy !== null && `${Math.round(t.quiz_accuracy * 100)}% right in quizzes`,
    t.again_rate !== null && `forgot ${Math.round(t.again_rate * 100)}% of cards`,
  ].filter(Boolean);
  return (
    <li>
      <Link to={`/topics/${t.topic_id}`} className="group block py-4">
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 truncate font-semibold text-ink">
            {t.topic_name}
            <span className="ml-2 text-note font-medium text-quiet">{t.subject_name}</span>
          </span>
          <span className="shrink-0 text-ui font-semibold text-ink">{t.weakness}</span>
        </span>
        <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-well">
          <span className="block h-full rounded-full bg-ink transition-opacity group-hover:opacity-80" style={{ width: `${t.weakness}%` }} />
        </span>
        {reasons.length > 0 && <span className="mt-2 block text-note text-quiet">{reasons.join(", ")}</span>}
      </Link>
    </li>
  );
}

const weekday = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en", { weekday: "short" });

export default function DashboardPage() {
  const quickAdd = useQuickAdd();
  const { user } = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCached("dashboard", fetchDashboard).then(setData).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="card p-6 text-body text-bad">{error}</p>;
  if (!data) return <DashboardSkeleton />;

  if (data.topics.length === 0) {
    return (
      <div className="sheet rise flex min-h-[60dvh] flex-col p-7 sm:p-12">
        <h1 className="max-w-[14ch] text-[clamp(2.5rem,6vw,4.75rem)] leading-[0.98] font-bold tracking-[-0.045em]">Add the first thing you have to learn.</h1>
        <p className="mt-5 max-w-[46ch] text-lead">Drop in a PDF or your notes. GroundWork makes cards, notes and quizzes from it, and each one names its page.</p>
        <Button onClick={() => quickAdd.open()} className="btn-lg mt-auto w-fit">
          <PlusIcon className="-ml-1 h-5 w-5" />
          Add material
        </Button>
      </div>
    );
  }

  const ranked = data.topics.filter((t) => t.weakness !== null).sort((a, b) => (b.weakness ?? 0) - (a.weakness ?? 0));
  const unranked = data.topics.filter((t) => t.weakness === null);
  const weekTotal = data.reviews_by_day.reduce((sum, d) => sum + d.count, 0);
  const maxDay = Math.max(1, ...data.reviews_by_day.map((d) => d.count));
  const name = user?.display_name.split(" ")[0];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section className="sheet flex min-h-[22rem] flex-col p-7 sm:p-10">
        <p className="text-body font-medium text-quiet">{name ? `Hello, ${name}.` : "Hello."}</p>
        <h1 className="mt-1 max-w-[13ch] text-[clamp(2.5rem,5.6vw,4.5rem)] leading-[0.98] font-bold tracking-[-0.045em]">
          {data.due_now > 0 ? `${data.due_now} ${data.due_now === 1 ? "card is" : "cards are"} ready for you.` : "You’re all caught up."}
        </h1>
        <p className="mt-4 text-body">{data.due_now > 0 ? "The topics you’re weakest on come first." : "Cards come back when you’re about to need them."}</p>
        <div className="mt-auto pt-9">
          {data.due_now > 0 ? (
            <Button href="/review" className="btn-lg max-sm:w-full">Start reviewing</Button>
          ) : (
            <Button onClick={() => quickAdd.open()} variant="quiet" className="btn-lg max-sm:w-full">
              <PlusIcon className="-ml-1 h-5 w-5" />
              Add material
            </Button>
          )}
        </div>
      </section>

      <section className="sheet flex flex-col p-7">
        <h2 className="text-heading font-bold">{weekTotal} {weekTotal === 1 ? "review" : "reviews"} this week</h2>
        <div className="mt-6 flex min-h-44 flex-1 gap-2">
          {data.reviews_by_day.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center" title={`${d.day}: ${d.count} ${d.count === 1 ? "review" : "reviews"}`}>
              <div className="flex w-full flex-1 flex-col items-center justify-end">
                <span className="h-6 text-note font-semibold text-ink">{d.count > 0 && d.count}</span>
                {/* The number above takes 1.5rem. The bar gets its share of the rest. */}
                <span className={`min-h-2 w-full max-w-9 shrink-0 rounded-full ${d.count > 0 ? "bg-ink" : "bg-well"}`} style={{ height: `calc((100% - 1.5rem) * ${d.count / maxDay})` }} />
              </div>
              <span className="mt-2 text-[0.75rem] font-medium text-quiet">{weekday(d.day)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="sheet p-7">
        <h2 className="text-heading font-bold">Topics that are slipping</h2>
        <p className="mt-1 text-ui">Out of 100. Higher means you need it more.</p>
        {ranked.length === 0 ? (
          <p className="mt-6 text-ui text-quiet">Review some cards or take a quiz, and your weak topics show up here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {ranked.map((t) => (
              <SlippingTopic key={t.topic_id} t={t} />
            ))}
          </ul>
        )}
        {unranked.length > 0 && <p className="mt-4 text-note text-quiet">Too early to tell: {unranked.map((t) => t.topic_name).join(", ")}</p>}
      </section>

      <section className="sheet p-7">
        <h2 className="text-heading font-bold">Recent quizzes</h2>
        {data.recent_attempts.length === 0 ? (
          <p className="mt-3 text-ui text-quiet">Take a quiz from any topic, and your scores land here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {data.recent_attempts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-4 py-3.5">
                <span className="min-w-0">
                  <span className="block truncate text-ui font-semibold text-ink">{a.quiz_title}</span>
                  <span className="block truncate text-note text-quiet">{a.topic_name}</span>
                </span>
                <span className={`shrink-0 text-heading font-bold ${(a.score_pct ?? 0) >= 60 ? "text-good" : "text-bad"}`}>{a.score_pct}%</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
