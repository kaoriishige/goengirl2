const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TOOLS_JRE_DIR = path.join(ROOT_DIR, '.tools', 'jre');

function findJavaBinDir(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.toLowerCase() === 'bin' && fs.existsSync(path.join(full, 'java.exe'))) {
        return full;
      }
      const sub = findJavaBinDir(full);
      if (sub) return sub;
    }
  }
  return null;
}

const javaBin = findJavaBinDir(TOOLS_JRE_DIR);
const env = { ...process.env };
if (javaBin) {
  const javaHome = path.dirname(javaBin);
  env.JAVA_HOME = javaHome;
  env.PATH = `${javaBin};${env.PATH}`;
  console.log('✅ Java detected at:', javaBin);
  console.log('✅ JAVA_HOME set to:', javaHome);
} else {
  console.warn('⚠️ Java not found in .tools/jre');
}

console.log('🚀 Firebase Emulator (Auth: 9099, Firestore: 8080) 起動開始...');
// Windows では npx.cmd -y を使用して非対話実行
const child = spawn('npx.cmd -y firebase emulators:start --project goengirl-staging --only auth,firestore', {
  cwd: ROOT_DIR,
  env,
  shell: true,
  stdio: 'inherit'
});

child.on('exit', (code) => {
  console.log('Emulator exited with code:', code);
});
