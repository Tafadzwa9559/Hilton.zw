import type {
  ApiEnrollmentAnalyticsPoint,
  ApiLessonCompletionStat,
} from '../../types/api';

/**
 * Responsive, zero-dependency SVG grouped bar chart for real Supabase
 * student registrations, enrollments, and course completions over time.
 */
export function EnrollmentAnalyticsChart({
  data,
}: {
  data: ApiEnrollmentAnalyticsPoint[];
}) {
  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-10 text-center">
        <p className="text-sm font-medium text-[#10243A]">
          No enrollment activity recorded yet
        </p>
        <p className="mt-1 text-xs text-[#64748B]">
          Monthly registration, enrollment, and completion trends will appear here as learners join.
        </p>
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.registrations, d.enrollments, d.completions]),
  );

  const chartW = 560;
  const chartH = 220;
  const padL = 34;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const groupW = plotW / data.length;
  const barW = Math.min(20, Math.max(8, (groupW - 18) / 3));

  const yTicks = [0, Math.ceil(maxVal / 2), maxVal];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#64748B]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#2563EB]" aria-hidden="true" />
          Registrations
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#60A5FA]" aria-hidden="true" />
          Enrollments
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#16A34A]" aria-hidden="true" />
          Completions
        </span>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="h-auto w-full"
          role="img"
          aria-label="Enrollment analytics chart showing registrations, enrollments, and course completions by month"
        >
          {yTicks.map((tick, idx) => {
            const y = padT + plotH - (tick / maxVal) * plotH;
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#64748B"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {data.map((point, index) => {
            const centerX = padL + groupW * index + groupW / 2;
            const totalBarsW = barW * 3 + 6;
            const startX = centerX - totalBarsW / 2;

            const bars = [
              { val: point.registrations, fill: '#2563EB', label: 'Registrations' },
              { val: point.enrollments, fill: '#60A5FA', label: 'Enrollments' },
              { val: point.completions, fill: '#16A34A', label: 'Completions' },
            ];

            return (
              <g key={point.period}>
                {bars.map((bar, bIdx) => {
                  const h = (bar.val / maxVal) * plotH;
                  const y = padT + plotH - h;
                  const x = startX + bIdx * (barW + 3);
                  return (
                    <rect
                      key={bar.label}
                      x={x}
                      y={y}
                      width={barW}
                      height={Math.max(h, bar.val > 0 ? 3 : 0)}
                      rx={3}
                      fill={bar.fill}
                    >
                      <title>{`${point.label} — ${bar.label}: ${bar.val}`}</title>
                    </rect>
                  );
                })}
                <text
                  x={centerX}
                  y={chartH - 12}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="#475569"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Responsive SVG donut chart + real per-lesson completion breakdown backed
 * strictly by live Supabase lesson_progress & enrollments rows.
 */
export function CompletionAnalyticsChart({
  completed,
  inProgress,
  notStarted,
  lessonCompletion,
}: {
  completed: number;
  inProgress: number;
  notStarted: number;
  lessonCompletion: ApiLessonCompletionStat[];
}) {
  const total = completed + inProgress + notStarted;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { label: 'Completed', value: completed, color: '#16A34A' },
    { label: 'Active Learning', value: inProgress, color: '#2563EB' },
    { label: 'Not Started', value: notStarted, color: '#CBD5E1' },
  ];

  const completionPct =
    total > 0 ? Math.round((completed / total) * 100) : 0;

  let cumulativeOffset = 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div className="relative h-36 w-36 shrink-0">
          <svg
            viewBox="0 0 132 132"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={`Course completion breakdown: ${completed} completed, ${inProgress} active learning, ${notStarted} not started`}
          >
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="16"
            />
            {total > 0 &&
              segments.map((seg) => {
                const fraction = seg.value / total;
                const dashLen = fraction * circumference;
                const offset = -cumulativeOffset;
                cumulativeOffset += dashLen;
                if (seg.value === 0) return null;
                return (
                  <circle
                    key={seg.label}
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${dashLen} ${circumference - dashLen}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold text-[#10243A] tabular-nums">
              {completionPct}%
            </span>
            <span className="text-[11px] font-medium text-[#64748B]">
              Completed
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            return (
              <div
                key={seg.label}
                className="flex items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <span className="inline-flex items-center gap-2 text-[#0F172A]">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  {seg.label}
                </span>
                <span className="font-semibold text-[#10243A] tabular-nums">
                  {seg.value}{' '}
                  <span className="font-normal text-[#64748B]">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {lessonCompletion.length > 0 && (
        <div className="border-t border-[#E2E8F0] pt-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Lesson Completion Progress
          </p>
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {lessonCompletion.map((lesson) => (
              <div key={lesson.lesson_id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-[#0F172A]">
                    {lesson.sequence_number}. {lesson.title}
                  </span>
                  <span className="shrink-0 font-medium text-[#64748B] tabular-nums">
                    {lesson.completed_count} ({lesson.completion_rate}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF6FF]">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all"
                    style={{ width: `${lesson.completion_rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
