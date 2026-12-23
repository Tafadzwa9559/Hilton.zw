-- Hilton.zw — Initial Course Seed
-- Migration: 202612230003_seed_initial_course.sql
--
-- Seeds the initial Hilton.zw course and sequential lessons idempotently so a
-- newly provisioned database is immediately usable by the frontend and API.
-- Replace placeholder video_id values via POST /api/admin/videos/upload and
-- PUT /api/admin/lessons/:lessonId once Cloudflare Stream videos are uploaded.

INSERT INTO public.courses (id, title, description, thumbnail_url, published)
VALUES (
  '10000000-0000-4000-8000-000000000001',
  'Modern Digital Business & Career Foundations',
  'Master essential digital workflows, structured communication, online productivity systems, and career growth strategies through clear, step-by-step video lessons.',
  NULL,
  TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.lessons (
  id,
  course_id,
  title,
  description,
  video_id,
  duration_seconds,
  sequence_number,
  published
)
VALUES
  (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Welcome & Setting Up Your Learning Plan',
    'Understand how Hilton.zw lessons are structured, set clear weekly milestones, and organise your personal study schedule so you stay consistent from day one.',
    NULL,
    720,
    1,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001',
    'Core Digital Productivity Systems',
    'Learn how to organise files, notes, and tasks cleanly so you can work efficiently across laptop and mobile devices without losing track of priorities.',
    NULL,
    1080,
    2,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000001',
    'Clear Professional Writing & Communication',
    'Write concise emails, proposals, and project updates that earn trust and prompt fast responses from clients, teams, and collaborators.',
    NULL,
    1320,
    3,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000001',
    'Researching Opportunities & Validating Ideas',
    'Apply a structured framework to evaluate market needs, analyse competitors, and identify practical opportunities worth investing your time in.',
    NULL,
    1500,
    4,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000001',
    'Building a Standout Personal Portfolio',
    'Turn completed exercises into concrete case studies that clearly communicate your problem-solving process and results to employers or clients.',
    NULL,
    1680,
    5,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000001',
    'Managing Client & Team Collaboration',
    'Establish clear expectations, run focused check-ins, and handle feedback professionally throughout every stage of a project.',
    NULL,
    1440,
    6,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000001',
    'Presenting Your Work with Confidence',
    'Structure clear visual walkthroughs and concise verbal summaries so decision-makers quickly grasp the value of your work.',
    NULL,
    1200,
    7,
    TRUE
  ),
  (
    '20000000-0000-4000-8000-000000000008',
    '10000000-0000-4000-8000-000000000001',
    'Next Steps & Joining the Hilton.zw Community',
    'Review your completed milestones, build a 90-day growth roadmap, and prepare to connect with fellow graduates inside the learner community.',
    NULL,
    900,
    8,
    TRUE
  )
ON CONFLICT (id) DO NOTHING;
