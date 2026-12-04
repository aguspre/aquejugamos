// Entrada serverless para Vercel: reutiliza la app Fastify compilada (dist/)
// como handler HTTP. Las rutas se redirigen aquí desde vercel.json.
import { buildApp } from '../dist/app.js';

let appPromise;

export default async function handler(req, res) {
  appPromise ??= buildApp().then(async (app) => {
    await app.ready();
    return app;
  });
  try {
    const app = await appPromise;
    app.server.emit('request', req, res);
  } catch (error) {
    appPromise = undefined;
    console.error('No se pudo iniciar la app', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Error de configuración del servidor' }));
  }
}
