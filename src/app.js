import express from 'express';
import { fileURLToPath } from 'node:url';
import swaggerUi from 'swagger-ui-express';
import openapi from './docs/openapi.json' with { type: 'json' };
import { checkDatabaseConnection } from './db/pool.js';
import { ApiError } from './errors/ApiError.js';
import { errorHandler } from './middlewares/errorHandler.js';
import booksRoutes from './routes/books.routes.js';
import readersRoutes from './routes/readers.routes.js';
import loansRoutes from './routes/loans.routes.js';
import statsRoutes from './routes/stats.routes.js';

const app = express();

app.use(express.json());

app.get('/docs/openapi.json', (req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(null, {
  customSiteTitle: 'Web-MAGA — Swagger UI',
  swaggerOptions: { url: '/docs/openapi.json', tryItOutEnabled: true, validatorUrl: null },
}));

app.get('/api/health', async (req, res) => {
  try {
    await checkDatabaseConnection();
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});

app.use('/api/books', booksRoutes);
app.use('/api/readers', readersRoutes);
app.use('/api/loans', loansRoutes);
app.use('/api/statistics', statsRoutes);
app.use('/api/stats', statsRoutes);

app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url))));

app.use((req, res, next) => {
  next(ApiError.notFound('Эндпоинт не найден'));
});

app.use(errorHandler);

export default app;
