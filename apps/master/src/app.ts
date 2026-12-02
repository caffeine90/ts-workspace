import express from 'express';
import { db, schema } from './db/index.ts';
import { eq, desc } from 'drizzle-orm';
import { z } from 'zod';

export function createApp(): express.Application {
  const app = express();

  // Middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // express.Request logging
  app.use((req: express.Request, _res: express.Response, next: express.NextFunction) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
    next();
  });

  // Health check
  app.get('/health', (_req: express.Request, res: express.Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // API routes
  const api = express.Router();

  // Users
  api.get('/users', async (_req: express.Request, res: express.Response) => {
    const users = await db.select().from(schema.users);
    res.json(users);
  });

  api.get('/users/:id', async (req: express.Request, res: express.Response) => {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, Number(req.params.id)),
      with: { posts: true },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });

  const createUserSchema = z.object({
    email: z.string().email(),
    name: z.string().min(1).max(255),
    passwordHash: z.string().min(8),
  });

  api.post('/users', async (req: express.Request, res: express.Response) => {
    const result = createUserSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.flatten() });
    }
    const [user] = await db.insert(schema.users).values(result.data).returning();
    res.status(201).json(user);
  });

  // Posts
  api.get('/posts', async (_req: express.Request, res: express.Response) => {
    const posts = await db.query.posts.findMany({
      with: { author: true },
      orderBy: (posts, { desc }) => [desc(posts.createdAt)],
    });
    res.json(posts);
  });

  api.get('/posts/:id', async (req: express.Request, res: express.Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(schema.posts.id, Number(req.params.id)),
      with: { author: true },
    });
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.json(post);
  });

  const createPostSchema = z.object({
    title: z.string().min(1).max(255),
    slug: z.string().min(1).max(255),
    content: z.string().min(1),
    excerpt: z.string().optional(),
    published: z.boolean().default(false),
    authorId: z.number().int().positive(),
  });

  api.post('/posts', async (req: express.Request, res: express.Response) => {
    const result = createPostSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.flatten() });
    }
    const [post] = await db.insert(schema.posts).values(result.data).returning();
    res.status(201).json(post);
  });

  app.use('/api', api);

  // Error handling
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  // 404
  app.use((_req: express.Request, res: express.Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}