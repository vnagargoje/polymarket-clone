import http from 'node:http';

const port = Number(process.env.RELAYER_PORT || 8787);

const server = http.createServer((_, res) => {
  const payload = {
    success: false,
    error: 'Local relayer backend is decommissioned in native migration mode.',
    action: 'Use the frontend app server routes under /api/*.',
  };
  res.writeHead(410, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
});

server.listen(port, () => {
  console.log('[backend] decommissioned stub listening on :' + port);
});
