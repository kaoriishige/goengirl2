const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const deployDir = path.resolve(__dirname, '../deploy/cloud_run');
const testPort = 8096;

console.log('Testing deploy/cloud_run package launch from:', deployDir);

const proc = spawn('node', ['server/cloud_run_api.js'], {
  cwd: deployDir,
  env: {
    ...process.env,
    PORT: String(testPort),
    API_PORT: String(testPort),
    NODE_ENV: 'test'
  },
  stdio: 'pipe'
});

proc.stdout.on('data', (d) => process.stdout.write(`[API OUT] ${d}`));
proc.stderr.on('data', (d) => process.stderr.write(`[API ERR] ${d}`));

setTimeout(() => {
  const req = http.get(`http://127.0.0.1:${testPort}/health`, (res) => {
    let data = '';
    res.on('data', c => data += c);
    res.on('end', () => {
      console.log(`\nHealth check status: ${res.statusCode}`);
      console.log(`Response: ${data}`);
      proc.kill('SIGINT');
      if (res.statusCode === 200) {
        console.log('✅ deploy/cloud_run package verified successfully!');
        process.exit(0);
      } else {
        console.error('❌ Health check failed');
        process.exit(1);
      }
    });
  });
  req.on('error', (err) => {
    console.error('❌ Request error:', err.message);
    proc.kill('SIGINT');
    process.exit(1);
  });
}, 1500);
