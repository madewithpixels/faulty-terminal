// The friendly side of the panel: the "play" and "dev diary" tabs. The full
// tuning controls ("every dial") live in faulty-terminal.js.
import { DIARY } from './diary.js';

// Settings the play tab is allowed to touch. "put it back" restores these.
// Flicker, glitch and the rolling bars are left out on purpose: a visitor
// shouldn't be able to turn the page into a strobe from here.
const PLAY_KEYS = ['gradeHue', 'gradeSat', 'brightness', 'cellPx', 'curvature', 'timeScale'];

// Each mood is applied on top of the page's own settings (base).
const MOODS = [
  { id: 'built',  label: 'as I built it', set: () => ({}) },
  { id: 'mono',   label: 'monochrome',    set: () => ({ gradeSat: 0 }) },
  { id: 'violet', label: 'ultraviolet',   set: () => ({ gradeHue: 80 }) },
  { id: 'ember',  label: 'ember',         set: () => ({ gradeHue: 170 }) },
  { id: 'chunky', label: 'chunky',        set: b => ({ cellPx: Math.round(b.size * 1.8) }) },
  { id: 'fine',   label: 'fine print',    set: b => ({ cellPx: Math.max(8, Math.round(b.size * 0.6)) }) },
];

export const VISITOR_CSS = `
#ft-debug .ft-pane{flex:1;min-height:0;overflow-y:auto;padding:12px 14px;font-size:12px;line-height:1.6;color:#b8c8cc;}
#ft-debug [hidden]{display:none!important;}
#ft-workshop{flex:1;min-height:0;display:flex;flex-direction:column;}
#ft-tabs{display:flex;border-bottom:1px solid #1a2a30;flex-shrink:0;}
#ft-tabs button{flex:1;margin:0;padding:7px 4px;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;
color:#7b9097;font:11px monospace;letter-spacing:.04em;text-transform:none;cursor:pointer;}
#ft-tabs button:hover{color:#fff;}
#ft-tabs button[aria-selected=true]{color:#3dc096;border-bottom-color:#3dc096;}
#ft-debug .ft-p{margin:0 0 10px;padding:0;color:inherit;font:inherit;}
#ft-debug .ft-btns{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px;}
#ft-debug .ft-btn{margin:0;padding:4px 10px;background:rgba(255,255,255,0.06);color:#cdd9dc;border:1px solid #2a3a40;
border-radius:4px;font:11px/1.5 monospace;text-transform:none;letter-spacing:0;cursor:pointer;}
#ft-debug .ft-btn:hover{background:rgba(255,255,255,0.14);color:#fff;}
#ft-debug .ft-btn[aria-pressed=true]{border-color:#3dc096;color:#3dc096;}
#ft-debug .ft-btn.ft-main{border-color:#3dc096;color:#3dc096;}
#ft-debug .ft-label{margin:0 0 6px;color:#3dc096;font-size:10px;letter-spacing:.1em;}
#ft-debug .ft-toy{display:grid;grid-template-columns:92px 1fr;align-items:center;gap:8px;margin:0 0 6px;color:#8fa4aa;}
#ft-debug .ft-toy input{width:100%;margin:0;padding:0;accent-color:#3dc096;cursor:pointer;}
#ft-debug .ft-note{color:#7b9097;font-size:11px;}
#ft-debug .ft-entry{margin:0 0 14px;padding:0 0 0 12px;border-left:2px solid #1f3a40;}
#ft-debug .ft-entry:first-of-type{border-left-color:#3dc096;}
#ft-debug .ft-date{color:#7b9097;font-size:10px;letter-spacing:.06em;}
#ft-debug .ft-title{color:#fff;font-weight:bold;margin:0 0 2px;}
#ft-debug .ft-entry .ft-p{margin:0 0 4px;}
#ft-debug .ft-warn{padding:6px 12px;color:#F28745;font-size:10.5px;line-height:1.45;border-bottom:1px solid #1a2a30;flex-shrink:0;}
`;

function el(tag, cls, text){
  const n = document.createElement(tag);
  if(cls) n.className = cls;
  if(text != null) n.textContent = text;
  if(tag === 'button') n.type = 'button';
  return n;
}

// Build the two visitor tabs. Everything here drives every terminal on the
// page together, and nothing is saved: a reload puts it all back.
export function buildVisitorViews(instances, play, diary){
  const live = instances.filter(i => !i.static);
  const first = live[0];
  const still = first && first.reducedMotion;
  const canRipple = live.some(i => i.hasRipple);
  const heart = live.find(i => i.liftTimeline || i.logoTimeline);
  const canHeart = !!heart && !heart.reducedMotion;
  const ripple = () => live.forEach(i => i.hasRipple && i.retrigger());
  const replayHeart = () => (heart.liftTimeline || heart.logoTimeline).play();

  // How each terminal was before anyone played with it.
  let bases = null;
  const touched = new Set();
  function base(){
    if(!bases) bases = live.map(i => {
      const b = {};
      PLAY_KEYS.forEach(k => { b[k] = i.getParam(k); });
      // cellSize is 0 when the columns come from scale; work out the pitch then
      b.size = i.cellSize || i.ctn.offsetWidth / ((i.opts.gridMul || [2])[0] * i.opts.scale * 15) || 20;
      return b;
    });
    return bases;
  }
  function setPlay(n, key, v){ touched.add(key); live[n].setParam(key, v); }

  const toys = [];
  function sync(){
    toys.forEach(t => { t.input.value = t.read(base()[0]); });
  }
  const moodButtons = {};
  function pressMood(id){
    Object.keys(moodButtons).forEach(k => moodButtons[k].setAttribute('aria-pressed', String(k === id)));
  }
  function restore(){
    base().forEach((b, n) => touched.forEach(k => live[n].setParam(k, b[k])));
    touched.clear();
  }
  function mood(id){
    const m = MOODS.find(x => x.id === id);
    if(!m || !first) return;
    restore();
    base().forEach((b, n) => {
      const set = m.set(b);
      Object.keys(set).forEach(k => setPlay(n, k, set[k]));
    });
    pressMood(id); sync();
  }

  // ---- play ----
  play.appendChild(el('p', 'ft-p', "Hi, I'm Michael. You've found the controls for the background behind this page."));
  if(!first){
    play.appendChild(el('p', 'ft-p', "Your browser can't draw it with a graphics chip, so it's sitting still and there's nothing to fiddle with here. The dev diary still works."));
  } else {
    play.appendChild(el('p', 'ft-p', 'Have a play. It only changes what you see, and a reload puts it all back.'));
    const actions = el('div', 'ft-btns');
    if(canRipple){ const b = el('button', 'ft-btn ft-main', 'send a ripple'); b.addEventListener('click', ripple); actions.appendChild(b); }
    if(canHeart){ const b = el('button', 'ft-btn ft-main', 'rebuild the heart'); b.addEventListener('click', replayHeart); actions.appendChild(b); }
    if(actions.childNodes.length) play.appendChild(actions);

    play.appendChild(el('div', 'ft-label', 'MOODS'));
    const moods = el('div', 'ft-btns');
    MOODS.forEach(m => {
      const b = el('button', 'ft-btn', m.label);
      b.setAttribute('aria-pressed', String(m.id === 'built'));
      b.addEventListener('click', () => mood(m.id));
      moodButtons[m.id] = b; moods.appendChild(b);
    });
    play.appendChild(moods);

    play.appendChild(el('div', 'ft-label', 'OR MAKE YOUR OWN'));
    // label, min, max, step, read(base) -> slider value, write(value, base) -> setting, key
    const defs = [
      ['colour', -180, 180, 1, () => first.getParam('gradeHue'), v => v, 'gradeHue'],
      ['glow', 0.4, 2.5, 0.05, b => b.brightness ? first.getParam('brightness') / b.brightness : 1,
        (v, b) => +(b.brightness * v).toFixed(3), 'brightness'],
      ['glyph size', 0.5, 2.2, 0.05, () => (first.getParam('cellPx') === base()[0].cellPx ? 1 : first.cellSize / base()[0].size),
        (v, b) => Math.max(8, Math.round(b.size * v)), 'cellPx'],
      ['screen curve', 0, 0.45, 0.01, () => first.getParam('curvature'), v => v, 'curvature'],
    ];
    if(!still) defs.push(['speed', 0, 2, 0.05, b => b.timeScale ? first.getParam('timeScale') / b.timeScale : 1,
      (v, b) => +(b.timeScale * v).toFixed(3), 'timeScale']);
    defs.forEach(([label, min, max, step, read, write, key]) => {
      const row = el('label', 'ft-toy');
      const input = el('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step;
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        base().forEach((b, n) => setPlay(n, key, write(v, b)));
        pressMood(null);
      });
      row.appendChild(el('span', null, label)); row.appendChild(input);
      play.appendChild(row);
      toys.push({ input, read });
    });
    if(still) play.appendChild(el('p', 'ft-p ft-note', "You've asked for reduced motion, so the field holds still."));
    const back = el('div', 'ft-btns');
    back.style.marginTop = '10px';
    const reset = el('button', 'ft-btn', 'put it back');
    reset.addEventListener('click', () => mood('built'));
    back.appendChild(reset);
    play.appendChild(back);
  }
  play.appendChild(el('p', 'ft-p ft-note', 'Press ` or × to close.'));

  // ---- dev diary ----
  diary.appendChild(el('p', 'ft-p ft-note', 'Notes from building this background, newest first.'));
  DIARY.forEach(d => {
    const entry = el('div', 'ft-entry');
    entry.appendChild(el('div', 'ft-date', d.date));
    entry.appendChild(el('div', 'ft-title', d.title));
    entry.appendChild(el('p', 'ft-p', d.text));
    let label = null, act = null;
    if(d.try === 'ripple' && canRipple){ label = 'try it: send a ripple'; act = ripple; }
    else if(d.try === 'heart' && canHeart){ label = 'try it: rebuild the heart'; act = replayHeart; }
    else if(first && MOODS.some(m => m.id === d.try)){ label = 'try it'; act = () => mood(d.try); }
    if(label){ const b = el('button', 'ft-btn', label); b.addEventListener('click', act); entry.appendChild(b); }
    diary.appendChild(entry);
  });

  // call when the play tab is shown, in case the dials were changed meanwhile
  return { refresh(){ if(first) sync(); } };
}
