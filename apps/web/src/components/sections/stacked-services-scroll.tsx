'use client';

import { type Service, getFeaturedServices } from '@/data/services';
import { formatRupiah } from '@/lib/format';
import { resolveServiceIcon } from '@/lib/service-icons';
import { type MotionValue, motion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

const STACK_COLORS = ['#E8B4B8', '#A3B899', '#C9B3A8', '#B3A8C9'] as const;
const PROGRESS_POINTS = [0, 0.28, 0.45, 1.0];
const X_INIT = [-180, -60, 60, 180] as const;
const Y_INIT = [16, 4, 4, 16] as const;
const ROTATE_INIT = [-8, -2.5, 2.5, 8] as const;
const X_MORPH = [30, 140, 250, 360] as const;
const Y_MORPH = [50, 80, 105, 125] as const;
const ROTATE_MORPH = [-10, -4, 2, 8] as const;

const CardDeckButton = memo(function CardDeckButton({
  service,
  onSelect,
}: {
  service: Service;
  onSelect: (service: Service) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Reservasi ${service.name}`}
      onClick={() => onSelect(service)}
      style={{ backgroundColor: service.color }}
      className="relative w-full h-full text-left rounded-[1.75rem] p-5 shadow-[0_12px_36px_rgba(136,14,79,0.08)] border border-white/25 flex flex-col justify-between overflow-hidden transition-transform duration-200 ease-out group-hover:scale-[1.03] group-active:scale-[0.98] cursor-pointer"
    >
      {/* Decorative inner gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/15 to-black/5 pointer-events-none" />

      {/* Top Header Row */}
      <div className="z-10 w-full flex justify-between items-start">
        <span className="text-[9px] uppercase tracking-widest text-[#4A1525]/60 font-extrabold">
          {service.category}
        </span>
        <span className="text-[9px] text-[#4A1525]/75 bg-white/20 px-2 py-0.5 rounded-full font-bold">
          {service.durationMinutes} Min
        </span>
      </div>

      {/* Center Image Container */}
      <div className="z-10 w-full flex-1 flex justify-center items-center my-1">
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 bg-white/25 border border-white/25 rounded-[1.25rem] p-2 flex justify-center items-center shadow-inner">
          <img
            src={resolveServiceIcon(service.image)}
            alt={service.name}
            width={64}
            height={64}
            decoding="async"
            draggable={false}
            className="object-contain max-w-[85%] max-h-[85%]"
          />
        </div>
      </div>

      {/* Bottom Service Info & Pricing */}
      <div className="z-10 w-full text-[#3B111A] pt-2 border-t border-[#4A1525]/10">
        <h3 className="text-xs sm:text-sm font-bold tracking-tight leading-snug mb-0.5 line-clamp-1">
          {service.name}
        </h3>
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-[#880E4F]">
            {formatRupiah(service.discountPrice || service.price)}
          </span>
          <span className="text-[9px] text-[#880E4F] font-bold group-hover:translate-x-0.5 transition-transform duration-200">
            Reservasi →
          </span>
        </div>
      </div>
    </button>
  );
});

const StackedCardCss = memo(function StackedCardCss({
  service,
  index,
  handleReservasi,
}: {
  service: Service;
  index: number;
  handleReservasi: (service: Service) => void;
}) {
  return (
    <div
      style={{ transformOrigin: 'center bottom' }}
      className={`absolute w-[230px] h-[230px] sm:w-[275px] sm:h-[275px] select-none cursor-pointer group featured-card featured-card--${index}`}
    >
      <CardDeckButton service={service} onSelect={handleReservasi} />
    </div>
  );
});

const StackedCardJs = memo(function StackedCardJs({
  service,
  index,
  totalCards,
  scrollYProgress,
  multiplier,
  handleReservasi,
}: {
  service: Service;
  index: number;
  totalCards: number;
  scrollYProgress: MotionValue<number>;
  multiplier: number;
  handleReservasi: (service: Service) => void;
}) {
  const xInit = (X_INIT[index] ?? 0) * multiplier;
  const yInit = Y_INIT[index] ?? 0;
  const rotateInit = ROTATE_INIT[index] ?? 0;

  const xMorph = (X_MORPH[index] ?? 0) * multiplier;
  const yMorph = (Y_MORPH[index] ?? 0) * multiplier;
  const rotateMorph = ROTATE_MORPH[index] ?? 0;

  const zIndex = (totalCards - index) * 10;

  const x = useTransform(scrollYProgress, PROGRESS_POINTS, [xInit, 0, 0, xMorph]);
  const y = useTransform(scrollYProgress, PROGRESS_POINTS, [yInit, 0, 0, yMorph]);
  const rotate = useTransform(scrollYProgress, PROGRESS_POINTS, [rotateInit, 0, 0, rotateMorph]);

  return (
    <motion.div
      style={{
        x,
        y,
        rotate,
        zIndex,
        transformOrigin: 'center bottom',
        willChange: 'transform',
      }}
      className="absolute w-[230px] h-[230px] sm:w-[275px] sm:h-[275px] select-none cursor-pointer group"
    >
      <CardDeckButton service={service} onSelect={handleReservasi} />
    </motion.div>
  );
});

function DeckHeadingContent() {
  return (
    <>
      <span className="text-xs uppercase tracking-[0.3em] text-[#880E4F] font-semibold mb-1.5 md:mb-2 block">
        TIEN SALON EXPERIENCE
      </span>
      <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-extrabold text-[#3B111A] leading-tight mb-2.5 md:mb-4">
        Detail Kecil yang Istimewa
      </h2>
      <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mb-4 md:mb-6">
        Nuansa salon dirancang clean, feminin, dan menenangkan untuk perawatan rambut Anda. Kami
        mengutamakan produk berkualitas tinggi serta pelayanan dari terapis profesional untuk
        memberikan hasil terbaik.
      </p>
      <Link
        href="/about"
        className="px-6 py-3 bg-[#880E4F] hover:bg-[#6F123F] text-white text-xs sm:text-sm font-bold rounded-full transition-[background-color,box-shadow,transform] duration-200 shadow-md hover:shadow-lg focus:outline-none hover:-translate-y-0.5 active:translate-y-0"
      >
        Tentang Kami
      </Link>
    </>
  );
}

function StackedServicesScrollJsFallback({
  featuredServices,
  handleReservasi,
}: {
  featuredServices: Service[];
  handleReservasi: (service: Service) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const morphBlockRef = useRef<HTMLDivElement>(null);
  const scrollCueRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  const [multiplier, setMultiplier] = useState(1);

  useEffect(() => {
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    const mqTablet = window.matchMedia('(min-width: 640px)');

    const updateMultiplier = () => {
      if (mqDesktop.matches) {
        setMultiplier(1.0);
      } else if (mqTablet.matches) {
        setMultiplier(0.65);
      } else {
        setMultiplier(0.12);
      }
    };

    updateMultiplier();
    mqDesktop.addEventListener('change', updateMultiplier);
    mqTablet.addEventListener('change', updateMultiplier);
    return () => {
      mqDesktop.removeEventListener('change', updateMultiplier);
      mqTablet.removeEventListener('change', updateMultiplier);
    };
  }, []);

  useEffect(() => {
    const updateStates = (latest: number) => {
      if (morphBlockRef.current) {
        morphBlockRef.current.style.pointerEvents = latest > 0.45 ? 'auto' : 'none';
      }
      if (scrollCueRef.current) {
        scrollCueRef.current.dataset.active = latest < 0.14 ? 'true' : 'false';
      }
    };
    updateStates(scrollYProgress.get());
    return scrollYProgress.on('change', updateStates);
  }, [scrollYProgress]);

  const indicatorsOpacity = useTransform(scrollYProgress, [0, 0.12], [1, 0]);
  const heading1Opacity = useTransform(scrollYProgress, [0.28, 0.45], [1, 0]);
  const heading1Y = useTransform(scrollYProgress, [0.28, 0.45], [0, -35]);
  const heading2Opacity = useTransform(scrollYProgress, [0.45, 0.72], [0, 1]);
  const heading2Y = useTransform(scrollYProgress, [0.45, 0.72], [30, 0]);

  return (
    <div
      ref={containerRef}
      className="relative w-full min-h-[220vh] sm:min-h-[240vh] md:min-h-[260vh] bg-gradient-to-b from-[#faf6f0] to-white"
    >
      <div className="sticky top-0 w-full h-screen overflow-hidden flex flex-col justify-between pt-[5.5rem] pb-8 md:pt-24 md:pb-12">
        <motion.div
          style={{ opacity: heading1Opacity, y: heading1Y, willChange: 'transform, opacity' }}
          className="absolute top-[5.5rem] md:top-24 left-0 right-0 text-center px-4 max-w-2xl mx-auto z-20 pointer-events-none"
        >
          <p className="text-xs uppercase tracking-[0.3em] text-[#880E4F] font-semibold mb-2">
            Layanan Unggulan
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#3B111A]">
            Ritual Rambut Favorit
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-2 max-w-md mx-auto">
            Scroll ke bawah untuk merapatkan kartu layanan.
          </p>
        </motion.div>

        <div className="relative flex-1 w-full max-w-7xl mx-auto px-6 sm:px-12 md:px-16 flex items-center h-full">
          <motion.div
            ref={morphBlockRef}
            style={{
              opacity: heading2Opacity,
              y: heading2Y,
              pointerEvents: 'none',
              willChange: 'transform, opacity',
            }}
            className="absolute top-2 sm:top-4 left-6 right-6 md:top-1/2 md:-translate-y-1/2 md:left-12 lg:left-20 w-auto md:max-w-[400px] text-center md:text-left flex flex-col items-center md:items-start z-20"
          >
            <DeckHeadingContent />
          </motion.div>

          <div className="relative w-full flex items-center justify-center min-h-[260px] md:h-[450px] mt-48 sm:mt-40 md:mt-0">
            <div className="relative w-full max-w-[280px] sm:max-w-[325px] h-[280px] sm:h-[325px] flex items-center justify-center">
              {featuredServices.map((service, index) => (
                <StackedCardJs
                  key={service.id}
                  service={service}
                  index={index}
                  totalCards={featuredServices.length}
                  scrollYProgress={scrollYProgress}
                  multiplier={multiplier}
                  handleReservasi={handleReservasi}
                />
              ))}
            </div>
          </div>
        </div>

        <motion.div
          ref={scrollCueRef}
          data-active="true"
          style={{ opacity: indicatorsOpacity }}
          className="text-center flex flex-col items-center justify-center gap-1.5 text-gray-400 select-none z-20 pb-4"
        >
          <span className="scroll-cue-label text-[10px] font-semibold uppercase tracking-[0.25em]">
            Scroll ke bawah
          </span>
          <div className="scroll-cue-arrow">
            <ArrowDown size={14} className="text-[#880E4F]" />
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export function StackedServicesScroll({ services }: { services?: Service[] }) {
  const morphBlockRef = useRef<HTMLDivElement>(null);
  const scrollCueRef = useRef<HTMLDivElement>(null);
  const morphSentinelRef = useRef<HTMLDivElement>(null);
  const cueSentinelRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [useJsFallback, setUseJsFallback] = useState(false);

  const featuredServices = useMemo(() => {
    const source = services && services.length > 0 ? services : getFeaturedServices();
    const featured: Service[] = [];
    const others: Service[] = [];
    for (const item of source) {
      if (item.isFeatured) {
        featured.push(item);
      } else {
        others.push(item);
      }
    }
    return [...featured, ...others].slice(0, 4).map((item, idx) => ({
      ...item,
      color: item.color || STACK_COLORS[idx % STACK_COLORS.length],
    }));
  }, [services]);

  useEffect(() => {
    if (
      typeof CSS === 'undefined' ||
      typeof CSS.supports !== 'function' ||
      !CSS.supports('animation-timeline', 'view()')
    ) {
      setUseJsFallback(true);
    }
  }, []);

  useEffect(() => {
    if (useJsFallback) return;
    const morphSentinel = morphSentinelRef.current;
    const cueSentinel = cueSentinelRef.current;
    if (!morphSentinel || !cueSentinel || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const syncSentinels = () => {
      if (morphBlockRef.current) {
        const passedMorph = morphSentinel.getBoundingClientRect().bottom <= 1;
        morphBlockRef.current.style.pointerEvents = passedMorph ? 'auto' : 'none';
      }
      if (scrollCueRef.current) {
        const passedCue = cueSentinel.getBoundingClientRect().bottom <= 1;
        const nextCue = passedCue ? 'false' : 'true';
        if (scrollCueRef.current.dataset.active !== nextCue) {
          scrollCueRef.current.dataset.active = nextCue;
        }
      }
    };

    let settleTimer: number | null = null;
    const onScrollDebounce = () => {
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        syncSentinels();
      }, 120);
    };

    const observer = new IntersectionObserver(syncSentinels, { threshold: 0 });
    observer.observe(morphSentinel);
    observer.observe(cueSentinel);
    syncSentinels();

    window.addEventListener('scrollend', syncSentinels, { passive: true });
    window.addEventListener('scroll', onScrollDebounce, { passive: true });

    return () => {
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      observer.disconnect();
      window.removeEventListener('scrollend', syncSentinels);
      window.removeEventListener('scroll', onScrollDebounce);
    };
  }, [useJsFallback]);

  const handleReservasi = useCallback(
    (service: Service) => {
      if (typeof window === 'undefined') return;

      const reservationData = {
        customerName: '',
        email: '',
        phone: '',
        serviceId: service.id,
        serviceName: service.name,
        servicePrice: service.discountPrice || service.price,
        date: '',
        time: '',
        notes: '',
        invoiceNumber: `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`,
      };

      sessionStorage.setItem('tien_reservation', JSON.stringify(reservationData));

      const authDataStr = sessionStorage.getItem('tien_auth');
      if (authDataStr) {
        try {
          const auth = JSON.parse(authDataStr) as { isLoggedIn?: boolean };
          if (auth.isLoggedIn) {
            router.push('/reservation');
            return;
          }
        } catch (e) {
          console.error(e);
        }
      }

      router.push('/auth');
    },
    [router],
  );

  if (useJsFallback) {
    return (
      <StackedServicesScrollJsFallback
        featuredServices={featuredServices}
        handleReservasi={handleReservasi}
      />
    );
  }

  return (
    <div className="featured-deck-track relative w-full min-h-[220vh] sm:min-h-[240vh] md:min-h-[260vh] bg-gradient-to-b from-[#faf6f0] to-white">
      {/* Lightweight sentinels (no scroll listeners or JS frame ticks) */}
      <div
        ref={cueSentinelRef}
        aria-hidden="true"
        style={{ height: 'max(1px, calc((100% - 100vh) * 0.14))' }}
        className="pointer-events-none absolute top-0 left-0 w-px"
      />
      <div
        ref={morphSentinelRef}
        aria-hidden="true"
        style={{ height: 'max(1px, calc((100% - 100vh) * 0.45))' }}
        className="pointer-events-none absolute top-0 left-0 w-px"
      />

      {/* Sticky Frame: Locks everything in the viewport */}
      <div className="sticky top-0 w-full h-screen overflow-hidden flex flex-col justify-between pt-[5.5rem] pb-8 md:pt-24 md:pb-12">
        {/* Section Heading 1 (Initial State - Centered) */}
        <div className="featured-heading-1 absolute top-[5.5rem] md:top-24 left-0 right-0 text-center px-4 max-w-2xl mx-auto z-20 pointer-events-none">
          <p className="text-xs uppercase tracking-[0.3em] text-[#880E4F] font-semibold mb-2">
            Layanan Unggulan
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#3B111A]">
            Ritual Rambut Favorit
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-2 max-w-md mx-auto">
            Scroll ke bawah untuk merapatkan kartu layanan.
          </p>
        </div>

        {/* Floating Stacked Cards Deck Area & Morph Section Content Container */}
        <div className="relative flex-1 w-full max-w-7xl mx-auto px-6 sm:px-12 md:px-16 flex items-center h-full">
          {/* Left Column: Heading 2 experience morph block */}
          <div
            ref={morphBlockRef}
            style={{ pointerEvents: 'none' }}
            className="featured-heading-2 absolute top-2 sm:top-4 left-6 right-6 md:top-1/2 md:-translate-y-1/2 md:left-12 lg:left-20 w-auto md:max-w-[400px] text-center md:text-left flex flex-col items-center md:items-start z-20"
          >
            <DeckHeadingContent />
          </div>

          {/* Right/Centered Card Deck */}
          <div className="relative w-full flex items-center justify-center min-h-[260px] md:h-[450px] mt-48 sm:mt-40 md:mt-0">
            <div className="relative w-full max-w-[280px] sm:max-w-[325px] h-[280px] sm:h-[325px] flex items-center justify-center">
              {featuredServices.map((service, index) => (
                <StackedCardCss
                  key={service.id}
                  service={service}
                  index={index}
                  handleReservasi={handleReservasi}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Scroll Helper Prompt Indicator */}
        <div
          ref={scrollCueRef}
          data-active="true"
          className="featured-scroll-cue text-center flex flex-col items-center justify-center gap-1.5 text-gray-400 select-none z-20 pb-4"
        >
          <span className="scroll-cue-label text-[10px] font-semibold uppercase tracking-[0.25em]">
            Scroll ke bawah
          </span>
          <div className="scroll-cue-arrow">
            <ArrowDown size={14} className="text-[#880E4F]" />
          </div>
        </div>
      </div>
    </div>
  );
}
