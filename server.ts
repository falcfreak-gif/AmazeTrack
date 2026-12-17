import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI, Type } from '@google/genai';
import { getCuratedDailyBenefits, getDayOfYear } from './src/data/dailyQuotes.ts';
import {
  generateDailyRunnerTasks,
  getDayMicrocycle,
  normalizeDateKey,
  resolveVibeId
} from './src/data/dailyTasksEngine.ts';
import { registerFoodNutritionRoutes } from './src/server/foodNutritionRoutes.ts';

async function startServer() {
  const app = express();
  const distPath = path.join(process.cwd(), 'dist');
  const isProduction = process.env.NODE_ENV === 'production';
  const PORT = isProduction ? (Number(process.env.PORT) || 3000) : 3000;

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Enforce secure body parsing limits (1MB default; /api/food/* uses dedicated 6MB image parser)
  const defaultJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/food/')) return next();
    return defaultJsonParser(req, res, next);
  });

  // Security response headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Serve exact matching local MediaPipe Pose WASM binaries for instant on-device CV verification
  const mpWasmDir = path.join(process.cwd(), 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
  if (fs.existsSync(mpWasmDir)) {
    app.use('/mediapipe/wasm', express.static(mpWasmDir, { maxAge: '7d' }));
  }

  // Memory-based rate limiter per IP to prevent spam and quota depletion
  const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
  const createRateLimiter = (limit: number, windowMs: number) => {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const forwarded = req.headers['x-forwarded-for'];
      const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip || 'client';
      const key = `${ip}_${req.path}`;
      const now = Date.now();
      const entry = rateLimitMap.get(key);

      if (!entry || now > entry.resetTime) {
        rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
        return next();
      }

      if (entry.count >= limit) {
        return res.status(429).json({ error: 'Too many requests. Please try again later.' });
      }

      entry.count++;
      next();
    };
  };

  // Check if GEMINI_API_KEY is available
  const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ 
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  }) : null;

  registerFoodNutritionRoutes(app, ai, createRateLimiter);

  app.post('/api/generate-image', createRateLimiter(15, 60 * 1000), async (req, res) => {
    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    try {
      const { prompt, size } = req.body || {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'A valid text prompt is required.' });
      }
      if (prompt.length > 1000) {
        return res.status(400).json({ error: 'Prompt must be 1000 characters or fewer.' });
      }

      const validSizes = ['1K', '2K', '4K'];
      const imageSize = validSizes.includes(size) ? size : '1K';

      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-image',
        contents: {
          parts: [{ text: prompt }]
        },
        config: {
          imageConfig: {
            aspectRatio: '1:1',
            imageSize: imageSize as any
          }
        }
      });

      let base64Image = '';
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          base64Image = part.inlineData.data;
          break;
        }
      }

      if (base64Image) {
        res.json({ imageUrl: `data:image/png;base64,${base64Image}` });
      } else {
        res.status(500).json({ error: 'Failed to generate image.' });
      }
    } catch (error: any) {
      console.error('Image generation error:', error);
      res.status(500).json({ error: error.message || 'Image generation failed' });
    }
  });

  // In-memory cache for daily food & health benefits (TTL: 24 hours per calendar date)
  const dailyQuotesCache = new Map<string, { timestamp: number; data: any; source: string }>();

  // API: Get daily food & health benefits (Refreshes automatically every single day)
  app.get('/api/daily-quotes', createRateLimiter(60, 60 * 1000), async (req, res) => {
    const rawDate = typeof req.query.date === 'string' ? req.query.date : '';
    const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
    const forceRefresh = req.query.forceRefresh === 'true';
    const packOffset = Math.max(0, Math.min(parseInt((req.query.offset as string) || '0', 10) || 0, 10));
    const cacheKey = `v4_benefits_${dateStr}_offset_${packOffset}`;

    if (!forceRefresh) {
      const cached = dailyQuotesCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 24 * 60 * 60 * 1000) {
        return res.json({
          success: true,
          date: dateStr,
          source: cached.source,
          cached: true,
          benefits: cached.data
        });
      }
    }

    // Attempt generation with Gemini AI if available
    if (ai) {
      try {
        const d = new Date(dateStr);
        const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] || 'Today';

        const prompt = `You are a sports nutritionist and preventive health educator for AmazeTrack athletes.
Today is ${dayOfWeek}, calendar date: ${dateStr} (variation pack #${packOffset + 1}).
Generate 8 distinct, practical, science-backed daily food health benefits explaining what specific everyday food improves in the human body.
Cover varied body systems across the 8 items: Heart & Stamina, Muscles & Recovery, Brain & Focus, Joints & Inflammation, Gut & Digestion, Eyes & Skin, Immunity, and Sleep & Energy.

Guidelines:
- "food": Simple, everyday whole food name (1-3 words, e.g. "Beetroot", "Spinach", "Salmon", "Walnuts", "Turmeric", "Greek Yogurt", "Bananas", "Chia Seeds").
- "bodySystem": Short 2-3 word body area (e.g. "Heart & Stamina", "Brain & Focus", "Joints & Repair").
- "headline": One crisp, clear sentence (12-18 words) stating exactly what the food improves in the body.
- "keyNutrient": Short practical highlight (e.g. "Omega-3 EPA & DHA · 2 servings weekly").
- Return an array of exactly 8 objects.`;

        const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
        let responseText: string | undefined;

        for (const modelName of candidateModels) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      food: { type: Type.STRING },
                      bodySystem: { type: Type.STRING },
                      headline: { type: Type.STRING },
                      keyNutrient: { type: Type.STRING }
                    },
                    required: ['food', 'bodySystem', 'headline', 'keyNutrient']
                  }
                }
              }
            });
            if (response.text) {
              responseText = response.text;
              break;
            }
          } catch (mErr: any) {
            console.warn(`Daily benefits generation attempt on ${modelName} encountered:`, mErr?.message);
          }
        }

        if (responseText) {
          const parsed = JSON.parse(responseText);
          if (Array.isArray(parsed) && parsed.length >= 4) {
            const palettes = ['#1B7A43', '#0F766E', '#B44E21', '#2554C7', '#A85200', '#6D28D9', '#B81D65', '#D61C06'];
            const fullBenefits = parsed.slice(0, 8).map((item: any, idx: number) => ({
              id: `gemini-benefit-${dateStr}-${packOffset}-${idx}`,
              food: String(item.food || 'Whole Food').trim(),
              bodySystem: String(item.bodySystem || 'Daily Health').trim(),
              headline: String(item.headline || '').trim(),
              keyNutrient: String(item.keyNutrient || 'Daily Nutrition').trim(),
              accent: palettes[idx % palettes.length],
            })).filter((b: any) => b.headline.length > 0);

            if (fullBenefits.length >= 4) {
              dailyQuotesCache.set(cacheKey, { timestamp: Date.now(), data: fullBenefits, source: 'gemini' });
              return res.json({
                success: true,
                date: dateStr,
                source: 'gemini',
                cached: false,
                benefits: fullBenefits
              });
            }
          }
        }
      } catch (err: any) {
        console.warn('AI Daily benefits fallback to curated:', err?.message);
      }
    }

    // Fallback to deterministic calendar-seeded nutrition benefits library
    const curatedBenefits = getCuratedDailyBenefits(dateStr, packOffset, 8);
    dailyQuotesCache.set(cacheKey, { timestamp: Date.now(), data: curatedBenefits, source: 'curated' });
    return res.json({
      success: true,
      date: dateStr,
      source: 'curated',
      benefits: curatedBenefits
    });
  });

  // In-memory cache for runner tasks to conserve API quota (TTL: 4 hours)
  const tasksCache = new Map<string, { timestamp: number; data: any; source: string }>();
  const TASKS_CACHE_TTL_MS = 4 * 60 * 60 * 1000;

  // AI-Generated Day-by-Day Daily Tasks for Runners
  app.post('/api/generate-daily-tasks', createRateLimiter(30, 60 * 1000), async (req, res) => {
    const rawVibe = typeof req.body?.vibe === 'string' ? req.body.vibe.slice(0, 120) : 'balanced';
    const rawVibeId = typeof req.body?.vibeId === 'string' ? req.body.vibeId.slice(0, 40) : undefined;
    const rawLevel = typeof req.body?.runnerLevel === 'string' ? req.body.runnerLevel.slice(0, 50) : 'intermediate';
    const rawName = typeof req.body?.runnerName === 'string' ? req.body.runnerName.slice(0, 100) : 'Runner';
    const rawDistance = typeof req.body?.recentDistance === 'number' && isFinite(req.body.recentDistance)
      ? Math.max(0, Math.min(req.body.recentDistance, 1000))
      : 0;
    const rawWeeklyGoal = typeof req.body?.weeklyGoalKm === 'number' && isFinite(req.body.weeklyGoalKm)
      ? Math.max(5, Math.min(req.body.weeklyGoalKm, 300))
      : 0;
    const dateKey = normalizeDateKey(typeof req.body?.date === 'string' ? req.body.date : undefined);
    const forceRefresh = req.body?.forceRefresh === true;
    const refreshSeed = typeof req.body?.refreshSeed === 'number' && isFinite(req.body.refreshSeed)
      ? Math.max(0, Math.min(Math.floor(req.body.refreshSeed), 50))
      : 0;
    const excludeTitles: string[] = Array.isArray(req.body?.excludeTitles)
      ? req.body.excludeTitles
          .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item: string) => item.trim().slice(0, 100))
          .slice(0, 24)
      : [];

    const microcycle = getDayMicrocycle(dateKey);
    const vibeId = rawVibeId ? resolveVibeId(rawVibeId) : microcycle.recommendedVibe;
    const dayOfYear = getDayOfYear(dateKey);
    const cacheKey = `${dateKey}_${vibeId}_${rawLevel.toLowerCase()}_v5_${refreshSeed}`;

    // Return cached workout for this exact day + vibe + level + variant when not force-refreshing
    if (!forceRefresh && excludeTitles.length === 0) {
      const cached = tasksCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < TASKS_CACHE_TTL_MS) {
        return res.json({
          success: true,
          source: cached.source,
          cached: true,
          data: cached.data
        });
      }
    }

    const buildCuratedFallback = () =>
      generateDailyRunnerTasks({
        vibe: rawVibe,
        vibeId,
        runnerLevel: rawLevel,
        recentDistance: rawDistance,
        date: dateKey,
        refreshSeed,
        excludeTitles
      });

    if (!ai) {
      const curated = buildCuratedFallback();
      tasksCache.set(cacheKey, { timestamp: Date.now(), data: curated, source: 'curated' });
      return res.json({
        success: true,
        fallback: true,
        source: 'curated',
        data: curated
      });
    }

    try {
      const exclusionClause = excludeTitles.length > 0
        ? `\nSTRICT ANTI-REPEAT REQUIREMENT — Do NOT reuse or closely mimic any of these recently assigned task titles:\n- ${excludeTitles.join('\n- ')}\n`
        : '';

      const prompt = `You are an elite running and conditioning coach for AmazeTrack.
Generate a brand-new, date-specific daily workout & recovery pack for athlete "${rawName || 'Runner'}".
- Calendar Date: ${dateKey} (${microcycle.weekdayName}, Day #${dayOfYear} of the year)
- Daily Training Microcycle: ${microcycle.cycleLabel} (${microcycle.promptHint})
- Daily Variation Seed: #${refreshSeed + 1} (must produce a completely distinct workout set from prior days)
- Runner Experience Level: ${rawLevel || 'intermediate'}
- Recent 7-Day Mileage: ${rawDistance ? `${rawDistance} km` : 'Fresh start'}${rawWeeklyGoal ? `\n- Weekly Mileage Goal: ${rawWeeklyGoal} km` : ''}${exclusionClause}
Guidelines:
1. Provide a sharp, inspiring theme, concise subtitle, coach quote, and focusTag for today's conditioning session.
2. Provide exactly 3 physical daily workout & recovery tasks (do NOT include a running distance task — running is tracked separately as the Weekly Task):
   - Task 1 (category: "warmup"): Fresh dynamic bodyweight activation drill verifiable via live pose tracking (such as 20 High Knees, 20 Jumping Jacks, 10 Alternating Lunges, or 12 Bodyweight Squats) (targetDistanceKm: 0).
   - Task 2 (category: "strength"): Bodyweight strength or core drill verifiable via live pose tracking (such as 10 Push-Ups, a 30-second Forearm Plank, 6 Pull-Ups, or 15 Bodyweight Squats — must be a different exercise than Task 1) (targetDistanceKm: 0).
   - Task 3 (category: "recovery"): Specific stretching, mobility, foam rolling, or calm breathing routine (targetDistanceKm: 0).
3. Do NOT include running distance, social media, chat, photo, or any in-app activity tasks. Provide realistic XP (50 to 80) and intensity ("Easy", "Moderate", or "Active Recovery").`;

      let responseText: string | undefined;
      const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let lastErr: any = null;

      for (const modelName of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  theme: { type: Type.STRING },
                  subtitle: { type: Type.STRING },
                  quote: { type: Type.STRING },
                  focusTag: { type: Type.STRING },
                  tasks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        title: { type: Type.STRING },
                        description: { type: Type.STRING },
                        category: {
                          type: Type.STRING,
                          enum: ["warmup", "strength", "recovery"],
                          description: "Must be one of: warmup, strength, recovery"
                        },
                        targetDistanceKm: { type: Type.NUMBER, description: "Always 0 for daily workout & recovery tasks" },
                        targetMinutes: { type: Type.NUMBER, description: "Estimated duration in minutes" },
                        xp: { type: Type.NUMBER, description: "Reward points (50-80)" },
                        intensity: { type: Type.STRING, description: "One of: Easy, Moderate, Active Recovery" },
                        tips: { type: Type.STRING, description: "Coach advice" }
                      },
                      required: ["id", "title", "description", "category", "xp", "intensity"]
                    }
                  }
                },
                required: ["theme", "subtitle", "quote", "focusTag", "tasks"]
              }
            }
          });

          if (response.text) {
            responseText = response.text;
            break;
          }
        } catch (mErr: any) {
          lastErr = mErr;
          const errStr = String(mErr?.message || mErr);
          if (errStr.includes('429') || errStr.includes('RESOURCE_EXHAUSTED') || errStr.includes('quota')) {
            continue;
          }
        }
      }

      if (!responseText) {
        throw lastErr || new Error('No response from AI models');
      }

      const parsedData = JSON.parse(responseText);
      const allowedDailyCategories = new Set(['warmup', 'strength', 'recovery']);
      const inAppActivityPattern = /\b(crew chat|chat|rsvp|leaderboard|club chat|upload photo|progress photo|timeline photo|run moment|share a post|social|invite a partner|in-app|pin a)\b/i;

      const normalizedTasks = Array.isArray(parsedData?.tasks)
        ? parsedData.tasks
            .filter((t: any) => {
              const cat = String(t?.category || '').toLowerCase();
              const combinedText = `${t?.title || ''} ${t?.description || ''}`;
              return allowedDailyCategories.has(cat) && !inAppActivityPattern.test(combinedText);
            })
            .slice(0, 3)
            .map((t: any, idx: number) => ({
              ...t,
              category: String(t.category).toLowerCase(),
              id: `task-${dateKey}-${idx}-${String(t.category).toLowerCase()}`,
              targetDistanceKm: 0,
              targetMinutes: typeof t.targetMinutes === 'number' ? t.targetMinutes : 6,
              xp: typeof t.xp === 'number' ? t.xp : 60,
            }))
        : [];

      if (normalizedTasks.length < 3) {
        throw new Error('Incomplete daily workout task list returned by model');
      }

      const finalPayload = {
        ...parsedData,
        dayCycleLabel: microcycle.cycleLabel,
        dateKey,
        variantIndex: refreshSeed,
        tasks: normalizedTasks
      };

      tasksCache.set(cacheKey, { timestamp: Date.now(), data: finalPayload, source: 'gemini' });

      return res.json({
        success: true,
        source: 'gemini',
        data: finalPayload
      });
    } catch (error: any) {
      console.log('Gemini daily tasks notice: Serving day-rotated curated training plan.');
      const curated = buildCuratedFallback();
      tasksCache.set(cacheKey, { timestamp: Date.now(), data: curated, source: 'curated' });

      return res.json({
        success: true,
        fallback: true,
        source: 'curated',
        data: curated
      });
    }
  });

  const applyPwaCors = (req: express.Request, res: express.Response) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
  };

  // Serve Service Worker with proper MIME type and scope header for PWA installation
  app.get(['/sw.js', '/dev-sw.js'], (req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    applyPwaCors(req, res);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const publicSw = path.join(process.cwd(), 'public', 'sw.js');
    const distSw = path.join(process.cwd(), 'dist', 'sw.js');
    if (fs.existsSync(publicSw)) {
      res.sendFile(publicSw);
    } else if (fs.existsSync(distSw)) {
      res.sendFile(distSw);
    } else {
      res.status(200).send(`
        self.addEventListener('install', e => self.skipWaiting());
        self.addEventListener('activate', e => e.waitUntil(clients.claim()));
        self.addEventListener('fetch', e => e.respondWith(fetch(e.request)));
      `);
    }
  });

  // Serve Manifest with application/manifest+json and credential-compatible CORS
  app.get(['/manifest.json', '/manifest.webmanifest'], (req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    applyPwaCors(req, res);
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const publicManifest = path.join(process.cwd(), 'public', 'manifest.json');
    const distManifest = path.join(distPath, 'manifest.json');
    const distWebManifest = path.join(distPath, 'manifest.webmanifest');
    if (fs.existsSync(publicManifest)) {
      res.sendFile(publicManifest);
    } else if (fs.existsSync(distManifest)) {
      res.sendFile(distManifest);
    } else if (fs.existsSync(distWebManifest)) {
      res.sendFile(distWebManifest);
    } else {
      res.status(404).end();
    }
  });

  // Explicit PWA Icon routes with credential-compatible CORS headers
  app.get([
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/pwa-maskable-192x192.png',
    '/pwa-maskable-512x512.png',
    '/apple-touch-icon.png',
    '/apple-touch-icon-180x180.png',
    '/apple-touch-icon-precomposed.png',
    '/icon.png',
    '/icon.svg',
    '/favicon.ico',
    '/favicon-32x32.png',
    '/favicon-16x16.png'
  ], (req, res, next) => {
    applyPwaCors(req, res);
    res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
    next();
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (mode=${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
