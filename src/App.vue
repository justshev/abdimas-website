<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  PhAmbulance, PhBookOpen, PhCalendarDots, PhCaretLeft, PhCaretRight, PhClock,
  PhCoins, PhCow, PhHandHeart, PhImages, PhMapPin, PhMicrophone, PhMoney,
  PhMosque, PhPause, PhPlay, PhQrCode, PhSpeakerHigh, PhUser, PhUsersThree,
} from '@phosphor-icons/vue';
import {
  BALANCES, FRIDAY_ROSTER, GALLERY, PROGRAMS, QRIS_DONATION, SECTION_TITLES, SITE,
  WEEKLY_SCHEDULE, dailyVerse,
} from './data.js';
import { readDashboardContent, dashboardImageUrl } from './lib/sanity.js';
import { WIB, jakartaDateKey } from './lib/time.js';

const asset = (name) => `${import.meta.env.BASE_URL}${name.replace(/^\/+/, '')}`;
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: WIB, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});
const weekdayFormat = new Intl.DateTimeFormat('id-ID', { timeZone: WIB, weekday: 'long' });
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB, day: 'numeric', month: 'long', year: 'numeric',
});
const rupiah = new Intl.NumberFormat('id-ID');
const formatAmount = (amount) => Number.isSafeInteger(amount) ? `Rp ${rupiah.format(amount)}` : 'Belum tersedia';

const now = ref(new Date());
const dateKey = computed(() => jakartaDateKey(now.value));
const weekday = computed(() => weekdayFormat.format(now.value));
const content = ref({});
const site = computed(() => content.value.site ?? SITE);
const schedule = computed(() => content.value.schedule);
const scheduleEntries = computed(() => schedule.value ? (schedule.value.entries ?? []) : WEEKLY_SCHEDULE);
const friday = computed(() => content.value.friday ?? FRIDAY_ROSTER);
const finances = computed(() => content.value.finances);
const balances = computed(() => finances.value ? (finances.value.balances ?? []) : BALANCES);
const programs = computed(() => content.value.programs ?? PROGRAMS);
const gallery = computed(() => content.value.gallery ?? GALLERY);
const photos = computed(() => gallery.value.photos ?? []);
const verses = computed(() => content.value.verses);
const qris = computed(() => content.value.qris ?? QRIS_DONATION);
const localOverrides = ref({});
const verse = computed(() => {
  const overrides = verses.value
    ? Object.fromEntries((verses.value.dated ?? []).map((entry) => [entry.date, entry]))
    : localOverrides.value;
  return dailyVerse(dateKey.value, overrides, verses.value?.rotation);
});

const scheduleIcons = { book: PhBookOpen, group: PhUsersThree, mosque: PhMosque };
const fridayRoles = [
  { key: 'khatib', label: 'Khatib', icon: PhUser },
  { key: 'imam', label: 'Imam', icon: PhMicrophone },
  { key: 'muadzin', label: 'Muadzin', icon: PhSpeakerHigh },
  { key: 'bilal', label: 'Bilal', icon: PhUser },
];
const slideIcons = {
  ambulance: PhAmbulance, wakaf: PhMosque, qurban: PhCow,
  verse: PhBookOpen, carpet: PhCoins,
};
const slides = computed(() => Object.entries(slideIcons).map(([id, icon]) => ({
  ...(id === 'verse'
      ? {
          label: verses.value?.label ?? SECTION_TITLES.verseSlideLabel,
          note: verses.value?.note,
          category: verses.value?.category ?? SECTION_TITLES.verseSlideCategory,
          title: verses.value?.title ?? SECTION_TITLES.verses,
        }
      : programs.value[id] ?? PROGRAMS[id]),
  id,
  icon,
})));

const activeIndex = ref(slides.value.findIndex(({ id }) => id === 'carpet'));
const slide = computed(() => slides.value[activeIndex.value]);
const photoIndex = ref(-1);
const photo = computed(() => photos.value[photoIndex.value] ?? photos.value[0]);
const failedImage = ref(null);
const image = computed(() => slide.value.image);
const slideImage = computed(() => dashboardImageUrl(image.value, asset));
const galleryImage = computed(() => dashboardImageUrl(photo.value?.image, asset));
const galleryVisible = ref(false);
const failedGalleryImage = ref(null);
const qrisCode = computed(() => dashboardImageUrl(qris.value.qrCode, asset));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const landscape = window.matchMedia('(orientation: landscape)');
const paused = ref(reducedMotion.matches);
const dashboard = ref(null);
let dashboardResizeObserver;
let rotationTimer;
let galleryTimer;
let photoTimer;
let refreshTimer;
let clockTimer;
let contentRequest;
let verseRequest;

function rotatePhoto() {
  if (photos.value.length) photoIndex.value = (photoIndex.value + 1) % photos.value.length;
}

function selectSlide(index) {
  const nextIndex = (index + slides.value.length) % slides.value.length;
  activeIndex.value = nextIndex;
  scheduleRotation();
}

function showGallery() {
  galleryVisible.value = true;
  rotatePhoto();
  photoTimer = setInterval(rotatePhoto, 10_000);
  galleryTimer = setTimeout(() => {
    galleryVisible.value = false;
    clearInterval(photoTimer);
    galleryTimer = setTimeout(showGallery, 30_000);
  }, 30_000);
}

function scheduleRotation() {
  clearTimeout(rotationTimer);
  if (!paused.value) rotationTimer = setTimeout(() => selectSlide(activeIndex.value + 1), 12_000);
}

function onCarouselKey(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  selectSlide(activeIndex.value + (event.key === 'ArrowRight' ? 1 : -1));
}

function pauseOnKeyboardFocus(event) {
  if (event.target.matches(':focus-visible')) paused.value = true;
}

function onMotionChange(event) {
  if (event.matches) paused.value = true;
}

async function loadVerseOverrides() {
  if (verses.value || verseRequest) return;
  const request = new AbortController();
  verseRequest = request;
  const timeout = setTimeout(() => request.abort(), 5_000);
  try {
    const response = await fetch(asset('ayat-hari-ini.json'), { cache: 'no-store', signal: request.signal });
    if (!response.ok) return;
    const entries = await response.json();
    if (entries && typeof entries === 'object' && !Array.isArray(entries)) localOverrides.value = entries;
  } catch {
    // Keep the last available verses if the TV temporarily loses its connection.
  } finally {
    clearTimeout(timeout);
    verseRequest = null;
  }
}

async function refreshContent() {
  if (contentRequest) return;
  const request = new AbortController();
  contentRequest = request;
  const timeout = setTimeout(() => request.abort(), 5_000);
  try {
    content.value = await readDashboardContent(request.signal);
  } catch {
    // Keep the last successful dashboard content when Sanity is unreachable.
  } finally {
    clearTimeout(timeout);
    contentRequest = null;
  }
}

function refreshDashboard() {
  refreshContent();
  loadVerseOverrides();
}

function fitDashboard() {
  const board = dashboard.value;
  if (!board || !landscape.matches) return;

  const viewport = board.parentElement;
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;

  board.style.removeProperty('--dashboard-width');
  board.style.removeProperty('--dashboard-height');

  // Measure the content at the reference width, then give the grid all the
  // space available at that scale so narrower or wider screens have no gaps.
  const layoutHeight = parseFloat(getComputedStyle(board).height);
  const scale = Math.min(width / board.offsetWidth, height / layoutHeight);

  board.style.setProperty('--dashboard-width', `${width / scale}px`);
  board.style.setProperty('--dashboard-height', `${height / scale}px`);
  board.style.setProperty('--dashboard-scale', scale);
}

watch(paused, scheduleRotation);
watch(dateKey, loadVerseOverrides);
watch(() => site.value.pageTitle, (title) => { document.title = title; });
watch(slideImage, () => { failedImage.value = null; });
watch(galleryImage, () => { failedGalleryImage.value = null; });
watch([content, slide, verse, dateKey, failedImage], fitDashboard, { flush: 'post' });
watch(photos, (items) => {
  if (!items.length) photoIndex.value = -1;
  else if (photoIndex.value >= items.length) photoIndex.value = 0;
});

onMounted(() => {
  fitDashboard();
  document.fonts?.addEventListener('loadingdone', fitDashboard);
  document.fonts?.ready.then(fitDashboard);
  if ('ResizeObserver' in window) {
    dashboardResizeObserver = new ResizeObserver(fitDashboard);
    dashboardResizeObserver.observe(dashboard.value.parentElement);
  } else {
    window.addEventListener('resize', fitDashboard);
  }
  scheduleRotation();
  galleryTimer = setTimeout(showGallery, 30_000);
  refreshDashboard();
  clockTimer = setInterval(() => (now.value = new Date()), 1000);
  refreshTimer = setInterval(refreshDashboard, 60_000);
  reducedMotion.addEventListener('change', onMotionChange);
});
onUnmounted(() => {
  dashboardResizeObserver?.disconnect();
  window.removeEventListener('resize', fitDashboard);
  document.fonts?.removeEventListener('loadingdone', fitDashboard);
  clearTimeout(rotationTimer);
  clearTimeout(galleryTimer);
  clearInterval(photoTimer);
  clearInterval(clockTimer);
  clearInterval(refreshTimer);
  contentRequest?.abort();
  verseRequest?.abort();
  reducedMotion.removeEventListener('change', onMotionChange);
});
</script>

<template>
  <div ref="dashboard" class="dashboard">
    <header class="masthead">
      <div class="identity">
        <img class="identity-mark" :src="asset('logo-masjid-transparan.png')" alt="Logo masjid" />
        <div>
          <h1>{{ SITE.name }}</h1>
          <p><PhMapPin weight="fill" aria-hidden="true" /> {{ SITE.location }}</p>
        </div>
      </div>
      <div class="date-time">
        <div class="today-date">
          <PhCalendarDots aria-hidden="true" />
          <time :datetime="dateKey"><strong>{{ weekday }},</strong> {{ dateFormat.format(now) }}</time>
        </div>
        <div class="today-clock">
          <PhClock aria-hidden="true" />
          <time :datetime="clockFormat.format(now)">{{ clockFormat.format(now) }}</time>
          <span>WIB</span>
        </div>
      </div>
    </header>

    <aside class="schedule" aria-labelledby="schedule-title">
      <header class="schedule-heading">
        <PhCalendarDots aria-hidden="true" />
        <div>
          <h2 id="schedule-title">{{ schedule?.title ?? SECTION_TITLES.schedule }}</h2>
          <p>{{ schedule?.subtitle ?? SECTION_TITLES.scheduleSubtitle }}</p>
        </div>
      </header>
      <ul v-if="scheduleEntries.length" class="schedule-list">
        <li v-for="entry in scheduleEntries" :key="entry._key ?? entry.day" class="schedule-row">
          <div class="schedule-day"><PhCalendarDots aria-hidden="true" /> <strong>{{ entry.day }}</strong></div>
          <div class="schedule-activity">
            <component :is="scheduleIcons[entry.kind] || PhBookOpen" aria-hidden="true" />
            <div><strong>{{ entry.title }}</strong><span v-if="entry.detail">{{ entry.detail }}</span></div>
          </div>
          <div class="schedule-time">
            <PhClock aria-hidden="true" />
            <div><strong>{{ entry.time }}</strong><span v-if="entry.duration">{{ entry.duration }}</span></div>
          </div>
        </li>
      </ul>
      <p v-else class="schedule-empty">Jadwal kajian belum tersedia.</p>
    </aside>

    <main class="main-content">
      <section
        class="carousel"
        aria-label="Informasi dan program masjid"
        aria-roledescription="karusel"
        @keydown="onCarouselKey"
        @focusin="pauseOnKeyboardFocus"
      >
        <div class="slide-frame" :aria-live="paused ? 'polite' : 'off'">
          <article :key="slide.id" class="slide" :class="`slide--${slide.id}`">
            <div class="slide-copy">
              <div class="slide-kicker">
                <component :is="slide.id === 'carpet' ? PhHandHeart : slide.icon" aria-hidden="true" />
                <span>{{ slide.category }}</span>
              </div>
              <h2>{{ slide.title }}</h2>
              <template v-if="slide.id === 'carpet'">
                <div class="donation-total">
                  <PhCoins aria-hidden="true" />
                  <div><p>{{ programs.donationLabel }}</p><strong>{{ formatAmount(programs.donationTotal) }}</strong></div>
                </div>
                <p v-if="slide.description" class="slide-description">{{ slide.description }}</p>
              </template>
              <template v-else-if="slide.id === 'verse'">
                <blockquote class="slide-verse" :cite="verse.source">
                  <p class="slide-verse-arabic" dir="rtl" lang="ar">{{ verse.arab }}</p>
                  <span class="slide-verse-rule" aria-hidden="true"><i></i></span>
                  <p class="slide-verse-translation">“{{ verse.translation }}”</p>
                  <footer>{{ verse.ref }}</footer>
                </blockquote>
              </template>
              <p v-else class="slide-description">{{ slide.description }}</p>
            </div>
            <div class="slide-visual" :class="{ 'slide-visual--photo': slideImage && failedImage !== slideImage }">
              <img
                v-if="slideImage && failedImage !== slideImage"
                :key="slideImage"
                :src="slideImage"
                :alt="image?.alt || ''"
                @error="failedImage = slideImage"
              />
              <component :is="slide.icon" v-else class="slide-emblem" weight="duotone" aria-hidden="true" />
            </div>
          </article>
          <button class="slide-arrow slide-arrow--prev" type="button" aria-label="Slide sebelumnya" @click="selectSlide(activeIndex - 1)">
            <PhCaretLeft weight="bold" aria-hidden="true" />
          </button>
          <button class="slide-arrow slide-arrow--next" type="button" aria-label="Slide berikutnya" @click="selectSlide(activeIndex + 1)">
            <PhCaretRight weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div class="carousel-status">
          <span class="slide-dots" :aria-label="`Slide ${activeIndex + 1} dari ${slides.length}`" role="img">
            <span v-for="(_, index) in slides" :key="index" :class="{ current: activeIndex === index }"></span>
          </span>
          <button class="rotation-button" type="button" :aria-label="paused ? 'Putar slide otomatis' : 'Jeda slide otomatis'" @click="paused = !paused">
            <PhPlay v-if="paused" weight="fill" aria-hidden="true" />
            <PhPause v-else weight="fill" aria-hidden="true" />
          </button>
        </div>
      </section>

      <div class="info-panels">
        <section class="info-panel friday" aria-labelledby="friday-title">
          <header class="panel-heading"><PhMosque weight="fill" aria-hidden="true" /><h2 id="friday-title">{{ friday.title ?? SECTION_TITLES.friday }}</h2></header>
          <dl class="panel-list">
            <div v-for="role in fridayRoles" :key="role.key" class="panel-row">
              <dt><component :is="role.icon" weight="duotone" aria-hidden="true" /> {{ role.label }}</dt>
              <dd>{{ friday[role.key] || 'Belum ditetapkan' }}</dd>
            </div>
          </dl>
        </section>

        <section class="info-panel qris" aria-labelledby="qris-title">
          <header class="panel-heading"><PhQrCode aria-hidden="true" /><h2 id="qris-title">{{ qris.title }}</h2></header>
          <div class="qris-body">
            <img v-if="qrisCode" class="qris-code" :src="qrisCode" :alt="qris.qrCode?.alt || 'Kode donasi QRIS'" />
            <div v-else class="qris-empty"><PhQrCode aria-hidden="true" /><span>Foto QRIS belum diunggah</span></div>
          </div>
        </section>

        <section class="info-panel finances" aria-labelledby="finances-title">
          <header class="panel-heading"><PhCoins aria-hidden="true" /><h2 id="finances-title">{{ finances?.title ?? SECTION_TITLES.finances }}</h2></header>
          <dl class="panel-list">
            <div v-for="balance in balances" :key="balance._key ?? balance.label" class="panel-row">
              <dt>
                <PhMoney weight="duotone" aria-hidden="true" />
                <span>{{ balance.label }}<small v-if="balance.detail">{{ balance.detail }}</small></span>
              </dt>
              <dd>{{ formatAmount(balance.amount) }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </main>

    <footer class="footer">
      <PhMosque weight="fill" aria-hidden="true" />
      <div class="footer-ticker"><div class="footer-track"><p>{{ site.footer }}</p><p aria-hidden="true">{{ site.footer }}</p></div></div>
    </footer>
  </div>
  <Transition name="gallery-fade">
  <section v-if="galleryVisible" class="gallery-screen" :aria-label="gallery.title || 'Galeri Kegiatan'">
    <Transition name="photo-fade">
      <img v-if="galleryImage && failedGalleryImage !== galleryImage" :key="galleryImage" class="gallery-image" :src="galleryImage" :alt="photo?.image?.alt || photo?.caption || 'Foto kegiatan masjid'" @error="failedGalleryImage = galleryImage" />
      <div v-else class="gallery-empty"><PhImages aria-hidden="true" /><p>{{ photo ? 'Foto tidak dapat ditampilkan.' : 'Foto kegiatan belum tersedia.' }}</p></div>
    </Transition>
    <div class="gallery-caption"><h2>{{ gallery.title || 'Galeri Kegiatan' }}</h2><p v-if="photo?.caption">{{ photo.caption }}</p></div>
    <footer class="footer gallery-footer"><PhMosque weight="fill" aria-hidden="true" /><div class="footer-ticker"><div class="footer-track"><p>{{ site.footer }}</p><p aria-hidden="true">{{ site.footer }}</p></div></div></footer>
  </section>
  </Transition>
</template>

<style src="./dashboard.css"></style>
