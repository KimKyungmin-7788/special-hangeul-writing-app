// 두근두근 한글쓰기 — 쓰기 칸과 채점은 배포된 엔진의 <hangul-writer>가 맡고,
// 두근두근·점수 연출·3단계 안내선·선반·글자 완성은 이 앱이 정한다. 기록은 이 기기 브라우저(localStorage)에만 남는다.
import { getTemplate } from 'https://hangeul-one.vercel.app/stable/engine.js';
import { speechKo } from 'https://hangeul-one.vercel.app/stable/feedback-ko.js';
// 글자 이전 단계(쓰기 준비) 21종: 모양 데이터와 채점은 엔진의 prewrite.js를 주소로 불러온다(복사하지 않음)
import { ITEMS as P_ITEMS, AREAS as P_AREAS, SHEET_W, PREP_VERSION, parsePath, resample, keyPoints, observe, sayFor, stepTol, obsCodes } from 'https://hangeul-one.vercel.app/stable/prewrite.js';

const ENGINE = 'https://hangeul-one.vercel.app/stable';
const STAGES = [
  { name: '자음 친구들 1', c: '#fff2bf', cd: '#efd47e', chars: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ'] },
  { name: '자음 친구들 2', c: '#ffd3df', cd: '#f5a9bf', chars: ['ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'] },
  { name: '모음 친구들 1', c: '#cdf1df', cd: '#96d8b8', chars: ['ㅏ', 'ㅑ', 'ㅓ', 'ㅕ', 'ㅗ'] },
  { name: '모음 친구들 2', c: '#e5ddff', cd: '#bfaef0', chars: ['ㅛ', 'ㅜ', 'ㅠ', 'ㅡ', 'ㅣ'] },
  // 자음 + ㅏ (받침 없음): 엔진 stable의 syllable 묶음
  { name: '가나다 친구들 1', c: '#ffe3c4', cd: '#f2bd86', chars: ['가', '나', '다', '라', '마', '바', '사'] },
  { name: '가나다 친구들 2', c: '#d6ecff', cd: '#a5cdee', chars: ['아', '자', '차', '카', '타', '파', '하'] },
];
// 글자마다 3단계: 성공(90점 이상)할 때마다 안내선이 옅어진다
const LEVELS = [
  { name: '진한 안내선', guide: 0.34, accent: 1 },
  { name: '옅은 안내선', guide: 0.13, accent: 0.55 },
  { name: '아주 옅은 안내선', guide: 0.045, accent: 0.25 },
];
const KEY = 'dugeun-hangeul-levels-v1'; // { 글자: 마친 단계 수 0~3 }
const SIZE_KEY = 'dugeun-hangeul-pad-size';
const MODEL_KEY = 'dugeun-hangeul-model';
const VISITED_KEY = 'dugeun-hangeul-visited'; // 랜딩을 본 적 있으면 다음부터 지도로 바로
const SHARE_KEY = 'dugeun-hangeul-share-v2'; // 자료로 써도 되는지 { on, grade, writer, at }
const OUTBOX_KEY = 'dugeun-hangeul-outbox'; // 인터넷이 끊겨 못 보낸 글씨
// 자료로 쓰도록 허락한 글씨는 한글 쓰기 엔진의 서버로 보낸다(엔진 개발자 페이지의 표본이 됨).
// 공개용 키와 보내기 전용 함수(hw_submit)만 쓴다: 이 앱은 저장된 글씨를 읽거나 고칠 수 없다(서버 규칙).
const SUPABASE_URL = 'https://pbpkoumwdjjciayxpbti.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Al-2MssElYz-dnvHv9XUvg_wQCvleWp';
const isGrade = (g) => /^(중-[1-3]|고-[1-3]|전-[1-3])$/.test(g); // 만 14세 이상만 받으므로 초등은 없음
const isWriter = (w) => /^앱-(중-[1-3]|고-[1-3]|전-[1-3])-[0-9]{3,5}$/.test(w); // 번호는 서버가 학년마다 차례로 매긴다
// 글자 이전 단계: 모양마다 4걸음. 걸음마다 90점을 넘으면 다음 걸음으로, 4걸음을 마치면 그 모양에 꽃이 핀다
const P_STEPS = ['흙길 안에서', '점선 따라', '점 잇기', '보고 그리기'];
const P_IMG = ['stage-seed', 'stage-sprout', 'stage-flower', 'pot']; // 걸음 표지
const P_BEDS = P_AREAS.map((a) => ({ ...a, items: P_ITEMS.filter((it) => it.area === a.key) }));
const PREP_KEY = 'dugeun-hangeul-prep-v1'; // { 모양 id: { step 지금 걸음 1~4, cleared 마친 걸음 0~4, hist 지금 걸음의 별 기록 } }
// 올림은 글자와 같이 90점 한 번(2026-12-09 운영자 결정, 엔진 docs/prewrite.md의 '5번 중 4번'보다 쉬움). 별 1개가 3번 이어지면 한 걸음 뒤로.
// 엔진 stable에 stepDecision이 올라오면 그 함수로 바꾼다
const MASTER = { failRun: 3 };
const PENCIL_VOL = 0.5; // 연필 소리 최대 크기(0~1)
const MAGNET_R = 0.085; // 자석이 끌어당기는 거리(활동지 높이 = 1)
// 처음 실력 보기: 큰 단계마다 대표 2개를 옅은 도움으로 써 보고, 막힌 단계부터 시작한다
const BIG = [
  { name: '글자 이전 단계', reps: [{ prep: '06' }, { prep: '10' }] },
  { name: '자음', reps: [{ ch: 'ㄱ' }, { ch: 'ㅅ' }], stages: [0, 1] },
  { name: '모음', reps: [{ ch: 'ㅏ' }, { ch: 'ㅗ' }], stages: [2, 3] },
  { name: '가나다', reps: [{ ch: '가' }, { ch: '마' }], stages: [4, 5] },
];
const CHECK_STEP = 2; // 실력 보기의 글자 이전 단계 걸음(점선 따라)
const PLACE_KEY = 'dugeun-hangeul-place-v1'; // { level: 처음 막힌 큰 단계 0~4(4는 모두 통과), at }
const DAY_KEY = 'dugeun-hangeul-days-v1'; // { 'YYYY-MM-DD': { n 쓴 횟수, sum 점수 합, top 90점 넘은 횟수, flowers 그날 끝의 핀 꽃 수, items: { 글자·모양 이름: { n 횟수, f 첫 점수, l 마지막 점수, b 최고 점수 } (예전 기록은 최고 점수 숫자) } } }
const TOP = 90; // 이 점수 이상이면 성공: 위 선반(반짝 글씨)으로, 다음 단계로
// 두근두근: 펜을 뗀 뒤 0.5초 기다렸다가(다음 획을 쓰려던 학생을 재촉하지 않게) 점점 빠르고 크게 세 번 뛰고, 숨 멈춘 듯 잠깐 조용한 뒤 채점
const BEAT_AT = [500, 1250, 1850];
const SUBMIT_AT = 2500;

const starsFor = (score) => (score >= TOP ? 3 : score >= 70 ? 2 : score >= 50 ? 1 : 0);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 60) : ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장이 막혀도 수업은 계속 */ } },
};

let done = store.get(KEY, {});
let share = store.get(SHARE_KEY, null); // null이면 아직 안 물어봄
let outbox = store.get(OUTBOX_KEY, []);
let engineVersion = '';
let cur = { stage: 0, idx: 0 };
let prep = store.get(PREP_KEY, {});
let place = store.get(PLACE_KEY, null);
let days = store.get(DAY_KEY, {});
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 한 번 쓸 때마다 오늘 기록에 더한다(점수가 있는 모든 쓰기: 글자·모양·실력 보기)
// 오늘의 목표: 글씨 10번 쓰기(점수가 아니라 쓴 횟수라 누구나 채울 수 있다). 채운 순간 한 번 '오늘 다 했어요'
const DAY_GOAL = 10;
let goalHit = false;
function logDay(name, score) {
  if (!name || !Number.isFinite(score)) return;
  const k = dayKey(), d = days[k] || { n: 0, sum: 0, top: 0, flowers: 0, items: {} };
  if (d.n + 1 === DAY_GOAL && !check) goalHit = true;
  d.n += 1; d.sum += score; if (score >= 90) d.top += 1;
  // 글자·모양마다 그날 { n 쓴 횟수, f 첫 점수, l 마지막 점수, b 최고 점수 }. 예전 기록은 최고 점수 숫자 하나
  const it = dayItem(d.items[name]);
  d.items[name] = it ? { n: it.n + 1, f: it.f, l: score, b: Math.max(it.b, score) } : { n: 1, f: score, l: score, b: score };
  d.flowers = flowerCount();
  days[k] = d; store.set(DAY_KEY, days);
}
const dayItem = (v) => (v == null ? null : typeof v === 'number' ? { n: 1, f: v, l: v, b: v } : v);
let check = null; // 실력 보기 중이면 { kind: 'place', items: [{ ch } | { it }], i, res: [통과 여부], ... }
let mode = 'hangul'; // 쓰기 화면이 지금 글자(hangul)인지 글자 이전 단계(prep)인지
let pcur = { bed: 0, idx: 0 };
const shelves = {}; // 글자별로 이번에 쓴 글씨 { strokes, score, level }[] (새로고침하면 비워짐)

const lv = (ch) => done[ch] || 0;
const complete = (ch) => lv(ch) >= 3;
const stageDone = (s) => STAGES[s].chars.every(complete);
const bigOf = (s) => BIG.findIndex((b) => b.stages && b.stages.includes(s));
const unlocked = (s) => s === 0 || stageDone(s - 1) || (!!place && bigOf(s) <= place.level); // 실력 보기에서 통과한 단계까지는 열어 둔다
const curChar = () => STAGES[cur.stage].chars[cur.idx];
const level = () => Math.min(lv(curChar()), 2); // 지금 쓰는 단계(0~2). 완성한 글자는 3단계로 계속 연습
const pst = (id) => prep[id] || { step: 1, cleared: 0, hist: [] };
const pDone = (id) => pst(id).cleared >= 4;
const flowerCount = () => Object.values(done).filter((n) => n >= 3).length + P_ITEMS.filter((it) => pDone(it.id)).length;
const pItem = () => P_BEDS[pcur.bed].items[pcur.idx];
const pKey = (it) => `P${it.id}`; // 서버 글자 칸(엔진과 같은 약속)
const shapeSvg = (it) => `<svg viewBox="-4 -4 118 58" aria-hidden="true"><path d="${it.d}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const IMG = 'public/img/garden/';
const LV_IMG = ['stage-seed', 'stage-sprout', 'stage-flower']; // 3단계 표지 메달: 씨앗 → 새싹 → 꽃
// 진행 표시: 언제나 별 3개(만점 3개). 4걸음인 모양은 마친 걸음을 별 3개 기준으로 환산한다(1→1, 2·3→2, 4→3)
const seeds = (n, max = 3) => { const k = max === 3 ? n : Math.round((n * 3) / max); return `<span class="seeds" role="img" aria-label="별 3개 중 ${k}개">${[0, 1, 2].map((i) => `<i class="${i < k ? 'on' : ''}"></i>`).join('')}</span>`; };
const stars = (n) => [0, 1, 2].map((i) => `<img src="${IMG}lv-flower.webp" alt="" class="${i < n ? 'on' : ''}">`).join('');
// 정원 팻말: 글자 + 씨앗 3개(마친 단계)
// 다 마친 글자·모양은 씨앗 대신 별 3개로 '완성'을 분명히 보여 준다
const done3 = '<span class="done3" role="img" aria-label="완성"><i></i><i></i><i></i></span>';
const stake = (ch, cls = '', tag = 'li', attrs = '', sd = lv(ch) >= 3 ? done3 : seeds(lv(ch))) => `<${tag} class="stake ${cls}" ${attrs}><span class="ch">${ch}</span>${sd}</${tag}>`;
const pStake = (it, cls = '', tag = 'li', attrs = '') => stake(shapeSvg(it), cls, tag, attrs, pst(it.id).cleared >= 4 ? done3 : seeds(pst(it.id).cleared, 4));

function show(id) {
  if (id !== 'write') hush(); // 글자 화면은 여는 함수가 먼저 말을 건다
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
  model.run(id === 'write');
  if (id === 'write') fitPad();
}

// ---------- 소리 (Web Audio, 첫 터치에서 켜짐) ----------
let ac = null;
function audio() {
  if (!ac) { try { ac = new AudioContext(); } catch { return null; } }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(type, f0, f1, at, dur, vol) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
// 성공 효과음: 일레븐랩스로 만든 소리(public/audio/sfx/). 파일이 없거나 아직 못 받았으면 아래 합성음으로
const SFX_FILES = { chime: 'chime', sparkle: 'bloom', levelUp: 'levelup', fanfare: 'fanfare', heart: 'heart' };
const SFX_VOL = { chime: 0.6, sparkle: 1, levelUp: 0.6, fanfare: 0.55, heart: 1 }; // 파일마다 크기가 달라 맞춘다
const sfxBuf = {};
for (const [k, f] of Object.entries(SFX_FILES)) {
  fetch(`public/audio/sfx/${f}.m4a`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (b) sfxBuf[k] = b; }).catch(() => {});
}
function sample(k, vol = SFX_VOL[k], rate = 1, at = 0, lp = 0) {
  const a = audio(), v = sfxBuf[k];
  if (!a || !v) return false;
  const go = (buf) => { const s = a.createBufferSource(), g = a.createGain(); g.gain.value = vol; s.buffer = buf; s.playbackRate.value = rate;
    let out = s; if (lp) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; out = s.connect(f); } // 낮은 소리만 남기기
    out.connect(g).connect(a.destination); s.start(a.currentTime + at, 0.02); }; // 앞머리 짧은 무음은 건너뛴다
  if (v instanceof AudioBuffer) go(v);
  else a.decodeAudioData(v.slice(0)).then((d) => { sfxBuf[k] = d; go(d); }).catch(() => { delete sfxBuf[k]; });
  return true;
}
const sfx = {
  // 낮은 '쿵': 작은 스피커에서도 들리게 배음을 섞는다(엔진 데모와 같은 소리)
  // 쿵-쿵: 같은 높이의 낮은 소리를 두 번(둘째는 여리게). 높이를 바꾸면 '따듬' 말소리처럼 들려서 높이는 그대로, 낮은 소리만 남긴다
  heart(s = 1) { if (sample('heart', SFX_VOL.heart * s, 1, 0, 320)) { sample('heart', SFX_VOL.heart * s * 0.6, 1, 0.22, 320); return; } tone('sine', 95, 42, 0, 0.2, 0.8 * s); tone('triangle', 190, 84, 0, 0.2, 0.28 * s); },
  tick(p) { tone('square', 900 + p * 900, 900 + p * 900, 0, 0.035, 0.035); },
  chime() { if (sample('chime')) return; [1047, 1319, 1568, 2093].forEach((f, i) => { tone('sine', f, f, i * 0.08, 0.5, 0.22); tone('triangle', f * 2, f * 2, i * 0.08, 0.25, 0.04); }); },
  sparkle() { if (sample('sparkle')) return; for (let i = 0; i < 6; i++) { const f = 2400 + Math.random() * 1800; tone('sine', f, f, 0.05 + i * 0.05, 0.18, 0.06); } },
  plop() { tone('sine', 620, 240, 0, 0.18, 0.35); },
  ok() { tone('sine', 660, 660, 0, 0.18, 0.18); tone('sine', 880, 880, 0.1, 0.25, 0.16); },
  levelUp() { if (sample('levelUp')) return; [784, 988, 1175].forEach((f, i) => tone('triangle', f, f, i * 0.09, 0.28, 0.16)); },
  fanfare() { if (sample('fanfare')) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone('triangle', f, f, i * 0.11, 0.4, 0.2); tone('sine', f * 2, f * 2, i * 0.11, 0.3, 0.06); }); },
};
// 연필 소리: 일레븐랩스로 미리 만든 연필 긋는 소리(public/audio/pencil.mp3)를 이어 붙여 돌리고,
// 펜이 움직이는 빠르기만큼 키운다. 멈추면 조용해지고, 떼면 끝난다
const pencil = (() => {
  let raw = null, buf = null, src = null, g = null, last = null, still = 0;
  fetch('public/audio/pencil.mp3').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { raw = b; }).catch(() => {});
  // 크기를 맞추고, 끝 0.3초를 앞머리에 겹쳐 녹여 넣어 되풀이할 때 이음매가 '딸깍' 하지 않게 한다
  const loopable = (a, b) => {
    const n = Math.min(Math.floor(a.sampleRate * 0.3), Math.floor(b.length / 3)), len = b.length - n;
    const out = a.createBuffer(b.numberOfChannels, len, b.sampleRate);
    let peak = 1e-4;
    for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) peak = Math.max(peak, Math.abs(x));
    const k0 = 0.9 / peak; // 녹음이 작아서 가장 큰 곳이 0.9가 되게 키운다
    for (let c = 0; c < b.numberOfChannels; c++) {
      const s = b.getChannelData(c), d = out.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = s[i] * k0;
      for (let i = 0; i < n; i++) { const k = i / n; d[i] = (s[i] * Math.sqrt(k) + s[len + i] * Math.sqrt(1 - k)) * k0; }
    }
    return out;
  };
  const ready = () => {
    const a = audio();
    if (!a || buf || !raw) return;
    const r = raw; raw = null;
    a.decodeAudioData(r).then((b) => { buf = loopable(a, b); }).catch(() => {});
  };
  const hush = () => { if (g) g.gain.setTargetAtTime(0, ac.currentTime, 0.04); };
  return {
    down(x, y, t) {
      ready();
      const a = audio(); if (!a || !buf) return;
      this.up();
      g = a.createGain(); g.gain.value = 0;
      src = a.createBufferSource(); src.buffer = buf; src.loop = true;
      src.connect(g).connect(a.destination);
      src.start(0, Math.random() * buf.duration);
      last = { x, y, t };
    },
    move(x, y, t) {
      if (!g || !last) return;
      const v = Math.hypot(x - last.x, y - last.y) / Math.max(4, t - last.t); // 화면 px/ms
      last = { x, y, t };
      const now = ac.currentTime;
      g.gain.setTargetAtTime(Math.min(PENCIL_VOL, v * PENCIL_VOL * 1.2), now, 0.03);
      src.playbackRate.setTargetAtTime(0.9 + Math.min(0.25, v * 0.15), now, 0.06);
      clearTimeout(still); still = setTimeout(hush, 70);
    },
    up() {
      clearTimeout(still);
      if (!g) return;
      const s = src;
      hush(); s.stop(ac.currentTime + 0.25);
      g = src = last = null;
    },
  };
})();
// 진동은 학생이 화면을 한 번이라도 누른 뒤에만(그 전에는 브라우저가 막고 경고를 남긴다)
const buzz = (p) => {
  if (!navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try { navigator.vibrate(p); } catch { /* 진동 없는 기기 */ }
};

// ---------- 지도 ----------
function renderMap() {
  if (check) endCheck();
  $('place-btn').textContent = place ? '실력 다시 보기' : '처음 실력 보기';
  cancelBeat();
  $('total-done').textContent = flowerCount(); // 꽃 동전 = 핀 꽃(글자·모양) 수. 상점이 열리면 쓴 만큼 빼는 잔액으로 바꾼다
  renderShareChip();
  renderZones();
  renderHome();
  show('map');
}

// ---------- 홈 띠와 '오늘 다 했어요' ----------
const thisWeek = () => { // 월~일 날짜 키
  const t = new Date(), mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return dayKey(d); });
};
const weekDots = (el) => {
  const today = dayKey();
  el.innerHTML = thisWeek().map((k, i) => `<li class="${days[k] && days[k].n ? 'on' : ''}${k === today ? ' today' : ''}"><i></i>${'월화수목금토일'[i]}</li>`).join('');
};
const lastName = (k) => { const ks = Object.keys(days[k].items || {}); return ks[ks.length - 1]; };
function greeting() {
  const keys = Object.keys(days).sort(), today = dayKey(), n = days[today] ? days[today].n : 0;
  if (!keys.length) return '반가워요! 첫 글씨를 써서 정원을 시작해 봐요.';
  if (n >= DAY_GOAL) return '오늘 목표를 다 했어요! 더 써도 좋아요.';
  if (n > 0) return `좋아요, 오늘 <b>${n}번</b> 썼어요. <b>${DAY_GOAL - n}번</b>만 더 써 볼까요?`;
  const last = keys[keys.length - 1], gap = Math.round((new Date(today) - new Date(last)) / 864e5), nm = lastName(last);
  if (gap === 1) return nm ? `어제 <b>${nm}</b>까지 했지요? 이어서 해 봐요!` : '어제도 왔지요? 오늘도 이어서 해 봐요!';
  return `<b>${gap}일</b> 만이에요! 보고 싶었어요. 같이 꽃을 피워 봐요.`;
}
function renderHome() {
  const n = days[dayKey()] ? days[dayKey()].n : 0;
  $('hs-greet').innerHTML = greeting();
  $('hs-goal-n').textContent = DAY_GOAL;
  $('hs-bar').style.width = `${Math.min(n / DAY_GOAL, 1) * 100}%`;
  $('hs-count').textContent = n >= DAY_GOAL ? `${n}번 · 다 했어요` : `${n} / ${DAY_GOAL}`;
  $('hs-count').classList.toggle('done', n >= DAY_GOAL);
  weekDots($('hs-week'));
}
async function dayDoneIfHit() {
  if (!goalHit || check) return;
  goalHit = false;
  await wait(700);
  const d = days[dayKey()];
  $('dd-stats').innerHTML = `<li><b>${d.n}번</b><span>오늘 쓴 글씨</span></li><li><b>${d.top}송이</b><span>90점 꽃</span></li><li><b>${Object.keys(d.items).length}개</b><span>연습한 글자·모양</span></li>`;
  weekDots($('dd-week'));
  cancelBeat(); show('day-done');
  sfx.fanfare(); buzz([40, 80, 40, 80, 60]);
  speak('오늘 목표를 다 했어요! 정말 잘했어요.');
}
$('dd-home').onclick = renderMap;
$('dd-more').onclick = () => show('write');

// 정원 여행: 큰 단계 4곳. 0은 글자 이전 단계(잠그지 않음), 1~3은 BIG의 글자 꽃밭 두 곳씩
const ZONES = [
  { sub: '글자를 쓰기 전에 선과 모양을 그려요', img: 'zone-1' },
  { sub: 'ㄱ부터 ㅎ까지, 자음 14개를 써요', img: 'zone-2' },
  { sub: 'ㅏ부터 ㅣ까지, 모음 10개를 써요', img: 'zone-3' },
  { sub: '자음에 ㅏ를 붙인 글자 14개를 써요', img: 'zone-4' },
];
let zoneSel = null; // 고른 곳(null이면 지금 할 곳)
const zoneOpen = (z) => z === 0 || unlocked(BIG[z].stages[0]);
const zoneProg = (z) => z === 0
  ? [P_ITEMS.filter((it) => pDone(it.id)).length, P_ITEMS.length]
  : BIG[z].stages.reduce(([d, t], s) => [d + STAGES[s].chars.filter(complete).length, t + STAGES[s].chars.length], [0, 0]);
// 다음에 쓸 것: 그곳에서 아직 꽃이 안 핀 첫 모양·글자
function zoneNext(z) {
  if (z === 0) {
    for (let b = 0; b < P_BEDS.length; b++) { const i = P_BEDS[b].items.findIndex((it) => !pDone(it.id)); if (i >= 0) return { b, i, it: P_BEDS[b].items[i] }; }
    return null;
  }
  for (const s of BIG[z].stages) { if (!unlocked(s)) return null; const i = STAGES[s].chars.findIndex((c) => !complete(c)); if (i >= 0) return { s, i, ch: STAGES[s].chars[i] }; }
  return null;
}
// 지금 할 곳: 실력 보기에서 시작한 곳부터, 열려 있고 아직 다 안 핀 첫 곳
function zoneNow() {
  const from = place ? place.level : 0;
  for (let z = from; z < ZONES.length; z++) if (zoneOpen(z) && zoneNext(z)) return z;
  for (let z = 0; z < from; z++) if (zoneNext(z)) return z;
  return ZONES.length - 1;
}
function renderZones() {
  const now = zoneNow(), sel = zoneSel ?? now;
  $('zones').innerHTML = ZONES.map((zn, z) => {
    const [d, t] = zoneProg(z), open = zoneOpen(z), full = d === t;
    const cls = [z === sel && 'sel', z === now && 'now', !open && 'locked', full && 'full'].filter(Boolean).join(' ');
    return `<li class="${cls}"><button data-z="${z}" aria-pressed="${z === sel}" aria-label="${z + 1}. ${BIG[z].name}, ${t}개 중 ${d}개 꽃 핌${open ? '' : ', 잠김'}${z === now ? ', 지금 할 곳' : ''}">
      ${z === now ? '<span class="z-here"><img src="' + IMG + 'mascot-cheer.webp" alt="">지금 여기</span>' : ''}
      <img class="z-img" src="${IMG}${zn.img}.webp" alt="">
      <span class="z-name"><i>${z + 1}</i>${BIG[z].name}</span>
      <span class="z-count">${open ? `${full ? '<img src="' + IMG + 'lv-flower.webp" alt="">' : ''}${d} / ${t}` : '<img src="' + IMG + 'gate-locked.webp" alt="">잠김'}</span></button></li>`;
  }).join('');
  $('zones').querySelectorAll('button').forEach((b) => { b.onclick = () => { zoneSel = +b.dataset.z; renderZones(); }; });
  renderZone(sel, now);
}
function renderZone(z, now) {
  const [d, t] = zoneProg(z), nx = zoneNext(z), open = zoneOpen(z);
  $('zone-title').textContent = BIG[z].name;
  // 칸 아래 별이 무슨 뜻인지 그림으로 알려 준다
  $('zone-legend').innerHTML = `칸 아래 ${seeds(1)} 별이 하나씩 채워져요. ${done3} 별 3개면 완성!`;
  $('zone-sub').textContent = ZONES[z].sub;
  $('zone-bar').style.width = `${(d / t) * 100}%`;
  $('zone-count').textContent = `${t}개 중 ${d}개 꽃 핌`;
  const nu = $('next-up');
  nu.hidden = !open || !nx;
  if (nx) {
    const label = z === 0 ? `${nx.it.name} 그리기` : `${nx.ch} 쓰기`;
    nu.innerHTML = `<span class="nu-stake">${z === 0 ? pStake(nx.it, 'now', 'span') : stake(nx.ch, 'now', 'span')}</span><span class="nu-txt"><small>${z === now ? '이어서 하기' : '여기서 하기'}</small>${label}</span><b>▶</b>`;
    nu.onclick = () => (z === 0 ? startPrep(nx.b, nx.i) : startWrite(nx.s, nx.i));
  }
  const ol = $('zone-beds');
  ol.innerHTML = '';
  const beds = z === 0 ? P_BEDS.map((bd, b) => ({ name: bd.name, b, items: bd.items }))
    : BIG[z].stages.map((s) => ({ name: STAGES[s].name, s, items: STAGES[s].chars }));
  beds.forEach((bd, k) => {
    const li = document.createElement('li');
    const isP = z === 0, ok = isP || unlocked(bd.s);
    const n = bd.items.filter((it) => (isP ? pDone(it.id) : complete(it))).length;
    li.className = 'bed' + (isP ? ' prep' : '') + (ok ? '' : ' locked') + (n === bd.items.length ? ' full' : '');
    li.innerHTML = `<h3>${bd.name}<span class="bed-count"><img src="${IMG}${n === bd.items.length ? 'lv-flower' : n ? 'lv-sprout' : 'lv-seed'}.webp" alt="">${n}/${bd.items.length}</span></h3><div class="bed-soil"></div>`;
    li.querySelector('.bed-soil').innerHTML = bd.items.map((it, i) => {
      const isNext = nx && (isP ? nx.b === bd.b && nx.i === i : nx.s === bd.s && nx.i === i);
      return isP
        ? pStake(it, pDone(it.id) ? 'done' : isNext ? 'next' : '', 'button', `data-i="${i}" aria-label="${it.name} 그리기, 4걸음 중 ${pst(it.id).cleared}걸음 마침"`)
        : stake(it, complete(it) ? 'done' : isNext ? 'next' : '', 'button', `data-i="${i}" aria-label="${it} 쓰기, 3단계 중 ${lv(it)}단계 마침"`);
    }).join('');
    li.querySelectorAll('button.stake').forEach((btn) => { btn.onclick = () => (isP ? startPrep(bd.b, +btn.dataset.i) : startWrite(bd.s, +btn.dataset.i)); });
    if (!ok) li.insertAdjacentHTML('beforeend', `<div class="bed-lock"><div><img src="${IMG}gate-locked.webp" alt="">${bd.s}번 꽃밭을 모두 피우면 열려요</div></div>`);
    ol.append(li);
  });
}

// ---------- 나의 기록 ----------
// 무엇을 · 언제 · 얼마나 했고, 어떻게 달라지고 있는지: 한눈에 → 눈여겨볼 점 → 날마다 → 영역별 → 글자·모양별
const md = (k) => `${+k.slice(5, 7)}/${+k.slice(8)}`; // '2026-12-09' → '12/9'
const sign = (v) => (v > 0 ? `+${v}` : `${v}`);
const avgOf = (xs) => (xs.length ? Math.round(xs.reduce((t, x) => t + x, 0) / xs.length) : null);
// 이름(글자·모양) → 영역(BIG 번호)
const CAT_OF = (() => {
  const m = {};
  P_ITEMS.forEach((it) => { m[it.name] = 0; });
  STAGES.forEach((st, s) => st.chars.forEach((c) => { m[c] = bigOf(s); }));
  return m;
})();
const catItems = (z) => (z === 0 ? P_ITEMS.map((it) => it.name) : BIG[z].stages.flatMap((s) => STAGES[s].chars));
// 글자·모양 이름별 날마다 기록 [{ k 날짜, n, f, l, b }]
function itemHistory(keys) {
  const h = {};
  keys.forEach((k) => Object.entries(days[k].items).forEach(([nm, v]) => { (h[nm] = h[nm] || []).push({ k, ...dayItem(v) }); }));
  return h;
}
// 지금 상태: 글자는 단계, 모양은 걸음
function nowState(nm) {
  const it = P_ITEMS.find((x) => x.name === nm);
  if (it) return pDone(it.id) ? { done: true, txt: '꽃 핌' } : { done: false, txt: `${pst(it.id).step}걸음` };
  return complete(nm) ? { done: true, txt: '꽃 핌' } : { done: false, txt: `${Math.min(lv(nm), 2) + 1}단계` };
}
function spark(hs) {
  if (hs.length < 2) return '';
  const lo = Math.min(50, ...hs.map((d) => d.b)) - 5;
  const W = 84, H = 26, x = (i) => 4 + (W - 8) * (i / (hs.length - 1)), y = (s) => 3 + (H - 6) * (1 - (s - lo) / (100 - lo));
  const pts = hs.map((d, i) => `${x(i).toFixed(1)},${y(d.b).toFixed(1)}`).join(' ');
  return `<svg class="rp-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${y(90)}" y2="${y(90)}" class="g"/><polyline points="${pts}"/><circle cx="${x(hs.length - 1)}" cy="${y(hs[hs.length - 1].b)}" r="3"/></svg>`;
}
function renderReport() {
  const today = new Date(), keys = Object.keys(days).sort(), H = itemHistory(keys);
  $('rp-date').textContent = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일에 본 기록`;
  const tries = keys.reduce((t, k) => t + days[k].n, 0), sum = keys.reduce((t, k) => t + days[k].sum, 0);
  const avg = tries ? Math.round(sum / tries) : 0, flowers = flowerCount(), total = P_ITEMS.length + STAGES.reduce((t, s) => t + s.chars.length, 0);
  const within = (n) => { const d = new Date(today); d.setDate(d.getDate() - n + 1); return dayKey(d); };
  const wk = keys.filter((k) => k >= within(7)), wkN = wk.reduce((t, k) => t + days[k].n, 0);
  const now = zoneNow();
  // 변화는 같은 글자·모양끼리 견준다(어려운 글자로 넘어가면 전체 평균은 내려가 보이므로): 첫날 가장 잘 쓴 점수 → 요즘
  const rows = Object.entries(H).map(([nm, hs]) => ({ nm, hs, n: hs.reduce((t, d) => t + d.n, 0), recent: hs[hs.length - 1].b, gain: hs.length >= 2 ? hs[hs.length - 1].b - hs[0].b : null, last: hs[hs.length - 1].k, st: nowState(nm) }));
  const gainOf = (rs) => { const g = rs.filter((r) => r.gain !== null); return g.length ? { v: avgOf(g.map((r) => r.gain)), n: g.length } : null; };
  const grow = gainOf(rows);

  // 1) 한눈에: 네 칸, 큰 숫자 아래에 비교 한 줄
  $('rp-tiles').innerHTML = [
    ['연습한 날', `${keys.length}일`, keys.length ? `최근 7일 중 ${wk.length}일` : '아직 없어요'],
    ['쓴 글씨', `${tries}번`, `이번 주 ${wkN}번`],
    ['핀 꽃', `${flowers}송이`, `전체 ${total}개 중`],
    ['점수 변화', grow ? `${sign(grow.v)}점` : (tries ? `${avg}점` : '–'), grow ? `같은 글자 ${grow.n}개, 첫날보다` : (tries ? '평균 점수 · 이틀 넘게 쓰면 변화가 보여요' : '')],
  ].map(([k, v, s], i) => `<div class="${i === 3 && grow ? (grow.v >= 0 ? 'up' : 'down') : ''}"><small>${k}</small><b>${v}</b><span>${s}</span></div>`).join('');
  $('rp-say').innerHTML = reportSay(keys, avg, flowers, now, grow, rows);

  // 2) 눈여겨볼 점: 많이 는 것 · 더 도와줄 것 · 다음 할 것
  const gains = rows.filter((r) => r.gain >= 5).sort((a, b) => b.gain - a.gain).slice(0, 4);
  const helps = rows.filter((r) => !r.st.done && r.recent < 85).sort((a, b) => a.recent - b.recent || b.n - a.n).slice(0, 4);
  const nx = zoneNext(now), keyChip = (nm, txt) => `<li><b>${nm}</b><span>${txt}</span></li>`;
  $('rp-key').innerHTML = !tries ? '' : `
    <div class="k-up"><h4><img src="${IMG}lv-flower.webp" alt="">많이 늘었어요</h4><ul>${gains.map((r) => keyChip(r.nm, `${r.hs[0].b} → ${r.recent}점`)).join('') || '<li class="none">이틀 넘게 연습하면 보여요</li>'}</ul></div>
    <div class="k-help"><h4><img src="${IMG}lv-sprout.webp" alt="">더 도와주면 좋아요</h4><ul>${helps.map((r) => keyChip(r.nm, `요즘 ${r.recent}점 · ${r.n}번 씀`)).join('') || '<li class="none">모두 잘 되고 있어요</li>'}</ul></div>
    <div class="k-next"><h4><img src="${IMG}lv-seed.webp" alt="">다음에 할 것</h4><ul>${nx ? keyChip(nx.it ? nx.it.name : nx.ch, `${BIG[now].name} · ${nx.it ? '모양 그리기' : '글자 쓰기'}`) : '<li class="none">모두 꽃이 피었어요</li>'}</ul></div>`;

  // 3) 언제 얼마나: 최근 14일, 막대 = 쓴 횟수, 선 = 그날 평균 점수
  const last = Array.from({ length: 14 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - 13 + i); return d; });
  const dr = last.map((d) => { const r = days[dayKey(d)]; return { d, n: r ? r.n : 0, avg: r && r.n ? Math.round(r.sum / r.n) : null }; });
  const W = 700, Hh = 220, L = 34, R = 34, T = 16, B = 30, cw = (W - L - R) / 14, maxN = Math.max(5, ...dr.map((r) => r.n));
  const y = (s) => T + (Hh - T - B) * (1 - s / 100), yb = (n) => Hh - B - (Hh - T - B) * 0.5 * (n / maxN);
  const pts = dr.map((r, i) => r.avg === null ? null : [L + cw * i + cw / 2, y(r.avg)]).filter(Boolean);
  $('rp-chart').innerHTML = !tries ? '<p class="rp-empty">아직 기록이 없어요. 글씨를 쓰면 날마다 여기에 쌓여요.</p>' : `
    <svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="최근 14일 쓴 횟수와 평균 점수">
      ${[0, 50, 90].map((s) => `<line x1="${L}" x2="${W - R}" y1="${y(s)}" y2="${y(s)}" class="g${s === 90 ? ' top' : ''}"/><text x="${L - 6}" y="${y(s) + 4}" text-anchor="end">${s}</text>`).join('')}
      ${dr.map((r, i) => `${r.n ? `<rect x="${L + cw * i + cw * 0.2}" y="${yb(r.n)}" width="${cw * 0.6}" height="${Hh - B - yb(r.n)}" rx="4" class="bar"/><text x="${L + cw * i + cw / 2}" y="${yb(r.n) - 5}" text-anchor="middle" class="bn">${r.n}</text>` : ''}<text x="${L + cw * i + cw / 2}" y="${Hh - 10}" text-anchor="middle" class="${i === 13 ? 'td' : ''}">${r.d.getMonth() + 1}/${r.d.getDate()}</text>`).join('')}
      ${pts.length > 1 ? `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" class="ln"/>` : ''}
      ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" class="dot"/>`).join('')}
    </svg>
    <p class="rp-legend"><span class="k-bar"></span>쓴 횟수(막대 위 숫자) <span class="k-ln"></span>그날 평균 점수 <span class="k-top"></span>꽃이 피는 ${TOP}점</p>`;

  // 4) 영역별: 진행 · 횟수 · 날 · 점수 처음→요즘 · 마지막 날
  $('rp-cats').innerHTML = `<div class="rp-row head"><span>영역</span><span>꽃 핀 것</span><span>쓴 횟수</span><span>요즘 점수 · 변화</span><span>마지막</span></div>` + ZONES.map((zn, z) => {
    const [d, t] = zoneProg(z), rs = rows.filter((r) => CAT_OF[r.nm] === z);
    const ck = [...new Set(rs.flatMap((r) => r.hs.map((h) => h.k)))].sort();
    const n = rs.reduce((s, r) => s + r.n, 0), g = gainOf(rs), rec = avgOf(rs.map((r) => r.recent));
    const chg = rec === null ? '–' : `${rec}점${g ? `<em class="${g.v >= 0 ? 'up' : 'down'}">${sign(g.v)}</em>` : ''}`;
    return `<div class="rp-row${z === now ? ' now' : ''}${zoneOpen(z) ? '' : ' locked'}"><span class="nm"><img src="${IMG}${zn.img}.webp" alt="">${BIG[z].name}${z === now ? '<i>지금 여기</i>' : ''}</span>
      <span><span class="rp-bar"><i style="width:${(d / t) * 100}%"></i></span>${d} / ${t}</span><span>${n ? `${n}번 · ${ck.length}일` : '–'}</span><span>${chg}</span><span>${ck.length ? md(ck[ck.length - 1]) : '–'}</span></div>`;
  }).join('');

  // 5) 글자·모양별: 영역마다 연습한 것만 표로, 안 쓴 것은 아래 한 줄
  $('rp-items').innerHTML = !tries ? '' : ZONES.map((zn, z) => {
    const names = catItems(z), rs = names.map((nm) => rows.find((r) => r.nm === nm)).filter(Boolean);
    if (!rs.length) return '';
    const yet = names.filter((nm) => !H[nm]);
    return `<section class="rp-group"><h4>${BIG[z].name} <small>${rs.length}개 연습 · ${names.length}개 중</small></h4>
      <div class="rp-row head"><span>${z === 0 ? '모양' : '글자'}</span><span>지금</span><span>쓴 횟수</span><span>첫날 → 요즘</span><span>달라진 모습</span><span>마지막</span></div>
      ${rs.map((r) => { const g = r.gain; return `<div class="rp-row"><span class="nm">${r.nm}</span><span class="st${r.st.done ? ' done' : ''}">${r.st.txt}</span><span>${r.n}번 · ${r.hs.length}일</span><span>${g !== null ? `${r.hs[0].b} → ${r.recent}<em class="${g >= 0 ? 'up' : 'down'}">${sign(g)}</em>` : `${r.recent}점`}</span><span>${spark(r.hs)}</span><span>${md(r.last)}</span></div>`; }).join('')}
      ${yet.length ? `<p class="rp-yet">아직 안 쓴 것: ${yet.join(' · ')}</p>` : ''}</section>`;
  }).join('');
}
// 한 줄 평가: 같은 글자끼리 견준 변화, 많이 는 글자, 꾸준함, 지금 있는 곳
function reportSay(keys, avg, flowers, now, grow, rows) {
  if (!keys.length) return `<img class="rp-say-ic" src="${IMG}lv-seed.webp" alt="">오늘 첫 글씨를 써서 정원을 시작해 봐요!`;
  const where = BIG[now].name, top = rows.filter((r) => r.gain !== null).sort((a, b) => b.gain - a.gain)[0];
  if (grow && grow.v >= 5) return `<img class="rp-say-ic" src="${IMG}lv-flower.webp" alt="">글씨가 쑥쑥 늘고 있어요! 연습한 글자가 첫날보다 평균 <b>${grow.v}점</b> 올랐고, 가장 많이 는 것은 <b>${top.nm}</b>(${sign(top.gain)}점)이에요. 지금은 <b>${where}</b> 꽃밭에 있어요.`;
  if (grow && grow.v <= -5) return `<img class="rp-say-ic" src="${IMG}lv-sprout.webp" alt="">요즘 점수가 조금 내려갔어요. 쉬운 단계에서 천천히 따라 쓰면 다시 꽃이 펴요. 지금은 <b>${where}</b> 꽃밭에 있어요.`;
  if (avg >= 85) return `<img class="rp-say-ic" src="${IMG}medal.webp" alt="">글씨가 아주 또박또박해요! 평균 <b>${avg}점</b>, 꽃이 <b>${flowers}송이</b> 피었어요.`;
  if (keys.length >= 5) return `<img class="rp-say-ic" src="${IMG}pot.webp" alt=""><b>${keys.length}일</b> 동안 꾸준히 연습했어요. 지금은 <b>${where}</b> 꽃밭에 있어요.`;
  return `<img class="rp-say-ic" src="${IMG}lv-sprout.webp" alt="">좋은 출발이에요! 꽃이 <b>${flowers}송이</b> 피었고, 지금은 <b>${where}</b> 꽃밭에 있어요.`;
}

// ---------- 쓰기 화면 ----------
const writer = $('writer');

// 처음 글자를 쓰기 시작할 때 한 번만 자료로 써도 될지 묻는다
const startWrite = (stage, idx) => (share === null ? openConsent(() => enterStage(stage, idx)) : enterStage(stage, idx));
function enterStage(stage, idx) { openWrite(stage, idx); } // 글자마다 3단계를 차례로

function setMode(m) {
  mode = m;
  writer.hidden = m === 'prep';
  pad.el.hidden = m !== 'prep';
}

function openWrite(stage, idx) {
  cancelBeat();
  setMode('hangul');
  cur = { stage, idx };
  const ch = curChar();
  $('write-title').textContent = `${stage + 1}단계 · ${STAGES[stage].name} — 오늘 배울 글자`;
  renderToday();
  renderShelves();
  renderLevel(false);
  renderNext();
  buddy(null);
  say(complete(ch) ? `<b>${ch}</b> 완성! 더 연습해도 좋아요` : `<b>${ch}</b>를 손가락으로 따라 써 봐요!`);
  speak(ch, complete(ch) ? '완성! 더 연습해도 좋아요.' : '손가락으로 따라 써 봐요!');
  writer.char = ch; // 바꾸면 칸이 비워진다
  applyGuide(LEVELS[level()]);
  model.set(ch);
  show('write');
}

// 글자 이전 단계: 같은 쓰기 화면에 흙밭 활동지를 끼운다. 정원 연출(두근두근·별 도장·선반·배너·메달)은 글자와 같다
const startPrep = (b, i) => (share === null ? openConsent(() => enterBed(b, i)) : enterBed(b, i));
function enterBed(b, i) { openPrep(b, i); } // 모양마다 4걸음을 차례로
function openPrep(b, i) {
  cancelBeat();
  setMode('prep');
  pcur = { bed: b, idx: i };
  const it = pItem();
  $('write-title').textContent = `글자 이전 단계 · ${P_BEDS[b].name} — ${it.name}`;
  renderToday();
  renderShelves();
  renderLevel(false);
  renderNext();
  buddy(null);
  say(pDone(it.id) ? `<b>${it.name}</b> 완성! 더 연습해도 좋아요` : `씨앗에서 꽃까지 이어 그려요! <b>${it.name}</b>`);
  speak(...(pDone(it.id) ? [it.name, '완성! 더 연습해도 좋아요.'] : ['씨앗에서 꽃까지 이어 그려요!', it.name]));
  pad.set(it);
  model.setShape(it);
  show('write');
}

// 오늘 배울 글자: 무엇을 완성했고 어디까지 했는지
function renderToday(justDone) {
  if (check) { // 실력 보기: 이번에 쓸 것들, 지나간 것은 통과하면 꽃 팻말
    $('today').innerHTML = check.items.map((x, i) => stake(x.it ? shapeSvg(x.it) : x.ch,
      [i === check.i ? 'now' : '', check.res[i] ? 'done' : '', i > check.i ? 'locked' : ''].join(' '), 'li', '', '')).join('');
    $('today-count').innerHTML = `실력 보기<b>${check.i + 1} / ${check.items.length}</b>`;
    return;
  }
  if (mode === 'prep') {
    const bd = P_BEDS[pcur.bed];
    $('today').innerHTML = bd.items.map((it, i) => pStake(it, [pDone(it.id) ? 'done' : '', i === pcur.idx ? 'now' : '', it.id === justDone ? 'just' : ''].join(' '), 'li',
      `aria-label="${it.name} ${pDone(it.id) ? '완성' : `${pst(it.id).cleared}걸음 마침`}"`)).join('');
    $('today-count').innerHTML = `완성<b>${bd.items.filter((it) => pDone(it.id)).length} / ${bd.items.length}</b>`;
    return;
  }
  const st = STAGES[cur.stage];
  $('today').innerHTML = st.chars.map((c, i) => {
    const reach = i === 0 || complete(st.chars[i - 1]) || lv(c) > 0;
    const cls = [complete(c) ? 'done' : '', i === cur.idx ? 'now' : '', reach ? '' : 'locked', c === justDone ? 'just' : ''].join(' ');
    return stake(c, cls, 'li', `aria-label="${c} ${complete(c) ? '완성' : `${lv(c)}단계 마침`}"`);
  }).join('');
  const n = st.chars.filter(complete).length;
  $('today-count').innerHTML = `완성<b>${n} / ${st.chars.length}</b>`;
}
function renderLevel(animate) {
  if (check) { $('lv-txt').textContent = '지금 실력 보기 · 옅은 선을 따라 써요'; return; }
  if (mode === 'prep') renderPrepLevel();
  else renderLetterLevel();
  if (animate) { const el = $('level'); el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
}
function renderPrepLevel() {
  const s = pst(pItem().id);
  $('level').innerHTML = P_STEPS.map((name, i) => `<li class="${i === s.step - 1 ? 'now' : i < s.cleared ? 'on' : ''}" style="background-image:url(${IMG}${P_IMG[i]}.webp)" data-step="${i + 1}" role="button" aria-label="${i + 1}걸음(${name})으로 가기"><b>${i + 1}</b></li>`).join('');
  $('lv-txt').textContent = `${s.step}걸음 · ${P_STEPS[s.step - 1]}`;
}
function renderLetterLevel() {
  const L = level(), ch = curChar();
  $('level').innerHTML = [0, 1, 2].map((i) => `<li class="${i < lv(ch) ? 'on' : i === L ? 'now' : ''}" style="background-image:url(${IMG}${LV_IMG[i]}.webp)"><b>${i + 1}</b></li>`).join('');
  $('lv-txt').textContent = complete(ch) ? '완성! 3단계 연습' : `${L + 1}단계 · ${LEVELS[L].name}`;
}
function renderNext() {
  const b = $('next-btn');
  const last = mode === 'prep' ? pcur.idx === P_BEDS[pcur.bed].items.length - 1 : cur.idx === STAGES[cur.stage].chars.length - 1;
  const ok = mode === 'prep' ? pDone(pItem().id) : complete(curChar());
  b.classList.toggle('ready', ok);
  $('gate-img').src = `${IMG}${ok ? 'gate-open' : 'gate-locked'}.webp`;
  $('next-txt').textContent = ok ? (last ? '꽃밭 마치기 →' : mode === 'prep' ? '다음 모양 →' : '다음 글자 →') : '꽃이 피면 열려요';
  // 다 마치면 쓰기 칸 아래에 큰 '다음으로' 단추(정원 문은 눈에 잘 안 띄어서)
  $('go-next').hidden = !ok || !!check;
  $('sheet-link').href = mode === 'prep' ? `sheet.html?p=${pItem().id}` : `sheet.html?ch=${encodeURIComponent(curChar())}`;
  $('go-next-txt').textContent = last ? '꽃밭 마치기' : mode === 'prep' ? '다음 모양으로' : '다음 글자로';
}
function renderShelves() {
  const prepNow = mode === 'prep';
  const list = shelves[prepNow ? pKey(pItem()) : curChar()] || [];
  for (const [row, top] of [[$('row-top'), true], [$('row-bottom'), false]]) {
    row.replaceChildren();
    const mine = list.filter((x) => isTop(x) === top);
    const empty = prepNow ? (top ? '꽃 셋을 받으면 꽃 화분이 돼요' : '연습한 선은 새싹으로 자라요') : top ? `${TOP}점을 넘으면 꽃 화분이 돼요` : '연습한 글씨는 새싹으로 자라요';
    if (!mine.length) row.innerHTML = `<span class="shelf-empty">${empty}</span>`;
    for (const x of mine.slice().reverse()) row.append(makeChip(x));
  }
}
const isTop = (x) => x.top ?? x.score >= TOP; // 글자 이전 단계 글씨는 꽃 셋이면 top
function makeChip(x) {
  const d = document.createElement('div');
  d.className = 'chip ' + (isTop(x) ? 'pot' : 'sprout');
  d.innerHTML = `<canvas></canvas><span class="sc">${x.tag ?? x.score}</span>`;
  requestAnimationFrame(() => drawStrokes(d.querySelector('canvas'), x.strokes, false));
  return d;
}
// 피드백 목소리: 엔진이 고른 문장을 일레븐랩스로 미리 만든 파일(public/audio/fb/)로 들려준다.
// 문장 → 파일 표는 index.json. 표에 없는 문장(엔진이 새 문장을 만들면)은 소리 없이 글로만 보인다
let fbMap = {};
fetch('public/audio/fb/index.json').then((r) => (r.ok ? r.json() : {})).then((m) => { fbMap = m; }).catch(() => {});
// 앱 문장·글자 이름·모양 이름도 같은 표에 있다. voice(이름, 문장…)는 조각을 차례로 이어 들려준다
const fbVoice = new Audio();
let vq = [];
function playNext() {
  const f = vq.shift(); if (!f) return;
  fbVoice.src = `public/audio/fb/${f}`; fbVoice.play().catch(() => { vq = []; });
}
fbVoice.addEventListener('ended', playNext);
function voice(...parts) { // 지금 말이 끝나면 이어서
  vq.push(...parts.map((p) => p && fbMap[p]).filter(Boolean));
  if (fbVoice.paused || fbVoice.ended) playNext();
}
function hush() { vq = []; fbVoice.pause(); }
function speak(...parts) { hush(); voice(...parts); } // 하던 말을 끊고 새로
function say(html) {
  const b = $('bubble');
  b.innerHTML = html;
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}
// 병아리 자세: cheer(기본) · think(아쉬울 때) · celebrate(성공·완성)
function buddy(cls, pose = 'cheer') {
  const img = $('buddy-img');
  img.src = `${IMG}mascot-${pose}.webp`;
  img.classList.remove('hop', 'sway'); void img.offsetWidth; if (cls) img.classList.add(cls);
}

// 안내선 진하기: 부품은 다시 그릴 때 --hw-guide를 읽는다(hide-guide를 껐다 켜서 다시 그리게 함)
let guideNow = LEVELS[0];
// 화면에 보이는 안내선 단계, 그리고 이번 글씨를 쓰기 시작할 때 보던 단계.
// 채점은 '쓸 때 본 안내선'으로 한다: 단계가 오르는 사이(기록은 이미 올랐는데 안내선은 아직 진할 때) 쓴 글씨가 윗단계로 채점되던 오류(2026-12-10)
let shownL = 0, penL = null;
function applyGuide(g) {
  const { guide, accent } = g;
  if (LEVELS.includes(g)) shownL = LEVELS.indexOf(g);
  guideNow = { guide, accent };
  writer.style.setProperty('--hw-guide', `rgba(240, 150, 145, ${guide})`);
  writer.style.setProperty('--hw-accent', `rgba(236, 148, 142, ${accent})`);
  writer.toggleAttribute('hide-guide', true); writer.toggleAttribute('hide-guide', false);
}
// 다음 단계로 갈 때 안내선이 스르르 옅어진다
function fadeGuide(to) {
  const from = { ...guideNow }, t0 = performance.now(), dur = reduced ? 1 : 900;
  return new Promise((ok) => {
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 2);
      applyGuide({ guide: from.guide + (to.guide - from.guide) * e, accent: from.accent + (to.accent - from.accent) * e });
      p < 1 ? requestAnimationFrame(step) : ok();
    };
    requestAnimationFrame(step);
  });
}

// ---------- 연필 선: 학생이 그은 선을 흑연 결이 보이는 연필 선으로 그린다 ----------
// 알갱이 무늬는 한 번만 만들어 고정한다(긋는 동안 매번 다시 그려도 결이 떨리지 않게)
const GRAIN = (() => {
  const g = document.createElement('canvas'); g.width = g.height = 96;
  const x = g.getContext('2d'), d = x.createImageData(96, 96);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < d.data.length; i += 4) { const v = rnd(); d.data[i] = 78; d.data[i + 1] = 72; d.data[i + 2] = 68; d.data[i + 3] = v < 0.15 ? 90 : 160 + v * 70; }
  x.putImageData(d, 0, 0); return g;
})();
// pts: 픽셀 좌표, w: 굵기(픽셀). 빠르게 그은 곳은 조금 가늘고, 가장자리는 옅게 번진다
function pencilLine(c, pts, w) {
  if (!pts.length) return;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) c.lineTo(p.x, p.y);
  if (pts.length === 1) c.lineTo(pts[0].x + 0.5, pts[0].y);
  c.globalAlpha = 0.28; c.strokeStyle = '#6b645e'; c.lineWidth = w * 1.08; c.stroke();
  c.globalAlpha = 1; c.strokeStyle = c.createPattern(GRAIN, 'repeat');
  if (pts.length === 1) { c.lineWidth = w; c.stroke(); c.restore(); return; }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    c.lineWidth = w * (1 - Math.min(0.28, d / (w * 5)));
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }
  c.restore();
}

// 다 쓴 획은 보이지 않는 도화지에 한 번만 연필 선으로 그려 두고, 다시 그릴 때는 그 도화지를 통째로 붙인다.
// 펜을 움직일 때마다 칸 전체를 다시 그려도, 연필 선은 지금 긋는 획 하나만 새로 그려서 글자가 길어져도 느려지지 않는다
const strokeCache = new WeakMap(); // 캔버스 → { key, refs, layer }
function drawCached(c, list, paint) {
  if (!list.length) return;
  const cv = c.canvas, t = c.getTransform(), key = [cv.width, cv.height, t.a, t.d, t.e, t.f, ...list.map((s) => s.length)].join();
  let e = strokeCache.get(cv);
  if (!e || e.key !== key || e.refs.length !== list.length || e.refs.some((s, i) => s !== list[i])) {
    const layer = (e && e.layer) || document.createElement('canvas');
    layer.width = cv.width; layer.height = cv.height; // 크기를 다시 정하면 깨끗이 비워진다
    const lc = layer.getContext('2d'); lc.setTransform(t);
    for (const s of list) paint(lc, s);
    e = { key, refs: list.slice(), layer }; strokeCache.set(cv, e);
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(e.layer, 0, 0); c.restore();
}

// 0~1 좌표 획을 캔버스에 그린다(이름표·점수 카드)
const padImg = new Image(); padImg.src = `${IMG}pad.webp`;
function drawStrokes(canvas, strokes, guide) {
  const dpr = window.devicePixelRatio || 1, size = canvas.clientWidth || 82;
  canvas.width = size * dpr; canvas.height = size * dpr;
  const c = canvas.getContext('2d');
  c.setTransform(size * dpr, 0, 0, size * dpr, 0, 0);
  if (guide && padImg.complete && padImg.naturalWidth) c.drawImage(padImg, 0, 0, 1, 1); // 점수 카드: 흙밭 바탕 그대로
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const st of strokes) pencilLine(c, st.map((p) => ({ x: p.x * size, y: p.y * size })), size * (guide ? 0.04 : 0.06));
}

// ---------- 왼쪽 획순 모델링: 획마다 차례로 그려지고 반복 ----------
const model = (() => {
  const cv = $('model-canvas');
  const COLORS = ['#ffd0cc', '#d6f0b8', '#fff0a8', '#cfe6ff', '#f5d2ff', '#ffe0b8']; // 칠판 위 색분필
  const DRAW = 900, GAP = 350, HOLD = 1400; // ms
  let strokes = [], on = store.get(MODEL_KEY, true), running = false, raf = 0, t0 = 0;

  function frame(now) {
    const dpr = window.devicePixelRatio || 1, size = cv.clientWidth || 190;
    if (cv.width !== Math.round(size * dpr)) { cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(size * dpr, 0, 0, size * dpr, 0, 0);
    c.clearRect(0, 0, 1, 1);
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1.5 / size; c.setLineDash([5 / size, 5 / size]);
    c.beginPath(); c.moveTo(0.5, 0.04); c.lineTo(0.5, 0.96); c.moveTo(0.04, 0.5); c.lineTo(0.96, 0.5); c.stroke(); c.setLineDash([]);
    c.lineCap = 'round'; c.lineJoin = 'round';
    // 바탕: 글자 전체를 옅게
    for (const s of strokes) line(c, s.points, 'rgba(255,255,255,.16)', 0.085);
    const per = DRAW + GAP, total = strokes.length * per + HOLD;
    const t = reduced ? total - 1 : (now - t0) % total;
    strokes.forEach((s, i) => {
      const local = t - i * per;
      if (local <= 0) return;
      const p = Math.min(1, local / DRAW), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const pts = s.points.slice(0, Math.max(2, Math.ceil(s.points.length * e)));
      line(c, pts, COLORS[i % COLORS.length], 0.075);
      if (p < 1) { // 연필 끝
        const q = pts[pts.length - 1];
        c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(q.x, q.y, 0.045, 0, Math.PI * 2); c.fill();
        c.fillStyle = COLORS[i % COLORS.length]; c.beginPath(); c.arc(q.x, q.y, 0.03, 0, Math.PI * 2); c.fill();
      }
    });
    // 시작점 번호는 늘 보인다(지금 그리는 획은 크게)
    const nowIdx = Math.floor(t / per);
    strokes.forEach((s, i) => {
      const p0 = s.points[0], big = i === nowIdx && t - i * per < DRAW;
      const r = big ? 0.06 : 0.045;
      c.fillStyle = COLORS[i % COLORS.length]; c.beginPath(); c.arc(p0.x, p0.y, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#4a5a48'; c.font = `600 ${big ? 0.07 : 0.055}px ${getComputedStyle(document.body).fontFamily}`;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), p0.x, p0.y + 0.004);
    });
    if (running) raf = requestAnimationFrame(frame);
  }
  function line(c, pts, color, w) {
    c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) c.lineTo(p.x, p.y);
    c.stroke();
  }
  function sync() {
    $('model-btn').setAttribute('aria-pressed', String(on));
    $('model-btn-txt').textContent = on ? '모델링 켜짐' : '모델링 꺼짐';
    cv.hidden = !on; $('model-char').hidden = on;
  }
  return {
    set(ch) { strokes = (getTemplate(ch) || { strokes: [] }).strokes; $('model-char').textContent = ch; t0 = performance.now(); },
    // 글자 이전 단계 모양: 가로로 긴 활동지 좌표를 정사각 칠판 가운데에 줄여 넣는다
    setShape(it) {
      const k = 0.92 / SHEET_W, sq = (p) => ({ x: 0.04 + p.x * k, y: 0.5 + (p.y - 0.5) * k });
      strokes = parsePath(it.d).map((st) => ({ points: resample(st.pts, 0.02).map(sq) }));
      $('model-char').innerHTML = shapeSvg(it); t0 = performance.now();
    },
    run(want) {
      cancelAnimationFrame(raf);
      running = want && on;
      sync();
      if (running) raf = requestAnimationFrame(frame);
    },
    toggle() { on = !on; store.set(MODEL_KEY, on); t0 = performance.now(); this.run(!$('write').hidden); },
  };
})();

// ---------- 쓰기 칸 크기: 처음엔 화면(가로·세로)에 꼭 맞추고, 손잡이로 바꾸면 그 크기를 기억 ----------
// 쓰기 화면의 나머지 요소를 뺀 높이와 화면 너비 안에서 가장 크게. 태블릿·스마트폰 어느 방향이든 한 화면에 들어오게 한다
function fitPad() {
  if ($('write').hidden) return;
  if (mode === 'prep') return fitSheet();
  const maxW = Math.min(440, innerWidth - 24);
  for (let i = 0; i < 2; i++) { // 크기를 바꾸면 둘레 배치도 바뀌므로 한 번 더 맞춘다
    const now = +writer.getAttribute('size') || 300;
    const parts = [$('shelf-top'), $('shelf-bottom'), writer, $('submit-btn'), $('next-btn'), $('clear-btn')]; // 가장 아래로 내려간 요소 기준
    const bottom = Math.max(...parts.map((el) => el.getBoundingClientRect().bottom)) + scrollY;
    const fit = Math.max(220, Math.min(maxW, Math.floor(now + innerHeight - bottom - 8)));
    const saved = store.get(SIZE_KEY, 0);
    writer.setAttribute('size', String(saved ? Math.min(saved, fit, maxW) : fit));
  }
}
// 글자 이전 단계 활동지(가로:세로 = 118:58)도 같은 방식으로 한 화면에 꼭 맞춘다
function fitSheet() {
  const body = document.querySelector('.write-body');
  if (matchMedia('(orientation: landscape) and (max-height: 520px)').matches) { // 폰 가로: 가운데 칸 너비와 남은 높이 안에서
    const top = pad.el.getBoundingClientRect().top;
    pad.size(Math.max(200, Math.floor(Math.min(760, body.clientWidth - 244, (innerHeight - top - 8) * SHEET_W))));
    return;
  }
  const side = innerWidth <= 920 ? 0 : 446; // 넓은 화면은 왼쪽 칠판·오른쪽 병아리 칸을 뺀다
  const maxW = Math.min(760, side ? body.clientWidth - side : document.documentElement.clientWidth - 20);
  for (let i = 0; i < 2; i++) {
    const h0 = (pad.el.clientWidth || 300) / SHEET_W;
    const parts = [$('shelf-top'), $('shelf-bottom'), pad.el, $('submit-btn'), $('next-btn'), $('clear-btn')];
    const bottom = Math.max(...parts.map((el) => el.getBoundingClientRect().bottom)) + scrollY;
    pad.size(Math.max(240, Math.floor(Math.min(maxW, (h0 + innerHeight - bottom - 8) * SHEET_W))));
  }
}
writer.addEventListener('hw-resize', (e) => store.set(SIZE_KEY, e.detail.size));
addEventListener('resize', fitPad);

// ---------- 두근두근: 펜을 떼면 1초마다 칸이 꿀렁, 마지막 두근 뒤 저절로 채점 ----------
let beatTimers = [];
const padEl = () => (mode === 'prep' ? pad.el : writer);
function cancelBeat() {
  beatTimers.forEach(clearTimeout); beatTimers = [];
  writer.classList.remove('beat', 'last'); $('beat-glow').classList.remove('on');
  pad.el.classList.remove('beat', 'last');
}
function pulse(i) {
  const last = i === BEAT_AT.length - 1, k = (i + 1) / BEAT_AT.length; // 0.33 → 1: 뛸수록 커진다
  const el = padEl();
  el.classList.remove('beat', 'last'); void el.offsetWidth;
  el.classList.add('beat'); if (last) el.classList.add('last');
  // 하트는 쓰기 칸 오른쪽 위 모서리에: 학생이 쓴 글씨를 가리지 않게
  const h = $('beat-heart'), box = mode === 'prep' ? pad.el : (writer._el && writer._el.pad) || writer;
  const sp = h.offsetParent ? h.offsetParent.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth }, pr = box.getBoundingClientRect();
  h.style.left = `${Math.min(pr.right - sp.left - h.offsetWidth / 2 - 6, sp.width - h.offsetWidth * 1.4)}px`; // 크게 뛸 때도 화면 안에
  h.style.top = `${pr.top - sp.top - h.offsetHeight / 2 + 6}px`;
  h.classList.remove('on', 'last'); void h.offsetWidth;
  h.style.setProperty('--k', k); h.classList.add('on'); if (last) h.classList.add('last');
  // 화면 가장자리가 심장 박동처럼 붉게 번진다(뛸수록 진하게)
  const g = $('beat-glow'); g.style.setProperty('--k', k); g.classList.remove('on'); void g.offsetWidth; g.classList.add('on');
  sfx.heart(0.55 + 0.45 * k); // 점점 크게(박자는 BEAT_AT으로 빨라짐)
  buzz(last ? [30, 110, 45] : [16, 110, 24]); // 진동도 '쿵-쿵' 두 번
}
function startBeat() {
  cancelBeat();
  const ink = mode === 'prep' ? pad.strokes : writer.strokes;
  if (!ink || !ink.length) return;
  BEAT_AT.forEach((t, i) => beatTimers.push(setTimeout(() => pulse(i), t)));
  beatTimers.push(setTimeout(() => { cancelBeat(); submitNow(); }, SUBMIT_AT));
}
// 엔진 쓰기 칸의 학생 획도 연필 선으로: 엔진이 획을 그리는 함수에서 학생 획(굵기 0.035)만 바꿔 그린다(엔진 파일은 그대로)
if (typeof writer._line === 'function') {
  const engineLine = writer._line;
  writer._line = function (points, color, width) {
    if (width !== 0.035 || !points.length) return engineLine.call(this, points, color, width);
    const c = this._ctx, dpr = window.devicePixelRatio || 1, size = this._el.pad.clientWidth || 440;
    const done = Array.isArray(this._strokes) ? this._strokes : [], line = (ctx, s) => pencilLine(ctx, s.map((p) => ({ x: p.x * size, y: p.y * size })), size * 0.026);
    c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (points === done[0]) drawCached(c, done, line); // 다 쓴 획은 첫 획 차례에 한꺼번에 붙이고
    else if (!done.includes(points)) line(c, points); // 지금 긋는 획만 새로 그린다
    c.restore();
  };
}
writer.addEventListener('pointerdown', (e) => { audio(); cancelBeat(); if (!writer.strokes || !writer.strokes.length) penL = shownL; if (e.composedPath()[0]?.tagName === 'CANVAS') pencil.down(e.clientX, e.clientY, e.timeStamp); });
writer.addEventListener('pointermove', (e) => pencil.move(e.clientX, e.clientY, e.timeStamp));
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) writer.addEventListener(t, () => pencil.up());
writer.addEventListener('hw-stroke', startBeat);
const submitNow = () => (mode === 'prep' ? checkPrep() : writer.submit());

// ---------- 채점 → 점수 → 위/아래 선반 → 단계 올림·글자 완성 ----------
let queue = Promise.resolve();
writer.addEventListener('hw-submit', (e) => {
  if (!e.detail.attempt) return; // 아무것도 안 쓰고 제출하면 무시
  const d = e.detail;
  if (check) {
    const score = Math.round(d.result.score), ch = writer.char;
    queue = queue.then(() => judgeCheck({ strokes: d.attempt.strokes, score, stars: starsFor(score), pass: score >= TOP,
      send: () => sendSample(ch, d.attempt, d.result) })).catch((err) => console.error(err));
    return;
  }
  const ch = curChar(), L = Math.min(penL ?? shownL, level()); penL = null;
  queue = queue.then(() => judge(d, ch, L)).then(dayDoneIfHit).catch((err) => console.error(err));
});

async function judge({ result, feedback, attempt }, ch, L) {
  const score = Math.round(result.score), top = score >= TOP, n = starsFor(score);
  logDay(ch, score);
  const pad = writer.shadowRoot.querySelector('canvas.pad').getBoundingClientRect();
  const fx = $('fx');

  // 1) 쓴 글씨가 카드로 떠오르며 곧바로 점수 도장 + 별
  const card = document.createElement('div');
  card.className = 'judge';
  Object.assign(card.style, { left: `${pad.left}px`, top: `${pad.top}px`, width: `${pad.width}px`, height: `${pad.height}px` });
  card.innerHTML = '<canvas></canvas>';
  fx.append(card);
  drawStrokes(card.querySelector('canvas'), attempt.strokes, true);
  card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04) translateY(-6px)' }], { duration: 220, fill: 'forwards', easing: 'ease-out' });
  if (!top) card.classList.add('low');
  card.insertAdjacentHTML('beforeend', `<div class="veil"></div><div class="stamp"><div class="num">0</div><div class="stars">${stars(n)}</div></div>`);
  await countUp(card.querySelector('.num'), score);
  if (top) { sfx.chime(); buzz([30, 60, 30]); } else if (n) sfx.ok(); else sfx.plop();
  await wait(top ? 400 : 500);

  // 3) 위(반짝) 또는 아래(연습) 선반으로 날아가기
  sendSample(ch, attempt, result);
  const entry = { strokes: attempt.strokes, score, level: L };
  (shelves[ch] ||= []).push(entry);
  const stillHere = mode === 'hangul' && ch === curChar() && !$('write').hidden;
  const before = lv(ch);
  if (top && L + 1 > before) { done[ch] = L + 1; store.set(KEY, done); }
  if (!stillHere) { card.remove(); return; } // 그사이 다른 글자로 옮겼으면 기록만
  const to = await flyToShelf(card, pad, entry, top);

  // 4) 도착 반응
  const c = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
  if (!top) {
    sfx.plop(); puff(c); buddy('sway', 'think');
    say(`<b>${score}점</b> · 새싹이 자랐어요. ${(feedback && feedback[0]) || '한 번 더 써 볼까요?'}`);
    speak(speechKo(result) || (feedback && feedback[0]));
    return;
  }
  bloomAt(c);
  renderToday();
  speak(feedback && feedback[0]); // 잘 썼을 때 엔진 칭찬

  // 5) 단계 올림 또는 글자 완성
  if (L === 2 && before < 3) {
    await wait(150);
    const st = STAGES[cur.stage];
    await celebrateLetter({ mark: ch, name: ch, tile: st.chars.indexOf(ch), what: '3단계를', left: st.chars.filter((x) => !complete(x)).length, unit: '글자' });
    await wait(250);
    say(`<b>${ch}</b> 완성! <b>다음으로</b> 단추를 눌러요`);
  } else if (L < 2 && before === L) {
    await wait(350);
    await levelUp(L + 1);
  } else {
    say(`<b>${score}점!</b> 꽃이 피었어요 <img class="say-ic" src="${IMG}lv-flower.webp" alt="">`);
  }
  renderNext();
}

// 꽃 화분 도착: 반짝 + 색종이 + 병아리 폴짝 + 선반 빛
function bloomAt(c) {
  sfx.sparkle(); burst(c, 30); buddy('hop', 'celebrate');
  const sh = $('shelf-top'); sh.classList.remove('glow'); void sh.offsetWidth; sh.classList.add('glow');
}

// 점수 카드가 위(꽃 화분) 또는 아래(새싹) 선반으로 날아가 꽂힌다. 도착한 자리를 돌려준다
async function flyToShelf(card, pad, entry, top) {
  const row = top ? $('row-top') : $('row-bottom');
  row.querySelector('.shelf-empty')?.remove();
  const chip = makeChip(entry);
  chip.classList.add('slot');
  row.prepend(chip);
  row.scrollLeft = 0;
  const to = chip.getBoundingClientRect();
  const dx = to.left - pad.left, dy = to.top - pad.top, s = to.width / pad.width;
  card.style.transformOrigin = '0 0';
  card.querySelector('.stamp')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  card.querySelector('.veil')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  const frames = top
    ? [ // 살짝 웅크렸다가 위로 쏙
      { transform: 'translate(0,0) scale(1.04)', easing: 'ease-out' },
      { transform: `translate(${dx * 0.05}px, 26px) scale(.96) rotate(2deg)`, offset: 0.18, easing: 'cubic-bezier(.2,.7,.3,1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(-4deg)` },
    ]
    : [ // 살짝 떴다가 아래로 툭
      { transform: 'translate(0,0) scale(1.04)', easing: 'ease-out' },
      { transform: `translate(${dx * 0.1}px, -22px) scale(1) rotate(-2deg)`, offset: 0.22, easing: 'cubic-bezier(.55,0,.9,.45)' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(3deg)` },
    ];
  await card.animate(frames, { duration: reduced ? 1 : top ? 620 : 680, fill: 'forwards' }).finished;
  card.remove();
  chip.classList.remove('slot');
  chip.classList.add(top ? 'bloom' : 'grow');
  return to;
}

async function levelUp(next) {
  await banner(LV_IMG[next], `${next + 1}단계로! <small>안내선이 더 옅어져요</small>`, async () => {
    say(`좋아요! 이제 <b>${next + 1}단계</b> · ${LEVELS[next].name}`); // 글로만(목소리는 빼 달라는 요청)
    await fadeGuide(LEVELS[next]);
    shownL = next;
  });
}
// 글자 이전 단계 다음 걸음: 같은 배너, 활동지 도움이 한 겹 걷힌다
async function stepUp(next) {
  await banner(P_IMG[next - 1], `${next}걸음으로! <small>${P_STEPS[next - 1]}</small>`, async () => {
    say(`좋아요! 이제 <b>${next}걸음</b> · ${P_STEPS[next - 1]}`);
    voice('좋아요! 이제', `${next}걸음`, P_STEPS[next - 1]);
    pad.redraw();
    await wait(400);
  });
}
async function banner(img, html, during) {
  sfx.levelUp();
  const b = document.createElement('div');
  b.className = 'banner';
  b.innerHTML = `<img src="${IMG}${img}.webp" alt=""><div>${html}</div>`;
  $('fx').append(b);
  b.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.08)', opacity: 1, offset: 0.5 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }],
    { duration: reduced ? 1 : 450, easing: 'ease-out', fill: 'forwards' });
  renderLevel(true);
  await during();
  await wait(500);
  await b.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%,-80%) scale(.9)' }], { duration: reduced ? 1 : 300, fill: 'forwards' }).finished;
  b.remove();
}

// 글자 완성: 메달이 뜨고 → 오늘 배울 글자 줄의 제자리로 날아가 꽂힌다
async function celebrateLetter({ mark, name, tile: ti, what, left, unit }) {
  sfx.fanfare(); buzz([40, 80, 40, 80, 60]);
  const fx = $('fx');
  const rays = document.createElement('div'); rays.className = 'rays';
  const m = document.createElement('div');
  m.className = 'medal';
  m.innerHTML = `<div class="m-char">${mark}</div><div class="m-rib">${name} 꽃 피움!</div>`;
  fx.append(rays, m);
  rays.animate([{ transform: 'scale(.2) rotate(0)', opacity: 0 }, { transform: 'scale(1) rotate(40deg)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.1) rotate(120deg)', opacity: 0.9 }],
    { duration: reduced ? 1 : 1200, easing: 'linear', fill: 'forwards' });
  m.animate([{ transform: 'scale(0) rotate(-30deg)' }, { transform: 'scale(1.15) rotate(6deg)', offset: 0.6 }, { transform: 'scale(1) rotate(0)' }],
    { duration: reduced ? 1 : 650, easing: 'ease-out', fill: 'forwards' });
  const r = m.getBoundingClientRect();
  setTimeout(() => burst({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, 56), 200);
  say(`<b>${name}</b> 꽃이 활짝! ${what} 모두 해냈어요 <img class="say-ic" src="${IMG}lv-flower.webp" alt="">`);
  voice(name, '꽃이 활짝! 모두 해냈어요!');
  await wait(850);

  // 오늘 배울 글자 줄의 그 글자 칸으로
  const tile = $('today').children[ti];
  const tr = tile.getBoundingClientRect(), mr = m.getBoundingClientRect();
  const dx = tr.left + tr.width / 2 - (mr.left + mr.width / 2), dy = tr.top + tr.height / 2 - (mr.top + mr.height / 2), s = tr.width / mr.width;
  rays.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
  await m.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx * 0.2}px, ${dy * 0.2 + 30}px) scale(.8)`, offset: 0.2 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }],
    { duration: reduced ? 1 : 480, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished;
  m.remove(); rays.remove();
  renderToday(mode === 'prep' ? pItem().id : mark);
  renderLevel(true);
  sfx.sparkle(); burst({ x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 }, 18);
  const [ro, reul] = unit === '모양' ? ['으로', '을'] : ['로', '를'];
  say(left ? `<b>${name}</b> 완성! 남은 ${unit} <b>${left}개</b>. 다음 ${unit}${ro} 가요 →` : `이 꽃밭의 ${unit}${reul} <b>모두 완성</b>했어요!`);
  voice(!left ? '이 꽃밭을 모두 완성했어요!' : unit === '모양' ? '완성! 다음 모양으로 가요.' : '완성! 다음 글자로 가요.');
}

function countUp(el, to) {
  return new Promise((ok) => {
    if (reduced) { el.textContent = to; return ok(); }
    const t0 = performance.now(), dur = 250 + to * 3;
    let lastTen = -1;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - p, 3)));
      el.textContent = v;
      if (Math.floor(v / 10) !== lastTen) { lastTen = Math.floor(v / 10); sfx.tick(v / 100); }
      p < 1 ? requestAnimationFrame(step) : ok();
    };
    requestAnimationFrame(step);
  });
}

// 성공 도착: 파스텔 색종이와 별이 터진다
function burst({ x, y }, count) {
  if (reduced) return;
  const colors = ['#f7a8a2', '#e07e78', '#ffd3cf', '#ffe7a3', '#f2c45c', '#9cc27e', '#c5dfa8', '#fff8ea'];
  for (let i = 0; i < count; i++) {
    const b = document.createElement('div');
    const star = i % 5 === 0;
    b.className = 'bit' + (star ? ' star' : '');
    if (!star) b.style.background = colors[i % colors.length]; // 별 조각은 CSS로 그린 금별
    if (!star && i % 4 === 0) b.style.borderRadius = '50% 50% 50% 0'; // 꽃잎과 잎사귀
    b.style.left = `${x - 6}px`; b.style.top = `${y - 6}px`;
    $('fx').append(b);
    const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 160;
    const tx = Math.cos(a) * r, ty = Math.sin(a) * r * 0.8 - 40, rot = (Math.random() - 0.5) * 720;
    b.animate([
      { transform: 'translate(0,0) scale(.4) rotate(0)', opacity: 1 },
      { transform: `translate(${tx}px, ${ty}px) scale(1) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${tx * 1.15}px, ${ty + 140}px) scale(.8) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }).finished.then(() => b.remove());
  }
}
// 연습 도착: 작은 먼지가 퐁
function puff({ x, y }) {
  if (reduced) return;
  for (let i = 0; i < 8; i++) {
    const b = document.createElement('div');
    b.className = 'bit';
    Object.assign(b.style, { left: `${x - 6}px`, top: `${y + 30}px`, background: i % 2 ? '#c9a77a' : '#9cc27e', borderRadius: '50%' });
    $('fx').append(b);
    const dir = i < 4 ? -1 : 1, tx = dir * (20 + Math.random() * 40), ty = -8 - Math.random() * 18;
    b.animate([
      { transform: 'translate(0,0) scale(.6)', opacity: 0.9 },
      { transform: `translate(${tx}px, ${ty}px) scale(1.4)`, opacity: 0 },
    ], { duration: 500 + Math.random() * 200, easing: 'ease-out', fill: 'forwards' }).finished.then(() => b.remove());
  }
}

// ---------- 글자 이전 단계 활동지: 흙길·점선·점 위에 씨앗에서 꽃까지 이어 그린다 ----------
const seedImg = new Image(); seedImg.src = `${IMG}seed.webp`;
const flowerImg = new Image(); flowerImg.src = `${IMG}lv-flower.webp`;
// 활동지 한 장을 그린다(쓰는 칸과 점수 카드가 같이 쓴다). 좌표는 엔진과 같은 활동지 단위: x 0~SHEET_W, y 0~1
function paintSheet(c, w, h, item, step, strokes) {
  const X = (p) => (p.x / SHEET_W) * w, Y = (p) => p.y * h;
  const path = (pts) => { c.beginPath(); c.moveTo(X(pts[0]), Y(pts[0])); for (const p of pts.slice(1)) c.lineTo(X(p), Y(p)); };
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const target = parsePath(item.d), tol = stepTol(step);
  for (const s of target) {
    if (step === 1) { // 흙길: 허용 폭만큼 넓은 길
      path(s.pts); c.strokeStyle = '#c39a68'; c.lineWidth = tol * 2 * h + 6; c.stroke();
      path(s.pts); c.strokeStyle = '#fffaf0'; c.lineWidth = tol * 2 * h; c.stroke();
    } else if (step === 2) {
      const g = Math.max(6, h * 0.035);
      path(s.pts); c.setLineDash([g, g * 0.9]); c.strokeStyle = '#b48858'; c.lineWidth = Math.max(3, h * 0.014); c.stroke(); c.setLineDash([]);
    } else if (step === 3) {
      c.fillStyle = '#8c6a48';
      for (const p of keyPoints(s)) { c.beginPath(); c.arc(X(p), Y(p), Math.max(4, h * 0.02), 0, 7); c.fill(); }
    }
  }
  { // 시작은 씨앗, 끝은 꽃(닫힌 모양은 씨앗만). 도움을 다 걷은 보고 그리기에서도 남긴다. 방향은 정답이 아니어서 어느 쪽에서 그어도 된다
    const r = Math.max(12, h * 0.075);
    const put = (img, p, z) => { if (img.complete && img.naturalWidth) { const k = (2 * r * z) / img.naturalHeight; c.drawImage(img, X(p) - (img.naturalWidth * k) / 2, Y(p) - r * z, img.naturalWidth * k, 2 * r * z); } };
    for (const s of target) { put(seedImg, s.pts[0], 0.8); if (!s.closed) put(flowerImg, s.pts[s.pts.length - 1], 1.15); }
  }
  const line = (ctx, st) => pencilLine(ctx, st.map((p) => ({ x: X(p), y: Y(p) })), Math.max(4, h * 0.024));
  drawCached(c, strokes.slice(0, -1), line); // 앞선 획은 한 번만 그려 둔 것을 붙이고
  if (strokes.length) line(c, strokes[strokes.length - 1]); // 마지막(지금 긋는) 획만 새로 그린다
}
const pad = (() => {
  const el = $('prep-pad'), cv = $('prep-canvas'), c = cv.getContext('2d');
  let item = null, fix = null, strokes = [], cur = null, pid = null, t0 = 0; // fix: 실력 보기는 점선 걸음으로 고정
  const draw = () => { if (item) paintSheet(c, cv.width, cv.height, item, fix ?? pst(item.id).step, strokes); };
  seedImg.onload = flowerImg.onload = draw;
  const toPt = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * SHEET_W, y: (e.clientY - r.top) / r.height, t: Math.max(0, Math.round(e.timeStamp - t0)) }; };
  // 자석: 1·2걸음(연습)에서는 끝점(씨앗·꽃) 가까이 대면 거기서 시작하고, 반대쪽 끝점 가까이 가면 찰싹 붙는다(실력 보기는 그대로)
  const magnet = () => !fix && item && pst(item.id).step <= 2;
  // 방향은 자유라 씨앗·꽃 어느 쪽에서 시작해도 된다. 닫힌 모양은 시작점만 붙인다
  const ends = (which) => parsePath(item.d).flatMap((s) => (s.closed ? (which === 'start' ? [s.pts[0]] : []) : [s.pts[0], s.pts[s.pts.length - 1]]));
  const near = (p, pts) => pts.find((q) => Math.hypot(p.x - q.x, p.y - q.y) <= MAGNET_R);
  const snapFx = (q) => {
    const r = cv.getBoundingClientRect(), c = { x: r.left + (q.x / SHEET_W) * r.width, y: r.top + q.y * r.height };
    sfx.ok(); buzz(18); burst(c, 8);
  };
  cv.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    e.preventDefault(); audio(); cancelBeat();
    pid = e.pointerId; try { cv.setPointerCapture(pid); } catch { /* 지원 안 하는 브라우저 */ }
    if (!strokes.length) t0 = e.timeStamp;
    const p = toPt(e), q = magnet() && near(p, ends('start'));
    cur = [q ? { x: q.x, y: q.y, t: p.t } : p]; strokes.push(cur); draw();
    pencil.down(e.clientX, e.clientY, e.timeStamp);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!cur || e.pointerId !== pid || cur.stuck) return;
    pencil.move(e.clientX, e.clientY, e.timeStamp);
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const p = toPt(ev);
      cur.push(p);
      const q = magnet() && cur.length > 4 && near(p, ends('end'));
      if (q && Math.hypot(p.x - cur[0].x, p.y - cur[0].y) > MAGNET_R) { cur.push({ x: q.x, y: q.y, t: p.t }); cur.stuck = true; pencil.up(); snapFx(q); break; }
    }
    draw();
  });
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; cur = null; pencil.up(); startBeat(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  return {
    el,
    get strokes() { return strokes; },
    set(it, f = null) { item = it; fix = f; strokes = []; draw(); },
    clear() { strokes = []; cur = null; draw(); },
    redraw: draw,
    size(w) {
      const h = Math.round(w / SHEET_W), dpr = window.devicePixelRatio || 1;
      el.style.width = `${w}px`; el.style.height = `${h}px`;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      draw();
    },
  };
})();

// 펜을 떼고 두근두근이 끝나면(또는 물뿌리개를 누르면) 엔진 observe()로 별을 매긴다
function checkPrep() {
  const it = check ? check.items[check.i].it : pItem(), step = check ? CHECK_STEP : pst(it.id).step;
  const strokes = pad.strokes.filter((st) => st.length > 1).map((st) => st.slice());
  if (!strokes.length) return;
  const o = observe(it, strokes, { tol: stepTol(step), step, align: step === 4 });
  if (check) {
    queue = queue.then(() => judgeCheck({ it, strokes, score: o.score, stars: o.stars, pass: o.stars === 3, send: () => sendPrep(it, step, o, strokes) }))
      .catch((err) => console.error(err));
    return;
  }
  queue = queue.then(() => judgePrep(it, step, o, strokes)).then(dayDoneIfHit).catch((err) => console.error(err));
}
// 걸음 판정: 90점을 넘으면 올리고, 별 1개가 3번 이어지면 한 걸음 내린다
function decide(hist, score) {
  if (score >= TOP) return 'up';
  if (hist.length >= MASTER.failRun && hist.slice(-MASTER.failRun).every((x) => x === 1)) return 'down';
  return 'stay';
}

async function judgePrep(it, step, o, strokes) {
  const top = o.score >= TOP, rect = pad.el.getBoundingClientRect();
  // 1) 그린 활동지가 카드로 떠오르며 점수와 꽃 도장
  const card = document.createElement('div');
  card.className = 'judge sheet' + (top ? '' : ' low');
  Object.assign(card.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  card.innerHTML = '<canvas></canvas>';
  $('fx').append(card);
  const cc = card.querySelector('canvas'), dpr = window.devicePixelRatio || 1;
  cc.width = Math.round(rect.width * dpr); cc.height = Math.round(rect.height * dpr);
  paintSheet(cc.getContext('2d'), cc.width, cc.height, it, step, strokes);
  pad.clear();
  card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04) translateY(-6px)' }], { duration: 220, fill: 'forwards', easing: 'ease-out' });
  // 걸음 판정을 먼저 계산해 도장에 함께 보여 준다(점수·한마디·다음 걸음까지 모은 꽃)
  logDay(it.name, o.score);
  const s = { ...pst(it.id) }, wasDone = s.cleared >= 4;
  let move = 'stay';
  if (s.step === step) {
    s.hist = [...s.hist, o.stars].slice(-10);
    move = decide(s.hist, o.score);
    if (move === 'down' && step === 1) move = 'stay';
    if (move === 'up') { s.cleared = Math.max(s.cleared, step); s.step = Math.min(4, step + 1); s.hist = []; }
    if (move === 'down') { s.step = step - 1; s.hist = []; }
  }
  const word = top ? '완벽해요!' : o.stars === 2 ? '거의 다 왔어요' : '한 번 더 해 봐요';
  const goal = move === 'up' ? (step === 4 ? '모양 완성!' : '다음 걸음으로!') : s.step === step && !(wasDone && step === 4) ? `${TOP}점을 넘으면 다음 걸음` : '';
  card.insertAdjacentHTML('beforeend', `<div class="veil"></div><div class="stamp"><div class="num">0</div><div class="stars">${stars(o.stars)}</div><div class="word">${word}</div>${goal ? `<div class="next">${goal}</div>` : ''}</div>`);
  await countUp(card.querySelector('.num'), o.score);
  if (top) { sfx.chime(); buzz([30, 60, 30]); } else if (o.stars >= 2) sfx.ok(); else sfx.plop();
  await wait(top ? 800 : 1000);

  // 2) 기록: 이 기기에 걸음 진행, 허락했으면 서버로
  sendPrep(it, step, o, strokes);
  if (pst(it.id).step === step) { prep[it.id] = s; store.set(PREP_KEY, prep); }
  const W = SHEET_W, entry = { // 선반 칩은 정사각 캔버스라 활동지를 가운데에 줄여 담는다
    strokes: strokes.map((st) => st.map((p) => ({ x: p.x / W, y: 0.5 + (p.y - 0.5) / W }))), top, tag: `<img class="sc-ic" src="${IMG}lv-flower.webp" alt="꽃">${o.stars}` };
  (shelves[pKey(it)] ||= []).push(entry);
  const stillHere = mode === 'prep' && pItem() === it && !$('write').hidden;
  if (!stillHere) { card.remove(); return; }

  // 3) 꽃 화분(꽃 셋) 또는 새싹 선반으로
  const to = await flyToShelf(card, rect, entry, top);
  const c = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
  if (top) bloomAt(c); else { sfx.plop(); puff(c); buddy('sway', 'think'); }
  renderToday();

  // 4) 걸음 올림·모양 완성·한 걸음 뒤로
  if (move === 'up' && step === 4 && !wasDone) {
    await wait(150);
    const bd = P_BEDS[pcur.bed];
    await celebrateLetter({ mark: shapeSvg(it), name: it.name, tile: pcur.idx, what: '4걸음을', left: bd.items.filter((x) => !pDone(x.id)).length, unit: '모양' });
    await wait(250);
    say(`<b>${it.name}</b> 완성! <b>다음으로</b> 단추를 눌러요`);
  } else if (move === 'up' && step < 4) {
    await wait(350);
    await stepUp(step + 1);
  } else if (move === 'down') {
    pad.redraw(); renderLevel(true);
    say(`괜찮아요! <b>${P_STEPS[s.step - 1]}</b>에서 한 번 더 연습해요`);
    voice('괜찮아요! 한 걸음 쉬운 데서 한 번 더 연습해요.');
  } else {
    renderLevel(false);
    speak(sayFor(it, o)); // 엔진 피드백(별 3개면 칭찬)
    if (!top) say(sayFor(it, o));
    else if (s.cleared >= 4 && s.step === 4) say(`꽃이 피었어요 <img class="say-ic" src="${IMG}lv-flower.webp" alt="">`);
    else say(`꽃이 피었어요 <img class="say-ic" src="${IMG}lv-flower.webp" alt="">`);
  }
  renderNext();
}

// ---------- 실력 보기: 같은 쓰기 화면에서 칠판 획순과 옅은 안내선(점선)을 보며 써 본다. 단계 표지·선반은 감춘다 ----------
function runPlace() {
  const items = BIG.flatMap((b, lvl) => b.reps.map((r) => (r.prep ? { it: P_ITEMS.find((x) => x.id === r.prep), lvl } : { ch: r.ch, lvl })));
  runCheck({ kind: 'place', items });
}
async function runCheck(c) {
  check = { ...c, i: 0, res: [], tries: [] };
  openCheckItem();
  await banner('lv-seed', '지금 실력 보기 <small>칠판을 보고 옅은 선을 따라 써요</small>', () => wait(700));
}
function openCheckItem() {
  cancelBeat();
  const x = check.items[check.i];
  $('write').classList.add('checking');
  $('write').classList.add('placing');
  $('sheet-link').href = x.it ? `sheet.html?p=${x.it.id}` : `sheet.html?ch=${encodeURIComponent(x.ch)}`;
  $('go-next').hidden = true;
  // 아무 도움이 없으면 너무 어려워서, 칠판 획순과 옅은 도움을 함께 보여 준다(글자는 2단계 옅은 안내선, 글자 이전 단계는 점선)
  if (x.it) { setMode('prep'); pad.set(x.it, CHECK_STEP); model.setShape(x.it); }
  else { setMode('hangul'); writer.char = x.ch; applyGuide(LEVELS[1]); model.set(x.ch); }
  $('write-title').textContent = '지금 실력 보기';
  renderToday();
  renderLevel(false);
  buddy(null);
  say(x.it ? `<b>${x.it.name}</b>, 점선을 따라 씨앗에서 꽃까지 그려 봐요` : `<b>${x.ch}</b>, 칠판을 보고 옅은 선을 따라 써 봐요`);
  speak(x.it ? x.it.name : x.ch, x.it ? '점선을 따라 씨앗에서 꽃까지 그려 봐요.' : '칠판을 보고 옅은 선을 따라 써 봐요.');
  show('write');
}
function endCheck() {
  check = null;
  $('write').classList.remove('checking', 'placing');
  cancelBeat();
}
// 점수 도장을 보여 주고, 카드가 위쪽 팻말 자리로 쏙 들어간다. 통과하면 꽃 팻말
async function judgeCheck(r) {
  logDay(r.it ? r.it.name : check && check.items[check.i] && check.items[check.i].ch, r.score);
  const prepNow = !!r.it;
  const rect = (prepNow ? pad.el : writer.shadowRoot.querySelector('canvas.pad')).getBoundingClientRect();
  const card = document.createElement('div');
  card.className = 'judge' + (prepNow ? ' sheet' : '') + (r.pass ? '' : ' low');
  Object.assign(card.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  card.innerHTML = '<canvas></canvas>';
  $('fx').append(card);
  const cc = card.querySelector('canvas');
  if (prepNow) {
    const dpr = window.devicePixelRatio || 1;
    cc.width = Math.round(rect.width * dpr); cc.height = Math.round(rect.height * dpr);
    paintSheet(cc.getContext('2d'), cc.width, cc.height, r.it, CHECK_STEP, r.strokes);
    pad.clear();
  } else drawStrokes(cc, r.strokes, true);
  card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04) translateY(-6px)' }], { duration: 220, fill: 'forwards', easing: 'ease-out' });
  card.insertAdjacentHTML('beforeend', `<div class="veil"></div><div class="stamp"><div class="num">0</div><div class="stars">${stars(r.stars)}</div></div>`);
  await countUp(card.querySelector('.num'), r.score);
  if (r.pass) { sfx.chime(); buzz([30, 60, 30]); } else if (r.stars >= 2) sfx.ok(); else sfx.plop();
  r.send();
  // 실력 보기는 실수일 수 있으니 틀리면 한 번 더 쓰게 하고, 두 번째도 못 넘으면 그때 판정한다
  const retry = !r.pass && !check.tries[check.i];
  if (!retry) check.res[check.i] = r.pass;
  await wait(r.pass ? 450 : 600);
  const tile = $('today').children[check.i], tr = tile.getBoundingClientRect();
  card.style.transformOrigin = '0 0';
  card.querySelector('.stamp').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  card.querySelector('.veil').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  await card.animate([{ transform: 'translate(0,0) scale(1.04)', opacity: 1 },
    { transform: `translate(${tr.left - rect.left}px, ${tr.top - rect.top}px) scale(${tr.width / rect.width})`, opacity: 0.3 }],
  { duration: reduced ? 1 : 520, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished;
  card.remove();
  renderToday();
  const c = { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
  if (r.pass) { sfx.sparkle(); burst(c, 16); buddy('hop', 'celebrate'); say(`잘 썼어요! 꽃이 폈어요 <img class="say-ic" src="${IMG}lv-flower.webp" alt="">`); speak('잘 썼어요! 꽃이 폈어요.'); }
  else if (retry) { puff(c); buddy('sway', 'think'); say('괜찮아요, 실수일 수 있어요! <b>한 번 더</b> 써 볼까요?'); speak('괜찮아요, 실수일 수 있어요! 한 번 더 써 볼까요?'); }
  else { puff(c); buddy('sway', 'think'); say('좋아요, 고마워요!'); speak('좋아요, 고마워요!'); }
  await wait(700);
  if (!check) return; // 그사이 지도로 나갔으면 멈춘다
  const x = check.items[check.i];
  if (retry) { // 같은 문제를 그대로 다시 연다(넘기는 몸짓 없이), 기회가 한 번 남았다고 알려 준다
    check.tries[check.i] = 1; openCheckItem();
    say(`괜찮아요! <b>한 번 더</b> 써 봐요 · ${x.it ? `<b>${x.it.name}</b>` : `<b>${x.ch}</b>`}`); speak('괜찮아요! 한 번 더 써 봐요.', x.it ? x.it.name : x.ch); return;
  }
  if (!r.pass) return finishPlace(x.lvl);
  if (check.i === check.items.length - 1) return finishPlace(BIG.length);
  check.i++;
  slideTo(openCheckItem);
}
function finishPlace(L) {
  const { items, res } = check;
  endCheck();
  place = { level: L, at: new Date().toISOString() }; store.set(PLACE_KEY, place);
  // 잘 쓴 것은 꽃 팻말로, 멈춘 자리는 '여기부터' 씨앗 표시로: 멈춘 곳이 곧 시작할 곳
  const tried = items.slice(0, res.length).map((x, i) => {
    const s = stake(x.it ? shapeSvg(x.it) : x.ch, res[i] ? 'done' : 'here', 'li', `style="animation-delay:${i * 0.08}s"`, res[i] ? undefined : '');
    return res[i] ? s : s.replace(/<\/li>$/, `<b class="here-tag"><img src="${IMG}lv-seed.webp" alt="">여기부터</b></li>`);
  }).join('');
  if (L >= BIG.length) return showClear('끝까지 잘 써 줬어요!', tried, '벌써 모든 글자를 잘 써요! 정원 지도로 가 봐요.', { label: '정원 지도로', run: renderMap, only: true });
  const go = L === 0 ? () => startPrep(0, 0) : () => startWrite(BIG[L].stages[0], 0);
  showClear('끝까지 잘 써 줬어요!', tried, `${BIG[L].name}부터 같이 연습해요!`, { label: `${BIG[L].name} 연습 시작`, run: go });
}
// ---------- 버튼 ----------
$('model-btn').onclick = () => model.toggle();
$('clear-btn').onclick = () => { cancelBeat(); if (mode === 'prep') pad.clear(); else writer.clear(); };
$('submit-btn').onclick = () => { audio(); cancelBeat(); submitNow(); };
$('go-next').onclick = () => { cancelBeat(); advance(); };
$('next-btn').onclick = () => {
  const b = $('next-btn');
  const ok = mode === 'prep' ? pDone(pItem().id) : complete(curChar());
  if (!ok) { // 다 마쳐야 다음으로
    b.classList.remove('wiggle'); void b.offsetWidth; b.classList.add('wiggle');
    say(mode === 'prep' ? `걸음마다 <b>${TOP}점</b>을 넘어 4걸음을 마치면 문이 열려요!` : `<b>${level() + 1}단계</b>에서 ${TOP}점을 넘어 꽃을 피우면 문이 열려요!`);
    speak(mode === 'prep' ? '걸음마다 90점을 넘어 4걸음을 마치면 문이 열려요!' : '이 단계에서 90점을 넘어 꽃을 피우면 문이 열려요!');
    return;
  }
  advance();
};
// 글자 이전 단계는 걸음 표지를 눌러 언제든 앞뒤 걸음으로 옮길 수 있다(학생에 따라 건너뛰어도 됨)
$('level').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-step]'); if (!li || mode !== 'prep') return;
  const it = pItem(), n = +li.dataset.step, s = pst(it.id);
  if (n === s.step) return;
  cancelBeat();
  prep[it.id] = { ...s, step: n, hist: [] }; store.set(PREP_KEY, prep);
  pad.clear(); renderLevel(true);
  say(`<b>${n}걸음</b> · ${P_STEPS[n - 1]}`); speak(`${n}걸음`, P_STEPS[n - 1]);
});

// 다음 글자로: 아직 완성 안 한 다음 글자로 화면이 옆으로 스르르 넘어간다. 다 완성했으면 단계 완료 화면
async function advance() {
  if (mode === 'prep') return advancePrep();
  const st = STAGES[cur.stage], n = st.chars.length;
  let next = -1;
  for (let k = 1; k <= n; k++) { const i = (cur.idx + k) % n; if (!complete(st.chars[i])) { next = i; break; } }
  if (next < 0 && cur.idx < n - 1) next = cur.idx + 1; // 모두 완성했어도 뒤 글자를 다시 보러 가는 경우
  if (next >= 0) {
    await slideTo(() => { openWrite(cur.stage, next); say(`이번엔 <b>${st.chars[next]}</b>! 따라 써 봐요`); speak('이번엔', st.chars[next], '따라 써 봐요!'); });
    return;
  }
  if (stageDone(cur.stage)) stageClear(cur.stage);
  else renderMap();
}
function stageClear(s) {
  showClear(`${s + 1}번 꽃밭이 활짝 피었어요!`, STAGES[s].chars.map((c, i) => stake(c, 'done', 'li', `style="animation-delay:${i * 0.08}s"`)).join(''),
    s < STAGES.length - 1 ? `오늘 배운 글자를 모두 피웠어요. ${s + 2}번 꽃밭이 열렸어요.` : '정원의 모든 꽃을 피웠어요!');
}
function bedClear(b) {
  const bd = P_BEDS[b];
  showClear('글자 이전 단계 꽃밭이 활짝 피었어요!', bd.items.map((it, i) => pStake(it, 'done', 'li', `style="animation-delay:${i * 0.08}s"`)).join(''), `${bd.name} 모양을 모두 피웠어요.`);
}
async function advancePrep() {
  const bd = P_BEDS[pcur.bed], n = bd.items.length;
  let next = -1;
  for (let k = 1; k <= n; k++) { const i = (pcur.idx + k) % n; if (!pDone(bd.items[i].id)) { next = i; break; } }
  if (next < 0 && pcur.idx < n - 1) next = pcur.idx + 1;
  if (next >= 0) {
    await slideTo(() => { openPrep(pcur.bed, next); say(`이번엔 <b>${bd.items[next].name}</b>! 씨앗에서 꽃까지 그려요`); speak('이번엔', bd.items[next].name, '씨앗에서 꽃까지 그려요!'); });
    return;
  }
  if (bd.items.every((it) => pDone(it.id))) bedClear(pcur.bed);
  else renderMap();
}
function showClear(title, letters, sub, go = null) {
  cancelBeat();
  $('clear-title').textContent = title;
  $('clear-letters').innerHTML = letters;
  $('clear-sub').textContent = sub;
  $('clear-go').hidden = !go || go.only; // 실력 보기 결과: 갈 곳 하나만 크게, 정원 지도는 작은 글자로
  if (go) { $('clear-go-txt').textContent = go.label; $('clear-go').onclick = go.run; }
  $('clear-home').classList.toggle('quiet', !!go && !go.only);
  show('clear');
  speak(go ? sub : '꽃밭이 활짝 피었어요!'); // 병아리가 갈 곳을 읽어 준다
  sfx.fanfare();
  const r = document.querySelector('.clear-card').getBoundingClientRect();
  setTimeout(() => burst({ x: r.left + r.width / 2, y: r.top + 110 }, 60), 120);
}
// 화면이 옆으로 스르르 넘어가며 다음 글자·모양을 연다
async function slideTo(open) {
  cancelBeat();
  const parts = ['.write-body', '#shelf-top', '#shelf-bottom'].map((q) => document.querySelector(q));
  const dur = reduced ? 1 : 260;
  await Promise.all(parts.map((el) => el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-60px)', opacity: 0 }],
    { duration: dur, easing: 'ease-in', fill: 'forwards' }).finished));
  open();
  parts.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  parts.forEach((el) => el.animate([{ transform: 'translateX(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: reduced ? 1 : 320, easing: 'cubic-bezier(.2,.8,.3,1)' }));
}
$('today').addEventListener('click', (e) => { // 오늘 배울 글자 줄에서 이미 다다른 글자(글자 이전 단계는 아무 모양)로 바로 가기
  if (check) return;
  const li = e.target.closest('li'); if (!li || li.classList.contains('locked')) return;
  const i = [...$('today').children].indexOf(li);
  if (mode === 'prep') openPrep(pcur.bed, i); else openWrite(cur.stage, i);
});
$('home-btn').onclick = renderMap;
$('clear-home').onclick = renderMap;

// ---------- 글씨 보내기: 허락했을 때만. 실패하면 이 기기에 모아 두었다가 다시 보낸다 ----------
const round3 = (v) => Math.round(v * 1000) / 1000;
function sendSample(ch, attempt, result) {
  if (!share || !share.on) return;
  const item = { // 작성자 코드는 보낼 때 붙인다(번호를 아직 못 받았을 수 있음)
    p_ch: ch, p_device: attempt.device || writer.getAttribute('device') || 'finger',
    p_strokes: attempt.strokes.map((s) => s.map((p) => [round3(p.x), round3(p.y), Math.round(p.t ?? 0)])),
    p_engine_score: Math.round(result.score), p_engine_issues: (result.issues || []).map((i) => i.code),
    p_engine_version: engineVersion || 'stable', p_motor: false,
  };
  outbox.push(item); saveOutbox(); flushOutbox();
}
// 글자 이전 단계 선: 엔진 데모와 같은 약속(글자 칸 P05~P25, 걸음 prep_step, 관찰 코드, prep 버전)
function sendPrep(it, step, o, strokes) {
  if (!share || !share.on) return;
  outbox.push({
    p_ch: pKey(it), p_device: 'finger', p_prep_step: step,
    p_strokes: strokes.slice(-30).map((s) => s.map((p) => [round3(p.x), round3(p.y), Math.round(p.t ?? 0)])),
    p_engine_score: o.score, p_engine_issues: obsCodes(o), p_engine_version: PREP_VERSION, p_motor: false,
  });
  saveOutbox(); flushOutbox();
}
const saveOutbox = () => { outbox = outbox.slice(-200); store.set(OUTBOX_KEY, outbox); };
async function rpc(fn, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) { let m = `HTTP ${res.status}`; try { m = (await res.json()).message || m; } catch { /* 본문 없음 */ } throw new Error(m); }
  return res.json().catch(() => null);
}
// 학년만 보내고, 번호는 서버가 차례로 매긴 코드(예: 앱-고-1-001)를 받아 이 기기에 기억한다
async function ensureWriter() {
  if (isWriter(share.writer) && share.writer.startsWith(`앱-${share.grade}-`)) return share.writer;
  const w = await rpc('hw_app_writer', { p_grade: share.grade });
  if (!isWriter(w)) throw new Error('bad_writer');
  share = { ...share, writer: w }; store.set(SHARE_KEY, share); renderShareChip();
  return w;
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !outbox.length || !share || !share.on) return;
  flushing = true;
  try {
    const w = await ensureWriter();
    while (outbox.length) { await rpc('hw_submit', { ...outbox[0], p_writer: w }); outbox.shift(); saveOutbox(); }
  }
  catch (e) { if (/bad_writer|too_large/.test(e.message)) { outbox.shift(); saveOutbox(); } }
  finally { flushing = false; }
}
addEventListener('online', flushOutbox);

// ---------- 자료로 써도 될지 묻기 ----------
let afterConsent = renderMap;
function openConsent(then = renderMap) {
  afterConsent = then;
  cancelBeat();
  for (const r of document.querySelectorAll('input[name="age"]')) r.checked = false;
  $('c-agree').checked = false;
  if (share && share.on) { // 이미 허락했으면 그 학년을 미리 골라 둔다
    document.querySelector('input[name="age"][value="over"]').checked = true;
    const [sc, g] = share.grade.split('-');
    $('c-school').value = sc; $('c-grade').value = g; $('c-agree').checked = true;
  }
  syncConsent();
  show('consent');
}
$('c-grade').innerHTML = [1, 2, 3].map((g) => `<option value="${g}">${g}학년</option>`).join('');
const gradeNow = () => `${$('c-school').value}-${$('c-grade').value}`;
const agreed = () => document.querySelector('input[name="age"]:checked')?.value === 'over' && $('c-agree').checked;
function syncConsent() {
  const age = document.querySelector('input[name="age"]:checked')?.value;
  $('c-under').hidden = age !== 'under';
  $('c-code').hidden = age !== 'over'; // 만 14세 미만은 동의 칸 자체가 나오지 않는다(보호자 동의가 필요)
}
document.querySelectorAll('input[name="age"]').forEach((r) => { r.onchange = syncConsent; });
$('c-yes').onclick = () => {
  const at = new Date().toISOString();
  if (agreed() && isGrade(gradeNow())) {
    const keep = share && share.on && share.grade === gradeNow() ? share.writer : null; // 학년이 같으면 받은 번호를 그대로
    share = { on: true, grade: gradeNow(), writer: keep, at };
  } else {
    share = { on: false, at };
    outbox = []; saveOutbox(); // 허락하지 않으면 아직 못 보낸 글씨도 보내지 않는다
  }
  store.set(SHARE_KEY, share);
  if (share.on) ensureWriter().catch(() => { /* 다음에 보낼 때 다시 받는다 */ });
  afterConsent();
};
function renderShareChip() {
  $('share-chip').innerHTML = share && share.on ? `자료로 보내는 중 · <b>${share.writer || share.grade}</b> · 바꾸기` : '내 글씨 자료로 쓰기 · 꺼짐 · 바꾸기';
}
$('share-chip').onclick = () => openConsent(renderMap);

// ---------- 랜딩 ----------
function enterGarden() {
  store.set(VISITED_KEY, true);
  if (place) renderMap(); else startPlace(); // 처음이면 실력 보기부터
}
const startPlace = () => (share === null ? openConsent(() => showIntro(runPlace)) : showIntro(runPlace));
// 실력 보기 전 안내 슬라이드: 다음/앞 단추, 점, 옆으로 밀기로 넘기고, 마지막 장이나 '건너뛰기'에서 시작한다
let introAt = 0, introGo = null;
// 병아리 목소리(일레븐랩스로 미리 만든 파일, public/audio): 장을 넘기면 그 장을 읽는다
const introVoice = new Audio();
const introSlides = () => [...document.querySelectorAll('.intro-slide')];
function showIntro(go) {
  introGo = go;
  $('intro-dots').innerHTML = introSlides().map(() => '<li></li>').join('');
  introTo(0);
  show('intro');
}
function introTo(i) {
  const n = introSlides().length;
  introAt = Math.max(0, Math.min(n - 1, i));
  $('intro-track').style.transform = `translateX(${-introAt * 100}%)`;
  introSlides().forEach((el, k) => { el.classList.toggle('on', k === introAt); el.setAttribute('aria-hidden', k !== introAt); });
  [...$('intro-dots').children].forEach((d, k) => d.classList.toggle('on', k === introAt));
  $('intro-prev').disabled = introAt === 0;
  $('intro-next-txt').textContent = introAt === n - 1 ? '시작해 볼까요?' : '다음';
  sfx.tick(introAt / (n - 1));
  introVoice.pause();
  introVoice.src = `public/audio/intro-${introAt + 1}.mp3`;
  introVoice.play().catch(() => {}); // 첫 화면처럼 아직 누른 적이 없으면 브라우저가 막을 수 있다
}
const introDone = () => { introVoice.pause(); const g = introGo; introGo = null; if (g) g(); };
$('intro-next').onclick = () => (introAt === introSlides().length - 1 ? introDone() : introTo(introAt + 1));
$('intro-prev').onclick = () => introTo(introAt - 1);
$('intro-skip').onclick = introDone;
$('intro-dots').onclick = (e) => { const li = e.target.closest('li'); if (li) introTo([...$('intro-dots').children].indexOf(li)); };
{ let x0 = null;
  $('intro-track').addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  $('intro-track').addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) introTo(introAt + (dx < 0 ? 1 : -1)); }); }
$('place-btn').onclick = startPlace;
$('landing-start').onclick = enterGarden;
$('landing-start-2').onclick = enterGarden;
// 처음이면 '시작하기', 실력을 본 적 있으면 '이어서 하기'
function showLanding() { $('landing-start-txt').textContent = place ? '이어서 하기' : '시작하기'; show('landing'); }
$('intro-btn').onclick = () => { cancelBeat(); showLanding(); };
$('report-btn').onclick = () => { cancelBeat(); renderReport(); show('report'); };
$('report-back').onclick = renderMap;
// 꽃 상점(준비 중): 지도 단추와 꽃 동전 칸에서 연다
const openShop = () => { cancelBeat(); $('shop-coins').textContent = flowerCount(); show('shop'); };
$('shop-btn').onclick = openShop;
$('coin-btn').onclick = openShop;
$('shop-back').onclick = renderMap;
$('report-print').onclick = () => window.print();
$('teacher-btn').onclick = () => {
  const p = $('teacher-panel'), open = p.hidden;
  p.hidden = !open;
  $('teacher-btn').setAttribute('aria-expanded', open);
  $('teacher-btn').textContent = open ? '선생님 메뉴 ▴' : '선생님 메뉴 ▾';
};

// 엔진 버전을 작게 보여 준다
fetch(`${ENGINE}/version.json`, { cache: 'no-store' })
  .then((r) => r.json())
  .then((v) => { engineVersion = String(v.engine); $('engine-ver').textContent = `쓰기 엔진 ${v.engine}`; flushOutbox(); })
  .catch(() => { $('engine-ver').textContent = '쓰기 엔진 버전을 못 읽었어요'; });

// 처음 온 사람은 랜딩부터, 다녀간 사람은 정원 지도로
if (!store.get(VISITED_KEY, false)) showLanding();
else renderMap();



// ---------- 전체화면: 앱을 연 뒤 첫 터치(또는 키)에 한 번 켠다. 끄면 다시 강요하지 않고, 모서리 단추로 켜고 끈다 ----------
{
  const el = document.documentElement, fsBtn = $('fs-btn');
  const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const enter = () => { const r = el.requestFullscreen || el.webkitRequestFullscreen; if (r && !fsOn()) Promise.resolve(r.call(el, { navigationUI: 'hide' })).catch(() => {}); };
  const exit = () => { const x = document.exitFullscreen || document.webkitExitFullscreen; if (x && fsOn()) Promise.resolve(x.call(document)).catch(() => {}); };
  if (el.requestFullscreen || el.webkitRequestFullscreen) { // 아이폰 사파리처럼 지원하지 않으면 단추도 숨긴다
    fsBtn.hidden = false;
    const sync = () => { const on = fsOn(); fsBtn.classList.toggle('on', on); fsBtn.setAttribute('aria-label', on ? '전체화면 끄기' : '전체화면으로 보기'); };
    document.addEventListener('fullscreenchange', sync); document.addEventListener('webkitfullscreenchange', sync);
    fsBtn.onclick = (e) => { e.stopPropagation(); fsOn() ? exit() : enter(); };
    const first = (e) => { if (e.target.closest && e.target.closest('#fs-btn')) return; enter(); off(); };
    const off = () => { removeEventListener('pointerup', first, true); removeEventListener('keydown', first, true); };
    addEventListener('pointerup', first, true); addEventListener('keydown', first, true);
  }
}
