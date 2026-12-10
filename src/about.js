// The panel's front tab: what the "every dial" tab does. Visitors see this
// first, so keep it plain.
const GROUPS = [
  ['heart', 'On pages where the heart builds itself, a timeline for that. Drag the lanes to change the timing.'],
  ['ripple', 'The ring that sweeps across: its speed, shape, colour and the quieter aftershock that follows.'],
  ['pulse', 'The jolt the field takes as the ripple lands.'],
  ['mwp and brand', 'The letters that scramble through the field, and how the brand colours move through it.'],
  ['field', 'The terminal itself: glyphs, scanlines, glitches and the curve of the glass.'],
  ['grade', 'Re-tints the finished picture, background and glyphs separately.'],
  ['text mask', 'On pages that cut a heading out of the field, how much fills around it.'],
];

export const ABOUT_CSS = `
#ft-debug .ft-pane{flex:1;min-height:0;overflow-y:auto;padding:12px 14px;font-size:12px;line-height:1.6;color:#b8c8cc;}
#ft-debug [hidden]{display:none!important;}
#ft-workshop{flex:1;min-height:0;display:flex;flex-direction:column;}
#ft-tabs{display:flex;border-bottom:1px solid #1a2a30;flex-shrink:0;}
#ft-tabs button{flex:1;margin:0;padding:7px 4px;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;
color:#7b9097;font:11px monospace;letter-spacing:.04em;text-transform:none;cursor:pointer;}
#ft-tabs button:hover{color:#fff;}
#ft-tabs button[aria-selected=true]{color:#3dc096;border-bottom-color:#3dc096;}
#ft-debug .ft-p{margin:0 0 10px;padding:0;color:inherit;font:inherit;}
#ft-debug .ft-group{margin:0 0 8px;}
#ft-debug .ft-name{color:#3dc096;font-size:10px;letter-spacing:.1em;text-transform:uppercase;}
#ft-debug .ft-note{color:#7b9097;font-size:11px;}
`;

export function buildAbout(pane){
  const add = (parent, tag, cls, text) => {
    const n = document.createElement(tag);
    if(cls) n.className = cls;
    if(text != null) n.textContent = text;
    parent.appendChild(n);
    return n;
  };
  add(pane, 'p', 'ft-p', "Hi, I'm Michael. You've found the controls for the background behind this page.");
  add(pane, 'p', 'ft-p', 'The "every dial" tab holds the real controls I tune it with. Hover over one to see what it does. In there you\'ll find:');
  GROUPS.forEach(([name, text]) => {
    const g = add(pane, 'div', 'ft-group');
    add(g, 'div', 'ft-name', name);
    add(g, 'div', null, text);
  });
  add(pane, 'p', 'ft-p', 'At the bottom you can replay the ripple or copy the current values.');
  add(pane, 'p', 'ft-p', 'It only changes what you see, and a reload puts it back unless you tick "keep tweaks on reload". Some controls can make the screen flash or flicker, so take care if that bothers you.');
  add(pane, 'p', 'ft-p ft-note', 'Press ` or × to close.');
}
