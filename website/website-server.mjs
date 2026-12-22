import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const siteRoot = path.join(projectRoot, '景德镇陶瓷', '景德镇陶瓷')
const port = Number(process.argv[2] || process.env.WEBSITE_PORT || 8080)
const agentPort = Number(process.env.AGENT_PORT || 8787)
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.ply': 'application/octet-stream', '.glb': 'model/gltf-binary',
}

/**
 * 将请求路径映射到站点根目录，并把根路径指向开屏页面。
 * @param {string} requestUrl 浏览器请求的 URL
 * @returns {string|null} 校验后的本地文件路径，非法路径返回 null
 */
function getSafeFilePath(requestUrl) {
  const requestPath = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname)
  const relativePath = requestPath === '/' ? 'splash/index.html' : requestPath.replace(/^\/+/, '')
  const filePath = path.resolve(siteRoot, relativePath)
  if (filePath !== siteRoot && !filePath.startsWith(`${siteRoot}${path.sep}`)) return null
  return filePath
}

/**
 * 将同源的对话请求转发给本次启动的智能体端口。
 * @param {http.IncomingMessage} request 浏览器请求
 * @param {http.ServerResponse} response 浏览器响应
 */
function proxyAgentRequest(request, response) {
  const upstream = http.request({
    hostname: '127.0.0.1', port: agentPort, path: '/api/chat', method: 'POST',
    headers: { 'Content-Type': request.headers['content-type'] || 'application/json' },
  }, (agentResponse) => {
    response.writeHead(agentResponse.statusCode || 502, {
      'Content-Type': agentResponse.headers['content-type'] || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    agentResponse.pipe(response)
  })
  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ error: '智能导览服务暂时不可用。' }))
  })
  request.pipe(upstream)
}

/**
 * 以正确的 MIME 与无缓存策略把本地文件流式返回给浏览器。
 * @param {string} filePath 本地文件绝对路径
 * @param {fs.Stats} stats 文件状态
 * @param {http.ServerResponse} response 浏览器响应
 */
function streamFile(filePath, stats, response) {
  response.writeHead(200, {
    'Cache-Control': 'no-cache', 'Content-Length': stats.size,
    'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
  })
  fs.createReadStream(filePath).pipe(response)
}

/**
 * 返回网站静态文件或转发智能体请求。
 * @param {http.IncomingMessage} request 浏览器请求
 * @param {http.ServerResponse} response 浏览器响应
 */
function serveFile(request, response) {
  if (request.url === '/api/chat' && request.method === 'POST') {
    proxyAgentRequest(request, response)
    return
  }
  let filePath
  try { filePath = getSafeFilePath(request.url || '/') } catch { response.writeHead(400); response.end('Bad Request'); return }
  if (!filePath) { response.writeHead(403); response.end('Forbidden'); return }
  fs.stat(filePath, (error, stats) => {
    if (error) { response.writeHead(404); response.end('Not Found'); return }
    if (stats.isFile()) { streamFile(filePath, stats, response); return }
    // 目录请求回退到 index.html（如 /splash/）
    if (stats.isDirectory()) {
      const idxPath = path.join(filePath, 'index.html')
      fs.stat(idxPath, (e2, s2) => {
        if (e2 || !s2.isFile()) { response.writeHead(404); response.end('Not Found'); return }
        streamFile(idxPath, s2, response)
      })
      return
    }
    response.writeHead(404); response.end('Not Found')
  })
}

const host = process.env.WEBSITE_HOST || '127.0.0.1'

http.createServer(serveFile).listen(port, host, () => {
  console.log(`Website server: http://${host}:${port}/`)
})
