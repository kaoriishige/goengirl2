import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

// キューに溜めるFlow生成ジョブ
interface FlowJob {
  jobId: string;
  storeName: string;
  scenes: {
    sceneIndex: number;
    title: string;
    imagePath: string;
    prompt: string;
  }[];
  currentSceneIndex: number;
  status: 'pending' | 'in_progress' | 'completed' | 'error';
}

let currentJob: FlowJob | null = null;
let completedClips: string[] = [];

const PORT = 50055;

const server = http.createServer((req, res) => {
  // CORSヘッダー
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host}`);

  // 1. スタジオやパイプラインからジョブを投入
  if (req.method === 'POST' && url.pathname === '/api/flow/submit-job') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        currentJob = {
          jobId: `job_${Date.now()}`,
          storeName: data.storeName || '店舗',
          scenes: data.scenes || [],
          currentSceneIndex: 0,
          status: 'pending'
        };
        completedClips = [];
        console.log(`\n[FlowBridge] 新規ジョブを受注: ${currentJob.storeName} (${currentJob.scenes.length} シーン)`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, jobId: currentJob.jobId }));
      } catch (e: any) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
    });
    return;
  }

  // 2. Chrome拡張機能が次のタスクを取得 (ポーリング)
  if (req.method === 'GET' && url.pathname === '/api/flow/next-task') {
    if (!currentJob || currentJob.status === 'completed' || currentJob.status === 'error') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ hasTask: false }));
      return;
    }

    if (currentJob.currentSceneIndex < currentJob.scenes.length) {
      const scene = currentJob.scenes[currentJob.currentSceneIndex];
      currentJob.status = 'in_progress';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        hasTask: true,
        jobId: currentJob.jobId,
        sceneIndex: scene.sceneIndex,
        totalScenes: currentJob.scenes.length,
        prompt: scene.prompt,
        imagePath: scene.imagePath
      }));
    } else {
      currentJob.status = 'completed';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ hasTask: false, completed: true }));
    }
    return;
  }

  // 3. Chrome拡張機能がダウンロード完了を報告
  if (req.method === 'POST' && url.pathname === '/api/flow/report-download') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        if (currentJob) {
          console.log(`[FlowBridge] シーン ${data.sceneIndex} の動画ダウンロード完了報告を受信`);
          currentJob.currentSceneIndex += 1;
          if (currentJob.currentSceneIndex >= currentJob.scenes.length) {
            currentJob.status = 'completed';
            console.log(`🎉 [FlowBridge] 全 ${currentJob.scenes.length} シーンのFlow生成が完了しました！`);
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (e: any) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
    });
    return;
  }

  // 4. ステータス確認
  if (req.method === 'GET' && url.pathname === '/api/flow/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      job: currentJob,
      completedClips
    }));
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`[FlowBridgeServer] Google Flow とスタジオを繋ぐ双方向ブリッジが起動しました (Port: ${PORT})`);
});
