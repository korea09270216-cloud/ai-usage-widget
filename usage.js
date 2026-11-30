// Claude · Codex 사용량 조회 (읽기 전용)
// 주의: 초기화권 사용(consume / reset_rate_limits)과 Claude 토큰 갱신은 절대 넣지 말 것.
//       토큰을 여기서 갱신하면 Claude Code 로그인이 풀릴 수 있다.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const TIMEOUT_MS = 30000;

function codexBin() {
  const local = path.join(os.homedir(), 'AppData/Local/Programs/OpenAI/Codex/bin/codex.exe');
  return fs.existsSync(local) ? local : 'codex';
}

// 공식 app-server 의 account/rateLimits/read 호출. 로그인·토큰은 Codex 가 알아서 처리한다.
function readCodexRaw() {
  return new Promise((resolve, reject) => {
    const child = spawn(codexBin(), ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let buf = '';
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      err ? reject(err) : resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('Codex 응답 시간 초과')), TIMEOUT_MS);
    const send = (msg) => child.stdin.write(JSON.stringify(msg) + '\n');

    child.on('error', () => finish(new Error('Codex 실행 파일을 찾지 못함')));
    child.on('exit', () => finish(new Error('Codex 가 응답 없이 종료됨')));
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if ((msg.id === 1 || msg.id === 2) && msg.error) return finish(new Error(msg.error.message));
        if (msg.id === 1) {
          send({ method: 'initialized' });
          send({ id: 2, method: 'account/rateLimits/read' });
        }
        if (msg.id === 2) return finish(null, msg.result);
      }
    });

    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'usage-widget', title: 'usage-widget', version: '0.1.0' } } });
  });
}

function windowLabel(mins) {
  if (mins === 10080) return '주간';
  if (!mins) return '한도';
  return mins >= 1440 ? `${Math.round(mins / 1440)}일` : `${Math.round(mins / 60)}시간`;
}

async function readCodex() {
  const raw = await readCodexRaw();
  const snap = raw.rateLimits || {};
  const limits = [snap.primary, snap.secondary].filter(Boolean).map((w) => ({
    label: windowLabel(w.windowDurationMins),
    percent: w.usedPercent,
    resetsAt: w.resetsAt ? w.resetsAt * 1000 : null,
  }));

  const summary = raw.rateLimitResetCredits;
  const reset = summary && {
    count: Number(summary.availableCount),
    items: (summary.credits || [])
      .filter((c) => c.status === 'available')
      .map((c) => ({ title: c.title || '초기화권', expiresAt: c.expiresAt ? c.expiresAt * 1000 : null }))
      .sort((a, b) => (a.expiresAt ?? Infinity) - (b.expiresAt ?? Infinity)),
  };

  const credits = snap.credits;
  const extra = [];
  if (credits?.unlimited) extra.push('크레딧: 무제한');
  else if (credits?.hasCredits) extra.push(`크레딧 잔액: ${Math.floor(Number(credits.balance)).toLocaleString('ko-KR')}`);

  return { plan: snap.planType || null, limits, reset: reset || null, resetNote: reset ? null : '초기화권 정보 없음', extra };
}

function claudeLabel(limit) {
  const model = limit.scope?.model?.display_name;
  if (limit.kind === 'weekly_all') return '주간 (전체)';
  if (limit.group === 'weekly') return model ? `주간 (${model})` : '주간';
  if (limit.kind === 'session') return '5시간';
  return model || limit.kind;
}

async function readClaude() {
  // Claude Code 가 토큰을 갱신하므로 매번 파일에서 새로 읽는다.
  let auth;
  try {
    const file = path.join(os.homedir(), '.claude/.credentials.json');
    auth = JSON.parse(fs.readFileSync(file, 'utf8')).claudeAiOauth;
  } catch { /* 아래에서 안내 */ }
  if (!auth?.accessToken) throw new Error('Claude Code 로그인 정보가 없음');
  const stale = 'Claude Code 를 한 번 실행하면 로그인이 갱신됨';
  if (auth.expiresAt && auth.expiresAt < Date.now()) throw new Error(stale);

  const res = await fetch('https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1', {
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      'anthropic-beta': 'oauth-2025-04-20',
      'User-Agent': 'usage-widget/0.1',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) throw new Error(stale);
  if (res.status === 429) throw new Error('조회가 너무 잦음. 잠시 후 다시 시도');
  if (!res.ok) throw new Error(`Claude 조회 실패 (HTTP ${res.status})`);
  const data = await res.json();

  let limits = (data.limits || []).map((l) => ({
    label: claudeLabel(l),
    percent: l.percent,
    resetsAt: l.resets_at ? Date.parse(l.resets_at) : null,
  }));
  if (!limits.length) {
    limits = [['5시간', data.five_hour], ['주간 (전체)', data.seven_day]]
      .filter(([, w]) => w)
      .map(([label, w]) => ({ label, percent: w.utilization, resetsAt: w.resets_at ? Date.parse(w.resets_at) : null }));
  }
  if (!limits.length) throw new Error('응답 형식이 바뀐 것 같음');

  // 초기화권: 서버가 대상(eligible)이라고 답할 때만 개수를 보여준다. 아니면 0 이 아니라 "조회 불가".
  const ember = data.cedar_ember;
  let reset = null;
  let resetNote = '초기화권 정보 없음';
  if (ember?.eligible) {
    const grants = ember.grants || [];
    reset = {
      count: null,
      items: grants.map((g) => ({ title: '초기화권', expiresAt: g.ends_at ? Date.parse(g.ends_at) : null })),
    };
    reset.count = reset.items.length;
    resetNote = null;
  } else if (ember?.ineligible_reason === 'surface') {
    resetNote = '이 경로로는 제공 안 됨 (서버 사유: surface)';
  } else if (ember?.ineligible_reason) {
    resetNote = `조회 불가 (서버 사유: ${ember.ineligible_reason})`;
  }

  return { plan: auth.subscriptionType || null, limits, reset, resetNote, extra: [] };
}

async function readAll() {
  const wrap = (p) => p.then((data) => ({ ok: true, data }), (e) => ({ ok: false, error: e.message }));
  const [claude, codex] = await Promise.all([wrap(readClaude()), wrap(readCodex())]);
  return { claude, codex, fetchedAt: Date.now() };
}

module.exports = { readAll };

if (require.main === module) readAll().then((r) => console.log(JSON.stringify(r, null, 1)));
