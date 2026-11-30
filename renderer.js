const NAMES = { claude: 'Claude', codex: 'Codex' };
const button = document.getElementById('refresh');
const updated = document.getElementById('updated');
const last = {}; // 조회 실패 시 직전 값을 남겨둔다
let result;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const dateFmt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit',
});

function remaining(ms) {
  const mins = Math.floor((ms - Date.now()) / 60000);
  if (mins <= 0) return '곧';
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  if (d) return `${d}일 ${h}시간 남음`;
  return h ? `${h}시간 ${mins % 60}분 남음` : `${mins}분 남음`;
}

const when = (ms, verb) => (ms ? `${dateFmt.format(ms)} ${verb} · ${remaining(ms)}` : `${verb} 시각 없음`);

function render(key) {
  const box = document.getElementById(key);
  const state = result[key];
  const data = last[key];
  box.replaceChildren();

  const title = el('h2', null, NAMES[key]);
  if (data?.plan) title.append(el('span', 'plan', data.plan));
  box.append(title);
  if (!state.ok) box.append(el('p', 'error', data ? `${state.error} (아래는 이전 값)` : state.error));
  if (!data) {
    box.append(pageLink(key));
    return;
  }

  for (const limit of data.limits) {
    const wrap = el('div', 'limit');
    const row = el('div', 'row');
    const percent = Math.round(limit.percent ?? 0);
    row.append(el('span', null, limit.label), el('span', 'percent', `${percent}% 사용`));
    const bar = el('div', 'bar');
    const fill = el('div', percent >= 95 ? 'full' : percent >= 80 ? 'warn' : '');
    fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    bar.append(fill);
    wrap.append(row, bar, el('p', 'sub', when(limit.resetsAt, '초기화')));
    box.append(wrap);
  }

  const reset = el('div', 'reset');
  const head = el('div', 'row');
  head.append(el('span', null, '초기화권'), el('span', 'percent', data.reset ? `${data.reset.count}장` : '—'));
  reset.append(head);
  if (data.resetNote) reset.append(el('p', 'sub', data.resetNote));
  for (const item of data.reset?.items ?? []) {
    reset.append(el('p', 'sub', `${item.title} · ${when(item.expiresAt, '만료')}`));
  }
  box.append(reset);
  for (const line of data.extra) box.append(el('p', 'sub', line));
  box.append(pageLink(key));
}

function pageLink(key) {
  const link = el('button', 'link', `${NAMES[key]} 사용량 · 초기화 페이지 열기 ↗`);
  link.type = 'button';
  link.addEventListener('click', () => window.usage.openPage(key));
  return link;
}

function draw() {
  if (!result) return;
  for (const key of Object.keys(NAMES)) render(key);
  updated.textContent = `${dateFmt.format(result.fetchedAt)} 조회`;
  fit();
}

let fitted = 0;
// 내용 높이가 바뀐 경우에만 창 높이를 맞춘다 (손으로 줄인 창은 그대로 둔다)
function fit() {
  const height = document.body.offsetHeight;
  if (height !== fitted) window.usage.fit((fitted = height));
}

function apply(next) {
  result = next;
  for (const key of Object.keys(NAMES)) if (result[key].ok) last[key] = result[key].data;
  draw();
}

async function refresh() {
  button.disabled = true;
  try {
    apply(await window.usage.read());
  } catch (e) {
    updated.textContent = `조회 실패: ${e.message}`;
  } finally {
    button.disabled = false;
  }
}

const form = document.getElementById('settings-form');

function fillSettings(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const input = form.elements[key];
    if (input.type === 'checkbox') input.checked = value;
    else input.value = value;
  }
}

// 바꾸면 바로 저장. 범위를 벗어난 값은 저장할 때 보정되어 다시 표시된다.
form.addEventListener('change', async () => {
  const raw = {};
  for (const input of form.querySelectorAll('input')) {
    raw[input.name] = input.type === 'checkbox' ? input.checked : input.value;
  }
  fillSettings(await window.usage.saveSettings(raw));
});
form.addEventListener('submit', (event) => event.preventDefault());
for (const preview of document.querySelectorAll('[data-preview]')) {
  preview.addEventListener('click', () => window.usage.preview(Number(preview.dataset.preview)));
}

button.addEventListener('click', refresh);
window.usage.onResult(apply); // 자동 조회 결과
form.parentElement.addEventListener('toggle', fit); // 설정 펼침 · 접힘
setInterval(draw, 60 * 1000); // 남은 시간 표시만 갱신
window.usage.getSettings().then(fillSettings);
refresh();
