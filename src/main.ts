import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/500.css';
import './style.css';
import { Game } from './game/game';

const game = new Game(document.getElementById('view') as HTMLCanvasElement);
// `?manual` stops the loop so that a test can step the game itself.
if (new URLSearchParams(location.search).has('manual')) Object.assign(window, { game, ready: true });
else {
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const ms = now - last;
    last = now;
    game.frame(ms / 1000);
    if (document.hasFocus()) game.adapt(ms);
  };
  requestAnimationFrame(loop);
}
