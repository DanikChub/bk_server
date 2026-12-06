"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { useApi } from "@/views/backend/ui/live-staff";
import { PortalLink } from "@/shared/lib/client-design";
import { storyImageUrl } from "../model/story-image-url";

type Story = { Id: string; Name: string; CoverImageUrl: string };
type Slide = { Id: string; ImageUrl: string; OrderIndex: number };
type SlidePage = { items: Slide[]; totalCount: number };
type Fallback = { src: string; alt: string; href: string; variant: "social" | "service" };

function StoryGroup({ group, fallback }: { group: string; fallback: Fallback }) {
  const { data } = useApi<Story[]>(`stories/client/group/${encodeURIComponent(group)}`, "nest");
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<{ story: Story; index: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [autoPlayDelay] = useState(() => {
    const variance = Math.random() * (group === "News" ? 8000 : 7000);
    return Math.ceil(((group === "News" ? 3000 : 2000) + variance) / 1000) * 1000;
  });
  const slides = useApi<SlidePage>(`stories/${selected?.story.Id ?? ""}/slides?skip=0&take=1000`, "nest", Boolean(selected));
  const stories = data ?? [];
  const currentIndex = stories.length ? activeIndex % stories.length : 0;
  const story = stories[currentIndex];
  const current = selected && stories.find(item => item.Id === selected.story.Id);
  const slide = selected && slides.data?.items[selected.index];

  useEffect(() => {
    if (paused || stories.length < 2) return;
    const timer = window.setTimeout(() => setActiveIndex(index => (index + 1) % stories.length), autoPlayDelay);
    return () => window.clearTimeout(timer);
  }, [activeIndex, autoPlayDelay, paused, stories.length]);

  const fallbackBanner = <PortalLink href={fallback.href} className={`portal-banner portal-banner--${fallback.variant}`}><img src={fallback.src} alt={fallback.alt} /></PortalLink>;
  if (!story) return <>{fallbackBanner}{current && selected && <StoryViewer story={current} selected={selected} slides={slides.data} slidesError={Boolean(slides.error)} slide={slide} onClose={() => setSelected(null)} onIndex={index => setSelected({ story: current, index })} />}</>;

  return <>
    <section className="portal-story-carousel" aria-label={group === "News" ? "Истории новостей" : "Полезные истории"} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}>
      <button className={`portal-banner portal-banner--${fallback.variant} portal-story-hero`} onClick={() => setSelected({ story, index: 0 })} aria-label={`Открыть историю: ${story.Name}`}>
        <img src={storyImageUrl(story.CoverImageUrl)} alt={story.Name} />
      </button>
      {stories.length > 1 && <>
        <button className="portal-story-arrow portal-story-arrow--previous" aria-label="Предыдущая история" onClick={() => setActiveIndex(index => (index - 1 + stories.length) % stories.length)}>‹</button>
        <button className="portal-story-arrow portal-story-arrow--next" aria-label="Следующая история" onClick={() => setActiveIndex(index => (index + 1) % stories.length)}>›</button>
        <div className="portal-story-dots" aria-label="Выбор истории">{stories.map((item, index) => <button key={item.Id} className={index === currentIndex ? "is-active" : ""} aria-label={`История ${index + 1}: ${item.Name}`} aria-current={index === currentIndex ? "true" : undefined} onClick={() => setActiveIndex(index)} />)}</div>
      </>}
    </section>
    {current && selected && <StoryViewer story={current} selected={selected} slides={slides.data} slidesError={Boolean(slides.error)} slide={slide} onClose={() => setSelected(null)} onIndex={index => setSelected({ story: current, index })} />}
  </>;
}

function StoryViewer({ story, selected, slides, slidesError, slide, onClose, onIndex }: {
  story: Story;
  selected: { story: Story; index: number };
  slides?: SlidePage | null;
  slidesError: boolean;
  slide: Slide | null | undefined;
  onClose: () => void;
  onIndex: (index: number) => void;
}) {
  const items = slides?.items ?? [];
  useEffect(() => {
    if (!items.length) return;
    const timer = window.setTimeout(() => {
      if (selected.index + 1 < items.length) onIndex(selected.index + 1);
      else onClose();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [items.length, onClose, onIndex, selected.index]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" && selected.index > 0) onIndex(selected.index - 1);
      if (event.key === "ArrowRight" && selected.index + 1 < items.length) onIndex(selected.index + 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items.length, onClose, onIndex, selected.index]);

  return <div className="portal-story-viewer" role="dialog" aria-modal="true" aria-label={story.Name} onClick={onClose}>
    <section onClick={event => event.stopPropagation()}>
      <button className="portal-story-close" aria-label="Закрыть" onClick={onClose}>×</button>
      <h3>{story.Name}</h3>
      {slidesError ? <p role="status">Слайды временно недоступны.</p> : <img src={storyImageUrl(slide?.ImageUrl ?? story.CoverImageUrl)} alt={items.length ? `${story.Name}, слайд ${selected.index + 1}` : story.Name} />}
      {items.length > 0 && <div className="portal-story-progress" aria-label={`Слайд ${selected.index + 1} из ${items.length}`}>
        {items.map((item, index) => <span key={item.Id} className={index < selected.index ? "is-complete" : index === selected.index ? "is-current" : ""} />)}
      </div>}
      <button className="portal-story-step portal-story-step--previous" aria-label="Предыдущий слайд" disabled={!items.length || selected.index === 0} onClick={() => onIndex(selected.index - 1)} />
      <button className="portal-story-step portal-story-step--next" aria-label="Следующий слайд" disabled={!items.length || selected.index + 1 >= items.length} onClick={() => onIndex(selected.index + 1)} />
      <div>
        <button disabled={!items.length || selected.index === 0} onClick={() => onIndex(selected.index - 1)}>Назад</button>
        <span>{items.length ? `${selected.index + 1} / ${items.length}` : "Обложка"}</span>
        <button disabled={!items.length || selected.index + 1 >= items.length} onClick={() => onIndex(selected.index + 1)}>Далее</button>
      </div>
    </section>
  </div>;
}

export function NewsStories() {
  return <StoryGroup group="News" fallback={{ src: "/design/client/4f6f2.png", alt: "ИПС Консалтинг — мы в социальных сетях", href: "/client/library", variant: "social" }} />;
}

export function ServiceStories() {
  return <StoryGroup group="Services" fallback={{ src: "/design/client/026b7.png", alt: "Помощь специалистов ИПС Консалтинг", href: "/client/question", variant: "service" }} />;
}
