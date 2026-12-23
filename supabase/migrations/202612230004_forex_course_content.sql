-- Hilton.zw — Forex Trading Education Course Content Alignment
-- Migration: 202612230004_forex_course_content.sql
--
-- Updates the seeded initial course and its 8 sequential lessons to match
-- the Hilton.zw Forex Trading Education Platform curriculum cleanly without
-- modifying prior migration files.

UPDATE public.courses
SET
  title = 'Forex Trading Foundations',
  description = 'A structured course covering foreign exchange fundamentals, chart reading, technical analysis, trading strategies, and disciplined risk management.'
WHERE id = '10000000-0000-4000-8000-000000000001';

UPDATE public.lessons
SET
  title = 'Introduction to Forex Trading',
  description = 'Understand what the foreign exchange market is, who participates in global currency trading, how trading sessions work across London, New York, Tokyo, and Sydney, and what to expect from structured study.',
  duration_seconds = 840
WHERE id = '20000000-0000-4000-8000-000000000001';

UPDATE public.lessons
SET
  title = 'Understanding Currency Pairs',
  description = 'Learn how currencies are quoted in pairs, the difference between base and quote currencies, and how major, minor, and cross pairs behave differently in liquidity and volatility.',
  duration_seconds = 960
WHERE id = '20000000-0000-4000-8000-000000000002';

UPDATE public.lessons
SET
  title = 'Understanding Pips and Spreads',
  description = 'Master how price movement is measured in pips and pipettes, how bid and ask prices form the spread, and how lot sizing connects pip movement to position exposure.',
  duration_seconds = 1080
WHERE id = '20000000-0000-4000-8000-000000000003';

UPDATE public.lessons
SET
  title = 'Reading Candlestick Charts',
  description = 'Interpret open, high, low, and close prices through Japanese candlestick charts. Recognise how candlestick bodies and wicks reflect buying and selling pressure across timeframes.',
  duration_seconds = 1320
WHERE id = '20000000-0000-4000-8000-000000000004';

UPDATE public.lessons
SET
  title = 'Technical Analysis',
  description = 'Build an objective framework for evaluating market trends, ranges, swings, and momentum using clean chart structure and top-down multi-timeframe analysis.',
  duration_seconds = 1440
WHERE id = '20000000-0000-4000-8000-000000000005';

UPDATE public.lessons
SET
  title = 'Support and Resistance',
  description = 'Learn how to map key horizontal price zones where buyers and sellers historically react, recognise role-reversal zones, and distinguish clean breakouts from false breaks.',
  duration_seconds = 1200
WHERE id = '20000000-0000-4000-8000-000000000006';

UPDATE public.lessons
SET
  title = 'Trading Strategies',
  description = 'Structure a repeatable trading plan with defined entry criteria, invalidation points, trade management rules, and a post-trade review journal.',
  duration_seconds = 1560
WHERE id = '20000000-0000-4000-8000-000000000007';

UPDATE public.lessons
SET
  title = 'Risk Management',
  description = 'Protect trading capital through consistent position sizing, stop-loss placement, sensible risk-to-reward ratios, and disciplined drawdown limits.',
  duration_seconds = 1320
WHERE id = '20000000-0000-4000-8000-000000000008';
