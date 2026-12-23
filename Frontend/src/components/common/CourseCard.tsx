import { useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Layers } from 'lucide-react';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { calculateProgress } from '../../utils/format';

export interface CourseCardProps {
  title: string;
  description: string;
  imageUrl?: string;
  imageFallbackUrl?: string;
  imageAlt?: string;
  completedLessons: number;
  totalLessons: number;
  currentLessonTitle?: string;
  actionTo?: string;
  actionLabel?: string;
}

export function CourseCard({
  title,
  description,
  imageUrl,
  imageFallbackUrl,
  imageAlt = 'Forex trading market analysis workstation',
  completedLessons,
  totalLessons,
  currentLessonTitle,
  actionTo = '/learn',
  actionLabel = 'Continue Learning',
}: CourseCardProps) {
  const [imgSrc, setImgSrc] = useState(imageUrl);
  const progress = calculateProgress(completedLessons, totalLessons);
  const isCompleted = completedLessons >= totalLessons && totalLessons > 0;

  return (
    <Card padding="none" className="overflow-hidden">
      {imgSrc && (
        <div className="relative aspect-[16/10] xs:aspect-[16/9] sm:aspect-[21/8] w-full overflow-hidden bg-[#10243A]">
          <img
            src={imgSrc}
            alt={imageAlt}
            loading="lazy"
            onError={() => {
              if (imageFallbackUrl && imgSrc !== imageFallbackUrl) {
                setImgSrc(imageFallbackUrl);
              }
            }}
            className="h-full w-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#10243A]/80 via-[#10243A]/20 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute bottom-3 left-3.5 right-3.5 sm:bottom-4 sm:left-5 sm:right-5 flex flex-wrap items-center justify-between gap-2">
            <Badge
              tone={isCompleted ? 'success' : 'primary'}
              className="bg-white/95 backdrop-blur-xs"
            >
              {isCompleted ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Course Completed
                </>
              ) : (
                <>
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Forex Trading Course
                </>
              )}
            </Badge>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10243A]/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              {totalLessons} {totalLessons === 1 ? 'Lesson' : 'Lessons'}
            </span>
          </div>
        </div>
      )}

      <div className="p-4 xs:p-5 sm:p-7 space-y-5 sm:space-y-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-lg xs:text-xl sm:text-2xl font-semibold tracking-tight text-[#10243A] break-words">
            {title}
          </h2>
          <p className="text-sm sm:text-base leading-relaxed text-[#64748B]">
            {description}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 xs:p-4 sm:p-5 space-y-4">
          <ProgressBar value={progress} label="Course progress" />

          <div className="grid grid-cols-1 xs:grid-cols-2 gap-3 sm:gap-4 pt-1">
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
              <p className="text-xs font-medium text-[#64748B]">Completed lessons</p>
              <p className="mt-1 text-lg sm:text-xl font-semibold text-[#10243A] tabular-nums">
                {completedLessons}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
              <p className="text-xs font-medium text-[#64748B]">Total lessons</p>
              <p className="mt-1 text-lg sm:text-xl font-semibold text-[#10243A] tabular-nums">
                {totalLessons}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
          {currentLessonTitle ? (
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">
                {isCompleted ? 'Course Status' : 'Up Next'}
              </p>
              <p className="mt-0.5 text-sm font-medium text-[#0F172A] break-words sm:truncate">
                {isCompleted ? 'All lessons completed' : currentLessonTitle}
              </p>
            </div>
          ) : (
            <div />
          )}

          <ButtonLink to={actionTo} size="md" className="w-full sm:w-auto shrink-0">
            {actionLabel}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}
