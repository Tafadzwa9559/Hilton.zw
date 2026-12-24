import type { LearningTopic } from '../types';

/**
 * Static educational overview content for the public Landing Page.
 * All dynamic student, course, lesson, assessment, certificate, Telegram,
 * and administrative records are served from the Hilton.zw API and Supabase.
 */
export const LEARNING_TOPICS: LearningTopic[] = [
  {
    number: 1,
    title: 'Introduction to Forex Trading',
    description:
      'How the global currency market operates, trading sessions, and foundational market structure.',
    iconKey: 'globe',
  },
  {
    number: 2,
    title: 'Understanding Currency Pairs',
    description:
      'Base and quote currencies, major and minor pairs, and how exchange rates are priced.',
    iconKey: 'repeat',
  },
  {
    number: 3,
    title: 'Understanding Pips and Spreads',
    description:
      'Measuring price movement in pips, reading bid/ask spreads, and understanding lot sizes.',
    iconKey: 'ruler',
  },
  {
    number: 4,
    title: 'Reading Candlestick Charts',
    description:
      'Interpreting open, high, low, and close price action across multiple chart timeframes.',
    iconKey: 'candlestick',
  },
  {
    number: 5,
    title: 'Technical Analysis',
    description:
      'Identifying market trends, swings, and chart structure using objective visual analysis.',
    iconKey: 'trending',
  },
  {
    number: 6,
    title: 'Support and Resistance',
    description:
      'Mapping key price zones where buying and selling interest historically concentrates.',
    iconKey: 'layers',
  },
  {
    number: 7,
    title: 'Trading Strategies',
    description:
      'Building a structured trading plan with clear criteria, discipline, and review habits.',
    iconKey: 'compass',
  },
  {
    number: 8,
    title: 'Risk Management',
    description:
      'Position sizing, stop-loss placement, and capital preservation principles for responsible trading.',
    iconKey: 'shield',
  },
];

export const HOW_IT_WORKS_STEPS = [
  {
    step: 'STEP 1',
    title: 'Register & Get Approved',
    description:
      'Students create an account, verify their email address, and receive administrator approval to begin studying.',
  },
  {
    step: 'STEP 2',
    title: 'Complete Lessons & Assessments',
    description:
      'Watch each structured lesson in sequence and pass its 10-question assessment to unlock the next lesson.',
  },
  {
    step: 'STEP 3',
    title: 'Earn Your Certificate & Join',
    description:
      'Upon completing all lessons and assessments, receive your verified PDF certificate and private Telegram community access.',
  },
];
