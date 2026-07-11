import WebSocket from 'ws';

const ws = new WebSocket('ws://127.0.0.1:9234');

let step = 0;

ws.on('open', () => {
  console.log('[OK] WebSocket connection established');
});

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === 'ready') {
    console.log('[OK] Server ready on', msg.platform, 'shell:', msg.shell, 'cwd:', msg.cwd);
    // Step 1: test readLocalFile's exact cmd.exe fallback format
    step = 1;
    console.log('\n--- Step 1: type with 2>&1 (readLocalFile fallback format) ---');
    ws.send(JSON.stringify({
      id: 's1', type: 'exec',
      command: 'type "C:\\Users\\ay\\Downloads\\airetrai\\airetrai\\frontend-react\\package.json" 2>&1',
      timeout: 10000
    }));
    return;
  }
  if (msg.type === 'pong') return;

  if (msg.type === 'stdout') {
    if (step === 1) console.log('[OK] stdout:', msg.data.trim().substring(0, 500));
    else if (step === 2) console.log('[OK] stdout:', msg.data.trim());
    else if (step === 3) console.log('[OK] stdout:', msg.data.trim());
  }
  if (msg.type === 'stderr') {
    console.log(`[stderr step ${step}]:`, msg.data.trim());
  }
  if (msg.type === 'exit') {
    if (step === 1) {
      console.log(`[INFO] Step 1 exit=${msg.code}`);
      // Step 2: test readLocalFile binary detection (text file with \x00)
      step = 2;
      console.log('\n--- Step 2: test file existence check (test -f) ---');
      ws.send(JSON.stringify({
        id: 's2', type: 'exec',
        command: 'if exist "C:\\Users\\ay\\Downloads\\airetrai\\airetrai\\frontend-react\\package.json" (echo EXISTS) else (echo NOT_FOUND)',
        timeout: 5000
      }));
    } else if (step === 2) {
      console.log(`[INFO] Step 2 exit=${msg.code}`);
      // Step 3: test listLocalDirectory fallback (ls -la)
      step = 3;
      console.log('\n--- Step 3: dir /B for local directory listing ---');
      ws.send(JSON.stringify({
        id: 's3', type: 'exec',
        command: 'dir /B "C:\\Users\\ay\\Downloads\\airetrai\\airetrai\\frontend-react\\src" 2>&1',
        timeout: 5000
      }));
    } else if (step === 3) {
      console.log(`[INFO] Step 3 exit=${msg.code}`);
      ws.close();
    }
  }
  if (msg.type === 'error') {
    console.log(`[FAIL] Step ${step}:`, msg.message);
    ws.close();
  }
});

ws.on('close', () => {
  console.log('\nTest complete.');
  process.exit(0);
});
ws.on('error', (err) => {
  console.error('[FAIL]', err.message);
  process.exit(1);
});
setTimeout(() => { console.log('[FAIL] Timeout'); process.exit(1); }, 15000);
