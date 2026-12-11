import { Button } from "@/components/ui/button";

const review = { id: "planner-agenda-review", label: "Última revisão" };
const contribution = {
  id: "planner-agenda-contribution",
  label: "Aporte do mês",
};
const followUp = { id: "planner-agenda-follow-up", label: "Próximo passo" };

export function PlannerAgenda({
  hasContributionMonth,
}: {
  hasContributionMonth: boolean;
}) {
  const links = hasContributionMonth
    ? [review, contribution, followUp]
    : [review, followUp];

  return (
    <nav aria-label="Pauta da reunião" className="space-y-2">
      <p className="text-sm font-semibold">Pauta da reunião</p>
      <ul className="flex flex-wrap gap-2">
        {links.map(({ id, label }) => (
          <li key={id}>
            <Button asChild size="sm" variant="outline" className="min-h-10">
              <a
                href={`#${id}`}
                onClick={(event) => {
                  const target = document.getElementById(id);
                  if (!target) return;
                  event.preventDefault();
                  target.focus({ preventScroll: true });
                  target.scrollIntoView({ block: "start" });
                }}
              >
                {label}
              </a>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
