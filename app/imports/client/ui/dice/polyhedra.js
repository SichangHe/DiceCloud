/** Shapes of the dice and drawing them on a canvas, without a 3D library. */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => a.map((x, i) => x - b[i]);
const scale = (a, k) => a.map(x => x * k);
const unit = a => scale(a, 1 / Math.hypot(...a));
const mean = points => scale(points.reduce((a, b) => a.map((x, i) => x + b[i])), 1 / points.length);
const apply = (matrix, v) => matrix.map(row => dot(row, v));
const multiply = (a, b) => a.map(row => [0, 1, 2].map(i => row[0] * b[0][i] + row[1] * b[1][i] + row[2] * b[2][i]));

const PHI = (1 + Math.sqrt(5)) / 2;
const signs = [-1, 1];
const cyclic = ([a, b, c]) => [[a, b, c], [c, a, b], [b, c, a]];
const cube = signs.flatMap(x => signs.flatMap(y => signs.map(z => [x, y, z])));
// The ring of a pentagonal trapezohedron zigzags just enough for flat faces
const RING_HEIGHT = (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5));

const VERTICES = {
  4: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
  6: cube,
  8: signs.flatMap(s => cyclic([s, 0, 0])),
  10: [[0, 0, 1], [0, 0, -1], ...Array.from({ length: 10 }, (_, i) =>
    [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? RING_HEIGHT : -RING_HEIGHT])],
  12: [...cube, ...signs.flatMap(a => signs.flatMap(b => cyclic([0, a / PHI, b * PHI])))],
  20: signs.flatMap(a => signs.flatMap(b => cyclic([0, a, b * PHI]))),
};

/** Faces of a convex shape: every plane through 3 corners with the rest behind it */
function findFaces(vertices) {
  const faces = new Map();
  const n = vertices.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let normal = unit(cross(minus(vertices[j], vertices[i]), minus(vertices[k], vertices[i])));
    if (dot(normal, vertices[i]) < 0) normal = scale(normal, -1);
    const distance = dot(normal, vertices[i]);
    if (vertices.some(v => dot(normal, v) > distance + 1e-6)) continue;
    const key = normal.map(x => Math.round(x * 1e3) + 0).join();
    if (faces.has(key)) continue;
    const corners = vertices.filter(v => dot(normal, v) > distance - 1e-6);
    const center = mean(corners);
    const up = unit(minus(corners[0], center));
    const right = cross(up, normal);
    const angle = v => Math.atan2(dot(minus(v, center), up), dot(minus(v, center), right));
    corners.sort((a, b) => angle(a) - angle(b));
    const middles = corners.map((c, m) => mean([c, corners[(m + 1) % corners.length]]));
    const inner = Math.min(...middles.map(m => Math.hypot(...minus(m, center))));
    faces.set(key, { normal, center, up, right, corners, inner });
  }
  return [...faces.values()];
}

const shapes = {};
function shapeOf(size) {
  const sides = VERTICES[size] ? size : size > 20 ? 10 : 6;
  if (!shapes[sides]) {
    const vertices = VERTICES[sides];
    const radius = Math.max(...vertices.map(v => Math.hypot(...v)));
    shapes[sides] = findFaces(vertices.map(v => scale(v, 1 / radius)));
  }
  return shapes[sides];
}

function rotation(axis, angle) {
  const [x, y, z] = axis;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

// Lean the landed die a little, so that it still looks solid
const LEAN = multiply(rotation([1, 0, 0], 0.22), rotation([0, 1, 0], -0.22));

/** A die that lands on `value` */
export function makeDie({ size, value, dropped }) {
  const faces = shapeOf(size);
  const landing = value >= 1 && value <= faces.length ? value - 1 : 0;
  const { right, up, normal } = faces[landing];
  return {
    size, value, dropped, faces,
    labels: faces.map((_, i) => (i === landing ? value : i + 1)),
    rest: multiply(LEAN, [right, up, normal]),
    axis: unit([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]),
    turns: (2 + Math.random()) * 2 * Math.PI,
    delay: Math.random() * 0.15,
  };
}

const HUES = { 4: 150, 6: 215, 8: 275, 10: 325, 12: 25, 20: 245, 100: 185 };
const GOLD = [45, 85], RED = [0, 70];

function colorOf({ size, value, dropped }, landed) {
  if (dropped && landed) return [220, 6];
  if (landed && size === 20 && value === 20) return GOLD;
  if (landed && size === 20 && value === 1) return RED;
  return [HUES[size] ?? 100, 60];
}

/** Draw a die around (x, y). `progress` goes from 0, thrown, to 1, landed. */
export function drawDie(context, die, x, y, radius, progress) {
  const time = Math.max(0, Math.min(1, (progress - die.delay) / (1 - die.delay)));
  const left = (1 - time) ** 3;
  const spin = multiply(rotation(die.axis, die.turns * left), die.rest);
  const height = Math.abs(Math.cos(time * Math.PI * 2.5)) * (1 - time) ** 1.5;
  const cx = x + left * radius * 4;
  const cy = y - height * radius * 1.6;
  const [hue, saturation] = colorOf(die, time === 1);
  context.save();
  context.globalAlpha = Math.min(1, time * 8) * (die.dropped && time === 1 ? 0.5 : 1);
  context.lineJoin = 'round';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  die.faces.forEach((face, i) => {
    const normal = apply(spin, face.normal);
    if (normal[2] <= 0) return;
    context.beginPath();
    face.corners.forEach(corner => {
      const [px, py] = apply(spin, corner);
      context.lineTo(cx + px * radius, cy - py * radius);
    });
    context.closePath();
    const light = 24 + 26 * Math.max(0, dot(normal, [-0.35, 0.45, 0.82]));
    context.fillStyle = `hsl(${hue}, ${saturation}%, ${light}%)`;
    context.strokeStyle = `hsl(${hue}, ${saturation}%, ${light + 14}%)`;
    context.fill();
    context.stroke();
    const [mx, my] = apply(spin, face.center);
    const right = apply(spin, face.right);
    const up = apply(spin, face.up);
    context.save();
    context.transform(right[0], -right[1], -up[0], up[1], cx + mx * radius, cy - my * radius);
    const label = String(die.labels[i]) + (die.size > 8 && [6, 9].includes(die.labels[i]) ? '.' : '');
    context.font = `800 ${face.inner * radius * (label.length > 2 ? 0.8 : 1.1)}px sans-serif`;
    context.fillStyle = '#fff';
    context.fillText(label, 0, 0);
    context.restore();
  });
  context.restore();
}
