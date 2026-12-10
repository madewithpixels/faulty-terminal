// The dev diary shown in the panel. Newest first. Published on the live site, so
// only add things that happened, in words you're happy for a visitor to read.
//   date   shown as written
//   title  one line
//   text   a few sentences, plain text
//   try    optional button: 'ripple' | 'heart' | a mood id from visitor.js
//          (hidden where the page can't do it)
export const DIARY = [
  { date: '10 December 2026', title: 'Opening the door',
    text: "This panel used to be just my box of sliders. You're welcome to it now, so I've tidied up a bit and started writing things down." },
  { date: '10 December 2026', title: '404, spelled in glyphs',
    text: "The terminal can now cut a page's own text out of the field. It also holds still if you've asked your device for less motion, and I turned the rolling bars down to be on the safe side." },
  { date: '10 December 2026', title: 'One I threw away',
    text: "I tried a ripple that carried you from the contact form to the next page. Built it, didn't like it, took it all out again." },
  { date: '2 December 2026', title: 'Inside out',
    text: 'Added controls that turn the finished picture inside out and re-tint it, so a light theme can be the dark one flipped rather than a second set of colours.' },
  { date: '25 November 2026', title: 'Lifting off the glass',
    text: "The heart now forms from the terminal's own cells, then lifts off the screen a pixel at a time. Along the way I found the cells weren't square - on a phone they were over four times taller than wide.",
    try: 'heart' },
  { date: '30 October 2026', title: 'A heart out of the noise',
    text: 'The madewithpixels heart started resolving out of the field itself, with a little degauss wobble for old times\' sake.' },
  { date: '29 September 2026', title: 'Making peace with Lighthouse',
    text: 'Where there is no graphics chip to draw with, the terminal now stays out of the way. On my local test page the mobile score went from 58 to 100.' },
  { date: '20 August 2026', title: '"This is some text inside of a div block."',
    text: 'Webflow filled my empty settings with its placeholder sentence, the terminal took every word seriously, and the screen went black. It now ignores anything that makes no sense.' },
  { date: '13 August 2026', title: 'One script to run it',
    text: 'Moved the whole thing out of a pasted block of code and into a single file that any of my pages can load. Version 1.0.' },
  { date: '13 July 2026', title: 'Too easy to read',
    text: 'The hidden letters were giving the game away. They now spend most of their time scrambled and only glitch into focus for a moment.' },
  { date: '6 July 2026', title: 'A ripple, and the first sliders',
    text: 'Added the ripple, plus the first version of this panel so I could tune it live.',
    try: 'ripple' },
  { date: '18 June 2026', title: 'Three colours, three letters',
    text: 'A secret for you: the colours of the heart are letters. Raspberry is M, coral is W, teal is P. Watch the glyphs.' },
  { date: '17 June 2026', title: 'It starts with a good idea',
    text: "The effect began as David Haz's Faulty Terminal from React Bits. Everything since has been me poking at it." },
];
