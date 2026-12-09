// 펜으로 쓰는 A4 활동지: 글자(3단계 + 혼자 쓰기) 또는 모양(4걸음) 한 장을 그린다.
// 획 좌표와 모양 경로는 앱과 같이 배포된 엔진에서 주소로 불러온다(복사하지 않음). 아무것도 저장하거나 보내지 않는다.
import { getTemplate } from 'https://hangeul-one.vercel.app/stable/engine.js';
import { ITEMS, AREAS, SHEET_W, parsePath, keyPoints, stepTol } from 'https://hangeul-one.vercel.app/stable/prewrite.js';

const IMG = 'public/img/garden/';
const LETTERS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
  'ㅏ', 'ㅑ', 'ㅓ', 'ㅕ', 'ㅗ', 'ㅛ', 'ㅜ', 'ㅠ', 'ㅡ', 'ㅣ', '가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타', '파', '하'];
const STROKE_COLORS = ['#e0675f', '#4f8fd6', '#5aa05a', '#d99a2b', '#9a6ad0', '#3aa6a0'];
const $ = (id) => document.getElementById(id);
const line = (pts, sx = 100, sy = 100) => 'M' + pts.map((p) => `${(p.x * sx).toFixed(2)} ${(p.y * sy).toFixed(2)}`).join(' L');

// ---------- 글자 ----------
// 칸 하나(SVG, 0~100): 십자 보조선 + 단계별 안내선
function letterBox(t, kind, mm) {
  let g = '<path d="M50 4 V96 M4 50 H96" stroke="#ece2d2" stroke-width=".8" stroke-dasharray="3 3"/>';
  let under = '';
  t.strokes.forEach((s, i) => {
    const d = line(s.points), p0 = s.points[0];
    if (kind === 'model') {
      // 본보기: 연한 글자 모양 위에 가는 색 선과 작은 화살촉(화살촉 크기는 선 굵기와 따로 고정)
      under += `<path d="${d}" fill="none" stroke="#efe6d6" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
      g += `<path d="${d}" fill="none" stroke="${STROKE_COLORS[i % 6]}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arr${i % 6})"/>`;
    } else if (kind === 1) {
      g += `<path d="${d}" fill="none" stroke="#c4c4c4" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (kind === 2) {
      g += `<path d="${d}" fill="none" stroke="#e1e1e1" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (kind === 3) {
      g += `<path d="${d}" fill="none" stroke="#bdbdbd" stroke-width="1.8" stroke-linecap="round" stroke-dasharray=".1 4"/>`;
    }
    if (kind === 1 || kind === 2 || kind === 3) g += `<circle cx="${p0.x * 100}" cy="${p0.y * 100}" r="2.4" fill="#e7a29c"/>`; // 시작점
  });
  const placed = []; // 시작점이 겹치는 획(ㄹ의 2·3획 등)은 번호를 아래로 비켜 놓는다
  if (kind === 'model') t.strokes.forEach((s, i) => { // 시작점에 획 번호
    let p = { x: s.points[0].x, y: s.points[0].y };
    while (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.1)) p = { x: p.x - 0.03, y: p.y + 0.1 };
    placed.push(p);
    g += `<circle cx="${p.x * 100}" cy="${p.y * 100}" r="4.6" fill="#fff" stroke="${STROKE_COLORS[i % 6]}" stroke-width="1.2"/><text x="${p.x * 100}" y="${p.y * 100 + 2.4}" text-anchor="middle" font-size="6.6" font-weight="600" fill="${STROKE_COLORS[i % 6]}">${i + 1}</text>`;
  });
  const defs = kind === 'model' ? `<defs>${STROKE_COLORS.map((c, i) => `<marker id="arr${i}" viewBox="0 0 10 10" refX="7" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="${c}"/></marker>`).join('')}</defs>` : '';
  return `<svg class="box" viewBox="0 0 100 100" style="width:${mm}mm;height:${mm}mm" aria-hidden="true">${defs}${under}${g}</svg>`;
}

function renderLetter(ch) {
  const t = getTemplate(ch);
  if (!t) return renderLetter('ㄱ');
  document.title = `${ch} 활동지 · 두근두근 한글쓰기`;
  const rows = [
    [1, '진한 선 따라 쓰기', '분홍 점에서 시작해요'],
    [2, '옅은 선 따라 쓰기', '선이 흐려져도 순서는 같아요'],
    [3, '점선 따라 쓰기', '점선 위를 지나가요'],
    [4, '혼자 써 보기', '본보기를 보고 써요'],
  ];
  $('body').innerHTML = `
    <div class="intro">
      <div class="model">${letterBox(t, 'model', 52)}</div>
      <div><h1>${ch}${t.name && t.name !== ch ? `<small>${t.name}</small>` : ''}</h1>
        <p>번호 순서대로, 화살표 방향으로 써요.<br>모두 <b>${t.strokes.length}획</b>이에요. 한 줄씩 내려가며 선이 점점 흐려져요.</p></div>
    </div>
    ${rows.map(([n, name, tip]) => `<div class="row"><h2><span class="no">${n}</span>${name}<small>${tip}</small></h2>
      <div class="boxes">${Array.from({ length: 5 }, () => letterBox(t, n === 4 ? 0 : n, 34)).join('')}</div></div>`).join('')}`;
}

// ---------- 모양(글자 이전 단계) ----------
const PBOX_H = 43; // 모양 칸 높이(mm): 걸음마다 두 칸씩 나란히, A4 한 장에 8칸
const STEPS = [
  ['흙길 안에서', '넓은 흙길 밖으로 나가지 않게 씨앗에서 꽃까지 그어요'],
  ['점선 따라', '점선 위를 따라 그어요'],
  ['점 잇기', '점을 차례로 이어요'],
  ['보고 그리기', '위 모양을 떠올리며 씨앗에서 꽃까지 그려요'],
];
function shapeBox(it, step, hMm) {
  const W = SHEET_W * 100, T = parsePath(it.d), tol = stepTol(step) * 100;
  let g = '';
  for (const s of T) {
    const d = line(s.pts) + (s.closed ? ' Z' : '');
    if (step === 1) g += `<path d="${d}" fill="none" stroke="#cdb48d" stroke-width="${tol * 2 + 1.6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fffaf0" stroke-width="${tol * 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (step === 2) g += `<path d="${d}" fill="none" stroke="#a88a66" stroke-width="1.3" stroke-dasharray="3.4 3"/>`;
    if (step === 3) g += keyPoints(s).map((p) => `<circle cx="${p.x * 100}" cy="${p.y * 100}" r="1.7" fill="#8c6a48"/>`).join('');
    if (step === 0) g += `<path d="${d}" fill="none" stroke="#5b4331" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (step > 0) for (const s of T) { // 시작은 씨앗, 끝은 꽃(닫힌 모양은 씨앗만)
    const a = s.pts[0], b = s.pts[s.pts.length - 1];
    g += `<image href="${IMG}seed.webp" x="${a.x * 100 - 5}" y="${a.y * 100 - 6}" width="10" height="12"/>`;
    if (!s.closed) g += `<image href="${IMG}lv-flower.webp" x="${b.x * 100 - 7}" y="${b.y * 100 - 7}" width="14" height="14"/>`;
  }
  return `<svg class="box" viewBox="-6 -6 ${W + 12} 112" style="height:${hMm}mm;width:${(hMm * (W + 12)) / 112}mm" aria-hidden="true">${g}</svg>`;
}

function renderShape(id) {
  const it = ITEMS.find((x) => x.id === id) || ITEMS[0];
  const area = AREAS.find((a) => a.key === it.area);
  document.title = `${it.name} 활동지 · 두근두근 한글쓰기`;
  // 닫힌 모양(원·사각형 등)은 꽃이 없으니 '씨앗에서 한 바퀴'로 안내한다
  const ring = parsePath(it.d).every((s) => s.closed), say = (t) => (ring ? t.replace('씨앗에서 꽃까지', '씨앗에서 한 바퀴').replace('꽃까지', '한 바퀴') : t);
  $('body').innerHTML = `
    <div class="intro">
      <div class="model">${shapeBox(it, 0, 22)}</div>
      <div><h1>${it.name}<small>${area ? area.name : ''}</small></h1>
        <p>${say('씨앗에서 시작해 꽃까지 그어요.')} 한 칸씩 내려가며 도움이 줄어들어요.</p></div>
    </div>
    ${STEPS.map(([name, tip], i) => `<div class="row"><h2><span class="no">${i + 1}</span>${name}<small>${say(tip)}</small></h2>
      <div class="boxes">${shapeBox(it, i + 1, PBOX_H)}${shapeBox(it, i + 1, PBOX_H)}</div></div>`).join('')}`;
}

// ---------- 고르기·인쇄 ----------
const q = new URLSearchParams(location.search);
$('pick').innerHTML = `<optgroup label="글자 이전 단계">${ITEMS.map((it) => `<option value="p=${it.id}">${it.name}</option>`).join('')}</optgroup>
  <optgroup label="글자">${LETTERS.map((c) => `<option value="ch=${encodeURIComponent(c)}">${c}</option>`).join('')}</optgroup>`;
if (q.get('p')) { renderShape(q.get('p')); $('pick').value = `p=${q.get('p')}`; } else { const ch = q.get('ch') || 'ㄱ'; renderLetter(ch); $('pick').value = `ch=${encodeURIComponent(ch)}`; }
$('pick').onchange = (e) => { location.search = `?${e.target.value}`; };
$('print-btn').onclick = () => window.print();
