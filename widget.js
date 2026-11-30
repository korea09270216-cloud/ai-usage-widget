const dateFmt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit',
});
const last = {}; // 조회 실패 시 직전 값을 흐리게 남겨둔다

function apply(result) {
  const lines = [];
  for (const key of ['claude', 'codex']) {
    const row = document.getElementById(key);
    const state = result[key];
    if (state.ok) last[key] = state.data;
    const weekly = (last[key]?.limits ?? []).filter((l) => l.label.startsWith('주간'));
    const main = weekly[0]; // Claude 는 '주간 (전체)'
    const percent = main ? Math.round(main.percent ?? 0) : null;

    row.classList.toggle('stale', !state.ok);
    row.classList.toggle('warn', percent >= 90 && percent < 95);
    row.classList.toggle('full', percent >= 95);
    row.querySelector('.percent').textContent = percent === null ? '—' : `${percent}%`;
    row.querySelector('.bar div').style.width = `${Math.min(100, percent ?? 0)}%`;

    const name = row.querySelector('.name').textContent;
    for (const limit of weekly) {
      const reset = limit.resetsAt ? ` · ${dateFmt.format(limit.resetsAt)} 초기화` : '';
      lines.push(`${name} ${limit.label} ${Math.round(limit.percent ?? 0)}%${reset}`);
    }
    if (last[key]?.reset) lines.push(`${name} 초기화권 ${last[key].reset.count}장`);
    if (!state.ok) lines.push(`${name}: ${state.error}`);
  }
  lines.push(`${dateFmt.format(result.fetchedAt)} 조회 · 클릭: 열기 · 우클릭: 메뉴`);
  document.body.title = lines.join('\n');
}

document.body.addEventListener('click', () => window.usage.openMain());
window.usage.onResult(apply);
window.usage.read().then(apply);
