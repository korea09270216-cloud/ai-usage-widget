const TITLES = { 1: '비!!!!상', 2: '초!!!!비!!!!상', 3: '터져서 없어짐 수고하세요' };
const { level, items, seconds } = JSON.parse(new URLSearchParams(location.search).get('alert'));

const dateFmt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit',
});

document.getElementById('card').className = `level${level}`;
document.getElementById('title').textContent = TITLES[level];
document.getElementById('gauge').style.animationDuration = `${seconds}s`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

for (const item of items) {
  const li = document.createElement('li');
  const scope = item.label.match(/\((.+)\)/)?.[1]; // '주간 (Fable)' → 'Fable'
  const usage = el('p', 'usage', '주간 사용량 ');
  usage.append(el('strong', '', `${item.percent}%`));
  li.append(el('p', 'who', scope ? `${item.name} (${scope})` : item.name), usage);
  if (item.resetsAt) li.append(el('p', 'reset', `${dateFmt.format(item.resetsAt)} 초기화`));
  document.getElementById('items').append(li);
}

document.getElementById('close').addEventListener('click', () => window.close());
