import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  CandlestickChart,
  Compass,
  Globe,
  Layers,
  Ruler,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { FOREX_MEDIA } from '../../assets';
import { HOW_IT_WORKS_STEPS, LEARNING_TOPICS } from '../../data/landingContent';
import { publicApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import type { ApiPublicCourse } from '../../types/api';
import type { LearningTopic } from '../../types';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const TOPIC_ICON_MAP: Record<LearningTopic['iconKey'], typeof Globe> = {
  globe: Globe,
  repeat: ArrowLeftRight,
  ruler: Ruler,
  candlestick: CandlestickChart,
  trending: TrendingUp,
  layers: Layers,
  compass: Compass,
  shield: ShieldCheck,
};

const DEFAULT_COURSE_TITLE = 'Forex Trading Foundations';
const DEFAULT_COURSE_DESCRIPTION =
  'A structured course covering foreign exchange fundamentals, chart reading, technical analysis, trading strategies, and disciplined risk management.';

export function LandingPage() {
  useDocumentTitle('Learn the Markets. Understand the Trade.');
  const { hash } = useLocation();
  const { session } = useAuth();

  const [heroImgSrc, setHeroImgSrc] = useState<string>(FOREX_MEDIA.heroWorkstation.url);
  const [courseImgSrc, setCourseImgSrc] = useState<string>(FOREX_MEDIA.courseCover.url);
  const [publicCourse, setPublicCourse] = useState<ApiPublicCourse | null>(null);
  const [loadingCourse, setLoadingCourse] = useState<boolean>(true);

  useEffect(() => {
    const controller = new AbortController();
    publicApi
      .getCourse({ signal: controller.signal })
      .then((course) => {
        if (course) {
          setPublicCourse(course);
          if (course.thumbnail_url) {
            setCourseImgSrc(course.thumbnail_url);
          }
        }
      })
      .catch(() => {
        // Keep public landing page usable even when backend is offline locally.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCourse(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!hash) return;
    const targetId = hash.replace('#', '');
    const element = document.getElementById(targetId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  }, [hash]);

  const displayedTitle = publicCourse?.title ?? DEFAULT_COURSE_TITLE;
  const displayedDescription = publicCourse?.description ?? DEFAULT_COURSE_DESCRIPTION;
  const displayedLessonCount = publicCourse?.lesson_count ?? LEARNING_TOPICS.length;

  const primaryCtaTo = session ? '/dashboard' : '/register';
  const primaryCtaLabel = session ? 'Go to Dashboard' : 'Start Learning';
  const courseCtaTo = session ? '/learn' : '/register';
  const courseCtaLabel = session ? 'Continue Course' : 'Start Course';

  return (
    <div className="bg-[#F8FAFC]">
      {/* Split-Screen Hero Section */}
      <section className="border-b border-[#E2E8F0] bg-white">
        <Container className="py-8 xs:py-10 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left: Editorial Copy & CTAs */}
            <div className="lg:col-span-6 space-y-5 sm:space-y-6 min-w-0">
              <Badge tone="primary">Forex Trading Education</Badge>

              <h1 className="text-[1.75rem] xs:text-3xl sm:text-5xl 2xl:text-[3.25rem] font-bold tracking-tight text-[#10243A] leading-[1.12] break-words">
                Master the Art of Forex Trading.
              </h1>

              <p className="max-w-xl text-sm xs:text-base sm:text-lg leading-relaxed text-[#64748B]">
                Build your understanding of the foreign exchange market through
                structured lessons covering market fundamentals, technical analysis,
                trading strategies and risk management.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <ButtonLink to={primaryCtaTo} size="lg" className="w-full sm:w-auto">
                  {primaryCtaLabel}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </ButtonLink>
                {!session && (
                  <ButtonLink
                    to="/login"
                    variant="outline"
                    size="lg"
                    className="w-full sm:w-auto"
                  >
                    Student Login
                  </ButtonLink>
                )}
              </div>

              <p className="pt-2.5 text-xs xs:text-sm font-medium text-[#10243A] border-t border-[#E2E8F0]">
                Structured learning. Practical knowledge. Better trading decisions.
              </p>
            </div>

            {/* Right: High-Definition Forex Trading Photograph */}
            <div className="lg:col-span-6 min-w-0">
              <div className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#10243A] shadow-md aspect-[16/10] sm:aspect-[16/9] lg:aspect-[5/4]">
                <img
                  src={heroImgSrc}
                  alt={FOREX_MEDIA.heroWorkstation.alt}
                  fetchPriority="high"
                  onError={() => {
                    if (heroImgSrc !== FOREX_MEDIA.heroWorkstation.fallbackUrl) {
                      setHeroImgSrc(FOREX_MEDIA.heroWorkstation.fallbackUrl);
                    }
                  }}
                  className="h-full w-full object-cover object-center"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#10243A]/75 via-[#10243A]/15 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-3 left-3 right-3 sm:bottom-5 sm:left-5 sm:right-5">
                  <div className="inline-flex max-w-full items-center gap-2 rounded-lg bg-[#10243A]/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] xs:text-xs font-medium text-white backdrop-blur-xs border border-white/10">
                    <CandlestickChart className="h-4 w-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
                    <span className="leading-snug">Learn the Markets. Understand the Trade.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Course Introduction Section (ONE Course Card Only) */}
      <section id="course" className="scroll-mt-16 py-12 sm:py-16 lg:py-20">
        <Container className="space-y-8 sm:space-y-10">
          <div className="max-w-2xl space-y-2.5 sm:space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              Structured Course
            </p>
            <h2 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Your Forex Learning Journey
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#64748B]">
              Learn how the foreign exchange market works, understand price movements
              and develop the knowledge needed to approach trading responsibly.
            </p>
          </div>

          <Card padding="none" className="overflow-hidden shadow-xs">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="relative lg:col-span-5 aspect-[16/10] sm:aspect-[16/9] lg:aspect-auto lg:min-h-[320px] bg-[#10243A]">
                <img
                  src={courseImgSrc}
                  alt={FOREX_MEDIA.courseCover.alt}
                  loading="lazy"
                  onError={() => {
                    if (courseImgSrc !== FOREX_MEDIA.courseCover.fallbackUrl) {
                      setCourseImgSrc(FOREX_MEDIA.courseCover.fallbackUrl);
                    }
                  }}
                  className="h-full w-full object-cover object-center"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-[#10243A]/45 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#10243A]/15"
                  aria-hidden="true"
                />
              </div>

              <div className="lg:col-span-7 p-4 xs:p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-6 min-w-0">
                <div className="space-y-3.5 sm:space-y-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Badge tone="primary">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      {loadingCourse
                        ? 'Loading lessons...'
                        : `${displayedLessonCount} Lessons`}
                    </Badge>
                    <span className="text-xs font-medium text-[#64748B]">
                      Sequential Video Curriculum
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#10243A] break-words">
                    {displayedTitle}
                  </h3>

                  <p className="text-sm sm:text-base leading-relaxed text-[#64748B]">
                    {displayedDescription}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-[#E2E8F0] pt-5">
                  <p className="text-xs sm:text-sm text-[#64748B]">
                    Complete all {displayedLessonCount} lessons in sequence to
                    unlock the private Telegram community.
                  </p>
                  <ButtonLink
                    to={courseCtaTo}
                    size="md"
                    className="w-full sm:w-auto shrink-0"
                  >
                    {courseCtaLabel}
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </ButtonLink>
                </div>
              </div>
            </div>
          </Card>
        </Container>
      </section>

      {/* What Students Will Learn Section */}
      <section
        id="about"
        className="scroll-mt-16 border-y border-[#E2E8F0] bg-white py-12 sm:py-16 lg:py-20"
      >
        <Container className="space-y-8 sm:space-y-12">
          <div className="max-w-2xl space-y-2.5 sm:space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              What Students Will Learn
            </p>
            <h2 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Core areas of Forex trading education
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#64748B]">
              Each lesson builds logically on the last so you develop clear market
              literacy before applying any trading concept.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {LEARNING_TOPICS.map((topic) => {
              const Icon = TOPIC_ICON_MAP[topic.iconKey];
              return (
                <div
                  key={topic.number}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-3 transition-colors duration-150 hover:border-[#BFDBFE] hover:bg-white min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB] shrink-0"
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                      0{topic.number}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-semibold text-[#10243A]">
                    {topic.title}
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-[#64748B]">
                    {topic.description}
                  </p>
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="scroll-mt-16 py-12 sm:py-16 lg:py-20">
        <Container className="space-y-8 sm:space-y-12">
          <div className="max-w-2xl space-y-2.5 sm:space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              How It Works
            </p>
            <h2 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              A straightforward path from enrolment to community
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-3">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <Card key={item.step} padding="lg" className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
                  {item.step}
                </p>
                <h3 className="text-base sm:text-lg font-semibold text-[#10243A]">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#64748B]">
                  {item.description}
                </p>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      {/* Deep Navy Call to Action */}
      <section className="pb-12 sm:pb-16 lg:pb-20">
        <Container>
          <div className="rounded-2xl bg-[#10243A] px-5 py-8 xs:px-6 sm:px-10 sm:py-12 text-white flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2 max-w-xl min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#93C5FD]">
                Hilton.zw Forex Academy
              </p>
              <h2 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight">
                Begin your structured Forex education today
              </h2>
              <p className="text-sm sm:text-base text-slate-300">
                Create your student account to access the course lessons in sequence,
                or log in to continue where you left off.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row w-full md:w-auto gap-3 shrink-0">
              <ButtonLink
                to={primaryCtaTo}
                variant="primary"
                size="md"
                className="w-full sm:w-auto"
              >
                {primaryCtaLabel}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </ButtonLink>
              {!session && (
                <ButtonLink
                  to="/login"
                  variant="outline"
                  size="md"
                  className="w-full sm:w-auto border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  Student Login
                </ButtonLink>
              )}
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
