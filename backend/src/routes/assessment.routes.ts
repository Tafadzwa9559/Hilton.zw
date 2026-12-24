import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { AssessmentService } from '../services/assessment.service';
import { uuidSchema } from '../validators/course.validator';
import { submitAssessmentAttemptSchema } from '../validators/assessment.validator';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createAssessmentRoutes(
  supabaseFactory: SupabaseClientFactory,
  assessmentService: AssessmentService = new AssessmentService(),
) {
  const router = new Hono<AppBindings>();

  /**
   * Returns student-facing assessment metadata and attempt summary for a lesson.
   * Never exposes questions, correct answers, or explanations.
   */
  router.get('/lessons/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const overview = await assessmentService.getStudentLessonAssessmentOverview(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      lessonId,
    );

    return ok(c, overview, 'Lesson assessment overview retrieved successfully');
  });

  /**
   * Starts a tracked 10-question assessment attempt after verifying video completion.
   * Strictly omits `is_correct` and `explanation` from all questions/options.
   */
  router.post('/lessons/:lessonId/start', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const started = await assessmentService.startAssessmentAttempt(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      lessonId,
    );

    return ok(c, started, 'Lesson assessment started successfully', 201);
  });

  /**
   * Submits all 10 answers for an in-progress attempt, marks on the server,
   * unlocks next lesson if passed, and evaluates course completion/certificate.
   */
  router.post('/attempts/:attemptId/submit', async (c) => {
    const attemptId = uuidSchema.parse(c.req.param('attemptId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = submitAssessmentAttemptSchema.parse(body);

    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await assessmentService.submitAssessmentAttempt(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      attemptId,
      parsed,
    );

    return ok(
      c,
      result,
      result.passed
        ? 'Assessment passed! Your lesson is now complete.'
        : 'Assessment submitted. Review your results and try again.',
    );
  });

  /**
   * Retrieves the graded review for a student's own submitted attempt.
   */
  router.get('/attempts/:attemptId', async (c) => {
    const attemptId = uuidSchema.parse(c.req.param('attemptId'));
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const review = await assessmentService.getSubmittedAttemptReview(
      adminSupabase,
      authUser.id,
      attemptId,
    );

    return ok(c, review, 'Assessment attempt results retrieved successfully');
  });

  return router;
}
