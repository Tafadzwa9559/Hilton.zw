import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import { buildOpenApiSpec } from '../docs/openapi';

export function createDocsRoutes() {
  const router = new Hono<AppBindings>();

  router.get('/openapi.json', (c) => {
    const url = new URL(c.req.url);
    const origin = `${url.protocol}//${url.host}`;
    return c.json(buildOpenApiSpec(origin), 200);
  });

  router.get('/docs', (c) => {
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Hilton.zw API Documentation — Swagger UI</title>
    <link
      rel="stylesheet"
      href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css"
    />
    <style>
      body {
        margin: 0;
        background: #F8FAFC;
        font-family: Inter, system-ui, sans-serif;
      }
      .topbar {
        background-color: #10243A !important;
      }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
    <script>
      window.onload = function () {
        window.ui = SwaggerUIBundle({
          url: '/openapi.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          persistAuthorization: true,
          displayRequestDuration: true,
          presets: [SwaggerUIBundle.presets.apis],
        });
      };
    </script>
  </body>
</html>`;

    return c.html(html, 200);
  });

  return router;
}
