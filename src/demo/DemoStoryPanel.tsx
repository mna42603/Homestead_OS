import { CalendarDays, ChevronRight, CloudSun, Leaf, PawPrint, Tractor } from "lucide-react";

type Props = { remaining: number };

export function DemoStoryPanel({ remaining }: Props) {
  return <section className="demo-story" data-feedback-id="overview.demo-story" data-feedback-type="section" data-feedback-label="Demo planning story">
    <div className="demo-story-heading"><div><span className="eyebrow">Today at Pine Hollow Demo Farm</span><h2>One plan, connected across the homestead</h2></div><p>{remaining} task{remaining === 1 ? "" : "s"} still needs attention today.</p></div>
    <div className="demo-story-grid">
      <article><CloudSun aria-hidden="true" /><div><span>Changed because</span><h3>Cool overnight conditions are in the example forecast.</h3><p>Review tomato timing before committing field work. This is fixture data; the demo never contacts a weather provider.</p><a href="#weather-history">Review the forecast <ChevronRight aria-hidden="true" /></a></div></article>
      <article><Leaf aria-hidden="true" /><div><span>Today</span><h3>Garden timing is ready to review alongside scheduled work.</h3><p>Open the Garden recommendation, then compare the related work in Calendar without leaving this browser-local preview.</p><a href="#garden">Open Garden <ChevronRight aria-hidden="true" /></a></div></article>
      <article><PawPrint aria-hidden="true" /><div><span>Needs review</span><h3>Juniper's care follow-up is visible with the livestock record.</h3><p>Use the record and task list together; the demo never creates a real animal-health alert.</p><a href="#livestock">Open Livestock <ChevronRight aria-hidden="true" /></a></div></article>
      <article><Tractor aria-hidden="true" /><div><span>Coming next</span><h3>Walk the North Paddock fence line before the next rotation.</h3><p>Completing a task updates this Overview count, so the presenter can show a truthful cause-and-effect change.</p><a href="#property">Open Property <ChevronRight aria-hidden="true" /></a></div></article>
    </div>
  </section>;
}