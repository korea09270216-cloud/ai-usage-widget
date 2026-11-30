// 주간 한도가 90 / 95 / 100% 단계를 새로 넘었거나, 다시 알림 시간이 된 항목을 돌려준다.
const SERVICES = { claude: 'Claude', codex: 'Codex' };

const levelOf = (percent) => (percent >= 100 ? 3 : percent >= 95 ? 2 : percent >= 90 ? 1 : 0);

// seen: 한도별 { level, at(마지막으로 알린 시각) }. 사용량이 초기화되면 단계가 내려가서 다시 알릴 수 있다.
function findAlert(result, seen, repeatMs = 0, now = Date.now()) {
  const items = [];
  let level = 0;
  for (const [key, name] of Object.entries(SERVICES)) {
    const state = result[key];
    if (!state.ok) continue;
    for (const limit of state.data.limits) {
      if (!limit.label.startsWith('주간')) continue;
      const percent = Math.round(limit.percent ?? 0);
      const current = levelOf(percent);
      const id = `${key}:${limit.label}`;
      const prev = seen.get(id);
      const rose = current > (prev?.level ?? 0);
      // 조회 시점이 몇 초 어긋나도 한 주기 밀리지 않게 30초 여유
      const due = current > 0 && repeatMs > 0 && prev && now - prev.at >= repeatMs - 30000;
      if (rose || due) {
        items.push({ name, label: limit.label, percent, resetsAt: limit.resetsAt });
        level = Math.max(level, current);
      }
      seen.set(id, { level: current, at: rose || due ? now : prev?.at ?? now });
    }
  }
  return level ? { level, items } : null;
}

module.exports = { findAlert };
