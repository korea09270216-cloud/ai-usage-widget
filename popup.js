const TITLES = { 1: '비!!!!상', 2: '초!!!!비!!!!상', 3: '터져서 없어짐 수고하세요' };
const { level, items, seconds } = JSON.parse(new URLSearchParams(location.search).get('alert'));

const dateFmt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit',
});

document.getElementById('card').className = `level${level}`;
document.getElementById('title').textContent = TITLES[level];
document.getElementById('gauge').style.animationDuration = `${seconds}s`;

for (const item of items) {
  const li = document.createElement('li');
  const reset = item.resetsAt ? ` · ${dateFmt.format(item.resetsAt)} 초기화` : '';
  li.textContent = `${item.name} ${item.label} ${item.percent}%${reset}`;
  li.title = li.textContent;
  document.getElementById('items').append(li);
}

document.getElementById('close').addEventListener('click', () => window.close());
