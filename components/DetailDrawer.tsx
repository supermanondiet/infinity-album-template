
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Memory } from '../types';
import { useSite } from '../SiteContext';
import { plate, print } from '../device';

interface DetailDrawerProps {
  member: Memory | null;
  onClose: () => void;
}

/**
 * Archival Easing Curve: [0.19, 1, 0.22, 1]
 * A quintic-inspired profile providing a sharp, responsive launch and a 
 * vanishingly soft finish, characteristic of high-end cinematic interfaces.
 */
// Fix: Explicitly type LUXE_EASE as a tuple to satisfy Framer Motion's Easing requirement and resolve variant transition errors
const LUXE_EASE: [number, number, number, number] = [0.19, 1, 0.22, 1];

const heroImageVariant = {
  initial: { opacity: 0, scale: 0.94, filter: 'blur(30px)', y: 20 },
  animate: { 
    opacity: 1, 
    scale: 1, 
    filter: 'blur(0px)',
    y: 0,
    transition: { 
      duration: 1.8, 
      ease: LUXE_EASE, 
      delay: 0.3 
    } 
  },
  exit: {
    opacity: 0,
    scale: 1.05,
    filter: 'blur(40px)',
    y: -20,
    transition: { duration: 0.8, ease: LUXE_EASE, delay: 0.1 } 
  }
};

/**
 * Text Reveal Animation: 'Bloom' effect refined for maximum readability.
 * The blur clears out slightly before the opacity reaches 100% to ensure
 * the eye settles on a sharp image.
 */
const textReveal = {
  initial: { opacity: 0, y: 15, filter: 'blur(15px)' },
  animate: { 
    opacity: 1, 
    y: 0, 
    filter: 'blur(0px)',
    transition: { 
      duration: 1.6, 
      ease: LUXE_EASE,
    } 
  },
  exit: {
    opacity: 0,
    y: -10,
    filter: 'blur(20px)',
    transition: { duration: 0.6, ease: LUXE_EASE }
  }
};

/**
 * Stagger Container
 */
const staggerContainer = {
  animate: { 
    transition: { 
      staggerChildren: 0.2, 
      delayChildren: 0.8 
    } 
  },
  exit: {
    transition: { 
      staggerChildren: 0.05,
      staggerDirection: -1 
    }
  }
};

const imageFadeUp = {
  initial: { opacity: 0, y: 40, scale: 0.98 },
  whileInView: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: { duration: 1.6, ease: LUXE_EASE }
  },
  viewport: { once: true, margin: "-10%" },
  exit: { 
    opacity: 0, 
    scale: 0.96, 
    filter: 'blur(15px)',
    transition: { duration: 0.7, ease: LUXE_EASE }
  }
};

export const DetailDrawer: React.FC<DetailDrawerProps> = ({ member, onClose }) => {
  const site = useSite();

  // Keyed on the URL, like PhotoCard's, so replacing the photograph in the CMS
  // clears the failure rather than leaving the record permanently broken.
  const [failedHero, setFailedHero] = React.useState<string | null>(null);

  /*
    Record copy first, uploaded file second, "Plate Missing" last — the same
    ladder PhotoCard climbs, for the same reason. `print()` asks for the 1600px
    derivative; the build can legitimately have skipped one, and falling straight
    to the missing state would condemn a photograph that is sitting right there.
  */
  const wanted = member ? print(member.primaryImageUrl) : '';
  const uploaded = member?.primaryImageUrl ?? '';
  const heroSrc = failedHero === wanted && uploaded !== wanted ? uploaded : wanted;
  const heroFailed = !!member && failedHero === heroSrc;

  /**
   * The record takes the shape of the photograph in it.
   *
   * This frame was a fixed 16:9, and every photograph was centre-cropped into it
   * whatever shape it actually was. On a landscape that is invisible. On a
   * portrait it is brutal: a 3:4 photograph keeps 42% of itself, and the 58% it
   * loses is its top and bottom, which on a photograph of a person is generally
   * where the person is.
   *
   * The wall cannot do this — the lattice is built on fixed CARD_W and CARD_H,
   * and frames of varying size would change the spacing that keeps two copies of
   * the same print apart. Uniform frames are the composition there. Here nothing
   * structural depends on the ratio at all; it was one class.
   *
   * Measured from the *wall* copy rather than from the hero. Both derivatives are
   * resized by width alone, so they share the source's proportions exactly, and
   * the 600px one is what the wall has been painting for the last few seconds —
   * usually already decoded, and resolving long before the 1600px hero has
   * arrived. Asking the big one would mean holding the old shape until the new
   * photograph had fully downloaded, which is the moment the shape matters most.
   */
  const [heroAspect, setHeroAspect] = React.useState(16 / 9);

  React.useEffect(() => {
    // Not reset to the default first: the record fades out over more than a
    // second, and snapping the frame back to 16:9 on the way out is a visible
    // twitch on a photograph the viewer is still looking at.
    if (!member) return;

    let alive = true;
    const probe = new Image();
    probe.src = plate(member.primaryImageUrl);
    const read = () => {
      if (!alive || !probe.naturalWidth || !probe.naturalHeight) return;
      // Bounded at both ends. Wider than 16:9 is a letterbox with no room left
      // for the paper border to read as a print; taller than 2:3 is a column
      // that pushes the story below the fold on every screen.
      const raw = probe.naturalWidth / probe.naturalHeight;
      setHeroAspect(Math.min(16 / 9, Math.max(0.66, raw)));
    };
    if (probe.complete) read();
    else {
      probe.addEventListener('load', read);
      // A failed probe leaves whatever shape is current. The hero has its own
      // error handling and will say "Plate Missing" in a moment regardless.
      probe.addEventListener('error', () => {});
    }
    return () => { alive = false; };
  }, [member]);

  /**
   * A film is 16:9 because YouTube and Vimeo are, and a missing plate is a
   * placeholder rather than a photograph — neither has a shape of its own to
   * take, so both keep the frame the record has always had.
   */
  const frameAspect = member?.videoUrl || heroFailed ? 16 / 9 : heroAspect;

  /**
   * The record is a dialog, and now says so.
   *
   * It covers the whole screen and takes the album out of play beneath it, which
   * is the definition of a modal — but it was announced as nothing at all, left
   * focus behind on the wall, and could not be dismissed from the keyboard. A
   * visitor who opened a photograph without a mouse had no way back out.
   *
   * onClose comes down as a fresh closure on every render of App, so it is held
   * in a ref rather than depended on: in the dependency array it would tear this
   * effect down and re-run it constantly, stealing focus back to the top of the
   * record every time anything moved.
   */
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  const open = !!member;

  React.useEffect(() => {
    if (!open) return;

    const returnTo = document.activeElement as HTMLElement | null;
    surfaceRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // The canvas listens on the window too; this gesture is not for it.
      e.stopPropagation();
      closeRef.current();
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // Back to the frame that was opened, not to the top of the document.
      returnTo?.focus?.();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {member && (
        <motion.div
          ref={surfaceRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-title"
          // Focusable only programmatically: the record is opened by choosing a
          // photograph, so it should never be a tab stop of its own.
          tabIndex={-1}
          className="fixed inset-0 z-[1000] overflow-y-auto bg-transparent hide-scrollbar focus:outline-none"
          // The canvas root sets touch-action: none to claim every gesture for
          // itself. This is the scrolling element, and the browser stops its
          // touch-action walk here — so declaring vertical panning is what lets
          // a phone scroll the record at all.
          style={{ touchAction: 'pan-y' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ 
            opacity: 0,
            transition: { duration: 1.2, ease: LUXE_EASE, delay: 0.5 } 
          }}
        >
          {/* Cinematic Overlay - Background Wash */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.6, ease: LUXE_EASE }}
            // 98 is not on Tailwind's opacity scale (…90, 95, 100), so this wash has
            // never actually rendered — the CDN dropped it silently too. Arbitrary
            // opacity spells the intended value out.
            className="fixed inset-0 bg-[#F9F6F1]/[0.98] backdrop-blur-3xl z-0"
          />
          
          {/* Subtle Paper Texture */}
          <div className="fixed inset-0 bg-[url('/textures/natural-paper.png')] opacity-[0.2] mix-blend-multiply pointer-events-none z-10" />

          {/*
            The way out.

            It used to sit in the top right, in 8px letters at 2.4:1 against the
            paper behind it — below the eye on a phone, out of thumb reach, and
            barely there even once found. It is now at the bottom, where a hand
            already is, and solid, because the one control on a full-screen view
            should not have to be hunted for.

            Position lives on the wrapper: Framer writes its own transform onto
            the button, which would overwrite Tailwind's centring translate.
          */}
          <div className="fixed z-[1100] bottom-5 sm:bottom-8 left-1/2 -translate-x-1/2 sm:left-auto sm:right-8 sm:translate-x-0">
            <motion.button
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16, transition: { duration: 0.4 } }}
              transition={{ delay: 0.5, duration: 0.9, ease: LUXE_EASE }}
              onClick={onClose}
              aria-label={site.record.closeAria}
              className="group flex items-center gap-3 h-12 pl-4 pr-5 bg-neutral-900 text-white rounded-full
                         shadow-[0_12px_32px_-10px_rgba(0,0,0,0.5)] hover:bg-neutral-700 active:scale-[0.97]
                         transition-all duration-300 ease-[0.19,1,0.22,1]
                         focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neutral-900"
            >
              <svg className="w-4 h-4 shrink-0 transition-transform duration-500 group-hover:-translate-x-0.5"
                   fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              <span className="font-sans text-[11px] uppercase tracking-[0.18em] whitespace-nowrap">{site.record.closeLabel}</span>
            </motion.button>
          </div>

          <div className="relative w-full flex flex-col items-center z-20">
            
            {/* HERO COMPOSITION */}
            <header className="relative w-full min-h-screen flex flex-col items-center pt-32 pb-40 px-6">
               <div className="w-full max-w-6xl flex flex-col items-center">
                 
                 {/* Metadata Header */}
                 <motion.div 
                    initial={{ opacity: 0, y: -20, filter: 'blur(10px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -15, filter: 'blur(15px)', transition: { duration: 0.4 } }}
                    transition={{ delay: 1.1, duration: 1.6, ease: LUXE_EASE }}
                    className="mb-14 flex items-center gap-10"
                 >
                    <span className="font-sans text-[10px] uppercase tracking-[0.7em] text-neutral-500 font-bold">{site.record.plateLabel} {member.index}</span>
                    <div className="w-16 h-[1px] bg-neutral-300" />
                    <span className="font-sans text-[10px] uppercase tracking-[0.7em] text-neutral-500 font-bold">{member.location}</span>
                 </motion.div>

                 {/* MAIN HERO IMAGE */}
                 <div className="w-full flex justify-center mb-28">
                   {/*
                     One box, sized to the photograph, holding both the print and
                     the detail that floats off its corner.

                     The float used to be positioned against the full-width
                     wrapper instead, which was indistinguishable from being
                     positioned against the print while the print was always the
                     same shape and always the widest thing available. It is not
                     any more: a portrait hero is narrower than the wrapper by
                     hundreds of pixels, and the float would have stayed out at
                     the far right, overlapping nothing and reading as a stray.
                   */}
                   <div
                     className="relative max-w-5xl"
                     style={{
                       /*
                         Fit inside the screen without cropping.

                         `aspect-ratio` alone will not do it: with an explicit
                         width, a tall ratio simply overflows, and adding
                         `max-height` clamps the height while leaving the width
                         where it was — which breaks the ratio rather than the
                         fall. Deriving the width from the height budget instead
                         makes the frame narrow as it gets taller, which is what
                         a print behaves like.

                         So: as wide as there is room for, or as wide as 78vh of
                         height allows at this shape, whichever is less.
                       */
                       width: `min(100%, calc(78vh * ${frameAspect}))`,
                       aspectRatio: frameAspect,
                       /*
                         Transitioned because the measurement can land a frame or
                         two after the record opens, on a cold load where the wall
                         copy was not already decoded. A second of easing reads as
                         the print settling; an instant jump reads as a bug.
                       */
                       transition: 'width 900ms cubic-bezier(0.19, 1, 0.22, 1), aspect-ratio 900ms cubic-bezier(0.19, 1, 0.22, 1)',
                     }}
                   >
                   <motion.div
                     variants={heroImageVariant}
                     initial="initial"
                     animate="animate"
                     exit="exit"
                     className="absolute inset-0 bg-white p-3 sm:p-5 shadow-[0_120px_240px_-60px_rgba(0,0,0,0.12)] border border-neutral-100/60 z-20 overflow-hidden"
                   >
                     <div className="relative w-full h-full overflow-hidden bg-neutral-50 archival-mask flex items-center justify-center">
                       {member.videoUrl ? (
                         /*
                           The record is the only place a film plays. The wall is a
                           lattice of recycled frames that pans and tilts in 3D at
                           sixty frames a second, and a hundred-odd of them are
                           mounted at once — putting players up there would mean an
                           iframe per cell, none of which can be composited as
                           cheaply as an image. The photograph stays the frame; the
                           film is what you find when you open it.

                           src is rebuilt from an extracted video id in content.ts,
                           never passed through from the field as typed.
                         */
                         <iframe
                           src={member.videoUrl}
                           title={member.title}
                           className="w-full h-full"
                           allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                           referrerPolicy="strict-origin-when-cross-origin"
                           allowFullScreen
                         />
                       ) : heroFailed ? (
                         /* PhotoCard has said "plate missing" on the wall since
                            the beginning; the record used to show a broken image
                            icon in a full-screen frame instead. Same failure, so
                            it should read the same way. */
                         <div className="flex flex-col items-center justify-center gap-4 px-6 text-center">
                           <span className="font-serif italic text-5xl text-neutral-300 leading-none">{member.index}</span>
                           <span className="w-10 h-[1px] bg-neutral-300" />
                           <span className="font-sans text-[10px] uppercase tracking-[0.4em] text-neutral-500">{site.card.missingLabel}</span>
                         </div>
                       ) : (
                         <img
                           src={heroSrc}
                           alt={member.alt}
                           className="w-full h-full object-cover select-none will-change-transform"
                           style={{ objectPosition: 'center' }}
                           onError={() => setFailedHero(heroSrc)}
                         />
                       )}
                       {!member.videoUrl && (
                         <div className="absolute inset-0 bg-[url('/textures/natural-paper.png')] opacity-10 mix-blend-multiply pointer-events-none" />
                       )}
                     </div>
                   </motion.div>

                   {/* Floating Secondary Fragment */}
                   {member.galleryUrls[0] && (
                     <motion.div 
                       initial={{ opacity: 0, x: 80, rotate: 0 }}
                       animate={{ opacity: 1, x: 0, rotate: 6 }}
                       exit={{ opacity: 0, x: 40, scale: 0.9, filter: 'blur(25px)', transition: { duration: 0.6 } }}
                       transition={{ duration: 2.0, ease: LUXE_EASE, delay: 0.7 }}
                       className="absolute -right-16 -bottom-20 w-72 h-96 bg-white p-4 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.28)] border border-neutral-100 hidden lg:block z-30"
                     >
                        <div className="w-full h-full overflow-hidden bg-neutral-100 archival-mask">
                          <img src={print(member.galleryUrls[0])} className="w-full h-full object-cover" alt={member.galleryAlts[0] ?? member.alt} />
                        </div>
                        <div className="mt-3 text-right">
                           {/* This was "Plate 02" while the grid below called the
                               very same image "Plate 01". The float is a teaser of
                               the first detail, not a second one — so it carries no
                               number and the grid does the numbering. */}
                           <span className="font-sans text-[7px] uppercase tracking-[0.4em] text-neutral-400 italic">{site.record.detailFragmentLabel}</span>
                        </div>
                     </motion.div>
                   )}
                   </div>
                 </div>

                 {/* Editorial Typography (Title & Subtitle) */}
                 <motion.div 
                    variants={staggerContainer}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="text-center space-y-10 max-w-5xl px-4"
                 >
                    <motion.h1
                      id="record-title"
                      variants={textReveal}
                      className="font-serif text-7xl sm:text-8xl lg:text-[11vw] text-neutral-900 italic leading-[0.8] tracking-tighter"
                      style={{ 
                        textShadow: '0 2px 4px rgba(0,0,0,0.05), 0 1px 0 rgba(255,255,255,1)' 
                      }}
                    >
                      {member.title}
                    </motion.h1>
                    <motion.p 
                      variants={textReveal}
                      className="font-serif text-2xl sm:text-3xl lg:text-4xl text-neutral-600 italic font-light lowercase tracking-tight max-w-3xl mx-auto opacity-90"
                    >
                      {member.subtitle}
                    </motion.p>
                 </motion.div>
               </div>
            </header>

            {/* SCROLLABLE BODY CONTENT */}
            <main className="w-full max-w-7xl px-8 pb-96 flex flex-col items-center">
               
               <motion.article 
                  variants={staggerContainer}
                  initial="initial"
                  whileInView="animate"
                  viewport={{ once: true, margin: "-5%" }}
                  exit="exit"
                  className={`max-w-3xl text-center space-y-16 ${member.galleryUrls.length ? 'mb-72' : 'mb-40'}`}
               >
                  <motion.div 
                    variants={textReveal}
                    className="font-serif text-3xl sm:text-4xl lg:text-5xl text-neutral-900 leading-[1.6] italic tracking-tight font-light"
                    style={{ 
                      textShadow: '0 1px 1px rgba(255,255,255,0.9), 0 0 15px rgba(255,255,255,0.4)' 
                    }}
                  >
                    {member.description}
                  </motion.div>
                  <motion.div 
                    variants={textReveal}
                    className="w-32 h-[1px] bg-neutral-900/10 mx-auto" 
                  />
               </motion.article>

               {/*
                 Archival Grid Section.

                 Rendered only when there is something to put in it. Most records
                 have no detail images at all — the grid was mounting empty and
                 keeping its 320px bottom margin under the article's 288px, so a
                 record with one photograph in it scrolled through some six
                 hundred pixels of blank paper on the way to the closing quote.
               */}
               {member.galleryUrls.length > 0 && (
               <section className="w-full grid grid-cols-1 md:grid-cols-2 gap-20 lg:gap-40 mb-80">
                  {member.galleryUrls.map((url, idx) => (
                    <motion.div 
                      key={idx}
                      {...imageFadeUp}
                      className={`relative w-full aspect-[4/5] bg-white p-5 shadow-2xl border border-neutral-100 ${idx % 2 !== 0 ? 'md:mt-56' : ''}`}
                    >
                      <div className="w-full h-full overflow-hidden bg-neutral-100 archival-mask">
                        <img
                          src={print(url)}
                          className="w-full h-full object-cover grayscale opacity-90 hover:grayscale-0 hover:opacity-100 transition-all duration-[2.5s] ease-out"
                          alt={member.galleryAlts[idx] ?? member.alt}
                          /*
                            Lazy here, and emphatically not on the wall.

                            PhotoCard carries a long note explaining why
                            loading="lazy" is wrong for a frame, and the two are
                            not in disagreement — they are different situations.
                            A frame is absolutely positioned in a preserve-3d
                            context and moves by transform, never by scrolling,
                            so the browser's intersection heuristic never fires
                            and a lazy frame is simply a frame that is never
                            fetched. This is an ordinary vertically scrolling
                            document, where the heuristic does exactly what it
                            says.

                            It is also what makes an unlimited gallery safe. A
                            record may now carry as many details as its owner
                            likes, and without this every one of them would be
                            fetched and decoded the moment the record opened,
                            whether or not anybody scrolled far enough to see it.
                            The cost is per image looked at rather than per
                            record opened, which is the only form of that budget
                            that holds at any count.
                          */
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                      <div className="absolute -bottom-14 left-0 right-0 text-center">
                         <span className="font-sans text-[10px] uppercase tracking-[0.6em] text-neutral-400">{site.record.artifactLabel} — {String(idx + 1).padStart(2, '0')}</span>
                      </div>
                    </motion.div>
                  ))}
               </section>
               )}

               {/* Closing Reflection */}
               <motion.article 
                  {...imageFadeUp}
                  className="max-w-4xl text-center space-y-24 mb-96"
               >
                  <div className="font-serif text-4xl sm:text-5xl lg:text-6xl text-neutral-900 leading-[1.4] italic font-light px-10"
                       style={{ 
                         textShadow: '0 1px 2px rgba(0,0,0,0.05), 0 2px 20px rgba(255,255,255,0.6)' 
                       }}
                  >
                     {site.record.quote && `"${site.record.quote}"`}
                  </div>

                  <div className="w-full border-y border-neutral-200 py-24 grid grid-cols-1 sm:grid-cols-3 gap-20 text-center sm:text-left">
                    <div className="space-y-4">
                      <span className="font-sans text-[10px] uppercase tracking-[0.7em] text-neutral-500 block">{site.record.epochLabel}</span>
                      {/*
                        Every tag, not just the first.

                        The rest were stored, listed in the editor, and never
                        drawn — and the field's own hint told the owner they were
                        "for your own sorting", which is a generous description of
                        a box whose contents go nowhere. There is no sorting to do
                        them by. Either they appear or the field should not exist,
                        and they are the owner's words about their own photograph,
                        so they appear.

                        The first keeps the setting it always had. The others
                        follow it, smaller, on one line — a record is allowed two
                        or three tags and the layout stops being a heading if it
                        has to carry ten.
                      */}
                      <span className="font-serif text-3xl italic text-neutral-900">{member.tags[0] || site.record.epochFallback}</span>
                      {member.tags.length > 1 && (
                        <span className="block font-sans text-[10px] uppercase tracking-[0.3em] text-neutral-400 leading-relaxed">
                          {member.tags.slice(1).join(' · ')}
                        </span>
                      )}
                    </div>
                    <div className="space-y-4">
                      <span className="font-sans text-[10px] uppercase tracking-[0.7em] text-neutral-500 block">{site.record.cataloguedLabel}</span>
                      <span className="font-serif text-3xl italic text-neutral-900">{member.date || site.undatedLabel}</span>
                    </div>
                    <div className="space-y-4">
                      <span className="font-sans text-[10px] uppercase tracking-[0.7em] text-neutral-500 block">{site.record.refLabel}</span>
                      <span className="font-serif text-3xl italic text-neutral-900">{site.record.refPrefix}{member.index}</span>
                    </div>
                  </div>
               </motion.article>

               {/* Exit Hook - Bottom Return */}
               <motion.div 
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  exit={{ opacity: 0, y: 30, filter: 'blur(20px)', transition: { duration: 0.6 } }}
                  transition={{ duration: 2.2, delay: 0.4 }}
                  className="flex flex-col items-center gap-20"
               >
                  {/* 1.8em of tracking on fifteen characters is 462px of text,
                      which with its two rules came to 750px inside a 390px
                      phone. The airy setting is kept for screens that have the
                      room for it. */}
                  <div className="flex items-center gap-5 sm:gap-12 w-full justify-center">
                     <div className="w-10 sm:w-24 h-[1px] bg-neutral-300 shrink-0" />
                     <span className="font-sans text-[10px] sm:text-[11px] uppercase tracking-[0.4em] sm:tracking-[1.8em] text-neutral-600 whitespace-nowrap">{site.record.endLabel}</span>
                     <div className="w-10 sm:w-24 h-[1px] bg-neutral-300 shrink-0" />
                  </div>

                  {/* The circle was a 1.17:1 hairline with a 0.8-weight arrow
                      inside it — indistinguishable from the paper, and reading
                      as an ornament rather than the way out. Filled, it is the
                      one unmistakable mark on the page. */}
                  <button
                    onClick={onClose}
                    aria-label={site.record.closeAria}
                    className="group flex flex-col items-center gap-8 sm:gap-10 px-4
                               focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-neutral-900"
                  >
                    <span className="font-serif italic text-4xl sm:text-6xl text-neutral-900 leading-tight text-center text-balance group-hover:tracking-[0.06em] transition-all duration-[1.2s] ease-[0.19,1,0.22,1]">{site.record.closeLabelLong}</span>
                    <span className="w-20 h-20 sm:w-24 sm:h-24 bg-neutral-900 rounded-full flex items-center justify-center
                                     shadow-[0_18px_44px_-14px_rgba(0,0,0,0.55)]
                                     group-hover:bg-neutral-700 group-hover:scale-110 group-active:scale-[0.97]
                                     transition-all duration-[0.9s] ease-[0.19,1,0.22,1]">
                       <svg className="w-7 h-7 sm:w-8 sm:h-8 text-white transition-transform duration-700 group-hover:-translate-y-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                       </svg>
                    </span>
                  </button>
               </motion.div>
            </main>

            {/* Bottom Gradient Overlay */}
            <div className="fixed bottom-0 left-0 right-0 h-64 bg-gradient-to-t from-[#F9F6F1] via-[#F9F6F1]/90 to-transparent pointer-events-none z-50" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
