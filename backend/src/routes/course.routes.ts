import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { CourseService } from '../services/course.service';
import { LessonService } from '../services/lesson.service';
import { uuidSchema } from '../validators/course.validator';
import { ok } from '../utils/response';

export function createCourseRoutes(
  supabaseFactory: SupabaseClientFactory,
  courseService: CourseService = new CourseService(),
  lessonService: LessonService = new LessonService(),
) {
  const router = new Hono<AppBindings>();

  router.get('/', async (c) => {
    const userSupabase = c.get('userSupabase');
    const courses = await courseService.listPublishedCourses(userSupabase);
    return ok(c, courses, 'Courses retrieved successfully');
  });

  router.get('/:courseId', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const userSupabase = c.get('userSupabase');
    const course = await courseService.getPublishedCourse(userSupabase, courseId);
    return ok(c, course, 'Course retrieved successfully');
  });

  router.get('/:courseId/modules', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const userSupabase = c.get('userSupabase');
    await courseService.getPublishedCourse(userSupabase, courseId);
    const modules = await lessonService.listCourseModules(userSupabase, courseId);
    return ok(c, modules, 'Course modules retrieved successfully');
  });

  router.get('/:courseId/lessons', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const lessons = await lessonService.listCourseLessonsForStudent(
      userSupabase,
      adminSupabase,
      authUser.id,
      courseId,
    );

    return ok(c, lessons, 'Course lessons retrieved successfully');
  });

  router.get('/:courseId/progress', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const summary = await courseService.getCourseProgressSummary(
      userSupabase,
      adminSupabase,
      authUser.id,
      courseId,
    );

    return ok(c, summary, 'Course progress retrieved successfully');
  });

  router.get('/:courseId/enrollment', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');

    const enrollment = await courseService.getStudentEnrollment(
      userSupabase,
      authUser.id,
      courseId,
    );

    return ok(c, enrollment, 'Enrolment status retrieved successfully');
  });

  router.post('/:courseId/enrollment', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await courseService.enrollStudent(
      userSupabase,
      adminSupabase,
      authUser.id,
      courseId,
    );

    return ok(
      c,
      result.enrollment,
      result.already_enrolled
        ? 'Student is already enrolled in this course'
        : 'Enrolled in course successfully',
      result.already_enrolled ? 200 : 201,
    );
  });

  return router;
}
