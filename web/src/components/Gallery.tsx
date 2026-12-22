import { AudioLines, Play, Shuffle } from 'lucide-react';
import { useMemo, useRef, type ReactElement } from 'react';

import { GALLERY_COMPUTER, madeIn, type ExampleMedia, type GalleryExample } from '../gallery';
import { modelTitle } from '../model-guide';
import type { CatalogEntry } from '../types';
import { ModalDialog } from './ModalDialog';
import { StepModelRow, stepModel, type ModelChoice } from './StepModels';

function SoundArt(): ReactElement {
  return <span className="example-sound"><AudioLines size={34} /></span>;
}

/** A clip plays while it is pointed at or focused, so the page stays still otherwise. */
function Thumbnail({ media }: { media: ExampleMedia[] }): ReactElement {
  const picture = media.find((item) => item.type !== 'audio');
  const voice = media.some((item) => item.type === 'audio');
  return <span className="example-thumb">
    {picture?.type === 'video' ? <video src={picture.src} poster={picture.poster} muted loop playsInline preload="none" /> : null}
    {picture?.type === 'image' ? <img src={picture.src} alt="" loading="lazy" /> : null}
    {picture ? null : <SoundArt />}
    {picture?.type === 'video' || voice ? <span className="example-badge">{voice ? <AudioLines size={12} /> : <Play size={12} />}</span> : null}
  </span>;
}

function ExampleCard({ example, onOpen }: { example: GalleryExample; onOpen: () => void }): ReactElement {
  const card = useRef<HTMLButtonElement>(null);
  const clip = () => card.current?.querySelector('video');
  // A browser may refuse to start a clip; the still picture is enough then.
  const play = () => { void clip()?.play().catch(() => undefined); };
  const pause = () => { clip()?.pause(); };
  return <button ref={card} className="example-card" onClick={onOpen} onPointerEnter={play} onPointerLeave={pause} onFocus={play} onBlur={pause}>
    <Thumbnail media={example.media} />
    <span className="example-label"><strong>{example.title}</strong><small>{example.makes}</small></span>
  </button>;
}

export function ExampleGallery({ examples, onOpen }: { examples: GalleryExample[]; onOpen: (example: GalleryExample) => void }): ReactElement | null {
  if (!examples.length) return null;
  return <section className="example-gallery" aria-label="Examples">
    <h3>Or remix one of these</h3>
    <div>{examples.map((example) => <ExampleCard key={example.id} example={example} onOpen={() => onOpen(example)} />)}</div>
  </section>;
}

function Result({ media, title }: { media: ExampleMedia; title: string }): ReactElement {
  if (media.type === 'image') return <img src={media.src} alt={`${title}, finished`} />;
  if (media.type === 'video') return <video src={media.src} poster={media.poster} aria-label={`${title}, the finished video`} controls autoPlay muted loop playsInline />;
  return <audio src={media.src} aria-label={`${title}, the finished audio`} controls />;
}

// The settings a person would write, in reading order.
const WORDS = ['prompt', 'text', 'voice'];

interface ExampleDialogProps extends ModelChoice {
  example: GalleryExample;
  catalog: CatalogEntry[];
  onRemix: () => void;
  onClose: () => void;
}

/** One example up close: the result, the words behind it, and what it needs here. */
export function ExampleDialog({ example, catalog, guide, installed, preferences, onPreferModel, onRemix, onClose }: ExampleDialogProps): ReactElement {
  const steps = useMemo(() => example.steps.map((step) => ({ step, entry: catalog.find((entry) => entry.kind === step.kind) })), [catalog, example]);
  const models = steps.flatMap(({ entry }) => (entry && stepModel(entry, { guide, installed, preferences })) || []);
  const madeWith = example.made.models.map((id) => modelTitle(guide, id)).join(' and ');
  return <ModalDialog title={example.title} closeLabel="Close example" className="example-dialog" onClose={onClose}>
    <div className="example-detail">
      <div className="example-results">
        {example.media.every((media) => media.type === 'audio') ? <SoundArt /> : null}
        {example.media.map((media) => <Result key={media.src} media={media} title={example.title} />)}
      </div>
      <div className="example-about">
        <dl>{steps.map(({ step, entry }) => <div key={step.name}>
          <dt>{entry?.title ?? step.kind}</dt>
          {WORDS.map((name) => (typeof step.settings[name] === 'string' ? <dd key={name} className={name}>{step.settings[name]}</dd> : null))}
        </div>)}</dl>
        <p className="example-made">Made in {madeIn(example.made.seconds)} on {GALLERY_COMPUTER}, with {madeWith}.</p>
        {models.length ? <div className="example-models"><h4>Your models</h4>
          {models.map((step) => <StepModelRow key={step.entry.kind} step={step} labelled guide={guide} onPreferModel={onPreferModel} />)}
        </div> : null}
        <button className="command-button primary" onClick={onRemix}><Shuffle size={14} /> Remix</button>
      </div>
    </div>
  </ModalDialog>;
}
