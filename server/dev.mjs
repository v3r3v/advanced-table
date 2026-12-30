import { createServer } from 'vite'
import { existsSync } from 'node:fs'
if (existsSync('.env')) process.loadEnvFile('.env')
const server = await createServer({
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 5175),
    strictPort: true,
    watch: { ignored: ['**/.data/**', '**/.qa/**', '**/site/**'] },
  },
  plugins: [
    {
      name: 'atlas-api',
      configureServer(vite) {
        vite.middlewares.use('/api', async (req, res) => {
          try {
            const { handle } = await import('./api.mjs')
            await handle(req, res)
          } catch (e) {
            console.error(e)
            if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'The data service is unavailable. Check the server logs.' }))
          }
        })
      },
    },
  ],
})
await server.listen()
server.printUrls()
