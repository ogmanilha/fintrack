import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { routes } from './routes.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Widget de conexão bancária da Pluggy (iframe) e logos das instituições
          frameSrc: ["'self'", 'https://connect.pluggy.ai'],
          imgSrc: ["'self'", 'data:', 'https://cdn.pluggy.ai'],
        },
      },
      // O login Open Finance abre o app/site do banco em popup a partir do widget
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    }),
  );
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  // Importação de extratos recebe o arquivo como texto: limite maior só nessas rotas
  const smallJson = express.json({ limit: '100kb' });
  const largeJson = express.json({ limit: '3mb' });
  app.use((req, res, next) => (req.path.startsWith('/api/imports') ? largeJson : smallJson)(req, res, next));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.use('/api', routes);
  if (env.STATIC_DIR) serveFrontend(app, path.resolve(process.cwd(), env.STATIC_DIR));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Serve a build do frontend no mesmo endereço da API (um único serviço no deploy):
 * cookies de sessão funcionam sem configuração de CORS/SameSite entre domínios.
 */
function serveFrontend(app: express.Express, dir: string) {
  const index = path.join(dir, 'index.html');
  if (!fs.existsSync(index)) {
    console.warn(`STATIC_DIR definido, mas ${index} não existe — frontend não será servido`);
    return;
  }
  app.use(
    express.static(dir, {
      index: false,
      setHeaders(res, file) {
        const name = path.basename(file);
        if (file.includes(`${path.sep}assets${path.sep}`)) {
          // Arquivos com hash no nome nunca mudam
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (name === 'sw.js' || name === 'manifest.webmanifest' || name === 'theme-init.js') {
          res.setHeader('Cache-Control', 'no-cache');
        }
        if (name === 'manifest.webmanifest') res.setHeader('Content-Type', 'application/manifest+json');
      },
    }),
  );
  // SPA: rotas do app devolvem o index.html (API e arquivos /assets inexistentes continuam 404)
  app.get(/^\/(?!api(\/|$)|assets\/).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}
