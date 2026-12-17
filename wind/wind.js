'use strict';

const byId = id => document.getElementById(id);
const colors = ['#70ecd4', '#ffb16e'];
const ink = '#0b2633';
const accent = '#076660';

function prepare(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 3);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '12px monospace';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { ctx, width, height };
}

function line(ctx, points, color, width = 1) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

const mark = byId('mark').getContext('2d');
for (let row = 0; row < 3; row++) {
  const y = 17 + row * 16;
  mark.beginPath();
  mark.moveTo(4, y);
  mark.bezierCurveTo(36, y + 27, 48, y - 28, 85, y);
  mark.strokeStyle = row === 2 ? colors[1] : colors[0];
  mark.lineWidth = 5;
  mark.stroke();
}

// Each hour of 1 m/s adds 3.6 km. Keep a common physical scale for both axes.
function integrate(offset) {
  const path = [[0, 0]];
  for (const row of hourly) {
    const [x, y] = path.at(-1);
    path.push([x + 3.6 * row[offset], y + 3.6 * row[offset + 1]]);
  }
  return path;
}

function removeDrift(path) {
  const [east, north] = path.at(-1);
  return path.map(([x, y], i) => [x - east * i / hourly.length, y - north * i / hourly.length]);
}

const original = [integrate(0), integrate(2)];
const bridges = original.map(removeDrift);
const time = byId('time');
let paths = original;

function drawPaths() {
  const { ctx, width, height } = prepare(byId('pathsChart'));
  const all = paths.flat();
  const east = all.map(p => p[0]);
  const north = all.map(p => p[1]);
  const scale = Math.min((width - 48) / (Math.max(...east) - Math.min(...east)),
    (height - 66) / (Math.max(...north) - Math.min(...north)));
  const x0 = (width - scale * (Math.min(...east) + Math.max(...east))) / 2;
  const y0 = (height + scale * (Math.min(...north) + Math.max(...north))) / 2;
  const step = 500 * scale;
  for (let x = x0 % step; x < width; x += step) {
    line(ctx, [[x, 0], [x, height]], '#ffffff12');
  }
  for (let y = y0 % step; y < height; y += step) {
    line(ctx, [[0, y], [width, y]], '#ffffff12');
  }
  ctx.fillStyle = '#bdd4d9';
  ctx.fillText('N ↑', 8, 18);
  line(ctx, [[10, height - 10], [10 + step, height - 10]], '#bdd4d9', 2);
  ctx.fillText('500 km', 10, height - 19);
  const elapsed = Number(time.value);
  paths.forEach((path, i) => {
    const points = path.slice(0, elapsed + 1).map(([x, y]) => [x0 + x * scale, y0 - y * scale]);
    line(ctx, points, colors[i], 2);
    for (let j = 24; j < elapsed; j += 24) dot(ctx, ...points[j], 3.2, colors[i]);
    dot(ctx, ...points.at(-1), 8, colors[i] + '50');
    dot(ctx, ...points.at(-1), 4.5, colors[i]);
  });
  line(ctx, [[x0 - 5, y0], [x0 + 5, y0]], 'white', 2);
  line(ctx, [[x0, y0 - 5], [x0, y0 + 5]], 'white', 2);
  const date = new Date(Date.UTC(2004, 1, 22, Math.max(0, elapsed - 1)));
  const label = date.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  byId('clock').value = label;
  time.setAttribute('aria-valuetext', label + ', ' + elapsed + ' hours elapsed');
}

for (const mode of ['raw', 'bridge']) {
  byId(mode).onclick = () => {
    paths = mode === 'raw' ? original : bridges;
    byId('raw').setAttribute('aria-pressed', paths === original);
    byId('bridge').setAttribute('aria-pressed', paths === bridges);
    byId('caption').textContent = paths === original
      ? 'Each step adds one hour of local wind. Dots mark days.'
      : 'The straight drift is removed over all 648 hours. Both traces return to the cross.';
    drawPaths();
  };
}

const play = byId('play');
let animation = null;
function stop() {
  cancelAnimationFrame(animation);
  animation = null;
  play.textContent = Number(time.value) === hourly.length ? '▶ Replay' : '▶ Play';
}

play.onclick = () => {
  if (animation !== null) return stop();
  if (Number(time.value) === hourly.length) time.value = 0;
  const start = performance.now() - time.value * 22;
  play.textContent = 'Ⅱ Pause';
  function advance(now) {
    time.value = Math.floor((now - start) / 22);
    drawPaths();
    if (Number(time.value) === hourly.length) stop();
    else animation = requestAnimationFrame(advance);
  }
  animation = requestAnimationFrame(advance);
};
time.oninput = () => {
  stop();
  drawPaths();
};

const slider = byId('width');
const curve = byId('curve');
const labels = ['10 minutes', '20 minutes', '30 minutes', '1 hour', '2 hours',
  '4 hours', '8 hours', '12 hours', '1 day', '2 days', '4 days'];

function logPosition(minutes) {
  return Math.log(minutes / scales[0].minutes) / Math.log(scales.at(-1).minutes / scales[0].minutes);
}

function drawScale() {
  const index = Number(slider.value);
  const row = scales[index];
  byId('score').textContent = row.r.toFixed(3);
  byId('duration').value = labels[index];
  slider.setAttribute('aria-valuetext', labels[index]);
  byId('interval').textContent = '95% interval  ' + row.lo28.toFixed(3) + ' – ' + row.hi28.toFixed(3);
  const { ctx, width, height } = prepare(curve);
  const x = d => 42 + logPosition(d.minutes) * (width - 65);
  const y = r => 20 + (1 - r) * (height - 58);
  ctx.fillStyle = ink;
  for (let i = 0; i <= 4; i++) {
    const value = i / 4;
    ctx.fillText(value.toFixed(2), 0, y(value) + 4);
    line(ctx, [[42, y(value)], [width - 20, y(value)]], '#c7d7d2');
  }
  ctx.textAlign = 'center';
  for (const [i, label] of [[0, '10m'], [3, '1h'], [5, '4h'], [8, '1d'], [10, '4d']]) {
    ctx.fillText(label, x(scales[i]), height - 10);
  }
  ctx.beginPath();
  scales.forEach(d => ctx.lineTo(x(d), y(d.sim_high)));
  scales.slice().reverse().forEach(d => ctx.lineTo(x(d), y(d.sim_low)));
  ctx.fillStyle = '#91ccbe';
  ctx.fill();
  line(ctx, scales.map(d => [x(d), y(d.r)]), accent, 2);
  line(ctx, [[x(row), y(0)], [x(row), y(row.r)]], accent);
  for (const d of scales) dot(ctx, x(d), y(d.r), 4, accent);
  dot(ctx, x(row), y(row.r), 10, ink);
  dot(ctx, x(row), y(row.r), 6, colors[1]);
}
curve.onclick = event => {
  const target = (event.offsetX - 42) / (curve.clientWidth - 65);
  const deltas = scales.map(d => Math.abs(logPosition(d.minutes) - target));
  slider.value = deltas.indexOf(Math.min(...deltas));
  drawScale();
};
slider.oninput = drawScale;

const map = byId('germany');
const bremen = cells.find(d => d.lon === 8.75 && d.lat === 53);
const palette = [[21,59,97], [36,125,147], [66,183,163], [167,217,137], [255,208,113]];
let selected = bremen;
let field = 'L1';
let positions;

function color(value) {
  const t = Math.max(0, Math.min(1, value)) * (palette.length - 1);
  const i = Math.min(Math.floor(t), palette.length - 2);
  const rgb = palette[i].map((start, c) => Math.round(start + (palette[i + 1][c] - start) * (t - i)));
  return 'rgb(' + rgb.join(',') + ')';
}

function format(value) {
  return field === 'space_main' ? value.toFixed(3) : Math.round(value) + ' km';
}

function drawMap() {
  const { ctx, width, height } = prepare(map);
  const unit = Math.min((width - 16) / 6.3, (height - 16) / 8.15);
  const x = lon => width / 2 + (lon - 10.45) * unit * 0.63;
  const y = lat => height / 2 - (lat - 51.05) * unit;
  const dx = unit * 0.63 / 4;
  const dy = unit / 4;
  const scaling = field === 'space_main';
  const low = scaling ? 0.15 : 50;
  const high = scaling ? 1 : 310;
  byId('low').textContent = format(low);
  byId('high').textContent = format(high);
  positions = cells.map(cell => {
    ctx.fillStyle = color((cell[field] - low) / (high - low));
    ctx.fillRect(x(cell.lon) - dx / 2, y(cell.lat) - dy / 2, dx - 0.4, dy - 0.4);
    return { cell, px: x(cell.lon), py: y(cell.lat) };
  });
  for (const ring of borders) {
    line(ctx, ring.map(([lon, lat]) => [x(lon), y(lat)]), '#0b263399', 1);
  }
  dot(ctx, x(selected.lon), y(selected.lat), 7, ink);
  dot(ctx, x(selected.lon), y(selected.lat), 4, '#fff');
  const name = selected === bremen ? 'Bremen · ' : '';
  byId('local').textContent = name + selected.lat.toFixed(2) + '° N, ' +
    selected.lon.toFixed(2) + '° E · ' + format(selected[field]);
}

function changeLayer(name) {
  field = name;
  const scaling = field === 'space_main';
  const sorted = cells.map(d => d[field]).sort((a, b) => a - b);
  const mid = sorted.length / 2;
  byId('median').textContent = format((sorted[mid - 1] + sorted[mid]) / 2);
  byId('metric').textContent = scaling ? 'Median spatial speed slope' : 'Median distance to half agreement';
  byId('explain').textContent = scaling
    ? 'Steeper slopes mean wind speed differences grow faster with distance across 32–243 km. See the scaling discussion below.'
    : 'ERA5 wind at 100 m, 2015–2025. Each square represents a 0.25° grid cell. All three time windows use the same color scale.';
  for (const button of byId('layers').children) {
    button.setAttribute('aria-pressed', button.dataset.field === field);
  }
  drawMap();
}
for (const button of byId('layers').children) {
  button.onclick = () => changeLayer(button.dataset.field);
}

function selectCell(event) {
  let distance = Infinity;
  let next;
  for (const {cell, px, py} of positions) {
    const delta = Math.hypot(px - event.offsetX, py - event.offsetY);
    if (delta < distance) {
      distance = delta;
      next = cell;
    }
  }
  if (distance < 18 && next !== selected) {
    selected = next;
    drawMap();
  }
}
map.onpointerdown = selectCell;
map.onpointermove = selectCell;
map.onkeydown = event => {
  const directions = {ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0]};
  if (event.key === 'Home') selected = bremen;
  else if (directions[event.key]) {
    const [dx, dy] = directions[event.key];
    selected = cells.find(d => d.lon === selected.lon + dx / 4 && d.lat === selected.lat + dy / 4) || selected;
  } else return;
  event.preventDefault();
  drawMap();
};

changeLayer('L1');
drawScale();
drawPaths();
window.addEventListener('resize', () => {
  drawPaths();
  drawScale();
  drawMap();
});
