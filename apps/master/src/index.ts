import { createApp } from './app.ts';
import { createServer } from 'http';
import { createServer as createHttpsServer } from 'https';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

const app = createApp();

function getHttpsOptions() {
  const keyPath = process.env.SSL_KEY_PATH || resolve(__dirname, '../certs/key.pem');
  const certPath = process.env.SSL_CERT_PATH || resolve(__dirname, '../certs/cert.pem');

  if (existsSync(keyPath) && existsSync(certPath)) {
    return {
      key: readFileSync(keyPath),
      cert: readFileSync(certPath),
    };
  }
  return null;
}

function start() {
  const httpsOptions = getHttpsOptions();

  if (httpsOptions && NODE_ENV === 'production') {
    const httpsServer = createHttpsServer(httpsOptions, app);
    httpsServer.listen(PORT, () => {
      console.log(`🚀 HTTPS Server running on port ${PORT} (${NODE_ENV})`);
    });
  } else {
    const httpServer = createServer(app);
    httpServer.listen(PORT, () => {
      console.log(`🚀 HTTP Server running on port ${PORT} (${NODE_ENV})`);
      if (!httpsOptions) {
        console.log('⚠️  HTTPS certificates not found. Running in HTTP mode.');
        console.log('   For HTTPS, add SSL_KEY_PATH and SSL_CERT_PATH to .env');
      }
    });
  }
}

start();