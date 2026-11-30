const fs = require('fs');

// [최소, 최대, 기본값]
const FIELDS = {
  displaySeconds: [1, 120, 8],
  pollMinutes: [2, 120, 5], // 비공개 조회 주소라 너무 자주 부르지 않게 최소 2분
  repeatMinutes: [0, 1440, 0], // 0 = 단계가 오를 때만
};

function clean(raw) {
  const out = { alerts: raw?.alerts !== false, widget: raw?.widget !== false, autoStart: raw?.autoStart === true };
  for (const [key, [min, max, fallback]] of Object.entries(FIELDS)) {
    const value = raw?.[key];
    const n = value === '' || value == null ? NaN : Math.round(Number(value));
    out[key] = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }
  return out;
}

function load(file) {
  try {
    return clean(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return clean();
  }
}

function save(file, raw) {
  const settings = clean(raw);
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
  return settings;
}

module.exports = { load, save };
