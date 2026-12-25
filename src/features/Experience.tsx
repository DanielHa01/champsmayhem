import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { ExperienceContext } from './settings.ts';
import { RoleIcon } from '../components/Players.tsx';
import { SLOTS } from '../engine/types.ts';
export function SpeedControl() {
  const { settings, update } = useContext(ExperienceContext);
  return <div className="speed-control" role="group" aria-label="Simulation speed"><span>Speed</span><div className="speed-buttons">{([
    ['normal', '×1', 'Normal'],
    ['fast', '×2', 'Fast'],
    ['veryFast', '×4', 'Very fast'],
    ['instant', 'Instant', 'Instant'],
  ] as const).map(([speed, label, name]) => <button key={speed} type="button" className="outline speed-button" aria-label={`${name} speed`} aria-pressed={settings.speed === speed} title={name} onClick={() => update({ speed })}>{label}</button>)}</div></div>;
}
export function SettingsPanel({ onTutorial, onFeedback }: { onTutorial: () => void; onFeedback: () => void }) {
  const { settings, update } = useContext(ExperienceContext);
  return <section className="feature-page settings-page"><header className="feature-heading"><p className="eyebrow">Your experience</p><h1>Settings</h1></header><div className="settings-controls"><SpeedControl /><label className="toggle-label"><input type="checkbox" checked={settings.sound} onChange={event => update({ sound: event.target.checked })} />Sound effects</label><label>Sound volume <span aria-hidden="true">{Math.round(settings.volume * 100)}%</span><input aria-label="Sound volume" type="range" min="0" max="1" step=".05" value={settings.volume} onChange={event => update({ volume: Number(event.target.value) })} /></label></div><div className="settings-links"><button className="outline" onClick={onTutorial}>How to Play / replay tutorial</button><button className="outline" onClick={onFeedback}>Feedback</button></div></section>;
}
const steps = [
  { name: 'Build your roster', text: 'Choose players from historical VALORANT Champions teams.', target: '.draft-choices' },
  { name: 'Complete all five roles', text: 'Lock one player per role. A filled role is available only through an open, eligible Flex slot.', target: '.draft-roster' },
  { name: 'Use rerolls wisely', text: 'Three shared rerolls replace the offered teams. Locked players stay.', target: '.reroll-control' },
  { name: 'Win Champions', text: 'Win two group series, then the quarterfinal, semifinal and final.', target: '.tutorial-path' },
];
export function Tutorial({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const curtainRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const initialScroll = window.scrollY;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus({ preventScroll: true });
      window.scrollTo({ top: initialScroll, behavior: 'instant' });
    };
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const target = document.querySelector<HTMLElement>(steps[step].target);
    dialog.querySelector('h2')?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    if (!target || dialog.contains(target)) return;
    target.classList.add('tutorial-target');

    const position = () => {
      const space = dialog.getBoundingClientRect().top - 32;
      const rect = target.getBoundingClientRect();
      const top = Math.max(16, (space - rect.height) / 2);
      window.scrollBy({ top: rect.top - top, behavior: 'instant' });
      const bounds = target.getBoundingClientRect();
      const curtain = curtainRef.current!;
      curtain.style.top = bounds.top + 'px';
      curtain.style.left = bounds.left + 'px';
      curtain.style.width = bounds.width + 'px';
      curtain.style.height = Math.max(0, Math.min(bounds.height, space + 16 - bounds.top)) + 'px';
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(target);
    observer.observe(dialog);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      target.classList.remove('tutorial-target');
    };
  }, [step]);
  return <>{step !== 3 && <div ref={curtainRef} className="tutorial-curtain" aria-hidden="true" />}<dialog ref={ref} className="tutorial-dialog" onCancel={event => { event.preventDefault(); onDone(); }} aria-labelledby="tutorial-title"><p className="eyebrow">How to play · {step + 1}/4</p><h2 id="tutorial-title" tabIndex={-1}>{steps[step].name}</h2>{step === 1 && <div className="tutorial-roles">{SLOTS.map(slot => <span key={slot}><RoleIcon slot={slot} />{slot}</span>)}</div>}{step === 3 && <div className="tutorial-path">Groups → QF → SF → Final</div>}<p>{steps[step].text}</p><div className="tutorial-actions"><button className="text-button" onClick={onDone}>Skip tutorial</button><button className="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button><button className="primary" onClick={() => step === 3 ? onDone() : setStep(step + 1)}>{step === 3 ? 'Done' : 'Next'}</button></div></dialog></>;
}
