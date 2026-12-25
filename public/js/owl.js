// Si Owi, pelatih yang bereaksi ke label langkah dan "berbicara" huruf demi huruf.
import { speak } from './sfx.js';
import { calm } from './fx.js';
import { esc } from './util.js';
import { linkSan } from './board.js';
const MOOD = { brilliant: 'wow', great: 'wow', best: 'happy', excellent: 'happy', good: 'happy', book: 'calm', forced: 'calm', inaccuracy: 'hmm', mistake: 'worry', miss: 'worry', blunder: 'shock', think: 'think' };
const SVG = `<svg viewBox="0 0 120 124" aria-hidden="true"><g class="owl"><path class="ear" d="M26 40 20 10l26 16zM94 40l6-30-26 16z"/><path class="torso" d="M60 18c-28 0-42 20-42 48 0 32 18 50 42 50s42-18 42-50c0-28-14-48-42-48z"/><path class="wing l" d="M20 64c-10 12-8 32 6 40 2-14 1-28-6-40z"/><path class="wing r" d="M100 64c10 12 8 32-6 40-2-14-1-28 6-40z"/><path class="belly" d="M60 74c-16 0-25 9-25 21 0 11 11 18 25 18s25-7 25-18c0-12-9-21-25-21z"/><path class="chev" d="M48 90l6 5 6-5 6 5 6-5M52 101l4 4 4-4 4 4 4-4"/><circle class="eye" cx="42" cy="54" r="18"/><circle class="eye" cx="78" cy="54" r="18"/><g class="pupils"><circle cx="44" cy="55" r="8"/><circle cx="76" cy="55" r="8"/><circle class="gl" cx="47" cy="51" r="2.800"/><circle class="gl" cx="79" cy="51" r="2.800"/></g><path class="brow bl" d="M28 36l22 4"/><path class="brow br" d="M92 36l-22 4"/><g class="beak"><path class="low" d="M53 69h14l-7 11z"/><path class="up" d="M51 66q9-7 18 0l-9 9z"/></g></g></svg>`;
export function makeOwl(host) {
  host.classList.add('coach');
  host.innerHTML = `<button class="owlbox" aria-label="Lewati animasi teks">${SVG}</button><div class="bubble"><div class="head"></div><p class="say" aria-live="polite"></p><p class="lesson"></p><div class="extra"></div></div>`;
  const box = host.querySelector('.owlbox'), say = host.querySelector('.say'), lesson = host.querySelector('.lesson'), head = host.querySelector('.head'), extra = host.querySelector('.extra');
  let run = 0, full = '', sans = null;
  const finish = () => { run++; say.innerHTML = linkSan(esc(full), sans); box.classList.remove('talk'); lesson.classList.toggle('on', !!lesson.textContent); };
  box.onclick = () => { finish(); box.classList.remove('hop'); void box.offsetWidth; box.classList.add('hop'); };
  say.onclick = (e) => { if (!e.target.closest('.san')) finish(); };
  return {
    extra,
    async say({ title = '', text, tip = '', mood = 'calm', by, map = null }) {
      const id = ++run; full = text; sans = map;
      box.dataset.mood = MOOD[mood] ?? mood;
      box.classList.remove('hop'); void box.offsetWidth; box.classList.add('hop');
      head.innerHTML = title + (by ? `<span class="by ${by}">${by === 'claude' ? 'Claude' : 'Stockfish'}</span>` : '');
      extra.innerHTML = ''; lesson.textContent = tip; lesson.classList.remove('on');
      speak(text + (tip ? '. ' + tip : ''));
      if (calm.matches) return finish();
      say.textContent = ''; box.classList.add('talk');
      for (let i = 0; i < text.length; i += 2) {
        say.textContent = text.slice(0, i + 2);
        await new Promise((r) => setTimeout(r, /[.!?]/.test(text[i]) ? 90 : 15));
        if (id !== run) return;
      }
      finish();
    },
  };
}
